// ── Stage ── renderer, camera, lighting environment and post-processing

import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { viewBounds } from '../canvas.js';

const FOV = 66;              // vertical, on landscape screens
const MIN_FOV_ACROSS = 58;   // horizontal, so portrait phones still see the canyon
const NEAR_SCALE = 0.02;     // cockpit and menu sit right in front of the lens
const rad = THREE.MathUtils.degToRad;

const FinishShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uFlash: { value: 0 },
    uHurt: { value: 0 }, uDanger: { value: 0 }, uGold: { value: 0 }, uDim: { value: 0 }, uRush: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime, uFlash, uHurt, uDanger, uGold, uDim, uRush; varying vec2 vUv;
    void main() {
      vec2 c = vUv - 0.5; float r = length(c);
      vec2 split = c * r * (0.002 + uHurt * 0.05 + uRush * 0.012);
      vec3 col = vec3(texture2D(tDiffuse, vUv + split).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - split).b);
      float edge = smoothstep(0.36, 0.8, r);
      col *= 1.0 - edge * 0.3;
      col += vec3(1.0, 0.08, 0.16) * edge * (uHurt * 0.9 + uDanger);
      col += vec3(1.0, 0.72, 0.15) * edge * uGold;
      // Grade: a little more contrast and color
      float grey = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(grey), col, 1.04);
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.42);
      col += uFlash * vec3(0.9, 0.95, 1.0);
      col *= 1.0 - uDim;
      col += (fract(sin(dot(vUv + fract(uTime), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.01;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

// Bloom that stops at its own half-size texture. The stock pass blends the glow back
// into the multisampled scene, which costs a full-screen 4x MSAA draw and a second resolve.
class BloomTexture extends UnrealBloomPass {
  get texture() { return this.renderTargetsHorizontal[0].texture; }

  render(renderer, source) {
    const quad = this._fsQuad;
    const pass = (material, target) => {
      quad.material = material;
      renderer.setRenderTarget(target);
      quad.render(renderer);
    };
    this.highPassUniforms.tDiffuse.value = source;
    pass(this.materialHighPassFilter, this.renderTargetBright);
    let input = this.renderTargetBright;
    for (let i = 0; i < this.nMips; i++) {
      const blur = this.separableBlurMaterials[i], u = blur.uniforms;
      u.colorTexture.value = input.texture;
      u.direction.value = UnrealBloomPass.BlurDirectionX;
      pass(blur, this.renderTargetsHorizontal[i]);
      u.colorTexture.value = this.renderTargetsHorizontal[i].texture;
      u.direction.value = UnrealBloomPass.BlurDirectionY;
      pass(blur, this.renderTargetsVertical[i]);
      input = this.renderTargetsVertical[i];
    }
    this.compositeMaterial.uniforms.bloomRadius.value = this.radius;
    pass(this.compositeMaterial, this.renderTargetsHorizontal[0]);
  }
}

export class Stage {
  constructor(canvas) {
    // Only a full-screen quad ever reaches the canvas itself, so it needs no depth buffer
    const renderer = new THREE.WebGLRenderer({ canvas, depth: false, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#050b1a');
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 1, 9000);
    this.view = new THREE.Frustum(); // what the camera sees this frame, for culling
    this.scene.add(this.camera);

    // Camera-space group mapped to HUD coordinates, for the cockpit and 3D menu elements
    this.overlay = new THREE.Group();
    this.camera.add(this.overlay);

    // Sun ahead and to the left, sky from above, and a fill from behind the player
    // so the side of an enemy that faces you is never black
    this.sun = new THREE.DirectionalLight('#ffffff', 3);
    this.fill = new THREE.DirectionalLight('#ffffff', 0.9);
    this.fill.position.set(0.35, 0.5, 1);
    this.sky = new THREE.HemisphereLight('#ffffff', '#444444', 0.55);
    this.scene.add(this.sun, this.fill, this.sky);
    this.scene.fog = new THREE.Fog('#ffffff', 900, 4400);
    this.flashLight = new THREE.PointLight('#ffffff', 0, 0, 1);
    this.scene.add(this.flashLight);

    // Scene (4x MSAA) -> bloom -> tone mapping -> finish. Only the scene has edges to smooth.
    this.sceneTarget = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, resolveDepthBuffer: false });
    this.gradedTarget = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.bloom = new BloomTexture(new THREE.Vector2(4, 4), 0.24, 0.45, 1.25);
    this.output = new OutputPass();
    this.output.uniforms.tBloom = { value: this.bloom.texture };
    this.output.material.fragmentShader = this.output.material.fragmentShader
      .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse, tBloom;')
      .replace('texture2D( tDiffuse, vUv );', 'texture2D( tDiffuse, vUv ) + texture2D( tBloom, vUv );');
    this.finish = new ShaderPass(FinishShader);
    this.finish.renderToScreen = true;

    this.quality = 1;
    this.mode = 'auto';        // auto finds the sharpest picture that runs smoothly, high and low stay put
    this.shakeAmount = 1;
    this.shake = 0;
    this.slowFrames = 0;
    this.fastTime = 0;
    this.raiseWait = 4; // seconds of smooth running before trying sharper again
    this.zoom = 1;
    this.shift = 0;           // moves the picture sideways, in half screens, so menus do not cover it
    this.onResize = null;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  // What metal reflects: the sky and ground of a landscape, plus two soft strips of
  // light behind the camera that draw highlights along the hulls
  buildEnvironment(sky, ground) {
    const room = new THREE.Scene();
    room.add(sky);
    const floor = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 12, 0, Math.PI * 2, Math.PI * 0.53, Math.PI * 0.47), new THREE.MeshBasicMaterial({ color: ground, side: THREE.BackSide }));
    room.add(floor);
    for (const [x, y, z, w, h, power] of [[-26, 30, 34, 34, 5, 5], [34, 14, 30, 5, 26, 2.6]]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(power), side: THREE.DoubleSide }));
      strip.position.set(x, y, z);
      strip.lookAt(0, 0, 0);
      room.add(strip);
    }
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const texture = pmrem.fromScene(room, 0.012, 0.1, 200).texture;
    pmrem.dispose();
    return texture;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * this.quality;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    for (const part of [this.sceneTarget, this.gradedTarget, this.bloom]) part.setSize(size.x, size.y);
    this.camera.aspect = w / h;
    const across = 2 * Math.atan(Math.tan(rad(MIN_FOV_ACROSS / 2)) / this.camera.aspect);
    this.baseFov = Math.min(100, Math.max(FOV, THREE.MathUtils.radToDeg(across)));
    if (this.onResize) this.onResize();
  }

  // pose: { x, y, z, yaw, pitch, roll, zoom }. zoom above 1 widens the view for speed.
  updateCamera(dt, pose) {
    const { camera } = this;
    let { x, y } = pose;
    if (this.shake > 0.05) {
      x += (Math.random() - 0.5) * this.shake * 0.9 * this.shakeAmount;
      y += (Math.random() - 0.5) * this.shake * 0.9 * this.shakeAmount;
      this.shake *= Math.exp(-dt * 8);
    } else this.shake = 0;
    camera.position.set(x, y, pose.z);
    camera.rotation.set(pose.pitch, pose.yaw, pose.roll, 'YXZ');
    this.zoom += (pose.zoom - this.zoom) * (1 - Math.exp(-dt * 4));
    const half = Math.tan(rad(this.baseFov / 2)) * this.zoom;
    camera.fov = THREE.MathUtils.radToDeg(Math.atan(half)) * 2;
    camera.updateProjectionMatrix();
    if (this.shift) {
      camera.projectionMatrix.elements[8] -= this.shift;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    // Overlay: 1 unit = 1 HUD unit, origin at the center of the 480x640 box
    const b = viewBounds();
    this.overlay.scale.setScalar(NEAR_SCALE);
    this.overlay.position.z = -((b.bottom - b.top) / 2) / half * NEAR_SCALE;
    camera.updateMatrixWorld();
    this.view.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  }

  // Scene position -> HUD coordinates. behind is true when it is not in front of the camera.
  project(x, y, z) {
    _a.set(x, y, z).applyMatrix4(this.camera.matrixWorldInverse);
    const behind = _a.z > -4;
    _a.applyMatrix4(this.camera.projectionMatrix);
    const b = viewBounds();
    return { x: b.left + (_a.x * 0.5 + 0.5) * (b.right - b.left), y: b.top + (0.5 - _a.y * 0.5) * (b.bottom - b.top), behind };
  }

  // Trade resolution for frame rate when the GPU can't keep up, and take it back
  // when it can. Each failed attempt to go sharper waits longer before the next.
  setMode(mode) {
    this.mode = mode;
    const quality = mode === 'low' ? 0.55 : 1;
    this.slowFrames = this.fastTime = 0;
    this.raiseWait = 4;
    if (quality !== this.quality) { this.quality = quality; this.resize(); }
  }
  adapt(dt) {
    if (this.mode !== 'auto' || document.hidden || dt > 0.25) return;
    this.slowFrames = dt > 1 / 42 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 2);
    this.fastTime = dt < 1 / 54 ? this.fastTime + dt : Math.max(0, this.fastTime - dt * 4);
    if (this.slowFrames > 70 && this.quality > 0.6) {
      this.quality = Math.max(0.6, this.quality - 0.15);
      this.raiseWait = Math.min(120, this.raiseWait * 2.5);
    } else if (this.fastTime > this.raiseWait && this.quality < 1) {
      this.quality = Math.min(1, this.quality + 0.15);
    } else return;
    this.slowFrames = this.fastTime = 0;
    this.resize();
  }

  render(time) {
    const { renderer, sceneTarget, gradedTarget } = this;
    this.finish.uniforms.uTime.value = time % 10;
    renderer.setRenderTarget(sceneTarget);
    renderer.render(this.scene, this.camera);
    this.bloom.render(renderer, sceneTarget.texture);
    this.output.render(renderer, gradedTarget, sceneTarget);
    this.finish.render(renderer, null, gradedTarget);
  }
}
const _a = new THREE.Vector3(), _m = new THREE.Matrix4();
