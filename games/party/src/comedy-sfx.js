// Quiplash's sound effects, synthesized live on the TV. Each moment is timed
// to its animation in game.css, so the sound lands with what's on screen:
// cards dealing in, the VS slam, vote bars filling, names and points
// appearing, the winner stamp, voter tags popping in, scoreboard rows and
// the curtain call. Only public information drives them.

// Recorded sounds (hub/public/party/audio/sfx, made with ElevenLabs) carry
// the big moments; the synthesized kit fills in small, precisely timed
// details and stands in for any recording that hasn't loaded yet.
const RECORDED = ['sweep-crash', 'intro-1', 'intro-2', 'intro-3', 'vs-slam', 'card', 'win', 'win-sting',
  'tie', 'empty', 'crickets', 'drumroll', 'buzzer', 'ding', 'write', 'hurry', 'ooh', 'scoreboard', 'finale'];

export function comedySounds(ctx, bus, load) {
  const recorded = {};
  if (load) for (const name of RECORDED) load('sfx/' + name).then(data => { if (data) recorded[name] = data; }).catch(() => {});
  // Play a recording; false if it isn't ready, so the caller can synthesize instead.
  function sample(name, t = 0, level = .8, rate = 1) {
    const data = recorded[name];
    if (!data) return false;
    const source = ctx.createBufferSource();
    source.buffer = data;
    source.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = level;
    source.connect(gain).connect(bus);
    source.start(ctx.currentTime + t);
    return true;
  }
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = 2 * Math.random() - 1;
  const midi = note => 440 * 2 ** ((note - 69) / 12);
  const now = () => ctx.currentTime;

  // One shaped sound. `filter` is [type, from, to]; `glide` bends pitch to `to`.
  function tone({ t = 0, len = .2, level = .2, wave = 'sine', hz = 440, to = hz,
    attack = .005, filter, vibrato, q = 1, pan = 0 }) {
    const start = now() + t;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(level, start + attack);
    env.gain.exponentialRampToValueAtTime(.0001, start + len);
    let out = env;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      env.connect(p);
      out = p;
    }
    out.connect(bus);
    let source;
    if (wave === 'noise') {
      source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;
    } else {
      source = ctx.createOscillator();
      source.type = wave;
      source.frequency.setValueAtTime(hz, start);
      if (to !== hz) source.frequency.exponentialRampToValueAtTime(to, start + len);
      if (vibrato) {
        const lfo = ctx.createOscillator();
        const depth = ctx.createGain();
        lfo.frequency.value = vibrato[0];
        depth.gain.value = vibrato[1];
        lfo.connect(depth).connect(source.frequency);
        lfo.start(start);
        lfo.stop(start + len + .05);
      }
    }
    let chain = source;
    if (filter) {
      const f = ctx.createBiquadFilter();
      f.type = filter[0];
      f.Q.value = q;
      f.frequency.setValueAtTime(filter[1], start);
      if (filter[2] && filter[2] !== filter[1]) f.frequency.exponentialRampToValueAtTime(filter[2], start + len);
      chain.connect(f);
      chain = f;
    }
    chain.connect(env);
    source.start(start, wave === 'noise' ? Math.random() : 0);
    source.stop(start + len + .05);
  }

  // The kit.
  const pop = (t, note = 79, level = .2) => {
    tone({ t, len: .11, level, hz: midi(note) * 1.6, to: midi(note) * .9 });
    tone({ t, len: .03, level: level * .4, wave: 'noise', filter: ['bandpass', 3000], q: 2 });
  };
  const whoosh = (t, len = .32, level = .16, up = true, pan = 0) =>
    tone({ t, len, level, wave: 'noise', attack: len * .45, filter: ['bandpass', up ? 500 : 3200, up ? 3200 : 500], q: 1.4, pan });
  const slap = (t, level = .22, pan = 0) => {
    tone({ t, len: .07, level, wave: 'noise', filter: ['bandpass', 1500], q: .9, pan });
    tone({ t, len: .09, level: level * .7, hz: 180, to: 90, pan });
  };
  const impact = (t, level = .5) => {
    tone({ t, len: .55, level, hz: 110, to: 38 });
    tone({ t, len: .3, level: level * .6, wave: 'noise', filter: ['lowpass', 2400, 300] });
    tone({ t, len: 1.1, level: level * .18, wave: 'noise', attack: .002, filter: ['highpass', 5000] });
  };
  const snare = (t, level = .14) => {
    tone({ t, len: .09, level, wave: 'noise', filter: ['bandpass', 2200], q: .8 });
    tone({ t, len: .05, level: level * .6, hz: 230, to: 160 });
  };
  const drumroll = (t, len, from = .04, to = .16) => {
    const hits = Math.floor(len / .032);
    for (let i = 0; i < hits; i++) snare(t + i * .032 + Math.random() * .006, from + (to - from) * i / hits);
  };
  const cymbal = (t, level = .14, len = 1.6) =>
    tone({ t, len, level, wave: 'noise', attack: .002, filter: ['highpass', 6500] });
  // A synth brass stab: stacked saws through a closing low-pass.
  const brass = (t, notes, len = .5, level = .07) => {
    for (const n of notes) for (const d of [-6, 6]) {
      tone({ t, len, level, wave: 'sawtooth', hz: midi(n) * 2 ** (d / 1200), attack: .03,
        filter: ['lowpass', 3200, 700], vibrato: [5.5, 3] });
    }
  };
  const bell = (t, note, level = .12) => {
    tone({ t, len: 1.1, level, hz: midi(note) });
    tone({ t, len: .45, level: level * .4, hz: midi(note) * 2.76 });
  };
  const coin = (t, level = .1) => {
    tone({ t, len: .09, level, wave: 'square', hz: midi(83), filter: ['lowpass', 6000] });
    tone({ t: t + .08, len: .42, level, wave: 'square', hz: midi(88), filter: ['lowpass', 6000] });
  };
  // Clapping crowd: hundreds of tiny filtered noise claps, swelling then fading.
  const applause = (t, len, size = 1) => {
    const claps = Math.floor(len * 40 * size);
    for (let i = 0; i < claps; i++) {
      const at = t + Math.random() * len;
      const fade = Math.sin(Math.PI * Math.min(1, (at - t) / len * 1.15));
      tone({ t: at, len: .05 + Math.random() * .03, level: (.025 + Math.random() * .045) * Math.max(.15, fade) * Math.min(1.4, size),
        wave: 'noise', attack: .002, filter: ['bandpass', 900 + Math.random() * 2400], q: 1.2, pan: Math.random() * 1.4 - .7 });
    }
  };
  const cheer = (t, len = 1.4, level = .05) => {
    for (let i = 0; i < 6; i++) {
      const base = 220 + Math.random() * 260;
      tone({ t: t + Math.random() * .3, len, level, wave: 'sawtooth', hz: base, to: base * (1.25 + Math.random() * .3), attack: .15,
        filter: ['bandpass', 900 + Math.random() * 600], q: 4, vibrato: [6 + Math.random() * 3, 8], pan: Math.random() * 1.2 - .6 });
    }
  };
  const sadTrombone = t => [67, 66, 65, 64].forEach((n, i) => tone({
    t: t + i * .42, len: i === 3 ? 1.1 : .38, level: .09, wave: 'sawtooth', hz: midi(n), to: i === 3 ? midi(n) * .97 : midi(n),
    attack: .04, filter: ['lowpass', 1400, 600], vibrato: i === 3 ? [6, 6] : [5, 2] }));
  const boing = (t, level = .15) => tone({ t, len: .5, level, hz: 180, to: 420, vibrato: [14, 40] });
  const crickets = t => {
    for (let c = 0; c < 4; c++) for (let i = 0; i < 3; i++) {
      tone({ t: t + c * .55 + i * .06, len: .045, level: .05, hz: 4300, pan: c % 2 ? .4 : -.4 });
    }
  };
  const scribble = (t, len = .6) => {
    for (let at = 0; at < len; at += .05 + Math.random() * .05) {
      tone({ t: t + at, len: .04 + Math.random() * .06, level: .05, wave: 'noise', filter: ['bandpass', 3500 + Math.random() * 2500], q: 3 });
    }
  };
  const sparkle = (t, count = 14, spread = 1.4) => {
    for (let i = 0; i < count; i++) tone({ t: t + Math.random() * spread, len: .35, level: .035, hz: midi(88 + Math.floor(Math.random() * 12)) });
  };
  const tick = (t, note, level = .12) => {
    tone({ t, len: .06, level, hz: midi(note), wave: 'triangle' });
    tone({ t, len: .025, level: level * .5, wave: 'noise', filter: ['bandpass', 4000] });
  };
  const buzzer = t => {
    tone({ t, len: .7, level: .09, wave: 'square', hz: 130, filter: ['lowpass', 1800] });
    tone({ t, len: .7, level: .07, wave: 'sawtooth', hz: 137, filter: ['lowpass', 1800] });
  };

  // The round card: curtain whoosh, a drumroll, then a brass sting that grows each round.
  function intro(s) {
    const round = s.round || 1;
    if (sample('intro-' + Math.min(round, 3), 0, .75)) return;
    whoosh(0, .7, .16);
    drumroll(.15, .7 + round * .15);
    const hitAt = .9 + round * .15;
    const stings = { 1: [60, 64, 67, 72], 2: [62, 66, 69, 74], 3: [57, 64, 69, 73, 76] };
    snare(hitAt, .22);
    cymbal(hitAt, .1 + round * .03);
    brass(hitAt, stings[round] || stings[1], .6 + round * .12, .055 + round * .01);
    if (round === 3) impact(hitAt, .35);
  }

  // Writing starts: pencils hit paper, then a bright go-bell.
  function write() {
    if (sample('write', 0, .7)) return;
    scribble(0, .55);
    bell(.5, 84, .1);
    bell(.6, 91, .08);
  }

  // A submission or a vote arrives. Pitch climbs as the room fills; the last
  // one gets a little chord.
  function ready(s) {
    const n = s.ready?.length || 1;
    const total = s.total || n;
    const scale = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93, 96, 98];
    const step = Math.min(n - 1, scale.length - 1);
    if (s.phase === 'vote') {
      if (!sample('card', 0, .45, 1 + step * .03)) slap(0, .12);
      pop(.02, scale[step], .1);
    } else if (!sample('ding', 0, .55, 2 ** ((scale[step] - 72) / 24))) pop(0, scale[step], .16);
    if (n >= total) [84, 88, 91, 96].forEach((note, i) => bell(.12 + i * .06, note, .07));
  }

  // Answer cards deal in one by one; a duel ends with the VS slam.
  function vote(s) {
    const cards = s.options?.length || 2;
    for (let n = 0; n < cards; n++) {
      const at = .07 + n * .055;
      const side = cards === 2 ? (n ? .5 : -.5) : 0;
      if (!sample('card', at, .5, .94 + n * .04)) {
        whoosh(at, .26, .12, true, side);
        slap(at + .3, .18, side);
      }
    }
    if (cards === 2 && s.round !== 3 && !sample('vs-slam', .28, .85)) {
      impact(.3, .3);
      brass(.31, [55, 62], .3, .05);
    }
  }

  // The reveal, beat by beat with the animation.
  function reveal(cue, s) {
    const options = s.options || [];
    const total = options.reduce((sum, o) => sum + (o.votes || 0), 0);
    const best = Math.max(0, ...options.map(o => o.votes || 0));
    // 0.11s: vote bars fill. One rising zip, ending higher for bigger leads.
    if (total) {
      const share = best / total;
      tone({ t: .11, len: .57, level: .06, wave: 'sawtooth', hz: 180, to: 180 + 900 * share, filter: ['lowpass', 900, 3200] });
      tone({ t: .11, len: .57, level: .05, wave: 'noise', attack: .5, filter: ['bandpass', 800, 4000], q: 2 });
    }
    // 0.62s: names, vote counts and points appear.
    options.forEach((o, i) => {
      pop(.62 + i * .035, 76 + i * 2, .1);
      if (o.points > 0) coin(.66 + i * .05, o.won ? .1 : .06);
    });
    // 0.67s: the winner's badge stamps on, and the room reacts.
    if (cue === 'win' && sample('win-sting', .64, .7)) {
      sample('win', .8, .55);
    } else if (cue === 'sweep' && sample('sweep-crash', .6, .95)) {
      sample('ooh', .3, .35);
      sparkle(1, 22, 1.6);
    } else if (cue === 'tie' && sample('tie', .64, .75)) {
      sample('ooh', 1.1, .3);
    } else if (cue === 'empty' && sample('empty', .6, .75)) {
      sample('crickets', 3.5, .55);
    } else if (cue === 'win') {
      impact(.67, .25);
      brass(.68, [65, 69, 72, 77], .55, .06);
      applause(.72, 2.2, 1);
      cheer(.75, 1.3, .035);
    } else if (cue === 'sweep') {
      impact(.64, .55);
      cymbal(.64, .2, 2.4);
      brass(.66, [60, 64, 67, 72], .35, .07);
      brass(1.02, [65, 69, 72, 77, 81], 1.2, .07);
      applause(.7, 3.4, 1.7);
      cheer(.7, 2, .05);
      sparkle(.8, 22, 1.6);
    } else if (cue === 'tie') {
      boing(.66);
      boing(.86, .12);
      brass(1.0, [64, 63], .7, .05);
      applause(1.0, 1.2, .45);
    } else if (cue === 'empty') {
      sadTrombone(.6);
      crickets(2.4);
    } else if (cue === 'solo') {
      bell(.6, 79, .1);
      applause(.8, 1, .3);
    }
    // 0.9s on: voter name tags pop in, 0.12s apart.
    const tags = Math.max(0, ...options.map(o => new Set(o.voters || []).size));
    for (let k = 0; k < tags; k++) pop(.9 + k * .12, 81 + k * 2, .09);
  }

  // Scoreboard rows slide in from the top (the leader first): a woody tick
  // per row, a bell for the leader, and a drumroll before the final scores.
  function tally(s) {
    const final = s.round === 3;
    const rows = s.players?.length || 4;
    const offset = final ? 1.1 : 0;
    if (final ? sample('drumroll', 0, .7) : sample('scoreboard', 0, .6)) {
      for (let i = 0; i < rows; i++) tick(i * .065, 84 - i * 2, .08);
      return;
    }
    if (final) drumroll(0, 1.05, .05, .2);
    for (let i = 0; i < rows; i++) tick(offset + i * .065, 84 - i * 2, .1);
    bell(offset + .02, 88, .1);
    brass(offset + rows * .065 + .1, final ? [60, 64, 67, 72] : [67, 71, 74], .45, .05);
    if (final) { cymbal(offset, .16, 2); applause(offset + .2, 1.8, .8); }
  }

  // Curtain call: the gold mic drops in, fanfare, a big ovation and a shower of sparkles.
  function curtainCall() {
    if (sample('finale', .2, .9)) {
      impact(.5, .3);
      sparkle(.3, 30, 2);
      return;
    }
    whoosh(0, .5, .15, false);
    impact(.5, .45);
    tone({ t: .52, len: .35, level: .04, hz: midi(96), to: midi(100) }); // mic feedback squeak
    cymbal(.5, .2, 2.6);
    [60, 64, 67].forEach((n, i) => brass(.62 + i * .14, [n, n + 12], .25, .06));
    brass(1.08, [60, 64, 67, 72, 76], 1.6, .07);
    applause(.6, 4.5, 1.9);
    cheer(.7, 2.4, .05);
    sparkle(.3, 30, 2);
  }

  return function play(cue, s = {}) {
    if (cue === 'tick' || cue === 'last') return tick(0, cue === 'last' ? 96 : 88, .16);
    if (cue === 'hurry' && sample('hurry', 0, .6)) return;
    if (cue === 'buzzer' && sample('buzzer', 0, .7)) return;
    if (cue === 'hurry') { tone({ hz: midi(81), len: .12, level: .1, wave: 'square', filter: ['lowpass', 3000] }); tone({ t: .14, hz: midi(81), len: .12, level: .1, wave: 'square', filter: ['lowpass', 3000] }); return; }
    if (cue === 'buzzer') return buzzer(0);
    if (cue === 'join') return pop(0, 84, .14);
    if (cue === 'ready') return ready(s);
    if (cue === 'intro') return intro(s);
    if (cue === 'write') return write();
    if (cue === 'vote') return vote(s);
    if (['win', 'sweep', 'tie', 'empty', 'solo'].includes(cue)) {
      if (s.options?.some(o => o.crowd)) [76,81,88].forEach((note,i) => pop(.29 + i*.07,note,.07));
      return reveal(cue, s);
    }
    if (cue === 'tally') return tally(s);
    if (cue === 'end') return curtainCall();
    pop(0, 79, .1);
  };
}
