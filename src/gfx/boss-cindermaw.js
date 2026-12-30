// ── Cindermaw ── an armoured lava worm the size of a train. The head flies, the body
// follows wherever the head went: through the sky, past your ship, down into the rock.

import * as THREE from 'three';
import { loft, turned, box, cyl, ball, ring, hash3 } from './models.js';
import { FX } from './fx.js';
import {
  sculpt, fin, joint, pose, face, spot, openTarget, gather, clamp, mix, smooth, near, TAU, X, Z,
  SCORCHED, GEM, WHITE, OPEN, GOLD, FIRE, LAVA, HOT, DANGER, OIL, VOLT, DUST, SOOT, tone,
} from './boss-parts.js';
import { WORLD_ALT } from '../constants.js';
import { BOSS } from '../gameconfig.js';

const S = 2; // scene units per drafting unit, for the smallest of the three sizes
const PLATE = SCORCHED, BLACK = { ...SCORCHED, color: '#2c2322', rough: 0.55 }, BRASS = { ...SCORCHED, color: '#a0754c', rough: 0.34 };
const TOOTH = { color: '#c9bfb2', metal: 0.9, rough: 0.26, kind: 3 }, IRON = { color: '#6e6460', metal: 1, rough: 0.34, kind: 3 };
const EMBER = { accent: 1, glow: 1.6, metal: 0, rough: 0.5, kind: 3 }, THROAT = { ...SCORCHED, accent: 1, glow: 0.5, metal: 0, rough: 0.9 };

function head(m) {
  // Skull: a heavy barrel around a funnel of molten rock. The mouth faces -y.
  m.add(turned([[0.01, 27], [9, 26], [17, 21], [22.4, 12], [24.6, 1], [24, -8], [22.4, -14], [20.4, -16.6], [18.6, -15.6], [17.8, -12]], 52), { ...PLATE, scale: [1, 1, 0.92] });
  m.add(inside([[17.9, -12.4], [16.4, -8], [13.4, -1], [9.6, 6], [6, 11], [0.3, 12]], 44), { ...THROAT, scale: [1, 1, 0.92] });
  m.add(turned([[19.6, -17.4], [21.6, -17], [22, -15], [20.4, -14]], 52), { ...TOOTH, color: '#8a7f78', scale: [1, 1, 0.92] });
  // Overlapping scales over brow and cheeks
  for (let row = 0; row < 3; row++) for (let i = 0; i < 9; i++) {
    const a = (i - 4 + (row % 2) * 0.5) * 0.4 + Math.PI / 2, r = [24.6, 25.4, 22.6][row], y = [-8, 3, 14][row];
    const long = [15, 16, 14][row], wide = [5, 5.6, 4.8][row];
    m.add(loft([[-long * 0.55, wide * 0.35, 0.7, 1.4, 3], [-long * 0.35, wide * 0.85, 1.5, 1.6, 3], [0, wide, 1.8, 0.8, 3], [long * 0.45, wide * 0.8, 1.2, -1, 3]], { seg: 14, sub: 2 }), { ...(row === 1 ? BRASS : PLATE), at: [Math.cos(a) * r, y, Math.sin(a) * r * 0.92], rot: [0, -a + Math.PI / 2, 0], shade: 0.8 + hash3(row, i, 1) * 0.4 });
  }
  // Horns sweep back from the brow
  for (const [x, z, l, r] of [[9, 23, 30, 2.8], [17.5, 17, 24, 2.4], [23.4, 6, 18, 2]]) m.add(loft([[-4, r * 1.3, r * 1.2, -1.6, 2.6], [2, r * 1.15, r, 0.4, 2.4], [l * 0.45, r * 0.8, r * 0.7, 4.2], [l, 0.1, 0.1, 5.2]], { seg: 14, sub: 4 }), { ...TOOTH, color: '#4c423f', at: [x, 0, z], rot: [0, 0, -0.3 - (r < 2.5 ? 0.16 : 0)], mirror: true });
  // Tusks at the sides, the widest part of it
  m.add(loft([[8, 2.6, 2.6, 0, 2.6], [0, 3.6, 3.4, 0, 2.8], [-14, 2.8, 2.6, 0.5, 2.6], [-27, 0.2, 0.2, 3]], { seg: 12, sub: 4 }), { ...TOOTH, at: [28.6, 2, -8], rot: [0, 0, 0.2], mirror: true });
  m.add(loft([[14, 2, 3, 0, 4], [6, 5, 6, 0, 4], [-4, 4.6, 5.4, 0, 4], [-8, 3, 4, 0, 4]], { seg: 22, sub: 4 }), { ...BRASS, at: [26, 2, -7.4], mirror: true });
  for (const z of [-10, -4]) m.add(cyl(1, 1, 14, 14), { ...IRON, at: [24, 4, z - 6], rot: [0, 0, 0.12], mirror: true });
  // Eyes: slits in a row on either side
  for (let i = 0; i < 3; i++) {
    const a = 0.98 - i * 0.29, x = Math.cos(a) * 24, z = Math.sin(a) * 22.6;
    m.add(ball(1, 2), { color: '#0c0908', metal: 0.6, rough: 0.4, kind: 3, at: [x, -11.6, z], scale: [3.6, 3.2, 1.9], rot: [0, -a + Math.PI / 2, 0], mirror: true });
    m.add(ball(1, 2), { ...EMBER, glow: 3, at: [x * 1.02, -13.2, z * 1.02], scale: [2.6, 1.9, 1.0], rot: [0, -a + Math.PI / 2, 0], mirror: true });
  }
  for (let i = 0; i < 14; i++) { const a = i / 14 * TAU + 0.2; m.add(ball(0.9, 1), { ...IRON, at: [Math.cos(a) * 21.8, -15.2, Math.sin(a) * 20], kind: 3 }); }
}
// Seen from the inside: a surface of revolution that faces its own axis
function inside(profile, seg) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg), i = g.index.array, p = g.attributes.position;
  // Make sure the first real face looks inward
  const [a, b, c] = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(p, i[k + 6]));
  const n = b.clone().sub(a).cross(c.clone().sub(a));
  if (n.x * a.x + n.z * a.z > 0) for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; }
  return g;
}
// One of six mandibles, hinged at the lip. Closed, their points meet in front like a drill.
function jaw(m) {
  m.add(loft([[3, 7.6, 1.6, 0.6, 3], [0, 9.6, 2.8, 1.2, 3], [-8, 8.8, 3, 1.4, 2.8], [-17, 5.6, 2.4, -2.6, 2.6], [-24, 2.4, 1.5, -9, 2.4], [-28, 0.2, 0.2, -14]], { seg: 20, sub: 4 }), PLATE);
  m.add(loft([[-2, 1.2, 1, 3.6, 3], [-9, 2, 1.7, 4, 2.6], [-18, 1.4, 1.4, -0.4, 2.6], [-24, 0.4, 0.4, -7]], { seg: 18, sub: 5 }), BRASS);
  m.add(loft([[-20, 2.6, 1.6, -5.4, 2.6], [-26, 1.8, 1.2, -11, 2.4], [-33, 0.1, 0.1, -18]], { seg: 14, sub: 5 }), TOOTH);
  for (let i = 0; i < 4; i++) m.add(turned([[0.01, 5 - i * 0.6], [0.6, 3], [1.3, 0], [0.01, -0.6]], 8), { ...TOOTH, at: [7.6 - i * 1.7, -4 - i * 5.2, -0.6 - i * i * 0.9], rot: [-Math.PI / 2, 0, -0.5], mirror: true });
  for (let i = 0; i < 3; i++) m.add(box(1.1, 3.6, 0.7), { ...EMBER, at: [4.6 - i * 0.6, -4 - i * 5.4, 3.9 - i * 1.1], rot: [0.14 * i, 0, 0.12], mirror: true });
  m.add(cyl(1.9, 1.9, 13, 20), { ...IRON, at: [0, 1.6, 0.4], rot: [0, 0, Math.PI / 2] });
}
// A ring of teeth pointing inward: three of these turn against each other
function grinder(m) {
  m.add(turned([[15.6, -1.6], [16.6, -1], [16.6, 1.4], [15.4, 1.6], [14.8, 0]], 44), { ...IRON, color: '#514744' });
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * TAU, long = i % 2 ? 6 : 8;
    m.add(turned([[0.01, long], [0.7, long * 0.62], [1.5, long * 0.2], [1.9, -0.8], [0.01, -1]], 9), { ...TOOTH, at: [Math.cos(a) * 15.2, -0.6, Math.sin(a) * 15.2], rot: [Math.PI / 2, 0, a + Math.PI / 2, 'ZXY'] });
  }
}
function segment(m) { // front is -y, overlapping the one behind it
  m.add(turned([[0.01, -13], [12, -12.4], [14, -10], [14, 9], [12, 12], [0.01, 12.6]], 28), { ...SCORCHED, accent: 1, glow: 0.6 });
  m.add(turned([[13.4, -9.4], [16.6, -8.6], [17.8, -5], [18.6, 2], [19.6, 6.4], [19.2, 8], [17.4, 7.6], [16.4, 3], [14.2, 1]], 34), PLATE);
  for (let i = 0; i < 9; i++) { // scales along the back and flanks
    const a = (i - 4) * 0.42 + Math.PI / 2;
    m.add(loft([[-8, 3, 0.8, 0, 3], [-5, 5, 1.7, 0.8, 3], [3, 5.4, 1.9, 2, 3], [11, 3.4, 1, 3.2, 3]], { seg: 12, sub: 2 }), { ...(i % 2 ? PLATE : BRASS), at: [Math.cos(a) * 17.8, 0, Math.sin(a) * 17.8], rot: [0, -a + Math.PI / 2, 0], shade: 0.8 + hash3(i, 3, 1) * 0.4 });
  }
  for (const [a, l] of [[Math.PI / 2, 17], [0.85, 13], [Math.PI - 0.85, 13], [0.1, 11], [Math.PI - 0.1, 11]]) m.add(fin([[-5, 0], [3, 0], [l, l * 0.62], [l * 0.35, l * 0.5]], 2, 0.6), { ...TOOTH, color: '#57493f', at: [Math.cos(a) * 18.6, 0, Math.sin(a) * 18.6], rot: [0, -a + Math.PI / 2, 0] });
  for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * 0.36; for (const [y, r] of [[-3.8, 18.5], [1.8, 19.4]]) m.add(loft([[-2.2, 0.3, 0.3], [-1.2, 2, 0.8], [1.2, 2.4, 0.8], [2.2, 0.3, 0.3]], { seg: 10, sub: 2 }).rotateX(0.17), { ...EMBER, glow: 1.7, at: [Math.cos(a) * r, y, Math.sin(a) * r], rot: [0, -a + Math.PI / 2, 0] }); } // belly vents
}
function tail(m) {
  m.add(turned([[0.01, -12], [13, -11], [15, -7], [12, 6], [7, 20], [2, 34], [0.01, 37]], 30), PLATE);
  for (let i = 0; i < 4; i++) m.add(ring(13.6 - i * 2.8, 0.8, 26), { ...EMBER, at: [0, -2 + i * 7.4, 0], rot: [Math.PI / 2, 0, 0] });
  for (let k = 0; k < 3; k++) for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + k * 0.5; m.add(fin([[-4, 0], [3, 0], [9 - k * 1.6, 7 - k * 1.8]], 1.8, 0.5), { ...TOOTH, color: '#57493f', at: [Math.cos(a) * (13 - k * 3.4), -2 + k * 9, Math.sin(a) * (13 - k * 3.4)], rot: [0, -a + Math.PI / 2, 0] }); }
}
function glob(m) { m.add(ball(5, 3), { ...GEM, crease: 0.9 }); m.add(ball(5.3, 2), { ...BLACK, scale: [1, 0.72, 0.9], crease: 0.03 }); }

export const CINDERMAW_PARTS = {
  cinderHead: [sculpt(head, S), 2], cinderJaw: [sculpt(jaw, S), 12], cinderGrinder: [sculpt(grinder, S), 6],
  cinderSegment: [sculpt(segment, S), 34], cinderTail: [sculpt(tail, S), 2], cinderGlob: [sculpt(glob, S), 8],
};

const N = 14;                    // body segments, the last one is the tail
const GAP = 34;                  // between two of them at the smallest size
const thick = (i) => 1 - 0.5 * Math.pow(i / (N - 1), 1.7);
const ARCH = 1050, RUSH = 35;    // coming up out of the ground: length of the leap, distance per frame
const _m = joint(), _h = joint(), _j = joint(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3(), _d = new THREE.Vector3(), _heat = new THREE.Color();

export class Cindermaw {
  constructor(art) {
    this.art = art;
    this.head = new THREE.Vector3();
    this.dir = new THREE.Vector3(0, 0, 1);
    this.chain = Array.from({ length: N }, () => new THREE.Vector3());
    this.ghost = Array.from({ length: N + 1 }, () => new THREE.Vector3()); // the body of a finished charge, still rushing past
    this.ghostTime = 0;
    this.grown = 1;
    this.leap = Array.from({ length: N + 1 }, () => new THREE.Vector3());
    this.jaw = this.heat = 0;
    this.globs = Array.from({ length: 6 }, () => ({ t: 9, x: 0, z: 0, x0: 0, y0: 0, z0: 0 }));
    this.fresh = true;
    this.lastY = 0;
    this.trail = 0;
  }
  ground(x, z) { const { terrain } = this.art.scene; return terrain.heightAt(x, terrain.scroll - z); }

  draw(b, world) {
    const { scene } = this.art, { fx, time, sdt } = scene, s = b.w / (71.5 * S);
    const windup = b.phase === 'windup', strike = b.phase === 'strike', recover = b.phase === 'recover';
    const k = windup ? 1 - b.phaseTimer / b.phaseLength : 0, t = strike ? b.phaseLength - b.phaseTimer + scene.alpha : 0;
    const dive = strike && b.attack === 'dive', charge = strike && b.attack === 'charge';
    const dead = b.dying ? 1 - b.deathTimer / 120 : 0;

    // Gone past you and back over the horizon: the body still has to follow
    if (!this.fresh && b.y < this.lastY - 300) {
      this.ghost[0].copy(this.head);
      this.chain.forEach((p, i) => this.ghost[i + 1].copy(p));
      this.ghostTime = 0.45;
      this.grown = 0; // out on the horizon only the head shows until the old body is gone
      this.fresh = true;
    }
    this.lastY = b.y;

    // ── Head ──
    const c = scene.center(b);
    if (Math.abs((b.prevY ?? b.y) - b.y) > 200) c.z = Z(b.y + b.h / 2);
    c.y += 120 * (1 - smooth(-120, 80, b.y)) * (b.entered ? 0 : 1);
    const calm = b.phase === 'idle' || recover || (windup && b.attack !== 'charge');
    if (calm) { c.x += Math.sin(time * 1.1) * 7; c.y += Math.sin(time * 1.7) * 6; }
    if (windup && b.attack === 'charge') { c.z -= smooth(0, 0.8, k) * 70; c.x += Math.sin(time * 47) * k * 3; } // draws back
    if (windup && b.attack === 'spit') c.y += Math.sin(k * Math.PI) * 18;
    if (b.dying) { c.x += (Math.random() - 0.5) * 12; c.y += (Math.random() - 0.5) * 12; }
    // Under and out of the ground
    let under = b.sink;
    if (dive) under = t < 40 ? smooth(0, 34, t) : t < 128 ? 1 : 1 - smooth(136, 168, t);
    const floor = this.ground(c.x, c.z);
    if (under > 0) {
      const going = dive && t < 60, hop = going ? Math.sin(Math.min(1, t / 26) * Math.PI) * 60 : Math.sin(under * Math.PI) * 30;
      c.y = mix(c.y, floor - 130 * s, under * under) + hop;
      if (going) c.z += Math.sin(under * Math.PI * 0.5) * 70;
      if (dive && t > 32 && t < 128) c.y -= (t - 32) * 15; // hauls the rest of the body down after it
    }
    const aim = _d.set(0, 0, 1);
    if (this.fresh) this.dir.copy(aim);
    else {
      _v.copy(c).sub(this.head);
      const pace = _v.length() / sdt;
      if (dive || under > 0.02) { if (pace > 40 && pace < 6000) aim.copy(_v).normalize(); else aim.copy(this.dir); }
      else if (windup && b.attack === 'spit') aim.set(0, 0.55 * smooth(0, 0.7, k), 1);
      else if (strike && b.attack === 'spit') aim.set(0, 0.5 + 0.25 * Math.max(0, 1 - (t % 12) / 6), 1);
      else if (windup && b.attack === 'charge') aim.set((X(b.aimX) - c.x) / 700, (b.aimAlt - c.y) / 700, 1);
      else aim.set(Math.sin(time * 0.8) * 0.14, -0.05 + Math.sin(time * 1.3) * 0.05, 1);
      if (b.dying) aim.set(Math.sin(time * 9) * 0.5, -0.5 * dead, 1);
    }
    this.dir.lerp(aim.normalize(), near(dive ? 16 : 7, sdt)).normalize();
    this.head.copy(c);
    const surfacing = dive && t >= 128 && !this.risen;
    if (surfacing) { this.fresh = true; this.dir.set(0, 1, 0); } // comes back up through its own hole
    this.risen = dive && t >= 128;
    this.follow(s, charge || (windup && b.attack === 'charge'), dive || under > 0.02, sdt, k);

    // ── Mood ──
    const exposed = recover || b.dying || charge;
    const wide = exposed ? 1 : windup ? (b.attack === 'spit' ? 0.7 : b.attack === 'charge' ? 0.35 + 0.5 * k : 0.2) : strike && b.attack === 'spit' ? 0.62 + 0.3 * Math.max(0, 1 - (t % 12) / 7) : under > 0.3 ? 0 : 0.22 + 0.06 * Math.sin(time * 2.3);
    this.jaw += (wide - this.jaw) * near(9, sdt);
    this.heat += ((exposed ? 1 : windup ? 0.35 + k * 0.5 : 0.22) - this.heat) * near(6, sdt);
    let tint = null, amount = 0.3;
    if (b.shocked > 0) { tint = VOLT; amount = 0.4 + Math.random() * 0.5; }
    else if (b.burn > 0) tint = FIRE;
    else if (windup) { tint = b.attack === 'charge' ? DANGER : LAVA; amount = k * 0.3; }
    this.flash = b.flash * 0.02 + (b.dying && b.deathTimer % 8 < 4 ? 0.4 : 0);
    this.tint = tint; this.amount = amount;
    const beat = 0.85 + 0.15 * Math.sin(time * 9);
    if (b.oil > 0) _heat.copy(OIL); else _heat.copy(LAVA).lerp(HOT, this.heat * 0.6).multiplyScalar((0.35 + this.heat * 1.5) * beat);

    // ── Worm ──
    const showHead = under < 0.97 && this.head.y > floor - 70 * s;
    if (showHead) {
      this.drawHead(this.head, this.dir, s, this.jaw, _heat);
      this.drawThroat(b, s, k, recover, charge);
    }
    if (this.ghostTime <= 0) {
      this.grown = Math.min(1, this.grown + sdt * 2.5);
      this.drawBody(this.head, this.chain, s, dead, charge, this.grown);
    }
    this.fresh = false;
    if (this.ghostTime > 0) this.drawGhost(s);
    if (under > 0.05 && under < 0.95) this.spray(c.x, this.ground(c.x, this.head.z), this.head.z, s, Math.sin(under * Math.PI));

    // ── Attacks ──
    if (b.attack === 'charge' && (windup || charge)) this.drawLane(b, k, charge);
    if (dive) this.drawDive(b, t, s, c);
    if (windup && b.attack === 'dive') this.drawDiveHint(b, k, s, c);
    if (b.attack === 'spit') this.drawSpit(b, world, t, k, s);
    this.drawGlobs(s);
    if (b.burn > 0 && showHead) scene.drawFlames({ ...c, z: c.z + 60 }, 34, 0.4);
    if (b.dying) {
      fx.glow(c.x, c.y, c.z + 80, b.w * (1.2 + dead * 3), WHITE, dead * dead * 1.3);
      scene.light(c, 2 + dead * 6, GOLD);
    }
  }

  // Every segment is pulled along by the one before it, so the body goes where the head went
  follow(s, straight, free, dt, k) {
    const { chain, head, dir } = this, { time } = this.art.scene;
    for (let i = 0; i < N; i++) {
      const p = chain[i], before = i ? chain[i - 1] : _u.copy(head).addScaledVector(dir, -14 * s);
      const gap = GAP * s * (thick(i) * 0.5 + 0.5), u = (i + 1) / N;
      // Where it hangs when nothing pulls: a slow serpent that rises behind the head and dips back to the lava
      const loose = straight ? Math.max(0.12, 1 - k) * 0.5 : 1;
      _w.set(
        head.x + Math.sin(i * 0.62 - time * 1.5) * 118 * s * Math.min(1, u * 2.6) * loose,
        head.y + (Math.sin(Math.min(1, u * 1.5) * Math.PI) * 96 - Math.max(0, u - 0.62) * 420) * s * (straight ? 0.12 : 1) + Math.cos(i * 0.5 - time * 1.2) * 14 * loose,
        head.z - (i + 1) * (straight ? 0.97 : 0.62) * GAP * s,
      );
      if (this.fresh) { p.copy(_w); if (free) p.set(head.x, head.y - (i + 1) * gap, head.z); continue; }
      if (!free) p.lerp(_w, near(straight ? 9 : 4.2 / (1 + i * 0.05), dt));
      _v.copy(before).sub(p);
      const d = _v.length() || 1;
      p.addScaledVector(_v, (d - gap) / d);
    }
  }

  drawHead(at, dir, s, jaw, heat, roll = 0) {
    const { scene, kit } = this.art, { time } = scene;
    if (!this.clear(_v.copy(at), 60 * s)) return;
    face(_h, _v.x, _v.y, _v.z, dir.x, dir.y, dir.z, roll + Math.sin(time * 0.9) * 0.06, s);
    kit.put('cinderHead', _h, heat, this.flash, this.tint, this.amount);
    for (let i = 0; i < 6; i++) {
      const a = (i + 0.5) / 6 * TAU;
      // Out along its own direction, then swung open around the lip
      _j.makeRotationZ(a - Math.PI / 2);
      pose(_m, null, 0, 20.4 * S * 0.96, 15 * S, -mix(-0.12, 1.12, jaw) + Math.sin(time * 13 + i) * 0.02, 0, 0, 1);
      _m.premultiply(_j).premultiply(_h);
      kit.put('cinderJaw', _m, heat, this.flash, this.tint, this.amount);
    }
    for (let i = 0; i < 3; i++) {
      pose(_m, _h, 0, 0, (11 - i * 7) * S, 0, 0, time * (i % 2 ? -3.4 : 2.6) * (1 + jaw), 1.08 - i * 0.24, 1.0 - i * 0.22, 1);
      kit.put('cinderGrinder', _m, heat, this.flash);
    }
    spot(this.mouth = this.mouth || new THREE.Vector3(), _h, 0, 0, 12 * S);
  }

  drawThroat(b, s, k, recover, charge) {
    const { scene } = this.art, { fx, time } = scene, { mouth, heat } = this;
    if (mouth.z > scene.nearest) return;
    const gulp = 0.85 + 0.15 * Math.sin(time * 13);
    fx.glow(mouth.x, mouth.y, mouth.z, (62 + heat * 62) * s * gulp, LAVA, 0.35 + heat * 0.75);
    fx.glow(mouth.x, mouth.y, mouth.z + 4, (24 + heat * 34) * s * gulp, HOT, 0.3 + heat * 0.8);
    if (recover && !b.dying) openTarget(scene, _u.set(mouth.x, mouth.y, mouth.z + 24 * s), s * 0.95, smooth(0, 0.6, this.jaw));
    // Embers and drool
    for (let i = 0; i < 5; i++) {
      const u = (time * (0.7 + heat * 0.8) + i * 0.2) % 1, a = i * 2.4 + Math.floor(time * 0.7 + i * 0.2) * 1.3;
      fx.glow(mouth.x + Math.cos(a) * (10 + u * 34) * s, mouth.y + (Math.sin(a) * 12 - u * u * 70) * s, mouth.z + 20 + u * 20, (15 - u * 9) * s, u < 0.5 ? HOT : LAVA, (1 - u) * (0.5 + heat));
    }
    if (charge) { // rams a wall of hot air ahead of it
      fx.add(FX.RING, mouth.x, mouth.y, mouth.z + 40, b.w * 1.25, b.w * 1.1, HOT, 0.8, 0.25);
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU + time * 3;
        _v.set(mouth.x + Math.cos(a) * 66 * s, mouth.y + Math.sin(a) * 56 * s, mouth.z - 10);
        _w.set(_v.x + Math.cos(a) * 26 * s, _v.y + Math.sin(a) * 26 * s, mouth.z - 190);
        fx.beam(_w, _v, 9 * s, FIRE, 0.7);
      }
      scene.shake(clamp(3.4 - Math.abs(mouth.z) / 240, 0, 3));
    }
    scene.light({ x: mouth.x, y: mouth.y, z: mouth.z + 50 }, 0.9 + heat * 2.4, recover ? OPEN : LAVA);
  }

  drawBody(first, list, s, dead, fast, grown = 1) {
    const { scene, kit } = this.art, { fx, time } = scene;
    for (let i = 0; i < N; i++) {
      const p = list[i], before = i ? list[i - 1] : first;
      if (p.y < this.ground(p.x, p.z) - 60 * s) continue; // inside the rock
      _d.copy(before).sub(p);
      _v.copy(p);
      if (dead > 0) { // comes apart from the tail up
        const loose = smooth(0, 0.35, dead * 1.35 - (1 - i / N) * 0.9);
        if (loose >= 1) continue;
        _v.x += Math.sin(i * 7.1) * 90 * loose; _v.y -= loose * loose * 120;
        if (loose > 0) fx.add(FX.FIRE, _v.x, _v.y, _v.z + 30, 120 * s, 120 * s, LAVA, 0.9, loose, 0, i);
      }
      if (!this.clear(_v, 44 * s * thick(i))) continue;
      const size = s * thick(i) * smooth(0, 0.5, grown * 1.5 - i / N);
      if (size < 0.02) continue;
      face(_m, _v.x, _v.y, _v.z, _d.x, _d.y, _d.z, Math.sin(i * 0.5 - time * 0.8) * 0.12, size);
      kit.put(i === N - 1 ? 'cinderTail' : 'cinderSegment', _m, _heat, this.flash, this.tint, this.amount);
      if (_v.z < scene.nearest) fx.glow(_v.x, _v.y - 26 * size, _v.z, 92 * size, LAVA, 0.12 + this.heat * 0.28);
      if (fast && i % 2) fx.segment(FX.FLAME, _w.set(_v.x, _v.y + 36 * size, _v.z - 150), _u.set(_v.x, _v.y + 30 * size, _v.z), 34 * size, FIRE, 0.55, i);
    }
  }
  // Bends the path around the lens, so it thunders past instead of through the camera. False: out of sight.
  clear(p, radius) {
    const { camera } = this.art.scene.stage, eye = camera.position;
    if (p.z > eye.z + 90) return false;
    const close = smooth(eye.z - 420, eye.z - 60, p.z);
    if (close <= 0) return true;
    const dx = p.x - eye.x, dy = p.y - eye.y, d = Math.hypot(dx, dy) || 1, need = radius + 34;
    if (d < need) { const push = (need - d) * close / d; p.x += dx * push; p.y += (Math.abs(dy) < 1 ? 1 : dy) * push; }
    return true;
  }

  // Marks belong right at your ship. From the cockpit that is behind the lens, so there they stand ahead.
  plane(outside, cockpit) { return this.art.scene.outside ? outside : cockpit; }

  drawGhost(s) {
    const { scene } = this.art, { ghost } = this;
    this.ghostTime -= scene.sdt;
    for (const p of ghost) p.z += 1800 * scene.sdt;
    this.drawBody(ghost[0], ghost.slice(1), s, 0, true);
    scene.shake(2.4);
  }

  // ── Charge ── a tube down the canyon at the height it will come through
  drawLane(b, k, coming) {
    const { fx, time } = this.art.scene, locked = coming || b.phaseTimer <= BOSS.aimLockFrames;
    const x = X(b.aimX), y = b.aimAlt, w = b.w * 0.8 + 26, h = (b.vh + 12) * 2 + 10, far = coming ? this.head.z + 60 : this.head.z + 90;
    const blink = locked && Math.floor(time * 16) % 2 ? 1 : 0.62, color = locked ? DANGER : ORANGE_RED, on = coming ? 1 : 0.35 + k * 0.65;
    const plane = this.plane(-8, -190), last = plane + 12;
    if (this.head.z > plane - 50 && coming) return; // it is here
    for (let i = 0; i < 9; i++) { // hoops rush along it, toward you
      const u = (i + (time * 2.6) % 1) / 9, z = mix(far, last, u);
      if (z < far || z > last) continue;
      fx.add(FX.RING, x, y, z, w, h, color, on * (0.45 + u * 0.75), 0.6);
    }
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { // four rails
      _v.set(x + dx * w * 0.36, y + dy * h * 0.36, far); _w.set(x + dx * w * 0.36, y + dy * h * 0.36, last);
      fx.beam(_v, _w, locked ? 5 : 3.5, locked && blink === 1 ? WHITE : color, on * blink * (dy > 0 ? 0.6 : 0.85));
    }
    // The hole it will punch, right where you fly
    fx.add(FX.DARK, x, y, plane - 6, w, h, SOOT, 0.34 * on);
    fx.add(FX.RING, x, y, plane, w * 1.04, h * 1.04, locked ? WHITE : color, 1.5 * on * blink, 0.62);
    fx.add(FX.RING, x, y, plane - 1, w * (1.9 - k * 0.86), h * (1.9 - k * 0.86), color, coming ? 0 : k, 0.5);
    for (let i = 0; i < 3; i++) { // arrows driving into it from the horizon
      const z = mix(far, plane - 12, (time * 1.5 + i / 3) % 1), a = 0.7 * on;
      for (const side of [-1, 1]) { _v.set(x + side * w * 0.26, y - h * 0.1, z - 60); _w.set(x, y - h * 0.1, z); fx.beam(_v, _w, 10, color, a); }
    }
    if (!coming) gather(this.art.scene, this.mouth, 0.8, DANGER, k);
  }

  // ── Dive ──
  drawDiveHint(b, k, s, c) { // looks down first, the rock below starts to glow
    const { fx } = this.art.scene, y = this.ground(c.x, c.z);
    fx.glow(c.x, y + 14, c.z + 60, 260 * s * k, LAVA, 0.8 * k);
    _v.set(c.x, y, c.z + 60);
    fx.beam(this.mouth, _v, 22 * s, LAVA, 0.35 * k);
  }
  drawDive(b, t, s, c) {
    const { scene } = this.art, { fx, time } = scene, x = X(b.aimX), half = BOSS.diveHalf;
    const locked = t >= 76, hole = c.z + 70, at0 = this.plane(0, -150);
    if (t > 22 && t < 98) {
      // A crack runs through the canyon floor from its hole to the spot right below you
      const run = smooth(22, 58, t), tip = mix(hole, at0, run), flicker = locked ? (Math.floor(t / 2) % 2 ? 1.5 : 0.8) : 1;
      let had = false;
      for (let i = 0; i <= 16; i++) {
        const u = i / 16, z = mix(hole, at0, u);
        if (z > tip) break;
        const px = mix(c.x, x, smooth(0, 0.8, u)) + Math.sin(z * 0.034) * 16 * (1 - u), py = this.ground(px, z) + 7;
        _w.set(px, py, z);
        if (had) {
          fx.shadow(_v, _w, (46 + u * 40) * s, 0.75, 0, i * 0.3);
          fx.beam(_v, _w, (24 + u * 26) * s, LAVA, 0.9 * flicker);
          fx.beam(_v, _w, (7 + u * 8) * s, HOT, 1.1 * flicker);
        }
        if (i % 2 === 0) { // dust thrown up along it
          const v = (time * 1.3 + i * 0.37) % 1, d = (50 + v * 80) * s;
          fx.add(FX.SMOKE, px, py + 12 + v * 46, z, d, d, DUST, 0.6, v, 0, i * 0.7);
        }
        _v.copy(_w); had = true;
      }
      const ty = this.ground(mix(c.x, x, run), tip);
      fx.glow(_v.x, _v.y + 12, _v.z, 170 * s, LAVA, 1);
      scene.light({ x: _v.x, y: ty + 40, z: tip }, 3, LAVA);
      scene.shake(0.8 + run * (locked ? 2.6 : 1.4));
      // The wall of heat it will come up through: edges exactly as wide as the hit
      if (run > 0.35) {
        const on = smooth(0.35, 0.9, run), color = locked ? DANGER : ORANGE_RED, low = this.ground(x, at0), high = WORLD_ALT + 90;
        for (const side of [-1, 1]) {
          _v.set(x + side * half, low, at0); _w.set(x + side * half, high, at0);
          fx.beam(_v, _w, locked ? 11 : 6, locked && flicker > 1 ? WHITE : color, on * flicker);
        }
        _v.set(x, low, at0 - 4); _w.set(x, high, at0 - 4);
        fx.beam(_v, _w, half * 2.5, color, on * (locked ? 0.42 : 0.22));
        for (let i = 0; i < 12; i++) { // sparks and arrows rise inside it
          const u = (time * (locked ? 1.9 : 1) + i * 0.083) % 1, px = x + Math.sin(i * 5.3) * half * 0.85;
          fx.glow(px, mix(low, high, u), at0 - 2 + (i % 3) * 4, 15, HOT, on * (1 - u) * 1.3);
        }
        for (let i = 0; i < 4; i++) {
          const y = mix(-40, high, (time * 1.1 + i / 4) % 1);
          for (const side of [-1, 1]) { _v.set(x + side * half * 0.62, y - 34, at0); _w.set(x, y, at0); fx.beam(_v, _w, 9, color, on * 0.9 * flicker); }
        }
      }
    }
    if (t < 95) return;
    // Up through everything in one leap, over the top and back into the rock ahead
    const went = (t - 95) * RUSH, big = half / (18.6 * S), low = this.ground(x, at0) - 40, gap = GAP * big * 0.86;
    if (went - N * gap < ARCH) {
      const at = (out, d) => {
        const rise = 300 - low;
        if (d < rise) return out.set(x, low + d, at0);
        const a = (d - rise) / 128;
        if (a < Math.PI) return out.set(x, 300 + Math.sin(a) * 128, at0 - 128 + Math.cos(a) * 128);
        return out.set(x, 300 - (a - Math.PI) * 128, at0 - 256);
      };
      for (let i = 0; i <= N; i++) at(this.leap[i], went - i * gap - 30);
      at(_w, went + 6); at(_u, went - 12);
      if (this.leap[0].y > this.ground(x, this.leap[0].z) - 90) {
        const mouth = _mouth.copy(this.mouth || c);
        this.drawHead(this.leap[0], _d.copy(_w).sub(_u).normalize(), big * 0.86, 0.8, _heat, time * 2);
        this.mouth.copy(mouth);
        fx.glow(_w.x, _w.y, _w.z + 40, 220, LAVA, 0.8);
      }
      this.drawBody(this.leap[0], this.leap.slice(1), big * 0.92, 0, false);
    }
    const age = (t - 95) / 40;
    if (age < 1.2) { // fountain of rock and fire
      const y = this.ground(x, at0);
      this.spray(x, y + 20, at0, 1.6, Math.max(0, 1.1 - age));
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
        _v.set(x + side * (half + 12 + i * 16), y + (340 - i * 90) * Math.min(1, age * 5), at0 - 12); _w.set(x + side * (half - 14), y - 10, at0 - 6);
        fx.segment(FX.FLAME, _v, _w, 52 - i * 8, LAVA, 1.3 * Math.max(0, 1 - age), i + side);
      }
      if (t < 129) for (const side of [-1, 1]) { _v.set(x + side * half, y, at0 + 2); _w.set(x + side * half, WORLD_ALT + 90, at0 + 2); fx.beam(_v, _w, 9, DANGER, 0.7); }
      scene.light({ x, y: 60, z: at0 + 10 }, 7 * Math.max(0, 1 - age), LAVA);
      scene.shake(5 * Math.max(0, 1 - age));
    }
  }
  // Rock and smoke thrown up where it breaks the ground
  spray(x, y, z, s, power) {
    const { fx, time } = this.art.scene;
    for (let i = 0; i < 7; i++) {
      const u = (time * 1.6 + i / 7) % 1, a = i * 2.4, out = (34 + u * 70) * s, d = (70 + u * 90) * s;
      fx.add(FX.SMOKE, x + Math.cos(a) * out, y + 10 + u * (70 + (i % 3) * 40) * s, z + Math.sin(a) * out * 0.5, d, d, DUST, 0.8 * power, u, 0, i * 0.4);
      fx.glow(x + Math.cos(a * 1.7) * out * 1.3, y + (Math.sin(u * Math.PI) * (110 + (i % 3) * 50)) * s, z + 10, (22 - u * 12) * s, i % 2 ? HOT : LAVA, power * (1 - u) * 1.4);
    }
    fx.glow(x, y + 10, z + 10, 230 * s, LAVA, power);
  }

  // ── Spit ── lava lobbed high over its back, onto the ground you are about to fly over
  drawSpit(b, world, t, k, s) {
    const { scene } = this.art, { fx } = scene;
    if (b.phase === 'windup') { fx.glow(this.mouth.x, this.mouth.y, this.mouth.z + 12, (40 + k * 120) * s, HOT, k); gather(scene, this.mouth, s * 0.7, LAVA, k); return; }
    if (b.phase !== 'strike') return;
    const shot = Math.floor((t - 1) / 12);
    if (shot === this.shot || shot >= 3 + b.tier) return;
    this.shot = shot;
    const g = this.globs[shot % this.globs.length], springs = world ? world.dangers.filter(d => d.type === 'geyser' && d.warn > 0) : [];
    const goal = springs[springs.length - 1];
    g.t = 0; g.goal = goal || null;
    g.x0 = this.mouth.x; g.y0 = this.mouth.y; g.z0 = this.mouth.z;
    g.x = goal ? X(goal.x) : shot === 0 ? X(b.aimX) : (Math.random() - 0.5) * 400;
    g.z = Z(goal ? goal.y : -80 - shot * 90);
  }
  drawGlobs(s) {
    const { scene, kit } = this.art, { fx, time, sdt } = scene;
    if (this.art.boss.phase !== 'strike') this.shot = -1;
    for (const g of this.globs) {
      if (g.t > 1.35) continue;
      g.t += sdt * 1.05;
      if (g.goal) g.z = Z(g.goal.y); // the ground it falls on is moving
      const u = Math.min(1, g.t), y1 = this.ground(g.x, g.z), x = mix(g.x0, g.x, u), z = mix(g.z0, g.z, u), y = mix(g.y0, y1, u) + Math.sin(u * Math.PI) * 330;
      if (g.t < 1) {
        const near = 1 + u * 0.9; // stays readable as it flies away
        pose(_m, null, x, y, z, time * 6, time * 4, 0, 1.5 * s * near);
        kit.put('cinderGlob', _m, _glob.copy(LAVA).multiplyScalar(1.6));
        fx.glow(x, y, z + 14, 84 * s * near, LAVA, 0.9);
        const v = Math.max(0, u - 0.07);
        _v.set(mix(g.x0, g.x, v), mix(g.y0, y1, v) + Math.sin(v * Math.PI) * 330, mix(g.z0, g.z, v)); _w.set(x, y, z);
        fx.segment(FX.FLAME, _v, _w, 42 * s * near, LAVA, 1, g.x);
      } else {
        const a = (g.t - 1) / 0.35;
        fx.add(FX.FIRE, g.x, y1 + 20, g.z + 10, 220 * (0.5 + a), 190 * (0.5 + a), LAVA, 1, a, 0, g.x);
        fx.glow(g.x, y1 + 12, g.z + 10, 300, LAVA, 1 - a);
      }
    }
  }
}
const _mouth = new THREE.Vector3(), _glob = new THREE.Color(), ORANGE_RED = tone('#ff6a1f');
