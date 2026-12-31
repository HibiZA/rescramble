// ═══════════════════════════════════════════════════════
// UI - crosshair, instruments, menus and cards on the 2D layer above the 3D scene
// ═══════════════════════════════════════════════════════

import { ctx, width, viewBounds, screenToGame, flat, H, byLayout } from './canvas.js';
import { C } from './constants.js';
import { FUEL, SHORTCUT, OVERDRIVE, SPAWNING, PACING, COMBO, ENEMIES, RUN } from './gameconfig.js';
import { SHIPS } from './entities.js';
import { comboMult, comboWindow, enemyColor, playerColor } from './combat.js';
import { abilityCost, canAffordAbility, rollCooldown } from './physics.js';
import { affordable } from './skills.js';
import { LANDSCAPES } from './routes.js';
import { TAGS, UPGRADE_BY_ID, synergyWith } from './upgrades.js';
import { popups } from './effects.js';
import { touch } from './input.js';
import { settings } from './settings.js';

export const W = width();
export const INK = '#dfe8ff', MUTED = '#aebbdd', RED = '#ff5560', LOCK = '#3df6ff', GOLD = '#ffc53d', MINT = '#7dffc4', SCRAP = '#ffa868';

// ── Primitives ──
export const font = (size) => `${size >= 34 ? 700 : 600} ${(size * 0.76).toFixed(1)}px Oxanium, sans-serif`;
export function text(str, x, y, size, color, { align = 'left', alpha = 1, glow = 0 } = {}) {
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
export function rect(x, y, w, h, color, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 1;
}
// Panel with clipped corners, like a hull plate
export function panel(x, y, w, h, { fill = 'rgba(7,12,28,0.82)', stroke = 'rgba(132,148,186,0.35)', cut = 10, line = 1 } = {}) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - cut);
  ctx.lineTo(x + w - cut, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + cut);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  ctx.lineWidth = line; ctx.strokeStyle = stroke; ctx.stroke();
}
export function wrap(str, maxChars) {
  const lines = [''];
  for (const word of str.split(' ')) {
    const last = lines[lines.length - 1];
    if (last && last.length + word.length + 1 > maxChars) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines;
}
const thousands = new Intl.NumberFormat('en-US'); // toLocaleString builds one on every call
export const fmt = (n) => thousands.format(Math.round(n));
const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
// Salvage is always this little cut plate and an amount
export function scrap(x, y, amount, size, { align = 'left', color = SCRAP, alpha = 1 } = {}) {
  const label = typeof amount === 'number' ? fmt(amount) : amount;
  ctx.font = font(size);
  const r = size * 0.3, w = ctx.measureText(label).width + r * 2 + size * 0.24, left = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
  const cx = left + r;
  ctx.save();
  ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.shadowColor = 'rgba(4,6,16,0.9)'; ctx.shadowBlur = 5;
  ctx.beginPath();
  for (const [i, [px, py]] of [[-0.55, -1], [0.7, -0.8], [1, 0.25], [0.2, 1], [-0.95, 0.6]].entries()) ctx[i ? 'lineTo' : 'moveTo'](cx + px * r, y + py * r);
  ctx.closePath(); ctx.fill();
  ctx.globalCompositeOperation = 'destination-out'; ctx.shadowBlur = 0;
  ctx.beginPath(); ctx.arc(cx, y, r * 0.32, 0, 7); ctx.fill();
  ctx.restore();
  text(label, left + r * 2 + size * 0.24, y, size, color, { alpha });
  return w;
}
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
  if (world.skills.pathfinder && world.gap && !world.tunnel) drawGapPointer(world.gap, view, b, time);

  // Left: score, lives, weapons
  let y = top;
  text(fmt(players[0].score), left, y, wide ? 40 : 30, INK);
  y += wide ? 30 : 24;
  drawLives(players[0], left, y);
  y += 21;
  scrap(left, y, world.salvage, 19, { color: '#ffd2ad' });
  y += 21;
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
  if (world.encounter) drawEncounter(world.encounter, b.top, time);
  drawTrouble(world, p, b, time);
  // The pause button has the corner on touch screens. Upright these start below it, sideways left of it.
  const pause = touch.used ? pauseRect() : null, below = pause && !flat && right > pause.x - 6 ? pause.h : 0;
  drawCombo(world, flat && pause ? pause.x - 14 : right, top - 8 + below, wide && !flat, time);
  if (flat) Object.keys(world.mods).forEach((id, i) => drawBadge(UPGRADE_BY_ID[id], b.right - 22, b.top + 82 + i * 17, 6.5, TAGS[UPGRADE_BY_ID[id].tags[0]], false));
  else drawUpgrades(world, right, top + (wide ? 100 : 82) + below, wide);
  drawInstruments(p, world, time, b, coopMode ? players[1] : null);
  if (world.boss && world.boss.alive && world.boss.entered) drawBossBar(world.boss, time, b.top);
  if (touch.used) drawTouchControls(b, p, world);

  if (world.banner) {
    const { text: title, sub, color, timer } = world.banner;
    const a = Math.min(1, timer / 18);
    const y = H * (flat ? 0.4 : 0.27); // below the displays at the top
    text(title, cx, y, 58, color, { align: 'center', alpha: a, glow: 14 });
    text(sub, cx, y + 36, 24, INK, { align: 'center', alpha: a });
  } else if (startTimer > 0) {
    text('GET READY', cx, H * (flat ? 0.4 : 0.27), 50, INK, { align: 'center', alpha: Math.min(1, startTimer / 20), glow: 12 });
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

// Pathfinder skill: which side the hidden gap is on, and how high
function drawGapPointer(gap, view, b, time) {
  if (gap.passed || gap.y < SHORTCUT.gapStart * 0.75) return;
  const at = view.project(gap.x, Math.min(gap.y, 380), gap.alt), beat = 0.65 + 0.35 * Math.sin(time * 9);
  const x = Math.max(b.left + 34, Math.min(b.right - 34, at.x - gap.side * 44)), y = Math.max(b.top + 130, Math.min(b.bottom - 130, at.y));
  ctx.save();
  ctx.translate(x + gap.side * Math.sin(time * 9) * 4, y);
  ctx.scale(gap.side, 1);
  ctx.globalAlpha = beat; ctx.fillStyle = '#ffe9a8'; ctx.shadowColor = '#0a1024'; ctx.shadowBlur = 8;
  for (const dx of [0, 13]) { ctx.beginPath(); ctx.moveTo(dx - 8, -13); ctx.lineTo(dx + 6, 0); ctx.lineTo(dx - 8, 13); ctx.lineTo(dx - 3, 0); ctx.fill(); }
  ctx.restore();
}

export function drawLives(p, x, y) {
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
    const final = world.sector + 1 === RUN.landscapes ? 'FINAL BOSS' : 'BOSS';
    label = bossUp ? final : `${boss ? final : 'SWARM'} AT LV ${next}`;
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
    rect(x, y - 11, w * p.overdrive / p.overdriveMax, 5, p.overdrive < OVERDRIVE.warnFrames && Math.sin(time * 24) > 0 ? '#ffffff' : GOLD);
  }
  const rolling = p.rollTimer > 0, ready = !rolling && p.rollCooldown <= 0;
  text('ROLL', x + w / 2 - 22, y + h + 13, 18, ready ? '#ffffff' : '#77708f', { align: 'center' });
  if (!ready) rect(x + w / 2 - 40, y + h + 21, 36 * (rolling ? 0 : 1 - p.rollCooldown / rollCooldown(world)), 2, '#ffffff', 0.8);
  const ok = canAffordAbility(p, world), free = p.bombs > 0 || world.mods.unstable;
  if (!free && ok) rect(x + w * (p.fuel - abilityCost(world)) / p.maxFuel - 1, y - 4, 3, h + 8, '#ff5af0');
  text(ratio < FUEL.warningThreshold ? 'LOW FUEL' : 'FUEL', x, y + h + 13, 18, blink ? '#ffffff' : color);
  const name = SHIPS[p.shipType || 0].bombName;
  text(world.mods.unstable ? `${name}  ${p.abilityWait > 0 ? `${Math.ceil(p.abilityWait / 60)}s` : 'READY'}${p.bombs ? `  x${p.bombs}` : ''}` : free ? `${name}  x${p.bombs}` : `${name}  -${Math.round(abilityCost(world) / p.maxFuel * 100)}%`, x + w, y + h + 13, 18, ok ? '#ff9af6' : '#77708f', { align: 'right' });
  if (second) rect(x, y - 9, w * second.fuel / second.maxFuel, 4, C.player2);
}

function drawBossBar(boss, time, top) {
  const w = 320, x = W / 2 - w / 2, y = top + 36, k = Math.max(0, boss.hp / boss.maxHp);
  const open = boss.phase === 'recover', armored = boss.armor > 0;
  rect(x - 2, y - 2, w + 4, 12, '#050a18', 0.75);
  rect(x, y, w * k, 8, open ? '#ffe14d' : k > 0.35 ? '#ff5af0' : RED);
  if (armored) { // the plates have to go first
    rect(x, y, w, 8, '#1a2a44');
    rect(x, y, w * boss.armor / boss.armorMax, 8, boss.armorHit > 0 ? '#ffffff' : '#a8dcff');
    rect(x, y + 11, w * k, 3, '#ff5af0', 0.8);
  }
  const striking = boss.phase === 'strike';
  const label = open ? (boss.kind === 'whiteout' ? 'ARMOUR DOWN: DOUBLE DAMAGE' : 'CORE OPEN: DOUBLE DAMAGE') : boss.phase === 'windup' || striking && BOSS_CALLS[boss.attack] && !['spread', 'aimed', 'ring'].includes(boss.attack)
    ? (boss.attack === 'aimed' && boss.phaseTimer <= 14 ? 'LOCKED: MOVE' : BOSS_CALLS[boss.attack])
    : armored ? `${boss.name}: BREAK ITS ARMOUR` : boss.name;
  text(label, W / 2, y - 13, 20, open ? '#ffe14d' : boss.phase === 'windup' ? '#ff9a6a' : '#ffb3f7', { align: 'center', alpha: open ? 0.75 + 0.25 * Math.sin(time * 16) : 1 });
}

const BOSS_CALLS = {
  spread: 'WALL: GO OVER OR UNDER', aimed: 'TARGETING YOU', ring: 'HOOP: STAY INSIDE',
  icefall: 'ICE FALLING: SIDESTEP IT', freeze: 'FREEZING: LEAVE THE MARKED SKY',
  charge: 'CHARGING: GET OUT OF ITS PATH', dive: 'UNDER YOU: KEEP MOVING SIDEWAYS', spit: 'LAVA: WATCH THE GROUND',
  mirror: 'ONLY ONE IS REAL', sweep: 'BEAM: USE THE GAP, OR ROLL THROUGH',
};

function drawEncounter(E, top, time) {
  const w = 170, x = W / 2 - w / 2, y = top + 84;
  if (E.type === 'rescue') {
    if (E.leaving) return;
    const k = Math.max(0, E.ally.hp / E.ally.maxHp), left = E.raiders.filter(e => e.alive).length;
    rect(x, y, w, 5, '#0a1024', 0.6);
    rect(x, y, w * k, 5, k > 0.35 || Math.sin(time * 14) > 0 ? MINT : RED);
    text(`FREIGHTER   ${left} RAIDER${left === 1 ? '' : 'S'} LEFT`, W / 2, y + 15, 16, MINT, { align: 'center' });
  } else {
    const k = Math.max(0, 1 - E.t / E.length);
    rect(x, y, w, 5, '#0a1024', 0.6);
    rect(x, y, w * k, 5, GOLD);
    text(k > 0 ? `BOUNTY   ${Math.ceil(E.length * k / 60)}s` : 'IT IS LEAVING', W / 2, y + 15, 16, GOLD, { align: 'center' });
  }
}

// Wind and cold, said once, near the dashboard
function drawTrouble(world, p, b, time) {
  if (world.tunnel) return;
  const y = b.bottom - 84, wind = world.weather.wind;
  if (p.chill > 14) text('FREEZING: GET OUT', W / 2, y, 22, Math.sin(time * 16) > 0 ? '#ffffff' : '#a8dcff', { align: 'center' });
  else if (world.weather.strength > 0.25) {
    const n = Math.max(1, Math.round(Math.abs(wind) * 2.4)), arrows = (wind < 0 ? '<' : '>').repeat(n);
    text(wind < 0 ? `${arrows}  SANDSTORM` : `SANDSTORM  ${arrows}`, W / 2, y, 19, '#ffcf8f', { align: 'center', alpha: world.weather.strength });
  }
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
  const pr = pauseRect(), bar = pr.w * 0.13;
  panel(pr.x, pr.y, pr.w, pr.h, { fill: 'rgba(10,16,36,0.72)', stroke: 'rgba(223,232,255,0.8)', line: 1.5, cut: 8 });
  for (const side of [-1, 1]) rect(pr.x + pr.w / 2 + side * bar * 1.15 - bar / 2, pr.y + pr.h * 0.28, bar, pr.h * 0.44, '#ffffff');
  const side = (k) => b.left + vw * (settings.leftHanded ? 1 - k : k);
  if (touch.origin) {
    const o = screenToGame(touch.origin.x, touch.origin.y);
    circle(o.x, o.y, 46, INK, '', 0.3);
    circle(o.x + touch.x * 34, o.y - touch.y * 34, 18, INK, '', 0.6);
  } else circle(side(0.2), b.top + vh * 0.76, 42, INK, 'STEER', 0.3);
  circle(side(0.84), b.top + vh * 0.76, 42, INK, settings.autoFire ? 'AUTO' : 'FIRE', 0.3);
  circle(side(0.84), b.top + vh * 0.52, 32, '#ff9af6', 'B', canAffordAbility(p, world) ? 0.7 : 0.25);
  circle(side(0.84), b.top + vh * 0.34, 32, '#ffffff', 'ROLL', p.rollCooldown <= 0 ? 0.6 : 0.2);
}

// ── Upgrade pick ── three or four cards. Four sit in a square when the screen is narrow.
export function cardRect(i, n) {
  if (flat) { const w = n < 4 ? 206 : 172; return { x: W / 2 + (i - (n - 1) / 2) * (w + 9) - w / 2, y: 76, w, h: 234 }; }
  if (n < 4) return { x: W / 2 + (i - (n - 1) / 2) * 154 - 72, y: 196, w: 144, h: 256 };
  const b = viewBounds();
  if (b.right - b.left >= 640) return { x: W / 2 + (i - 1.5) * 154 - 72, y: 196, w: 144, h: 256 };
  return { x: 16 + (i % 2) * 228, y: 176 + (i >> 1) * 164, w: 220, h: 154, low: true };
}
const _reroll = byLayout({ r: { x: 165, y: 518, w: 150, h: 38 } }, { r: { x: 150, y: 317, w: 180, h: 38 } });
export const rerollRect = () => _reroll.r;

export function renderUpgradePick(offers, selected, world, time, age) {
  text(world.picksLeft > 1 ? `PICK ${world.picksLeft}` : 'PICK ONE', W / 2, flat ? 27 : 108, flat ? 38 : 54, INK, { align: 'center', glow: 10 });
  text(world.picksLeft > 1 ? 'You may take more than one.' : 'It lasts until the run ends.', W / 2, flat ? 56 : 146, flat ? 18 : 22, MUTED, { align: 'center' });
  offers.forEach((up, i) => {
    const r = cardRect(i, offers.length), on = i === selected, color = TAGS[up.tags[0]], cx = r.x + r.w / 2;
    const rise = (1 - Math.min(1, Math.max(0, age * 4 - i * 0.35))) ** 2;
    const y = r.y - (on ? (r.low || flat ? 4 : 12) : 0) + rise * 60, chars = Math.floor(r.w / 7.55);
    ctx.save();
    ctx.globalAlpha = 1;
    if (on) { ctx.shadowColor = color; ctx.shadowBlur = 26; }
    panel(r.x, y, r.w, r.h, { fill: on ? 'rgba(18,26,52,0.97)' : 'rgba(8,13,30,0.92)', stroke: on ? color : 'rgba(132,148,186,0.4)', line: on ? 2.5 : 1, cut: 14 });
    ctx.restore();
    const mate = up.cursed ? null : synergyWith(world, up);
    if (r.low) { // badge beside the name
      drawBadge(up, r.x + 30, y + 32, 17 + (on ? Math.sin(time * 5) : 0), color, on);
      text(up.name, r.x + 56, y + 25, 23, on ? '#ffffff' : INK);
      up.tags.forEach((t, k) => text(up.cursed ? 'CURSED' : t, r.x + 56 + k * 58, y + 44, 16, TAGS[t]));
      wrap(up.desc, 27).forEach((line, k) => text(line, r.x + 16, y + 72 + k * 17, 18, '#cbd6f2'));
    } else {
      drawBadge(up, cx, y + 48, 27 + (on ? Math.sin(time * 5) * 1.5 : 0), color, on);
      text(up.name, cx, y + 95, 24, on ? '#ffffff' : INK, { align: 'center' });
      const tagW = up.tags.length === 2 ? 58 : 0;
      up.tags.forEach((t, k) => text(up.cursed ? 'CURSED' : t, cx + (k - (up.tags.length - 1) / 2) * tagW, y + 115, 17, TAGS[t], { align: 'center' }));
      wrap(up.desc, chars).forEach((line, k) => text(line, cx, y + 141 + k * 17, 18, '#cbd6f2', { align: 'center' }));
    }
    if (up.cursed) {
      const lines = wrap(up.price, r.low ? 30 : chars), h = 10 + lines.length * 15;
      rect(r.x + 8, y + r.h - 8 - h, r.w - 16, h, color, 0.22);
      lines.forEach((line, k) => text(line, cx, y + r.h - h + 5 + k * 15, 16, '#ff9db4', { align: 'center' }));
    }
    if (mate) {
      rect(r.x + 8, y + r.h - 32, r.w - 16, 22, color, 0.18);
      text(`+ ${mate}`, cx, y + r.h - 21, 17, color, { align: 'center' });
    }
    text(`${i + 1}`, r.x + r.w - 12, y + 16, 18, MUTED, { align: 'center' });
  });
  if (world.rerolls > 0) button(rerollRect(), touch.used ? 'SWAP CARDS' : 'R  SWAP CARDS', GOLD, false, time);
  else text(touch.used ? 'TAP A CARD' : `Click a card, or press 1 to ${offers.length}`, W / 2, flat ? 336 : 530, 20, MUTED, { align: 'center' });
}

// Faceted gem in the upgrade's tag colors
export function drawBadge(up, x, y, r, color, on) {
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
// Sideways: the ship on the left, everything to press on the right
export const menuRects = byLayout({
  prev: { x: 40, y: 200, w: 100, h: 120 }, next: { x: 340, y: 200, w: 100, h: 120 },
  start: { x: 110, y: 416, w: 260, h: 46 }, threat: { x: 378, y: 416, w: 76, h: 46 },
  tree: { x: 26, y: 472, w: 138, h: 36 }, mode: { x: 171, y: 472, w: 138, h: 36 }, help: { x: 316, y: 472, w: 138, h: 36 },
  scrap: { x: 90, y: 378, w: 300, h: 24 },
}, {
  prev: { x: -106, y: 126, w: 90, h: 120 }, next: { x: 176, y: 126, w: 90, h: 120 },
  start: { x: 306, y: 62, w: 288, h: 58 }, threat: { x: 454, y: 184, w: 140, h: 46 },
  tree: { x: 306, y: 129, w: 140, h: 46 }, mode: { x: 454, y: 129, w: 140, h: 46 }, help: { x: 306, y: 184, w: 140, h: 46 },
  scrap: { x: -40, y: 304, w: 240, h: 34 },
});

// saved: the run waiting in the hangar, or null. pure: skill tree switched off for the next run.
export function renderMenu(time, selected, progress, scores, saved, pure, threat, scrapArmed, note) {
  const ship = SHIPS[selected], unlocked = progress.unlockedShips.includes(selected);
  // c: middle of the ship's side, l: its lines of text
  const c = flat ? 80 : W / 2, l = flat ? [264, 291, 309, 327] : [350, 371, 387, 403], start = menuRects.start, lane = start.x + start.w / 2;
  if (!flat) text(note || 'Four landscapes. Four bosses. One way home.', W / 2, 150, 22, note ? GOLD : INK, { align: 'center' });
  else if (note) text(note, W / 2, 30, 18, GOLD, { align: 'center' });

  if (saved) {
    const own = SHIPS[saved.players[0].shipType || 0], { world } = saved;
    text('YOUR SHIP IS IN THE HANGAR', c, flat ? 264 : 342, flat ? 25 : 27, own.color, { align: 'center', glow: 8 });
    text(`${own.name}   Landscape ${world.sector + 1} cleared   ${fmt(saved.players.reduce((s, p) => s + p.score, 0))} points`, c, flat ? 291 : 367, flat ? 17.5 : 20, INK, { align: 'center' });
    if (scrapArmed) text(touch.used ? 'Tap again to give up this run' : 'Press N again to give up this run', c, flat ? 321 : 390, 18, RED, { align: 'center' });
    else text(touch.used ? 'Start over' : 'N  Start over', c, flat ? 321 : 390, 18, MUTED, { align: 'center' });
  } else {
    const nudge = Math.sin(time * 4) * 3;
    text('<', c - (flat ? 140 : 154) - nudge, flat ? 186 : 262, 52, ship.color, { align: 'center' });
    text('>', c + (flat ? 140 : 154) + nudge, flat ? 186 : 262, 52, ship.color, { align: 'center' });
    text(ship.name, c, l[0], flat ? 38 : 40, unlocked ? ship.color : '#7a8199', { align: 'center', glow: unlocked ? 10 : 0 });
    if (unlocked) {
      text(ship.ability, c, l[1], 19, INK, { align: 'center' });
      text(`${ship.bombName}: ${ship.bombDesc}`, c, l[2], 17, '#ff9af6', { align: 'center' });
      text(`Starts with ${UPGRADE_BY_ID[ship.card].name}`, c, l[3], 17, MINT, { align: 'center' });
    } else {
      text('LOCKED', c, l[1] + 4, 20, RED, { align: 'center' });
      text(ship.unlock, c, l[2] + 7, 18, INK, { align: 'center' });
    }
  }

  const go = saved ? 'CONTINUE RUN' : 'LAUNCH';
  if (saved || unlocked) button(menuRects.start, touch.used ? go : `ENTER  ${go}`, saved ? MINT : ship.color, true, time);
  if (threat !== null && !saved && !pure) {
    const r = menuRects.threat, color = threat ? RED : MUTED;
    panel(r.x, r.y, r.w, r.h, { fill: 'rgba(10,16,36,0.85)', stroke: color, cut: 8 });
    text(touch.used ? 'THREAT' : 'THREAT  W/S', r.x + r.w / 2, r.y + 13, touch.used ? 15 : 13, color, { align: 'center' });
    text(`${threat}`, r.x + r.w / 2, r.y + 31, 25, '#ffffff', { align: 'center' });
  }
  const ready = affordable(progress);
  button(menuRects.tree, '', SCRAP, false, time);
  const tree = menuRects.tree, middle = tree.y + tree.h / 2;
  text(touch.used ? 'SKILLS' : 'T  SKILLS', tree.x + 12, middle, 20, SCRAP);
  scrap(tree.x + tree.w - 10, middle, progress.salvage, 18, { align: 'right' });
  if (ready) dot(menuRects.tree, time);
  button(menuRects.mode, `${touch.used ? '' : 'P  '}${pure ? 'NO' : 'WITH'} SKILLS`, pure ? '#ffffff' : MINT, false, time);
  button(menuRects.help, touch.used ? 'HELP' : 'H  HELP', MUTED, false, time);

  text(pure ? 'BEST WITHOUT SKILLS' : 'BEST WITH SKILLS', lane, flat ? 252 : 526, 17, pure ? '#ffffff' : MINT, { align: 'center', alpha: 0.85 });
  if (scores && scores.length) scores.slice(0, 3).forEach((s, i) => scoreRow(s, i, (flat ? 272 : 544) + i * (flat ? 18 : 17), 17, INK, 0.8, lane));
  else text('No scores yet.', lane, flat ? 274 : 548, 17, MUTED, { align: 'center' });
  const view = viewBounds();
  if (touch.used) text(settings.leftHanded ? 'Right thumb steers    Left thumb fires' : 'Left thumb steers    Right thumb fires', lane, flat ? 340 : 612, flat ? 16 : 18, INK, { align: 'center', alpha: 0.85 });
  else if (flat || view.right - view.left < 600) text('WASD fly    Space fire    B ability    Shift roll    2 co-op', lane, flat ? 340 : 612, flat ? 15 : 17, INK, { align: 'center', alpha: 0.85 });
  else {
    text('Mouse or WASD to fly    Click or Space to fire    Right click or B for ability    Shift to roll', W / 2, 606, 17, INK, { align: 'center', alpha: 0.85 });
    text('2 co-op    V cockpit view    M mute', W / 2, 624, 17, INK, { align: 'center', alpha: 0.85 });
  }
}
// Top right corner of the menu: an offer to keep progress online, never a must. Or who is signed in and whether all is saved.
export function accountRect() {
  const b = viewBounds();
  return { x: b.right - 174, y: b.top + 10, w: 164, h: 38 };
}
const CLOUD = { saved: ['SAVED', MINT], saving: ['SAVING', INK], offline: ['OFFLINE', GOLD], expired: ['SIGN IN AGAIN', RED] };
export function settingsRect() {
  const b = viewBounds();
  return { x: b.left + 10, y: b.top + 10, w: 132, h: 38 };
}
export function renderAccount(who, status, time) {
  const s = settingsRect();
  panel(s.x, s.y, s.w, s.h, { fill: 'rgba(10,16,36,0.7)' });
  text(touch.used ? 'SETTINGS' : 'O  SETTINGS', s.x + s.w / 2, s.y + s.h / 2 + 1, 19, MUTED, { align: 'center' });
  const r = accountRect();
  if (!who) {
    panel(r.x, r.y, r.w, r.h, { fill: 'rgba(10,16,36,0.7)' });
    text(touch.used ? 'SAVE ONLINE' : 'L  SAVE ONLINE', r.x + r.w / 2, r.y + r.h / 2 + 1, 19, MUTED, { align: 'center' });
    return;
  }
  const [label, color] = CLOUD[status] || CLOUD.saving;
  panel(r.x, r.y, r.w, r.h, { fill: 'rgba(10,16,36,0.85)', stroke: color });
  text('ONLINE SAVE', r.x + 12, r.y + 13, 17, '#ffffff'); // not the address: people stream and share screens
  text(label, r.x + 12, r.y + 28, 13.5, color);
}

// A small beat in the corner of a button: something here can be bought
export function dot(r, time) {
  ctx.save();
  ctx.fillStyle = '#ffffff'; ctx.shadowColor = SCRAP; ctx.shadowBlur = 10;
  ctx.beginPath(); ctx.arc(r.x + r.w - 2, r.y + 2, 4 + Math.sin(time * 6), 0, 7); ctx.fill();
  ctx.restore();
}

function scoreRow(s, i, y, size, color, alpha, x = W / 2) {
  const k = size / 17; // columns widen with the text
  text(`${i + 1}`, x - 112 * k, y, size, MUTED, { alpha, align: 'right' });
  text((s.name || '???').slice(0, 12), x - 100 * k, y, size, color, { alpha });
  text((s.ship || '').slice(0, 8), x + 8 * k, y, size, MUTED, { alpha });
  text(fmt(s.score), x + 132 * k, y, size, color, { alpha, align: 'right' });
}

// Top right corner, only on touch screens. Sized in real pixels, so it fits a thumb on any phone.
export function pauseRect() {
  const b = viewBounds(), px = (b.right - b.left) / window.innerWidth, size = 48 * px;
  return { x: b.right - size - 8 * px, y: b.top + 8 * px, w: size, h: size };
}
export const pausedRects = byLayout({
  resume: { x: 110, y: 270, w: 260, h: 50 },
  restart: { x: 110, y: 332, w: 126, h: 40 }, end: { x: 244, y: 332, w: 126, h: 40 },
  view: { x: 110, y: 382, w: 126, h: 40 }, sound: { x: 244, y: 382, w: 126, h: 40 },
  settings: { x: 110, y: 432, w: 126, h: 40 }, help: { x: 244, y: 432, w: 126, h: 40 },
}, {
  resume: { x: 70, y: 78, w: 340, h: 56 },
  restart: { x: 70, y: 144, w: 166, h: 46 }, end: { x: 244, y: 144, w: 166, h: 46 },
  view: { x: 70, y: 198, w: 166, h: 46 }, sound: { x: 244, y: 198, w: 166, h: 46 },
  settings: { x: 70, y: 252, w: 166, h: 46 }, help: { x: 244, y: 252, w: 166, h: 46 },
});
export function renderPaused(time, muted, chase) {
  const key = (k, label) => touch.used ? label : `${k}  ${label}`;
  text('PAUSED', W / 2, flat ? 42 : 214, flat ? 50 : 64, C.title, { align: 'center', glow: 14 });
  button(pausedRects.resume, key('ESC', 'RESUME'), C.title, true, time);
  button(pausedRects.restart, key('R', 'RESTART'), INK, false, time);
  button(pausedRects.end, key('X', 'END RUN'), GOLD, false, time);
  button(pausedRects.view, key('V', chase ? 'COCKPIT' : 'CHASE'), INK, false, time);
  button(pausedRects.sound, key('M', muted ? 'UNMUTE' : 'MUTE'), INK, false, time);
  button(pausedRects.settings, key('O', 'SETTINGS'), INK, false, time);
  button(pausedRects.help, key('H', 'HELP'), INK, false, time);
  text('Salvage you found is safe, whatever you choose.', W / 2, flat ? 326 : 498, 19, MUTED, { align: 'center' });
}

// ── Game over ──
export const overRects = byLayout({
  retry: { x: 90, y: 412, w: 300, h: 50 }, tree: { x: 90, y: 472, w: 300, h: 38 }, save: { x: 90, y: 520, w: 146, h: 38 }, menu: { x: 244, y: 520, w: 146, h: 38 },
}, {
  retry: { x: 322, y: 74, w: 272, h: 60 }, tree: { x: 322, y: 146, w: 272, h: 48 }, save: { x: 322, y: 206, w: 132, h: 48 }, menu: { x: 462, y: 206, w: 132, h: 48 },
});

export function button(r, label, color, solid, time) {
  ctx.save();
  if (solid) { ctx.shadowColor = color; ctx.shadowBlur = 12 + 6 * Math.sin(time * 4); }
  panel(r.x, r.y, r.w, r.h, { fill: solid ? color : 'rgba(10,16,36,0.85)', stroke: color });
  ctx.restore();
  ctx.font = font(solid ? 32 : 22); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = solid ? '#06101c' : color;
  ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + 1);
}

// run: summary built by main.js when the last ship goes down or the pilot calls it a day
export function renderGameOver(run, progress, time, age) {
  const c = flat ? 96 : W / 2; // sideways the summary is on the left, what to do next on the right
  text(run.cause || 'GAME OVER', c, flat ? 34 : 62, flat ? 42 : 54, run.ended ? MINT : RED, { align: 'center', glow: 12 });
  text(fmt(run.score), c, flat ? 78 : 114, flat ? 48 : 58, INK, { align: 'center' });
  text(run.score > run.prevScore && run.prevScore > 0 ? 'NEW HIGH SCORE' : `${run.kills} kills   best combo ${run.bestCombo}   ${run.grazes} grazes${flat ? '' : `   ${run.perfects} perfect rolls`}`,
    c, flat ? 112 : 150, flat ? 18 : 20, run.score > run.prevScore && run.prevScore > 0 ? GOLD : MUTED, { align: 'center' });

  if (run.ended) {
    drawPips(c, flat ? 176 : 214, run.cleared, 1.5);
    text(run.won ? 'You won the run.' : `${run.cleared} of ${RUN.landscapes} landscapes cleared.`, c, flat ? 214 : 254, 22, INK, { align: 'center' });
  } else drawSoClose(run, Math.min(1, age * 1.6));

  let y = flat ? 276 : 324;
  // The one thing a lost run always leaves behind, counted up
  const found = Math.round(run.salvage * (1 - (1 - Math.min(1, age / 1.1)) ** 3));
  scrap(c, y, `+${fmt(found)}  salvage`, 30, { align: 'center' }); y += 30;
  for (const idx of run.unlocks) {
    text(`${SHIPS[idx].name} UNLOCKED`, c, y, flat ? 22 : 26, SHIPS[idx].color, { align: 'center', glow: 12 });
    y += 23;
  }
  const ready = affordable(progress);
  if (!run.unlocks.length || ready) text(ready ? `You can afford ${ready} new skill${ready === 1 ? '' : 's'}.` : 'It stays yours. Spend it on skills.', c, Math.min(y, flat ? 348 : 396), flat ? 18 : 20, ready ? GOLD : MUTED, { align: 'center' });
  button(overRects.retry, touch.used ? 'RETRY' : 'R  RETRY', C.title, true, time);
  button(overRects.tree, touch.used ? 'SKILL TREE' : 'T  SKILL TREE', SCRAP, false, time);
  if (ready) dot(overRects.tree, time);
  button(overRects.save, touch.used ? 'SAVE SCORE' : 'ENTER  SAVE', GOLD, false, time);
  button(overRects.menu, touch.used ? 'MENU' : 'ESC  MENU', MUTED, false, time);
}

// One diamond per landscape of the run
export function drawPips(cx, y, done, size = 1, places = []) {
  const n = Math.max(RUN.landscapes, done);
  const gap = Math.min(30, 300 / n) * size;
  for (let i = 0; i < n; i++) {
    const x = cx + (i - (n - 1) / 2) * gap, r = 7 * size, on = i < done, color = places[i] !== undefined ? LANDSCAPES[places[i]].color : MINT;
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
    ctx.fillStyle = on ? color : 'rgba(10,16,36,0.8)'; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = on ? color : 'rgba(223,232,255,0.55)'; ctx.stroke();
  }
}

// One bar: where you died, your best, and the next goal
function drawSoClose(run, reveal) {
  const w = flat ? 340 : 360, x = flat ? 96 - w / 2 : 60, y = flat ? 162 : 208, h = 22;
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
  text(line, x + w / 2, y + h + (flat ? 50 : 48), flat ? 19 : 21, INK, { align: 'center' });
}

export function renderNameEntry(run, name, time) {
  text('SAVE SCORE', W / 2, 150, 48, GOLD, { align: 'center' });
  text(fmt(run.score), W / 2, 200, 46, INK, { align: 'center' });
  panel(110, 244, 260, 54, { stroke: C.title });
  text(name + (Math.sin(time * 7) > 0 ? '_' : ' '), W / 2, 272, 34, C.title, { align: 'center' });
  text(name.trim() ? 'ENTER to submit    ESC to go back' : 'Type your name', W / 2, 330, 22, MUTED, { align: 'center' });
}

export const boardRects = byLayout(
  { other: { x: 130, y: 104, w: 220, h: 30 }, menu: { x: 244, y: 520, w: 146, h: 38 } },
  { other: { x: -24, y: 52, w: 240, h: 40 }, menu: { x: 322, y: 146, w: 272, h: 48 } });
export function renderLeaderboard(run, mode, scores, status, name, time) {
  const c = flat ? 96 : W / 2;
  text('LEADERBOARD', c, flat ? 32 : 62, flat ? 40 : 48, C.title, { align: 'center', glow: 10 });
  text(mode === 'pure' ? '<   WITHOUT SKILLS   >' : '<   WITH SKILLS   >', c, flat ? 72 : 119, 24, mode === 'pure' ? '#ffffff' : MINT, { align: 'center' });
  if (status === 'loading') text('Saving...', c, flat ? 120 : 170, 22, MUTED, { align: 'center' });
  if (status === 'failed') text('Score not saved. The server could not be reached.', flat ? 458 : W / 2, flat ? 48 : 92, flat ? 15 : 19, RED, { align: 'center' });
  scores.slice(0, 10).forEach((s, i) => {
    const you = mode === run.mode && s.name === name && s.score === run.score;
    scoreRow(s, i, (flat ? 112 : 166) + i * (flat ? 25 : 22), 21, you ? GOLD : INK, you ? 1 : 0.8, c);
  });
  button(overRects.retry, touch.used ? 'RETRY' : 'R  RETRY', C.title, true, time);
  button(boardRects.menu, touch.used ? 'MENU' : 'ESC  MENU', MUTED, false, time);
}

// ── Help ──
export const HELP_PAGES = 7;
export const helpRects = byLayout({
  link: { x: 100, y: 578, w: 280, h: 22 }, prev: { x: 20, y: 600, w: 120, h: 36 },
  next: { x: 340, y: 600, w: 120, h: 36 }, close: { x: 160, y: 600, w: 160, h: 36 },
}, {
  link: { x: 340, y: 296, w: 250, h: 22 }, prev: { x: -110, y: 312, w: 130, h: 44 },
  next: { x: 460, y: 312, w: 130, h: 44 }, close: { x: 130, y: 312, w: 220, h: 44 },
});

export function renderHelp(page, muted) {
  if (flat) panel(-118, 4, 716, 352, { fill: 'rgba(6,10,24,0.92)' }); else panel(16, 12, W - 32, H - 24, { fill: 'rgba(6,10,24,0.9)' });
  const L = 40, R = 190;
  // Written as one column. Sideways, the first section that starts too low opens a second one.
  let column = 0, lift = 0;
  const say = (s, x, y, size, color) => (flat ? text(s, x - 140 + column * 352, y - lift, size * 0.92, color) : text(s, x, y, size, color));
  const turn = (y, top) => { if (flat && !column) { column = 1; lift = y - top; } };
  const head = (s, y, color = C.title) => { if (y > 215) turn(y, 44); say(s, L, y, 30, color); };
  const row = (a, b, y, color = INK) => { say(a, L, y, 20, color); say(b, R, y, 20, '#cbd6f2'); };
  let y = 44;
  if (page === 0) {
    head('CONTROLS', y); y += 34;
    const [steer, fire] = settings.leftHanded ? ['Right', 'Left'] : ['Left', 'Right'];
    const controls = touch.used
      ? [['Fly', `${steer} thumb, anywhere`], ['Fire', settings.autoFire ? 'By itself' : `${fire} thumb, low down`], ['Ability', 'The B button'], ['Barrel roll', 'The ROLL button'], ['Pause', 'Button, top right'], ['Cockpit view', 'While paused'], ['Settings', 'Menu, or while paused'], ['Mute', 'While paused']]
      : [['Fly', 'Mouse, WASD or arrows'], ['Fire', 'Left click or Space'], ['Ability', 'Right click or B'], ['Barrel roll', 'Shift, Q or E'], ['Cockpit view', 'V'], ['Settings', 'O, menu or paused'], ['Pause', 'Esc'], ['Retry', 'R after you die'], ['Mute', 'M']];
    for (const [a, b] of controls) { row(a, b, y); y += 24; }
    y += 18; head('FUEL IS EVERYTHING', y, GOLD); y += 34;
    for (const s of ['At zero you lose a life and switch to a reserve.', 'Kills and fuel cells refill it.', 'Abilities use a stored charge first.', 'With no charge, they burn 25% of your fuel.', 'Let a shot graze past you to gain fuel.']) { say(s, L, y, 20, '#cbd6f2'); y += 23; }
    y += 18; head('HAZARDS', y, '#ff8a1f'); y += 32;
    for (const s of ['Orange hoops mark the path a saw will take.', 'A hit strips your weapons and halves your fuel.']) { say(s, L, y, 20, '#cbd6f2'); y += 23; }
  } else if (page === 1) {
    head('THE RUN', y, MINT); y += 32;
    for (const s of ['Four landscapes, each with a swarm, then a boss.', 'After every boss you return to the hangar.', 'Clear all four to win, then fly on if you dare.', 'The run is saved while you are in the hangar.']) { say(s, L, y, 20, '#cbd6f2'); y += 23; }
    y += 14; head('SALVAGE AND SKILLS', y, SCRAP); y += 32;
    for (const s of ['Enemies drop salvage. Bosses drop a lot.', 'You keep it when you die. Spend it on skills,', 'which last forever, or on repairs for this run.']) { say(s, L, y, 20, '#cbd6f2'); y += 23; }
    y += 14; head('ROUTES', y, '#ff9a6a'); y += 32;
    for (const s of ['Harder routes pay more salvage.', 'The mild one is there for when you are hurt.']) { say(s, L, y, 20, '#cbd6f2'); y += 23; }
    y += 14; head('PLAYING WITHOUT SKILLS', y, '#ffffff'); y += 32;
    for (const s of ['Every card is open and no skill counts, so', 'everyone flies the same ship. It has its own', 'leaderboard.']) { say(s, L, y, 20, '#cbd6f2'); y += 23; }
  } else if (page === 2) {
    head('COMBO', y, '#ffe14d'); y += 32;
    for (const s of ['Kills raise your multiplier, up to x5.', 'Hits keep the timer alive. Losing a life ends it.']) { say(s, L, y, 20, '#cbd6f2'); y += 23; }
    y += 12; head('SWARM, BOSS, BREATHE', y, '#ff5af0'); y += 32;
    for (const s of ['A swarm hits at LV 5, 15, 25...', 'A boss arrives at LV 10, 20, 30...', 'After each one you rest, then pick a card.', 'Cards last for the run. Matching tags combine.']) { say(s, L, y, 20, '#cbd6f2'); y += 23; }
    y += 12; head('READ THE BOSS', y, RED); y += 32;
    for (const s of ['Every landscape has its own. Marks show where', 'each attack will land, before it does.', 'Dreadnought: hit the core when it opens.', 'Whiteout: break its armour, then its core.', 'Cindermaw: hit it while it charges.', 'The Mirror: find the real one.']) { say(s, L, y, 20, '#cbd6f2'); y += 23; }
  } else if (page === 3) {
    head('BARREL ROLL', y, '#ffffff'); y += 32;
    for (const s of ['Rolling knocks shots away. Press just as the ring', 'closes and turns white, and they fly back at the', 'enemy, with bonus fuel for you.']) { say(s, L, y, 20, '#cbd6f2'); y += 23; }
    y += 18; head('HIDDEN GAPS', y, '#ffe9a8'); y += 32;
    for (const s of ['Gold sparks along one wall, and a chime from', 'that side, mean there is a way in. Fly the open', 'side of each slab and you come out a level ahead.']) { say(s, L, y, 20, '#cbd6f2'); y += 23; }
    y += 18; head('OVERDRIVE', y, GOLD); y += 32;
    for (const s of ['A rare gold star. For 10 seconds nothing can', 'hurt you and enemies run. Ram them.']) { say(s, L, y, 20, '#cbd6f2'); y += 23; }
  } else if (page === 4) {
    head('THE LANDSCAPE BITES', y, '#ffcf8f'); y += 32;
    for (const s of ['Dust Canyon: storms push you and hide enemies.', 'Frost Rift: ice falls through the marked columns.', 'Ember Gorge: geysers. Fly over or around them.', 'They burn enemies too.', 'Crystal Hollow: crystals split every shot.', 'Yours come out hunting.']) { say(s, L, y, 20, '#cbd6f2'); y += 23; }
    y += 14; head('ENCOUNTERS', y, MINT); y += 32;
    for (const s of ['Save a freighter and its escort joins you.', 'Bring down a gold raider before it escapes.', 'In the hangar, somebody may offer you a deal.']) { say(s, L, y, 20, '#cbd6f2'); y += 23; }
    y += 14; head('CURSED CARDS', y, TAGS.CURSE); y += 32;
    for (const s of ['Stronger than anything else, at a price.', 'The price is written on the card.']) { say(s, L, y, 20, '#cbd6f2'); y += 23; }
  } else if (page === 5) {
    head('SHIPS', y); y += 32;
    for (const s of SHIPS) {
      say(s.name, L, y, 22, s.color); say(s.ability, R - 20, y, 19, INK); y += 19;
      say(s.unlock, L, y, 17, MUTED); say(s.bombName, R - 20, y, 17, '#ff9af6'); y += 27;
    }
    y += 6; head('POWER-UPS', y); y += 30;
    for (const [i, s, c] of [['', 'Spread, up to level 3', MINT], ['', 'Rapid fire, up to level 2', MINT], ['', 'Rockets with area damage', '#ffa04a'], ['', 'Shield, 3 hits', '#5a9dff'], ['', 'Speed boost', '#5fd0ff'], ['', 'One free ability charge', '#ff7af3']]) {
      if (flat) rect(L - 140 + column * 352, y - lift - 6, 12, 12, c); else rect(L, y - 6, 12, 12, c);
      say(s + i, L + 24, y, 20, '#cbd6f2'); y += 22;
    }
  } else {
    head('ENEMIES', y); y += 34;
    const notes = {
      small: 'Dart', medium: 'Disk', big: 'Gunship, fires three', shielded: 'Front shield takes 2 hits',
      kamikaze: 'Homes in and speeds up', spawner: 'Builds more darts', mine: 'Get close and it blows. Hurts enemies too', fuelRock: 'Always drops fuel',
    };
    for (const type in notes) {
      const e = ENEMIES[type];
      if (y > 240) turn(y, 78);
      say(notes[type], L, y, 21, enemyColor(type)); y += 19;
      say(`${e.hp} HP   ${e.score} points`, L, y, 18, MUTED); y += 28;
    }
    say('A red ring around a shot means it will hit you.', L, y + 6, 20, INK);
  }
  const foot = H - (flat ? 25 : 28), middle = (r) => r.x + r.w / 2;
  text('github.com/HibiZA/rescramble', middle(helpRects.link), flat ? 307 : H - 52, flat ? 15 : 18, MUTED, { align: 'center' });
  if (page > 0) text(touch.used ? '<  BACK' : '< A', middle(helpRects.prev), foot, 22, INK, { align: 'center' });
  if (page < HELP_PAGES - 1) text(touch.used ? 'NEXT  >' : 'D >', middle(helpRects.next), foot, 22, INK, { align: 'center' });
  text(touch.used ? `${page + 1}/${HELP_PAGES}   CLOSE` : `${page + 1}/${HELP_PAGES}   ESC close   M ${muted ? 'unmute' : 'mute'}`, W / 2, foot, 20, MUTED, { align: 'center' });
}

export function renderFps(fps) {
  const b = viewBounds();
  text(`${fps} fps`, b.right - 8, b.bottom - 10, 14, MUTED, { align: 'right', alpha: 0.5 });
}
