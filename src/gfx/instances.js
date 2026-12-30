// ── Instanced drawing ──
// Each frame the scene says "draw model X here" and everything of one kind
// goes out in a single draw call.

import * as THREE from 'three';
import { MODELS } from './models.js';

// Flat-shaded painted metal plus: accent paint, glow, hit flash, additive tint and a rim light
export function createHullMaterial() {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, metalness: 0.3, roughness: 0.5, envMapIntensity: 0.75,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aMask; attribute vec3 iAccent; attribute vec4 iFx;
        varying vec2 vMask; varying vec3 vAccent; varying vec4 vFx;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vMask = aMask; vAccent = iAccent; vFx = iFx;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vMask; varying vec3 vAccent; varying vec4 vFx;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vAccent, vMask.x);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rim = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);
        totalEmissiveRadiance += diffuseColor.rgb * vMask.y + vAccent * rim * 0.12;
        totalEmissiveRadiance += vFx.yzw * (0.35 + rim) + vec3(vFx.x);`);
  };
  return material;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3();
const colorCache = new Map();
export function rgb(hex) {
  let c = colorCache.get(hex);
  if (!c) colorCache.set(hex, c = new THREE.Color(hex));
  return c;
}

export class Pool {
  // view: anything fully outside it is skipped (null draws everything)
  constructor(parent, geometry, material, capacity, view = null, order = 0) {
    this.capacity = capacity;
    this.view = view;
    geometry.computeBoundingSphere();
    const { center, radius } = geometry.boundingSphere;
    this.radius = center.length() + radius; // from the model's origin, so any rotation fits
    this.accent = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.fx = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('iAccent', this.accent);
    geometry.setAttribute('iFx', this.fx);
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = order;
    this.n = 0;
    parent.add(this.mesh);
  }
  add(x, y, z, o) {
    if (this.n >= this.capacity) return;
    const s = o.scale ?? 1;
    _s.set(s * (o.sx ?? 1), s * (o.sy ?? 1), s * (o.sz ?? 1));
    if (this.view && !inView(this.view, x, y, z, this.radius * Math.max(_s.x, _s.y, _s.z))) return;
    const i = this.n++;
    _e.set(o.rx || 0, o.ry || 0, o.rz || 0, o.order || 'YXZ');
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s);
    this.mesh.setMatrixAt(i, _m);
    const c = o.accent || WHITE, t = o.tint;
    this.accent.setXYZ(i, c.r, c.g, c.b);
    const k = o.tintAmount ?? 1;
    this.fx.setXYZW(i, o.flash || 0, t ? t.r * k : 0, t ? t.g * k : 0, t ? t.b * k : 0);
  }
  flush() {
    const { mesh } = this;
    mesh.count = this.n;
    mesh.visible = this.n > 0;
    if (this.n > 0) {
      for (const a of [mesh.instanceMatrix, this.accent, this.fx]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, this.n * a.itemSize);
        a.needsUpdate = true;
      }
    }
    this.n = 0;
  }
}
const WHITE = new THREE.Color('#ffffff');

// Could a sphere at this point touch the camera frustum?
const _sphere = new THREE.Sphere();
export function inView(frustum, x, y, z, radius) {
  _sphere.center.set(x, y, z);
  _sphere.radius = radius;
  return frustum.intersectsSphere(_sphere);
}

export class ModelSet {
  // names: which models this set can draw. view: optional frustum to cull against.
  constructor(parent, { names = Object.keys(MODELS), view = null } = {}) {
    this.material = createHullMaterial();
    this.parent = parent;
    this.view = view;
    this.pools = {};
    for (const name of names) {
      const [factory, capacity] = MODELS[name];
      this.pools[name] = new Pool(parent, factory(), this.material, capacity, view);
    }
  }
  draw(name, x, y, z, options = {}) { this.pools[name].add(x, y, z, options); }

  flush() { for (const name in this.pools) this.pools[name].flush(); }
}
