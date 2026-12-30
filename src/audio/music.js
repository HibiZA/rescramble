// A generative score on a strict 16th-note grid. Everything is planned a moment ahead on the audio clock.
// Harmony and patterns are written per landscape; arpeggio and lead lines are invented on the spot.
import { sample, BASE } from './bank.js';
import { db, noise } from './dsp.js';

const LOOKAHEAD = 0.22;
const MINOR = [0, 2, 3, 5, 7, 8, 10], DORIAN = [0, 2, 3, 5, 7, 9, 10], PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];

// Patterns: one character per 16th. Drums: x loud, o medium, . silent.
// Bass: 0 root, 5 fifth, 8 octave, 7 the note below the octave.
const LANDSCAPES = [
  { // Desert mesa at dusk: wide, warm, on the road
    root: 38, bpm: 118, scale: DORIAN, songs: [[0, 6, 3, 0], [0, 2, 6, 3]],
    kick: ['x...x...x...x...', 'x...x...x...x.o.'], snare: '....x.......x...', perc: '..o..o....o..o..',
    bass: [['0..0..0.0..0..8.', '0..0..0.0.0.5.7.'], ['0.00.00.0.00.08.', '0.00.00.5.55.87.'], ['0080008000800087', '0080008055805587']],
    padCut: 1, swing: 0.012, echo: 0.3,
  },
  { // Frozen canyon: glassy, open, a slower pulse
    root: 40, bpm: 110, scale: MINOR, songs: [[0, 5, 2, 6], [3, 5, 0, 6]],
    kick: ['x.....x...x.....', 'x.....x.x.x...o.'], snare: '....x.......x...', perc: 'o..o..o..o..o.o.',
    bass: [['0.....0...0...0.', '0.....0...5...7.'], ['0..00.0...0.0.0.', '0..00.0...5.5.8.'], ['0.0800080.080008', '0.0800085.585008']],
    padCut: 1.5, swing: 0, echo: 0.5,
  },
  { // Magma: heavy, distorted, close to the ground
    root: 36, bpm: 128, scale: PHRYGIAN, songs: [[0, 0, 1, 0], [0, 5, 1, 6]],
    kick: ['x..x..x.x..x....', 'x..x..x.x..x..x.'], snare: '....x.......x..o', perc: '..o...o...o...oo',
    bass: [['0.0.0.0.0.0.0.0.', '0.0.0.0.0.0.5.7.'], ['0.0000.000.0000.', '0.0000.000.05057'], ['0000800000008007', '0000800000008057']],
    padCut: 0.75, swing: 0, echo: 0.2,
  },
  { // Toxic violet: sick wobble, threes against fours
    root: 34, bpm: 122, scale: MINOR, songs: [[0, 5, 3, 2], [0, 3, 5, 6]],
    kick: ['x...x...x...x...', 'x...x...x..xx...'], snare: '....x.......x...', perc: 'o..o..o..o..o..o',
    bass: [['0..0..0..0..0.0.', '0..0..0..0..5.7.'], ['0..00.0..0.00.8.', '0..00.0..5.55.7.'], ['0.80.80.80.80.87', '0.80.80.85.85.87']],
    padCut: 0.9, swing: 0.008, echo: 0.4,
  },
];
export const rootOf = biome => LANDSCAPES[biome].root;
export const LANDSCAPE_COUNT = LANDSCAPES.length;

// Layer loudness in dB and filter openings for calm, flying, swarm, overdrive
const OFF = -90;
const LAYERS = {
  pad: [-14, -15, -15, -13.5], arp: [-15, -12.5, -10, -9], bass: [OFF, -14, -12, -11.5],
  drums: [OFF, -11, -7, -6], tops: [OFF, -13, -9, -7.5], lead: [OFF, OFF, -15, -8],
};
const PAD_CUT = [700, 1000, 1700, 2900], ARP_CUT = [1800, 2900, 5500, 10000], BASS_CUT = [300, 1100, 2600, 5000];
const HATS = [null, '..o...o...o...o.', 'o.xoo.xoo.xoo.xo', 'xoxoxoxoxoxoxoxo'];
const VELOCITY = { x: 1, o: 0.55 };
const LEAD_RHYTHMS = ['x.....x.....x...x.....x...x.x...', 'x...x...x.....x.x.....x.....x...', 'x..x..x...x...x.x..x..x.......x.'];

const pick = list => list[Math.floor(Math.random() * list.length)];

export function createMusic(mix, startBiome, startIntensity) {
  const { ctx, make, buses } = mix;
  let biome = startBiome, wantedBiome = startBiome, level = startIntensity, wantedLevel = startIntensity;
  let land = LANDSCAPES[biome], stopped = false;
  let step = 0, nextTime = ctx.currentTime + 0.06, levelSince = 0;
  let motif = [], lead = [], pads = [];
  const playing = new Map(); // sounding source -> its clean-up
  const jitter = noise(Math.floor(Math.random() * 1e6));

  // ── Persistent part of the graph ──
  const out = make('Gain', { gain: 0 }, buses.music);
  out.gain.setTargetAtTime(1, ctx.currentTime, level ? 0.03 : 0.5);
  const pump = make('Gain', {}, out); // dips on each kick, so the drums breathe through the chords
  const toEcho = make('Gain', { gain: land.echo }, mix.echo);
  const lay = {};
  for (const name of Object.keys(LAYERS)) lay[name] = make('Gain', { gain: db(LAYERS[name][level]) }, name === 'drums' || name === 'tops' ? out : pump);
  for (const name of ['pad', 'arp', 'lead', 'tops']) lay[name].connect(toEcho);
  const padCut = make('BiquadFilter', { type: 'lowpass', frequency: PAD_CUT[level] * land.padCut, Q: 0.6 }, lay.pad);
  const arpCut = make('BiquadFilter', { type: 'lowpass', frequency: ARP_CUT[level], Q: 0.8 }, lay.arp);
  const bassCut = make('BiquadFilter', { type: 'lowpass', frequency: BASS_CUT[level], Q: 0.8 }, lay.bass);
  const drift = make('Oscillator', { frequency: 0.07 }), driftDepth = make('Gain', { gain: 180 }, padCut.frequency);
  drift.connect(driftDepth);
  drift.start();
  // Ping-pong delay, three 16ths per bounce
  const beat = () => 60 / land.bpm;
  const delayIn = make('Gain', { gain: 0.34 });
  const left = make('Delay', { delayTime: beat() * 0.75 }), right = make('Delay', { delayTime: beat() * 0.75 });
  const damp = make('BiquadFilter', { type: 'lowpass', frequency: 2600, Q: 0.4 }), feed = make('Gain', { gain: 0.42 });
  const bounces = make('Gain', {}, lay.arp);
  const panL = make('StereoPanner', { pan: -0.75 }, bounces), panR = make('StereoPanner', { pan: 0.75 }, bounces);
  delayIn.connect(damp); damp.connect(left); left.connect(right); right.connect(feed); feed.connect(damp);
  left.connect(panL); right.connect(panR);
  arpCut.connect(delayIn);
  const leadSend = make('Gain', { gain: 0.8 }, delayIn);
  lay.lead.connect(leadSend);
  const arpL = make('StereoPanner', { pan: -0.5 }, arpCut), arpR = make('StereoPanner', { pan: 0.5 }, arpCut);
  const fixed = [out, pump, toEcho, ...Object.values(lay), padCut, arpCut, bassCut, drift, driftDepth, delayIn, left, right, damp, feed, bounces, panL, panR, leadSend, arpL, arpR];

  // ── Notes ──
  function hit(name, variant, time, gain, target, { rate = 1, length = 0 } = {}) {
    const source = ctx.createBufferSource(), amp = ctx.createGain();
    source.buffer = sample(name, variant);
    source.playbackRate.value = rate;
    amp.gain.value = gain;
    source.connect(amp);
    amp.connect(target);
    source.start(time);
    if (length) {
      amp.gain.setTargetAtTime(0, time + length, 0.018);
      source.stop(time + length + 0.12);
    }
    playing.set(source, mix.track(source, [source, amp], () => playing.delete(source)));
  }
  const degree = d => land.scale[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
  // Chords past the fourth step fold down, so the harmony stays in one register
  const fold = d => (d > 3 ? d - 7 : d);
  const LADDER = [0, 2, 4, 7, 9, 11, 14, 16];
  const chordTone = (chord, i) => land.root + degree(fold(chord) + LADDER[Math.max(0, Math.min(7, i))]);

  function inventMotif() {
    let i = 1 + Math.floor(Math.random() * 3);
    motif = Array.from({ length: 16 }, (_, s) => {
      i += pick([1, 1, 2, -1, -1, -2, 3]);
      if (i > 6) i -= 4;
      if (i < 0) i += 3;
      return { i, rest: s % 4 !== 0 && Math.random() < 0.16, accent: s % 4 === 0 || (biome === 3 && s % 3 === 0) };
    });
  }
  function inventLead() {
    const rhythm = pick(LEAD_RHYTHMS);
    let i = 3 + Math.floor(Math.random() * 2);
    lead = [...rhythm].map(c => {
      if (c === '.') return null;
      const now = i;
      i += pick([1, 1, -1, -1, 2, -2]);
      if (i > 6) i = 4;
      if (i < 1) i = 2;
      return now;
    });
  }

  function chordPads(chord, time, length) {
    // Root, fifth, third an octave up, and the seventh or ninth for colour
    const notes = [0, 4, 9, biome === 2 ? 7 : biome === 1 ? 8 : 6].map(d => land.root + 12 + degree(fold(chord) + d));
    for (const p of pads) if (p.end > time) { p.amp.gain.cancelScheduledValues(time); p.amp.gain.setTargetAtTime(0, time, 0.3); p.source.stop(time + 2); }
    pads = notes.map((midi, i) => {
      const source = make('BufferSource', { buffer: sample('pad', biome), loop: true }), amp = make('Gain', { gain: 0 }, padCut);
      source.playbackRate.value = 2 ** ((midi - BASE.pad) / 12);
      source.connect(amp);
      amp.gain.setValueAtTime(0, time);
      amp.gain.setTargetAtTime(i === 0 ? 0.5 : 0.36, time, 0.28);
      source.start(time, (i * 0.37) % 2);
      source.stop(time + length + 4); // only a safety net: the next chord ends it
      playing.set(source, mix.track(source, [source, amp], () => playing.delete(source)));
      return { source, amp, end: time + length + 4 };
    });
  }

  function applyLevel(time) {
    const up = wantedLevel > level;
    level = wantedLevel;
    levelSince = step;
    const ease = up ? 0.06 : 0.35;
    for (const name in lay) lay[name].gain.setTargetAtTime(db(LAYERS[name][level]), time, name === 'pad' ? 0.4 : ease);
    padCut.frequency.setTargetAtTime(PAD_CUT[level] * land.padCut, time, 0.5);
    arpCut.frequency.setTargetAtTime(ARP_CUT[level], time, up ? 0.25 : 0.5);
    bassCut.frequency.setTargetAtTime(BASS_CUT[level], time, up ? 0.12 : 0.4);
    if (up && level >= 2) hit('crash', 0, time, 0.5, lay.drums);
    if (level === 3) inventLead();
  }
  function applyBiome(time) {
    biome = wantedBiome;
    land = LANDSCAPES[biome];
    // Clear out the old key just before the bar line: its chord, and what still bounces in the delay
    const clear = Math.max(ctx.currentTime, time - 0.14);
    for (const p of pads) if (p.end > time) { p.amp.gain.cancelScheduledValues(clear); p.amp.gain.setTargetAtTime(0, clear, 0.045); p.source.stop(time + 0.4); }
    pads = [];
    for (const gain of [bounces.gain, feed.gain]) gain.setTargetAtTime(0, clear, 0.03);
    bounces.gain.setTargetAtTime(1, time + 0.9, 0.05);
    feed.gain.setTargetAtTime(0.42, time + 0.9, 0.05);
    left.delayTime.setTargetAtTime(beat() * 0.75, time, 0.05);
    right.delayTime.setTargetAtTime(beat() * 0.75, time, 0.05);
    toEcho.gain.setTargetAtTime(land.echo, time, 0.2);
    padCut.frequency.setTargetAtTime(PAD_CUT[level] * land.padCut, time, 0.5);
    step = 0;
    levelSince = 0;
    inventMotif();
    inventLead();
  }

  // ── One 16th of the score ──
  function schedule(time) {
    if (step % 16 === 0 && wantedBiome !== biome) applyBiome(time);
    if (step % 4 === 0 && wantedLevel !== level) applyLevel(time);
    const s = step % 16, bar = Math.floor(step / 16), song = land.songs[Math.floor(bar / 8) % 2];
    const chord = song[Math.floor(bar / 2) % 4], sixteenth = beat() / 4;
    const at = time + (s % 2 ? land.swing : 0);

    if (step % 128 === 0) { inventMotif(); inventLead(); }
    else if (step % 32 === 0) for (let k = 0; k < 3; k++) motif[Math.floor(Math.random() * 16)].i = Math.floor(Math.random() * 7);
    if (step % 32 === 0) chordPads(chord, time, sixteenth * 32);

    // Arpeggio: a few drops when calm, a running line in a fight
    const m = motif[s];
    const plays = level === 0 ? s % 4 === 0 && (s === 0 || Math.random() < 0.6) : level === 1 ? s % 2 === 0 || (s % 8 === 3 && !m.rest) : !m.rest;
    if (plays) {
      const midi = chordTone(chord, m.i) + 24 + (level === 3 && s % 4 === 2 ? 12 : 0), reg = midi > 68 ? 1 : 0;
      hit('arp', biome * 2 + reg, at, (m.accent ? 0.8 : 0.5) * (1 + 0.12 * jitter()), step % 2 ? arpL : arpR, { rate: 2 ** ((midi - BASE.arp[reg]) / 12) });
    }
    if (level === 0) return;

    const bass = land.bass[level - 1][bar % 2][s];
    if (bass !== '.') {
      const midi = land.root + degree(fold(chord)) + { 0: 0, 5: 7, 7: 10, 8: 12 }[bass];
      hit('bass', biome, at, s % 4 === 0 ? 0.9 : 0.72, bassCut, { rate: 2 ** ((midi - BASE.bass) / 12), length: sixteenth * (level === 1 ? 1.5 : 0.92) });
    }

    const fill = level >= 2 && bar % 8 === 7 && s >= 8;
    const kick = VELOCITY[land.kick[bar % 2][s]];
    if (kick && !(fill && s > 8)) {
      hit('kick', 0, time, kick * (level === 1 ? 0.55 : 0.62), lay.drums);
      const depth = level === 1 ? 0.72 : 0.5;
      pump.gain.setTargetAtTime(depth, time, 0.006);
      pump.gain.setTargetAtTime(1, time + 0.05, 0.085);
    }
    const snare = VELOCITY[land.snare[s]];
    if (level === 1) { if (snare === 1) hit('rim', 0, at, 0.6, lay.drums); }
    else if (fill) {
      if (s % 4 < 2 || s > 12) hit('tom', 0, at, 0.8, lay.drums, { rate: 1.5 - (s - 8) * 0.09 });
      if (s % 2 === 0) hit('snare', s & 1, at, 0.3 + (s - 8) * 0.05, lay.drums);
    } else if (snare) hit('snare', bar % 2, at, snare * 0.8, lay.drums);

    const hat = VELOCITY[HATS[level][s]];
    if (hat) hit('hat', (step * 7) % 3, at, hat * (1 + 0.15 * jitter()), lay.tops, { rate: 1 + 0.04 * jitter() });
    if (level >= 2 && s % 4 === 2) hit('openHat', 0, at, level === 3 ? 0.55 : 0.35, lay.tops);
    if (land.perc[s] !== '.' && level >= 1) hit('rim', 0, at, level === 1 ? 0.35 : 0.5, lay.tops, { rate: 1.35 + (s % 3) * 0.12 });
    if (level === 3 && step - levelSince > 0 && bar % 4 === 0 && s === 0) hit('crash', 0, time, 0.4, lay.drums);

    // The melody carries overdrive. In a long swarm it creeps in quietly.
    if (level === 3 || (level === 2 && bar % 8 >= 4)) {
      const i = lead[step % 32];
      if (i != null) {
        let length = 1;
        while (length < 8 && lead[(step + length) % 32] == null) length++;
        const midi = chordTone(chord, i) + 24;
        hit('lead', 0, at, 0.75, lay.lead, { rate: 2 ** ((midi - BASE.lead) / 12), length: sixteenth * length * 0.92 });
      }
    }
  }

  function tick() {
    if (stopped) return;
    const now = ctx.currentTime;
    // The page froze for a moment: rejoin on the grid instead of cramming in the missed notes
    while (nextTime < now - 0.02) { nextTime += beat() / 4; step++; }
    while (nextTime < now + LOOKAHEAD) {
      schedule(nextTime);
      nextTime += beat() / 4;
      step++;
    }
  }

  function dispose() {
    for (const [source, release] of [...playing]) { source.stop(); release(); }
    drift.stop();
    for (const node of fixed) node.disconnect();
  }
  function fade(time) {
    for (const { gain } of [out, toEcho]) {
      gain.cancelScheduledValues(ctx.currentTime);
      gain.setTargetAtTime(0, ctx.currentTime, time);
    }
  }
  function stop(now = false) {
    if (stopped) return;
    stopped = true;
    fade(0.28);
    if (now) dispose(); else mix.later(ctx.currentTime + 2, dispose);
  }

  return {
    tick, stop,
    hurry() { fade(0.06); }, // the next piece wants to start: finish the fade-out sooner
    setIntensity(n) { wantedLevel = n; },
    setBiome(n) { wantedBiome = n; },
    root: () => land.root,
  };
}
