// Drafting stays on the TV. Only relay submissions while its QR dialog is open.
const { randomBytes } = require('node:crypto');
const QRCode = require('qrcode');
const { site, enabled } = require('../../lib/pages');

function install(io, ttl = 10 * 60_000) {
  const links = new Map();
  const expired = 'This link closed. Scan the new QR code on the TV.';
  const token = () => randomBytes(18).toString('base64url');
  io.of('/draft').on('connection', socket => {
    let current;
    function close() {
      if (!current) return;
      links.delete(current.id);
      clearTimeout(current.timer);
      for (const done of current.pending.values()) done({ error: expired, closed: true });
      current = null;
    }
    socket.on('disconnect', close);
    socket.on('screen', async (_, ack) => {
      if (typeof ack !== 'function') return;
      if (current || links.size >= 500) return ack({ error: 'Try connecting again in a moment.' });
      const id = token();
      const link = current = { id, socket, pending: new Map() };
      links.set(id, link);
      link.timer = setTimeout(() => {
        close();
        socket.emit('expired', {});
      }, ttl);
      link.timer.unref();
      try {
        const origin = socket.handshake.headers.origin;
        const base = enabled || !origin ? site : new URL('/', origin);
        const url = new URL('draft/phone.html', base);
        url.hash = id;
        const qr = await QRCode.toDataURL(url.href, { width: 512, margin: 4 });
        if (link !== current) return;
        ack({ code: id, key: '' });
        socket.emit('pair', { link: url.href, qr });
      } catch {
        if (link === current) close();
        ack({ error: 'Could not create a phone link. Try again.' });
      }
    });
    socket.on('submit_names', (data, ack) => {
      if (typeof ack !== 'function') return;
      const link = links.get(data?.token);
      if (!link) return ack({ error: expired, closed: true });
      if (link.pending.size >= 24) return ack({ error: 'Wait a moment and try again.' });
      if (typeof data.names !== 'string' || data.names.length > 3000) return ack({ error: 'Try a shorter list.' });
      const names = data.names.split(/[\r\n,;\t]+/).map(name =>
        name.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').trim().replace(/\s+/g, ' ')
      ).filter(Boolean);
      if (!names.length || names.length > 60 || names.some(n => n.length > 28)) {
        return ack({ error: 'Send 1–60 names with up to 28 characters each.' });
      }
      const id = token();
      const timeout = setTimeout(() => done({ error: 'No reply from the TV. Check the roster and try again.' }), 6000);
      function done(result) {
        clearTimeout(timeout);
        link.pending.delete(id);
        ack(result);
      }
      link.pending.set(id, done);
      link.socket.emit('names', { id, names });
    });
    socket.on('receipt', data => {
      const done = current?.pending.get(data?.id);
      const added = Number(data?.added);
      if (done && Number.isInteger(added) && added >= 0 && added <= 60) {
        done({ added, full: data.full === 'yes' });
      }
    });
  });
}

install(require('../../lib/host').io);
module.exports = { install };
