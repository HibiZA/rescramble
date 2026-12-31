// ── Browser storage ──
// Everything that belongs to a pilot is kept under a key of its own per account, so signing in
// or out never mixes two people's progress. Without an account the keys are the plain names.

const ACCOUNT = 'rescramble-account';
const listeners = [];

export function readRaw(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
export function writeRaw(key, value) {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); return true; } catch (e) { return false; } // full, or not allowed
}
export function readJson(key) { try { return JSON.parse(readRaw(key)); } catch (e) { return null; } }

// { id, email } or null. Read fresh every time: another tab may have signed in or out.
export function account() {
  const a = readJson(ACCOUNT);
  return a && typeof a.id === 'string' && a.id && typeof a.email === 'string' ? a : null;
}
export const setAccount = (a) => writeRaw(ACCOUNT, a ? JSON.stringify({ id: a.id, email: a.email }) : null);

export function keyFor(name, who = account()) { return who ? `${name}:${who.id}` : name; }

// The part of the storage that follows an account around
export const get = (name) => readRaw(keyFor(name));
export function set(name, value, who = account()) {
  const done = writeRaw(keyFor(name, who), value);
  for (const fn of listeners) fn(name);
  return done;
}
export const onWrite = (fn) => listeners.push(fn);
