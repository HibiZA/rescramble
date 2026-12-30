// ── Light effects ──
// Every glow, shockwave, beam and shield is one quad facing the camera. Beams
// and flames stretch between two points in space instead. All of them share a
// single instanced draw call; the shader picks the look.

import * as THREE from 'three';
import { inView } from './instances.js';
import { detailTexture } from './detail.js';

export const FX = { GLOW: 0, DARK: 1, RING: 2, BEAM: 3, HEX: 4, RETICLE: 5, SHIELD: 6, FLAME: 7, PORTAL: 8, FIRE: 9, SMOKE: 10, SHADOW: 11 };
const MAX = 6000;
const BLACK = new THREE.Color(0);

const vertexShader = /* glsl */`
  attribute vec3 iPos; attribute vec3 iEnd; attribute vec3 iShape; attribute vec3 iColor; attribute vec4 iData;
  varying vec2 vUv; varying vec3 vColor; varying vec4 vData; varying vec2 vSize;
  void main() {
    float c = cos(iShape.z), s = sin(iShape.z);
    vec2 p = position.xy * iShape.xy;
    p = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
    vUv = position.xy * 2.0; vColor = iColor; vData = iData; vSize = iShape.xy;
    int type = int(iData.x + 0.5);
    float unit = length(modelViewMatrix[0].xyz); // the cockpit layer is scaled down
    if (type == 3 || type == 7) {
      // Segment from iPos (tail) to iEnd (head), widened sideways as seen from the camera
      vec4 a = modelViewMatrix * vec4(iPos, 1.0), b = modelViewMatrix * vec4(iEnd, 1.0);
      if (a.z > -2.0 * unit) a.xyz = mix(b.xyz, a.xyz, clamp((-2.0 * unit - b.z) / (a.z - b.z), 0.0, 1.0));
      if (b.z > -2.0 * unit) b.xyz = mix(a.xyz, b.xyz, clamp((-2.0 * unit - a.z) / (b.z - a.z), 0.0, 1.0));
      vec3 at = mix(a.xyz, b.xyz, position.y + 0.5);
      vec3 side = cross(b.xyz - a.xyz, at);
      at += side / max(length(side), 0.001) * position.x * iShape.x * unit;
      vSize = vec2(iShape.x, distance(iPos, iEnd));
      gl_Position = projectionMatrix * vec4(at, 1.0);
    } else if (type == 11) {
      // Shadow lying on the ground from iPos to iEnd, pulled toward the eye so bumps do not swallow it
      vec3 along = iEnd - iPos, side = normalize(cross(along, vec3(0.0, 1.0, 0.0)));
      vec4 at = modelViewMatrix * vec4(mix(iPos, iEnd, position.y + 0.5) + side * position.x * iShape.x, 1.0);
      at.xyz *= 0.965;
      gl_Position = projectionMatrix * at;
    } else {
      vec4 at = modelViewMatrix * vec4(iPos, 1.0);
      at.xy += p * unit; // always faces the camera
      gl_Position = projectionMatrix * at;
    }
  }`;

const fragmentShader = /* glsl */`
  uniform float uTime; uniform sampler2D uDetail;
  varying vec2 vUv; varying vec3 vColor; varying vec4 vData; varying vec2 vSize;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.0) * 0.3 + noise(p * 4.3 + 3.0) * 0.15; }
  float hexGrid(vec2 p) {
    p.x *= 1.1547; p.y += mod(floor(p.x), 2.0) * 0.5; p = abs(fract(p) - 0.5);
    return abs(max(p.x * 1.5 + p.y, p.y * 2.0) - 1.0);
  }
  void main() {
    int type = int(vData.x + 0.5);
    float age = vData.y, seed = vData.z, power = vData.w;
    float r = length(vUv), a = 0.0, cover = 0.0; // cover: how much it hides what is behind
    vec3 col = vColor;
    if (type == 0) {                       // soft glow with a hot center
      a = pow(max(0.0, 1.0 - r), 2.4);
      col = mix(vColor, vec3(1.0), smoothstep(0.55, 1.0, a) * 0.6);
    } else if (type == 1) {                // soft shadow behind bright shots
      cover = smoothstep(1.0, 0.35, r); a = cover; col = vColor * 0.2;
    } else if (type == 2) {                // shockwave
      float w = mix(0.2, 0.03, age);
      a = smoothstep(w, 0.0, abs(r - (1.0 - w))) * (1.0 - age);
      a += smoothstep(0.5, 1.0, r) * step(r, 1.0) * 0.16 * (1.0 - age);
    } else if (type == 3) {                // beam
      a = pow(max(0.0, 1.0 - abs(vUv.x)), 2.0) * smoothstep(1.0, 0.94, abs(vUv.y));
      col = mix(vColor, vec3(1.0), pow(a, 4.0) * 0.7);
    } else if (type == 4) {                // hex barrier across the field
      vec2 p = vUv * vSize / 17.0 * 0.5;
      float line = smoothstep(0.16, 0.0, hexGrid(p));
      float wave = 0.55 + 0.45 * sin(p.x * 0.8 - uTime * 6.0);
      a = (line * wave + 0.12) * smoothstep(1.0, 0.5, abs(vUv.y));
    } else if (type == 5) {                // target reticle: four arcs
      float ang = atan(vUv.y, vUv.x) + seed;
      float line = clamp(5.0 / vSize.x, 0.025, 0.1); // stays thin on big targets
      a = smoothstep(line, line * 0.3, abs(r - 0.86)) * smoothstep(0.25, 0.4, abs(sin(ang * 2.0)));
    } else if (type == 6) {                // shield bubble
      float shell = smoothstep(0.6, 0.97, r) * smoothstep(1.0, 0.97, r);
      float cells = smoothstep(0.2, 0.0, hexGrid(vUv * 3.4 / (1.25 - r * 0.6) + vec2(0.0, uTime * 0.35)));
      a = shell * 0.75 + cells * (0.1 + age * 0.9) * step(r, 0.97) * smoothstep(0.1, 0.9, r) + age * 0.25 * step(r, 0.97);
    } else if (type == 7) {                // engine flame, hot end at +y
      float t = 0.5 - vUv.y * 0.5;
      float n = noise(vec2(vUv.x * 2.0 + seed, t * 4.0 - uTime * 16.0 + seed));
      float w = (1.0 - t) * 0.75 + 0.06;
      a = smoothstep(w, 0.0, abs(vUv.x) + n * t * 0.45) * smoothstep(1.0, 0.25, t + n * 0.25);
      col = mix(vColor, vec3(1.3), smoothstep(0.5, 0.0, t) * smoothstep(w * 0.8, 0.0, abs(vUv.x)));
    } else if (type == 9) {                // fireball: boils outward, cools, breaks apart
      vec2 q = vUv * (0.5 - age * 0.16) + seed;
      vec4 n = texture2D(uDetail, q), m = texture2D(uDetail, q * 2.1 + vec2(0.0, -age * 0.35));
      float body = n.b * 0.62 + m.b * 0.38, shape = 1.0 - smoothstep(0.18, 0.98, r + (0.5 - body) * 1.1);
      float heat = shape * (1.55 - age * 1.35) + (body - 0.5) * 0.9 - age * 0.55;
      a = smoothstep(0.0, 0.32, shape) * smoothstep(-0.02, 0.22, heat);
      col = mix(vec3(0.55, 0.06, 0.01), vec3(1.6, 0.5, 0.09), smoothstep(0.05, 0.45, heat));
      col = mix(col, vec3(2.4, 1.7, 0.85), smoothstep(0.45, 1.05, heat));
      col = mix(col, col * vColor * 1.6, 0.25);
      cover = a * 0.8;
    } else if (type == 10) {               // smoke, lit from above
      vec2 q = vUv * (0.42 - age * 0.1) + seed;
      vec4 n = texture2D(uDetail, q), m = texture2D(uDetail, q * 2.3 - vec2(0.0, age * 0.2));
      float body = n.b * 0.6 + m.b * 0.4, shape = 1.0 - smoothstep(0.1, 0.96, r + (0.52 - body) * 1.25);
      a = smoothstep(0.02, 0.5, shape) * smoothstep(1.0, 0.45, age) * smoothstep(0.0, 0.18, age);
      col = vColor * (0.55 + 0.7 * smoothstep(-0.8, 0.9, vUv.y + (n.g - 0.5) * 2.2)) * (0.5 + body);
      cover = a;
    } else if (type == 11) {               // shadow, seed 1 = pointed like a conifer, 0 = round
      float t = vUv.y * 0.5 + 0.5, wide = mix(sqrt(max(0.0, 1.0 - vUv.y * vUv.y)), (1.0 - t) * smoothstep(0.0, 0.1, t), seed);
      float ragged = texture2D(uDetail, vUv * vec2(0.13, 0.4) + age).b - 0.5;
      cover = smoothstep(0.0, 0.12 + t * 0.3, wide - abs(vUv.x) + ragged * 0.35 * seed); a = cover; col = vColor * 0.04;
    } else {                               // spawner portal
      float ang = atan(vUv.y, vUv.x);
      float n = fbm(vec2(ang * 1.4 + r * 5.0 - uTime * 1.5, r * 3.0 + uTime * 0.7));
      a = smoothstep(1.0, 0.7, r) * (n * 1.1 + smoothstep(0.5, 0.0, r) * 0.6);
    }
    a *= power;
    if (a < 0.003) discard;
    gl_FragColor = vec4(col * a, cover * power);
  }`;

export class EffectLayer {
  // view: optional frustum, quads fully outside it are skipped
  constructor(parent, view = null) {
    this.view = view;
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    const attr = (name, size) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * size), size).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.pos = attr('iPos', 3);
    this.end = attr('iEnd', 3);
    this.shape = attr('iShape', 3);
    this.color = attr('iColor', 3);
    this.data = attr('iData', 4);
    this.geometry = g;
    this.uniforms = { uTime: { value: 0 }, uDetail: { value: detailTexture() } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms: this.uniforms,
      side: THREE.DoubleSide, // segments can wind either way depending on where they point
      transparent: true, depthWrite: false, blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.n = 0;
    parent.add(this.mesh);
  }

  // rot in radians; age 0-1; power = brightness
  add(type, x, y, z, w, h, color, power = 1, age = 0, rot = 0, seed = 0) {
    if (this.n >= MAX || power <= 0) return;
    if (this.view && !inView(this.view, x, y, z, Math.hypot(w, h) / 2)) return;
    const i = this.n++;
    this.pos.setXYZ(i, x, y, z);
    this.shape.setXYZ(i, w, h, rot);
    this.color.setXYZ(i, color.r, color.g, color.b);
    this.data.setXYZW(i, type, age, seed, power);
  }
  glow(x, y, z, size, color, power = 1) { this.add(FX.GLOW, x, y, z, size, size, color, power); }
  // tail and head are { x, y, z }; flames are hottest at the head
  segment(type, tail, head, width, color, power = 1, seed = 0) {
    if (this.n >= MAX || power <= 0) return;
    const i = this.n++;
    this.pos.setXYZ(i, tail.x, tail.y, tail.z);
    this.end.setXYZ(i, head.x, head.y, head.z);
    this.shape.setXYZ(i, width, 0, 0);
    this.color.setXYZ(i, color.r, color.g, color.b);
    this.data.setXYZW(i, type, 0, seed, power);
  }
  // On the ground, from the foot of something to the tip of its shadow
  shadow(foot, tip, width, power, pointed, variety) {
    if (this.n >= MAX) return;
    this.segment(FX.SHADOW, foot, tip, width, BLACK, power, pointed);
    this.data.setY(this.n - 1, variety);
  }
  beam(tail, head, width, color, power = 1) { this.segment(FX.BEAM, tail, head, width, color, power); }

  flush(time) {
    this.uniforms.uTime.value = time;
    this.geometry.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n === 0) return;
    for (const a of [this.pos, this.end, this.shape, this.color, this.data]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
    this.n = 0;
  }
}
