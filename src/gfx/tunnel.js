// ── Shortcut tunnel ── a rough bore through the rock that loops past the camera

import * as THREE from 'three';
import { BEHIND_TUNNEL as BEHIND, TUNNEL_CENTER_Y } from './layout.js';
import { detailTexture } from './detail.js';

const RINGS = 200, SEGMENTS = 96, CELL = 15, PERIOD = 64, RADIUS = 190; // repeats every 960 units

const vertexShader = 'varying vec3 vPos, vN, vWorld; void main() { vPos = position; vN = normal; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
const fragmentShader = /* glsl */`
  uniform vec3 uLow, uMid, uHigh, uRiver, uDark, uExit, uShip; uniform float uTime, uGlow; uniform sampler2D uDetail;
  varying vec3 vPos, vN, vWorld;
  void main() {
    // Wrapped round the bore, whole tiles per loop so the seam never shows
    float a = atan(vPos.y, vPos.x) / 6.2831853;
    vec2 uv = vec2(a * 5.0, vPos.z / 960.0 * 4.0);
    vec4 big = texture2D(uDetail, uv), fine = texture2D(uDetail, uv * 4.0 + 0.3);
    vec3 N = normalize(vN), round = normalize(vec3(-vPos.y, vPos.x, 0.0));
    vec2 slope = (big.rg * 2.0 - 1.0) * 0.6 + (fine.rg * 2.0 - 1.0) * 0.5;
    N = normalize(N - round * slope.x - vec3(0.0, 0.0, 1.0) * slope.y);
    float H = big.b * 0.6 + fine.b * 0.4;
    vec3 base = mix(uLow, mix(uMid, uHigh, 0.25), smoothstep(0.25, 0.8, H)) * (0.55 + 0.7 * H) * (1.0 - 0.5 * big.a);
    vec3 V = normalize(cameraPosition - vWorld), L = uShip - vWorld;
    float d = length(L); L /= d;
    float lamp = 1.0 / (1.0 + d * d * 0.0000085);
    vec3 warm = vec3(1.0, 0.9, 0.74);
    vec3 col = base * (0.1 + warm * max(dot(N, L), 0.0) * lamp * 2.7);
    col += warm * pow(max(dot(N, normalize(L + V)), 0.0), 34.0) * lamp * (0.12 + 0.5 * smoothstep(0.35, 0.1, H)); // damp rock
    // Mineral veins that glow
    float vein = pow(big.a, 2.0) * smoothstep(0.45, 0.75, texture2D(uDetail, uv * 0.5 + 0.17).b);
    col += uRiver * vein * (2.4 + 0.8 * sin(uTime * 2.0 + vPos.z * 0.02));
    float far = 1.0 - exp(-pow(max(0.0, -vWorld.z + 40.0) / 1500.0, 1.7));
    gl_FragColor = vec4(mix(col, mix(uDark, uExit * 1.3, uGlow), far), 1.0);
  }`;

export class Tunnel {
  constructor(parent, palette) {
    // Noise that wraps both ways round
    const wave = (a, k) => Math.sin(a * 3 + k * Math.PI * 2 * 2) * 0.35 + Math.sin(a * 5 - k * Math.PI * 2 * 3 + 1) * 0.3 + Math.sin(a * 2 + k * Math.PI * 2 * 5 + 2) * 0.25
      + Math.sin(a * 11 + k * Math.PI * 2 * 7) * 0.14 + Math.sin(a * 9 - k * Math.PI * 2 * 13 + 4) * 0.12 + Math.sin(a * 17 + k * Math.PI * 2 * 19 + 3) * 0.07;
    const pos = [], index = [];
    for (let r = 0; r <= RINGS; r++) {
      for (let s = 0; s <= SEGMENTS; s++) {
        const a = s / SEGMENTS * Math.PI * 2, radius = RADIUS + wave(a, r / PERIOD) * 26;
        pos.push(Math.cos(a) * radius, Math.sin(a) * radius, BEHIND - r * CELL);
        if (r < RINGS && s < SEGMENTS) { const i = r * (SEGMENTS + 1) + s, j = i + SEGMENTS + 1; index.push(i, j, i + 1, i + 1, j, j + 1); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const n = g.attributes.normal, p = g.attributes.position;
    if (n.getX(500) * p.getX(500) + n.getY(500) * p.getY(500) > 0) for (let i = 0; i < n.array.length; i++) n.array[i] *= -1; // face inward
    this.dark = new THREE.Color();
    this.uniforms = {
      uLow: { value: palette.low }, uMid: { value: palette.mid }, uHigh: { value: palette.high }, uRiver: { value: palette.river }, uExit: { value: palette.skyLow },
      uDark: { value: this.dark }, uShip: { value: new THREE.Vector3() }, uTime: { value: 0 }, uGlow: { value: 0 }, uDetail: { value: detailTexture() },
    };
    this.palette = palette;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.uniforms, side: THREE.DoubleSide }));
    this.mesh.position.y = TUNNEL_CENTER_Y;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }
  // exit: 0-1, daylight growing at the far end
  update(scroll, time, ship, exit) {
    this.dark.copy(this.palette.low).multiplyScalar(0.1);
    this.mesh.position.z = scroll % (PERIOD * CELL);
    this.uniforms.uShip.value.set(ship.x, ship.y + 26, ship.z - 30);
    this.uniforms.uTime.value = time;
    this.uniforms.uGlow.value = exit;
  }
}
