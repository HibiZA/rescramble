// ── Leaderboard API client ──

const MAX_SCORE = 9_999_999; // server rejects anything higher

// Two boards: 'skills' for runs with the skill tree, 'pure' for runs without
const cache = { skills: null, pure: null };
let sessionToken = null;

export async function requestToken() {
  try {
    const res = await fetch('/api/token', { method: 'POST' });
    if (!res.ok) return;
    const data = await res.json();
    sessionToken = data.token;
  } catch (e) {
    sessionToken = null;
  }
}

export async function submitScore(name, score, level, kills, ship, mode, retry = true) {
  if (!sessionToken) await requestToken();
  if (!sessionToken) return null;
  try {
    const res = await fetch('/api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, score: Math.min(score, MAX_SCORE), level, kills, ship, mode, token: sessionToken }),
    });
    // Token is consumed regardless of outcome
    sessionToken = null;
    // A long stay in the hangar outlives the token: get a new one, once
    if (res.status === 401 && retry) return submitScore(name, score, level, kills, ship, mode, false);
    if (!res.ok) return null;
    cache[mode] = null;
    return await res.json();
  } catch (e) {
    sessionToken = null;
    return null;
  }
}

export async function fetchScores(mode) {
  const last = cache[mode];
  if (last && Date.now() - last.at < 5000) return last.scores;
  try {
    const res = await fetch(`/api/scores?mode=${mode}`);
    if (!res.ok) return last ? last.scores : [];
    const scores = await res.json();
    cache[mode] = { scores, at: Date.now() };
    return scores;
  } catch (e) {
    return last ? last.scores : [];
  }
}
