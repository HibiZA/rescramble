// ═══════════════════════════════════════════════════════
// DANGERS - what the landscape itself throws at you
//   desert   sandstorms: wind pushes you, everyone aims worse
//   ice      icicles drop through marked columns of sky
//   magma    geysers: fly around or over them. They burn enemies too
//   crystal  floating crystals split every shot that touches them
// Bosses borrow some of these, and add frozen sky and beams.
// Every danger is an entry in world.dangers with a type, and is
// marked before it can hurt.
// ═══════════════════════════════════════════════════════

import { WORLD_W, WORLD_ALT, PLAYER_Y, BACK_Y } from './constants.js';
import { DANGER, SPAWNING, OVERDRIVE } from './gameconfig.js';
import { createBullet, createPowerUp } from './entities.js';
import { centerX, heard, hurtPlayer, damageEnemy, explode, nearestPlayer } from './combat.js';
import { spawnExplosion, spawnParticles, spawnRing } from './effects.js';
import { routeValue } from './routes.js';
import { sfxBurst, sfxFreeze, setStorm } from './audio.js';

const LOCAL = ['storm', 'icicle', 'geyser', 'crystal']; // by landscape
const rand = (a, b) => a + Math.random() * (b - a);

export const calm = () => ({ strength: 0, wind: 0, timer: 0, length: 1, dir: 1 });

// ── Adding them ──
export function addIcicle(world, x, warn = DANGER.icicle.warn) {
  world.dangers.push({ type: 'icicle', x, y: PLAYER_Y, alt: WORLD_ALT + 90, warn, warnMax: warn, speed: 4, spin: Math.random() * 6, alive: true });
}
export function addFrost(world, x, alt, warn) {
  world.dangers.push({ type: 'frost', x, y: PLAYER_Y, alt, rx: 76, ra: 60, warn, warnMax: warn, life: DANGER.frost.life, lifeMax: DANGER.frost.life, alive: true });
}
export function addGeyser(world, x, y = -560) {
  world.dangers.push({
    type: 'geyser', x, y, alt: 0, radius: DANGER.geyser.radius, top: rand(DANGER.geyser.topMin, DANGER.geyser.topMax),
    eruptAt: rand(150, 270), warn: 1, height: 0, alive: true, burned: new Set(), // height: 0-1, how far it has risen
  });
}
export function addCrystal(world, x, y = -40, alt = rand(50, WORLD_ALT - 40)) {
  const hp = Math.round(DANGER.crystal.hp * (1 + world.sector * 0.6));
  world.dangers.push({ type: 'crystal', x, y, alt, radius: DANGER.crystal.radius, hp, maxHp: hp, flash: 0, spin: Math.random() * 6, drift: rand(-0.5, 0.5), alive: true });
}
export function addBeam(world, axis, warn, tier = 1) {
  const dir = Math.random() < 0.5 ? 1 : -1, span = axis === 'v' ? WORLD_W : WORLD_ALT, across = axis === 'v' ? WORLD_ALT : WORLD_W;
  const gap = axis === 'v' ? 92 : 150;
  world.dangers.push({
    type: 'beam', axis, dir, y: PLAYER_Y, pos: dir > 0 ? -10 : span + 10, span, speed: (span + 20) / (118 - tier * 8),
    gapAt: rand(gap * 0.6, across - gap * 0.6), gap, warn, warnMax: warn, alive: true,
  });
}

// ── The landscape's own ──
function schedule(world, players) {
  if (world.phase !== 'build' && world.phase !== 'surge') return;
  const type = LOCAL[world.route.landscape], cfg = DANGER[type];
  const level = world.difficulty - world.sector * SPAWNING.bossEvery;
  if (level < (world.sector ? DANGER.laterFrom : DANGER.firstLandscapeFrom) || level >= SPAWNING.bossEvery || world.encounter) return; // one thing at a time
  if (--world.dangerTimer > 0) return;
  world.dangerTimer = cfg.every * rand(0.75, 1.25) / routeValue(world, 'dangers');
  const n = Math.round(cfg.count + Math.max(0, world.sector - 1) * cfg.perLandscape), target = nearestPlayer(players, WORLD_W / 2);
  if (type === 'storm') {
    if (world.weather.timer <= 0) world.weather = { strength: 0, wind: 0, timer: cfg.length, length: cfg.length, dir: Math.random() < 0.5 ? -1 : 1 };
    return;
  }
  for (let i = 0; i < n; i++) {
    // The first one is meant for you, the rest make the way out interesting
    const x = i === 0 ? centerX(target) + rand(-20, 20) : rand(30, WORLD_W - 30);
    if (type === 'icicle') addIcicle(world, x, cfg.warn + i * 14);
    else if (type === 'geyser') addGeyser(world, x, -560 - i * rand(60, 150));
    else addCrystal(world, rand(50, WORLD_W - 50), -40 - i * 90);
  }
}

function updateWeather(world) {
  const w = world.weather;
  if (w.timer > 0) w.timer--;
  const on = w.timer > 0 && world.phase !== 'rest' && !world.boss;
  w.strength += ((on ? 1 : 0) - w.strength) * 0.02;
  if (w.strength < 0.01) w.strength = 0;
  // Gusts come and go, and turn around halfway
  const t = w.timer / 60, turn = w.timer > w.length / 2 ? 1 : -1;
  w.wind = w.strength * w.dir * turn * DANGER.storm.push * (0.55 + 0.45 * Math.sin(t * 2.1));
  setStorm(w.strength);
}

const hits = (world, players, inside, cause) => {
  for (const p of players) if (p.alive && inside(p)) world.shake = Math.max(world.shake, hurtPlayer(world, players, p, cause, true));
};

const UPDATE = {
  icicle(world, players, d) {
    if (d.warn > 0) { if (--d.warn === 0) sfxBurst('fall', heard(d.x, PLAYER_Y)); return; }
    d.speed = Math.min(DANGER.icicle.speed, d.speed + 0.8);
    d.alt -= d.speed;
    hits(world, players, p => Math.abs(centerX(p) - d.x) < DANGER.icicle.radius + p.w / 2 - 6 && Math.abs(p.alt - d.alt) < 40, 'CRUSHED BY ICE');
    if (d.alt > -20) return;
    d.alive = false;
    spawnParticles(d.x, PLAYER_Y - 20, 6, '#dff4ff', 14, 5);
    sfxBurst('ice', heard(d.x, PLAYER_Y));
  },
  // Frozen sky: slow to fly in, and deadly to stay in
  frost(world, players, d) {
    if (d.warn > 0) { if (--d.warn === 0) sfxFreeze(heard(d.x, PLAYER_Y)); return; }
    if (--d.life <= 0) d.alive = false;
    for (const p of players) {
      if (!p.alive || p.overdrive > 0 || Math.abs(centerX(p) - d.x) > d.rx || Math.abs(p.alt - d.alt) > d.ra) continue;
      p.chill = Math.min(DANGER.frost.limit, (p.chill || 0) + 2); // cools down again at half that rate, see updateDangers
      if (p.chill >= DANGER.frost.limit) { p.chill = 0; world.shake = Math.max(world.shake, hurtPlayer(world, players, p, 'FROZEN SOLID', true)); }
    }
  },
  geyser(world, players, d) {
    d.y += world.ground;
    if (d.y > BACK_Y + 40) { d.alive = false; return; }
    if (d.y < d.eruptAt) { d.warn = Math.max(0, Math.min(1, (d.eruptAt - d.y) / 400)); return; }
    if (d.warn > 0) { d.warn = 0; sfxBurst('lava', heard(d.x, d.y)); }
    d.height = Math.min(1, d.height + 0.07);
    for (const e of world.enemies) {
      if (!e.alive || d.burned.has(e) || Math.abs(e.y + e.h / 2 - d.y) > 30 || Math.abs(centerX(e) - d.x) > d.radius + e.w * 0.4 || e.alt > d.top) continue;
      d.burned.add(e);
      damageEnemy(world, players, e, DANGER.geyser.damage * (1 + world.sector), nearestPlayer(players, d.x), { fire: true });
    }
    if (Math.abs(d.y - PLAYER_Y) < 16) hits(world, players, p => Math.abs(centerX(p) - d.x) < d.radius && p.alt - p.vh < d.top * d.height, 'BURNED UP');
  },
  crystal(world, players, d) {
    d.y += DANGER.crystal.speed + (players.some(p => p.overdrive > 0) ? OVERDRIVE.rush : 0);
    d.x += d.drift;
    d.spin += 0.012;
    if (d.flash > 0) d.flash--;
    if (d.x < 30 || d.x > WORLD_W - 30) d.drift = -d.drift;
    if (d.y > BACK_Y) { d.alive = false; return; }
    if (Math.abs(d.y - PLAYER_Y) > 22) return;
    for (const p of players) {
      if (!p.alive || Math.hypot(centerX(p) - d.x, p.alt - d.alt) > d.radius + 8) continue;
      if (p.overdrive <= 0) world.shake = Math.max(world.shake, hurtPlayer(world, players, p, 'HIT A CRYSTAL'));
      shatterCrystal(world, players, d);
      return;
    }
  },
  beam(world, players, d) {
    if (d.warn > 0) { if (--d.warn === 0) sfxBurst('beam', heard(WORLD_W / 2, PLAYER_Y - 200)); return; }
    const before = d.pos;
    d.pos += d.speed * d.dir;
    if (d.pos < -20 || d.pos > d.span + 20) { d.alive = false; return; }
    hits(world, players, p => {
      const along = d.axis === 'v' ? centerX(p) : p.alt, across = d.axis === 'v' ? p.alt : centerX(p);
      if (p.rollTimer > 0 || Math.abs(across - d.gapAt) < d.gap / 2) return false; // through the gap, or rolled through
      return along > Math.min(before, d.pos) - 8 && along < Math.max(before, d.pos) + 8;
    }, 'CUT DOWN');
  },
};

export function updateDangers(world, players) {
  if (world.bombEffect && world.bombEffect.type === 'void') return; // frozen like everything else
  updateWeather(world);
  schedule(world, players);
  for (const p of players) if (p.chill > 0) p.chill--;
  for (const d of world.dangers) if (d.alive) UPDATE[d.type](world, players, d);
  if (world.dangers.length) world.dangers = world.dangers.filter(d => d.alive);
}

// How freely the ship can move: frozen sky is thick
export function mobility(p) { return p.chill > 0 && p.overdrive <= 0 ? 0.55 : 1; }

// ── Crystals and shots ── true when the shot is used up
export function crystalHit(world, players, b) {
  for (const d of world.dangers) {
    if (d.type !== 'crystal' || !d.alive || d === b.last || Math.abs(b.y - d.y) > 14 || Math.hypot(b.x - d.x, b.alt - d.alt) > d.radius) continue;
    d.flash = 6;
    if (b.owner === 'enemy') { // carries on as two, to either side
      if (b.split) continue;
      b.split = true;
      const twin = createBullet(b.x, b.y, b.alt, b.vx - 0.55, b.vy, b.valt, 'enemy');
      twin.split = true;
      b.vx += 0.55;
      world.bullets.push(twin);
      continue;
    }
    if (b.refracted) continue;
    // Yours comes out as two that find their own way
    const targets = world.enemies.filter(e => e.alive && e.y > -30 && e.y < d.y - 40).sort((p, q) => Math.hypot(centerX(p) - d.x, p.alt - d.alt) - Math.hypot(centerX(q) - d.x, q.alt - d.alt));
    for (const side of [-1, 1]) {
      const ray = createBullet(b.x, d.y - 16, b.alt, side * 1.8, b.vy, 0, 'player', b.damage * DANGER.crystal.refract);
      ray.refracted = ray.homing = true;
      ray.target = targets[side < 0 ? 0 : 1] || targets[0] || (world.boss && world.boss.alive && !world.boss.hidden ? world.boss : null);
      ray.last = d;
      world.bullets.push(ray);
    }
    d.hp -= b.damage;
    if (d.hp <= 0) shatterCrystal(world, players, d);
    return true;
  }
  return false;
}

function shatterCrystal(world, players, d) {
  if (!d.alive) return;
  d.alive = false;
  spawnRing(d.x, d.y, d.alt, 150, '#e6b8ff', 22);
  spawnParticles(d.x, d.y, d.alt, '#e6b8ff', 26, 7);
  spawnExplosion(d.x, d.y, d.alt, 40, '#9ff3dd');
  sfxBurst('glass', heard(d.x, d.y));
  explode(world, players, { x: d.x, y: d.y, alt: d.alt }, 130, 3 * (1 + world.sector), nearestPlayer(players, d.x), { depth: 1 });
  if (Math.random() < DANGER.crystal.fuelChance) world.powerups.push(createPowerUp(d.x, d.y, d.alt, 'fuel'));
}
