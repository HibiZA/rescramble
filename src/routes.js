// ═══════════════════════════════════════════════════════
// ROUTES - where a run goes next, and what waits there
// A route is one landscape plus conditions. Harder conditions
// pay more salvage. Conditions are multipliers, read with
// routeValue(world, key), so they stack.
// ═══════════════════════════════════════════════════════

import { RUN, ENDLESS, THREAT } from './gameconfig.js';

// Same order as BIOMES in gfx/terrain.js. sky, ridge and ground paint the little picture on the route card.
export const LANDSCAPES = [
  { name: 'DUST CANYON', color: '#ffb066', sky: ['#5b7fa8', '#f0b98a'], ridge: '#a4553a', ground: '#5e2c22' },
  { name: 'FROST RIFT', color: '#a8dcff', sky: ['#35557f', '#cfe6f5'], ridge: '#8fb0cc', ground: '#4b6686' },
  { name: 'EMBER GORGE', color: '#ff7048', sky: ['#1f1218', '#a33a22'], ridge: '#3a2226', ground: '#ff6a2a' },
  { name: 'CRYSTAL HOLLOW', color: '#d99bff', sky: ['#5a3a86', '#ec9ae0'], ridge: '#6d43a4', ground: '#2fae98' },
];

export const CONDITIONS = {
  clear: { name: 'CLEAR SKIES', desc: 'Nothing unusual.', short: 'Nothing unusual', pay: 1 },
  supply: { name: 'SUPPLY LINE', desc: 'Twice as many fuel rocks.', short: 'Fuel rocks x2', pay: 0.8, fuelRocks: 2 },
  armoury: { name: 'ARMOURY', desc: 'Weapons drop more often.', short: 'More weapon drops', pay: 0.8, drops: 2 },

  armoured: { name: 'ARMOURED', desc: 'Enemies have 40% more health.', short: 'Enemy health +40%', pay: 1.5, enemyHp: 1.4 },
  swarming: { name: 'CROWDED', desc: 'Enemies arrive 30% faster.', short: 'Enemies +30%', pay: 1.5, spawns: 1.3 },
  saws: { name: 'SAW FIELD', desc: 'Twice as many saws.', short: 'Saws x2', pay: 1.4, hazards: 2 },
  wild: { name: 'WILD SKY', desc: 'The landscape is twice as dangerous.', short: 'Landscape dangers x2', pay: 1.4, dangers: 2 },
  thinAir: { name: 'THIN AIR', desc: 'Fuel burns 25% faster.', short: 'Fuel burn +25%', pay: 1.4, burn: 1.25 },
  hunted: { name: 'HUNTED', desc: 'Enemy shots are 20% faster.', short: 'Shot speed +20%', pay: 1.5, shotSpeed: 1.2 },
  warlord: { name: 'WARLORD', desc: 'The boss is half again as tough, and drops a second card.', short: 'Boss health +50%, 2 cards', pay: 1.3, bossHp: 1.5, bossCards: 2 },
};
const MILD = ['clear', 'supply', 'armoury'];
const HARSH = Object.keys(CONDITIONS).filter(id => !MILD.includes(id));

export function createRoute(landscape, conditions = ['clear']) {
  return { landscape, conditions, pay: Math.round(conditions.reduce((k, id) => k * CONDITIONS[id].pay, 1) * 10) / 10 };
}
export function routeValue(world, key) {
  const beyond = Math.max(0, world.sector + 1 - RUN.landscapes);
  return world.route.conditions.reduce((k, id) => k * (CONDITIONS[id][key] || 1), 1 + beyond * (ENDLESS[key] || 0) + world.threat * (THREAT[key] || 0));
}
export const routeName = (route) => LANDSCAPES[route.landscape].name;

function draw(pool, n) {
  const left = [...pool], out = [];
  while (out.length < n && left.length) out.push(left.splice(Math.random() * left.length | 0, 1)[0]);
  return out;
}

// Third Route was just learned: one more choice, the others stay
export function addRoute(world, stay) {
  if (!world.skills.thirdRoute || stay.routes.length >= 3) return;
  const route = rollRoutes(world)[2];
  stay.routes.push(stay.rival ? withWarlord(route) : route);
}
// Your rival has woken the boss up
export const withWarlord = (r) => r.conditions.includes('warlord') ? r : createRoute(r.landscape, [...r.conditions.filter(id => id !== 'clear'), 'warlord']);

// The choices for the next landscape, mildest first. A run visits all four before it repeats one.
export function rollRoutes(world) {
  const next = world.sector + 1, endless = next >= RUN.landscapes, count = world.skills.thirdRoute ? 3 : 2;
  let places = LANDSCAPES.map((_, i) => i).filter(i => !world.visited.includes(i));
  if (!places.length) places = LANDSCAPES.map((_, i) => i).filter(i => i !== world.route.landscape);
  const where = draw(places, count);
  return Array.from({ length: count }, (_, i) => {
    const harsh = i + (endless ? 1 : 0); // past the end, nothing is mild any more
    return createRoute(where[i % where.length], harsh ? draw(HARSH, harsh) : draw(MILD, 1));
  });
}
