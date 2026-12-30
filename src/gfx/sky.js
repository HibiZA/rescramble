// ── Sky ── gradient, sun, drifting clouds and a planet, all on one dome

import * as THREE from 'three';
import { detailTexture } from './detail.js';
import { SUN, BIOMES } from './terrain.js';

const vertexShader = 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const fragmentShader = /* glsl */`
  uniform vec3 uTop, uLow, uSun, uRock, uDir, uPlanet; uniform float uTime; uniform sampler2D uDetail;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    float up = max(d.y, 0.0), s = max(dot(d, uDir), 0.0);
    vec3 col = mix(uLow, uTop, pow(smoothstep(-0.02, 0.7, d.y), 0.7));
    col += uSun * pow(s, 7.0) * 0.28;

    // Planet with its own weather, lit by the same sun
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), uPlanet)), over = cross(uPlanet, right);
    vec2 q = vec2(dot(d, right), dot(d, over)) / 0.15; float r2 = dot(q, q), behind = step(0.0, dot(d, uPlanet));
    if (r2 < 1.5 && behind > 0.5) {
      vec3 n = q.x * right + q.y * over - uPlanet * sqrt(max(0.0, 1.0 - r2));
      float tilt = q.y * 0.92 + q.x * 0.39, along = asin(clamp(q.x / sqrt(max(0.02, 1.0 - tilt * tilt * 0.98)), -1.0, 1.0)) * 0.3;
      vec4 swirl = texture2D(uDetail, vec2(along + uTime * 0.0012, tilt * 0.35));
      float band = texture2D(uDetail, vec2(0.31, tilt * 0.42 + (swirl.b - 0.5) * 0.09)).b;
      vec3 face = mix(uRock * 0.45, uRock * 1.15 + 0.08, smoothstep(0.25, 0.75, band)) * (0.8 + 0.4 * swirl.b);
      float lit = smoothstep(-0.12, 0.75, dot(n, uDir));
      float disc = smoothstep(1.0, 0.985, r2), rim = pow(clamp(r2, 0.0, 1.0), 5.0);
      vec3 world = face * lit * 1.1 + mix(uLow, uTop, 0.4) * (rim * (0.35 + lit) + 0.16);
      col = mix(col, mix(col * 0.6 + world * 0.75, world, 0.55), disc);
      col += mix(uLow, uSun, 0.4) * smoothstep(1.5, 1.0, r2) * (1.0 - disc) * 0.22 * (0.3 + max(0.0, dot(normalize(q.x * right + q.y * over + 0.001), uDir)));
    }
    col += uSun * smoothstep(0.99935, 0.9996, s) * 14.0 + uSun * pow(s, 420.0) * 1.1;

    // Two decks of cloud
    if (d.y > 0.015) {
      vec2 uv = d.xz / (d.y + 0.16);
      float drift = uTime * 0.0045;
      vec4 a = texture2D(uDetail, uv * 0.16 + vec2(drift, 0.0)), b = texture2D(uDetail, uv * 0.43 + vec2(drift * 1.7, 0.21)), c = texture2D(uDetail, uv * 1.15 + vec2(drift * 2.4, 0.43));
      float dens = a.b * 0.55 + b.b * 0.3 + c.b * 0.15, cover = smoothstep(0.5, 0.74, dens) * smoothstep(0.015, 0.16, d.y);
      float toward = texture2D(uDetail, uv * 0.16 + vec2(drift, 0.0) + uDir.xz * 0.035).b * 0.55 + texture2D(uDetail, uv * 0.43 + vec2(drift * 1.7, 0.21) + uDir.xz * 0.05).b * 0.3 + c.b * 0.15;
      float lit = clamp(0.62 + (dens - toward) * 3.4, 0.0, 1.0);
      vec3 cloud = mix(mix(uTop, uLow, 0.45) * 0.72, uLow * 0.65 + uSun * 0.6, lit) + uSun * pow(s, 14.0) * (1.0 - cover) * 1.6;
      col = mix(col, cloud, cover * 0.9);
      float wisp = smoothstep(0.52, 0.85, texture2D(uDetail, uv * vec2(0.09, 0.3) + vec2(drift * 0.4, 0.6)).b) * smoothstep(0.1, 0.5, d.y);
      col = mix(col, uLow * 0.6 + uSun * 0.45, wisp * 0.28 * (1.0 - cover));
    }
    gl_FragColor = vec4(col, 1.0);
  }`;

function material(colors) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, vertexShader, fragmentShader,
    uniforms: {
      uTop: { value: colors.skyTop }, uLow: { value: colors.skyLow }, uSun: { value: colors.sun }, uRock: { value: colors.high },
      uDir: { value: SUN }, uPlanet: { value: new THREE.Vector3(0.36, 0.33, -0.87).normalize() }, uTime: { value: 0 }, uDetail: { value: detailTexture() },
    },
  });
}

export function createSky(palette) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(8000, 48, 32), material(palette));
  sky.frustumCulled = false;
  sky.renderOrder = 2;
  return sky;
}

// Reflection map of one landscape
export function createEnvironment(stage, biome) {
  const b = BIOMES[biome], c = Object.fromEntries(['skyTop', 'skyLow', 'sun', 'high'].map(k => [k, new THREE.Color(b[k])]));
  return stage.buildEnvironment(new THREE.Mesh(new THREE.SphereGeometry(100, 48, 32), material(c)), new THREE.Color(b.mid).multiplyScalar(0.55));
}
