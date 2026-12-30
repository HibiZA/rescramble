// ═══════════════════════════════════════════════════════
// UI - crosshair, instruments, menus and cards on the 2D layer above the 3D scene
// ═══════════════════════════════════════════════════════

import { ctx, width, height, viewBounds, screenToGame } from './canvas.js';
import { C } from './constants.js';
import { FUEL, ROLL, SHORTCUT, OVERDRIVE, SPAWNING, PACING, COMBO, ENEMIES } from './gameconfig.js';
import { SHIPS } from './entities.js';
import { comboMult, comboWindow, enemyColor, playerColor } from './combat.js';
import { abilityCost, canAffordAbility } from './physics.js';
import { TAGS, UPGRADE_BY_ID, synergyWith } from './upgrades.js';
import { popups } from './effects.js';
import { touch } from './input.js';

const W = width(), H = height();
const INK = '#dfe8ff', MUTED = '#aebbdd', RED = '#ff5560', LOCK = '#3df6ff', GOLD = '#ffc53d', MINT = '#7dffc4';

// ── Primitives ──
const font = (size) => `${size >= 34 ? 700 : 600} ${(size * 0.76).toFixed(1)}px Oxanium, sans-serif`;
function text(str, x, y, size, color, { align = 'left', alpha = 1, glow = 0 } = {}) {
  if (alpha <= 0) return;
  ctx.font = font(size);
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.shadowColor = 'rgba(4,6,16,0.95)';
  ctx.shadowBlur = 7;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y); // a dark halo first keeps text readable over snow and sky
  if (glow) { ctx.shadowColor = color; ctx.shadowBlur = glow; }
  ctx.fillText(str, x, y);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
}
function rect(x, y, w, h, color, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 1;
}
// Panel with clipped corners, like a hull plate
function panel(x, y, w, h, { fill = 'rgba(7,12,28,0.82)', stroke = 'rgba(132,148,186,0.35)', cut = 10, line = 1 } = {}) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - cut);
  ctx.lineTo(x + w - cut, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + cut);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  ctx.lineWidth = line; ctx.strokeStyle = stroke; ctx.stroke();
}
function wrap(str, maxChars) {
  const lines = [''];
  for (const word of str.split(' ')) {
    const last = lines[lines.length - 1];
    if (last && last.length + word.length + 1 > maxChars) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines;
}
const thousands = new Intl.NumberFormat('en-US'); // toLocaleString builds one on every call
const fmt = (n) => thousands.format(Math.round(n));
const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
export const hit = (taps, r) => taps.some(p => inside(p, r));

function fuelColor(ratio) { return ratio > 0.5 ? MINT : ratio > FUEL.warningThreshold ? GOLD : RED; }

// ── In-game HUD ──
export function renderHud(world, players, coopMode, time, startTimer, view) {
  const b = viewBounds(), cx = W / 2;
  const hw = (b.right - b.left) / 2, wide = hw > 330;
  const p = players.find(o => o.alive) || players[0];
  const left = cx - hw * (wide ? 0.855 : 0.9), right = cx + hw * (wide ? 0.855 : 0.9), top = b.top + (wide ? 34 : 26);

  drawPopups(view.project);
  if (!coopMode) drawCrosshair(world, p, view, time);

  // Left: score, lives, weapons
  let y = top;
  text(fmt(players[0].score), left, y, wide ? 40 : 30, INK);
  y += wide ? 30 : 24;
  drawLives(players[0], left, y);
  y += 24;
  const weapons = [];
  if (p.spreadLevel > 0) weapons.push(`Spread ${p.spreadLevel}`);
  if (p.rapidLevel > 0) weapons.push(`Rapid ${p.rapidLevel}`);
  if (p.hasRocket) weapons.push('Rockets');
  for (const w of weapons) { text(w, left, y, 18, C.powerup); y += 16; }
  if (coopMode && players[1]) {
    y += 8;
    text(`P2  ${fmt(players[1].score)}`, left, y, 22, C.player2); y += 20;
    drawLives(players[1], left, y);
  }

  drawSector(world, time, b.top);
  drawCombo(world, right, top - 8, wide, time);
  drawUpgrades(world, right, top + (wide ? 100 : 82), wide);
  drawInstruments(p, world, time, b, coopMode ? players[1] : null);
  if (world.boss && world.boss.alive && world.boss.entered) drawBossBar(world.boss, time, b.top);
  if (touch.used) drawTouchControls(b, p, world);

  if (world.banner) {
    const { text: title, sub, color, timer } = world.banner;
    const a = Math.min(1, timer / 18);
    text(title, cx, H * 0.27, 58, color, { align: 'center', alpha: a, glow: 14 });
    text(sub, cx, H * 0.27 + 36, 24, INK, { align: 'center', alpha: a });
  } else if (startTimer > 0) {
    text('GET READY', cx, H * 0.27, 50, INK, { align: 'center', alpha: Math.min(1, startTimer / 20), glow: 12 });
  }
}

// Two nested sights show the line of fire. They close up and turn cyan on a target.
function drawCrosshair(world, p, view, time) {
  if (!p.alive) return;
  const x = p.x + p.w / 2, near = view.project(x, 400, p.alt), far = view.project(x, 60, p.alt);
  const lock = p.lock && p.lock.alive, color = lock ? LOCK : '#ffffff';
  ctx.save();
  ctx.lineCap = 'round';
  const corners = (c, r, len, width, alpha) => {
    ctx.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ctx.moveTo(c.x + sx * r, c.y + sy * (r - len)); ctx.lineTo(c.x + sx * r, c.y + sy * r); ctx.lineTo(c.x + sx * (r - len), c.y + sy * r);
    }
    // Dark edge first, so it shows against bright sky and rock alike
    ctx.globalAlpha = alpha * 0.7; ctx.lineWidth = width + 3; ctx.strokeStyle = '#0a1024'; ctx.stroke();
    ctx.globalAlpha = alpha; ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke();
  };
  corners(near, 30, 9, 2, 0.75);
  corners(far, lock ? 9 : 12, 5, 2.5, 1);
  ctx.globalAlpha = 1; ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(far.x, far.y, 1.8, 0, 7); ctx.fill();

  // A near miss flashes on the side it passed
  if (world.graze) {
    const { x: gx, alt: ga, timer } = world.graze, a = Math.atan2(-ga, gx), k = timer / 26;
    ctx.globalAlpha = k; ctx.strokeStyle = GOLD; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(near.x, near.y, 58 + (1 - k) * 26, a - 0.5, a + 0.5); ctx.stroke();
  }
  ctx.restore();
  if (world.graze) text('GRAZE', near.x + Math.sign(world.graze.x || 1) * 96, near.y, 18, GOLD, { align: 'center', alpha: world.graze.timer / 14 });
  if (world.notice) text(world.notice.text, near.x, near.y + 62, 22, world.notice.color, { align: 'center', alpha: world.notice.timer / 14 });
}

function drawLives(p, x, y) {
  for (let i = 0; i < p.lives; i++) {
    ctx.fillStyle = playerColor(p);
    ctx.beginPath();
    const cx = x + 6 + i * 16;
    ctx.moveTo(cx, y - 7); ctx.lineTo(cx + 6, y + 6); ctx.lineTo(cx, y + 3); ctx.lineTo(cx - 6, y + 6);
    ctx.fill();
  }
  for (let i = 0; i < p.shieldHP; i++) {
    ctx.strokeStyle = C.powerup; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x + p.lives * 16 + 10 + i * 13, y, 4, 0, 7); ctx.stroke();
  }
}

// Level, and how far away the next peak is
function drawSector(world, time, top) {
  const bossUp = !!world.boss;
  if (bossUp && world.boss.entered) return; // the boss bar takes this spot
  text(`LV ${world.difficulty}`, W / 2, top + 24, 26, INK, { align: 'center' });
  const w = 130, x = W / 2 - w / 2, y = top + 40;
  let label, k, color;
  if (world.tunnel) { label = 'SHORTCUT'; color = '#ffe14d'; k = world.tunnel.t / SHORTCUT.frames; }
  else if (world.phase === 'rest') { label = 'BREATHE'; color = MINT; k = 0; }
  else if (world.phase === 'surge') { label = 'SWARM'; color = RED; k = world.phaseTimer / (PACING.surgeFrames + PACING.surgeWarn); }
  else {
    const t = world.gameTimer / SPAWNING.difficultyRampFrames + 1;
    const next = Math.max(world.lastPeak + PACING.peakEvery, Math.ceil(t / PACING.peakEvery) * PACING.peakEvery);
    k = 1 - (next - t) / PACING.peakEvery;
    const boss = next % SPAWNING.bossEvery === 0;
    label = bossUp ? 'BOSS' : `${boss ? 'BOSS' : 'SWARM'} AT LV ${next}`;
    color = boss ? '#ff5af0' : '#ff8a4a';
  }
  rect(x, y, w, 4, '#0a1024', 0.55);
  rect(x, y, w * Math.max(0, Math.min(1, k)), 4, color);
  text(label, W / 2, y + 16, 17, INK, { align: 'center', alpha: world.phase === 'surge' ? 0.7 + 0.3 * Math.sin(time * 9) : 0.9 });
}

function drawCombo(world, x, y, wide, time) {
  const c = world.combo;
  if (c.lost > 0 && c.count === 0) {
    text('COMBO LOST', x, y + 12, 20, RED, { align: 'right', alpha: c.lost / 30 });
    return;
  }
  if (c.count === 0) return;
  const mult = comboMult(world);
  const color = ['#cfe0ff', '#ffe14d', '#ffb33d', '#ff7a4a', '#ff5af0'][mult - 1];
  const pop = 1 + c.pulse * 0.025;
  const k = c.timer / comboWindow(world);
  const urgent = k < 0.35 && Math.sin(time * 24) > 0;
  text(`x${mult}`, x, y + (wide ? 18 : 10), (wide ? 62 : 40) * pop, urgent ? '#ffffff' : color, { align: 'right', glow: mult > 1 ? 6 + mult * 3 : 0 });
  const w = wide ? 120 : 84, by = y + (wide ? 50 : 32);
  rect(x - w, by, w, 5, '#0a1024', 0.55);
  rect(x - w * k, by, w * k, 5, color);
  const next = COMBO.tiers[mult];
  text(next ? `${c.count} / ${next} KILLS` : `${c.count} KILLS`, x, by + 16, 16, INK, { align: 'right', alpha: 0.85 });
  if (c.tierUp > 0) text(`COMBO x${mult}`, W / 2, H * 0.36, 34, color, { align: 'center', alpha: c.tierUp / 16, glow: 10 });
}

function drawUpgrades(world, x, y, wide) {
  const ids = Object.keys(world.mods);
  if (!wide) {
    ids.forEach((id, i) => drawBadge(UPGRADE_BY_ID[id], x - 6 - (i % 6) * 16, y + Math.floor(i / 6) * 17, 6.5, TAGS[UPGRADE_BY_ID[id].tags[0]], false));
    return;
  }
  for (const id of ids) {
    const up = UPGRADE_BY_ID[id], color = TAGS[up.tags[0]];
    text(up.name, x - 17, y, 17, INK, { align: 'right' });
    drawBadge(up, x - 5, y, 6, color, false);
    y += 18;
  }
}

// Fuel and ability live on the dashboard
function drawInstruments(p, world, time, b, second) {
  const ratio = p.fuel / p.maxFuel, color = fuelColor(ratio);
  const w = Math.min(290, (b.right - b.left) * 0.5), x = W / 2 - w / 2, y = b.bottom - 47, h = 15;
  const blink = ratio < FUEL.warningThreshold && Math.sin(time * 14) > 0;
  rect(x - 3, y - 3, w + 6, h + 6, '#070b18', 0.9);
  // Segments drain one at a time; the ability cost is marked on the bar
  const n = 29, seg = w / n;
  for (let i = 0; i < n; i++) rect(x + i * seg + 1, y, seg - 2, h, i / n < ratio ? (blink ? '#ffffff' : color) : '#1b2440');
  if (p.overdrive > 0) {
    rect(x, y - 11, w * p.overdrive / OVERDRIVE.duration, 5, p.overdrive < OVERDRIVE.warnFrames && Math.sin(time * 24) > 0 ? '#ffffff' : GOLD);
  }
  const rolling = p.rollTimer > 0, ready = !rolling && p.rollCooldown <= 0;
  text('ROLL', x + w / 2 - 22, y + h + 13, 18, ready ? '#ffffff' : '#77708f', { align: 'center' });
  if (!ready) rect(x + w / 2 - 40, y + h + 21, 36 * (rolling ? 0 : 1 - p.rollCooldown / ROLL.cooldown), 2, '#ffffff', 0.8);
  const ok = canAffordAbility(p, world), free = p.bombs > 0;
  if (!free && ok) rect(x + w * (p.fuel - abilityCost(world)) / p.maxFuel - 1, y - 4, 3, h + 8, '#ff5af0');
  text(ratio < FUEL.warningThreshold ? 'LOW FUEL' : 'FUEL', x, y + h + 13, 18, blink ? '#ffffff' : color);
  const name = SHIPS[p.shipType || 0].bombName;
  text(free ? `${name}  x${p.bombs}` : `${name}  -${Math.round(abilityCost(world) / p.maxFuel * 100)}%`, x + w, y + h + 13, 18, ok ? '#ff9af6' : '#77708f', { align: 'right' });
  if (second) rect(x, y - 9, w * second.fuel / second.maxFuel, 4, C.player2);
}

function drawBossBar(boss, time, top) {
  const w = 320, x = W / 2 - w / 2, y = top + 36, k = Math.max(0, boss.hp / boss.maxHp);
  const open = boss.phase === 'recover';
  rect(x - 2, y - 2, w + 4, 12, '#050a18', 0.75);
  rect(x, y, w * k, 8, open ? '#ffe14d' : k > 0.35 ? '#ff5af0' : RED);
  const label = open ? 'CORE OPEN - DOUBLE DAMAGE' : boss.phase === 'windup'
    ? { spread: 'WALL: GO OVER OR UNDER', aimed: boss.phaseTimer <= 14 ? 'LOCKED: MOVE' : 'TARGETING YOU', ring: 'HOOP: STAY INSIDE' }[boss.attack]
    : 'DREADNOUGHT';
  text(label, W / 2, y - 13, 20, open ? '#ffe14d' : boss.phase === 'windup' ? '#ff9a6a' : '#ffb3f7', { align: 'center', alpha: open ? 0.75 + 0.25 * Math.sin(time * 16) : 1 });
}

function drawPopups(project) {
  for (const p of popups) {
    const t = p.age / p.dur;
    const c = project(p.x, p.y, p.alt);
    if (c.behind) continue;
    text(p.text, c.x, c.y - 14 - t * 26, p.size * (1 + Math.max(0, 0.3 - t) * 1.2), p.color, { align: 'center', alpha: Math.min(1, (1 - t) * 2.2) });
  }
}

function drawTouchControls(b, p, world) {
  const vw = b.right - b.left, vh = b.bottom - b.top;
  const circle = (x, y, r, color, label, a) => {
    ctx.globalAlpha = a; ctx.strokeStyle = color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
    if (label) text(label, x, y, 18, color, { align: 'center', alpha: a + 0.2 });
  };
  if (touch.origin) {
    const o = screenToGame(touch.origin.x, touch.origin.y);
    circle(o.x, o.y, 46, INK, '', 0.3);
    circle(o.x + touch.x * 34, o.y - touch.y * 34, 18, INK, '', 0.6);
  } else circle(b.left + vw * 0.2, b.top + vh * 0.76, 42, INK, 'STEER', 0.3);
  circle(b.left + vw * 0.84, b.top + vh * 0.76, 42, INK, 'FIRE', 0.3);
  circle(b.left + vw * 0.84, b.top + vh * 0.52, 32, '#ff9af6', 'B', canAffordAbility(p, world) ? 0.7 : 0.25);
  circle(b.left + vw * 0.84, b.top + vh * 0.34, 32, '#ffffff', 'ROLL', p.rollCooldown <= 0 ? 0.6 : 0.2);
}

// ── Upgrade pick ──
export const cardRect = (i) => ({ x: 14 + i * 154, y: 196, w: 144, h: 256 });

export function renderUpgradePick(offers, selected, world, time, age) {
  text('PICK ONE', W / 2, 118, 54, INK, { align: 'center', glow: 10 });
  text('The others are gone.', W / 2, 156, 22, MUTED, { align: 'center' });
  offers.forEach((up, i) => {
    const r = cardRect(i), on = i === selected, color = TAGS[up.tags[0]];
    const rise = (1 - Math.min(1, Math.max(0, age * 4 - i * 0.35))) ** 2;
    const y = r.y - (on ? 12 : 0) + rise * 60;
    ctx.save();
    ctx.globalAlpha = 1;
    if (on) { ctx.shadowColor = color; ctx.shadowBlur = 26; }
    panel(r.x, y, r.w, r.h, { fill: on ? 'rgba(18,26,52,0.97)' : 'rgba(8,13,30,0.92)', stroke: on ? color : 'rgba(132,148,186,0.4)', line: on ? 2.5 : 1, cut: 14 });
    ctx.restore();
    drawBadge(up, r.x + r.w / 2, y + 48, 27 + (on ? Math.sin(time * 5) * 1.5 : 0), color, on);
    text(up.name, r.x + r.w / 2, y + 95, 24, on ? '#ffffff' : INK, { align: 'center' });
    const tagW = up.tags.length === 2 ? 58 : 0;
    up.tags.forEach((t, k) => text(t, r.x + r.w / 2 + (k - (up.tags.length - 1) / 2) * tagW, y + 115, 17, TAGS[t], { align: 'center' }));
    wrap(up.desc, 19).forEach((line, k) => text(line, r.x + r.w / 2, y + 141 + k * 17, 18, '#cbd6f2', { align: 'center' }));
    const mate = synergyWith(world, up);
    if (mate) {
      rect(r.x + 8, y + r.h - 32, r.w - 16, 22, color, 0.18);
      text(`+ ${mate}`, r.x + r.w / 2, y + r.h - 21, 17, color, { align: 'center' });
    }
    text(`${i + 1}`, r.x + r.w - 12, y + 16, 18, MUTED, { align: 'center' });
  });
  text(touch.used ? 'TAP A CARD' : 'Click a card, or press 1, 2 or 3', W / 2, 500, 20, MUTED, { align: 'center' });
}

// Faceted gem in the upgrade's tag colors
function drawBadge(up, x, y, r, color, on) {
  const pts = Array.from({ length: 6 }, (_, i) => [x + Math.cos(i / 6 * 6.2832 - 1.5708) * r, y + Math.sin(i / 6 * 6.2832 - 1.5708) * r]);
  const second = TAGS[up.tags[1] || up.tags[0]];
  ctx.save();
  if (on) { ctx.shadowColor = color; ctx.shadowBlur = 20; }
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % 6];
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.closePath();
    ctx.fillStyle = i < 3 ? second : color; ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = `rgba(${i % 6 > 3 ? '255,255,255' : '0,0,20'},${[0.05, 0.25, 0.42, 0.3, 0.12, 0.34][i]})`; ctx.fill();
  });
  ctx.restore();
}

// ── Menu ──
export const menuRects = {
  prev: { x: 40, y: 200, w: 100, h: 120 }, next: { x: 340, y: 200, w: 100, h: 120 },
  start: { x: 110, y: 422, w: 260, h: 48 }, help: { x: 170, y: 586, w: 140, h: 30 },
};

export function renderMenu(time, selected, progress, scores) {
  const ship = SHIPS[selected], unlocked = progress.unlockedShips.includes(selected);
  text('Survive. Shoot. Don\'t run dry.', W / 2, 150, 22, INK, { align: 'center' });

  const nudge = Math.sin(time * 4) * 3;
  text('<', 86 - nudge, 262, 52, ship.color, { align: 'center' });
  text('>', 394 + nudge, 262, 52, ship.color, { align: 'center' });

  text(ship.name, W / 2, 354, 40, unlocked ? ship.color : '#7a8199', { align: 'center', glow: unlocked ? 10 : 0 });
  if (unlocked) {
    text(ship.ability, W / 2, 380, 20, INK, { align: 'center' });
    text(`${ship.bombName}: ${ship.bombDesc}`, W / 2, 400, 18, '#ff9af6', { align: 'center' });
  } else {
    text('LOCKED', W / 2, 380, 20, RED, { align: 'center' });
    text(ship.unlock, W / 2, 400, 18, INK, { align: 'center' });
  }

  const r = menuRects.start;
  if (unlocked) {
    ctx.save();
    ctx.shadowColor = ship.color; ctx.shadowBlur = 10 + 6 * Math.sin(time * 4);
    panel(r.x, r.y, r.w, r.h, { fill: ship.color, stroke: ship.color });
    ctx.restore();
    ctx.shadowBlur = 0;
    ctx.font = font(30); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#06101c';
    ctx.fillText(touch.used ? 'TAP TO LAUNCH' : 'ENTER TO LAUNCH', W / 2, r.y + r.h / 2 + 1);
  }

  if (scores && scores.length) {
    const n = Math.min(scores.length, 5);
    for (let i = 0; i < n; i++) scoreRow(scores[i], i, 494 + i * 17, 17, INK, 0.8);
  }
  text('Mouse or WASD to fly    Click or Space to fire    Right click or B for ability    Shift to roll', W / 2, 594, 17, INK, { align: 'center', alpha: 0.85 });
  text('2 co-op    V cockpit view    H help    M mute', W / 2, 613, 17, INK, { align: 'center', alpha: 0.85 });
}

function scoreRow(s, i, y, size, color, alpha) {
  const x = W / 2, k = size / 17; // columns widen with the text
  text(`${i + 1}`, x - 112 * k, y, size, MUTED, { alpha, align: 'right' });
  text((s.name || '???').slice(0, 12), x - 100 * k, y, size, color, { alpha });
  text((s.ship || '').slice(0, 8), x + 8 * k, y, size, MUTED, { alpha });
  text(fmt(s.score), x + 132 * k, y, size, color, { alpha, align: 'right' });
}

export function renderPaused() {
  text('PAUSED', W / 2, H * 0.38, 64, C.title, { align: 'center', glow: 14 });
  text('Esc resume    R restart    V view    H help', W / 2, H * 0.38 + 50, 22, INK, { align: 'center' });
}

// ── Game over ──
export const overRects = {
  retry: { x: 90, y: 386, w: 300, h: 52 }, save: { x: 90, y: 450, w: 146, h: 40 }, menu: { x: 244, y: 450, w: 146, h: 40 },
};

function button(r, label, color, solid, time) {
  ctx.save();
  if (solid) { ctx.shadowColor = color; ctx.shadowBlur = 12 + 6 * Math.sin(time * 4); }
  panel(r.x, r.y, r.w, r.h, { fill: solid ? color : 'rgba(10,16,36,0.85)', stroke: color });
  ctx.restore();
  ctx.font = font(solid ? 32 : 22); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = solid ? '#06101c' : color;
  ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + 1);
}

// run: summary built by main.js when the last ship goes down
export function renderGameOver(run, time, age) {
  text(run.cause || 'GAME OVER', W / 2, 76, 54, RED, { align: 'center', glow: 12 });
  text(fmt(run.score), W / 2, 130, 58, INK, { align: 'center' });
  text(run.score > run.prevScore && run.prevScore > 0 ? 'NEW HIGH SCORE' : `${run.kills} kills   best combo ${run.bestCombo}   ${run.grazes} grazes   ${run.perfects} perfect rolls`,
    W / 2, 166, 20, run.score > run.prevScore && run.prevScore > 0 ? GOLD : MUTED, { align: 'center' });

  drawSoClose(run, Math.min(1, age * 1.6));

  let y = 330;
  for (const idx of run.unlocks) {
    text(`${SHIPS[idx].name} UNLOCKED`, W / 2, y, 28, SHIPS[idx].color, { align: 'center', glow: 12 });
    y += 24;
  }
  button(overRects.retry, touch.used ? 'RETRY' : 'R  RETRY', C.title, true, time);
  button(overRects.save, touch.used ? 'SAVE SCORE' : 'ENTER  SAVE', GOLD, false, time);
  button(overRects.menu, touch.used ? 'MENU' : 'ESC  MENU', MUTED, false, time);
}

// One bar: where you died, your best, and the next goal
function drawSoClose(run, reveal) {
  const x = 60, w = 360, y = 222, h = 22;
  const lv = (t) => t / SPAWNING.difficultyRampFrames + 1;
  const now = lv(run.time), best = run.prevTime > 0 ? lv(run.prevTime) : 0;
  const newBest = run.time > run.prevTime;
  const every = SPAWNING.bossEvery;
  // A boss that beat you is still the goal, otherwise aim past your best
  const goal = run.boss ? null : Math.max(Math.floor(now / every) + 1, Math.ceil(best / every)) * every;
  const k = run.boss ? 1 - run.boss.ratio : now / goal;
  const eased = 1 - (1 - reveal) ** 3;

  rect(x - 3, y - 3, w + 6, h + 6, '#050a18', 0.8);
  ctx.strokeStyle = 'rgba(223,232,255,0.5)'; ctx.lineWidth = 1.5; ctx.strokeRect(x - 3, y - 3, w + 6, h + 6);
  rect(x, y, w * k * eased, h, run.boss ? '#ff5af0' : RED);
  text(`${Math.floor(k * eased * 100)}%`, x + Math.max(24, w * k * eased - 8), y + h / 2, 22, '#ffffff', { align: w * k * eased < 60 ? 'left' : 'right' });

  const died = x + w * k * eased;
  text('YOU DIED HERE', Math.max(x + 44, Math.min(x + w - 44, died)), y - 24, 18, INK, { align: 'center' });
  rect(died - 1, y - 14, 2, 11, INK);
  text(run.boss ? 'BOSS DEFEATED' : `BOSS LV ${goal}`, x + w + 3, y + h + 26, 18, '#ff9af6', { align: 'right' });
  rect(x + w - 1, y + h + 4, 2, 11, '#ff9af6');
  if (!run.boss && best > 0) {
    const bx = x + w * Math.min(1, best / goal);
    rect(bx - 1, y - 3, 2, h + 18, GOLD);
    text('YOUR BEST', Math.max(x + 62, Math.min(bx + 31, x + w - 96)), y + h + 26, 18, GOLD, { align: 'right' });
  }

  const gap = Math.ceil((run.prevTime - run.time) / 60);
  const line = run.boss ? `The boss had ${Math.max(1, Math.round(run.boss.ratio * 100))}% health left.`
    : newBest && run.prevTime > 0 ? 'Your longest run yet.'
    : !newBest ? `${gap} second${gap === 1 ? '' : 's'} short of your best run.`
    : `The boss was ${Math.ceil((goal - now) * SPAWNING.difficultyRampFrames / 60)} seconds away.`;
  text(line, W / 2, y + h + 48, 21, INK, { align: 'center' });
}

export function renderNameEntry(run, name, time) {
  text('SAVE SCORE', W / 2, 150, 48, GOLD, { align: 'center' });
  text(fmt(run.score), W / 2, 200, 46, INK, { align: 'center' });
  panel(110, 244, 260, 54, { stroke: C.title });
  text(name + (Math.sin(time * 7) > 0 ? '_' : ' '), W / 2, 272, 34, C.title, { align: 'center' });
  text(name.trim() ? 'ENTER to submit    ESC to go back' : 'Type your name', W / 2, 330, 22, MUTED, { align: 'center' });
}

export function renderLeaderboard(run, scores, status, name, time) {
  text('LEADERBOARD', W / 2, 90, 48, C.title, { align: 'center', glow: 10 });
  if (status === 'loading') text('Saving...', W / 2, 160, 22, MUTED, { align: 'center' });
  if (status === 'failed') text('Score not saved. The server could not be reached.', W / 2, 128, 19, RED, { align: 'center' });
  scores.slice(0, 10).forEach((s, i) => {
    const you = s.name === name && s.score === run.score;
    scoreRow(s, i, 160 + i * 21, 21, you ? GOLD : INK, you ? 1 : 0.8);
  });
  button(overRects.retry, touch.used ? 'RETRY' : 'R  RETRY', C.title, true, time);
  button(overRects.menu, touch.used ? 'MENU' : 'ESC  MENU', MUTED, false, time);
}

// ── Help ──
export const HELP_PAGES = 5;
export const helpRects = {
  link: { x: 100, y: H - 62, w: 280, h: 22 }, prev: { x: 20, y: H - 40, w: 120, h: 36 },
  next: { x: 340, y: H - 40, w: 120, h: 36 }, close: { x: 160, y: H - 40, w: 160, h: 36 },
};

export function renderHelp(page, muted) {
  panel(16, 12, W - 32, H - 24, { fill: 'rgba(6,10,24,0.9)' });
  const L = 40, R = 190;
  const head = (s, y, color = C.title) => text(s, L, y, 30, color);
  const row = (a, b, y, color = INK) => { text(a, L, y, 20, color); text(b, R, y, 20, '#cbd6f2'); };
  let y = 44;
  if (page === 0) {
    head('CONTROLS', y); y += 34;
    for (const [a, b] of [['Fly', 'Mouse, WASD or arrows'], ['Fire', 'Left click or Space'], ['Ability', 'Right click or B'], ['Barrel roll', 'Shift, Q or E'], ['Cockpit view', 'V'], ['Pause', 'Esc'], ['Retry', 'R after you die'], ['Mute', 'M']]) { row(a, b, y); y += 24; }
    y += 18; head('FUEL IS EVERYTHING', y, GOLD); y += 34;
    for (const s of ['It drains all the time. At zero you die.', 'Kills and fuel cells refill it.', 'Abilities use a stored charge first.', 'With no charge, they burn 25% of your fuel.', 'Let a shot graze past you to gain fuel.']) { text(s, L, y, 20, '#cbd6f2'); y += 23; }
    y += 18; head('HAZARDS', y, '#ff8a1f'); y += 32;
    for (const s of ['Orange hoops mark the path a saw will take.', 'A hit strips your weapons and halves your fuel.']) { text(s, L, y, 20, '#cbd6f2'); y += 23; }
  } else if (page === 1) {
    head('COMBO', y, '#ffe14d'); y += 32;
    for (const s of ['Kills raise your multiplier, up to x5.', 'Hits keep the timer alive. Losing a life ends it.']) { text(s, L, y, 20, '#cbd6f2'); y += 23; }
    y += 12; head('SWARM, BOSS, BREATHE', y, '#ff5af0'); y += 32;
    for (const s of ['A swarm hits at LV 5, 15, 25...', 'A boss arrives at LV 10, 20, 30...', 'After each one you rest, then pick 1 of 3', 'upgrades. Matching tags combine.']) { text(s, L, y, 20, '#cbd6f2'); y += 23; }
    y += 12; head('READ THE BOSS', y, RED); y += 32;
    for (const s of ['Beams show where each attack will land.', 'Wall: over or under. Hoop: stay inside.', 'When its core opens, it takes double damage.']) { text(s, L, y, 20, '#cbd6f2'); y += 23; }
  } else if (page === 2) {
    head('BARREL ROLL', y, '#ffffff'); y += 32;
    for (const s of ['Rolling knocks shots away. Press just as the ring', 'closes and turns white, and they fly back at the', 'enemy, with bonus fuel for you.']) { text(s, L, y, 20, '#cbd6f2'); y += 23; }
    y += 18; head('HIDDEN GAPS', y, '#ffe9a8'); y += 32;
    for (const s of ['Gold sparks along one wall, and a chime from', 'that side, mean there is a way in. Fly the open', 'side of each slab and you come out a level ahead.']) { text(s, L, y, 20, '#cbd6f2'); y += 23; }
    y += 18; head('OVERDRIVE', y, GOLD); y += 32;
    for (const s of ['A rare gold star. For 10 seconds nothing can', 'hurt you and enemies run. Ram them.']) { text(s, L, y, 20, '#cbd6f2'); y += 23; }
  } else if (page === 3) {
    head('SHIPS', y); y += 32;
    for (const s of SHIPS) {
      text(s.name, L, y, 22, s.color); text(s.ability, R - 20, y, 19, INK); y += 19;
      text(s.unlock, L, y, 17, MUTED); text(s.bombName, R - 20, y, 17, '#ff9af6'); y += 27;
    }
    y += 6; head('POWER-UPS', y); y += 30;
    for (const [i, s, c] of [['', 'Spread, up to level 3', MINT], ['', 'Rapid fire, up to level 2', MINT], ['', 'Rockets with area damage', '#ffa04a'], ['', 'Shield, 3 hits', '#5a9dff'], ['', 'Speed boost', '#5fd0ff'], ['', 'One free ability charge', '#ff7af3']]) {
      rect(L, y - 6, 12, 12, c); text(s + i, L + 24, y, 20, '#cbd6f2'); y += 22;
    }
  } else {
    head('ENEMIES', y); y += 34;
    const notes = {
      small: 'Dart', medium: 'Disk', big: 'Gunship, fires three', shielded: 'Front shield takes 2 hits',
      kamikaze: 'Homes in and speeds up', spawner: 'Builds more darts', mine: 'Get close and it blows. Hurts enemies too', fuelRock: 'Always drops fuel',
    };
    for (const type in notes) {
      const e = ENEMIES[type];
      text(notes[type], L, y, 21, enemyColor(type)); y += 19;
      text(`${e.hp} HP   ${e.score} points`, L, y, 18, MUTED); y += 28;
    }
    text('A red ring around a shot means it will hit you.', L, y + 6, 20, INK);
  }
  text('github.com/HibiZA/rescramble', W / 2, H - 52, 18, MUTED, { align: 'center' });
  if (page > 0) text('< A', 60, H - 28, 22, INK, { align: 'center' });
  if (page < HELP_PAGES - 1) text('D >', W - 60, H - 28, 22, INK, { align: 'center' });
  text(`${page + 1}/${HELP_PAGES}   ESC close   M ${muted ? 'unmute' : 'mute'}`, W / 2, H - 28, 20, MUTED, { align: 'center' });
}

export function renderFps(fps) {
  const b = viewBounds();
  text(`${fps} fps`, b.right - 8, b.bottom - 10, 14, MUTED, { align: 'right', alpha: 0.5 });
}
