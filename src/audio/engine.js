// The whole sound system on one audio context. Works on a live and on an offline context, so it can be measured.
import { createMixer } from './mixer.js';
import { createSounds } from './sounds.js';
import { createFlight } from './flight.js';
import { createMusic, rootOf } from './music.js';

export function createEngine(ctx, { biome = 0, intensity = 0 } = {}) {
  const mix = createMixer(ctx);
  let music = null;
  const root = () => (music ? music.root() : rootOf(biome));
  const sounds = createSounds(mix, root);
  const flight = createFlight(mix);

  return {
    mix, sounds, root,
    setFlight: flight.set,
    startMusic() { if (!music) { music = createMusic(mix, biome, intensity); music.tick(); } },
    // immediately: skip the fade, for when nobody can hear it
    stopMusic(immediately) { music?.stop(immediately); music = null; },
    setIntensity(n) { intensity = n; music?.setIntensity(n); },
    setBiome(n) { biome = n; music?.setBiome(n); },
    // Plans the next bit of music and cleans up. Call it every few dozen milliseconds.
    tick() { mix.tick(); flight.tick(); music?.tick(); },
  };
}
