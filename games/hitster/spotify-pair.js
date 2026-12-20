'use strict';

const { randomBytes, randomInt } = require('node:crypto');
const QRCode = require('qrcode');
const { site, enabled } = require('../../lib/pages');

// The phone approves Spotify's consent screen. Only the requesting TV has
// the PKCE verifier, so only that TV can exchange the single-use code.
module.exports = function installPairing(app, io, ttl = 5 * 60 * 1000) {
  const pairs = new Map();
  const secret = () => randomBytes(24).toString('base64url');
  const expired = 'This sign-in has expired. Scan a new QR code on your TV.';

  function remove(pair) {
    clearTimeout(pair.timer);
    pairs.delete(pair.id);
  }

  io.on('connection', socket => {
    let current;
    const cancel = () => {
      if (current) remove(current);
      current = null;
    };
    socket.on('disconnect', cancel);
    socket.on('spotify_cancel', cancel);
    socket.on('spotify_pair', async (request, ack) => {
      if (typeof ack !== 'function') return;
      if (!process.env.SPOTIFY_CLIENT_ID) return ack({ error: 'Spotify is not configured on the game server.' });
      if (typeof request?.challenge !== 'string' || !/^[\w-]{43}$/.test(request.challenge)) return ack({ error: 'Invalid pairing request.' });
      if (current && Date.now() - current.created < 1500) return ack({ error: 'Wait a moment before requesting another code.' });
      cancel();
      if (pairs.size >= 500) return ack({ error: 'Sign-in is busy. Try again shortly.' });
      const pair = current = {
        socket, id: secret(), pin: String(randomInt(1000, 10000)), attempts: 0,
        challenge: request.challenge, created: Date.now(),
      };
      pair.timer = setTimeout(() => {
        remove(pair);
        socket.emit('spotify_expired', pair.id);
      }, ttl);
      pair.timer.unref();
      pairs.set(pair.id, pair);
      try {
        const base = enabled ? site : new URL('/', socket.handshake.headers.origin || site);
        const link = new URL(enabled ? 'callback/' : 'callback', base);
        link.hash = 'pair=' + pair.id;
        const qr = await QRCode.toDataURL(link.href, { width: 440, margin: 4 });
        if (pairs.has(pair.id)) ack({ qr, id: pair.id, pin: pair.pin });
      } catch {
        remove(pair);
        ack({ error: 'Could not create a QR code.' });
      }
    });
  });

  app.post('/api/spotify/pair', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const { id, pin } = req.body || {};
    const pair = pairs.get(id);
    if (!pair || pair.ticket) return res.status(410).json({ error: expired });
    if (pair.pin !== pin) {
      if (++pair.attempts >= 5) {
        remove(pair);
        pair.socket.emit('spotify_expired', id);
        return res.status(410).json({ error: expired });
      }
      return res.status(400).json({ error: 'Check the four digits on your TV.' });
    }
    pair.ticket = secret();
    res.json({ ticket: pair.ticket, challenge: pair.challenge });
  });

  app.post('/api/spotify/complete', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const { id, ticket, code } = req.body || {};
    const pair = pairs.get(id);
    if (!pair || !pair.ticket || ticket !== pair.ticket) return res.status(410).json({ error: expired });
    if (typeof code !== 'string' || code.length > 4096) return res.sendStatus(400);
    remove(pair);
    if (!code) {
      pair.socket.emit('spotify_expired', id);
      return res.json({ cancelled: true });
    }
    try {
      const result = await pair.socket.timeout(15000).emitWithAck('spotify_code', { id, code });
      if (result?.ok) return res.json({ ok: true });
    } catch { /* The requesting TV may have disconnected during consent. */ }
    res.status(409).json({ error: 'The TV couldn’t finish signing in. Scan a new code.' });
  });
};
