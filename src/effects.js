// ── Visual effects ──
// The simulation describes effects here as plain data. The 3D renderer draws
// them. Nothing in this file affects gameplay.

import { C, BACK_Y } from './constants.js';

export const particles = []; // tumbling debris: facets of hull, metal shards, sparks
export const blasts = [];    // fireballs
export const rings = [];     // shockwaves
export const arcs = [];      // lightning
export const popups = [];    // floating text

const MAX_PARTICLES = 700;
const MAX_POPUPS = 14;

const rnd = (n) => (Math.random() - 0.5) * 2 * n;

function push(kind, x, y, alt, color, spread, size, decay) {
  if (particles.length >= MAX_PARTICLES) return;
  particles.push({
    kind, x, y, alt,
    vx: rnd(spread), vy: rnd(spread) + 1.2, valt: rnd(spread),
    life: 1, decay: decay * (0.7 + Math.random() * 0.6),
    color: color || C.particle[Math.random() * C.particle.length | 0],
    size: size * (0.6 + Math.random() * 0.8),
    rx: rnd(3), ry: rnd(3), vr: rnd(0.25),
  });
}

export function spawnParticles(x, y, alt, color, count = 8, spread = 3) {
  for (let i = 0; i < count; i++) push('spark', x, y, alt, color, spread, 1, 0.035);
}

// Something blew up: fireball, shockwave, chunks of hull and sparks
export function spawnExplosion(x, y, alt, size, color) {
  if (blasts.length < 60) {
    const n = size > 90 ? 4 : size > 45 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const o = i ? size * 0.3 : 0;
      blasts.push({
        x: x + rnd(o), y: y + rnd(o * 0.5), alt: alt + rnd(o), size: size * (i ? 0.75 : 1.15),
        age: -i * 3, dur: 22 + size * 0.12, seed: Math.random() * 100, color,
      });
    }
  }
  spawnRing(x, y, alt, size * 1.4, color, 16 + size * 0.08);
  const n = Math.min(24, 6 + size * 0.14) | 0;
  for (let i = 0; i < n; i++) push(i % 3 === 0 ? 'chunk' : i % 3 === 1 ? 'shard' : 'spark', x, y, alt, color, 1.6 + size * 0.026, 0.8 + size * 0.006, 0.018);
}

export function spawnRing(x, y, alt, radius, color, dur = 20, inward = false) {
  if (rings.length < 60) rings.push({ x, y, alt, radius, color, age: 0, dur, inward });
}

// a, b: { x, y, alt }
export function spawnArc(a, b, color = '#8fd8ff') {
  if (arcs.length < 40) arcs.push({ x1: a.x, y1: a.y, alt1: a.alt, x2: b.x, y2: b.y, alt2: b.alt, color, age: 0, dur: 11, seed: Math.random() * 100 });
}

export function spawnPopup(text, x, y, alt, color, size = 16) {
  if (popups.length >= MAX_POPUPS) popups.shift();
  popups.push({ text, x, y, alt, color, size, age: 0, dur: 42 });
}

function ageOut(list) {
  let w = 0;
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (++o.age < o.dur) list[w++] = o;
  }
  list.length = w;
}

export function updateEffects() {
  let w = 0;
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    p.x += p.vx; p.y += p.vy; p.alt += p.valt;
    p.vx *= 0.97; p.valt = p.valt * 0.97 - 0.05;
    p.rx += p.vr; p.ry += p.vr * 0.7;
    p.life -= p.decay;
    if (p.life > 0 && p.y < BACK_Y) particles[w++] = p;
  }
  particles.length = w;
  ageOut(blasts); ageOut(rings); ageOut(arcs); ageOut(popups);
}

export function clearEffects() {
  particles.length = blasts.length = rings.length = arcs.length = popups.length = 0;
}
