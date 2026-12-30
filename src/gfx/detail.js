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
  const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

let texture = null;
export const detailTexture = () => texture || (texture = build());
