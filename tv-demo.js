// Isolated sixteen-second loop. No Spotify traffic or room registration.
(() => {
  document.body.classList.add('demo');
  const controls = document.createElement('nav');
  controls.className = 'demo-controls';
  controls.innerHTML = `
    <button class="btn btn--ghost" id="hear">Play demo</button>
    <button class="btn" id="jump">Reveal</button>
    <a class="btn btn--ghost" href="/Game-Night/hitster/tv/">Exit</a>`;
  document.body.append(controls);
  const timeline = [
    ['1978', 'Electric Honey', 'Night Drive'],
    ['1986', 'Silver Radio', 'The Skylines'],
    ['1998', 'In the Static', 'Juno Park'],
    ['2011', 'Sunday Heat', 'Paper Islands'],
    ['2022', 'Side Streets', 'The Parallels'],
  ].map(([year,title,artist]) => ({year:Number(year), title, artist}));
  const players = ['Maya','Alex','Jules','Sam'].map((name,id) => ({
    id, name, timeline: id ? [] : timeline, score: [5,2,4,3][id], connected:true,
  }));
  const demoLyrics = `[00:00]Take a long way
[00:02]Through city lights
[00:04]Keep our headlights
[00:06]On blue water
[00:08]<00:08>Under <00:08.5>the <00:09>neon <00:09.5>sky
[00:10]We come alive
[00:12]Chasing the last light
[00:14]All the way home`;

  // A short original instrumental. The audio clock also drives the example captions.
  let context, loop, origin, offset = 0, paused = true;
  function makeLoop() {
    const buffer = context.createBuffer(1, context.sampleRate * 16, context.sampleRate);
    const samples = buffer.getChannelData(0);
    function note(start, hz, length, gain, kick = false) {
      for (let i = 0; i < length * buffer.sampleRate; i++) {
        const t = i / buffer.sampleRate;
        const cycles = hz*t + (kick ? 2.8 * (1-Math.exp(-35*t)) : 0);
        const envelope = Math.min(1, t*180) * Math.exp(-5*t/length);
        samples[Math.round(start*buffer.sampleRate)+i] += gain*envelope*Math.sin(cycles*2*Math.PI);
      }
    }
    for (let i = 0; i < 32; i++) {
      const root = [110, 87.31, 130.81, 98][Math.floor(i/4)%4];
      note(i/2, 50, .34, .18, true);
      note(i/2, root, .49, .12);
      note(i/2+.25, root*[4,6,8,6][i%4], .24, .055);
    }
    return buffer;
  }
  const time = () => paused ? offset : (offset + context.currentTime - origin) % 16;
  function seek(position, play) {
    loop?.stop();
    loop = null;
    offset = position;
    paused = !play;
    if (play) {
      context ||= new AudioContext();
      context.resume();
      loop = context.createBufferSource();
      loop.buffer = makeLoop();
      loop.loop = true;
      loop.connect(context.destination);
      origin = context.currentTime;
      loop.start(0, offset);
    }
    el('hear').textContent = paused ? 'Play demo' : 'Pause';
    draw(true);
  }
  function draw(refresh) {
    const position = time();
    const revealing = position >= 8;
    const phase = revealing ? 'revealing' : 'playing';
    if (state?.phase !== phase) {
      state = {phase, round: 6, players, placerId: 0, targetCards: 10, stealBlocked: [],
        stealClockStarted:true, lastReveal: revealing ? {placerName:'Maya', placerId:0, correct:true,
          card: {year:1993,title:'Neon Sky',artist:'The Afterglow'}} : null};
      render();
      el('round-label').textContent = 'Demo · Round 6';
      el('jump').textContent = revealing ? 'Guess again' : 'Reveal';
    }
    stealOpensAt = Date.now() + (8-position)*1000;
    updateStealClock();
    el('disc').classList.toggle('record--paused', paused);
    el('wave').classList.toggle('is-idle', paused);
    el('progress-fill').style.width = (position/16*100)+'%';
    el('np-elapsed').textContent = formatTime(position*1000);
    HitsterStage.demoTime(position, paused, refresh ? demoLyrics : null);
  }
  el('hear').onclick = () => seek(time(), paused);
  el('jump').onclick = () => seek(time() >= 8 ? 0 : 8, true);
  draw(true);
  setInterval(() => { if (!paused) draw(false); }, 80);
})();
