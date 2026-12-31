import { createEnemy, createPowerUp, createBoss, createHazard, SHIPS } from './entities.js';
import { WORLD_W, WORLD_ALT } from './constants.js';
import { SPAWNING, PACING, SHORTCUT, RUN, CURSE, CROWD, BOSS_BY_LANDSCAPE } from './gameconfig.js';
import { LANDSCAPES, CONDITIONS, createRoute, routeValue, routeName } from './routes.js';
import { applySkill, outfit } from './skills.js';
import { calm } from './dangers.js';
import { scheduleEncounter } from './encounters.js';
import { scheduleShortcut } from './shortcut.js';
import { sfxBossWarning, sfxRest, setMusicIntensity } from './audio.js';
import { createWorldObjects } from './worldobjects.js';

// ── Wave spawner ──
// Continuously spawns enemies in patterns. Difficulty ramps over time.

// Scale enemy HP and speed to the level and the route
export function scaleEnemy(world, e) {
  const d = world.difficulty;
  let hpMult = e.isFuelRock ? 1 : routeValue(world, 'enemyHp');
  if (d >= SPAWNING.hpScaleStart) {
    const over = d - SPAWNING.hpScaleStart;
    hpMult *= 1 + over * SPAWNING.hpScaleRate + over * over * SPAWNING.hpScaleAccel;
  }
  e.hp = e.maxHp = hpMult === 1 ? e.hp : Math.ceil(e.hp * hpMult);
  // Speed scaling
  if (d >= SPAWNING.speedScaleStart) {
    const spdMult = 1 + (d - SPAWNING.speedScaleStart) * SPAWNING.speedScaleRate;
    e.speed *= spdMult;
  }
  return e;
}

// How many extra enemies to add per spawn based on difficulty
function bonusCount(difficulty) {
  return Math.floor(SPAWNING.waveCountBase + difficulty * SPAWNING.waveCountPerLevel);
}

// How many of something may be around right now: enemies, or enemies about to shoot
export function crowdLimit(world, what) {
  const range = CROWD[what][world.sector];
  if (!range) return Infinity;
  const level = world.difficulty - world.sector * SPAWNING.bossEvery, k = Math.max(0, Math.min(1, (level - 1) / (SPAWNING.bossEvery - 2)));
  const most = range[0] + (range[1] - range[0]) * k;
  return Math.round(most * (world.phase === 'surge' ? CROWD.swarm : 1) * (1 + world.threat * CROWD.perThreat));
}

// Find an X position that doesn't overlap existing enemies or recently placed ones
const MIN_SPACING = 58; // minimum distance between enemy centers

function findClearX(world, minX, maxX, placed) {
  const taken = [...placed];
  for (const e of world.enemies) if (e.alive && e.y < 60) taken.push(e.x + e.w / 2);
  let x = 0;
  for (let attempt = 0; attempt < 10; attempt++) {
    x = minX + Math.random() * (maxX - minX);
    if (taken.every(t => Math.abs(x - t) >= MIN_SPACING)) break;
  }
  return x;
}
const randomAlt = (margin = 40) => margin + Math.random() * (WORLD_ALT - margin * 2);

// skills: { id: true } from the tree. A pure run ignores them and plays with every card instead.
export function createWorld({ skills = {}, pure = true, threat = 0, route = createRoute(0) } = {}) {
  return {
    pure,
    threat: pure ? 0 : threat, // see THREAT in gameconfig.js
    skills: pure ? {} : { ...skills },
    route,                // landscape and conditions, see routes.js
    sector: 0,            // landscapes behind you
    visited: [route.landscape],
    bossDown: false,      // the landscape's boss is dead
    cleared: false,       // time for the hangar
    won: false,
    ticks: 0,             // frames flown, unlike gameTimer this never stops for a boss
    salvage: 0,           // found this run
    banked: 0,            // how much of it is already saved
    spent: 0,             // and how much went into this ship
    repairs: 0,           // each one makes the next dearer
    salvageStock: 0,      // chunks the next kills will drop
    salvageStreak: 0, salvageStreakTimer: 0,
    rerolls: 0,
    headStart: false,     // a card to pick before the next launch
    secondWind: false,
    met: [],              // hangar visitors so far, see visitors.js
    blackout: 0,          // frames in which enemies cannot shoot
    aiming: 0, aimLimit: Infinity, // enemies winding up a shot, see CROWD
    picksLeft: 1,         // cards to take from the current offer
    picksOwed: 0,         // and from another one after it
    bonusOffer: false,    // the offer came from a skill, not from a peak
    enemies: [],
    bullets: [],
    powerups: [],
    hazards: [],
    dangers: [],          // what the landscape and the bosses put in the way, see dangers.js
    dangerTimer: 0,
    weather: calm(),
    encounter: null,      // see encounters.js
    encounterAt: 0,
    escort: false,        // a rescued pilot flies with you
    hazardTimer: 0,
    fuelRockTimer: 0,
    spawnTimer: 0,
    gameTimer: 0,         // total frames elapsed
    difficulty: 1,        // ramps up over time
    waveNum: 0,           // current micro-wave
    enemiesKilled: 0,
    nextPowerup: 30,      // kill count for next power-up
    boss: null,           // current boss (null when no boss)
    lastBossLevel: 0,     // last difficulty level that spawned a boss
    bombEffect: null,
    screenFlash: 0,
    hurtFlash: 0,         // red edge flash after taking a hit
    shake: 0,             // screen shake requested this tick
    muzzle: 0,            // muzzle light timer
    hitStop: 0,
    bombSlowMo: 0,
    phase: 'build',       // build -> surge | boss -> rest -> build
    phaseTimer: 0,
    lastPeak: 0,          // last level that triggered a swarm or boss
    offerReady: false,    // upgrade pick should open
    mods: {},             // owned upgrades by id
    combo: { count: 0, timer: 0, best: 0, pulse: 0, lost: 0, tierUp: 0 },
    queue: [],            // delayed chain reactions
    stats: { grazes: 0, perfects: 0, shortcuts: 0, missedGaps: 0 },
    ground: 5,            // how fast the canyon goes by, per tick
    shortcutAt: SHORTCUT.firstDelay + Math.random() * SHORTCUT.spread,
    gap: null,            // hidden gap coming up in the canyon wall
    tunnel: null,         // set while flying the shortcut
    fade: 0,              // cut to black between canyon and tunnel
    banner: null,         // { text, sub, color, timer }
    deathCause: '',
    notice: null,         // short message by the crosshair { text, color, timer }
    graze: null,          // side the last near miss came from { x, alt, timer }
    worldObjects: createWorldObjects(),
  };
}

// ── Pacing ──
// Pressure builds, peaks in a swarm or boss, then the player gets a real break
// and an upgrade pick before the next climb.
function startSurge(world) {
  world.phase = 'surge';
  world.phaseTimer = PACING.surgeWarn + PACING.surgeFrames;
  world.banner = { text: 'SWARM INBOUND', sub: 'HOLD THE LINE', color: '#ff5560', timer: PACING.surgeWarn };
  sfxBossWarning();
  setMusicIntensity(2);
}

// boss: this was the end of the landscape
export function enterRest(world, boss = false) {
  world.phase = 'rest';
  world.phaseTimer = 0;
  world.offerTaken = false;
  world.bossDown = boss;
  if (boss) world.escort = false; // home safe
  world.banner = boss ? { text: `${routeName(world.route)} CLEAR`, sub: 'COLLECT YOUR SALVAGE', color: '#7dffc4', timer: 130 }
    : { text: 'SWARM CLEAR', sub: 'BREATHE', color: '#7dffc4', timer: 110 };
  sfxRest();
  setMusicIntensity(0);
}

// A card outside the usual rhythm, from a skill
export function offerBonus(world) {
  world.offerReady = world.bonusOffer = true;
}

// How many cards the offer that just opened is worth
export function countPicks(world) {
  const pact = world.mods.pact ? CURSE.pactPicks : 0;
  if (world.bonusOffer || !world.bossDown) return 1 + pact;
  return routeValue(world, 'bossCards') + (world.skills.doubleDown ? 1 : 0) + pact;
}

// Called once the player has picked their last card
export function finishOffer(world) {
  world.offerReady = false;
  if (world.bonusOffer) { world.bonusOffer = false; return; }
  world.offerTaken = true;
  world.phaseTimer = 0;
  if (world.bossDown) world.cleared = true;
}

// ── Start of a run ──
export function startRun(world, players) {
  const owned = Object.keys(world.skills);
  world.skills = {};
  for (const id of owned) applySkill(id, world, players);
  world.mods[SHIPS[players[0].shipType || 0].card] = true;
  beginLandscape(world, players);
}

// ── Out of the hangar ── everything about the ship and the run carries over, the canyon is new
export function nextLandscape(world, players, route) {
  world.sector++;
  world.route = route;
  world.visited.push(route.landscape);
  beginLandscape(world, players);
}

function beginLandscape(world, players) {
  const level = world.sector * SPAWNING.bossEvery; // levels keep counting up through the run
  Object.assign(world, {
    enemies: [], bullets: [], powerups: [], hazards: [], queue: [], dangers: [],
    dangerTimer: 0, weather: calm(),
    boss: null, bombEffect: null, gap: null, tunnel: null, notice: null, graze: null,
    phase: 'build', phaseTimer: 0, spawnTimer: 40, hazardTimer: 0, fuelRockTimer: 0,
    gameTimer: level * SPAWNING.difficultyRampFrames, difficulty: level + 1,
    lastPeak: level, lastBossLevel: level,
    bossDown: false, cleared: false, blackout: 0, offerReady: false, offerTaken: false, bonusOffer: false,
    salvageStock: 0, fade: 0, screenFlash: 0, hurtFlash: 0, hitStop: 0, bombSlowMo: 0,
    worldObjects: createWorldObjects(),
  });
  if (world.skills.reroll) world.rerolls = 1;
  outfit(world, players);
  scheduleShortcut(world, SHORTCUT.firstDelay);
  scheduleEncounter(world);
  const alive = players.filter(p => p.alive);
  alive.forEach((p, i) => {
    p.x = p.prevX = WORLD_W / 2 - p.w / 2 + (i - (alive.length - 1) / 2) * 132;
    p.alt = p.prevAlt = WORLD_ALT / 2;
    Object.assign(p, { vx: 0, valt: 0, lock: null, overdrive: 0, speedBoost: 0, rollTimer: 0, rollCooldown: 0, fireCooldown: 0, rocketCooldown: 0, chill: 0, abilityWait: 0 });
    p.invincibleTimer = Math.max(p.invincibleTimer, 60);
  });
  const n = world.sector + 1, { landscape, conditions } = world.route;
  const notes = (world.threat && !world.sector ? [`THREAT ${world.threat}`] : []).concat(conditions.filter(id => id !== 'clear').map(id => CONDITIONS[id].name));
  world.banner = {
    text: LANDSCAPES[landscape].name, color: LANDSCAPES[landscape].color, timer: 130,
    sub: [n <= RUN.landscapes ? `LANDSCAPE ${n} OF ${RUN.landscapes}` : `ENDLESS, LANDSCAPE ${n}`, ...notes].join('   '),
  };
  if (world.headStart) { world.headStart = false; offerBonus(world); }
}

function updateRest(world) {
  world.phaseTimer++;
  if (world.offerTaken) {
    if (world.phaseTimer >= PACING.restAfter) {
      world.phase = 'build';
      world.spawnTimer = 0;
      scheduleShortcut(world, SHORTCUT.firstDelay / 2);
      setMusicIntensity(1);
    }
    return;
  }
  if (world.phaseTimer === 40) {
    for (let i = -1; i <= 1; i++) world.powerups.push(createPowerUp(WORLD_W / 2 + i * 90, 60 - i * 70, WORLD_ALT / 2 + i * 40, 'fuel'));
  }
  const clear = world.enemies.length === 0 && !world.powerups.some(p => p.alive);
  if ((clear && world.phaseTimer >= PACING.restMin) || world.phaseTimer >= PACING.restMax) world.offerReady = true;
}

// Speed of the landscape. Anything attached to the canyon moves at world.ground.
export function updateGround(world, players) {
  let target = 5.2 + Math.min(world.difficulty, 40) * 0.075;
  if (world.tunnel) target = 9.5;
  if (world.phase === 'rest') target -= 1.3;
  if (players.some(p => p.alive && p.overdrive > 0)) target += 9;
  world.ground += (target - world.ground) * 0.05;
}

export function spawnEnemies(world) {
  // The level stands still for a boss, and a boss waits for an encounter to end
  const waiting = world.encounter && world.gameTimer + 1 >= ((world.sector + 1) * SPAWNING.bossEvery - 1) * SPAWNING.difficultyRampFrames;
  if (!world.boss && !world.bossDown && !waiting) world.gameTimer++;

  // Ramp difficulty
  world.difficulty = 1 + Math.floor(world.gameTimer / SPAWNING.difficultyRampFrames);

  if (world.phase === 'rest') { updateRest(world); return; }

  if (world.salvageStreakTimer > 0 && --world.salvageStreakTimer === 0) world.salvageStreak = 0;
  world.salvageStock = Math.min(RUN.salvageStock, world.salvageStock + 1 / RUN.salvageEvery);

  // Hazard spawning: starts at a level set in the config, gets more frequent
  if (world.difficulty >= SPAWNING.hazardStartsAt && !world.encounter && !(world.sector === 0 && world.weather.timer > 0)) {
    world.hazardTimer--;
    if (world.hazardTimer <= 0) {
      const rate = Math.max(SPAWNING.hazardMinRate, SPAWNING.hazardBaseRate - world.difficulty * SPAWNING.hazardRateReduction);
      // Saws are at home in the desert. Elsewhere the landscape has its own ideas
      world.hazardTimer = (rate + Math.random() * rate * 0.5) * (world.route.landscape ? 1.8 : 1) / routeValue(world, 'hazards');
      const x = 30 + Math.random() * (WORLD_W - 60);
      world.hazards.push(createHazard(x - 40, -40, randomAlt(60)));
    }
  }

  // Boss spawn check
  const bossEvery = SPAWNING.bossEvery;
  const bossLevel = Math.floor(world.difficulty / bossEvery) * bossEvery;
  if (bossLevel >= bossEvery && bossLevel > world.lastBossLevel && !world.boss) {
    world.boss = createBoss(bossLevel, routeValue(world, 'bossHp'), BOSS_BY_LANDSCAPE[world.route.landscape]);
    world.lastBossLevel = bossLevel;
    world.lastPeak = Math.max(world.lastPeak, bossLevel);
    world.phase = 'boss';
    world.dangers = [];
    world.banner = { text: 'WARNING', sub: `${world.boss.name} APPROACHING`, color: '#ff44ff', timer: 110 };
    sfxBossWarning();
    setMusicIntensity(2);
    return; // Don't spawn regular enemies on boss spawn frame
  }

  // Swarm check: halfway between bosses
  const peak = Math.floor(world.difficulty / PACING.peakEvery) * PACING.peakEvery;
  if (world.phase === 'build' && peak > world.lastPeak && peak % bossEvery !== 0) {
    world.lastPeak = peak;
    startSurge(world);
  }

  // Fuel rocks: spawn periodically (more often at higher difficulty)
  world.fuelRockTimer--;
  if (world.fuelRockTimer <= 0) {
    world.fuelRockTimer = Math.max(300, 600 - world.difficulty * 15) / routeValue(world, 'fuelRocks');
    const x = findClearX(world, 60, WORLD_W - 60, []);
    const e = createEnemy('fuelRock', x, -40);
    e.pattern = Math.random() > 0.5 ? 'straight' : 'zigzag';
    e.patternData = { amp: 40, ampAlt: 20, freq: 0.012, phase: Math.random() * Math.PI * 2 };
    world.enemies.push(e);
  }

  // Don't spawn during boss fight
  if (world.boss) return;

  let rateMult = (world.encounter ? 1.7 : 1) / routeValue(world, 'spawns');
  if (world.phase === 'surge') {
    if (--world.phaseTimer <= 0) { enterRest(world); return; }
    if (world.phaseTimer > PACING.surgeFrames) return; // the quiet before it hits
    rateMult *= PACING.surgeRateMult;
  }

  const spawnRate = rateMult * Math.max(
    SPAWNING.minRate,
    SPAWNING.baseRate - world.difficulty * SPAWNING.rateReduction
  );

  world.spawnTimer--;
  if (world.spawnTimer > 0) return;
  const before = world.enemies.length, around = world.enemies.reduce((n, e) => n + (e.passed || e.isFuelRock ? 0 : 1), 0);
  const room = crowdLimit(world, 'enemies') - around;
  if (room <= 0) { world.spawnTimer = 15; return; } // enough to look at
  world.spawnTimer = spawnRate + Math.random() * 20 * rateMult;

  // Decide what to spawn based on difficulty
  const roll = Math.random();
  const d = world.difficulty;

  if (d <= 1) {
    spawnSmalls(world, 1);
  } else if (d <= 2) {
    spawnSmalls(world);
  } else if (roll < 0.05 && d >= SPAWNING.spawnerUnlocksAt) {
    spawnSpawner(world);
  } else if (roll < 0.13 && d >= SPAWNING.mineUnlocksAt) {
    spawnMines(world);
  } else if (roll < 0.21 && d >= SPAWNING.shieldedUnlocksAt) {
    spawnShielded(world);
  } else if (roll < 0.28 && d >= SPAWNING.kamikazeUnlocksAt) {
    spawnKamikaze(world);
  } else if (roll < 0.36 && d >= SPAWNING.bigUnlocksAt) {
    spawnBig(world);
  } else if (roll < 0.52 && d >= SPAWNING.mediumUnlocksAt) {
    spawnMedium(world);
  } else if (roll < 0.68 && d >= SPAWNING.smallWaveUnlocksAt) {
    spawnSmallWave(world);
  } else if (roll < 0.78 && d >= SPAWNING.sideEntryUnlocksAt) {
    // Side entry enemies
    spawnSideEntry(world);
  } else {
    spawnSmalls(world);
  }

  // A group that would not fit comes smaller
  if (world.enemies.length - before > room) world.enemies.length = before + room;
  world.waveNum++;
}

function spawnSmalls(world, maxCount) {
  const d = world.difficulty;
  const count = maxCount || (1 + Math.floor(Math.random() * 3) + bonusCount(d));
  const placed = [];
  for (let i = 0; i < count; i++) {
    const x = findClearX(world, 40, WORLD_W - 40, placed);
    placed.push(x);
    const e = scaleEnemy(world, createEnemy('small', x, -20 - i * 50));
    e.pattern = Math.random() > 0.5 ? 'straight' : 'zigzag';
    e.patternData = { amp: 30 + Math.random() * 45, ampAlt: 15 + Math.random() * 40, freq: 0.012 + Math.random() * 0.012, phase: Math.random() * Math.PI * 2 };
    world.enemies.push(e);
  }
}

function spawnSmallWave(world) {
  const d = world.difficulty;
  const count = 4 + Math.floor(Math.random() * 4) + bonusCount(d);
  // A flying V, leader in front, banking as one
  const baseX = 150 + Math.random() * (WORLD_W - 300), baseAlt = randomAlt(80);
  const swing = (Math.random() - 0.5) * 120, phase = Math.random() * Math.PI * 2;
  for (let i = 0; i < count; i++) {
    const wing = Math.ceil(i / 2), side = i % 2 ? 1 : -1;
    const e = scaleEnemy(world, createEnemy('small', baseX + side * wing * 44, -20 - wing * 34, baseAlt + wing * 14));
    e.pattern = 'vformation';
    e.patternData = { swing, phase, originX: e.x };
    world.enemies.push(e);
  }
}

function spawnMedium(world) {
  const d = world.difficulty;
  const x = 60 + Math.random() * (WORLD_W - 120);
  const e = scaleEnemy(world, createEnemy('medium', x, -40));
  e.pattern = Math.random() > 0.5 ? 'zigzag' : 'straight';
  e.patternData = { amp: 50, ampAlt: 30, freq: 0.015, phase: Math.random() * Math.PI * 2 };
  world.enemies.push(e);
}

function spawnBig(world) {
  const d = world.difficulty;
  const x = 100 + Math.random() * (WORLD_W - 200);
  const e = scaleEnemy(world, createEnemy('big', x, -60));
  e.pattern = 'zigzag';
  e.patternData = { amp: 80, ampAlt: 35, freq: 0.01, phase: 0 };
  world.enemies.push(e);
}

function spawnShielded(world) {
  const d = world.difficulty;
  const x = 60 + Math.random() * (WORLD_W - 120);
  const e = scaleEnemy(world, createEnemy('shielded', x, -40));
  e.pattern = Math.random() > 0.5 ? 'zigzag' : 'straight';
  e.patternData = { amp: 40, ampAlt: 40, freq: 0.018, phase: Math.random() * Math.PI * 2 };
  world.enemies.push(e);
}

function spawnKamikaze(world) {
  const d = world.difficulty;
  const count = 1 + Math.floor(Math.random() * 2) + Math.floor(bonusCount(d) / 2);
  const placed = [];
  for (let i = 0; i < count; i++) {
    const x = findClearX(world, 40, WORLD_W - 40, placed);
    placed.push(x);
    const e = scaleEnemy(world, createEnemy('kamikaze', x, -20 - i * 60));
    world.enemies.push(e);
  }
}

function spawnSpawner(world) {
  const d = world.difficulty;
  const x = 80 + Math.random() * (WORLD_W - 160);
  const e = scaleEnemy(world, createEnemy('spawner', x, -60));
  e.pattern = 'straight';
  world.enemies.push(e);
}

function spawnMines(world) {
  const d = world.difficulty;
  const count = 2 + Math.floor(Math.random() * 3) + Math.floor(bonusCount(d) / 2);
  const placed = [];
  for (let i = 0; i < count; i++) {
    const x = findClearX(world, 40, WORLD_W - 40, placed);
    placed.push(x);
    const e = scaleEnemy(world, createEnemy('mine', x, -20 - i * 70));
    world.enemies.push(e);
  }
}

function spawnSideEntry(world) {
  const d = world.difficulty;
  const fromLeft = Math.random() > 0.5;
  const count = 2 + Math.floor(Math.random() * 3) + bonusCount(d);
  const targetX = 80 + Math.random() * (WORLD_W - 160), alt = randomAlt(70);
  for (let i = 0; i < count; i++) {
    const x = fromLeft ? -160 - i * 46 : WORLD_W + 120 + i * 46;
    const e = scaleEnemy(world, createEnemy('small', x, 120 + Math.random() * 60, alt + i * 12 - count * 6));
    e.pattern = fromLeft ? 'leftEntry' : 'rightEntry';
    e.patternData = { targetX: targetX, entered: false };
    world.enemies.push(e);
  }
}
