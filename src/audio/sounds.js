// Every one-shot sound of the game. Levels live in the calls, in decibels.
import { sample, variants, isBuilt, BASE } from './bank.js';
import { clamp, db } from './dsp.js';

const PENTATONIC = [0, 3, 5, 7, 10];
const spread = amount => 1 + (Math.random() * 2 - 1) * amount;

export function createSounds(mix, getRoot) {
  const { ctx, play } = mix;
  const last = {}; // sound -> time it last played
  const turn = {}; // sound -> which variant comes next

  // True at most once per `gap` seconds
  function ready(name, gap) {
    const now = ctx.currentTime;
    if (last[name] != null && now - last[name] < gap) return false;
    last[name] = now;
    return true;
  }
  // Never the same variant twice in a row
  function next(name) {
    const count = variants(name);
    turn[name] = ((turn[name] ?? -1) + 1 + (count > 2 ? Math.floor(Math.random() * (count - 1)) : 0)) % count;
    // Right after loading some variants may still be missing: take one that is there
    for (let i = 0; i < count && !isBuilt(name, turn[name]); i++) turn[name] = (turn[name] + 1) % count;
    return sample(name, turn[name]);
  }
  // A pitched sample at a note of the music. step counts up the minor pentatonic scale.
  const tone = (step, octave = 0) => getRoot() + 12 * octave + PENTATONIC[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5);
  // Brings any root into the octave from middle C, so cues sit in the same range in every key
  const cue = (step, octave = 0) => tone(step, octave) + 12 * Math.ceil((60 - getRoot()) / 12);
  const note = (name, midi, options) => play(sample(name), { bus: 'info', rate: 2 ** ((midi - BASE[name]) / 12), echo: 0.2, ...options });

  // ── Player ──
  let heat = 0, heatTime = 0, shots = 0;
  function shoot() {
    const now = ctx.currentTime, gap = now - (last.shoot ?? -1);
    if (gap < 0.024) return;
    last.shoot = now;
    // Long bursts get softer and duller, so minutes of fire do not tire the ear
    heat = heat * Math.exp(-(now - heatTime) / 0.9) + 1;
    heatTime = now;
    const worn = Math.min(1, heat / 16);
    const light = gap < 0.045 && shots++ % 2 === 0;
    play(next(light ? 'shootLight' : 'shoot'), {
      bus: 'gun', gain: db((light ? -17 : -8.5) - 5 * worn) * spread(0.08), rate: spread(0.035),
      echo: 0.05, cutoff: 9000 - 5200 * worn, group: 'gun', max: 6,
    });
  }
  function rocket() {
    if (!ready('rocket', 0.05)) return;
    play(next('rocket'), { gain: db(-6), rate: spread(0.05), echo: 0.16, group: 'rocket', max: 4 });
  }
  function playerHit() {
    if (!ready('playerHit', 0.1)) return;
    play(next('playerHit'), { bus: 'info', gain: db(0), rate: spread(0.02), echo: 0.1, group: 'playerHit', max: 2 });
    mix.duckMusic(10, 0.28, 0.35);
    mix.duckBed(5, 0.22, 0.2);
  }
  function shield() {
    if (!ready('shield', 0.05)) return;
    play(next('shield'), { bus: 'info', gain: db(-6), rate: spread(0.02), echo: 0.22, group: 'shield', max: 3 });
    mix.duckMusic(4, 0.12);
  }
  function bomb() {
    if (!ready('bomb', 0.1)) return;
    play(sample('bomb'), { gain: db(5), echo: 0.3, group: 'bomb', max: 2 });
    mix.duckMusic(8, 0.35, 0.45);
  }
  function denied() {
    if (ready('denied', 0.08)) play(sample('denied'), { bus: 'info', gain: db(-5), echo: 0 });
  }
  function roll(at) {
    if (!ready('roll', 0.1)) return;
    const pan = at?.pan ?? 0;
    play(next('roll'), { bus: 'info', gain: db(-9), rate: spread(0.05), at: { pan: -pan, near: 1 }, panTo: pan * 2, echo: 0.08, group: 'roll', max: 2 });
  }
  function perfect() {
    if (!ready('perfect', 0.1)) return;
    play(next('perfect'), { bus: 'info', gain: db(-3), echo: 0.3, group: 'perfect', max: 2 });
    [4, 7, 9].forEach((step, i) => note('chime', cue(step), { gain: db(-11 - i), delay: 0.05 + i * 0.05, group: 'perfectNote', max: 6 }));
    mix.duckMusic(6, 0.18, 0.3);
  }
  // Hidden gap: three soft notes from its side, just enough to turn your head
  function secret(at) {
    if (!ready('secret', 0.5)) return;
    [9, 7, 11].forEach((step, i) => note('chime', cue(step), { gain: db(-9 - i), delay: i * 0.16, at: { pan: at?.pan ?? 0, near: 0.8 }, echo: 0.55, group: 'secret', max: 6 }));
  }
  function shortcut() {
    if (!ready('shortcut', 0.5)) return;
    play(next('roll'), { bus: 'info', gain: db(-5), rate: 0.55, echo: 0.5, group: 'roll', max: 2 });
    [0, 2, 4, 5, 7, 9].forEach((step, i) => note('chime', cue(step), { gain: db(-11), delay: 0.08 + i * 0.07, echo: 0.5, group: 'secret', max: 8 }));
  }
  let grazes = 0;
  function graze(at) {
    const chain = ctx.currentTime - (last.graze ?? -9) < 1.2;
    if (!ready('graze', 0.05)) return;
    grazes = chain ? Math.min(grazes + 1, 6) : 0;
    const pan = at?.pan || 0;
    play(next('graze'), { bus: 'info', gain: db(-4.5), rate: spread(0.04), at: { pan: pan * 0.5, near: 1 }, panTo: pan < 0 ? -1 : 1, echo: 0.1, group: 'graze', max: 4 });
    // The fuel you just won: a small high note, one higher for each graze in a row
    note('chime', cue(5 + grazes), { gain: db(-15), delay: 0.045, at: { pan }, group: 'grazeNote', max: 3 });
  }
  function powerup() {
    if (!ready('powerup', 0.05)) return;
    [0, 2, 3, 5].forEach((step, i) => note('chime', cue(step), { gain: db(-14 + i), delay: i * 0.055, group: 'powerup', max: 8 }));
    note('stab', cue(0), { gain: db(-19), delay: 0.165 });
  }
  function fuelPickup() {
    if (!ready('fuelPickup', 0.05)) return;
    play(sample('fuel'), { bus: 'info', gain: db(-9), rate: spread(0.02), echo: 0.08, group: 'fuel', max: 3 });
    note('chime', cue(0), { gain: db(-16), delay: 0.13, group: 'fuelNote', max: 4 });
    note('chime', cue(3), { gain: db(-14), delay: 0.2, group: 'fuelNote', max: 4 });
  }
  function fuelWarning() {
    if (!ready('fuelWarning', 0.4)) return;
    play(sample('fuelWarning'), { bus: 'info', gain: db(-7), echo: 0.05 });
    mix.duckMusic(3, 0.25);
  }
  function lock() {
    if (ready('lock', 0.07)) play(sample('lock'), { bus: 'info', gain: db(-21), rate: spread(0.02), echo: 0, group: 'lock', max: 3 });
  }

  // ── World ──
  // Many identical sounds in one moment merge into one voice that gets a little louder.
  function merged(name, gap, start) {
    const now = ctx.currentTime, m = last[name + '+'];
    if (m && now - m.time < gap && m.voice) {
      if (++m.count <= 24) m.voice.setLevel(m.level * (1 + 0.32 * Math.log2(m.count)));
      return m;
    }
    const voice = start();
    last[name + '+'] = { time: now, count: 1, voice, level: voice?.level || 0 };
    return null;
  }
  function hit(at) {
    merged('hit', 0.042, () => play(next('hit'), { gain: db(-10), rate: spread(0.08), at, echo: 0.04, group: 'hit', max: 4 }));
  }
  function armorHit(at) {
    merged('armor', 0.055, () => play(next('armorHit'), { gain: db(-9), rate: spread(0.05), at, echo: 0.1, group: 'armor', max: 4 }));
  }
  // How busy the canyon is right now. Each blast is quieter when many just went off.
  let crowd = 0, crowdTime = 0;
  function busy(add) {
    const now = ctx.currentTime;
    crowd = crowd * Math.exp(-(now - crowdTime) / 0.45);
    crowdTime = now;
    const level = 1 / (1 + crowd * 0.16);
    crowd += add;
    return level;
  }
  function explosion(at) {
    const near = at?.near ?? 1;
    const boom = delay => play(next('explosion'), {
      gain: db(1.5) * busy(1), rate: spread(0.13) * (delay ? 1.12 : 1), at, delay, echo: 0.2, group: 'explosion', max: 7,
    });
    const pile = merged('explosion', 0.06, () => boom(0));
    if (!pile) {
      if (near > 0.45) mix.duckMusic(2 + 2 * near, 0.09, 0.16);
    } else if (pile.count <= 3) boom(0.04 * (pile.count - 1) + Math.random() * 0.02); // a rolling chain, not one flat bang
    else if (pile.count === 5) play(next('boom'), { gain: db(1) * busy(1), at, echo: 0.25, group: 'boom', max: 2 });
  }
  function zap(at) {
    if (ready('zap', 0.055)) play(next('zap'), { gain: db(-7), rate: spread(0.1), at, echo: 0.14, group: 'zap', max: 4 });
  }
  function enemyShoot(at) {
    merged('enemyShoot', 0.045, () => play(next('enemyShoot'), { gain: db(-6), rate: spread(0.05), at, echo: 0.18, floor: 0.2, group: 'enemyShoot', max: 5 }));
  }
  function flyby(at) {
    if (!ready('flyby', 0.07)) return;
    const pan = at?.pan || (Math.random() < 0.5 ? -0.2 : 0.2);
    play(next('flyby'), { gain: db(-2), rate: spread(0.1), at: { pan: pan * 0.4, near: at?.near ?? 1 }, panTo: Math.sign(pan), echo: 0.12, floor: 0.2, group: 'flyby', max: 4 });
  }

  let bossSteps = 0;
  function bossExplosion(at) {
    if (!ready('bossExplosion', 0.05)) return;
    const drama = Math.min(1, bossSteps / 14);
    play(next('explosion'), { gain: db(1 + 3 * drama), rate: (0.72 + 0.4 * drama) * spread(0.05), at, echo: 0.3, floor: 0.4, group: 'bossExplosion', max: 5 });
    if (bossSteps % 3 === 0) play(next('boom'), { gain: db(1 + 3 * drama), rate: 0.85 + 0.25 * drama, at, echo: 0.3, floor: 0.4, group: 'boom', max: 2 });
    // A chord hit climbs the scale under the blasts
    note('stab', cue(Math.min(bossSteps, 15) - 5), { bus: 'world', gain: db(-7 + 5 * drama), echo: 0.35, group: 'bossNote', max: 4 });
    mix.duckMusic(5 + 3 * drama, 0.16, 0.25);
    bossSteps++;
  }
  function resetBossDeath() { bossSteps = 0; }
  function bossWarning() {
    if (!ready('bossWarning', 0.3)) return;
    const rate = 2 ** (((getRoot() + 6) % 12 - 8) / 12); // the nearest root to the recorded D
    [0, 0.72].forEach((delay, i) => play(sample('brass'), { bus: 'info', gain: db(-1), rate: rate * (i ? 2 ** (-1 / 12) : 1), delay, echo: 0.35 }));
    [0, 0.36, 0.72, 1.08].forEach(delay => play(sample('fuelWarning'), { bus: 'info', gain: db(-17), rate: 0.75, delay, echo: 0.3 }));
    mix.duckMusic(9, 1.3, 0.5);
  }

  // ── Charges ──
  // Built live, because each must last exactly as long as the wind-up.
  let charges = [];
  function charge(kind, seconds, at) {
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

    const { make } = mix;
    const panner = make('StereoPanner', { pan: clamp(at?.pan || 0, -1, 1) * 0.8 }, mix.buses.info);
    const amp = make('Gain', { gain: 0 }, panner);
    const tone = make('BiquadFilter', { type: 'lowpass', Q: 1 }, amp);
    const nodes = [panner, amp, tone], sources = [];
    const add = (node, ...rest) => { nodes.push(node, ...rest); return node; };
    const osc = (type, from, to, ...targets) => {
      const o = add(make('Oscillator', { type }, ...targets));
      o.frequency.setValueAtTime(from, now);
      o.frequency.exponentialRampToValueAtTime(to, end);
      sources.push(o);
      return o;
    };
    // Loudness grows to the very end, then stops on the attack
    const loud = db({ spread: -3, aimed: -11, ring: -6, mine: -13 }[kind] ?? -10) * (0.5 + 0.5 * near);
    amp.gain.setValueAtTime(0, now);
    amp.gain.linearRampToValueAtTime(loud * 0.45, now + Math.min(0.03, length * 0.2));
    amp.gain.exponentialRampToValueAtTime(loud, end - 0.014);
    amp.gain.linearRampToValueAtTime(0, end);
    const sweep = (from, to) => {
      tone.frequency.setValueAtTime(from, now);
      tone.frequency.exponentialRampToValueAtTime(to, end);
    };

    if (kind === 'aimed') {
      // Lock-on: beeps that close up into one solid tone
      const gate = add(make('Gain', { gain: 0 }, tone));
      osc('square', 988, 988, add(make('Gain', { gain: 0.5 }, gate)));
      osc('triangle', 1976, 1976, add(make('Gain', { gain: 0.5 }, gate)));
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
    } else if (kind === 'ring') {
      // A deep turbine: slow throb that spins faster and faster and sucks the air in
      const spin = add(make('Gain', { gain: 0.55 }, tone));
      const carrier = osc('sawtooth', 58, 174, spin);
      osc('sine', 87, 261, add(make('Gain', { gain: 90 }, carrier.frequency)));
      osc('triangle', 116, 348, spin);
      osc('sine', 3.5, 17, add(make('Gain', { gain: 0.45 }, spin.gain)));
      sweep(260, 1900);
      tone.Q.value = 4;
      const air = ctx.createBufferSource(), band = add(make('BiquadFilter', { type: 'bandpass', Q: 2.5 }, spin));
      air.buffer = sample('wind');
      air.loop = true;
      band.frequency.setValueAtTime(260, now);
      band.frequency.exponentialRampToValueAtTime(3000, end);
      air.connect(band);
      sources.push(air);
      nodes.push(air);
    } else if (kind === 'mine') {
      // Tiny metallic two-note trill, higher than anything else in the game
      const trill = osc('square', 1568, 1568, add(make('Gain', { gain: 0.6 }, tone)));
      const ping = osc('sine', 3136, 3136, tone);
      const step = clamp(length / 5, 0.022, 0.05);
      for (let t = now, i = 0; t < end - 0.01; t += step, i++) {
        const up = i % 2 ? 1.335 : 1;
        trill.frequency.setValueAtTime(1568 * up, t);
        ping.frequency.setValueAtTime(3136 * up, t);
      }
      tone.frequency.value = 5500;
    } else {
      // Spread: one voice that fans out into a wide, fluttering chord
      const flutter = add(make('Gain', { gain: 0.65 }, tone));
      osc('triangle', 7, 26, add(make('Gain', { gain: 0.35 }, flutter.gain)));
      for (const ratio of [0.5, 1, 1.335, 1.782]) osc('sawtooth', 196, 392 * ratio, add(make('Gain', { gain: 0.42 }, flutter)));
      sweep(700, 4600);
      tone.Q.value = 2;
    }

    const entry = {
      kind, end, near,
      stop() {
        charges = charges.filter(c => c !== entry);
        amp.gain.cancelScheduledValues(ctx.currentTime);
        amp.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
        for (const s of sources) s.stop(ctx.currentTime + 0.05);
      },
    };
    charges.push(entry);
    mix.track(sources[0], nodes);
    for (const s of sources) { s.start(now); s.stop(end + 0.005); }
    mix.duckBed(3 * (0.5 + 0.5 * near), Math.max(0, length - 0.05), 0.08);
  }

  // ── Flow ──
  function comboStep(count) {
    if (!ready('combo', 0.05)) return;
    // Climbs three octaves, then keeps circling the top one
    const n = Math.max(0, Math.floor(count) - 1), step = n < 15 ? n : 10 + (n - 15) % 6;
    note('chime', cue(step), { gain: db(-15.5 - step * 0.1), echo: 0.16, group: 'combo', max: 5 });
  }
  function comboTier(tier) {
    const t = clamp(Math.floor(tier) || 2, 2, 5) - 2;
    [0, 2, 3, 5, 7].slice(0, 3 + (t >> 1)).forEach((step, i) => note('chime', cue(step + t), { gain: db(-13), delay: i * 0.05, group: 'tier', max: 8 }));
    note('stab', cue(t), { gain: db(-14 + t), echo: 0.3, group: 'tierStab', max: 2 });
    note('stab', cue(t + 3), { gain: db(-17 + t), echo: 0.3, group: 'tierStab', max: 2 });
    mix.duckMusic(2.5, 0.1);
  }
  function comboLost() {
    if (!ready('comboLost', 0.1)) return;
    note('chime', cue(3, -1), { gain: db(-13), cutoff: 1500 });
    note('chime', cue(1, -1), { gain: db(-13), cutoff: 1200, delay: 0.1 });
    note('chime', cue(0, -1), { gain: db(-12), cutoff: 900, delay: 0.2 });
    note('stab', cue(0, -1), { gain: db(-17), cutoff: 700, delay: 0.2 });
  }
  function rest() {
    if (!ready('rest', 0.3)) return;
    [0, 2, 3, 5, 8].forEach((step, i) => note('chime', cue(step), { gain: db(-15), delay: i * 0.16, echo: 0.6, cutoff: 3500 }));
    [0, 3].forEach(step => note('stab', cue(step, -1), { gain: db(-18), echo: 0.6, cutoff: 1100 }));
  }
  function upgrade() {
    if (!ready('upgrade', 0.05)) return;
    [0, 2, 3, 5, 7, 8].forEach((step, i) => note('chime', cue(step), { gain: db(-14.5), delay: i * 0.05, echo: 0.3 }));
    [0, 3, 5].forEach(step => note('stab', cue(step), { gain: db(-17.5), delay: 0.25, echo: 0.4 }));
    mix.duckMusic(4, 0.3);
  }
  function overdrive() {
    if (!ready('overdrive', 0.2)) return;
    play(sample('overdrive'), { bus: 'info', gain: db(-2), rate: 2 ** (((getRoot() + 6) % 12 - 8) / 12), echo: 0.35 });
    mix.duckMusic(9, 0.3, 0.5);
  }
  function overdriveBeep(final) {
    if (final) {
      play(sample('powerDown'), { bus: 'info', gain: db(-6), echo: 0.25 });
      mix.duckMusic(5, 0.3, 0.3);
    } else if (ready('overdriveBeep', 0.1)) {
      note('chime', cue(5), { gain: db(-12), echo: 0.05 });
      play(sample('tick'), { bus: 'info', gain: db(-11), echo: 0 });
    }
  }
  function menuSelect() {
    if (ready('menu', 0.03)) play(sample('tick'), { bus: 'info', gain: db(-7), rate: spread(0.02), echo: 0.05 });
  }

  // ── Hangar and salvage ──
  function salvage(step) {
    if (!ready('salvage', 0.045)) return;
    // Half a tone up per piece in a row, never more than a fourth, and a touch softer each time
    const n = clamp(Math.floor(step) || 0, 0, 10);
    play(next('clink'), { bus: 'info', gain: db(-13.5 - n * 0.2), rate: 2 ** (n / 24) * spread(0.012), echo: 0.05, group: 'salvage', max: 3 });
  }
  function skill() {
    if (!ready('skill', 0.1)) return;
    play(next('latch'), { bus: 'info', gain: db(-6), echo: 0.14, group: 'latch', max: 2 });
    [0, 3].forEach((step, i) => note('rise', cue(step), { gain: db(-10 - i * 3), delay: 0.2, echo: 0.25, group: 'rise', max: 4 }));
    [5, 7, 8].forEach((step, i) => note('chime', cue(step), { gain: db(-13), delay: 0.47 + i * 0.07, echo: 0.3, group: 'skillNote', max: 6 }));
    mix.duckMusic(5, 0.7, 0.3);
  }
  function repair() {
    if (ready('repair', 0.1)) play(next('repair'), { bus: 'info', gain: db(-6), rate: spread(0.03), echo: 0.12, group: 'repair', max: 2 });
  }
  function reroll() {
    if (ready('reroll', 0.08)) play(next('shuffle'), { bus: 'info', gain: db(-7.5), rate: spread(0.03), echo: 0.06, group: 'reroll', max: 2 });
  }
  function route() {
    if (ready('route', 0.08)) note('confirm', cue(0, -1), { gain: db(-7), echo: 0.12, group: 'route', max: 2 });
  }
  function launch() {
    if (!ready('launch', 0.3)) return;
    play(next('latch'), { bus: 'info', gain: db(-13), rate: 0.8, echo: 0.2, group: 'latch', max: 2 });
    play(sample('launch'), { bus: 'info', gain: db(-7.5), echo: 0.22, group: 'launch', max: 1 });
    mix.duckMusic(5, 0.85, 0.35);
  }
  function secondWind() {
    if (!ready('secondWind', 0.3)) return;
    // Everything else holds its breath until the engine catches at 0.66 s
    mix.duckBed(16, 0.6, 0.08);
    mix.duckMusic(6, 1, 0.4);
    play(sample('secondWind'), { bus: 'info', gain: db(-1), echo: 0, group: 'secondWind', max: 1 });
    [0, 3, 5].forEach((step, i) => note('stab', cue(step, -1), { gain: db(-13 - i), delay: 0.67, echo: 0.3, group: 'secondWindNote', max: 3 }));
  }
  // Three calls and an answer: sixth, seventh, and home in major. Same instruments and drums as the score.
  function victory() {
    if (!ready('victory', 2)) return;
    const root = getRoot() + 24, s16 = 0.125;
    const horn = (at, semis, long, level) => note('horn', root + semis, { gain: db(level), delay: at * s16, length: long * s16, echo: 0.22 });
    const chord = (at, semis, long, level) => semis.forEach(n => horn(at, n, long, level));
    const drum = (name, at, level, rate = 1) => play(sample(name), { bus: 'info', gain: db(level), rate, delay: at * s16, echo: 0.15 });
    // [16th, semitones above the root, length]
    [[0, 7, 0.7], [1, 7, 0.7], [2, 7, 0.7], [3, 12, 4.6], [8, 10, 0.8], [9, 14, 3.6], [13, 14, 0.7], [14, 14, 0.7],
      [15, 16, 3.6], [19, 16, 0.7], [20, 17, 0.7], [21, 19, 18]].forEach(([at, n, long]) => horn(at, n, long, -10));
    chord(3, [-4, 0, 3, 8], 4.6, -17);
    chord(9, [-2, 2, 5, 10], 5.6, -17);
    chord(15, [0, 4, 7, 12], 5.4, -17);
    chord(21, [0, 4, 7, 12], 18, -16);
    [[3, -16, 5], [9, -14, 5], [15, -12, 5], [21, -12, 14]].forEach(([at, n, long]) => {
      note('bass', root + n, { gain: db(-11), delay: at * s16, length: long * s16, echo: 0.05 });
      drum('kick', at, -10);
    });
    [0, 1, 2, 13, 14, 19, 20].forEach((at, i) => drum('snare', at, -19 + (i % 3)));
    [16.5, 18].forEach((at, i) => drum('tom', at, -15, 1.3 - i * 0.2));
    drum('crash', 3, -23);
    drum('crash', 21, -19);
    // Sparks that rain up over the last chord
    [12, 16, 19, 24, 28, 31].forEach((n, i) => note('chime', root + n, { gain: db(-18 - i * 0.6), delay: (22 + i) * s16, echo: 0.5 }));
    mix.duckMusic(26, 4.4, 0.6);
  }

  return {
    shoot, rocket, playerHit, shield, bomb, denied, roll, perfect, secret, shortcut, graze, powerup, fuelPickup, fuelWarning, lock,
    hit, armorHit, explosion, zap, enemyShoot, flyby, bossExplosion, resetBossDeath, bossWarning, charge,
    comboStep, comboTier, comboLost, rest, upgrade, overdrive, overdriveBeep, menuSelect,
    salvage, skill, repair, reroll, route, launch, secondWind, victory,
  };
}
