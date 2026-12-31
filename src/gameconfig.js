// ═══════════════════════════════════════════════════════
// GAME BALANCE CONFIG
// All tunable gameplay values in one place.
// Tweak these to balance difficulty, ships, and damage.
// ═══════════════════════════════════════════════════════

// ── Player Base Stats ──
export const PLAYER = {
  baseSpeed: 4.6,            // sideways and vertical speed, units per tick
  steer: 0.24,               // how quickly the ship reaches that speed (0-1)
  bulletSpeed: 11,           // units per tick
  fireRate: 8,               // frames between shots (lower = faster)
  aimAssist: 30,             // shots bend toward a target this close to the crosshair
  aimPull: 0.35,             // how hard they bend
  rocketFireRate: 24,        // frames between rocket shots (3x bullet rate)
  rocketAoeRadius: 100,      // explosion radius
  rocketAoeInnerDmg: 3,      // damage at center of explosion
  rocketAoeMidDmg: 2,        // damage at mid range
  rocketAoeOuterDmg: 1,      // damage at edge
  startLives: 3,
  hitboxW: 28,               // width, length and height of the part that can be hit
  hitboxH: 30,
  hitboxV: 18,
  invincFrames: 120,         // invincibility frames after being hit
  speedBoostAmount: 2,       // extra speed when speed-boosted
  speedBoostDuration: 600,   // frames
  shieldMax: 5,              // max shield HP
  spreadMaxLevel: 3,          // max spread level (LV1=3, LV2=5, LV3=7 bullets)
  rapidMaxLevel: 2,           // max rapid level (LV1=half, LV2=third cooldown)
};

// ── Ship Configs ──
// Each ship overrides base stats. All keys are optional (defaults to base).
export const SHIP_CONFIGS = [
  {
    name: 'SCOUT',
    color: '#19f0d0',
    card: 'grazecoil',           // every ship starts with a card of its own
    ability: '-20% fuel burn',
    unlock: 'Always available',
    unlockCheck: () => true,
    fuelBurnMult: 0.8,           // burns 20% less fuel
    bombName: 'EMP BLAST',
    bombDesc: 'Destroy bullets + damage all',
  },
  {
    name: 'FALCON',
    color: '#ffc23d',
    card: 'shockroll',
    ability: '+50% speed, kill rush',
    unlock: 'Score 5000+',
    unlockCheck: (p) => p.highScore >= 5000,
    speedMult: 1.5,
    killSpeedFrames: 20,         // brief speed burst on kill
    bombName: 'SONIC DASH',
    bombDesc: 'Dash + damage on contact',
  },
  {
    name: 'FORTRESS',
    color: '#5aa2ff',
    card: 'barrier',
    ability: '+1 dmg, +2 shield, slow',
    unlock: 'Reach LV15',
    unlockCheck: (p) => p.maxDifficulty >= 15,
    speedMult: 0.7,
    startShield: 2,
    startLives: 4,
    damageBonus: 1,              // +1 damage per bullet
    bombName: 'WALL',
    bombDesc: 'Shield wall blocks bullets 5s',
  },
  {
    name: 'STRIKER',
    color: '#ff5560',
    card: 'payload',
    ability: 'Spread2+rapid, 2 lives',
    unlock: '500 total kills',
    unlockCheck: (p) => p.totalKills >= 500,
    startSpread: 2,
    startRapid: 1,
    startLives: 2,               // glass cannon
    bombName: 'MEGA BURST',
    bombDesc: '20 bullets all directions',
  },
  {
    name: 'PHANTOM',
    color: '#b57bff',
    card: 'tesla',
    ability: 'Kills pause fuel drain',
    unlock: 'Reach LV25',
    unlockCheck: (p) => p.maxDifficulty >= 25,
    speedMult: 1.1,
    fuelPauseOnKill: 30,         // frames of fuel drain immunity per kill
    bombName: 'VOID',
    bombDesc: 'Freeze enemies 3s + invisible',
  },
];

// ── Enemy Configs ──
// hitboxW/V/H: width, height and length. holds: frames spent circling at mid range
// before breaking off, for enemies that stay and fight.
export const ENEMIES = {
  small: {
    hp: 1,
    speed: 2.0,
    score: 10,
    fires: true,
    hitboxW: 46,
    hitboxH: 30,
    fireCooldownMin: 130,
    fireCooldownMax: 380,
    hitboxV: 36,
  },
  medium: {
    hp: 3,
    speed: 1.8,
    score: 25,
    fires: true,
    hitboxW: 78,
    hitboxH: 36,
    fireCooldownMin: 90,
    fireCooldownMax: 170,
    hitboxV: 54,
    holds: 360,
  },
  big: {
    hp: 6,
    speed: 1.4,
    score: 50,
    fires: true,
    hitboxW: 112,
    hitboxH: 50,
    fireCooldownMin: 80,
    fireCooldownMax: 150,
    hitboxV: 78,
    holds: 540,
  },
  shielded: {
    hp: 4,
    speed: 1.5,
    score: 40,
    fires: true,
    hasShield: true,
    shieldHP: 2,
    hitboxW: 82,
    hitboxH: 40,
    fireCooldownMin: 80,
    fireCooldownMax: 150,
    hitboxV: 62,
    holds: 420,
  },
  kamikaze: {
    hp: 1,
    speed: 0,
    score: 15,
    fires: false,
    isKamikaze: true,
    hitboxW: 42,
    hitboxH: 34,
    fireCooldownMin: 0,
    fireCooldownMax: 0,
    hitboxV: 42,
  },
  spawner: {
    hp: 8,
    speed: 1.2,
    score: 75,
    fires: false,
    isSpawner: true,
    spawnRate: 180,
    hitboxW: 98,
    hitboxH: 40,
    fireCooldownMin: 0,
    fireCooldownMax: 0,
    hitboxV: 92,
    holds: 720,
  },
  mine: {
    hp: 1,
    speed: 1.6,
    score: 5,
    fires: false,
    isStationary: true,
    explosionRadius: 112,       // proximity that lights the fuse,
    fuse: 26,                  // frames of warning between trigger and blast,
    blastDamage: 3,            // damage to other enemies caught in the blast
    hitboxW: 48,
    hitboxH: 44,
    fireCooldownMin: 0,
    fireCooldownMax: 0,
    hitboxV: 48,
  },
  fuelRock: {
    hp: 3,
    speed: 1.5,
    score: 5,
    fires: false,
    isFuelRock: true,
    hitboxW: 62,
    hitboxH: 46,
    fireCooldownMin: 0,
    fireCooldownMax: 0,
    hitboxV: 56,
  },
};

// ── Boss Config ──
// Every attack is wind-up -> strike -> recover. The boss takes bonus damage
// while recovering, so reading the wind-up pays off.
export const BOSS = {
  baseHp: 40,
  hpPerLevel: 14,
  hpPerLevelSq: 3.4,         // keeps pace with stacked upgrades: LV10 520, LV20 1680, LV30 3520
  speed: 0.8,
  baseScore: 500,
  scorePerLevel: 30,
  targetY: 190,              // how far down the canyon it hovers
  idleFrames: 22,
  recoverFrames: 45,
  recoverDamageMult: 2,
  enrageBelow: 0.35,         // HP ratio where idle time halves
  // each attack has its own tell
  windup: { spread: 38, aimed: 46, ring: 54, icefall: 34, freeze: 56, dive: 36, charge: 54, spit: 32, mirror: 40, sweep: 54 },
  // Soft limit on damage: past this share of its health in a short time, the rest counts for less.
  // Without it the strongest builds end a fight before the boss has done anything.
  heatLimit: 0.05, heatCool: 0.0009, heatMult: 0.3,
  diveHalf: 58,              // half the width of what comes up out of the ground
  aimLockFrames: 14,         // aim stops tracking this long before firing
  wallShots: 9,              // spread: a line of shots, flat (fly over or under) then upright
  hoopShots: 16,             // ring: a hoop to stay inside of
  hoopRadius: 68,
  // Size thresholds
  mediumAt: 20,              // unlocks the ring attack
  largeAt: 30,
};

// Which boss guards which landscape. hp: share of the usual health. from: smallest tier that uses an attack.
export const BOSS_BY_LANDSCAPE = ['dreadnought', 'whiteout', 'cindermaw', 'mirror'];
export const BOSS_KINDS = {
  dreadnought: { name: 'DREADNOUGHT', attacks: ['spread', 'aimed', 'ring'], from: { ring: 2 }, hp: 1, width: 1 },
  whiteout: { name: 'WHITEOUT', attacks: ['icefall', 'aimed', 'freeze'], hp: 0.72, width: 0.95,
    armor: 0.28, exposed: 240 },            // armour as a share of its health, and how long it stays open without
  cindermaw: { name: 'CINDERMAW', attacks: ['charge', 'spit', 'dive'], hp: 0.85, width: 0.62, recover: 95 },
  mirror: { name: 'THE MIRROR', attacks: ['mirror', 'sweep', 'ring'], hp: 0.85, width: 0.8, recover: 100 },
};

// ── Landscape dangers ── see dangers.js. every: frames between them, count + perLandscape: how many at once
export const DANGER = {
  firstLandscapeFrom: 6, laterFrom: 2,      // level of a landscape at which its own danger begins
  storm: { every: 1100, length: 600, push: 1.5, aimBlur: 2.2, count: 1, perLandscape: 0 },
  icicle: { every: 330, count: 2, perLandscape: 0.7, warn: 52, speed: 15, radius: 22 },
  geyser: { every: 300, count: 2, perLandscape: 0.6, radius: 34, topMin: 120, topMax: 230, damage: 5 },
  crystal: { every: 330, count: 2, perLandscape: 0.6, speed: 2.5, radius: 34, hp: 7, refract: 0.8, fuelChance: 0.3 },
  frost: { life: 190, limit: 64 },          // limit: about a second inside
};

// ── Encounters ── see encounters.js
export const ENCOUNTER = { chance: 0.65, raiders: 4, allyHp: 26, bountyHp: 9, bountyFrames: 840, escortDamage: 1 };

// ── Visitors ── see visitors.js
export const VISITOR = { chance: 0.65 };

// ── Cursed cards ── how often one takes the last place in an offer
export const CURSE = { chance: 0.16, pactPicks: 1, redlineRate: 1.5, redlineBurn: 1.35, unstableTank: 0.7, unstableCooldown: 480, lodePull: 0.035 };

// ── Bullet Damage ──
export const DAMAGE = {
  playerBullet: 1,            // normal shot
  rocketDirect: 3,            // rocket direct hit
  enemyBulletToPlayer: 1,     // (lives, not HP)
};

// ── Spawning ──
export const SPAWNING = {
  baseRate: 80,               // frames between spawns at start
  minRate: 6,                 // minimum frames between spawns (much faster at high levels)
  rateReduction: 4,           // frames reduced per difficulty level
  difficultyRampFrames: 600,  // frames per difficulty level (~10s)
  // Enemy HP scaling: enemies get tougher at higher levels
  hpScaleStart: 10,           // difficulty level where HP scaling begins
  hpScaleRate: 0.13,          // +13% HP per level above hpScaleStart
  hpScaleAccel: 0.007,        // extra HP per level squared, so no build stays safe forever
  // Enemy speed scaling
  speedScaleStart: 15,
  speedScaleRate: 0.05,       // +5% speed per level above speedScaleStart
  // Spawn count scaling: more enemies per wave at higher levels
  waveCountBase: 1,           // base extra enemies per spawn
  waveCountPerLevel: 0.2,     // extra enemies per difficulty level (fractional, floored)
  // Difficulty thresholds for enemy types. One new thing at a time in the first landscape:
  // disks, formations, the swarm, sandstorms (see DANGER), darts from the side and chasers, saws and shields, gunships and mines
  mediumUnlocksAt: 3,
  smallWaveUnlocksAt: 4,
  sideEntryUnlocksAt: 7,
  kamikazeUnlocksAt: 7,
  shieldedUnlocksAt: 8,
  bigUnlocksAt: 9,
  mineUnlocksAt: 9,
  spawnerUnlocksAt: 11,
  // Boss
  bossEvery: 10,
  // Hazards
  hazardStartsAt: 8,
  hazardBaseRate: 600,
  hazardRateReduction: 30,
  hazardMinRate: 120,         // more frequent hazards at high levels
};

// ── Crowding ── how much may come at you at once, so there is always time to see it.
// Each landscape goes from its first to its second number as its levels go by. Past the list there is no limit.
export const CROWD = {
  enemies: [[2, 7], [7, 14], [13, 24]],  // in front of you at the same time
  aiming: [[1, 2], [2, 4], [4, 7]],      // winding up a shot at the same time
  swarm: 1.6,                            // a swarm may bring this much more
  perThreat: 0.15,                       // and each threat level this much
  // Fewer kills would mean less fuel and fewer weapons, so in the first landscapes each is worth more
  firstBurn: 0.8,
  drops: [2.2, 1.4],
};

// ── Powerup ──
export const POWERUPS = {
  bombDropChance: 0.1,        // 10% chance a powerup is a bomb instead
};

// ── Enemy Bullet ──
export const ENEMY_BULLET = {
  speed: 3.6,
  speedPerLevel: 0.05,       // faster shots later on, up to maxSpeed
  maxSpeed: 6,
  ratePerLevel: 0.02,       // and more of them: each level shortens the pause between shots
  minPause: 0.33,             // down to this share of it
  leadFrom: 8,               // from this level on, enemies aim ahead of your movement
  aimError: 26,              // how far off target a normal shot may be
  minRange: 190,             // enemies hold fire when closer than this
};

// ── Fuel ──
export const FUEL = {
  maxFuel: 1000,
  startFuel: 1000,
  burnRate: 0.5,              // base fuel consumed per tick (~33 seconds to empty)
  burnRateScaleStart: 8,      // difficulty level where burn rate starts increasing
  burnRateScale: 0.012,        // extra burn per tick per difficulty level above scaleStart
  fuelPerKill: 5,             // fuel restored per enemy kill
  fuelPickupAmount: 80,       // fuel from pickup item
  // Reserved: adaptive algorithm in physics.js controls fuel pickup chance
  fuelPickupChance: 0.08,     // 8% base chance in adaptive algorithm
  warningThreshold: 0.25,     // flash warning below 25%
  reserve: 0.4,               // running dry costs a life and leaves this much, the last life has no reserve
};

// ── Hazard ──
export const HAZARD = {
  speedMin: 4,
  speedMax: 6,
  driftMin: 1,               // sideways and vertical drift
  driftMax: 3,
  size: 104,
  depth: 24,
};

// ═══════════════════════════════════════════════════════
// GAME FEEL SYSTEMS
// ═══════════════════════════════════════════════════════

// ── Combo meter ── hits hold the timer, kills refill it and raise the multiplier
export const COMBO = {
  window: 120,                    // frames until the combo dies (2s)
  tiers: [0, 5, 15, 35, 70],      // kills needed for x1, x2, x3, x4, x5
  hitHold: 0.5,                   // a non-lethal hit tops the timer up to this ratio
};

// ── Graze ── near misses pay fuel. The safe route always works, the brave one pays more
export const GRAZE = {
  margin: 30,                     // distance outside the hitbox that counts as a graze
  fuel: 9,
  score: 5,
};

// ── Barrel roll ── sloppy timing knocks shots away, perfect timing sends them back
export const ROLL = {
  frames: 26,
  cooldown: 42,                   // frames before the next roll, waived after a perfect one
  dash: 1.8,                      // sideways speed boost for the first half
  guard: 12,                      // shots this close to a hit are knocked away
  perfectFrames: 6,               // a shot arriving this soon after the press is perfect (100 ms)
  perfectRadius: 66,              // everything this close goes back
  reflectDamage: 8,
  fuel: 40,
  score: 40,
};

// ── Hidden shortcut ──
export const SHORTCUT = {
  firstDelay: 700,                // frames into a run or climb before one may appear
  spread: 900,
  quietFrames: 560,               // never this close to a swarm or boss
  gapStart: -1150,                // how far down the canyon the gap comes into being
  gapInset: 8,                    // how far outside the corridor it sits
  reachX: 48, reachAlt: 46,       // how close you have to be to slip in
  chimeAt: -420,
  frames: 600,                    // length of the tunnel
  clearFrames: 170,               // no slabs in the last stretch, only loot
  slabEvery: 74,
  slabStart: -760,
  slabOverlap: 32,                // slabs reach this far past the middle, so sitting still never works
  slabGrace: 8,                   // scraping an edge is forgiven
  tunnelRadius: 118,              // how far from the middle you can fly
  score: 300,
};

// ── Ability cost ── stored charges are free, after that abilities burn fuel
export const ABILITY = {
  fuelCost: 250,
  fuelReserve: 50,                // refuse if it would leave less than this
};

// ── Overdrive ── rare power spike: hunter for 10 seconds
export const OVERDRIVE = {
  duration: 600,
  warnFrames: 180,                // blink + beep for the last 3s
  ramDamage: 12,
  ramReach: 46,                   // extra reach when ramming
  shotDamage: 2,                  // shots hit harder too
  rush: 4,                        // everything ahead comes at you this much faster
  dropChance: 0.06,               // share of power-up drops that become overdrive
  pityDrops: 14,                  // guaranteed after this many ordinary drops
  minDifficulty: 4,
};

// ── Telegraphs ──
export const TELEGRAPH = {
  enemyCharge: 34,                // frames an enemy glows before it shoots
  hazardWarn: 48,                 // frames a lane is marked before a hazard enters
};

// ── Pacing ── build -> peak (swarm or boss) -> rest + upgrade pick
export const PACING = {
  peakEvery: 5,                   // levels between peaks; every other one is a boss
  surgeWarn: 100,                 // quiet frames before a swarm hits
  surgeFrames: 600,
  surgeRateMult: 0.5,
  restMin: 130,                   // frames before the upgrade pick may open
  restMax: 420,                   // opens by now even if stragglers remain
  restAfter: 130,                 // quiet frames after picking
  restFuelMult: 0.25,             // fuel burn while resting
};

// ── The run ── four landscapes, each ends with a boss and a stop in the hangar
export const RUN = {
  landscapes: 4,                  // clear this many to win; after that it goes on for as long as you do
  winScore: 10000,
  winSalvage: 150,
  // Salvage is paced by time, not kills, so a build that clears the screen does not also break the economy
  salvageEvery: 190,              // frames of fighting for each chunk
  salvageStock: 4,                // chunks waiting for a kill to drop them, at most
  salvageValue: 1,                // worth of a chunk in the first landscape
  salvageGrowth: 0.7,             // and this much more in each one after it
  bossChunks: 8,
  bossChunkMult: 2,
  tunnelChunkMult: 2,
  repairCost: 30,                 // one life, times the number of the landscape ahead, and again for every repair this run
  dealerCost: 50,                 // one card, times the number of the landscape ahead
};

// ── Endless ── added once per landscape past the last, on top of the rising level
export const ENDLESS = { enemyHp: 0.6, bossHp: 0.8, spawns: 0.1, fireRate: 0.1, shotSpeed: 0.06, burn: 0.14 };

// ── Threat ── opens one step per win, chosen on the menu. Added once per step.
export const THREAT = { max: 5, enemyHp: 0.4, bossHp: 0.4, fireRate: 0.15, shotSpeed: 0.07, burn: 0.08, hazards: 0.2, dangers: 0.15, pay: 0.25, score: 0.2 };

// ── What the skills are worth ── (see skills.js)
export const SKILL = {
  tightRollCooldown: 12,          // instead of ROLL.cooldown
  steadyFrames: 9,                // instead of ROLL.perfectFrames
  magnetReach: 330, magnetFrom: 470, magnetPull: 0.075,
  scavenger: 1.25,
  quartermaster: 1.7,
  pathfinderReach: 1.5,
  // Ship skills
  recyclerFuel: 9, recyclerMax: 260,
  lightTouch: 1.9,
  blackoutFrames: 300,
  ramjetFuel: 28,
  slipstreamWait: 480,
  deepShields: 8, deepStart: 3,
  lastStand: 1.6,
  feederKills: 25,
  shatter: 2,
  reaperFrames: 12, reaperMax: 200,
  overclockFrames: 300,
  overclockPity: 9,
  secondWindFuel: 0.4,
  secondWindInvinc: 180,
};
