// ═══════════════════════════════════════════════════════
// SCENE - turns simulation state into 3D every frame.
// Reads the world, never changes gameplay values.
//
// The camera flies behind the ship and looks down -z. Simulation
// distance y maps to z, alt to height. V switches to the cockpit.
// ═══════════════════════════════════════════════════════

import * as THREE from 'three';
import { Stage } from './stage.js';
import { Terrain, BIOMES, SUN, MAX_LIGHTS } from './terrain.js';
import { createSky, createEnvironment } from './sky.js';
import { Tunnel } from './tunnel.js';
import { ModelSet, Pool, rgb } from './instances.js';
import { cockpitGeometry, gunGeometry } from './models.js';
import { MODELS } from './model-table.js';
import { BossArt } from './boss-art.js';
import { DangerArt } from './danger-art.js';
import { EffectLayer, FX } from './fx.js';
import { Hangar } from './hangar.js';
import { WORLD_W, WORLD_ALT, PLAYER_Y, C } from '../constants.js';
import { OVERDRIVE, BOSS, SPAWNING, TELEGRAPH, ROLL, SHORTCUT } from '../gameconfig.js';
import { SHIPS } from '../entities.js';
import { enemyColor, playerColor } from '../combat.js';
import { dronePosition, stepHazard } from '../physics.js';
import { bossPattern } from '../bosses.js';
import { particles, blasts, rings, arcs } from '../effects.js';
import { viewBounds, flat } from '../canvas.js';

const DEPTH = 2; // scene units per unit of simulation distance
const X = (x) => x - WORLD_W / 2;
const Z = (y) => (y - PLAYER_Y) * DEPTH;
const V = (x, y, alt) => ({ x: X(x), y: alt, z: Z(y) });
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mixv = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

const FIRE = rgb('#ff7a2a'), VOLT = rgb('#6fc8ff'), GOLD = rgb('#ffc53d'), WHITE = rgb('#ffffff');
const DANGER = rgb('#ff2450'), OIL = rgb('#5a3f1c'), SHIELD = rgb('#4f8dff'), ORANGE = rgb('#ff8a1f');
const SCRAP = rgb('#ff6a1f'), SOOT = rgb('#2a0f06'), POWER = rgb(C.powerup), FLAME = rgb('#5ab4ff'), SMOKE = rgb('#5b5654'), OPEN = rgb('#ffe14d'), LOCK = rgb('#3df6ff');

// Engine positions per ship, already in scene axes: [x, z, size]
const ENGINES = [[4.6, 22, 1], [5.4, 20, 1.15], [7, 24, 1.35], [9.5, 18, 1.1], [5, 14, 0.95]];
const POWERUP_COLOR = { spread: '#44ffaa', rapid: '#b6ff4a', rocket: '#ffa04a', speed: '#5fd0ff', shield: '#5a9dff', bomb: '#ff5af0' };
const ATTACK_COLOR = { spread: ORANGE, aimed: DANGER, ring: rgb('#b46bff') };
const MENU_MODELS = Object.keys(MODELS).filter(n => /^(ship|letter)/.test(n));

export class GameScene {
  constructor(canvas) {
    this.stage = new Stage(canvas);
    const { scene, overlay, view } = this.stage;
    this.terrain = new Terrain(scene);
    this.tunnel = new Tunnel(scene, this.terrain.palette);
    this.models = new ModelSet(scene, MODELS, { view });
    this.fx = new EffectLayer(scene, view);
    this.bossArt = new BossArt(this);
    this.dangerArt = new DangerArt(this);
    this.menuModels = new ModelSet(overlay, MODELS, { names: MENU_MODELS });
    this.menuFx = new EffectLayer(overlay);
    this.sky = createSky(this.terrain.palette);
    scene.add(this.sky);
    this.environments = [createEnvironment(this.stage, 0)]; // the others follow while the menu shows
    this.stage.onResize = () => this.buildCockpit();
    this.buildCockpit();

    this.chase = true;
    this.flashes = 1; // how strong full-screen flashes are
    this.time = 0;
    this.menuTime = 0;
    this.lights = [];
    this.props = new Map(); // scenery by slot along the canyon
    this.dust = Array.from({ length: 44 }, () => ({ x: (Math.random() - 0.5) * 900, y: Math.random() * 420 - 40, z: -Math.random() * 1500 }));
    this.look = new WeakMap(); // smoothed banking per entity
    this.hangar = null; // built piece by piece while the menu shows
    this.glare = 0;     // daylight left over from a launch
    this.nextEnvironment = 1.2;
  }

  environment(biome) { return this.environments[biome] || (this.environments[biome] = createEnvironment(this.stage, biome)); }

  // Put a landscape on screen at once: colors, reflections and freshly planted scenery
  enterLandscape(index) {
    this.terrain.snap(index);
    this.props.clear();
    this.environment(this.terrain.biome);
    this.bossArt.expect(this.terrain.biome);
  }

  // One more piece of the hangar. Returns true once it is complete.
  prepareHangar() {
    const { stage } = this;
    if (!this.hangar) this.hangar = new Hangar(stage.scene, stage.renderer, SHIPS.map((_, i) => this.models.pools[`ship${i}`]));
    else if (!this.hangar.ready) {
      this.hangar.buildNext();
      if (this.hangar.ready) { // have the shader ready too, compiled for the target the scene is drawn to
        stage.renderer.setRenderTarget(stage.sceneTarget);
        stage.renderer.compile(this.hangar.group, stage.camera, stage.scene);
        stage.renderer.setRenderTarget(null);
      }
    }
    return this.hangar.ready;
  }

  buildCockpit() {
    const b = viewBounds(), hw = (b.right - b.left) / 2, hh = (b.bottom - b.top) / 2;
    const { material } = this.menuModels;
    if (this.cockpit) for (const pool of this.cockpit) { pool.mesh.removeFromParent(); pool.mesh.geometry.dispose(); pool.mesh.dispose(); }
    this.cockpit = [new Pool(this.stage.overlay, cockpitGeometry(hw, hh), material, 1), new Pool(this.stage.overlay, gunGeometry(), material, 2)];
    this.halfWidth = hw;
    this.halfHeight = hh;
  }

  shake(amount) { this.stage.shake = Math.max(this.stage.shake, amount); }
  // Simulation position -> HUD coordinates
  project(x, y, alt) { return this.stage.project(X(x), alt, Z(y)); }
  light(p, power, color) { this.lights.push({ ...p, power, color }); }

  // view: { mode: 'menu' | 'game' | 'hangar', world, players, coop, alpha, dt, timeScale, ship, unlocked, shipSwap, dim }
  // In the hangar also landscape (0-3, what lies outside) and launch (0-1, the ship leaving)
  render(view) {
    const { dt, world, players } = view;
    const sdt = dt * view.timeScale; // scenery slows with the action
    this.time += sdt;
    this.menuTime += dt;
    this.alpha = view.alpha;
    this.sdt = Math.max(sdt, 1e-4);
    this.lights.length = 0;
    const inGame = view.mode === 'game', inHangar = view.mode === 'hangar';
    // Prepare one more landscape's reflections every second or so, away from the action
    if (!inGame && this.menuTime > this.nextEnvironment) {
      const missing = BIOMES.findIndex((_, i) => !this.environments[i]);
      if (missing >= 0) this.environment(missing);
      this.nextEnvironment = missing >= 0 ? this.menuTime + 1.2 : Infinity;
    }
    if (inHangar) while (!this.prepareHangar());
    else if (!inGame && this.menuTime > 0.8 && this.menuTime - (this.hangarStep || 0) > 0.16 && !(this.hangar && this.hangar.ready)) { this.hangarStep = this.menuTime; this.prepareHangar(); }
    else if (!inGame && !(view.launch > 0) && this.menuTime - (this.bossStep || 0) > 0.12 && !this.bossesReady) { this.bossStep = this.menuTime; this.bossesReady = this.bossArt.prepare(); }
    if (this.hangar) this.hangar.group.visible = inHangar;
    const lead = inGame ? players.find(p => p.alive) || players[0] : null;
    this.outside = inGame && (this.chase || view.coop || !lead.alive);
    this.nearest = this.outside ? (view.coop ? 200 : 62) : -12; // things closer to the lens than this are dropped

    const difficulty = inGame ? world.difficulty : 1;
    const biome = inHangar ? view.landscape || 0 : !inGame ? 0 : world.route ? world.route.landscape : Math.floor((difficulty - 1) / SPAWNING.bossEvery);
    if (inHangar && this.terrain.biome !== biome) this.enterLandscape(biome);
    const overdrive = inGame && players.some(p => p.alive && p.overdrive > 0);
    const tunnel = inGame ? world.tunnel : null;
    this.speed = inGame ? world.ground * 60 * DEPTH : inHangar ? 34 : 260; // the carrier creeps along
    this.terrain.update(sdt, this.speed, biome, this.time);
    this.sky.material.uniforms.uTime.value = this.time;
    this.terrain.clearAir = inHangar ? 6400 : 3700; // the bay door frames a distant view
    this.applyPalette(tunnel);
    if (inGame && !tunnel) this.dangerArt.weather(world);
    if (inHangar) { this.stage.scene.fog.near = 1200; this.stage.scene.fog.far = 7600; }

    this.placeCamera(view, lead, overdrive); // first, so drawing can skip what is off screen
    this.terrain.group.visible = this.sky.visible = !tunnel;
    this.tunnel.mesh.visible = !!tunnel;
    if (tunnel) this.drawTunnel(tunnel, lead); else this.drawScenery(sdt);
    if (!inHangar) this.drawDust(sdt);
    if (inGame) {
      if (!tunnel) this.drawWorldObjects(world);
      if (world.gap) this.drawGap(world.gap);
      this.drawHazards(world);
      this.dangerArt.draw(world, players);
      this.drawPowerups(world);
      this.drawEnemies(world);
      if (world.boss) this.drawBoss(world.boss, world);
      this.drawBullets(world, lead);
      for (const p of players) if (p.alive) this.drawPlayer(p, world);
      this.drawBarrier(world);
      this.drawEffects();
      if (!this.outside) this.drawCockpit(lead, world);
    } else if (inHangar) {
      this.hangar.draw(this.fx, this.menuTime, dt, this.terrain.palette, view, rgb(SHIPS[view.ship].color), ENGINES[view.ship]);
    } else {
      this.drawMenu(view);
    }

    // The strongest lights win the available slots
    this.lights.sort((a, b) => b.power - a.power);
    this.terrain.setLights(this.lights.slice(0, MAX_LIGHTS));
    const flash = inGame && blasts.length ? blasts[blasts.length - 1] : null;
    const fl = this.stage.flashLight;
    fl.intensity = 0;
    if (flash) {
      fl.position.set(X(flash.x), flash.alt, Z(flash.y) + 60);
      fl.color.copy(FIRE);
      fl.intensity = flash.size * 5 * Math.max(0, 1 - flash.age / flash.dur);
    }

    const u = this.stage.finish.uniforms;
    const last = inGame && players.some(p => p.alive && p.lives === 1 && p.shieldHP <= 0);
    // Out of the hangar into full daylight, which then fades over the first moments of flight
    this.glare = inHangar ? Math.pow(clamp(((view.launch || 0) - 0.62) / 0.34, 0, 1), 1.6) : Math.max(0, this.glare - dt * 2.2);
    u.uFlash.value = ((inGame ? clamp(world.screenFlash / 10, 0, 1) * 0.28 : 0) + this.glare * 1.1) * this.flashes;
    u.uHurt.value = inGame ? world.hurtFlash / 24 * (0.4 + 0.6 * this.flashes) : 0; // being hit always shows
    u.uDanger.value = last ? 0.16 + 0.12 * Math.sin(this.time * 5) : 0;
    u.uGold.value += ((overdrive ? 0.3 : 0) - u.uGold.value) * 0.1;
    u.uRush.value += ((overdrive ? 1 : 0) - u.uRush.value) * 0.06;
    this.dim = (this.dim || 0) + ((view.dim || 0) - (this.dim || 0)) * (1 - Math.exp(-dt * 10));
    u.uDim.value = inGame ? Math.max(this.dim, world.fade) : this.dim;

    this.models.flush();
    this.fx.flush(this.time);
    this.menuModels.flush();
    for (const pool of this.cockpit) pool.flush();
    this.menuFx.flush(this.menuTime);
    this.stage.adapt(dt);
    this.stage.render(this.menuTime);
  }

  // Lights, fog and sky all follow the landscape's colors
  applyPalette(tunnel) {
    const { palette } = this.terrain, { stage } = this;
    stage.scene.environment = this.environment(this.terrain.biome);
    stage.scene.environmentIntensity = tunnel ? 0.25 : 1;
    stage.sun.color.copy(palette.light);
    stage.sun.position.copy(SUN);
    stage.sky.color.copy(palette.skyLow).lerp(WHITE, 0.45);
    stage.sky.groundColor.copy(palette.mid).multiplyScalar(0.8);
    stage.scene.fog.color.copy(palette.skyLow);
    stage.scene.fog.near = 700; stage.scene.fog.far = 5200;
    stage.sun.intensity = 3; stage.fill.intensity = 0.9;
    if (tunnel) { // lamplight, with daylight growing at the far end
      this.exit = Math.pow(clamp((tunnel.t - SHORTCUT.frames * 0.62) / (SHORTCUT.frames * 0.38), 0, 1), 1.6);
      stage.scene.fog.color.copy(palette.low).multiplyScalar(0.1).lerp(palette.skyLow, this.exit);
      stage.scene.fog.near = 350; stage.scene.fog.far = 2450;
      stage.sun.intensity = 0.15; stage.fill.intensity = 2.2;
    }
    stage.scene.background.copy(stage.scene.fog.color);
  }

  placeCamera(view, lead, overdrive) {
    const { stage, menuTime: t } = this;
    // On a phone held sideways the ship stands left of the menus, and moves to the middle to launch
    stage.shift = view.mode === 'hangar' && flat ? -165 / this.halfWidth * (1 - clamp((view.launch || 0) * 2, 0, 1)) : 0;
    if (view.mode === 'hangar') {
      stage.updateCamera(view.dt, this.hangar.pose(t, view.launch || 0));
      this.sky.position.copy(stage.camera.position);
      return;
    }
    if (!lead) {
      stage.updateCamera(view.dt, { x: Math.sin(t * 0.11) * 60, y: 96 + Math.sin(t * 0.23) * 14, z: 0, yaw: Math.sin(t * 0.09) * 0.07, pitch: 0.13, roll: Math.sin(t * 0.13) * 0.025, zoom: 1 });
      this.sky.position.copy(stage.camera.position);
      return;
    }
    const at = this.at(lead);
    const bank = this.ease(lead, 'bank', clamp(lead.vx * 0.16, -1, 1), 7);
    const climb = this.ease(lead, 'climb', clamp(lead.valt * 0.16, -1, 1), 7);
    const rush = overdrive ? 1.2 : lead.speedBoost > 0 ? 1.07 : 1;
    if (this.outside) {
      const wide = view.coop ? 1 : 0;
      // Always a little above the ship, so it never covers what it is aiming at. It trails
      // the turn slightly, which lets the ship swing across the view.
      const x = wide ? X(at.x + lead.w / 2) * 0.25 : X(at.x + lead.w / 2) * 0.9 - bank * 16;
      const y = wide ? at.alt * 0.4 + 112 : at.alt * 0.93 + 62 - climb * 11;
      stage.updateCamera(view.dt, { x, y, z: wide ? 330 : 172, yaw: -bank * 0.03, pitch: -0.13 + climb * 0.03, roll: -bank * 0.07, zoom: rush });
    } else {
      // Breathing drift keeps the canopy alive even when flying straight
      stage.updateCamera(view.dt, {
        x: X(at.x + lead.w / 2), y: at.alt + 4, z: 4,
        // The cockpit only leans into a barrel roll. A full spin of the view is no fun to sit in.
        yaw: -bank * 0.05, pitch: climb * 0.045 + Math.sin(this.time * 1.3) * 0.0016,
        roll: -bank * 0.2 + Math.sin(this.time * 0.9) * 0.003 - Math.sin(Math.abs(this.rollAngle(lead)) / 2) * lead.rollDir * 0.4, zoom: rush,
      });
    }
    this.sky.position.copy(stage.camera.position);
  }

  at(o) {
    const a = this.alpha;
    const px = o.prevX ?? o.x, py = o.prevY ?? o.y, pa = o.prevAlt ?? o.alt;
    return { x: px + (o.x - px) * a, y: py + (o.y - py) * a, alt: pa + (o.alt - pa) * a };
  }
  // Scene position of an entity's center
  center(o) {
    const p = this.at(o);
    return { x: X(p.x + o.w / 2), y: p.alt, z: Z(p.y + o.h / 2) };
  }

  // Exponential smoothing keyed to an entity, for banking and turning
  ease(o, key, target, rate = 10) {
    let s = this.look.get(o);
    if (!s) this.look.set(o, s = {});
    if (s[key] === undefined) s[key] = target;
    return s[key] += (target - s[key]) * (1 - Math.exp(-this.sdt * rate));
  }

  // ── Scenery ──
  drawScenery(dt) {
    const { fx, models, terrain } = this, { palette, rock } = terrain;
    const camera = this.stage.camera.position, inside = this.hangar && this.hangar.group.visible; // seen only through the bay door
    const straw = _straw.copy(palette.plant).lerp(palette.high, 0.45);
    const SLOT = 74, first = Math.floor((terrain.scroll - 200) / SLOT), last = Math.floor((terrain.scroll + 3500) / SLOT);
    for (const slot of this.props.keys()) if (slot < first || slot > last) this.props.delete(slot);
    for (let slot = first; slot <= last; slot++) {
      let list = this.props.get(slot);
      if (!list) this.props.set(slot, list = this.plant(slot, SLOT));
      for (const p of list) {
        if (p.cover && terrain.scroll - p.s < -1250) continue; // too small to see from there
        const accent = p.tint === 'mid' ? rock : p.tint === 'straw' ? straw : palette[p.tint];
        const z = terrain.scroll - p.s;
        if (inside && !Hangar.inDoorway(p.x, z, 60 * p.scale + (p.model === 'arch' || p.model === 'gate' ? 500 : 0), camera)) continue;
        const far = p.lod && (inside || z < -760 / Math.max(0.7, p.scale) - 160);
        models.draw(far ? p.lod : p.model, p.x, p.y, z, { ry: p.ry, scale: p.scale, sy: p.sy, accent });
        if (p.shadow && z < 160) {
          const fade = p.lit * clamp(1 - (-z - 900) / 1300, 0, 1);
          if (fade > 0.02) fx.shadow({ x: p.x, y: p.y + 5, z }, { x: p.x + p.shadow.x, y: p.shadow.y, z: z + p.shadow.z }, p.shadow.wide, 0.62 * fade, p.shadow.pointed, p.ry);
        }
      }
    }
  }

  // Specks streaking past sell the speed
  drawDust(dt) {
    const { fx } = this, { palette } = this.terrain;
    const len = this.speed * 0.045;
    for (const d of this.dust) {
      d.z += dt * this.speed * 1.5;
      if (d.z > 0) { d.z -= 1500; d.x = this.stage.camera.position.x + (Math.random() - 0.5) * 900; d.y = Math.random() * 420 - 40; }
      fx.beam({ x: d.x, y: d.y, z: d.z - len }, { x: d.x, y: d.y, z: d.z }, 1.3, palette.sun, 0.34);
    }
  }

  // ── Hidden shortcut ──
  drawGap(g) {
    const { fx, models, time } = this, { rock } = this.terrain;
    const x = X(g.x) + g.side * 8, z = Z(g.y);
    if (z < this.nearest) {
      models.draw('gap', x, g.alt, z, { accent: rock, scale: 0.86 });
      // Buttress that ties the hole into the cliff behind it
      for (const [dx, dy, s] of [[150, 40, 5.2], [165, -70, 5.6], [120, 135, 4.6], [230, 10, 7]]) models.draw('boulder', x + g.side * dx, g.alt + dy - 20, z - 40, { scale: s, ry: dx, accent: rock });
      fx.glow(x, g.alt, z - 20, 90, GOLD, 0.35 + 0.15 * Math.sin(time * 4));
    }
    // The clue: a few sparks drifting ahead of it
    for (let i = 1; i <= 3; i++) {
      const sz = Z(g.y + i * 85), sx = x - g.side * (24 + i * 7), sy = g.alt + Math.sin(time * 3 + i * 2) * 5;
      if (sz > this.nearest) continue;
      const twinkle = 0.55 + 0.45 * Math.sin(time * 9 + i * 1.9);
      models.draw('spark', sx, sy, sz, { scale: 2.6, ry: time * 3 + i, accent: GOLD });
      fx.glow(sx, sy, sz, 46, GOLD, 0.35 + twinkle * 0.5);
    }
  }

  drawTunnel(tunnel, lead) {
    const { fx, models, terrain, time } = this;
    const at = this.at(lead);
    this.tunnel.update(terrain.scroll, time, { x: X(at.x + lead.w / 2), y: at.alt, z: 0 }, this.exit);
    if (this.exit > 0) fx.glow(0, WORLD_ALT / 2, -2200, 900 * this.exit, terrain.palette.sun, this.exit);
    for (const s of tunnel.slabs) {
      const z = Z(s.y + (this.alpha - 1) * this.speed / 60 / DEPTH);
      if (z > (this.outside ? 40 : -12)) continue;
      const o = SHORTCUT.slabOverlap;
      models.draw('slab', -Math.cos(s.angle) * o, WORLD_ALT / 2 - Math.sin(s.angle) * o, z, { rz: s.angle, accent: terrain.rock });
    }
  }

  // Where the shadow of something this tall ends on the ground
  shade(p, height, wide, pointed) {
    const k = height / SUN.y, x = -SUN.x * k, z = -SUN.z * k, { terrain } = this;
    // A flat shape cannot follow a cliff: only cast where the ground is fairly even
    const y0 = terrain.heightAt(p.x, p.s), y1 = terrain.heightAt(p.x + x / 2, p.s - z / 2), y2 = terrain.heightAt(p.x + x, p.s - z), length = Math.hypot(x, z);
    if (Math.abs(y2 - y0) > length * 0.3 || Math.abs(y1 - (y0 + y2) / 2) > 5 + length * 0.05) return;
    p.shadow = { x, z, y: this.terrain.heightAt(p.x + x, p.s - z) + 3, wide, pointed };
    p.lit = this.terrain.sunAt(p.x, p.s);
  }

  // Scenery for one stretch of canyon. Nothing tall ever stands in the flight corridor.
  plant(slot, SLOT) {
    const { terrain } = this;
    let seed = slot * 9301 + 49297;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let i = 0; i < 4; i++) rnd();
    const list = [], kinds = BIOME_PROPS[terrain.biome];
    const add = (model, x, s, scale, tint, sy = 1, sink = 5) => list.push({ model, lod: LIGHTER.has(model) ? `${model}Far` : null, x, s, y: terrain.heightAt(x, s) - sink, scale, tint, sy, ry: rnd() * TAU });
    for (let i = 0; i < 7; i++) {
      const side = i % 2 ? 1 : -1, s = (slot + rnd()) * SLOT;
      const x = side * (110 + Math.pow(rnd(), 1.4) * 620), kind = kinds[rnd() < 0.62 ? 0 : 1];
      const inside = Math.abs(x) < 300;
      const plantLike = kind !== 'boulder';
      add(kind, x, s, (inside ? 0.55 + rnd() * 0.5 : 0.9 + rnd() * 1.3), plantLike ? 'plant' : 'mid', inside ? 0.9 : 1);
    }
    for (const p of list) {
      const tall = SHADOWS[p.model];
      if (tall) this.shade(p, tall[0] * p.scale * p.sy, tall[1] * p.scale, tall[2]);
    }
    // Ground cover in loose drifts, never in the river
    const [first, second] = GROUND_COVER[terrain.biome];
    for (let i = 0; i < 15; i++) {
      const s = (slot + rnd()) * SLOT, x = (rnd() * 2 - 1) * (rnd() < 0.7 ? 260 : 480), kind = rnd(), model = kind < 0.45 ? 'stones' : kind < 0.8 ? first : second;
      const slope = Math.hypot(terrain.heightAt(x + 7, s) - terrain.heightAt(x - 7, s), terrain.heightAt(x, s + 7) - terrain.heightAt(x, s - 7)) / 14;
      if (terrain.heightAt(x, s) < -104 || slope > 0.55) continue; // not in the river, not on a bank
      add(model, x, s, 0.7 + rnd() * 0.9, model === 'stones' ? 'mid' : model === 'grass' ? 'plant' : 'straw', 1, 1);
      list[list.length - 1].cover = true;
    }
    if (rnd() < 0.2) add('spire', (rnd() < 0.5 ? -1 : 1) * (330 + rnd() * 90), (slot + 0.5) * SLOT, 1.5 + rnd() * 1.3, 'mid', 1.1, 10);
    if (slot % 9 === 4) {
      add('tower', (rnd() < 0.5 ? -1 : 1) * (318 + rnd() * 50), (slot + 0.5) * SLOT, 1.2, 'river', 1, 10);
      const t = list[list.length - 1];
      return list.filter(p => p === t || Math.hypot(p.x - t.x, p.s - t.s) > 48); // cleared ground around it
    }
    if (slot % 38 === 20) list.push({ model: 'arch', x: 0, y: 0, s: (slot + 0.5) * SLOT, scale: 1, tint: 'mid', sy: 1, ry: 0 });
    if (slot % 38 === 1) list.push({ model: 'gate', x: 0, y: 0, s: (slot + 0.5) * SLOT, scale: 1, tint: 'river', sy: 1, ry: 0 });
    return list;
  }

  drawWorldObjects(world) {
    for (const o of world.worldObjects.objects) {
      this.models.draw(o.type, X(o.x), o.alt, Z(o.y), { rx: o.rx, ry: o.ry, scale: o.scale, accent: this.terrain.rock });
    }
  }

  // ── Player ── the ship itself is only visible from outside
  drawPlayer(p, world) {
    const { fx, models, time } = this;
    const c = this.center(p), color = rgb(playerColor(p));
    const warning = p.overdrive > 0 && p.overdrive < OVERDRIVE.warnFrames && Math.floor(p.overdrive / 8) % 2 === 0;
    const hunting = p.overdrive > 0 && !warning;
    this.light({ x: c.x, y: c.y, z: c.z - 40 }, hunting ? 2.2 : 0.35, hunting ? GOLD : color);
    if (world.mods.wingman) {
      const d = dronePosition(p), q = V(d.x, d.y, d.alt);
      models.draw('drone', q.x, q.y, q.z, { rz: -this.ease(p, 'droneBank', p.vx * 0.12, 5), accent: color });
      fx.segment(FX.FLAME, { x: q.x, y: q.y, z: q.z + 26 }, { x: q.x, y: q.y, z: q.z + 8 }, 8, FLAME, 1);
    }
    if (!this.outside) return;

    const bank = this.ease(p, 'bank2', clamp(p.vx * 0.13, -0.8, 0.8), 9), climb = this.ease(p, 'climb2', clamp(p.valt * 0.07, -0.4, 0.4), 9);
    const type = p.id === 1 ? 0 : p.shipType || 0;
    if (!(p.invincibleTimer > 0 && Math.floor(p.invincibleTimer / 4) % 2 === 0)) {
      models.draw(`ship${type}`, c.x, c.y, c.z, { rz: -bank - this.rollAngle(p), rx: climb, ry: -bank * 0.25, accent: hunting ? GOLD : color, tint: hunting ? GOLD : null, tintAmount: 0.4 });
    }
    if (p.rollTimer > 0) this.drawRoll(p, c, bank, color);
    const tilt = bank + this.rollAngle(p);
    const [ex, ez, es] = ENGINES[type], len = (26 + (p.speedBoost > 0 || hunting ? 26 : 0)) * es * (0.9 + Math.random() * 0.2);
    for (const side of [-1, 1]) {
      const x = c.x + ex * side * Math.cos(tilt), y = c.y - ex * side * Math.sin(tilt);
      fx.segment(FX.FLAME, { x, y, z: c.z + ez + len }, { x, y, z: c.z + ez - 2 }, 9 * es, hunting ? GOLD : FLAME, 1.4, side * 3);
      fx.glow(x, y, c.z + ez + 2, 15 * es, hunting ? GOLD : FLAME, 0.9);
    }
    if (p.shieldHP > 0 || p.shieldHit > 0) fx.add(FX.SHIELD, c.x, c.y, c.z + 4, 66, 48, POWER, 0.16 + p.shieldHP * 0.05 + p.shieldHit * 0.05, p.shieldHit / 20);
    if (hunting) {
      fx.add(FX.SHIELD, c.x, c.y, c.z + 4, 74, 54, GOLD, 0.6, 0.12 + 0.08 * Math.sin(time * 12));
      fx.glow(c.x, c.y, c.z - 10, 130, GOLD, 0.3);
    }
    const e = world.bombEffect;
    if (e && e.playerId === p.id) fx.add(FX.SHIELD, c.x, c.y, c.z + 4, 74, 54, e.type === 'void' ? rgb('#b57bff') : GOLD, 0.7 * Math.min(1, e.timer / 20), 0.15);
    if (world.muzzle > 0 && p.fireCooldown > 0) for (const side of [-1, 1]) fx.glow(c.x + side * 11, c.y - 1, c.z - 24, 26, color, 0.3 * world.muzzle);

  }

  // One full turn, fast at first
  rollAngle(p) {
    if (p.rollTimer <= 0) return 0;
    const k = clamp((ROLL.frames - p.rollTimer + this.alpha) / ROLL.frames, 0, 1);
    return p.rollDir * TAU * (1 - Math.pow(1 - k, 2.2));
  }

  // Ribbons off the wing tips
  drawRoll(p, c, bank, color) {
    const { fx } = this, now = bank + this.rollAngle(p), k = 1 - p.rollTimer / ROLL.frames;
    const tint = p.rollPerfect ? GOLD : color, power = (p.rollPerfect ? 1.5 : 0.9) * Math.sin(Math.min(1, k * 1.1 + 0.15) * Math.PI);
    for (const side of [-1, 1]) {
      let prev = null;
      for (let i = 0; i <= 9; i++) {
        const a = now - p.rollDir * i * 0.2 * (1 - k * 0.6), q = { x: c.x + Math.cos(a) * 24 * side, y: c.y - Math.sin(a) * 24 * side, z: c.z + 6 + i * 6 };
        if (prev) fx.beam(prev, q, 6, tint, power * (1 - i / 10));
        prev = q;
      }
    }
  }

  drawCockpit(p, world) {
    const [frame, guns] = this.cockpit, fx = this.menuFx;
    const bank = this.ease(p, 'sway', clamp(p.vx * 0.16, -1, 1), 5), climb = this.ease(p, 'swayY', clamp(p.valt * 0.16, -1, 1), 5);
    const hunting = p.overdrive > 0 && !(p.overdrive < OVERDRIVE.warnFrames && Math.floor(p.overdrive / 8) % 2 === 0);
    const accent = hunting ? GOLD : p.fuel / p.maxFuel < 0.25 && Math.sin(this.time * 14) > 0 ? DANGER : rgb(playerColor(p));
    const jolt = world.hurtFlash > 0 ? Math.random() * 6 : 0;
    // The frame lags behind the turn a little, so it feels like a thing around you
    const ox = -bank * 9 + jolt, oy = -climb * 7 - jolt + Math.sin(this.time * 1.7) * 0.8;
    frame.add(ox, oy, 0, { rz: bank * 0.012, accent });
    const hw = this.halfWidth, gx = Math.min(hw * 0.56, 250), kick = world.muzzle > 0 ? world.muzzle * 5 : 0;
    for (const side of [-1, 1]) {
      const recoil = p.gunSide === side || p.spreadLevel > 0 ? kick : 0;
      guns.add(ox * 1.4 + side * gx, oy * 1.4 + 84 - this.halfHeight, -40 + recoil, { ry: side * 0.16, rx: 0.1, accent });
      if (recoil) fx.glow(ox * 1.4 + side * (gx - 40), oy * 1.4 + 114 - this.halfHeight, -270, 120, accent, 0.45 * world.muzzle);
    }
    if (p.shieldHP > 0 || p.shieldHit > 0) fx.add(FX.SHIELD, 0, 0, -80, hw * 2.7, this.halfHeight * 2.9, POWER, 0.07 + p.shieldHP * 0.02 + p.shieldHit * 0.035, p.shieldHit / 20);
    if (hunting) fx.add(FX.SHIELD, 0, 0, -80, hw * 2.6, this.halfHeight * 2.8, GOLD, 0.3, 0.1 + 0.06 * Math.sin(this.time * 12));
    const e = world.bombEffect;
    if (e && e.playerId === p.id) fx.add(FX.SHIELD, 0, 0, -80, hw * 2.6, this.halfHeight * 2.8, e.type === 'void' ? rgb('#b57bff') : rgb('#ffc23d'), 0.34 * Math.min(1, e.timer / 20), 0.15);
  }

  // ── Enemies ──
  drawEnemies(world) {
    const { fx, models, time } = this;
    const frozen = world.bombEffect && world.bombEffect.type === 'void';
    const farther = world.enemies.length > 60 ? -260 : -560; // where the lighter models take over
    for (const e of world.enemies) {
      const c = this.center(e), type = e.enemyType, color = e.bounty ? GOLD : rgb(enemyColor(type));
      if (c.z > this.nearest) continue; // already past you
      const bank = this.ease(e, 'bank', clamp(e.vx * 0.3, -0.9, 0.9), 6);
      const dive = this.ease(e, 'dive', clamp(-e.valt * 0.16, -0.4, 0.4), 6);
      const o = {
        accent: e.oil > 0 ? OIL : color, flash: e.flash * 0.07, tint: null, tintAmount: 1,
        // Nose down toward you, so its top side reads clearly
        rx: 0.62 + dive + Math.sin(e.animTimer * 2.2) * 0.05, ry: bank * 0.3, rz: bank,
      };
      if (frozen) { o.tint = rgb('#7d5cff'); o.tintAmount = 0.7; }
      else if (e.shocked > 0) { o.tint = VOLT; o.tintAmount = 0.4 + Math.random() * 0.7; }
      else if (e.burn > 0) { o.tint = FIRE; o.tintAmount = 0.35 + 0.2 * Math.sin(time * 20 + e.x); }
      else if (e.charge > 0) { o.tint = DANGER; o.tintAmount = e.charge * 0.7; }
      // Turn tail when the player is in overdrive
      const turn = this.ease(e, 'turn', e.fleeing ? 1 : 0, 9);
      if (turn > 0.01) { o.ry += turn * Math.PI; o.rx *= 1 - turn * 1.6; }

      switch (type) {
        case 'kamikaze':
          o.rx = 0.25; o.rz = time * 7 + e.animTimer;
          fx.glow(c.x, c.y, c.z - 20, 70, color, 0.9);
          break;
        case 'spawner':
          o.rx = 1.35; o.ry = 0; o.rz = 0;
          o.order = 'XYZ';
          fx.add(FX.PORTAL, c.x, c.y, c.z + 6, 62, 62, color, 1 + 0.7 * (1 - e.spawnTimer / e.spawnRate));
          break;
        case 'mine': {
          o.rx = time * 0.6; o.ry = time * 0.9; o.rz = time * 0.8;
          const beat = e.fuse ? (Math.floor(e.fuse / 3) % 2 ? 1.2 : 0.2) : 0.35 + 0.3 * Math.sin(time * 5 + e.animTimer);
          fx.glow(c.x, c.y, c.z + 14, 60 + (e.fuse ? 60 : 0), e.fuse ? DANGER : color, beat);
          if (e.fuse) fx.add(FX.RING, c.x, c.y, c.z, e.explosionRadius * 1.7, e.explosionRadius * 1.7, DANGER, 1.4, 0.35);
          break;
        }
        case 'fuelRock':
          o.rx = 0.5; o.ry = time * 0.8 + e.animTimer; o.rz = 0.2;
          break;
      }
      if (e.bounty) {
        fx.glow(c.x, c.y, c.z - 10, 150 + 20 * Math.sin(time * 7), GOLD, 0.55);
        fx.add(FX.RETICLE, c.x, c.y, c.z + 30, e.w * 1.7, e.w * 1.7, GOLD, 1, 0, 0, time * 1.4);
      }
      models.draw(LIGHTER.has(type) && c.z < farther ? `${type}Far` : type, c.x, c.y, c.z, o);

      if (e.hasShield && (e.shieldHP > 0 || e.shieldHit > 0)) {
        if (e.shieldHit > 0) e.shieldHit -= this.sdt * 60;
        fx.add(FX.SHIELD, c.x, c.y, c.z + 34, e.w * 1.35, e.w * 1.2, SHIELD, 0.55 + e.shieldHP * 0.2, Math.max(0, e.shieldHit / 10));
      }
      if (e.charge > 0 && !e.isStationary) { // light gathers at the muzzle until the shot leaves
        const k = e.charge, s = Math.max(1, -c.z / 520) * (type === 'small' ? 1 : 1.4);
        fx.glow(c.x, c.y - 4, c.z + e.h, (18 + k * 52) * s, DANGER, 0.5 + k);
        fx.add(FX.RING, c.x, c.y - 4, c.z + e.h, (110 - k * 84) * s, (110 - k * 84) * s, DANGER, 0.5 + k, 0.3);
      }
      if (e.burn > 0) this.drawFlames(c, e.w * 0.36, e.animTimer);
      if (e.maxHp > 1 && e.hp < e.maxHp) {
        const w = e.w * 0.8, k = Math.max(0, e.hp / e.maxHp), y = c.y + e.vh + 14, z = c.z + 10;
        fx.beam({ x: c.x - w / 2, y, z }, { x: c.x + w / 2, y, z }, 7, WHITE, 0.25);
        fx.beam({ x: c.x - w / 2, y, z: z + 1 }, { x: c.x - w / 2 + w * k, y, z: z + 1 }, 7, k > 0.5 ? POWER : k > 0.25 ? GOLD : DANGER, 1.2);
      }
    }
  }

  drawFlames(c, size, seed) {
    for (let i = 0; i < 3; i++) {
      const t = (this.time * 1.3 + seed + i / 3) % 1, x = c.x + Math.sin(seed * 9 + i * 2) * size * 0.5, y = c.y + t * size * 2.6, d = size * (2 + t * 1.4);
      this.fx.add(FX.SMOKE, x, y + size * 1.4, c.z + 13, d * 1.2, d * 1.2, SMOKE, 0.5, t, 0, seed + i * 0.37);
      this.fx.add(FX.FIRE, x, y, c.z + 14, d, d * 1.2, FIRE, 0.9, t * 0.8, 0, seed + i * 0.37);
    }
  }

  drawBoss(b, world) {
    if (b.kind && b.kind !== 'dreadnought') { this.bossArt.draw(b, world); return; }
    const { fx, models, time } = this;
    const c = this.center(b), s = [0, 2.05, 2.6, 3.12][b.tier];
    const base = rgb('#ff44ff');
    if (b.dying) {
      c.x += (Math.random() - 0.5) * 12; c.y += (Math.random() - 0.5) * 12;
      const k = 1 - b.deathTimer / 120;
      fx.glow(c.x, c.y, c.z + 80, b.w * (1 + k * 2.4), WHITE, k * k * 1.3);
      this.light(c, 2 + k * 6, GOLD);
    }
    const open = this.ease(b, 'open', b.phase === 'recover' || b.dying ? 1 : b.phase === 'windup' ? 0.35 : b.phase === 'strike' ? 0.5 : 0, 9);
    const k = b.phase === 'windup' ? 1 - b.phaseTimer / b.phaseLength : 0;
    const attack = ATTACK_COLOR[b.attack];
    const coreColor = b.phase === 'recover' ? OPEN : b.phase === 'idle' ? base : attack;
    const bank = this.ease(b, 'roll', clamp((b.x - (b.prevX ?? b.x)) * 0.14, -0.3, 0.3), 3);
    const tilt = 0.85 + Math.sin(b.animTimer) * 0.06;
    models.draw(`boss${b.tier}`, c.x, c.y, c.z, {
      rx: tilt, rz: bank, accent: b.oil > 0 ? OIL : base, flash: b.flash * 0.02 + (b.dying && b.deathTimer % 8 < 4 ? 0.4 : 0),
      tint: k > 0 ? attack : b.burn > 0 ? FIRE : null, tintAmount: k > 0 ? k * 0.4 : 0.3,
    });
    // Core position on the tilted hull: drafted at (0, -7, 10), nose toward the player
    const oy = 10 * s, oz = 7 * s;
    const core = { x: c.x - Math.sin(bank) * oy, y: c.y + oy * Math.cos(tilt) - oz * Math.sin(tilt), z: c.z + oy * Math.sin(tilt) + oz * Math.cos(tilt) };
    const beat = 1 + 0.08 * Math.sin(time * 9) + k * 0.3;
    models.draw('bossCore', core.x, core.y, core.z, { rx: tilt, scale: s * beat * (0.85 + open * 0.3), accent: coreColor, flash: b.flash * 0.04 });
    fx.glow(core.x, core.y, core.z + 9 * s, (34 + open * 36 + k * 40) * s, coreColor, 0.3 + open * 0.35 + k * 0.45);
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU, out = open * 9 * s, px = Math.sin(a) * out, pz = Math.cos(a) * out, lift = (8 - open * 4) * s;
      models.draw('bossShutter', core.x + px, core.y + lift * Math.cos(tilt) - pz * Math.sin(tilt), core.z + lift * Math.sin(tilt) + pz * Math.cos(tilt), { order: 'XYZ', rx: tilt, ry: a + Math.PI, scale: s * (1 - open * 0.25), accent: base });
    }
    if (b.burn > 0) this.drawFlames({ ...c, z: c.z + 60 }, 34, 0.4);
    this.light({ x: core.x, y: core.y, z: core.z + 60 }, 1.2 + k * 2 + open, coreColor);

    // Each attack shows exactly where it will land
    if (b.phase === 'windup') {
      const from = V(b.x + b.w / 2, b.y + b.h, b.alt), locked = b.phaseTimer <= BOSS.aimLockFrames;
      const points = bossPattern(b, 0);
      const flicker = locked ? (b.phaseTimer % 4 < 2 ? 0.8 : 0.3) : 0.25 + k * 0.4;
      for (const p of points) {
        const to = V(p.x, PLAYER_Y - 10, p.alt), reach = b.attack === 'aimed' ? 1 : 0.2 + k * 0.8;
        fx.beam(from, mixv(from, to, reach), locked ? 5 : 3, locked ? WHITE : attack, flicker * (b.attack === 'aimed' ? 0.8 : 0.45));
        // Markers just ahead of the cockpit: these are the spots to avoid
        const mark = mixv(from, to, 0.76), size = 46 - k * 14;
        fx.add(FX.DARK, mark.x, mark.y, mark.z - 2, 34, 34, rgb('#1a0410'), 0.45 * k);
        fx.add(FX.RETICLE, mark.x, mark.y, mark.z, size, size, attack, (0.4 + k) * (locked ? flicker : 1), 0, 0, time * 2);
        fx.glow(mark.x, mark.y, mark.z, 18, locked ? WHITE : attack, 0.5 + k * 0.6);
      }
      for (let i = 0; i < 3; i++) {
        const t = (k * 2 + i / 3) % 1, R = (150 - t * 118) * s;
        fx.add(FX.RING, core.x, core.y, core.z + 20, R, R, attack, 0.3 + t, 0.4);
      }
    }
    if (b.phase === 'recover' && !b.dying) {
      const R = (62 + 12 * Math.sin(time * 12)) * s * 0.8;
      fx.add(FX.RETICLE, core.x, core.y, core.z + 26, R, R, OPEN, 1.4, 0, 0, time * 2);
    }
  }

  drawHazards(world) {
    const { fx, models, time } = this;
    for (const h of world.hazards) {
      if (h.warn > 0) { this.drawHazardPath(h); continue; }
      const c = this.center(h);
      if (c.z > this.nearest) continue;
      models.draw('sawblade', c.x, c.y, c.z, { rz: time * 13, rx: 0.12, ry: Math.sin(time * 2) * 0.12, accent: ORANGE });
      fx.add(FX.RING, c.x, c.y, c.z + 6, h.w * 1.16, h.w * 1.16, ORANGE, 0.9, 0.3);
      this.light(c, 1.6, ORANGE);
    }
  }

  // A tunnel of hoops along the way the saw will really go, bounces included
  drawHazardPath(h) {
    const k = 1 - h.warn / TELEGRAPH.hazardWarn, ghost = { ...h };
    const pulse = (this.time * 2.4) % 1;
    for (let i = 0; ghost.y < PLAYER_Y - 20 && i < 200; i++) {
      stepHazard(ghost);
      if (i % 7 !== 0 || ghost.y < 0) continue;
      const near = ghost.y / PLAYER_Y, lit = Math.abs(((near * 2 - pulse) % 1 + 1) % 1 - 0.5) < 0.14 ? 1 : 0.35;
      this.fx.add(FX.RING, X(ghost.x + h.w / 2), ghost.alt, Z(ghost.y), h.w, h.w, ORANGE, (0.25 + k * 0.6) * lit, 0.55);
    }
  }

  drawPowerups(world) {
    const { fx, models, time } = this;
    for (const pu of world.powerups) {
      const q = this.at(pu), x = X(q.x), y = q.alt + Math.sin(pu.bobTime) * 4, z = Z(q.y);
      if (z > this.nearest) continue;
      if (pu.kind === 'fuel') {
        models.draw('canister', x, y, z, { rx: 0.4, rz: 0.3, ry: time * 2, accent: GOLD });
        fx.add(FX.RETICLE, x, y, z, 62, 62, GOLD, 0.8, 0, 0, time);
      } else if (pu.kind === 'overdrive') {
        models.draw('star', x, y, z, { ry: time * 3, scale: 1.25 + 0.12 * Math.sin(time * 8), accent: GOLD });
        fx.glow(x, y, z - 6, 170 + 20 * Math.sin(time * 8), GOLD, 0.7);
        const t = (time * 1.2) % 1;
        fx.add(FX.RING, x, y, z, 60 + 160 * t, 60 + 160 * t, GOLD, 1, t);
        this.light({ x, y, z }, 2, GOLD);
      } else if (pu.kind === 'salvage') {
        // Tumbling scrap that never hides its gear for long. No ring and no beam: those belong to fuel and overdrive.
        // It sits on a dark patch, so it stands out from orange rock too, and a glint catches the eye.
        const size = (pu.big ? 1.7 : 1) * clamp(-z / 620, 1, 1.5), spin = time * 2.2 + pu.x, glint = Math.pow(Math.max(0, Math.sin(time * 5 + pu.x)), 12);
        fx.add(FX.DARK, x, y, z - 12, 58 * size, 58 * size, SOOT, 0.6);
        models.draw('salvage', x, y, z, { rz: spin, rx: Math.sin(spin * 0.7) * 0.8, ry: Math.cos(spin * 0.9) * 0.8, scale: size });
        fx.glow(x, y, z - 8, 60 * size, SCRAP, 0.6);
        if (glint > 0.05) fx.glow(x + 4 * size, y + 4 * size, z + 9 * size, 26 * size, WHITE, glint);
      } else {
        const color = rgb(POWERUP_COLOR[pu.kind]);
        models.draw('capsule', x, y, z, { rz: time * 0.9, accent: color });
        this.drawIcon(pu.kind, x, y, z + 6, color);
        fx.glow(x, y, z - 6, 84, color, 0.35);
      }
    }
  }

  // What is inside a capsule, as small models
  drawIcon(kind, x, y, z, color) {
    const { models, time } = this, spin = Math.sin(time * 2.4) * 0.5, up = { rx: 1.57, order: 'XYZ' };
    const bolt = (dx, dy, rz, scale = 0.75) => models.draw('bolt', x + dx, y + dy, z, { ...up, ry: rz, scale, accent: color });
    if (kind === 'spread') { bolt(0, 1, 0); bolt(-7, -1, -0.45); bolt(7, -1, 0.45); }
    else if (kind === 'rapid') for (const d of [-6, 0, 6]) bolt(d, d * 0.7, 0, 0.62);
    else if (kind === 'rocket') models.draw('rocket', x, y, z, { ...up, scale: 0.95, accent: color });
    else if (kind === 'speed') { bolt(-4, 3, -0.8, 0.6); bolt(4, 3, 0.8, 0.6); bolt(-4, -5, -0.8, 0.6); bolt(4, -5, 0.8, 0.6); }
    else if (kind === 'shield') models.draw('bossShutter', x, y - 5, z, { rx: 1.57, order: 'XYZ', scale: 1.1, accent: color, tint: color, tintAmount: 0.9 });
    else models.draw('star', x, y, z, { ry: spin, scale: 0.42, accent: color });
  }

  // ── Shots ──
  drawBullets(world, lead) {
    const { fx, models, time } = this;
    const shot = world.mods.incendiary ? FIRE : lead.overdrive > 0 ? GOLD : rgb(playerColor(lead));
    const cx = lead.x + lead.w / 2;
    for (const b of world.bullets) {
      const q = this.at(b), z = Z(q.y);
      let x = X(q.x), y = q.alt;
      if (b.owner === 'player') {
        // Leaves the gun on the wing and closes in on its true line of fire
        const k = Math.max(0, 1 - b.age / 13), spreadOut = this.outside ? 0.35 : 1;
        x += b.side * 34 * k * k * spreadOut;
        y -= 20 * k * k * spreadOut * (b.side ? 1 : 0);
        const ry = Math.atan2(-b.vx, -b.vy * DEPTH), rx = Math.atan2(b.valt, -b.vy * DEPTH);
        if (b.isRocket) {
          models.draw('rocket', x, y, z, { rx, ry, rz: time * 6, accent: ORANGE });
          fx.segment(FX.FLAME, { x, y, z: z + 48 }, { x, y, z: z + 10 }, 13, ORANGE, 1.4, b.side);
          fx.glow(x, y, z + 12, 30, ORANGE, 0.7);
        } else {
          // Small as it leaves the muzzle, or tracers would fill the view
          const grow = this.outside ? 1 : clamp(b.age / 7, 0.12, 1);
          if (b.reflected) {
            models.draw('orb', x, y, z, { rx: time * 9, ry: time * 7, scale: 1.3, accent: GOLD });
            fx.beam({ x: x - b.vx * 4, y: y - b.valt * 4, z: z - b.vy * 4 * DEPTH }, { x, y, z }, 16, GOLD, 1.4);
            fx.glow(x, y, z, 54, GOLD, 0.9);
            continue;
          }
          models.draw('bolt', x, y, z, { rx, ry, scale: 1.25 * grow, accent: shot });
          fx.glow(x, y, z, 20 * grow, shot, 0.4 * grow);
        }
        continue;
      }
      if (z > this.nearest) continue;
      // Shots stay readable far away: never smaller than a few pixels
      const s = Math.max(1, -z / 480), p = 1 + 0.12 * Math.sin(time * 16 + b.x);
      fx.add(FX.DARK, x, y, z - 4, 40 * s, 40 * s, rgb('#1a0410'), 0.5);
      models.draw(z < -300 ? 'orbFar' : 'orb', x, y, z, { rx: time * 5, ry: time * 4, scale: s * p, accent: DANGER });
      fx.glow(x, y, z + 6, 38 * s, DANGER, 0.55);
      // A ring closes in as it arrives: red if it will hit, pale if it will just miss
      const left = PLAYER_Y - q.y;
      if (left > 0 && left < 230 && lead.alive) {
        const t = left / b.vy, dx = Math.abs(b.x + b.vx * t - cx), da = Math.abs(b.alt + b.valt * t - lead.alt);
        const hits = dx < lead.w / 2 + 6 && da < lead.vh + 6;
        if (hits || (dx < 50 && da < 44)) {
          const R = 26 + left * 0.3;
          const now = hits && t <= ROLL.perfectFrames + 1; // roll at this moment and it goes back
          fx.add(FX.RETICLE, x, y, z + 8, R, R, now ? WHITE : hits ? DANGER : GOLD, now ? 2.6 : hits ? 1.5 : 0.6, 0, 0, time * (hits ? 5 : 1));
          if (hits) fx.add(FX.RING, x, y, z + 7, 34, 34, now ? WHITE : DANGER, now ? 2 : 0.8, 0.75); // the big ring closes onto this one
        }
      }
    }
    if (lead.alive && lead.lock && lead.lock.alive && lead.lock.type !== 'boss' && !this.outside) {
      const c = this.center(lead.lock), size = lead.lock.w * 1.35 * Math.max(1, -c.z / 1100);
      fx.add(FX.RETICLE, c.x, c.y, c.z + 40, size, size, LOCK, 1.1, 0, 0, 0.785);
    }
  }

  drawBarrier(world) {
    const w = world.bombEffect;
    if (!w || w.type !== 'wall') return;
    const fade = Math.min(1, w.timer / 30, (w.length - w.timer) / 10 + 0.1);
    this.fx.add(FX.HEX, 0, WORLD_ALT / 2, Z(w.y), WORLD_W + 200, WORLD_ALT + 220, POWER, 0.6 * fade);
  }

  // ── Effects ──
  drawEffects() {
    const { fx, models } = this;
    for (const p of particles) {
      const s = p.size * Math.min(1, p.life * 1.8), z = Z(p.y);
      if (z > this.nearest) continue;
      const o = { scale: s * (p.kind === 'chunk' ? 1.5 : 1), rx: p.rx, ry: p.ry, accent: rgb(p.color) };
      if (p.kind === 'shard') { o.tint = FIRE; o.tintAmount = p.life * 0.4; }
      models.draw(p.kind, X(p.x), p.alt, z, o);
    }
    for (const b of blasts) {
      if (b.age < 0) continue;
      const t = b.age / b.dur, c = V(b.x, b.y, b.alt), color = rgb(b.color);
      const near = this.outside ? 1 : clamp(-c.z / 160, 0.15, 1); // keep nearby blasts from filling the view
      for (let i = 0; i < 4; i++) {
        const a = b.seed + i * 2.4, k = 1 - Math.pow(1 - t, 3), out = b.size * 0.34 * k * (i ? 1 : 0);
        const x = c.x + Math.cos(a) * out, y = c.y + Math.sin(a) * out * 0.8 + t * 10, size = b.size * (i ? 1 : 1.5) * near * (0.55 + k * 0.95);
        fx.add(FX.SMOKE, x, y + t * 12, c.z + 2 + i, size * 1.25, size * 1.25, SMOKE, 0.75, t, a * 0.3, b.seed + i * 0.31);
        fx.add(FX.FIRE, x, y, c.z + 8 + i, size, size, color, 1, t, a * 0.3, b.seed + i * 0.31);
      }
      fx.glow(c.x, c.y, c.z + 8, b.size * 2.2 * near, color, Math.max(0, 1 - t * 2.6) * 0.8);
      if (b.size > 40) this.light(c, (b.size / 30) * (1 - t), color);
    }
    for (const r of rings) {
      const t = r.age / r.dur, z = Z(r.y);
      if (z > this.nearest) continue;
      const k = r.inward ? 1 - t : 1 - Math.pow(1 - t, 2.4), d = Math.max(4, r.radius * 2 * k * clamp(-z / 260, 0.35, 1));
      fx.add(FX.RING, X(r.x), r.alt, z, d, d, rgb(r.color), 0.8 * clamp(-z / 500, 0.3, 1), r.inward ? 0.3 : t);
    }
    for (const a of arcs) this.drawArc(a);
  }

  drawArc(a) {
    const from = V(a.x1, a.y1, a.alt1), to = V(a.x2, a.y2, a.alt2);
    const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z), steps = clamp(len / 40 | 0, 4, 9);
    const fade = 1 - a.age / a.dur, seed = a.seed + Math.floor(a.age / 2) * 13, j = Math.min(26, len * 0.12);
    let prev = from;
    for (let i = 1; i <= steps; i++) {
      const p = mixv(from, to, i / steps);
      if (i < steps) { p.x += Math.sin(seed + i * 7.3) * j; p.y += Math.cos(seed * 1.7 + i * 5.1) * j; }
      this.fx.beam(prev, p, 11, rgb(a.color), 1.8 * fade);
      prev = p;
    }
    this.fx.glow(to.x, to.y, to.z + 10, 80, rgb(a.color), fade);
  }

  // ── Menu ── drawn in camera space, so it lines up with the HUD text
  drawMenu({ ship, unlocked, shipSwap, logo = true }) {
    const t = this.menuTime, m = this.menuModels, fx = this.menuFx;
    // Units are those of the interface, from the middle. Sideways the ship has the left half to itself.
    const left = flat ? -160 : 0, title = 'RESCRAMBLE', s = flat ? 6 : Math.min(8.4, this.halfWidth * 0.0305), advance = 5.35 * s, color = rgb(SHIPS[ship].color);
    if (logo) for (let i = 0; i < title.length; i++) {
      const x = (i - (title.length - 1) / 2) * advance, wave = Math.sin(t * 1.4 - i * 0.5);
      m.draw(`letter${title[i]}`, x + left, (flat ? 87 : 222) + wave * 2, 30, { scale: s, sz: 1.6, rx: -0.12, ry: Math.sin(t * 0.6) * 0.22 - x * 0.0004, accent: i < 2 ? rgb('#e0213f') : rgb('#9fb0d6') });
    }
    const pop = 1 + Math.max(0, 1 - shipSwap * 5) * 0.35, y = (flat ? 0 : 62) + Math.sin(t * 1.4) * 4;
    m.draw(`ship${ship}`, left, y, 40, {
      scale: (flat ? 2.7 : 3.1) * pop, rx: 0.42, ry: t * 0.6, rz: 0, order: 'XYZ',
      accent: unlocked ? color : rgb('#20242e'), flash: Math.max(0, 1 - shipSwap * 6) * 0.8,
    });
    fx.add(FX.DARK, left, y - 20, -90, 420, 260, rgb('#0a0f22'), 0.55);
  }
}

const LIGHTER = new Set(['pine', 'deadTree', 'crystal', 'boulder', 'small', 'medium', 'big', 'kamikaze', 'mine']);
// Height, width and whether the shadow comes to a point
const SHADOWS = { pine: [46, 26, 1], deadTree: [36, 12, 1], crystal: [36, 24, 1], boulder: [13, 30, 0] };
const GROUND_COVER = [['scrub', 'grass'], ['scrub', 'stones'], ['stones', 'scrub'], ['grass', 'grass']];
const _straw = new THREE.Color();
const BIOME_PROPS = [['pine', 'boulder'], ['pine', 'crystal'], ['deadTree', 'boulder'], ['crystal', 'crystal']];
