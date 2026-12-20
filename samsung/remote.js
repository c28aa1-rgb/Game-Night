// Only loaded by the /samsung/ build. The packaged launcher owns Back and
// exit. No commands from other frames, room codes or player data cross origins.
(() => {
  if (window.parent === window) return;
  if (!Array.prototype.at) {
    Object.defineProperty(Array.prototype, 'at', {
      configurable: true, writable: true,
      value(index) {
        const n = Math.trunc(index) || 0;
        return this[n < 0 ? this.length + n : n];
      },
    });
  }

  const notify = name => parent.postMessage('gn:' + name, '*');
  const target = 'button,a[href],input,select,textarea,[tabindex],[role="button"]';
  const focusStyle = ':focus{outline:5px solid #ffda54!important;outline-offset:3px!important;box-shadow:0 0 0 4px #110d1d!important}';
  const styled = new WeakSet();
  function style(root) {
    if (styled.has(root)) return;
    styled.add(root);
    const css = document.createElement('style');
    css.textContent = focusStyle + '[data-tv-guide],.gn-tv-launcher{display:none!important}';
    root.appendChild(css);
  }

  function visible(element) {
    if (element.matches(':disabled,[aria-disabled="true"],[tabindex="-1"]') ||
        element.closest('[inert],[hidden],[aria-hidden="true"]')) return false;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height || getComputedStyle(element).visibility !== 'visible') return false;
    // Exclude controls covered by custom overlays, while allowing scrolling.
    if (rect.y >= innerHeight || rect.bottom < 0) return true;
    const root = element.getRootNode();
    const hit = root.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return hit === element || element.contains(hit);
  }

  function controls() {
    const roots = [document];
    for (const el of document.querySelectorAll('*')) {
      if (el.shadowRoot) {
        style(el.shadowRoot);
        roots.push(el.shadowRoot);
      }
    }
    const dialog = roots.map(root => root.querySelector('dialog[open]')).find(Boolean);
    const items = (dialog ? [dialog] : roots).flatMap(root => Array.from(root.querySelectorAll(target))).filter(visible);
    let active = document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    return { dialog, items, active };
  }

  // Prefer controls in the same row/column, then the nearest diagonal.
  function move(items, active, key) {
    if (!items.includes(active)) return items[0]?.focus();
    const horizontal = key === 37 || key === 39;
    const sign = key === 37 || key === 38 ? -1 : 1;
    const box = active.getBoundingClientRect();
    let best = Infinity;
    let next;
    for (const el of items) {
      const b = el.getBoundingClientRect();
      const dx = b.x + b.width / 2 - box.x - box.width / 2;
      const dy = b.y + b.height / 2 - box.y - box.height / 2;
      const forward = sign * (horizontal ? dx : dy);
      if (forward < 3) continue;
      const lateral = Math.abs(horizontal ? dy : dx);
      const score = forward + lateral * 2.5;
      if (score < best) { next = el; best = score; }
    }
    next?.focus();
  }

  window.addEventListener('keydown', event => {
    const key = event.keyCode;
    if (![13, 27, 37, 38, 39, 40, 10009].includes(key)) return;
    const { dialog, items, active } = controls();
    if (key === 10009 || key === 27) {
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (dialog) dialog.close();
      else if (active?.matches('input,textarea')) active.blur();
      else notify('back');
      return;
    }
    if ((active?.matches('input,textarea') && [13, 37, 39].includes(key)) || (active?.matches('select') && key === 13)) return;
    event.preventDefault();
    if (key !== 13) return move(items, active, key);
    if (event.repeat) return;
    if (items.includes(active)) active.click();
    else items[0]?.focus();
  }, true);

  window.addEventListener('pagehide', () => notify('loading'));
  window.addEventListener('click', event => {
    const link = event.target.closest?.('a[href]');
    if (!link) return;
    const url = new URL(link.href);
    const base = document.documentElement.dataset.base;
    if (url.origin === location.origin && (url.pathname === base || url.pathname === base + 'wavelength/')) {
      event.preventDefault();
      notify('home');
    }
  }, true);

  window.addEventListener('DOMContentLoaded', () => {
    style(document.head);
    notify('ready');
    const items = controls().items;
    const preferred = items.find(el => el.id === 'phoneBtn' || el.id === 'hostBoardChoice' || el.id === 'sound-btn');
    (preferred || items[0])?.focus();
  });
})();
