import { WORLD_ALT, WORLD_W, PLAYER_Y } from './constants.js';
import { SHIP_CONFIGS, ENEMIES as ENEMY_CFG, BOSS as BOSS_CFG, BOSS_KINDS, PLAYER, HAZARD, FUEL, POWERUPS, TELEGRAPH } from './gameconfig.js';

// ── Ship definitions (driven by gameconfig.js) ──
export const SHIPS = SHIP_CONFIGS.map(cfg => ({
  name: cfg.name,
  color: cfg.color,
  card: cfg.card,
  ability: cfg.ability,
  unlock: cfg.unlock,
  unlockCheck: cfg.unlockCheck,
  speedMult: cfg.speedMult || 1.0,
  startShield: cfg.startShield || 0,
  startSpread: cfg.startSpread || 0,
  startRocket: cfg.startRocket || false,
  startRapid: cfg.startRapid || 0,
  startLives: cfg.startLives || PLAYER.startLives,
  invincMult: cfg.invincMult || 1.0,
  fuelBurnMult: cfg.fuelBurnMult || 1.0,
  damageBonus: cfg.damageBonus || 0,
  killSpeedFrames: cfg.killSpeedFrames || 0,
  fuelPauseOnKill: cfg.fuelPauseOnKill || 0,
  bombName: cfg.bombName || 'BOMB',
  bombDesc: cfg.bombDesc || '',
}));

// ── Player factory (reads from gameconfig via SHIPS) ──
export function createPlayer(id, x, alt, shipType) {
  shipType = shipType != null ? shipType : 0;
  const ship = SHIPS[shipType] || SHIPS[0];
  return {
    id, x, y: PLAYER_Y, alt,
    w: PLAYER.hitboxW, h: PLAYER.hitboxH, vh: PLAYER.hitboxV / 2,
    vx: 0, valt: 0,
    lock: null,            // enemy under the crosshair
    gunSide: 1,            // guns alternate left and right
    alive: true,
    score: 0,
    lives: ship.startLives,
    maxLives: ship.startLives, // hangar repairs stop here
    fireCooldown: 0,
    rocketCooldown: 0,
    invincibleTimer: 0,
    spreadLevel: ship.startSpread,
    hasRocket: ship.startRocket,
    rapidLevel: ship.startRapid,
    speedBoost: 0,
    shieldHP: ship.startShield,
    shipType,
    speedMult: ship.speedMult,
    invincMult: ship.invincMult,
    fuelBurnMult: ship.fuelBurnMult,
    damageBonus: ship.damageBonus,
    killSpeedFrames: ship.killSpeedFrames,
    fuelPauseOnKill: ship.fuelPauseOnKill,
    fuelPauseTimer: 0,
    bombs: 1,
    shotCount: 0,
    fuel: FUEL.startFuel,
    maxFuel: FUEL.maxFuel,
    overdrive: 0,          // frames of overdrive left
    overdriveMax: 1,
    shieldHit: 0,          // visual timer
    droneAngle: 0,
    abilityWait: 0,        // only with an unstable core
    slipAt: 0,
    chill: 0,              // time spent in frozen sky
    rollTimer: 0, rollDir: 1, rollCooldown: 0, rollPerfect: false,
  };
}

// ── Enemy factory (reads from gameconfig) ──
// Every type gets every field, so all enemies share one object layout. The bullet
// checks run for each bullet and enemy pair and are several times slower without that.
export function createEnemy(type, x, y, alt = 40 + Math.random() * (WORLD_ALT - 80)) {
  const d = ENEMY_CFG[type] || ENEMY_CFG.small;
  return {
    type: 'enemy', enemyType: type,
    x, y, alt, w: d.hitboxW, h: d.hitboxH, vh: d.hitboxV / 2,
    vx: 0, valt: 0,
    hp: d.hp, maxHp: d.hp,
    speed: d.speed,
    score: d.score,
    fires: d.fires,
    alive: true,
    fireCooldown: d.fires ? d.fireCooldownMin + Math.random() * (d.fireCooldownMax - d.fireCooldownMin) : 0,
    animTimer: Math.random() * 10,
    pattern: 'straight',
    patternData: {},
    // Fighters stop at mid range for a while instead of flying straight past
    holdY: d.holds ? 150 + Math.random() * 150 : 0, holdTimer: d.holds || 0,
    passed: false,         // already flew by the cockpit
    flash: 0,              // visual hit flash
    charge: 0,             // 0-1 wind-up before a shot
    burn: 0, oil: 0, shocked: 0, // status timers
    fleeing: false,        // running from a player in overdrive
    raider: false, bounty: false, slot: 0, // part of an encounter

    // Only used by some types
    hasShield: !!d.hasShield, shieldHP: d.shieldHP || 0, shieldHit: 0,
    isKamikaze: !!d.isKamikaze, kamikazeSpeed: 0.5, heading: 0, // starts slow, accelerates
    isSpawner: !!d.isSpawner, spawnRate: d.spawnRate || 0, spawnTimer: d.spawnRate || 0,
    isStationary: !!d.isStationary, explosionRadius: d.explosionRadius || 0, fuse: 0,
    isFuelRock: !!d.isFuelRock,
  };
}

// ── Boss factory (reads from gameconfig) ──
export function createBoss(difficulty, hpMult = 1, kind = 'dreadnought') {
  const cfg = BOSS_KINDS[kind];
  const hp = Math.round(hpMult * cfg.hp * (BOSS_CFG.baseHp + difficulty * BOSS_CFG.hpPerLevel + difficulty * difficulty * BOSS_CFG.hpPerLevelSq));
  const tier = difficulty >= BOSS_CFG.largeAt ? 3 : difficulty >= BOSS_CFG.mediumAt ? 2 : 1;
  const w = Math.round([0, 230, 290, 350][tier] * cfg.width), h = 60;
  return {
    type: 'boss', kind, name: cfg.name, tier,
    x: WORLD_W / 2 - w / 2, y: -h - 60, alt: WORLD_ALT / 2,
    w, h, vh: w * 0.25,
    hp, maxHp: hp,
    speed: BOSS_CFG.speed,
    score: BOSS_CFG.baseScore + difficulty * BOSS_CFG.scorePerLevel,
    alive: true,
    animTimer: 0,
    phase: 'idle',         // idle -> windup -> strike -> recover
    phaseTimer: 40,
    phaseLength: 40,
    attack: 'spread',
    attackNum: 0,
    aimX: WORLD_W / 2, aimAlt: WORLD_ALT / 2, // where the attack will land
    flash: 0, burn: 0, oil: 0, shocked: 0,
    moveDir: 1,
    targetY: BOSS_CFG.targetY,
    entered: false,
    drift: 0, vx: 0, valt: 0, heat: 0,
    armor: cfg.armor ? Math.round(hp * cfg.armor) : 0, armorMax: cfg.armor ? Math.round(hp * cfg.armor) : 0, armorHit: 0, // whiteout
    hidden: false, sink: 0, burst: 0,       // cindermaw: underground (sink 0-1), coming up (burst 0-1)
    images: null, realSlot: 0, mirrorHurt: 0, sweeps: 0, // mirror
  };
}

// ── Bullet factory ──
export function createBullet(x, y, alt, vx, vy, valt, owner, damage, isRocket) {
  return {
    x, y, alt, vx, vy, valt,
    side: 0, age: 0,       // which gun fired it, for drawing
    target: null,          // enemy it bends toward
    owner,
    alive: true,
    damage: damage || 1,
    isRocket: isRocket || false,
    pierce: 0,             // enemies it can still pass through
    last: null,            // enemy it just passed through
    grazed: false,
    homing: false,         // turns harder than a normal shot
    fire: false,           // sets things alight whatever your cards say
    split: false, refracted: false, // has been through a crystal
    depth: 0,              // links of a chain reaction behind it
  };
}

// ── Hazard factory (reads from gameconfig) ──
export function createHazard(x, y, alt) {
  const drift = () => (Math.random() > 0.5 ? 1 : -1) * (HAZARD.driftMin + Math.random() * (HAZARD.driftMax - HAZARD.driftMin));
  return {
    type: 'hazard',
    x, y, alt,
    w: HAZARD.size, h: HAZARD.depth, vh: HAZARD.size / 2,
    speed: HAZARD.speedMin + Math.random() * (HAZARD.speedMax - HAZARD.speedMin),
    vx: drift(), valt: drift() * 0.6,
    alive: true,
    animTimer: Math.random() * 10,
    warn: TELEGRAPH.hazardWarn, // path is marked while this counts down
  };
}

// ── Power-up factory ──
export function createPowerUp(x, y, alt, kind) {
  const kinds = ['spread', 'speed', 'shield', 'rocket', 'rapid'];
  if (!kind) {
    // Chance to be a bomb (from config)
    if (Math.random() < POWERUPS.bombDropChance) {
      kind = 'bomb';
    } else {
      kind = kinds[Math.random() * kinds.length | 0];
    }
  }
  return {
    x, y, alt, w: 60, h: 40, vh: 30, // generous: you fly through it
    kind, alive: true,
    bobTime: Math.random() * 10,
    value: 0, big: false,  // salvage only
  };
}

