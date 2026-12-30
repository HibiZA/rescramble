// ── Canyon ── low-poly landscape that streams toward the player
// The heightfield is displaced on the GPU. The same noise table and formula
// exist in JavaScript, so scenery can be planted exactly on the ground.

import * as THREE from 'three';

const HALF_WIDTH = 1500, AHEAD = 4700, BEHIND = 260, CELL = 25, COLS = 124;
const ROWS = Math.round((AHEAD + BEHIND) / CELL);
const SOFTNESS = '0.6'; // 0 = hard facets, 1 = smooth hills
export const MAX_LIGHTS = 4;
export const SUN = new THREE.Vector3(-0.52, 0.5, -0.69).normalize();

// low/mid/high: rock by height. terrace: how strongly cliffs step like a mesa.
export const BIOMES = [
  { low: '#5e3a48', mid: '#b2654f', high: '#ecb888', river: '#2fb7c9', plant: '#3f8f6a', skyTop: '#27346e', skyLow: '#ffb288', sun: '#ffe0b0', light: '#ffd9b0', shade: '#6a5f9c', terrace: 0.85 },
  { low: '#3d6488', mid: '#7fb0d0', high: '#ffffff', river: '#37d3f5', plant: '#2c7f86', skyTop: '#1b4a86', skyLow: '#d6f0fb', sun: '#ffffff', light: '#fff4e2', shade: '#6f9bd1', terrace: 0.2 },
  { low: '#241c30', mid: '#4d4058', high: '#8f747a', river: '#ff7a1c', plant: '#1f1620', skyTop: '#1d1430', skyLow: '#e2714f', sun: '#ffd08a', light: '#ffc9a4', shade: '#5a4a78', terrace: 0.45 },
  { low: '#2c2158', mid: '#5d45a3', high: '#c08be0', river: '#8dff6a', plant: '#5ff0c4', skyTop: '#120f38', skyLow: '#e678cf', sun: '#ffe3fb', light: '#f3c9ff', shade: '#5b56b8', terrace: 0.55 },
];
const COLOR_KEYS = ['low', 'mid', 'high', 'river', 'plant', 'skyTop', 'skyLow', 'sun', 'light', 'shade'];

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

// Ground height at x, s units along the canyon. Keep in step with height() in the shader.
export function groundHeight(x, s, terrace) {
  const c = Math.sin(s * 0.0011) * 62 + Math.sin(s * 0.0027 + 1) * 34;
  const n = noise(x * 0.0085 + 40, s * 0.0085) * 0.62 + noise(x * 0.024 + 9, s * 0.024) * 0.38;
  const ridge = 1 - Math.abs(noise(x * 0.0034 + 70, s * 0.0034) * 2 - 1);
  let h = -104 + n * 52 - 34 * smooth(92, 34, Math.abs(x - c));
  const edge = 318 + noise(s * 0.0048, x > 0 ? 11.5 : 47.5) * 150;
  const wall = smooth(0, 300, Math.abs(x) - edge);
  let rise = wall * (190 + ridge * 330 + n * 120);
  const step = 78;
  rise = mix(rise, (Math.floor(rise / step) + smooth(0.45, 1, rise / step - Math.floor(rise / step))) * step, terrace);
  return h + rise;
}

const vertexShader = /* glsl */`
  const float CELL = ${CELL.toFixed(1)};
  uniform float uScroll, uTerrace; uniform highp sampler2D uNoise;
  varying vec3 vPos; varying vec3 vSmooth; varying float vRiver, vAlong; flat varying float vFacet;
  float at(ivec2 p) { return texelFetch(uNoise, p & ${N - 1}, 0).r; }
  float noise(vec2 p) {
    ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(at(i), at(i + ivec2(1, 0)), f.x), mix(at(i + ivec2(0, 1)), at(i + ivec2(1, 1)), f.x), f.y);
  }
  // Height of the land, and how much of this spot is river
  vec2 land(float x, float s) {
    float c = sin(s * 0.0011) * 62.0 + sin(s * 0.0027 + 1.0) * 34.0;
    float n = noise(vec2(x * 0.0085 + 40.0, s * 0.0085)) * 0.62 + noise(vec2(x * 0.024 + 9.0, s * 0.024)) * 0.38;
    float ridge = 1.0 - abs(noise(vec2(x * 0.0034 + 70.0, s * 0.0034)) * 2.0 - 1.0);
    float bank = 1.0 - smoothstep(34.0, 92.0, abs(x - c));
    float h = -104.0 + n * 52.0 - 34.0 * bank;
    float edge = 318.0 + noise(vec2(s * 0.0048, x > 0.0 ? 11.5 : 47.5)) * 150.0;
    float wall = smoothstep(0.0, 300.0, abs(x) - edge);
    float rise = wall * (190.0 + ridge * 330.0 + n * 120.0);
    float k = rise / 78.0;
    rise = mix(rise, (floor(k) + smoothstep(0.45, 1.0, fract(k))) * 78.0, uTerrace);
    float river = 1.0 - smoothstep(50.0, 62.0, abs(x - c));
    return vec2(mix(h, -112.0, river) + rise, river);
  }
  void main() {
    float x = position.x, s = uScroll - position.z;
    // Nudge every vertex its own way, so the ground breaks into irregular facets. The nudge
    // belongs to the place, not the grid row, or the land would twitch as it scrolls.
    ivec2 id = ivec2(int(floor(position.x * 0.13)), int(floor(s / CELL + 0.5)));
    float loose = smoothstep(220.0, 360.0, abs(x));
    x += (at(id) - 0.5) * mix(7.0, 15.0, loose);
    vec2 here = land(x, s);
    vRiver = here.y;
    vPos = vec3(x, here.x + (at(id + 61) - 0.5) * 15.0 * loose, position.z + (at(id + 29) - 0.5) * 9.0 * loose);
    // Slope of the underlying land, to soften the facets with
    const float e = 20.0;
    vSmooth = normalize(vec3(here.x - land(x + e, s).x, e, land(x, s + e).x - here.x));
    vAlong = s;
    vFacet = at(ivec2(floor(vec2(x * 0.31, s * 0.27)))); // one value per triangle
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);
  }`;

const fragmentShader = /* glsl */`
  uniform vec3 uLow, uMid, uHigh, uRiver, uSkyLow, uLight, uShade, uSunDir;
  uniform float uTime, uGlow;
  uniform vec4 uLights[${MAX_LIGHTS}]; uniform vec3 uLightColors[${MAX_LIGHTS}];
  varying vec3 vPos; varying vec3 vSmooth; varying float vRiver, vAlong; flat varying float vFacet;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  void main() {
    vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos))); // one normal per triangle
    if (n.y < 0.0) n = -n;
    n = normalize(mix(n, normalize(vSmooth), ${SOFTNESS}));
    float up = smoothstep(0.35, 0.85, n.y);
    float t = smoothstep(-110.0, 430.0, vPos.y);
    vec3 cliff = mix(uLow, uMid, 0.35 + 0.65 * smoothstep(0.0, 0.5, t));
    vec3 top = mix(uMid, uHigh, smoothstep(0.0, 0.55, t) * 0.8 + 0.12);
    vec3 base = mix(cliff, top, up);
    base *= 0.95 + 0.1 * vFacet; // each facet a touch different
    float sun = max(dot(n, uSunDir), 0.0);
    vec3 col = base * (uShade * (0.5 + 0.35 * n.y) + uLight * sun * 1.75);

    float wave = 0.82 + 0.18 * step(0.55, hash(floor(vec2(vPos.x / 15.0, vAlong / 24.0 - uTime * 1.6))));
    vec3 water = uRiver * wave * (0.62 + uGlow) + uSkyLow * 0.12;
    col = mix(col, water, step(0.5, vRiver));

    for (int i = 0; i < ${MAX_LIGHTS}; i++) {
      if (uLights[i].w <= 0.0) break; // unused slots come last
      vec3 L = uLights[i].xyz - vPos;
      float d2 = dot(L, L);
      col += base * uLightColors[i] * uLights[i].w * max(dot(n, normalize(L)), 0.0) / (1.0 + d2 * 0.00006);
    }
    float fog = smoothstep(700.0, ${(AHEAD - 250).toFixed(1)}, length(vPos.xz));
    gl_FragColor = vec4(mix(col, uSkyLow, fog * fog * 0.35 + fog * 0.65), 1.0);
  }`;

export class Terrain {
  constructor(parent) {
    const texture = new THREE.DataTexture(table, N, N, THREE.RedFormat, THREE.FloatType);
    texture.needsUpdate = true;
    this.palette = {};
    this.colors = BIOMES.map(b => Object.fromEntries(COLOR_KEYS.map(k => [k, new THREE.Color(b[k])])));
    for (const k of COLOR_KEYS) this.palette[k] = this.colors[0][k].clone();
    this.terrace = BIOMES[0].terrace;
    this.uniforms = {
      uScroll: { value: 0 }, uTime: { value: 0 }, uGlow: { value: 0 }, uTerrace: { value: this.terrace }, uNoise: { value: texture },
      uSunDir: { value: SUN },
      uLights: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector4()) },
      uLightColors: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Color(0)) },
    };
    for (const k of ['low', 'mid', 'high', 'river', 'skyLow', 'light', 'shade']) this.uniforms['u' + k[0].toUpperCase() + k.slice(1)] = { value: this.palette[k] };
    this.mesh = new THREE.Mesh(this.buildGrid(), new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.uniforms }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1; // after craft, so hidden ground is never shaded
    this.scroll = 0;
    parent.add(this.mesh);
  }

  // Columns are tight around the corridor and wide on the far cliffs. Alternating
  // diagonals keep the facets from lining up.
  buildGrid() {
    const pos = [], index = [];
    for (let r = 0; r <= ROWS; r++) {
      for (let c = 0; c <= COLS; c++) {
        const u = c / COLS * 2 - 1;
        pos.push(Math.sign(u) * (Math.abs(u) * 0.42 + Math.pow(Math.abs(u), 2.4) * 0.58) * HALF_WIDTH, 0, BEHIND - r * CELL);
      }
    }
    const w = COLS + 1;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const a = r * w + c, b = a + 1, d = a + w, e = d + 1;
        if ((r + c) % 2) index.push(a, b, d, b, e, d); else index.push(a, b, e, a, e, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    return g;
  }

  update(dt, speed, biome, time, glow) {
    this.scroll += dt * speed;
    // Step the landscape by whole cells and slide the mesh for the remainder, so
    // triangles stay glued to the ground. Two rows, because the diagonals alternate.
    const step = CELL * 2, whole = Math.floor(this.scroll / step) * step;
    this.uniforms.uScroll.value = whole;
    this.mesh.position.z = this.scroll - whole;
    this.uniforms.uTime.value = time;
    this.uniforms.uGlow.value = glow;
    this.biome = biome % BIOMES.length;
    const k = 1 - Math.exp(-dt * 0.8);
    for (const key of COLOR_KEYS) this.palette[key].lerp(this.colors[this.biome][key], k);
    this.terrace += (BIOMES[this.biome].terrace - this.terrace) * k;
    this.uniforms.uTerrace.value = this.terrace;
  }
  heightAt(x, along) { return groundHeight(x, along, this.terrace); }

  // lights: [{ x, y, z, power, color }]
  setLights(lights) {
    for (let i = 0; i < MAX_LIGHTS; i++) {
      const l = lights[i], v = this.uniforms.uLights.value[i];
      if (!l) { v.w = 0; continue; }
      v.set(l.x, l.y, l.z - this.mesh.position.z, l.power);
      this.uniforms.uLightColors.value[i].copy(l.color);
    }
  }
}
