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
  let pending;
  byId('join').addEventListener('click', () => {
    error.textContent = '';
    room.showModal();
    code.select();
  });
  room.addEventListener('close', () => pending?.abort());
  code.addEventListener('input', () => { error.textContent = ''; });
  byId('entry').addEventListener('submit', async event => {
    event.preventDefault();
    const value = code.value.toUpperCase();
    const url = 'https://game-night-qnpb.onrender.com/j/' + encodeURIComponent(value);
    pending = new AbortController();
    const { signal } = pending;
    submit.disabled = code.readOnly = true;
    submit.textContent = 'Looking up room…';
    try {
      // The QR route redirects for registered rooms. Karaoke keeps its own directory.
      const result = await fetch(url, { method: 'HEAD', redirect: 'manual', signal });
      if (result.type === 'opaqueredirect') return location.assign(url);
      if (result.status !== 404) throw new Error();
      if (/^[A-Z]{4}$/.test(value)) {
        const party = await fetch('https://game-night-qnpb.onrender.com/karaoke-api/rooms/' + value, { signal });
        if (party.ok) return location.assign('/Game-Night/karaoke/?join=' + value);
        if (party.status !== 404) throw new Error();
      }
      error.textContent = 'No open room with that code. Check the TV and try again.';
    } catch {
      if (!signal.aborted) error.textContent = 'Couldn’t reach the game. Please try again.';
    } finally {
      submit.disabled = code.readOnly = false;
      submit.textContent = 'Join game →';
      if (room.open) code.select();
    }
  });
})();
