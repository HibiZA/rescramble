// ── Instanced drawing ──
// Each frame the scene says "draw model X here" and everything of one kind
// goes out in a single draw call.

import * as THREE from 'three';
import { MODELS } from './models.js';
import { detailTexture } from './detail.js';

// Physically based surfaces with fine detail worked out per pixel, plus accent paint,
// glow, hit flash and additive tint.
// aSurface: metalness, roughness, kind (0 hull plating, 1 rock, 2 foliage, 3 plain), baked shade
// moreKinds: GLSL for further kinds of surface. extend: may change the finished shader (see hangar.js)
export function createHullMaterial({ moreKinds = '', extend = null } = {}) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 1, envMapIntensity: 1 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDetail = { value: detailTexture() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aMask; attribute vec4 aSurface; attribute vec3 iAccent; attribute vec4 iFx;
        varying vec2 vMask; varying vec3 vAccent; varying vec4 vFx, vSurface; varying vec3 vObj, vObjN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vMask = aMask; vAccent = iAccent; vFx = iFx; vSurface = aSurface; vObj = position; vObjN = normal;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uDetail;
        varying vec2 vMask; varying vec3 vAccent; varying vec4 vFx, vSurface; varying vec3 vObj, vObjN;
        float hash1(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
        vec4 around(float scale) { // detail from three sides
          vec3 w = pow(abs(vObjN), vec3(4.0)); w /= w.x + w.y + w.z; vec3 p = vObj * scale;
          return texture2D(uDetail, p.zy) * w.x + texture2D(uDetail, p.xz) * w.y + texture2D(uDetail, p.xy) * w.z;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vAccent, vMask.x) * vSurface.w;
        float relief = 0.0, roughAdd = 0.0;
        if (vSurface.z < 0.5) {
          // Plating: staggered panels with seams, each a slightly different batch of metal
          vec2 q = vec2(vObj.x / 7.0, vObj.z / 10.5); float row = floor(q.y); q.x += hash1(vec2(row, 3.0));
          vec2 cell = vec2(floor(q.x), row), f = fract(q), edge = min(f, 1.0 - f) * vec2(7.0, 10.5);
          float px = max(fwidth(vObj.x) + fwidth(vObj.z), 0.0001), seen = clamp(1.4 - px * 1.8, 0.0, 1.0);
          float seam = (1.0 - smoothstep(0.12, 0.16 + px, min(edge.x, edge.y))) * seen * step(0.25, abs(vObjN.y));
          vec4 grime = around(0.021);
          float batch = hash1(cell);
          diffuseColor.rgb *= (1.0 - 0.6 * seam) * (0.93 + 0.12 * batch) * (0.84 + 0.26 * grime.b);
          roughAdd = (batch - 0.5) * 0.12 + (grime.b - 0.5) * 0.3 + seam * 0.3;
          relief = -seam * 0.35;
        } else if (vSurface.z < 1.5) {
          float zoom = vSurface.z > 1.2 ? 0.3 : vSurface.z > 1.05 ? 2.2 : 1.0; // cliffs carry a larger pattern than boulders
          vec4 big = around(0.013 * zoom), fine = around(0.05 * zoom);
          float h = big.b * 0.6 + fine.b * 0.4;
          diffuseColor.rgb *= (0.5 + 0.9 * h) * (1.0 - 0.45 * big.a);
          relief = (big.b * 9.0 + fine.b * 2.6 - big.a * 1.5) / zoom;
        } else if (vSurface.z < 2.5) {
          vec4 n = around(0.12);
          diffuseColor.rgb *= 0.3 + 0.75 * n.b;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.25, 1.12, 0.7), smoothstep(0.55, 0.8, n.b) * 0.6);
          relief = n.b * 1.6;
        }
        ${moreKinds}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n        roughnessFactor = clamp(vSurface.y + roughAdd, 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n        metalnessFactor = vSurface.x * (1.0 - vMask.x * 0.45);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { // bump from the relief above, using screen derivatives
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1); vec2 dh = vec2(dFdx(relief), dFdy(relief));
          vec3 bent = abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2);
          if (dot(bent, bent) > 1e-12) normal = normalize(mix(normal, normalize(bent), 0.8));
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rim = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);
        totalEmissiveRadiance += mix(diffuseColor.rgb, vAccent, vMask.x) * vMask.y;
        totalEmissiveRadiance += vFx.yzw * (0.35 + rim) + vec3(vFx.x);`);
    if (extend) extend(shader);
  };
  if (extend) material.customProgramCacheKey = () => 'extended' + moreKinds + extend; // or three would reuse the plain one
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
