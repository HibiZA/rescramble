// A sandstorm: a low roar, a howl that wanders from side to side, and sand rattling on the hull.
// The nodes only exist while a storm blows.
import { sample } from './bank.js';
import { clamp, db, lerp } from './dsp.js';

const LEVEL = db(-14);

export function createStorm(mix) {
  const { ctx, buses } = mix;
  let nodes = null, wanted = 0, shown = 0, lastCall = 0, goneAt = 0;

  function build() {
    const all = [];
    const make = (...args) => { const node = mix.make(...args); all.push(node); return node; };
    const wind = (playbackRate, ...to) => make('BufferSource', { buffer: sample('wind'), loop: true, playbackRate }, ...to);
    const out = make('Gain', { gain: 0 }, buses.world);
    const roar = wind(0.6, make('BiquadFilter', { type: 'lowpass', frequency: 330, Q: 0.5 }, make('Gain', { gain: 1.1 }, out)));
    const howlGain = make('Gain', { gain: 1.5 }, make('StereoPanner', {}, out)), sway = all[all.length - 2];
    const howl = make('BiquadFilter', { type: 'bandpass', frequency: 560, Q: 3.2 }, howlGain);
    const high = wind(1.13, howl);
    const gritGain = make('Gain', { gain: 0 }, out);
    const grit = make('BufferSource', { buffer: sample('grit'), loop: true }, gritGain);
    const hiss = wind(0.87, make('BiquadFilter', { type: 'highpass', frequency: 3000, Q: 0.4 }, gritGain));
    // Gusts: slow waves that never line up
    const gusts = [
      make('Oscillator', { frequency: 0.19 }, make('Gain', { gain: 190 }, howl.frequency), make('Gain', { gain: 0.5 }, howlGain.gain)),
      make('Oscillator', { frequency: 0.43 }, make('Gain', { gain: 110 }, howl.frequency)),
      make('Oscillator', { frequency: 0.13 }, make('Gain', { gain: 0.6 }, sway.pan)),
    ];
    const sources = [roar, high, grit, hiss, ...gusts];
    const release = mix.track(roar, all);
    for (const s of sources) s.start();
    return { out, howl, gritGain, sources, release };
  }
  function dispose() {
    for (const s of nodes.sources) s.stop();
    nodes.release();
    nodes = null;
    shown = 0;
  }

  // Only notes the wish; tick() follows it, so a call costs nothing
  function set(strength) {
    wanted = clamp(+strength || 0, 0, 1);
    lastCall = ctx.currentTime;
  }
  // immediately: skip the fade, for when nobody can hear it
  function silence(immediately) {
    wanted = 0;
    if (immediately && nodes) dispose();
  }

  function tick() {
    if (!nodes && !wanted) return;
    const now = ctx.currentTime;
    if (now - lastCall > 0.6) wanted = 0; // the game stopped calling without saying goodbye
    if (!nodes) { if (!wanted) return; nodes = build(); }
    if (wanted ? Math.abs(wanted - shown) > 0.004 : shown > 0) {
      shown = wanted;
      const { out, howl, gritGain } = nodes, ease = (param, value) => param.setTargetAtTime(value, now, 0.15);
      ease(out.gain, LEVEL * wanted);
      // A stronger wind howls higher and carries more sand
      if (wanted) { ease(howl.frequency, lerp(420, 700, wanted)); ease(gritGain.gain, 0.12 + 0.45 * wanted); }
      goneAt = now + 1.3;
    }
    if (!wanted && now >= goneAt) dispose();
  }

  return { set, silence, tick };
}
