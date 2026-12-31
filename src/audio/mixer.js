// The mixing desk: buses, canyon echo, ducking, limiter and voice bookkeeping.
//
//   world, gun, engine, music, echo -> bed -> glue compressor -\
//   info (charges, hits you must react to) ---------------------+-> limiter -> soft clip -> mute -> out
import { canyonEcho } from './bank.js';
import { clamp, db, lerp } from './dsp.js';

const CEILING = 0.94;

export function createMixer(ctx) {
  const make = (type, props = {}, ...to) => {
    const node = ctx['create' + type]();
    for (const [key, value] of Object.entries(props)) {
      if (node[key] instanceof AudioParam) node[key].value = value; else node[key] = value;
    }
    for (const target of to) node.connect(target);
    return node;
  };

  // Never above the ceiling, whatever arrives. Straight up to 0.6, then it bends.
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / 2048 - 1) * 4, a = Math.abs(x);
    curve[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + (CEILING - 0.6) * Math.tanh((a - 0.6) / (CEILING - 0.6)));
  }
  const output = make('Gain', { gain: 1 }, ctx.destination);
  const clip = make('WaveShaper', { curve }, output);
  // The compressor adds its own make-up gain; the gain behind it takes that back out
  const limiter = make('DynamicsCompressor', { threshold: -7, knee: 5, ratio: 20, attack: 0.002, release: 0.14 },
    make('Gain', { gain: 0.25 * 0.68 }, clip));
  const glue = make('DynamicsCompressor', { threshold: -20, knee: 12, ratio: 3, attack: 0.008, release: 0.18 },
    make('Gain', { gain: 0.5 }, limiter));
  const bed = make('Gain', {}, glue);
  const musicDuck = make('Gain', {}, bed);

  const echoOut = make('Gain', { gain: 0.9 }, bed);
  const convolver = ctx.createConvolver();
  convolver.normalize = false;
  convolver.buffer = canyonEcho(ctx.sampleRate);
  convolver.connect(echoOut);
  const echo = make('BiquadFilter', { type: 'highpass', frequency: 170, Q: 0.5 }, convolver);
  // Two ways in, so the echo of the music turns down with the music
  const effectsEcho = make('Gain', {}, echo), musicEcho = make('Gain', {}, echo);

  const buses = {
    world: make('Gain', {}, bed),
    gun: make('Gain', {}, bed),
    engine: make('Gain', {}, bed),
    music: make('Gain', {}, musicDuck),
    info: make('Gain', {}, limiter),
  };

  // ── Volumes ── 0 to 1 as the player sets them. Squared, because that is how loudness feels.
  // atOnce: before anything has been heard, so there is nothing to fade
  function setVolumes(musicLevel, effectsLevel, atOnce = false) {
    const now = ctx.currentTime;
    const set = (nodes, level) => { for (const n of nodes) if (atOnce) n.gain.value = level * level; else n.gain.setTargetAtTime(level * level, now, 0.03); };
    set([buses.music, musicEcho], musicLevel);
    set([buses.world, buses.gun, buses.engine, buses.info, effectsEcho], effectsLevel);
  }

  // ── Ducking ──
  // Pulls a gain down fast and lets it come back. A weaker duck never cuts a stronger one short.
  const ducks = new Map();
  function duck(param, amount, hold, release) {
    const now = ctx.currentTime, target = db(-amount), old = ducks.get(param);
    if (old && now < old.until && (old.target < target * 0.98 || (old.target <= target && old.until >= now + hold))) return;
    ducks.set(param, { until: now + hold, target });
    param.cancelScheduledValues(now);
    param.setTargetAtTime(target, now, 0.012);
    param.setTargetAtTime(1, now + hold, release);
  }

  // ── Voices ──
  const groups = new Map(); // name -> playing voices, oldest first
  const stats = { voices: 0, peakVoices: 0 };

  // Plays a cached buffer. at: {pan, near}. Returns a handle, or null when the group is full.
  // floor: loudness that is left at the far end of the canyon. length: let go of the note after this long
  function play(buffer, { bus = 'world', gain = 1, rate = 1, at, echo: wet = 0.12, delay = 0, floor = 0.1, panTo, group, max = 8, cutoff, length } = {}) {
    const t = ctx.currentTime + delay;
    const near = at?.near == null ? 1 : clamp(at.near, 0, 1), pan = clamp(at?.pan || 0, -1, 1);
    const panned = pan !== 0 || panTo != null;
    // The panner makes a mono sound 3 dB quieter than the plain centre path
    const level = gain * (floor + (1 - floor) * near ** 1.4) * (panned && buffer.numberOfChannels === 1 ? Math.SQRT2 : 1);
    if (group) {
      const list = groups.get(group) || groups.set(group, []).get(group);
      const live = list.filter(v => !v.stopping);
      if (live.length >= max) live[0].stop();
      if (list.length >= max * 2) return null; // the rest is still fading out
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const amp = ctx.createGain();
    amp.gain.value = level;
    const nodes = [source, amp];
    let head = source;
    if (near < 0.97 || cutoff) {
      // Far away sounds lose their highs in the air
      const air = ctx.createBiquadFilter();
      air.type = 'lowpass';
      air.Q.value = 0.4;
      air.frequency.value = Math.min(ctx.sampleRate / 2, cutoff || 20000, lerp(900, 2600, floor * 2) * Math.pow(20, near));
      head.connect(air);
      nodes.push(air);
      head = air;
    }
    head.connect(amp);
    let tail = amp;
    if (panned) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan * 0.85;
      if (panTo != null) panner.pan.linearRampToValueAtTime(clamp(panTo, -1, 1), t + buffer.duration / rate * 0.5);
      amp.connect(panner);
      nodes.push(panner);
      tail = panner;
    }
    tail.connect(buses[bus]);
    if (wet) {
      const send = ctx.createGain();
      send.gain.value = wet * (1 + 2.2 * (1 - near));
      tail.connect(send);
      send.connect(bus === 'music' ? musicEcho : effectsEcho);
      nodes.push(send);
    }
    const voice = {
      level, start: t,
      setLevel(value) { voice.level = value; amp.gain.setTargetAtTime(value, ctx.currentTime, 0.004); },
      stop() {
        if (voice.stopping) return;
        voice.stopping = true;
        amp.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
        source.stop(Math.max(ctx.currentTime, t) + 0.05);
      },
    };
    if (group) groups.get(group).push(voice);
    track(source, nodes, () => { if (group) { const list = groups.get(group); list.splice(list.indexOf(voice), 1); } });
    source.start(t);
    if (length) {
      amp.gain.setTargetAtTime(0, t + length, 0.035);
      source.stop(t + length + 0.3);
    }
    return voice;
  }

  // Unplugs everything in `nodes` once `source` ends. Returns the same clean-up to run by hand:
  // a source that is already cut off from the output never reports its end.
  function track(source, nodes, done) {
    stats.voices++;
    stats.peakVoices = Math.max(stats.peakVoices, stats.voices);
    const release = () => {
      if (!source.onended) return;
      source.onended = null;
      stats.voices--;
      for (const node of nodes) node.disconnect();
      done?.();
    };
    source.onended = release;
    return release;
  }

  // Runs fn once the audio clock passes `time`
  let waiting = [];
  function later(time, fn) { waiting.push({ time, fn }); }
  function tick() {
    if (!waiting.length) return;
    const now = ctx.currentTime, due = waiting.filter(w => w.time <= now);
    if (!due.length) return;
    waiting = waiting.filter(w => w.time > now);
    for (const w of due) w.fn();
  }

  return {
    ctx, make, buses, echo: musicEcho, setVolumes, play, track, later, tick, stats, output,
    duckMusic: (amount, hold, release = 0.18) => duck(musicDuck.gain, amount, hold, release),
    duckBed: (amount, hold, release = 0.12) => duck(bed.gain, amount, hold, release),
  };
}
