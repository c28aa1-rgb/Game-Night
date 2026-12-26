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
    } else if (game === 'exploding-kittens') {
      const kind = cue === 'end' ? 'end' : s.event?.kind;
      function flick(t, pitch = 1) {
        hit(4300 * pitch, t, .19, .31, 'noise', 720);
        hit(480 * pitch, t + .048, .1, .21, 'triangle', 180);
      }
      const move = s.event?.move;
      if (s.event?.bottom || kind === 'raised') {
        hit(1700, 0, .52, .24, 'noise', 140);
        hit(135, .17, .47, .18, 'triangle', 630);
      }
      if (cue === 'browse') {
        flick(0, .85);
        flick(.055, 1.15);
        bells([60 + [0, 2, 4, 7, 9][s.settings.deck % 5]], .09);
      } else if (!kind || kind === 'dug' || (kind === 'play' && s.phase !== 'react' && ['collect','grave','bomb'].includes(move))) {
        for (let i = 0; i < 10; i++) flick(i * .058, .73 + .1 * (i % 4));
        stamp(.65);
      } else if (kind === 'play' && move === 'swap') {
        flick(0); flick(.08, .72);
        hit(185, .29, .62, .18, 'triangle', 880);
        hit(880, .29, .62, .14, 'sine', 185);
        click(1.02); click(1.14);
      } else if (kind === 'flipped') {
        flick(0);
        hit(110, .04, .93, .22, 'sine', 690);
        bells([57, 64, 72, 85], .26, .18);
      } else if (kind === 'danger' && move === 'implode') {
        hit(78, 0, 2.38, .34, 'sine', 34);
        for (let i = 0; i < 9; i++) {
          const t = 2.3 * (1 - (1 - i/9)**1.6);
          hit(140 + i*48, t, .38, .12, 'triangle', 60);
          hit(850, t, .28, .11, 'noise', 3400);
        }
      } else if (kind === 'burst' && move === 'implode') {
        if (s.phase !== 'burst') return;
        hit(300, 0, .52, .3, 'noise', 7800);
        hit(900, .03, .45, .16, 'sine', 140);
        stamp(.48);
        hit(165, .49, 1.58, .44, 'sine', 31);
        bells([75, 68, 51], .65, .17);
      } else if (kind === 'danger') {
        flick(0);
        hit(280, .08, .3, .21, 'triangle', 110);
        hit(3200, .15, .9, .17, 'noise', 6800);
        [0,.32,.61].forEach((t,i) => hit(620 + 120*i, t+.2, .17, .15, 'sine', 430));
      } else if (kind === 'end') {
        [0,.12,.24,.53,.82].forEach(t => click(t));
        fanfare(.15);
        stamp(.88);
        bells([72, 76, 79, 84, 88, 91], .88, .11);
        hit(440, 1.62, .22, .17, 'triangle', 840);
        hit(840, 1.82, .54, .17, 'triangle', 392);
        bells([72, 79, 84], 2.29, .045);
      } else if (kind === 'burst') {
        if (s.phase !== 'burst') return; // The report stays up into the next turn.
        hit(4200, 0, .35, .24, 'noise', 7200);
        stamp(.14);
        hit(135, .15, 1.25, .42, 'sine', 40);
        hit(1800, .15, 1.45, .48, 'noise', 180);
        hit(710, .33, .88, .15, 'triangle', 80);
      } else if (kind === 'tap') {
        click(); click(.09);
        hit(1200, .12, .3, .23, 'noise', 230);
        bells([64, 71, 76, 83], .23);
      } else if (kind === 'cap') {
        stamp(0);
        hit(390, 0, .25, .21, 'triangle', 210);
        hit(310, .12, .29, .2, 'triangle', 140);
      } else if (kind === 'dared') {
        const strikes = Math.min(5, s.turns);
        hit(2500, 0, .23, .24, 'noise', 110);
        for (let i = 0; i < strikes; i++) {
          stamp(.1 + i * .16);
          hit(180 + i*80, .1 + i*.16, .28, .19, 'triangle', 65);
        }
      } else if (kind === 'sorted' || kind === 'raised') {
        for (let i = 0; i < (s.event.count || 1); i++) flick(i*.081,.83 + i*.08);
        click(.74);
      } else if (kind === 'blocked') {
        stamp(0);
        bells([64, 52], .12);
      } else if (kind === 'play' && move === 'reverse') {
        hit(820, 0, .27, .17, 'sine', 180);
        hit(180, .23, .43, .22, 'sine', 820);
      } else if (kind === 'peeked') {
        bells([76, 79, 83], 0, .12);
      } else if (kind === 'passed') {
        hit(360, 0, .32, .2, 'sine', 1120);
        flick(.12);
      } else {
        flick(0);
        if (s.event?.from) s.event.from.slice(1).forEach((_,i) => flick(.07*(i+1)));
        if (kind === 'given' || kind === 'five' || kind === 'three' && s.event.found) bells([72, 79], .09);
        if (kind === 'hidden' || kind === 'bury') {
          hit(440, .08, .3, .18, 'sine', 105);
          click(.26);
        } else if (kind === 'draw') {
          hit(370, .07, .23, .12, 'triangle', 520);
          bells([76], .16);
        } else if (kind === 'asked') bells([67,72], .1);
        else if (kind === 'play') {
          if (s.phase === 'react') hit(460, .09, .32, .14, 'sine', 710);
          else bells([67, 74, 79], .08, .055);
        }
      }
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
