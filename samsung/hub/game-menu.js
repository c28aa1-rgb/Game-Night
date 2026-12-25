// Shared TV control for React and plain HTML games. Each screen supplies its
// room operations, so permissions and reconnect behavior stay with the game.
class GameMenu extends HTMLElement {
  static socketActions(socket, lobby, fresh) {
    const send = (event) => () => socket.timeout(5000).emitWithAck(event, {});
    return { lobby: send(lobby), fresh: typeof fresh === 'function' ? fresh : send(fresh) };
  }

  actions = {};
  // Games set this to false while no game is underway (lobby, final results):
  // the menu then acts on the first tap instead of asking to confirm. Left
  // unset, it always asks.
  active = true;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host { display:inline-flex; flex:none; vertical-align:middle; }
        :host([hidden]) { display:none }
        * { box-sizing:border-box }
        button,dialog { font:700 15px/1.3 system-ui,sans-serif; color:#fff9ec; text-transform:none; letter-spacing:normal; }
        button { cursor:pointer; background:#26252f; border:1px solid #ffffff29; border-radius:12px; padding:12px; }
        button:hover { background:#33323f }
        button:focus-visible { outline:3px solid #ffe087; outline-offset:2px }
        button:disabled { opacity:.6; cursor:default }
        #open { display:flex; align-items:center; gap:8px; padding:8px 13px; background:#191923; min-height:40px; font-size:14px; white-space:nowrap }
        #open:hover { border-color:#fff9ec }
        dialog { width:min(400px,92vw); max-height:92vh; padding:20px; border-radius:22px; border:1px solid #ffffff33; background:#16151e; box-shadow:0 18px 55px #0009; text-align:left }
        dialog::backdrop { background:#06050bc4 }
        header { display:flex; justify-content:space-between; align-items:center; margin-bottom:14px }
        h2 { font-size:22px; margin:0; letter-spacing:-.04em }
        #close { padding:8px 12px; font-size:14px }
        [data-action] { display:grid; width:100%; text-align:left; align-items:center; grid-template-columns:1fr auto; gap:4px; margin-top:9px; padding:16px }
        [data-action]::after { content:'→'; grid-column:2; grid-row:1/3; font-size:21px }
        [data-action].armed { color:#ffda80; border-color:currentColor }
        small { grid-column:1; color:#c5c3d1; font-size:13px; font-weight:500 }
        [role=alert]:not(:empty) { margin-top:12px; color:#ffa2ac }
      </style>
      <button id="open" type="button" aria-haspopup="dialog">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M1 3h14M1 8h14M1 13h14" stroke="currentColor" stroke-width="2"/></svg>
        Game menu
      </button>
      <dialog aria-labelledby="heading">
        <header><h2 id="heading">Game menu</h2><button id="close">Cancel</button></header>
        <button data-action="lobby"><span>Return to lobby</span><small>Keep the current players</small></button>
        <button data-action="fresh"><span>New lobby</span><small>Start fresh with an empty room</small></button>
        <button data-action="home"><span>Return to Game Night</span><small>Go to the game picker</small></button>
        <div role="alert"></div>
      </dialog>`;
    const dialog = root.querySelector('dialog');
    const error = root.querySelector('[role=alert]');
    const options = [...root.querySelectorAll('[data-action]')];
    let pending = false;
    function clear() {
      error.textContent = '';
      for (const item of options) {
        item.classList.remove('armed');
        item.querySelector('span').textContent = item.dataset.label;
      }
    }
    root.getElementById('open').onclick = () => {
      clear();
      for (const item of options) {
        const key = item.dataset.action;
        item.disabled = pending || (key !== 'home' && !this.actions[key]);
      }
      dialog.showModal();
    };
    root.getElementById('close').onclick = () => dialog.close();
    dialog.onclick = (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    };
    for (const item of options) {
      item.dataset.label = item.querySelector('span').textContent;
      item.onclick = async () => {
        if (pending) return;
        if (this.active && !item.classList.contains('armed')) {
          clear();
          item.classList.add('armed');
          item.querySelector('span').textContent = 'Confirm · ' + item.dataset.label;
          return;
        }
        const action = item.dataset.action;
        if (action === 'home') return location.assign('/Game-Night/samsung/');
        pending = true;
        for (const option of options) option.disabled = true;
        try {
          const result = await this.actions[action]();
          if (result?.error) throw new Error(result.error);
          dialog.close();
        } catch (err) {
          clear();
          error.textContent = err.message || 'Please try again.';
          for (const option of options) option.disabled = option.dataset.action !== 'home' && !this.actions[option.dataset.action];
          item.focus();
        } finally {
          pending = false;
        }
      };
    }
  }
}
customElements.define('game-menu', GameMenu);
