// ── Whiteout ── an ice-breaker warship under thick plates of ice. The plates crack and
// drop off as its armour goes. Bare, its bow swings open on the reactor.

import * as THREE from 'three';
import { Model, plate, loft, turned, box, cyl, ball, ring, disc, hash3 } from './models.js';
import { FX } from './fx.js';
import {
  sculpt, flipped, fin, chunk, clutter, joint, pose, spot, aimWarning, gather, openTarget, clamp, mix, smooth, near, TAU, X, Z,
  ICE_PLATE, GEM, WHITE, OPEN, GOLD, FIRE, ICE, COLD, DANGER, OIL, VOLT, MIST, STEAM, tone,
} from './boss-parts.js';

const S = 2.1; // scene units per drafting unit, for the smallest of the three sizes
const RED = { color: '#a5301c', metal: 0.35, rough: 0.42 }, SLATE = { color: '#39434f', metal: 0.65, rough: 0.42 }, COAL = { color: '#171b21', metal: 0.8, rough: 0.5 };
const IRON = { color: '#8d959e', metal: 1, rough: 0.27, kind: 3 }, BONE = { color: '#c3c8cb', metal: 0.4, rough: 0.4 };
const LAMP = { accent: 1, glow: 1.4, metal: 0, rough: 0.4, kind: 3 }, WINDOW = { color: '#ffc27a', glow: 0.9, rough: 0.3, kind: 3 }, STRIPE = { color: '#e3a21a', metal: 0.3, rough: 0.45, kind: 3 };
const AMBER = tone('#ff9d2e'), CORE_IDLE = tone('#49d6ff');

function hull(m) {
  // Red below the waterline, slate above, like the ships it was built from
  m.add(loft([[-11, 14, 14, -2.5, 3.4, 1], [-4, 19, 16, -2, 3.6, 1], [10, 21, 15.5, -1.6, 3.8, 1], [24, 19, 13, -1, 3.8, 1], [32, 12, 8, 0, 3.4, 1]], { seg: 40, sub: 5 }), RED);
  m.add(loft([[-12, 15, 5, 7, 5], [-4, 20.4, 5.6, 7.4, 5], [10, 22.4, 5.6, 7.8, 5], [24, 20, 5, 7.6, 5], [32, 13, 3.6, 6.6, 4]], { seg: 32, sub: 4 }), SLATE);
  for (const z of [2.6, 1.2]) m.add(loft([[-9, 18.4, 0.5, z, 5], [10, 22, 0.5, z, 5], [26, 19, 0.5, z, 5]], { seg: 24, sub: 4 }), z > 2 ? BONE : COAL);
  // Reactor bay in the bow: a deep dark throat with cooling fins
  m.add(turned([[14.4, 3], [15, -0.6], [14, -2.4], [12.4, -2.2], [11.8, 1], [10.6, 5], [0.01, 5.4]], 48), { ...IRON, color: '#4d545e', at: [0, -8.6, 0], scale: [0.82, 1, 0.82] });
  m.add(turned([[13.6, -2.6], [13.3, -3], [12.9, -2.6]], 48), { ...LAMP, at: [0, -8.6, 0], scale: [0.82, 1, 0.82] });
  for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; m.add(box(0.7, 5, 2.4), { ...COAL, at: [Math.cos(a) * 9.6, -7.6, Math.sin(a) * 9.6], rot: [0, -a + Math.PI / 2, 0] }); }
  // Ram along the keel, toothed for breaking pack ice
  m.add(fin([[-45, -9], [-40, -15], [-33, -20.5], [-14, -24], [14, -23], [28, -17], [28, -11], [-8, -14], [-36, -8]], 4.4, 0.9), IRON);
  for (let i = 0; i < 9; i++) m.add(fin([[-2, 0], [2, 0], [-1.6, -4.4]], 2.4, 0.5), { ...IRON, color: '#b4bbc2', at: [0, -40 + i * 4.8, -15.6 - Math.min(i, 4) * 1.9 + Math.max(0, i - 6) * 0.2] });
  // Bridge, funnels and mast
  m.add(loft([[2, 9, 4, 14, 5], [6, 11, 5, 15, 5], [20, 11, 5, 15, 5], [24, 9, 4, 14, 5]], { seg: 28, sub: 3 }), BONE);
  m.add(loft([[5, 7.6, 3, 21.4, 5], [8, 9, 3.6, 21.6, 5], [17, 9, 3.6, 21.6, 5], [19, 7.6, 3, 21.4, 5]], { seg: 28, sub: 3 }), SLATE);
  m.add(box(16.4, 0.8, 2.1), { ...WINDOW, at: [0, 5, 22] });
  for (let i = -4; i <= 4; i++) m.add(box(0.5, 1.2, 2.6), { ...COAL, at: [i * 1.9, 4.9, 22] });
  m.add(box(19.4, 5, 0.9), { ...COAL, at: [0, 7, 25.4] });
  for (const x of [-7.4, -2.6, 2.6, 7.4]) m.add(disc(0.9, 0.8, 16), { ...WINDOW, glow: 1.8, at: [x, 4.2, 25.4], rot: [Math.PI / 2, 0, 0] });
  m.add(turned([[3.4, 0], [3, 8], [3.5, 9], [3.5, 11.4], [2.7, 11.6], [2.4, 8], [0.01, 7.8]], 30).rotateX(Math.PI / 2), { ...RED, at: [7.4, 24, 17], rot: [-0.25, 0.16, 0], mirror: true });
  m.add(turned([[3.6, 0], [3.7, 0.8], [3.5, 1.4]], 30).rotateX(Math.PI / 2), { ...COAL, at: [7.9, 25.8, 24.4], rot: [-0.25, 0.16, 0], mirror: true });
  m.add(cyl(0.5, 0.8, 13, 12), { ...IRON, at: [0, 13, 30], rot: [Math.PI / 2, 0, 0] });
  m.add(box(9, 1, 1), { ...IRON, at: [0, 13, 33.4] });
  m.add(ball(1.1, 2), { ...LAMP, glow: 2.4, at: [0, 13, 37] });
  // Shoulders that carry the arms
  m.add(loft([[-7, 4, 5, 4, 4], [-3, 7.4, 7.6, 4, 4], [9, 7.6, 8, 4, 4], [15, 4.6, 5, 4, 4]], { seg: 28, sub: 4 }), { ...SLATE, at: [22, 0, 0], mirror: true });
  m.add(turned([[7, -2.6], [7.8, -2], [7.8, 2], [7, 2.6], [4, 3], [0.01, 3]], 40), { ...IRON, at: [28.4, 2, 4], rot: [0, 0, -Math.PI / 2], mirror: true });
  m.add(ring(6, 0.5, 48), { ...LAMP, at: [31, 2, 4], rot: [0, Math.PI / 2, 0], mirror: true });
  // Outriggers with stabilizer blades
  m.add(loft([[14, 0.6, 1.4], [16, 3, 2.4, 0, 4], [28, 3, 2.2, 0, 4], [33, 1, 1]], { seg: 18, sub: 4 }), { ...SLATE, at: [31, 0, -6], mirror: true });
  m.add(plate([[18, 15], [33, 19], [47, 27], [47, 31], [30, 31], [18, 28]], 2.2, 0.8), { ...SLATE, at: [0, 0, -6], mirror: true });
  m.add(plate([[24, 16], [33, 18.4], [46, 26], [45, 27.4], [32, 20.6], [24, 18]], 2.8, 0.5), { ...STRIPE, at: [0, 0, -6], mirror: true });
  m.add(fin([[19, -4], [30, -5], [35, 7], [30, 8]], 1.8, 0.6), { ...RED, at: [46.4, 0, -6], mirror: true });
  m.add(ball(1.1, 2), { ...LAMP, glow: 2.6, at: [46.6, 20, -1.6], mirror: true });
  // Pipes, hatches, rivet rows
  clutter(m, 5, 30, [4, 20, -7, 30], (x) => 12.6 - Math.max(0, x - 15) * 0.25, SLATE, 0.9);
  clutter(m, 6, 14, [19, 26, -3, 11], 12, COAL, 0.8);
  clutter(m, 7, 16, [2, 9, 6, 22], 25.4, COAL, 0.6);
  for (let i = 0; i < 13; i++) m.add(ball(0.45, 1), { ...IRON, at: [20.6 + Math.sin(i * 0.24) * 1.6, -8 + i * 2.7, -4], mirror: true });
  for (const x of [6, 14]) m.add(turned([[3.6, 4], [4.4, 1], [4, -3], [3.2, -3], [3.4, 0], [0.01, 1]], 28), { ...COAL, at: [x, 34, 0], rot: [0, 0, Math.PI], mirror: true });
}

// Half of the bow. It turns around its outer rear edge, so the reactor looks out between the two.
const HINGE = [15.6, -12, 0];
function door(m) {
  const wedge = (rows, o, seg = 36) => {
    const g = loft(rows, { seg, sub: 5 }), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, Math.max(0.2, p.getX(i)), p.getY(i) - Math.max(-8, p.getZ(i)) * 0.3, p.getZ(i)); // raked stem, cut down the middle
    m.add(g, { ...o, shade: (x) => (x < 0.4 ? 0.14 : 1) });
  };
  wedge([[-41, 0.8, 9, 2, 2.4], [-35, 4.6, 13, 0.4, 2.6], [-24, 10.6, 15, -1.4, 2.8], [-13, 15.6, 15, -2, 3.1]], RED);
  wedge([[-41.6, 1, 3.4, 7.6, 3], [-35, 5.4, 4.6, 7.6, 3.6], [-24, 11.6, 5.2, 7.6, 4], [-13, 16.8, 5.4, 7.4, 4.4]], SLATE);
  wedge([[-41, 1.2, 0.5, 2.4, 4], [-35, 5.5, 0.5, 2.4, 4], [-24, 11.4, 0.5, 2.4, 4], [-13, 16.6, 0.5, 2.4, 4]], BONE, 20);
  // Breaker blades down its cheek
  for (let i = 0; i < 4; i++) m.add(fin([[-4.4, 0.5], [2, 3.4], [3, -2], [-1, -3.4]], 2, 0.6), { ...IRON, at: [4.6 + i * 3.3, -33.4 + i * 5.6, -3.4], rot: [0, 0, 0.52] });
  for (let i = 0; i < 3; i++) m.add(box(0.7, 4.4, 0.8), { ...LAMP, at: [6.6 + i * 3.5, -34 + i * 6, 5.2], rot: [0, 0, -0.5] });
  m.add(box(2.4, 5, 9), { ...IRON, color: '#59616c', at: [15, -14, 0] }); // hinge
  for (const z of [-6, 0, 6]) m.add(cyl(1.7, 1.7, 2.6, 20), { ...IRON, at: [16, -12.4, z], rot: [Math.PI / 2, 0, 0] });
  // Ribs on the inside, lit by the core
  for (let i = 0; i < 4; i++) m.add(box(0.8, 1, 15 - i * 2.4), { ...IRON, color: '#6d7580', at: [0.1, -16 - i * 5, 0] });
}

function arm(m) { // shoulder at the origin, reaching along x
  const R = { rot: [0, 0, -Math.PI / 2] };
  m.add(turned([[0.01, -4.6], [5, -4.4], [5.8, -3], [5.8, 3], [5, 4.4], [0.01, 4.6]], 34), { ...SLATE, rot: [Math.PI / 2, 0, 0] });
  m.add(loft([[2, 3.4, 3.2, 0, 3.4, 1], [5, 4.4, 4, 0, 3.6, 1], [12, 4, 3.7, 0, 3.6, 1], [16, 3, 2.8, 0, 3.2, 1]], { seg: 32 }), { ...RED, ...R });
  for (const z of [-2.8, 2.8]) { m.add(cyl(0.95, 0.95, 11, 16), { ...IRON, at: [9, -4.6, z], ...R }); m.add(cyl(1.5, 1.5, 5, 16), { ...COAL, at: [6, -4.6, z], ...R }); }
  m.add(turned([[3.4, -0.6], [4.8, -0.5], [4.8, 0.5], [3.4, 0.6]], 34), { ...LAMP, at: [9, 0, 0], ...R });
  m.add(turned([[0.01, -4], [3.8, -3.8], [4.3, -2.6], [4.3, 2.6], [3.8, 3.8], [0.01, 4]], 30), { ...IRON, color: '#6c747f', at: [17, 0, 0], rot: [Math.PI / 2, 0, 0] });
}
function forearm(m) { // elbow at the origin: a gauntlet with three picks around a cold emitter
  const R = { rot: [0, 0, -Math.PI / 2] };
  m.add(loft([[1, 2.6, 2.6, 0, 3], [4, 4.6, 4.8, 0, 3.6, 1], [12, 5.6, 5.8, 0, 3.8, 1], [17, 4.8, 5, 0, 3.6, 1], [18, 3.6, 3.8, 0, 3]], { seg: 28, sub: 4 }), { ...SLATE, ...R });
  m.add(loft([[5, 4.9, 1, 4.8, 4], [12, 5.6, 1.4, 5.6, 4], [16, 4.6, 1, 5, 4]], { seg: 26 }), { ...RED, ...R });
  m.add(turned([[4.4, -0.8], [6.6, -0.6], [6.6, 0.8], [4.4, 1]], 40), { ...IRON, at: [16.4, 0, 0], ...R });
  m.add(turned([[3.4, 0], [3.2, 0.9], [0.01, 1.2]], 34), { ...LAMP, glow: 1.9, at: [17.8, 0, 0], ...R });
  for (let i = 0; i < 3; i++) {
    m.add(loft([[0, 1.8, 1.5, 4.8, 3], [4, 1.9, 1.7, 6.6, 2.8], [9, 1.2, 1.2, 6.2, 2.4], [14, 0.15, 0.2, 3]], { seg: 14, sub: 5 }).rotateY(i / 3 * TAU), { ...IRON, color: '#aeb6bd', at: [16.4, 0, 0], ...R });
  }
  for (const y of [-5.4, 5.4]) m.add(box(8, 0.6, 1.4), { ...LAMP, at: [10, y, 0] });
  clutter(m, 9, 8, [4, 14, -2, 2], 6.4, COAL, 0.6, false);
}
function core(m) {
  m.add(ball(9, 2), GEM);
  for (const rot of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]]) m.add(ring(9.2, 0.32, 36), { ...IRON, rot });
}
// Extra weapons and horns on the bigger ones
function horns(m) {
  m.add(loft([[-6, 0.2, 0.2, 9], [-2, 1.8, 1.8, 4, 2.6], [8, 3.2, 3.2, 0, 2.8], [14, 3.4, 3.4, 0, 3]], { seg: 26 }), { ...IRON, at: [13, 8, 15], rot: [0.75, 0, -0.3], mirror: true });
  m.add(turned([[0.01, -15], [1.4, -15], [2, -14], [2, -12], [1.5, -11], [1.5, 0], [2.8, 1], [2.8, 6], [0.01, 6.4]], 26), { ...IRON, color: '#626a75', at: [10, -4, 14], mirror: true });
  m.add(turned([[2.1, -13.4], [2.4, -13], [2.1, -12.4]], 26), { ...LAMP, at: [10, -4, 14], mirror: true });
}
function crown(m) {
  for (const [x, l, a] of [[0, 21, 0], [6.4, 17, -0.3], [12.4, 13, -0.62]]) m.add(loft([[0, 2.4, 1.8, 0, 3], [l * 0.6, 1.7, 1.2, 0, 2.6], [l, 0.15, 0.15]], { seg: 14, sub: 4 }), { ...IRON, at: [x, 20, 24], rot: [Math.PI / 2 - 0.25, a, 0], mirror: x > 0 });
  m.add(ring(26, 1.5, 48, Math.PI), { ...SLATE, at: [0, 22, 8], rot: [Math.PI / 2, 0, 0] });
  m.add(ring(26, 0.6, 48, Math.PI), { ...LAMP, at: [0, 20.6, 8], rot: [Math.PI / 2, 0, 0] });
}

// Ice. Each lump is a slab with crystals grown over it, lying in x-y with its outside at +z.
const iceSlab = (seed, w, h) => () => {
  const m = new Model();
  m.add(chunk(seed, [w, h, 4.6], 17, 6), ICE_PLATE);
  for (let i = 0; i < 3; i++) {
    const r = (k) => hash3(seed, i + 20, k), s = 0.26 + r(1) * 0.26;
    m.add(chunk(seed + i + 3, [w * s, h * s, 5 + r(2) * 4], 11, 3), { ...ICE_PLATE, at: [(r(3) - 0.5) * w * 1.35, (r(4) - 0.5) * h * 1.35, 0.6 + r(5) * 1.6], rot: [(r(6) - 0.5) * 0.9, (r(7) - 0.5) * 0.9, r(8) * 3] });
  }
  return m.build().scale(S, S, S);
};
function icicles() { // hanging along x from the origin
  const m = new Model();
  for (let i = 0; i < 9; i++) {
    const long = 5 + hash3(3, i, 1) * 9, r = 0.8 + hash3(3, i, 2) * 0.9, wob = (k) => (hash3(3, i, k) - 0.5) * 0.4;
    m.add(turned([[0.01, -long], [r * 0.25, -long * 0.8], [r * (0.5 + wob(4)), -long * 0.5], [r * (0.85 + wob(5)), -long * 0.2], [r * 1.2, 0.4], [0.01, 1.6]], 9), { ...ICE_PLATE, at: [(i - 4) * 2.3 + wob(6), 0, wob(7) * 3] });
  }
  return m.build().scale(S, S, S);
}

const doorR = sculpt(door, S, HINGE), armR = sculpt(arm, S), foreR = sculpt(forearm, S);
export const WHITEOUT_PARTS = {
  whiteHull: [sculpt(hull, S), 1], whiteDoorR: [doorR, 1], whiteDoorL: [flipped(doorR), 1],
  whiteArmR: [armR, 1], whiteArmL: [flipped(armR), 1], whiteForeR: [foreR, 1], whiteForeL: [flipped(foreR), 1],
  whiteCore: [sculpt(core, S), 1], whiteHorns: [sculpt(horns, S), 1], whiteCrown: [sculpt(crown, S), 1],
  whiteIceA: [iceSlab(4, 10, 8), 14, 1], whiteIceB: [iceSlab(31, 7, 9.5), 14, 1], whiteIceC: [iceSlab(57, 12.5, 6), 14, 1], whiteIcicles: [icicles, 14, 1],
};

// Where the ice sits: [part, model, x, up, forward (drafting units from the part's joint), pitch, yaw, roll, size].
// In the order it is lost: arms first, the bow last.
const PLATES = [
  ['foreL', 'A', -10, 5.6, 1, -1.2, 0, 0.2, 0.8], ['foreR', 'A', 10, 5.6, 1, -1.2, 0, 0.9, 0.8],
  ['hull', 'C', 0, 28, -10, -0.7, 0, 0, 0.95], ['armR', 'B', 8, 4, 2.4, -0.9, 0.2, 1.2, 0.72], ['armL', 'B', -8, 4, 2.4, -0.9, -0.2, -1.2, 0.72],
  ['hull', 'Icicles', 33, -8, -22, 0, 0, 0, 1], ['hull', 'Icicles', -33, -8, -22, 0, 0, 0, 1],
  ['hull', 'A', 24, 11.6, 0, -0.75, 0.5, 0.4, 0.8], ['hull', 'A', -24, 11.6, 0, -0.75, -0.5, -0.6, 0.8],
  ['hull', 'C', 0, 21, -4.4, -0.15, 0, 0.06, 1.0],
  ['doorL', 'B', 5, 7, 14, -0.45, -0.95, 0.35, 0.8], ['doorR', 'B', -5, 7, 14, -0.45, 0.95, -0.35, 0.8],
  ['doorR', 'A', -6.4, -8, 11, 0.3, 0.85, 0.5, 0.78], ['doorL', 'A', 6.4, -8, 11, 0.3, -0.85, -0.9, 0.78],
  ['doorR', 'Icicles', -5, -12, 9, 0, 1.0, 0, 0.8], ['doorL', 'Icicles', 5, -12, 9, 0, -1.0, 0, 0.8],
  ['doorR', 'C', -15.4, 3.4, 25, -0.12, 0.1, 1.45, 0.98],
];
const COUNT = PLATES.length, MODEL = { A: 'whiteIceA', B: 'whiteIceB', C: 'whiteIceC', Icicles: 'whiteIcicles' };

const _m = joint(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3(), _accent = new THREE.Color();
const _qt = new THREE.Quaternion(), _sc = new THREE.Vector3(), _eu = new THREE.Euler();

export class Whiteout {
  constructor(art, boss) {
    this.art = art;
    this.open = this.raise = this.reach = this.spread = 0;
    this.root = joint(); this.hull = joint();
    this.doorL = joint(); this.doorR = joint(); this.armL = joint(); this.armR = joint(); this.foreL = joint(); this.foreR = joint();
    this.core = new THREE.Vector3(); this.palms = [new THREE.Vector3(), new THREE.Vector3()];
    this.ice = PLATES.map((_, i) => ({ on: boss.armor > 0, grown: 1, wait: 0, fall: 0, at: new THREE.Vector3(), turn: new THREE.Quaternion(), size: 1, v: new THREE.Vector3(), spin: new THREE.Vector3(hash3(i, 1, 1) - 0.5, hash3(i, 1, 2) - 0.5, hash3(i, 1, 3) - 0.5) }));
    this.had = boss.armor > 0;
  }

  draw(b, world) {
    const { scene, kit } = this.art, { fx, time, sdt } = scene;
    const c = scene.center(b), s = b.w / (104 * S); // scale of this one
    const share = b.armorMax > 0 ? clamp(b.armor / b.armorMax, 0, 1) : 0, bare = b.armor <= 0;
    const windup = b.phase === 'windup', strike = b.phase === 'strike';
    const k = windup ? 1 - b.phaseTimer / b.phaseLength : 0, t = strike ? b.phaseLength - b.phaseTimer : 0;
    const dead = b.dying ? 1 - b.deathTimer / 120 : 0;

    // Sinks into view through the haze
    c.y += 150 * s * (1 - smooth(-120, 70, b.y));
    if (b.dying) { c.x += (Math.random() - 0.5) * 12; c.y += (Math.random() - 0.5) * 12; }
    c.y += Math.sin(b.animTimer * 0.9) * 4;

    // ── Pose ──
    const wide = b.phase === 'recover' || b.dying ? 1 : bare ? 0.35 : 0;
    this.open += (wide - this.open) * near(wide > this.open ? 9 : 5, sdt);
    const up = b.attack === 'icefall' ? (windup ? 1.25 : strike ? (t < 7 ? 1.25 - t * 0.28 : -0.55 + smooth(20, 50, t) * 0.5) : 0) : 0;
    this.raise += (up - this.raise) * near(strike ? 26 : 8, sdt);
    this.reach += ((b.attack === 'aimed' && (windup || strike) ? 1 : 0) - this.reach) * near(8, sdt);
    this.spread += ((b.attack === 'freeze' && (windup || strike) ? 1 : 0) - this.spread) * near(8, sdt);
    const limp = b.dying || b.phase === 'recover' ? 0.35 : 0;
    const bank = scene.ease(b, 'roll', clamp((b.x - (b.prevX ?? b.x)) * 0.14, -0.3, 0.3), 3) + (b.dying ? dead * 0.35 : 0);
    const hit = b.armorHit > 0 ? b.armorHit / 6 : 0;
    const kick = strike && b.attack === 'icefall' ? Math.max(0, 1 - t / 16) : 0;
    pose(this.root, null, c.x, c.y - kick * 10, c.z + hit * 3, 0.2 + Math.sin(b.animTimer * 1.1) * 0.03 + kick * 0.18 - this.raise * 0.05 + dead * 0.3, -bank * 0.6, -bank, s);
    this.hull.copy(this.root);
    const burst = this.open * 1.95 + (b.phase === 'recover' ? Math.sin(time * 23) * 0.012 : 0);
    for (const side of [-1, 1]) {
      const R = side > 0, armM = R ? this.armR : this.armL, foreM = R ? this.foreR : this.foreL, sway = Math.sin(b.animTimer * 1.3 + side) * 0.05;
      pose(R ? this.doorR : this.doorL, this.root, side * HINGE[0] * S, 0, 12 * S, 0, side * burst, 0);
      const lift = mix(-0.42 + sway - limp * 0.7, 1.15, clamp(this.raise, -0.6, 1.3)) * (1 - this.reach) * (1 - this.spread) + this.reach * -0.1 + this.spread * 0.3;
      const forward = mix(0.4, 0.15, clamp(this.raise, 0, 1)) + this.reach * 0.8 - this.spread * 0.2;
      const off = b.dying ? smooth(0.55, 1, dead) * 150 : 0;
      pose(armM, this.root, side * (29 * S + off), (4 * S) - off * 0.5, -2 * S + off * 0.4, 0, side * -forward, side * (lift + off * 0.01));
      const bend = mix(0.75, -0.3, clamp(this.raise, 0, 1)) * (1 - this.reach) + this.reach * 0.75;
      pose(foreM, armM, side * 17 * S, 0, 0, 0, side * -bend * (1 - this.spread * 0.7), side * mix(0.55, 0.35, clamp(this.raise, 0, 1)) * (1 - this.reach));
      spot(this.palms[R ? 1 : 0], foreM, side * 24 * S, 0, 0);
    }
    spot(this.core, this.root, 0, 0, 13.5 * S);

    // ── Ship ──
    const flash = b.flash * 0.02 + (b.dying && b.deathTimer % 8 < 4 ? 0.4 : 0), heat = this.open;
    const lamp = b.oil > 0 ? OIL : bare ? (Math.sin(time * 11) > 0 ? AMBER : FIRE) : COLD;
    let tint = null, amount = 0.3;
    if (b.shocked > 0) { tint = VOLT; amount = 0.4 + Math.random() * 0.5; }
    else if (b.burn > 0) tint = FIRE;
    else if (k > 0) { tint = COLD; amount = k * 0.22; }
    const part = (name, m) => kit.put(name, m, lamp, flash, tint, amount);
    part('whiteHull', this.hull);
    part('whiteDoorR', this.doorR); part('whiteDoorL', this.doorL);
    part('whiteArmR', this.armR); part('whiteArmL', this.armL); part('whiteForeR', this.foreR); part('whiteForeL', this.foreL);
    if (b.tier >= 2) part('whiteHorns', this.hull);
    if (b.tier >= 3) part('whiteCrown', this.hull);
    const beat = 1 + 0.07 * Math.sin(time * (bare ? 15 : 5)), glow = bare ? OPEN : CORE_IDLE;
    pose(_m, this.root, 0, 0, (13.5 - 2.5 * (1 - heat)) * S, time * 1.7, time * 1.1, 0, beat * mix(0.72, 1.12, heat));
    kit.put('whiteCore', _m, glow, b.flash * 0.05);

    // ── Ice ──
    this.drawIce(share, bare, s, hit);

    // ── Light ──
    const { core } = this;
    if (heat > 0.05) openTarget(scene, core, s * (0.75 + heat * 0.5), b.phase === 'recover' ? heat : heat * 0.35);
    else fx.glow(core.x, core.y, core.z + 60 * s, 90 * s, COLD, 0.18 + 0.08 * Math.sin(time * 3));
    scene.light({ x: core.x, y: core.y, z: core.z + 60 }, 0.8 + heat * 2.6 + k * 1.6, heat > 0.3 ? OPEN : COLD);
    this.drawBreath(b, s, k);
    if (windup || strike) this.drawAttack(b, world, s, k, t);
    if (b.burn > 0) scene.drawFlames({ ...c, z: c.z + 60 }, 34, 0.4);
    if (b.dying) {
      fx.glow(c.x, c.y, c.z + 80, b.w * (1 + dead * 2.4), WHITE, dead * dead * 1.3);
      scene.light(c, 2 + dead * 6, GOLD);
    }
  }

  drawIce(share, bare, s, hit) {
    const { scene, kit } = this.art, { fx, sdt } = scene;
    const refrozen = !bare && !this.had, lost = COUNT * (1 - share);
    this.had = !bare;
    for (let i = 0; i < COUNT; i++) {
      const ice = this.ice[i], [on, model, x, y, z, rx, ry, rz, size] = PLATES[i];
      if (refrozen) { ice.on = true; ice.grown = 0; ice.wait = (COUNT - i) * 0.035; ice.fall = 0; }
      if (ice.on) {
        pose(_m, this[on], x * S, y * S, z * S, rx, ry, rz, size);
        if (lost >= i + 1 || bare) { // lets go of the hull
          ice.on = false;
          ice.fall = 1;
          _m.decompose(ice.at, ice.turn, _sc);
          ice.size = _sc.x;
          const out = bare ? 210 : 80;
          ice.v.set(ice.at.x - this.core.x, ice.at.y - this.core.y + 30, 70).normalize().multiplyScalar(out * (0.7 + Math.random() * 0.6));
          ice.v.z *= 0.35;
          fx.glow(ice.at.x, ice.at.y, ice.at.z + 20, 120 * s, ICE, 0.9);
        } else {
          if (ice.wait > 0) ice.wait -= sdt; else ice.grown = Math.min(1, ice.grown + sdt * 1.5);
          if (ice.grown <= 0) continue;
          // Cracks spread through every plate, fastest through the next ones to go
          const crack = clamp((1 - share) * 0.75 + smooth(5, 0, i - lost) * 0.55, 0, 1);
          kit.put(MODEL[model], _m, _accent.setRGB(crack, ice.grown, 0), hit * 0.22);
          if (ice.grown < 1) { spot(_v, _m, 0, 0, 0); fx.glow(_v.x, _v.y, _v.z + 14, 80 * s, ICE, (1 - ice.grown) * 0.55); }
          continue;
        }
      }
      if (ice.fall <= 0) continue;
      ice.fall -= sdt * 0.85;
      ice.v.y -= 420 * sdt;
      ice.at.addScaledVector(ice.v, sdt);
      ice.turn.multiply(_qt.setFromEuler(_eu.set(ice.spin.x * sdt * 9, ice.spin.y * sdt * 9, ice.spin.z * sdt * 9)));
      _m.compose(ice.at, ice.turn, _sc.setScalar(ice.size * (0.75 + ice.fall * 0.25)));
      kit.put(MODEL[model], _m, _accent.setRGB(1, clamp(ice.fall * 1.6 + 0.2, 0, 1), 0));
    }
  }

  // Cold air rolls off the ice, hot air off the bare reactor
  drawBreath(b, s, k) {
    const { scene } = this.art, { fx, time } = scene, bare = b.armor <= 0, press = b.attack === 'icefall' ? k : 0;
    for (const side of [-1, 1]) {
      spot(_v, this.root, side * 8 * S, 29 * S, -27 * S);
      for (let i = 0; i < 3; i++) {
        const t = (time * (0.5 + press) + i / 3 + side * 0.2) % 1, d = (26 + t * 60) * s * (1 + press * 0.6);
        fx.add(FX.SMOKE, _v.x + side * t * 16, _v.y + t * (56 + press * 130) * s, _v.z - 6, d, d, bare ? STEAM : MIST, 0.34 + press * 0.3, t, 0, side + i * 0.37);
      }
      if (bare) continue;
      spot(_v, this.root, side * 26 * S, -8 * S, 4 * S);
      const t = (time * 0.35 + side * 0.25 + 0.5) % 1, d = (50 + t * 60) * s;
      fx.add(FX.SMOKE, _v.x, _v.y - t * 60 * s, _v.z, d, d, MIST, 0.24, t, 0, side * 3);
    }
  }

  drawAttack(b, world, s, k, t) {
    const { scene } = this.art, { fx, time } = scene, { palms, core } = this;
    const power = b.phase === 'windup' ? k : Math.max(0, 1 - t / 26);
    if (b.attack === 'icefall') {
      // Presses on the sky: light runs up from both fists and spreads out overhead
      const top = core.y + 210 * s;
      for (const p of palms) {
        fx.glow(p.x, p.y, p.z + 10, (50 + power * 80) * s, ICE, 0.4 + power * 0.8);
        _v.set(p.x * 0.92 + core.x * 0.08, top, p.z);
        fx.beam(p, _v, (8 + power * 12) * s, COLD, power * 0.8);
        for (let i = 0; i < 4; i++) {
          const u = (time * 1.9 + i / 4) % 1;
          fx.add(FX.RING, mix(p.x, _v.x, u), mix(p.y, _v.y, u), p.z, (24 + u * 70) * s, (9 + u * 24) * s, ICE, power * (1 - u), 0.35);
        }
      }
      for (let i = 0; i < 3; i++) {
        const u = (k + i / 3) % 1, w = (120 + u * 460) * s;
        fx.add(FX.RING, core.x, top + 6, core.z, w, w * 0.2, ICE, power * (1 - u) * 1.2, 0.3);
      }
      fx.glow(core.x, top + 10, core.z - 10, 380 * s, COLD, power * 0.35);
    } else if (b.attack === 'aimed') {
      spot(_u, this.root, 0, 6 * S, 42 * S);
      this.muzzles = this.muzzles || [palms[0], palms[1], _u];
      for (const p of this.muzzles) fx.glow(p.x, p.y, p.z + 8, (26 + power * 60) * s, DANGER, 0.3 + power * 0.8);
      if (b.phase === 'windup') { aimWarning(scene, b, DANGER, this.muzzles); gather(scene, _u, s * 0.8, DANGER, k); }
    } else if (b.attack === 'freeze') {
      // A beam from each fist to every piece of sky it is about to freeze
      const zones = world ? world.dangers : [];
      let n = 0;
      for (const d of zones) {
        if (d.type !== 'frost') continue;
        _v.set(X(d.x), d.alt, Z(d.y) - 60);
        this.coldBeam(palms[X(d.x) < core.x ? 0 : 1], _v, s, power, n++);
      }
      if (!world) for (let i = 0; i < 4; i++) { // spreads over the corridor
        _v.set((i - 1.5) * 105, i % 2 ? 195 : 65, -60);
        this.coldBeam(palms[i < 2 ? 0 : 1], _v, s, power * 0.7, n++);
      }
      for (const p of palms) { fx.glow(p.x, p.y, p.z + 10, (60 + power * 90) * s, COLD, 0.5 + power * 0.7); fx.glow(p.x, p.y, p.z + 14, 34 * s, WHITE, power); }
    }
  }
  coldBeam(from, to, s, power, i) {
    const { fx, time } = this.art.scene, reach = clamp(power * 2.4, 0, 1);
    _w.lerpVectors(from, to, reach);
    fx.beam(from, _w, (16 + 5 * Math.sin(time * 21 + i)) * s, COLD, power * 0.45);
    fx.beam(from, _w, 4 * s, WHITE, power * 0.7);
    for (let j = 0; j < 4; j++) { // frost carried along it
      const u = (time * 1.4 + j / 4 + i * 0.13) % 1;
      if (u > reach) continue;
      _w.lerpVectors(from, to, u);
      fx.add(FX.SMOKE, _w.x, _w.y, _w.z, 26 + u * 34, 26 + u * 34, MIST, power * 0.4, 0.2 + u * 0.5, 0, i + j * 0.3);
    }
  }
}
