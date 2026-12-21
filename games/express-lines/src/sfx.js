// Every sound is synthesised with Web Audio, so there is nothing to download.
let ctx = null;
let master = null;
let room = null;
let enabled = true;

function audio() {
  if (!ctx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    ctx = new Ctx();
    master = ctx.createGain();
    master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    // A short station-hall reverb built from decaying noise.
    room = ctx.createConvolver();
    const len = ctx.sampleRate * 1.6;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = ir.getChannelData(c);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    room.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    room.connect(wet).connect(master);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function unlock() { audio(); }
export function setEnabled(on) { enabled = on; }
export function isEnabled() { return enabled; }
export function running() { return !!ctx && ctx.state === 'running'; }

function noise(seconds) {
  const c = audio();
  const buffer = c.createBuffer(1, Math.max(1, c.sampleRate * seconds), c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buffer;
  return src;
}

function out(node, gain, t, attack, decay, reverb = true) {
  const c = ctx;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  node.connect(g);
  g.connect(master);
  if (reverb) g.connect(room);
  return g;
}

function tone(freq, t, { type = 'sine', gain = 0.2, attack = 0.005, decay = 0.6, detune = 0, reverb = true } = {}) {
  const c = ctx;
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.detune.value = detune;
  out(osc, gain, t, attack, decay, reverb);
  osc.start(t);
  osc.stop(t + attack + decay + 0.05);
  return osc;
}

function play(fn) {
  if (!enabled) return;
  const c = audio();
  if (!c) return;
  fn(c.currentTime + 0.01);
}

// A card slid off the pile.
export function flick() {
  play((t) => {
    const n = noise(0.12);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(5200, t);
    f.frequency.exponentialRampToValueAtTime(1800, t + 0.1);
    f.Q.value = 0.9;
    n.connect(f);
    out(f, 0.35, t, 0.004, 0.1, false);
    n.start(t);
    tone(1400, t + 0.02, { type: 'triangle', gain: 0.05, decay: 0.05, reverb: false });
  });
}

// Wheels over rail joints: one clack per car, quickening along the route.
export function clacks(count) {
  play((t) => {
    let at = t;
    for (let i = 0; i < count; i++) {
      for (const offset of [0, 0.07]) {
        const n = noise(0.06);
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = 900 + Math.random() * 300;
        f.Q.value = 2.5;
        n.connect(f);
        out(f, 0.5, at + offset, 0.002, 0.07, true);
        n.start(at + offset);
        tone(95, at + offset, { type: 'sine', gain: 0.25, decay: 0.09, reverb: false });
      }
      at += Math.max(0.13, 0.24 - i * 0.02);
    }
  });
}

// Two-note station chime, the sound of a claim landing.
export function chime(points = 1) {
  play((t) => {
    const base = 659.25;
    const notes = points >= 7 ? [base, base * 1.26, base * 1.5] : [base, base * 0.75];
    notes.forEach((freq, i) => {
      tone(freq, t + i * 0.18, { type: 'sine', gain: 0.22, decay: 1.4 });
      tone(freq * 2, t + i * 0.18, { type: 'sine', gain: 0.05, decay: 0.7 });
    });
  });
}

// A two-chord whistle for the long routes.
export function whistle() {
  play((t) => {
    const chord = [349.23, 440, 523.25, 587.33];
    chord.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq * 0.97, t);
      osc.frequency.linearRampToValueAtTime(freq, t + 0.12);
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 5.5;
      depth.gain.value = 4;
      lfo.connect(depth).connect(osc.frequency);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 1600;
      osc.connect(f);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05, t + 0.08);
      g.gain.setValueAtTime(0.05, t + 0.5);
      g.gain.exponentialRampToValueAtTime(0.03, t + 0.62);
      g.gain.setValueAtTime(0.05, t + 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5 + i * 0.03);
      f.connect(g);
      g.connect(master);
      g.connect(room);
      osc.start(t); lfo.start(t);
      osc.stop(t + 1.7); lfo.stop(t + 1.7);
    });
  });
}

// Paper: tickets being dealt or tucked away.
export function paper(count = 3) {
  play((t) => {
    for (let i = 0; i < count; i++) {
      const n = noise(0.18);
      const f = ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = 2500;
      n.connect(f);
      out(f, 0.18, t + i * 0.12, 0.02, 0.15, false);
      n.start(t + i * 0.12);
    }
  });
}

// Soft doorbell for "your turn" on a phone.
export function turn() {
  play((t) => {
    tone(880, t, { gain: 0.16, decay: 0.5 });
    tone(1318.5, t + 0.12, { gain: 0.14, decay: 0.8 });
  });
}

// Crossing bell for the last round.
export function bell() {
  play((t) => {
    for (let i = 0; i < 6; i++) {
      tone(1180, t + i * 0.32, { type: 'triangle', gain: 0.14, decay: 0.28 });
      tone(1580, t + i * 0.32, { type: 'sine', gain: 0.06, decay: 0.22 });
    }
  });
}

export function ticketDone() {
  play((t) => {
    [783.99, 987.77, 1174.66, 1567.98].forEach((freq, i) => tone(freq, t + i * 0.08, { type: 'triangle', gain: 0.12, decay: 0.5 }));
  });
}

export function miss() {
  play((t) => {
    tone(220, t, { type: 'square', gain: 0.05, decay: 0.18, reverb: false });
    tone(196, t + 0.12, { type: 'square', gain: 0.05, decay: 0.25, reverb: false });
  });
}

export function tally(step = 0) {
  play((t) => tone(520 + step * 40, t, { type: 'triangle', gain: 0.08, decay: 0.12, reverb: false }));
}

export function fanfare() {
  play((t) => {
    const seq = [[523.25, 0], [659.25, 0.16], [783.99, 0.32], [1046.5, 0.5], [783.99, 0.74], [1046.5, 0.9]];
    for (const [freq, at] of seq) {
      tone(freq, t + at, { type: 'sawtooth', gain: 0.05, decay: 0.5 });
      tone(freq / 2, t + at, { type: 'triangle', gain: 0.1, decay: 0.6 });
    }
    tone(1046.5, t + 0.9, { type: 'sine', gain: 0.12, decay: 2.2 });
  });
}
