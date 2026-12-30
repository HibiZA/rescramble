// ═══════════════════════════════════════════════════════
// DANGER ART - what the landscape throws at you, and the
// freighter and escort of a rescue. Rules: dangers.js and
// encounters.js. Models: danger-models.js. Materials:
// danger-layers.js.
//
// Marks speak one language: a dark patch with bright edges is
// where it will hurt, a closing ring is when, and green is safe.
// ═══════════════════════════════════════════════════════

import * as THREE from 'three';
import { Pool, rgb } from './instances.js';
import { FX } from './fx.js';
import { prism, icicle, frostRim, shipFrost, FROST_BOX, DANGER_MODELS } from './danger-models.js';
import { gemMaterial, Sheets, SHEET, LavaColumns } from './danger-layers.js';
import { WORLD_W, WORLD_ALT, PLAYER_Y } from '../constants.js';
import { DANGER, PLAYER } from '../gameconfig.js';
import { escortPosition } from '../physics.js';

export { DANGER_MODELS };

const X = (x) => x - WORLD_W / 2, Z = (y) => (y - PLAYER_Y) * 2; // as in scene.js
const TAU = Math.PI * 2, RIVER = -112, NOBODY = [];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;

const WHITE = rgb('#ffffff'), RED = rgb('#ff1a3c'), FROST = rgb('#6fdcff'), ICE = rgb('#8fd0f5'), HURT = rgb('#ff4468'), LAVA = rgb('#ff6a18'), EMBER = rgb('#ffb04a');
const SAFE = rgb('#7dffc4'), LIFE = rgb('#16e283'), GOLD = rgb('#ffc53d'), JET = rgb('#8fdcff'), SOOT = rgb('#39332f'), ASH = rgb('#4a3630'), NIGHT = rgb('#1a1038'), BEAM = rgb('#ff2f6a');
const GEMS = [rgb('#58b8ff'), rgb('#ff9be0'), rgb('#8a9bff')];
const DUST = { air: rgb('#c08244'), high: rgb('#a9713c'), sheet: rgb('#c58a4c'), light: rgb('#ffbf78'), streak: rgb('#ffdca6') };
const STREAKS = 64, BEHIND = 44; // how far behind the ship flat marks are laid

export class DangerArt {
  constructor(scene) {
    this.scene = scene;
    const { stage, terrain } = scene, { view } = stage;
    this.group = new THREE.Group();
    this.group.visible = false;
    stage.scene.add(this.group);
    this.gem = gemMaterial();
    const pool = (geometry, count) => new Pool(this.group, geometry, this.gem, count, view);
    this.pools = { prism: pool(prism(), 16), icicle: pool(icicle(), 24), rim: pool(frostRim(), 8), shipFrost: pool(shipFrost(), 2) };
    this.sheets = new Sheets(this.group);
    this.lava = new LavaColumns(this.group, terrain.palette.skyLow);
    this.streaks = Array.from({ length: STREAKS }, () => ({ x: (Math.random() - 0.5) * 700, y: Math.random() * 420 - 80, z: -60 - Math.random() * 800, far: Math.random() }));
    this.drift = 0;
    this.compiled = false;

    // Sandstorm colors stand in for the landscape's own during one frame only, so they can
    // never leak into the menu, the hangar or the next landscape
    this.swaps = null;
    stage.scene.onAfterRender = () => {
      this.group.visible = false; // drawn only on frames that ask for it
      if (this.swaps) for (const w of this.swaps) if (w.own) { w.uniform.value = w.own; w.own = null; }
    };
  }

  // Changes fog, light and sky for a sandstorm. Runs after the landscape's own palette is set.
  weather(world) {
    const k = world.weather ? world.weather.strength : 0;
    if (k <= 0) return;
    const { stage, terrain, sky } = this.scene, { scene } = stage;
    if (!this.swaps) {
      const t = terrain.shared, s = sky.material.uniforms;
      this.swaps = [
        [t.uSkyLow, DUST.air, 1], [t.uSkyTop, DUST.high, 1], [t.uSun, DUST.light, 0.3], [t.uLight, DUST.light, 0.55],
        [s.uLow, DUST.air, 1], [s.uTop, DUST.high, 1], [s.uSun, DUST.light, 0.12], [s.uRock, DUST.air, 0.9],
      ].map(([uniform, to, dim]) => ({ uniform, to: to.clone().multiplyScalar(dim), own: null, color: new THREE.Color() }));
    }
    for (const w of this.swaps) {
      if (!w.own) w.own = w.uniform.value;
      w.uniform.value = w.color.copy(w.own).lerp(w.to, k);
    }
    terrain.clearAir = mix(3700, 900, k);
    scene.fog.color.lerp(DUST.air, k);
    scene.fog.near = mix(scene.fog.near, 330, k);
    scene.fog.far = mix(scene.fog.far, 1330, k);
    scene.background.copy(scene.fog.color);
    scene.environmentIntensity = mix(scene.environmentIntensity, 0.6, k);
    stage.sun.color.lerp(DUST.light, k);
    stage.sun.intensity = mix(stage.sun.intensity, 1.5, k);
    stage.sky.color.lerp(DUST.air, k * 0.7);
  }

  draw(world, players = this.scene.players || NOBODY) {
    const { scene } = this, { stage } = scene;
    this.group.visible = true;
    // From the cockpit, dangers at your own distance are shown a little ahead, or you would sit inside the mark
    this.lead = players.find(p => p.alive) || null;
    this.plane = scene.outside ? PLAYER.hitboxH : -150; // where the ship is drawn
    this.eye = stage.camera.position;
    this.leadAlt = this.lead ? scene.at(this.lead).alt : WORLD_ALT / 2;
    for (const d of world.dangers) this[d.type](d);
    if (world.weather && world.weather.strength > 0) this.storm(world.weather);
    for (const p of players) if (p.alive && p.chill > 0) this.chill(p);
    const E = world.encounter;
    if (E && E.type === 'rescue') this.rescue(world, E);
    if (world.escort && this.lead) this.escort(this.lead);

    for (const name in this.pools) this.pools[name].flush();
    this.sheets.flush(scene.time, stage.camera.aspect);
    this.lava.flush(scene.time);
    if (!this.compiled) this.compile();
  }

  // A flat mark is laid a little behind the ship, so it never covers it, but sized to look as if
  // it were at the ship's own distance: overlap on screen is overlap in the game
  mark(type, dz, x, y, w, h, ...rest) {
    const { eye, plane } = this, k = (eye.z - plane + dz) / (eye.z - plane);
    this.sheets.add(type, eye.x + (x - eye.x) * k, eye.y + (y - eye.y) * k, plane - dz, w * k, h * k, ...rest);
    return k;
  }

  // Have every shader ready before the first danger shows up
  compile() {
    const { stage } = this.scene;
    this.compiled = true;
    stage.renderer.setRenderTarget(stage.sceneTarget);
    stage.renderer.compile(this.group, stage.camera, stage.scene);
    stage.renderer.setRenderTarget(null);
  }

  // ── Ice ──
  icicle(d) {
    const { scene, sheets } = this, { fx, time } = scene, R = DANGER.icicle.radius;
    const x = X(d.x), z = this.plane, k = d.warn > 0 ? 1 - d.warn / d.warnMax : 1, falling = d.warn <= 0;
    // Behind the ship as seen from the camera, so the ship is never covered. A fainter one ahead, where you look.
    const lit = k > 0.6 ? HURT : FROST, s = (this.eye.z - z + BEHIND) / (this.eye.z - z);
    if (scene.outside) sheets.add(SHEET.SHAFT, x, 135, z - 210, R * 1.5, 250, FROST, falling ? 0.5 : 0.8, k, d.spin + 0.4, R, 1);
    this.mark(SHEET.SHAFT, BEHIND, x, 135, R * 1.5, 250, lit, falling ? 0.9 : 0.45 + 0.55 * Math.min(1, k * 4), k, d.spin, R * s);
    if (!falling) {
      const near = lit, w = R * 2 + (1 - k) * 170, y = this.leadAlt;
      fx.add(FX.RING, x, y, z - 6, w, w * 0.42, near, 0.6 + k, 0.45);
      fx.add(FX.RING, x, y, z - 6, R * 2.1, R * 0.88, near, 0.5 + k * 0.9, 0.3);
      for (let i = 0; i < 5; i++) { // frost sinking down the column
        const t = (time * 0.8 + i * 0.21 + d.spin) % 1, a = i * 2.4 + d.spin;
        fx.glow(x + Math.cos(a) * R * 0.7, y + 120 - t * 230, z - 4, 9 + 5 * Math.sin(time * 20 + i), WHITE, 0.8 * Math.sin(t * Math.PI));
      }
    }
    const alt = scene.at(d).alt, shiver = falling ? 0 : Math.sin(time * 60) * k * 1.4, grown = falling ? 1 : 0.35 + 0.65 * k;
    this.pools.icicle.add(x + shiver, alt, z, { ry: d.spin, scale: grown * 1.04, accent: ICE });
    if (falling) {
      fx.beam({ x, y: alt + 250, z: z - 3 }, { x, y: alt + 30, z: z - 3 }, 34, FROST, 0.8);
      fx.glow(x, alt - 34, z + 10, 46, WHITE, 0.6);
      scene.light({ x, y: alt, z: z + 30 }, 0.8, FROST);
    }
  }

  frost(d) {
    const { scene } = this, { fx } = scene, x = X(d.x), z = this.plane, marked = d.warn > 0;
    const k = marked ? 1 - d.warn / d.warnMax : 1, age = marked ? 0 : d.lifeMax - d.life, left = marked ? 1 : clamp(d.life / 26, 0, 1);
    const seed = (d.x * 0.0137 + d.alt * 0.0071) % 1, frozen = clamp(age / 7, 0, 1);
    const s = (this.eye.z - z + BEHIND) / (this.eye.z - z);
    this.mark(SHEET.FROST, BEHIND, x, d.alt, d.rx * 1.25, d.ra * 1.25, FROST, marked ? 0.55 + 0.45 * k : 1, k, seed, d.rx * s, d.ra * s, frozen, left);
    if (marked) { // an outline that shrinks onto the real one
      const grow = 1 + (1 - k) * 0.25, w = d.rx * grow, h = d.ra * grow, tint = k > 0.65 ? RED : FROST, power = 0.35 + k * 0.9;
      for (const e of [-1, 1]) {
        fx.beam({ x: x - w, y: d.alt + h * e, z }, { x: x + w, y: d.alt + h * e, z }, 5, tint, power);
        fx.beam({ x: x + w * e, y: d.alt - h, z }, { x: x + w * e, y: d.alt + h, z }, 5, tint, power);
      }
      return;
    }
    const burst = 1 - Math.pow(1 - clamp(age / 12, 0, 1), 3); // shoots up, then melts back into the border
    this.pools.rim.add(x, d.alt, z - 6, { sx: d.rx / FROST_BOX[0], sy: d.ra / FROST_BOX[1], sz: Math.max(0.05, burst * left), scale: 0.94 + 0.06 * burst, accent: ICE });
    if (age < 12) fx.glow(x, d.alt, z - 20, 260, WHITE, 0.5 * (1 - age / 12));
  }

  // Ice spreads over the ship, and over the edge of your view
  chill(p) {
    const { scene } = this, k = clamp(p.chill / DANGER.frost.limit, 0, 1), c = scene.center(p), look = scene.look.get(p) || {};
    this.sheets.add(SHEET.EDGE, 0, 0, 0, 1, 1, FROST, Math.min(1, 0.3 + k), k);
    if (!scene.outside) return;
    const bank = (look.bank2 || 0) + scene.rollAngle(p);
    this.pools.shipFrost.add(c.x, c.y, c.z, { rz: -bank, rx: look.climb2 || 0, ry: -(look.bank2 || 0) * 0.25, scale: 1, sy: 0.25 + k * 1.1, accent: ICE });
    scene.fx.glow(c.x, c.y, c.z - 8, 84, FROST, 0.2 + k * 0.5);
  }

  // ── Lava ──
  geyser(d) {
    const { scene, sheets } = this, { fx, models, terrain, time } = scene, at = scene.at(d), x = X(at.x), z = Z(at.y);
    if (z > scene.nearest + 60) return;
    if (d.foot === undefined || d.warn > 0) d.foot = Math.max(RIVER, terrain.heightAt(x, terrain.scroll - z));
    const foot = d.foot, seed = d.eruptAt * 0.137 % 1, erupting = d.height > 0, k = erupting ? 1 : 1 - d.warn, R = d.radius;
    models.draw('lavaVent', x, foot + 6, z, { ry: seed * 6, accent: terrain.rock, flash: 0 });
    const pulse = 0.75 + 0.25 * Math.sin(time * (5 + k * 16));
    fx.glow(x, foot + 26, z + 20, 90 + 90 * k, LAVA, (0.35 + 0.75 * k) * pulse);
    // The hoop marks exactly how high it reaches, before and after
    const hot = erupting ? EMBER : LAVA;
    if (z > -1500) models.draw('lavaHoop', x, d.top, z, { accent: hot, scale: R / 34, flash: erupting ? 0.2 : 0.25 * k * pulse });
    if (!erupting) {
      if (z > -1500) sheets.add(SHEET.HINT, x, (foot + d.top) / 2, z, R * 1.04, (d.top - foot) / 2, k > 0.6 ? GOLD : EMBER, 1, k, seed, R);
      for (let i = 0; i < 4; i++) { // spitting before it goes
        const t = (time * 1.4 + i * 0.27 + seed) % 1, a = i * 2.1 + seed * 9;
        fx.glow(x + Math.cos(a) * 34 * t, foot + 26 + 130 * k * (t - t * t) * 2, z + Math.sin(a) * 30 * t, 13, EMBER, k * (1 - t));
      }
      if (k > 0.2) scene.light({ x, y: foot + 60, z: z + 20 }, 1.6 * k, LAVA);
      return;
    }
    const reach = foot + (d.top - foot) * d.height;
    this.lava.add(x, foot + 10, z, R, Math.max(8, reach - foot - 10), seed);
    fx.glow(x, foot + 20, z + R, 230, LAVA, 0.75);
    fx.beam({ x, y: foot, z: z - R }, { x, y: reach + 10, z: z - R }, R * 4.6, LAVA, 0.5);
    for (let i = 0; i < 12; i++) { // thrown over the rim, never far above it
      const t = (time * 1.15 + i / 12 + seed) % 1, a = i * 2.399 + seed * 7, out = R * (0.8 + t * 1.5);
      fx.glow(x + Math.cos(a) * out, reach + 26 * t - 150 * t * t, z + Math.sin(a) * out, 15 * (1 - t * 0.6), i % 3 ? EMBER : LAVA, 1.2 * (1 - t));
    }
    for (let i = 0; i < 3; i++) {
      const t = (time * 0.7 + i / 3 + seed) % 1, s = i - 1;
      fx.add(FX.SMOKE, x + s * (40 + 40 * t), foot + 20 + 46 * t, z - 6, 110, 90, ASH, 0.6, t, 0, seed + i * 0.3);
    }
    scene.light({ x, y: foot + (reach - foot) * 0.45, z: z + 50 }, 4.2, LAVA);
  }

  // ── Crystals ──
  crystal(d) {
    const { scene } = this, { fx, time } = scene, at = scene.at(d), x = X(at.x), y = at.alt, z = Z(at.y);
    if (z > scene.nearest) return;
    const tint = GEMS[Math.floor(Math.abs(d.drift) * 60) % 3], broken = 1 - Math.max(0, d.hp) / d.maxHp, s = d.radius / 34 * 1.1;
    fx.add(FX.DARK, x, y, z - 46, 190 * s, 190 * s, NIGHT, 0.75);
    fx.glow(x, y, z - 40, 230 * s, tint, 0.5 + 0.12 * Math.sin(time * 2 + d.maxHp) + d.flash * 0.08);
    const o = _gem;
    o.ry = d.spin; o.rx = Math.sin(d.spin * 0.6) * 0.22; o.rz = Math.cos(d.spin * 0.5) * 0.2; o.scale = s; o.accent = tint; o.flash = d.flash * 0.09; o.tint.r = broken;
    this.pools.prism.add(x, y, z, o);
    for (let i = 0; i < 4; i++) { // glints wandering over the points
      const a = d.spin * 1.3 + i * 1.7, g = Math.pow(Math.max(0, Math.sin(time * 2.6 + i * 1.9)), 10);
      fx.glow(x + Math.cos(a) * 24 * s, y + Math.sin(i * 2.6 + d.spin) * 28 * s, z + 24, 26, WHITE, g);
    }
    if (d.flash > 0) for (const side of [-1, 1]) fx.beam({ x, y, z: z + 10 }, { x: x + side * 80, y, z: z - 170 }, 8, tint, d.flash * 0.14);
    if (z > -700) scene.light({ x, y, z }, 0.7, tint);
  }

  // ── Beam ── the whole crossing is laid out before it moves
  beam(d) {
    const { scene } = this, { fx, models, time } = scene, z = this.plane, up = d.axis === 'v', at = d.pos + (d.warn > 0 ? 0 : (scene.alpha - 1) * d.speed * d.dir);
    const k = d.warn > 0 ? 1 - d.warn / d.warnMax : 1, live = d.warn <= 0;
    const s = (this.eye.z - z + BEHIND) / (this.eye.z - z), mid = up ? WORLD_ALT / 2 : WORLD_W / 2, gap = d.gapAt - mid, pos = at - (up ? WORLD_W : WORLD_ALT) / 2;
    this.mark(SHEET.FIELD, BEHIND, 0, WORLD_ALT / 2, WORLD_W / 2 + 30, WORLD_ALT / 2 + (up ? 90 : 40), BEAM, live ? 0.85 : 0.6 + 0.4 * k, live ? 2 : Math.min(1, k * 1.6), d.dir, gap * s, d.gap / 2 * s, pos * s, up ? 0 : 1);
    const put = (across, dz = 0) => (up ? { x: X(at), y: across, z: z + dz } : { x: X(across), y: at, z: z + dz });
    const lo = d.gapAt - d.gap / 2, hi = d.gapAt + d.gap / 2, from = up ? -90 : -160, to = up ? WORLD_ALT + 130 : WORLD_W + 160;
    const flicker = 0.85 + 0.15 * Math.sin(time * 70), ends = [[from, lo], [hi, to]];
    for (const [a, b] of ends) {
      if (live) {
        fx.beam(put(a), put(b), 90, RED, 0.45 * flicker);
        fx.beam(put(a, 3), put(b, 3), 8, WHITE, 1.8 * flicker);
      } else fx.beam(put(a), put(b), 6 + 26 * k, k > 0.75 ? WHITE : BEAM, (0.3 + k) * (Math.sin(time * (12 + k * 40)) * 0.3 + 0.7));
    }
    // Lamps at both sides of the gap
    for (const s of [-1, 1]) {
      const p = put(d.gapAt + s * (d.gap / 2 + 3));
      models.draw('beamNode', p.x, p.y, p.z, { rz: up ? (s > 0 ? 0 : Math.PI) : (s > 0 ? -Math.PI / 2 : Math.PI / 2), accent: SAFE, scale: 1.25 });
      fx.glow(p.x, p.y, p.z + 6, live ? 40 : 30, SAFE, 0.6);
      if (live) { const q = put(clamp(d.gapAt + s * (d.gap / 2 + 60), -20, up ? WORLD_ALT : WORLD_W), 40); scene.light(q, 2.6, BEAM); }
    }
  }

  // ── Sandstorm ──
  storm({ strength: k, wind }) {
    const { scene, sheets } = this, { fx, stage, sdt } = scene, cam = stage.camera, eye = cam.position;
    this.drift = (this.drift + sdt * (0.05 + Math.abs(wind) * 0.22) * Math.sign(wind || 1)) % 1;
    const half = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * 1.35, slant = clamp(wind * 0.09, -0.16, 0.16);
    const sheet = (z, power, solid, tile, seed) => { const d = eye.z - z; sheets.add(SHEET.SAND, eye.x, eye.y - d * 0.12, z, d * half * cam.aspect, d * half, DUST.sheet, power, 0, seed, this.drift, solid, tile, slant); };
    sheet(-1250, k * 0.94, 1, 1500, 0.1);
    sheet(-430, k * 0.8, 0, 760, 0.55);
    // Grains rush across, bent by how fast you fly into them
    const vx = wind * 620, vz = scene.speed * 1.1, long = 0.042;
    for (const s of this.streaks) {
      s.x += vx * sdt * (0.7 + s.far * 0.6); s.z += vz * sdt;
      if (s.z > 90) s.z -= 900;
      const wide = 260 + (eye.z - s.z) * 0.6;
      if (s.x > eye.x + wide) s.x -= wide * 2; else if (s.x < eye.x - wide) s.x += wide * 2;
      const y = s.y + Math.sin(s.z * 0.012 + s.far * 9) * 14;
      if (s.z < scene.nearest + 40) fx.beam({ x: s.x - vx * long, y, z: s.z - vz * long }, { x: s.x, y: y - 3, z: s.z }, 1.6 + s.far * 1.8, DUST.streak, k * (0.2 + 0.3 * s.far));
    }
  }

  // ── Rescue ──
  rescue(world, E) {
    const { scene } = this, { fx, models, time } = scene, a = E.ally, c = scene.center(a);
    const lost = 1 - Math.max(0, a.hp) / a.maxHp, away = E.leaving > 0, sway = away ? 0 : Math.sin(time * 0.7) * 0.05;
    if (c.z > scene.nearest) return;
    const climb = 0.2 + (away ? Math.min(0.25, E.leaving * 0.008) : 0), bank = scene.ease(a, 'bank', clamp((a.x - (a.prevX ?? a.x)) * -0.08, -0.25, 0.25), 3) + sway;
    models.draw('freighter', c.x, c.y, c.z, { rz: bank, rx: climb, accent: SAFE, flash: a.flash * 0.05, tint: a.flash > 0 ? RED : null, tintAmount: 0.35 });
    const cos = Math.cos(bank), sin = Math.sin(bank), len = (away ? 120 + E.leaving * 1.6 : 62) * (0.92 + Math.random() * 0.16);
    for (const ex of [-41, -19, 19, 41]) {
      const x = c.x + ex * cos, y = c.y + ex * sin - 1 - Math.sin(climb) * 62, r = Math.abs(ex) < 30 ? 1 : 0.8, dead = lost > 0.6 && ex === 41 && !away;
      if (dead) continue; // one engine gives out
      fx.segment(FX.FLAME, { x, y: y - climb * len, z: c.z + 62 + len * r }, { x, y, z: c.z + 60 }, 22 * r, JET, 1.3, ex);
      fx.glow(x, y, c.z + 66, 34 * r, JET, 0.8);
    }
    scene.light({ x: c.x, y: c.y, z: c.z + 90 }, 1, SAFE);
    // Smoke first, then fire
    if (lost > 0.2 && !away) for (let i = 0; i < 5; i++) {
      const spot = i % 2 ? 1 : -1, t = (time * 0.75 + i * 0.2) % 1, size = 30 + 60 * t;
      if (i >= 1 + lost * 5) break;
      fx.add(FX.SMOKE, c.x + spot * (30 + i * 3), c.y + 16 + t * 46, c.z + 30 + t * 70, size, size, SOOT, 0.75, t, 0, i * 0.37);
      if (lost > 0.45) fx.add(FX.FIRE, c.x + spot * (30 + i * 3), c.y + 14 + t * 12, c.z + 42, 22 + 16 * t, 26 + 16 * t, LAVA, 1, t * 0.8, 0, i * 0.37);
    }
    if (away) return;
    const w = a.w * 0.95, y = c.y + 48, z = c.z + 10, left = 1 - lost;
    fx.add(FX.DARK, c.x, y, z - 2, w * 1.5, 44, SOOT, 0.6);
    fx.beam({ x: c.x - w / 2, y, z }, { x: c.x + w / 2, y, z }, 10, WHITE, 0.16);
    fx.beam({ x: c.x - w / 2, y, z: z + 1 }, { x: c.x - w / 2 + w * left, y, z: z + 1 }, 10, left > 0.5 ? LIFE : left > 0.25 ? GOLD : RED, 1);
    // Whoever is after it
    for (const e of E.raiders) {
      if (!e.alive) continue;
      const q = scene.center(e), s = clamp(-q.z / 520, 1, 1.6);
      if (q.z > scene.nearest) continue;
      models.draw('raidMark', q.x, q.y + e.vh + 26 * s + Math.sin(time * 6 + e.slot) * 3, q.z, { ry: time * 3 + e.slot, scale: s, accent: RED });
    }
  }

  // The pilot you saved flies on your left
  escort(p) {
    const { scene } = this, { fx, models, time } = scene, e = escortPosition(p), at = scene.at(p), x = X(e.x + at.x - p.x), y = e.alt + at.alt - p.alt, z = Z(e.y);
    if (z > scene.nearest) return;
    const bank = scene.ease(p, 'escortBank', clamp(p.vx * 0.1, -0.6, 0.6), 4), climb = scene.ease(p, 'escortClimb', clamp(p.valt * 0.06, -0.3, 0.3), 4);
    models.draw('escort', x, y, z, { rz: -bank + Math.sin(time * 1.3) * 0.05, rx: climb, accent: SAFE });
    fx.segment(FX.FLAME, { x, y, z: z + 44 + Math.random() * 6 }, { x, y, z: z + 22 }, 9, JET, 1.3, 2);
    fx.glow(x, y, z + 25, 15, JET, 0.8);
  }
}
const _gem = { ry: 0, rx: 0, rz: 0, scale: 1, accent: null, flash: 0, tint: { r: 0, g: 0, b: 0 }, tintAmount: 1 };
