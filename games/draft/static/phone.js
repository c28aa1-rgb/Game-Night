(() => {
  const token = location.hash.slice(1);
  const input = document.querySelector('textarea');
  const send = document.querySelector('button');
  const status = document.querySelector('#status');
  const count = document.querySelector('#count');
  if (!/^[\w-]{24}$/.test(token)) {
    status.textContent = 'Open Draft Night on the TV and scan its QR code.';
    return;
  }
  const socket = io('/draft', { transports: ['websocket'] });
  let busy = false, closed = false;
  function update() {
    const names = input.value.split(/[\r\n,;\t]+/).map(n => n.trim()).filter(Boolean);
    const long = names.some(n => n.length > 28);
    count.textContent = long ? 'Shorten names to 28 characters each.' : names.length > 60 ?
      'Send up to 60 names at once.' : names.length ? names.length + (names.length === 1 ? ' name' : ' names') :
      'Up to 28 characters per name';
    send.disabled = busy || closed || !socket.connected || long || names.length < 1 || names.length > 60;
    send.textContent = busy ? 'Sending…' : 'Send to TV';
    input.disabled = closed || busy;
  }
  input.addEventListener('input', update);
  socket.on('connect', () => { status.textContent = ''; update(); });
  const offline = () => {
    if (!closed) { status.className = ''; status.textContent = 'Reconnecting to the game server…'; update(); }
  };
  socket.on('disconnect', offline);
  socket.on('connect_error', offline);
  document.querySelector('form').onsubmit = e => {
    e.preventDefault();
    if (send.disabled) return;
    busy = true;
    status.textContent = '';
    update();
    socket.timeout(9000).emit('submit_names', { token, names: input.value }, (err, reply) => {
      busy = false;
      closed = Boolean(reply?.closed);
      status.className = '';
      if (err) status.textContent = 'No reply. Check the TV and try again.';
      else if (reply.error) status.textContent = reply.error;
      else {
        status.className = 'ok';
        status.textContent = (reply.added === 1 ? '1 name' : reply.added + ' names') +
          ' added on the TV. ' + (reply.full ? 'The roster is full.' : 'Duplicates are skipped.');
        if (!reply.full) input.value = '';
      }
      update();
      if (closed) socket.disconnect();
    });
  };
})();
