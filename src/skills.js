// ═══════════════════════════════════════════════════════
// SKILLS - the permanent tree, paid for with salvage
// Mostly new options, not bigger numbers, so the first run is
// a fair fight and the last one still is. A skill only does
// something where its id is checked: world.skills.<id>.
// ═══════════════════════════════════════════════════════

import { PLAYER, RUN, SKILL, SHIP_CONFIGS } from './gameconfig.js';

export const BRANCHES = [
  { id: 'weapons', name: 'WEAPONS', color: '#ff7a5a' },
  { id: 'ship', name: 'SHIP', color: '#5fd8ff' },
  { id: 'salvage', name: 'SALVAGE', color: '#ffb84a' },
];

// Every branch has the same shape. side: -1 left, 0 middle, 1 right. needs: slots before it, any one will do.
const SHAPE = [
  { row: 0, side: 0, needs: [] },
  { row: 1, side: -1, needs: [0] }, { row: 1, side: 1, needs: [0] },
  { row: 2, side: -1, needs: [1] }, { row: 2, side: 1, needs: [2] },
  { row: 3, side: -1, needs: [3] }, { row: 3, side: 1, needs: [4] },
  { row: 4, side: 0, needs: [5, 6] },
  { row: 5, side: 0, needs: [7] },
];

// cards: upgrade ids this skill adds to the pool
const TREE = {
  weapons: [
    { id: 'headStart', name: 'HEAD START', cost: 40, desc: 'Pick a card before every run.' },
    { id: 'stormFront', name: 'STORM FRONT', cost: 60, desc: 'New cards: Conductor and Siphon.', cards: ['conductor', 'siphon'] },
    { id: 'loaded', name: 'LOADED', cost: 110, desc: 'Start every run with Spread 1 and Rapid 1.' },
    { id: 'wingCommand', name: 'WING COMMAND', cost: 90, desc: 'New cards: Wingman and Payload.', cards: ['wingman', 'payload'] },
    { id: 'hardpoints', name: 'HARDPOINTS', cost: 160, desc: 'Being shot no longer costs you a weapon. Saws still strip them.' },
    { id: 'breakaway', name: 'BREAKAWAY', cost: 150, desc: 'New cards: Splinter and Shock Roll.', cards: ['splinter', 'shockroll'] },
    { id: 'widerChoice', name: 'WIDER CHOICE', cost: 180, desc: 'Choose from four cards instead of three.' },
    { id: 'prismCore', name: 'PRISM CORE', cost: 220, desc: 'New cards: Reactor and Resonance.', cards: ['reactor', 'resonance'] },
    { id: 'doubleDown', name: 'DOUBLE DOWN', cost: 350, desc: 'Take two cards after every boss.' },
  ],
  ship: [
    { id: 'tightRoll', name: 'TIGHT ROLL', cost: 40, desc: 'You can barrel roll almost twice as often.' },
    { id: 'fullRack', name: 'FULL RACK', cost: 60, desc: 'Leave every hangar with at least 3 ability charges.' },
    { id: 'plating', name: 'FRESH PLATING', cost: 70, desc: 'Leave every hangar with at least 1 shield.' },
    { id: 'steadyHands', name: 'STEADY HANDS', cost: 110, desc: 'The perfect roll window is half again as long.' },
    { id: 'bigTank', name: 'BIG TANK', cost: 120, desc: 'Carry 20% more fuel.' },
    { id: 'amplifier', name: 'AMPLIFIER', cost: 180, desc: 'Your ship\'s ability is much stronger or lasts longer.' },
    { id: 'spareHull', name: 'SPARE HULL', cost: 180, desc: 'Start every run with one more life.' },
    { id: 'overclock', name: 'OVERCLOCK', cost: 220, desc: 'Overdrive lasts 5 seconds longer and turns up more often.' },
    { id: 'secondWind', name: 'SECOND WIND', cost: 350, desc: 'Once per run, survive what would have killed you.' },
  ],
  salvage: [
    { id: 'magnet', name: 'MAGNET', cost: 40, desc: 'Pickups fly to you from much further away.' },
    { id: 'scavenger', name: 'SCAVENGER', cost: 70, desc: 'All salvage is worth 25% more.' },
    { id: 'reroll', name: 'SECOND LOOK', cost: 70, desc: 'Swap the cards on offer once per landscape.' },
    { id: 'pathfinder', name: 'PATHFINDER', cost: 110, desc: 'An arrow points to hidden gaps, and they are easier to enter.' },
    { id: 'quartermaster', name: 'QUARTERMASTER', cost: 110, desc: 'Weapons and shields drop much more often.' },
    { id: 'fieldRepairs', name: 'FIELD REPAIRS', cost: 150, desc: 'Hangar repairs cost half as much.' },
    { id: 'thirdRoute', name: 'THIRD ROUTE', cost: 150, desc: 'Every hangar offers a third, richer route.' },
    { id: 'lootRun', name: 'LOOT RUN', cost: 220, desc: 'Finish a hidden shortcut to pick a card.' },
    { id: 'dealer', name: 'CARD DEALER', cost: 320, desc: 'Buy one card in every hangar.' },
  ],
};

// ── Ship skills ── three per ship, in order. They only work while you fly that ship.
const SHIP_TREE = [
  [ // SCOUT
    { id: 'recycler', name: 'RECYCLER', cost: 60, desc: 'EMP Blast turns every shot it destroys into fuel.' },
    { id: 'lightTouch', name: 'LIGHT TOUCH', cost: 130, desc: 'Graze shots from almost twice as far away.' },
    { id: 'blackout', name: 'BLACKOUT', cost: 260, desc: 'After an EMP Blast, enemies cannot shoot for 5 seconds. Bosses still can.' },
  ],
  [ // FALCON
    { id: 'ramjet', name: 'RAMJET', cost: 60, desc: 'Every enemy your Sonic Dash destroys gives you fuel.' },
    { id: 'slipstream', name: 'SLIPSTREAM', cost: 130, desc: 'A perfect roll loads an ability charge, at most every 8 seconds.' },
    { id: 'comet', name: 'COMET', cost: 260, desc: 'Enemies destroyed by your Sonic Dash explode in fire.' },
  ],
  [ // FORTRESS
    { id: 'bulwark', name: 'BULWARK', cost: 60, desc: 'Your Wall sends shots back instead of stopping them.' },
    { id: 'deepShields', name: 'DEEP SHIELDS', cost: 130, desc: 'Carry up to 8 shields, and leave every hangar with 3.' },
    { id: 'aftershock', name: 'AFTERSHOCK', cost: 260, desc: 'A breaking shield clears every enemy shot from the sky.' },
  ],
  [ // STRIKER
    { id: 'hotLoad', name: 'HOT LOAD', cost: 60, desc: 'Mega Burst shots pass through enemies and set them on fire.' },
    { id: 'lastStand', name: 'LAST STAND', cost: 130, desc: 'Your guns do 60% more damage while you are on your last life.' },
    { id: 'feeder', name: 'BELT FEED', cost: 260, desc: 'Every 25 kills in one combo load an ability charge.' },
  ],
  [ // PHANTOM
    { id: 'shatter', name: 'SHATTER', cost: 60, desc: 'Everything frozen by Void takes double damage.' },
    { id: 'ghost', name: 'GHOST', cost: 130, desc: 'After losing a life you are untouchable for twice as long.' },
    { id: 'reaper', name: 'REAPER', cost: 260, desc: 'Kills during Void make it last longer.' },
  ],
];
const SHIP_SKILLS = SHIP_TREE.flatMap((list, ship) => list.map((skill, i) => ({
  ...skill, ship, row: i, needs: i ? [list[i - 1].id] : [], color: SHIP_CONFIGS[ship].color,
})));

const TREE_SKILLS = BRANCHES.flatMap((branch, column) => TREE[branch.id].map((skill, i) => ({
  ...skill, branch: branch.id, color: branch.color, column, row: SHAPE[i].row, side: SHAPE[i].side,
  needs: SHAPE[i].needs.map(n => TREE[branch.id][n].id),
})));
export const SKILLS = [...TREE_SKILLS, ...SHIP_SKILLS]; // a skill with a ship belongs on the second page
export const SKILL_BY_ID = Object.fromEntries(SKILLS.map(s => [s.id, s]));

// owned: list of skill ids
export const reachable = (skill, owned) => !skill.needs.length || skill.needs.some(id => owned.includes(id));
export const canBuy = (skill, progress) => (skill.ship === undefined || progress.unlockedShips.includes(skill.ship)) && !progress.skills.includes(skill.id) && reachable(skill, progress.skills) && progress.salvage >= skill.cost;
export const affordable = (progress) => SKILLS.filter(s => canBuy(s, progress)).length;
export const skillSet = (owned) => Object.fromEntries(owned.map(id => [id, true]));

// Hangar prices. ahead: the number of the landscape you are about to fly
export const prices = (world, ahead = world.sector + 2) => ({
  repair: Math.round(RUN.repairCost * ahead * (1 + world.repairs) * (world.skills.fieldRepairs ? 0.5 : 1)),
  dealer: RUN.dealerCost * ahead,
});

// What repairs and the card dealer can take. A pure run only has what it found itself.
export const wallet = (world, progress) => world.pure ? Math.min(progress.salvage, world.banked - world.spent) : progress.salvage;

// One-time effects: at the start of a run, or right away when bought in a hangar.
// Everything else is looked up in world.skills when it matters.
export function applySkill(id, world, players) {
  if (!SKILL_BY_ID[id]) return; // from a newer version of the game
  const { ship } = SKILL_BY_ID[id];
  if (ship !== undefined && ship !== players[0].shipType) return;
  world.skills[id] = true;
  switch (id) {
    case 'headStart': world.headStart = true; break;
    case 'secondWind': world.secondWind = true; break;
    case 'reroll': world.rerolls = Math.max(world.rerolls, 1); break;
    case 'loaded': for (const p of players) { p.spreadLevel = Math.max(p.spreadLevel, 1); p.rapidLevel = Math.max(p.rapidLevel, 1); } break;
    case 'spareHull': for (const p of players) if (p.alive) { p.lives++; p.maxLives++; } break;
    case 'bigTank': for (const p of players) { p.maxFuel = Math.round(p.maxFuel * 1.2); p.fuel = Math.round(p.fuel * 1.2); } break;
    case 'plating': outfit(world, players); break;
    case 'fullRack': case 'deepShields': outfit(world, players); break;
  }
}

export const shieldLimit = (world) => world.skills.deepShields ? SKILL.deepShields : PLAYER.shieldMax;

// What the hangar crew does before every launch
export function outfit(world, players) {
  for (const p of players) {
    if (!p.alive) continue;
    p.fuel = p.maxFuel;
    if (world.skills.fullRack) p.bombs = Math.max(p.bombs, 3);
    if (world.skills.plating) p.shieldHP = Math.max(p.shieldHP, 1);
    if (world.skills.deepShields) p.shieldHP = Math.max(p.shieldHP, SKILL.deepStart);
  }
}
