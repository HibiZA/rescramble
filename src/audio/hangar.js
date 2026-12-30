// The hangar between flights: ventilation, wind at the open bay, and somebody working far away.
// The nodes only exist while the hangar is open.
import { sample } from './bank.js';
import { db, hz } from './dsp.js';

const FADE = 0.2; // time constant: about 0.6 s from silence to full
const LEVEL = db(-20);
// Far-off work: [sound, variants, level in dB, playback rate]
const WORK = [['armorHit', 4, -26, 0.55], ['clink', 4, -22, 0.6], ['latch', 2, -26, 0.7], ['repair', 2, -21, 0.75]];

export function createHangar(mix, getRoot) {
  const { ctx, buses } = mix;
  let nodes = null, open = false, nextWork = 0, tuned = 0, work = null, goneAt = 0;

  function build() {
    const all = [];
    const make = (...args) => { const node = mix.make(...args); all.push(node); return node; };
    const out = make('Gain', { gain: 0 }, buses.world);
    // Fans: a hum in the key of the music, inside a dull rush of air
    const hum = make('BiquadFilter', { type: 'lowpass', frequency: 260, Q: 0.6 }, out);
    const fans = [
      make('Oscillator', { type: 'triangle' }, make('Gain', { gain: 0.24 }, hum)),
      make('Oscillator', { type: 'triangle', detune: 1207 }, make('Gain', { gain: 0.24 }, hum)),
      make('Oscillator', { type: 'sawtooth', detune: 1193 }, make('Gain', { gain: 0.12 }, hum)),
    ];
    const vent = make('BiquadFilter', { type: 'lowpass', frequency: 420, Q: 0.4 }, make('Gain', { gain: 0.9 }, out));
    // The bay: thinner, wandering, a little to the side
    const bay = make('Gain', { gain: 0.7 }, make('StereoPanner', { pan: 0.35 }, out));
    const draught = make('BiquadFilter', { type: 'bandpass', frequency: 620, Q: 1.3 }, bay);
    const air = make('BufferSource', { buffer: sample('wind'), loop: true }, vent);
    const wind = make('BufferSource', { buffer: sample('wind'), loop: true }, draught);
    wind.playbackRate.value = 0.83; // so the two loops never line up
    const gust = make('Oscillator', { frequency: 0.11 }, make('Gain', { gain: 170 }, draught.frequency), make('Gain', { gain: 0.35 }, bay.gain));
    const sources = [...fans, air, wind, gust];
    const release = mix.track(air, all);
    for (const s of sources) s.start();
    return { out, fans, sources, release };
  }

  function dispose() {
    if (!nodes) return;
    for (const s of nodes.sources) s.stop();
    nodes.release();
    nodes = null;
  }
  function fadeTo(value) {
    nodes.out.gain.cancelScheduledValues(ctx.currentTime);
    nodes.out.gain.setTargetAtTime(value, ctx.currentTime, FADE);
  }

  // immediately: skip the fade, for when nobody can hear it
  function set(on, immediately) {
    if (on === open) return;
    open = on;
    if (on) {
      if (!nodes) { nodes = build(); tuned = 0; }
      nextWork = ctx.currentTime + 1.5 + Math.random() * 2;
      tune();
      fadeTo(LEVEL);
      return;
    }
    work?.stop();
    work = null;
    if (immediately) { dispose(); return; }
    fadeTo(0);
    goneAt = ctx.currentTime + 1.6;
    // It may have opened and closed again by then; the last closing cleans up
    mix.later(goneAt, () => { if (!open && ctx.currentTime >= goneAt) dispose(); });
  }

  // The fans follow the music into a new key
  function tune() {
    const root = getRoot();
    if (root === tuned) return;
    for (const fan of nodes.fans) {
      if (tuned) fan.frequency.setTargetAtTime(hz(root), ctx.currentTime, 0.25); else fan.frequency.value = hz(root);
    }
    tuned = root;
  }

  function tick() {
    if (!open) return;
    tune();
    const now = ctx.currentTime;
    if (now < nextWork) return;
    nextWork = now + 3.5 + Math.random() * 6;
    const [name, count, level, rate] = WORK[Math.floor(Math.random() * WORK.length)];
    work = mix.play(sample(name, Math.floor(Math.random() * count)), {
      gain: db(level), rate: rate * (0.92 + Math.random() * 0.16), at: { pan: Math.random() * 1.6 - 0.8 }, cutoff: 1500, echo: 0.9, group: 'work', max: 2,
    });
  }

  return { set, tick };
}
