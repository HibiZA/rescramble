// ── Surface detail ── one tiling texture, made in code, that gives rock, ground,
// clouds and fire their fine structure.
// r, g: slope of the height map   b: height   a: cracks (1 = in a crack)

import * as THREE from 'three';

const SIZE = 512;

function build() {
  let seed = 90210;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const height = new Float32Array(SIZE * SIZE);
  // Tiling value noise, eight octaves, alternating plain and ridged
  for (let cells = 4, amp = 0.5, octave = 0; cells <= 256; cells *= 2, amp *= 0.55, octave++) {
    const grid = Float32Array.from({ length: cells * cells }, rnd), step = SIZE / cells;
    for (let y = 0; y < SIZE; y++) {
      const gy = y / step, iy = gy | 0; let fy = gy - iy; fy = fy * fy * (3 - 2 * fy);
      const r0 = iy * cells, r1 = ((iy + 1) % cells) * cells;
      for (let x = 0; x < SIZE; x++) {
        const gx = x / step, ix = gx | 0, jx = (ix + 1) % cells; let fx = gx - ix; fx = fx * fx * (3 - 2 * fx);
        const a = grid[r0 + ix] + (grid[r0 + jx] - grid[r0 + ix]) * fx, b = grid[r1 + ix] + (grid[r1 + jx] - grid[r1 + ix]) * fx;
        const v = a + (b - a) * fy;
        height[y * SIZE + x] += amp * (octave % 2 ? 1 - Math.abs(v * 2 - 1) : v);
      }
    }
  }
  let lo = Infinity, hi = -Infinity;
  for (const v of height) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < height.length; i++) height[i] = (height[i] - lo) / (hi - lo);

  // Cracks: borders between scattered cells
  const C = 9, px = Array.from({ length: C * C }, rnd), py = Array.from({ length: C * C }, rnd);
  const data = new Uint8Array(SIZE * SIZE * 4), at = (x, y) => height[((y + SIZE) % SIZE) * SIZE + (x + SIZE) % SIZE];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const h = at(x, y), wobble = (h - 0.5) * 0.9;
      const cx = x / SIZE * C + wobble, cy = y / SIZE * C + wobble, ix = Math.floor(cx), iy = Math.floor(cy);
      let d1 = 9, d2 = 9;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const k = ((iy + j + C * 2) % C) * C + (ix + i + C * 2) % C;
        const dx = ix + i + px[k] - cx, dy = iy + j + py[k] - cy, d = Math.sqrt(dx * dx + dy * dy);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
      const crack = Math.max(0, 1 - (d2 - d1) / 0.11), o = (y * SIZE + x) * 4;
      const sx = (at(x + 1, y) - at(x - 1, y)) * 9 , sy = (at(x, y + 1) - at(x, y - 1)) * 9;
      data[o] = Math.max(0, Math.min(255, 127.5 + sx * 127.5));
      data[o + 1] = Math.max(0, Math.min(255, 127.5 + sy * 127.5));
      data[o + 2] = h * 255;
      data[o + 3] = crack * 255;
    }
  }
  return finish(data);
}

function finish(data) {
  const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// Loose ground: stones of three sizes bedded in grit
// r, g: slope   b: tone, different for every stone   a: stone (1) or grit (0)
function buildGround() {
  let seed = 4711;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const height = new Float32Array(SIZE * SIZE), tone = new Float32Array(SIZE * SIZE), stone = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < height.length; i++) { height[i] = rnd() * 0.05; tone[i] = 0.42 + rnd() * 0.16; }
  for (const [cells, share, tall] of [[52, 0.6, 0.16], [24, 0.42, 0.34], [9, 0.3, 0.8]]) {
    const px = SIZE / cells;
    for (let cy = 0; cy < cells; cy++) for (let cx = 0; cx < cells; cx++) {
      if (rnd() > share) { rnd(); continue; }
      // A lumpy, slightly flattened stone somewhere in its cell
      const x0 = (cx + 0.2 + rnd() * 0.6) * px, y0 = (cy + 0.2 + rnd() * 0.6) * px, r = px * (0.24 + rnd() * 0.24), turn = rnd() * 3.14, long = 0.65 + rnd() * 0.35, shade = 0.2 + rnd() * 0.8, p1 = rnd() * 6.3, p2 = rnd() * 6.3;
      const c = Math.cos(turn), s = Math.sin(turn), R = Math.ceil(r * 1.4);
      for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
        const u = (x * c + y * s) / r, v = (y * c - x * s) / (r * long), a = Math.atan2(v, u);
        const d = Math.hypot(u, v) * (1 + 0.11 * Math.sin(a * 3 + p1) + 0.07 * Math.sin(a * 5 + p2));
        if (d >= 1) continue;
        const o = ((Math.floor(y0 + y) + SIZE) % SIZE) * SIZE + (Math.floor(x0 + x) + SIZE) % SIZE, h = tall * Math.pow(1 - d * d, 0.42);
        if (h > height[o]) { height[o] = h + (rnd() - 0.5) * 0.025; tone[o] = shade + (rnd() - 0.5) * 0.12; stone[o] = Math.min(1, (1 - d) * 7); }
      }
    }
  }
  const data = new Uint8Array(SIZE * SIZE * 4), at = (x, y) => height[((y + SIZE) % SIZE) * SIZE + (x + SIZE) % SIZE], byte = (v) => Math.max(0, Math.min(255, v));
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const o = y * SIZE + x;
    data[o * 4] = byte(127.5 + (at(x + 1, y) - at(x - 1, y)) * 420);
    data[o * 4 + 1] = byte(127.5 + (at(x, y + 1) - at(x, y - 1)) * 420);
    data[o * 4 + 2] = byte(tone[o] * 255);
    data[o * 4 + 3] = byte(stone[o] * 255);
  }
  return finish(data);
}

let texture = null;
export const detailTexture = () => texture || (texture = build());

let ground = null;
export const groundTexture = () => ground || (ground = buildGround());
