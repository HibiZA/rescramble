// The wind-up of every attack, and anything else that has to last exactly as long as it is told.
// Built live from oscillators and loops. Loudness grows to the very end, then stops on the attack.
import { sample } from './bank.js';
import { clamp, db } from './dsp.js';

const LOUD = {
  spread: -3, aimed: -11, ring: -6, mine: -13,
  icefall: -6.5, freeze: -4, dive: -4, charge: -2, spit: -8, mirror: -6.5, sweep: -6.5, rumble: -3,
};

// Overdriven engine
const DRIVE = new Float32Array(1025);
for (let i = 0; i < DRIVE.length; i++) DRIVE[i] = Math.tanh((i / 512 - 1) * 2.6);

// Each shape builds its sound into `tone`, a low pass in front of the output.
// osc(type, from, to, ...targets): an oscillator that glides over the whole length
// loop(name, rate, target): a looping sample. gain(value, target), band(from, to, q, target): what they say
const SHAPES = {
  // One voice that fans out into a wide, fluttering chord
  spread({ osc, gain, sweep, tone }) {
    const flutter = gain(0.65, tone);
    osc('triangle', 7, 26, gain(0.35, flutter.gain));
    for (const ratio of [0.5, 1, 1.335, 1.782]) osc('sawtooth', 196, 392 * ratio, gain(0.42, flutter));
    sweep(700, 4600);
    tone.Q.value = 2;
  },
  // Lock-on: beeps that close up into one solid tone
  aimed({ osc, gain, sweep, tone, now, end, length }) {
    const gate = gain(0, tone);
    osc('square', 988, 988, gain(0.5, gate));
    osc('triangle', 1976, 1976, gain(0.5, gate));
    osc('sine', 494, 494, gate);
    sweep(2400, 5200);
    const solid = end - length * 0.24;
    let t = now, gap = clamp(length * 0.2, 0.05, 0.17);
    while (t < solid - 0.02) {
      gate.gain.setTargetAtTime(1, t, 0.002);
      gate.gain.setTargetAtTime(0, t + gap * 0.5, 0.004);
      t += gap;
      gap = Math.max(0.042, gap * 0.86);
    }
    gate.gain.setTargetAtTime(1, solid, 0.003);
  },
  // A deep turbine: slow throb that spins faster and faster and sucks the air in
  ring({ osc, gain, band, loop, sweep, tone }) {
    const spin = gain(0.55, tone);
    const carrier = osc('sawtooth', 58, 174, spin);
    osc('sine', 87, 261, gain(90, carrier.frequency));
    osc('triangle', 116, 348, spin);
    osc('sine', 3.5, 17, gain(0.45, spin.gain));
    sweep(260, 1900);
    tone.Q.value = 4;
    loop('wind', 1, band(260, 3000, 2.5, spin));
  },
  // Tiny metallic two-note trill, higher than anything else in the game
  mine({ osc, gain, tone, now, end, length }) {
    const trill = osc('square', 1568, 1568, gain(0.6, tone));
    const ping = osc('sine', 3136, 3136, tone);
    const step = clamp(length / 5, 0.022, 0.05);
    for (let t = now, i = 0; t < end - 0.01; t += step, i++) {
      const up = i % 2 ? 1.335 : 1;
      trill.frequency.setValueAtTime(1568 * up, t);
      ping.frequency.setValueAtTime(3136 * up, t);
    }
    tone.frequency.value = 5500;
  },
  // Ice cracks overhead, closer and closer together, while the block strains
  icefall({ osc, gain, band, hit, sweep, tone, now, end, length }) {
    osc('sawtooth', 74, 168, band(620, 1500, 6, gain(0.9, tone)));
    osc('sine', 1480, 1865, gain(0.05, tone));
    let t = now, gap = clamp(length * 0.26, 0.05, 0.24);
    for (let i = 0; t < end - 0.03; i++) {
      const k = (t - now) / length;
      hit('iceCrack', t, 1.35 - 0.55 * k, gain(0.85 + 0.15 * k, tone));
      t += gap;
      gap = Math.max(0.05, length / 40, gap * 0.76);
    }
    sweep(5000, 9000);
  },
  // Cold glass: high voices fade in on both sides, inside air that thins out upwards
  freeze({ osc, gain, band, pan, loop, sweep, ramp, tone }) {
    const swell = gain(0.28, tone);
    ramp(swell.gain, 0.28, 1);
    [[1175, -0.8, 5.1], [1480, 0.8, 6.3], [1976, -0.4, 7.7], [2637, 0.4, 9.2]].forEach(([freq, side, rate], i) => {
      const voice = gain(0.3 - i * 0.045, pan(side, swell));
      osc('sine', rate, rate * 1.6, gain(0.12, voice.gain));
      osc('sine', freq, freq * 1.06, voice);
    });
    loop('wind', 1.4, band(1800, 7000, 1.6, gain(2.6, swell)));
    sweep(6000, 12000);
  },
  // Tonnes of metal groan and go down
  dive({ osc, gain, band, sweep, tone }) {
    const grind = gain(0.6, tone);
    osc('triangle', 15, 6, gain(0.4, grind.gain));
    const hull = osc('sawtooth', 196, 49, grind);
    osc('sine', 293, 61, gain(34, hull.frequency));
    osc('square', 98, 24.5, gain(0.5, grind));
    osc('sawtooth', 392, 104, band(1500, 420, 5, gain(2.2, grind)));
    sweep(2400, 420);
    tone.Q.value = 3;
  },
  // It revs its engine at you: twice in warning, then all the way up
  charge({ osc, gain, band, shape, contour, tone }) {
    const drive = shape(DRIVE, gain(0.55, tone)), mix = gain(0.5, drive);
    const revs = [[0, 58], [0.13, 124], [0.27, 70], [0.42, 156], [0.55, 88], [1, 262]];
    for (const [type, ratio, level] of [['sawtooth', 1, 0.8], ['square', 0.5, 0.6], ['sawtooth', 1.507, 0.5]]) {
      contour(osc(type, 58 * ratio, 58 * ratio, gain(level, mix)).frequency, revs.map(([k, f]) => [k, f * ratio]));
    }
    // The snarl on top, which cuts through a fight
    contour(osc('sawtooth', 116, 116, band(850, 2700, 2.2, gain(1.5, tone))).frequency, revs.map(([k, f]) => [k, f * 2]));
    contour(tone.frequency, [[0, 600], [0.13, 2600], [0.27, 1100], [0.42, 3200], [0.55, 1500], [1, 5200]]);
    tone.Q.value = 2.5;
  },
  // Something thick comes to the boil: bubbles that rise and hurry, over building pressure
  spit({ osc, gain, band, loop, sweep, ramp, tone, now, end, length }) {
    const voices = [0, 1, 2].map(() => { const gate = gain(0, tone); return { gate, o: osc('sine', 200, 200, gate) }; });
    let t = now, gap = clamp(length * 0.13, 0.04, 0.1);
    for (let i = 0; t < end - 0.02; i++) {
      const { gate, o } = voices[i % 3], k = (t - now) / length, low = 150 + 230 * k + [0, 90, 40, 140][i % 4], long = Math.min(gap * 1.7, end - t);
      o.frequency.setValueAtTime(low, t);
      o.frequency.exponentialRampToValueAtTime(low * 2.6, t + long);
      gate.gain.setValueAtTime(0, t);
      gate.gain.linearRampToValueAtTime(0.85, t + 0.006);
      gate.gain.linearRampToValueAtTime(0, t + long);
      t += gap;
      gap = Math.max(0.03, length / 60, gap * 0.9);
    }
    const pressure = gain(0.2, tone);
    ramp(pressure.gain, 0.2, 1);
    osc('sawtooth', 49, 92, band(180, 420, 1.2, pressure));
    loop('wind', 1, band(420, 2400, 2, gain(1.6, pressure)));
    sweep(1500, 5200);
  },
  // One glass note trembles and comes apart into three, left, middle and right
  mirror({ osc, gain, pan, contour, sweep, tone }) {
    [[0.7492, -0.9], [1, 0], [1.3348, 0.9]].forEach(([ratio, side], i) => {
      const voice = gain(0.36, pan(side, tone));
      const path = f => [[0, f], [0.3, f], [0.75, f * ratio], [1, f * ratio]];
      const body = osc('sine', 1047, 1047, voice), edge = osc('sine', 3150, 3150, gain(0.16, voice));
      contour(body.frequency, path(1047));
      contour(edge.frequency, path(3150));
      osc('sine', 9 + i * 2, 21 + i * 3, gain(14, body.frequency));
      osc('triangle', 13 + i * 3, 24 + i * 4, gain(0.14, voice.gain));
    });
    sweep(4200, 9000);
  },
  // Capacitors fill: a whine that climbs out of a mains hum
  sweep({ osc, gain, band, sweep, ramp, tone }) {
    osc('sine', 420, 3300, gain(0.5, tone));
    osc('sawtooth', 210, 1650, band(500, 3300, 3, gain(0.5, tone)));
    const hum = gain(0.25, tone);
    ramp(hum.gain, 0.25, 0.9);
    osc('sawtooth', 100, 100, band(1300, 2600, 1.4, hum));
    osc('square', 50, 50, gain(0.25, hum));
    sweep(1800, 7000);
  },
  // Not an attack yet: something huge comes closer
  rumble({ osc, gain, band, loop, sweep, ramp, tone }) {
    const near = gain(0.22, tone), shake = gain(0.7, near);
    ramp(near.gain, 0.22, 1);
    osc('triangle', 8, 19, gain(0.3, shake.gain));
    osc('sawtooth', 32, 47, gain(0.55, shake));
    osc('sawtooth', 48.5, 73, gain(0.4, shake));
    loop('wind', 0.5, gain(2.2, shake));
    // Stones, for speakers that cannot play the rest
    loop('wind', 0.8, band(480, 1150, 1.6, gain(5, shake)));
    sweep(700, 2600);
  },
};

// next(name): a cached sample, never the same variant twice in a row
export function createCharges(mix, next) {
  const { ctx, make } = mix;
  let charges = [];

  return function charge(kind, seconds, at) {
    const now = ctx.currentTime, length = clamp(+seconds || 0, 0.08, 8), end = now + length;
    charges = charges.filter(c => c.end > now);
    const near = clamp(at?.near ?? 1, 0, 1);
    // A twin that ends at the same moment tells the player nothing new
    if (charges.some(c => c.kind === kind && Math.abs(c.end - end) < 0.05)) return;
    const same = charges.filter(c => c.kind === kind);
    if (same.length >= 3 || charges.length >= 6) {
      const pool = same.length >= 3 ? same : charges;
      const farthest = pool.reduce((a, b) => (b.near < a.near ? b : a));
      if (farthest.near > near) return;
      farthest.stop();
    }

    const nodes = [], sources = []; // sources: [node, when it starts]. The first one lasts to the end.
    const add = (...args) => { const node = make(...args); nodes.push(node); return node; };
    const start = (node, when = now) => { sources.push([node, when]); return node; };
    const ramp = (param, from, to) => {
      param.setValueAtTime(from, now);
      param.exponentialRampToValueAtTime(to, end);
    };
    const amp = add('Gain', { gain: 0 }, add('StereoPanner', { pan: clamp(at?.pan || 0, -1, 1) * 0.8 }, mix.buses.info));
    const tone = add('BiquadFilter', { type: 'lowpass', Q: 1 }, amp);
    const loud = db(LOUD[kind] ?? -10) * (0.5 + 0.5 * near);
    amp.gain.setValueAtTime(0, now);
    amp.gain.linearRampToValueAtTime(loud * 0.45, now + Math.min(0.03, length * 0.2));
    amp.gain.exponentialRampToValueAtTime(loud, end - 0.014);
    amp.gain.linearRampToValueAtTime(0, end);

    (SHAPES[kind] || SHAPES.spread)({
      now, end, length, tone, ramp,
      gain: (gain, ...to) => add('Gain', { gain }, ...to),
      pan: (pan, ...to) => add('StereoPanner', { pan }, ...to),
      shape: (curve, ...to) => add('WaveShaper', { curve }, ...to),
      sweep: (from, to) => ramp(tone.frequency, from, to),
      band(from, to, Q, ...targets) {
        const filter = add('BiquadFilter', { type: 'bandpass', Q }, ...targets);
        ramp(filter.frequency, from, to);
        return filter;
      },
      osc(type, from, to, ...targets) {
        const o = start(add('Oscillator', { type }, ...targets));
        ramp(o.frequency, from, to);
        return o;
      },
      loop: (name, playbackRate, ...to) => start(add('BufferSource', { buffer: sample(name), loop: true, playbackRate }, ...to)),
      hit: (name, when, playbackRate, ...to) => start(add('BufferSource', { buffer: next(name), playbackRate }, ...to), when),
      // points: [share of the length, value]
      contour(param, points) {
        param.cancelScheduledValues(now);
        param.setValueAtTime(points[0][1], now);
        for (const [k, value] of points.slice(1)) param.exponentialRampToValueAtTime(value, now + length * k);
      },
    });

    const entry = {
      kind, end, near,
      stop() {
        charges = charges.filter(c => c !== entry);
        amp.gain.cancelScheduledValues(ctx.currentTime);
        amp.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
        for (const [s] of sources) s.stop(ctx.currentTime + 0.05);
      },
    };
    charges.push(entry);
    mix.track(sources[0][0], nodes);
    for (const [s, when] of sources) { s.start(when); s.stop(end + 0.005); }
    mix.duckBed(3 * (0.5 + 0.5 * near), Math.max(0, length - 0.05), 0.08);
  };
}
