// ═══════════════════════════════════════════════════════
// BOSSES - one for each landscape
// They all share a rhythm: idle -> windup -> strike -> recover.
// Every windup shows where the strike will land, and every boss
// has a moment when it can really be hurt:
//   dreadnought (desert)  its core opens after each attack
//   whiteout    (ice)     break its armour first
//   cindermaw   (magma)   exposed while it charges and after it surfaces
//   mirror      (crystal) find the real one among the copies
// ═══════════════════════════════════════════════════════

import { WORLD_W, WORLD_ALT, PLAYER_Y } from './constants.js';
import { BOSS, ENEMY_BULLET, RUN, BOSS_KINDS } from './gameconfig.js';
import { createBullet, createPowerUp } from './entities.js';
import { centerX, centerY, heard, nearestPlayer, addScore, hurtPlayer } from './combat.js';
import { spawnExplosion, spawnRing, spawnPopup, spawnParticles } from './effects.js';
import { pickWeaponKind, dropSalvage } from './drops.js';
import { addIcicle, addFrost, addGeyser, addBeam } from './dangers.js';
import { routeValue } from './routes.js';
import { enterRest } from './level.js';
import {
  sfxCharge, sfxEnemyShoot, sfxBossExplosion, sfxBomb, resetBossDeathPitch, sfxRumble, sfxBurst, sfxMirror, sfxRefreeze,
} from './audio.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ATTACK_FRAMES = { spread: 42, aimed: 42, ring: 46, icefall: 64, freeze: 40, dive: 176, charge: 74, spit: 50, mirror: 260, sweep: 130 };

// Shots pass straight through a boss that is underground
export const hittable = (boss) => !!boss && boss.alive && !boss.hidden;
// How much of a hit gets through right now
export function bossWeakness(boss) {
  if (boss.phase === 'recover') return BOSS.recoverDamageMult;
  if (boss.attack === 'charge' && boss.phase === 'strike') return 1.5;
  return 1;
}

function setPhase(boss, phase, frames) {
  boss.phase = phase;
  boss.phaseTimer = boss.phaseLength = Math.round(frames);
}

export function updateBoss(world, players) {
  const boss = world.boss;
  if (!boss) return;
  if (boss.dying) { updateDeath(world, players, boss); return; }
  boss.heat = Math.max(0, boss.heat - boss.maxHp * BOSS.heatCool);
  if (world.bombEffect && world.bombEffect.type === 'void') return;

  boss.animTimer += 0.04;
  if (boss.armorHit > 0) boss.armorHit--;

  // Entry: descend out of the haze
  if (!boss.entered) {
    boss.y += 1.8;
    if (boss.y >= boss.targetY) { boss.y = boss.targetY; boss.entered = true; }
    return;
  }

  const kind = BOSS_KINDS[boss.kind], target = nearestPlayer(players, centerX(boss));
  const enraged = boss.hp / boss.maxHp < BOSS.enrageBelow;

  // Patrol between attacks, hold still while committing to one
  if (boss.phase === 'idle' || boss.phase === 'recover') {
    const k = boss.phase === 'recover' ? 0.35 : enraged ? 2 : 1.5;
    boss.drift += 0.013 * k;
    const x = WORLD_W / 2 - boss.w / 2 + Math.sin(boss.drift) * 110, alt = WORLD_ALT / 2 + 12 + Math.sin(boss.drift * 1.7) * 38;
    boss.x += (x - boss.x) * 0.05;
    boss.alt += (alt - boss.alt) * 0.05;
    boss.y += (boss.targetY - boss.y) * 0.06;
    boss.sink = Math.max(0, boss.sink - 0.05);
  }

  boss.phaseTimer--;
  const from = { x: centerX(boss), y: boss.y + boss.h, alt: boss.alt };

  switch (boss.phase) {
    case 'idle':
      if (boss.phaseTimer > 0) break;
      if (boss.armorMax && boss.armor <= 0) { refreeze(boss); break; }
      {
        const attacks = kind.attacks.filter(a => boss.tier >= (kind.from && kind.from[a] || 1));
        boss.attack = attacks[boss.attackNum++ % attacks.length];
        setPhase(boss, 'windup', BOSS.windup[boss.attack]);
        sfxCharge(boss.attack, boss.phaseTimer / 60, heard(from.x, from.y));
        (WINDUP[boss.attack] || (() => {}))(world, boss, target);
      }
      break;
    case 'windup':
      // Tracks you, then locks shortly before firing
      if (boss.phaseTimer > BOSS.aimLockFrames) { boss.aimX = centerX(target); boss.aimAlt = target.alt; }
      if (boss.phaseTimer <= 0) setPhase(boss, 'strike', ATTACK_FRAMES[boss.attack]);
      break;
    case 'strike':
      (STRIKE[boss.attack] || volley)(world, boss, from, boss.phaseLength - boss.phaseTimer - 1, players);
      if (boss.phase === 'strike' && boss.phaseTimer <= 0) endStrike(world, boss, from);
      break;
    case 'recover':
      if (boss.phaseTimer <= 0) setPhase(boss, 'idle', enraged ? BOSS.idleFrames / 2 : BOSS.idleFrames);
      break;
  }
}

function endStrike(world, boss, from) {
  boss.images = null;
  boss.hidden = false;
  // Vents a fuel cell after every attack, so a careful fight can be won
  world.powerups.push(createPowerUp(60 + Math.random() * (WORLD_W - 120), from.y, 60 + Math.random() * 130, 'fuel'));
  // Armour does not open up by itself
  if (boss.armor > 0) setPhase(boss, 'idle', BOSS.idleFrames * 1.6);
  else setPhase(boss, 'recover', BOSS_KINDS[boss.kind].recover || BOSS.recoverFrames);
}

// ── Whiteout ──
// Called by damageBoss when the last plate goes
export function shatterArmor(world, boss) {
  boss.armor = 0;
  boss.images = null;
  world.hitStop = 6;
  world.shake = Math.max(world.shake, 8);
  world.dangers = world.dangers.filter(d => d.type !== 'frost' && d.type !== 'icicle');
  for (let i = 0; i < 4; i++) spawnExplosion(boss.x + boss.w * (i + 0.5) / 4, boss.y + boss.h, boss.alt + (i % 2 ? 24 : -24), 70, '#bfe9ff');
  spawnRing(centerX(boss), centerY(boss), boss.alt, 420, '#bfe9ff', 36);
  spawnParticles(centerX(boss), boss.y + boss.h, boss.alt, '#dff4ff', 40, 8);
  sfxBurst('ice', heard(centerX(boss), boss.y));
  setPhase(boss, 'recover', BOSS_KINDS.whiteout.exposed);
}
function refreeze(boss) {
  boss.armorMax = Math.round(boss.armorMax * 0.8); // a little thinner every time
  boss.armor = boss.armorMax;
  sfxRefreeze(heard(centerX(boss), boss.y));
  setPhase(boss, 'idle', BOSS.idleFrames * 1.6);
}

const WINDUP = {
  // The sky it is about to freeze is marked for the whole windup. Never all of it.
  freeze(world, boss, target) {
    const cells = [];
    for (let c = 0; c < 3; c++) for (let r = 0; r < 2; r++) cells.push([c, r]);
    const mine = cells.splice(clamp(Math.floor(centerX(target) / 160), 0, 2) * 2 + (target.alt > WORLD_ALT / 2 ? 1 : 0), 1);
    while (mine.length < Math.min(4, 1 + boss.tier)) mine.push(cells.splice(Math.random() * cells.length | 0, 1)[0]);
    for (const [c, r] of mine) addFrost(world, 80 + c * 160, WORLD_ALT * (0.25 + r * 0.5), BOSS.windup.freeze);
  },
  mirror(world, boss) {
    const real = Math.random() * 3 | 0;
    boss.realSlot = real;
    boss.images = [0, 1, 2].map(i => ({
      x: boss.x + boss.w * 0.19, y: boss.y, alt: boss.alt, w: boss.w * 0.62, h: boss.h, vh: boss.vh * 0.62, vx: 0, valt: 0,
      alive: true, slot: i, real: i === real, gone: 0, fire: 50 + i * 26, type: 'image',
    }));
    boss.mirrorHurt = 0;
    sfxMirror(heard(centerX(boss), boss.y));
  },
  sweep(world, boss) {
    // Upright beams cross from side to side, flat ones from bottom to top. Each has one gap.
    const axis = boss.sweeps++ % 2 ? 'h' : 'v';
    addBeam(world, axis, BOSS.windup.sweep, boss.tier);
  },
};

const MIRROR_SLOTS = [110, 240, 370];

const STRIKE = {
  icefall(world, boss, from, t) {
    if (t !== 0 && !(boss.tier >= 2 && t === 32)) return;
    const n = 2 + boss.tier, start = Math.random() * 60;
    addIcicle(world, boss.aimX);
    for (let i = 0; i < n; i++) {
      const x = 30 + start + i * (WORLD_W - 90) / n;
      if (Math.abs(x - boss.aimX) > 46) addIcicle(world, x);
    }
  },
  freeze(world, boss, from, t) {
    if (t === 14) volleyAt(world, boss, from, bossPattern({ ...boss, attack: 'aimed' }, 0), 1.2);
  },
  // Underground, then straight up through you
  dive(world, boss, from, t, players) {
    const target = nearestPlayer(players, boss.aimX);
    boss.sink = t < 40 ? t / 40 : t < 128 ? 1 : Math.max(0, 1 - (t - 128) / 40);
    boss.hidden = t >= 22 && t < 146;
    if (t === 24) sfxRumble(1.2, heard(boss.aimX, PLAYER_Y - 100));
    if (t < 76) boss.aimX += clamp(centerX(target) - boss.aimX, -3.8, 3.8); // slower than any ship: keep moving and it falls behind
    boss.burst = t >= 96 && t < 128 ? (t - 95) / 33 : 0;
    if (t === 96) {
      world.shake = Math.max(world.shake, 9);
      sfxBurst('lava', heard(boss.aimX, PLAYER_Y));
      for (let i = 0; i < 4; i++) spawnExplosion(boss.aimX + (i % 2 ? 16 : -16), PLAYER_Y - 6, 20 + i * 62, 70, '#ff7a2a');
    }
    if (boss.burst > 0) strikeAt(world, players, p => Math.abs(centerX(p) - boss.aimX) < BOSS.diveHalf, 'RUN DOWN');
  },
  // Straight down the canyon at you, then round again
  charge(world, boss, from, t, players) {
    boss.x += clamp(boss.aimX - boss.w / 2 - boss.x, -14, 14);
    boss.alt += clamp(boss.aimAlt - boss.alt, -9, 9);
    if (t === 1) sfxRumble(0.7, heard(from.x, from.y));
    const before = boss.y;
    boss.y += Math.min(15, 2 + t * 0.6);
    const plane = PLAYER_Y - boss.h;
    if (before < plane + 60 && boss.y > plane - 10) { // inside the oval it is drawn as
      strikeAt(world, players, p => ((centerX(p) - boss.aimX) / (boss.w * 0.4 + 10)) ** 2 + ((p.alt - boss.aimAlt) / (boss.vh + 16)) ** 2 < 1, 'RUN DOWN');
    }
    boss.hidden = boss.y > PLAYER_Y + 90;
    if (boss.hidden) { // out of sight: comes back over the horizon
      boss.y = -260;
      boss.hidden = false;
      setPhase(boss, 'strike', 1);
    }
  },
  spit(world, boss, from, t) {
    if (t % 12 !== 0 || t / 12 >= 3 + boss.tier) return;
    const i = t / 12;
    addGeyser(world, i === 0 ? boss.aimX : 40 + Math.random() * (WORLD_W - 80), -80 - i * 90);
    sfxEnemyShoot(heard(from.x, from.y));
  },
  mirror(world, boss, from, t, players) {
    const turn = Math.floor(t / 85), speed = ENEMY_BULLET.speed * routeValue(world, 'shotSpeed');
    for (const o of boss.images) {
      if (o.gone > 0) o.gone--;
      const slot = (o.slot + turn * (turn % 2 ? 1 : 2)) % 3, px = o.x, pa = o.alt;
      o.x += (MIRROR_SLOTS[slot] - o.w / 2 - o.x) * 0.06;
      o.alt += (WORLD_ALT / 2 + Math.sin(t * 0.03 + o.slot * 2.1) * 52 - o.alt) * 0.06;
      o.vx = o.x - px; o.valt = o.alt - pa;
      if (--o.fire <= 0 && o.gone <= 0) {
        o.fire = 92 - boss.tier * 10;
        const p = nearestPlayer(players, centerX(o));
        shootAt(world, { x: centerX(o), y: o.y + o.h, alt: o.alt }, centerX(p), p.alt, speed);
        sfxEnemyShoot(heard(centerX(o), o.y));
      }
      if (o.real) { boss.x = centerX(o) - boss.w / 2; boss.alt = o.alt; }
    }
    // Enough hits on the real one ends the trick early
    if (boss.mirrorHurt > boss.maxHp * 0.07) { sfxBurst('glass', heard(centerX(boss), boss.y)); boss.phaseTimer = 0; }
  },
  sweep() {},
};

// A shot went into a copy. It cracks, and answers.
export function hitImage(world, image, players) {
  if (image.gone > 0) return;
  image.gone = 70;
  const p = nearestPlayer(players, centerX(image));
  spawnParticles(centerX(image), image.y + image.h, image.alt, '#e6b8ff', 16, 5);
  sfxBurst('glass', heard(centerX(image), image.y));
  shootAt(world, { x: centerX(image), y: image.y + image.h, alt: image.alt }, centerX(p), p.alt, ENEMY_BULLET.speed * 1.25 * routeValue(world, 'shotSpeed'));
}

function strikeAt(world, players, inside, cause) {
  for (const p of players) if (p.alive && inside(p)) world.shake = Math.max(world.shake, hurtPlayer(world, players, p, cause, true));
}

// ── Shots ──
// Fire a shot that will cross the player's position at (x, alt)
export function shootAt(world, from, x, alt, speed) {
  const t = Math.max(20, (PLAYER_Y + 15 - from.y) / speed);
  world.bullets.push(createBullet(from.x, from.y, from.alt, (x - from.x) / t, speed, (alt - from.alt) / t, 'enemy'));
}

// Where each shot of an attack will cross the player's plane. Also used to draw the warning.
export function bossPattern(boss, wave) {
  const { aimX, aimAlt } = boss;
  if (boss.attack === 'spread') {
    // A flat wall to fly over or under, then an upright one to slide past
    const n = BOSS.wallShots + (boss.tier - 1) * 2;
    return Array.from({ length: n }, (_, i) => {
      const k = i / (n - 1);
      return wave % 2 === 0 ? { x: 10 + k * (WORLD_W - 20), alt: aimAlt } : { x: aimX, alt: 6 + k * (WORLD_ALT - 12) };
    });
  }
  if (boss.attack === 'aimed') return [[-17, -10], [17, -10], [0, 17]].map(([x, a]) => ({ x: aimX + x, alt: aimAlt + a }));
  if (boss.attack !== 'ring') return []; // the others mark their own ground
  // A hoop: stay inside. The second one has a shot down the middle.
  const n = BOSS.hoopShots, points = wave % 2 === 0 ? [] : [{ x: aimX, alt: aimAlt }];
  const R = BOSS.hoopRadius * (wave % 2 === 0 ? 1 : 1.25);
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2;
    points.push({ x: aimX + Math.cos(a) * R, alt: aimAlt + Math.sin(a) * R });
  }
  return points;
}

function volley(world, boss, from, t) {
  const every = Math.round(boss.attack === 'aimed' ? (boss.tier >= 3 ? 7 : 10) : boss.attack === 'ring' ? 44 : 28 / boss.tier + 7);
  if (t % every !== 0) return;
  volleyAt(world, boss, from, bossPattern(boss, t / every), boss.attack === 'aimed' ? 1.35 : 0.95);
}
function volleyAt(world, boss, from, points, pace) {
  const speed = ENEMY_BULLET.speed * pace * routeValue(world, 'shotSpeed');
  for (const p of points) shootAt(world, from, p.x, p.alt, speed);
  sfxEnemyShoot(heard(from.x, from.y));
}

// ── Death ── rising-pitch explosions over 2 seconds
function updateDeath(world, players, boss) {
  boss.deathTimer--;
  boss.hidden = false;
  boss.images = null;
  boss.sink = Math.max(0, boss.sink - 0.05);
  boss.burst = 0;
  // Drift to the middle of the canyon, sinking
  boss.x += (WORLD_W / 2 - boss.w / 2 - boss.x) * 0.05;
  boss.y += (boss.targetY - boss.y) * 0.08;
  boss.alt += (WORLD_ALT * 0.42 - boss.alt) * 0.03;
  const interval = boss.deathTimer > 60 ? 10 : boss.deathTimer > 30 ? 6 : 3;
  if (boss.deathTimer % interval === 0) {
    const colors = ['#ff44ff', '#ffee44', '#ff3355', '#ffffff'];
    spawnExplosion(boss.x + Math.random() * boss.w, boss.y + boss.h, boss.alt + (Math.random() - 0.5) * boss.vh * 1.6, 70 + Math.random() * 40, colors[Math.random() * colors.length | 0]);
    sfxBossExplosion(heard(centerX(boss), boss.y));
    world.shake = Math.max(world.shake, 3);
  }
  if (boss.deathTimer > 0) return;

  const x = centerX(boss), y = centerY(boss), { alt } = boss;
  for (let i = 0; i < 5; i++) {
    spawnExplosion(boss.x + Math.random() * boss.w, y + Math.random() * 60, alt + (Math.random() - 0.5) * boss.vh * 2, 190, i % 2 ? '#ffb347' : '#ff44ff');
  }
  spawnRing(x, y, alt, 700, '#ffe14d', 55);
  spawnRing(x, y, alt, 420, '#ff44ff', 40);
  world.screenFlash = 20;
  world.shake = 14;
  sfxBossExplosion();
  sfxBomb();
  resetBossDeathPitch();
  const scorer = players.find(p => p.alive) || players[0];
  const points = addScore(world, scorer, boss.score);
  spawnPopup(`+${points}`, x, y, alt, '#ffe14d', 34);
  world.enemiesKilled += 10;
  world.powerups.push(createPowerUp(x, y, alt, pickWeaponKind(scorer)));
  // Salvage bursts out of the wreck in a wide ring
  for (let i = 0; i < RUN.bossChunks; i++) {
    const a = i / RUN.bossChunks * Math.PI * 2;
    dropSalvage(world, WORLD_W / 2 + Math.cos(a) * 120, y - 20 * (i % 3), WORLD_ALT / 2 + Math.sin(a) * 70, RUN.bossChunkMult, true);
  }
  world.boss = null;
  world.dangers = [];
  enterRest(world, true);
}
