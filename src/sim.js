// ── One fixed 60hz simulation tick ──
// No rendering and no input state in here, so it can also be run headless.

import { spawnEnemies, updateGround } from './level.js';
import { updateShortcut } from './shortcut.js';
import { updatePlayer, updateEnemies, updateBoss, updateBullets, updateHazards } from './physics.js';
import { updateCombat } from './combat.js';
import { updateWorldObjects } from './worldobjects.js';
import { updateEffects } from './effects.js';

const remember = (o) => { o.prevX = o.x; o.prevY = o.y; o.prevAlt = o.alt; };

export function stepWorld(world, players, coopMode) {
  // Previous positions, for smooth rendering between ticks
  players.forEach(remember);
  world.enemies.forEach(remember);
  world.bullets.forEach(remember);
  world.hazards.forEach(remember);
  world.powerups.forEach(remember);
  if (world.boss) remember(world.boss);

  // Hit-stop: freeze frames on big impacts
  if (world.hitStop > 0) { world.hitStop--; return; }

  world.ticks++;
  world.shake = 0;
  updateGround(world, players);
  updateShortcut(world, players);
  if (!world.tunnel) spawnEnemies(world); // the canyon waits outside
  for (const p of players) updatePlayer(p, world, coopMode, players);
  updateEnemies(world, players);
  updateBoss(world, players);
  updateBullets(world, players);
  updateHazards(world, players);
  updateCombat(world, players);
  updateWorldObjects(world.worldObjects, world.difficulty);
  updateEffects();

  if (world.screenFlash > 0) world.screenFlash--;
  if (world.fade > 0) world.fade = Math.max(0, world.fade - 0.045);
  if (world.hurtFlash > 0) world.hurtFlash--;
  if (world.muzzle > 0) world.muzzle--;
  if (world.notice && --world.notice.timer <= 0) world.notice = null;
  if (world.graze && --world.graze.timer <= 0) world.graze = null;
  if (world.banner && --world.banner.timer <= 0) world.banner = null;
}
