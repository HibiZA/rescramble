// Small sample-by-sample synth kit. It renders the cached sounds, so it never runs while a sound plays.
export const RATE = 48000;
const TAU = Math.PI * 2;

export const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const db = d => Math.pow(10, d / 20);
export const hz = midi => 440 * Math.pow(2, (midi - 69) / 12);
export const dec = (t, tau) => Math.exp(-t / tau);
// A pitch or cutoff that falls (or climbs) from one value and settles on another
export const glide = (t, from, to, tau) => to + (from - to) * Math.exp(-t / tau);
// Rises to 1 over `rise` seconds, then decays
export const swell = (t, rise, tau) => (t < rise ? Math.sin(t / rise * Math.PI / 2) ** 2 : Math.exp(-(t - rise) / tau));

// Seeded white noise, -1..1, so every build of a sound is identical
export function noise(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1;
  };
}

export function sine(phase = 0) {
  let p = phase;
  return (freq, fm = 0) => {
    p += freq / RATE;
    if (p >= 1) p -= 1;
    return Math.sin(TAU * p + fm);
  };
}

// Smooths the jump of a saw or square so it does not alias into harsh overtones
function blep(p, d) {
  if (p < d) { const x = p / d; return x + x - x * x - 1; }
  if (p > 1 - d) { const x = (p - 1) / d; return x * x + x + x + 1; }
  return 0;
}
export function saw(phase = 0) {
  let p = phase;
  return freq => {
    const d = freq / RATE;
    p += d;
    if (p >= 1) p -= 1;
    return 2 * p - 1 - blep(p, d);
  };
}
export function pulse(phase = 0) {
  let p = phase;
  return (freq, width = 0.5) => {
    const d = freq / RATE;
    p += d;
    if (p >= 1) p -= 1;
    const q = p + 1 - width >= 1 ? p - width : p + 1 - width;
    return (p < width ? 1 : -1) + blep(p, d) - blep(q, d) - (2 * width - 1);
  };
}

// State variable filter: run() once per sample, then read lp, bp or hp
export class Filter {
  constructor() { this.a = this.b = this.lp = this.bp = this.hp = this.g = this.wait = 0; }
  run(x, freq, q = 0.7) {
    // tan is slow, and a cutoff hardly moves within 12 samples
    if (this.wait-- <= 0) { this.g = Math.tan(Math.PI * Math.min(freq, RATE * 0.45) / RATE); this.wait = 11; }
    const g = this.g, k = 1 / q;
    const a1 = 1 / (1 + g * (g + k)), v3 = x - this.b;
    const v1 = a1 * (this.a + g * v3), v2 = this.b + g * v1;
    this.a = 2 * v1 - this.a;
    this.b = 2 * v2 - this.b;
    this.lp = v2;
    this.bp = k * v1;
    this.hp = x - k * v1 - v2;
    return this;
  }
}

// Random sparks through a ringing filter: debris, embers, electricity
export function crackle(seed, freq, q) {
  const n = noise(seed), f = new Filter();
  return chance => {
    const hit = Math.abs(n()) < chance ? n() * 14 : 0;
    return f.run(hit, freq, q).bp;
  };
}

// voice(channel) returns a function of time. Channels get their own noise, which makes a sound wide.
// A generator that pauses every few thousand samples, so long sounds can be built between frames.
export function* render(seconds, channels, voice, { loop = false, rate = RATE } = {}) {
  const length = Math.round(seconds * RATE);
  const data = [];
  let peak = 1e-9;
  for (let c = 0; c < channels; c++) {
    const out = new Float32Array(length), f = voice(c);
    // One-pole high pass: no DC offset and no rumble below hearing
    let x1 = 0, y1 = 0;
    for (let i = 0; i < length; i++) {
      if (i % 2400 === 2399) yield;
      const x = f(i / RATE);
      if (loop) out[i] = x;
      else { y1 = 0.9975 * (y1 + x - x1); x1 = x; out[i] = y1; }
    }
    if (!loop) {
      const fadeIn = 20, fadeOut = Math.min(length >> 2, 9600);
      for (let i = 0; i < fadeIn; i++) out[i] *= i / fadeIn;
      for (let i = 0; i < fadeOut; i++) out[length - 1 - i] *= (i / fadeOut) ** 2;
    }
    for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(out[i]));
    data.push(out);
  }
  const buffer = new AudioBuffer({ length, numberOfChannels: channels, sampleRate: rate });
  data.forEach((out, c) => {
    for (let i = 0; i < length; i++) out[i] /= peak;
    buffer.copyToChannel(out, c);
  });
  return buffer;
}
