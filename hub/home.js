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
  const invite = new URLSearchParams(location.search).get('room');
  if (invite && new RegExp('^' + code.pattern + '$').test(invite)) {
    code.value = invite.toUpperCase();
    byId('join').click();
    byId('entry').requestSubmit();
  }
})();
