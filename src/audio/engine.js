// The whole sound system on one audio context. Works on a live and on an offline context, so it can be measured.
import { createMixer } from './mixer.js';
import { createSounds } from './sounds.js';
import { createFlight } from './flight.js';
import { createHangar } from './hangar.js';
import { createStorm } from './storm.js';
import { createMusic, rootOf } from './music.js';

export function createEngine(ctx, { biome = 0, intensity = 0 } = {}) {
  const mix = createMixer(ctx);
  let music = null, musicOn = false, startLevel = 0;
  let fading = null, fadedAt = 0; // the piece that was stopped last, and when it can no longer be heard
  const root = () => (music ? music.root() : rootOf(biome));
  const sounds = createSounds(mix, root);
  const flight = createFlight(mix);
  const hangar = createHangar(mix, root);
  const storm = createStorm(mix);

  // Runs from tick(), so an intensity or landscape set right after startMusic() counts from the first note.
  // It also waits for the previous piece to fade out: two pieces at once clash in key and tempo.
  function beginMusic() {
    if (ctx.currentTime < fadedAt) return;
    fading = null;
    music = createMusic(mix, biome, Math.min(startLevel, intensity));
    music.setIntensity(intensity);
  }

  return {
    mix, sounds, root,
    setFlight: flight.set,
    setHangar: hangar.set,
    setStorm: storm.set,
    silenceStorm: storm.silence,
    startMusic() {
      if (musicOn) return;
      musicOn = true;
      startLevel = intensity;
      const soon = ctx.currentTime + 0.3;
      if (fading && fadedAt > soon) { fading.hurry(); fadedAt = soon; }
    },
    // immediately: skip the fade, for when nobody can hear it
    stopMusic(immediately) {
      musicOn = false;
      if (!music) return;
      music.stop(immediately);
      fading = immediately ? null : music;
      fadedAt = ctx.currentTime + (immediately ? 0 : 1.2);
      music = null;
    },
    setIntensity(n) { intensity = n; music?.setIntensity(n); },
    setBiome(n) { biome = n; music?.setBiome(n); },
    // Plans the next bit of music and cleans up. Call it every few dozen milliseconds.
    tick() {
      mix.tick();
      flight.tick();
      hangar.tick();
      storm.tick();
      if (musicOn && !music) beginMusic();
      music?.tick();
    },
  };
}
