// ── HUD canvas ──
// Transparent 2D layer on top of the 3D scene. Holds all text and menus and
// receives pointer input. Game coordinates are a fixed 480x640 box, centered.
//
// A phone held sideways is too low for that: everything would shrink to half its size. There the
// box is 360 high, and the screens spread out to the sides, over at least 725 (x from -122 to 602).
// Its middle stays at x = 240, so whatever is centered works in both.

import { HUD_W, HUD_H } from './constants.js';

export const canvas = document.getElementById('c');
export const ctx = canvas.getContext('2d');

let _scale = 1, _offsetX = 0, _offsetY = 0;
export let flat = false;  // the low, wide layout
export let H = HUD_H;     // height of the box right now

export function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const winW = window.innerWidth, winH = window.innerHeight;
  flat = winH < 500 && winW > winH * 1.3;
  H = flat ? 360 : HUD_H;
  _scale = Math.min(winW / (flat ? 725 : HUD_W), winH / H);
  _offsetX = (winW - HUD_W * _scale) / 2;
  _offsetY = (winH - H * _scale) / 2;
  canvas.width = winW * dpr;
  canvas.height = winH * dpr;
  ctx.setTransform(dpr * _scale, 0, 0, dpr * _scale, _offsetX * dpr, _offsetY * dpr);
}
resize();
window.addEventListener('resize', resize);

export function width() { return HUD_W; }
// Two versions of a set of named rectangles: the one for the layout of the moment
export function byLayout(tall, wide) {
  const out = {};
  for (const key in tall) Object.defineProperty(out, key, { get: () => (flat ? wide : tall)[key], enumerable: true });
  return out;
}

// Visible area in game coordinates (wider than 0-480 on landscape screens)
export function viewBounds() {
  const mx = _offsetX / _scale, my = _offsetY / _scale;
  return { left: -mx, right: HUD_W + mx, top: -my, bottom: H + my };
}

// Convert screen coordinates to game coordinates
export function screenToGame(screenX, screenY) {
  return { x: (screenX - _offsetX) / _scale, y: (screenY - _offsetY) / _scale };
}
