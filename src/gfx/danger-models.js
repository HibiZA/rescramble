// ═══════════════════════════════════════════════════════
// DANGER MODELS - ice, gems, lava vents, and the freighter and
// escort of a rescue. Sculpted with the tools of models.js.
//
// Ships are drafted from above, +y the nose, and laid flat when
// built. Everything else is drafted upright around its center.
// ═══════════════════════════════════════════════════════

import * as THREE from 'three';
import { Model, plate, loft, turned, box, cyl, ball, ring, hash3, HULL, PANEL, DARK, STEEL, NEON, PAINT } from './models.js';

const TAU = Math.PI * 2;
// Kinds 4 and 5 are only understood by the material in danger-layers.js
const ICE = { accent: 1, metal: 0, rough: 0.16, kind: 4 }, GEM = { accent: 1, metal: 0, rough: 0.05, kind: 5, crease: 0.12 };

const smooth = (t) => t * t * (3 - 2 * t);
function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = smooth(x - ix), fy = smooth(y - iy), fz = smooth(z - iz);
  const m = (a, b, t) => a + (b - a) * t, p = (i, j, k) => hash3(ix + i, iy + j, iz + k);
  return m(m(m(p(0, 0, 0), p(1, 0, 0), fx), m(p(0, 1, 0), p(1, 1, 0), fx), fy), m(m(p(0, 0, 1), p(1, 0, 1), fx), m(p(0, 1, 1), p(1, 1, 1), fx), fy), fz);
}

// One crystal along +y from the origin, cut like quartz: uneven sides, a stepped point that leans
function quartz(r, h, seed, { sides = 6, root = 0.7, low = false } = {}) {
  const width = Array.from({ length: sides }, (_, i) => 0.78 + hash3(seed, i, 1) * 0.4);
  const lean = (hash3(seed, 2, 2) - 0.5) * r * 0.7, rows = low ? [[0, root], [0.72, 1]] : [[0, root], [0.06, 0.94], [0.62, 1], [0.8, 0.62]], pos = [], at = [];
  for (const [y, w] of rows) for (let i = 0; i < sides; i++) {
    const a = (i + hash3(seed, i, 3) * 0.35) / sides * TAU, k = r * w * width[i], cut = y > 0.5 ? (hash3(seed, i, 5) - 0.5) * 0.14 : 0;
    at.push([Math.cos(a) * k + lean * y * y, (y + cut) * h, Math.sin(a) * k]);
  }
  const tip = [lean, h, 0], base = [0, 0, 0];
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    pos.push(...base, ...at[i], ...at[j]);
    for (let k = 0; k < rows.length - 1; k++) { const a = at[k * sides + i], b = at[k * sides + j], c = at[(k + 1) * sides + i], d = at[(k + 1) * sides + j]; pos.push(...a, ...c, ...b, ...b, ...c, ...d); }
    pos.push(...at[(rows.length - 1) * sides + i], ...tip, ...at[(rows.length - 1) * sides + j]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}
const _up = new THREE.Vector3(0, 1, 0);
const toward = (x, y, z) => { const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(_up, new THREE.Vector3(x, y, z).normalize())); return [e.x, e.y, e.z]; };

// ── Floating crystal ── about 34 in radius, one great point above and one below
export function prism() {
  const m = new Model();
  m.add(quartz(14, 41, 3), GEM).add(quartz(13.4, 33, 8), { ...GEM, rot: [Math.PI, 0.4, 0] });
  for (let i = 0; i < 13; i++) {
    const a = i / 13 * TAU * 2.0 + hash3(i, 1, 1) * 0.5, lift = (hash3(i, 2, 1) - 0.42) * 1.5, dir = [Math.cos(a), lift, Math.sin(a)], big = i % 3 === 0;
    m.add(quartz(big ? 7.6 : 4.4 + hash3(i, 3, 1) * 2.4, big ? 34 : 21 + hash3(i, 4, 1) * 9, 20 + i), { ...GEM, at: [dir[0] * 4, lift * 6, dir[2] * 4], rot: toward(...dir) });
  }
  for (let i = 0; i < 26; i++) { // small growth between them
    const a = i / 26 * TAU * 3, y = (hash3(i, 5, 2) - 0.5) * 18, dir = [Math.cos(a), hash3(i, 6, 2) - 0.5, Math.sin(a)];
    m.add(quartz(2.2, 10 + hash3(i, 7, 2) * 8, 40 + i), { ...GEM, at: [dir[0] * 9, y, dir[2] * 9], rot: toward(...dir) });
  }
  return m.build();
}

// ── Icicle ── tip at -46, broken root at +60
function spike(r, top, tip, seed, seg, rows) {
  const g = new THREE.CylinderGeometry(1, 1, 1, seg, rows, true), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = 0.5 - p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)); // t: 0 at the root, 1 at the tip
    const drip = 1 + 0.1 * Math.sin(t * 26 + seed) * (1 - t), flute = 1 + 0.09 * Math.cos(a * 5 + t * 3 + seed) + (noise3(Math.cos(a) * 2 + seed, t * 9, Math.sin(a) * 2) - 0.5) * 0.42;
    const k = r * Math.pow(1 - t, 0.72) * drip * flute;
    p.setXYZ(i, Math.cos(a) * k + Math.sin(t * 3 + seed) * r * 0.08, top + (tip - top) * t, Math.sin(a) * k);
  }
  return g;
}
export function icicle() {
  const m = new Model(), o = { ...ICE, crease: 0.8 };
  m.add(spike(19, 58, -46, 1, 26, 24), o);
  for (const [x, z, r, tip, s] of [[-12, 5, 8, 2, 4], [11, 7, 7.4, 8, 7], [3, -13, 8, -4, 11], [-8, -8, 6, 16, 15], [15, -4, 5, 24, 19]]) m.add(spike(r, 57, tip, s, 12, 10), { ...o, at: [x, 0, z] });
  for (let i = 0; i < 11; i++) { const a = i / 11 * TAU, k = i % 2 ? 7 : 15; m.add(quartz(5 + hash3(i, 1, 9) * 3, 12 + hash3(i, 2, 9) * 12, 60 + i, { low: true }), { ...ICE, crease: 0.12, at: [Math.cos(a) * k, 50, Math.sin(a) * k], rot: toward(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5) }); }
  return m.build();
}

// ── Frozen sky ── crystals grown all along the border of the box, drafted at its real size
export const FROST_BOX = [76, 60];
export function frostRim() {
  const m = new Model(), [rx, ra] = FROST_BOX, around = (rx + ra) * 4;
  for (let i = 0; i < 84; i++) {
    let s = (i + hash3(i, 1, 5) * 0.8) / 84 * around, x, y, nx = 0, ny = 0;
    if (s < rx * 2) { x = s - rx; y = -ra; ny = 1; } else if ((s -= rx * 2) < ra * 2) { x = rx; y = s - ra; nx = -1; } else if ((s -= ra * 2) < rx * 2) { x = rx - s; y = ra; ny = -1; } else { x = -rx; y = ra - (s - rx * 2); nx = 1; }
    const side = hash3(i, 2, 5) - 0.5, big = hash3(i, 3, 5);
    m.add(quartz(1.3 + big * 1.9, 8 + big * big * 20, 100 + i, { low: true, sides: 5, root: 0.8 }), { ...ICE, crease: 0.12, at: [x + nx * -1, y + ny * -1, side * 5], rot: toward(nx + ny * side * 1.5, ny - nx * side * 1.5, 0.1 + hash3(i, 4, 5) * 0.6) });
  }
  return m.build();
}
// Ice on a ship that is about to freeze
export function shipFrost() {
  const m = new Model();
  for (let i = 0; i < 34; i++) {
    const wing = i < 22, x = wing ? (hash3(i, 1, 7) * 2 - 1) * 23 : (hash3(i, 1, 7) * 2 - 1) * 4, z = wing ? Math.abs(x) * 0.42 + (hash3(i, 2, 7) - 0.4) * 14 : hash3(i, 2, 7) * 38 - 20;
    m.add(quartz(1 + hash3(i, 3, 7) * 1.1, 3.6 + hash3(i, 4, 7) * 5, 200 + i, { low: true, sides: 5 }), { ...ICE, crease: 0.12, at: [x, wing ? 0.4 - Math.abs(x) * 0.04 : 3, z], rot: toward((hash3(i, 5, 7) - 0.5) * 1.6, 1, hash3(i, 6, 7) * 1.4) });
  }
  return m.build();
}

// ── Lava vent ── a cone split by glowing cracks
const CONE = [[74, -26], [66, -10], [54, -2], [43, 6], [34, 15], [28, 21], [24, 22], [20, 18], [16, 8], [11, 2], [0.01, 0]];
const coneHeight = (r) => { for (let i = 0; i < CONE.length - 1; i++) { const [a, y0] = CONE[i], [b, y1] = CONE[i + 1]; if (r <= a && r >= b) return y0 + (y1 - y0) * (a - r) / (a - b); } return -26; };
const craggy = (x, y, z) => (noise3(x * 0.07 + 3, y * 0.07, z * 0.07) - 0.5) * 11 + (noise3(x * 0.2, y * 0.2 + 7, z * 0.2) - 0.5) * 5;
function vent() {
  const m = new Model(), rows = [];
  for (let i = 0; i < CONE.length - 1; i++) for (const t of [0, 0.5]) rows.push([CONE[i][0] + (CONE[i + 1][0] - CONE[i][0]) * t, CONE[i][1] + (CONE[i + 1][1] - CONE[i][1]) * t]);
  rows.push(CONE.at(-1));
  const g = turned(rows, 44), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = craggy(x, y, z), r = Math.hypot(x, z) || 1, out = r > 18 ? 1 : 0.2;
    p.setXYZ(i, x + x / r * k * 0.6 * out, y + k * 0.75 * out, z + z / r * k * 0.6 * out);
  }
  m.add(g, { accent: 1, metal: 0, rough: 0.92, kind: 1, crease: 0.9, shade: (x, y, z) => 0.55 + Math.min(1, Math.hypot(x, z) / 60) * 0.35 });
  const LAVA = { color: '#ff5a10', glow: 2.3, kind: 3, rough: 0.9 };
  m.add(new THREE.CircleGeometry(19, 24).rotateX(-Math.PI / 2), { ...LAVA, color: '#ff8a2a', at: [0, 9, 0] });
  for (let i = 0; i < 9; i++) { // cracks running down the outside
    const pos = [], start = i / 9 * TAU + hash3(i, 1, 3) * 0.4, end = 46 + hash3(i, 2, 3) * 26;
    let last = null;
    for (let r = 21; r <= end; r += 3.6) {
      const t = (r - 21) / (end - 21), a = start + (hash3(i, r, 4) - 0.5) * 0.3, w = (2.9 * (1 - t) + 0.35) / r;
      const point = (b) => { const x = Math.cos(b) * r, z = Math.sin(b) * r, y = coneHeight(r), k = craggy(x, y, z); return [x * (1 + k * 0.6 / r), y + k * 0.75 + 1.3, z * (1 + k * 0.6 / r)]; };
      const now = [point(a - w), point(a + w)];
      if (last) pos.push(...last[0], ...last[1], ...now[0], ...last[1], ...now[1], ...now[0]);
      last = now;
    }
    const strip = new THREE.BufferGeometry();
    strip.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    m.add(strip, LAVA);
  }
  return m.build();
}
const hoop = () => new Model().add(new THREE.TorusGeometry(34, 1, 6, 48).rotateX(Math.PI / 2), { ...NEON, glow: 2 }).build(); // how high lava will reach
const mark = () => new Model().add(quartz(6.4, 15, 1, { sides: 4, low: true, root: 0.02 }), { ...NEON, glow: 0.8, crease: 0.1, rot: [Math.PI, 0, 0] }).build(); // points down at a raider
const node = () => new Model() // where a beam breaks off: it frames the gap
  .add(turned([[0.01, 5], [4.4, 4], [5.6, 1], [5.6, -3], [3.6, -5], [0.01, -5]], 28), { ...DARK, kind: 3 })
  .add(turned([[5.4, 0.9], [6.6, 0.5], [6.6, -1.5], [5.4, -1.9]], 28), { ...NEON, glow: 2.2 })
  .add(turned([[0.01, 5.8], [2.8, 5], [3.2, 3.6]], 20), { color: '#ffffff', glow: 3, kind: 3 }).build();

// ── Rescue ──
const WHITE = { ...HULL, color: '#e8ece9', metal: 0.25, rough: 0.42 }, GREEN = { color: '#1f9a63', metal: 0.3, rough: 0.4 }, JET = { color: '#a8e6ff', glow: 2.6, kind: 3 };
const slab = (w, l) => [[-w, -l], [w, -l], [w, l], [-w, l]];
function nozzle(m, x, y, z, r) {
  m.add(turned([[r * 0.7, 7], [r * 1.02, 4], [r * 1.12, 0], [r * 1.04, -5], [r * 0.9, -7.4], [r * 0.82, -7.4], [r * 0.9, -4], [r * 0.72, 0], [0.01, 0.6]], 30), { ...STEEL, color: '#5b616b', at: [x, y, z], mirror: x !== 0, crease: 0.9 });
  m.add(turned([[r * 0.72, -2.4], [r * 0.5, -0.6], [0.01, 0]], 22), { ...JET, at: [x, y, z], mirror: x !== 0 });
}
// Two rows of containers on a long spine, bridge and engines at the back: 130 wide, 120 long
function freighter() {
  const m = new Model(), S = { seg: 28, sub: 4 };
  m.add(loft([[60, 7, 4, -2, 3], [56, 13, 8, -1, 3.4], [46, 18, 11, 0, 4], [20, 17, 11, 0, 4.4], [-30, 17, 11, 0, 4.4], [-46, 21, 13, 0, 4]], S), WHITE);
  m.add(loft([[59, 5, 2.6, 3, 3], [55, 9, 5, 5, 3], [46, 9, 4.4, 9, 3], [42, 7, 2, 10, 3]], S), { ...PANEL });
  // Engine block, wide and heavy: this is the side you see
  m.add(loft([[-32, 44, 10, -1, 5], [-36, 58, 15, -1, 5], [-50, 61, 17, -1, 5], [-55, 57, 15, -1, 5]], { seg: 40, sub: 3 }), WHITE);
  m.add(loft([[-54, 54, 12.6, -1, 5], [-57, 52, 11.6, -1, 5]], { seg: 40, sub: 2 }), { ...DARK });
  nozzle(m, 19, -57, -1, 9.4); nozzle(m, 41, -57, -1, 7.6);
  for (const z of [-15.4, 13.2]) m.add(plate(slab(56, 1.1), 1.4, 0.3), { ...GREEN, glow: 0.12, at: [0, -54.6, z], rot: [Math.PI / 2, 0, 0] });
  m.add(plate(slab(4, 9), 34, 1), { ...GREEN, at: [55, -44, -1], mirror: true }); // green shoulders
  // Bridge tower with lit windows and the green cross of a rescue ship on its back
  m.add(loft([[-30, 9, 3, 16, 4], [-34, 15, 8, 18, 4.4], [-50, 16, 9, 18, 4.4], [-53, 14, 8, 18, 4.4]], S), WHITE);
  m.add(plate(slab(13.4, 1), 1.4, 0.3), { color: '#ffe2a0', glow: 1.5, kind: 3, at: [0, -32.4, 21.5], rot: [Math.PI / 2, 0, 0] });
  for (const [w, h] of [[2.2, 6.4], [6.4, 2.2]]) m.add(plate(slab(w, h), 1.6, 0.3), { ...NEON, glow: 1.2, at: [0, -53.6, 18.4], rot: [Math.PI / 2, 0, 0] });
  for (const x of [-9, -5, 5, 9]) m.add(cyl(0.35, 0.5, 13, 8), { ...STEEL, at: [x, -44, 32], rot: [Math.PI / 2, 0, 0] });
  m.add(ball(1.3, 2), { ...NEON, glow: 2.4, at: [9, -44, 39], mirror: true });
  // Containers
  for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) {
    const y = 34 - i * 26, x = 28.6 + k * 21, tone = hash3(i, k, 6), low = k ? -1 : 0, paint = tone < 0.4 ? { ...GREEN } : tone < 0.7 ? { ...WHITE, color: '#c9d1cd' } : { ...PANEL };
    m.add(plate(slab(9.8, 12), 21, 1), { ...paint, at: [x, y, low], mirror: true });
    for (let r = 0; r < 5; r++) m.add(box(20.2, 1, 21.8), { ...paint, shade: 0.72, at: [x, y - 9.6 + r * 4.8, low], mirror: true });
    m.add(plate(slab(10.3, 1.1), 22.4, 0.4), { ...DARK, at: [x, y + 12.6, low], mirror: true });
  }
  m.add(box(3, 80, 3), { ...STEEL, color: '#6c737d', at: [18.6, 6, 12], mirror: true });
  m.add(box(44, 3, 3), { ...STEEL, color: '#6c737d', at: [38, 46.6, 5], mirror: true });
  for (let i = 0; i < 20; i++) m.add(box(2 + hash3(i, 1, 8) * 5, 2 + hash3(i, 2, 8) * 5, 1.6 + hash3(i, 3, 8) * 2), { ...PANEL, shade: 0.8 + hash3(i, 4, 8) * 0.3, at: [i < 10 ? hash3(i, 5, 8) * 13 : 22 + hash3(i, 5, 8) * 30, i < 10 ? -26 + hash3(i, 6, 8) * 66 : -48 + hash3(i, 6, 8) * 10, i < 10 ? 11.4 : 15.4], mirror: true });
  m.add(ring(13, 0.9, 44), { ...NEON, glow: 1, at: [0, 48, 0], rot: [Math.PI / 2, 0, 0], scale: [1.42, 0.92, 1] });
  for (const y of [-50, 47]) m.add(ball(1.5, 2), { ...NEON, glow: 2.6, at: [y < 0 ? 61.6 : 60.6, y, 0], mirror: true });
  return m.build();
}

// A stubby interceptor in the freighter's colors
function escort() {
  const m = new Model(), S = { seg: 24, sub: 5 };
  m.add(loft([[21, 0.2, 0.2, -0.3], [17, 1.2, 1, -0.2], [8, 3, 2.5, 0], [-4, 4, 3, 0, 2.7], [-13, 3.4, 2.7, 0, 2.6], [-16, 2.6, 2.2]], S), WHITE);
  m.add(loft([[11, 0.1, 0.1, 1.8], [7, 1.3, 1.6, 2.1], [2, 1.6, 1.9, 2.6], [-4, 0.2, 0.3, 2.9]], S), { color: '#0a1420', metal: 0.95, rough: 0.06, kind: 3 });
  m.add(plate([[2.6, 3], [15, -5.4], [18.4, -9.6], [18.4, -13], [3, -11]], 1.1, 0.42), { ...WHITE, at: [0, 0, -0.4], mirror: true });
  m.add(plate([[8, -0.6], [12.6, -3.8], [12.6, -12.2], [8, -11.8]], 1.35, 0.3), { ...PAINT, glow: 0.12, at: [0, 0, -0.4], mirror: true }); // broad green bands
  m.add(plate([[0, -5], [7.4, -12], [7.4, -16], [0, -14.6]], 0.8, 0.3), { ...PAINT, glow: 0.12, at: [3.2, 0, 1.6], rot: [0, -1.12, 0], mirror: true });
  m.add(loft([[2, 0.2, 0.2], [-1, 1, 1], [-9, 1.3, 1.3], [-14, 0.8, 0.8]], S), { ...PANEL, at: [18.6, 0, -0.4], mirror: true });
  m.add(cyl(0.4, 0.4, 11, 8), { ...STEEL, at: [11, 3, -1.2], mirror: true });
  m.add(ball(0.8, 2), { ...NEON, glow: 2.6, at: [18.6, 1.4, 0.4], mirror: true });
  nozzle(m, 0, -16, 0, 2.9);
  return m.build();
}

const flat = (factory, scale = 1) => () => factory().rotateX(-Math.PI / 2).scale(scale, scale, scale);
export const DANGER_MODELS = {
  lavaVent: [vent, 16], lavaHoop: [hoop, 16], beamNode: [node, 8], raidMark: [mark, 12],
  freighter: [flat(freighter), 1], escort: [flat(escort, 1.1), 1],
};
