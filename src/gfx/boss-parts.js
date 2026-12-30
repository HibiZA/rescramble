// ── Boss workshop ── what the three later bosses share: their surfaces (ice, scorched
// iron, mirror glass, glowing gems), sculpting helpers, jointed drawing and attack warnings.
//
// Everything they are made of is built piece by piece while the menu shows, and only
// drawn on frames where BossArt asks for it.

import * as THREE from 'three';
import { Pool, createHullMaterial, inView } from './instances.js';
import { Model, plate, hash3 } from './models.js';
import { FX } from './fx.js';
import { SUN } from './terrain.js';
import { WORLD_W, PLAYER_Y } from '../constants.js';
import { BOSS } from '../gameconfig.js';
import { bossPattern } from '../bosses.js';

export const DEPTH = 2, TAU = Math.PI * 2;
export const X = (x) => x - WORLD_W / 2;
export const Z = (y) => (y - PLAYER_Y) * DEPTH;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const near = (rate, dt) => 1 - Math.exp(-rate * dt); // share of the way to go this frame

export const tone = (hex) => new THREE.Color(hex);
export const WHITE = tone('#ffffff'), OPEN = tone('#ffd83f'), GOLD = tone('#ffc53d'), FIRE = tone('#ff7a2a'), DANGER = tone('#ff2450');
export const ICE = tone('#a8e4ff'), COLD = tone('#4fc3ff'), LAVA = tone('#ff5a10'), HOT = tone('#ffb25a'), VIOLET = tone('#b46bff'), ORANGE = tone('#ff8a1f');
export const OIL = tone('#5a3f1c'), VOLT = tone('#6fc8ff'), SOOT = tone('#1a0410'), DUST = tone('#5b4a42'), MIST = tone('#c4d8e4'), STEAM = tone('#8d9aa5');

// ── Surfaces ── numbers match the kinds in SURFACES below
export const ICE_PLATE = { color: '#bfe4f7', metal: 0, rough: 0.1, kind: 7, crease: 0.3 };       // accent r: cracked, g: grown
export const SCORCHED = { color: '#5e4c46', metal: 0.8, rough: 0.5, kind: 8, crease: 0.55 };   // accent: light inside its cracks
export const MIRROR = { color: '#dfe6f2', metal: 1, rough: 0.06, kind: 9, crease: 0.03 };
export const GEM = { color: '#ffffff', metal: 0, rough: 0.08, kind: 10, crease: 0.03 };             // accent: its light

const SURFACES = /* glsl */`
  if (vSurface.z > 6.5) {
    vec3 bn = normalize(vNormal), bv = normalize(vViewPosition);
    float facing = clamp(abs(dot(bn, bv)), 0.0, 1.0), edge = pow(1.0 - facing, 2.0);
    float crisp = clamp(1.7 - (fwidth(vObj.x) + fwidth(vObj.y) + fwidth(vObj.z)) * 0.55, 0.0, 1.0); // fine relief only shimmers from afar
    vec3 wn = inverseTransformDirection(bn, viewMatrix), wv = inverseTransformDirection(bv, viewMatrix);
    if (vSurface.z < 7.5) { // ice: dark and clear inside, white at the rims, on top and along its cracks
      vec4 broad = around(0.012), fine = around(0.04);
      float body = broad.b * 0.6 + fine.b * 0.4, room = vAccent.g * 1.25 - 0.1 - body;
      if (room < 0.0) discard;
      float hem = smoothstep(0.1, 0.0, room) * step(vAccent.g, 0.985);
      float web = max(broad.a * smoothstep(0.0, 0.3, vAccent.r), fine.a * smoothstep(0.35, 1.0, vAccent.r));
      float frost = smoothstep(0.25, 0.95, wn.y + (fine.b - 0.5) * 0.7);
      vec3 deep = mix(vec3(0.006, 0.07, 0.17), vec3(0.05, 0.27, 0.50), broad.b) * vSurface.w;
      diffuseColor.rgb = mix(deep, vec3(0.62, 0.82, 0.93), clamp(max(edge * 0.95, frost * 0.6), 0.0, 1.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95), clamp(web + hem, 0.0, 1.0));
      diffuseColor.a = clamp(0.5 + 0.5 * max(max(edge * 1.4, frost), web) + hem, 0.0, 1.0);
      totalEmissiveRadiance += vec3(0.01, 0.10, 0.17) * (0.3 + broad.b) * (1.0 - frost) + vec3(0.35, 0.6, 0.75) * (web * 0.5 + hem);
      roughAdd = frost * 0.5 + web * 0.4; relief = (fine.b * 0.7 - web * 0.8) * crisp;
    } else if (vSurface.z < 8.5) { // iron from the furnace: soot, scale and light in the cracks
      vec4 broad = around(0.011), fine = around(0.05);
      diffuseColor.rgb *= (0.45 + 0.95 * fine.b) * (1.0 - 0.6 * broad.a);
      float vein = smoothstep(0.35, 0.95, broad.a) * (0.6 + 0.4 * sin(uTime * 3.1 + vObj.z * 0.11 + broad.b * 11.0));
      totalEmissiveRadiance += vAccent * vein * 1.5;
      roughAdd = (fine.b - 0.5) * 0.5; relief = (fine.b * 0.9 - broad.a * 1.3) * crisp;
    } else if (vSurface.z < 9.5) { // mirror: every facet shows its own piece of canyon and sky
      float id = hash1(floor(vObjN.xy * 53.0) + floor(vObjN.z * 31.0));
      wn = normalize(wn + (vec3(id, fract(id * 7.31), fract(id * 13.7)) - 0.5) * 0.22);
      vec3 R = reflect(-wv, wn);
      float jag = textureLod(uDetail, vec2(atan(R.x, R.z) * 0.32, 0.13), 2.0).b * 0.55 - 0.16;
      float stone = textureLod(uDetail, R.xy * 0.6 + R.z * 0.3, 2.0).b;
      vec3 shown = mix(uLand * (0.25 + stone), mix(uSkyLow * 1.2, uSkyTop, smoothstep(jag, 0.8, R.y)), smoothstep(jag - 0.02, jag + 0.02, R.y));
      shown += uSunlight * pow(max(dot(R, uSunTo), 0.0), 150.0) * 7.0;
      vec3 film = 0.5 + 0.5 * cos(6.2832 * (facing * 1.2 + id * 0.35 + vec3(0.0, 0.33, 0.67)));
      shown = mix(shown, vec3(dot(shown, vec3(0.33))) * vec3(0.92, 1.0, 1.1), 0.6) * 1.9; // silver: cooler and brighter than what it mirrors
      shown *= mix(vec3(1.0), 0.5 + film, 0.42);
      diffuseColor.rgb = diffuseColor.rgb * 0.4 * (0.6 + 0.6 * film);
      totalEmissiveRadiance += shown * 0.75 * vSurface.w + vAccent * (edge * 0.7 + 0.06);
    } else { // gem: light held between its faces
      float cut = hash1(floor(vObjN.xy * 53.0) + floor(vObjN.z * 31.0));
      float inner = around(0.03).b;
      diffuseColor.rgb = vAccent * 0.4;
      totalEmissiveRadiance += vAccent * (0.35 + 0.75 * cut + 0.8 * edge) * (0.55 + 0.9 * inner) + vec3(1.0) * pow(facing, 14.0) * 0.5 * cut;
    }
  }`;

// One material for everything: it blends, so ice can be seen through, but writes depth like any hull
function bossMaterial(uniforms) {
  const material = createHullMaterial({
    moreKinds: SURFACES,
    extend: (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.fragmentShader = shader.fragmentShader.replace('uniform sampler2D uDetail;', 'uniform sampler2D uDetail; uniform float uTime; uniform vec3 uSkyTop, uSkyLow, uLand, uSunlight, uSunTo;');
    },
  });
  material.transparent = true;
  return material;
}

// ── Sculpting ── craft are drafted from above like in models.js: nose -y, up +z
// pivot: the joint a part turns around
export const sculpt = (draft, scale = 1, pivot = [0, 0, 0]) => () => {
  const m = new Model();
  draft(m);
  return m.build().translate(-pivot[0], -pivot[1], -pivot[2]).rotateX(-Math.PI / 2).scale(scale, scale, scale);
};
// The same part for the left side
export const flipped = (factory) => () => {
  const g = factory().scale(-1, 1, 1), index = g.index.array;
  for (let i = 0; i < index.length; i += 3) { const t = index[i]; index[i] = index[i + 1]; index[i + 1] = t; }
  return g;
};
// Upright plate standing along the hull. Points are [y, z], thick across x.
export function fin(points, thick, bevel) {
  const g = plate(points, thick, bevel), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getZ(i), p.getX(i), p.getY(i));
  return g;
}
// Broken lump: a ball cut by flat breaks, stretched to size. Lies in x-y, its outside is +z.
export function chunk(seed, [w, h, d], cuts = 15, detail = 7) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new THREE.Vector3(), n = new THREE.Vector3();
  const planes = Array.from({ length: cuts }, (_, i) => {
    const a = hash3(seed, i, 1) * TAU, z = hash3(seed, i, 2) * 1.7 - 0.7, r = Math.sqrt(Math.max(0, 1 - z * z));
    return [Math.cos(a) * r, Math.sin(a) * r, z, 0.55 + hash3(seed, i, 3) * 0.32];
  });
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (let pass = 0; pass < 2; pass++) for (const [x, y, z, at] of planes) { const over = v.dot(n.set(x, y, z)) - at; if (over > 0) v.addScaledVector(n, -over); }
    p.setXYZ(i, v.x * w, v.y * h, v.z * d);
  }
  return g;
}
// Boxes, ribs and pipes scattered over an area
export function clutter(m, seed, count, [x1, x2, y1, y2], z, material, size = 1, mirror = true) {
  for (let i = 0; i < count; i++) {
    const r = (k) => hash3(seed, i, k), x = mix(x1, x2, r(1)), y = mix(y1, y2, r(2));
    const w = (0.7 + r(4) * 1.4) * size, l = (0.7 + r(5) * 2.2) * size;
    m.add(plate([[-w, -l], [w, -l], [w, l], [-w, l]], (0.9 + r(7) * 1.4) * size, 0.2 * size), { at: [x, y, typeof z === 'function' ? z(x, y) : z], ...material, shade: 0.7 + r(6) * 0.45, mirror });
  }
}

// ── Joints ──
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
export const joint = () => new THREE.Matrix4();
// Place out relative to parent: moved, turned (yaw, pitch, roll) and sized
export function pose(out, parent, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx, order = 'YXZ') {
  out.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, order)), _s.set(sx, sy, sz));
  return parent ? out.premultiply(parent) : out;
}
// Place out at a point, facing along a direction. Its back stays up, also on the way up or down.
export function face(out, x, y, z, dx, dy, dz, roll, size) {
  _z.set(dx, dy, dz).normalize();
  _y.set(0, 1 - Math.abs(_z.y), -_z.y);
  _x.crossVectors(_y, _z).normalize();
  _y.crossVectors(_z, _x);
  out.makeBasis(_x, _y, _z);
  if (roll) out.multiply(_roll.makeRotationZ(roll));
  out.scale(_s.set(size, size, size));
  return out.setPosition(x, y, z);
}
const _roll = new THREE.Matrix4();
// Where a spot on a part is now
export function spot(out, m, x, y, z) { return out.set(x, y, z).applyMatrix4(m); }

// ── Parts store ──
export class Kit {
  // parts: { name: [factory, how many at once, drawn after the others] }
  constructor(scene, parts) {
    this.scene = scene;
    this.waiting = Object.entries(parts);
    this.pools = {};
    this.used = [];
    this.group = new THREE.Group();
    const { palette } = scene.terrain;
    this.time = { value: 0 };
    this.uniforms = { uTime: this.time, uSkyTop: { value: palette.skyTop }, uSkyLow: { value: palette.skyLow }, uLand: { value: palette.mid }, uSunlight: { value: palette.sun }, uSunTo: { value: SUN } };
    scene.stage.scene.add(this.group);
  }
  // Build the next part. True when nothing is left to do.
  step() {
    if (!this.material) this.material = bossMaterial(this.uniforms);
    const next = this.waiting.shift();
    if (next) { this.make(...next); return false; }
    if (this.compiled) return true;
    this.compiled = true;
    const { stage } = this.scene, before = stage.renderer.getRenderTarget();
    stage.renderer.setRenderTarget(stage.sceneTarget); // compiled for the target it is drawn to
    stage.renderer.compile(this.group, stage.camera, stage.scene);
    stage.renderer.setRenderTarget(before);
    return true;
  }
  make(name, [factory, limit, late = 0]) {
    const pool = this.pools[name] = new Pool(this.group, factory(), this.material, limit, this.scene.stage.view, 2 + late);
    pool.mesh.visible = false;
    pool.mesh.onAfterRender = () => { pool.mesh.visible = false; }; // gone, unless drawn again next frame
  }
  // Everything one boss needs, at once if it has to be
  require(prefix) {
    if (!this.waiting.length) return;
    if (!this.material) this.material = bossMaterial(this.uniforms);
    const mine = this.waiting.filter(([name]) => name.startsWith(prefix));
    if (!mine.length) return;
    this.waiting = this.waiting.filter(([name]) => !name.startsWith(prefix));
    for (const part of mine) this.make(...part);
  }
  put(name, m, accent = WHITE, flash = 0, tint = null, amount = 1) {
    const pool = this.pools[name], i = pool.n, e = m.elements;
    if (i >= pool.capacity || !inView(pool.view, e[12], e[13], e[14], pool.radius * m.getMaxScaleOnAxis())) return;
    pool.n++;
    m.toArray(pool.mesh.instanceMatrix.array, i * 16);
    pool.accent.setXYZ(i, accent.r, accent.g, accent.b);
    pool.fx.setXYZW(i, flash, tint ? tint.r * amount : 0, tint ? tint.g * amount : 0, tint ? tint.b * amount : 0);
  }
  flush(time) {
    this.time.value = time % 1000;
    for (const name in this.pools) this.pools[name].flush();
  }
}

// ── Warnings ──
const _from = new THREE.Vector3(), _to = new THREE.Vector3(), _mark = new THREE.Vector3();
// Lines and markers on the spots where a volley will cross your path, like the dreadnought's
export function aimWarning(scene, b, color, muzzles) {
  const { fx, time } = scene, k = 1 - b.phaseTimer / b.phaseLength, locked = b.phaseTimer <= BOSS.aimLockFrames;
  const flicker = locked ? (b.phaseTimer % 4 < 2 ? 0.8 : 0.3) : 0.25 + k * 0.4, aimed = b.attack === 'aimed';
  bossPattern(b, 0).forEach((p, i) => {
    _from.copy(muzzles[i % muzzles.length]);
    _to.set(X(p.x), p.alt, Z(PLAYER_Y - 10));
    _mark.lerpVectors(_from, _to, aimed ? 1 : 0.2 + k * 0.8);
    fx.beam(_from, _mark, locked ? 5 : 3, locked ? WHITE : color, flicker * (aimed ? 0.8 : 0.45));
    _mark.lerpVectors(_from, _to, 0.76);
    const size = 46 - k * 14;
    fx.add(FX.DARK, _mark.x, _mark.y, _mark.z - 2, 58, 58, SOOT, 0.7 * k);
    fx.add(FX.RETICLE, _mark.x, _mark.y, _mark.z, size, size, color, (0.4 + k) * (locked ? flicker : 1), 0, 0, time * 2);
    fx.glow(_mark.x, _mark.y, _mark.z, 18, locked ? WHITE : color, 0.5 + k * 0.6);
  });
}
// Rings of light falling into a point while power builds
export function gather(scene, at, size, color, k) {
  for (let i = 0; i < 3; i++) {
    const t = (k * 2 + i / 3) % 1, R = (150 - t * 118) * size;
    scene.fx.add(FX.RING, at.x, at.y, at.z + 20, R, R, color, 0.3 + t, 0.4);
  }
}
// SHOOT HERE: a blazing core with turning rays, and a frame around it
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
export function openTarget(scene, at, size, k, color = OPEN) {
  if (k < 0.02) return;
  const { fx, time } = scene, beat = 0.5 + 0.5 * Math.sin(time * 11);
  fx.glow(at.x, at.y, at.z + 4, (160 + beat * 40) * size, color, 0.9 * k);
  fx.glow(at.x, at.y, at.z + 12, 50 * size, WHITE, (0.75 + beat * 0.35) * k);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU + time * 0.5, long = (62 + (i % 2) * 30 + beat * 12) * size * k;
    _a.set(at.x + Math.cos(a) * long, at.y + Math.sin(a) * long, at.z + 6);
    _b.set(at.x + Math.cos(a) * 14 * size, at.y + Math.sin(a) * 14 * size, at.z + 8);
    fx.beam(_a, _b, 9 * size, color, 0.5 * k);
  }
  const R = (74 + 14 * beat) * size;
  fx.add(FX.RETICLE, at.x, at.y, at.z + 26, R, R, color, 1.5 * k, 0, 0, time * 2);
  const t = (time * 1.6) % 1, W = (190 - 120 * t) * size; // closes in on the core, again and again
  fx.add(FX.RING, at.x, at.y, at.z + 24, W, W, color, 0.9 * t * k, 0.45);
}
