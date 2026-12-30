// Every one-shot sound of the game. Levels live in the calls, in decibels.
import { sample, variants, isBuilt, BASE } from './bank.js';
import { clamp, db } from './dsp.js';
import { createCharges } from './charges.js';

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

  const charge = createCharges(mix, next);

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

  // ── Bosses, dangers and encounters ──
  const rumble = (seconds, at) => charge('rumble', seconds, at);
  // [sound, level, most at once, what else]
  const BURSTS = {
    fall: ['icicle', -11, 3, { bus: 'info', echo: 0.15 }],
    ice: ['iceSmash', -2, 3, { echo: 0.22 }],
    lava: ['geyser', -2, 3, { echo: 0.2 }],
    glass: ['shatter', -8.5, 3, { echo: 0.28 }],
    beam: ['beam', -7, 1, { bus: 'info', echo: 0.2 }],
  };
  function burst(kind, at) {
    if (!BURSTS[kind]) return;
    const [name, level, max, options] = BURSTS[kind];
    merged(kind, 0.06, () => play(next(name), {
      gain: db(level) * (options.bus ? 1 : busy(0.6)), rate: spread(0.05), at, floor: 0.2, group: name, max, ...options,
    }));
  }
  function freeze(at) {
    merged('freeze', 0.06, () => play(next('frost'), { bus: 'info', gain: db(-10), rate: spread(0.03), at, echo: 0.3, group: 'frost', max: 3 }));
  }
  function refreeze(at) {
    if (!ready('refreeze', 0.3)) return;
    play(sample('refreeze'), { bus: 'info', gain: db(-6), at, echo: 0.3, floor: 0.4, group: 'refreeze', max: 1 });
    mix.duckMusic(4, 1, 0.3);
  }
  function mirror(at) {
    if (!ready('mirror', 0.3)) return;
    play(sample('mirrorSplit'), { bus: 'info', gain: db(-7), at, echo: 0.45, floor: 0.4, group: 'mirror', max: 1 });
    mix.duckMusic(5, 0.5, 0.3);
  }
  function reserve() {
    if (!ready('reserve', 0.3)) return;
    play(sample('reserve'), { bus: 'info', gain: db(-1), echo: 0, group: 'reserve', max: 1 });
    mix.duckBed(9, 0.42, 0.1);
    mix.duckMusic(6, 0.6, 0.3);
  }
  function distress() {
    if (!ready('distress', 0.5)) return;
    note('radio', cue(3, 1), { gain: db(-11), echo: 0.15, group: 'distress', max: 1 });
    mix.duckMusic(6, 1.1, 0.4);
  }
  // Three brass notes home into the relative major, with warm chords under them
  function rescued() {
    if (!ready('rescued', 0.5)) return;
    [[2, 0, 0.13], [3, 0.15, 0.13], [6, 0.3, 0.75]].forEach(([step, delay, length]) => note('horn', cue(step), { gain: db(-11), delay, length, echo: 0.3 }));
    [1, 2, 3].forEach(step => note('rise', cue(step), { gain: db(-15.5), delay: 0.12, echo: 0.3 }));
    [6, 7, 8, 11].forEach((step, i) => note('chime', cue(step), { gain: db(-16 - i * 0.5), delay: 0.34 + i * 0.08, echo: 0.45, group: 'rescued', max: 6 }));
    mix.duckMusic(6, 0.9, 0.4);
  }
  // The hunt is on: galloping drums, and a horn that keeps climbing
  function bounty() {
    if (!ready('bounty', 0.5)) return;
    const s16 = 0.115;
    [0, 2, 3, 4, 6, 7, 8].forEach((at, i) => play(sample('tom'), { bus: 'info', gain: db(-11 + (at % 4 ? -3 : 0)), rate: 0.85 + i * 0.05, delay: at * s16, echo: 0.15, group: 'bountyDrum', max: 8 }));
    [[0, 0, 0.8], [3, 0, 0.7], [4, 1, 1.6], [7, 2, 0.7], [8, 3, 4]].forEach(([at, step, long]) => {
      note('horn', cue(step), { gain: db(-11), delay: at * s16, length: long * s16, echo: 0.25 });
      note('horn', cue(step, -1), { gain: db(-13), delay: at * s16, length: long * s16, echo: 0.25 });
    });
    mix.duckMusic(7, 1.1, 0.4);
  }
  function visitor() {
    if (!ready('visitor', 0.5)) return;
    const pan = -0.7;
    play(sample('door'), { bus: 'info', gain: db(-10), at: { pan }, echo: 0.3, group: 'door', max: 1 });
    // Walks over from the door and stops in front of you
    for (let i = 0; i < 4; i++) {
      play(next('step'), { bus: 'info', gain: db(-17 + i * 1.7), rate: spread(0.04), at: { pan: pan * (1 - i / 3), near: 1 }, delay: 0.72 + i * 0.27, echo: 0.3 - i * 0.05, group: 'step', max: 6 });
    }
    [3, 5].forEach((step, i) => note('chime', cue(step), { gain: db(-14 + i), delay: 1.85 + i * 0.14, echo: 0.35, group: 'visitor', max: 4 }));
    mix.duckMusic(3, 1.9, 0.4);
  }
  function curse() {
    if (!ready('curse', 0.3)) return;
    note('curse', cue(0, -1), { gain: db(-7.5), echo: 0.45, group: 'curse', max: 1 });
    mix.duckMusic(9, 1.5, 0.6);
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
    rumble, burst, freeze, refreeze, mirror, reserve, distress, rescued, bounty, visitor, curse,
  };
}
