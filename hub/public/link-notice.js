// Only the old server adds this marker. Clear it before visitors bookmark or
// share the page, keeping any other parameters, fragment and navigation state.
(() => {
  const url = new URL(location.href);
  if (url.searchParams.get('gn_from') !== 'render') return;
  url.searchParams.delete('gn_from');
  history.replaceState(history.state, '', url);
  if (url.searchParams.has('room') || url.searchParams.has('join') ||
      /^#(?:spymaster|cluegiver)[:=-]/i.test(url.hash)) return;

  const home = new URL(document.documentElement.dataset.base, location.origin);
  const notice = document.createElement('gn-link-notice');
  const root = notice.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      :host {
        position:fixed; z-index:10000; left:50%; transform:translateX(-50%);
        bottom:calc(16px + env(safe-area-inset-bottom)); width:min(408px, 94vw);
        font:500 14px/1.4 DM,system-ui,sans-serif; letter-spacing:normal;
        text-align:left; text-transform:none; color:#fff3d9;
      }
      aside {
        padding:16px 18px; background:#201c2b; border:1px solid #695851;
        border-radius:18px; box-shadow:0 10px 40px #09071199, inset 0 2px #ffcf32;
      }
      strong { display:flex; align-items:center; gap:8px; font-size:18px; padding-right:28px }
      p { margin:4px 0 12px; color:#e7dfea }
      div { display:flex; flex-wrap:wrap; align-items:center; gap:10px; justify-content:space-between }
      a { color:#ffda61; text-underline-offset:3px; overflow-wrap:anywhere; user-select:all }
      button { border:0; font:inherit; font-weight:800; cursor:pointer; border-radius:10px }
      #copy { background:#ffcf32; color:#16131e; padding:10px 14px }
      #close { position:absolute; top:7px; right:6px; background:transparent; color:inherit; width:42px; height:42px; font-size:24px }
      #copy:hover { background:#ffe18b }
      #close:hover { background:#ffffff14 }
      :focus-visible { outline:3px solid #55dcfd; outline-offset:3px }
      :host([inline]) {
        display:block; position:relative; inset:auto; transform:none;
        width:100%; margin-top:22px; z-index:auto;
      }
      :host([inline]) aside { box-shadow:inset 0 2px #ffcf32 }
      @media (min-width:850px) {
        :host([inline]) aside {
          display:grid; grid-template-columns:1fr auto; column-gap:16px; padding-right:64px;
        }
        :host([inline]) div { grid-area:1 / 2 / 3 / 3; gap:18px }
        :host([inline]) p { margin-bottom:0 }
        :host([inline]) #close { top:50%; transform:translateY(-50%) }
      }
    </style>
    <aside aria-label="New Game Night link">
      <strong>
        <svg aria-hidden="true" width="16" height="20" viewBox="0 0 16 20">
          <path fill="#ffcf32" d="M1 3Q1 1 3 1H13Q15 1 15 3V19L8 14L1 19Z"/>
        </svg>
        Game Night has moved
      </strong>
      <button id="close" aria-label="Dismiss notice">×</button>
      <p role="status">Use this link next time to skip the redirect.</p>
      <div><a></a><button id="copy">Copy link</button></div>
    </aside>`;
  const link = root.querySelector('a');
  link.href = home.href;
  link.textContent = home.host + home.pathname;
  const status = root.querySelector('p');
  root.getElementById('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(home.href);
      status.textContent = 'Copied! Use this link next time you play.';
    } catch {
      status.textContent = 'Use your browser’s link menu to copy the address.';
      link.focus();
    }
  };
  const dismiss = () => notice.remove();
  root.getElementById('close').onclick = dismiss;
  const games = location.pathname === home.pathname && document.querySelector('main#games');
  if (games) {
    notice.setAttribute('inline', '');
    games.prepend(notice);
    return;
  }

  // Game start screens have their own layouts. Keep the floating notice
  // temporary, but give people time to read and interact with it.
  document.body.append(notice);
  let timer;
  function scheduleDismissal() {
    clearTimeout(timer);
    if (!notice.matches(':hover, :focus-within')) timer = setTimeout(dismiss, 22000);
  }
  for (const event of ['pointerenter', 'pointerleave', 'focusin', 'focusout']) {
    notice.addEventListener(event, scheduleDismissal);
  }
  scheduleDismissal();
})();
