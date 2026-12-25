(() => {
  const byId = id => document.getElementById(id);
  const cards = [...document.querySelectorAll('.shelf .card')];
  const size = byId('size');
  function filterGames() {
    const n = Number(size.value);
    for (const card of cards) {
      const { min, max } = card.dataset;
      card.hidden = !!n && (n < Number(min) || (!!max && n > Number(max)));
    }
    const count = cards.filter(card => !card.hidden).length;
    byId('count').textContent = count + (count === 1 ? ' game' : ' games');
    byId('pick').disabled = !count;
  }
  size.addEventListener('change', filterGames);
  window.addEventListener('pageshow', filterGames);

  const choice = byId('choice');
  let last;
  function pick() {
    const pool = cards.filter(card => !card.hidden);
    const options = pool.length > 1 ? pool.filter(card => card !== last) : pool;
    const selected = options[Math.floor(Math.random() * options.length)];
    if (!selected) return;
    last = selected;
    byId('selection').replaceChildren(selected.cloneNode(true));
    byId('tagline').textContent = selected.dataset.tagline;
    byId('setup').textContent = selected.dataset.setup;
    byId('play').href = selected.href;
    byId('again').hidden = pool.length < 2;
    if (!choice.open) choice.showModal();
  }
  byId('pick').addEventListener('click', pick);
  byId('again').addEventListener('click', pick);
  for (const dialog of [choice, byId('room')]) {
    dialog.querySelector('.close').addEventListener('click', () => dialog.close());
  }

  const room = byId('room');
  const code = byId('code');
  const error = byId('error');
  const submit = byId('entry').querySelector('button');
  const hint = byId('join-hint');
  const instruction = hint.textContent;
  let pending;

  function resetJoin() {
    pending?.abort();
    pending = null;
    code.readOnly = submit.disabled = false;
    submit.textContent = 'Join game →';
    hint.textContent = instruction;
  }

  byId('join').addEventListener('click', () => {
    error.textContent = '';
    room.showModal();
    code.select();
  });
  room.addEventListener('close', resetJoin);
  // Keep the join dialog inside the part of the screen the keyboard leaves.
  const viewport = window.visualViewport;
  if (viewport) {
    const follow = () => {
      document.documentElement.style.setProperty('--keyboard-top', viewport.offsetTop + 'px');
      document.documentElement.style.setProperty('--keyboard-room', viewport.height + 'px');
    };
    viewport.addEventListener('resize', follow);
    viewport.addEventListener('scroll', follow);
    follow();
  }
  window.addEventListener('pageshow', event => {
    if (event.persisted) resetJoin();
  });
  code.addEventListener('input', () => { error.textContent = ''; });

  async function resolveRoom(value, signal) {
    const result = await fetch('https://game-night-qnpb.onrender.com/api/join/' + encodeURIComponent(value), { signal });
    if (result.ok) return result.json();
    if (result.status !== 404) throw new Error();
    // Karaoke keeps its own room directory.
    if (/^[A-Z]{4}$/.test(value)) {
      const party = await fetch('https://game-night-qnpb.onrender.com/karaoke-api/rooms/' + value, { signal });
      if (party.ok) return { url: '/Game-Night/karaoke/?join=' + value, name: 'Karaoke' };
      if (party.status !== 404) throw new Error();
    }
    return null;
  }

  byId('entry').addEventListener('submit', async event => {
    event.preventDefault();
    if (pending) return;
    const value = code.value.toUpperCase();
    pending = new AbortController();
    const { signal } = pending;
    error.textContent = '';
    code.blur();
    code.readOnly = submit.disabled = true;
    hint.textContent = 'Finding your game…';
    submit.textContent = 'Checking room…';
    const slow = setTimeout(() => {
      if (!signal.aborted) hint.textContent = 'Still connecting. The server may be waking up.';
    }, 3500);
    const timeout = setTimeout(() => {
      if (signal.aborted) return;
      resetJoin();
      error.textContent = 'The server took too long. Please try again.';
    }, 65000);
    try {
      const match = await resolveRoom(value, signal);
      if (signal.aborted || !room.open) return;
      if (match) {
        const link = new URL(match.url, location.origin);
        if (link.origin !== location.origin) throw new Error();
        hint.textContent = 'Room found! Opening ' + (match.name || 'your game') + '…';
        submit.textContent = 'Joining…';
        // Keep the success state visible through navigation, even on slow phones.
        location.assign(link.href);
        return;
      }
      error.textContent = 'No open room with that code. Check the TV and try again.';
    } catch {
      if (signal.aborted) return;
      error.textContent = 'Couldn’t reach the game. Please try again.';
    } finally {
      clearTimeout(slow);
      clearTimeout(timeout);
    }
    resetJoin();
    code.select();
  });
  // Read the room code from any game's QR on the TV. A home-screen web app
  // can't receive links from the Camera app, so it scans here instead.
  const scanner = byId('scanner');
  const video = scanner.querySelector('video');
  const scanHint = byId('scan-hint');
  const cancel = byId('scan-cancel');
  const pointAt = scanHint.textContent;
  const valid = new RegExp('^' + code.pattern + '$');
  let stopScan = null;
  let reader;

  function roomFromScan(text) {
    const raw = String(text || '').trim();
    if (valid.test(raw)) return raw.toUpperCase();
    try {
      const url = new URL(raw);
      const param = url.searchParams.get('room') || url.searchParams.get('join');
      if (param && valid.test(param)) return param.toUpperCase();
      const short = url.pathname.match(/\/j\/([A-Za-z0-9]{2,8})\/?$/);
      if (short) return short[1].toUpperCase();
    } catch { /* not a link */ }
    return null;
  }

  function loadReader() {
    reader ||= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/Game-Night/hub/vendor/jsqr.js';
      script.onload = () => window.jsQR ? resolve(window.jsQR) : reject(new Error());
      script.onerror = () => { reader = null; reject(new Error()); };
      document.head.append(script);
    });
    return reader;
  }

  function cameraTrouble(message) {
    scanHint.textContent = message;
    cancel.textContent = 'Type the code';
  }

  async function startScan() {
    scanHint.textContent = pointAt;
    cancel.textContent = 'Cancel';
    scanner.showModal();
    let stopped = false;
    let stream = null;
    let frame = 0;
    stopScan = () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach(track => track.stop());
      video.srcObject = null;
    };
    if (!navigator.mediaDevices?.getUserMedia) {
      return cameraTrouble('This browser can’t use the camera. Type the code from the TV instead.');
    }
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    try {
      const [decode, media] = await Promise.all([
        loadReader(),
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }),
      ]);
      stream = media;
      if (stopped) return stopScan();
      video.srcObject = stream;
      await video.play().catch(() => {});
      const tick = () => {
        if (stopped) return;
        if (video.readyState >= 2 && video.videoWidth) {
          const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
          canvas.width = Math.round(video.videoWidth * scale);
          canvas.height = Math.round(video.videoHeight * scale);
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          const image = context.getImageData(0, 0, canvas.width, canvas.height);
          const found = decode(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
          const value = found?.data && roomFromScan(found.data);
          if (value) {
            navigator.vibrate?.(30);
            scanner.close();
            code.value = value;
            byId('join').click();
            byId('entry').requestSubmit();
            return;
          }
          if (found?.data) scanHint.textContent = 'That QR code isn’t a Game Night room. Point at the one on the TV.';
        }
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    } catch (problem) {
      if (stopped) return;
      cameraTrouble(problem?.name === 'NotAllowedError'
        ? 'Camera access is off. Allow it in Settings, or type the code from the TV.'
        : 'The camera couldn’t start. Type the code from the TV instead.');
    }
  }

  byId('scan').addEventListener('click', startScan);

  // Test sound: plays a short clip of the Quiplash host so the room can check
  // the speakers before a game. Tap again to stop.
  const soundTest = byId('sound-test');
  const soundLabel = soundTest.querySelector('span');
  let testClip = null;
  const resetSoundTest = () => {
    soundTest.classList.remove('playing');
    soundLabel.textContent = 'Test sound';
    testClip = null;
  };
  soundTest.addEventListener('click', () => {
    if (testClip) { testClip.pause(); return resetSoundTest(); }
    const clip = new Audio('/Game-Night/hub/party/audio/soundcheck.mp3');
    testClip = clip;
    soundTest.classList.add('playing');
    soundLabel.textContent = 'Stop';
    clip.onended = () => { if (testClip === clip) resetSoundTest(); };
    clip.play().catch(() => {
      if (testClip !== clip) return;
      resetSoundTest();
      soundLabel.textContent = 'No sound — tap again';
    });
  });
  scanner.addEventListener('close', () => stopScan?.());
  cancel.addEventListener('click', () => {
    const typeInstead = cancel.textContent !== 'Cancel';
    scanner.close();
    if (typeInstead) byId('join').click();
  });

  const invite = new URLSearchParams(location.search).get('room');
  if (invite && new RegExp('^' + code.pattern + '$').test(invite)) {
    code.value = invite.toUpperCase();
    byId('join').click();
    byId('entry').requestSubmit();
  }
})();
