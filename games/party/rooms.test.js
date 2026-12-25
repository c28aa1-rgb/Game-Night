const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { io: connect } = require('socket.io-client');
const { io, server } = require('../../lib/host');
const join = require('../../lib/join');

const games = ['quiplash', 'secret-hitler', 'dixit', 'liars-dice', 'farkle', 'exploding-kittens'];
for (const id of games) require('../' + id + '/server');

before(async () => {
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
});
after(() => io.close());
const emit = (s, event, payload = {}) => s.timeout(3000).emitWithAck(event, payload);

for (const id of games) test(id + ' · TV key, private seats, host authority, reconnect and room reset', async t => {
  const origin = 'http://127.0.0.1:' + server.address().port;
  const client = (device = randomUUID()) => {
    const socket = connect(origin + '/' + id, { auth: { device }, transports: ['websocket'], forceNew: true });
    socket.on('state', state => { socket.state = state; });
    t.after(() => socket.disconnect());
    return socket;
  };
  const tv = client();
  const { code, key } = await emit(tv,'screen');
  assert.equal(join.lookup(code).joinPath, '/' + id + '/play');
  assert.equal((await fetch(origin + '/' + id + '/api/qr/' + code)).headers.get('content-type'),'image/png');
  assert.ok((await emit(client(),'screen',{code})).error);
  const phones = [];
  for (let i = 0; i < tv.state.max; i++) {
    const phone = client();
    const seat = await emit(phone,'join_game',{ code, name:'Guest ' + i });
    assert.equal(phone.state.me,seat.playerId);
    phones.push(phone);
  }
  const [a,b,c] = phones;
  const target = { playerId: b.state.me };
  assert.ok((await emit(client(),'join_game',{code,name:'Overflow'})).error);
  assert.ok((await emit(c,'transfer_host',target)).error);
  assert.ok((await emit(a,'transfer_host',target)).ok);
  assert.ok((await emit(a,'start')).error);
  if (id === 'exploding-kittens') {
    const preview = { picking: 1, deck: 4, packs: 5 };
    assert.ok((await emit(a, 'settings', preview)).error);
    assert.ok((await emit(tv, 'settings', preview)).error);
    const synced = once(tv, 'state', { signal: AbortSignal.timeout(2500) });
    assert.ok((await emit(b, 'settings', preview)).ok);
    const [state] = await synced;
    assert.deepEqual(state.settings, preview);
    assert.equal(state.match, undefined);
    assert.equal(state.hand, undefined);
  }
  assert.ok((await emit(b,'start')).ok);
  if (id === 'exploding-kittens') {
    assert.ok(b.state.hand.some(c => c.type === 'zombie'));
    assert.ok((await emit(b, 'settings', { deck: 1 })).error);
  }
  const { match, turn } = b.state;
  assert.ok(match);
  assert.ok((await emit(b,'act',{match,turn:turn-1,action:'advance'})).error);
  assert.ok((await emit(a,'act',{match,turn,action:'advance'})).error);
  assert.ok((await emit(client(),'rejoin',{code,...target})).error);
  b.disconnect();
  const phone = client(b.auth.device);
  await emit(phone,'rejoin',{code,...target});
  assert.equal(phone.state.host,target.playerId);
  assert.equal(phone.state.match,match);
  tv.disconnect();
  const display = client();
  await emit(display,'screen',{code,key});
  assert.equal(display.state.match,match);
  assert.equal(display.state.me,null);
  const kicked = once(c,'kicked',{signal:AbortSignal.timeout(2500)});
  assert.ok((await emit(phone,'kick_player',{ playerId:c.state.me })).ok);
  await kicked;
  assert.equal(phone.state.phase,'lobby');
  if (id === 'exploding-kittens') {
    assert.deepEqual(phone.state.settings, { picking: 0, deck: 4, packs: 5 });
  }
  assert.equal(phone.state.players.length, phones.length - 1);
  assert.ok((await emit(phone,'fresh')).error);
  const fresh = await emit(display,'fresh');
  assert.notEqual(fresh.code,code);
  assert.equal(join.lookup(code),null);
  assert.equal(display.state.players.length,0);
});
