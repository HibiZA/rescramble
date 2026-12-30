// ═══════════════════════════════════════════════════════
// COMBAT - the single path for damage, kills, combos, status
// effects and chain reactions. Everything that hurts something
// goes through here so upgrades can combine freely.
// ═══════════════════════════════════════════════════════

import { C, WORLD_W, PLAYER_Y } from './constants.js';
import { PLAYER, COMBO, BOSS, ENEMIES, SKILL } from './gameconfig.js';
import { SHIPS, createBullet } from './entities.js';
import { spawnParticles, spawnExplosion, spawnRing, spawnArc, spawnPopup } from './effects.js';
import { rollDrops } from './drops.js';
import { routeValue } from './routes.js';
import { shotDamageMult } from './upgrades.js';
import { hittable, bossWeakness, shatterArmor } from './bosses.js';
import {
  sfxHit, sfxExplosion, sfxPlayerHit, sfxBossExplosion, resetBossDeathPitch, setMusicIntensity,
  sfxArmorHit, sfxComboStep, sfxComboTier, sfxComboLost, sfxZap, sfxShield, sfxSecondWind,
} from './audio.js';

const BURN_FRAMES = 130;
const BURN_TICK = 22;
const OIL_FRAMES = 260;
const ARC_RANGE = 230;
const MAX_CHAIN = 5; // chain reactions stop after this many links

export const isInvulnerable = (p) => p.invincibleTimer > 0 || p.overdrive > 0;
export const centerX = (o) => o.x + o.w / 2;
export const centerY = (o) => o.y + o.h / 2;
export const centerOf = (o) => ({ x: centerX(o), y: centerY(o), alt: o.alt });
export const distance = (a, b) => Math.hypot(a.x - b.x, a.alt - b.alt, a.y - b.y);

// Where a sound comes from, as heard in the cockpit
let ear = null;
export const heard = (x, y) => ({
  pan: Math.max(-1, Math.min(1, (x - (ear ? centerX(ear) : WORLD_W / 2)) / 260)),
  near: Math.max(0, Math.min(1, 1 - (PLAYER_Y - y) / PLAYER_Y)),
});

export function enemyColor(type) {
  switch (type) {
    case 'medium': return C.enemyMed;
    case 'big': case 'spawner': return C.enemyBig;
    case 'shielded': return '#4f8dff';
    case 'kamikaze': return '#ff7a22';
    case 'mine': return '#ffa01f';
    case 'fuelRock': return '#a8d048';
    default: return C.enemySmall;
  }
}

// ── Combo meter ──
export function comboMult(world) {
  let m = 1;
  for (let i = 1; i < COMBO.tiers.length; i++) if (world.combo.count >= COMBO.tiers[i]) m = i + 1;
  return m;
}
export function comboWindow(world) {
  return COMBO.window + (world.mods.adrenaline ? 60 : 0);
}
function raiseCombo(world, scorer) {
  const before = comboMult(world);
  world.combo.count++;
  if (world.skills.feeder && scorer && world.combo.count % SKILL.feederKills === 0 && scorer.bombs < 5) {
    scorer.bombs++;
    world.notice = { text: 'ABILITY +1', color: '#ff9af6', timer: 50 };
  }
  world.combo.timer = comboWindow(world);
  world.combo.best = Math.max(world.combo.best, world.combo.count);
  world.combo.pulse = 10;
  const after = comboMult(world);
  if (after > before) {
    world.combo.tierUp = 50;
    sfxComboTier(after);
  } else {
    sfxComboStep(world.combo.count);
  }
}
export function holdCombo(world, ratio = COMBO.hitHold) {
  if (world.combo.count > 0) world.combo.timer = Math.max(world.combo.timer, comboWindow(world) * ratio);
}
export function breakCombo(world) {
  if (comboMult(world) > 1) { world.combo.lost = 50; sfxComboLost(); }
  world.combo.count = 0;
  world.combo.timer = 0;
}
export function addScore(world, player, points) {
  const total = Math.round(points * comboMult(world) * routeValue(world, 'score'));
  if (player) player.score += total;
  return total;
}

export function nearestPlayer(players, x) {
  let best = null, bd = Infinity;
  for (const p of players) {
    if (!p.alive) continue;
    const d = Math.abs(centerX(p) - x);
    if (d < bd) { bd = d; best = p; }
  }
  return best || players[0];
}

// ── Damage ──
// opts: fire, oil, shock (apply status), depth (chain length so far), quiet (damage over time)
const frozenMult = (world) => world.skills.shatter && world.bombEffect && world.bombEffect.type === 'void' ? SKILL.shatter : 1;

export function damageEnemy(world, players, e, dmg, scorer, opts = {}) {
  if (!e.alive) return;
  e.hp -= dmg * frozenMult(world);
  if (opts.oil) e.oil = OIL_FRAMES;
  if (opts.fire) e.burn = BURN_FRAMES;
  if (opts.shock) {
    e.shocked = 60;
    if (world.mods.conductor && e.oil > 0) e.burn = BURN_FRAMES;
  }
  if (e.hp <= 0) { killEnemy(world, players, e, scorer, opts.depth || 0); return; }
  if (opts.quiet) return;
  e.flash = 6;
  holdCombo(world);
  sfxHit(heard(centerX(e), e.y));
}

export function killEnemy(world, players, e, scorer, depth = 0) {
  if (!e.alive) return;
  e.alive = false;
  world.enemiesKilled++;
  const at = centerOf(e), { x, y, alt } = at;
  raiseCombo(world, scorer);
  const points = addScore(world, scorer, e.score);
  if (points >= 20) spawnPopup(`+${points}`, x, y, alt, comboMult(world) > 1 ? '#ffe14d' : '#cfe0ff', points >= 150 ? 22 : 16);
  spawnExplosion(x, y, alt, Math.max(e.w, e.vh * 2), enemyColor(e.enemyType));
  sfxExplosion(heard(x, y));
  rollDrops(world, e, players, scorer);
  const fx = world.bombEffect;
  if (world.skills.reaper && fx && fx.type === 'void' && (fx.extra || 0) < SKILL.reaperMax) {
    fx.timer += SKILL.reaperFrames;
    fx.extra = (fx.extra || 0) + SKILL.reaperFrames;
    if (scorer) scorer.invincibleTimer = Math.max(scorer.invincibleTimer, fx.timer);
  }

  const burning = e.burn > 0;
  if (e.explosionRadius) {
    explode(world, players, at, e.explosionRadius * 1.3, ENEMIES.mine.blastDamage, scorer, { depth: depth + 1 });
  }
  if (depth >= MAX_CHAIN) return;
  const { mods } = world;
  // Delayed a few frames so chains read as chains
  if (mods.warheads) later(world, 5, () => {
    explode(world, players, at, burning ? 150 : 85, burning ? 2 : 1, scorer, { fire: burning, depth: depth + 1 });
  });
  if (mods.splinter) splinter(world, e, at, depth, scorer);
  if (mods.tesla) later(world, 4, () => zap(world, players, at, 2, 1, scorer, depth + 1));
  if (mods.wildfire && burning) later(world, 6, () => {
    spawnRing(x, y, alt, 160, '#ff7a2a', 18);
    for (const o of world.enemies) if (o.alive && distance(centerOf(o), at) < 160) o.burn = BURN_FRAMES;
  });
}

// Shards fly on to whatever is behind the kill, and past it if nothing is
function splinter(world, e, at, depth, scorer) {
  const behind = world.enemies
    .filter(o => o.alive && o !== e && o.y > -30 && o.y < at.y - 30)
    .sort((a, b) => distance(centerOf(a), at) - distance(centerOf(b), at));
  for (const side of [-1, 1]) {
    const target = behind[side < 0 ? 0 : 1] || behind[0] || null;
    const shard = createBullet(at.x, at.y, at.alt, side * 1.4, -PLAYER.bulletSpeed, 0, 'player', scorer ? shotDamageMult(world, scorer) : 1);
    shard.target = target;
    shard.last = e;
    shard.depth = depth + 1;
    shard.homing = true;
    world.bullets.push(shard);
  }
}

function later(world, delay, fn) { world.queue.push({ delay, fn }); }

// Area damage to enemies and the boss. at: { x, y, alt }
export function explode(world, players, at, radius, dmg, scorer, opts = {}) {
  spawnRing(at.x, at.y, at.alt, radius, '#ffb347', 16);
  if (radius >= 80) spawnExplosion(at.x, at.y, at.alt, radius * 0.6, '#ff9a3c');
  for (const e of world.enemies) {
    if (e.alive && distance(centerOf(e), at) < radius + e.w * 0.25) damageEnemy(world, players, e, dmg, scorer, opts);
  }
  const b = world.boss;
  if (hittable(b) && distance(centerOf(b), at) < radius + b.w * 0.4) damageBoss(world, dmg, at, opts);
}

// Lightning to the closest targets
export function zap(world, players, from, targets, dmg, scorer, depth = 0, range = ARC_RANGE) {
  if (world.mods.conductor) targets += 2;
  const near = world.enemies
    .filter(e => e.alive && e.y > -20 && !e.passed)
    .map(e => ({ e, at: centerOf(e) }))
    .map(o => ({ ...o, d: distance(o.at, from) }))
    .filter(o => o.d < range)
    .sort((a, b) => a.d - b.d)
    .slice(0, targets);
  for (const { e, at } of near) {
    spawnArc(from, at);
    damageEnemy(world, players, e, dmg, scorer, { shock: true, depth });
  }
  const b = world.boss;
  let struck = near.length > 0;
  if (near.length < targets && hittable(b) && distance(centerOf(b), from) < range + b.w / 2) {
    spawnArc(from, centerOf(b));
    damageBoss(world, dmg, centerOf(b), { shock: true });
    struck = true;
  }
  if (struck) sfxZap(heard(from.x, from.y));
}

export function damageBoss(world, dmg, at, opts = {}) {
  const boss = world.boss;
  if (!hittable(boss)) return;
  if (boss.heat > boss.maxHp * BOSS.heatLimit) dmg *= BOSS.heatMult;
  boss.heat += dmg;
  if (boss.armor > 0) { // nothing gets through the plates, but fire eats them
    boss.armor -= dmg * (opts.fire || boss.burn > 0 ? 1.5 : 1);
    if (opts.fire) boss.burn = BURN_FRAMES;
    boss.armorHit = 6;
    if (!opts.quiet) { spawnParticles(at.x, at.y, at.alt, '#dff4ff', 4, 3); holdCombo(world); sfxArmorHit(heard(at.x, at.y)); }
    if (boss.armor <= 0) shatterArmor(world, boss);
    return;
  }
  const weak = bossWeakness(boss), open = weak > 1;
  boss.hp -= dmg * weak * frozenMult(world);
  boss.mirrorHurt += dmg;
  if (opts.oil) boss.oil = OIL_FRAMES;
  if (opts.fire) boss.burn = BURN_FRAMES;
  if (opts.shock && world.mods.conductor && boss.oil > 0) boss.burn = BURN_FRAMES;
  if (!opts.quiet) {
    boss.flash = 5;
    spawnParticles(at.x, at.y, at.alt, open ? '#ffe14d' : '#ffffff', open ? 5 : 3, open ? 4 : 2);
    holdCombo(world);
    (open ? sfxHit : sfxArmorHit)(heard(at.x, at.y));
  }
  if (boss.hp <= 0) {
    // Stays in the world, not alive, exploding over time
    boss.hp = 0;
    boss.alive = false;
    boss.dying = true;
    boss.deathTimer = 120;
    world.hitStop = 8;
    world.bullets = world.bullets.filter(b => b.owner !== 'enemy');
    world.dangers = []; // nothing it left behind may take the win away
    setMusicIntensity(1);
    resetBossDeathPitch();
    sfxBossExplosion(heard(centerX(boss), boss.y));
  }
}

// One hit on the player. Returns screen shake.
export function hurtPlayer(world, players, p, cause, loseUpgrade = false) {
  if (!p.alive || isInvulnerable(p)) return 0;
  const at = centerOf(p), { x, y, alt } = at;
  if (p.shieldHP > 0) {
    p.shieldHP--;
    p.shieldHit = 20;
    p.invincibleTimer = Math.max(p.invincibleTimer, 16);
    spawnRing(x, y, alt, 60, C.powerup, 14);
    sfxShield();
    if (world.mods.barrier) explode(world, players, at, 260, 3, p);
    if (world.skills.aftershock) {
      world.bullets = world.bullets.filter(b => b.owner !== 'enemy' || (spawnParticles(b.x, b.y, b.alt, '#5aa2ff', 2, 2), false));
      spawnRing(x, y - 60, alt, 480, '#5aa2ff', 26);
    }
    return 2;
  }
  p.lives = Math.max(0, p.lives - (world.mods.glass ? 2 : 1));
  p.invincibleTimer = PLAYER.invincFrames * (world.skills.ghost ? 2 : 1);
  breakCombo(world);
  sfxPlayerHit();
  world.hurtFlash = 24;
  if (loseUpgrade && !world.skills.hardpoints) {
    if (p.rapidLevel > 0) p.rapidLevel--;
    else if (p.hasRocket) p.hasRocket = false;
    else if (p.spreadLevel > 0) p.spreadLevel--;
  }
  spawnExplosion(x, y, alt, 30, playerColor(p));
  if (p.lives <= 0) { destroyPlayer(world, p, cause); return 12; }
  return 7;
}

export function destroyPlayer(world, p, cause) {
  if (world.secondWind) { secondWind(world, p); return; }
  p.alive = false;
  p.lives = 0;
  world.deathCause = cause;
  world.screenFlash = 10;
  world.hitStop = 4;
  const { x, y, alt } = centerOf(p);
  spawnExplosion(x, y - 20, alt, 110, '#ff9a3c');
  spawnRing(x, y, alt, 260, playerColor(p), 40);
  spawnParticles(x, y - 20, alt, playerColor(p), 40, 7);
}

// Once per run, from the skill tree
function secondWind(world, p) {
  world.secondWind = false;
  p.lives = Math.max(p.lives, 1); // running dry does not cost the others
  p.fuel = Math.max(p.fuel, p.maxFuel * SKILL.secondWindFuel);
  p.invincibleTimer = SKILL.secondWindInvinc;
  world.bullets = world.bullets.filter(b => b.owner !== 'enemy');
  world.banner = { text: 'SECOND WIND', sub: 'THAT WAS THE ONLY ONE', color: '#ffe14d', timer: 100 };
  world.screenFlash = 14;
  world.hitStop = 10;
  const { x, y, alt } = centerOf(p);
  spawnRing(x, y - 40, alt, 420, '#ffe14d', 45);
  spawnRing(x, y - 40, alt, 240, '#ffffff', 30);
  sfxSecondWind();
}

export function playerColor(p) {
  return p.id === 1 ? C.player2 : SHIPS[p.shipType || 0].color;
}

// ── Per-tick upkeep: combo clock, chain queue, burning, barrier ──
export function updateCombat(world, players) {
  ear = players.find(p => p.alive) || players[0];
  const c = world.combo;
  if (c.tierUp > 0) c.tierUp--;
  if (c.pulse > 0) c.pulse--;
  if (c.lost > 0) c.lost--;
  // The clock is paused while there is nothing to shoot
  const targets = world.boss || world.enemies.length > 0;
  if (c.timer > 0 && targets && --c.timer === 0) breakCombo(world);

  if (world.queue.length) {
    const due = [];
    world.queue = world.queue.filter(q => (--q.delay <= 0 ? (due.push(q), false) : true));
    for (const q of due) q.fn();
  }

  const scorer = players.find(p => p.alive) || players[0];
  for (const e of world.enemies) {
    if (e.flash > 0) e.flash--;
    if (e.shocked > 0) e.shocked--;
    if (e.oil > 0) e.oil--;
    if (e.burn > 0 && --e.burn % BURN_TICK === 0) {
      spawnParticles(centerX(e), centerY(e), e.alt, '#ff7a2a', 2, 2);
      damageEnemy(world, players, e, e.oil > 0 ? 3 : 1, scorer, { quiet: true });
    }
  }
  const b = world.boss;
  if (b) {
    if (b.flash > 0) b.flash--;
    if (b.oil > 0) b.oil--;
    if (b.burn > 0 && --b.burn % BURN_TICK === 0) damageBoss(world, b.oil > 0 ? 3 : 1, centerOf(b), { quiet: true });
  }

  for (const p of players) {
    if (p.shieldHit > 0) p.shieldHit--;
    if (!world.mods.barrier || !p.alive) continue;
    if (p.shieldHP >= 2) { p.barrierTimer = 0; continue; }
    p.barrierTimer = (p.barrierTimer || 0) + 1;
    if (p.barrierTimer >= 720) {
      p.barrierTimer = 0;
      p.shieldHP++;
      spawnRing(centerX(p), centerY(p), p.alt, 60, C.powerup, 20, true);
      sfxShield();
    }
  }
}
