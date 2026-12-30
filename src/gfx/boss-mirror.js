// ── The Mirror ── blades of mirror glass around a prism. It rearranges itself for every
// attack, and splits into three. Only one of the three has a warm heart.

import * as THREE from 'three';
import { Model, plate, loft, turned, box, cyl, ball, ring, hash3 } from './models.js';
import { FX } from './fx.js';
import {
  sculpt, clutter, joint, pose, spot, aimWarning, gather, openTarget, clamp, mix, smooth, near, TAU,
  MIRROR, GEM, WHITE, OPEN, GOLD, FIRE, VIOLET, OIL, VOLT, tone,
} from './boss-parts.js';

const S = 2; // scene units per drafting unit, for the smallest of the three sizes
const CHROME = { color: '#b9bccb', metal: 1, rough: 0.16, kind: 3 }, DARK = { color: '#2a2440', metal: 0.9, rough: 0.36, kind: 3 }, INK = { color: '#14101f', metal: 0.8, rough: 0.5 };
const GLOW = { accent: 1, glow: 1.5, metal: 0, rough: 0.4, kind: 3 };
const PINK = tone('#ff7ad9'), WARM = tone('#ffb48c'), PALE = tone('#b9a8ff'), CHILL = tone('#8fd0ff');

// A long blade standing on its root, y up, its mirror side toward +z
const EDGE = [[0, 1.6], [3, 3.6], [8, 5.4], [14, 5.6], [21, 3.9], [27, 1.4], [30, 0.1]];
const widthAt = (y) => { for (let i = 1; i < EDGE.length; i++) if (y <= EDGE[i][0]) return mix(EDGE[i - 1][1], EDGE[i][1], (y - EDGE[i - 1][0]) / (EDGE[i][0] - EDGE[i - 1][0])); return 0.1; };
function blade() {
  const m = new Model(), outline = [...EDGE.map(([y, w]) => [w, y]), ...EDGE.slice(0, -1).reverse().map(([y, w]) => [-w, y])];
  m.add(plate(outline, 1.5, 0.5), CHROME);
  // Mirror tiles, each set at its own slight angle: together they bulge like a lens
  for (const side of [1, -1]) {
    const pos = [], ROWS = 13, COLS = 4;
    const at = (r, c) => { const y = 1.6 + r / ROWS * 27, u = c / COLS * 2 - 1; return [u * (widthAt(y) - 0.7), y, side * (0.86 + (1 - u * u) * 1.25 * Math.min(1, widthAt(y) / 4))]; };
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const [p, q, s, t] = [at(r + 0.06, c + 0.05), at(r + 0.06, c + 0.95), at(r + 0.94, c + 0.95), at(r + 0.94, c + 0.05)], lift = (hash3(r, c, side) - 0.35) * 0.7;
      const mid = [(p[0] + s[0]) / 2 + (hash3(r, c, 5) - 0.5) * 0.8, (p[1] + s[1]) / 2 + (hash3(r, c, 6) - 0.5), (p[2] + s[2]) / 2 + side * (0.25 + lift * 0.5)];
      for (const [a, b] of [[p, q], [q, s], [s, t], [t, p]]) side > 0 ? pos.push(...a, ...b, ...mid) : pos.push(...b, ...a, ...mid);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    m.add(g, MIRROR);
  }
  // Joint at the root and a line of light down the spine
  m.add(turned([[0.01, -2.6], [2, -2.2], [2.5, 0], [2, 2.4], [0.01, 2.8]], 14), DARK);
  m.add(ring(2.3, 0.3, 14), { ...GLOW, rot: [Math.PI / 2, 0, 0] });
  m.add(loft([[2, 0.3, 0.3, 2.3], [14, 0.34, 0.34, 3], [26, 0.1, 0.12, 1.7]], { seg: 8, sub: 3 }), GLOW);
  return m.build().scale(S, S, S);
}
function frame(m) { // the machine behind the glass, drafted from above: front -y
  const front = { rot: [Math.PI / 2, 0, 0] };
  m.add(ring(12.6, 1.15, 44), { ...CHROME, ...front });
  m.add(ring(12.6, 0.42, 32), { ...GLOW, ...front, at: [0, -1.1, 0] });
  m.add(ring(9.4, 0.7, 32), { ...DARK, ...front, at: [0, 1.4, 0] });
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU, c = Math.cos(a), s = Math.sin(a);
    m.add(box(1.5, 3.4, 2.6), { ...DARK, at: [c * 12.6, 0.4, s * 12.6], rot: [0, -a + Math.PI / 2, 0] });
    m.add(cyl(0.34, 0.34, 4, 10), { ...CHROME, at: [c * 11, 1, s * 11], rot: [0, -a, Math.PI / 2] });
  }
  // Back: a faceted drive section with arms out to the sides
  m.add(loft([[4, 9.6, 9, 0, 2.2], [9, 11, 10, 0, 2.6], [19, 8, 7.4, 0, 2.8], [27, 3.6, 3.4, 0, 2.4]], { seg: 8, sub: 1 }), { ...DARK, crease: 0.03 });
  m.add(loft([[8, 11.4, 1.6, 0, 3], [17, 9.2, 1.4, 0, 3], [25, 4.8, 0.8, 0, 3]], { seg: 16, sub: 3 }), CHROME);
  m.add(loft([[3, 1.6, 2.2, 0, 4], [8, 2.6, 3, 0, 4], [15, 1.6, 2, 0, 4]], { seg: 14, sub: 3 }), { ...CHROME, at: [18, 0, 0], mirror: true });
  m.add(plate([[9, 7], [22, 5], [38, 9], [40, 12], [36, 13], [20, 14], [9, 17]], 2, 0.7), { ...DARK, mirror: true });
  m.add(plate([[14, 8.4], [23, 7], [36, 10], [35, 11], [22, 9.4], [14, 11]], 2.6, 0.4), { ...CHROME, mirror: true });
  m.add(turned([[2.4, 4], [3, 1], [2.6, -2], [1.9, -2], [2, 0.4], [0.01, 1]], 26), { ...CHROME, at: [5, 27, 0], rot: [0, 0, Math.PI], mirror: true });
  m.add(turned([[1.9, -1.4], [0.01, -0.6]], 24), { ...GLOW, at: [5, 28, 0], rot: [0, 0, Math.PI], mirror: true });
  m.add(ball(1.2, 2), { ...GLOW, glow: 2.4, at: [39, 10.4, 0], mirror: true });
  clutter(m, 41, 16, [3, 9, 9, 20], 8.4, INK, 0.6);
}
function prism() { // two long pyramids base to base, cut like a stone
  const m = new Model();
  for (const [seg, r, h, waist] of [[6, 7.4, 13.5, 3.2]]) {
    const g = new THREE.LatheGeometry([[0.01, -h], [r * 0.62, -waist - 3.4], [r, -waist], [r, waist], [r * 0.62, waist + 3.4], [0.01, h]].map(([x, y]) => new THREE.Vector2(x, y)), seg);
    m.add(g, GEM);
  }
  for (const y of [-3.3, 3.3]) m.add(ring(7.3, 0.3, 6), { ...CHROME, at: [0, y, 0], rot: [Math.PI / 2, 0, 0] });
  return m.build().scale(S, S, S);
}
function tile() { // small loose mirrors
  const m = new Model();
  m.add(new THREE.CylinderGeometry(2.3, 2.3, 0.7, 6).rotateX(Math.PI / 2), CHROME);
  for (const side of [1, -1]) m.add(new THREE.CylinderGeometry(side > 0 ? 0.6 : 2, side > 0 ? 2 : 0.6, 0.6, 6).rotateX(Math.PI / 2), { ...MIRROR, at: [0, 0, side * 0.6] });
  return m.build().scale(S, S, S);
}

const BLADES = 12, TILES = 16;
export const MIRROR_PARTS = {
  mirrorFrame: [sculpt(frame, S), 3], mirrorPrism: [prism, 3], mirrorBlade: [blade, BLADES * 3], mirrorTile: [tile, TILES * 3],
};

// Where each blade goes in every formation, six numbers a blade:
// angle around the core (0 up), distance, fold (+ toward you), turn across its arm, twist about its length, length
const FORM = 6;
const formations = {
  star(i, out) { // wide and low, long blades to the sides
    const a = (i + 0.5) / BLADES * TAU, side = Math.sin(a) ** 2;
    out[0] = a; out[1] = 11.5 + side * 4.5; out[2] = 0.32; out[3] = 0; out[4] = 0.3; out[5] = 0.5 + side * 0.46;
  },
  open(i, out) { // folded back like petals: nothing in front of the prism
    formations.star(i, out);
    out[1] += 5; out[2] = -0.55; out[4] = 0; out[5] *= 0.92;
  },
  shut(i, out) { // petals closed over the prism
    formations.star(i, out);
    out[1] *= 0.84; out[2] = 1.05; out[4] = 0; out[5] *= 0.86;
  },
  upright(i, out) { // one tall line, the way the beam will stand
    const up = i < 3 || i > 8, n = up ? (i + 3) % 12 : i - 3, a = up ? 0 : Math.PI, row = Math.floor(n / 2);
    out[0] = a + (n % 2 ? 0.1 : -0.1); out[1] = 9 + row * 12; out[2] = 0; out[3] = 0; out[4] = n % 2 ? 0.7 : -0.7; out[5] = 0.8 - row * 0.12;
  },
  level(i, out) { // one flat line
    formations.upright(i < 6 ? (i + 9) % 12 : i - 3, out);
    out[0] = (i < 6 ? Math.PI / 2 : -Math.PI / 2) + (i % 2 ? 0.08 : -0.08); out[1] *= 1.15;
  },
  hoop(i, out) { // blades end to end in a ring
    out[0] = i / BLADES * TAU; out[1] = 31; out[2] = 0.2; out[3] = Math.PI / 2; out[4] = 0.35; out[5] = 0.56;
  },
};

const _m = joint(), _b = joint(), _root = joint(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _core = new THREE.Vector3(), _light = new THREE.Color();
const _goal = new Float32Array(FORM);
// The short way round
const turn = (from, to) => { let d = (to - from) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

export class Mirror {
  constructor(art) {
    this.art = art;
    this.blades = Float32Array.from({ length: BLADES * FORM }, () => 0);
    this.fresh = true;
    this.spin = 0;
    this.open = 0;
    this.split = 0;
  }

  draw(b) {
    const { scene } = this.art, { fx, time, sdt } = scene, s = b.w / (92 * S);
    const windup = b.phase === 'windup', strike = b.phase === 'strike', recover = b.phase === 'recover';
    const k = windup ? 1 - b.phaseTimer / b.phaseLength : 0, t = strike ? b.phaseLength - b.phaseTimer : 0;
    const dead = b.dying ? 1 - b.deathTimer / 120 : 0, upright = b.sweeps % 2 === 1;

    // ── Formation ──
    const form = recover || b.dying ? 'open' : (windup || strike) && b.attack === 'sweep' ? (upright ? 'upright' : 'level')
      : (windup || strike) && b.attack === 'ring' ? 'hoop' : windup && b.attack === 'mirror' ? 'shut' : 'star';
    const ease = near(form === 'open' ? 7 : 5.5, sdt);
    for (let i = 0; i < BLADES; i++) {
      formations[form](i, _goal);
      const o = i * FORM, L = this.blades;
      if (this.fresh) { L.set(_goal, o); continue; }
      L[o] += turn(L[o], _goal[0]) * ease;
      for (let j = 1; j < FORM; j++) L[o + j] += (_goal[j] - L[o + j]) * ease;
    }
    this.fresh = false;
    this.spin += sdt * (windup ? 1 + k * 9 : strike && b.attack === 'mirror' ? 1.6 : 0.55);
    this.open += ((recover || b.dying ? 1 : 0) - this.open) * near(8, sdt);

    let tint = null, amount = 0.3;
    if (b.shocked > 0) { tint = VOLT; amount = 0.35 + Math.random() * 0.4; }
    else if (b.burn > 0) { tint = FIRE; amount = 0.25; }
    else if (b.oil > 0) { tint = OIL; amount = 0.5; }
    this.tint = tint; this.amount = amount;
    const flash = b.flash * 0.018 + (b.dying && b.deathTimer % 8 < 4 ? 0.35 : 0);

    // ── One, or three of them ──
    if (b.images) {
      this.split += (1 - this.split) * near(5, sdt);
      const at = scene.center(b);
      for (const o of b.images) {
        const c = scene.center(o);
        if (windup) { // peels apart into three before they fly off
          const pull = smooth(0.25, 1, k), side = o.slot - 1;
          c.x = at.x + side * pull * 34 * s + Math.sin(time * 41 + o.slot * 2) * 5 * k; c.y = at.y + Math.cos(time * 37 + o.slot * 2) * 4 * k;
          c.z += side ? -14 : 0;
        }
        const size = mix(1, 0.62, windup ? smooth(0, 1, k) : 1) * s;
        this.drawOne(b, c, size, o, o.real ? flash : 0, dead, k);
      }
      if (windup) gather(scene, at, s, PINK, k);
      return;
    }
    this.split = 0;
    const c = scene.center(b);
    c.y += 170 * s * (1 - smooth(-120, 60, b.y));
    c.y += Math.sin(b.animTimer * 0.8) * 5;
    if (b.dying) { c.x += (Math.random() - 0.5) * 12; c.y += (Math.random() - 0.5) * 12; }
    const arriving = 1 - smooth(-60, 130, b.entered ? 999 : b.y);
    this.drawOne(b, c, s, null, flash, Math.max(dead, arriving * 0.55), k);
    if (b.dying) {
      fx.glow(c.x, c.y, c.z + 80, b.w * (1 + dead * 2.4), WHITE, dead * dead * 1.3);
      scene.light(c, 2 + dead * 6, GOLD);
    }
    if (windup || strike) this.drawAttack(b, s, k, t, upright);
    if (b.burn > 0) scene.drawFlames({ ...c, z: c.z + 60 }, 34, 0.4);
  }

  // image: one of the three, or null for the boss itself. apart: 0 whole, 1 in pieces
  drawOne(b, c, s, image, flash, apart, k) {
    const { scene, kit } = this.art, { fx, time } = scene, { blades, spin, open } = this;
    const copy = image && !image.real, id = image ? image.slot : 0;
    if (image && image.gone > 0) { // burst, then drawn back together
      const g = image.gone / 70;
      apart = g > 0.8 ? smooth(1, 0.8, g) : smooth(0, 0.75, g);
    }
    // Copies are light, not matter: now and then one of them slips out of place for an instant
    const slip = copy && Math.sin(time * 1.9 + id * 2.3) + Math.sin(time * 5.3 + id) > 1.72;
    if (slip) c.x += Math.sin(time * 90) * 7 * s;
    const bank = image ? clamp((image.vx || 0) * 0.05, -0.35, 0.35) : scene.ease(b, 'roll', clamp((b.x - (b.prevX ?? b.x)) * 0.14, -0.3, 0.3), 3);
    pose(_root, null, c.x, c.y, c.z, 0.1 + Math.sin(b.animTimer * 0.9 + id) * 0.05, Math.sin(time * 0.6 + id * 1.7) * 0.16, -bank, s);
    _core.setFromMatrixPosition(_root);

    // The heart: warm and beating in the real one, pale and even in a copy
    const beat = Math.pow(0.5 + 0.5 * Math.sin(time * 5.2), 3), flicker = 0.82 + 0.18 * Math.sin(time * 31 + id * 9) * Math.sin(time * 17);
    if (image) { if (copy) _light.copy(PALE).lerp(CHILL, 0.45).multiplyScalar(0.72 * flicker); else _light.copy(PALE).lerp(CHILL, 0.3 * (1 - beat)).lerp(WARM, 0.1 + beat * 0.62).multiplyScalar(0.7 + beat * 0.42); }
    else if (open > 0.4) _light.copy(OPEN).multiplyScalar(1.1);
    else _light.copy(PINK).lerp(VIOLET, 0.5 + 0.5 * Math.sin(time * 2)).multiplyScalar(0.8 + k * 0.8);
    const shown = 1 - smooth(0.35, 0.8, apart);
    const trim = _trim.copy(copy ? CHILL : image ? PALE : VIOLET).multiplyScalar(slip ? 1.6 : 0.8);
    if (shown > 0.03) {
      pose(_m, _root, 0, 0, (2 + open * 9) * S, 0, spin * 1.4, 0, (0.95 + open * 0.35 + k * 0.12) * shown);
      kit.put('mirrorPrism', _m, _light, flash * 2);
      pose(_m, _root, 0, 0, -4 * S, 0.3, 0, Math.sin(time * 0.7 + id) * 0.1, shown);
      kit.put('mirrorFrame', _m, trim, flash, this.tint, this.amount);
    }

    for (let i = 0; i < BLADES; i++) {
      const o = i * FORM, a = blades[o] + Math.sin(time * 0.5 + i) * 0.03, dist = blades[o + 1], r = (n) => hash3(i, id, n) - 0.5;
      pose(_b, _root, 0, 0, 0, 0, 0, -a);
      // Flies off along its own arm and tumbles
      const far = apart * (46 + r(1) * 40);
      pose(_m, _b, r(2) * apart * 50 * S, (dist + far) * S, (apart * r(3) * 90 - 1) * S, blades[o + 2] + apart * r(4) * 9, 0, blades[o + 3] + apart * r(5) * 9, 1);
      pose(_twist, _m, 0, 0, 0, 0, blades[o + 4] * Math.sin(time * 0.9 + i * 1.3 + id) + (k > 0 && b.attack === 'mirror' ? spin : 0) + apart * 6 * r(6), 0, 1 - apart * 0.45, blades[o + 5] * (1 - apart * 0.45));
      kit.put('mirrorBlade', _twist, trim, flash + (slip ? 0.12 : 0), this.tint, this.amount);
      if (apart < 0.1 && Math.sin(time * 2.1 + i * 2.7 + id) > 0.93) { spot(_v, _twist, 0, 24 * S, 2 * S); fx.glow(_v.x, _v.y, _v.z + 5, 20 * s, WHITE, 0.8); } // a glint off the tip
    }
    for (let i = 0; i < TILES; i++) { // loose mirrors circle the heart
      const a = i / TILES * TAU + spin * (i % 2 ? 0.7 : -0.5), R = (17 + (i % 3) * 3.4 + open * 13 + apart * 60) * S;
      pose(_m, _root, Math.cos(a) * R * 1.35, Math.sin(a) * R * 0.72, (8 + Math.sin(a * 3 + spin) * 5) * S, Math.sin(time + i) * 0.6, Math.cos(time * 1.3 + i * 2) * 0.7, a, (0.8 + (i % 3) * 0.24) * (1 - apart * 0.4));
      kit.put('mirrorTile', _m, trim, flash);
    }

    if (shown < 0.5) { fx.glow(c.x, c.y, c.z + 10, 120 * s, CHILL, 0.5 * (1 - shown)); return; }
    const { x, y, z } = _core;
    fx.glow(x, y, z + 26 * s, (image ? 92 : 104) * s, _light, 0.42);
    if (image) {
      if (!copy) { // it is really there: it lights up the canyon
        fx.glow(x, y, z + 30 * s, (70 + beat * 60) * s, WARM, 0.05 + beat * 0.26);
        scene.light({ x, y, z: z + 50 }, 0.4 + beat * 1.5, WARM);
      }
      return;
    }
    scene.light({ x, y, z: z + 60 }, 0.9 + open * 2.2 + k * 1.6, open > 0.4 ? OPEN : VIOLET);
    if (open > 0.05 && !b.dying) openTarget(scene, _v.set(x, y, z + 22 * S * s), s * 0.95, open);
  }

  drawAttack(b, s, k, t, upright) {
    const { scene } = this.art, { fx, time } = scene, { x, y, z } = _core;
    const power = b.phase === 'windup' ? k : Math.max(0, 1 - t / 40);
    if (b.attack === 'ring') {
      this.muzzle = this.muzzle || [new THREE.Vector3()];
      this.muzzle[0].set(x, y, z + 30 * s);
      const R = 132 * s * (1 + 0.04 * Math.sin(time * 20));
      fx.add(FX.RING, x, y, z + 14, R, R, VIOLET, 0.5 + power, 0.35);
      fx.glow(x, y, z + 30, (70 + power * 80) * s, VIOLET, power * 0.8);
      if (b.phase === 'windup') { aimWarning(scene, b, VIOLET, this.muzzle); gather(scene, _core, s, VIOLET, k); }
      return;
    }
    if (b.attack !== 'sweep') return;
    // Light runs in along the line the beam will take, from both ends to the heart
    const w = upright ? 0 : 1, long = (upright ? 190 : 270) * (0.5 + power * 0.5), hot = 0.35 + power * 0.9;
    _v.set(x - w * long, upright ? y - long : y, z + 16); _w.set(x + w * long, upright ? y + long : y, z + 16);
    fx.beam(_v, _w, (18 + power * 14) * s, PINK, hot * 0.45);
    fx.beam(_v, _w, (3 + power * 3) * s, WHITE, hot);
    for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
      const u = 1 - (time * 1.7 + i / 6) % 1, d = side * u * long;
      fx.glow(x + w * d, upright ? y + d : y, z + 20, (18 + (1 - u) * 34) * s, i % 2 ? PINK : WHITE, power * (1.1 - u));
      _v.set(x + w * (d + side * 22), upright ? y + d + side * 22 : y, z + 18); _w.set(x + w * d + (upright ? 13 : 0), upright ? y + d : y + 13, z + 18);
      fx.beam(_v, _w, 6, PINK, power * (1 - u)); // arrowheads pointing in
      _w.set(x + w * d - (upright ? 13 : 0), upright ? y + d : y - 13, z + 18);
      fx.beam(_v, _w, 6, PINK, power * (1 - u));
    }
    fx.glow(x, y, z + 34, (70 + power * 90) * s, PINK, power * 0.7);
    if (b.phase === 'windup') gather(scene, _core, s, PINK, k);
  }
}
const _trim = new THREE.Color(), _twist = joint();
