// ═══════════════════════════════════════════════════════
// HANGAR - the carrier's flight deck between two landscapes.
// A real set in the same scene as the canyon: the terrain and
// sky outside the bay door are the ones you just flew through.
//
// Deck at y = 0, launch pad at the origin, bay door ahead at -z,
// camera behind the pad. Work lights and the daylight falling
// through the door are worked out in the hangar's own material,
// so the landscape outside keeps its own sun.
// ═══════════════════════════════════════════════════════

import * as THREE from 'three';
import { Pool, createHullMaterial, rgb } from './instances.js';
import { Model, plate, loft, turned, box, cyl, ball, ring, disc, hash3, HULL, PANEL, DARK, STEEL, NEON, PAINT } from './models.js';
import { FX } from './fx.js';
import { SUN } from './terrain.js';

const HALF = 340, TALL = 232, BACK = 350;                     // room
const DOOR = { half: 226, top: 190, cut: 54, z: -260 };       // opening with cut corners
const SHIP_SCALE = 3.2, SHIP_Y = 58;
const TAU = Math.PI * 2, LAMPS = 6;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const WHITE = rgb('#ffffff'), WARM = rgb('#ffd9a0'), AMBER = rgb('#ff9a2e'), ICE = rgb('#a9dcff'), FLAME = rgb('#5ab4ff'), SMOKE = rgb('#8d8f96'), RED = rgb('#ff4326');

// ── Material ──
const DECK = { color: '#4b515b', metal: 0.62, rough: 0.46, kind: 4 }, WALL = { color: '#434a56', metal: 0.5, rough: 0.55, kind: 5 };
const STRIPE = { color: '#d8911a', metal: 0.2, rough: 0.5, kind: 6 }, IRON = { color: '#2b3038', metal: 0.8, rough: 0.48, kind: 3 };
const BEAM = { color: '#596170', metal: 0.6, rough: 0.46, kind: 3 }, RUBBER = { color: '#121419', metal: 0, rough: 0.8, kind: 3 };
const ORANGE = { color: '#d9691c', metal: 0.25, rough: 0.42, kind: 3 };

const SURFACES = /* glsl */`
  if (vSurface.z > 3.5) {
    vec4 grime = around(0.011), fine = around(0.05);
    if (vSurface.z > 5.5) { // warning stripes, worn through in places
      float s = (vObj.x + vObj.y + vObj.z) / 15.0, w = fwidth(s) + 0.01;
      float on = smoothstep(0.25 - w, 0.25 + w, abs(fract(s) - 0.5));
      float worn = smoothstep(0.62, 0.74, fine.b * 0.6 + grime.b * 0.4);
      diffuseColor.rgb = mix(mix(vec3(0.018), diffuseColor.rgb, on), vec3(0.16), worn) * (0.7 + 0.5 * grime.b);
      paint = 1.0 - worn; roughAdd = (grime.b - 0.5) * 0.3;
    } else {
      bool deck = vSurface.z < 4.5;
      vec2 q = deck ? vPos.xz : abs(vObjN.x) > 0.5 ? vPos.zy : abs(vObjN.y) > 0.5 ? vPos.xz : vPos.xy;
      vec2 size = deck ? vec2(66.0, 44.0) : vec2(52.0, 43.0), g = q / size;
      g.x += 0.5 * mod(floor(g.y), 2.0);
      vec2 cell = floor(g), f = fract(g), e = min(f, 1.0 - f) * size;
      float px = max(fwidth(q.x) + fwidth(q.y), 0.0001), seen = clamp(1.5 - px * 0.7, 0.0, 1.0), batch = hash1(cell + 7.0);
      float gapLine = (1.0 - smoothstep(0.35, 0.5 + px, min(e.x, e.y))) * clamp(1.0 / (px + 0.4), 0.0, 1.0);
      vec2 b = e - 4.0; float bolt = (1.0 - smoothstep(1.0, 1.2 + px * 0.6, length(b))) * seen;
      diffuseColor.rgb *= (0.78 + 0.42 * batch) * (0.62 + 0.72 * grime.b);
      roughAdd = (batch - 0.5) * 0.16 + (grime.b - 0.5) * 0.5 + (fine.b - 0.5) * 0.18;
      relief = bolt * 0.6 - gapLine * 0.9 + fine.b * 0.25;
      if (deck) {
        // Raised tread on some of the plates
        if (batch > 0.55) {
          vec2 t = q / 3.4; float turn = mod(floor(t.x) + floor(t.y), 2.0); vec2 d = fract(t) - 0.5;
          d = turn > 0.5 ? d : d.yx; d = vec2(d.x + d.y, d.x - d.y) * 0.707;
          float bar = (1.0 - smoothstep(0.7, 1.0, length(d / vec2(0.42, 0.13)))) * clamp(1.4 - px * 1.5, 0.0, 1.0);
          relief += bar * 0.3; diffuseColor.rgb *= 1.0 + bar * 0.35; roughAdd -= bar * 0.12;
        }
        // Oil and tyre marks
        float oil = smoothstep(0.6, 0.78, texture2D(uDetail, q * 0.0042 + 0.31).b);
        diffuseColor.rgb *= 1.0 - 0.5 * oil; roughAdd -= oil * 0.22;
        // Paint: lane to the door, ring round the pad, bays at the sides
        float r = length(q), ax = abs(q.x), soft = px * 0.7 + 0.15, white = 0.0, yellow = 0.0, black = 0.0;
        #define BAND(d, w) (1.0 - smoothstep((w) - soft, (w) + soft, abs(d)))
        float lane = step(q.y, -101.0) * step(-236.0, q.y);
        white += BAND(ax - 46.0, 1.7) * lane + BAND(q.x, 1.3) * lane * step(0.45, fract(q.y / 22.0));
        float ring = BAND(r - 96.0, 4.4), notch = step(0.5, fract(atan(q.y, q.x) * 36.0 / 6.2831853));
        yellow += ring * notch; black += ring * (1.0 - notch);
        yellow += BAND(r - 103.5, 0.9);
        float bay = max(BAND(ax - 176.0, 1.5) * step(abs(q.y + 150.0), 76.0), (BAND(q.y + 226.0, 1.5) + BAND(q.y + 74.0, 1.5)) * step(176.0, ax)); yellow += bay;
        float sill = BAND(q.y + 249.0, 8.0) * step(ax, 226.0), diag = step(0.5, fract((q.x + q.y) / 24.0)); yellow += sill * diag; black += sill * (1.0 - diag);
        
        float worn = smoothstep(0.42, 0.68, 1.0 - (fine.b * 0.55 + grime.b * 0.45)) * (1.0 - gapLine);
        worn = 0.25 + 0.75 * worn;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.015), clamp(black, 0.0, 1.0) * worn);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.37, 0.03), clamp(yellow, 0.0, 1.0) * worn);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.62, 0.58), clamp(white, 0.0, 1.0) * worn);
        paint = clamp(black + yellow + white, 0.0, 1.0) * worn;
        float front = smoothstep(70.0, 190.0, q.y); // calm and dark under the menus
        roughAdd += 0.3 * front; relief *= 1.0 - 0.6 * front; diffuseColor.rgb *= 1.0 - 0.4 * front;
      } else {
        float streak = texture2D(uDetail, vec2(q.x * 0.021, q.y * 0.0016)).b; // run-off down the walls
        diffuseColor.rgb *= 0.72 + 0.5 * streak;
        diffuseColor.rgb *= mix(0.45, 1.0, smoothstep(17.0, 18.0 + px, vPos.y)); // dark skirting
        roughAdd += (streak - 0.5) * 0.3;
      }
      diffuseColor.rgb *= 1.0 - 0.75 * gapLine;
    }
  }
  if (vPos.z > uDoor.w - 2.0) { // light has a hard time in the corners of the room
    float up = abs(vObjN.y);
    float corner = 0.5 * exp(-max(vPos.y, 0.0) / 15.0) * (1.0 - up) + 0.5 * exp(-(${HALF}.0 - abs(vPos.x)) / 26.0) * step(0.5, up);
    diffuseColor.rgb *= (1.0 - corner) * mix(1.0, 0.45, smoothstep(110.0, ${TALL}.0, vPos.y));
  }`;

const LIGHT_PARS = /* glsl */`
  varying vec3 vPos; float paint = 0.0;
  uniform vec4 uDoor, uShip, uLamp[${LAMPS}], uAim[${LAMPS}]; uniform vec3 uLampColor[${LAMPS}];
  uniform vec3 uSunTo, uSunColor, uSkyHigh, uSkyLow, uLand, uAmbient;
  // 0-1: does a ray from p leave through the bay door? blur widens with distance
  float doorway(vec3 p, vec3 d, float blur, out float high) {
    high = 0.0;
    if (d.z > -0.002) return 0.0;
    float t = (uDoor.w - p.z) / d.z; vec2 q = p.xy + d.xy * t; float b = blur * t + 1.0;
    high = q.y;
    float inside = min(min(uDoor.x - abs(q.x), uDoor.y - q.y), (uDoor.x + uDoor.y - uDoor.z - abs(q.x) - q.y) * 0.707);
    return smoothstep(-b, b, min(inside, q.y + 4.0));
  }
  // The ship's shadow along the way to a light
  float shipShade(vec3 p, vec3 L, float soft) {
    float under = uShip.y - p.y;
    if (under < 16.0 || L.y < 0.05) return 1.0;
    float t = under / L.y; vec2 q = p.xz + L.xz * t - uShip.xz; float c = cos(uShip.w), s = sin(uShip.w);
    q = vec2(q.x * c - q.y * s, q.x * s + q.y * c);
    float shape = min(length(q / vec2(18.0, 78.0)), length((q - vec2(0.0, 18.0)) / vec2(75.0, 25.0))), b = soft + t * 0.0035;
    return 1.0 - 0.88 * smoothstep(1.0 + b, max(0.0, 1.0 - b), shape);
  }`;

// Stands in for three's lights: sun through the door, sky glow from the door, work lights, and the door mirrored in metal
const LIGHTS = /* glsl */`
  vec3 worldN = inverseTransformDirection(geometryNormal, viewMatrix), worldV = normalize(cameraPosition - vPos);
  bool open = vPos.z < uDoor.w - 2.0;
  directLight.visible = true;
  #define LIT(dir, tint) directLight.direction = normalize((viewMatrix * vec4(dir, 0.0)).xyz); directLight.color = tint; RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  float high, sunIn = open ? 1.0 : doorway(vPos, uSunTo, 0.02, high);
  if (sunIn > 0.002) { LIT(uSunTo, uSunColor * sunIn * shipShade(vPos, uSunTo, 0.12)) }
  vec3 toDoor = vec3(clamp(vPos.x, -140.0, 140.0), clamp(vPos.y + 30.0, 50.0, 125.0), uDoor.w) - vPos; float gap2 = dot(toDoor, toDoor);
  vec3 doorDir = open ? vec3(0.0, 0.9, -0.43) : toDoor / sqrt(gap2);
  reflectedLight.directDiffuse += uSkyLow * (open ? 1.6 : 135000.0 * max(0.0, -doorDir.z) / (gap2 + 9000.0)) * shipShade(vPos, doorDir, 0.6) * max(dot(worldN, doorDir), 0.0) * BRDF_Lambert(material.diffuseContribution);
  for (int i = 0; i < ${LAMPS}; i++) {
    vec3 L = uLamp[i].xyz - vPos; float d2 = dot(L, L); L /= sqrt(d2);
    float cone = smoothstep(uAim[i].w, uAim[i].w + 0.22, dot(-L, uAim[i].xyz)) / (1.0 + d2 / (uLamp[i].w * uLamp[i].w));
    if (i == 2) cone *= smoothstep(22.0, 40.0, vPos.y); // the back light is for the ship, not for glare on the deck
    if (cone > 0.003) { LIT(L, uLampColor[i] * cone * shipShade(vPos, L, 0.18)) }
  }
  { // The bright doorway mirrored in deck and hulls
    vec3 R = reflect(-worldV, worldN); float seenDoor = open ? 0.0 : doorway(vPos, R, material.roughness * 0.55, high);
    vec3 outside = mix(uLand, mix(uSkyLow, uSkyHigh, smoothstep(105.0, 230.0, high)), smoothstep(70.0, 112.0, high));
    reflectedLight.indirectSpecular += outside * seenDoor * 0.62 * (material.specularColorBlended * material.dfg.x + material.specularF90 * material.dfg.y);
  }`;

const _pmremRoom = () => { // what metal in here reflects: dark walls, lamps overhead, light from the door
  const room = new THREE.Scene(), flat = (color, power = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide });
  room.add(new THREE.Mesh(new THREE.BoxGeometry(68, 43, 90), flat('#252b36')));
  const panel = (x, y, z, w, h, color, power) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat(color, power)); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
  for (const x of [-10, 10]) for (const z of [-16, -5, 8, 20]) panel(x, 19, z, 3, 8, '#fff1dc', 7);
  panel(-16, 10, 24, 16, 5, '#fff4e6', 5); panel(18, 6, 26, 5, 18, '#cfe6ff', 3);
  panel(-32, 2, -6, 14, 3, '#ffb45e', 2.5); panel(32, 2, -6, 14, 3, '#9fd8ff', 2.5);
  panel(0, -3, -40, 44, 16, '#8d8f99', 0.6);
  return room;
};

function createMaterial(uniforms, envMap) {
  const chunk = THREE.ShaderChunk.lights_fragment_begin
    .replaceAll('defined( RE_Direct )', '0').replaceAll('NUM_HEMI_LIGHTS > 0', '0 > 1')
    .replace('#if defined( RE_IndirectDiffuse )', `${LIGHTS}\n#if defined( RE_IndirectDiffuse )`)
    .replace('getAmbientLightIrradiance( ambientLightColor )', 'uAmbient * (0.7 + 0.3 * worldN.y) * mix(0.45, 1.0, shipShade(vPos, vec3(0.0, 1.0, 0.0), 0.7))');
  const material = createHullMaterial({
    moreKinds: SURFACES,
    extend(shader) {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n varying vec3 vPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vPos = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${LIGHT_PARS}`)
        .replace('#include <metalnessmap_fragment>', '')
        .replace('metalnessFactor = vSurface.x', 'float metalnessFactor = vSurface.x * (1.0 - paint)')
        .replace('#include <lights_fragment_begin>', chunk);
    },
  });
  material.envMap = envMap;
  material.envMapIntensity = 1.25;
  material.fog = false;
  return material;
}

// ── Building blocks ──
const v3 = (a) => new THREE.Vector3(...a);
const slab = (w, h, d, bevel = 0.8) => plate([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], d, bevel);
// Listed top-down a lathe profile comes out inside out, so put it bottom-up
const lathe = (profile, seg) => turned(profile[0][1] > profile[profile.length - 1][1] ? [...profile].reverse() : profile, seg);
const tube = (r, l, seg = 14) => cyl(r, r, l, seg);
// Straight rod between two points
function rod(m, a, b, r, material, seg = 10) {
  const from = v3(a), to = v3(b), dir = to.clone().sub(from), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
  m.add(tube(r, dir.length(), seg), { ...material, at: from.add(to).multiplyScalar(0.5).toArray(), rot: [e.x, e.y, e.z] });
}
// Pipe with elbows and collars
function pipe(m, points, r, material) {
  for (let i = 0; i < points.length - 1; i++) {
    rod(m, points[i], points[i + 1], r, material, 14);
    if (i) m.add(ball(r * 1.18, 3), { ...material, at: points[i] });
    const a = v3(points[i]), b = v3(points[i + 1]), n = Math.floor(a.distanceTo(b) / 58);
    for (let k = 1; k <= n; k++) {
      const c = a.clone().lerp(b, k / (n + 1)), d = b.clone().sub(a).normalize().multiplyScalar(1.6);
      rod(m, c.clone().sub(d).toArray(), c.clone().add(d).toArray(), r * 1.4, IRON, 14);
    }
  }
}
// Hanging or lying cable
function cable(m, a, b, sag, r, material = RUBBER, side = 0) {
  const A = v3(a), B = v3(b), mid = A.clone().add(B).multiplyScalar(0.5);
  mid.y -= sag * 2; mid.x += side;
  m.add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(A, mid, B), 22, r, 7), { ...material, crease: 1.2 });
}
// Bar from (x1, y1) to (x2, y2) in a wall plane
function bar(m, x1, y1, x2, y2, width, depth, z, material, bevel = 1.2) {
  const l = Math.hypot(x2 - x1, y2 - y1);
  m.add(slab(width, l, depth, bevel), { ...material, at: [(x1 + x2) / 2, (y1 + y2) / 2, z], rot: [0, 0, Math.atan2(-(x2 - x1), y2 - y1)] });
}
const bolts = (m, list, r, material = STEEL, axis = 'z') => { for (const at of list) { const g = cyl(r, r * 1.1, r * 1.2, 6); m.add(axis === 'z' ? g.rotateX(Math.PI / 2) : g, { ...material, at }); } };

// ── The room ──
// Everything heavy standing on the deck, for soft contact shadows: x, z, reach across, reach along
const STANDING = [[-262, -190, 52, 48], [-250, -118, 32, 30], [258, -196, 54, 40], [256, -112, 34, 52], [-262, -20, 40, 34], [232, -4, 40, 40], [-114, -62, 26, 26], [114, -62, 26, 26], [-158, 34, 18, 18], [158, 34, 18, 18], [-270, 90, 44, 50], [270, 92, 44, 50]];
function deck() {
  const m = new Model(), depth = BACK - DOOR.z;
  const shade = (x, y, z) => STANDING.reduce((k, [cx, cz, rx, rz]) => k * (1 - 0.6 * Math.exp(-2.2 * (((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2))), 1);
  m.add(new THREE.PlaneGeometry(HALF * 2, depth, 58, 52).rotateX(-Math.PI / 2), { ...DECK, at: [0, 0, DOOR.z + depth / 2], shade });
  // Flight deck reaching out of the door
  m.add(plate([[-DOOR.half - 6, 0], [DOOR.half + 6, 0], [DOOR.half + 6, 24], [96, 118], [-96, 118], [-DOOR.half - 6, 24]], 14, 2).rotateX(-Math.PI / 2), { ...DECK, at: [0, -7.05, DOOR.z] });
  for (const s of [-1, 1]) {
    rod(m, [s * 229, 1, DOOR.z - 24], [s * 98, 1, DOOR.z - 116], 1.6, STRIPE);
    // Cable trench with a grating along the bays
    m.add(slab(9, 420, 0.8, 0.2).rotateX(-Math.PI / 2), { ...IRON, at: [s * 160, 0.3, -46] });
    for (let i = 0; i < 46; i++) m.add(box(7, 0.5, 2), { ...STEEL, color: '#4e545e', at: [s * 160, 0.8, -250 + i * 9] });
  }
  return m.build();
}
function shell() {
  const m = new Model(), depth = BACK - DOOR.z, z = DOOR.z + depth / 2;
  m.add(box(8, TALL + 20, depth), { ...WALL, at: [HALF + 4, TALL / 2, z], mirror: true });
  m.add(box(HALF * 2 + 16, 8, depth), { ...WALL, color: '#2e333c', at: [0, TALL + 4, z] });
  // Bay door wall
  const { half, top, cut } = DOOR, W = HALF + 14, H = TALL + 16;
  m.add(plate([[-W, -14], [-half, -14], [-half, top - cut], [-half + cut, top], [half - cut, top], [half, top - cut], [half, -14], [W, -14], [W, H], [-W, H]], 30, 2.5), { ...WALL, at: [0, 0, DOOR.z - 15] });
  return m.build();
}
function doorframe() {
  const m = new Model(), { half, top, cut, z } = DOOR;
  for (const s of [-1, 1]) {
    bar(m, s * (half + 9), 0, s * (half + 9), top - cut + 5, 22, 15, z + 3, BEAM, 2);
    bar(m, s * (half + 9), top - cut - 3, s * (half - cut + 1), top + 10, 22, 17, z + 3, BEAM, 2);
    bar(m, s * (half + 1.6), 6, s * (half + 1.6), top - cut, 6, 18, z + 3, STRIPE, 0.8);
    bar(m, s * (half + 1), top - cut + 2, s * (half - cut + 2), top + 1, 6, 19, z + 3, STRIPE, 0.8);
    bar(m, s * (half + 14), 10, s * (half + 14), top - cut - 10, 1.6, 2, z + 11.4, { ...NEON, glow: 1.2 }, 0.3);
    bolts(m, [18, 46, 74, 102].flatMap(y => [[s * (half + 8), y, z + 11]]), 2.4);
    // Edge of the open door leaf, with its teeth
    const teeth = []; for (let i = 0; i < 8; i++) teeth.push([i % 2 ? 0 : 9, i * 16], [i % 2 ? 0 : 9, i * 16 + 13]);
    m.add(plate([[40, -2], ...teeth.map(([x, y]) => [x, y]), [40, 125]], 9, 1.4), { ...PANEL, at: [s * (half - 14), 0, z - 38], rot: [0, s > 0 ? 0 : Math.PI, 0] });
    // Hydraulics that pull it
    rod(m, [s * (half + 32), 34, z + 9], [s * (half + 32), 96, z + 9], 5.4, { ...PANEL, kind: 3 }, 20); rod(m, [s * (half + 32), 96, z + 9], [s * (half + 32), 142, z + 9], 2.6, STEEL, 16);
    for (const y of [32, 94, 144]) m.add(slab(17, 7, 13, 1.4), { ...IRON, at: [s * (half + 32), y, z + 7] });
  }
  bar(m, -half + cut - 3, top + 9, half - cut + 3, top + 9, 20, 17, z + 3, BEAM, 2);
  bar(m, -half + cut, top + 1.6, half - cut, top + 1.6, 6, 19, z + 3, STRIPE, 0.8);
  // Rolled-up shutter and its drum above the opening
  for (let i = 0; i < 3; i++) m.add(slab((half - cut) * 2 + 26 - i * 14, 7, 5, 1), { ...PANEL, at: [0, top - 2 - i * 7.6, z - 30 - i * 2] });
  m.add(tube(9, 300, 28).rotateZ(Math.PI / 2), { ...IRON, at: [0, top + 30, z + 13] });
  for (let i = -4; i <= 4; i++) m.add(tube(10.4, 5, 28).rotateZ(Math.PI / 2), { ...BEAM, at: [i * 36, top + 30, z + 13] });
  for (const x of [-158, 158]) { m.add(slab(18, 26, 26, 2), { ...ORANGE, at: [x, top + 29, z + 12] }); m.add(tube(7, 8, 20).rotateZ(Math.PI / 2), { ...STEEL, at: [x + Math.sign(x) * 12, top + 29, z + 13] }); }
  // Lamps in the lintel
  for (const i of [-3, 3]) { m.add(slab(22, 6, 6, 1.2), { ...IRON, at: [i * 44, top + 14, z + 13] }); m.add(slab(18, 2.6, 2, 0.4), { color: '#fff0d8', glow: 1.7, kind: 3, at: [i * 44, top + 13.4, z + 16.2] }); }
  return m.build();
}
// Portal frame: columns and a roof truss
function frame() {
  const m = new Model(), x = HALF - 12;
  m.add(slab(5, TALL, 26, 0.8), { ...BEAM, at: [x - 9, TALL / 2, 0], mirror: true });
  m.add(slab(18, TALL, 5, 0.8), { ...BEAM, color: '#434b58', at: [x, TALL / 2, 0], mirror: true });
  for (let i = 0; i < 6; i++) m.add(disc(5.2, 6.4, 18), { color: '#0c0e12', rough: 0.9, kind: 3, at: [x + 1, 24 + i * 27, 0], mirror: true });
  m.add(slab(10, 18, 34, 1.2), { ...IRON, at: [x - 8, 9, 0], mirror: true });
  m.add(plate([[0, 0], [0, -44], [-7, -44], [-44, -7], [-44, 0]], 9, 1), { ...BEAM, at: [x - 8, TALL - 4, 0], mirror: true });
  bolts(m, [[-x + 11.8, 24, 8], [-x + 11.8, 24, -8], [x - 11.8, 24, 8], [x - 11.8, 24, -8]].map(p => p), 1.8);
  for (const y of [TALL - 6, TALL - 30]) for (const z of [-7, 7]) m.add(slab(x * 2 - 10, 4.4, 4.4, 0.6), { ...BEAM, at: [0, y, z] });
  const n = 16, step = (x * 2 - 20) / n;
  for (let i = 0; i < n; i++) for (const z of [-7, 7]) { const a = -x + 10 + i * step; rod(m, [a, i % 2 ? TALL - 30 : TALL - 6, z], [a + step, i % 2 ? TALL - 6 : TALL - 30, z], 1.3, BEAM, 7); }
  return m.build();
}
function plumbing() {
  const m = new Model(), z0 = DOOR.z + 6, COPPERY = { color: '#8a5a3c', metal: 0.85, rough: 0.38, kind: 3 }, PALE = { color: '#6f7784', metal: 0.7, rough: 0.4, kind: 3 };
  for (const s of [-1, 1]) {
    pipe(m, [[s * 330, 150, BACK], [s * 330, 150, z0 + 10], [s * 296, 150, z0 + 10], [s * 296, 0, z0 + 10]], 5, PALE);
    pipe(m, [[s * 332, 164, BACK], [s * 332, 164, z0 + 8], [s * 308, 164, z0 + 8], [s * 308, 0, z0 + 8]], 3.4, COPPERY);
    pipe(m, [[s * 330, 176, BACK], [s * 330, 176, z0 + 6], [s * 200, 206, z0 + 6]], 2.6, { ...RUBBER, rough: 0.5 });
    pipe(m, [[s * 318, 0, z0 + 10], [s * 318, 122, z0 + 10], [s * 286, 122, z0 + 10], [s * 286, 178, z0 + 10]], 2.2, ORANGE);
    // Valve wheels and a junction box
    m.add(ring(7, 1, 24), { color: '#b32a1e', metal: 0.3, rough: 0.4, kind: 3, at: [s * 296, 58, z0 + 20] }); rod(m, [s * 296, 58, z0 + 10], [s * 296, 58, z0 + 21], 1.2, STEEL);
    for (const a of [0, 1, 2]) m.add(box(13, 1, 1), { color: '#b32a1e', kind: 3, at: [s * 296, 58, z0 + 20], rot: [0, 0, a * 1.047] });
  }
  // Cables slung between the trusses, and hoses across the deck to the pad
  for (let i = 0; i < 9; i++) cable(m, [-230 + i * 58, TALL - 8, -190 + (i % 3) * 20], [-200 + i * 52, TALL - 8, -110 + (i % 2) * 80], 9 + (i % 4) * 5, 1.1 + (i % 3) * 0.4);
  for (const [x, z, bend] of [[-1, -44, 30], [-1, -30, 60], [1, -36, -40]]) cable(m, [x * 248, 1.8, z - 40], [x * 74, 1.8, z + 22], 0, 1.8, x < 0 && bend > 40 ? ORANGE : RUBBER, bend);
  return m.build();
}
function catwalk() { // along the right wall, with a ladder
  const m = new Model(), y = 84, x1 = 286, x2 = HALF;
  for (let i = 0; i < 30; i++) m.add(box(x2 - x1, 1, 7.4), { ...BEAM, color: '#3b424d', at: [(x1 + x2) / 2, y, -236 + i * 10] });
  for (const x of [x1, x2 - 4]) m.add(slab(4, 304, 7, 0.6).rotateX(-Math.PI / 2), { ...ORANGE, color: '#a8581e', at: [x, y - 3, -92] });
  for (let i = 0; i <= 10; i++) { const z = -242 + i * 30; rod(m, [x1, y, z], [x1, y + 30, z], 1.1, STEEL); rod(m, [x1, y - 4, z], [x2 - 6, y - 36, z], 1.8, BEAM); }
  for (const h of [15, 30]) rod(m, [x1, y + h, -242], [x1, y + h, 58], 1.1, { ...STRIPE, kind: 3 });
  for (const z of [44, 58]) rod(m, [x1 - 3, 0, z], [x1 - 3, y + 30, z], 1.2, STEEL);
  for (let i = 0; i < 13; i++) rod(m, [x1 - 3, 6 + i * 7, 44], [x1 - 3, 6 + i * 7, 58], 0.7, STEEL, 6);
  // Panels with lamps on the wall below
  for (const z of [-150, -72, 6]) { m.add(slab(34, 28, 7, 1.4), { ...PANEL, at: [HALF - 5, 46, z], rot: [0, -Math.PI / 2, 0] }); for (let i = 0; i < 4; i++) m.add(box(1, 3, 4), { ...NEON, glow: i % 2 ? 1.2 : 0.3, at: [HALF - 9, 53, z - 9 + i * 6] }); }
  return m.build();
}
function booth() { // control room on the left wall
  const m = new Model(), x = -HALF, y = 104;
  m.add(plate([[0, -26], [38, -26], [50, -12], [42, 26], [0, 26]], 128, 2), { ...PANEL, color: '#4c5565', at: [x, y, -84] });
  m.add(slab(60, 5, 138, 1), { ...BEAM, at: [x + 24, y + 28, -84] });
  m.add(slab(54, 5, 138, 1), { ...BEAM, at: [x + 20, y - 28, -84] });
  const lean = Math.atan2(8, 38);
  for (let i = 0; i < 4; i++) { m.add(slab(27, 27, 1.4, 0.3), { color: '#ffcf8a', glow: 0.46, rough: 0.2, kind: 3, at: [x + 47.2, y + 5, -129 + i * 30], rot: [0, Math.PI / 2, -lean, 'XYZ'] }); }
  for (let i = 0; i < 5; i++) bar3(m, [x + 51, y - 11, -144 + i * 30], [x + 43.6, y + 24, -144 + i * 30], 1.7, DARK);
  for (let i = 0; i < 9; i++) m.add(box(2, 3, 5), { ...NEON, glow: i % 3 ? 1.1 : 0.3, at: [x + 46, y - 18, -138 + i * 13] });
  for (const z of [-134, -84, -34]) rod(m, [x + 40, y - 30, z], [x + 2, y - 66, z], 2.6, BEAM);
  m.add(ring(9, 0.7, 30), { ...STEEL, at: [x + 24, y + 48, -40] }); rod(m, [x + 24, y + 30, -40], [x + 24, y + 46, -40], 1.2, STEEL);
  // Shelves and a tall locker below
  for (const h of [22, 44]) m.add(slab(26, 2, 90, 0.4), { ...BEAM, at: [x + 16, h, -92] });
  for (let i = 0; i < 12; i++) m.add(slab(9 + hash3(i, 1, 2) * 9, 9 + hash3(i, 2, 2) * 7, 8 + hash3(i, 3, 2) * 5, 0.7), { ...[PANEL, ORANGE, DARK, HULL][i % 4], at: [x + 17, (i % 2 ? 23 : 45) + 6.5, -132 + i * 7.4] });
  return m.build();
}
const bar3 = (m, a, b, r, material) => rod(m, a, b, r, material, 8);

// ── Pad ──
function pad() {
  const m = new Model();
  m.add(lathe([[88, 0], [87, 2.4], [84, 4.2], [70, 4.6], [69, 3], [0.01, 3]], 96), { ...BEAM, color: '#4a515d', crease: 0.5 });
  m.add(lathe([[86.4, 2.7], [85.6, 3.6], [84.4, 4.5], [84.2, 4]], 96), { ...NEON, glow: 0.7 });
  for (let i = 0; i < 24; i++) { const a = (i + 0.5) / 24 * TAU; m.add(slab(13, 6, 2, 0.4).rotateX(-Math.PI / 2), { ...(i % 2 ? STRIPE : IRON), at: [Math.cos(a) * 77.4, 4.9, Math.sin(a) * 77.4], rot: [0, -a + Math.PI / 2, 0] }); }
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.785; m.add(slab(20, 13, 9, 1.6), { ...ORANGE, at: [Math.cos(a) * 92, 4.4, Math.sin(a) * 92], rot: [0, -a + Math.PI / 2, 0] }); }
  return m.build();
}
function turntable() {
  const m = new Model();
  m.add(lathe([[68, 3], [68, 6.6], [66.8, 7.6], [58, 7.6], [57, 7], [36, 7], [35, 7.8], [24, 7.8], [23, 6.4], [0.01, 6.4]], 96), { ...PANEL, color: '#565e6b', kind: 0, crease: 0.5 });
  m.add(lathe([[62.4, 7.5], [62.4, 8.1], [60.8, 8.1], [60.8, 7.5]], 96), { ...NEON, glow: 1.3 });
  m.add(lathe([[22.6, 6.3], [22.6, 7.1], [20.6, 7.1], [20.6, 6.3]], 64), { ...NEON, glow: 0.8 });
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU, at = (r, y) => [Math.cos(a) * r, y, Math.sin(a) * r], rot = [0, -a + Math.PI / 2, 0];
    m.add(slab(11, 15, 1.6, 0.5).rotateX(-Math.PI / 2), { ...(i % 3 ? DARK : ORANGE), at: at(46.4, 7.5), rot });
    m.add(cyl(1.5, 1.6, 1.4, 6), { ...STEEL, at: at(29.5, 8.3) }); m.add(cyl(1.3, 1.4, 1.2, 6), { ...STEEL, at: at(65, 8) });
    for (let k = 0; k < 3; k++) m.add(box(1.2, 0.5, 12), { ...RUBBER, at: [Math.cos(a + (k - 1) * 0.06) * 14, 6.7, Math.sin(a + (k - 1) * 0.06) * 14], rot: [0, -a + Math.PI / 2, 0] });
  }
  return m.build();
}
// Landing gear, hung from the ship's center so it can fold up into the hull
function gear() {
  const m = new Model(), foot = 8.2 - SHIP_Y;
  for (const [x, z] of [[0, -38], [-22, 23], [22, 23]]) {
    rod(m, [x, -4, z], [x, foot + 11, z], 2.5, HULL, 16); rod(m, [x, foot + 13, z], [x, foot + 2, z], 1.6, STEEL, 14);
    rod(m, [x * 0.7, -5, z + 11], [x, foot + 15, z + 1], 1.2, PANEL);
    for (const y of [foot + 12, foot + 16]) m.add(tube(3.1, 1.6, 18), { ...IRON, at: [x, y, z] });
    m.add(lathe([[0.01, 3.4], [3, 3], [6.2, 1.2], [6.6, 0], [0.01, 0]], 24), { ...IRON, at: [x, foot, z] });
  }
  return m.build();
}

// ── Machines ──
const ARM = { shoulder: 25, upper: 70, fore: 66, tool: 15 };
function armBase() {
  const m = new Model();
  m.add(lathe([[17, 0], [17, 3], [14, 5], [11.4, 6], [11.4, 12], [13, 13], [13, 16], [0.01, 16]], 40), { ...IRON, crease: 0.6 });
  m.add(lathe([[13.2, 13.4], [13.6, 14], [13.6, 15], [13.2, 15.6]], 40), { ...NEON, glow: 0.9 });
  m.add(plate([[-9, 0], [9, 0], [7, 14], [4, 17], [-4, 17], [-7, 14]], 4, 0.8).rotateY(Math.PI / 2), { ...ORANGE, at: [9, 14, 0], mirror: true });
  m.add(tube(7.2, 23, 28).rotateZ(Math.PI / 2), { ...STEEL, color: '#666d78', at: [0, ARM.shoulder, 0] });
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; m.add(cyl(1.3, 1.3, 2, 6), { ...STEEL, at: [Math.cos(a) * 14.6, 4.4, Math.sin(a) * 14.6] }); }
  return m.build();
}
function armLink(length, r) {
  const m = new Model();
  m.add(loft([[2, r * 0.9, r * 0.9, 0, 4], [8, r, r * 1.1, 0, 4], [length * 0.6, r * 0.8, r * 0.85, 0, 4], [length - 3, r * 0.62, r * 0.66, 0, 4]], { seg: 20, sub: 3 }), { ...ORANGE, crease: 0.5 });
  m.add(slab(r * 1.1, length * 0.42, 0.8, 0.2), { ...DARK, at: [0, length * 0.42, r * 1.02] });
  m.add(tube(r * 1.05, r * 2.5, 24).rotateZ(Math.PI / 2), { ...IRON, at: [0, length, 0] });
  m.add(tube(r * 0.62, r * 2.8, 20).rotateZ(Math.PI / 2), { ...STEEL, at: [0, length, 0] });
  rod(m, [0, 10, -r * 1.7], [0, length * 0.55, -r * 1.7], r * 0.36, { ...PANEL, kind: 3 }, 14); rod(m, [0, length * 0.55, -r * 1.7], [0, length - 3, -r * 1.2], r * 0.2, STEEL);
  cable(m, [r * 1.1, 6, -2], [r * 0.9, length - 4, -2], 0, 0.8, RUBBER, r);
  return m.build();
}
function armTool() { // origin at the wrist, tip pointing down
  const m = new Model(), L = ARM.tool;
  m.add(ball(4.4, 4), IRON);
  m.add(lathe([[0.01, -2], [4, -2], [4.6, -4], [3.6, -7], [2, -9], [1.3, -L + 1.4], [0.5, -L], [0.01, -L]], 24), { ...STEEL });
  m.add(lathe([[3.9, -7], [4.6, -6.4], [4.6, -5.6], [4.4, -5]], 24), { ...NEON, glow: 1.2 });
  for (const s of [-1, 1]) { rod(m, [s * 5, -2, 0], [s * 3.4, -L + 4, 0], 0.7, PANEL); m.add(box(2, 6, 4), { ...DARK, at: [s * 5, -3, 0] }); }
  return m.build();
}
function crane() { // trolley and its girder; the hook hangs separately
  const m = new Model();
  for (const z of [-9, 9]) m.add(slab(316, 9, 5, 0.8), { ...STRIPE, at: [0, 202, z] });
  for (const x of [-150, 150]) { m.add(slab(18, 14, 34, 1.4), { ...IRON, at: [x, 204, 0] }); for (const z of [-13, 13]) m.add(tube(5, 5, 20).rotateZ(Math.PI / 2), { ...STEEL, at: [x, 210, z] }); }
  return m.build();
}
function hoist() { // origin where the cables leave the trolley
  const m = new Model(), drop = 44;
  m.add(slab(30, 15, 28, 2), { ...ORANGE, at: [0, 6, 0] }); m.add(tube(6.4, 34, 24).rotateZ(Math.PI / 2), { ...STEEL, at: [0, 1, 0] });
  for (const x of [-4, 4]) rod(m, [x, 0, 0], [x * 0.6, -drop, 0], 0.55, STEEL, 6);
  m.add(slab(13, 12, 7, 1.6), { ...STRIPE, at: [0, -drop - 3, 0] }); m.add(ring(5, 1.5, 24, 4.4), { ...STEEL, at: [0, -drop - 14, 0], rot: [0, 0, 2.3] });
  // An engine on its way to be fitted
  for (const x of [-9, 9]) rod(m, [0, -drop - 18, 0], [x, -drop - 29, 0], 0.5, STEEL, 6);
  m.add(lathe([[0.01, 17], [4, 16.4], [6.6, 13], [7.6, 6], [7.4, -6], [8.2, -8], [8.2, -12], [6.4, -17], [5.6, -17], [6, -10], [0.01, -9]], 32), { ...STEEL, color: '#6a707b', crease: 0.7, at: [0, -drop - 37, 0], rot: [0, 0, Math.PI / 2] });
  for (const x of [-8, 2, 9]) m.add(lathe([[7.4, -1], [8.9, -0.7], [8.9, 0.7], [7.4, 1]], 32), { ...DARK, at: [x, -drop - 37, 0], rot: [0, 0, Math.PI / 2] });
  return m.build();
}
function rails() {
  const m = new Model();
  for (const x of [-150, 150]) { m.add(slab(7, 4, BACK - DOOR.z - 24, 0.6), { ...BEAM, at: [x, 215, 46] }); m.add(slab(2.4, 9, BACK - DOOR.z - 24, 0.4), { ...BEAM, at: [x, 220, 46] }); }
  return m.build();
}
function floodlight() {
  const m = new Model();
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; rod(m, [0, 26, 0], [Math.cos(a) * 15, 0.6, Math.sin(a) * 15], 1.1, IRON); m.add(ball(1.7, 2), { ...RUBBER, at: [Math.cos(a) * 15, 1.2, Math.sin(a) * 15] }); }
  rod(m, [0, 18, 0], [0, 58, 0], 1.5, STEEL, 14); m.add(tube(2.4, 5, 14), { ...IRON, at: [0, 30, 0] });
  m.add(box(36, 2, 2), { ...IRON, at: [0, 58, 0] });
  for (const x of [-10, 10]) { // heads look along +z and a little down
    m.add(slab(17, 13, 7, 1.6), { ...STRIPE, kind: 3, at: [x, 65, 0], rot: [0.32, 0, 0] });
    m.add(slab(14, 10, 1.4, 0.4), { color: '#fff2dd', glow: 1.4, kind: 3, at: [x, 63.9, 3.7], rot: [0.32, 0, 0] });
    for (const k of [-3, 0, 3]) m.add(box(15, 0.8, 3.4), { ...DARK, at: [x, 66 + k, -4.4], rot: [0.32, 0, 0] });
  }
  return m.build();
}
function striplight() {
  const m = new Model();
  m.add(slab(16, 5, 62, 1.2), { ...IRON }); m.add(slab(11, 1.6, 56, 0.4), { color: '#ffeccc', glow: 1.15, kind: 3, at: [0, -2.4, 0] });
  for (const z of [-22, 22]) rod(m, [0, 0, z], [0, 24, z], 0.6, STEEL, 6);
  return m.build();
}
function fanHousing() {
  const m = new Model();
  m.add(lathe([[34, -8], [38, -7], [39, 0], [36, 5], [33, 5], [32, -8]], 60).rotateX(Math.PI / 2), { ...BEAM, crease: 0.6 });
  m.add(disc(33, 1, 40), { color: '#07080b', rough: 0.95, kind: 3, at: [0, 0, -7] });
  for (const r of [12, 22, 31]) m.add(ring(r, 0.6, 44), { ...STEEL, at: [0, 0, 5] });
  for (let i = 0; i < 4; i++) m.add(box(64, 1, 1), { ...STEEL, at: [0, 0, 5], rot: [0, 0, i * 0.785] });
  return m.build();
}
function fanBlades() {
  const m = new Model();
  for (let i = 0; i < 5; i++) m.add(slab(11, 24, 1.4, 0.5), { ...STEEL, color: '#767d88', at: [Math.sin(i / 5 * TAU) * -17, Math.cos(i / 5 * TAU) * 17, 0], rot: [0, 0.5, i / 5 * TAU, 'ZYX'] });
  m.add(lathe([[0.01, 4], [4, 3.4], [6, 0], [6, -3], [0.01, -3]], 24).rotateX(Math.PI / 2), IRON);
  return m.build();
}
function beacon() {
  const m = new Model();
  m.add(lathe([[8, 0], [8, 3], [6, 4], [0.01, 4]], 24), IRON);
  m.add(lathe([[5, 4], [5, 9], [3.4, 12], [0.01, 13]], 24), { accent: 1, glow: 0.55, rough: 0.15, kind: 3 });
  for (let i = 0; i < 4; i++) rod(m, [Math.cos(i * 1.571) * 6.4, 3, Math.sin(i * 1.571) * 6.4], [Math.cos(i * 1.571) * 4, 14, Math.sin(i * 1.571) * 4], 0.5, IRON, 6);
  return m.build();
}
function runlight() { return new Model().add(lathe([[4.4, 0], [4, 1.4], [2.6, 1.8]], 20), IRON).add(lathe([[2.8, 1.5], [2.2, 2.4], [0.01, 2.8]], 20), { ...NEON, glow: 1 }).build(); }

// ── Stores ──
function crate() {
  const m = new Model();
  m.add(slab(38, 26, 28, 1.4), { ...PANEL, color: '#58616f', at: [0, 13, 0] });
  for (const x of [-18, 18]) for (const z of [-13, 13]) m.add(slab(5, 27.4, 5, 0.8), { ...IRON, at: [x, 13.6, z] });
  for (const y of [1.6, 25.6]) for (const z of [-13.4, 13.4]) m.add(slab(38, 3.4, 3.4, 0.6), { ...IRON, at: [0, y, z] });
  m.add(slab(17, 7, 1, 0.3), { ...PAINT, at: [-4, 15, 14.4] }); m.add(slab(7, 9, 2, 0.5), { ...STEEL, at: [11, 15, 14.6] }); m.add(box(2, 2, 1), { ...NEON, glow: 1.3, at: [11, 17, 16] });
  for (const x of [-9, 0, 9]) m.add(slab(3, 24, 1.4, 0.3).rotateX(Math.PI / 2), { ...DARK, at: [x, 26.6, 0] });
  return m.build();
}
function drum() {
  const m = new Model();
  m.add(lathe([[0.01, 27], [8.6, 27], [9.6, 28], [10, 27], [10, 19.4], [10.6, 18.6], [10, 17.8], [10, 10], [10.6, 9.2], [10, 8.4], [10, 1], [9.6, 0], [0.01, 0]].reverse(), 28), { accent: 0.9, metal: 0.35, rough: 0.42, kind: 3, crease: 0.6 });
  m.add(cyl(1.7, 1.7, 1.4, 10), { ...STEEL, at: [5, 27.6, 0] });
  return m.build();
}
function rack() { // rockets in a cradle
  const m = new Model(), SHELL = { color: '#b9c0ca', metal: 0.5, rough: 0.36, kind: 3 };
  for (const [x, y] of [[-11, 17], [11, 17], [-11, 40], [11, 40]]) {
    m.add(lathe([[0.01, -21], [5.4, -20], [7.4, -16], [7.4, 16], [6, 26], [3, 35], [0.01, 40]], 28).rotateX(Math.PI / 2), { ...SHELL, at: [x, y, 0] }); // nose toward the viewer
    m.add(lathe([[7.3, 16], [7.7, 16.4], [7.4, 19.4], [6.9, 20]], 28).rotateX(Math.PI / 2), { ...ORANGE, at: [x, y, 0] });
    m.add(lathe([[3.1, 34.6], [3.2, 35], [0.01, 40.6]], 20).rotateX(Math.PI / 2), { ...ORANGE, color: '#c23a22', at: [x, y, 0] });
    for (let i = 0; i < 4; i++) m.add(slab(4.4, 1, 12, 0.3), { ...PANEL, at: [x + Math.cos(i * 1.571 + 0.785) * 8.6, y + Math.sin(i * 1.571 + 0.785) * 8.6, -14], rot: [0, 0, i * 1.571 + 0.785] });
  }
  for (const z of [-16, 14]) { for (const y of [6, 29]) { m.add(slab(50, 4, 5, 0.6), { ...IRON, at: [0, y, z] }); for (const x of [-22, 0, 22]) m.add(slab(5, 11, 5, 0.6), { ...ORANGE, at: [x, y + 6, z] }); } for (const x of [-24, 24]) m.add(slab(4, 56, 5, 0.6), { ...BEAM, at: [x, 28, z] }); }
  for (const x of [-20, 20]) for (const z of [-18, 16]) m.add(tube(4, 4, 18).rotateZ(Math.PI / 2), { ...RUBBER, at: [x, 3.6, z] });
  return m.build();
}
function bench() { // tool cabinet with screens
  const m = new Model();
  m.add(slab(62, 30, 24, 1.4), { ...PANEL, color: '#8a2f22', kind: 3, metal: 0.35, at: [0, 17, 0] });
  for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) { m.add(slab(18, 5.6, 1, 0.3), { color: '#a63a2a', metal: 0.35, rough: 0.35, kind: 3, at: [-20 + i * 20, 7.6 + k * 6.6, 12.4] }); m.add(box(10, 0.8, 1), { ...STEEL, at: [-20 + i * 20, 9 + k * 6.6, 13.4] }); }
  m.add(slab(66, 2.4, 28, 0.6), { ...STEEL, color: '#5d646f', at: [0, 33.4, 0] });
  m.add(slab(24, 16, 2.4, 0.8), { ...DARK, at: [-15, 46, -5], rot: [-0.12, 0.2, 0] }); m.add(slab(21, 13, 0.6, 0.2), { ...NEON, glow: 0.75, at: [-15.3, 46, -3.4], rot: [-0.12, 0.2, 0] });
  for (let i = 0; i < 5; i++) m.add(slab(3 + hash3(i, 4, 1) * 6, 3 + hash3(i, 5, 1) * 5, 5, 0.6), { ...[ORANGE, STEEL, DARK][i % 3], at: [5 + i * 5.6, 37.4, -2 + (i % 2) * 6] });
  return m.build();
}
function spareEngine() { // on a stand, cowling off
  const m = new Model(), e = [0, 0, -Math.PI / 2], at = [0, 36, 0];
  m.add(lathe([[0.01, 34], [9, 34], [15, 30], [17, 24], [15.6, 23], [13, 26], [11, 20], [11, -4], [14, -8], [14.6, -20], [12, -30], [10, -30], [11.6, -20], [0.01, -14]], 44), { ...STEEL, color: '#717782', at, rot: e, crease: 0.7 });
  for (const x of [16, 9, 2]) m.add(lathe([[11, -1], [14, -0.8], [14, 0.8], [11, 1]], 40), { ...DARK, at: [x, 36, 0], rot: e });
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; rod(m, [-8, 36 + Math.cos(a) * 13.4, Math.sin(a) * 13.4], [18, 36 + Math.cos(a + 0.4) * 12.4, Math.sin(a + 0.4) * 12.4], 0.9, i % 3 ? { color: '#a5653a', metal: 1, rough: 0.3, kind: 3 } : ORANGE, 8); }
  m.add(turned([[0.01, -20], [6, -22], [10.6, -27]], 32), { ...NEON, accent: 0, color: '#ff7a2a', glow: 0.5, at, rot: e });
  for (const x of [-16, 16]) { m.add(slab(6, 24, 34, 1), { ...ORANGE, at: [x, 12, 0] }); }
  m.add(slab(58, 5, 38, 1), { ...IRON, at: [0, 3, 0] });
  return m.build();
}

// Models that never move: name, factory, places [x, y, z, options]
const TEAL = rgb('#39d6c4'), BLUE = rgb('#5a9dff'), DRUM_A = rgb('#a8471c'), DRUM_B = rgb('#3d6b74'), DRUM_C = rgb('#b98a1f');
const FIXED = [
  ['deck', deck, [[0, 0, 0]]], ['shell', shell, [[0, 0, 0]]], ['doorframe', doorframe, [[0, 0, 0, { accent: ICE }]]],
  ['frame', frame, [-196, -112, -28, 56, 140, 224].map(z => [0, 0, z])],
  ['plumbing', plumbing, [[0, 0, 0]]], ['catwalk', catwalk, [[0, 0, 0, { accent: AMBER }]]], ['booth', booth, [[0, 0, 0, { accent: TEAL }]]],
  ['rails', rails, [[0, 0, 0]]], ['floodlight', floodlight, [[-158, 0, 34, { ry: 1.95 }], [158, 0, 34, { ry: -1.95 }]]],
  ['striplight', striplight, [-154, 14, 98].flatMap(z => [[-112, 197, z], [112, 197, z], [-244, 197, z], [244, 197, z]])],
  ['fanHousing', fanHousing, [[-284, 152, -252, { scale: 0.92 }], [284, 152, -252, { scale: 0.92 }]]],
  ['crate', crate, [
    [-272, 0, -212, { ry: 0.1, accent: TEAL }], [-272, 28, -212, { ry: 0.24, accent: AMBER }], [-230, 0, -204, { ry: -0.15, accent: AMBER }], [-268, 0, -170, { ry: 0.05, accent: BLUE }], [-272, 56, -210, { ry: 0.02, accent: BLUE, scale: 0.86 }],
    [-250, 0, -118, { ry: 0.5, accent: AMBER }], [252, 0, -216, { ry: -0.12, accent: AMBER }], [252, 28, -216, { ry: -0.3, accent: TEAL }], [214, 0, -210, { ry: 0.2, accent: TEAL, scale: 0.8 }],
    [-272, 0, 82, { ry: 1.45, accent: AMBER }], [-272, 28, 84, { ry: 1.6, accent: TEAL }], [272, 0, 92, { ry: -1.4, accent: BLUE }], [-270, 0, 122, { ry: 1.6, accent: BLUE }],
  ]],
  ['drum', drum, [[290, 0, -184, { accent: DRUM_A }], [268, 0, -176, { accent: DRUM_B }], [244, 0, -180, { accent: DRUM_A }], [256, 0, -158, { accent: DRUM_C }], [280, 0, -160, { accent: DRUM_A }], [-296, 0, -140, { accent: DRUM_B }], [-226, 0, -162, { accent: DRUM_C }], [270, 0, 126, { accent: DRUM_A }], [288, 0, 146, { accent: DRUM_B }]]],
  ['rack', rack, [[258, 0, -110, { ry: 0.12 }]]], ['bench', bench, [[-264, 0, -22, { ry: 1.0, accent: TEAL }]]], ['spareEngine', spareEngine, [[234, 0, -8, { ry: -0.5 }]]],
  ['pad', pad, [[0, 0, 0]]], ['armBase', armBase, [[-114, 0, -62, { accent: AMBER }], [114, 0, -62, { accent: AMBER }]]],
];
// Models that move: name, factory, how many
const MOVING = [
  ['turntable', turntable, 1], ['gear', gear, 1], ['armUpper', () => armLink(ARM.upper, 6), 2], ['armFore', () => armLink(ARM.fore, 4.6), 2], ['armTool', armTool, 2],
  ['crane', crane, 1], ['hoist', hoist, 1], ['fanBlades', fanBlades, 2], ['beacon', beacon, 4], ['runlight', runlight, 28],
];

export class Hangar {
  // ships: [pool] whose geometry is shared, so nothing is built twice
  constructor(parent, renderer, ships) {
    this.group = new THREE.Group();
    this.group.visible = false;
    parent.add(this.group);
    const pmrem = new THREE.PMREMGenerator(renderer), room = _pmremRoom();
    const env = pmrem.fromScene(room, 0.03, 0.1, 200, { size: 128 }).texture;
    pmrem.dispose();
    room.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    const vectors = () => Array.from({ length: LAMPS }, () => new THREE.Vector4(0, 0, 0, 1));
    this.uniforms = {
      uDoor: { value: new THREE.Vector4(DOOR.half, DOOR.top, DOOR.cut, DOOR.z) }, uShip: { value: new THREE.Vector4(0, SHIP_Y, 0, 0) },
      uLamp: { value: vectors() }, uAim: { value: vectors() }, uLampColor: { value: Array.from({ length: LAMPS }, () => new THREE.Color(0)) },
      uSunTo: { value: SUN }, uSunColor: { value: new THREE.Color() }, uSkyHigh: { value: new THREE.Color() }, uSkyLow: { value: new THREE.Color() }, uLand: { value: new THREE.Color() }, uAmbient: { value: new THREE.Color() },
    };
    this.material = createMaterial(this.uniforms, env);
    this.pools = {};
    this.moving = [];
    this.queue = [
      ...FIXED.map(([name, factory, places]) => () => { const pool = this.addPool(name, factory(), places.length); for (const [x, y, z, o] of places) pool.add(x, y, z, o || {}); pool.flush(); }),
      ...MOVING.map(([name, factory, count]) => () => this.moving.push(this.addPool(name, factory(), count))),
      () => ships.forEach((pool, i) => this.moving.push(this.addPool(`ship${i}`, share(pool.mesh.geometry), 1))),
    ];
    this.lamp(0, [-150, 176, 128], [0, 50, 0], 330, '#ffe6c4', 3.3, 0.84);  // key on the ship
    this.lamp(1, [168, 130, 96], [0, 50, 0], 300, '#bfe0ff', 2, 0.84);     // fill
    this.lamp(2, [40, 206, -150], [0, 50, 0], 260, '#ffffff', 1.7, 0.8);       // edge light from behind
    this.lamp(3, [-232, 182, -96], [-262, 0, -124], 190, '#ffb566', 4, 0.6); // stores, left
    this.lamp(4, [232, 182, -96], [262, 0, -124], 190, '#9fd6ff', 3, 0.6); // stores, right
    this.lamp(5, [0, 60, 0], [0, 0, 0], 70, '#ffffff', 0, -1.3);             // welding, then engines
    this.yaw = 0.7;
    this.motes = Array.from({ length: 60 }, (_, i) => [hash3(i, 1, 7), hash3(i, 2, 7), hash3(i, 3, 7), 0.5 + hash3(i, 4, 7)]);
  }

  addPool(name, geometry, count) { return this.pools[name] = new Pool(this.group, geometry, this.material, count); }
  get ready() { return this.queue.length === 0; }
  buildNext() { if (this.queue.length) this.queue.shift()(); }
  finish() { while (this.queue.length) this.buildNext(); }

  lamp(i, at, target, range, color, power, spread) {
    const u = this.uniforms, dir = v3(target).sub(v3(at)).normalize();
    u.uLamp.value[i].set(...at, range);
    u.uAim.value[i].set(dir.x, dir.y, dir.z, spread);
    u.uLampColor.value[i].set(color).multiplyScalar(power);
  }

  // Can anything at this point be seen through the door by a camera inside?
  static inDoorway(x, z, margin, camera) {
    if (z > DOOR.z - 120) return false;
    const k = (camera.z - z) / (camera.z - DOOR.z);
    return Math.abs(x - camera.x) < (DOOR.half + 40) * Math.max(1, k) + margin;
  }

  // Where the camera stands: { x, y, z, yaw, pitch, roll, zoom }
  pose(t, launch) {
    const go = Math.pow(launch, 2.3);
    return {
      x: Math.sin(t * 0.17) * 7 * (1 - go), y: 106 + Math.sin(t * 0.23) * 3 - go * 22, z: 322 - go * 330,
      yaw: Math.sin(t * 0.17) * 0.02 * (1 - go), pitch: -0.318 + 0.22 * smooth(0.1, 0.8, launch), roll: 0, zoom: 1 + go * 0.35,
    };
  }

  // view: ship, shipSwap, launch. color: the ship's own. engines: [x, z, size]
  draw(fx, t, dt, palette, view, color, engines) {
    const { uniforms: u, pools } = this, launch = clamp(view.launch || 0, 0, 1);
    this.daylight(palette);
    // ── Ship ── turns on the pad, then swings to the door, lifts and goes
    if (launch === 0) this.yaw = (this.yaw + dt * 0.32) % TAU;
    const home = this.yaw > Math.PI ? TAU : 0, swing = smooth(0, 0.42, launch);
    const yaw = launch > 0 ? this.yaw + (home - this.yaw) * swing : this.yaw;
    const run = Math.max(0, (launch - 0.24) / 0.76), z = -run * run * 800, lift = smooth(0, 0.4, launch) * 30 + run * run * 26;
    const y = SHIP_Y + lift + (launch > 0 ? 0 : Math.sin(t * 1.4) * 0.25), pop = 1 + Math.max(0, 1 - view.shipSwap * 5) * 0.12;
    u.uShip.value.set(0, y, z, yaw);
    const tilt = -0.1 * smooth(0.2, 0.5, launch) * (1 - run);
    pools[`ship${view.ship}`].add(0, y, z, { ry: yaw, rx: -tilt, scale: SHIP_SCALE * pop, accent: color, flash: Math.max(0, 1 - view.shipSwap * 6) * 0.8 });
    const fold = smooth(0.12, 0.4, launch);
    if (fold < 0.98) pools.gear.add(0, y, z, { ry: yaw, sy: 1 - fold });
    pools.turntable.add(0, 0, 0, { ry: this.yaw, accent: color });

    this.drawArms(fx, t, launch, yaw);
    this.drawMachines(fx, t, launch, color);

    // ── Engines ──
    const burn = smooth(0.05, 0.3, launch), [ex, ez, es] = engines, c = Math.cos(yaw), s = Math.sin(yaw);
    if (burn > 0) {
      const len = (24 + 120 * run) * es * (0.9 + Math.random() * 0.2);
      for (const side of [-1, 1]) {
        const lx = ex * side * SHIP_SCALE, at = (lz) => ({ x: lx * c + lz * s, y, z: z - lx * s + lz * c });
        fx.segment(FX.FLAME, at(ez * SHIP_SCALE + len), at(ez * SHIP_SCALE - 4), 22 * es * burn, FLAME, 1.5 * burn, side * 3);
        const q = at(ez * SHIP_SCALE + 3); fx.glow(q.x, q.y, q.z, (40 + 60 * run) * es, FLAME, burn);
      }
      this.spot(0, y - 6, z + 58, FLAME, 26 * burn, 110);
      for (let i = 0; i < 14; i++) { // steam thrown off the pad
        const a = i / 14 * TAU + 0.3, k = clamp(launch * 1.7 - hash3(i, 1, 1) * 0.2, 0, 1), r = 50 + k * 120;
        fx.add(FX.SMOKE, Math.cos(a) * r, 12 + k * 22, Math.sin(a) * r, 40 + k * 90, 30 + k * 70, SMOKE, 0.5 * burn, k, 0, i * 0.37);
      }
    }
    this.drawAir(fx, t, palette, launch);
    for (const pool of this.moving) pool.flush();
  }

  spot(x, y, z, color, power, range) {
    const u = this.uniforms;
    u.uLamp.value[5].set(x, y, z, range);
    u.uLampColor.value[5].copy(color).multiplyScalar(power);
  }

  // What comes in through the door
  daylight(palette) {
    const u = this.uniforms;
    u.uSunColor.value.copy(palette.light).multiplyScalar(6);
    u.uSkyLow.value.copy(palette.skyLow).lerp(palette.sun, 0.18).multiplyScalar(1.15);
    u.uSkyHigh.value.copy(palette.skyTop).lerp(palette.skyLow, 0.4);
    u.uLand.value.copy(palette.mid).multiply(palette.light).multiplyScalar(0.75);
    u.uAmbient.value.copy(palette.skyLow).multiplyScalar(0.11).add(AMBIENT);
  }

  // Two arms work over the ship and swing clear when it leaves
  drawArms(fx, t, launch, yaw) {
    const { pools } = this, away = smooth(0, 0.22, launch);
    this.spot(0, 0, 0, WHITE, 0, 1);
    for (const side of [-1, 1]) {
      const bx = side * 114, bz = -62;
      const beat = t * 0.31 + (side > 0 ? 2.1 : 0), hold = Math.sin(beat) + Math.sin(beat * 2.3) * 0.4;
      let tx = side * (48 + hold * 9), ty = 111 + Math.sin(beat * 1.7) * 4, tz = -6 + Math.cos(beat * 0.8) * 20;
      tx += (side * 172 - tx) * away; ty += (112 - ty) * away; tz += (-84 - tz) * away;
      const dx = tx - bx, dz = tz - bz, r = Math.hypot(dx, dz), h = ty - ARM.shoulder, d = Math.min(Math.hypot(r, h), ARM.upper + ARM.fore - 1), ry = Math.atan2(dx, dz);
      const bend = Math.acos(clamp((ARM.upper ** 2 + d * d - ARM.fore ** 2) / (2 * ARM.upper * d), -1, 1)), a = Math.atan2(r, h) - bend;
      const er = Math.sin(a) * ARM.upper, eh = Math.cos(a) * ARM.upper, b = Math.atan2(r - er, h - eh);
      const ex = bx + Math.sin(ry) * er, ez = bz + Math.cos(ry) * er, ey = ARM.shoulder + eh;
      pools.armUpper.add(bx, ARM.shoulder, bz, { ry, rx: a });
      pools.armFore.add(ex, ey, ez, { ry, rx: b });
      pools.armTool.add(tx, ty, tz, { ry, accent: side < 0 ? ICE : AMBER });
      const tip = ty - ARM.tool;
      if (side < 0) { // the left one welds now and then
        const turn = (t + 1.2) % 6.5, on = turn < 2 && launch === 0;
        if (on) {
          const flick = 0.45 + 0.55 * Math.abs(Math.sin(t * 61) * Math.sin(t * 37));
          this.spot(tx, tip - 3, tz + 4, WELD, 16 * flick, 38);
          fx.glow(tx, tip - 1, tz + 3, 30 + 34 * flick, WELD, 0.9 * flick); fx.glow(tx, tip - 1, tz + 3, 9, WHITE, 2);
        }
        for (let i = 0; i < 18; i++) { // sparks fall and bounce outward
          const seed = hash3(i, 5, 5), k = (t * 1.25 + seed) % 1, born = turn - k / 1.25;
          if (born < 0 || born > 2 || launch > 0) continue;
          const spin = hash3(i, Math.floor(t * 1.25 + seed), 9) * TAU, v = 16 + hash3(i, 6, Math.floor(t * 1.25 + seed)) * 34;
          const at = (q) => { _p[q < k ? 0 : 1].x = tx + Math.cos(spin) * v * q; _p[q < k ? 0 : 1].y = tip + 20 * q - 78 * q * q; _p[q < k ? 0 : 1].z = tz + 3 + Math.sin(spin) * v * q; };
          at(Math.max(0, k - 0.05)); at(k);
          fx.beam(_p[0], _p[1], 1.5, k < 0.4 ? WARM : AMBER, 1.7 * (1 - k));
        }
        if (turn < 3.4 && launch === 0) for (let i = 0; i < 3; i++) { const k = (t * 0.45 + i / 3) % 1; fx.add(FX.SMOKE, tx + k * 6, tip + 4 + k * 40, tz, 8 + k * 26, 8 + k * 26, SMOKE, 0.22, k, 0, i * 0.4); }
      } else fx.glow(tx, tip, tz, 12, AMBER, 0.5);
    }
  }

  drawMachines(fx, t, launch, color) {
    const { pools } = this;
    // Crane rolls slowly along its rails, load swinging
    const cz = -146 + Math.sin(t * 0.09) * 26, cx = 104 + Math.sin(t * 0.13) * 26;
    pools.crane.add(0, 0, cz, {});
    pools.hoist.add(cx, 196, cz, { rz: Math.sin(t * 0.9) * 0.025, rx: Math.cos(t * 0.7) * 0.02 });
    for (const x of [-284, 284]) pools.fanBlades.add(x, 152, -255, { rz: t * 1.1 * Math.sign(x), scale: 0.92 });
    // Beacons on the door posts sweep once a second when a launch is on, slowly otherwise
    const sweep = Math.pow(Math.max(0, Math.sin(t * (launch > 0 ? 14 : 2.6))), 3), warn = launch > 0 ? RED : AMBER;
    for (const x of [-250, 250]) {
      pools.beacon.add(x, 158, -238, { accent: warn, flash: 0, tint: warn, tintAmount: sweep * 1.6 });
      fx.glow(x, 167, -232, 46 + 60 * sweep, warn, 0.15 + 0.6 * sweep);
    }
    // Lights run along the lane and out of the door
    for (let i = 0; i < 14; i++) {
      const z = -108 - i * 19.4, wave = Math.pow(0.5 + 0.5 * Math.cos(((i / 14 - t * (launch > 0 ? 3 : 0.55)) % 1) * TAU), 5), power = 0.25 + wave + launch;
      for (const x of [-56, 56]) {
        pools.runlight.add(x, 0.3, z, { accent: color, tint: color, tintAmount: wave * 0.8 });
        fx.glow(x, 3.4, z, 9 + 15 * wave, color, 0.5 * power);
      }
    }
    for (const side of [-1, 1]) for (const off of [-1, 1]) { // glare of the floodlights
      const cos = Math.cos(1.95 * -side), sin = Math.sin(1.95 * -side), lx = off * 10, lz = 5;
      fx.glow(side * 158 + lx * cos + lz * sin, 63.5, 34 - lx * sin + lz * cos, 30, WARM, 0.3);
    }
  }

  // Shafts of daylight and the dust in them
  drawAir(fx, t, palette, launch) {
    for (let i = 0; i < 6; i++) {
      const x = -190 + i * 66, len = 215, sway = 0.75 + 0.25 * Math.sin(t * 0.4 + i * 1.9);
      _p[0].x = x; _p[0].y = 168 - Math.abs(i - 2.5) * 5; _p[0].z = DOOR.z + 2;
      _p[1].x = x - SUN.x * len; _p[1].y = _p[0].y - SUN.y * len; _p[1].z = _p[0].z - SUN.z * len;
      fx.beam(_p[0], _p[1], 74, palette.sun, 0.045 * sway);
    }
    fx.glow(0, 96, DOOR.z + 6, 560, palette.skyLow, 0.035);
    for (const [a, b, c, size] of this.motes) {
      const y = 10 + ((b + t * 0.012 * size) % 1) * 165, z = -240 + ((c + t * 0.02) % 1) * 420, x = (a - 0.5) * 430 + Math.sin(t * 0.3 + a * 40) * 12;
      fx.glow(x, y, z + launch * 120, 1.5 + size * 1.6, palette.sun, (z < -40 ? 0.55 : 0.28) * (0.6 + 0.4 * Math.sin(t * 0.8 + c * 50)));
    }
  }
}

// The same vertices with their own per-instance colors
function share(geometry) {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color', 'aMask', 'aSurface']) g.setAttribute(name, geometry.attributes[name]);
  return g.setIndex(geometry.index);
}
const _p = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }], WELD = rgb('#9fc8ff'), AMBIENT = new THREE.Color('#1c212b').multiplyScalar(4.2);
