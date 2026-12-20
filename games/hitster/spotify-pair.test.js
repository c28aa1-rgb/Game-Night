'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { createServer } = require('node:http');
const { Server } = require('socket.io');
const { io } = require('socket.io-client');
const installPairing = require('./spotify-pair');

const app = express();
app.use(express.json());
const server = createServer(app);
const sockets = new Server(server);
const initial = process.env.SPOTIFY_CLIENT_ID;
let origin;
before(async () => {
  process.env.SPOTIFY_CLIENT_ID = 'test-app';
  installPairing(app, sockets, 1600);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
});
after(() => {
  if (initial === undefined) delete process.env.SPOTIFY_CLIENT_ID;
  else process.env.SPOTIFY_CLIENT_ID = initial;
  sockets.close();
});

const challenge = 'A'.repeat(43);
async function setup(t) {
  const tv = io(origin, { transports: ['websocket'], forceNew: true });
  t.after(() => tv.disconnect());
  const pair = await tv.timeout(2500).emitWithAck('spotify_pair', { challenge });
  assert.match(pair.qr, /^data:image\/png;base64,/);
  return { tv, id: pair.id, pin: pair.pin };
}

async function post(endpoint, payload, expected = 200) {
  const response = await fetch(origin + '/api/spotify/' + endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  assert.equal(response.status, expected);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return response.json();
}

test('only the original TV receives the code, once, after a correct PIN', async t => {
  const { tv, id, pin } = await setup(t);
  const other = await setup(t);
  const received = [];
  other.tv.on('spotify_code', () => received.push('wrong TV'));
  tv.on('spotify_code', (data, ack) => { received.push(data); ack({ ok: true }); });
  await post('pair', { id, pin: '0000' }, 400);
  const claim = await post('pair', { id, pin });
  assert.equal(claim.challenge, challenge);
  assert.ok(claim.ticket);
  await post('pair', { id, pin }, 410);
  const code = 'single-use-code';
  await post('complete', { id, code }, 410);
  await post('complete', { id: other.id, ticket: claim.ticket, code }, 410);
  const payload = { id, ticket: claim.ticket, code };
  assert.deepEqual(await post('complete', payload), { ok: true });
  await post('complete', payload, 410);
  assert.deepEqual(received, [{ id, code }]);
});

test('five incorrect PINs invalidate the QR code', async t => {
  const { id, pin } = await setup(t);
  for (let i = 0; i < 5; ++i) await post('pair', { id, pin: '0000' }, i === 4 ? 410 : 400);
  await post('pair', { id, pin }, 410);
});

test('cancelled Spotify consent invalidates the phone ticket', async t => {
  const { tv, id, pin } = await setup(t);
  const { ticket } = await post('pair', { id, pin });
  const expiry = once(tv, 'spotify_expired');
  await post('complete', { id, ticket, code: '' });
  assert.deepEqual(await expiry, [id]);
  await post('complete', { id, ticket, code: 'late' }, 410);
});

test('expiry and TV disconnect both invalidate pairing', async t => {
  const { tv, id, pin } = await setup(t);
  const expiry = once(tv, 'spotify_expired');
  const second = await setup(t);
  const disconnected = once(sockets.sockets.sockets.get(second.tv.id), 'disconnect');
  second.tv.disconnect();
  await disconnected;
  await post('pair', { id: second.id, pin: second.pin }, 410);
  assert.deepEqual(await expiry, [id]);
  await post('pair', { id, pin }, 410);
});
