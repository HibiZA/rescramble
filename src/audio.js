// The game's sound. Everything is synthesised: src/audio/ holds the parts, this file is what the game talks to.
// Any function here may be called at any time. Before the first key press, and while muted, they do nothing
// except remember what should play later.
import { createEngine } from './audio/engine.js';
import { buildAhead } from './audio/bank.js';
import { LANDSCAPE_COUNT } from './audio/music.js';

let ctx = null, engine = null;
let muted = false, musicLevel = 1, effectsLevel = 1, musicWanted = false, hangarOpen = false, intensity = 0, biome = 0, resumedAt = -1e9;

const supported = typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);

// The engine, or null when a sound could not be heard now
function live() {
  if (!engine || muted) return null;
  if (ctx.state === 'running') return engine;
  // The first key press starts the audio and wants a sound at once: let it through while the audio wakes up
  return performance.now() - resumedAt < 500 ? engine : null;
}

// ── System ──
// Browsers only allow sound after a real key press or tap, so this runs inside those events
export function resumeAudio() {
  if (!supported) return;
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    engine = createEngine(ctx, { biome, intensity });
    if (musicLevel !== 1 || effectsLevel !== 1) engine.mix.setVolumes(musicLevel, effectsLevel, true);
    if (musicWanted) engine.startMusic();
    if (hangarOpen) engine.setHangar(true);
    setInterval(() => { if (ctx.state === 'running') engine.tick(); }, 40);
    document.addEventListener('visibilitychange', sync);
  }
  sync();
}
// The audio clock stands still while muted or in a hidden tab. That costs nothing, and the music waits.
function sync() {
  if (!ctx) return;
  if (muted || document.hidden) {
    if (ctx.state === 'running') ctx.suspend();
  } else if (ctx.state !== 'running') {
    resumedAt = performance.now();
    ctx.resume().catch(() => {}); // refused without a key press; the next one tries again
  }
}
// 0 to 1 each
export function setVolumes(music, effects) {
  if (music === musicLevel && effects === effectsLevel) return;
  musicLevel = music; effectsLevel = effects;
  engine?.mix.setVolumes(music, effects);
}
export function isMuted() { return muted; }
export function setMuted(on) {
  if (on === muted) return;
  muted = on;
  if (engine) {
    const gain = engine.mix.output.gain, now = ctx.currentTime;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(muted ? 0 : 1, now, muted ? 0.02 : 0.05);
    if (muted) setTimeout(sync, 150); else sync();
  }
}

// Builds the cached sounds in small slices while the title screen shows
if (supported) {
  const slice = () => {
    const start = performance.now();
    let more = true;
    while (more && performance.now() - start < 4) more = buildAhead();
    if (more) setTimeout(slice, 4);
  };
  setTimeout(slice, 50);
}

// ── Player ──
export function sfxShoot() { live()?.sounds.shoot(); }
export function sfxRocket() { live()?.sounds.rocket(); }
export function sfxPlayerHit() { live()?.sounds.playerHit(); }
export function sfxShield() { live()?.sounds.shield(); }
export function sfxBomb() { live()?.sounds.bomb(); }
export function sfxDenied() { live()?.sounds.denied(); }
export function sfxGraze(at) { live()?.sounds.graze(at); }
export function sfxRoll(at) { live()?.sounds.roll(at); }
export function sfxPerfect() { live()?.sounds.perfect(); }
export function sfxPowerup() { live()?.sounds.powerup(); }
export function sfxFuelPickup() { live()?.sounds.fuelPickup(); }
export function sfxFuelWarning() { live()?.sounds.fuelWarning(); }
export function sfxLock() { live()?.sounds.lock(); }

// ── World ── at: {pan: -1..1, near: 0..1}, both optional
export function sfxHit(at) { live()?.sounds.hit(at); }
export function sfxArmorHit(at) { live()?.sounds.armorHit(at); }
export function sfxExplosion(at) { live()?.sounds.explosion(at); }
export function sfxZap(at) { live()?.sounds.zap(at); }
export function sfxEnemyShoot(at) { live()?.sounds.enemyShoot(at); }
export function sfxFlyby(at) { live()?.sounds.flyby(at); }
export function sfxBossExplosion(at) { live()?.sounds.bossExplosion(at); }
export function resetBossDeathPitch() { engine?.sounds.resetBossDeath(); }
export function sfxBossWarning() { live()?.sounds.bossWarning(); }
// kind: 'spread' | 'aimed' | 'ring' | 'mine', and for the later bosses 'icefall' | 'freeze' | 'dive' | 'charge' |
// 'spit' | 'mirror' | 'sweep'. Ends exactly when the attack lands.
export function sfxCharge(kind, seconds, at) { live()?.sounds.charge(kind, seconds, at); }

// ── Flow ──
export function sfxComboStep(count) { live()?.sounds.comboStep(count); }
export function sfxComboTier(tier) { live()?.sounds.comboTier(tier); }
export function sfxComboLost() { live()?.sounds.comboLost(); }
export function sfxRest() { live()?.sounds.rest(); }
export function sfxUpgrade() { live()?.sounds.upgrade(); }
export function sfxOverdrive() { live()?.sounds.overdrive(); }
export function sfxOverdriveBeep(last) { live()?.sounds.overdriveBeep(last); }
export function sfxSecret(at) { live()?.sounds.secret(at); } // a hidden gap is coming up on this side
export function sfxShortcut() { live()?.sounds.shortcut(); }
export function sfxMenuSelect() { live()?.sounds.menuSelect(); }

// ── Hangar ──
export function sfxSalvage(step) { live()?.sounds.salvage(step); } // step: 0, 1, 2... for pieces in quick succession
export function sfxSkill() { live()?.sounds.skill(); }
export function sfxRepair() { live()?.sounds.repair(); }
export function sfxReroll() { live()?.sounds.reroll(); }
export function sfxRoute() { live()?.sounds.route(); }
export function sfxLaunch() { live()?.sounds.launch(); }
export function sfxVictory() { live()?.sounds.victory(); }
export function sfxSecondWind() { live()?.sounds.secondWind(); }

// ── Bosses, dangers and encounters ── at: {pan, near}
export function sfxRumble(seconds, at) { live()?.sounds.rumble(seconds, at); } // something huge under the ground
export function sfxBurst(kind, at) { live()?.sounds.burst(kind, at); } // 'ice' | 'fall' | 'lava' | 'glass' | 'beam'
export function sfxFreeze(at) { live()?.sounds.freeze(at); } // a piece of sky freezes over
export function sfxRefreeze(at) { live()?.sounds.refreeze(at); } // the ice boss grows its armour back
export function sfxMirror(at) { live()?.sounds.mirror(at); } // the crystal boss splits into three
export function sfxReserve() { live()?.sounds.reserve(); } // out of fuel, the reserve tank cuts in
export function sfxDistress() { live()?.sounds.distress(); }
export function sfxRescued() { live()?.sounds.rescued(); }
export function sfxBounty() { live()?.sounds.bounty(); }
export function sfxVisitor() { live()?.sounds.visitor(); } // somebody walks into the hangar
export function sfxCurse() { live()?.sounds.curse(); } // taking a cursed card
// Sandstorm, 0 calm to 1 full. Call every frame while flying. Leaving the flight in any way ends it.
export function setStorm(strength) { engine?.setStorm(strength); }
function silenceStorm() { engine?.silenceStorm(ctx.state !== 'running'); }

// ── Continuous ── call every frame while flying: {on, speed: 0..1, strain: 0..1, overdrive}
export function setEngine(state) {
  live()?.setFlight(state);
  if (!state?.on) silenceStorm();
}

// The hangar ambience keeps going until it is switched off
export function setHangar(on) {
  if (on) silenceStorm();
  if (!!on === hangarOpen) return;
  hangarOpen = !!on;
  engine?.setHangar(hangarOpen, ctx.state !== 'running');
}

// ── Music ──
export function startMusic() {
  musicWanted = true;
  engine?.startMusic();
}
export function stopMusic() {
  musicWanted = false;
  silenceStorm();
  engine?.stopMusic(ctx.state !== 'running');
}
// 0 menu and rest, 1 flying, 2 swarm or boss, 3 overdrive
export function setMusicIntensity(level) {
  const n = Math.max(0, Math.min(3, Math.round(level) || 0));
  if (n !== intensity) { intensity = n; engine?.setIntensity(n); }
}
// 0 desert, 1 ice, 2 magma, 3 toxic
export function setBiome(index) {
  const n = (((Math.round(index) || 0) % LANDSCAPE_COUNT) + LANDSCAPE_COUNT) % LANDSCAPE_COUNT;
  if (n !== biome) { biome = n; engine?.setBiome(n); }
}
