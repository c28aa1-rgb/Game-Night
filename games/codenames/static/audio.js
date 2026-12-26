/**
 * Safelight audio.
 *
 * Nearly every sound here is synthesized at runtime with the Web Audio API, so
 * there is nothing to wait for on a slow connection. The assassin is the one
 * exception: his entrance uses the recordings in ./sounds/, fetched when the
 * board opens (see sounds/CREDITS.txt).
 */

let ctx = null;
let master = null;
let noiseBuffer = null;

// The board always starts with sound on. Muting is deliberately not persisted:
// this screen is usually a shared TV, and someone silencing it one evening
// shouldn't leave the next game silent with no obvious reason why.
let muted = false;
const listeners = new Set();

function ensureContext() {
  if (ctx) {
    return ctx;
  }

  const Ctor = window.AudioContext || window.webkitAudioContext;

  if (!Ctor) {
    return null;
  }

  ctx = new Ctor();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.9;
  master.connect(ctx.destination);

  // 2 seconds of white noise, reused by every percussive/explosive layer.
  const frames = Math.floor(ctx.sampleRate * 2);
  noiseBuffer = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);

  for (let i = 0; i < frames; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }

  return ctx;
}

/** Browsers keep the context suspended until a real user gesture. */
export function unlockAudio() {
  const context = ensureContext();

  if (context && context.state === "suspended") {
    context.resume().catch(() => {});
  }
}

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;

  if (master && ctx) {
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.02);
  }

  listeners.forEach((fn) => fn(muted));
  return muted;
}

export function onMuteChange(fn) {
  listeners.add(fn);
  fn(muted);
}

function now(delay = 0) {
  return ctx.currentTime + delay;
}

function panner(pan) {
  if (!pan || typeof ctx.createStereoPanner !== "function") {
    return null;
  }

  const node = ctx.createStereoPanner();
  node.pan.value = Math.max(-1, Math.min(1, pan));
  return node;
}

function chain(source, nodes, output) {
  let tail = source;

  for (const node of nodes) {
    if (node) {
      tail.connect(node);
      tail = node;
    }
  }

  tail.connect(output || master);
}

/** Filtered noise for clicks and riffles. */
function burst({
  duration = 0.1,
  type = "bandpass",
  from = 3000,
  to = 800,
  q = 1,
  gain = 0.3,
  attack = 0.002,
  delay = 0,
  pan = 0,
  output,
  curve = "exp"
} = {}) {
  if (!ensureContext()) {
    return;
  }

  try {
  const start = now(delay);
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer;
  source.playbackRate.value = 1;

  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, start);

  if (curve === "exp") {
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), start + duration);
  } else {
    filter.frequency.linearRampToValueAtTime(Math.max(40, to), start + duration);
  }

  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(gain, start + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  chain(source, [filter, amp, panner(pan)], output);

  const offset = Math.random() * 1.5;
  source.start(start, offset, duration + 0.05);
  source.stop(start + duration + 0.05);
  } catch (error) {
    // Audio is decoration. It must never take a game action down with it.
  }
}

/** Pitched oscillator with an optional glide. */
function tone({
  freq = 440,
  freqEnd = null,
  type = "sine",
  duration = 0.25,
  gain = 0.18,
  attack = 0.006,
  delay = 0,
  pan = 0,
  output,
  detune = 0
} = {}) {
  if (!ensureContext()) {
    return;
  }

  try {
  const start = now(delay);
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.detune.value = detune;
  osc.frequency.setValueAtTime(freq, start);

  if (freqEnd && freqEnd !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + duration);
  }

  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(gain, start + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  chain(osc, [amp, panner(pan)], output);

  osc.start(start);
  osc.stop(start + duration + 0.02);
  } catch (error) {
    // As above: never let a synth failure surface as a dead button.
  }
}

/* ── The kit ──────────────────────────────────────────────── */

/** Card turning over: a paper riffle plus a shutter click. */
export function playFlip(pan = 0) {
  burst({ duration: 0.085, from: 4200, to: 900, q: 0.9, gain: 0.16, pan });
  burst({ duration: 0.02, type: "highpass", from: 2200, to: 2200, gain: 0.1, delay: 0.055, pan });
}

/**
 * A card resolving to one side's colour. Red sits lower than blue.
 *
 * `streak` is how many of that side's own cards have come up in a row, and it
 * walks the note up a major pentatonic scale — so a run of nine climbs
 * steadily and never lands on a sour note, however far it gets. The layers
 * underneath only exist once a run is going and grow with it: a shimmer an
 * octave up arriving late, a glide underneath reaching for the next one, and
 * a little more brightness on the flip each time.
 *
 * The point is that the third correct card in a row should *sound* like the
 * third, so a table can hear a run building without watching the counter.
 */
export function playRevealTeam(team, pan = 0, streak = 1) {
  const root = team === "red" ? 261.63 : 329.63;

  // Pentatonic degrees in semitones. Nine entries because nine cards is the
  // most a side can ever have, so the ladder can never run out underneath us.
  const STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19];
  const n = Math.max(1, Math.min(streak, STEPS.length));
  const freq = root * Math.pow(2, STEPS[n - 1] / 12);
  const lift = (n - 1) / (STEPS.length - 1);

  playFlip(pan);
  tone({ freq, type: "triangle", duration: 0.34, gain: 0.15, delay: 0.07, pan });
  tone({ freq: freq * 1.5, type: "sine", duration: 0.42, gain: 0.11, delay: 0.11, pan });

  // A single card is just a card — no run to report yet.
  if (n === 1) {
    return;
  }

  tone({ freq: freq * 2, type: "sine", duration: 0.3 + lift * 0.3, gain: 0.03 + lift * 0.05, delay: 0.17, pan });
  tone({
    freq: freq * 0.5,
    freqEnd: freq * 0.75,
    type: "triangle",
    duration: 0.3,
    gain: 0.05 + lift * 0.06,
    delay: 0.09,
    pan
  });
  burst({
    duration: 0.05,
    type: "highpass",
    from: 4000 + lift * 3000,
    to: 3000,
    gain: 0.02 + lift * 0.05,
    delay: 0.06,
    pan
  });
}

/** A bystander: dull, over immediately, faintly disappointing. */
export function playRevealNeutral(pan = 0) {
  playFlip(pan);
  tone({ freq: 168, freqEnd: 120, type: "sine", duration: 0.2, gain: 0.2, delay: 0.06, pan });
  burst({ duration: 0.11, type: "lowpass", from: 900, to: 200, gain: 0.12, delay: 0.06, pan });
}

// A separate gain node lets a new round cut off scheduled sounds in one go.
function sceneOutput() {
  const output = ctx.createGain();
  output.connect(master);
  return output;
}

/* ── The assassin's recordings ────────────────────────────── */

const RECORDINGS = ["rise", "tick", "cheer", "switch", "power-down", "dread", "step-1", "step-2", "step-3", "step-4",
  "rack", "shot-1", "shot-2", "shot-3", "shot-last", "splat-1", "splat-2", "gush", "slam", "drip"];
const recordings = new Map(); // name -> { buffer, lead }, or null while it loads

/** Safe to call often: only fetches what is still missing. */
export function loadAssassin() {
  if (!ensureContext()) return;
  for (const name of RECORDINGS) {
    if (recordings.has(name)) continue;
    recordings.set(name, null);
    fetch(new URL("./sounds/" + name + ".mp3", import.meta.url))
      .then(reply => { if (!reply.ok) throw new Error(reply.status); return reply.arrayBuffer(); })
      // The callback form, because older TV browsers have no promise here
      .then(data => new Promise((done, fail) => ctx.decodeAudioData(data, done, fail)))
      .then(buffer => {
        // Some decoders leave silence at the front, which would make a shot late
        const wave = buffer.getChannelData(0);
        let peak = 0, start = 0;
        for (const v of wave) peak = Math.max(peak, Math.abs(v));
        while (start < wave.length && Math.abs(wave[start]) < peak * .1) start++;
        recordings.set(name, { buffer, lead: Math.max(0, start / buffer.sampleRate - .002) });
      })
      .catch(() => recordings.delete(name));
  }
}

function sample(name, { output, delay = 0, gain = 1, rate = 1, pan = 0, whole = false }) {
  const recording = recordings.get(name);
  if (!recording) return;
  const source = ctx.createBufferSource(), amp = ctx.createGain();
  source.buffer = recording.buffer;
  source.playbackRate.value = rate;
  amp.gain.value = gain;
  chain(source, [amp, panner(pan)], output);
  source.start(now(delay), whole ? 0 : recording.lead);
}

/** Beat times come from the scene's own timeline (assassin.js), in seconds. */
export function playAssassin({ flip, team, ticks, dark, steps, cock, shots }) {
  if (!ensureContext()) return;
  loadAssassin();
  const output = sceneOutput();
  // Six gunshots stack up: hold the peaks so a TV speaker does not crackle
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6; limiter.knee.value = 3; limiter.ratio.value = 14;
  limiter.attack.value = .002; limiter.release.value = .16;
  const trim = ctx.createGain();
  trim.gain.value = .82;
  output.disconnect(); output.connect(limiter); limiter.connect(trim); trim.connect(master);

  // The board's own right-answer notes, with a flourish retuned to match them
  const root = team === "red" ? 261.63 : 329.63;
  burst({ output, duration: .085, from: 4200, to: 900, q: .9, gain: .16, delay: flip[0] + .2 });
  sample("cheer", { output, delay: flip[1] - .1, gain: 1.7, rate: root / 261.63 });
  for (const [ratio, gain] of [[1, .15], [1.5, .11], [2, .07]])
    tone({ output, freq: root * ratio, type: "triangle", duration: 1, gain, delay: flip[1] - .1 + .04 });

  // Then it winds up like a prize wheel, and lands with a thud
  sample("rise", { output, delay: dark - 1.8, gain: .75, whole: true });
  ticks.forEach((delay, i) => sample("tick", { output, delay, gain: .9 + .5 * i / ticks.length, rate: .85 + .5 * i / ticks.length }));
  sample("slam", { output, delay: dark, gain: .6, rate: .8 });

  // The power dies
  sample("switch", { output, delay: dark, gain: 1.2 });
  sample("power-down", { output, delay: dark + .03, gain: .9, rate: .75 });
  sample("dread", { output, delay: dark + .35, gain: .38, whole: true });
  steps.forEach(({ at, pan }, i) => sample("step-" + (i % 4 + 1), { output, delay: at, gain: .5, rate: .82 + (i % 3) * .03, pan }));
  sample("rack", { output, delay: cock, gain: .5, rate: .95 });

  shots.forEach(({ at, pan, last }, i) => {
    if (last) {
      sample("shot-last", { output, delay: at, gain: 3.6, rate: .88 });
      sample("slam", { output, delay: at + .03, gain: 2.2 });
      sample("gush", { output, delay: at + .16, gain: .22, rate: .8 });
      return;
    }
    sample("shot-" + (i % 3 + 1), { output, delay: at, gain: 2.8, rate: .86 + (i * .37 % 1) * .14, pan: pan * .4 });
    sample("splat-" + (i % 2 + 1), { output, delay: at + .09, gain: .3, rate: .85, pan });
  });
  const end = shots[shots.length - 1].at;
  sample("drip", { output, delay: end + 1.5, gain: 1.2, pan: -.5 });
  sample("drip", { output, delay: end + 2.05, gain: .9, rate: .88, pan: .5 });
  return () => output.disconnect();
}

/** Counter stepping down. Tightens as a side runs out of agents. */
export function playTick(remaining = 9) {
  const freq = 640 + Math.max(0, 9 - remaining) * 62;
  tone({ freq, type: "square", duration: 0.05, gain: 0.055, attack: 0.001 });
}

/**
 * One agent left.
 *
 * Deliberately not a fanfare — being one card away cuts both ways, since the
 * other side is about to get a turn too. So: a tritone, the least resolved
 * interval there is, low and slow to arrive, hanging rather than landing. It
 * sits an octave under that side's reveal tone so it reads as the same voice
 * gone serious, and it plays once on the way down, never on a loop.
 */
export function playLastAgent(team) {
  const root = team === "red" ? 130.81 : 164.81; // C3 / E3

  tone({ freq: root, type: "triangle", duration: 1.1, gain: 0.13, attack: 0.12 });
  tone({ freq: root * Math.SQRT2, type: "sine", duration: 1, gain: 0.075, attack: 0.16, delay: 0.05 });
  tone({ freq: root / 2, type: "sine", duration: 1.4, gain: 0.1, attack: 0.2 });
  burst({ duration: 0.9, type: "lowpass", from: 700, to: 140, q: 0.7, gain: 0.05, attack: 0.25 });
}

/** Both spymasters seated. A soft two-note rise — the board is ready, and
 *  nobody had to be told. */
export function playReady() {
  // Pitched a little above the other cues: this one has to carry across a
  // room to a board nobody is standing next to.
  tone({ freq: 392, type: "triangle", duration: 0.22, gain: 0.11, attack: 0.012 });
  tone({ freq: 587.33, type: "triangle", duration: 0.34, gain: 0.1, delay: 0.13, attack: 0.012 });
  tone({ freq: 783.99, type: "sine", duration: 0.42, gain: 0.06, delay: 0.13, attack: 0.02 });
}

/** Beat times come from the same keyframes used to move each card. */
export function playShuffle(beats, squareAt) {
  if (!ensureContext()) return;
  const output = sceneOutput();
  for (const delay of [.155, squareAt / 1000]) {
    burst({ output, type: "lowpass", duration: .1, from: 1650, to: 250, gain: .12, delay });
    tone({ output, freq: 145, freqEnd: 80, duration: .13, gain: .085, delay });
  }
  for (const { riffle, side, land, pan } of beats) {
    burst({ output, duration: .032, from: 3100 + 450 * side, to: 960,
      q: 1.6, gain: .052, pan: side * .36, delay: (riffle + 95) / 1000 });
    burst({ output, duration: .06, from: 3250, to: 790, gain: .073, pan, delay: land / 1000 });
  }
  return () => output.disconnect();
}

/** Every remaining card turning at once, at the end of a round. */
export function playCascade(count = 12) {
  for (let i = 0; i < count; i += 1) {
    burst({ duration: 0.05, from: 3200, to: 950, gain: 0.055, delay: i * 0.045, pan: Math.random() * 1.2 - 0.6 });
  }
}

/**
 * A team wins outright — the whole point of the game, so it gets the loudest
 * moment in the mix. A rising swell, a full chord landing together (not
 * arpeggiated like the old version), a brass-like stab on top, and a
 * scattering of confetti-pop transients timed under the visual burst.
 */
export function playVictory(team) {
  const root = team === "red" ? 261.63 : 293.66; // C4 for red, D4 for blue
  const landAt = 0.42;

  // The anticipation swell: filtered noise sweeping upward into the chord hit.
  burst({ duration: landAt + 0.06, type: "bandpass", from: 300, to: 4200, q: 0.7, gain: 0.22, attack: 0.05 });
  tone({ freq: root / 2, freqEnd: root, type: "sine", duration: landAt + 0.05, gain: 0.14, attack: 0.05 });

  // The chord itself: root, major third, fifth, octave, all landing together.
  [1, 1.25, 1.5, 2].forEach((ratio) => {
    tone({ freq: root * ratio, type: "triangle", duration: 1.3, gain: 0.17, delay: landAt, attack: 0.015 });
    tone({ freq: root * ratio * 2, type: "sine", duration: 1.1, gain: 0.07, delay: landAt, attack: 0.015 });
  });

  // A pair of detuned brass-like stabs for weight on the downbeat.
  [-7, 7].forEach((detune) => {
    tone({ freq: root * 2, type: "sawtooth", duration: 0.55, gain: 0.045, delay: landAt, detune, attack: 0.01 });
  });

  // A second, higher chord echoing the first — the "and stays won" beat.
  [1, 1.5, 2].forEach((ratio) => {
    tone({ freq: root * ratio * 2, type: "triangle", duration: 0.7, gain: 0.09, delay: landAt + 0.55, attack: 0.02 });
  });

  // Confetti pops, scattered across the stereo field under the chord.
  for (let i = 0; i < 14; i += 1) {
    burst({
      duration: 0.045,
      type: "bandpass",
      from: 5200,
      to: 2200,
      q: 1.2,
      gain: 0.05,
      delay: landAt + 0.1 + i * 0.085 + Math.random() * 0.05,
      pan: Math.random() * 1.7 - 0.85
    });
  }
}

export function playUi() {
  tone({ freq: 1180, type: "triangle", duration: 0.035, gain: 0.035, attack: 0.001 });
}

export function playJoin() {
  tone({ freq: 523.25, type: "triangle", duration: 0.16, gain: 0.09 });
  tone({ freq: 783.99, type: "sine", duration: 0.24, gain: 0.07, delay: 0.08 });
}

export function playError() {
  tone({ freq: 200, freqEnd: 150, type: "square", duration: 0.16, gain: 0.07 });
}
