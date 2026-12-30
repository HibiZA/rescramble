// ═══════════════════════════════════════════════════════
// WORLD OBJECTS - scenery that drifts through the canyon.
// Purely visual, always outside the flight corridor.
// ═══════════════════════════════════════════════════════

import { WORLD_W, WORLD_ALT, BACK_Y } from './constants.js';

const range = (a, b) => a + Math.random() * (b - a);
const MAX_OBJECTS = 9;

export function createWorldObjects() {
  return { objects: [], spawnTimer: 0 };
}

export function updateWorldObjects(state, difficulty) {
  if (--state.spawnTimer <= 0) {
    state.spawnTimer = range(70, 170);
    const kinds = ['asteroid', 'asteroid', difficulty >= 4 ? 'satellite' : 'asteroid', difficulty >= 8 ? 'wreckage' : 'asteroid'];
    if (state.objects.length < MAX_OBJECTS) {
      const high = Math.random() < 0.6;
      state.objects.push({
        type: kinds[Math.random() * kinds.length | 0], y: -900,
        x: high ? range(-150, WORLD_W + 150) : (Math.random() < 0.5 ? range(-170, -70) : range(WORLD_W + 70, WORLD_W + 170)),
        alt: high ? range(WORLD_ALT + 90, WORLD_ALT + 240) : range(20, WORLD_ALT),
        speed: range(3, 5), scale: range(0.8, 2.2),
        rx: Math.random() * 6, ry: Math.random() * 6, vrx: range(-0.012, 0.012), vry: range(-0.012, 0.012),
      });
    }
  }
  for (const o of state.objects) { o.y += o.speed; o.rx += o.vrx; o.ry += o.vry; }
  state.objects = state.objects.filter(o => o.y < BACK_Y);
}
