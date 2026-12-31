// ═══════════════════════════════════════════════════════
// SAVED RUN - the hangar is a safe place to stop
// Written on arrival, removed at launch: you can close the game
// between landscapes, but not to escape one. Whoever opens it
// gives it a new id, so a second tab cannot fly the same run.
// ═══════════════════════════════════════════════════════

import { createPlayer } from './entities.js';
import { createWorld } from './level.js';
import { UPGRADE_BY_ID } from './upgrades.js';
import { SKILL_BY_ID, skillSet } from './skills.js';
import { LANDSCAPES, CONDITIONS } from './routes.js';
import { VISITORS } from './visitors.js';
import { get, set } from './storage.js';

export const RUN_KEY = 'rescramble-run';
const VERSION = 1;
const WORLD_KEYS = ['pure', 'threat', 'route', 'sector', 'visited', 'won', 'ticks', 'salvage', 'banked', 'spent', 'repairs', 'rerolls', 'escort', 'met', 'headStart', 'secondWind',
  'gameTimer', 'difficulty', 'enemiesKilled', 'mods', 'stats', 'deathCause'];

const newId = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
let held = null; // id of the run this tab is holding, null when it could not be stored

// fresh: a new arrival or a run just opened. Otherwise this only updates the save we already hold.
export function saveRun(run, fresh = false) {
  if (!fresh && !holdsRun()) return;
  const id = fresh || !held ? newId() : held;
  const { world, players, coop, hangar } = run;
  const data = {
    v: VERSION, id, coop, hangar, skills: Object.keys(world.skills), combo: world.combo.best,
    world: Object.fromEntries(WORLD_KEYS.map(k => [k, world[k]])),
    players: players.map(p => ({ ...p, lock: null })),
  };
  const there = stored();
  if (there && there.v > VERSION) { held = null; return; } // a newer version's ship: leave it alone, this one lives in memory only
  held = set(RUN_KEY, JSON.stringify(data)) ? id : null;
}

// Is the stored run still ours? Without working storage there is nothing to compare with, so yes.
export function holdsRun() {
  if (held === null) return true;
  const there = stored();
  return !!there && there.id === held;
}
function stored() { try { return JSON.parse(get(RUN_KEY)); } catch (e) { return null; } }
// A run that arrived from another device while this one was busy
export function strangeRun() {
  const there = stored();
  return there && there.id !== held ? loadRun() : null;
}

// The run this tab holds, or the one it has just shown. Never one it knows nothing about.
export function clearRun(shown = null) {
  const there = stored(), id = shown ? shown.id : held;
  held = null;
  if (there && id && there.id === id) set(RUN_KEY, null);
}

const validRoute = (r) => r && LANDSCAPES[r.landscape] && Array.isArray(r.conditions) && r.conditions.every(id => CONDITIONS[id]) && r.pay > 0;

// The run waiting in the hangar, or null. Anything that does not look right counts as no run.
export function loadRun() {
  try {
    const data = JSON.parse(get(RUN_KEY));
    if (!data || data.v !== VERSION || !validRoute(data.world.route) || !data.players.length) return null;
    if (!data.hangar.routes.length || !data.hangar.routes.every(validRoute)) return null;
    if (data.hangar.offer && !data.hangar.offer.every(id => UPGRADE_BY_ID[id])) return null;
    if (data.hangar.visitor && !VISITORS[data.hangar.visitor.id]) data.hangar.visitor = null;
    if (!Object.keys(data.world.mods).every(id => UPGRADE_BY_ID[id])) return null;
    const world = Object.assign(createWorld({ pure: data.world.pure }), data.world);
    world.skills = skillSet(data.skills.filter(id => SKILL_BY_ID[id]));
    world.combo.best = data.combo || 0;
    world.bossDown = world.cleared = true;
    const players = data.players.map(p => Object.assign(createPlayer(p.id, p.x, p.alt, p.shipType), p));
    return { id: data.id, world, players, coop: !!data.coop, hangar: data.hangar };
  } catch (e) {
    return null;
  }
}
