// ── Version ── notices that the server has a newer build than the one running here.
// main.js decides when it is a good moment to load it.

const BUILD = typeof __BUILD__ === 'undefined' ? '' : __BUILD__; // set by build.mjs, empty when run from the sources
const KEY = 'rescramble-updated-to';
const EVERY = 10 * 60 * 1000, AT_MOST = 60 * 1000; // ms between checks

let newest = BUILD;
let checkedAt = -Infinity;
let tried = BUILD;       // no second attempt at the same one

export async function checkVersion() {
  if (!BUILD || document.hidden || performance.now() - checkedAt < AT_MOST) return;
  checkedAt = performance.now();
  try {
    const res = await fetch('/version.json', { cache: 'no-store' });
    if (!res.ok) return;
    const { build } = await res.json();
    if (typeof build === 'string' && build) newest = build;
  } catch (e) { /* offline, or the server is just being updated: next time */ }
}

export const updateReady = () => newest !== BUILD && newest !== tried;

// True if the page is on its way out. Once per build: if something still hands out the old one, playing it beats reloading for ever
export function loadUpdate() {
  tried = newest;
  try {
    if (sessionStorage.getItem(KEY) === newest) return false;
    sessionStorage.setItem(KEY, newest);
  } catch (e) { return false; } // cannot remember it, so do not risk it
  location.reload();
  return true;
}

if (BUILD) {
  document.addEventListener('visibilitychange', checkVersion);
  setInterval(checkVersion, EVERY);
}
