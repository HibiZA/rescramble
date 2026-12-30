// ═══════════════════════════════════════════════════════
// MODELS - every ship and object is sculpted in code: lofted
// hulls, airfoil wings, turned engine parts, eroded rock. No
// asset files. Craft are drafted from above (+y is the nose of
// player ships, -y the nose of enemies, +z is up) and laid flat
// when built: -z is down the canyon, +y is up. Scenery is
// drafted upright.
//
// Vertex data: color = base paint, aMask = takes the instance
// accent color, glow strength. aSurface = metalness, roughness,
// kind of detail (see instances.js), baked shade.
// ═══════════════════════════════════════════════════════

import * as THREE from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

// Materials: spread into a part's options
const HULL = { color: '#d3d8df', metal: 0.5, rough: 0.34 };
const PANEL = { color: '#5b6472', metal: 0.7, rough: 0.4 };
const DARK = { color: '#20242c', metal: 0.8, rough: 0.5 };
const STEEL = { color: '#8b919b', metal: 1, rough: 0.24, kind: 3 };
const GLASS = { color: '#0a1420', metal: 0.95, rough: 0.06, kind: 3 };
const EHULL = { color: '#717889', metal: 0.6, rough: 0.38 };
const EPANEL = { color: '#434a5e', metal: 0.65, rough: 0.42 };
const EDARK = { color: '#16181f', metal: 0.8, rough: 0.5 };
const NEON = { accent: 1, glow: 1.3, metal: 0, rough: 0.4, kind: 3 };
const PAINT = { accent: 0.92, glow: 0.03, metal: 0.55, rough: 0.34 };
const ROCK = { accent: 1, metal: 0, rough: 0.92, kind: 1 };
const CLIFF = { ...ROCK, kind: 1.4 }; // the same rock seen from further off: larger pattern

// How finely curves are cut. Lowered while building the versions used in the distance.
let fineness = 1;
const cut = (n, min = 5) => Math.max(min, Math.round(n * fineness));
const simpler = (factory, amount) => () => { fineness = amount; try { return factory(); } finally { fineness = 1; } };

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 28) => new THREE.CylinderGeometry(rt, rb, h, cut(seg));
const disc = (r, h, seg = 36) => cyl(r, r, h, seg).rotateX(Math.PI / 2); // faces the camera
const ball = (r, detail = 6) => new THREE.IcosahedronGeometry(r, cut(detail, 1));
const ring = (r, tube, seg = 56, arc = Math.PI * 2) => new THREE.TorusGeometry(r, tube, cut(14), cut(seg, 12), arc);
const cone = (r, h, seg = 20) => new THREE.ConeGeometry(r, h, seg);
// Spun around y. A profile may be listed in either direction: its area tells which side is out.
const turned = (profile, seg = 32) => {
  const outline = [...profile, [0, profile.at(-1)[1]], [0, profile[0][1]]];
  const area = outline.reduce((sum, [r, y], i) => { const [r2, y2] = outline[(i + 1) % outline.length]; return sum + r * y2 - r2 * y; }, 0);
  return new THREE.LatheGeometry((area < 0 ? [...profile].reverse() : profile).map(([r, y]) => new THREE.Vector2(r, y)), cut(seg, 6));
};

// Beveled plate from an outline
function plate(points, depth, bevel = 0.9) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, depth - bevel * 2), steps: 1,
    bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: cut(4, 1),
  });
  return g.translate(0, 0, -depth / 2 + bevel);
}

// Surface through a list of closed rings of points, capped by its own ends
function skin(rings) {
  const seg = rings[0].length, pos = [], index = [];
  for (const r of rings) for (const p of r) pos.push(...p);
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * seg + j, b = i * seg + (j + 1) % seg;
      index.push(a, b, a + seg, b, b + seg, a + seg);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  // Whichever way the rings were listed, faces must point outward
  const c = new THREE.Box3().setFromBufferAttribute(g.attributes.position).getCenter(new THREE.Vector3());
  let out = 0;
  const [p, q, r] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < index.length; i += 3) {
    p.fromArray(pos, index[i] * 3); q.fromArray(pos, index[i + 1] * 3); r.fromArray(pos, index[i + 2] * 3);
    const n = q.clone().sub(p).cross(r.clone().sub(p));
    out += n.dot(p.sub(c));
  }
  if (out < 0) for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]];
  return g;
}
const spline = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
function between(list, sub, make) { // smooth in-between steps through a list of number rows
  const out = [];
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[Math.max(0, i - 1)], b = list[i], c = list[i + 1], d = list[Math.min(list.length - 1, i + 2)];
    for (let s = 0; s < sub; s++) out.push(make(b.map((_, k) => spline(a[k], b[k], c[k], d[k], s / sub))));
  }
  out.push(make(list[list.length - 1]));
  return out;
}

// Streamlined body along y. Rows: [y, half width, half height, z, squareness (2 round, 5 boxy), belly]
function loft(rows, { seg = 36, sub = 7 } = {}) {
  seg = cut(seg, 8) + cut(seg, 8) % 2; sub = cut(sub, 1);
  const full = rows.map(([y, w, h, z = 0, n = 2.3, belly = 0.8]) => [y, w, h, z, n, belly]);
  return skin(between(full, sub, ([y, w, h, z, n, belly]) => Array.from({ length: seg }, (_, j) => {
    const a = j / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 2 / Math.max(1.6, n);
    return [Math.sign(c) * Math.pow(Math.abs(c), e) * Math.max(0.02, w), y, z + Math.sign(s) * Math.pow(Math.abs(s), e) * Math.max(0.02, h) * (s < 0 ? belly : 1)];
  })));
}

// Wing with a real airfoil section. Rows from root to tip: [x, leading edge y, z, chord, thickness].
// dir 1: leading edge toward +y (player), -1: toward -y (enemies)
const FOIL = [[1, 0], [0.86, 0.3], [0.68, 0.68], [0.48, 0.96], [0.3, 1], [0.16, 0.84], [0.06, 0.56], [0, 0.0], [0.05, -0.4], [0.18, -0.6], [0.42, -0.62], [0.7, -0.36], [0.88, -0.14]];
function wing(rows, dir = 1, sub = 6) {
  sub = cut(sub, 1);
  const last = rows[rows.length - 1];
  const capped = [...rows, [last[0] + 0.5, last[1] - dir * last[3] * 0.12, last[2], last[3] * 0.72, last[4] * 0.35]];
  return skin(between(capped, sub, ([x, le, z, chord, t]) => FOIL.map(([u, v]) => [x, le - dir * u * chord, z + v * t * 0.5])));
}

// 3D noise for eroded shapes
const hash3 = (x, y, z) => { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); };
function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), f = (t) => t * t * (3 - 2 * t);
  const fx = f(x - ix), fy = f(y - iy), fz = f(z - iz), m = (a, b, t) => a + (b - a) * t;
  const p = (i, j, k) => hash3(ix + i, iy + j, iz + k);
  return m(m(m(p(0, 0, 0), p(1, 0, 0), fx), m(p(0, 1, 0), p(1, 1, 0), fx), fy), m(m(p(0, 0, 1), p(1, 0, 1), fx), m(p(0, 1, 1), p(1, 1, 1), fx), fy), fz);
}
const fbm3 = (x, y, z) => noise3(x, y, z) * 0.55 + noise3(x * 2.1, y * 2.1, z * 2.1) * 0.29 + noise3(x * 4.4, y * 4.4, z * 4.4) * 0.16;

// Push every point of a shape in or out along its direction from an axis or center
function erode(g, amount, scale, from, seed = 0) {
  const p = g.attributes.position, v = new THREE.Vector3(), o = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    from(v, o);
    const n = fbm3(v.x * scale + seed, v.y * scale + seed * 1.7, v.z * scale + seed * 2.3) - 0.5;
    const ledge = Math.abs(noise3(v.x * scale * 0.7 + seed, v.y * scale * 2.6, v.z * scale * 0.7) * 2 - 1) - 0.5;
    v.addScaledVector(o.normalize(), (n * 1.5 + ledge * 0.35) * amount);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
// Boulder: a ball cut by a few flat breaks, then weathered
function rockGeometry(radius, seed, squash = 0.8, detail = 9) {
  const g = new THREE.IcosahedronGeometry(radius, detail), p = g.attributes.position, v = new THREE.Vector3();
  const cuts = Array.from({ length: 9 }, (_, i) => {
    const a = hash3(seed, i, 1) * 6.283, z = hash3(seed, i, 2) * 2 - 1, r = Math.sqrt(1 - z * z);
    return [new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z), radius * (0.68 + hash3(seed, i, 3) * 0.26)];
  });
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const [n, d] of cuts) { const over = v.dot(n) - d; if (over > 0) v.addScaledVector(n, -over * 0.92); }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  erode(g, radius * 0.2, 2.3 / radius, (q, o) => o.copy(q), seed);
  return g.scale(1, 1, squash);
}

class Model {
  constructor() { this.parts = []; }

  // o: at, rot, scale, color, accent (0-1), glow, metal, rough, kind, shade (number or (x, y, z) => number),
  // crease (angle that stays a hard edge), mirror (also add the x-flipped copy)
  add(geometry, o = {}) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...(o.at || [0, 0, 0])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rot || [0, 0, 0]))),
      new THREE.Vector3(...(o.scale || [1, 1, 1])),
    );
    const base = new THREE.BufferGeometry();
    base.setAttribute('position', (geometry.index ? geometry.toNonIndexed() : geometry).attributes.position.clone());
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

  push(g, { color = '#ffffff', accent = 0, glow = 0, metal = 0, rough = 0.6, kind = 0, shade = 1, crease = 0.62 }) {
    const n = g.attributes.position.count, c = new THREE.Color(color), p = g.attributes.position;
    const colors = new Float32Array(n * 3), mask = new Float32Array(n * 2), surface = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      colors.set([c.r, c.g, c.b], i * 3);
      mask.set([accent, glow], i * 2);
      surface.set([metal, rough, kind, typeof shade === 'function' ? shade(p.getX(i), p.getY(i), p.getZ(i)) : shade], i * 4);
    }
    g.computeVertexNormals();
    const out = toCreasedNormals(g, crease);
    out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    out.setAttribute('aMask', new THREE.BufferAttribute(mask, 2));
    out.setAttribute('aSurface', new THREE.BufferAttribute(surface, 4));
    this.parts.push(out);
  }

  build() { return mergeVertices(mergeGeometries(this.parts), 1e-3); }
}

// Small machinery scattered over an area: boxes, vents and pipes. seed keeps it the same every time.
function greeble(m, seed, count, [x1, x2, y1, y2], z, material, size = 1, mirror = true) {
  if (fineness < 0.5) return; // too small to see from afar
  for (let i = 0; i < count; i++) {
    const r = (k) => hash3(seed, i, k), x = x1 + (x2 - x1) * r(1), y = y1 + (y2 - y1) * r(2), zz = typeof z === 'function' ? z(x, y) : z;
    const o = { at: [x, y, zz], ...material, shade: 0.75 + r(6) * 0.35, mirror };
    if (r(3) < 0.62) m.add(plate([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [a * (0.6 + r(4) * 1.3) * size, b * (0.6 + r(5) * 2) * size]), (0.7 + r(7)) * size, 0.16 * size), o);
    else m.add(cyl(0.3 * size, 0.3 * size, (2 + r(5) * 4) * size, 10), { ...o, rot: [0, 0, r(4) > 0.6 ? Math.PI / 2 : 0] });
  }
}

// ── Player ships ──
// Engine bell facing -y: outer petals, dark throat, glowing core
function engine(m, x, y, r, z = 0, dir = 1) {
  const o = { at: [x, y, z], mirror: x !== 0, rot: [0, 0, dir < 0 ? Math.PI : 0] };
  m.add(turned([[r * 0.9, 5], [r * 1.08, 3], [r * 1.12, 0.5], [r * 0.98, -2.4], [r * 0.86, -4.2], [r * 0.78, -4.2], [r * 0.82, -2], [r * 0.7, 0.4], [0.01, 0.8]], 36), { ...o, ...STEEL, color: '#6d727c', crease: 0.9 });
  for (let i = 0; i < 12 && fineness > 0.5; i++) {
    const a = i / 12 * Math.PI * 2;
    m.add(box(r * 0.16, 3.4, 0.24), { ...DARK, at: [x + Math.cos(a) * r * 0.98, y - dir * 2.6, z + Math.sin(a) * r * 0.98], rot: [0, -a + Math.PI / 2, 0], mirror: x !== 0 });
  }
  m.add(turned([[r * 0.7, -1.2], [r * 0.5, 0.1], [0.01, 0.4]], 28), { ...o, ...NEON, glow: 2.6 });
}
function canopy(m, rows, frame = PANEL) {
  m.add(loft(rows, { seg: 30, sub: 8 }), GLASS);
  const mid = rows[Math.floor(rows.length / 2)]; // one frame hoop
  m.add(ring(1, 0.09, 30, Math.PI), { ...frame, at: [0, mid[0], mid[3]], rot: [Math.PI / 2, 0, 0], scale: [mid[1] * 1.03, mid[2] * 1.03, 3] });
}

function scout() {
  const m = new Model();
  m.add(loft([[28, 0.1, 0.1, -0.7], [25, 0.9, 0.8, -0.6], [18, 2.5, 2, -0.3], [8, 4.3, 3.3, 0, 2.5], [-3, 5.6, 3.9, 0.2, 2.8], [-12, 5.5, 3.8, 0.2, 2.9], [-18, 4.5, 3.1, 0.1, 2.8], [-19.4, 3.4, 2.3, 0.1]]), HULL);
  canopy(m, [[17, 0.1, 0.1, 1.5], [13.5, 1.5, 1.6, 1.9], [8, 2.3, 2.7, 2.2], [2, 2.2, 2.6, 2.6], [-4, 1.2, 1.5, 3], [-9, 0.1, 0.1, 3.2]]);
  m.add(loft([[1, 0.2, 0.3, 3.4], [-4, 1.1, 1.3, 3.5, 3], [-12, 1.2, 1.2, 3.4, 3], [-18, 0.7, 0.6, 2.9]]), PANEL);
  // Intakes along the flanks
  m.add(loft([[6, 1.1, 1.7, -0.3, 4], [4, 1.8, 2.2, -0.3, 4], [-4, 2.2, 2.4, -0.2, 3.6], [-13, 1.8, 2, 0, 3], [-17, 0.8, 1, 0]]), { ...PANEL, at: [5.9, 0, 0], mirror: true });
  m.add(loft([[6.6, 0.9, 1.4, -0.3, 4], [5.6, 0.95, 1.5, -0.3, 4]]), { ...EDARK, at: [5.9, 0, 0], mirror: true });
  m.add(wing([[4.6, 5, -0.5, 18.5, 1.9], [10, 0.5, -0.8, 14, 1.45], [17, -5.5, -1.2, 9.4, 1], [23, -10, -1.5, 5.6, 0.7]]), { ...HULL, mirror: true });
  m.add(wing([[8, 1.9, -0.55, 3.6, 1.9], [15, -4, -0.95, 2.6, 1.5], [22, -9.2, -1.35, 1.9, 1.05]]), { ...PAINT, mirror: true });
  m.add(wing([[7, -9.6, -0.6, 3, 1.1], [16, -11.4, -1.1, 2.6, 0.8]]), { ...PANEL, mirror: true }); // flaps
  // Tip pods with fins and running lights
  m.add(loft([[-2, 0.1, 0.1], [-4.5, 0.9, 0.9], [-10, 1.2, 1.2], [-17, 0.9, 0.9], [-19, 0.2, 0.2]]), { ...PANEL, at: [23.4, 0, -1.5], mirror: true });
  m.add(wing([[0, -7, 0, 9.5, 0.9], [5.5, -11.5, 0, 5, 0.6]]), { ...HULL, at: [23.4, 0, -1.2], rot: [0, -1.35, 0], mirror: true });
  m.add(wing([[1.4, -8, 0, 1.5, 0.95], [5.3, -11.5, 0, 1, 0.75]]), { ...NEON, at: [23.4, 0, -1.2], rot: [0, -1.35, 0], mirror: true });
  m.add(turned([[0.01, 9], [0.5, 8.8], [0.55, 0], [0.9, -0.4], [0.9, -7], [0.01, -7.4]], 16), { ...STEEL, at: [12.4, 2, -1.9], mirror: true });
  m.add(wing([[9.5, -2.4, -0.45, 6.4, 1.5], [15, -6.6, -0.85, 4.4, 1.15], [20.4, -10.2, -1.2, 2.6, 0.85]]), { ...PAINT, glow: 0.12, mirror: true });
  m.add(loft([[0, 0.15, 0.2, 4.4], [-4, 0.5, 0.5, 4.7, 3], [-13, 0.5, 0.4, 4.4, 3], [-17, 0.2, 0.2, 3.6]]), { ...NEON });
  greeble(m, 3, 9, [1.6, 3.6, -15, -4], 3.2, PANEL, 0.5);
  engine(m, 4.6, -18.4, 2.9);
  return m.build();
}

function falcon() {
  const m = new Model();
  m.add(loft([[30, 0.1, 0.1, -0.5], [26, 0.8, 0.7, -0.4], [18, 2, 1.7, -0.2], [7, 3.4, 2.9, 0, 2.4], [-5, 4.7, 3.3, 0.1, 2.7], [-14, 4.6, 3, 0.1, 2.7], [-19, 3, 2, 0]]), HULL);
  canopy(m, [[20, 0.1, 0.1, 1.2], [16, 1.2, 1.4, 1.5], [10, 1.9, 2.3, 1.8], [3, 1.7, 2.1, 2.2], [-4, 0.1, 0.1, 2.6]]);
  // Forward-swept wings
  m.add(wing([[3.6, -1.5, -0.2, 15, 1.7], [10, 3.2, -0.3, 10.5, 1.25], [17, 8.8, -0.4, 7, 0.85], [24.5, 14.4, -0.5, 3.6, 0.5]]), { ...HULL, mirror: true });
  m.add(wing([[6, 0.2, -0.1, 2.6, 1.7], [15, 7.1, -0.25, 2, 1.25], [24, 14, -0.4, 1.3, 0.8]]), { ...NEON, glow: 0.9, mirror: true });
  m.add(wing([[7, -9, -0.3, 2.6, 0.9], [18, 2.8, -0.45, 1.8, 0.6]]), { ...PAINT, mirror: true });
  m.add(wing([[3, 13, 0.2, 4.4, 0.7], [9, 11, 0.6, 2.2, 0.4]]), { ...PAINT, mirror: true }); // canards
  m.add(wing([[0, -8, 0, 10, 1], [7, -14.5, 0, 5.5, 0.6]]), { ...HULL, at: [3.2, 0, 2], rot: [0, -1.05, 0], mirror: true });
  m.add(wing([[2, -9.6, 0, 1.8, 1.05], [6.8, -14.4, 0, 1.1, 0.75]]), { ...PAINT, at: [3.2, 0, 2], rot: [0, -1.05, 0], mirror: true });
  m.add(loft([[4, 1, 1.3, -0.6, 4], [1, 1.9, 2.1, -0.6, 4], [-8, 2.7, 2.7, -0.2, 2.6], [-14, 2.9, 2.9, 0, 2.2]]), { ...PANEL, at: [5.6, 0, 0], mirror: true });
  greeble(m, 5, 8, [1, 3, -14, -5], 2.9, PANEL, 0.5);
  engine(m, 5.6, -16.5, 3.2);
  return m.build();
}

function fortress() {
  const m = new Model();
  m.add(loft([[21, 3, 1.4, 0, 4], [18, 6.6, 3.4, 0, 4], [8, 11.5, 5, 0, 4.4], [-6, 13.4, 5.6, 0, 4.4], [-15, 11, 5, 0, 4], [-19, 8, 3.8, 0, 4]]), HULL);
  m.add(loft([[15, 2, 0.6, 5, 4], [12, 4.4, 2, 5, 4], [2, 6.4, 3, 5.4, 4], [-9, 6, 2.8, 5.4, 4], [-14, 3, 1, 5, 4]]), PANEL);
  canopy(m, [[13.6, 0.1, 0.1, 6.6], [11, 1.9, 1.5, 6.9], [6, 2.8, 2.3, 7.4], [1, 2.4, 1.9, 7.9], [-2.6, 0.1, 0.1, 8.1]]);
  // Side sponsons with heavy guns
  m.add(loft([[14, 1.4, 1.4, 0, 4], [11, 3.6, 4, 0, 4], [-4, 4.4, 4.8, 0, 4], [-15, 3.4, 3.6, 0, 4], [-17, 2, 2, 0, 4]]), { ...HULL, at: [18.4, 0, -0.4], mirror: true });
  m.add(plate([[-1.2, -12], [1.2, -12], [1.2, 8], [-1.2, 8]], 1.2, 0.3), { ...NEON, at: [18.4, 0, 4.3], mirror: true });
  m.add(turned([[0.01, 14], [1.2, 14], [1.5, 13.4], [1.5, 11.6], [1.1, 11], [1.1, 3], [1.9, 2], [2.1, -4], [0.01, -4.4]], 24), { ...STEEL, at: [18.4, 11.5, -0.3], mirror: true });
  m.add(plate([[-4, 9], [4, 9], [6, 0], [4, -7], [-4, -7], [-6, 0]], 1, 0.3), { ...PAINT, at: [9.6, -5, 5.4], rot: [0, 0.2, 0], mirror: true });
  greeble(m, 7, 26, [7, 14, -14, 9], (x) => 5.2 - Math.max(0, x - 11) * 0.5, PANEL, 0.8);
  greeble(m, 8, 10, [16, 21, -13, 9], 4.5, EPANEL, 0.6);
  engine(m, 6.6, -19.5, 3.8);
  return m.build();
}

function striker() {
  const m = new Model();
  m.add(loft([[14, 0.3, 0.3], [10, 2.8, 2.4], [2, 5.4, 4, 0, 2.7], [-8, 6.2, 4.2, 0, 2.8], [-16, 4.4, 3, 0, 2.6], [-18, 2.6, 1.8]]), HULL);
  canopy(m, [[8.6, 0.1, 0.1, 2.4], [5.6, 1.7, 1.6, 2.6], [0, 2.4, 2.4, 3], [-5, 1.6, 1.7, 3.4], [-9.4, 0.1, 0.1, 3.6]]);
  // Twin prongs reaching forward
  m.add(loft([[27, 0.2, 0.3], [23, 1, 1.4, 0, 3], [10, 2, 2.4, 0, 3], [-4, 3, 3, 0, 3], [-13, 2.8, 2.7, 0, 2.5]]), { ...HULL, at: [10.8, 0, 0], mirror: true });
  m.add(loft([[25, 0.2, 0.2, 1.1], [20, 0.5, 0.5, 1.5], [6, 0.7, 0.6, 2.4], [-2, 0.3, 0.3, 2.8]]), { ...NEON, at: [10.8, 0, 0], mirror: true });
  m.add(wing([[5, 4, 0, 13, 2.2], [10, 1, 0, 11, 2]]), { ...PANEL, mirror: true });
  m.add(wing([[12.5, 1.5, -0.2, 12, 1.5], [19, -6, -1, 7.4, 1], [25, -12.5, -1.8, 4, 0.6]]), { ...HULL, mirror: true });
  m.add(wing([[14, -0.6, -0.1, 3, 1.55], [24.5, -12.2, -1.6, 1.6, 0.8]]), { ...PAINT, mirror: true });
  m.add(wing([[0, -7, 0, 8, 0.9], [6, -13, 0, 4.4, 0.5]]), { ...PAINT, at: [10.8, 0, 2.4], rot: [0, -1.4, 0], mirror: true });
  m.add(turned([[0.01, 2.4], [1.6, 1.9], [2.1, 0], [1.6, -1.6], [0.01, -2]], 28), { ...NEON, at: [0, 13, 0] });
  greeble(m, 11, 9, [1.2, 3.6, -15, -9], 3.3, PANEL, 0.5);
  engine(m, 9.8, -14.5, 3);
  return m.build();
}

function phantom() {
  const m = new Model();
  const SKIN = { ...HULL, color: '#5d5878', rough: 0.28 };
  // Crescent manta: one long wing from tip to tip
  m.add(wing([[0, 19, 0, 32, 7.6], [6, 16, 0, 25, 6], [12, 10.5, -0.3, 18, 3.6], [18, 2.6, -1, 13.4, 1.9], [23, -7.4, -2, 9.4, 0.9], [25.6, -16, -2.8, 4, 0.4]], 1, 9), { ...SKIN, mirror: true });
  m.add(wing([[2, 18.4, 0.2, 2, 5.2], [10, 12.6, 0, 1.6, 3.1], [18, 3, -0.8, 1.3, 1.7], [25, -15, -2.6, 0.7, 0.6]], 1, 9), { ...NEON, mirror: true });
  m.add(loft([[15, 0.2, 0.2, 2.4], [10, 3.4, 1.8, 2.7], [2, 5.4, 2.8, 2.8], [-7, 3.6, 2, 2.2], [-12, 0.6, 0.6, 1.2]]), { ...PANEL, color: '#38344f' });
  m.add(ring(4.6, 0.7, 48), { ...NEON, glow: 1.8, at: [0, 2.6, 5.1] });
  m.add(ball(3.8), { ...GLASS, at: [0, 2.6, 4.6], scale: [1, 1, 0.55] });
  for (const [x, y] of [[8, -4], [11, -5], [14, -6.4]]) m.add(wing([[0, y, 0.6, 5.4, 0.5], [1.4, y - 0.4, 0.6, 5, 0.3]]), { ...EDARK, at: [x, 0, 1.4 - x * 0.12], mirror: true });
  engine(m, 5, -9.5, 2.6, 0.2);
  return m.build();
}

// ── Enemies ── noses point -y
function eye(m, x, y, z, w, l, h) { // lens in a dark socket
  m.add(ball(1), { ...EDARK, at: [x, y, z - h * 0.25], scale: [w * 1.35, l * 1.3, h], mirror: x !== 0 });
  m.add(ball(1), { ...NEON, glow: 1.7, at: [x, y, z], scale: [w, l, h], mirror: x !== 0 });
}
function barrel(m, x, y, z, r, l) {
  m.add(turned([[0.01, -l], [r * 0.6, -l], [r, -l + 0.3], [r, -l + 2], [r * 0.72, -l + 2.4], [r * 0.72, -1], [r * 1.25, 0], [r * 1.25, 3], [0.01, 3.2]], 20), { ...STEEL, color: '#5a5f69', at: [x, y, z], mirror: x !== 0 });
}

function small() {
  const m = new Model();
  m.add(loft([[-16, 0.2, 0.2, -0.4], [-13, 1.8, 1.5, -0.3], [-5, 4, 3.4, 0, 2.5], [4, 4.6, 3.6, 0, 2.7], [9, 3.4, 2.8, 0], [10.6, 2, 1.8, 0]]), EHULL);
  m.add(wing([[3.4, -5.4, 0, 12, 2], [8, -1, 0.5, 11, 1.4], [13, 4.5, 1.2, 8, 0.9], [17, 10.5, 2, 4, 0.5]], -1), { ...PAINT, mirror: true });
  m.add(wing([[4, -5.6, 0.1, 2, 2.1], [11, 1.2, 0.8, 1.6, 1.3], [16.6, 9.8, 1.8, 1, 0.7]], -1), { ...NEON, glow: 0.8, mirror: true });
  m.add(wing([[0, 1, 0, 8, 1], [7, 6.4, 0, 4, 0.5]], -1), { ...PAINT, at: [2.6, 0, 2.6], rot: [0, -1.05, 0], mirror: true });
  eye(m, 0, -5.6, 2.4, 2, 4.2, 1.9);
  barrel(m, 5.4, -4, -0.8, 0.8, 7);
  greeble(m, 21, 8, [0.8, 2.8, 1, 8], 3.2, EPANEL, 0.45);
  engine(m, 0, 11, 2.5, 0, -1);
  return m.build();
}

function medium() {
  const m = new Model();
  m.add(turned([[0.01, -5], [7, -4.8], [11.4, -3], [13.6, 0], [12.4, 2.4], [9.4, 4.4], [8.8, 5], [0.01, 5.2]], 56).rotateX(Math.PI / 2), EHULL);
  m.add(turned([[8.8, 4.6], [9.4, 5.6], [8.6, 6.4], [6.6, 6.2], [6.2, 5]], 56).rotateX(Math.PI / 2), { ...STEEL });
  m.add(turned([[5.9, 5], [5, 7.4], [2.8, 9], [0.01, 9.5]], 44).rotateX(Math.PI / 2), { ...NEON, glow: 0.9 });
  m.add(ring(11.6, 0.6, 72), { ...PAINT, glow: 0.5, at: [0, 0, 3.1] });
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; m.add(box(1.5, 2.4, 1.2), { ...EPANEL, at: [Math.cos(a) * 13, Math.sin(a) * 13, 0], rot: [0, 0, a - Math.PI / 2] }); }
  // Claw arms
  m.add(loft([[-6, 0.8, 1], [-3, 2, 2.2, 0, 3], [4, 2.4, 2.4, 0, 3], [7, 1.2, 1.2]]), { ...EPANEL, at: [14, 0, 0], rot: [0, 0, -1.2], mirror: true });
  m.add(wing([[17, 7, 0, -9, 3.4], [21, 7.4, 0, -13, 3], [25, 2, -0.4, -12, 1.8], [26.4, -4, -0.8, -7, 0.8]], 1), { ...EHULL, mirror: true });
  m.add(wing([[18, 8, 0.7, -2, 3], [22.6, 7.2, 0.6, -2, 2.6], [26.2, 0, 0, -1.4, 1.2]], 1), { ...NEON, glow: 0.8, mirror: true });
  m.add(wing([[0, 0, 0, 7, 1], [9, 6, 0, 3.4, 0.5]], -1), { ...PAINT, at: [5, 3, 4], rot: [0, -1.2, 0], mirror: true });
  barrel(m, 0, -12, 0.6, 1.8, 8);
  barrel(m, 20.6, -8, -1.4, 0.9, 6);
  greeble(m, 23, 14, [1, 9, -9, 9], (x, y) => (Math.hypot(x, y) < 9 ? -4.8 : 3.4), EPANEL, 0.6);
  return m.build();
}

function big() {
  const m = new Model();
  m.add(loft([[-23, 2, 1.6, 0, 3], [-19, 7, 4.6, 0, 3], [-8, 15, 7, 0, 3.2], [6, 20, 7.6, 0, 3.4], [16, 17, 6.6, 0, 3.4], [21, 11, 4.4, 0, 3.4]]), EHULL);
  m.add(loft([[-13, 1.4, 1, 6, 3], [-8, 5, 2.6, 6, 3], [4, 9, 3.6, 6.6, 3], [14, 7, 2.8, 6.4, 3], [18, 3, 1, 5.6, 3]]), EPANEL);
  m.add(loft([[-10, 3, 2, -7, 3], [0, 7, 3.4, -7.4, 3], [12, 5, 2.4, -7, 3]]), EPANEL);
  m.add(wing([[17, 12, 0, -20, 6.4], [24, 11, -0.4, -21, 5], [31, 7, -1, -20, 3.2], [36, 0, -1.6, -13, 1.4]], 1), { ...PAINT, mirror: true });
  m.add(wing([[22, 11.6, 0.4, -2.4, 5.4], [31, 7.4, -0.6, -2, 3.6], [36, 0.6, -1.4, -1.4, 1.6]], 1), { ...NEON, glow: 0.8, mirror: true });
  m.add(wing([[0, 2, 0, 13, 1.6], [13, 11, 0, 6, 0.8]], -1), { ...PAINT, at: [10, 2, 6.6], rot: [0, -1.2, 0], mirror: true });
  m.add(loft([[-13, 1, 1, 0, 3], [-9, 3.4, 3.2, 0, 3], [6, 4, 3.8, 0, 3], [13, 2.4, 2.4, 0, 3]]), { ...EHULL, at: [28, 0, -5], mirror: true });
  for (const y of [8, 4, 0]) m.add(plate([[-5 + (8 - y) * 0.16, -0.7], [5 - (8 - y) * 0.16, -0.7], [5 - (8 - y) * 0.16, 0.7], [-5 + (8 - y) * 0.16, 0.7]], 1.2, 0.3), { ...NEON, at: [0, y, 10.2] });
  eye(m, 0, -9, 8, 2.8, 3.4, 2.2);
  barrel(m, 12, -15, 0.6, 1.9, 11); barrel(m, 0, -20, -1, 2.4, 9); barrel(m, 28, -12, -5, 1.4, 8);
  greeble(m, 25, 34, [2, 15, -6, 15], (x) => 7.4 + Math.max(0, 9 - x) * 0.28, EPANEL, 0.8);
  engine(m, 7, 21, 3.4, 0, -1);
  return m.build();
}

function shielded() {
  const m = new Model();
  m.add(turned([[0.01, -5.6], [8, -5.2], [11.6, -2.6], [12.4, 0.6], [10.4, 4], [6.6, 5.6], [0.01, 5.8]], 48).rotateX(Math.PI / 2), EHULL);
  m.add(turned([[6.4, 5], [6.2, 6.8], [4.4, 8], [0.01, 8.4]], 40).rotateX(Math.PI / 2), { ...PAINT, glow: 0.7 });
  m.add(ring(7.2, 0.8, 48), { ...STEEL, at: [0, 0, 5.6] });
  // Curved front armour in three plates
  for (const [r, z, w] of [[17, 0, 4.6], [19.4, -2.6, 3], [14.6, 2.8, 3]]) m.add(ring(r, w * 0.5, 60, 2.2), { ...EPANEL, color: '#46557a', at: [0, 5, z], rot: [0, 0, Math.PI * 1.5 - 1.1], scale: [1.18, 0.86, 0.8] });
  m.add(ring(18.4, 0.55, 60, 2.1), { ...NEON, at: [0, 5, 2.1], rot: [0, 0, Math.PI * 1.5 - 1.05], scale: [1.18, 0.86, 1] });
  m.add(loft([[-6, 1, 1.2], [0, 2, 2.2, 0, 3], [7, 2.2, 2.2, 0, 3], [11, 1, 1]]), { ...EHULL, at: [9.5, 8, 0], rot: [0, 0, -0.45], mirror: true });
  greeble(m, 27, 12, [2, 9, 2, 10], (x, y) => (Math.hypot(x, y) < 8.4 ? 5 : 3.2), EPANEL, 0.6);
  engine(m, 11.8, 18, 2.2, 0, -1);
  return m.build();
}

function kamikaze() {
  const m = new Model();
  m.add(turned([[0.01, -15], [1, -12.4], [2.4, -8], [4.2, -1], [4.6, 3], [3.8, 6], [2.8, 7.4], [0.01, 7.6]], 40), EHULL);
  m.add(turned([[0.01, -15.6], [1.1, -12.6], [2.1, -9.4], [1.9, -9]], 32), { ...NEON, glow: 1.8 });
  for (const y of [-4, 1, 4.4]) m.add(turned([[3.6 + (y + 4) * 0.12, y - 0.4], [4.6 + (y + 4) * 0.06, y], [3.6 + (y + 4) * 0.12, y + 0.6]], 40), STEEL);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    m.add(wing([[3, -4.6, 0, 11, 1.4], [8, 0.4, 0, 9, 0.9], [12, 7, 0, 5, 0.5]], -1), { ...PAINT, glow: 0.12, rot: [0, a, 0] });
    m.add(turned([[0.01, -3], [0.7, -2.6], [0.8, 4], [0.01, 4.2]], 14), { ...EDARK, at: [Math.cos(a) * 12, 7, -Math.sin(a) * 12] });
  }
  engine(m, 0, 8, 3, 0, -1);
  return m.build();
}

function spawner() {
  const m = new Model();
  m.add(ring(20, 4, 90), EHULL);
  m.add(ring(20, 4.5, 90), { ...EPANEL, scale: [1, 1, 0.42] });
  m.add(ring(15.6, 0.9, 90), { ...NEON, glow: 1.6, at: [0, 0, 1.6] });
  for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2; m.add(box(1.2, 2.4, 1.4), { ...STEEL, color: '#4c5160', at: [Math.cos(a) * 21.6, Math.sin(a) * 21.6, 3.2], rot: [0, 0, a - Math.PI / 2] }); }
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2, at = (r, z) => [Math.cos(a) * r, Math.sin(a) * r, z], rot = [0, 0, a - Math.PI / 2];
    m.add(loft([[-4, 2.4, 2.8, 0, 4], [0, 4, 4.4, 0, 4], [7, 3, 3.4, 0, 3.4], [12, 0.8, 1, 0, 3]]), { ...EHULL, at: at(19.5, 0), rot });
    m.add(plate([[-0.9, -3.6], [0.9, -3.6], [0.7, 3.6], [-0.7, 3.6]], 1.2, 0.3), { ...NEON, glow: 0.9, at: at(23.5, 4), rot });
  }
  return m.build();
}

function mine() {
  const m = new Model();
  m.add(ball(8, 9), EPANEL);
  for (const rot of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]]) {
    m.add(ring(8.05, 0.9, 64), { ...EHULL, rot });
    m.add(ring(8.3, 0.34, 64), { ...NEON, rot });
  }
  const dirs = [];
  for (const a of [-1, 1]) { dirs.push([a, 0, 0], [0, a, 0], [0, 0, a]); for (const b of [-1, 1]) for (const c of [-1, 1]) dirs.push([a * 0.577, b * 0.577, c * 0.577]); }
  for (const [x, y, z] of dirs) {
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, y, z)));
    const o = { at: [x * 7.6, y * 7.6, z * 7.6], rot: [e.x, e.y, e.z] };
    m.add(turned([[1.9, 0], [1.6, 1], [0.8, 1.4], [0.55, 4.6], [0.01, 5.6]], 18), { ...STEEL, ...o });
    m.add(turned([[1.25, 1], [1.3, 1.6], [0.7, 1.9]], 18), { ...NEON, ...o });
  }
  return m.build();
}

function fuelRock() {
  const m = new Model();
  m.add(rockGeometry(12.5, 4), { ...ROCK, accent: 0, color: '#7a705c', at: [-11, 1.5, -3], scale: [0.72, 1, 0.8] });
  m.add(rockGeometry(12.5, 9), { ...ROCK, accent: 0, color: '#82765e', at: [11, -1.5, -3], scale: [0.72, 1, 0.8] });
  m.add(turned([[0.01, -10.4], [3.6, -10.2], [5.4, -9], [5.4, 9], [3.6, 10.2], [1.4, 10.6], [1.4, 12], [0.01, 12.2]], 36), { ...STEEL, color: '#9aa07c', at: [0, 0, 3] });
  for (const y of [-6.4, 0, 6.4]) { m.add(turned([[5.3, -1.1], [6, -0.9], [6, 0.9], [5.3, 1.1]], 36), { ...NEON, at: [0, y, 3] }); for (const d of [-1.7, 1.7]) m.add(turned([[5.3, -0.4], [6.3, -0.3], [6.3, 0.3], [5.3, 0.4]], 36), { ...DARK, at: [0, y + d, 3] }); }
  return m.build();
}

function sawblade() {
  const m = new Model(), pts = [];
  for (let i = 0; i < 48; i++) {
    const a = i / 48 * Math.PI * 2, r = i % 3 === 0 ? 16.4 : i % 3 === 1 ? 12.6 : 12;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  m.add(plate(pts, 1.5, 0.45), { ...STEEL, color: '#a9a6a2', rough: 0.2 });
  m.add(turned([[9.6, -1], [9.6, 1], [8.6, 1.5], [8.2, 1.1], [8.2, -1.1], [8.6, -1.5], [9.6, -1]], 64).rotateX(Math.PI / 2), { ...NEON });
  m.add(turned([[0.01, -3], [3, -2.8], [4.4, -1.6], [4.4, 1.6], [3, 2.8], [0.01, 3]], 40).rotateX(Math.PI / 2), DARK);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; m.add(turned([[0.01, 1.3], [0.6, 1.2], [0.7, -1.2], [0.01, -1.3]], 14).rotateX(Math.PI / 2), { ...DARK, at: [Math.cos(a) * 6.3, Math.sin(a) * 6.3, 0] }); }
  return m.build();
}

// ── Pickups ──
function capsule() {
  const m = new Model();
  m.add(ring(12.4, 1.5, 80), { ...STEEL });
  m.add(ring(12.4, 0.55, 80), { ...NEON, glow: 1.6, at: [0, 0, 1.3] });
  m.add(ring(10.8, 0.3, 80), { ...NEON, glow: 1.2 });
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; m.add(plate([[-2, -1.3], [2, -1.3], [1.4, 1.5], [-1.4, 1.5]], 4, 0.5), { ...DARK, at: [Math.cos(a) * 13, Math.sin(a) * 13, 0], rot: [0, 0, a - Math.PI / 2] }); }
  m.add(disc(11, 0.6), { ...GLASS, accent: 0.1, glow: 0.35, at: [0, 0, -2.2] });
  return m.build();
}
function canister() {
  const m = new Model();
  m.add(turned([[0.01, -8.4], [4.4, -8.2], [6.4, -6.8], [6.4, 6.8], [4.4, 8.2], [2, 8.6], [2, 10.4], [1.2, 11], [0.01, 11]], 44), { ...STEEL, color: '#c2a566' });
  for (const y of [-4.6, 4.6]) { m.add(turned([[6.3, -1.3], [7, -1.1], [7, 1.1], [6.3, 1.3]], 44), { ...NEON, at: [0, y, 0] }); for (const d of [-2, 2]) m.add(turned([[6.3, -0.5], [7.4, -0.3], [7.4, 0.3], [6.3, 0.5]], 44), { ...DARK, at: [0, y + d, 0] }); }
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.4; m.add(cyl(0.5, 0.5, 15, 12), { ...DARK, at: [Math.cos(a) * 7.2, 0, Math.sin(a) * 7.2] }); }
  return m.build();
}
function star() {
  const m = new Model();
  const pts = (o, i) => Array.from({ length: 10 }, (_, k) => { const a = k / 10 * Math.PI * 2 + Math.PI / 2, r = k % 2 ? i : o; return [Math.cos(a) * r, Math.sin(a) * r]; });
  m.add(plate(pts(15, 6.8), 7, 2.6), { accent: 1, glow: 0.55, metal: 1, rough: 0.18, kind: 3, crease: 0.9 });
  m.add(plate(pts(8.4, 3.8), 9, 1.8), { color: '#fff6cc', glow: 1.5, kind: 3 });
  m.add(ring(17.5, 0.5, 80), { ...NEON, glow: 1.4 });
  return m.build();
}

// ── Boss: three tiers of the same dreadnought ──
function boss(tier) {
  const m = new Model(), s = [0, 1, 1.3, 1.6][tier];
  const L = (rows) => rows.map(([y, w, h, z = 0, n = 3, b = 0.8]) => [y * s, w * s, h * s, z * s, n, b]);
  const W = (rows) => rows.map(r => r.map(v => v * s));
  m.add(loft(L([[-24, 6, 3], [-19, 14, 7], [-6, 25, 9.4, 0, 3.4], [8, 29, 9.8, 0, 3.6], [19, 22, 8, 0, 3.6], [24, 14, 5, 0, 3.4]]), { seg: 56, sub: 9 }), EHULL);
  m.add(loft(L([[1, 8, 1.6, 8.4], [5, 14, 4, 9, 3.6], [14, 16, 5, 9.6, 3.8], [21, 11, 3.4, 9, 3.6], [24, 6, 1.4, 8]]), { seg: 48 }), EPANEL);
  m.add(loft(L([[-12, 5, 2, -8], [2, 14, 5, -9, 3.4], [16, 10, 4, -8.4, 3.4]])), EPANEL);
  m.add(wing(W([[24, 16, 0, -28, 11], [34, 19, -0.6, -30, 8.4], [45, 19.6, -1.6, -30, 6], [53, 11, -2.6, -26, 3.4], [57, -3, -3.4, -13, 1.4]]), 1, 9), { ...EPANEL, mirror: true });
  m.add(wing(W([[33, 15, 1.6, -5, 8], [43, 16.6, 0.8, -4.4, 5.6], [51, 11, -0.6, -3, 3.4]]), 1, 8), { ...PAINT, glow: 0.25, mirror: true });
  m.add(wing(W([[30, -11.6, 1, -1.6, 7.4], [44, -10.6, -0.4, -1.6, 5.4], [54, -13, -2.2, -1.2, 2.4]]), 1, 8), { ...NEON, mirror: true });
  for (const y of [18, 14, 10]) m.add(plate([[-8, -0.8], [8, -0.8], [8, 0.8], [-8, 0.8]].map(([x, v]) => [x * s, v * s]), 1.4 * s, 0.4 * s), { ...NEON, glow: 1.1, at: [0, y * s, 14.4 * s] });
  // Core housing: the core itself is drawn separately because it opens
  m.add(turned([[9.2, -2], [9.2, 1.4], [10.6, 2.8], [12.6, 2.6], [13.6, 0.6], [13.6, -2]].map(([r, y]) => [r * s, y * s]), 64).rotateX(Math.PI / 2), { ...STEEL, color: '#6e6680', at: [0, -7 * s, 8.6 * s] });
  m.add(disc(9.4 * s, 2 * s, 48), { ...EDARK, at: [0, -7 * s, 6.6 * s] });
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; m.add(turned([[0.01, 0.9], [0.6, 0.8], [0.7, -0.6]].map(([r, y]) => [r * s, y * s]), 12).rotateX(Math.PI / 2), { ...DARK, at: [Math.cos(a) * 12 * s, (-7 + Math.sin(a) * 12) * s, 11.4 * s] }); }
  barrel(m, 21 * s, -17 * s, 3 * s, 3 * s, 15 * s);
  m.add(turned([[2.6, -0.8], [3.5, -0.6], [3.5, 0.8], [2.6, 1]].map(([r, y]) => [r * s, y * s]), 32), { ...NEON, glow: 0.9, at: [21 * s, -22 * s, 3 * s], mirror: true });
  greeble(m, 31, 60, [5 * s, 24 * s, 0, 19 * s], (x, y) => (Math.abs(x) < 15 * s && y > 4 * s ? 13.6 : 9.2 - Math.max(0, Math.abs(x) / s - 20) * 0.5) * s, EPANEL, 1.1 * s);
  greeble(m, 32, 26, [28 * s, 48 * s, -4 * s, 12 * s], (x) => (3.6 - (x / s - 28) * 0.1) * s, EHULL, 0.9 * s);
  if (tier >= 2) {
    m.add(wing(W([[0, 10, 0, -14, 2.4], [16, 22, 0, -8, 1]]), 1), { ...PAINT, at: [34 * s, 4 * s, 3 * s], rot: [0, -1.1, 0], mirror: true });
    barrel(m, 38 * s, -12 * s, 1 * s, 2.3 * s, 13 * s);
    m.add(loft(L([[14, 1.6, 2], [20, 2.6, 3, 0, 4], [30, 1.8, 2, 0, 4], [33, 0.4, 0.5]])), { ...EPANEL, at: [9 * s, 0, 3 * s], mirror: true });
  }
  if (tier >= 3) {
    m.add(ring(37 * s, 1.7 * s, 90, Math.PI), { ...STEEL, color: '#6e6680', at: [0, 2 * s, -4 * s] });
    m.add(ring(37 * s, 0.6 * s, 90, Math.PI), { ...NEON, at: [0, 2 * s, -2.2 * s] });
    for (const x of [6, 14]) m.add(turned([[2.4, -7], [2.2, -2], [1, 3], [0.4, 8], [0.01, 9]].map(([r, y]) => [r * s, y * s]), 24), { ...EPANEL, at: [x * s, 28 * s, 5 * s], mirror: true });
  }
  for (const x of [8, 20]) engine(m, x * s, 24 * s, (x > 10 ? 3 : 4) * s, 0, -1);
  return m.build();
}
function bossCore() { return new Model().add(ball(7.6, 9), { ...NEON, glow: 1 }).add(ring(7.7, 0.35, 64), { ...STEEL }).add(ring(7.7, 0.35, 64), { ...STEEL, rot: [0, Math.PI / 2, 0] }).build(); }
function bossShutter() { return new Model().add(plate([[0, 0], [5.6, 9.6], [-5.6, 9.6]], 2.4, 0.7), EPANEL).add(plate([[0, 3], [3.2, 8.4], [-3.2, 8.4]], 3, 0.6), EHULL).build(); } // one of six petals

// Machine scrap: a big gear, its bent cover plate and a few loose bolts
function salvage() {
  const m = new Model(), COPPER = { color: '#d95a22', metal: 0.7, rough: 0.3, kind: 3, glow: 0.35 }, BOLT = { color: '#e4dcd2', metal: 0.6, rough: 0.35, kind: 3, glow: 0.25 };
  const teeth = [], n = 10; // one tooth is broken off
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, w = Math.PI / n, R = i === 3 ? 6.8 : 9.4;
    for (const [d, r] of [[-0.95, 6.6], [-0.55, R], [0.35, R], [0.75, 6.6]]) teeth.push([Math.cos(a + d * w) * r, Math.sin(a + d * w) * r]);
  }
  const shape = new THREE.Shape(teeth.map(([x, y]) => new THREE.Vector2(x, y)));
  shape.holes.push(new THREE.Path().absarc(0, 0, 3.4, 0, Math.PI * 2, true));
  m.add(new THREE.ExtrudeGeometry(shape, { depth: 2.2, bevelSize: 0.4, bevelThickness: 0.4, bevelSegments: 1, curveSegments: 7 }), { color: '#ff8c34', metal: 0.7, rough: 0.28, kind: 3, glow: 0.5, at: [-1.6, 1, -1.1] });
  const sheet = new THREE.BoxGeometry(17, 8, 1.2, 8, 3, 1), p = sheet.attributes.position; // torn edges, curled at one end
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), torn = Math.abs(x) > 8 || Math.abs(y) > 3.5 ? (hash3(Math.round(x * 2), Math.round(y * 2), 3) - 0.35) * 2.6 : 0;
    p.setXYZ(i, x - Math.sign(x) * torn, y - Math.sign(y) * torn * 0.7, p.getZ(i) + Math.pow(Math.max(0, x + 2), 1.5) * 0.3);
  }
  m.add(sheet, { ...COPPER, at: [2.4, -3.6, -2.6], rot: [0.25, -0.15, -0.5], crease: 0.5 });
  m.add(box(3, 12, 1.4), { color: '#4a3a34', metal: 0.8, rough: 0.4, kind: 3, at: [-5.4, -4.4, 2.2], rot: [0.1, 0.2, 0.7] });
  for (const [x, y, z, rx, ry] of [[7.2, 4.6, 1.6, 1.2, 0.4], [6, -5.4, 2.4, 1.5, 0.7], [-7.6, 6.2, -1, 0.7, 1.1]]) {
    m.add(cyl(1.9, 1.9, 1.3, 6), { ...BOLT, at: [x, y, z], rot: [rx, 0, ry] });
    m.add(cyl(0.8, 0.8, 5, 7), { ...BOLT, at: [x, y, z], rot: [rx, 0, ry] });
  }
  return m.build();
}

// ── Projectiles, debris ──
function bolt() {
  return new Model()
    .add(ball(1, 4), { scale: [1.35, 15, 1.35], ...NEON, glow: 2.4 })
    .add(ball(1, 3), { scale: [0.7, 11, 0.7], at: [0, 3, 0], color: '#ffffff', glow: 2.2, kind: 3 }).build();
}
function orb() {
  const m = new Model();
  m.add(ball(4.2, 5), { color: '#ffffff', glow: 1.3, kind: 3 });
  for (const rot of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]]) m.add(ring(6.2, 1, 32), { ...NEON, glow: 1.5, rot });
  return m.build();
}
function rocket() {
  const m = new Model();
  m.add(turned([[0.01, 13], [0.9, 11.6], [1.9, 8.6], [2.4, 5], [2.4, -5], [1.8, -6.4], [0.01, -6.6]], 28), HULL);
  m.add(turned([[0.01, 13.3], [1, 11.6], [2, 8.6], [1.9, 8.3]], 28), { ...NEON });
  for (const y of [3.6, -2.8]) m.add(turned([[2.35, -0.4], [2.7, -0.2], [2.7, 0.2], [2.35, 0.4]], 28), DARK);
  for (let i = 0; i < 4; i++) m.add(wing([[1.8, 0, 0, 6, 0.6], [5.6, -4, 0, 3.6, 0.3]]), { ...PANEL, rot: [0, i * Math.PI / 2 + 0.4, 0] });
  return m.build();
}
function shard() { return new Model().add(plate([[-2, -3], [1, -4], [2.6, 0], [1.4, 4], [-1.6, 2.6]], 0.8, 0.2), { ...EHULL, accent: 0.3, glow: 0.15 }).build(); }
function chunk() { return new Model().add(rockGeometry(3.4, 3, 0.7, 3), { ...EPANEL, accent: 0.4, glow: 0.04 }).build(); }
function spark() { return new Model().add(ball(1.1, 1), { ...NEON, glow: 3 }).build(); }
function drone() {
  const m = new Model();
  m.add(loft([[10, 0.2, 0.2], [6, 1.6, 1.4], [0, 2.6, 2], [-5, 1.8, 1.5], [-7, 0.8, 0.8]]), HULL);
  m.add(wing([[2, 2, 0, 6, 0.9], [9, -3.6, 0.4, 3, 0.4]]), { ...HULL, mirror: true });
  m.add(wing([[3, 1.4, 0.1, 1.2, 0.95], [8.8, -3.4, 0.4, 0.8, 0.5]]), { ...NEON, mirror: true });
  m.add(ball(1.4), { ...NEON, at: [0, 2.4, 1.4] });
  engine(m, 0, -7, 1.4);
  return m.build();
}
function asteroid() { return new Model().add(rockGeometry(17, 7, 0.85, 12), ROCK).build(); }
function satellite() {
  const m = new Model();
  m.add(cyl(5, 5, 13, 8), { color: '#c9a65a', metal: 1, rough: 0.32 });
  greeble(m, 41, 16, [-3, 3, -6, 6], 4.8, STEEL, 0.6, false);
  for (let i = 0; i < 4; i++) m.add(plate([[-3, -4.4], [3, -4.4], [3, 4.4], [-3, 4.4]], 0.5, 0.12), { color: '#142a55', metal: 0.7, rough: 0.16, at: [9.6 + i * 6.6, 0, 0], mirror: true });
  m.add(box(29, 0.7, 0.7), { ...STEEL, at: [18, 0, -0.5], mirror: true });
  m.add(turned([[0.01, 0], [2.4, 0.4], [4.6, 1.8], [5.6, 3.4], [5.3, 3.5], [4.3, 2.1], [2.2, 0.8], [0.01, 0.5]], 40), { ...HULL, at: [0, -7, 0], rot: [Math.PI, 0, 0] });
  m.add(ball(0.9), { color: '#ff5560', glow: 2, kind: 3, at: [0, 8, 0] });
  return m.build();
}
function wreckage() {
  const m = new Model();
  m.add(erode(loft([[-20, 3, 3], [-8, 9, 7, 0, 3], [6, 10, 7, 0, 3], [14, 7, 5, 0, 3]], { seg: 40, sub: 10 }), 4, 0.14, (v, o) => o.set(v.x, 0, v.z), 3), { ...EHULL, color: '#4a4744', rough: 0.7 });
  m.add(wing([[8, 6, 0, 16, 2.4], [20, -2, 3, 10, 1.4], [28, -6, 5, 6, 0.8]]), { ...EHULL, color: '#54504c', rough: 0.7 });
  for (let i = 0; i < 7; i++) m.add(cyl(0.5, 0.5, 12 + i * 1.6, 10), { ...DARK, at: [-6 + i * 2, 14 + (i % 3), (i % 2) * 3], rot: [0.3 * (i % 3 - 1), 0, 0.2 * (i - 3)] });
  return m.build();
}

// ── Scenery ── upright: +y is up. accent takes the biome's plant or rock color.
const TRUNK = { color: '#5a4334', kind: 1, rough: 0.95 };
// Conifer: whorls of drooping boughs, dark near the trunk
function pine() {
  const m = new Model();
  m.add(erode(cyl(0.4, 2.3, 48, 14), 0.5, 0.5, (v, o) => o.set(v.x, 0, v.z)), { ...TRUNK, at: [0, 20, 0] });
  const layers = 11;
  for (let l = 0; l < layers; l++) {
    const t = l / (layers - 1), R = 13.4 * Math.pow(1 - t, 0.85) + 1.3, y = 8 + t * 35, boughs = 9 - Math.floor(t * 4), spin = l * 2.4, seg = boughs * 6;
    const rings = [0, 0.3, 0.65, 1].map((r) => Array.from({ length: seg }, (_, j) => {
      const a = j / seg * Math.PI * 2, tip = Math.pow(Math.abs(Math.cos(a * boughs / 2 + spin)), 0.8), reach = R * r * (0.5 + 0.5 * tip) * (0.86 + 0.28 * hash3(l, Math.round((a * boughs / 2 + spin) / Math.PI), 1));
      return [Math.cos(a) * reach + 0.01, y + (1 - r) * (5.4 - t * 2.4) - r * r * (3.6 - t * 1.6) * (0.4 + 0.6 * tip) + (hash3(l, j, r) - 0.5) * 0.7 * r, Math.sin(a) * reach];
    }));
    m.add(skin(rings), { accent: 1, metal: 0, rough: 0.85, kind: 2, crease: 1.2, shade: (x, yy, z) => 0.38 + 0.72 * Math.min(1, Math.hypot(x, z) / R) + t * 0.12 });
  }
  return m.build();
}
function pineFar() {
  const m = new Model();
  m.add(cyl(1.4, 2.2, 14, 6), { ...TRUNK, at: [0, 3, 0] });
  for (const [r, h, y] of [[12, 15, 13], [9.6, 14, 22], [7, 13, 31], [4, 11, 39]]) m.add(cone(r, h, 9), { accent: 1, rough: 0.85, kind: 2, at: [0, y, 0], rot: [0, y, 0], shade: 0.85 });
  return m.build();
}
function branches(m, x, y, z, yaw, lean, len, r, depth, seed) { // dead wood, growing recursively
  const dir = new THREE.Vector3(Math.sin(lean) * Math.cos(yaw), Math.cos(lean), Math.sin(lean) * Math.sin(yaw));
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
  m.add(cyl(r * 0.62, r, len, depth > 1 ? 10 : 6), { accent: 1, kind: 1, rough: 0.95, at: [x + dir.x * len / 2, y + dir.y * len / 2, z + dir.z * len / 2], rot: [e.x, e.y, e.z], shade: 0.9 });
  if (depth === 0) return;
  for (let i = 0; i < 3; i++) {
    const k = hash3(seed, i, depth), at = i === 0 ? 0.97 : 0.5 + k * 0.42;
    branches(m, x + dir.x * len * at, y + dir.y * len * at, z + dir.z * len * at, yaw + i * 2.2 + k * 1.6, lean + (i === 0 ? (k - 0.5) * 0.5 : 0.5 + k * 0.5), len * (0.52 + k * 0.22), r * 0.6, depth - 1, seed * 3 + i + 1);
  }
}
function deadTree() { const m = new Model(); branches(m, 0, -4, 0, 0.6, 0.06, 22, 2.4, 4, 5); return m.build(); }
function deadTreeFar() { const m = new Model(); branches(m, 0, -4, 0, 0.6, 0.06, 22, 2.4, 2, 5); return m.build(); }
function crystal(detail = 1) {
  const m = new Model(), n = detail ? 13 : 5;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, d = i ? 3 + Math.sqrt(i) * 3.6 : 0, h = i ? 30 * Math.pow(0.86, i) + 6 : 44, r = h * 0.13 + 0.9, lean = d * 0.045;
    // Six-sided prism with a point, one side worn
    m.add(turned([[r * 0.8, -4], [r, h * 0.12], [r * 0.94, h * 0.72], [0.01, h]], 6), { accent: 1, glow: 0.16, metal: 0.1, rough: 0.1, kind: 3, crease: 0.2, at: [Math.cos(a) * d, 0, Math.sin(a) * d], rot: [Math.sin(a) * lean, i, -Math.cos(a) * lean], shade: (x, y) => 0.45 + 0.75 * Math.min(1, Math.max(0, y / h)) });
  }
  return m.build();
}
function boulder(detail = 9) {
  const m = new Model(), shade = (x, y) => 0.6 + 0.45 * Math.min(1, Math.max(0, (y + 2) / 12));
  for (const [r, seed, x, y, z] of [[14, 2, 0, 4, 0], [8, 6, 14, 1.5, 5], [5, 8, -13, 0.5, 7], [3.4, 12, 6, 0, 15], [2.6, 14, -6, 0, -14]]) {
    if (!detail && r < 6) continue;
    m.add(rockGeometry(r, seed, 0.92, detail ? Math.max(3, Math.round(detail * Math.sqrt(r / 14))) : 2), { ...ROCK, at: [x, y, z], shade });
  }
  return m.build();
}
// ── Ground cover ── small things that only show up close
function stones() {
  const m = new Model();
  for (let i = 0; i < 9; i++) {
    const r = 1 + Math.pow(hash3(i, 3, 1), 2) * 3.4, a = hash3(i, 5, 2) * 6.3, d = 2 + hash3(i, 7, 3) * 15;
    m.add(rockGeometry(r, 20 + i, 0.9, 3), { ...ROCK, at: [Math.cos(a) * d, r * 0.3, Math.sin(a) * d], rot: [i, i * 2, 0], shade: (x, y) => 0.55 + 0.55 * Math.min(1, Math.max(0, y / 3)) });
  }
  return m.build();
}
// Clump of blades, each a bent, tapering strip
function tuft(count, height, spread, thick) {
  const m = new Model(), pos = [];
  for (let i = 0; i < count; i++) {
    const a = i * 2.4, k = hash3(i, 1, 9), h = height * (0.55 + k * 0.6), lean = spread * (0.25 + hash3(i, 2, 9)), d = 0.4 + hash3(i, 3, 9) * 1.6;
    const c = Math.cos(a), s = Math.sin(a), at = (t) => [c * (d + lean * t * t), h * (t - 0.22 * t * t * (lean / height)), s * (d + lean * t * t)];
    for (let q = 0; q < 3; q++) {
      const p0 = at(q / 3), p1 = at((q + 1) / 3), w0 = thick * (1 - q / 3), w1 = thick * (1 - (q + 1) / 3);
      const A = [p0[0] - s * w0, p0[1], p0[2] + c * w0], B = [p0[0] + s * w0, p0[1], p0[2] - c * w0], C = [p1[0] - s * w1, p1[1], p1[2] + c * w1], D = [p1[0] + s * w1, p1[1], p1[2] - c * w1];
      for (const tri of [[A, B, C], [B, D, C], [A, C, B], [B, C, D]]) for (const p of tri) pos.push(...p); // both sides
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return m.add(g, { accent: 1, rough: 0.85, kind: 3, shade: (x, y) => 0.35 + 0.85 * Math.min(1, Math.max(0, y / height)) }).build();
}
const grass = () => tuft(26, 9, 5, 0.36);
const scrub = () => tuft(38, 7, 9, 0.24);

function spire() { // tall eroded column, layered like the cliffs
  const g = turned([[24, -30], [22, 0], [15, 24], [17, 34], [13, 52], [16, 70], [18, 80], [14, 92], [6, 101], [0.01, 104]].flatMap(([r, y], i, all) => {
    const next = all[i + 1]; if (!next) return [[r, y]];
    return Array.from({ length: 5 }, (_, k) => [r + (next[0] - r) * k / 5, y + (next[1] - y) * k / 5]);
  }), 44);
  return new Model().add(erode(g, 11, 0.055, (v, o) => o.set(v.x, 0, v.z), 4), { ...ROCK, kind: 1.1, shade: (x, y) => 0.62 + 0.4 * Math.min(1, Math.max(0, (y + 10) / 40)) }).build();
}
function arch() { // rock bridge across the canyon, clear of the flight corridor
  const g = new THREE.TorusGeometry(455, 58, 34, 150, Math.PI * 1.16), p = g.attributes.position, v = new THREE.Vector3();
  g.rotateZ(-Math.PI * 0.08);
  for (let i = 0; i < p.count; i++) { // thick legs, slimmer crown, stretched along the canyon
    v.fromBufferAttribute(p, i);
    const a = Math.atan2(v.y, v.x), cx = Math.cos(a) * 455, cy = Math.sin(a) * 455, k = 0.78 + 0.9 * Math.pow(Math.abs(Math.cos(a)), 1.6);
    p.setXYZ(i, cx + (v.x - cx) * k + Math.cos(a) * (k - 0.78) * 34, cy + (v.y - cy) * k + Math.sin(a) * 6, v.z * k * 1.5);
  }
  erode(g, 46, 0.0125, (q, o) => { const a = Math.atan2(q.y, q.x); o.set(q.x - Math.cos(a) * 455, q.y - Math.sin(a) * 455, q.z); }, 7);
  return new Model().add(g, { ...CLIFF, at: [0, -52, 0], crease: 1, shade: (x, y) => 0.78 + 0.22 * Math.min(1, Math.max(0, y / 300)) }).build();
}
function gate() { // old survey ring with running lights
  const m = new Model(), R = 400, n = 12, shell = { color: '#545c6b', metal: 0.8, rough: 0.5 };
  m.add(ring(R, 17, 140), { ...shell, at: [0, 140, 0], scale: [1, 1, 1.5] });
  m.add(ring(R - 17, 2.6, 160), { ...NEON, glow: 0.9, at: [0, 140, 0] });
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) / n * Math.PI * 2, at = (r, z = 0) => [Math.cos(a) * r, 140 + Math.sin(a) * r, z], rot = [0, 0, a - Math.PI / 2];
    m.add(loft([[-30, 24, 20, 0, 5, 1], [-22, 34, 30, 0, 5, 1], [20, 34, 30, 0, 5, 1], [30, 22, 20, 0, 5, 1]]), { ...shell, color: '#3e4553', at: at(R), rot });
    for (const z of [-24, 24]) m.add(plate([[-20, -2], [20, -2], [20, 2], [-20, 2]], 3, 0.8), { ...NEON, glow: 0.8, at: at(R - 27, z * 0.6), rot: [0, 0, a + Math.PI / 2] });
    for (let k = 0; k < 7; k++) m.add(box(8 + (k % 3) * 5, 7, 9), { ...STEEL, color: '#5f6674', at: [...at(R + 20 + (k % 2) * 6)].map((v, j) => v + (j < 2 ? [-Math.sin(a), Math.cos(a)][j] * (k - 3) * 12 : 0)), rot });
  }
  return m.build();
}
function gap() { // ragged cave mouth in a cliff, dark inside
  const m = new Model(), g = new THREE.TorusGeometry(92, 34, 30, 90);
  erode(g, 34, 0.026, (q, o) => { const a = Math.atan2(q.y, q.x); o.set(q.x - Math.cos(a) * 92, q.y - Math.sin(a) * 92, q.z); }, 2);
  m.add(g, { ...CLIFF, crease: 1, at: [0, 0, -8], scale: [1, 1, 1.25] });
  m.add(turned([[82, 0], [70, -40], [40, -90], [0.01, -110]], 40).rotateX(Math.PI / 2), { color: '#08070a', rough: 1, kind: 3, at: [0, 0, -14] });
  m.add(disc(78, 1, 40), { color: '#050408', rough: 1, kind: 3, at: [0, 0, -36] });
  return m.build();
}
function slab() { // blocks the +x half of the tunnel, the warning edge faces the opening
  const m = new Model(), rows = 40, cols = 44, pos = [], index = [];
  const rim = (v) => Math.sqrt(Math.max(0, 1 - v * v));
  for (const side of [1, -1]) {
    const o = pos.length / 3;
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const v = r / rows * 2 - 1, u = c / cols, x = 20 + u * 262 * rim(v), y = v * 240, edge = Math.min(1, u * 7);
      pos.push(x + (1 - edge) * (fbm3(y * 0.03, 1, side) - 0.5) * 16, y, side * (10 + edge * 13 + (fbm3(x * 0.03, y * 0.03, side * 3) - 0.5) * 30 * edge));
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = o + r * (cols + 1) + c, b = a + 1, d = a + cols + 1; if (side > 0) index.push(a, b, d, b, d + 1, d); else index.push(a, d, b, b, d, d + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index);
  m.add(g, { ...CLIFF, crease: 1 });
  m.add(plate([[-3, -236], [3, -236], [3, 236], [-3, 236]], 28, 2), { ...DARK, at: [17, 0, 0] });
  for (let i = 0; i < 13; i++) m.add(plate([[-3.4, -11], [3.4, -7], [3.4, 11], [-3.4, 7]], 30, 1), { color: '#ff9a2e', glow: 0.95, kind: 3, at: [16.6, -216 + i * 36, 0] });
  return m.build();
}
function tower() {
  const m = new Model(), shell = { color: '#59616f', metal: 0.6, rough: 0.55 };
  m.add(turned([[13, -20], [11, 0], [7.4, 26], [6.6, 48], [8, 52], [14, 54], [14.6, 57], [14.6, 62], [12, 66], [6, 70], [3, 74], [0.01, 76]], 40), shell);
  m.add(turned([[14.5, 58], [15.2, 58.6], [15.2, 60.4], [14.5, 61]], 40), { ...NEON, glow: 1 });
  for (const y of [8, 20, 32, 44]) m.add(turned([[7, y - 1], [11.4 - y * 0.08, y - 0.6], [11.4 - y * 0.08, y + 0.6], [7, y + 1]], 40), DARK);
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; m.add(box(1, 60, 1.4), { ...DARK, at: [Math.cos(a) * 9.4, 18, Math.sin(a) * 9.4], rot: [Math.sin(a) * 0.09, -a, -Math.cos(a) * 0.09] }); }
  m.add(cyl(0.3, 0.6, 26, 10), { ...STEEL, at: [0, 86, 0] });
  for (const y of [82, 88, 94]) m.add(box(6 - (y - 82) * 0.3, 0.4, 0.4), { ...STEEL, at: [0, y, 0], rot: [0, y, 0] });
  m.add(ball(1.1), { ...NEON, glow: 2.4, at: [0, 100, 0] });
  return m.build();
}

// The hangar is sculpted with the same tools (see hangar.js)
export { Model, plate, loft, turned, box, cyl, ball, ring, disc, hash3, HULL, PANEL, DARK, STEEL, NEON, PAINT };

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
      at: [(x1 + x2) / 2 - 2, (y1 + y2) / 2 - 3, 0], rot: [0, 0, Math.atan2(-(x2 - x1), y2 - y1)], accent: 1, glow: 0.01, metal: 0.9, rough: 0.22, kind: 3,
    });
  });
  return m.build();
}

// ── Cockpit ── drawn in HUD units around the screen, hw and hh = half its visible size
export function cockpitGeometry(hw, hh) {
  const m = new Model(), d = 320 - hh; // d drops the dashboard to the bottom of tall screens
  const FRAME = '#2b3240', EDGE = '#525d70', DEEP = '#14171e';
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
const sized = (factory, scale) => () => factory().scale(scale, scale, scale);

// name: [factory, max instances on screen]
// Anything past the limit is invisible but still dangerous, so keep these well above what
// long runs reach (bots peaked at 451 small enemies). Unused slots cost only memory.
// Names ending in Far are lighter versions for the distance.
export const MODELS = {
  ship0: [flat(scout), 3], ship1: [flat(falcon), 3], ship2: [flat(fortress), 3], ship3: [flat(striker), 3], ship4: [flat(phantom), 3],
  small: [flat(small, 1.5), 1200], medium: [flat(medium, 1.5), 120], big: [flat(big, 1.55), 80], shielded: [flat(shielded, 1.7), 80],
  kamikaze: [flat(kamikaze, 1.6), 200], spawner: [flat(spawner, 1.7), 60], mine: [sized(mine, 1.6), 240], fuelRock: [flat(fuelRock, 1.6), 40], sawblade: [sized(sawblade, 3.1), 40],
  capsule: [sized(capsule, 1.5), 120], canister: [sized(canister, 1.7), 80], star: [sized(star, 1.7), 32], salvage: [sized(salvage, 1.25), 96],
  boss1: [flat(() => boss(1), 2.05), 1], boss2: [flat(() => boss(2), 2), 1], boss3: [flat(() => boss(3), 1.95), 1],
  smallFar: [flat(simpler(small, 0.24), 1.5), 1200], mediumFar: [flat(simpler(medium, 0.3), 1.5), 120], bigFar: [flat(simpler(big, 0.35), 1.55), 80],
  kamikazeFar: [flat(simpler(kamikaze, 0.35), 1.6), 200], mineFar: [sized(simpler(mine, 0.25), 1.6), 240], orbFar: [flat(simpler(orb, 0.35)), 700],
  bossCore: [flat(bossCore), 1], bossShutter: [flat(bossShutter), 6],
  bolt: [flat(bolt), 900], orb: [flat(orb), 700], rocket: [flat(rocket, 1.3), 40],
  shard: [shard, 700], chunk: [chunk, 700], spark: [spark, 700], drone: [flat(drone, 1.2), 2],
  asteroid: [asteroid, 16], satellite: [satellite, 12], wreckage: [wreckage, 12],
  pine: [pine, 160], pineFar: [pineFar, 500], deadTree: [deadTree, 160], deadTreeFar: [deadTreeFar, 500],
  crystal: [() => crystal(1), 160], crystalFar: [() => crystal(0), 500], boulder: [() => boulder(9), 160], boulderFar: [() => boulder(0), 500],
  stones: [stones, 400], grass: [grass, 400], scrub: [scrub, 400],
  spire: [spire, 60], tower: [tower, 60], gap: [gap, 1], slab: [slab, 12], arch: [arch, 5], gate: [gate, 5],
};
for (const char in STROKES) MODELS[`letter${char}`] = [() => letter(char), 4];
