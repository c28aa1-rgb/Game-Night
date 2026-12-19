/* global catalog, tizen */
(function () {
  'use strict';
  fetch(catalog.backend + '/healthz', {
    mode: 'no-cors', credentials: 'omit', cache: 'no-store'
  }).catch(() => {});
  const $ = id => document.getElementById(id);
  const grid = $('games');
  const overlay = $('overlay');
  const choices = $('choices');
  let selected = 0;
  let frame = null;
  let timer;
  const keys = { 13: 'Enter', 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown', 10009: 'Escape', 27: 'Escape' };

  function select(index) {
    if (!grid.children[index]) return;
    selected = index;
    const game = catalog.games[index];
    $('name').textContent = game.name;
    $('description').textContent = game.hint || game.tagline;
    $('details').textContent = game.players + '\n' + game.time;
    grid.children[index].focus();
    try { localStorage.setItem('lastGame', game.id); } catch (_) { /* Storage is optional. */ }
  }

  function resume() {
    overlay.hidden = true;
    if (frame) frame.contentWindow.focus();
    else select(selected);
  }

  function ask(title, hint, cancel, action, confirm) {
    $('question').textContent = title;
    $('hint').textContent = hint;
    choices.textContent = '';
    overlay.hidden = false;
    for (const [label, callback] of [[cancel, resume], [action, confirm]]) {
      const button = document.createElement('button');
      button.textContent = label;
      button.onclick = callback;
      choices.appendChild(button);
    }
    choices.firstChild.focus();
  }

  function home() {
    clearTimeout(timer);
    if (frame) frame.remove();
    frame = null;
    $('screen').hidden = $('loading').hidden = overlay.hidden = true;
    $('library').hidden = false;
    select(selected);
  }

  function back() {
    if (!overlay.hidden) return resume();
    if (!$('loading').hidden) return home();
    if (frame) {
      ask('Leave ' + catalog.games[selected].name + '?', 'This TV will disconnect from the game.', 'Keep playing', 'Game library', home);
    } else {
      ask('Exit Game Night?', 'You can reopen the app from Samsung Apps.', 'Stay', 'Exit', () => {
        if (window.tizen) tizen.application.getCurrentApplication().exit();
        else { resume(); window.close(); }
      });
    }
  }

  function failed() {
    home();
    ask('Couldn’t open the game', 'Check the TV’s internet connection and try again.', 'Game library', 'Retry', launch);
  }

  function launch() {
    const game = catalog.games[selected];
    if (!navigator.onLine) return failed();
    overlay.hidden = true;
    $('screen').hidden = $('loading').hidden = false;
    $('library').hidden = true;
    $('poster').src = game.art;
    $('loading').className = game.id;
    const titles = {
      quiplash: 'Lights up…', 'secret-hitler': 'Establishing a secure line…', dixit: 'Opening the gallery…'
    };
    $('opening').textContent = titles[game.id] || 'Opening ' + game.name + '…';
    frame = document.createElement('iframe');
    frame.name = 'GameNightTV';
    frame.title = game.name;
    frame.allow = 'autoplay; fullscreen; encrypted-media';
    frame.src = game.url;
    $('screen').appendChild(frame);
    timer = setTimeout(failed, 30000);
  }

  window.addEventListener('message', event => {
    if (!frame || event.source !== frame.contentWindow || event.origin !== catalog.origin) return;
    if (event.data === 'gn:home') return home();
    if (event.data === 'gn:loading') {
      clearTimeout(timer);
      $('loading').hidden = false;
      timer = setTimeout(failed, 30000);
    }
    if (event.data === 'gn:back' && overlay.hidden) back();
    if (event.data === 'gn:ready') {
      clearTimeout(timer);
      $('loading').hidden = true;
      if (overlay.hidden) frame.contentWindow.focus();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (!overlay.hidden) choices.firstChild.focus();
    else if ($('loading').hidden) resume();
  });
  window.addEventListener('keydown', event => {
    const key = keys[event.keyCode] || event.key;
    if (key !== 'Escape' && key !== 'Enter' && !key.startsWith('Arrow')) return;
    event.preventDefault();
    if (event.repeat && (key === 'Escape' || key === 'Enter')) return;
    if (key === 'Escape') return back();
    if (!overlay.hidden) {
      if (key === 'Enter') document.activeElement.click();
      else if (key === 'ArrowLeft' || key === 'ArrowUp') choices.firstChild.focus();
      else choices.lastChild.focus();
      return;
    }
    if (frame) { frame.contentWindow.focus(); return; }
    if (key === 'Enter') return launch();
    if (key === 'ArrowLeft' && selected % 4) select(selected - 1);
    if (key === 'ArrowRight' && selected % 4 !== 3) select(selected + 1);
    if (key === 'ArrowUp') select(selected - 4);
    if (key === 'ArrowDown') select(selected + 4);
  });

  catalog.games.forEach((game, i) => {
    const tile = document.createElement('button');
    tile.className = 'tile';
    const art = document.createElement('img');
    art.src = game.art;
    art.alt = game.name;
    tile.appendChild(art);
    if (game.draft) {
      const label = document.createElement('span');
      label.textContent = 'In progress';
      tile.appendChild(label);
    }
    tile.onclick = () => { select(i); launch(); };
    grid.appendChild(tile);
  });
  try { selected = Math.max(0, catalog.games.findIndex(game => game.id === localStorage.getItem('lastGame'))); }
  catch (_) { /* Use the first game. */ }
  select(selected);
})();
