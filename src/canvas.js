// ── HUD canvas ──
// Transparent 2D layer on top of the 3D scene. Holds all text and menus and
// receives pointer input. Game coordinates are a fixed 480x640 box, centered.

import { HUD_W, HUD_H } from './constants.js';

export const canvas = document.getElementById('c');
export const ctx = canvas.getContext('2d');

let _scale = 1, _offsetX = 0, _offsetY = 0;

export function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const winW = window.innerWidth, winH = window.innerHeight;
  _scale = Math.min(winW / HUD_W, winH / HUD_H);
  _offsetX = (winW - HUD_W * _scale) / 2;
  _offsetY = (winH - HUD_H * _scale) / 2;
  canvas.width = winW * dpr;
  canvas.height = winH * dpr;
  ctx.setTransform(dpr * _scale, 0, 0, dpr * _scale, _offsetX * dpr, _offsetY * dpr);
}
resize();
window.addEventListener('resize', resize);

export function width() { return HUD_W; }
export function height() { return HUD_H; }

// Visible area in game coordinates (wider than 0-480 on landscape screens)
export function viewBounds() {
  const mx = _offsetX / _scale, my = _offsetY / _scale;
  return { left: -mx, right: HUD_W + mx, top: -my, bottom: HUD_H + my };
}

// Convert screen coordinates to game coordinates
export function screenToGame(screenX, screenY) {
  return { x: (screenX - _offsetX) / _scale, y: (screenY - _offsetY) / _scale };
}
