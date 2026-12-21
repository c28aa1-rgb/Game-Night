/**
 * Safelight audio.
 *
 * Every sound here is synthesized at runtime with the Web Audio API. There are
 * no .mp3/.wav files to host, no CDN to wait on, and nothing to license — which
 * also means zero added latency on a slow connection.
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

export function playAssassin(pan, impact) {
  if (!ensureContext()) return;
  const output = sceneOutput();
  // Paper rising, a downward minor chord, then the rubber stamp at contact.
  burst({ output, duration: .8, from: 300, to: 2400, attack: .46, gain: .09, pan });
  tone({ output, freq: 147, freqEnd: 73.4, type: "triangle", duration: 2.5, gain: .18, attack: .14 });
  tone({ output, freq: 349, freqEnd: 293.7, duration: 1.8, delay: .24, gain: .075, attack: .16 });
  burst({ output, type: "lowpass", duration: .15, from: 2300, to: 180, gain: .24, delay: impact });
  tone({ output, freq: 155, freqEnd: 55, duration: .37, gain: .27, delay: impact, attack: .003 });
  tone({ output, freq: 110, type: "triangle", duration: 1.2, gain: .09, delay: impact + .01 });
  burst({ output, duration: .42, from: 1900, to: 280, attack: .12, gain: .055, delay: 2.55, pan });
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
