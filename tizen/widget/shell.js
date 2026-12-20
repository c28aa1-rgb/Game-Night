/* global settings, tizen */
// Only this installed shell controls the Samsung app and the game frame.
// Updated library documents run in an opaque, script-only sandbox.
(() => {
  'use strict';
  const root = new URL(settings.root);
  const options = { cache: 'no-store', credentials: 'omit', redirect: 'error' };
  let current, staging, game;
  let selected, busy = false, checking = false;
  try { selected = localStorage.getItem('lastGame'); } catch (_) {}

  function send(type, data) {
    if (current) current.frame.contentWindow.postMessage({ type, data }, '*');
  }

  // One atomic record includes every image, font, style and script. A failed
  // write (e.g. a TV with no space left) preserves the previous working copy.
  function cache(update) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('game-night-library-1', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('library');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('library', update ? 'readwrite' : 'readonly');
        const store = tx.objectStore('library');
        const request = update ? store.put(update, 'current') : store.get('current');
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
        db.close();
      };
    });
  }

  function activate() {
    if (!staging || !staging.ready || game || busy || document.hidden) return;
    const old = current;
    current = staging;
    staging = null;
    current.frame.style.visibility = 'visible';
    send('select', selected);
    current.frame.contentWindow.focus();
    if (old) old.frame.remove();
    if (current.save) cache(current.update).catch(() => {});
    if (!old) refresh();
  }

  function stage(update, save = false) {
    if (staging) {
      clearTimeout(staging.timer);
      staging.frame.remove();
      staging = null;
    }
    if (current && update.version === current.update.version) return;
    const frame = document.createElement('iframe');
    frame.title = 'Game Night library';
    frame.sandbox = 'allow-scripts';
    frame.style.visibility = 'hidden';
    if (update.html) frame.srcdoc = update.html;
    else frame.src = 'library.html';
    const timer = setTimeout(() => {
      frame.remove();
      staging = null;
      if (!current && update.html) stage({ version: settings.bundled });
      else if (!current) document.querySelector('p').textContent = 'Couldn’t load Game Night. Reopen the app to try again.';
    }, 8000);
    staging = { frame, timer, update, save };
    document.body.appendChild(frame);
  }

  async function refresh() {
    if (!current || checking || !navigator.onLine) return;
    checking = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const fetchOptions = { ...options, signal: controller.signal };
    try {
      const meta = await fetch(root + 'launcher.json?t=' + Date.now(), fetchOptions);
      if (!meta.ok) return;
      const { version, format } = await meta.json();
      if (format !== 1 || !/^[a-f0-9]{64}$/.test(version)) return;
      if (version === (staging || current)?.update.version) return;
      if (version === settings.bundled) return stage({ version }, true);
      // Fetch verifies the entire document before we pass it to the sandbox.
      const hash = btoa(String.fromCharCode(...version.match(/../g).map(pair => parseInt(pair, 16))));
      const response = await fetch(root + 'library-' + version + '.html', {
        ...fetchOptions, integrity: 'sha256-' + hash,
      });
      if (response.ok) stage({ version, html: await response.text() }, true);
    } catch (_) {
      // The installed or cached UI remains usable during a network failure.
    } finally {
      clearTimeout(timer);
      checking = false;
    }
  }

  function showGame(visible) {
    game.style.visibility = visible ? 'visible' : 'hidden';
    (visible ? game : current.frame).contentWindow.focus();
  }

  function openGame(path) {
    if (game || typeof path !== 'string' || !/^[a-z0-9-]+\/(tv\/)?$/.test(path)) return;
    game = document.createElement('iframe');
    game.id = 'game';
    game.name = 'GameNightTV';
    game.title = 'Game screen';
    game.allow = 'autoplay; fullscreen; encrypted-media';
    game.style.visibility = 'hidden';
    game.src = root + path;
    document.body.appendChild(game);
  }

  window.addEventListener('message', ({ source, origin, data }) => {
    if (staging && source === staging.frame.contentWindow && data === 'ready') {
      clearTimeout(staging.timer);
      staging.ready = true;
      return activate();
    }
    if (game && source === game.contentWindow && origin === root.origin) {
      if (['gn:loading', 'gn:back', 'gn:home', 'gn:ready'].includes(data)) send(data);
      return;
    }
    if (!current || source !== current.frame.contentWindow || !data) return;
    if (data.type === 'selection') {
      selected = data.id;
      try { localStorage.setItem('lastGame', selected); } catch (_) {}
    }
    if (data.type === 'launch') openGame(data.path);
    if (data.type === 'show' && game) showGame(true);
    if (data.type === 'pause' && game) showGame(false);
    if (data.type === 'close' && game) {
      game.remove();
      game = null;
      current.frame.contentWindow.focus();
    }
    if (data.type === 'busy') busy = true;
    if (data.type === 'idle') { busy = false; activate(); }
    if (data.type === 'exit' && window.tizen) tizen.application.getCurrentApplication().exit();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    activate();
    if (current) (game && game.style.visibility === 'visible' ? game : current.frame).contentWindow.focus();
    refresh();
  });
  window.addEventListener('online', refresh);
  window.addEventListener('keydown', event => {
    if (event.keyCode === 10009 || event.key === 'Escape') {
      event.preventDefault();
      send('gn:back');
    }
  });

  fetch(settings.backend + '/healthz', { mode: 'no-cors', cache: 'no-store', credentials: 'omit' }).catch(() => {});
  const bundled = { version: settings.bundled };
  Promise.race([cache().catch(() => null), new Promise(resolve => setTimeout(resolve, 500))])
    .then(saved => {
      stage(saved && saved.html ? saved : bundled);
    });
})();
