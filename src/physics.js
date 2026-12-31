import { WORLD_W, WORLD_ALT, PLAYER_Y, BACK_Y, C } from './constants.js';
import {
  PLAYER, ENEMY_BULLET, FUEL, CURSE, CROWD, BOSS, ENEMIES, DAMAGE,
  GRAZE, ROLL, SHORTCUT, ABILITY, OVERDRIVE, TELEGRAPH, PACING, SKILL, DANGER, ENCOUNTER,
} from './gameconfig.js';
import { createBullet, createPowerUp, createEnemy, SHIPS } from './entities.js';
import { keys, touch, mouse, queued, clearQueued } from './input.js';
import { settings } from './settings.js';
import { spawnParticles, spawnExplosion, spawnRing, spawnPopup } from './effects.js';
import {
  sfxShoot, sfxRocket, sfxExplosion, sfxPowerup, sfxBomb, sfxFuelWarning, sfxFuelPickup,
  sfxBossExplosion, resetBossDeathPitch, sfxGraze, sfxDenied, sfxOverdrive, sfxOverdriveBeep,
  sfxRoll, sfxPerfect, sfxSalvage, sfxReserve, sfxCharge, sfxArmorHit, sfxEnemyShoot, sfxFlyby, sfxLock, setMusicIntensity,
} from './audio.js';
import { scaleEnemy, crowdLimit } from './level.js';
import {
  isInvulnerable, centerX, centerY, centerOf, distance, heard, comboMult, holdCombo, breakCombo, addScore, nearestPlayer,
  damageEnemy, damageBoss, killEnemy, explode, zap, hurtPlayer, destroyPlayer,
} from './combat.js';
import { pickWeaponKind, dropSalvage, resetDrops } from './drops.js';
import { routeValue } from './routes.js';
import { TUNNEL_X, TUNNEL_ALT } from './shortcut.js';
import { hittable, hitImage, shootAt } from './bosses.js';
import { crystalHit, mobility } from './dangers.js';
import { shotDamageMult } from './upgrades.js';
import { shieldLimit } from './skills.js';

// ── Abilities ──
export function abilityCost(world) {
  return ABILITY.fuelCost * (world.mods.reactor ? 0.5 : 1);
}
export function canAffordAbility(player, world) {
  if (world.mods.unstable) return player.abilityWait <= 0 || player.bombs > 0;
  return player.bombs > 0 || player.fuel >= abilityCost(world) + ABILITY.fuelReserve;
}

// Stored charges are free. After that, abilities burn the same fuel that keeps you alive.
export function activateAbility(player, world, players) {
  if (!player.alive) return;
  const at = centerOf(player), { x, y, alt } = at;
  if (!canAffordAbility(player, world)) {
    sfxDenied();
    world.notice = { text: world.mods.unstable ? 'CORE NOT READY' : 'NOT ENOUGH FUEL', color: '#ff5560', timer: 50 };
    return;
  }
  if (world.mods.unstable && player.abilityWait <= 0) player.abilityWait = CURSE.unstableCooldown;
  else if (player.bombs > 0) player.bombs--;
  else {
    player.fuel -= abilityCost(world);
    world.notice = { text: `-${Math.round(abilityCost(world) / player.maxFuel * 100)}% FUEL`, color: '#ffc53d', timer: 50 };
  }
  sfxBomb();
  world.screenFlash = 8;
  world.bombSlowMo = 18;
  if (world.mods.reactor) zap(world, players, { x, y: y - 120, alt }, 6, 2, player, 0, 480);

  const strong = !!world.skills.amplifier;
  switch (SHIPS[player.shipType || 0].bombName) {
    case 'EMP BLAST': {
      // Destroy all enemy shots + damage all enemies for 2
      for (let i = 0; i < 3; i++) spawnRing(x, y - 60 - i * 150, alt, 520, i % 2 ? '#ffffff' : '#5ab8ff', 26 + i * 8);
      const shots = world.bullets.reduce((n, b) => n + (b.owner === 'enemy' ? 1 : 0), 0);
      if (world.skills.recycler) player.fuel = Math.min(player.maxFuel, player.fuel + Math.min(SKILL.recyclerMax, shots * SKILL.recyclerFuel));
      if (world.skills.blackout) { world.blackout = SKILL.blackoutFrames; for (const e of world.enemies) e.charge = 0; }
      world.dangers = world.dangers.filter(d => d.type !== 'frost');
      world.bullets = world.bullets.filter(b => {
        if (b.owner !== 'enemy') return true;
        spawnParticles(b.x, b.y, b.alt, '#5ab8ff', 3, 2);
        return false;
      });
      for (const e of [...world.enemies]) if (e.alive) damageEnemy(world, players, e, strong ? 6 : 2, player);
      damageBoss(world, (strong ? 24 : 8) * (1 + world.sector), at);
      break;
    }
    case 'SONIC DASH':
      // Invincible + 3x speed + rams whatever is close for 2 seconds
      startEffect(world, 'sonic_dash', strong ? 210 : 120, player);
      player.invincibleTimer = Math.max(player.invincibleTimer, strong ? 210 : 120);
      spawnRing(x, y - 60, alt, 240, '#ffc23d', 24);
      break;
    case 'WALL':
      // Barrier ahead of the ship that stops shots for 5 seconds
      startEffect(world, 'wall', strong ? 540 : 300, null);
      break;
    case 'MEGA BURST': {
      // Heavy shots in a widening cone
      const n = strong ? 40 : 20;
      for (let i = 0; i < n; i++) {
        const a = i / 20 * Math.PI * 2 * 3, r = 0.3 + i * 2.2 / n;
        world.bullets.push(createBullet(x, y - 10, alt, Math.cos(a) * r, -PLAYER.bulletSpeed, Math.sin(a) * r, 'player', 3));
        if (world.skills.hotLoad) Object.assign(world.bullets[world.bullets.length - 1], { pierce: 9, fire: true });
      }
      spawnRing(x, y - 80, alt, 260, '#ff5560', 24);
      break;
    }
    case 'VOID':
      // All enemies freeze for 3 seconds, player untouchable
      startEffect(world, 'void', strong ? 300 : 180, player);
      player.invincibleTimer = Math.max(player.invincibleTimer, strong ? 300 : 180);
      spawnRing(x, y - 100, alt, 520, '#b57bff', 40, true);
      break;
  }
}

function startEffect(world, type, frames, player) {
  world.bombEffect = { type, timer: frames, length: frames, playerId: player ? player.id : -1, y: PLAYER_Y - 130 };
}

function startOverdrive(p, world) {
  p.overdrive = p.overdriveMax = OVERDRIVE.duration + (world.skills.overclock ? SKILL.overclockFrames : 0);
  world.screenFlash = 8;
  sfxOverdrive();
  setMusicIntensity(3);
  world.banner = { text: 'OVERDRIVE', sub: 'RAM THEM', color: '#ffe14d', timer: 80 };
}

// ── Update Player ──
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function updatePlayer(p, world, coopMode, players) {
  if (!p.alive) return;

  let ix = 0, ia = 0, fire = false, ability = false, roll = 0;
  const effect = world.bombEffect;
  const dashing = effect && effect.type === 'sonic_dash' && effect.playerId === p.id && effect.timer > 0;
  const speed = (PLAYER.baseSpeed + (p.speedBoost > 0 || p.overdrive > 0 ? PLAYER.speedBoostAmount : 0))
    * (p.speedMult || 1) * (dashing ? 2 : 1) * mobility(p);

  if (p.id === 0) {
    if (keys['KeyA']) ix = -1;
    if (keys['KeyD']) ix = 1;
    if (keys['KeyW']) ia = 1;
    if (keys['KeyS']) ia = -1;
    if (!coopMode) {
      if (keys['ArrowLeft']) ix = -1;
      if (keys['ArrowRight']) ix = 1;
      if (keys['ArrowUp']) ia = 1;
      if (keys['ArrowDown']) ia = -1;
    }
    if (!ix && !ia) {
      // Fly toward the cursor or the thumb, faster the further out it is
      if (touch.steering) { ix = touch.x; ia = touch.y; }
      else if (mouse.active) { const k = 2.6 * settings.steering / 100; ix = clamp(mouse.x * k, -1, 1); ia = clamp(mouse.y * k, -1, 1); }
    }
    if (settings.invert) ia = -ia;
    fire = !!(settings.autoFire || keys['Space'] || touch.fire || mouse.fire);
    ability = queued.ability;
    roll = queued.roll;
    queued.ability = false;
    queued.roll = 0;
  }
  if (coopMode && p.id === 1) {
    if (keys['ArrowLeft']) ix = -1;
    if (keys['ArrowRight']) ix = 1;
    if (keys['ArrowUp']) ia = 1;
    if (keys['ArrowDown']) ia = -1;
    fire = !!keys['Enter'];
    roll = queued.roll2;
    queued.roll2 = 0;
  }

  // Ease toward the wanted velocity so the view never jerks
  const len = Math.hypot(ix, ia);
  if (len > 1) { ix /= len; ia /= len; }
  if (roll && startRoll(p, roll === 2 ? Math.sign(ix) || p.rollDir : roll, world) && world.mods.shockroll) {
    zap(world, players, { ...centerOf(p), y: p.y - 60 }, 3, 2, p, 0, 420);
  }
  if (p.rollTimer > 0) p.rollTimer--;
  else if (p.rollCooldown > 0) p.rollCooldown--;
  // A roll also carries you sideways, but only if you are steering that way:
  // holding still keeps you in place to send a shot back
  const dash = p.rollTimer > ROLL.frames / 2 && Math.sign(ix) === p.rollDir ? ROLL.dash : 1;
  p.vx += (ix * speed * dash - p.vx) * PLAYER.steer;
  p.valt += (ia * speed * 0.85 - p.valt) * PLAYER.steer;
  const wind = world.tunnel ? 0 : world.weather.wind;
  let x = clamp(p.x + p.vx + wind, 8, WORLD_W - 8 - p.w), alt = clamp(p.alt + p.valt, 18, WORLD_ALT - 14);
  if (world.tunnel) { // round walls
    const dx = x + p.w / 2 - TUNNEL_X, da = alt - TUNNEL_ALT, r = Math.hypot(dx, da);
    if (r > SHORTCUT.tunnelRadius) { x -= dx * (1 - SHORTCUT.tunnelRadius / r); alt -= da * (1 - SHORTCUT.tunnelRadius / r); }
  }
  p.vx = x - p.x - wind; p.valt = alt - p.alt; // its own speed: the wind must not build up in it
  p.x = x; p.alt = alt;

  if (p.fireCooldown > 0) p.fireCooldown--;
  if (p.rocketCooldown > 0) p.rocketCooldown--;
  if (p.abilityWait > 0 && !world.bombEffect) p.abilityWait--; // the core only cools once the effect is over
  p.droneAngle += 0.045;
  updateLock(p, world);
  if (fire) fireWeapons(p, world);
  if (ability) activateAbility(p, world, players);

  burnFuel(p, world);
  if (!p.alive) return;

  // Timers - apply invincibility multiplier (deterministic fractional counter)
  if (p.invincibleTimer > 0) {
    p._invincAccum = (p._invincAccum || 0) + 1 / Math.max(1, p.invincMult || 1);
    if (p._invincAccum >= 1) { p._invincAccum -= 1; p.invincibleTimer--; }
  }
  if (p.speedBoost > 0) p.speedBoost--;
  if (p.overdrive > 0) {
    p.overdrive--;
    if (p.overdrive < OVERDRIVE.warnFrames && p.overdrive % 30 === 0) sfxOverdriveBeep(p.overdrive === 0);
    if (p.overdrive === 0) {
      p.invincibleTimer = Math.max(p.invincibleTimer, 60);
      if (!players.some(o => o.overdrive > 0)) setMusicIntensity(world.boss || world.phase === 'surge' ? 2 : world.phase === 'rest' ? 0 : 1);
    }
  }

  collectPowerups(p, world);
}

function startRoll(p, dir, world) {
  if (p.rollTimer > 0 || p.rollCooldown > 0) return false;
  p.rollTimer = ROLL.frames;
  p.rollCooldown = rollCooldown(world);
  p.rollDir = dir;
  p.rollPerfect = false;
  sfxRoll({ pan: dir * 0.4, near: 1 });
  return true;
}
export const rollCooldown = (world) => world.skills.tightRoll ? SKILL.tightRollCooldown : ROLL.cooldown;
export const perfectFrames = (world) => world.skills.steadyHands ? SKILL.steadyFrames : ROLL.perfectFrames;

// The target under the crosshair. Shots bend toward it, so rough aim still counts.
function updateLock(p, world) {
  const x = centerX(p), reach = PLAYER.aimAssist * (world.mods.seeker ? 3.5 : 1);
  let best = null, score = Infinity;
  const consider = (e) => {
    if (e.y > PLAYER_Y - 60 || e.y < -30) return;
    const off = Math.hypot(centerX(e) - x, e.alt - p.alt) - e.w * 0.4;
    if (off > reach) return;
    const s = Math.max(0, off) + (PLAYER_Y - e.y) * 0.06; // prefer the closer of two
    if (s < score) { score = s; best = e; }
  };
  for (const e of world.enemies) if (e.alive) consider(e);
  if (world.boss && world.boss.images && world.boss.phase === 'strike') world.boss.images.forEach(o => o.gone <= 0 && consider(o)); // the assist cannot tell them apart either
  else if (hittable(world.boss)) consider(world.boss);
  if (best && best !== p.lock) sfxLock();
  p.lock = best;
}

export function dronePosition(p) {
  return { x: centerX(p) + 46 + Math.cos(p.droneAngle) * 7, y: centerY(p) - 36, alt: p.alt + 16 + Math.sin(p.droneAngle) * 8 };
}

// The pilot you rescued keeps to the other side
export function escortPosition(p) {
  return { x: centerX(p) - 58 + Math.sin(p.droneAngle * 0.8) * 6, y: centerY(p) - 20, alt: p.alt + 10 + Math.cos(p.droneAngle * 0.8) * 8 };
}

// Spread adds pairs of shots: sideways, then up and down, then diagonal
const SPREAD = [[1, 0], [0, 1], [0.8, 0.8]];

function fireWeapons(p, world) {
  const x = centerX(p), y = p.y;
  const mult = shotDamageMult(world, p) * (p.overdrive > 0 ? OVERDRIVE.shotDamage : 1);
  const volley = p.fireCooldown <= 0;
  if (volley) {
    const dmg = (DAMAGE.playerBullet + (p.damageBonus || 0)) * mult;
    const shoot = (sx, sy, salt, vx, valt, side) => {
      const b = createBullet(sx, sy, salt, vx, -PLAYER.bulletSpeed, valt, 'player', dmg);
      b.pierce = world.mods.pierce ? 2 : 0;
      b.side = side;
      // Straight shots always get the assist, angled ones only with Seeker
      b.target = !vx && !valt || world.mods.seeker ? p.lock : null;
      world.bullets.push(b);
    };
    p.gunSide = -p.gunSide;
    shoot(x, y, p.alt, 0, 0, p.gunSide);
    for (let i = 0; i < (p.spreadLevel || 0); i++) {
      const [dx, da] = SPREAD[i];
      shoot(x, y, p.alt, dx, da, 1);
      shoot(x, y, p.alt, -dx, -da, -1);
    }
    if (world.escort) { const d = escortPosition(p); shoot(d.x, d.y, d.alt, 0, 0, 0); const b = world.bullets[world.bullets.length - 1]; b.target = p.lock; b.damage = ENCOUNTER.escortDamage * (1 + world.sector); b.pierce = 0; }
    if (world.mods.wingman) { const d = dronePosition(p); shoot(d.x, d.y, d.alt, 0, 0, 0); world.bullets[world.bullets.length - 1].target = p.lock; }

    sfxShoot();
    world.muzzle = 3;
    // Rapid: LV0=normal, LV1=half cooldown, LV2=third cooldown
    let rate = 1 + (p.rapidLevel || 0) + (p.overdrive > 0 ? 1 : 0);
    if (world.mods.adrenaline) rate *= 1 + 0.12 * (comboMult(world) - 1);
    // Whole ticks, except for Redline: it carries the rest over, so 50% faster is exactly that
    p.fireCooldown = Math.min(0, p.fireCooldown) + Math.max(2, Math.floor(PLAYER.fireRate / rate)) / (world.mods.redline ? CURSE.redlineRate : 1);
  }
  // Rockets: separate slower cooldown (3x bullet rate)
  const launch = () => {
    const r = createBullet(x, y, p.alt, 0, -PLAYER.bulletSpeed * 0.7, 0, 'player', DAMAGE.rocketDirect * mult, true);
    r.target = p.lock;
    r.side = p.gunSide * 1.6;
    world.bullets.push(r);
    sfxRocket();
  };
  if (p.hasRocket && p.rocketCooldown <= 0) { launch(); p.rocketCooldown = PLAYER.rocketFireRate; }
  if (volley && world.mods.payload && ++p.shotCount % 6 === 0) launch();
}

function burnFuel(p, world) {
  if (world.tunnel) return; // the shortcut is free
  if (p.fuelPauseTimer > 0) {
    p.fuelPauseTimer--;
  } else if (p.overdrive <= 0) {
    const burnExtra = Math.max(0, world.difficulty - FUEL.burnRateScaleStart) * FUEL.burnRateScale;
    const rest = world.phase === 'rest' ? PACING.restFuelMult : 1;
    p.fuel -= (FUEL.burnRate + burnExtra) * (p.fuelBurnMult || 1.0) * rest * routeValue(world, 'burn') * (world.sector ? 1 : CROWD.firstBurn) * (world.mods.redline ? CURSE.redlineBurn : 1);
  }
  if (p.fuel <= 0) {
    p.fuel = 0;
    if (p.lives > 1) reserveTank(p, world);
    else destroyPlayer(world, p, 'OUT OF FUEL');
    return;
  }
  if (p.fuel / p.maxFuel < FUEL.warningThreshold) {
    p._fuelWarnTimer = (p._fuelWarnTimer || 0) + 1;
    if (p._fuelWarnTimer % 30 === 0) sfxFuelWarning();
  } else {
    p._fuelWarnTimer = 0;
  }
}

// Running dry costs a life, like any other mistake
function reserveTank(p, world) {
  p.lives--;
  p.fuel = p.maxFuel * FUEL.reserve;
  p.invincibleTimer = Math.max(p.invincibleTimer, PLAYER.invincFrames * (world.skills.ghost ? 2 : 1));
  breakCombo(world);
  world.hurtFlash = 24;
  world.shake = Math.max(world.shake, 6);
  world.notice = { text: 'RESERVE TANK: -1 LIFE', color: '#ffc53d', timer: 100 };
  sfxReserve();
}

const POWERUP_LABEL = {
  spread: 'SPREAD UP', rapid: 'RAPID UP', rocket: 'ROCKETS', speed: 'SPEED', shield: 'SHIELD +3',
  bomb: 'ABILITY +1', fuel: '+FUEL',
};

function collectPowerups(p, world) {
  for (const pu of world.powerups) {
    if (!pu.alive || Math.abs(pu.y - p.y) > pu.h || Math.abs(pu.x - centerX(p)) > pu.w || Math.abs(pu.alt - p.alt) > pu.vh * 1.6) continue;
    pu.alive = false;
    if (pu.kind === 'salvage') { collectSalvage(world, p, pu); continue; }
    const color = pu.kind === 'fuel' ? '#ffc53d' : C.powerup;
    spawnParticles(pu.x, pu.y - 40, pu.alt, color, 10, 3);
    if (POWERUP_LABEL[pu.kind]) world.notice = { text: POWERUP_LABEL[pu.kind], color, timer: 50 };
    switch (pu.kind) {
      case 'spread': p.spreadLevel = Math.min((p.spreadLevel || 0) + 1, PLAYER.spreadMaxLevel); break;
      case 'rocket': p.hasRocket = true; break;
      case 'rapid': p.rapidLevel = Math.min((p.rapidLevel || 0) + 1, PLAYER.rapidMaxLevel); break;
      case 'speed': p.speedBoost = PLAYER.speedBoostDuration; break;
      case 'shield': p.shieldHP = Math.min(p.shieldHP + 3, shieldLimit(world)); break;
      case 'bomb': p.bombs = Math.min(p.bombs + 1, 5); break;
      case 'overdrive': startOverdrive(p, world); continue;
      case 'fuel': p.fuel = Math.min(p.fuel + FUEL.fuelPickupAmount, p.maxFuel); sfxFuelPickup(); break;
    }
    sfxPowerup();
  }
}

function collectSalvage(world, p, pu) {
  world.salvage += pu.value;
  world.salvageStreak = world.salvageStreakTimer > 0 ? world.salvageStreak + 1 : 0;
  world.salvageStreakTimer = 60;
  spawnParticles(pu.x, pu.y - 40, pu.alt, '#ff9d5c', 6, 3);
  spawnPopup(`+${pu.value}`, pu.x, PLAYER_Y - 60, pu.alt + 18, '#ffb07a', 17);
  sfxSalvage(world.salvageStreak);
}

// Do two boxes overlap in all three directions? extra widens the first one.
function overlap(a, b, extra = 0) {
  return Math.abs(centerX(a) - centerX(b)) < (a.w + b.w) / 2 + extra
    && Math.abs(a.alt - b.alt) < a.vh + b.vh + extra
    && Math.abs(centerY(a) - centerY(b)) < (a.h + b.h) / 2 + extra;
}

// ── Update Enemies ──
export function updateEnemies(world, players) {
  if (world.bombEffect && --world.bombEffect.timer <= 0) world.bombEffect = null;
  const isFrozen = world.bombEffect && world.bombEffect.type === 'void';
  if (world.blackout > 0) world.blackout--;
  world.aimLimit = crowdLimit(world, 'aiming');
  world.aiming = world.enemies.reduce((n, e) => n + (e.alive && e.charge > 0 && !e.isStationary ? 1 : 0), 0);
  const hunter = players.find(p => p.alive && p.overdrive > 0);

  for (const e of [...world.enemies]) {
    if (!e.alive) continue;
    e.animTimer += 0.025;
    if (isFrozen) continue;

    const slow = e.oil > 0 ? 0.6 : 1; // oil slick
    e.fleeing = false;

    if (e.isStationary) {
      updateMine(world, players, e, slow);
      continue;
    }

    moveEnemy(world, players, e, slow);
    if (hunter && !e.isFuelRock) {
      // Overdrive flips the roles: the canyon rushes at them and they scatter
      e.fleeing = true;
      e.charge = 0;
      e.y += OVERDRIVE.rush;
      if (e.y > 200) {
        e.x += Math.sign(centerX(e) - centerX(hunter) || 1) * 0.9;
        const d = e.patternData;
        if (d.originX != null) d.originX += Math.sign(centerX(e) - centerX(hunter) || 1) * 0.9;
      }
    }
    if (!e.entering) e.x = clamp(e.x, 4, WORLD_W - 4 - e.w);
    e.alt = clamp(e.alt, e.vh, WORLD_ALT - e.vh * 0.5);

    if (!e.passed && e.y > PLAYER_Y + 10) { e.passed = true; flyby(players, e); }
    if (e.y > BACK_Y) { e.alive = false; continue; }
    if (e.fires && e.y > 20 && !e.fleeing) enemyFire(world, players, e);
  }
  world.enemies = world.enemies.filter(e => e.alive);
}

function flyby(players, o) {
  const p = nearestPlayer(players, centerX(o));
  if (p.alive && Math.hypot(centerX(o) - centerX(p), o.alt - p.alt) < 130) sfxFlyby(heard(centerX(o), PLAYER_Y));
}

function moveEnemy(world, players, e, slow) {
  if (e.isKamikaze) {
    const target = closestPlayer(players, e);
    e.kamikazeSpeed = Math.min(e.kamikazeSpeed + 0.035, 6.5);
    if (target && !e.passed && e.y < PLAYER_Y - 50) {
      const dx = centerX(target) - centerX(e), da = target.alt - e.alt, dy = PLAYER_Y - e.y;
      const dist = Math.hypot(dx, da, dy) || 1;
      e.vx = dx / dist * e.kamikazeSpeed;
      e.valt = da / dist * e.kamikazeSpeed;
    }
    // Commits to a straight line at the end, so a late dodge works
    e.x += e.vx * slow;
    e.alt += e.valt * slow;
    e.y += Math.max(1.2, e.kamikazeSpeed * 0.95) * slow;
    return;
  }

  // Fighters pull up at mid range, circle for a while, then break past you
  let speed = e.speed * slow;
  if (e.holdTimer > 0 && e.y >= e.holdY) { e.holdTimer--; speed = 0; }
  else if (e.holdY > 0 && e.holdTimer <= 0) speed = Math.min(5, (e.breakSpeed = (e.breakSpeed || 1) + 0.06)) * slow;
  e.y += speed;

  if (e.isSpawner && --e.spawnTimer <= 0) {
    e.spawnTimer = e.spawnRate;
    const child = scaleEnemy(world, createEnemy('small', centerX(e) - 23, e.y + e.h, e.alt));
    child.pattern = 'zigzag';
    child.patternData = { amp: 60, ampAlt: 40, freq: 0.014, phase: 0 };
    world.enemies.push(child);
    spawnRing(centerX(e), e.y + e.h, e.alt, 70, C.enemyBig, 14);
  }

  const d = e.patternData, px = e.x, pa = e.alt;
  d.t = (d.t || 0) + 1;
  switch (e.pattern) {
    case 'zigzag': {
      if (d.originX == null) { d.originX = e.x; d.originAlt = e.alt; }
      const ease = Math.min(1, d.t / 60);
      e.x = d.originX + Math.sin(d.t * d.freq * 1.7 + d.phase) * d.amp * ease;
      e.alt = d.originAlt + Math.sin(d.t * d.freq * 2.3 + d.phase * 2) * (d.ampAlt || 0) * ease;
      break;
    }
    case 'vformation':
      e.x = d.originX + (Math.sin(d.t * 0.016 + d.phase) - Math.sin(d.phase)) * d.swing;
      break;
    case 'leftEntry':
    case 'rightEntry': {
      // Sweep in from the side, then come straight at you
      const dir = e.pattern === 'leftEntry' ? 1 : -1;
      e.entering = !d.entered;
      if (d.entered) break;
      e.x += 3.4 * dir * slow;
      e.y -= speed * 0.6;
      if ((e.x - d.targetX) * dir > 0) d.entered = true;
      break;
    }
  }
  e.vx = e.x - px;
  e.valt = e.alt - pa;
}

function closestPlayer(players, e) {
  let best = null, bd = Infinity;
  for (const p of players) {
    if (!p.alive) continue;
    const d = Math.hypot(centerX(p) - centerX(e), p.alt - e.alt);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

// Mines light a short fuse when you get close, then hit everything nearby
function updateMine(world, players, e, slow) {
  e.y += (e.speed + (players.some(p => p.overdrive > 0) ? OVERDRIVE.rush : 0)) * slow;
  if (e.y > BACK_Y) { e.alive = false; return; }
  const at = centerOf(e);
  if (!e.fuse) {
    if (e.y < PLAYER_Y && players.some(p => p.alive && distance(centerOf(p), at) < e.explosionRadius)) {
      e.fuse = ENEMIES.mine.fuse;
      sfxCharge('mine', e.fuse / 60, heard(at.x, at.y));
    }
    return;
  }
  e.charge = 1 - e.fuse / ENEMIES.mine.fuse;
  if (--e.fuse > 0) return;
  e.alive = false;
  sfxExplosion(heard(at.x, at.y));
  explode(world, players, at, e.explosionRadius * 1.4, ENEMIES.mine.blastDamage, nearestPlayer(players, at.x), { depth: 1 });
  for (const p of players) {
    if (p.alive && distance(centerOf(p), at) < e.explosionRadius * 0.85) {
      world.shake = Math.max(world.shake, hurtPlayer(world, players, p, 'MINE'));
    }
  }
}

function enemyFire(world, players, e) {
  if (world.blackout > 0) return;
  if (e.y > PLAYER_Y - ENEMY_BULLET.minRange) { e.charge = 0; return; }
  // Only so many may take aim at once. The others wait their turn, just short of it
  if (e.charge === 0 && e.fireCooldown - 1 < TELEGRAPH.enemyCharge && world.aiming >= world.aimLimit) return;
  e.fireCooldown--;
  // Wind-up: the muzzle glows brighter until the shot leaves
  if (e.charge === 0 && e.fireCooldown < TELEGRAPH.enemyCharge) world.aiming++;
  e.charge = e.fireCooldown < TELEGRAPH.enemyCharge ? 1 - e.fireCooldown / TELEGRAPH.enemyCharge : 0;
  if (e.fireCooldown > 0) return;
  const cfg = ENEMIES[e.enemyType];
  e.fireCooldown = (cfg.fireCooldownMin + Math.random() * (cfg.fireCooldownMax - cfg.fireCooldownMin)) * Math.max(ENEMY_BULLET.minPause, 1 - world.difficulty * ENEMY_BULLET.ratePerLevel) / routeValue(world, 'fireRate');
  e.charge = 0;
  const target = nearestPlayer(players, centerX(e));
  const from = { x: centerX(e), y: e.y + e.h, alt: e.alt };
  const blur = 1 + world.weather.strength * (DANGER.storm.aimBlur - 1); // nobody sees well in a sandstorm
  const miss = () => (Math.random() - 0.5) * 2 * ENEMY_BULLET.aimError * blur;
  const speed = Math.min(ENEMY_BULLET.maxSpeed, ENEMY_BULLET.speed + world.difficulty * ENEMY_BULLET.speedPerLevel) * routeValue(world, 'shotSpeed');
  const lead = world.difficulty >= ENEMY_BULLET.leadFrom ? Math.random() * 28 : 0; // frames of movement to anticipate
  const x = clamp(centerX(target) + target.vx * lead, 10, WORLD_W - 10) + miss(), alt = clamp(target.alt + target.valt * lead, 10, WORLD_ALT) + miss();
  for (const off of e.enemyType === 'big' ? [-70, 0, 70] : [0]) shootAt(world, from, x + off, alt, speed);
  sfxEnemyShoot(heard(from.x, from.y));
}

// ── Update Hazards (unkillable obstacles) ──
export function updateHazards(world, players) {
  for (const h of world.hazards) {
    // The path is marked before the saw enters
    if (h.warn > 0) { h.warn--; continue; }
    h.animTimer += 0.08;
    stepHazard(h);
    if (!h.passed && h.y > PLAYER_Y + 10) { h.passed = true; flyby(players, h); }
    if (h.y > BACK_Y) { h.alive = false; continue; }

    for (const p of players) {
      if (!p.alive || !overlap(p, h, p.overdrive > 0 ? OVERDRIVE.ramReach : -10)) continue;
      if (p.overdrive > 0) {
        // Nothing survives a ship in overdrive
        h.alive = false;
        spawnExplosion(centerX(h), centerY(h), h.alt, 90, '#ff8800');
        addScore(world, p, 50);
        sfxExplosion(heard(centerX(h), h.y));
        break;
      }
      if (p.invincibleTimer > 0) continue;
      // Strip everything + halve fuel, no damage to lives
      p.spreadLevel = 0;
      p.hasRocket = false;
      p.rapidLevel = 0;
      p.speedBoost = 0;
      p.shieldHP = 0;
      p.fuel = Math.floor(p.fuel / 2);
      p.invincibleTimer = 60;
      world.notice = { text: 'WEAPONS STRIPPED', color: '#ff8800', timer: 70 };
      world.shake = Math.max(world.shake, 9);
      world.hurtFlash = 14;
      sfxArmorHit();
    }
  }
  world.hazards = world.hazards.filter(h => h.alive);

  // Shots bounce off saws
  for (const b of world.bullets) {
    if (b.owner !== 'player') continue;
    for (const h of world.hazards) {
      if (h.warn <= 0 && b.y > h.y - 6 && b.y < h.y + h.h && Math.hypot(b.x - centerX(h), b.alt - h.alt) < h.vh * 0.9) {
        b.alive = false;
        spawnParticles(b.x, b.y, b.alt, '#ffd9a0', 2, 3);
        break;
      }
    }
  }
  world.bullets = world.bullets.filter(b => b.alive);
}

// One tick of saw movement, bouncing off the edges of the corridor. Also used to draw its path.
export function stepHazard(h) {
  h.y += h.speed;
  h.x += h.vx;
  h.alt += h.valt;
  if (h.x < 0) h.vx = Math.abs(h.vx); else if (h.x + h.w > WORLD_W) h.vx = -Math.abs(h.vx);
  if (h.alt < h.vh * 0.6) h.valt = Math.abs(h.valt); else if (h.alt > WORLD_ALT - h.vh * 0.5) h.valt = -Math.abs(h.valt);
}

// ── Update Bullets ──
export function updateBullets(world, players) {
  const wallY = world.bombEffect && world.bombEffect.type === 'wall' ? world.bombEffect.y : null;
  const status = { fire: !!world.mods.incendiary, oil: !!world.mods.oil };

  for (const b of world.bullets) {
    if (!b.alive) continue;
    b.age++;
    if (b.target) steer(world, b);
    if (world.dangers.length && crystalHit(world, players, b)) { b.alive = false; continue; }
    b.x += b.vx;
    b.y += b.vy;
    b.alt += b.valt;

    if (b.owner === 'player') {
      if (b.y < -60 || Math.abs(b.x - WORLD_W / 2) > 420) { b.alive = false; continue; }
      playerBulletHits(world, players, b, status);
    } else {
      if (wallY !== null && b.y >= wallY && b.y - b.vy < wallY) {
        b.alive = false;
        spawnParticles(b.x, b.y, b.alt, '#44ffaa', 3, 2);
        if (world.skills.bulwark) {
          const lead = players.find(p => p.alive), back = createBullet(b.x, wallY - 4, b.alt, -b.vx, -PLAYER.bulletSpeed, -b.valt, 'player', 3 * (lead ? shotDamageMult(world, lead) : 1));
          back.homing = back.reflected = true;
          back.target = world.enemies.find(e => e.alive && e.y > 0 && e.y < wallY - 60) || (hittable(world.boss) ? world.boss : null);
          world.bullets.push(back);
        }
        continue;
      }
      if (b.y > BACK_Y) { b.alive = false; continue; }
      if (world.mods.lodestone && b.y < PLAYER_Y - 90) { // the curse: they come looking for you
        const p = nearestPlayer(players, b.x), t = Math.max(8, (PLAYER_Y - b.y) / b.vy);
        b.vx += clamp((centerX(p) - b.x) / t - b.vx, -CURSE.lodePull, CURSE.lodePull);
        b.valt += clamp((p.alt - b.alt) / t - b.valt, -CURSE.lodePull, CURSE.lodePull);
      }
      const plane = PLAYER_Y + 15;
      if (b.y >= plane && b.y - b.vy < plane) enemyBulletCrosses(world, players, b);
    }
  }

  contactDamage(world, players);

  world.bullets = world.bullets.filter(b => b.alive);
  updatePowerups(world, players);
}

// Pickups drift in, and the ship pulls them the last stretch
function updatePowerups(world, players) {
  const { magnet } = world.skills, reach = magnet ? SKILL.magnetReach : 170, from = magnet ? SKILL.magnetFrom : 330, pull = magnet ? SKILL.magnetPull : 0.045;
  const speed = world.tunnel ? world.ground : 2.4 + (players.some(p => p.overdrive > 0) ? OVERDRIVE.rush : 0);
  for (const pu of world.powerups) {
    if (!pu.alive) continue;
    pu.y += speed;
    pu.bobTime += 0.06;
    const p = nearestPlayer(players, pu.x);
    if (p.alive && pu.y > PLAYER_Y - from) {
      const dx = centerX(p) - pu.x, da = p.alt - pu.alt;
      if (Math.hypot(dx, da) < (world.tunnel ? 60 : reach)) { pu.x += dx * pull; pu.alt += da * pull; }
    }
    if (pu.y > BACK_Y) pu.alive = false;
  }
  world.powerups = world.powerups.filter(p => p.alive);
}

function steer(world, b) {
  const t = b.target;
  if (!t.alive || t === b.last || t.y > b.y) { b.target = null; return; }
  const time = Math.max(3, (b.y - centerY(t)) / (-b.vy + 2));
  const pull = b.reflected || b.homing ? 2 : PLAYER.aimPull * (world.mods.seeker ? 2 : 1), max = b.reflected || b.homing ? 14 : world.mods.seeker ? 7 : 3;
  b.vx = clamp(b.vx + clamp((centerX(t) + t.vx * time - b.x) / time - b.vx, -pull, pull), -max, max) || 0;
  b.valt = clamp(b.valt + clamp((t.alt + t.valt * time - b.alt) / time - b.valt, -pull, pull), -max, max) || 0;
}

function playerBulletHits(world, players, b, status) {
  const { x, y, alt } = b, reach = b.isRocket ? 12 : 5;
  for (const e of world.enemies) {
    if (!(y > e.y - 4 && y < e.y + e.h + 7 && x > e.x - reach && x < e.x + e.w + reach && Math.abs(alt - e.alt) < e.vh + reach)) continue;
    if (!e.alive || e === b.last) continue;
    const scorer = nearestPlayer(players, x);

    // Front shield soaks hits first
    if (e.hasShield && e.shieldHP > 0) {
      e.shieldHP--;
      e.shieldHit = 10;
      b.alive = false;
      spawnParticles(x, y, alt, '#4f8dff', 4, 3);
      sfxArmorHit(heard(x, y));
      holdCombo(world);
      return;
    }

    if (b.isRocket) {
      b.alive = false;
      rocketBlast(world, players, b, scorer, status);
      return;
    }
    if (b.pierce > 0) { b.pierce--; b.last = e; } else b.alive = false;
    damageEnemy(world, players, e, b.damage, scorer, b.depth || b.fire ? { ...status, fire: status.fire || b.fire, depth: b.depth } : status);
    if (e.alive) spawnParticles(x, y, alt, '#ffffff', 2, 2.5);
    if (!b.alive) return;
  }

  const boss = world.boss, inside = (o) => y < o.y + o.h && y > o.y - 20 && x > o.x && x < o.x + o.w && Math.abs(alt - o.alt) < o.vh;
  const burning = b.fire ? { ...status, fire: true } : status;
  if (b.alive && boss && boss.images && boss.phase === 'strike') { // until they part, they are one target
    const image = boss.images.find(o => o.gone <= 0 && inside(o));
    if (!image) return;
    b.alive = false;
    if (image.real) damageBoss(world, b.damage, b, burning); else hitImage(world, image, players);
  } else if (b.alive && hittable(boss) && inside(boss)) {
    b.alive = false;
    if (b.isRocket) spawnExplosion(x, y, alt, 60, '#ffaa22');
    damageBoss(world, b.damage, b, burning);
  }
}

// Rocket AOE: damage falls off with distance
function rocketBlast(world, players, b, scorer, status) {
  const R = PLAYER.rocketAoeRadius;
  const mult = b.damage / DAMAGE.rocketDirect;
  spawnExplosion(b.x, b.y, b.alt, R * 0.8, '#ffaa22');
  sfxExplosion(heard(b.x, b.y));
  for (const e of world.enemies) {
    if (!e.alive) continue;
    const dist = distance(centerOf(e), b) - e.w * 0.3;
    if (dist >= R) continue;
    const dmg = dist < R * 0.4 ? PLAYER.rocketAoeInnerDmg : dist < R * 0.7 ? PLAYER.rocketAoeMidDmg : PLAYER.rocketAoeOuterDmg;
    damageEnemy(world, players, e, dmg * mult, scorer, status);
  }
}

// A shot reaches the player's plane: it is rolled away, it hits, it grazes, or it misses
function enemyBulletCrosses(world, players, b) {
  for (const p of players) {
    if (!p.alive) continue;
    const dx = Math.abs(b.x - centerX(p)) - p.w / 2 - 3, da = Math.abs(b.alt - p.alt) - p.vh - 3;
    if (p.rollTimer > 0) {
      const age = ROLL.frames - p.rollTimer;
      if (age <= perfectFrames(world) && Math.hypot(b.x - centerX(p), b.alt - p.alt) < ROLL.perfectRadius) { reflect(world, p, b); return; }
      if (dx < ROLL.guard && da < ROLL.guard) {
        b.alive = false;
        spawnParticles(b.x, PLAYER_Y - 12, b.alt, '#ffffff', 5, 4);
        sfxArmorHit(heard(b.x, PLAYER_Y));
        holdCombo(world);
        return;
      }
    }
    if (dx < 0 && da < 0) {
      if (p.overdrive > 0) { b.alive = false; return; }
      if (p.invincibleTimer > 0) continue;
      b.alive = false;
      world.shake = Math.max(world.shake, hurtPlayer(world, players, p, 'SHOT DOWN', true));
      return;
    }
    const reach = GRAZE.margin * (world.skills.lightTouch ? SKILL.lightTouch : 1);
    if (!isInvulnerable(p) && !b.grazed && dx < reach && da < reach) graze(world, players, p, b);
  }
}

// Perfect roll: the shot turns around and goes for an enemy
function reflect(world, p, b) {
  b.alive = false;
  const boss = hittable(world.boss) ? world.boss : null;
  let target = p.lock && p.lock.alive ? p.lock : null, best = Infinity;
  if (!target) for (const e of world.enemies) {
    const d = Math.hypot(centerX(e) - b.x, e.alt - b.alt) + (PLAYER_Y - e.y) * 0.4;
    if (e.alive && e.y < PLAYER_Y - 60 && e.y > -30 && d < best) { best = d; target = e; }
  }
  target = target || boss;
  const speed = PLAYER.bulletSpeed * 1.4, from = PLAYER_Y - 14;
  const time = target ? Math.max(4, (from - centerY(target)) / speed) : 60;
  const back = createBullet(b.x, from, b.alt, target ? (centerX(target) - b.x) / time : 0, -speed, target ? (target.alt - b.alt) / time : 0, 'player', ROLL.reflectDamage * shotDamageMult(world, p));
  back.reflected = true;
  back.target = target;
  world.bullets.push(back);
  spawnParticles(b.x, PLAYER_Y - 14, b.alt, '#fff3c4', 6, 5);

  if (p.rollPerfect) return; // the rest is once per roll, however many shots come back
  p.rollPerfect = true;
  p.rollCooldown = 0;
  world.stats.perfects++;
  p.fuel = Math.min(p.fuel + ROLL.fuel, p.maxFuel);
  addScore(world, p, ROLL.score);
  if (world.skills.slipstream && p.slipAt <= world.ticks && p.bombs < 5) { p.slipAt = world.ticks + SKILL.slipstreamWait; p.bombs++; }
  holdCombo(world, 1);
  world.hitStop = 4;
  world.screenFlash = 5;
  world.notice = { text: 'PERFECT', color: '#fff3a0', timer: 45 };
  spawnRing(centerX(p), PLAYER_Y - 10, p.alt, 120, '#fff3c4', 20);
  sfxPerfect();
}

function graze(world, players, p, b) {
  b.grazed = true;
  world.stats.grazes++;
  p.fuel = Math.min(p.fuel + GRAZE.fuel * (world.mods.lodestone ? 3 : 1), p.maxFuel);
  addScore(world, p, GRAZE.score);
  holdCombo(world, 1);
  world.graze = { x: Math.sign(b.x - centerX(p)), alt: Math.sign(b.alt - p.alt), timer: 26 };
  sfxGraze({ pan: clamp((b.x - centerX(p)) / 30, -1, 1), near: 1 });
  if (world.mods.lodestone) zap(world, players, { ...centerOf(p), y: p.y - 60 }, 3, 2 + world.sector, p, 0, 420);
  if (world.mods.grazecoil) zap(world, players, { ...centerOf(p), y: p.y - 60 }, 1, 2, p, 0, 420);
}

function contactDamage(world, players) {
  for (const p of players) {
    if (!p.alive) continue;
    const effect = world.bombEffect;
    const dashing = effect && effect.type === 'sonic_dash' && effect.playerId === p.id;
    const ramming = p.overdrive > 0 || dashing;
    for (const e of world.enemies) {
      if (!e.alive || !overlap(p, e, ramming ? OVERDRIVE.ramReach : -6)) continue;
      if (p.overdrive > 0) { damageEnemy(world, players, e, OVERDRIVE.ramDamage, p); world.shake = Math.max(world.shake, 4); }
      else if (dashing) {
        damageEnemy(world, players, e, 3, p);
        if (!e.alive && world.skills.ramjet) p.fuel = Math.min(p.maxFuel, p.fuel + SKILL.ramjetFuel);
        if (!e.alive && world.skills.comet) explode(world, players, centerOf(e), 150, 4 * (1 + world.sector), p, { fire: true, depth: 1 });
      }
      else if (p.invincibleTimer <= 0) {
        killEnemy(world, players, e, p);
        world.shake = Math.max(world.shake, hurtPlayer(world, players, p, 'COLLISION'));
        if (!p.alive) break;
      }
    }
  }
}

// ── Reset module-scoped state between games ──
export function resetPhysicsState(now) {
  resetDrops(now);
  clearQueued();
}
