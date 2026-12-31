// ── Settings ── how this device plays: kept in this browser, not in the online save, because a
// phone and a desktop want different things

const KEY = 'rescramble-settings';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; // asked for in the system settings

export const DEFAULTS = {
  sound: true, music: 100, effects: 100,             // volumes in percent
  graphics: 'auto', fps: false, view: 'chase',       // auto | high | low, chase | cockpit
  steering: 100, invert: false, leftHanded: false, autoFire: false, // steering in percent
  shake: calm ? 30 : 100, softFlashes: calm,
};
const RANGES = { music: [0, 100], effects: [0, 100], steering: [50, 200], shake: [0, 100] };
const CHOICES = { graphics: ['auto', 'high', 'low'], view: ['chase', 'cockpit'] };

function valid(key, value) {
  if (RANGES[key]) return Number.isFinite(value) && value >= RANGES[key][0] && value <= RANGES[key][1];
  if (CHOICES[key]) return CHOICES[key].includes(value);
  return typeof value === 'boolean';
}

export const settings = { ...DEFAULTS };
try {
  const stored = JSON.parse(localStorage.getItem(KEY)) || {};
  for (const key in DEFAULTS) if (valid(key, stored[key])) settings[key] = stored[key];
} catch (e) { /* none, damaged, or storage unavailable */ }

const listeners = [];
// fn(key) runs for every change, and once right away for each setting
export function onSetting(fn) { listeners.push(fn); for (const key in DEFAULTS) fn(key); }

export function change(key, value) {
  if (!valid(key, value) || settings[key] === value) return;
  settings[key] = value;
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* storage unavailable */ }
  for (const fn of listeners) fn(key);
}
export function resetSettings() { for (const key in DEFAULTS) change(key, DEFAULTS[key]); }
