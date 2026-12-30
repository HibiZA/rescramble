// ═══════════════════════════════════════════════════════
// HIDDEN SHORTCUT - now and then there is a gap in the canyon
// wall. Three faint sparks and a chime on that side give it away.
// Fly into it and you get a fast tunnel full of loot that comes
// out one level further on. Rock slabs make you earn it.
// ═══════════════════════════════════════════════════════

import { WORLD_W, WORLD_ALT, PLAYER_Y, BACK_Y } from './constants.js';
import { SHORTCUT, SPAWNING, PACING, RUN, SKILL } from './gameconfig.js';
import { createPowerUp } from './entities.js';
import { offerBonus } from './level.js';
import { centerX, addScore, hurtPlayer } from './combat.js';
import { pickWeaponKind, dropSalvage } from './drops.js';
import { spawnParticles, spawnPopup } from './effects.js';
import { sfxSecret, sfxShortcut, sfxUpgrade, sfxExplosion, setMusicIntensity } from './audio.js';

export const TUNNEL_X = WORLD_W / 2, TUNNEL_ALT = WORLD_ALT / 2;

export function scheduleShortcut(world, delay) {
  world.shortcutAt = world.gameTimer + delay + Math.random() * SHORTCUT.spread;
}

export function updateShortcut(world, players) {
  if (world.tunnel) { updateTunnel(world, players); return; }
  if (world.gap) { updateGap(world, players); return; }
  if (world.phase !== 'build' || world.encounter || !world.shortcutAt || world.gameTimer < world.shortcutAt) return;

  world.shortcutAt = 0; // one per climb
  // Too close to the next swarm or boss: skip it, the player has enough to look at
  const nextPeak = (world.lastPeak + PACING.peakEvery - 1) * SPAWNING.difficultyRampFrames;
  if (nextPeak - world.gameTimer < SHORTCUT.quietFrames) return;
  const side = Math.random() < 0.5 ? -1 : 1;
  world.gap = {
    side, x: side < 0 ? -SHORTCUT.gapInset : WORLD_W + SHORTCUT.gapInset,
    alt: 66 + Math.random() * (WORLD_ALT - 132), y: SHORTCUT.gapStart, chimed: false,
  };
}

function updateGap(world, players) {
  const g = world.gap;
  g.y += world.ground;
  if (!g.chimed && g.y > SHORTCUT.chimeAt) { g.chimed = true; sfxSecret({ pan: g.side * 0.9, near: 0.6 }); }
  if (g.y < PLAYER_Y) return;
  if (g.passed) { if (g.y > BACK_Y + 60) world.gap = null; return; }
  g.passed = true;
  const wide = world.skills.pathfinder ? SKILL.pathfinderReach : 1;
  const found = world.phase === 'build' && players.some(p => p.alive
    && Math.abs(centerX(p) - g.x) < SHORTCUT.reachX * wide && Math.abs(p.alt - g.alt) < SHORTCUT.reachAlt * wide);
  if (found) enterTunnel(world, players);
  else if (world.stats.missedGaps++ < 2) world.notice = { text: 'YOU PASSED A HIDDEN GAP', color: '#ffe9a8', timer: 80 };
}

export function enterTunnel(world, players) {
  world.gap = null;
  world.tunnel = { t: 0, slabs: [], angle: Math.random() * Math.PI * 2 };
  world.fade = 1;
  // Whatever was chasing you is left behind
  world.enemies = []; world.bullets = []; world.hazards = []; world.powerups = []; world.queue = []; world.dangers = [];
  const alive = players.filter(p => p.alive);
  alive.forEach((p, i) => {
    p.x = p.prevX = TUNNEL_X - p.w / 2 + (i - (alive.length - 1) / 2) * 60;
    p.alt = p.prevAlt = TUNNEL_ALT;
    p.vx = p.valt = 0;
    p.lock = null;
    p.invincibleTimer = Math.max(p.invincibleTimer, 40);
  });
  world.banner = { text: 'HIDDEN SHORTCUT', sub: 'FLY THE OPEN SIDE', color: '#ffe14d', timer: 90 };
  sfxShortcut();
  setMusicIntensity(2);
}

function updateTunnel(world, players) {
  const T = world.tunnel;
  T.t++;
  const left = SHORTCUT.frames - T.t;

  // Slabs block one half each. A fuel cell floats in the open half, so loot shows the way.
  if (T.t % SHORTCUT.slabEvery === 1 && left > SHORTCUT.clearFrames) {
    T.angle += (Math.random() < 0.5 ? -1 : 1) * (Math.PI / 2 + Math.random() * Math.PI * 0.5);
    T.slabs.push({ y: SHORTCUT.slabStart, angle: T.angle, passed: false });
    world.powerups.push(createPowerUp(TUNNEL_X - Math.cos(T.angle) * 80, SHORTCUT.slabStart - 30, TUNNEL_ALT - Math.sin(T.angle) * 80, 'fuel'));
    dropSalvage(world, TUNNEL_X - Math.cos(T.angle) * 80, SHORTCUT.slabStart - 110, TUNNEL_ALT - Math.sin(T.angle) * 80, RUN.tunnelChunkMult);
  }
  if (left === SHORTCUT.clearFrames - 10) {
    const scorer = players.find(p => p.alive) || players[0];
    world.powerups.push(createPowerUp(TUNNEL_X - 45, SHORTCUT.slabStart, TUNNEL_ALT, pickWeaponKind(scorer)));
    world.powerups.push(createPowerUp(TUNNEL_X + 45, SHORTCUT.slabStart - 60, TUNNEL_ALT, 'bomb'));
  }

  for (const s of T.slabs) {
    s.y += world.ground;
    if (s.passed || s.y < PLAYER_Y) continue;
    s.passed = true;
    for (const p of players) {
      if (!p.alive) continue;
      const into = (centerX(p) - TUNNEL_X) * Math.cos(s.angle) + (p.alt - TUNNEL_ALT) * Math.sin(s.angle);
      if (into < SHORTCUT.slabGrace - SHORTCUT.slabOverlap) continue;
      spawnParticles(centerX(p), PLAYER_Y - 30, p.alt, '#ffb347', 24, 5);
      sfxExplosion();
      const lives = p.lives;
      world.shake = Math.max(world.shake, hurtPlayer(world, players, p, 'HIT THE ROCKS') || 5);
      // A shield saves you. Otherwise one mistake ends the shortcut, not the run.
      if (p.alive && p.lives < lives) { leaveTunnel(world, players, false); return; }
    }
  }
  T.slabs = T.slabs.filter(s => s.y < BACK_Y);
  if (left <= 0) leaveTunnel(world, players, true);
}

function leaveTunnel(world, players, made) {
  world.tunnel = null;
  world.fade = 0.7;
  world.powerups = [];
  world.spawnTimer = 50;
  setMusicIntensity(1);
  if (!made) {
    world.banner = { text: 'THROWN OUT', sub: 'BACK TO THE CANYON', color: '#ff8a4a', timer: 80 };
    return;
  }
  world.gameTimer += SPAWNING.difficultyRampFrames; // the reward: a whole level further on
  world.stats.shortcuts++;
  const p = players.find(o => o.alive);
  if (p) {
    const points = addScore(world, p, SHORTCUT.score);
    spawnPopup(`+${points}`, centerX(p), PLAYER_Y - 200, p.alt, '#ffe14d', 30);
    p.invincibleTimer = Math.max(p.invincibleTimer, 60);
  }
  world.banner = { text: 'SHORTCUT', sub: 'ONE LEVEL AHEAD', color: '#ffe14d', timer: 90 };
  if (world.skills.lootRun) offerBonus(world);
  sfxUpgrade();
}
