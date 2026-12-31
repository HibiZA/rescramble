// ═══════════════════════════════════════════════════════
// MERGE - two devices, one pilot
// base is what both sides agreed on last. Things you collect are
// added up from there, records keep the better one, skills are
// kept from both. Nobody has to choose a side, nothing is lost.
// ═══════════════════════════════════════════════════════

export const EMPTY = { highScore: 0, maxDifficulty: 0, totalKills: 0, bestTime: 0, salvage: 0, wins: 0, bestLandscape: 0, skills: [], unlockedShips: [0] };
const RECORDS = ['highScore', 'maxDifficulty', 'bestTime', 'bestLandscape'];
const COUNTERS = ['totalKills', 'salvage', 'wins'];

const both = (a, b) => [...new Set([...a, ...b])];

// costOf: price of a skill id. A skill bought on both sides was paid for twice, so one of them is paid back.
export function mergeProgress(base, mine, theirs, costOf) {
  const out = {};
  for (const k of RECORDS) out[k] = Math.max(mine[k], theirs[k]);
  for (const k of COUNTERS) out[k] = theirs[k] + mine[k] - base[k];
  const twice = mine.skills.filter(id => theirs.skills.includes(id) && !base.skills.includes(id));
  out.salvage = Math.max(0, out.salvage + twice.reduce((sum, id) => sum + costOf(id), 0));
  for (const k of COUNTERS) out[k] = Math.max(0, out[k]);
  out.skills = both(theirs.skills, mine.skills);
  out.unlockedShips = both(theirs.unlockedShips, mine.unlockedShips);
  return out;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// A save is { progress, run }. There is one hangar: a run changed on both sides stays as the server has it,
// because that device got there first.
// taken: this side had done something with it too, and that is void now.
export const runTaken = (base, mine, theirs) => !same(mine.run, base.run) && !same(theirs.run, base.run) && base.run !== null;
export function mergeSave(base, mine, theirs, costOf) {
  return {
    progress: mergeProgress(base.progress, mine.progress, theirs.progress, costOf),
    run: same(mine.run, base.run) ? theirs.run : same(theirs.run, base.run) ? mine.run : theirs.run,
  };
}

// The same facts always in the same order, so two saves can be compared as text
export function tidy(save) {
  const p = save.progress, out = {};
  for (const k of [...RECORDS, ...COUNTERS]) out[k] = Math.max(0, Math.floor(Number.isFinite(p[k]) ? p[k] : 0));
  out.skills = [...p.skills].sort();
  out.unlockedShips = [...p.unlockedShips].sort((a, b) => a - b);
  return { progress: out, run: save.run || null };
}
export const equal = (a, b) => same(tidy(a), tidy(b));
