// The cockpit bed: engine rumble, turbine and wind. The nodes live as long as you fly; each frame only nudges them.
import { sample } from './bank.js';
import { clamp, lerp } from './dsp.js';

export function createFlight(mix) {
  const { ctx, buses } = mix;
  let nodes = null, lastCall = 0, lastSet = -1;
  const shown = {};

  function build() {
    const all = [];
    const make = (...args) => { const node = mix.make(...args); all.push(node); return node; };
    const out = make('Gain', { gain: 0 }, buses.engine);
    const body = make('BiquadFilter', { type: 'lowpass', frequency: 200, Q: 0.9 }, out);
    const growl = make('Gain', { gain: 0 }, body), boost = make('Gain', { gain: 0 }, body);
    const oscillators = [
      make('Oscillator', { type: 'sawtooth' }, make('Gain', { gain: 0.34 }, body)),
      make('Oscillator', { type: 'sawtooth', detune: 11 }, make('Gain', { gain: 0.34 }, body)),
      make('Oscillator', { type: 'triangle', detune: -1200 }, make('Gain', { gain: 0.3 }, body)),
      make('Oscillator', { type: 'square', detune: -686 }, growl),
      make('Oscillator', { type: 'sawtooth', detune: 1911 }, boost),
      make('Oscillator', { type: 'sawtooth', detune: 1892 }, boost),
    ];
    const whine = make('Gain', { gain: 0 }, out);
    const turbine = make('Oscillator', { type: 'sine' }, whine);
    // A slow wobble keeps the drone from sounding frozen
    const wobble = make('Oscillator', { frequency: 0.37 }), depth = make('Gain', { gain: 7 }, ...[0, 1, 2].map(i => oscillators[i].detune));
    wobble.connect(depth);
    const rattle = make('Oscillator', { type: 'triangle', frequency: 23 }), shake = make('Gain', { gain: 0 }, growl.gain);
    rattle.connect(shake);

    const windGain = make('Gain', { gain: 0 }, out), hissGain = make('Gain', { gain: 0 }, out);
    const windBand = make('BiquadFilter', { type: 'bandpass', frequency: 420, Q: 0.7 }, windGain);
    const hiss = make('BiquadFilter', { type: 'highpass', frequency: 2600, Q: 0.5 }, hissGain);
    const air = make('BufferSource', { buffer: sample('wind'), loop: true }, windBand, hiss);
    const gust = make('Oscillator', { frequency: 0.23 }), gustDepth = make('Gain', { gain: 90 }, windBand.frequency);
    gust.connect(gustDepth);

    const sources = [...oscillators, turbine, wobble, rattle, air, gust];
    mix.track(air, all);
    for (const s of sources) s.start();
    return { out, body, growl, boost, oscillators, whine, turbine, shake, rattle, windGain, windBand, hissGain, sources };
  }

  // Skips changes nobody could hear, so most frames touch nothing
  function ease(key, param, value, time = 0.09) {
    const old = shown[key];
    if (old != null && Math.abs(value - old) <= Math.abs(old) * 0.012 + 1e-4) return;
    shown[key] = value;
    param.setTargetAtTime(value, ctx.currentTime, time);
  }

  function off() {
    if (!nodes) return;
    const { out, sources } = nodes, now = ctx.currentTime;
    out.gain.cancelScheduledValues(now);
    out.gain.setTargetAtTime(0, now, 0.1);
    for (const s of sources) s.stop(now + 0.8);
    nodes = null;
    for (const key in shown) delete shown[key];
  }

  function set({ on = false, speed = 0, strain = 0, overdrive = false } = {}) {
    if (!on) { off(); return; }
    const now = ctx.currentTime;
    lastCall = now;
    if (nodes && now - lastSet < 0.03) return;
    lastSet = now;
    nodes ??= build();
    const v = clamp(+speed || 0, 0, 1), s = clamp(+strain || 0, 0, 1), o = overdrive ? 1 : 0, n = nodes;
    const pitch = lerp(41, 66, v) * (1 + 0.07 * s + 0.26 * o);
    for (let i = 0; i < 6; i++) ease('f' + i, n.oscillators[i].frequency, pitch, 0.16);
    ease('cut', n.body.frequency, lerp(300, 820, v) + 420 * s + 1100 * o, 0.12);
    ease('growl', n.growl.gain, 0.3 * s);
    ease('shake', n.shake.gain, 0.22 * s);
    ease('rattle', n.rattle.frequency, 19 + 12 * s);
    ease('boost', n.boost.gain, 0.16 * o, 0.2);
    ease('whine', n.whine.gain, 0.006 + 0.012 * v + 0.016 * o);
    ease('turbine', n.turbine.frequency, lerp(520, 1080, v) * (1 + 0.12 * s + 0.4 * o), 0.22);
    ease('wind', n.windGain.gain, 0.6 + 1.5 * v ** 1.4 + 0.5 * s + 0.6 * o);
    ease('windBand', n.windBand.frequency, lerp(330, 980, v) + 260 * s + 500 * o, 0.14);
    ease('hiss', n.hissGain.gain, 0.06 + 0.28 * v * v + 0.14 * s + 0.18 * o);
    ease('out', n.out.gain, 0.115 + 0.035 * v + 0.02 * o, 0.18);
  }

  // The game stopped calling without saying goodbye (pause, menu, crash): fade out anyway
  function tick() { if (nodes && ctx.currentTime - lastCall > 0.6) off(); }

  return { set, tick };
}
