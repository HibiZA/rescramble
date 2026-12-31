import { canvas, screenToGame } from './canvas.js';
import { settings } from './settings.js';

// ── Keyboard ──
export const keys = {};
const GAME_KEYS = new Set([
  'KeyA','KeyD','KeyW','KeyS','Space','Enter','Escape','KeyH','KeyB','KeyM','KeyR','KeyV','KeyQ','KeyE',
  'ArrowLeft','ArrowRight','ArrowUp','ArrowDown',
  'KeyL','KeyO','KeyT','KeyP','KeyF','KeyC','KeyX','KeyN',
  'Digit1','Digit2','Digit3','Digit4','Numpad1','Numpad2','Numpad3','Numpad4',
]);
const fresh = new Set();  // keys pressed since the last frame
export const taps = [];   // clicks and taps since the last frame, in game coordinates

// Presses wait here until the next tick uses them, so a quick tap is never lost.
// roll: -1 left, 1 right, 2 the way the ship is moving, 0 none. roll2 is player two.
export const queued = { ability: false, roll: 0, roll2: 0 };
const ROLL_KEYS = { KeyQ: -1, KeyE: 1, ShiftLeft: 2 };
export function clearQueued() { queued.ability = false; queued.roll = queued.roll2 = 0; }

window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; // browser shortcuts are not for us
  if (!e.repeat) { fresh.add(e.code); if (e.code === 'KeyB') queued.ability = true; if (ROLL_KEYS[e.code]) queued.roll = ROLL_KEYS[e.code]; if (e.code === 'ShiftRight') queued.roll2 = 2; }
  keys[e.code] = true;
  if (GAME_KEYS.has(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
// Keys released while the window is in the background never send keyup
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

// True once per physical press, even if it was shorter than a frame
export function pressed(...codes) { return codes.some(c => fresh.has(c)); }
export function endInputFrame() { fresh.clear(); taps.length = 0; }

canvas.setAttribute('tabindex', '0');
canvas.focus();
canvas.addEventListener('click', (e) => {
  canvas.focus();
  taps.push(screenToGame(e.clientX, e.clientY));
});

// ── Mouse ── fly toward the cursor, left button fires, right button is the ability
export const mouse = { active: false, x: 0, y: 0, fire: false };
export const pointer = { x: 0, y: 0, moved: false }; // cursor in HUD coordinates, for menus
window.addEventListener('mousemove', (e) => {
  Object.assign(pointer, screenToGame(e.clientX, e.clientY), { moved: true });
  if (Math.abs(e.movementX) + Math.abs(e.movementY) > 1) mouse.active = true;
  const half = Math.min(window.innerWidth, window.innerHeight) / 2;
  mouse.x = (e.clientX - window.innerWidth / 2) / half;
  mouse.y = (window.innerHeight / 2 - e.clientY) / half;
});
canvas.addEventListener('mousedown', (e) => { if (e.button === 0) mouse.fire = true; if (e.button === 2) queued.ability = true; if (e.button === 1) { queued.roll = 2; e.preventDefault(); } });
window.addEventListener('mouseup', (e) => { if (e.button === 0) mouse.fire = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('mouseleave', () => { mouse.active = false; });
// Steering with the keyboard takes over until the mouse moves again
window.addEventListener('keydown', (e) => { if (/^(Key[WASD]|Arrow)/.test(e.code)) mouse.active = false; });

// ── Touch ──
// Left thumb steers from wherever it lands, right side fires, the button above it is the ability
export const touch = { steering: false, x: 0, y: 0, fire: false, ability: false, roll: false, used: matchMedia('(hover: none) and (pointer: coarse)').matches, origin: null };
let stickId = null;

function updateTouch(tl) {
  const { ability: abilityHeld, roll: rollHeld } = touch;
  touch.fire = touch.ability = touch.roll = false;
  const dw = window.innerWidth, dh = window.innerHeight, reach = Math.min(dw, dh) * 0.13 / (settings.steering / 100);
  const side = (t) => settings.leftHanded ? dw - t.clientX : t.clientX; // steering is on the low side
  let stick = null;
  for (const t of tl) {
    if (t.identifier === stickId) { stick = t; continue; }
    if (stickId === null && side(t) < dw * 0.5) { stickId = t.identifier; touch.origin = { x: t.clientX, y: t.clientY }; stick = t; continue; }
    if (side(t) < dw * 0.5) continue;
    if (t.clientY > dh * 0.42 && t.clientY < dh * 0.6 && side(t) > dw * 0.68) touch.ability = true;
    else if (t.clientY > dh * 0.24 && t.clientY <= dh * 0.42 && side(t) > dw * 0.68) touch.roll = true;
    else touch.fire = true;
  }
  if (touch.ability && !abilityHeld) queued.ability = true;
  if (touch.roll && !rollHeld) queued.roll = 2;
  touch.steering = !!stick;
  if (!stick) { stickId = null; touch.origin = null; touch.x = touch.y = 0; return; }
  const dx = (stick.clientX - touch.origin.x) / reach, dy = (touch.origin.y - stick.clientY) / reach;
  const len = Math.max(1, Math.hypot(dx, dy));
  touch.x = dx / len; touch.y = dy / len;
}

canvas.addEventListener('touchstart', e => {
  e.preventDefault();
  touch.used = true;
  for (const t of e.changedTouches) taps.push(screenToGame(t.clientX, t.clientY));
  updateTouch(e.touches);
}, { passive: false });
canvas.addEventListener('touchmove', e => { e.preventDefault(); updateTouch(e.touches); }, { passive: false });
for (const type of ['touchend', 'touchcancel']) {
  canvas.addEventListener(type, e => { e.preventDefault(); updateTouch(e.touches); }, { passive: false });
}
