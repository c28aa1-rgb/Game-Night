const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { io: connect } = require('socket.io-client');
const { server, io } = require('../../lib/host');
require('./server');

test('Draft QR links isolate TVs, relay concurrent names and require a TV receipt', { timeout: 12000 }, async t => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const peers = [];
  const open = () => {
    const socket = connect('http://127.0.0.1:' + server.address().port + '/draft', { forceNew: true, transports: ['websocket'] });
    peers.push(socket);
    return socket;
  };
  t.after(() => { peers.forEach(p => p.disconnect()); io.close(); });
  const call = (peer, event, data = {}) => peer.timeout(3000).emitWithAck(event, data);
  const screen = async () => {
    const tv = open();
    const paired = once(tv, 'pair');
    const ack = await call(tv, 'screen');
    const [qr] = await paired;
    assert.match(qr.qr, /^data:image\/png;base64,/);
    const link = new URL(qr.link);
    assert.equal(link.hash.slice(1), ack.code);
    assert.ok(link.pathname.endsWith('/draft/phone.html'));
    assert.equal(link.search, '');
    return { tv, token: ack.code };
  };
  const [{ tv, token }, other] = await Promise.all([screen(), screen()]);
  assert.notEqual(token, other.token);
  const phones = Array.from({ length: 12 }, open);
  const send = (phone, names, address = token) => call(phone, 'submit_names', { token: address, names });
  assert.ok((await send(phones[0], 'invalid', 'abc')).closed);
  assert.ok((await send(phones[0], ['bad'])).error);
  assert.ok((await send(phones[0], 'a'.repeat(29))).error);
  assert.ok((await send(phones[0], ' , ; ')).error);
  let leak = false;
  other.tv.on('names', () => { leak = true; });
  const received = [];
  tv.on('names', ({ id, names }) => {
    received.push(...names);
    tv.emit('receipt', { id, added: String(names.length), full: 'no' });
  });
  const replies = await Promise.all(phones.map((p, i) => send(p, '  Name  ' + i + ', Zoë\nPlayer ' + i)));
  assert.ok(replies.every(reply => reply.added === 3));
  assert.equal(received.length, 36);
  assert.ok(received.includes('Name 11'));
  assert.equal(leak, false);
  const pending = once(other.tv, 'names');
  const receipt = send(phones[1], 'One', other.token);
  await pending;
  other.tv.disconnect();
  assert.ok((await receipt).closed);
  assert.ok((await send(phones[1], 'Two', other.token)).closed);
});
