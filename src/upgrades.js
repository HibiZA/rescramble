// ═══════════════════════════════════════════════════════
// UPGRADES - the cards: pick one after every swarm and boss.
// They last until the run ends. Some have to be unlocked in
// the skill tree before they turn up (see skills.js).
// Each has one or two tags. Many react to other tags, so two
// ordinary picks can turn into something ridiculous.
// Behaviour lives in combat.js and physics.js, keyed by id.
// ═══════════════════════════════════════════════════════

import { SKILLS } from './skills.js';
import { CURSE, SKILL } from './gameconfig.js';

export const TAGS = {
  FIRE:  '#ff7a2a',
  OIL:   '#c9a15a',
  VOLT:  '#6fc8ff',
  BLAST: '#ff4f6d',
  GUN:   '#e8eefc',
  FUEL:  '#ffc53d',
  COMBO: '#ff6be0',
  PRISM: '#7dffc4',
  CURSE: '#ff3d6a',
};

// needs: only offered once you own one of these ids (never a dead card)
// likes: tags this card works with, used to highlight synergies
export const UPGRADES = [
  { id: 'incendiary', name: 'INCENDIARY', tags: ['FIRE'], likes: ['OIL', 'BLAST'],
    desc: 'Your shots set enemies on fire.' },
  { id: 'oil', name: 'OIL SLICK', tags: ['OIL'], likes: ['FIRE', 'VOLT'],
    desc: 'Shots coat enemies: slower, and fire does triple damage.' },
  { id: 'wildfire', name: 'WILDFIRE', tags: ['FIRE'], likes: ['FIRE', 'OIL'], needs: ['incendiary', 'conductor'],
    desc: 'Burning enemies spread the fire when they die.' },
  { id: 'tesla', name: 'TESLA', tags: ['VOLT'], likes: ['VOLT', 'OIL'],
    desc: 'Every kill arcs lightning to 2 nearby enemies.' },
  { id: 'conductor', name: 'CONDUCTOR', tags: ['VOLT', 'FIRE'], likes: ['OIL', 'VOLT'], needs: ['tesla', 'grazecoil', 'reactor', 'shockroll'],
    desc: 'Lightning hits 2 more targets and ignites oil.' },
  { id: 'grazecoil', name: 'GRAZE COIL', tags: ['VOLT'], likes: ['VOLT'],
    desc: 'Near misses zap the closest enemy.' },
  { id: 'warheads', name: 'WARHEADS', tags: ['BLAST'], likes: ['FIRE'],
    desc: 'Kills explode. Burning kills explode twice as big.' },
  { id: 'barrier', name: 'BARRIER', tags: ['BLAST'], likes: [],
    desc: 'Regrow a shield every 12s. Shields burst when hit.' },
  { id: 'pierce', name: 'RAILGUN', tags: ['GUN'], likes: ['FIRE', 'OIL'],
    desc: 'Shots punch through the first two enemies.' },
  { id: 'seeker', name: 'SEEKER', tags: ['GUN'], likes: ['GUN'],
    desc: 'Shots bend toward enemies.' },
  { id: 'wingman', name: 'WINGMAN', tags: ['GUN'], likes: ['GUN', 'FIRE', 'OIL'],
    desc: 'A drone fights beside you with all your shot effects.' },
  { id: 'payload', name: 'PAYLOAD', tags: ['BLAST', 'GUN'], likes: ['GUN', 'FIRE'],
    desc: 'Every sixth shot is a rocket.' },
  { id: 'splinter', name: 'SPLINTER', tags: ['GUN'], likes: ['FIRE', 'OIL', 'BLAST'],
    desc: 'Kills throw two shards at the enemies behind.' },
  { id: 'shockroll', name: 'SHOCK ROLL', tags: ['VOLT', 'COMBO'], likes: ['OIL', 'VOLT'],
    desc: 'A barrel roll zaps the 3 closest enemies.' },
  { id: 'siphon', name: 'SIPHON', tags: ['FUEL'], likes: ['FIRE', 'VOLT'], needs: ['incendiary', 'tesla', 'grazecoil', 'reactor', 'shockroll'],
    desc: 'Burning or shocked kills give 4x fuel.' },
  { id: 'octane', name: 'HIGH OCTANE', tags: ['FUEL', 'FIRE'], likes: ['FUEL'],
    desc: 'Above 60% fuel, your shots do 1.5x damage.' },
  { id: 'reactor', name: 'REACTOR', tags: ['FUEL', 'VOLT'], likes: ['VOLT'],
    desc: 'Abilities cost half the fuel and shock 6 enemies.' },
  { id: 'adrenaline', name: 'ADRENALINE', tags: ['COMBO'], likes: ['COMBO'],
    desc: 'Combos last 1s longer and speed up your guns.' },
  { id: 'resonance', name: 'RESONANCE', tags: ['PRISM'], likes: Object.keys(TAGS),
    desc: 'Damage x1.15 for every different tag you own.' },
];

// ── Cursed ── worth more than any other card, and it costs you. Now and then one is on the table.
export const CURSED = [
  { id: 'glass', name: 'GLASS CANNON', desc: 'Your shots do double damage.', price: 'Every hit costs two lives.' },
  { id: 'redline', name: 'REDLINE', desc: 'Your guns fire 50% faster.', price: 'You burn 35% more fuel.' },
  { id: 'pact', name: 'BLOOD PACT', desc: 'Take one more card every time.', price: 'Lose a life for good, now.' },
  { id: 'lodestone', name: 'LODESTONE', desc: 'Grazes give triple fuel and zap 3 enemies.', price: 'Enemy shots bend toward you.' },
  { id: 'unstable', name: 'UNSTABLE CORE', desc: 'Your ability is free, every 8 seconds.', price: 'Your tank is 30% smaller.' },
].map(c => ({ ...c, tags: ['CURSE'], likes: [], cursed: true }));

// One the pilot does not own and can pay for
export function curseFor(world, players) {
  const lead = players && players.find(p => p.alive);
  const left = CURSED.filter(c => !world.mods[c.id] && (c.id !== 'pact' || (lead && lead.lives > 1 && lead.maxLives > 1)));
  return left[Math.random() * left.length | 0];
}

// In the pool from the first run. The skill tree adds the rest.
const LOCKED = new Set(SKILLS.flatMap(s => s.cards || []));
export function cardPool(world) {
  if (world.pure) return UPGRADES; // pure runs are the same for everyone
  const open = new Set(SKILLS.flatMap(s => (world.skills[s.id] && s.cards) || []));
  return UPGRADES.filter(u => !LOCKED.has(u.id) || open.has(u.id));
}

// Offered only when fewer than three real upgrades are left
const FILLERS = [
  { id: 'repair', name: 'REPAIR', tags: ['BLAST'], likes: [], filler: true, desc: 'Win back one life.' },
  { id: 'refuel', name: 'FULL TANK', tags: ['FUEL'], likes: [], filler: true, desc: 'Fill your fuel to the top.' },
  { id: 'charges', name: 'CHARGES', tags: ['COMBO'], likes: [], filler: true, desc: 'Gain three free ability charges.' },
];

export const UPGRADE_BY_ID = Object.fromEntries([...UPGRADES, ...CURSED, ...FILLERS].map(u => [u.id, u]));

export function ownedTags(world) {
  const tags = new Set();
  for (const id in world.mods) for (const t of UPGRADE_BY_ID[id].tags) tags.add(t);
  return tags;
}

// Name of an owned upgrade this card works with, or null
export function synergyWith(world, up) {
  for (const id in world.mods) {
    const own = UPGRADE_BY_ID[id];
    if (own.id === up.id) continue;
    if (own.tags.some(t => up.likes.includes(t)) || up.tags.some(t => own.likes.includes(t))) return own.name;
  }
  return null;
}

const available = (world) => cardPool(world).filter(u => !world.mods[u.id] && (!u.needs || u.needs.some(n => world.mods[n])));
export const cardsLeft = (world) => available(world).length > 0;

// players: only needed so a curse can be on offer
export function rollUpgrades(world, players = null, count = world.skills.widerChoice ? 4 : 3) {
  const pool = available(world);
  const picks = [];
  while (picks.length < count && pool.length) {
    // Never three of the same type
    const sameTag = picks.map(u => u.tags[0]).find((t, i, all) => all.indexOf(t) !== i) || null;
    const options = pool.filter(u => u.tags[0] !== sameTag);
    if (!options.length) break;
    const weights = options.map(u => synergyWith(world, u) ? 1.7 : 1);
    let roll = Math.random() * weights.reduce((a, b) => a + b, 0);
    let i = 0;
    while (i < options.length - 1 && (roll -= weights[i]) > 0) i++;
    picks.push(options[i]);
    pool.splice(pool.indexOf(options[i]), 1);
  }
  for (const f of FILLERS) if (picks.length < count) picks.push(f);
  // Never before the first launch
  if (players && world.ticks > 0 && Math.random() < CURSE.chance) {
    const curse = curseFor(world, players);
    if (curse) picks[picks.length - 1] = curse;
  }
  return picks;
}

export function applyUpgrade(world, players, up) {
  if (up.filler) {
    for (const p of players) {
      if (!p.alive) continue;
      if (up.id === 'repair') p.lives = Math.min(p.lives + 1, p.maxLives);
      if (up.id === 'refuel') p.fuel = p.maxFuel;
      if (up.id === 'charges') p.bombs = Math.min(p.bombs + 3, 5);
    }
    return;
  }
  world.mods[up.id] = true;
  for (const p of players) {
    if (up.id === 'pact') { p.maxLives = Math.max(1, p.maxLives - 1); p.lives = Math.max(p.alive ? 1 : 0, p.lives - 1); }
    if (up.id === 'unstable') { p.maxFuel = Math.round(p.maxFuel * CURSE.unstableTank); p.fuel = Math.min(p.fuel, p.maxFuel); }
  }
}

// Multiplier on all shot damage from upgrades
export function shotDamageMult(world, player) {
  let m = 1;
  if (world.mods.octane && player.fuel / player.maxFuel > 0.6) m *= 1.5;
  if (world.mods.glass) m *= 2;
  if (world.skills.lastStand && player.lives === 1) m *= SKILL.lastStand;
  if (world.mods.resonance) m *= Math.pow(1.15, ownedTags(world).size);
  return m;
}
