// ═══════════════════════════════════════════════════════
// CLOUD - signing in, and keeping the browser and the server in step
// The game only ever reads and writes the browser's storage, so it
// works the same without an account and without a connection. This
// file notices changes, sends them, and brings in what other
// devices did.
// ═══════════════════════════════════════════════════════

import { account, setAccount, keyFor, readJson, readRaw, writeRaw, onWrite } from './storage.js';
import { loadProgress, importProgress, PROGRESS } from './progress.js';
import { RUN_KEY } from './savedrun.js';
import { SKILL_BY_ID } from './skills.js';
import { EMPTY, mergeSave, runTaken, tidy, equal } from './merge.js';

const SYNC = 'rescramble-sync'; // { device, base, rev, pending: { id, data } }
const costOf = (id) => (SKILL_BY_ID[id] ? SKILL_BY_ID[id].cost : 0);

// guest, saving, saved, offline, or expired: the sign-in ran out, progress is kept here until the next one
let status = account() ? 'saving' : 'guest';
let onChange = () => {};     // called when something arrived from the server, or the status changed
export const cloudStatus = () => status;
export function watchCloud(fn) { onChange = fn; }
// Did another device do something with the run this one was holding? Asking resets the answer.
let taken = false;
export function wasRunTaken() { const was = taken; taken = false; return was; }
function setStatus(next) { if (next !== status) { status = next; onChange(false); } }

// ── Talking to the server ──
async function call(method, path, body, { keepalive = false, wait = 12000 } = {}) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), wait);
  try {
    const res = await fetch(`/api${path}`, {
      method, keepalive, signal: stop.signal, credentials: 'same-origin', cache: 'no-store',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    // Half an answer is no answer: only an error page may be something other than JSON
    const answer = res.ok || res.status === 409 ? await res.json() : await res.json().catch(() => ({}));
    return { status: res.status, ok: res.ok, body: answer };
  } catch (e) {
    return { status: 0, ok: false, body: { error: 'offline', message: 'The server could not be reached.' } };
  } finally { clearTimeout(timer); }
}

// ── The local copy ──
const EMPTY_SAVE = { progress: EMPTY, run: null };
const readSave = (who) => tidy({ progress: loadProgress(who), run: readJson(keyFor(RUN_KEY, who)) });
const readSync = (who) => readJson(keyFor(SYNC, who)) || { device: newId(), base: tidy(EMPTY_SAVE), rev: 0, pending: null };
const writeSync = (state, who) => writeRaw(keyFor(SYNC, who), JSON.stringify(state));
// Progress and what we know about the server belong together: both are written, or neither.
function writeAll(who, save, state) {
  const names = [PROGRESS, RUN_KEY, SYNC].map(name => keyFor(name, who)), before = names.map(readRaw);
  const done = importProgress(save.progress, who)
    && writeRaw(names[1], save.run ? JSON.stringify(save.run) : null)
    && (!state || writeSync(state, who));
  if (!done) names.forEach((name, i) => writeRaw(name, before[i])); // it was there before, so it fits
  return done;
}
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');

export const hasGuestProgress = () => readRaw(PROGRESS) !== null && !equal({ progress: loadProgress(null), run: readJson(RUN_KEY) }, EMPTY_SAVE);

// ── Sync ──
// One at a time in this tab. Two tabs may overlap: the server's version count sorts that out.
let running = null, again = false, timer = 0, retryIn = 0;

export function syncNow(options) {
  if (!account()) return Promise.resolve(false);
  if (running) { again = true; return running; }
  clearTimeout(timer);
  // When the page is closing there is no time to wait for a turn
  const turn = navigator.locks && !(options && options.keepalive) ? (fn) => navigator.locks.request('rescramble-sync', fn) : (fn) => fn();
  running = turn(() => sync(options)).catch(() => false).then((done) => {
    running = null;
    if (again) { again = false; return syncNow(); }
    return done;
  });
  return running;
}

function tryLater() {
  setStatus('offline');
  retryIn = Math.min(120_000, (retryIn || 5000) * 2);
  timer = setTimeout(syncNow, retryIn);
  return false;
}

async function sync(options) {
  const who = account();
  if (!who) return false;
  for (let round = 0; round < 8; round++) {
    const state = readSync(who), mine = readSave(who);
    // A write that may or may not have arrived goes out again first, unchanged
    if (!state.pending && !equal(mine, state.base)) {
      state.pending = { id: newId(), data: mine };
      if (!writeSync(state, who)) return tryLater();
    }
    const { pending } = state;
    if (pending) setStatus('saving');
    const res = await (pending ? call('PUT', '/save', { rev: state.rev, id: pending.id, device: state.device, data: pending.data }, options) : call('GET', '/save', undefined, options));
    if (account()?.id !== who.id) return false; // signed out meanwhile
    // Another tab was faster. Its answer is in the storage, this one is old news.
    const now = readSync(who);
    if (now.rev !== state.rev || (now.pending && now.pending.id) !== (pending && pending.id)) continue;

    if (res.status === 401) { setStatus('expired'); return false; }
    if (res.status === 400 && pending) { // the server will never take this one: do not send it for ever
      writeSync({ ...state, pending: null }, who);
      setStatus('offline');
      return false;
    }
    if ((!res.ok && res.status !== 409) || !Number.isInteger(res.body.rev)) return tryLater();
    if (pending && res.ok && !res.body.repeated) { // taken as sent
      if (!writeSync({ ...state, base: pending.data, rev: res.body.rev, pending: null }, who)) return tryLater();
      retryIn = 0;
      if (equal(readSave(who), pending.data)) { setStatus('saved'); return true; }
      continue; // more happened while it was on its way
    }
    // The server knows something we do not. What we both had: the write it took after all, or the last agreed state.
    const theirs = tidy(res.body.data || EMPTY_SAVE), base = pending && res.body.repeated ? pending.data : state.base;
    const local = readSave(who), merged = tidy(mergeSave(base, local, theirs, costOf));
    if (!writeAll(who, merged, { ...state, base: theirs, rev: res.body.rev, pending: null })) return tryLater();
    retryIn = 0;
    if (runTaken(base, local, theirs)) taken = true;
    if (!equal(merged, local)) onChange(true);
    if (equal(merged, theirs)) { setStatus('saved'); return true; }
  }
  timer = setTimeout(syncNow, 5000);
  return false;
}

// Soon after a change, so a burst of them makes one write
onWrite(() => {
  if (!account() || status === 'expired') return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, 1200);
});
// The page is going away: hand it over now, the browser finishes the job
export const flushCloud = () => { if (account() && status !== 'expired' && !equal(readSave(account()), readSync(account()).base)) syncNow({ keepalive: true }); };

window.addEventListener('online', () => syncNow());
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); }); // maybe another device was used
window.addEventListener('storage', (e) => { // another tab signed in or out, or saved something
  if (e.key === 'rescramble-account') { setStatus(account() ? 'saving' : 'guest'); onChange(true); syncNow(); }
});

// ── Accounts ── each returns { ok, message } and whatever the screen needs
const NO_ROOM = 'This browser does not let the game store anything, so an account cannot work here. Private windows and full storage do that.';

// Signed in on the server, now here. The first sync goes on by itself.
async function enter(user, bringGuest) {
  let done = !!user && typeof user.id === 'string' && setAccount(user) && account()?.id === user.id;
  if (done && bringGuest && hasGuestProgress()) {
    // Safely in the account first, only then gone from the device, so it is never lost and never added twice
    const who = account(), guest = readSave(null);
    done = writeAll(who, tidy(mergeSave(EMPTY_SAVE, guest, readSave(who), costOf)), readSync(who));
    if (done) { writeRaw(PROGRESS, null); writeRaw(RUN_KEY, null); }
  }
  if (!done) {
    setAccount(null);
    await call('POST', '/auth/logout', {});
    return { ok: false, message: NO_ROOM };
  }
  status = 'saving';
  onChange(true);
  syncNow();
  return { ok: true };
}

export async function signUp(email, password) {
  const res = await call('POST', '/auth/signup', { email, password });
  if (!res.ok) return { ok: false, message: res.body.message };
  // The account exists now, whatever this browser can store: the code has to be seen
  return { ...await enter(res.body.user, true), code: res.body.code };
}
export async function logIn(email, password, bringGuest) {
  const res = await call('POST', '/auth/login', { email, password });
  if (!res.ok) return { ok: false, message: res.body.message };
  return enter(res.body.user, bringGuest);
}
export async function recover(email, code, password, bringGuest) {
  const res = await call('POST', '/auth/recover', { email, code, password });
  if (!res.ok) return { ok: false, message: res.body.message };
  return { ...await enter(res.body.user, bringGuest), code: res.body.code };
}
export async function newRecoveryCode(password) {
  const res = await call('POST', '/auth/code', { password });
  if (res.status === 401) setStatus('expired');
  return res.ok ? { ok: true, code: res.body.code } : { ok: false, message: res.body.message };
}

// What is not on the server yet stays in this browser under the account, and goes up at the next sign-in
export async function logOut() {
  await syncNow();
  const kept = !equal(readSave(account()), readSync(account()).base);
  const res = await call('POST', '/auth/logout', {});
  if (!res.ok && res.status !== 401) return { ok: false, message: 'The server could not be reached. You are still signed in.' };
  leave();
  return { ok: true, kept };
}
// The sign-in has run out: leave without asking the server. Progress stays here under the account.
export function leaveQuietly() { leave(); }
function leave() {
  clearTimeout(timer);
  setAccount(null);
  status = 'guest';
  onChange(true);
}
// The account goes, the progress stays on this device
export async function deleteAccount(password) {
  const res = await call('POST', '/auth/delete', { password });
  if (!res.ok) { if (res.status === 401) setStatus('expired'); return { ok: false, message: res.body.message }; }
  const who = account(), mine = readSave(who);
  if (writeAll(null, tidy(mergeSave(EMPTY_SAVE, mine, readSave(null), costOf)))) for (const name of [PROGRESS, RUN_KEY, SYNC]) writeRaw(keyFor(name, who), null);
  leave();
  return { ok: true };
}
