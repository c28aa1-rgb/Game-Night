// Every sound is synthesised with Web Audio, so there is nothing to download.
// The pieces are a few physical building blocks (a struck bell, a thump, a
// burst of filtered noise, a brass voice) mixed into a station-hall reverb.
let ctx = null;
let master = null;
let room = null;
let white = null;
let brown = null;
let enabled = true;

function audio() {
  if (!ctx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    ctx = new Ctx();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 12;
    comp.ratio.value = 3;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    master = ctx.createGain();
    master.gain.value = 0.85;
    master.connect(comp).connect(ctx.destination);

    // A darkish station hall: a short pre-delay, then a smoothed noise tail.
    room = ctx.createConvolver();
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * 2.2);
    const pre = Math.floor(rate * 0.018);
    const ir = ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const data = ir.getChannelData(c);
      let smooth = 0;
      for (let i = pre; i < len; i++) {
        smooth += ((Math.random() * 2 - 1) - smooth) * 0.35;
        data[i] = smooth * Math.pow(1 - (i - pre) / (len - pre), 2.6);
      }
    }
    room.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    room.connect(wet).connect(master);

    // Two seconds of white and brown noise, shared by every sound.
    white = ctx.createBuffer(1, rate * 2, rate);
    brown = ctx.createBuffer(1, rate * 2, rate);
    const w = white.getChannelData(0);
    const b = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < w.length; i++) {
      w[i] = Math.random() * 2 - 1;
      last = (last + 0.02 * w[i]) / 1.02;
      b[i] = last * 3.5;
    }
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function unlock() { audio(); }
export function setEnabled(on) { enabled = on; }
export function isEnabled() { return enabled; }
export function running() { return !!ctx && ctx.state === 'running'; }

function play(fn) {
  if (!enabled) return;
  const c = audio();
  if (!c) return;
  fn(c.currentTime + 0.015);
}

// An envelope into the mix. `wet` is how much goes to the hall.
function envelope(t, peak, attack, decay, wet = 0.5) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(master);
  if (wet > 0) {
    const send = ctx.createGain();
    send.gain.value = wet;
    g.connect(send).connect(room);
  }
  return g;
}

function noise(t, length, { kind = 'white', type = 'bandpass', freq = 2000, to = null, q = 1, peak = 0.2, attack = 0.003, wet = 0.3 } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = kind === 'brown' ? brown : white;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + length);
  src.connect(f).connect(envelope(t, peak, attack, length, wet));
  src.start(t, Math.random() * 1.5, length + attack + 0.05);
}

function tone(freq, t, { type = 'sine', peak = 0.1, attack = 0.004, decay = 0.4, to = null, wet = 0.4, detune = 0 } = {}) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.detune.value = detune;
  osc.frequency.setValueAtTime(freq, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + attack + decay * 0.6);
  osc.connect(envelope(t, peak, attack, decay, wet));
  osc.start(t);
  osc.stop(t + attack + decay + 0.05);
}

// A low body hit whose pitch falls, like a wheel landing on a joint.
function thump(t, from, to, peak, decay) {
  tone(from, t, { peak, attack: 0.002, decay, to, wet: 0.15 });
}

// A struck bell: inharmonic partials that die away faster the higher they are.
const PARTIALS = [[1, 1, 1], [2.01, 0.45, 0.7], [2.76, 0.32, 0.5], [4.07, 0.16, 0.34], [5.43, 0.1, 0.24]];
function strike(freq, t, peak = 0.12, decay = 1.4, wet = 0.55) {
  for (const [ratio, level, life] of PARTIALS) {
    tone(freq * ratio, t, { peak: peak * level, attack: 0.002, decay: decay * life, wet });
  }
  noise(t, 0.015, { type: 'highpass', freq: 4000, peak: peak * 0.5, wet: 0.1 });
}

// A brass voice: two detuned saws through a filter that opens as it swells.
function brass(freq, t, length, peak = 0.04) {
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 1.2;
  f.frequency.setValueAtTime(350, t);
  f.frequency.exponentialRampToValueAtTime(2800, t + 0.07);
  f.frequency.exponentialRampToValueAtTime(1500, t + 0.3);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.05);
  g.gain.setValueAtTime(peak * 0.8, t + Math.max(0.06, length - 0.12));
  g.gain.exponentialRampToValueAtTime(0.0001, t + length + 0.25);
  f.connect(g);
  g.connect(master);
  const send = ctx.createGain();
  send.gain.value = 0.45;
  g.connect(send).connect(room);
  for (const cents of [-7, 7]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.detune.value = cents;
    osc.frequency.setValueAtTime(freq * 0.985, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + 0.06);
    osc.connect(f);
    osc.start(t);
    osc.stop(t + length + 0.3);
  }
}

// The flap of a split-flap departure board.
function flap(t, peak = 0.16) {
  noise(t, 0.012, { type: 'highpass', freq: 2600, peak, wet: 0.2 });
  tone(780 + Math.random() * 160, t, { type: 'triangle', peak: peak * 0.25, decay: 0.025, to: 380, wet: 0 });
}

// A card slid off the pile, landing on the table. Express cards sparkle.
export function flick(card = null) {
  play((t) => {
    noise(t, 0.13, { freq: 6500, to: 1900, q: 0.8, peak: 0.26, attack: 0.012, wet: 0.15 });
    thump(t + 0.12, 300, 150, 0.12, 0.05);
    noise(t + 0.12, 0.02, { type: 'highpass', freq: 3000, peak: 0.07, wet: 0.1 });
    if (card === 'express') {
      strike(1568, t + 0.15, 0.05, 0.8);
      strike(2093, t + 0.22, 0.04, 0.8);
    }
  });
}

// How long the clacks for a route run, so other sounds can follow them.
export function clackTime(count) {
  let at = 0.05;
  for (let i = 0; i < count; i++) at += Math.max(0.13, 0.25 - i * 0.022);
  return at + 0.2;
}

// Wheels over rail joints: a clickety-clack per car over a rolling rumble.
export function clacks(count) {
  play((t) => {
    let at = t + 0.05;
    const starts = at;
    for (let i = 0; i < count; i++) {
      for (const [offset, weight] of [[0, 1], [0.085, 0.8]]) {
        const hit = at + offset;
        thump(hit, 130, 55, 0.32 * weight, 0.09);
        noise(hit, 0.03, { freq: 2400, q: 1.3, peak: 0.2 * weight, wet: 0.25 });
        tone(1850, hit, { peak: 0.025 * weight, decay: 0.07, wet: 0.3 });
        tone(3170, hit, { peak: 0.015 * weight, decay: 0.05, wet: 0.3 });
      }
      at += Math.max(0.13, 0.25 - i * 0.022);
    }
    // The train itself, rolling under the joints.
    const length = at - starts + 0.2;
    const src = ctx.createBufferSource();
    src.buffer = brown;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 220;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, starts);
    g.gain.exponentialRampToValueAtTime(0.22, starts + 0.15);
    g.gain.setValueAtTime(0.22, starts + length - 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, starts + length);
    src.connect(f).connect(g).connect(master);
    src.start(starts);
    src.stop(starts + length + 0.05);
    // Brakes letting off at the platform.
    noise(starts + length - 0.1, 0.5, { type: 'highpass', freq: 3500, to: 5500, peak: 0.05, attack: 0.05, wet: 0.4 });
  });
}

// The station chime as a claim lands: two notes, or a rising four for big routes.
export function chime(length = 1) {
  play((t) => {
    const notes = length >= 5 ? [523.25, 659.25, 783.99, 1046.5]
      : length >= 4 ? [659.25, 783.99, 1046.5]
        : [783.99, 659.25];
    notes.forEach((freq, i) => strike(freq, t + i * 0.2, 0.13, 1.8));
  });
}

// A three-note air horn: one long blast and one short, for long routes.
export function whistle() {
  play((t) => {
    const chord = [311.13, 369.99, 466.16];
    for (const [start, length] of [[0, 0.85], [1.0, 0.38]]) {
      for (const freq of chord) {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 1300;
        f.Q.value = 0.8;
        const g = ctx.createGain();
        const at = t + start;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.045, at + 0.07);
        g.gain.setValueAtTime(0.045, at + length);
        g.gain.exponentialRampToValueAtTime(0.0001, at + length + 0.22);
        f.connect(g);
        g.connect(master);
        const send = ctx.createGain();
        send.gain.value = 0.6;
        g.connect(send).connect(room);
        for (const [type, cents] of [['sawtooth', -5], ['square', 5]]) {
          const osc = ctx.createOscillator();
          osc.type = type;
          osc.detune.value = cents;
          osc.frequency.setValueAtTime(freq * 0.96, at);
          osc.frequency.exponentialRampToValueAtTime(freq, at + 0.09);
          osc.connect(f);
          osc.start(at);
          osc.stop(at + length + 0.3);
        }
      }
    }
  });
}

// Tickets: sheets of card shuffled and squared up.
export function paper(count = 3) {
  play((t) => {
    let at = t;
    for (let i = 0; i < count; i++) {
      noise(at, 0.11, { freq: 3500 + Math.random() * 2200, to: 2200, q: 0.7, peak: 0.15, attack: 0.025, wet: 0.2 });
      at += 0.08 + Math.random() * 0.05;
    }
    thump(at + 0.04, 420, 200, 0.07, 0.04);
    noise(at + 0.04, 0.02, { type: 'highpass', freq: 2500, peak: 0.08, wet: 0.1 });
  });
}

// On the TV whenever the turn moves on: the departure board flips, then a
// two-note chime, so the room hears that someone new is up.
export function turnChange() {
  play((t) => {
    for (let i = 0; i < 11; i++) flap(t + i * 0.03 + Math.random() * 0.008, 0.15 - i * 0.006);
    strike(880, t + 0.42, 0.13, 1.4);
    strike(1174.66, t + 0.6, 0.15, 1.8);
  });
}

// On a phone when it becomes your turn: a bright conductor's bell, twice.
export function turn() {
  play((t) => {
    strike(1318.5, t, 0.16, 1.1);
    strike(1318.5, t + 0.16, 0.15, 1.1);
    strike(1760, t + 0.4, 0.13, 1.6);
  });
}

// The level-crossing bell for the last round.
export function bell() {
  play((t) => {
    for (let i = 0; i < 9; i++) strike(i % 2 ? 1046.5 : 1108.7, t + i * 0.26, 0.11, 0.7);
  });
}

// A ticket connecting: a whoosh as it flies in, the rubber stamp landing,
// then a run of bells.
export function celebrate() {
  play((t) => {
    noise(t, 0.35, { freq: 600, to: 4200, q: 0.9, peak: 0.12, attack: 0.18, wet: 0.3 });
    thump(t + 0.42, 160, 50, 0.5, 0.22);
    noise(t + 0.42, 0.09, { type: 'lowpass', freq: 1200, peak: 0.3, wet: 0.35 });
    tone(310, t + 0.42, { type: 'triangle', peak: 0.08, decay: 0.08, wet: 0 });
    [1046.5, 1318.5, 1568, 2093, 2637].forEach((freq, i) => strike(freq, t + 0.7 + i * 0.075, 0.1, 1.3));
    strike(523.25, t + 0.7, 0.1, 2.2);
  });
}

// A finished ticket: a sparkling run of bells.
export function ticketDone() {
  play((t) => {
    [1046.5, 1318.5, 1568, 2093].forEach((freq, i) => strike(freq, t + i * 0.075, 0.09, 1.1));
    strike(2637, t + 0.36, 0.06, 1.6);
  });
}

// Something that can't be done: a soft wooden knock, twice.
export function miss() {
  play((t) => {
    for (const at of [0, 0.13]) {
      thump(t + at, 240, 150, 0.16, 0.08);
      tone(520, t + at, { type: 'triangle', peak: 0.04, decay: 0.06, wet: 0 });
    }
  });
}

// Scores ticking over at the end, one column at a time.
export function tally(step = 0) {
  play((t) => {
    for (let i = 0; i < 4; i++) flap(t + i * 0.035, 0.12);
    strike(659.25 * Math.pow(2, step / 6), t + 0.16, 0.08, 0.9);
  });
}

// The winner: a brass fanfare over timpani, with the horn to finish.
export function fanfare() {
  play((t) => {
    const chords = [
      [0, [261.63, 329.63, 392], 0.36],
      [0.42, [349.23, 440, 523.25], 0.36],
      [0.84, [392, 493.88, 587.33], 0.36],
      [1.26, [523.25, 659.25, 783.99], 1.6],
    ];
    for (const [at, notes, length] of chords) {
      for (const freq of notes) brass(freq, t + at, length, 0.032);
      thump(t + at, 98, 62, 0.4, at > 1 ? 0.9 : 0.35);
    }
    strike(2093, t + 1.3, 0.06, 2.4);
    strike(1568, t + 1.42, 0.05, 2.4);
  });
}
