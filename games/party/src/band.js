// Short, original Web Audio cues. All nodes feed the current turn's gain,
// including scheduled notes, so a skip or mute can cut off a whole cue.
export function instruments(ctx, bus, game) {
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

  return function play(cue) {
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
    if (game === 'liars-dice') {
      if (cue === 'roll') {
        // Two shakes inside the cup, then progressively quieter bounces.
        for (const start of [0, .19]) {
          hit(780, start, .23, .23, 'noise', 4200);
          for (let i = 0; i < 5; i++) hit(950 + Math.random() * 800, start + i * .026, .048, .08, 'triangle', 510);
        }
        stamp(.4);
        for (let i = 0; i < 9; i++) {
          const t = .44 + i * .052 + Math.random() * .035;
          hit(2600, t, .063, .34 - i * .03, 'noise');
          hit(620 + Math.random() * 480, t, .09, .14 - i * .014, 'triangle', 360);
        }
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
