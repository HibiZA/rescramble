// ── Canyon ── a detailed landscape that streams toward the player
// The large shapes are displaced on the GPU, with sun shadows marched across the
// heightfield. Rock texture is layered on per pixel. The same height formula exists
// in JavaScript, so scenery can be planted exactly on the ground.

import * as THREE from 'three';
import { detailTexture, groundTexture } from './detail.js';

const HALF_WIDTH = 1500, BEHIND = 260, AHEAD = 4700;
// Two grids: fine near the player, coarse in the distance where haze hides it
const NEAR = { from: BEHIND, to: -1500, cell: 11, cols: 210, drop: 0 };
const FAR = { from: -1440, to: -AHEAD, cell: 33, cols: 120, drop: 5 };
export const MAX_LIGHTS = 4;
export const SUN = new THREE.Vector3(-0.52, 0.5, -0.69).normalize();

// Rock by exposure (low, mid, high), then how the land behaves:
// terrace: stepped cliffs   strata: visible layers   crack: glowing cracks   lava: molten river   gloss: wet or icy shine
// ripple: wind-blown sand or snow   pebble: loose stones
export const BIOMES = [
  { low: '#4d2a22', mid: '#8f5138', high: '#c4946a', river: '#1d7f8c', plant: '#3a5a34', skyTop: '#1f3a72', skyLow: '#e9a57c', sun: '#ffdcae', light: '#ffd2a1', shade: '#6f6f9e', terrace: 0.6, strata: 1, crack: 0, lava: 0, gloss: 0.05, ripple: 1, pebble: 0.75 },
  { low: '#33465a', mid: '#66808f', high: '#a9bdcb', river: '#1e6f8e', plant: '#2f5a52', skyTop: '#28548a', skyLow: '#a9c6d8', sun: '#fff6e6', light: '#f2dfc6', shade: '#6f92bd', terrace: 0.12, strata: 0.35, crack: 0, lava: 0, gloss: 0.5, ripple: 0.55, pebble: 0.3 },
  { low: '#17131a', mid: '#3b3338', high: '#6e6060', river: '#ff6a14', plant: '#1c171b', skyTop: '#1a1424', skyLow: '#c8603c', sun: '#ffb070', light: '#ffb489', shade: '#4f4664', terrace: 0.25, strata: 0.3, crack: 0.42, lava: 1, gloss: 0.18, ripple: 0, pebble: 1 },
  { low: '#241b42', mid: '#53437e', high: '#a58ac6', river: '#3fae6c', plant: '#4fd8b0', skyTop: '#171440', skyLow: '#c777b8', sun: '#ffd9f4', light: '#eec4f4', shade: '#5a56a8', terrace: 0.4, strata: 0.5, crack: 0.12, lava: 0, gloss: 0.25, ripple: 0, pebble: 0.8 },
];
const COLOR_KEYS = ['low', 'mid', 'high', 'river', 'plant', 'skyTop', 'skyLow', 'sun', 'light', 'shade'];
const NUMBER_KEYS = ['terrace', 'strata', 'crack', 'lava', 'gloss', 'ripple', 'pebble'];
const uniformName = (k) => 'u' + k[0].toUpperCase() + k.slice(1);

const N = 128;
const table = new Float32Array(N * N);
{ // fixed seed: the canyon is the same every run
  let s = 1234567;
  for (let i = 0; i < table.length; i++) { s = (s * 1103515245 + 12345) % 2147483648; table[i] = s / 2147483648; }
}
const at = (x, y) => table[((y % N) + N) % N * N + ((x % N) + N) % N];
function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx, b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
  return a + (b - a) * fy;
}
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// Ground height at x, s units along the canyon. Keep in step with land() in the shader.
export function groundHeight(x, s, terrace) {
  const c = Math.sin(s * 0.0011) * 62 + Math.sin(s * 0.0027 + 1) * 34, d = Math.abs(x - c);
  const n = noise(x * 0.0085 + 40, s * 0.0085) * 0.62 + noise(x * 0.024 + 9, s * 0.024) * 0.38;
  const ridge = 1 - Math.abs(noise(x * 0.0034 + 70, s * 0.0034) * 2 - 1);
  const bank = 1 - smooth(36, 120, d);
  let h = -100 + n * 48 * (1 - bank * 0.85) - 46 * bank;
  const edge = 318 + noise(s * 0.0048, x > 0 ? 11.5 : 47.5) * 150;
  const wall = smooth(0, 300, Math.abs(x) - edge);
  let rise = wall * (190 + ridge * 330 + n * 120), k = rise / 78;
  rise = mix(rise, (Math.floor(k) + smooth(0.35, 1, k - Math.floor(k))) * 78, terrace);
  const gully = Math.abs(noise(x * 0.004 + 3, s * 0.021) * 2 - 1);
  rise -= wall * (1 - gully) * 62;
  return h + rise + (noise(x * 0.055, s * 0.055) - 0.5) * (7 + wall * 20) * smooth(45, 110, d);
}

const LAND = /* glsl */`
  uniform highp sampler2D uNoise; uniform float uTerrace;
  float at(ivec2 p) { return texelFetch(uNoise, p & ${N - 1}, 0).r; }
  float noise(vec2 p) {
    ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(at(i), at(i + ivec2(1, 0)), f.x), mix(at(i + ivec2(0, 1)), at(i + ivec2(1, 1)), f.x), f.y);
  }
  float riverCenter(float s) { return sin(s * 0.0011) * 62.0 + sin(s * 0.0027 + 1.0) * 34.0; }
  float land(float x, float s, bool fine) {
    float d = abs(x - riverCenter(s));
    float n = noise(vec2(x * 0.0085 + 40.0, s * 0.0085)) * 0.62 + noise(vec2(x * 0.024 + 9.0, s * 0.024)) * 0.38;
    float ridge = 1.0 - abs(noise(vec2(x * 0.0034 + 70.0, s * 0.0034)) * 2.0 - 1.0);
    float bank = 1.0 - smoothstep(36.0, 120.0, d);
    float h = -100.0 + n * 48.0 * (1.0 - bank * 0.85) - 46.0 * bank;
    float edge = 318.0 + noise(vec2(s * 0.0048, x > 0.0 ? 11.5 : 47.5)) * 150.0;
    float wall = smoothstep(0.0, 300.0, abs(x) - edge);
    float rise = wall * (190.0 + ridge * 330.0 + n * 120.0), k = rise / 78.0;
    rise = mix(rise, (floor(k) + smoothstep(0.35, 1.0, fract(k))) * 78.0, uTerrace);
    float gully = abs(noise(vec2(x * 0.004 + 3.0, s * 0.021)) * 2.0 - 1.0);
    rise -= wall * (1.0 - gully) * 62.0;
    if (fine) h += ((noise(vec2(x, s) * 0.055) - 0.5) * (7.0 + wall * 20.0) + (noise(vec2(x, s) * 0.13 + 5.0) - 0.5) * (2.0 + wall * 7.0)) * smoothstep(45.0, 110.0, d);
    return h + rise;
  }`;

const vertexShader = /* glsl */`
  uniform float uScroll, uDrop, uCell; uniform vec3 uSunDir;
  varying vec3 vWorld, vGround; varying vec2 vLight;
  ${LAND}
  void main() {
    float x = position.x, s = uScroll - position.z;
    float h = land(x, s, true), e = max(uCell, 9.0);
    vGround = normalize(vec3(h - land(x + e, s, true), e, land(x, s + e, true) - h));
    // March toward the sun for soft shadows, and look up at the walls for sky light
    float shadow = 1.0, reach = 26.0;
    for (int i = 0; i < 7; i++) {
      vec3 q = vec3(x, h + 6.0, s) + vec3(uSunDir.x, uSunDir.y, -uSunDir.z) * reach;
      shadow = min(shadow, 0.5 + (q.y - land(q.x, q.z, false)) / reach * 3.2);
      reach *= 1.62;
    }
    float around = (land(x + 45.0, s, false) + land(x - 45.0, s, false) + land(x, s + 45.0, false) + land(x, s - 45.0, false)) * 0.25;
    vLight = vec2(clamp(shadow, 0.0, 1.0), clamp(1.0 - (around - h) / 58.0, 0.35, 1.0));
    vec4 world = modelMatrix * vec4(x, h - uDrop, position.z, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;

const WATER_LEVEL = -112;
const fragmentShader = /* glsl */`
  uniform vec3 uLow, uMid, uHigh, uRiver, uSkyTop, uSkyLow, uSun, uLight, uShade, uSunDir;
  uniform float uTime, uTravel, uClear, uStrata, uCrack, uLava, uGloss, uRipple, uPebble;
  uniform sampler2D uDetail, uGround;
  uniform vec4 uLights[${MAX_LIGHTS}]; uniform vec3 uLightColors[${MAX_LIGHTS}];
  varying vec3 vWorld, vGround; varying vec2 vLight;

  // Detail sampled from three sides, so cliffs do not smear. Returns slope in xyz, height in w.
  vec4 rock(vec3 p, vec3 w, out float crack) {
    vec4 a = texture2D(uDetail, p.zy), b = texture2D(uDetail, p.xz), c = texture2D(uDetail, p.xy);
    a.rg = a.rg * 2.0 - 1.0; b.rg = b.rg * 2.0 - 1.0; c.rg = c.rg * 2.0 - 1.0;
    crack = a.a * w.x + b.a * w.y + c.a * w.z;
    return vec4(vec3(0.0, a.g, a.r) * w.x + vec3(b.r, 0.0, b.g) * w.y + vec3(c.r, c.g, 0.0) * w.z, a.b * w.x + b.b * w.y + c.b * w.z);
  }
  void main() {
    vec3 view = cameraPosition - vWorld; float dist = length(view); view /= dist;
    vec3 P = vec3(vWorld.x, vWorld.y, vWorld.z - uTravel); // fixed to the land
    vec3 N = normalize(vGround), w = pow(abs(N), vec3(4.0)); w /= w.x + w.y + w.z;
    vec3 col;

    if (vWorld.y < ${WATER_LEVEL.toFixed(1)}) {
      // ── River ── a flat surface seen through the ground mesh
      float depth = ${WATER_LEVEL.toFixed(1)} - vWorld.y;
      vec2 uv = P.xz / 94.0;
      vec4 r1 = texture2D(uDetail, uv + vec2(0.0, uTime * 0.11)), r2 = texture2D(uDetail, uv * 2.0 + vec2(0.05, uTime * 0.23));
      vec2 ripple = (r1.rg + r2.rg - 1.0) * 0.2;
      vec3 W = normalize(vec3(-ripple.x, 1.0, -ripple.y)), R = reflect(-view, W);
      float fresnel = 0.03 + 0.72 * pow(1.0 - max(dot(W, view), 0.0), 5.0);
      vec3 sky = mix(uSkyLow, uSkyTop, smoothstep(0.0, 0.6, R.y));
      sky = mix(sky, uMid * 0.4, 0.35 + 0.5 * smoothstep(0.15, 0.6, abs(R.x))); // the cliffs mirror too
      vec3 body = mix(uRiver * 1.15 + uHigh * 0.12, uRiver * 0.42, smoothstep(0.0, 15.0, depth));
      vec3 water = mix(body * (0.35 + 0.65 * vLight.x), sky, fresnel);
      water += uSun * pow(max(dot(R, uSunDir), 0.0), 240.0) * 4.0 * vLight.x;
      float foam = smoothstep(2.6, 0.0, depth) * smoothstep(0.4, 0.7, r2.b);
      water = mix(water, vec3(0.8) * (0.4 + 0.6 * vLight.x), foam * 0.45);
      // Molten rock: dark crust drifting on a glow
      float crust = smoothstep(0.32, 0.62, texture2D(uDetail, uv * 0.5 + vec2(0.0, uTime * 0.05)).b + r1.a * -0.7 + r2.b * 0.12);
      vec3 lava = mix(uRiver * vec3(2.6, 2.1, 1.6), uLow * 0.5 + uRiver * 0.1, crust);
      col = mix(water, lava, uLava);
    } else {
      // ── Rock ──
      float crackBig, crackFine;
      vec4 big = rock(P / 210.0, w, crackBig), fine = rock(P / 47.0, w, crackFine);
      float keep = 1.0 - smoothstep(500.0, 2200.0, dist); // fine relief fades with distance
      vec3 land = N;
      float flatness = smoothstep(0.62, 0.88, land.y); // walkable ground, as opposed to cliff
      N = normalize(N - big.xyz * mix(0.62, 0.26, flatness) - fine.xyz * mix(0.5, 0.22, flatness) * keep);
      float H = big.w * 0.6 + fine.w * 0.4;
      float level = smoothstep(0.55, 0.86, mix(N.y, land.y, 0.6) + (H - 0.5) * 0.35);
      // Layers laid down over ages, bent and broken by the noise
      float layer = texture2D(uDetail, vec2((vWorld.y + big.w * 34.0) / 330.0, 0.37)).b, thin = texture2D(uDetail, vec2((vWorld.y + big.w * 20.0) / 74.0, 0.71)).b;
      vec3 cliff = mix(uMid * 0.86, mix(uLow, uHigh, smoothstep(0.34, 0.66, layer * 0.65 + thin * 0.35)), uStrata * 0.85);
      cliff = mix(cliff, uLow, smoothstep(0.62, 0.3, H) * 0.55);
      vec3 ground = mix(uMid, uHigh, 0.2 + 0.75 * smoothstep(0.3, 0.75, H));
      vec3 base = mix(cliff, ground, level);
      base *= mix(0.62 + 0.62 * H, 0.84 + 0.26 * H, flatness);

      // ── Up close ── every scale here divides the wrap length of uTravel
      float near = 1.0 - smoothstep(260.0, 1500.0, dist), grit = 0.5;
      {
        // Two layers of stones, one turned, mixed in patches so the tiling never shows
        vec4 g1 = texture2D(uGround, P.xz / 70.5), g2 = texture2D(uGround, P.zx / 112.8 + 0.37);
        float swap = smoothstep(0.42, 0.58, texture2D(uDetail, P.xz / 329.0).b);
        vec4 g = mix(g1, vec4(g2.gr, g2.ba), swap);
        // Wind sorts the ground into drifts and stony flats
        float drift = smoothstep(0.38, 0.6, texture2D(uDetail, P.xz / 987.0 + 0.2).b * 0.7 + big.w * 0.3) * uRipple;
        float stony = uPebble * (1.0 - drift * 0.88) * flatness, rock1 = g.a * stony;
        N = normalize(N - vec3(g.r * 2.0 - 1.0, 0.0, g.g * 2.0 - 1.0) * (0.35 + 0.65 * stony) * 0.85 * flatness * near);
        vec3 loose = mix(uLow * 0.9, uHigh * 1.05, g.b);
        base = mix(base, loose, rock1 * 0.72 * (0.35 + 0.65 * near));
        base *= 1.0 - (1.0 - g.a) * stony * near * 0.16;          // grit lies in the shade between stones
        base *= 1.0 + (g.b - 0.5) * 0.24 * flatness * near * (1.0 - g.a);
        // Ripples: steep on the lee side, bent by the lie of the land
        float phase = P.z * ${(Math.PI * 2 / 9.4).toFixed(6)} + P.x * 0.21 + big.w * 17.0 + fine.w * 2.2, blur = fwidth(phase);
        float show = drift * flatness * (1.0 - smoothstep(0.7, 2.4, blur));
        float crest = sin(phase + 0.45 * sin(phase));
        N = normalize(N + vec3(0.21, 0.0, 0.67) * cos(phase + 0.45 * sin(phase)) * 0.33 * show);
        base *= 1.0 + crest * 0.1 * show;
        grit = mix(0.5, g.b, near);
        // Fine fractures on the cliffs
        float hair; vec4 close = rock(P / 11.75, w, hair);
        float bare = (1.0 - flatness) * near;
        N = normalize(N - close.xyz * 0.42 * bare);
        base *= 1.0 + ((close.w - 0.5) * 0.62 - hair * 0.22) * bare;
      }
      base *= 1.0 - 0.5 * crackBig * (1.0 - level * 0.6) * (1.0 - uCrack);
      float bankWet = smoothstep(16.0, 0.0, vWorld.y - ${WATER_LEVEL.toFixed(1)});
      base *= 1.0 - bankWet * 0.45 * (1.0 - uLava);

      float sun = max(dot(N, uSunDir), 0.0) * vLight.x, ao = vLight.y * (0.6 + 0.4 * H);
      vec3 sky = mix(uShade, uSkyLow, 0.35) * (0.34 + 0.36 * N.y) * ao;
      vec3 bounce = uMid * uLight * max(-N.y * 0.5 + 0.35, 0.0) * 0.28 * ao;
      col = base * (sky + bounce + uLight * sun * 2.5);
      vec3 halfway = normalize(view + uSunDir);
      col += uLight * pow(max(dot(N, halfway), 0.0), 26.0) * (uGloss * (0.5 + grit) + bankWet * 0.3) * vLight.x * (0.4 + H);
      col += uRiver * uCrack * pow(crackBig, 1.6) * smoothstep(60.0, -100.0, vWorld.y) * (1.5 + 0.5 * sin(uTime * 1.7 + P.z * 0.01));
      col += base * uRiver * uLava * smoothstep(130.0, 0.0, vWorld.y - ${WATER_LEVEL.toFixed(1)}) * 0.9;

      for (int i = 0; i < ${MAX_LIGHTS}; i++) {
        if (uLights[i].w <= 0.0) break; // unused slots come last
        vec3 L = uLights[i].xyz - vWorld; float d2 = dot(L, L);
        col += base * uLightColors[i] * uLights[i].w * max(dot(N, normalize(L)), 0.0) / (1.0 + d2 * 0.00006);
      }
    }
    // Haze thickens with distance and low in the canyon, and glows toward the sun
    float haze = 1.0 - exp(-pow(dist / uClear, 1.8) * (1.0 + 0.5 * smoothstep(260.0, -110.0, vWorld.y)));
    haze = max(haze, smoothstep(${(AHEAD - 1300).toFixed(1)}, ${(AHEAD - 250).toFixed(1)}, dist));
    vec3 air = uSkyLow + uSun * pow(max(dot(-view, uSunDir), 0.0), 7.0) * 0.3;
    gl_FragColor = vec4(mix(col, air, haze), 1.0);
  }`;

export class Terrain {
  constructor(parent) {
    const texture = new THREE.DataTexture(table, N, N, THREE.RedFormat, THREE.FloatType);
    texture.needsUpdate = true;
    this.colors = BIOMES.map(b => Object.fromEntries(COLOR_KEYS.map(k => [k, new THREE.Color(b[k])])));
    this.palette = {};
    this.shared = {
      uTime: { value: 0 }, uTravel: { value: 0 }, uClear: { value: 3700 }, uNoise: { value: texture }, uDetail: { value: detailTexture() }, uGround: { value: groundTexture() }, uSunDir: { value: SUN },
      uLights: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector4()) },
      uLightColors: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Color(0)) },
    };
    for (const k of COLOR_KEYS) this.shared[uniformName(k)] = { value: this.palette[k] = this.colors[0][k].clone() };
    for (const k of NUMBER_KEYS) this.shared[uniformName(k)] = { value: BIOMES[0][k] };
    this.group = new THREE.Group();
    this.grids = [NEAR, FAR].map(spec => {
      const uniforms = { ...this.shared, uScroll: { value: 0 }, uDrop: { value: spec.drop }, uCell: { value: spec.cell } };
      const mesh = new THREE.Mesh(buildGrid(spec), new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms }));
      mesh.frustumCulled = false;
      mesh.renderOrder = 1; // after craft, so hidden ground is never shaded
      this.group.add(mesh);
      return { mesh, uniforms, cell: spec.cell };
    });
    this._rock = new THREE.Color();
    this.scroll = 0;
    this.biome = 0;
    parent.add(this.group);
  }

  update(dt, speed, biome, time) {
    this.scroll += dt * speed;
    // Step each grid by whole cells and slide it for the remainder, so the vertices
    // stay glued to the ground instead of swimming over it
    for (const g of this.grids) {
      const whole = Math.floor(this.scroll / g.cell) * g.cell;
      g.uniforms.uScroll.value = whole;
      g.mesh.position.z = this.scroll - whole;
    }
    this.shared.uTime.value = time % 1000;
    this.shared.uTravel.value = this.scroll % 98700; // a whole number of texture tiles at every scale used
    this.biome = biome % BIOMES.length;
    const k = 1 - Math.exp(-dt * 0.8), next = BIOMES[this.biome];
    for (const key of COLOR_KEYS) this.palette[key].lerp(this.colors[this.biome][key], k);
    for (const key of NUMBER_KEYS) { const u = this.shared[uniformName(key)]; u.value += (next[key] - u.value) * k; }
  }
  // Straight to a landscape's look, without the slow blend
  snap(biome) {
    this.biome = biome % BIOMES.length;
    for (const key of COLOR_KEYS) this.palette[key].copy(this.colors[this.biome][key]);
    for (const key of NUMBER_KEYS) this.shared[uniformName(key)].value = BIOMES[this.biome][key];
  }
  // Loose rock and arches: the color the cliffs end up with
  get rock() { return this._rock.copy(this.palette.mid).lerp(this.palette.high, 0.34).multiplyScalar(0.92); }
  // 0-1: does the sun reach this spot, or is it behind a cliff?
  sunAt(x, along) {
    const h = this.heightAt(x, along) + 8;
    let lit = 1;
    for (let reach = 40; reach < 900; reach *= 1.7) {
      const over = h + SUN.y * reach - this.heightAt(x + SUN.x * reach, along - SUN.z * reach);
      lit = Math.min(lit, 0.5 + over / reach * 3.2);
    }
    return Math.max(0, lit);
  }
  heightAt(x, along) { return groundHeight(x, along, this.shared.uTerrace.value); }

  // How far you can see before haze takes over
  set clearAir(distance) { this.shared.uClear.value = distance; }

  // lights: [{ x, y, z, power, color }]
  setLights(lights) {
    for (let i = 0; i < MAX_LIGHTS; i++) {
      const l = lights[i], v = this.shared.uLights.value[i];
      if (!l) { v.w = 0; continue; }
      v.set(l.x, l.y, l.z, l.power);
      this.shared.uLightColors.value[i].copy(l.color);
    }
  }
}

// Columns are tight around the corridor and wide on the far cliffs
function buildGrid({ from, to, cell, cols }) {
  const rows = Math.ceil((from - to) / cell), pos = new Float32Array((rows + 1) * (cols + 1) * 3), index = [];
  let o = 0;
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const u = c / cols * 2 - 1;
      pos[o++] = Math.sign(u) * (Math.abs(u) * 0.55 + Math.pow(Math.abs(u), 2.6) * 0.45) * HALF_WIDTH; pos[o++] = 0; pos[o++] = from - r * cell;
      if (r < rows && c < cols) { const a = r * (cols + 1) + c, d = a + cols + 1; index.push(a, a + 1, d, a + 1, d + 1, d); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
}
