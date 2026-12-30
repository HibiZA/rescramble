// ═══════════════════════════════════════════════════════
// DANGER LAYERS - the materials behind the dangers
//   Sheets       marked sky, frozen fog, beam lanes, sand: large
//                see-through quads, all in one draw call
//   LavaColumns  erupting geysers, solid and boiling
//   gemMaterial  ice and crystal that bend the sky behind them
// ═══════════════════════════════════════════════════════

import * as THREE from 'three';
import { createHullMaterial } from './instances.js';
import { detailTexture } from './detail.js';

// ── Ice and gems ── an extension of the hull material
// Kind 4 is cloudy ice, kind 5 clear crystal. Accent is the tint; the instance's own tint
// carries how badly it is cracked (r) instead of a color.
export const gemMaterial = () => createHullMaterial({
  moreKinds: /* glsl */`
    if (vSurface.z > 3.5) {
      vec4 frost = around(vSurface.z < 4.5 ? 0.021 : 0.012);
      diffuseColor.rgb *= vSurface.z < 4.5 ? 0.35 + 0.4 * frost.b : 0.12;
      relief = vSurface.z < 4.5 ? frost.b * 2.4 - frost.a * 0.5 : 0.0;
      roughAdd = vSurface.z < 4.5 ? frost.b * 0.3 : 0.0;
    }`,
  extend(shader) {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFromEye;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFromEye = position - (inverse(modelMatrix * instanceMatrix) * vec4(cameraPosition, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFromEye;')
      .replace('#include <envmap_physical_pars_fragment>', `#include <envmap_physical_pars_fragment>
        vec3 sky(vec3 dir, float rough) {
          #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
            return textureLod(envMap, envMapRotation * transformDirectionByInverseViewMatrix(dir, viewMatrix), roughnessToMip(rough)).rgb * envMapIntensity;
          #else
            return vec3(0.4);
          #endif
        }`)
      .replace('totalEmissiveRadiance += vFx.yzw * (0.35 + rim) + vec3(vFx.x);', `{
        bool ice = vSurface.z < 4.5;
        vec3 eye = -normalize(vViewPosition), n = dot(normal, eye) > 0.0 ? -normal : normal;
        // Bent on the way in, and once more by the flaws inside, a little differently for each color
        vec3 deep = refract(normalize(vFromEye), normalize(vObjN), 0.7);
        vec3 q = vObj + deep * (ice ? 7.0 : 13.0);
        vec4 flaw = texture2D(uDetail, q.xy * 0.017 + q.z * 0.011), veil = texture2D(uDetail, q.zy * 0.031 + 0.4);
        vec3 bend = vec3(flaw.rg - 0.5, veil.r - 0.5) * (ice ? 0.5 : 0.95), into = refract(eye, n, 0.72);
        float rough = ice ? 0.32 : 0.1;
        vec3 through = vec3(sky(normalize(into + bend * 0.85), rough).r, sky(normalize(into + bend), rough).g, sky(normalize(into + bend * 1.18), rough).b);
        float edge = pow(1.0 - clamp(-dot(n, eye), 0.0, 1.0), 2.5);
        vec3 body = through * mix(vAccent, vec3(1.0), ice ? 0.12 : 0.0) * (ice ? 0.5 : 0.8);
        float core = pow(clamp(1.0 - length(vObj) / 40.0, 0.0, 1.0), 1.4); // it glows from within
        body += vAccent * (ice ? 0.03 + 0.14 * flaw.b : 0.1 + 0.9 * pow(veil.b, 3.0) + core * 1.5) + mix(vAccent, vec3(1.0), ice ? 0.5 : 0.7) * edge * (ice ? 0.35 : 1.5);
        body += vec3(1.0) * smoothstep(0.5, 1.0, flaw.a) * (ice ? 0.1 : 0.16); // old healed cracks
        float broken = vFx.y;
        if (broken > 0.0) { // fresh ones, light spilling out
          float line = max(around(0.02).a, around(0.043).a * step(0.5, broken));
          body = mix(body, vec3(0.04, 0.01, 0.08), smoothstep(0.12, 0.6, line) * broken * 0.9);
          body += mix(vAccent, vec3(1.0), 0.75) * smoothstep(0.7 - broken * 0.2, 1.0, line) * broken * 3.2;
        }
        totalEmissiveRadiance += body + vec3(vFx.x);
      }`);
  },
});

// ── Sheets ──
export const SHEET = { SHAFT: 0, HINT: 1, FROST: 2, FIELD: 3, SAND: 4, EDGE: 5 };
const MAX = 64;

const sheetVertex = /* glsl */`
  attribute vec3 iPos; attribute vec2 iSize; attribute vec3 iColor; attribute vec4 iData, iMore;
  varying vec2 vUv, vSize; varying vec3 vColor; varying vec4 vData, vMore; varying float vHigh;
  void main() {
    vHigh = iPos.y + position.y * 2.0 * iSize.y;
    vUv = position.xy * 2.0; vSize = iSize; vColor = iColor; vData = iData; vMore = iMore;
    if (iData.x > 4.5) { gl_Position = vec4(vUv, -1.0, 1.0); return; } // over the whole screen
    vec3 across = vec3(1.0, 0.0, 0.0);
    if (iData.x < 1.5) { vec3 d = cameraPosition - iPos; across = normalize(vec3(d.z, 0.0, -d.x) + vec3(1e-4, 0.0, 0.0)); } // upright shafts turn to face you
    gl_Position = projectionMatrix * viewMatrix * vec4(iPos + across * vUv.x * iSize.x + vec3(0.0, vUv.y * iSize.y, 0.0), 1.0);
  }`;
// data: type, power, k (0-1, how close it is), seed. more: see the add calls in danger-art.js
const sheetFragment = /* glsl */`
  uniform float uTime, uAspect; uniform sampler2D uDetail;
  varying vec2 vUv, vSize; varying vec3 vColor; varying vec4 vData, vMore; varying float vHigh;
  float line(float d, float w) { float px = fwidth(d); return smoothstep(w + px, max(0.0, w - px), abs(d)); }
  void main() {
    float type = vData.x, power = vData.y, k = vData.z, seed = vData.w, cover = 0.0; vec3 col = vec3(0.0);
    vec2 p = vUv * vSize; // in world units from the middle
    if (type < 0.5) {
      // ── Marked column of sky ── more: radius, soft (1 = only a haze, no edges)
      float r = abs(p.x) / vMore.x, inside = step(r, 1.0), ends = smoothstep(1.0, 0.7, abs(vUv.y));
      float fall = texture2D(uDetail, vec2(vUv.x * 0.21 + seed, p.y / 520.0 + uTime * 0.9)).b, fine = texture2D(uDetail, vec2(vUv.x * 0.6 + seed, p.y / 260.0 + uTime * 1.7)).b;
      float rim = line(r - 0.95, 0.05), wall = inside * pow(r, 5.0);
      float halo = exp(-abs(r - 1.0) * 7.0) * (1.0 - inside);
      float drops = inside * smoothstep(0.58, 0.8, fall * 0.55 + fine * 0.45);
      float blink = k > 0.6 ? 0.8 + 0.35 * sin(uTime * 44.0) : 1.0, hard = 1.0 - vMore.y;
      cover = inside * (0.3 + 0.16 * k + 0.2 * wall) * mix(1.0, sqrt(max(0.0, 1.0 - r * r)), vMore.y) * ends;
      col = vec3(0.01, 0.05, 0.12) * cover + vColor * ((rim * 1.5 + wall * 0.35 + halo * 0.45) * (0.55 + 0.75 * k) * blink + inside * 0.05) * hard * ends + vec3(0.45, 0.85, 1.0) * drops * 0.5 * hard * ends;
    } else if (type < 1.5) {
      // ── How high lava will come ── more: radius. The top edge of the quad is the real height.
      float r = abs(p.x) / vMore.x, inside = step(r, 1.0), y = vUv.y * 0.5 + 0.5;
      float rise = fract(p.y / 46.0 - uTime * 1.5 - (1.0 - r) * 0.3 * inside); // arrows running up
      float arrow = inside * smoothstep(0.0, 0.05, rise) * smoothstep(0.26, 0.2, rise);
      cover = inside * (0.16 + 0.24 * k) * smoothstep(0.0, 0.2, y);
      col = vec3(0.05, 0.0, 0.0) * cover + vColor * (line(r - 0.95, 0.045) * 1.3 + arrow * 0.75 * k + inside * 0.3 * pow(y, 6.0)) * (0.4 + 0.6 * k) * smoothstep(0.0, 0.2, y);
    } else if (type < 2.5) {
      // ── Frozen sky ── more: half width, half height, frozen (0-1), left (1-0)
      vec2 h = vMore.xy; float frozen = vMore.z, d = max(abs(p.x) - h.x, abs(p.y) - h.y);
      vec4 a = texture2D(uDetail, p / 210.0 + seed), b = texture2D(uDetail, p / 78.0 + seed * 1.7);
      float ragged = d + (b.b - 0.5) * 9.0 * frozen, inside = smoothstep(0.8, -0.8, ragged);
      float plates = max(a.a * 0.8, b.a * 0.65), grown = smoothstep(0.0, 0.16, k * 1.05 + (a.b - 0.5) * 0.5 - min(-d / 62.0, 1.0)); // creeps in from the border
      float hatch = smoothstep(0.1, 0.06, abs(fract((p.x + p.y) / 21.0) - 0.5));
      float border = line(d + 1.2, 1.5 - 0.4 * frozen), outer = exp(-max(d, 0.0) / 6.0) * step(0.0, d);
      float beat = 0.7 + 0.3 * sin(uTime * (7.0 + 16.0 * k));
      // Marked
      float c1 = inside * (0.2 + 0.14 * k); vec3 m = vec3(0.01, 0.05, 0.13) * c1 + vColor * ((border * 1.7 + outer * 0.3) * beat + inside * (hatch * 0.16 + grown * (0.1 + plates * 0.6)));
      // Frozen: milky, cracked into plates, thickest at the border
      float thick = clamp(0.36 + 0.4 * (a.b - 0.45) + 0.45 * smoothstep(-26.0, 0.0, d), 0.0, 0.9), glint = pow(b.b, 7.0) * (0.5 + 0.5 * sin(uTime * 5.0 + a.b * 40.0));
      float c2 = inside * thick; vec3 f = mix(vColor * 0.42, vec3(0.62, 0.8, 0.92), a.b) * c2 + inside * vec3(0.8, 0.95, 1.0) * (plates * plates * 0.55 + glint * 2.0) + vColor * border * 0.9 + vColor * outer * 0.2;
      cover = mix(c1, c2, frozen); col = mix(m, f, frozen);
      float left = vMore.w; cover *= left; col *= left;
    } else if (type < 3.5) {
      // ── Beam field ── the sky a beam will cross, its safe lane, and which way it comes
      // more: gap center, half gap, beam position (world units from the middle), axis (0 upright beam, 1 flat). seed: direction. k above 1: the beam is on
      float along = vMore.w < 0.5 ? p.x : p.y, side = vMore.w < 0.5 ? p.y : p.x, reach = vMore.w < 0.5 ? vSize.x : vSize.y, past = abs(side - vMore.x) - vMore.y;
      float ahead = (along - vMore.z) * seed; // distance in front of the beam
      float shown = step(0.0, ahead) * smoothstep(k * reach * 2.4 + 30.0, k * reach * 2.4 - 60.0, ahead);
      float run = fract((along * seed + abs(fract((side - vMore.x) / 44.0 + 0.5) - 0.5) * 34.0 - uTime * 150.0) / 66.0);
      float arrow = smoothstep(0.76, 0.8, run) * smoothstep(1.0, 0.96, run), soft = smoothstep(1.0, 0.9, max(abs(vUv.x), abs(vUv.y)));
      float burn = step(0.0, past), near = exp(-max(ahead, 0.0) / 70.0) * step(0.0, ahead);
      float lane = 1.0 - burn, dash = step(0.35, fract((along * seed - uTime * 60.0) / 40.0));
      vec3 safe = vec3(0.12, 1.0, 0.5);
      cover = (burn * (0.3 * shown + 0.4 * near) + lane * 0.05) * soft;
      col = vColor * burn * (shown * (0.045 + arrow * 0.34) + near * 0.16) * soft;
      col += safe * (line(past, 1.7) * 1.7 + lane * (exp(past / 9.0) * 0.4 + 0.035 + dash * line(side - vMore.x, 0.8) * 0.5)) * soft * (0.35 + 0.65 * step(-14.0, ahead));
      float hot = burn * step(1.5, k) * exp(-pow(abs(ahead) / 13.0, 2.0)) * smoothstep(1.0, 0.97, max(abs(vUv.x), abs(vUv.y))); // solid red, or it would wash out against a bright sky
      cover = max(cover, hot * 0.95); col = mix(col, vec3(2.2, 0.03, 0.22), hot);
    } else if (type < 4.5) {
      // ── Blowing sand ── more: drift, solid (0-1), units per tile, slant
      vec2 q = p + vMore.w * vec2(0.0, p.x); q /= vMore.z;
      float n1 = texture2D(uDetail, vec2(q.x * 0.5 - vMore.x, q.y * 1.7 + seed)).b, n2 = texture2D(uDetail, vec2(q.x - vMore.x * 2.0, q.y * 4.0 + seed * 3.0)).b, big = texture2D(uDetail, vec2(q.x * 0.25 - vMore.x, q.y * 0.4 + seed)).b;
      float dens = big * 0.45 + n1 * 0.35 + n2 * 0.2, veil = smoothstep(0.36, 0.72, dens);
      cover = mix(veil * veil * smoothstep(-105.0, 10.0, vHigh), 0.74 + 0.26 * veil, vMore.y);
      col = vColor * (0.62 + 0.55 * dens + 0.16 * vUv.y) * cover;
    } else {
      // ── Frost on the glass ── k: how close to freezing
      vec2 s = vUv * vec2(max(uAspect, 1.0), max(1.0 / uAspect, 1.0)), rim = vec2(max(uAspect, 1.0), max(1.0 / uAspect, 1.0)) - abs(s);
      float e = min(rim.x, rim.y) + 0.25 * max(0.0, 0.5 - length(rim)) * -1.0;
      if (e > 0.75) discard;
      vec4 a = texture2D(uDetail, s * 0.55), b = texture2D(uDetail, s * 1.7 + 0.3);
      float depth = 0.03 + k * 0.36, grown = smoothstep(depth, depth * 0.35, e + (a.b - 0.5) * 0.34 + (b.b - 0.5) * 0.12);
      cover = grown * (0.35 + 0.5 * b.b);
      col = vec3(0.6, 0.8, 0.95) * cover * (0.7 + 0.5 * a.b) + vec3(0.8, 0.95, 1.0) * grown * max(a.a, b.a * 0.7) * 0.6;
    }
    if (max(cover, max(col.r, max(col.g, col.b))) * power < 0.004) discard;
    gl_FragColor = vec4(col * power, cover * power);
  }`;

const instanced = (g, name, size, count) => {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute(name, a);
  return a;
};
function send(layer, attributes) {
  layer.geometry.instanceCount = layer.n;
  layer.mesh.visible = layer.n > 0;
  if (layer.n) for (const a of attributes) { a.clearUpdateRanges(); a.addUpdateRange(0, layer.n * a.itemSize); a.needsUpdate = true; }
  layer.n = 0;
}

export class Sheets {
  constructor(parent) {
    const g = this.geometry = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    this.pos = instanced(g, 'iPos', 3, MAX); this.size = instanced(g, 'iSize', 2, MAX); this.color = instanced(g, 'iColor', 3, MAX);
    this.data = instanced(g, 'iData', 4, MAX); this.more = instanced(g, 'iMore', 4, MAX);
    this.all = [this.pos, this.size, this.color, this.data, this.more];
    this.uniforms = { uTime: { value: 0 }, uAspect: { value: 1 }, uDetail: { value: detailTexture() } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader: sheetVertex, fragmentShader: sheetFragment, uniforms: this.uniforms, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9; // under shots and glows, which must stay readable
    this.n = 0;
    parent.add(this.mesh);
  }
  // w and h are half sizes
  add(type, x, y, z, w, h, color, power, k = 0, seed = 0, m0 = 0, m1 = 0, m2 = 0, m3 = 0) {
    if (this.n >= MAX || power <= 0.003) return;
    const i = this.n++;
    this.pos.setXYZ(i, x, y, z); this.size.setXY(i, w, h); this.color.setXYZ(i, color.r, color.g, color.b);
    this.data.setXYZW(i, type, power, k, seed); this.more.setXYZW(i, m0, m1, m2, m3);
  }
  flush(time, aspect) { this.uniforms.uTime.value = time % 1000; this.uniforms.uAspect.value = aspect; send(this, this.all); }
}

// ── Lava ── a solid boiling column. Its rim is level, exactly where it stops burning.
const PROFILE = [[1.3, 0], [1.05, 0.04], [0.88, 0.1], [0.78, 0.2], [0.74, 0.35], [0.75, 0.5], [0.79, 0.66], [0.85, 0.8], [0.92, 0.9], [0.99, 0.96], [1.02, 0.985], [0.96, 1], [0.8, 0.992], [0.5, 0.965], [0, 0.95]];
const lavaVertex = /* glsl */`
  attribute vec4 iPlace, iShape; // place: x, foot, z, seed. shape: radius, height, risen (0-1), 0
  uniform float uTime; uniform sampler2D uDetail;
  varying vec3 vN, vView; varying vec2 vFlow; varying float vUp, vFade;
  void main() {
    float a = position.x, r = position.y, up = position.z, y = up * iShape.y;
    float side = a * 0.159155;
    float n = textureLod(uDetail, vec2(side + iPlace.w, y / 340.0 - uTime * 0.62), 2.0).b * 0.65 + textureLod(uDetail, vec2(side * 2.0 + iPlace.w, y / 130.0 - uTime * 1.25), 2.0).b * 0.35 - 0.5;
    float body = smoothstep(0.0, 0.08, up) * smoothstep(1.0, 0.94, up), rr = r * iShape.x * (1.0 + n * 0.75 * body);
    y += n * 7.0 * smoothstep(0.9, 0.97, up) * step(0.6, r);
    vec3 w = vec3(iPlace.x + cos(a) * rr, iPlace.y + y, iPlace.z + sin(a) * rr);
    vN = normalize(vec3(cos(a), up > 0.985 ? 1.6 : 0.0, sin(a)));
    vView = cameraPosition - w; vUp = up; vFlow = vec2(side + iPlace.w, y);
    vFade = 1.0 - exp(-pow(length(vView) / 3700.0, 1.8));
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }`;
const lavaFragment = /* glsl */`
  uniform float uTime; uniform sampler2D uDetail; uniform vec3 uAir;
  varying vec3 vN, vView; varying vec2 vFlow; varying float vUp, vFade;
  void main() {
    vec4 a = texture2D(uDetail, vec2(vFlow.x * 2.0, vFlow.y / 210.0 - uTime * 0.95)), b = texture2D(uDetail, vec2(vFlow.x * 4.0 + 0.3, vFlow.y / 96.0 - uTime * 1.7));
    float facing = abs(dot(normalize(vN), normalize(vView))), body = a.b * 0.6 + b.b * 0.4;
    float heat = body * 1.5 + facing * 0.34 - 0.66 + smoothstep(0.9, 1.0, vUp) * 0.34 + smoothstep(0.16, 0.0, vUp) * 0.3;
    vec3 col = mix(vec3(0.16, 0.012, 0.004), vec3(1.5, 0.2, 0.02), smoothstep(0.08, 0.38, heat));
    col = mix(col, vec3(2.7, 0.95, 0.14), smoothstep(0.34, 0.62, heat));
    col = mix(col, vec3(3.6, 2.5, 1.1), smoothstep(0.62, 0.98, heat));
    col *= 1.0 - 0.5 * smoothstep(0.4, 1.0, a.a) * step(vUp, 0.95);
    gl_FragColor = vec4(mix(col, uAir, vFade * 0.6), 1.0);
  }`;

export class LavaColumns {
  constructor(parent, air, max = 16) {
    const SEG = 36, SUB = 2, rows = [];
    for (let i = 0; i < PROFILE.length - 1; i++) for (let s = 0; s < SUB; s++) rows.push(PROFILE[i].map((v, k) => v + (PROFILE[i + 1][k] - v) * s / SUB));
    rows.push(PROFILE.at(-1));
    const pos = [], index = [];
    rows.forEach(([r, y], j) => {
      for (let i = 0; i <= SEG; i++) {
        pos.push(i / SEG * Math.PI * 2, r, y);
        if (j && i) { const c = j * (SEG + 1) + i, d = c - SEG - 1; index.push(d - 1, c - 1, d, d, c - 1, c); }
      }
    });
    const g = this.geometry = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    this.place = instanced(g, 'iPlace', 4, max); this.shape = instanced(g, 'iShape', 4, max);
    this.all = [this.place, this.shape];
    this.uniforms = { uTime: { value: 0 }, uDetail: { value: detailTexture() }, uAir: { value: air } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: lavaVertex, fragmentShader: lavaFragment, uniforms: this.uniforms, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.max = max;
    this.n = 0;
    parent.add(this.mesh);
  }
  add(x, foot, z, radius, height, seed) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.place.setXYZW(i, x, foot, z, seed); this.shape.setXYZW(i, radius, height, 1, 0);
  }
  flush(time) { this.uniforms.uTime.value = time % 1000; send(this, this.all); }
}
