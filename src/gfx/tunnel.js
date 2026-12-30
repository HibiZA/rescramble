// ── Shortcut tunnel ── a faceted tube that loops past the camera

import * as THREE from 'three';
import { BEHIND_TUNNEL as BEHIND, TUNNEL_CENTER_Y } from './layout.js';

const RINGS = 88, SEGMENTS = 24, CELL = 33, PERIOD = 14, RADIUS = 194;

const vertexShader = 'varying vec3 vPos; flat varying float vPick; attribute float aPick; void main() { vPos = position; vPick = aPick; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const fragmentShader = /* glsl */`
  uniform vec3 uLow, uMid, uRiver, uDark, uExit, uShip; uniform float uTime, uGlow;
  varying vec3 vPos; flat varying float vPick;
  void main() {
    vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
    vec3 inward = normalize(vec3(-vPos.xy, 0.0));
    if (dot(n, inward) < 0.0) n = -n;
    n = normalize(mix(n, inward, 0.45)); // soften the facets
    vec3 base = mix(uLow, uMid, 0.35 + vPick * 0.35);
    vec3 L = uShip - vPos;
    float lamp = max(dot(n, normalize(L)), 0.0) / (1.0 + dot(L, L) * 0.000012);
    vec3 col = base * (0.2 + 0.18 * max(n.y, 0.0)) + base * lamp * vec3(1.0, 0.93, 0.8) * 1.25;
    // A few facets are glowing crystal
    col = mix(col, uRiver * (0.75 + 0.25 * sin(uTime * 3.0 + vPick * 90.0)), step(0.955, vPick));
    float far = smoothstep(250.0, 2450.0, -vPos.z);
    gl_FragColor = vec4(mix(col, mix(uDark, uExit, uGlow), far), 1.0);
  }`;

export class Tunnel {
  constructor(parent, palette) {
    const point = (r, s) => {
      const k = r % PERIOD, a = s / SEGMENTS * Math.PI * 2;
      const j = Math.sin(k * 12.9898 + (s % SEGMENTS) * 78.233) * 43758.5453, n = j - Math.floor(j);
      const radius = RADIUS + (n - 0.4) * 34;
      return [Math.cos(a) * radius, Math.sin(a) * radius, BEHIND - r * CELL + (n - 0.5) * 12];
    };
    const pos = [], pick = [];
    for (let r = 0; r < RINGS; r++) {
      for (let s = 0; s < SEGMENTS; s++) {
        const a = point(r, s), b = point(r, s + 1), c = point(r + 1, s), d = point(r + 1, s + 1);
        for (const [tri, i] of [[[a, b, c], 0], [[b, d, c], 1]]) {
          const h = Math.sin((r % PERIOD) * 39.1 + s * 11.7 + i * 5.3) * 9431.7, v = h - Math.floor(h);
          for (const p of tri) { pos.push(...p); pick.push(v); }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aPick', new THREE.Float32BufferAttribute(pick, 1));
    this.dark = new THREE.Color();
    this.uniforms = {
      uLow: { value: palette.low }, uMid: { value: palette.mid }, uRiver: { value: palette.river }, uExit: { value: palette.skyLow },
      uDark: { value: this.dark }, uShip: { value: new THREE.Vector3() }, uTime: { value: 0 }, uGlow: { value: 0 },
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
    this.dark.copy(this.palette.low).multiplyScalar(0.22);
    const slide = scroll % (PERIOD * CELL);
    this.mesh.position.z = slide;
    this.uniforms.uShip.value.set(ship.x, ship.y - TUNNEL_CENTER_Y + 30, ship.z - slide - 40);
    this.uniforms.uTime.value = time;
    this.uniforms.uGlow.value = exit;
  }
}
