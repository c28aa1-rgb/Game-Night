// Short, original Web Audio cues. All nodes feed the current turn's gain,
// including scheduled notes, so a skip or mute can cut off a whole cue.
import { comedySounds } from './comedy-sfx.js';
import { clipUrl } from './recordings';
import { tumble } from '../../farkle/rules';

export function instruments(ctx, bus, game, load) {
  if (game === 'quiplash') return comedySounds(ctx, bus, load);
  // Farkle's recordings (scripts/farkle-sfx.py) are fetched while the lobby is
  // open. One that arrives late still lands on its beat, or is skipped.
  function recording(name, delay = 0, level = 1) {
    const start = ctx.currentTime + delay;
    Promise.resolve(load('sfx/farkle-' + name)).then(data => {
      if (!data || ctx.currentTime > start + .4) return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = data;
      gain.gain.value = level;
      source.connect(gain).connect(bus);
      source.start(Math.max(ctx.currentTime, start));
    }).catch(() => {});
  }
  if (game === 'farkle') for (const name of ['throw', 'lose', 'bank', 'hot', 'last', 'win']) load('sfx/farkle-' + name);
  // Liar's Dice plays a recorded dice roll on the TV. The TV builds these
  // instruments afresh at every stage and plays the roll at once, so the roll
  // waits briefly for the recording (cached after the first load) rather
  // than falling back to the synthesized roll below, which only stands in if
  // the file can't be had within a second.
  let diceRoll = null;
  if (game === 'liars-dice') {
    const get = load || (name => fetch(clipUrl(name))
      .then(res => res.ok ? res.arrayBuffer() : null)
      .then(bytes => bytes && ctx.decodeAudioData(bytes)));
    diceRoll = Promise.resolve(get('sfx/dice-roll')).catch(() => null);
  }
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let n = 0; n < samples.length; n++) samples[n] = 2 * Math.random() - 1;

  function hit(hz, delay, length, level, shape = 'sine', end = hz) {
    const start = ctx.currentTime + delay;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(level, start + .006);
    env.gain.exponentialRampToValueAtTime(.0001, start + length);
    env.connect(bus);
    let source;
    if (shape === 'noise') {
      source = ctx.createBufferSource();
      source.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(hz, start);
      filter.frequency.exponentialRampToValueAtTime(end, start + length);
      source.connect(filter).connect(env);
    } else {
      source = ctx.createOscillator();
      source.type = shape;
      source.frequency.setValueAtTime(hz, start);
      source.frequency.exponentialRampToValueAtTime(end, start + length);
      source.connect(env);
    }
    source.start(start);
    source.stop(start + length + .02);
  }

  function bells(notes, delay = 0, spacing = .095) {
    notes.forEach((note, i) => {
      const hz = 440 * 2 ** ((note - 69) / 12);
      const t = delay + i * spacing;
      hit(hz, t, .78, .15);
      hit(hz * 2.01, t, .32, .055);
      hit(hz * 3, t, .12, .02);
      hit(hz, t + .18, .65, .038);
    });
  }
  function stamp(t) {
    hit(155, t, .29, .42, 'sine', 48);
    hit(850, t, .14, .35, 'noise', 290);
    hit(2500, t + .038, .11, .21, 'noise');
  }
  function click(t = 0) {
    hit(1200, t, .052, .21, 'noise');
    hit(345, t + .02, .085, .16, 'triangle', 185);
  }
  function fanfare(t) {
    [65, 69, 72, 77].forEach((note, i) => {
      const hz = 440 * 2 ** ((note - 69) / 12);
      hit(hz * .91, t + i * .092, .45, .13, 'triangle', hz * 1.12);
    });
    bells([69, 72, 77, 81], t + .29, .04);
  }

  // A die striking a die: two bright, inharmonic partials that die in a few
  // milliseconds, plus a sharp tick. On wood it also knocks the table.
  function clack(t, level, wood = false) {
    const base = 1900 + Math.random() * 1700;
    hit(base, t, .022, level * .55);
    hit(base * 1.53, t, .014, level * .3);
    hit(5200, t, .009, level * .5, 'noise', 7000);
    if (wood) hit(260 + Math.random() * 160, t, .07, level * .7, 'triangle', 150);
  }
  // Dice in a cup: four shakes, the cup slammed down, then the dice tumbling
  // out across the table and settling. About two and a half seconds.
  function roll() {
    const late = new Promise(resolve => setTimeout(() => resolve(null), 1000));
    Promise.race([diceRoll || Promise.resolve(null), late]).then(buffer => {
      if (!buffer) return synthRoll();
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      gain.gain.value = .9;
      source.connect(gain).connect(bus);
      source.start();
    });
  }
  function synthRoll() {
    for (let shake = 0; shake < 4; shake++) {
      const at = shake * .37;
      hit(230, at, .09, .13, 'triangle', 150);
      hit(700, at, .08, .1, 'noise', 520);
      for (let i = 0; i < 9; i++) clack(at + .012 + i * .019 + Math.random() * .012, .26 - i * .012);
      for (let i = 0; i < 4; i++) clack(at + .2 + i * .03 + Math.random() * .01, .12);
    }
    const slam = 1.55;
    hit(135, slam, .26, .5, 'sine', 46);
    hit(420, slam, .09, .26, 'noise', 180);
    let t = slam + .05;
    for (let i = 0; i < 15; i++) {
      clack(t, .3 * (1 - i / 17), true);
      if (i % 3 === 1) clack(t + .011, .14 * (1 - i / 17), true);
      t += .028 + i * .0055 + Math.random() * .018;
    }
  }

  return function play(cue, s) {
    if (cue === 'tick' || cue === 'last') {
      const pitch = cue === 'last' ? 1280 : 810;
      hit(pitch, 0, .145, .18, 'sine', pitch * .86);
      hit(2550, 0, .045, .11, 'noise');
      return;
    }
    if (cue === 'join' || cue === 'ready') {
      if (game === 'dixit') bells(cue === 'join' ? [74, 81] : [76]);
      else if (game === 'secret-hitler') click();
      else hit(360, 0, .14, .16, 'sine', cue === 'join' ? 960 : 710);
      return;
    }
    if (game === 'farkle') {
      // The dice are scooped up, then thrown: the clatter starts on the throw.
      if (cue === 'pick' || cue === 'farkle') recording('throw', .3);
      if (cue === 'pick' && s.hot) recording('hot', 0, .7);
      if (cue === 'farkle') recording('lose', tumble / 1000 + .05);
      if (cue === 'banked') recording(s.result.triggered ? 'last' : 'bank');
      if (cue === 'end') recording('win');
    } else if (game === 'shook-up') {
      // Stand-ins until the theme is settled: a tab cracking and some fizz.
      const kind = cue === 'end' ? 'end' : s.event?.kind;
      if (kind === 'end') fanfare(0);
      else if (kind === 'draw') { click(); hit(5200, .04, .5, .16, 'noise', 7800); }
      else if (kind === 'burst') { stamp(0); hit(900, .05, 1.6, .5, 'noise', 6500); hit(420, .1, 1.1, .16, 'triangle', 70); }
      else if (kind === 'tap') { stamp(0); for (let i = 0; i < 3; i++) hit(1500, .5 + i * .17, .07, .3, 'triangle', 1100); }
      else if (kind === 'cap') { hit(2100, 0, .12, .3, 'triangle', 900); stamp(.05); }
      else if (kind) { click(); hit(300, .03, .16, .14, 'triangle', 520); }
    } else if (game === 'liars-dice') {
      if (cue === 'roll') {
        roll();
      } else if (cue === 'raise') {
        click();
        hit(280, .03, .22, .18, 'triangle', 560);
        bells([74], .09);
      } else if (cue === 'reveal') {
        stamp(0);
        hit(1040, .07, .56, .14, 'sine', 320);
        for (let i = 0; i < 5; i++) click(.43 + i * .065);
        stamp(.82);
        bells([57, 64, 69], .84);
      } else if (cue === 'end') {
        stamp(0);
        fanfare(.12);
        bells([77, 81, 84, 89], .82);
      }
    } else if (game === 'dixit') {
      // Flutter of paper, then a glassy chord as each group of cards turns.
      hit(2300, 0, .42, .11, 'noise', 630);
      bells(({ clue: [62, 69, 76], decoy: [69, 73], guess: [66, 71, 74],
        reveal: [62, 69, 73, 78, 81], end: [59, 66, 71, 74, 78, 81, 86] })[cue] || [74], .04, .13);
    } else if (game === 'secret-hitler') {
      // Relay clicks and public outcomes only. No cues depend on hidden roles.
      click();
      if (cue === 'brief' || cue === 'ballot') { click(.095); hit(240, .145, .55, .2, 'triangle'); }
      if (cue === 'nominate') hit(1800, .05, .41, .16, 'noise', 330);
      if (cue === 'signal' || cue === 'route') {
        hit(640, .05, .17, .1);
        hit(640, .24, cue === 'route' ? .44 : .17, .1);
      }
      if (['light', 'dark', 'rejected', 'deadlock', 'missed'].includes(cue)) {
        stamp(.12);
        if (cue === 'light') bells([52, 59, 64], .2);
        else hit(157, .24, 1.1, .24, 'triangle', 57);
      }
    } else if (cue === 'vote') {
      hit(390, 0, .24, .17, 'noise', 2300);
      hit(200, .13, .2, .24, 'triangle', 390);
      hit(250, .27, .2, .24, 'triangle', 500);
    } else if (cue === 'write') {
      click(); click(.12);
    } else if (cue === 'end') {
      stamp(.08); fanfare(.16);
    } else if (cue === 'win' || cue === 'sweep' || cue === 'tie') {
      for (let n = 0; n < 9; n++) hit(1600, n * .068, .085, .08 + n * .011, 'noise');
      stamp(.68);
      if (cue === 'sweep') fanfare(.69);
      else if (cue === 'win') bells([69, 72, 77], .68, .064);
      else hit(330, .72, .48, .19, 'triangle', 196);
    } else click();
  };
}
