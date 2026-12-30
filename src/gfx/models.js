// ═══════════════════════════════════════════════════════
// MODELS - every ship and object is built from primitives in
// code. No asset files. Craft are drafted from above (+y is the
// nose of player ships, -y the nose of enemies, +z is up) and laid
// flat when built: -z is down the canyon, +y is up. Scenery is
// drafted upright.
//
// Vertex data: color = base paint, aMask.x = takes the instance
// accent color, aMask.y = glow strength.
// ═══════════════════════════════════════════════════════

import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const HULL = '#b9c4d6', PANEL = '#6d7a92', DARK = '#262d3d', GLASS = '#0b1830';
const EHULL = '#7d86a3', EPANEL = '#4b5270', EDARK = '#232739';

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg);
const disc = (r, h, seg = 14) => cyl(r, r, h, seg).rotateX(Math.PI / 2); // faces the camera
const ball = (r, detail = 2) => new THREE.IcosahedronGeometry(r, detail);
const ring = (r, tube, seg = 30, arc = Math.PI * 2) => new THREE.TorusGeometry(r, tube, 8, seg, arc);
const cone = (r, h, seg = 9) => new THREE.ConeGeometry(r, h, seg);

// Beveled plate from an outline
function plate(points, depth, bevel = 0.9) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, depth - bevel * 2), steps: 1,
    bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2,
  });
  return g.translate(0, 0, -depth / 2 + bevel);
}

// Shading halfway between hard facets and a smooth surface. Real edges stay crisp.
const SOFTNESS = 0.6, CREASE = 0.75;
function soften(g) {
  const facet = g.attributes.normal.array, smooth = toCreasedNormals(g, CREASE).attributes.normal.array;
  const v = new THREE.Vector3();
  for (let i = 0; i < facet.length; i += 3) {
    v.fromArray(facet, i).multiplyScalar(1 - SOFTNESS);
    v.x += smooth[i] * SOFTNESS; v.y += smooth[i + 1] * SOFTNESS; v.z += smooth[i + 2] * SOFTNESS;
    v.normalize().toArray(facet, i);
  }
}

class Model {
  constructor() { this.parts = []; }

  // o: at, rot, scale, color, accent (0-1), glow, mirror (also add the x-flipped copy)
  add(geometry, o = {}) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...(o.at || [0, 0, 0])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rot || [0, 0, 0]))),
      new THREE.Vector3(...(o.scale || [1, 1, 1])),
    );
    const base = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    base.applyMatrix4(m);
    this.push(base, o);
    if (o.mirror) {
      const flipped = base.clone().scale(-1, 1, 1);
      const p = flipped.attributes.position.array;
      for (let i = 0; i < p.length; i += 9) { // restore winding
        for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; }
      }
      this.push(flipped, o);
    }
    return this;
  }

  push(g, { color = HULL, accent = 0, glow = 0 }) {
    const n = g.attributes.position.count;
    const c = new THREE.Color(color);
    const colors = new Float32Array(n * 3), mask = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      colors.set([c.r, c.g, c.b], i * 3);
      mask.set([accent, glow], i * 2);
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', g.attributes.position);
    out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    out.setAttribute('aMask', new THREE.BufferAttribute(mask, 2));
    out.computeVertexNormals(); // non-indexed, so this gives one normal per facet
    soften(out);
    this.parts.push(out);
  }

  build() { return mergeGeometries(this.parts); }
}

const NEON = { accent: 1, glow: 1.1 };
const PAINT = { accent: 1, glow: 0.1 };

// ── Player ships ──
function engines(m, x, y, r) {
  m.add(cyl(r, r * 1.15, 8), { at: [x, y, 0], color: DARK, mirror: x !== 0 });
  m.add(cyl(r * 0.75, r * 0.6, 1.4), { at: [x, y - 4.2, 0], ...NEON, glow: 3, mirror: x !== 0 });
}

function scout() {
  const m = new Model();
  m.add(plate([[0, 25], [3.4, 15], [5.5, -4], [4.6, -17], [-4.6, -17], [-5.5, -4], [-3.4, 15]], 9, 2));
  m.add(plate([[0, 20], [1.6, 12], [1.6, -14], [-1.6, -14], [-1.6, 12]], 3), { at: [0, 0, 4.4], color: PANEL });
  m.add(ball(1, 2), { at: [0, 6, 4.6], scale: [2.6, 6.5, 3], color: GLASS, accent: 0.25, glow: 0.5 });
  m.add(plate([[4, 6], [23, -9], [23, -15], [13, -14], [5, -11]], 3), { mirror: true });
  m.add(plate([[9, 0.5], [22, -10], [22, -12.4], [9, -3]], 1.2, 0.3), { at: [0, 0, 1.9], ...PAINT, mirror: true });
  m.add(box(1.6, 15, 7), { at: [22.6, -11, 1.5], color: PANEL, mirror: true });
  m.add(box(0.9, 13, 1.4), { at: [22.6, -11, 5.4], ...NEON, mirror: true });
  m.add(cyl(0.9, 0.9, 13, 6), { at: [11, 3, -0.5], color: DARK, mirror: true });
  engines(m, 4.6, -17, 2.7);
  return m.build();
}

function falcon() {
  const m = new Model();
  m.add(plate([[0, 27], [2.4, 17], [4.4, 2], [3.4, -18], [-3.4, -18], [-4.4, 2], [-2.4, 17]], 8, 1.8));
  m.add(ball(1, 2), { at: [0, 8, 4], scale: [2, 7, 2.6], color: GLASS, accent: 0.25, glow: 0.5 });
  // Forward-swept wings
  m.add(plate([[3, -14], [4, -3], [22, 12], [24, 11], [17, -6], [9, -16]], 2.6), { mirror: true });
  m.add(plate([[5, -5], [22, 10.4], [22.6, 9.2], [8, -7]], 1, 0.25), { at: [0, 0, 1.6], ...NEON, mirror: true });
  m.add(plate([[2, -10], [9, -21], [7, -23], [2, -17]], 2), { at: [0, 0, 3], rot: [0, -0.7, 0], ...PAINT, mirror: true });
  m.add(plate([[0, 14], [1.2, 6], [1.2, -14], [-1.2, -14], [-1.2, 6]], 2), { at: [0, 0, 4.2], ...PAINT });
  engines(m, 5.4, -15, 3);
  return m.build();
}

function fortress() {
  const m = new Model();
  m.add(plate([[-8, 20], [8, 20], [16, 9], [18, -12], [10, -19], [-10, -19], [-18, -12], [-16, 9]], 11, 2.4), { color: '#93a1b8' });
  m.add(plate([[-5, 14], [5, 14], [8, 4], [7, -12], [-7, -12], [-8, 4]], 5, 1.4), { at: [0, 0, 7], color: PANEL });
  m.add(ball(1, 2), { at: [0, 6, 9.6], scale: [3.2, 4.2, 2.2], color: GLASS, accent: 0.25, glow: 0.5 });
  m.add(box(8, 24, 9), { at: [19.5, -3, 0], color: PANEL, mirror: true });
  m.add(box(2, 20, 1.2), { at: [19.5, -3, 5], ...NEON, mirror: true });
  m.add(cyl(1.8, 1.8, 16), { at: [19.5, 15, 0], color: DARK, mirror: true });
  m.add(box(12, 1.6, 1.2), { at: [0, -8, 9.8], ...NEON });
  m.add(plate([[-6, 1], [6, 1], [4, -3], [-4, -3]], 2), { at: [0, 18, 5], ...PAINT });
  engines(m, 7, -19, 3.8);
  return m.build();
}

function striker() {
  const m = new Model();
  m.add(plate([[0, 12], [5, 6], [6, -10], [3, -17], [-3, -17], [-6, -10], [-5, 6]], 9, 2));
  // Twin prongs reaching forward
  m.add(plate([[5, -8], [10, 4], [9, 24], [12, 25], [16, 6], [14, -10], [8, -14]], 5, 1.3), { mirror: true });
  m.add(plate([[10.6, 4], [10, 22], [11.6, 22], [14, 5]], 1, 0.25), { at: [0, 0, 2.9], ...NEON, mirror: true });
  m.add(plate([[13, 0], [24, -10], [23, -16], [13, -9]], 2.4), { color: PANEL, mirror: true });
  m.add(plate([[15, -4], [23, -11], [22.6, -13], [15, -7]], 1, 0.25), { at: [0, 0, 1.6], ...PAINT, mirror: true });
  m.add(ball(1, 2), { at: [0, 1, 4.6], scale: [2.8, 5, 2.8], color: GLASS, accent: 0.25, glow: 0.5 });
  m.add(ball(2.4, 1), { at: [0, 12, 0], ...NEON });
  engines(m, 9.5, -13, 2.8);
  return m.build();
}

function phantom() {
  const m = new Model();
  // Crescent manta
  m.add(plate([[0, 18], [8, 14], [20, 0], [24, -18], [15, -9], [6, -8], [0, -14], [-6, -8], [-15, -9], [-24, -18], [-20, 0], [-8, 14]], 6, 1.8), { color: '#8a86ad' });
  m.add(plate([[0, 15], [7, 11], [18, -1], [22, -14], [13, -5], [5, -4], [0, -8], [-5, -4], [-13, -5], [-22, -14], [-18, -1], [-7, 11]], 2, 0.6), { at: [0, 0, 3.2], color: '#4c4870' });
  m.add(ring(6, 1.1), { at: [0, 3, 4.6], ...NEON, glow: 2.2 });
  m.add(ball(3.4, 2), { at: [0, 3, 4], color: '#120a22', accent: 0.5, glow: 0.7 });
  m.add(plate([[9, 12], [20, 0], [23, -15], [18.6, -1], [8.4, 10.6]], 1, 0.25), { at: [0, 0, 4], ...NEON, mirror: true });
  engines(m, 5, -9, 2.4);
  return m.build();
}

// ── Enemies ──
function small() {
  const m = new Model();
  m.add(plate([[0, 0], [9, 3], [7, 7], [0, 6]], 1.6, 0.4), { at: [2.4, 6, 3], rot: [0, -1.15, 0], ...PAINT, mirror: true });
  m.add(cyl(0.9, 0.9, 9, 6), { at: [6.4, -6, 0], color: EDARK, mirror: true });
  m.add(plate([[0, -14], [4.6, -3], [3.6, 9], [-3.6, 9], [-4.6, -3]], 8, 1.8), { color: EHULL });
  m.add(plate([[3, 1], [8, 8], [16, 14], [15, 2], [6, -7]], 3), { ...PAINT, mirror: true });
  m.add(plate([[8, 5], [15.4, 12.6], [14.6, 3.4], [12, 2.4]], 1.2, 0.25), { at: [0, 0, 2], ...NEON, mirror: true });
  m.add(ball(1, 1), { at: [0, -3, 3.8], scale: [2.8, 5, 2.2], ...NEON, glow: 2.4 });
  m.add(cyl(1.7, 2.2, 4, 6), { at: [0, 10, 0], color: EDARK });
  return m.build();
}

function medium() {
  const m = new Model();
  m.add(plate([[0, 0], [12, 4], [9, 9], [0, 8]], 2, 0.5), { at: [5, 4, 4], rot: [0, -1.2, 0], ...PAINT, mirror: true });
  m.add(box(3, 12, 3), { at: [21, -8, -2], color: EDARK, mirror: true });
  m.add(disc(13, 9, 8), { color: EHULL });
  m.add(disc(9, 4, 8), { at: [0, 0, 5], ...PAINT, glow: 0.3 });
  m.add(ball(5, 1), { at: [0, 0, 6], ...NEON, glow: 1.5 });
  m.add(plate([[10, 4], [21, 9], [25, 0], [22, -12], [17, -5], [10, -5]], 5, 1.3), { color: EPANEL, mirror: true });
  m.add(plate([[19, 6], [23.4, 0], [21, -9], [20, -1]], 1, 0.25), { at: [0, 0, 2.9], ...NEON, mirror: true });
  m.add(cyl(2.2, 2.8, 10), { at: [0, -13, 1], color: EDARK });
  m.add(ring(11, 0.8), { at: [0, 0, 5], ...PAINT, glow: 0.7 });
  return m.build();
}

function big() {
  const m = new Model();
  m.add(plate([[0, -4], [16, 4], [13, 12], [0, 12]], 3, 0.8), { at: [12, 8, 7], rot: [0, -1.25, 0], ...PAINT, mirror: true });
  m.add(box(9, 26, 8), { at: [29, 0, -6], color: EDARK, mirror: true });
  m.add(plate([[-9, 14], [9, 14], [12, 0], [5, -14], [-5, -14], [-12, 0]], 6, 1.6), { at: [0, 0, -9], color: EPANEL });
  m.add(plate([[-16, 20], [16, 20], [24, 8], [18, -10], [7, -21], [-7, -21], [-18, -10], [-24, 8]], 13, 3), { color: EHULL });
  m.add(plate([[-10, 15], [10, 15], [14, 5], [6, -13], [-6, -13], [-14, 5]], 5, 1.5), { at: [0, 0, 8], color: EPANEL });
  m.add(plate([[20, 14], [35, 6], [33, -14], [28, -8], [20, -4]], 7, 1.8), { ...PAINT, glow: 0.15, mirror: true });
  m.add(plate([[25, 8], [32.6, 4], [31.4, -8], [27, -4]], 1, 0.3), { at: [0, 0, 4], ...PAINT, glow: 0.8, mirror: true });
  m.add(cyl(2.4, 3.2, 12), { at: [14, -17, 2], color: EDARK, mirror: true });
  m.add(cyl(3, 4, 12), { at: [0, -22, 2], color: EDARK });
  for (const y of [9, 4, -1]) m.add(box(14 - (9 - y) * 0.6, 1.6, 1.4), { at: [0, y, 10.8], ...NEON });
  m.add(ball(3.4, 1), { at: [0, -8, 9.6], ...NEON, glow: 2.2 });
  return m.build();
}

function shielded() {
  const m = new Model();
  m.add(disc(12, 10, 6), { color: EHULL });
  m.add(disc(7, 4, 6), { at: [0, 0, 6], ...PAINT, glow: 0.9 });
  m.add(plate([[-22, 6], [-14, -9], [14, -9], [22, 6], [17, 6], [11, -3], [-11, -3], [-17, 6]], 9, 2), { color: '#5d6f96' });
  m.add(plate([[-18, 1], [-12.5, -8], [12.5, -8], [18, 1], [16, 1], [11.6, -6], [-11.6, -6], [-16, 1]], 1, 0.25), { at: [0, 0, 5], ...NEON });
  m.add(box(4, 12, 5), { at: [10, 11, 0], rot: [0, 0, -0.4], color: EPANEL, mirror: true });
  return m.build();
}

function kamikaze() {
  const m = new Model();
  m.add(cone(4.6, 18, 6), { at: [0, -4, 0], rot: [Math.PI, 0, 0], color: EHULL });
  m.add(cone(2.4, 6, 6), { at: [0, -12, 0], rot: [Math.PI, 0, 0], ...NEON, glow: 2.4 });
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    m.add(plate([[2, 6], [11, 12], [9, 2], [3, -5]], 1.8, 0.4), { rot: [0, a, 0], ...PAINT, glow: 0.35 });
  }
  m.add(cyl(3, 2, 3, 6), { at: [0, 6.4, 0], ...NEON, glow: 3 });
  return m.build();
}

function spawner() {
  const m = new Model();
  m.add(ring(20, 4.2, 12), { color: EHULL });
  m.add(ring(15.4, 1, 24), { at: [0, 0, 2], ...NEON, glow: 2 });
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    m.add(plate([[-4, 0], [4, 0], [2.4, 11], [-2.4, 11]], 7, 1.6), {
      at: [Math.cos(a) * 19, Math.sin(a) * 19, 1], rot: [0, 0, a - Math.PI / 2], color: EPANEL,
    });
    m.add(box(2, 7, 1.4), { at: [Math.cos(a) * 24, Math.sin(a) * 24, 5], rot: [0, 0, a - Math.PI / 2], ...PAINT, glow: 0.9 });
  }
  return m.build();
}

function mine() {
  const m = new Model();
  m.add(ball(8, 1), { color: EPANEL });
  m.add(ring(8.2, 1, 16), { ...NEON });
  m.add(ring(8.2, 1, 16), { rot: [Math.PI / 2, 0, 0], ...NEON });
  for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0.7, -0.7, 0], [-0.7, -0.7, 0]]) {
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, y, z).normalize());
    const e = new THREE.Euler().setFromQuaternion(q);
    m.add(cone(1.5, 6, 5), { at: [x * 10, y * 10, z * 10], rot: [e.x, e.y, e.z], color: EHULL });
  }
  return m.build();
}

// Lumpy rock: push each corner in or out, the same way for every triangle sharing it
function rockGeometry(radius, seed, squash = 0.8, detail = 2) {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const u = 13 / radius; // same lumps at every size
    const n = Math.sin(x * u * 0.42 + seed) * Math.cos(y * u * 0.5 + seed * 2) + 0.4 * Math.sin(z * u * 0.8 + seed * 3) * Math.cos(x * u * 0.9 + seed);
    const k = 1 + n * 0.17;
    p.setXYZ(i, x * k, y * k, z * k * squash);
  }
  return g;
}

function fuelRock() {
  const m = new Model();
  m.add(rockGeometry(12, 4), { at: [-11.5, 2, -3], scale: [0.6, 0.95, 0.62], color: '#4b4a40' });
  m.add(rockGeometry(12, 9), { at: [11.5, -2, -3], scale: [0.6, 0.95, 0.62], color: '#54503f' });
  m.add(cyl(5.4, 5.4, 19, 10), { at: [0, 0, 3], color: '#8f9a5e' });
  for (const y of [-6, 0, 6]) m.add(cyl(5.9, 5.9, 2, 10), { at: [0, y, 3], ...NEON, glow: 1.5 });
  return m.build();
}

function sawblade() {
  const m = new Model();
  const pts = [];
  for (let i = 0; i < 20; i++) {
    const a = i / 20 * Math.PI * 2, r = i % 2 ? 11.5 : 16;
    pts.push([Math.cos(a + (i % 2 ? 0 : 0.14)) * r, Math.sin(a + (i % 2 ? 0 : 0.14)) * r]);
  }
  m.add(plate(pts, 3.4, 0.9), { color: '#9a8f86' });
  m.add(ring(9, 1), { at: [0, 0, 2], ...NEON });
  m.add(disc(4, 6, 8), { color: DARK });
  return m.build();
}

// ── Pickups ──
function capsule() {
  const m = new Model();
  m.add(ring(12.5, 1.5, 6), { ...NEON, glow: 1.2 });
  m.add(ring(12.5, 2.4, 6), { at: [0, 0, -1.6], color: DARK });
  m.add(disc(11.6, 1, 6), { at: [0, 0, -2.4], color: '#0a1420', accent: 0.12, glow: 0.4 });
  return m.build();
}
function canister() {
  const m = new Model();
  m.add(cyl(6.6, 6.6, 15, 10), { color: '#c9b27a' });
  m.add(cyl(7.3, 7.3, 3, 10), { at: [0, 5, 0], ...NEON });
  m.add(cyl(7.3, 7.3, 3, 10), { at: [0, -5, 0], ...NEON });
  m.add(cyl(2.4, 2.4, 4, 8), { at: [0, 9, 0], color: DARK });
  return m.build();
}
function star() {
  const m = new Model();
  const pts = (o, i) => Array.from({ length: 10 }, (_, k) => {
    const a = k / 10 * Math.PI * 2 + Math.PI / 2, r = k % 2 ? i : o;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
  m.add(plate(pts(15, 6.6), 7, 2.4), { ...NEON, glow: 1.1 });
  m.add(plate(pts(8, 3.6), 9, 1.4), { color: '#fffbe0', glow: 2 });
  return m.build();
}

// ── Boss: three tiers of the same dreadnought. Hitboxes 110x48, 140x64, 170x80 ──
function boss(tier) {
  const m = new Model();
  const s = [0, 1, 1.3, 1.6][tier];
  const P = (pts) => pts.map(([x, y]) => [x * s, y * s]);
  m.add(plate(P([[-20, 22], [20, 22], [30, 8], [24, -14], [12, -22], [-12, -22], [-24, -14], [-30, 8]]), 18 * s, 4), { color: EHULL });
  m.add(plate(P([[24, 16], [46, 20], [55, 4], [50, -18], [40, -8], [24, -10]]), 11 * s, 3), { color: EPANEL, mirror: true });
  m.add(plate(P([[30, 11], [44, 15], [51, 3], [48, -10], [42, 0], [30, 1]]), 3, 0.8), { at: [0, 0, 6.4 * s], color: '#6b5a80', mirror: true });
  m.add(plate(P([[33, 8.6], [44, 12], [49, 3], [46.4, 3], [42.6, 8.4], [33, 5.6]]), 1.4, 0.3), { at: [0, 0, 8.4 * s], ...NEON, mirror: true });
  m.add(plate(P([[-14, 20], [14, 20], [19, 9], [12, 3], [-12, 3], [-19, 9]]), 8 * s, 2.4), { at: [0, 0, 11 * s], color: EPANEL });
  for (const y of [16, 12, 8]) m.add(box(16 * s, 1.6 * s, 1.6), { at: [0, y * s, 15.4 * s], ...NEON, glow: 1.2 });
  // Core housing: the core itself is drawn separately because it opens
  m.add(ring(10 * s, 2.6 * s, 10), { at: [0, -7 * s, 9 * s], color: '#75678c' });
  m.add(disc(10 * s, 3, 16), { at: [0, -7 * s, 7.4 * s], color: '#08050f' });
  m.add(cyl(3 * s, 4 * s, 15 * s), { at: [22 * s, -17 * s, 4 * s], color: EDARK, mirror: true });
  m.add(cyl(3.3 * s, 3.3 * s, 2), { at: [22 * s, -22 * s, 4 * s], ...PAINT, glow: 0.9, mirror: true });
  if (tier >= 2) {
    m.add(plate(P([[40, 20], [50, 27], [53, 22], [46, 16]]), 8, 2), { ...PAINT, mirror: true });
    m.add(cyl(2.2 * s, 3 * s, 13 * s), { at: [38 * s, -13 * s, 5 * s], color: EDARK, mirror: true });
    m.add(box(3 * s, 14 * s, 5), { at: [9 * s, 24 * s, 3 * s], color: EPANEL, mirror: true });
  }
  if (tier >= 3) {
    m.add(ring(36 * s, 1.8 * s, 40, Math.PI), { at: [0, 2 * s, -4 * s], color: '#75678c' });
    m.add(ring(36 * s, 0.7 * s, 40, Math.PI), { at: [0, 2 * s, -1 * s], ...NEON });
    for (const x of [6, 14]) m.add(cone(2.4 * s, 14 * s, 5), { at: [x * s, 28 * s, 5 * s], color: '#6b5a80', mirror: true });
  }
  return m.build();
}
function bossCore() {
  const m = new Model();
  m.add(ball(7.6, 2), { ...NEON, glow: 0.9 });
  return m.build();
}
function bossShutter() { // one of six petals covering the core
  return new Model().add(plate([[0, 0], [5.6, 9.6], [-5.6, 9.6]], 2.4, 0.7), { color: '#4a4159' }).build();
}

// ── Projectiles, debris, scenery ──
function bolt() {
  const m = new Model();
  m.add(new THREE.OctahedronGeometry(1), { scale: [1.5, 15, 1.5], ...NEON, glow: 2.4 });
  m.add(new THREE.OctahedronGeometry(1), { scale: [0.8, 10, 0.8], at: [0, 4, 0], color: '#ffffff', glow: 2 });
  return m.build();
}
function orb() { // spiked, so it reads as a threat against any sky
  const m = new Model();
  m.add(ball(4.4, 1), { color: '#ffffff', glow: 1.2 });
  for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, y, z)));
    m.add(cone(3.4, 6.4, 4), { at: [x * 5, y * 5, z * 5], rot: [e.x, e.y, e.z], ...NEON, glow: 1.2 });
  }
  return m.build();
}
function puff() { return new Model().add(ball(1, 2), { ...NEON, glow: 0.8 }).build(); } // low-poly fireball
function chunk() { return new Model().add(rockGeometry(3.4, 3, 0.7, 1), { color: EPANEL, accent: 0.55, glow: 0.05 }).build(); }
function rocket() {
  const m = new Model();
  m.add(cyl(2.4, 2.4, 11), { color: HULL });
  m.add(cone(2.4, 6, 8), { at: [0, 8.4, 0], ...NEON });
  for (let i = 0; i < 3; i++) m.add(plate([[2, -6], [5.6, -8], [5, -3], [2, 0]], 1, 0.2), { rot: [0, i * Math.PI * 2 / 3, 0], color: PANEL });
  return m.build();
}
function shard() { return new Model().add(new THREE.TetrahedronGeometry(3.2), { scale: [1, 1.7, 0.5], color: EHULL, accent: 0.35, glow: 0.25 }).build(); }
function spark() { return new Model().add(new THREE.OctahedronGeometry(1.3), { ...NEON, glow: 3 }).build(); }
function drone() {
  const m = new Model();
  m.add(plate([[0, 9], [3, 0], [8, -5], [3, -6], [-3, -6], [-8, -5], [-3, 0]], 4, 1.2));
  m.add(ball(2, 1), { at: [0, 0, 2.4], ...NEON, glow: 2 });
  return m.build();
}
function asteroid() { return new Model().add(rockGeometry(17, 7, 0.85), { color: '#3a3b46' }).build(); }
function satellite() {
  const m = new Model();
  m.add(box(9, 13, 9), { color: PANEL });
  m.add(box(24, 9, 1), { at: [18, 0, 0], color: '#1d3a6b', mirror: true });
  m.add(box(24, 0.8, 1.4), { at: [18, 0, 0], color: HULL, mirror: true });
  m.add(cone(5, 5, 10), { at: [0, -9, 0], color: HULL });
  m.add(ball(1.4), { at: [0, 8, 0], color: '#ff5560', glow: 2 });
  return m.build();
}
function wreckage() {
  const m = new Model();
  m.add(plate([[-16, 9], [4, 14], [9, 5], [18, 2], [7, -9], [-3, -4], [-13, -11]], 6, 1.5), { color: '#3c3a48' });
  m.add(box(3, 24, 3), { at: [-4, 6, 4], rot: [0.3, 0, 0.7], color: '#55525f' });
  m.add(box(2, 15, 2), { at: [7, -5, 4], rot: [0, 0.4, -0.5], color: '#55525f' });
  return m.build();
}

// ── Scenery ── upright: +y is up. accent takes the biome's plant or rock color.
const TRUNK = '#4a3328';
function pine() {
  const m = new Model();
  m.add(cyl(1.6, 2.4, 14, 5), { at: [0, 3, 0], color: TRUNK });
  for (const [r, h, y] of [[12, 17, 15], [9.4, 15, 25], [6.4, 13, 34]]) m.add(cone(r, h, 10), { at: [0, y, 0], rot: [0, y, 0.04], accent: 1 });
  return m.build();
}
function deadTree() {
  const m = new Model();
  m.add(cyl(0.8, 2.6, 34, 5), { at: [0, 14, 0], rot: [0.06, 0, 0.05], accent: 1 });
  for (const [y, a, l] of [[17, 0.4, 15], [22, 2.5, 13], [26, 4.4, 11], [14, 5.5, 9]]) {
    m.add(cyl(0.3, 1.1, l, 4), { at: [Math.cos(a) * l * 0.36, y + l * 0.3, Math.sin(a) * l * 0.36], rot: [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9], accent: 1 });
  }
  return m.build();
}
function crystal() {
  const m = new Model();
  for (const [x, z, h, r, t] of [[0, 0, 40, 6, 0.05], [8, 3, 25, 4.2, -0.35], [-7, 4, 21, 3.8, 0.42], [2, -8, 17, 3.4, 0.1]]) {
    m.add(new THREE.OctahedronGeometry(1), { at: [x, h * 0.42, z], rot: [t * 0.6, x, t], scale: [r, h * 0.62, r], accent: 1, glow: 0.35 });
  }
  return m.build();
}
function boulder() {
  const m = new Model();
  m.add(rockGeometry(14, 2, 0.9), { at: [0, 5, 0], accent: 1 });
  m.add(rockGeometry(8, 6, 0.9), { at: [14, 2, 5], accent: 1 });
  return m.build();
}
function spire() { // tall eroded column
  const m = new Model();
  for (const [y, r, h, s] of [[0, 22, 46, 1], [36, 17, 42, 2], [70, 19, 26, 3], [90, 12, 22, 4]]) {
    m.add(cyl(r * 0.84, r, h, 11), { at: [Math.sin(s * 9) * 3, y, Math.cos(s * 7) * 3], rot: [0, s, Math.sin(s * 5) * 0.06], accent: 1 });
  }
  return m.build();
}
function arch() { // rock bridge across the canyon, clear of the flight corridor
  const m = new Model();
  const n = 15;
  for (let i = 0; i <= n; i++) {
    const a = i / n * Math.PI, big = 1 + 0.6 * Math.pow(Math.abs(Math.cos(a)), 2);
    m.add(rockGeometry(50 * big, i * 1.7 + 1, 1), {
      at: [Math.cos(a) * 455, -60 + Math.sin(a) * (430 + Math.sin(i * 2.3) * 16), Math.sin(i * 4) * 14], rot: [i, i * 2.1, a], scale: [1, 1.15, 1.2], accent: 1,
    });
  }
  return m.build();
}
function gate() { // old survey ring with running lights
  const m = new Model();
  const R = 400, n = 12;
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) / n * Math.PI * 2, at = [Math.cos(a) * R, 140 + Math.sin(a) * R, 0];
    m.add(box(34, R * 0.535, 44), { at, rot: [0, 0, a], color: '#56607a' });
    m.add(box(8, R * 0.4, 50), { at: [Math.cos(a) * (R - 16), 140 + Math.sin(a) * (R - 16), 0], rot: [0, 0, a], accent: 0.9, glow: 0.7 });
    m.add(box(52, 30, 60), { at: [Math.cos(a + Math.PI / n) * R, 140 + Math.sin(a + Math.PI / n) * R, 0], rot: [0, 0, a + Math.PI / n], color: '#3c4459' });
  }
  return m.build();
}
function gap() { // ragged hole in a cliff, dark inside
  const m = new Model(), n = 12;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, r = 84 + (i % 3) * 7;
    m.add(rockGeometry(30 + (i % 4) * 4, i * 2.3 + 1, 1), { at: [Math.cos(a) * r, Math.sin(a) * r, -10 + Math.sin(i * 5) * 12], rot: [i, i * 1.7, a], accent: 1 });
  }
  m.add(disc(80, 2, 14), { at: [0, 0, -34], color: '#07060d' });
  return m.build();
}
function slab() { // blocks the +x half of the tunnel, the warning edge faces the opening
  const m = new Model(), pts = [];
  for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i / 10 * Math.PI; pts.push([16 + Math.cos(a) * 262, Math.sin(a) * 238]); }
  for (let i = 9; i >= 1; i--) pts.push([16 + (i % 2 ? 0 : 9), -238 + i * 47.6]);
  m.add(plate(pts, 46, 9), { accent: 1 });
  for (let i = 0; i < 9; i++) m.add(rockGeometry(26, i * 3 + 2, 0.8, 1), { at: [70 + (i % 3) * 52, -170 + i * 43, 22], accent: 1 });
  for (let i = 0; i < 8; i++) m.add(box(7, 34, 50), { at: [17, -182 + i * 52, 0], color: '#ff9a2e', glow: 0.9 });
  return m.build();
}
function tower() {
  const m = new Model();
  m.add(cyl(7, 11, 70, 6), { at: [0, 20, 0], color: '#56607a' });
  m.add(cyl(13, 10, 9, 6), { at: [0, 57, 0], color: '#3c4459' });
  m.add(cyl(13.4, 13.4, 2, 6), { at: [0, 60, 0], accent: 1, glow: 0.8 });
  m.add(cone(8, 12, 6), { at: [0, 68, 0], color: '#56607a' });
  m.add(box(1.4, 28, 1.4), { at: [0, 84, 0], color: '#3c4459' });
  return m.build();
}
function cloud() {
  const m = new Model();
  for (const [x, y, z, r] of [[0, 0, 0, 60], [62, -8, 10, 44], [-66, -10, -8, 48], [22, 26, -14, 40], [-30, 20, 12, 38], [112, -18, 0, 26]]) {
    m.add(ball(r, 2), { at: [x, y, z], scale: [1.25, 0.62, 1], accent: 1, glow: 0.12 });
  }
  return m.build();
}

// ── Title letters ── strokes on a 4x6 grid, each one a chamfered bar
const STROKES = {
  R: [[0, 0, 0, 6], [0, 6, 3, 6], [3, 6, 4, 5], [4, 5, 4, 4], [4, 4, 3, 3], [3, 3, 0, 3], [2, 3, 4, 0]],
  E: [[0, 0, 0, 6], [0, 6, 4, 6], [0, 3, 3, 3], [0, 0, 4, 0]],
  S: [[4, 6, 1, 6], [1, 6, 0, 5], [0, 5, 0, 4], [0, 4, 1, 3], [1, 3, 3, 3], [3, 3, 4, 2], [4, 2, 4, 1], [4, 1, 3, 0], [3, 0, 0, 0]],
  C: [[4, 6, 1, 6], [1, 6, 0, 5], [0, 5, 0, 1], [0, 1, 1, 0], [1, 0, 4, 0]],
  A: [[0, 0, 0, 4], [0, 4, 2, 6], [2, 6, 4, 4], [4, 4, 4, 0], [0, 2, 4, 2]],
  M: [[0, 0, 0, 6], [0, 6, 2, 3], [2, 3, 4, 6], [4, 6, 4, 0]],
  B: [[0, 0, 0, 6], [0, 6, 3, 6], [3, 6, 4, 5], [4, 5, 3, 3], [3, 3, 0, 3], [3, 3, 4, 2], [4, 2, 4, 1], [4, 1, 3, 0], [3, 0, 0, 0]],
  L: [[0, 6, 0, 0], [0, 0, 4, 0]],
};
function letter(char) {
  const m = new Model(), t = 0.52;
  STROKES[char].forEach(([x1, y1, x2, y2], i) => {
    const h = Math.hypot(x2 - x1, y2 - y1) / 2 + t;
    m.add(plate([[-t, -h + 0.3], [-t + 0.3, -h], [t - 0.3, -h], [t, -h + 0.3], [t, h - 0.3], [t - 0.3, h], [-t + 0.3, h], [-t, h - 0.3]], 1.5 + (i % 3) * 0.02, 0.17), {
      at: [(x1 + x2) / 2 - 2, (y1 + y2) / 2 - 3, 0], rot: [0, 0, Math.atan2(-(x2 - x1), y2 - y1)], accent: 1, glow: 0.02,
    });
  });
  return m.build();
}

// ── Cockpit ── drawn in HUD units around the screen, hw and hh = half its visible size
export function cockpitGeometry(hw, hh) {
  const m = new Model(), d = 320 - hh; // d drops the dashboard to the bottom of tall screens
  const FRAME = '#2b3247', EDGE = '#4a5570', DEEP = '#151a29';
  const narrow = hw < 260, k = narrow ? 0.55 : 1;
  const px = hw * (narrow ? 0.94 : 0.8), bar = narrow ? 7 : 15;
  // Dashboard: a faceted hood with a raised center
  m.add(plate([[-hw - 60, -400], [-hw - 60, -206], [-px, -226], [-hw * 0.42, -258], [-hw * 0.3, -246], [hw * 0.3, -246], [hw * 0.42, -258], [px, -226], [hw + 60, -206], [hw + 60, -400]], 70, 9), { at: [0, d, 20], color: DEEP });
  m.add(plate([[-hw * 0.3, -250], [hw * 0.3, -250], [hw * 0.34, -300], [hw * 0.24, -330], [-hw * 0.24, -330], [-hw * 0.34, -300]], 26, 6), { at: [0, d, 60], color: FRAME });
  m.add(plate([[-px, -236], [-hw * 0.43, -266], [-hw * 0.4, -330], [-hw - 20, -330], [-hw - 20, -224]], 22, 6), { at: [0, d, 56], color: FRAME, mirror: true });
  m.add(box(hw * 0.56, 2.4, 6), { at: [0, -249 + d, 72], accent: 1, glow: 0.8 });
  // Canopy pillars and brow
  const pillar = (x1, y1, x2, y2, w, color, z) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    m.add(plate([[-w, -len / 2], [w, -len / 2], [w * 0.8, len / 2], [-w * 0.8, len / 2]], 26, w * 0.4), { at: [(x1 + x2) / 2, (y1 + y2) / 2, z], rot: [0, 0, Math.atan2(-(x2 - x1), y2 - y1)], color, mirror: true });
  };
  pillar(px, -240 + d, hw * (narrow ? 0.99 : 0.93), hh + 60, bar, FRAME, 30);
  pillar(px - bar * 0.9, -238 + d, hw * (narrow ? 0.99 : 0.93) - bar * 0.9, hh + 60, bar * 0.22, EDGE, 44);
  if (!narrow) m.add(plate([[-hw - 60, 400], [hw + 60, 400], [hw + 60, 306], [hw * 0.6, 318], [hw * 0.2, 328], [-hw * 0.2, 328], [-hw * 0.6, 318], [-hw - 60, 306]], 40, 6), { at: [0, -d, 26], color: FRAME });
  // Switches and lamps
  if (!narrow) {
    for (let i = 0; i < 5; i++) m.add(box(7, 4, 5), { at: [hw * 0.5 + i * 13, -262 + i * 4.4 + d, 72], color: EDGE, accent: i % 2, glow: i % 2 ? 0.5 : 0, mirror: true });
    for (let i = 0; i < 3; i++) m.add(cyl(3.4, 3.4, 5, 6).rotateX(Math.PI / 2), { at: [hw * 0.72 + i * 12, -272 + i * 3 + d, 74], color: '#8d99b5', mirror: true });
  }
  return m.build();
}
export function gunGeometry() { // one gun, reaching away from the viewer
  const m = new Model();
  m.add(cyl(9, 11, 150, 8).rotateX(Math.PI / 2), { at: [0, 0, -40], color: '#3a435c' });
  m.add(cyl(5, 5, 130, 8).rotateX(Math.PI / 2), { at: [0, 0, -160], color: '#8d99b5' });
  m.add(cyl(7.6, 7.6, 14, 8).rotateX(Math.PI / 2), { at: [0, 0, -222], color: '#232a3c' });
  m.add(cyl(11.6, 11.6, 5, 8).rotateX(Math.PI / 2), { at: [0, 0, -100], accent: 1, glow: 0.7 });
  m.add(box(9, 40, 80), { at: [0, -22, -10], color: '#2b3247' });
  return m.build();
}

// Craft are drafted from above, so lay them flat and bring them to world scale
const flat = (factory, scale = 1) => () => factory().rotateX(-Math.PI / 2).scale(scale, scale, scale);

// name: [factory, max instances on screen]
// Anything past the limit is invisible but still dangerous, so keep these well above what
// long runs reach (bots peaked at 451 small enemies). Unused slots cost only memory.
export const MODELS = {
  ship0: [flat(scout), 3], ship1: [flat(falcon), 3], ship2: [flat(fortress), 3], ship3: [flat(striker), 3], ship4: [flat(phantom), 3],
  small: [flat(small, 1.55), 1200], medium: [flat(medium, 1.55), 120], big: [flat(big, 1.6), 80], shielded: [flat(shielded, 1.75), 80],
  kamikaze: [flat(kamikaze, 1.7), 200], spawner: [flat(spawner, 1.8), 60], mine: [mineScaled, 240], fuelRock: [flat(fuelRock, 1.6), 40], sawblade: [() => sawblade().scale(3.1, 3.1, 3.1), 40],
  capsule: [() => capsule().scale(1.5, 1.5, 1.5), 120], canister: [() => canister().scale(1.7, 1.7, 1.7), 80], star: [() => star().scale(1.7, 1.7, 1.7), 32],
  boss1: [flat(() => boss(1), 2.05), 1], boss2: [flat(() => boss(2), 2), 1], boss3: [flat(() => boss(3), 1.95), 1],
  bossCore: [flat(bossCore), 1], bossShutter: [flat(bossShutter), 6],
  bolt: [flat(bolt), 900], orb: [flat(orb), 700], rocket: [flat(rocket, 1.4), 40],
  shard: [shard, 700], chunk: [chunk, 700], spark: [spark, 700], puff: [puff, 900], drone: [flat(drone, 1.2), 2],
  asteroid: [asteroid, 16], satellite: [satellite, 12], wreckage: [wreckage, 12],
  pine: [pine, 500], deadTree: [deadTree, 500], crystal: [crystal, 500], boulder: [boulder, 500], spire: [spire, 160], tower: [tower, 60],
  gap: [gap, 1], slab: [slab, 12], arch: [arch, 5], gate: [gate, 5], cloud: [cloud, 24],
};
function mineScaled() { return mine().scale(1.7, 1.7, 1.7); }
for (const char in STROKES) MODELS[`letter${char}`] = [() => letter(char), 4];
