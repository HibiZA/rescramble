// Every repeated sound, rendered once into a buffer and then only replayed.
// Entry: [variants, seconds, channels, variant => channel => time => sample]
import { RATE, hz, dec, glide, swell, noise, sine, saw, pulse, Filter, crackle, render, lerp, clamp } from './dsp.js';

const { tanh, sin, PI, min, max, floor } = Math;
const seed = (id, v, c) => id * 1000 + v * 10 + c + 1;

// Notes the pitched samples were recorded at
export const BASE = { chime: 72, stab: 60, bass: 36, arp: [60, 76], lead: 72, pad: 57, confirm: 48, rise: 60, horn: 60, radio: 81, curse: 48 };

// ── Building blocks ──
function blast(id, v, c, { sub = 118, floorHz = 37, body = 0.26, air = 0.3, bright = 5200, drive = 1.9 }) {
  const n = noise(seed(id, v, c)), low = sine(), knock = sine(), f = new Filter(), hp = new Filter(), g = new Filter();
  const sparks = crackle(seed(id + 50, v, c), 1500 + v * 330 + c * 170, 5);
  const tune = 1 + (v - 2) * 0.05;
  return t => {
    const crack = hp.run(n(), 1900).hp * dec(t, 0.009) * 0.9;
    const boom = low(glide(t, sub, floorHz, 0.075) * tune) * dec(t, body) * 0.62;
    const punch = knock(glide(t, 420, 125, 0.03) * tune) * dec(t, 0.07) * 0.8;
    const white = n();
    const fire = f.run(white, glide(t, bright, 420, 0.14), 0.8).lp * (dec(t, 0.05) * 1.2 + dec(t, air) * 0.9);
    // The roar small speakers can still play
    const roar = g.run(white, glide(t, 900, 300, 0.2) * tune, 1.1).bp * dec(t, air * 0.9) * 1.7;
    const debris = sparks(0.0022 * dec(t, 0.5)) * min(1, t * 14) * dec(t, 0.45) * 0.5;
    return tanh((crack + boom + punch + fire + roar) * drive) * 0.8 + debris;
  };
}

// Struck metal: partials that do not line up, like a real plate
function metal(freqs, taus, gains) {
  const o = freqs.map((_, i) => sine(i * 0.13));
  return t => { let s = 0; for (let i = 0; i < o.length; i++) s += o[i](freqs[i]) * dec(t, taus[i]) * gains[i]; return s; };
}

// Time since the last of `times` (ascending) that has passed, and which one it was
function since(times, t) {
  let i = times.length - 1;
  while (i > 0 && t < times[i]) i--;
  return [t - times[i], i];
}

const SOUNDS = {
  // ── Player ──
  shoot: [6, 0.14, 2, v => c => {
    const n = noise(seed(1, v, c)), body = sine(), snap = sine(), f = new Filter(), lp = new Filter();
    const side = (v + c) % 2 ? 0.66 : 1, tune = 1 + (v - 2.5) * 0.02;
    return t => {
      const thump = body(glide(t, 430, 98, 0.012) * tune) * dec(t, 0.032) * 1.3;
      const zip = snap(glide(t, 1650, 420, 0.013) * tune) * dec(t, 0.015) * 0.34;
      const air = f.run(n(), glide(t, 3600, 650, 0.02), 0.9).bp * dec(t, 0.02);
      return lp.run(tanh((thump + zip + air) * 1.5), 5600).lp * side;
    };
  }],
  // Every second shot of very fast fire: only the tick
  shootLight: [4, 0.07, 2, v => c => {
    const n = noise(seed(2, v, c)), body = sine(), f = new Filter();
    const side = (v + c) % 2 ? 1 : 0.66;
    return t => (body(glide(t, 380, 150, 0.01)) * dec(t, 0.014) + f.run(n(), glide(t, 2600, 800, 0.014), 1).bp * dec(t, 0.012) * 1.1) * side;
  }],
  rocket: [3, 0.95, 2, v => c => {
    const n = noise(seed(3, v, c)), thud = sine(), growl = saw(c * 0.3), f = new Filter(), g = new Filter();
    return t => {
      const kick = thud(glide(t, 170, 46, 0.05)) * dec(t, 0.11) * 0.8;
      const jet = f.run(n(), t < 0.12 ? lerp(420, 2300, t / 0.12) : glide(t - 0.12, 2300, 380, 0.22), 1.1).bp * swell(t, 0.07, 0.2) * 2.2;
      const burn = g.run(growl(glide(t, 92, 58, 0.3) * (1 + c * 0.008)), 620, 1).lp * swell(t, 0.05, 0.18) * 0.6;
      return tanh((kick + jet + burn) * 1.5);
    };
  }],
  playerHit: [2, 0.95, 2, v => c => {
    const n = noise(seed(4, v, c)), sub = sine(), a = saw(), b = saw(0.4), f = new Filter(), lp = new Filter();
    const hull = metal([311, 487, 742, 1130, 1710], [0.3, 0.24, 0.16, 0.1, 0.06], [0.5, 0.5, 0.42, 0.34, 0.22]);
    return t => {
      const slam = sub(glide(t, 150, 42, 0.045)) * dec(t, 0.2) * 0.9;
      const crunch = f.run(n(), glide(t, 6200, 500, 0.06), 0.8).lp * (dec(t, 0.045) * 2 + dec(t, 0.16) * 0.9);
      // Two saws a semitone apart: the "something is wrong" part
      const alarm = lp.run(a(233) + b(247), glide(t, 2600, 700, 0.12), 1.4).lp * swell(t, 0.012, 0.17) * 0.6;
      return tanh((slam + crunch + hull(t) * 0.8 + alarm) * 1.3);
    };
  }],
  shield: [2, 0.9, 2, v => c => {
    const n = noise(seed(5, v, c)), car = sine(), mod = sine(), hi = sine(c * 0.25), sub = sine(), f = new Filter();
    return t => {
      const m = mod(587 * 1.41) * 2.6 * dec(t, 0.12);
      const dome = car(glide(t, 440, 587, 0.05), m) * swell(t, 0.008, 0.2) * 0.8;
      const ring = hi(1174 + c * 3) * swell(t, 0.02, 0.26) * 0.28;
      const wash = f.run(n(), glide(t, 900, 3400, 0.12), 1.6).bp * swell(t, 0.03, 0.12) * 0.6;
      return tanh(dome + ring + wash + sub(glide(t, 190, 70, 0.03)) * dec(t, 0.09) * 0.9);
    };
  }],
  bomb: [1, 2.6, 2, v => c => {
    const boom = blast(6, v, c, { sub: 190, floorHz: 30, body: 0.62, air: 0.6, bright: 8800, drive: 2.1 });
    const n = noise(seed(7, v, c)), f = new Filter(), o = saw(c * 0.5), g = new Filter();
    return t => {
      const wave = f.run(n(), glide(t, 200, 2600, 0.5), 2.4).bp * swell(t, 0.28, 0.42) * 0.7;
      const drop = g.run(o(glide(t, 260, 34, 0.2) * (1 + c * 0.01)), glide(t, 2200, 160, 0.25), 1.2).lp * dec(t, 0.4) * 0.5;
      return boom(t) + wave + drop;
    };
  }],
  denied: [1, 0.3, 1, () => () => {
    const a = pulse(), b = pulse(0.3), f = new Filter(), sub = sine();
    return t => {
      const gate = t < 0.085 ? swell(t, 0.004, 0.045) : swell(t - 0.085, 0.004, 0.05) * (t >= 0.085 ? 1 : 0);
      const freq = t < 0.085 ? 155 : 116;
      return f.run(a(freq, 0.4) + b(freq * 1.008, 0.4), 640, 1).lp * gate + sub(freq / 2) * gate * 0.5;
    };
  }],
  // Air tearing past your ear: bright to dark in a flash, with a falling whistle
  // Air folding round the wings: two swells, the way a roll passes each ear
  roll: [3, 0.55, 2, v => c => {
    const n = noise(seed(71, v, c)), low = sine(), f = new Filter(), g = new Filter();
    const tune = 1 + (v - 1) * 0.07, late = c * 0.09;
    return t => {
      const white = n(), s = max(0, t - late);
      const first = f.run(white, s < 0.13 ? lerp(380, 2500, s / 0.13) * tune : glide(s - 0.13, 2500, 320, 0.13) * tune, 1.6).bp * swell(s, 0.1, 0.11) * 2.1;
      const second = g.run(white, 820 * tune + 420 * sin(s * 34), 1.4).bp * swell(max(0, s - 0.12), 0.08, 0.1) * 1.3;
      return tanh((first + second + low(glide(t, 150, 62, 0.12)) * swell(t, 0.05, 0.12) * 0.5) * 1.3) * min(1, (0.55 - t) * 30);
    };
  }],
  // A struck blade over a short deep knock
  perfect: [2, 1.1, 2, v => c => {
    const n = noise(seed(72, v, c)), knock = sine(), hp = new Filter();
    const blade = metal([1187, 1893, 2741, 3967, 5310].map(f => f * (1 + v * 0.03 + c * 0.0015)), [0.42, 0.3, 0.2, 0.13, 0.08], [0.36, 0.28, 0.22, 0.16, 0.12]);
    return t => tanh((knock(glide(t, 260, 58, 0.04)) * dec(t, 0.1) * 0.9 + blade(t) + hp.run(n(), 4200).hp * dec(t, 0.012) * 0.7) * 1.3) * 0.85 * min(1, (1.1 - t) * 30);
  }],
  graze: [4, 0.4, 2, v => c => {
    const n = noise(seed(8, v, c)), w = sine(), w2 = sine(), f = new Filter(), g = new Filter();
    const tune = 1 + (v - 1.5) * 0.07, late = c * 0.004;
    return t => {
      const e = swell(max(0, t - late), 0.035, 0.05);
      const tear = f.run(n(), glide(max(0, t - 0.03), 4600, 900, 0.06) * tune, 2).bp * e * 1.7;
      const breath = g.run(n(), 1100, 0.8).bp * swell(t, 0.05, 0.09) * 0.7;
      const freq = glide(max(0, t - 0.03), 2300, 1150, 0.05) * tune;
      return tanh(tear + breath + (w(freq) + w2(freq * 1.5) * 0.4) * e * 0.42);
    };
  }],
  fuel: [1, 0.6, 2, () => c => {
    const n = noise(seed(9, 0, c)), o = sine(), o2 = sine(), f = new Filter(), bub = sine();
    return t => {
      const freq = lerp(170, 560, min(1, t / 0.2) ** 1.4);
      const fill = (o(freq) + o2(freq * 2) * 0.3) * swell(t, 0.03, 0.14) * (1 + 0.35 * sin(t * PI * 2 * 19));
      const gas = f.run(n(), glide(t, 500, 3000, 0.12), 2).bp * swell(t, 0.1, 0.09) * 0.8;
      return tanh((fill + gas + bub(glide(t, 90, 160, 0.06)) * dec(t, 0.09)) * 1.2);
    };
  }],
  fuelWarning: [1, 0.42, 1, () => () => {
    const a = pulse(), b = saw(), f = new Filter(), sub = sine();
    return t => {
      const second = t >= 0.15, u = second ? t - 0.15 : t, freq = second ? 466 : 587;
      const gate = min(1, u / 0.005) * (u < 0.09 ? 1 : dec(u - 0.09, second ? 0.04 : 0.014));
      return (f.run(a(freq, 0.35) + b(freq * 1.005) * 0.6, 2100, 1.3).lp + sub(freq / 2) * 0.7) * gate;
    };
  }],
  lock: [1, 0.05, 1, () => () => {
    const a = sine(), b = sine();
    return t => (a(1900) + b(2850) * 0.4) * swell(t, 0.002, 0.007);
  }],

  // ── World ──
  hit: [5, 0.11, 1, v => () => {
    const n = noise(seed(12, v, 0)), o = sine(), f = new Filter(), tune = 1 + (v - 2) * 0.07;
    return t => tanh((o(glide(t, 520, 170, 0.012) * tune) * dec(t, 0.02) * 1.2 + f.run(n(), glide(t, 3400, 900, 0.015) * tune, 1.2).bp * dec(t, 0.014) * 1.3) * 1.3);
  }],
  armorHit: [4, 0.32, 1, v => () => {
    const n = noise(seed(13, v, 0)), o = sine(), hp = new Filter(), k = 1 + (v - 1.5) * 0.06;
    const plate = metal([640 * k, 1013 * k, 1567 * k, 2390 * k, 3310 * k], [0.085, 0.07, 0.05, 0.035, 0.02], [0.6, 0.55, 0.5, 0.32, 0.2]);
    return t => tanh(plate(t) + o(glide(t, 260, 120, 0.02)) * dec(t, 0.03) * 0.8 + hp.run(n(), 2600).hp * dec(t, 0.004) * 0.5);
  }],
  explosion: [5, 1.5, 2, v => c => blast(14, v, c, {})],
  // Extra weight under a pile of explosions or a boss
  boom: [2, 2.0, 2, v => c => blast(15, v, c, { sub: 96, floorHz: 31, body: 0.5, air: 0.55, bright: 2600, drive: 2.2 })],
  zap: [4, 0.3, 2, v => c => {
    const n = noise(seed(16, v, c)), o = saw(), m = sine(), f = new Filter(), spit = crackle(seed(17, v, c), 3200, 2);
    let hold = 0, next = 0;
    return t => {
      // The arc jumps to a new random pitch every few milliseconds
      if (t >= next) { hold = 0.5 + 0.5 * n(); next = t + 0.004 + 0.012 * (0.5 + 0.5 * n()); }
      const arc = o(glide(t, 900, 170, 0.08) * (0.7 + hold * 1.5)) * (0.35 + hold * 0.65);
      const buzz = 0.65 + 0.35 * m(118);
      return tanh((f.run(arc + n() * 0.35, glide(t, 4800, 1500, 0.08), 1.2).bp * 1.6 * buzz + spit(0.02 * dec(t, 0.09)) * 0.5) * swell(t, 0.002, 0.065) * 1.6);
    };
  }],
  // Hollow plasma "pyow", lower and rounder than your own gun
  enemyShoot: [3, 0.34, 1, v => () => {
    const n = noise(seed(18, v, 0)), car = sine(), mod = sine(), f = new Filter(), k = 1 + (v - 1) * 0.07;
    return t => {
      const freq = glide(t, 760, 175, 0.055) * k;
      const tone = car(freq, mod(freq * 0.5) * 2.8 * dec(t, 0.07)) * swell(t, 0.004, 0.075);
      return tanh((tone + f.run(n(), freq * 2.4, 2).bp * dec(t, 0.035) * 0.8) * 1.3);
    };
  }],
  flyby: [3, 0.85, 2, v => c => {
    const n = noise(seed(19, v, c)), e = saw(c * 0.4), e2 = saw(0.2), f = new Filter(), g = new Filter(), sub = sine();
    const k = 1 + (v - 1) * 0.12, peak = 0.15;
    return t => {
      const drop = 1 / (1 + Math.exp((t - peak) * 24)); // 1 before it passes you, 0 after
      const amp = t < peak ? (t / peak) ** 2.2 : dec(t - peak, 0.14);
      const wind = f.run(n(), (620 + 2300 * drop) * k, 0.9).bp * 2.4;
      const hum = (118 + 74 * drop) * k;
      const motor = g.run(e(hum) + e2(hum * 1.013), 700 + 1200 * drop, 1.2).lp * 0.6;
      return tanh((wind + motor + sub(46 + 30 * drop) * 0.3) * 1.3) * amp;
    };
  }],
  // Huge low brass, the kind that means trouble
  brass: [1, 1.5, 2, () => c => {
    const o = [saw(0), saw(0.3), saw(0.6), saw(0.8)], sub = sine(), f = new Filter(), g = new Filter(), n = noise(seed(20, 0, c));
    const r = [1, 1.006 + c * 0.003, 2.003, 1.498 - c * 0.003];
    return t => {
      const pitch = hz(38) * (1 - 0.03 * dec(t, 0.05));
      let s = 0;
      for (let i = 0; i < 4; i++) s += o[i](pitch * r[i]);
      const cut = 420 + 3600 * swell(t, 0.09, 0.36);
      const amp = min(1, t / 0.02) * (t < 0.5 ? 1 : dec(t - 0.5, 0.26));
      return tanh((f.run(s * 0.42, cut, 1.3).lp + g.run(n(), 900, 1).bp * dec(t, 0.05) * 0.6 + sub(pitch) * 0.35) * 2.2) * amp;
    };
  }],

  // ── Musical cues, replayed at the pitch the music is in ──
  chime: [1, 1.5, 2, () => c => {
    const f = hz(BASE.chime), a = sine(), ma = sine(), b = sine(c * 0.2), d = sine(), n = noise(seed(21, 0, c)), hp = new Filter();
    return t => a(f, ma(f * 2) * 1.5 * dec(t, 0.1)) * dec(t, 0.3)
      + b(f * 2.003 + c) * dec(t, 0.2) * 0.32 + d(f * 4.02) * dec(t, 0.06) * 0.2
      + hp.run(n(), 3000).bp * dec(t, 0.005) * 0.5;
  }],
  stab: [1, 0.9, 2, () => c => {
    const f = hz(BASE.stab), det = [0.991, 0.996, 1, 1.0045, 1.0095], o = det.map((_, i) => saw((i * 0.37 + c * 0.21) % 1)), lp = new Filter();
    return t => {
      let s = 0;
      for (let i = 0; i < 5; i++) s += o[i](f * (c ? 2 - det[i] : det[i]));
      return tanh(lp.run(s * 0.3, 380 + 4600 * dec(t, 0.12), 1).lp * 1.5) * swell(t, 0.004, 0.2);
    };
  }],
  tick: [1, 0.12, 1, () => () => {
    const n = noise(77), a = sine(), b = sine(), f = new Filter();
    return t => a(660) * swell(t, 0.002, 0.02) + b(glide(t, 300, 160, 0.01)) * dec(t, 0.012) * 0.9 + f.run(n(), 2400, 1).bp * dec(t, 0.004);
  }],
  // Power gathers for a quarter second and bursts open
  overdrive: [1, 2.4, 2, () => c => {
    const boom = blast(22, 0, c, { sub: 150, floorHz: 36, body: 0.5, air: 0.5, bright: 9000, drive: 1.8 });
    const n = noise(seed(23, 0, c)), f = new Filter(), g = new Filter(), o = [0, 1, 2, 3, 4].map(i => saw((i * 0.31 + c * 0.17) % 1));
    const r = [1, 1.4983, 2, 2.9966, 4];
    return t => {
      let s = 0;
      const bend = 1 - 0.5 * dec(t, 0.07);
      for (let i = 0; i < 5; i++) s += o[i](hz(50) * r[i] * bend * (1 + (i - 2) * 0.002 * (c ? -1 : 1)));
      const chord = g.run(s * 0.3, 300 + 6500 * swell(t, 0.3, 0.45), 1.2).lp * swell(t, 0.05, 0.6);
      return boom(t) * 0.75 + tanh(chord * 1.5) * 0.75 + f.run(n(), glide(t, 700, 7000, 0.35), 1.5).bp * swell(t, 0.35, 0.3) * 0.4;
    };
  }],
  powerDown: [1, 1.0, 2, () => c => {
    const a = saw(), b = saw(c * 0.5), f = new Filter(), sub = sine();
    return t => {
      const p = glide(t, 392, 55, 0.18);
      return tanh((f.run(a(p) + b(p * 1.01), glide(t, 3200, 160, 0.16), 1.6).lp * 0.8 + sub(p / 2) * 0.6) * 1.2) * swell(t, 0.006, 0.3);
    };
  }],

  // ── Hangar and salvage ──
  // Two bits of scrap knocking together
  clink: [4, 0.2, 1, v => () => {
    const n = noise(seed(80, v, 0)), body = sine(), f = new Filter(), k = 1 + (v - 1.5) * 0.045, gap = 0.03 + v * 0.005;
    const plate = tune => metal([1180, 1870, 2790, 4020].map(x => x * k * tune), [0.045, 0.034, 0.02, 0.01], [0.6, 0.46, 0.26, 0.12]);
    const first = plate(1), second = plate(1.19);
    return t => first(t) + (t < gap ? 0 : second(t - gap) * 0.6) + body(590 * k) * dec(t, 0.018) * 0.5 + f.run(n(), 2600, 1).bp * dec(t, 0.003) * 0.4;
  }],
  // A servo slides a part home: three teeth, then the bolt falls
  latch: [2, 0.6, 2, v => c => {
    const n = noise(seed(81, v, c)), servo = pulse(c * 0.2), bolt = sine(), tooth = sine(), f = new Filter(), g = new Filter();
    const plate = metal([196, 412, 655, 1040, 1610].map(x => x * (1 + v * 0.05 + c * 0.002)), [0.14, 0.11, 0.08, 0.05, 0.03], [0.5, 0.46, 0.4, 0.28, 0.16]);
    const teeth = [0, 0.055, 0.105], home = 0.16;
    return t => {
      const [u] = since(teeth, t), s = t - home;
      const slide = f.run(servo(lerp(88, 190, min(1, t / home)), 0.35), 780, 1.6).bp * min(1, t / 0.02) * (s < 0 ? 1 : dec(s, 0.008)) * 0.3;
      const click = (tooth(1320) * dec(u, 0.006) + g.run(n(), 2300, 1.2).bp * dec(u, 0.005)) * 0.42 * (s < 0 ? 1 : dec(s, 0.004));
      const thud = s < 0 ? 0 : (bolt(glide(s, 215, 64, 0.028)) * dec(s, 0.085) * 1.1 + plate(s) * 0.55 + n() * dec(s, 0.004) * 0.4) * min(1, s * 2000);
      return tanh((slide + click + thud) * 1.3);
    };
  }],
  // Warm brass that bends up a fourth into its note
  rise: [1, 1.2, 2, () => c => {
    const f = hz(BASE.rise), det = [0.993, 0.998, 1.003, 1.008], o = det.map((_, i) => saw((i * 0.31 + c * 0.23) % 1)), low = sine(), lp = new Filter();
    return t => {
      const pitch = f * 2 ** (-5 / 12 * (1 - swell(min(t, 0.3), 0.3, 1)));
      let s = 0;
      for (let i = 0; i < 4; i++) s += o[i](pitch * (c ? 2 - det[i] : det[i]));
      return tanh((lp.run(s * 0.3, 380 + 1900 * swell(t, 0.32, 0.3), 0.8).lp + low(pitch) * 0.35) * 1.3) * swell(t, 0.26, 0.24);
    };
  }],
  // Six clicks of a ratchet, then a short bead of weld
  repair: [2, 0.8, 2, v => c => {
    const n = noise(seed(82, v, c)), hum = saw(c * 0.3), knock = sine(), pawl = sine(), pawl2 = sine(), f = new Filter(), g = new Filter();
    const spit = crackle(seed(83, v, c), 2900, 2.5), clicks = [0, 0.062, 0.12, 0.174, 0.224, 0.27], from = 0.35, to = 0.62;
    let hold = 0, next = 0;
    return t => {
      const [u, i] = since(clicks, t), k = 1 + i * 0.025 + v * 0.04;
      const ratchet = (pawl(1540 * k) * dec(u, 0.009) * 0.6 + pawl2(2470 * k) * dec(u, 0.006) * 0.35 + knock(330 * k) * dec(u, 0.013) * 0.8 + g.run(n(), 2600, 1).bp * dec(u, 0.004) * 0.7) * (0.75 + i * 0.05);
      if (t < from) return ratchet;
      if (t >= next) { hold = 0.5 + 0.5 * n(); next = t + 0.003 + 0.009 * (0.5 + 0.5 * n()); }
      const gate = min(1, (t - from) / 0.012) * (t < to ? 1 : dec(t - to, 0.03));
      const arc = f.run((hum(118) * 0.8 + n() * 0.7) * (0.25 + hold * 0.75), 1900 + 900 * hold, 0.9).bp;
      return ratchet + tanh((arc * 1.1 + spit(0.012) * 0.45) * 1.3) * gate * 0.95;
    };
  }],
  // Cards riffled from hand to hand and tapped square
  shuffle: [2, 0.42, 2, v => c => {
    const n = noise(seed(84, v, c)), tap = sine(), f = new Filter(), g = new Filter();
    const flicks = [0, 0.042, 0.08, 0.114, 0.145, 0.173, 0.199, 0.223, 0.246], end = 0.3;
    return t => {
      const [u, i] = since(flicks, t), s = t - end, white = n();
      const side = (i + c) % 2 ? 0.55 : 1;
      const flick = f.run(white, (1700 + i * 170 + v * 160) * (1 + u * 9), 1.1).bp * swell(u, 0.005, 0.008) * side * (0.6 + i * 0.045);
      const pack = s < 0 ? 0 : tap(glide(s, 330, 150, 0.012)) * dec(s, 0.022) * 0.7 + g.run(white, 1300, 0.9).bp * swell(s, 0.001, 0.012) * 0.8;
      return flick + pack;
    };
  }],
  // Root, then fifth: a low, round yes
  confirm: [1, 0.55, 2, () => c => {
    const f = hz(BASE.confirm), a = sine(), b = saw(c * 0.3), d = sine(), knock = sine(), lp = new Filter();
    return t => {
      const up = t >= 0.09, u = up ? t - 0.09 : t, freq = up ? f * 1.4983 : f;
      const gate = up ? max(dec(0.09, 0.09) * dec(u, 0.02), swell(u, 0.006, 0.1)) : swell(t, 0.006, 0.09);
      return tanh((a(freq) * 0.8 + d(freq * 2) * 0.3 + lp.run(b(freq), 420 + 900 * dec(u, 0.05), 0.8).lp * 0.55) * gate * 1.2) + knock(glide(t, 260, 110, 0.012)) * dec(t, 0.02) * 0.4;
    };
  }],
  // Clamps hiss, the turbine winds up, then the ship tears past and is gone
  launch: [1, 1.7, 2, () => c => {
    const n = noise(seed(85, 0, c)), a = saw(c * 0.4), b = saw(0.3), whine = sine(), sub = sine(), f = new Filter(), g = new Filter(), h = new Filter();
    const pass = 0.76;
    return t => {
      const k = min(1, t / pass), white = n(), drop = 0.62 + 0.38 / (1 + Math.exp((t - pass - 0.03) * 30));
      const amp = t < pass ? 0.16 + 0.84 * k ** 2.2 : dec(t - pass, 0.16);
      const pitch = 48 * 3.1 ** k * drop;
      const motor = g.run(a(pitch * (1 + c * 0.006)) + b(pitch * 1.5), 260 + 1500 * k * k * drop, 1.1).lp * 0.55;
      const wind = f.run(white, t < pass ? 320 + 2300 * k ** 3 : glide(t - pass, 2620, 380, 0.11), 1).bp * 2.1;
      const steam = h.run(white, 2400, 0.8).bp * swell(t, 0.03, 0.09) * 0.34;
      return tanh((motor + wind + sub(pitch * 0.75) * 0.5 + whine(pitch * 9) * 0.07) * 1.3) * amp + steam;
    };
  }],
  // Four coughs of a dying engine, nothing, and then it catches
  secondWind: [1, 1.8, 2, () => c => {
    const n = noise(seed(86, 0, c)), cough = saw(c * 0.2), a = saw(c * 0.35), b = saw(0.6), f = new Filter(), g = new Filter();
    const bang = blast(87, 2, c, { sub: 140, floorHz: 40, body: 0.19, air: 0.17, bright: 4600, drive: 1.7 });
    const coughs = [0, 0.1, 0.17, 0.3], loud = [0.8, 0.6, 0.66, 0.36], back = 0.66;
    return t => {
      if (t < back) {
        const [u, i] = since(coughs, t);
        return tanh((f.run(cough(glide(u, 86 - i * 8, 44, 0.04)) + n() * 0.7, glide(u, 1700, 260, 0.03), 1).lp * 1.6) * 1.4) * swell(u, 0.007, 0.024) * loud[i];
      }
      const s = t - back, pitch = glide(s, 46, 132, 0.16);
      const surge = tanh(g.run(a(pitch * (1 + c * 0.007)) + b(pitch * 1.5), 300 + 2300 * swell(s, 0.16, 0.24), 1.2).lp * 0.95) * swell(s, 0.1, 0.18);
      return bang(s) * 0.62 + surge * 0.7;
    };
  }],
  // A held brass section for the fanfare
  horn: [1, 2.8, 2, () => c => {
    const f = hz(BASE.horn), det = [0.992, 0.997, 1, 1.0035, 1.008], o = det.map((_, i) => saw((i * 0.33 + c * 0.19) % 1)), body = sine(), lp = new Filter(), vib = sine();
    return t => {
      let s = 0;
      const wob = 1 + 0.003 * vib(5) * min(1, t * 1.5);
      for (let i = 0; i < 5; i++) s += o[i](f * wob * (c ? 2 - det[i] : det[i]));
      return tanh((lp.run(s * 0.26, 600 + 2300 * swell(t, 0.045, 0.7), 0.7).lp + body(f * wob) * 0.25) * 1.2) * min(1, t / 0.014) * dec(t, 1.05);
    };
  }],

  // ── Drums ──
  kick: [1, 0.42, 1, () => () => {
    const o = sine(), n = noise(31), f = new Filter();
    return t => tanh((o(47 + 150 * dec(t, 0.022) + 260 * dec(t, 0.004)) * dec(t, 0.13) * 1.5 + f.run(n(), 2800, 1).bp * dec(t, 0.004) * 0.6) * 1.5);
  }],
  snare: [2, 0.42, 2, v => c => {
    const n = noise(seed(32, v, c)), a = sine(), b = sine(), f = new Filter(), g = new Filter();
    return t => {
      const claps = t < 0.022 ? 0.4 + 0.6 * dec(t % 0.0105, 0.004) : 1;
      return tanh((a(glide(t, 300, 182, 0.012)) * dec(t, 0.055) * 0.9 + b(331) * dec(t, 0.03) * 0.35
        + g.run(f.run(n(), 900).hp, 7400).lp * dec(t, 0.085) * claps * 0.95) * 1.4);
    };
  }],
  rim: [1, 0.12, 1, () => () => {
    const n = noise(33), f = new Filter(), a = sine();
    return t => f.run(n(), 1750, 5).bp * dec(t, 0.016) * 2 + a(820) * dec(t, 0.011) * 0.6;
  }],
  hat: [3, 0.09, 1, v => () => {
    const n = noise(seed(34, v, 0)), f = new Filter(), g = new Filter();
    return t => g.run(f.run(n(), 6800 + v * 500, 0.9).hp, 12500).lp * dec(t, 0.014 + v * 0.004);
  }],
  openHat: [1, 0.34, 2, () => c => {
    const n = noise(seed(35, 0, c)), f = new Filter(), g = new Filter();
    return t => g.run(f.run(n(), 6200, 0.9).hp, 12000).lp * swell(t, 0.002, 0.075);
  }],
  crash: [1, 2.2, 2, () => c => {
    const n = noise(seed(36, 0, c)), f = new Filter(), g = new Filter();
    const m = metal([3170, 4210, 5370, 6830], [0.5, 0.4, 0.35, 0.3], [0.12, 0.1, 0.1, 0.08]);
    return t => (g.run(f.run(n(), 3400).hp, glide(t, 12000, 5000, 0.5)).lp + m(t)) * (dec(t, 0.06) * 0.5 + dec(t, 0.5) * 0.6);
  }],
  tom: [1, 0.5, 1, () => () => {
    const o = sine(), n = noise(37), f = new Filter();
    return t => tanh((o(glide(t, 210, 104, 0.05)) * dec(t, 0.13) * 1.3 + f.run(n(), 1200).lp * dec(t, 0.012) * 0.7) * 1.4);
  }],

  // ── Instruments, one flavour per landscape ──
  bass: [4, 0.75, 1, v => () => {
    const f = hz(BASE.bass), a = saw(), b = saw(0.5), s = sine(), m = sine(), p = pulse(), lp = new Filter(), lfo = sine();
    if (v === 1) return t => tanh((s(f, m(f * 2) * 1.7 * dec(t, 0.09)) + lp.run(a(f), 260 + 1100 * dec(t, 0.07)).lp * 0.7) * 1.3) * dec(t, 0.5);
    if (v === 2) return t => lp.run(tanh((a(f) + p(f * 1.006, 0.4) * 0.8 + s(f) * 0.3) * 2.6), 380 + 3000 * dec(t, 0.1), 1.3).lp * dec(t, 0.45);
    if (v === 3) return t => tanh((lp.run(a(f) + p(f * 0.996, 0.3) * 0.7, 420 + 900 * (0.5 + 0.5 * lfo(16.3)) + 1200 * dec(t, 0.05), 3).lp + s(f) * 0.45) * 1.4) * dec(t, 0.45);
    return t => tanh((lp.run(a(f) + b(f * 1.007), 240 + 2300 * dec(t, 0.085), 1.5).lp + s(f) * 0.4) * 1.5) * dec(t, 0.45);
  }],
  // Variant = landscape * 2 + register
  arp: [8, 0.7, 1, v => () => {
    const f = hz(BASE.arp[v % 2]), biome = v >> 1, a = saw(), b = saw(0.4), s = sine(), m = sine(), p = pulse(), lp = new Filter(), lfo = sine();
    if (biome === 1) return t => s(f, m(f * 3.01) * 1.3 * dec(t, 0.05)) * dec(t, 0.19);
    if (biome === 2) return t => lp.run(tanh((p(f, 0.32) + a(f * 1.008)) * 1.6), 700 + 4200 * dec(t, 0.05), 1.4).lp * dec(t, 0.1);
    if (biome === 3) return t => lp.run(p(f * (1 + 0.006 * lfo(6)), 0.5 + 0.3 * lfo(3.1)), 800 + 3300 * dec(t, 0.08), 3).lp * dec(t, 0.14);
    return t => lp.run(a(f) + b(f * 1.006), 500 + 4400 * dec(t, 0.06), 1.8).lp * dec(t, 0.14);
  }],
  lead: [1, 1.3, 2, () => c => {
    const f = hz(BASE.lead), det = [0.99, 0.9955, 1, 1.005, 1.011], o = det.map((_, i) => saw((i * 0.29 + c * 0.4) % 1)), lp = new Filter(), vib = sine();
    return t => {
      let s = 0;
      const wob = 1 + 0.004 * vib(5.2) * min(1, t * 3);
      for (let i = 0; i < 5; i++) s += o[i](f * wob * (c ? 2 - det[i] : det[i]));
      return lp.run(s * 0.3, 1300 + 3400 * dec(t, 0.3), 0.9).lp * min(1, t / 0.008) * dec(t, 0.75);
    };
  }],
  // Two seconds that loop without a seam: each oscillator fits a whole number of cycles
  pad: [4, 2, 2, v => c => {
    const f = 220, n = v === 1 ? 4 : 5, off = [-1, -0.5, 0, 0.5, 1.5], o = [];
    for (let i = 0; i < n; i++) o.push(v === 1 ? sine((i * 0.37 + c * 0.25) % 1) : v === 3 ? pulse((i * 0.37 + c * 0.25) % 1) : saw((i * 0.37 + c * 0.25) % 1));
    const hi = [sine(c * 0.3), sine(0.5 + c * 0.2)], sub = v === 2 ? pulse(0.1) : sine(0.1);
    return t => {
      let s = 0;
      for (let i = 0; i < n; i++) s += o[i](f + off[i] * (c ? -1 : 1) + (v === 1 && i % 2 ? f : 0));
      return s * (v === 1 ? 0.4 : 0.22) + (hi[0](f * 3 + (c ? 0.5 : -0.5)) + hi[1](f * 4 + (c ? -1 : 1))) * (v === 1 ? 0.12 : 0.03) + sub(f / 2) * 0.35;
    };
  }, true],
  // Looping pink-ish noise for wind; the end fades into the start
  wind: [1, 4, 2, () => c => {
    const n = noise(seed(40, 0, c)), total = 4 * RATE, fade = 9600;
    let b0 = 0, b1 = 0, b2 = 0;
    const pink = () => { const w = n(); b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; return (b0 + b1 + b2 + w * 0.1848) * 0.2; };
    const x = new Float32Array(total + fade);
    for (let i = 0; i < x.length; i++) x[i] = pink();
    for (let i = 0; i < fade; i++) { const k = i / fade; x[i] = x[i] * Math.sqrt(k) + x[total + i] * Math.sqrt(1 - k); }
    return t => x[floor(t * RATE + 0.5)];
  }, true],

  // ── Bosses, dangers and encounters ──
  // Ice splitting: a burst of snaps, and the falling chirp that runs through a frozen lake
  iceCrack: [4, 0.36, 2, v => c => {
    const n = noise(seed(100, v, c)), chirp = sine(), chirp2 = sine(), tock = sine(), f = new Filter(), g = new Filter();
    const k = 1 + (v - 1.5) * 0.11, snaps = [0, 0.014 + v * 0.004, 0.04 + v * 0.007, 0.085 - v * 0.006];
    return t => {
      const [u, i] = since(snaps, t), white = n();
      const snap = (f.run(white, 2900 * k * (1 + i * 0.2), 1.3).bp * dec(u, 0.007) * 2 + g.run(white, 5200).hp * dec(u, 0.0025) * 0.8) * (1 - i * 0.17);
      const run = chirp(glide(t, 4300, 620, 0.016) * k) * dec(t, 0.035) + chirp2(glide(t, 2600, 410, 0.024) * k) * dec(t, 0.06) * 0.7;
      return tanh((snap + run * 0.6 + tock(glide(t, 380, 150, 0.014) * k) * dec(t, 0.03) * 0.9) * 1.5);
    };
  }],
  // An icicle lets go: a snap, then a whistle that drops away
  icicle: [3, 0.36, 1, v => () => {
    const n = noise(seed(101, v, 0)), w = sine(), w2 = sine(), f = new Filter(), g = new Filter(), k = 1 + (v - 1) * 0.08;
    return t => {
      const freq = lerp(2750, 1250, min(1, t / 0.33) ** 0.8) * k, e = swell(t, 0.03, 0.13);
      return (w(freq) * 0.6 + w2(freq * 2.01) * 0.14 + f.run(n(), freq, 5).bp * 1.3) * e + g.run(n(), 3300, 1.2).bp * dec(t, 0.005) * 1.2;
    };
  }],
  // Heavy ice: the blow, the block breaking up, splinters skidding away
  iceSmash: [3, 0.95, 2, v => c => {
    const n = noise(seed(102, v, c)), sub = sine(), knock = sine(), f = new Filter(), g = new Filter();
    const k = 1 + (v - 1) * 0.08, breaks = [0, 0.035 + v * 0.006, 0.08, 0.14 + v * 0.01, 0.23], splinters = crackle(seed(103, v, c), 4300 + c * 500, 7);
    const block = metal([523, 871, 1319, 2093, 3301].map(x => x * k * (1 + c * 0.004)), [0.07, 0.06, 0.045, 0.03, 0.02], [0.5, 0.5, 0.42, 0.34, 0.24]);
    return t => {
      const [u, i] = since(breaks, t), white = n();
      const blow = sub(glide(t, 165, 48, 0.04)) * dec(t, 0.12) * 1.1 + knock(glide(t, 480, 170, 0.02) * k) * dec(t, 0.05) * 0.8;
      const crunch = (f.run(white, glide(u, 4200, 900, 0.03) * k, 0.9).bp * dec(u, 0.035) * 2.6 + g.run(white, 4800).hp * dec(u, 0.006) * 0.7) * 0.8 ** i;
      return tanh((blow + crunch + block(t) * 0.7) * 1.4) * 0.85 + splinters(0.006 * dec(t, 0.2)) * dec(t, 0.28) * 0.8;
    };
  }],
  // Lava bursts out of the ground: a deep whoomp, a boiling roar, drops that patter down
  geyser: [3, 1.25, 2, v => c => {
    const n = noise(seed(104, v, c)), sub = sine(), body = sine(), f = new Filter(), g = new Filter(), k = 1 + (v - 1) * 0.09;
    const drops = crackle(seed(105, v, c), 760 + v * 90 + c * 130, 6);
    let boil = 0.5, aim = 0.5, next = 0;
    return t => {
      if (t >= next) { aim = 0.5 + 0.5 * n(); next = t + 0.012 + 0.02 * (0.5 + 0.5 * n()); }
      boil += (aim - boil) * 0.006;
      const white = n(), e = swell(t, 0.045, 0.24);
      const whoomp = sub(glide(t, 58, 82, 0.05) * k) * swell(t, 0.03, 0.17) + body(glide(t, 150, 310, 0.09) * k) * swell(t, 0.03, 0.09) * 0.55;
      const roar = f.run(white, (glide(t, 2600, 480, 0.2) + 900 * boil) * k, 1).bp * e * (0.45 + 1.1 * boil) * 1.9;
      const steam = g.run(white, 4200, 0.7).bp * swell(t, 0.09, 0.2) * 0.4;
      return tanh((whoomp + roar + steam) * 1.4) * 0.85 + drops(0.0035 * min(1, t * 6)) * dec(t, 0.4) * 0.5;
    };
  }],
  // Crystal: one bright crash that falls apart into ringing splinters
  shatter: [3, 0.95, 2, v => c => {
    const n = noise(seed(106, v, c)), dice = noise(seed(107, v, 0)), hp = new Filter(), f = new Filter();
    const any = () => 0.5 + 0.5 * dice();
    const shards = Array.from({ length: 16 }, (_, i) => {
      const side = dice();
      return { at: i < 4 ? i * 0.004 : 0.02 + 0.3 * any() ** 1.6, freq: 1500 * 3.6 ** any(), tau: 0.03 + 0.09 * any(), gain: (0.3 + 0.35 * any()) * (c ? 1 + side * 0.7 : 1 - side * 0.7), o: sine() };
    });
    return t => {
      let ring = 0;
      for (const s of shards) if (t >= s.at) ring += s.o(s.freq) * dec(t - s.at, s.tau) * s.gain;
      const white = n();
      return tanh((ring * 0.75 + hp.run(white, 3800).hp * (dec(t, 0.012) * 1.1 + dec(t, 0.08) * 0.28) + f.run(white, 1500, 1.2).bp * dec(t, 0.018) * 1.3) * 1.2);
    };
  }],
  // A wall of light strikes: the contact, then a fat electric hum that settles
  beam: [1, 1.1, 2, () => c => {
    const n = noise(seed(108, 0, c)), a = saw(c * 0.3), b = saw(0.5), hum = pulse(c * 0.2), sub = sine(), f = new Filter(), g = new Filter(), hp = new Filter();
    const buzz = sine();
    return t => {
      const p = glide(t, 330, 110, 0.035), white = n();
      const strike = hp.run(white, 2600).hp * dec(t, 0.012) * 1.1 + sub(glide(t, 230, 55, 0.04)) * dec(t, 0.14);
      const wall = f.run(a(p) + b(p * 1.007) + hum(p * 2.01, 0.3) * 0.6, 700 + 5200 * dec(t, 0.12), 1.5).lp * 0.55;
      const sizzle = g.run(white, 5200, 1).bp * (0.6 + 0.4 * buzz(100)) * 0.7;
      return tanh((strike + (wall + sizzle) * swell(t, 0.015, 0.3)) * 1.4);
    };
  }],
  // Frost races across the sky: crackle that thins out over cold, ringing air
  frost: [2, 1.15, 2, v => c => {
    const n = noise(seed(109, v, c)), f = new Filter(), g = new Filter(), k = 1 + v * 0.06, low = sine();
    const fine = crackle(seed(110, v, c), 5600, 5), coarse = crackle(seed(111, v, c), 2700, 8);
    const glass = [1480, 1864, 2349, 3322].map((x, i) => [sine(i * 0.2 + c * 0.3), x * k * (1 + (c ? 1 : -1) * 0.0012 * (i + 1)), 0.34 - i * 0.05]);
    return t => {
      let ring = 0;
      for (const [o, freq, gain] of glass) ring += o(freq) * gain;
      const grow = min(1, t / 0.04) * dec(t, 0.3);
      const rush = f.run(n(), glide(t, 7600, 1700, 0.16) * k, 1.4).bp * swell(t, 0.05, 0.16) * 1.2;
      const snap = g.run(n(), 2400, 1).bp * dec(t, 0.008) * 1.2 + low(glide(t, 300, 120, 0.03)) * dec(t, 0.07) * 0.8;
      return tanh((rush + snap + ring * swell(t, 0.09, 0.3) * 0.7 + (fine(0.02 * grow) + coarse(0.007 * grow)) * 0.6) * 1.2);
    };
  }],
  // Armour grows back: ice creeps over the hull, plate after plate locks, the last one heavily
  refreeze: [1, 1.7, 2, () => c => {
    const n = noise(seed(112, 0, c)), creak = saw(c * 0.3), thud = sine(), f = new Filter(), g = new Filter(), creep = crackle(seed(113, 0, c), 3100, 6);
    const locks = [0.3, 0.52, 0.71, 0.92], last = 3;
    const plates = locks.map((_, i) => metal([392, 659, 1109, 1760, 2794].map(x => x * (1 + i * 0.12) * (1 + c * 0.003)), [0.12, 0.1, 0.07, 0.05, 0.03], [0.5, 0.5, 0.42, 0.3, 0.2]));
    return t => {
      const k = min(1, t / locks[last]), before = t < locks[last] ? 1 : dec(t - locks[last], 0.03);
      const strain = f.run(creak(lerp(70, 160, k) * (1 + 0.1 * n())), 700 + 1500 * k, 4).bp * k * before * 0.5;
      const growth = (creep(0.004 + 0.02 * k) * 0.6 + g.run(n(), 1800 + 3800 * k, 2).bp * 0.35) * min(1, t * 8) * (0.4 + 0.6 * k) * before;
      if (t < locks[0]) return tanh((strain + growth) * 1.2);
      const [u, i] = since(locks, t), heavy = i === last ? 1.5 : 0.75;
      const shut = (plates[i](u) * 0.7 + thud(glide(u, 240, i === last ? 52 : 95, 0.03)) * dec(u, i === last ? 0.16 : 0.06) + n() * dec(u, 0.004) * 0.5) * heavy * min(1, u * 1500);
      return tanh((strain + growth + shut) * 1.2);
    };
  }],
  // One glass note is pulled apart into three: down to the left, straight on, up to the right
  mirrorSplit: [1, 1.5, 2, () => c => {
    const n = noise(seed(114, 0, c)), hp = new Filter(), split = 0.1;
    const side = c ? [0.25, 0.7, 1] : [1, 0.7, 0.25], a = [sine(), sine(), sine()], m = [sine(), sine(), sine()], b = [sine(0.2), sine(0.4), sine(0.6)];
    return t => {
      const k = t < split ? 0 : 1 - dec(t - split, 0.11);
      let s = 0;
      for (let i = 0; i < 3; i++) {
        const freq = 880 * 2 ** ((i - 1) * k * 7 / 12) * (1 + 0.006 * k * sin(t * (31 + i * 7)));
        s += (a[i](freq, m[i](freq * 2.76) * 1.6 * dec(t, 0.25)) + b[i](freq * 3.01) * 0.25 * dec(t, 0.2)) * side[i];
      }
      const crack = hp.run(n(), 4200).hp * (dec(t, 0.006) + (t < split ? 0 : dec(t - split, 0.02) * 0.7));
      return tanh((s * 0.55 * min(1, t * 400) * dec(t, 0.36) + crack * 0.8) * 1.2);
    };
  }],
  // The engine chokes, a valve clunks over, and it runs again
  reserve: [1, 0.86, 2, () => c => {
    const n = noise(seed(115, 0, c)), cough = saw(c * 0.2), a = saw(c * 0.35), b = saw(0.6), bolt = sine(), f = new Filter(), g = new Filter();
    const coughs = [0, 0.085, 0.15], valve = 0.27, back = 0.36, fade = 0.17;
    const plate = metal([233, 466, 739, 1244, 1865].map(x => x * (1 + c * 0.002)), [0.09, 0.07, 0.05, 0.03, 0.02], [0.6, 0.55, 0.45, 0.3, 0.2]);
    return t => {
      const [u, i] = since(coughs, t), s = t - valve, r = t - back;
      const choke = tanh((f.run(cough(glide(u, 104 - i * 14, 46, 0.035)) + n() * 0.75, glide(u, 2300, 300, 0.025), 1).lp * 1.6) * 1.5) * swell(u, 0.005, 0.022) * (0.95 - i * 0.18);
      const clunk = s < 0 ? 0 : (bolt(glide(s, 260, 62, 0.025)) * dec(s, 0.06) * 1.1 + plate(s) * 0.7 + n() * dec(s, 0.004) * 0.5) * min(1, s * 2000);
      const pitch = glide(max(0, r), 52, 138, 0.09);
      const run = r < 0 ? 0 : g.run(a(pitch * (1 + c * 0.007)) + b(pitch * 1.5), 350 + 2600 * swell(r, 0.1, 0.2), 1.2).lp * 0.8 * swell(r, 0.07, fade);
      return tanh((choke + clunk + run) * 1.3);
    };
  }],
  // Someone calls for help on a bad line: two tones in turn, between two bursts of static
  radio: [1, 1.35, 2, () => c => {
    const n = noise(seed(116, 0, c)), a = pulse(), b = sine(), f = new Filter(), g = new Filter(), h = new Filter(), pops = crackle(seed(117, 0, c), 1900, 2);
    const f0 = hz(BASE.radio), from = 0.12, each = 0.15, to = from + each * 6;
    let fade = 1, aim = 1, next = 0;
    return t => {
      if (t >= next) { aim = 0.62 + 0.38 * n(); next = t + 0.03 + 0.05 * (0.5 + 0.5 * n()); }
      fade += (aim - fade) * 0.002;
      const i = floor((t - from) / each), u = (t - from) - i * each, on = t >= from && t < to;
      const gate = on ? min(1, u / 0.004) * min(1, (each - u) / 0.008) : 0, freq = f0 * (i % 2 ? 2 ** (-5 / 12) : 1);
      const call = h.run(a(freq, 0.4) * 0.5 + b(freq) * 0.7, 1500, 0.9).bp * gate * fade * 1.5;
      const open = t < from ? swell(t, 0.01, 0.09) : 0, shut = t < to ? 0 : dec(t - to, 0.05);
      const hiss = g.run(f.run(n(), 900).hp, 3000).lp * (open + shut * 0.9 + (on ? 0.12 : 0));
      return tanh((call + hiss + pops(0.0025) * (t < to ? 0.5 : shut * 0.5)) * 1.5);
    };
  }],
  // A pressure door: the seal hisses, the leaf slides, and it stops against the frame
  door: [1, 0.95, 2, () => c => {
    const n = noise(seed(118, 0, c)), motor = pulse(c * 0.2), bolt = sine(), f = new Filter(), g = new Filter(), stop = 0.5;
    const plate = metal([147, 311, 523, 880].map(x => x * (1 + c * 0.003)), [0.16, 0.12, 0.08, 0.05], [0.5, 0.5, 0.35, 0.2]);
    return t => {
      const s = t - stop, moving = min(1, max(0, t - 0.1) * 12) * (s < 0 ? 1 : dec(s, 0.015));
      const seal = f.run(n(), glide(t, 5200, 2100, 0.1), 0.9).bp * swell(t, 0.015, 0.1) * 0.9;
      const slide = g.run(motor(lerp(72, 118, min(1, t / stop)), 0.35) * 0.7 + n() * 0.35, 520, 1.3).bp * moving * 0.6;
      const hit = s < 0 ? 0 : (bolt(glide(s, 150, 55, 0.03)) * dec(s, 0.09) + plate(s) * 0.45 + n() * dec(s, 0.005) * 0.3) * min(1, s * 1500);
      return tanh((seal + slide + hit) * 1.2);
    };
  }],
  // A boot on a steel floor
  step: [4, 0.2, 1, v => () => {
    const n = noise(seed(119, v, 0)), heel = sine(), f = new Filter(), k = 1 + (v - 1.5) * 0.07, sole = 0.045 + v * 0.004;
    const floorPlate = metal([287 * k, 541 * k, 902 * k], [0.05, 0.035, 0.02], [0.4, 0.3, 0.18]);
    return t => {
      const u = t < sole ? t : t - sole, soft = t < sole ? 1 : 0.5;
      return tanh((heel(glide(t, 210, 85, 0.015) * k) * dec(t, 0.03) + f.run(n(), 1100 * k, 0.9).bp * dec(u, 0.009) * 1.2 * soft + floorPlate(t) * 0.5) * 1.3);
    };
  }],
  // Velvet that turns: a warm fifth breathes in, then sags until it rubs against itself
  curse: [1, 2.5, 2, () => c => {
    const f0 = hz(BASE.curse), n = noise(seed(120, 0, c)), low = sine(), ma = sine(), lp = new Filter(), v1 = new Filter(), v2 = new Filter(), beat = sine();
    const o = [saw(0.1 + c * 0.2), saw(0.5), saw(0.8 - c * 0.2), saw(0.3)], bell = sine(c * 0.2), mb = sine();
    return t => {
      const turn = t < 0.7 ? 0 : 1 - dec(t - 0.7, 0.35), wide = 1 + (c ? 1 : -1) * (0.002 + 0.004 * turn), vib = 1 + 0.004 * sin(t * 27) * min(1, t);
      // Root, fifth to tritone, octave to flat ninth
      const s = o[0](f0 * wide) + o[1](f0 / 2) * 0.5 + o[2](f0 * 1.4983 * 2 ** (-turn / 12) * vib) * 0.8 + o[3](f0 * 2 * 2 ** (turn / 12) * vib / wide) * 0.6;
      const warm = lp.run(s * 0.32, 340 + 1100 * swell(t, 0.5, 0.7), 0.9).lp + low(f0 / 2, ma(f0 / 2) * 1.2) * 0.4;
      const air = n(), sigh = glide(t, 620, 1050, 0.5); // a breath with two resonances, close to a voice
      const breath = (v1.run(air, sigh, 6).bp + v2.run(air, sigh * 2.3, 7).bp * 0.6) * swell(t, 0.45, 0.4) * 1.1;
      const chime = bell(f0 * 8 * 2 ** (-turn / 12), mb(f0 * 11.26) * (0.8 + turn)) * swell(t, 0.02, 0.5) * 0.22;
      const heart = beat(58) * (dec(max(0, t - 0.02), 0.09) * min(1, t * 60) + (t > 0.72 ? dec(t - 0.72, 0.12) * min(1, (t - 0.72) * 90) : 0)) * 0.5;
      return tanh((warm * swell(t, 0.42, 0.62) + breath + chime + heart) * 1.3);
    };
  }],
  // Looping sand on the hull: grains that come in waves; the end fades into the start
  grit: [1, 3, 2, () => c => {
    const total = 3 * RATE, fade = 4800, x = new Float32Array(total + fade);
    const fine = crackle(seed(121, 0, c), 6200, 1.6), coarse = crackle(seed(122, 0, c), 3300, 3);
    for (let i = 0; i < x.length; i++) {
      const a = i / total * PI * 2, wave = 0.5 + 0.3 * sin(a * 3 + c) + 0.2 * sin(a * 7 + 2 * c);
      x[i] = tanh((fine(0.03 * wave) + coarse(0.006 * wave) * 0.8) * 0.5);
    }
    for (let i = 0; i < fade; i++) { const k = i / fade; x[i] = x[i] * Math.sqrt(k) + x[total + i] * Math.sqrt(1 - k); }
    return t => x[floor(t * RATE + 0.5)];
  }, true],
};

const cache = new Map(); // finished buffers
const started = new Map(); // half-built sounds
function build(name, variant) {
  const key = name + variant;
  if (!started.has(key)) {
    const [, seconds, channels, make, loop] = SOUNDS[name];
    started.set(key, render(seconds, channels, make(variant), { loop }));
  }
  const { done, value } = started.get(key).next();
  if (done) { cache.set(key, value); started.delete(key); }
  return done;
}
// The buffer of a sound. Finishes building it on the spot if it is not ready yet.
export function sample(name, variant = 0) {
  const key = name + variant;
  if (!cache.has(key)) while (!build(name, variant));
  return cache.get(key);
}
export const variants = name => SOUNDS[name][0];
// Whether a buffer can be used without a wait
export const isBuilt = (name, variant) => cache.has(name + variant);
export const allSamples = Object.keys(SOUNDS).flatMap(name => Array.from({ length: SOUNDS[name][0] }, (_, v) => [name, v]));
// Builds the next slice (about a millisecond) of whatever is not ready. Returns false when all is done.
// What the menu and the first seconds of a run need comes first, then one variant of each sound, then the rest.
const FIRST = ['tick', 'shoot', 'kick', 'rim', 'hat', 'arp', 'bass', 'pad', 'wind', 'hit', 'explosion', 'chime'];
const urgency = ([name, v]) => {
  const first = FIRST.indexOf(name), soon = v === 0 || (v < 3 && name === 'hat') || (v === 1 && name === 'arp');
  return (soon ? 0 : 1000 + v * 100) + (first < 0 ? 50 : first);
};
const plan = [...allSamples].sort((a, b) => urgency(a) - urgency(b));
let ahead = 0;
export function buildAhead() {
  if (!echoes.has(RATE)) { canyonEcho(RATE); return true; }
  while (ahead < plan.length && isBuilt(...plan[ahead])) ahead++;
  if (ahead === plan.length) return false;
  build(...plan[ahead]);
  return true;
}

// Canyon echo: a few hard slaps off the walls, then a tail that darkens as it fades
const echoes = new Map();
export function canyonEcho(rate) {
  if (echoes.has(rate)) return echoes.get(rate);
  const seconds = 2.3, length = floor(seconds * rate);
  const buffer = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: rate });
  const slaps = [[0.031, 0.5], [0.067, 0.42], [0.113, 0.5], [0.171, 0.32], [0.236, 0.3], [0.331, 0.2]];
  for (let c = 0; c < 2; c++) {
    const n = noise(900 + c), out = new Float32Array(length);
    let y = 0, energy = 0, e = 0, open = 0;
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      if (i % 16 === 0) {
        e = t < 0.02 ? 0 : min(1, (t - 0.02) * 12) * dec(t, 0.42);
        if (t < 0.45) for (const [at, g] of slaps) { const d = t - at * (1 + c * 0.13); if (d > 0 && d < 0.03) e += g * dec(d, 0.005) * 2.5; }
        open = clamp(0.62 * dec(t, 0.8), 0.06, 1);
      }
      y += (n() * e - y) * open;
      out[i] = y * min(1, (seconds - t) * 8);
      energy += out[i] * out[i];
    }
    const k = 1 / Math.sqrt(energy);
    for (let i = 0; i < length; i++) out[i] *= k;
    buffer.copyToChannel(out, c);
  }
  echoes.set(rate, buffer);
  return buffer;
}
