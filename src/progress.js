import { SHIPS } from './entities.js';
import { SPAWNING, THREAT } from './gameconfig.js';
import { SKILL_BY_ID, canBuy } from './skills.js';
import { set, keyFor, readRaw, writeRaw, account } from './storage.js';
// ── Progress Tracking (localStorage) ──

export const PROGRESS = 'vibetext-progress';

function defaultProgress() {
  return {
    highScore: 0,
    maxDifficulty: 0,
    totalKills: 0,
    bestTime: 0,         // frames survived in the longest run
    unlockedShips: [0],
    salvage: 0,
    skills: [],          // ids from skills.js
    wins: 0,
    bestLandscape: 0,    // most landscapes cleared in one run
  };
}

// who: whose progress, normally the pilot who is signed in, null for the one without an account
export function loadProgress(who = account()) {
  try {
    const raw = readRaw(keyFor(PROGRESS, who));
    if (!raw) return defaultProgress();
    const data = JSON.parse(raw);
    // Validate / fill missing fields
    const def = defaultProgress();
    if (typeof data.highScore !== 'number') data.highScore = def.highScore;
    if (typeof data.maxDifficulty !== 'number') data.maxDifficulty = def.maxDifficulty;
    if (typeof data.totalKills !== 'number') data.totalKills = def.totalKills;
    if (typeof data.bestTime !== 'number') data.bestTime = data.maxDifficulty * SPAWNING.difficultyRampFrames;
    if (!Array.isArray(data.unlockedShips) || data.unlockedShips.length === 0) {
      data.unlockedShips = def.unlockedShips;
    }
    for (const key of ['salvage', 'wins', 'bestLandscape']) if (!Number.isFinite(data[key]) || data[key] < 0) data[key] = 0;
    // Skills this version does not know stay in the list: a newer one bought them, and this must not lose them
    data.skills = Array.isArray(data.skills) ? data.skills.filter(id => typeof id === 'string') : [];
    // Ship 0 must always be unlocked
    if (!data.unlockedShips.includes(0)) data.unlockedShips.unshift(0);
    return data;
  } catch (e) {
    return defaultProgress();
  }
}

const saveProgress = (data, who) => set(PROGRESS, JSON.stringify(data), who);
// From the server: does not count as a change to send back
export function importProgress(data, who) { return writeRaw(keyFor(PROGRESS, who), JSON.stringify({ ...defaultProgress(), ...data })); }

function checkUnlocks(progress) {
  const newlyUnlocked = [];
  // Use unlockCheck functions from gameconfig via SHIPS
  for (let i = 1; i < SHIPS.length; i++) {
    if (!progress.unlockedShips.includes(i) && SHIPS[i].unlockCheck(progress)) {
      newlyUnlocked.push(i);
    }
  }
  return newlyUnlocked;
}

export function updateProgress(players, world) {
  const progress = loadProgress();
  const previous = { bestTime: progress.bestTime, highScore: progress.highScore };

  // Update high score (total across all players)
  const totalScore = players.reduce((s, p) => s + p.score, 0);
  if (totalScore > progress.highScore) progress.highScore = totalScore;

  // Update max difficulty reached
  if (world.difficulty > progress.maxDifficulty) progress.maxDifficulty = world.difficulty;

  if (world.gameTimer > progress.bestTime) progress.bestTime = world.gameTimer;

  // Update total kills (cumulative across all games)
  progress.totalKills += world.enemiesKilled;

  progress.bestLandscape = Math.max(progress.bestLandscape, world.sector + (world.bossDown ? 1 : 0));

  // Check for newly unlocked ships
  const newUnlocks = checkUnlocks(progress);
  for (const idx of newUnlocks) {
    if (!progress.unlockedShips.includes(idx)) {
      progress.unlockedShips.push(idx);
    }
  }

  saveProgress(progress);
  return { progress, newUnlocks, previous };
}

// ── Salvage and skills ── always read and written fresh, so two open tabs cannot undo each other
export function changeProgress(edit, who = account()) {
  const progress = loadProgress(who);
  edit(progress);
  saveProgress(progress, who);
  return progress;
}
export const addSalvage = (n, who) => changeProgress(p => { p.salvage = Math.max(0, p.salvage + n); }, who);
export function buySkill(id) {
  return changeProgress(p => {
    const skill = SKILL_BY_ID[id];
    if (!canBuy(skill, p)) return;
    p.salvage -= skill.cost;
    p.skills.push(id);
  });
}

// ── Small choices worth remembering ──
const PURE_KEY = 'rescramble-pure';
export function loadPure() { try { return localStorage.getItem(PURE_KEY) === '1'; } catch (e) { return false; } }
export function savePure(on) { try { localStorage.setItem(PURE_KEY, on ? '1' : '0'); } catch (e) { /* storage unavailable */ } }

const THREAT_KEY = 'rescramble-threat';
export const maxThreat = (progress) => Math.min(THREAT.max, progress.wins);
export function loadThreat(progress) { try { return Math.min(maxThreat(progress), Math.max(0, Math.floor(+localStorage.getItem(THREAT_KEY)) || 0)); } catch (e) { return 0; } }
export function saveThreat(n) { try { localStorage.setItem(THREAT_KEY, String(n)); } catch (e) { /* storage unavailable */ } }

// ── Pilot name, remembered so saving a score is one key press ──
const NAME_KEY = 'rescramble-name';
export function loadName() {
  try { return (localStorage.getItem(NAME_KEY) || '').slice(0, 12); } catch (e) { return ''; }
}
export function saveName(name) {
  try { localStorage.setItem(NAME_KEY, name); } catch (e) { /* storage unavailable */ }
}
