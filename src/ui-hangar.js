// ═══════════════════════════════════════════════════════
// UI, BETWEEN LANDSCAPES - hangar, skill tree and victory
// ═══════════════════════════════════════════════════════

import { ctx, viewBounds, flat, byLayout } from './canvas.js';
import { C } from './constants.js';
import { RUN } from './gameconfig.js';
import { UPGRADE_BY_ID, TAGS, cardsLeft } from './upgrades.js';
import { SHIPS } from './entities.js';
import { dealOpen } from './visitors.js';
import { BRANCHES, SKILLS, SKILL_BY_ID, reachable, canBuy, affordable, wallet } from './skills.js';
import { LANDSCAPES, CONDITIONS } from './routes.js';
import { drawSkillIcon } from './icons.js';
import { touch } from './input.js';
import { W, INK, MUTED, RED, GOLD, MINT, SCRAP, text, rect, panel, wrap, fmt, font, button, scrap, dot, drawPips, drawLives, drawBadge } from './ui.js';

// ── Hangar ──
// Sideways: the ship and its services on the left, the way on on the right
export const hangarRects = byLayout({
  launch: { x: 110, y: 556, w: 260, h: 42 },
  repair: { x: 14, y: 334, w: 146, h: 40 }, tree: { x: 167, y: 334, w: 146, h: 40 }, dealer: { x: 320, y: 334, w: 146, h: 40 },
  menu: { x: 14, y: 606, w: 220, h: 26 }, end: { x: 246, y: 606, w: 220, h: 26 },
}, {
  launch: { x: 270, y: 298, w: 186, h: 56 },
  repair: { x: -114, y: 308, w: 114, h: 46 }, tree: { x: 6, y: 308, w: 118, h: 46 }, dealer: { x: 130, y: 308, w: 132, h: 46 },
  menu: { x: 463, y: 298, w: 62, h: 56 }, end: { x: 532, y: 298, w: 62, h: 56 },
});
export function routeRect(i, n) {
  if (flat) { const h = n === 2 ? 108 : 70, gap = 7; return { x: 270, y: 62 + i * (h + gap), w: 324, h }; }
  const w = n === 2 ? 222 : 148, gap = n === 2 ? 8 : 4;
  return { x: W / 2 + (i - (n - 1) / 2) * (w + gap) - w / 2, y: 400, w, h: 146 };
}

// stay: what this stop offers, see enterHangar in main.js
export function renderHangar(world, players, stay, selected, progress, costs, time) {
  const here = LANDSCAPES[world.route.landscape], b = viewBounds(), next = world.sector + 1;
  if (flat) { hangarSideways(world, players, stay, selected, progress, costs, time); return; }
  text(`${here.name} CLEARED`, W / 2, 42, 40, here.color, { align: 'center', glow: 10 });
  drawPips(W / 2, 76, next, 1.1, world.visited);
  text(next < RUN.landscapes ? `${RUN.landscapes - next} landscape${RUN.landscapes - next === 1 ? '' : 's'} to go` : 'You have already won. How far can you go?', W / 2, 100, 20, INK, { align: 'center' });

  const money = wallet(world, progress);

  // The ship's state on the left, what you can spend on the right
  const wide = b.right - b.left > 700, left = wide ? -70 : 16, right = wide ? W + 70 : W - 16, cards = Object.keys(world.mods);
  const list = [players[0].spreadLevel && `Spread ${players[0].spreadLevel}`, players[0].rapidLevel && `Rapid ${players[0].rapidLevel}`, players[0].hasRocket && 'Rockets', players[0].bombs && `Charges ${players[0].bombs}`].filter(Boolean);
  if (wide) {
    const plate = { fill: 'rgba(7,12,28,0.66)', stroke: 'rgba(132,148,186,0.18)' };
    panel(left - 14, 116, 132, 46 + players.length * 20 + list.length * 16, plate);
    panel(right - 124, 116, 138, 40 + cards.length * 17, plate);
  }
  let y = 136;
  text(fmt(players.reduce((s, p) => s + p.score, 0)), left, y, 26, INK); y += 24;
  for (const p of players) if (p.alive) { drawLives(p, left, y); y += 20; }
  for (const line of list) { text(line, left, y, 17, C.powerup); y += 16; }
  scrap(right, 136, money, 28, { align: 'right' });
  cards.forEach((id, i) => {
    const up = UPGRADE_BY_ID[id];
    if (wide) { text(up.name, right - 16, 164 + i * 17, 16, INK, { align: 'right' }); drawBadge(up, right - 5, 164 + i * 17, 6, TAGS[up.tags[0]], false); }
    else drawBadge(up, right - 6 - (i % 5) * 17, 164 + Math.floor(i / 5) * 18, 7, TAGS[up.tags[0]], false);
  });

  services(world, players, stay, progress, costs, money, time);

  text(next < RUN.landscapes ? 'CHOOSE YOUR ROUTE' : 'ENDLESS: CHOOSE YOUR ROUTE', W / 2, 387, 19, INK, { align: 'center' });
  stay.routes.forEach((route, i) => routeCard(route, routeRect(i, stay.routes.length), i === selected, i, time));

  button(hangarRects.launch, touch.used ? 'LAUNCH' : 'ENTER  LAUNCH', LANDSCAPES[stay.routes[selected].landscape].color, true, time);
  text(touch.used ? 'MENU (RUN IS SAVED)' : 'ESC  Menu, the run is saved', W / 2 - 116, 619, 18, INK, { align: 'center', alpha: 0.85 });
  text(touch.used ? 'END RUN' : 'X  End the run here', W / 2 + 116, 619, 18, INK, { align: 'center', alpha: 0.85 });
}

function services(world, players, stay, progress, costs, money, time) {
  const key = (k, label) => touch.used ? label : `${k}  ${label}`;
  const hurt = players.some(p => p.alive && p.lives < p.maxLives);
  service(hangarRects.repair, key('F', 'REPAIR'), hurt ? costs.repair : 'FULL', hurt && money >= costs.repair, MINT);
  const ready = affordable(progress);
  service(hangarRects.tree, key('T', 'SKILLS'), world.pure ? 'OFF' : ready ? `${ready} READY` : '', !world.pure, SCRAP);
  if (ready && !world.pure) dot(hangarRects.tree, time);
  const stock = !stay.dealt && cardsLeft(world);
  if (world.skills.dealer) service(hangarRects.dealer, key('C', 'BUY CARD'), stay.dealt ? 'SOLD' : stock ? costs.dealer : 'NONE', stock && money >= costs.dealer, GOLD);
  else service(hangarRects.dealer, 'FUEL', 'FULL', false, MUTED);
}

function hangarSideways(world, players, stay, selected, progress, costs, time) {
  const here = LANDSCAPES[world.route.landscape], next = world.sector + 1, money = wallet(world, progress), left = -112;
  text(`${here.name} CLEARED`, left, 24, 30, here.color, { glow: 10 });
  drawPips(left + 50, 52, next, 0.95, world.visited);
  text(next < RUN.landscapes ? `${RUN.landscapes - next} to go` : 'You have already won', left + 54 + Math.max(RUN.landscapes, next) * 13, 52, 17, INK);

  const me = players[0], cards = Object.keys(world.mods);
  const list = [me.spreadLevel && `Spread ${me.spreadLevel}`, me.rapidLevel && `Rapid ${me.rapidLevel}`, me.hasRocket && 'Rockets', me.bombs && `Charges ${me.bombs}`].filter(Boolean);
  panel(left - 2, 70, 116, 40 + players.length * 19 + list.length * 15 + Math.ceil(cards.length / 6) * 17, { fill: 'rgba(7,12,28,0.6)', stroke: 'rgba(132,148,186,0.18)' });
  let y = 88;
  text(fmt(players.reduce((s, p) => s + p.score, 0)), left + 8, y, 23, INK); y += 21;
  for (const p of players) if (p.alive) { drawLives(p, left + 8, y); y += 19; }
  for (const line of list) { text(line, left + 8, y, 16, C.powerup); y += 15; }
  cards.forEach((id, i) => drawBadge(UPGRADE_BY_ID[id], left + 15 + (i % 6) * 17, y + 5 + Math.floor(i / 6) * 17, 6.5, TAGS[UPGRADE_BY_ID[id].tags[0]], false));

  services(world, players, stay, progress, costs, money, time);
  text('CHOOSE YOUR ROUTE', 270, 42, 19, INK);
  scrap(594, 40, money, 28, { align: 'right' });
  stay.routes.forEach((route, i) => routeRow(route, routeRect(i, stay.routes.length), i === selected, i, time));
  button(hangarRects.launch, touch.used ? 'LAUNCH' : 'ENTER  LAUNCH', LANDSCAPES[stay.routes[selected].landscape].color, true, time);
  for (const [id, label, k] of [['menu', 'MENU', 'ESC'], ['end', 'END RUN', 'X']]) {
    const r = hangarRects[id];
    panel(r.x, r.y, r.w, r.h, { fill: 'rgba(8,13,30,0.88)', cut: 8 });
    text(label, r.x + r.w / 2, r.y + r.h / 2 + (touch.used ? 1 : -6), 15, INK, { align: 'center' });
    if (!touch.used) text(k, r.x + r.w / 2, r.y + r.h / 2 + 12, 13, MUTED, { align: 'center' });
  }
}

// A route as a row: its picture, its name, and one line for each condition
function routeRow(route, r, on, i, time) {
  const place = LANDSCAPES[route.landscape], tall = r.h > 90, x = r.x + 108;
  ctx.save();
  if (on) { ctx.shadowColor = place.color; ctx.shadowBlur = 16 + 5 * Math.sin(time * 4); }
  panel(r.x, r.y, r.w, r.h, { fill: on ? 'rgba(16,24,48,0.97)' : 'rgba(8,13,30,0.92)', stroke: on ? place.color : 'rgba(132,148,186,0.4)', line: on ? 2.5 : 1, cut: 10 });
  ctx.restore();
  vista(place, r.x + 8, r.y + 12, 90, r.h - 20);
  text(`${i + 1}`, r.x + 18, r.y + 23, 15, '#ffffff', { alpha: 0.8 });
  text(place.name, x, r.y + (tall ? 24 : 18), tall ? 23 : 20, '#ffffff');
  scrap(r.x + r.w - 10, r.y + (tall ? 24 : 18), `x${route.pay}`, tall ? 20 : 18, { align: 'right', color: route.pay > 1 ? GOLD : route.pay < 1 ? MUTED : SCRAP });
  const alone = tall && route.conditions.length === 1, step = tall ? 21 : route.conditions.length > 2 ? 14 : 17;
  route.conditions.forEach((id, k) => {
    const c = CONDITIONS[id], y = r.y + (tall ? 50 : 38) + k * step;
    text(c.name, x, y, tall ? 18 : 16, id === 'clear' || c.pay < 1 ? MINT : '#ff9a6a');
    if (alone) wrap(c.desc, 31).forEach((l, j) => text(l, x, y + 18 + j * 16, 16.5, '#cbd6f2'));
    else { ctx.font = font(tall ? 18 : 16); text(c.short, x + ctx.measureText(c.name).width + 7, y, tall ? 15.5 : 14, '#cbd6f2'); }
  });
}

function service(r, label, price, on, color) {
  panel(r.x, r.y, r.w, r.h, { fill: 'rgba(8,13,30,0.88)', stroke: on ? color : 'rgba(132,148,186,0.35)', cut: 8 });
  text(label, r.x + (flat ? 9 : 11), r.y + r.h / 2 + 1, flat ? 16.5 : 18, on ? color : MUTED);
  if (typeof price === 'number') scrap(r.x + r.w - 9, r.y + r.h / 2 + 1, price, 17, { align: 'right', color: on ? SCRAP : '#8a7f7a' });
  else text(price, r.x + r.w - 9, r.y + r.h / 2 + 1, 16, on ? '#ffffff' : MUTED, { align: 'right' });
}

function routeCard(route, r, on, i, time) {
  const place = LANDSCAPES[route.landscape], y = r.y - (on ? 4 : 0), narrow = r.w < 200, cx = r.x + r.w / 2;
  ctx.save();
  if (on) { ctx.shadowColor = place.color; ctx.shadowBlur = 20 + 5 * Math.sin(time * 4); }
  panel(r.x, y, r.w, r.h, { fill: on ? 'rgba(16,24,48,0.97)' : 'rgba(8,13,30,0.92)', stroke: on ? place.color : 'rgba(132,148,186,0.4)', line: on ? 2.5 : 1, cut: 10 });
  ctx.restore();
  vista(place, r.x + 10, y + 8, r.w - 20, 40);
  text(place.name, cx, y + 28, narrow ? 19 : 23, '#ffffff', { align: 'center' });
  text(`${i + 1}`, r.x + r.w - 17, y + 16, 15, '#ffffff', { align: 'center', alpha: 0.7 });
  const lines = [];
  for (const id of route.conditions) {
    const c = CONDITIONS[id];
    lines.push([c.name, id === 'clear' || c.pay < 1 ? MINT : '#ff9a6a', 17]);
    // Several conditions share the card, so each gets one line
    for (const l of route.conditions.length > 1 ? [c.short] : wrap(c.desc, narrow ? 21 : 34)) lines.push([l, '#cbd6f2', route.conditions.length > 1 && narrow ? 14.5 : 15.5]);
  }
  const step = Math.min(15, 72 / lines.length);
  lines.forEach(([l, color, size], k) => text(l, cx, y + 61 + k * step, size, color, { align: 'center' }));
  scrap(cx, y + r.h - 14, `x${route.pay}`, 19, { align: 'center', color: route.pay > 1 ? GOLD : route.pay < 1 ? MUTED : SCRAP });
}

// Little painting of the landscape
function vista(place, x, y, w, h) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, place.sky[0]); g.addColorStop(1, place.sky[1]);
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  const ridge = (color, base, size, seed) => {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x, y + h);
    for (let i = 0; i <= 14; i++) {
      const k = i / 14, side = Math.abs(k - 0.5) * 2; // higher at the edges, like a canyon
      ctx.lineTo(x + k * w, y + h - base - side * side * size - Math.abs(Math.sin(i * 2.7 + seed)) * size * 0.28);
    }
    ctx.lineTo(x + w, y + h); ctx.fill();
  };
  ridge(place.ridge, 6, 26, place.name.length);
  ctx.globalAlpha = 0.9;
  ridge(place.ground, 1, 13, place.name.length + 4);
  ctx.globalAlpha = 0.26; ctx.fillStyle = '#060a16'; ctx.fillRect(x, y, w, h); // so the name stays readable
  ctx.restore();
}

// ── Visitor ──
export const dealRect = (i) => (flat ? { x: 244, y: 34 + i * 98, w: 350, h: 90 } : { x: 60, y: 366 + i * 72, w: 360, h: 64 });

export function renderVisitor(who, deals, selected, result, money, time, age) {
  const k = 1 - (1 - Math.min(1, age * 3)) ** 3;
  // Sideways: the visitor on the left, what they offer on the right
  const s = flat ? { x: -114, y: 206, w: 344, h: 122 } : { x: 44, y: 268, w: 392, h: 84 }, c = s.x + s.w / 2;
  const a = flat ? { x: 244, y: 118, w: 350, h: 110 } : { x: 44, y: 366, w: 392, h: 92 };
  panel(s.x, s.y, s.w, s.h, { fill: 'rgba(8,13,30,0.94)', stroke: who.color, line: 2, cut: 14 });
  text(who.name, c, s.y + (flat ? 28 : 24), 30, who.color, { align: 'center', glow: 8, alpha: k });
  wrap(result ? '' : who.says, flat ? 38 : 46).forEach((l, i, all) => text(l, c, s.y + (flat ? 74 : 59) + (i - (all.length - 1) / 2) * (flat ? 20 : 18), flat ? 18.5 : 17.5, '#dfe8ff', { align: 'center', alpha: k }));
  if (result) {
    panel(a.x, a.y, a.w, a.h, { fill: 'rgba(8,13,30,0.94)' });
    wrap(result, flat ? 37 : 42).forEach((l, i, all) => text(l, a.x + a.w / 2, a.y + a.h / 2 + (i - (all.length - 1) / 2) * 21, 21, '#ffffff', { align: 'center' }));
    text(touch.used ? 'Tap to go on' : 'Enter to go on', a.x + a.w / 2, a.y + a.h + 26, 19, MUTED, { align: 'center' });
    return;
  }
  if (flat) scrap(594, 18, money, 21, { align: 'right' }); else scrap(424, 290, money, 18, { align: 'right' });
  deals.forEach((deal, i) => {
    const r = dealRect(i), on = i === selected, open = dealOpen(deal, money), color = !open ? '#77708f' : deal.bad ? '#ff6b8c' : who.color;
    panel(r.x, r.y, r.w, r.h, { fill: on ? 'rgba(18,26,52,0.97)' : 'rgba(8,13,30,0.92)', stroke: on ? color : 'rgba(132,148,186,0.35)', line: on ? 2.5 : 1 });
    text(touch.used ? deal.label : `${i + 1}  ${deal.label}`, r.x + 14, r.y + (flat ? 21 : 18), flat ? 23 : 21, open ? '#ffffff' : MUTED);
    if (deal.cost) scrap(r.x + r.w - 14, r.y + 18, deal.cost, 18, { align: 'right', color: open ? SCRAP : '#8a7f7a' });
    if (deal.bonus) scrap(r.x + r.w - 14, r.y + 18, `+${deal.bonus}`, 18, { align: 'right' });
    wrap(deal.detail, flat ? 46 : 52).slice(0, flat ? 3 : 2).forEach((l, j) => text(l, r.x + 14, r.y + (flat ? 44 : 37) + j * (flat ? 16 : 14), flat ? 17 : 15.5, open ? '#cbd6f2' : '#8791ad'));
  });
}

// ── Skill tree ── two pages: the tree, and what each ship can learn
export const onPage = (s, page) => (s.ship !== undefined) === !!page;
export const firstShipSkill = (ship) => SKILLS.find(s => s.ship === ship).id;
// Sideways the tree is on the left and the skill you picked on the right
const columnX = (c) => flat ? -43 + c * 145 : W / 2 + (c - 1) * 156;
const shipX = (ship) => flat ? -71 + ship * 87 : 50 + ship * 95;
const nodeAt = (s) => flat ? (s.ship !== undefined ? { x: shipX(s.ship), y: 138 + s.row * 62 } : { x: columnX(s.column) + s.side * 34, y: 83 + s.row * 47 }) : s.ship !== undefined ? { x: shipX(s.ship), y: 212 + s.row * 82 } : { x: columnX(s.column) + s.side * 35, y: 122 + s.row * 57 };
export const nodeRect = (s) => { const p = nodeAt(s); const h = flat && s.ship === undefined ? 46 : 56; return { x: p.x - 34, y: p.y - h / 2, w: 68, h }; };
export const treeRects = byLayout({
  buy: { x: 300, y: 516, w: 164, h: 46 }, back: { x: 150, y: 594, w: 180, h: 36 },
  pages: [{ x: 10, y: 18, w: 132, h: 40 }, { x: 148, y: 18, w: 132, h: 40 }],
}, {
  buy: { x: 338, y: 244, w: 244, h: 48 }, back: { x: 326, y: 316, w: 268, h: 40 },
  pages: [{ x: -114, y: 4, w: 146, h: 40 }, { x: 38, y: 4, w: 146, h: 40 }],
});

// The next skill in the direction of an arrow key
export function moveInTree(id, dx, dy) {
  const from = nodeAt(SKILL_BY_ID[id]);
  let best = id, score = Infinity;
  const page = SKILL_BY_ID[id].ship === undefined ? 0 : 1;
  for (const s of SKILLS) {
    if (!onPage(s, page)) continue;
    const p = nodeAt(s), along = (p.x - from.x) * dx + (p.y - from.y) * dy, off = Math.abs((p.x - from.x) * dy) + Math.abs((p.y - from.y) * dx);
    if (along < 20) continue;
    const d = along + off * 2.2;
    if (d < score) { score = d; best = s.id; }
  }
  return best;
}

// bought: { id, age } of the last purchase, for the flash
export function renderTree(progress, page, selected, bought, pure, time) {
  const owned = progress.skills;
  const shown = SKILLS.filter(s => onPage(s, page));
  ['SKILL TREE', 'SHIP SKILLS'].forEach((label, i) => {
    const r = treeRects.pages[i], on = i === page, key = touch.used ? '' : i ? 'E  ' : 'Q  ';
    panel(r.x, r.y, r.w, r.h, { fill: on ? 'rgba(22,32,62,0.96)' : 'rgba(8,13,30,0.8)', stroke: on ? '#ffffff' : 'rgba(132,148,186,0.4)', line: on ? 2 : 1, cut: 8 });
    text(key + label, r.x + r.w / 2, r.y + r.h / 2 + 1, 18, on ? '#ffffff' : MUTED, { align: 'center' });
  });
  const [cx, cy] = flat ? [452, 26] : [W - 16, 60];
  if (flat) scrap(594, 26, progress.salvage, 32, { align: 'right' }); else scrap(W - 16, 31, progress.salvage, 32, { align: 'right' });
  if (!pure) text(`${shown.filter(s => owned.includes(s.id)).length} of ${shown.length}`, cx, cy, 16, MUTED, { align: 'right' });
  if (pure) text(flat ? 'Switched off for this run' : 'Switched off for this run. P on the menu.', cx, cy, 15, GOLD, { align: 'right' });

  if (page) SHIPS.forEach((ship, i) => {
    const x = shipX(i), open = progress.unlockedShips.includes(i), n = shown.filter(s => s.ship === i && owned.includes(s.id)).length;
    if (flat) panel(x - 42, 50, 84, 306, { fill: 'rgba(7,12,28,0.72)', stroke: 'rgba(132,148,186,0.22)', cut: 10 });
    else panel(x - 45, 76, 90, 370, { fill: 'rgba(7,12,28,0.72)', stroke: 'rgba(132,148,186,0.22)', cut: 10 });
    const t = flat ? [66, 0, 85, 103, 318, 333] : [96, 118, 139, 160, 421, 435];
    rect(x - (flat ? 42 : 45), flat ? 50 : 76, (flat ? 84 : 90) * n / 3, 3, ship.color);
    text(ship.name, x, t[0], flat ? 17 : 18, open ? ship.color : MUTED, { align: 'center' });
    if (!flat) text('STARTS WITH', x, t[1], 12, MUTED, { align: 'center' });
    drawBadge(UPGRADE_BY_ID[ship.card], x, t[2], flat ? 8 : 10, TAGS[UPGRADE_BY_ID[ship.card].tags[0]], false);
    text(UPGRADE_BY_ID[ship.card].name, x, t[3], 13, INK, { align: 'center' });
    if (!open) { text('LOCKED', x, t[4], 15, RED, { align: 'center' }); text(ship.unlock, x, t[5], 12, MUTED, { align: 'center' }); }
  });
  else BRANCHES.forEach((branch, c) => {
    const x = columnX(c), n = SKILLS.filter(s => s.column === c && owned.includes(s.id)).length;
    const [w, y] = flat ? [140, 50] : [150, 76];
    panel(x - w / 2, y, w, flat ? 306 : 370, { fill: 'rgba(7,12,28,0.72)', stroke: 'rgba(132,148,186,0.22)', cut: 12 });
    rect(x - w / 2, y, w * n / 9, 3, branch.color);
    text(branch.name, x - w / 2 + 9, y + (flat ? 12 : 15), flat ? 14 : 16, branch.color);
  });

  // Wires first, so the gems sit on top
  ctx.lineCap = 'round';
  for (const s of shown) {
    const to = nodeAt(s);
    for (const id of s.needs) {
      const from = nodeAt(SKILL_BY_ID[id]), live = owned.includes(id), full = live && owned.includes(s.id);
      ctx.strokeStyle = full ? s.color : live ? '#dfe8ff' : 'rgba(132,148,186,0.35)';
      ctx.globalAlpha = full ? 0.95 : live ? 0.45 + 0.15 * Math.sin(time * 3) : 1;
      ctx.lineWidth = full ? 3 : 1.6;
      ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
  for (const s of shown) drawNode(s, progress, s.id === selected, bought, time);

  const s = SKILL_BY_ID[selected], mine = owned.includes(s.id), flown = s.ship === undefined || progress.unlockedShips.includes(s.ship), open = flown && reachable(s, owned), can = canBuy(s, progress);
  const about = wrap(s.desc, flat ? 31 : 46), left = flat ? 340 : 24, top = flat ? 102 : 499;
  if (flat) panel(326, 50, 268, 258, { fill: 'rgba(8,13,30,0.94)', stroke: s.color, cut: 12 });
  else panel(8, 452, W - 16, 130, { fill: 'rgba(8,13,30,0.94)', stroke: s.color, cut: 12 });
  text(s.name, left, flat ? 75 : 476, 27, s.color);
  about.forEach((line, k) => text(line, left, top + k * (flat ? 19 : 17), flat ? 20 : 19, '#dfe8ff'));
  let row = flat ? top + about.length * 19 + 6 : 0;
  if (s.cards) s.cards.forEach((id, k) => {
    const up = UPGRADE_BY_ID[id];
    if (flat) {
      const lines = wrap(`${up.name}: ${up.desc}`, 35);
      drawBadge(up, left + 6, row + 1, 6.5, TAGS[up.tags[0]], false);
      lines.forEach((l, j) => text(l, left + 18, row + j * 14, 15.5, '#cbd6f2'));
      row += lines.length * 14 + 7;
      return;
    }
    drawBadge(up, 31, 527 + k * 26, 7, TAGS[up.tags[0]], false);
    wrap(`${up.name}: ${up.desc}`, 44).forEach((l, j) => text(l, 44, 521 + k * 27 + j * 12, 14.5, '#cbd6f2'));
  });
  const r = treeRects.buy;
  if (mine) text('OWNED', r.x + r.w / 2, r.y + 23, 26, MINT, { align: 'center' });
  else if (!open) {
    text('LOCKED', r.x + r.w / 2, r.y + 10, 22, MUTED, { align: 'center' });
    text(flown ? `Needs ${s.needs.map(id => SKILL_BY_ID[id].name).join(' or ')}` : `Unlock ${SHIPS[s.ship].name} first`, flat ? r.x + r.w / 2 : r.x + r.w - 2, r.y + 34, flat ? 15 : 13.5, MUTED, { align: flat ? 'center' : 'right' });
  } else {
    button(r, '', can ? SCRAP : '#77708f', can, time);
    const label = touch.used ? 'BUY' : 'ENTER';
    ctx.font = `700 17px Oxanium, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = can ? '#1c0f06' : MUTED;
    ctx.fillText(label, r.x + 18, r.y + r.h / 2 + 1);
    if (can) { ctx.textAlign = 'right'; ctx.fillText(fmt(s.cost), r.x + r.w - 18, r.y + r.h / 2 + 1); }
    else scrap(r.x + r.w - 14, r.y + r.h / 2 + 1, s.cost, 22, { align: 'right', color: '#a59a94' });
    if (!can) text(`${fmt(s.cost - progress.salvage)} more salvage`, r.x + r.w / 2, r.y + r.h + (flat ? 8 : 9), 14.5, MUTED, { align: 'center' });
  }
  button(treeRects.back, touch.used ? 'BACK' : 'ESC  BACK', MUTED, false, time);
}

function drawNode(s, progress, on, bought, time) {
  const { x, y } = nodeAt(s), mine = progress.skills.includes(s.id), open = reachable(s, progress.skills) && (s.ship === undefined || progress.unlockedShips.includes(s.ship)), can = canBuy(s, progress);
  const fresh = bought && bought.id === s.id ? Math.max(0, 1 - bought.age / 0.9) : 0, small = flat && s.ship === undefined, r = (small ? 17 : s.row === 5 ? 23 : 20) * (1 + fresh * 0.35);
  const hex = (R) => { ctx.beginPath(); for (let i = 0; i < 6; i++) ctx[i ? 'lineTo' : 'moveTo'](x + Math.sin(i / 6 * 6.2832) * R, y - Math.cos(i / 6 * 6.2832) * R); ctx.closePath(); };
  ctx.save();
  if (mine || on || can) { ctx.shadowColor = s.color; ctx.shadowBlur = fresh ? 40 : on ? 22 : mine ? 10 : 8 + 6 * Math.sin(time * 4); }
  hex(r);
  ctx.fillStyle = mine ? s.color : '#0d142b'; ctx.fill();
  ctx.shadowBlur = 0;
  if (mine) { // light from above, like the card gems
    const g = ctx.createLinearGradient(0, y - r, 0, y + r);
    g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(0.5, 'rgba(0,0,20,0.02)'); g.addColorStop(1, 'rgba(0,0,20,0.4)');
    hex(r); ctx.fillStyle = g; ctx.fill();
  }
  hex(r);
  ctx.lineWidth = can ? 2.2 : 1.4; ctx.strokeStyle = mine ? '#ffffff' : can ? s.color : open ? 'rgba(223,232,255,0.6)' : 'rgba(132,148,186,0.4)'; ctx.stroke();
  if (on) { hex(r + (small ? 4 : 6)); ctx.lineWidth = 2; ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.75 + 0.25 * Math.sin(time * 6); ctx.stroke(); ctx.globalAlpha = 1; }
  if (fresh) { hex(r + (1 - fresh) * 46); ctx.lineWidth = 3; ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = fresh; ctx.stroke(); }
  ctx.restore();
  drawSkillIcon(ctx, s.id, x, y, small ? 20 : 23, mine ? '#150b08' : open ? s.color : '#7f8bb0', open || mine ? 1 : 0.7);
  if (!mine) text(`${s.cost}`, x, y + r + (small ? on ? 9 : 5 : on ? 13 : 6), small ? 13 : 14, can ? '#ffffff' : MUTED, { align: 'center', alpha: open ? 1 : 0.6 });
}

// ── Victory ──
export const victoryRects = byLayout({ go: { x: 90, y: 452, w: 300, h: 52 }, end: { x: 90, y: 516, w: 300, h: 42 } }, { go: { x: 304, y: 190, w: 290, h: 56 }, end: { x: 304, y: 256, w: 290, h: 46 } });

export function renderVictory(run, time, age) {
  const k = Math.min(1, age * 1.4), pop = 1 + (1 - k) ** 3 * 0.7;
  const c = flat ? 449 : W / 2, small = flat ? 15.5 : 19;
  text('RUN COMPLETE', c, flat ? 38 : 92, (flat ? 44 : 58) * pop, GOLD, { align: 'center', glow: 22, alpha: k });
  text(run.wins > 1 ? `Your ${ordinal(run.wins)} win` : 'Your first win', c, flat ? 72 : 134, flat ? 21 : 24, INK, { align: 'center', alpha: k });
  drawPips(c, flat ? 100 : 354, Math.min(run.cleared, Math.floor(age * 5)), flat ? 1.3 : 1.8, run.visited);
  const line = Math.min(1, Math.max(0, age * 1.4 - 0.8));
  text(fmt(run.score), c, flat ? 136 : 396, flat ? 42 : 46, INK, { align: 'center', alpha: line });
  scrap(c, flat ? 168 : 430, `+${fmt(run.bonus)} salvage bonus`, 22, { align: 'center', alpha: line });
  button(victoryRects.go, touch.used ? 'KEEP FLYING' : 'ENTER  KEEP FLYING', MINT, true, time);
  button(victoryRects.end, touch.used ? 'END THE RUN' : 'X  END THE RUN', GOLD, false, time);
  text('Your ship and cards carry on into endless mode.', c, flat ? 322 : 580, small, MUTED, { align: 'center' });
  if (run.harder) text(`Threat ${run.wins} is now open on the menu: harder, and it pays more.`, c, flat ? 341 : 604, flat ? 13.5 : 19, GOLD, { align: 'center', alpha: line });
}
const ordinal = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
