// ═══════════════════════════════════════════════════════
// ENCOUNTERS - now and then something else is going on in the
// canyon, in the second half of a landscape:
//   rescue  raiders are taking a freighter apart. Save it and
//           its escort flies with you until you reach the hangar
//   bounty  a gold raider that runs. Bring it down before it is gone
// ═══════════════════════════════════════════════════════

import { WORLD_W, WORLD_ALT } from './constants.js';
import { ENCOUNTER, SPAWNING, RUN } from './gameconfig.js';
import { createEnemy, createPowerUp } from './entities.js';
import { centerX, heard, addScore } from './combat.js';
import { spawnArc, spawnExplosion, spawnParticles, spawnPopup, spawnRing } from './effects.js';
import { dropSalvage } from './drops.js';
import { scaleEnemy } from './level.js';
import { sfxDistress, sfxRescued, sfxBounty, sfxExplosion, sfxEnemyShoot } from './audio.js';

// Decided when a landscape begins
export function scheduleEncounter(world) {
  world.encounter = null;
  world.encounterAt = Math.random() < ENCOUNTER.chance
    ? (world.sector * SPAWNING.bossEvery + 6.4 + Math.random() * 0.8 - 1) * SPAWNING.difficultyRampFrames : 0;
}

export function updateEncounter(world, players) {
  if (world.bombEffect && world.bombEffect.type === 'void') return; // frozen like everything else
  const E = world.encounter;
  if (!E) {
    if (!world.encounterAt || world.phase !== 'build' || world.gap || world.boss || world.gameTimer < world.encounterAt) return;
    world.encounterAt = 0;
    (Math.random() < 0.55 ? startRescue : startBounty)(world);
    return;
  }
  E.t++;
  if (E.type === 'rescue') updateRescue(world, players, E); else updateBounty(world, players, E);
}

// ── Rescue ──
function startRescue(world) {
  const side = Math.random() < 0.5 ? -1 : 1, n = ENCOUNTER.raiders + Math.min(3, world.sector);
  const ally = { x: side < 0 ? -260 : WORLD_W + 120, y: 170, alt: 150, w: 130, h: 60, vh: 24, hp: ENCOUNTER.allyHp, maxHp: ENCOUNTER.allyHp, flash: 0, side };
  const raiders = Array.from({ length: n }, (_, i) => {
    const e = scaleEnemy(world, createEnemy(i % 3 === 2 ? 'medium' : 'small', ally.x, 120, 130));
    Object.assign(e, { fires: false, raider: true, entering: true, pattern: 'raid', holdY: -1e9, holdTimer: 1e9, // moved from here only
      slot: i });
    world.enemies.push(e);
    return e;
  });
  world.encounter = { type: 'rescue', t: 0, ally, raiders, leaving: 0 };
  world.banner = { text: 'DISTRESS CALL', sub: 'SAVE THE FREIGHTER', color: '#7dffc4', timer: 110 };
  sfxDistress();
}

function updateRescue(world, players, E) {
  const a = E.ally, left = E.raiders.filter(e => e.alive);
  if (a.flash > 0) a.flash--;
  if (E.leaving) { // saved: climbs away ahead of you
    E.leaving++;
    a.y -= 1.5 + E.leaving * 0.04; a.alt += 0.9;
    if (E.leaving > 110) world.encounter = null;
    return;
  }
  const home = WORLD_W / 2 - a.w / 2 + Math.sin(E.t * 0.011) * 90;
  a.x += (home - a.x) * 0.025;
  a.alt += (140 + Math.sin(E.t * 0.017) * 26 - a.alt) * 0.04;
  a.y += (210 - a.y) * 0.02;
  for (const e of left) {
    const k = E.t * 0.02 + e.slot / E.raiders.length * Math.PI * 2;
    e.entering = E.t < 120; // free to come in from outside the corridor
    e.x += (centerX(a) - e.w / 2 + Math.cos(k) * 118 - e.x) * 0.07;
    e.y += (a.y + 46 + Math.sin(k) * 40 - e.y) * 0.07;
    e.alt += (a.alt + Math.sin(k * 1.4) * 52 - e.alt) * 0.07;
    if (E.t > 100 && (E.t + e.slot * 17) % 70 === 0) {
      spawnArc({ x: centerX(e), y: e.y, alt: e.alt }, { x: centerX(a) + (Math.random() - 0.5) * 70, y: a.y + 20, alt: a.alt });
      sfxEnemyShoot(heard(centerX(e), e.y));
      a.hp--;
      a.flash = 6;
    }
  }
  const at = { x: centerX(a), y: a.y + 20, alt: a.alt };
  if (a.hp <= 0) {
    spawnExplosion(at.x, at.y, at.alt, 170, '#ff9a3c');
    spawnParticles(at.x, at.y, at.alt, '#ffcf9a', 40, 8);
    sfxExplosion(heard(at.x, at.y));
    world.shake = Math.max(world.shake, 6);
    world.notice = { text: 'FREIGHTER LOST', color: '#ff5560', timer: 90 };
    // Its killers turn on you
    for (const e of left) Object.assign(e, { pattern: 'straight', holdTimer: 0, holdY: 0, fires: true, fireCooldown: 60 + e.slot * 20, raider: false });
    world.encounter = null;
  } else if (!left.length) {
    E.leaving = 1;
    world.escort = true;
    world.stats.rescues = (world.stats.rescues || 0) + 1;
    for (let i = 0; i < 4; i++) dropSalvage(world, at.x + (i - 1.5) * 34, at.y + 20, at.alt, 2);
    const lead = players.find(p => p.alive);
    if (lead) spawnPopup(`+${addScore(world, lead, 400)}`, at.x, at.y, at.alt, '#7dffc4', 26);
    world.banner = { text: 'FREIGHTER SAFE', sub: 'ITS ESCORT FLIES WITH YOU', color: '#7dffc4', timer: 110 };
    spawnRing(at.x, at.y, at.alt, 220, '#7dffc4', 30);
    sfxRescued();
  }
}

// ── Bounty ──
function startBounty(world) {
  const e = scaleEnemy(world, createEnemy('medium', WORLD_W / 2 - 39, -40, 140));
  e.hp = e.maxHp = Math.ceil(e.maxHp * ENCOUNTER.bountyHp);
  Object.assign(e, { fires: false, bounty: true, pattern: 'bounty', holdY: -1e9, holdTimer: 1e9 });
  world.enemies.push(e);
  world.encounter = { type: 'bounty', t: 0, target: e, length: ENCOUNTER.bountyFrames };
  world.banner = { text: 'BOUNTY', sub: 'DO NOT LET IT GET AWAY', color: '#ffd65a', timer: 100 };
  sfxBounty();
}

function updateBounty(world, players, E) {
  const e = E.target;
  if (!e.alive) {
    for (let i = 0; i < 6; i++) dropSalvage(world, centerX(e) + Math.cos(i) * 60, e.y, Math.max(40, e.alt + Math.sin(i) * 40), RUN.bossChunkMult, true);
    world.powerups.push(createPowerUp(centerX(e), e.y, e.alt, world.sector ? 'overdrive' : 'bomb'));
    world.notice = { text: 'BOUNTY COLLECTED', color: '#ffd65a', timer: 90 };
    sfxRescued();
    world.encounter = null;
    return;
  }
  if (E.t > E.length) { // gone over the horizon
    e.y -= 9;
    if (e.y > -120) return;
    e.alive = false;
    world.notice = { text: 'IT GOT AWAY', color: '#ff8a4a', timer: 90 };
    world.encounter = null;
    return;
  }
  // Weaves hard, and keeps changing its mind
  const k = E.t * 0.045, px = e.x, pa = e.alt;
  e.y += (150 + Math.sin(k * 0.7) * 50 - e.y) * 0.04;
  e.x += (WORLD_W / 2 - e.w / 2 + Math.sin(k) * 150 + Math.sin(k * 2.3) * 40 - e.x) * 0.08;
  e.alt += (WORLD_ALT / 2 + Math.sin(k * 1.31) * 88 - e.alt) * 0.08;
  e.vx = e.x - px; e.valt = e.alt - pa;
}
