// Shared by the phone controllers, the local draft, and the two board games.
window.RoomControls = (() => {
  function create(send, mount = null) {
    const container = document.createElement('div');
    container.hidden = true;
    if (mount) mount.append(container);
    else document.body.prepend(container);
    const root = container.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host { display:block; position:relative; z-index:3; text-align:center; flex:none; padding:5px; }
        :host([hidden]) { display:none!important }
        * { box-sizing:border-box }
        button { font:700 14px/1.2 system-ui; color:#faf9ff; background:#343342; border:1px solid #ffffff29;
          padding:10px 13px; border-radius:12px; cursor:pointer; min-height:42px }
        button:hover { filter:brightness(1.2) }
        b { overflow:hidden; max-width:22vw; text-overflow:ellipsis; white-space:nowrap }
        button:focus-visible { outline:3px solid #ffcd52; outline-offset:2px }
        button:disabled { opacity:.5; cursor:wait }
        .open { background:#191823; font-size:13px; border-radius:24px; min-height:36px; padding:8px 15px;
          box-shadow:0 1px 5px #0002; display:inline-flex; align-items:center; gap:8px }
        .open b { color:#ffd05e }
        dialog { width:min(94vw,440px); padding:0 16px 14px; border-radius:24px; max-height:85dvh;
          background:#191823; color:white; border:1px solid #ffffff24; font:15px/1.45 system-ui;
          text-align:left; letter-spacing:normal; text-transform:none; box-shadow:0 24px 90px #0007 }
        dialog::backdrop { background:#090813b8; backdrop-filter:blur(5px) }
        header,section { display:flex; align-items:center; gap:7px; padding:12px 0; border-bottom:1px solid #ffffff1c }
        header { background:#191823; position:sticky; top:0; z-index:1; justify-content:space-between }
        h2 { font-size:20px; margin:0 }
        section strong { flex:1; min-width:0; overflow-wrap:anywhere }
        small { display:block; color:#c9c7d6; font-weight:400 }
        .kick { color:#ffaaa8; background:#492b37 }
        .pass { color:#201925; background:#ffd05e }
        p { overflow-wrap:anywhere; margin:16px 0 }
        footer { display:flex; gap:10px; justify-content:end }
        [role=alert] { color:#ffaaa8 }
        .row { display:inline-flex; gap:8px; align-items:center; justify-content:center; flex-wrap:wrap }
        .undo { background:#191823; font-size:13px; border-radius:24px; min-height:36px; padding:8px 15px;
          box-shadow:0 1px 5px #0002; display:inline-flex; align-items:center; gap:7px; color:#faf9ff }
        .undo svg { width:16px; height:16px }
        .undo[hidden] { display:none }
        .undo:disabled { opacity:.45; cursor:default }
        .undo.armed { background:#ffd05e; color:#201925 }
        .undo-msg { display:block; color:#ffaaa8; font:600 12px/1.3 system-ui; margin-top:4px }
        .undo-msg:empty { display:none }
      </style>
      <div class="row"><button class="open" aria-haspopup="dialog"><b>Host</b><span>Players</span></button>
      <button class="undo" hidden aria-label="Undo the last move"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/>
        <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg><span>Undo move</span></button></div><span class="undo-msg" role="status"></span>
      <dialog aria-label="Manage players"><header><h2>Players</h2><button>Close</button></header>
        <div class="list"></div><div role="alert"></div></dialog>`;
    const dialog = root.querySelector('dialog');
    const list = root.querySelector('.list');
    const error = root.querySelector('[role=alert]');
    let roster, signature;
    const add = (parent, tag, text, handler, style) => {
      const el = document.createElement(tag);
      el.textContent = text;
      if (handler) el.onclick = handler;
      if (style) el.className = style;
      parent.append(el);
      return el;
    };
    function confirmAction(player, action) {
      const kick = action === 'kick_player';
      list.replaceChildren();
      error.textContent = '';
      add(list, 'p', kick ? 'Kick ' + player.name + '? ' + (roster.notice || 'They will leave this room.')
        : roster.label ? 'Pass the device to ' + player.name + ' to host the draft?'
        : 'Make ' + player.name + ' the host? You will give up host controls.');
      const footer = add(list, 'footer', '');
      add(footer, 'button', 'Cancel', render).focus();
      const yes = add(footer, 'button', kick ? 'Kick player' : 'Transfer host', async () => {
        yes.disabled = true;
        try {
          await send(action, player.id);
          if (dialog.open) render();
        } catch (e) {
          error.textContent = e.message;
          yes.disabled = false;
        }
      }, kick ? 'kick' : 'pass');
    }
    function render() {
      list.replaceChildren();
      error.textContent = '';
      for (const p of roster.players) {
        const row = add(list, 'section', '');
        const name = add(row, 'strong', p.name);
        if (p.id === roster.hostId) {
          add(name, 'small', 'You · Host');
          continue;
        }
        if (!p.connected) add(name, 'small', 'Offline');
        else add(row, 'button', 'Make host', () => confirmAction(p, 'transfer_host'));
        if (!p.permanent) add(row, 'button', 'Kick', () => confirmAction(p, 'kick_player'), 'kick');
      }
      if (roster.players.length === 1) add(list, 'p', 'More players will appear here as they join.');
    }
    // Undo takes two taps, so a stray tap can't wipe out someone's move.
    const undoButton = root.querySelector('.undo');
    const undoLabel = undoButton.querySelector('span');
    const undoMsg = root.querySelector('.undo-msg');
    let armed = null;
    const disarm = () => {
      clearTimeout(armed);
      armed = null;
      undoButton.classList.remove('armed');
      undoLabel.textContent = 'Undo move';
    };
    undoButton.onclick = async () => {
      undoMsg.textContent = '';
      if (!armed) {
        undoButton.classList.add('armed');
        undoLabel.textContent = 'Tap again to undo';
        armed = setTimeout(disarm, 3500);
        return;
      }
      disarm();
      undoButton.disabled = true;
      try {
        await send('undo_move');
      } catch (e) {
        undoMsg.textContent = e.message;
        setTimeout(() => { undoMsg.textContent = ''; }, 4000);
      }
      undoButton.disabled = !roster?.canUndo;
    };
    root.querySelector('header button').onclick = () => dialog.close();
    root.querySelector('.open').onclick = () => { render(); dialog.showModal(); };
    return {
      update(next) {
        const key = JSON.stringify(next);
        if (key === signature) return;
        signature = key;
        roster = next;
        container.hidden = !next;
        if (!mount) document.body.style.setProperty('--controls-height', container.offsetHeight + 'px');
        if (!next) return dialog.close();
        root.querySelector('.open b').textContent = next.label || 'Host';
        root.querySelector('.open span').textContent = 'Players · ' + next.players.length;
        undoButton.hidden = !next.undoable;
        undoButton.disabled = !next.canUndo;
        if (!next.canUndo) disarm();
        if (dialog.open) render();
      },
      destroy() { dialog.close(); container.remove(); if (!mount) document.body.style.removeProperty('--controls-height'); },
    };
  }

  function deviceKey() {
    let key = localStorage.getItem('arcade.phoneKey');
    if (!key) {
      key = Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('arcade.phoneKey', key);
    }
    return key;
  }

  function bind(socket, storageKey) {
    socket.auth = { ...socket.auth, device: deviceKey() };
    const ui = create(async (action, playerId) => {
      const result = await socket.timeout(6000).emitWithAck(action, { playerId });
      if (result?.error) throw new Error(result.error);
    });
    socket.on('host_roster', ui.update);
    for (const event of ['disconnect', 'seat_taken', 'room_closed']) {
      socket.on(event, () => ui.update(null));
    }
    socket.on('kicked', ({ code }) => {
      socket.disconnect();
      localStorage.removeItem(typeof storageKey === 'function' ? storageKey(code) : storageKey);
      alert('The host removed you from room ' + code + '.');
      location.reload();
    });
    return ui.destroy;
  }

  return { create, bind, deviceKey };
})();
