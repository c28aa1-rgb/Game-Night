/* global catalog */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const grid = $('games');
  const overlay = $('overlay');
  const choices = $('choices');
  const columns = 4;
  const pageSize = columns * 3;
  let selected = 0;
  let playing = false;
  let timer;
  const keys = { 13: 'Enter', 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown', 10009: 'Escape', 27: 'Escape' };
  const send = (type, props) => parent.postMessage({ type, ...props }, '*');

  function select(index) {
    const game = catalog.games[index];
    if (!game) return;
    selected = index;
    const page = Math.floor(index / pageSize);
    const pages = Math.ceil(catalog.games.length / pageSize);
    if (pages > 1) {
      $('page').textContent = (page > 0 ? '↑ ' : '') + (page + 1) + ' / ' + pages + (page + 1 < pages ? ' ↓' : '');
      Array.from(grid.children).forEach((tile, i) => { tile.hidden = Math.floor(i / pageSize) !== page; });
    }
    $('name').textContent = game.name;
    $('description').textContent = game.hint || game.tagline;
    $('details').textContent = game.players + '\n' + game.time;
    grid.children[index].focus();
    send('selection', { id: game.id });
  }

  function resume() {
    overlay.hidden = true;
    if (playing) send('show');
    else {
      select(selected);
      send('idle');
    }
  }

  function ask(title, hint, cancel, action, confirm) {
    send('busy');
    if (playing) send('pause');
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
    send('close');
    playing = false;
    $('loading').hidden = overlay.hidden = true;
    $('library').hidden = false;
    resume();
  }

  function back() {
    if (!overlay.hidden) return resume();
    if (!$('loading').hidden) return home();
    if (playing) {
      ask('Leave ' + catalog.games[selected].name + '?', 'This TV will disconnect from the game.', 'Keep playing', 'Game library', home);
    } else {
      ask('Exit Game Night?', 'You can reopen the app from Samsung Apps.', 'Stay', 'Exit', () => send('exit'));
    }
  }

  function failed() {
    home();
    ask('Couldn’t open the game', 'Check the TV’s internet connection and try again.', 'Game library', 'Retry', launch);
  }

  function launch() {
    const game = catalog.games[selected];
    if (!navigator.onLine) return failed();
    playing = true;
    overlay.hidden = true;
    $('loading').hidden = false;
    $('library').hidden = true;
    $('poster').src = game.art;
    $('loading').className = game.id;
    const titles = {
      quiplash: 'Lights up…', 'secret-hitler': 'Establishing a secure line…', dixit: 'Opening the gallery…'
    };
    $('opening').textContent = titles[game.id] || 'Opening ' + game.name + '…';
    send('busy');
    send('launch', { path: game.path });
    timer = setTimeout(failed, 30000);
  }

  window.addEventListener('message', event => {
    if (event.source !== parent) return;
    const { type, data } = event.data;
    if (type === 'select') return select(Math.max(0, catalog.games.findIndex(g => g.id === data)));
    if (type === 'gn:back') return back();
    if (!playing) return;
    if (type === 'gn:home') return home();
    if (type === 'gn:loading') {
      send('pause');
      clearTimeout(timer);
      $('loading').hidden = false;
      timer = setTimeout(failed, 30000);
    }
    if (type === 'gn:ready') {
      clearTimeout(timer);
      $('loading').hidden = true;
      if (overlay.hidden) send('show');
    }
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
    if (playing) return;
    if (key === 'Enter') return launch();
    if (key === 'ArrowLeft' && selected % columns) select(selected - 1);
    if (key === 'ArrowRight' && selected % columns !== columns - 1) select(selected + 1);
    if (key === 'ArrowUp') select(selected - columns);
    if (key === 'ArrowDown' && Math.floor(selected / columns) < Math.floor((catalog.games.length - 1) / columns)) {
      select(Math.min(selected + columns, catalog.games.length - 1));
    }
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

  window.addEventListener('load', () => {
    if (grid.childElementCount && Array.from(document.querySelectorAll('#library img')).every(img => img.naturalWidth)) {
      parent.postMessage('ready', '*');
    }
  });
})();
