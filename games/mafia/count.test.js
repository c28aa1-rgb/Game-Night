const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { io: connect } = require('socket.io-client');
const { io, server } = require('../../lib/host');
require('./server');

test('Mafia count follows the host setting, table size and actual deal', { timeout: 30000 }, async t => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const sockets = [];
  t.after(() => {
    sockets.forEach(s => s.disconnect());
    io.close();
  });
  function client() {
    const socket = connect('http://127.0.0.1:' + server.address().port + '/mafia',
      { transports: ['websocket'], forceNew: true });
    sockets.push(socket);
    return socket;
  }
  const emit = (s, event, data = {}) => s.timeout(2000).emitWithAck(event, data);
  const tv = client();
  const { code } = await emit(tv, 'register_tv');
  const phones = [];
  const config = mafiaCount => emit(phones[0], 'set_config', { mafiaCount, godfather: true });
  for (let n = 1; n <= 16; n++) {
    const phone = client();
    const seat = await emit(phone, 'join_game', { code, name: 'Player ' + n });
    assert.ok(seat.ok);
    phone.playerId = seat.playerId;
    phones.push(phone);
    if (n < 5) continue;
    const max = Math.floor((n - 1) / 2);
    assert.ok((await emit(phones[1], 'set_config', { mafiaCount: 1 })).error);
    for (const invalid of [0, '2', 1.5, max + 1]) assert.ok((await config(invalid)).error);
    for (const count of [null, 1, max]) {
      const expected = count ?? (n <= 6 ? 1 : n <= 9 ? 2 : n <= 12 ? 3 : 4);
      assert.ok((await config(count)).ok);
      const intro = once(phones[0], 'game_state');
      assert.ok((await emit(phones[0], 'start_game')).ok);
      assert.equal((await intro)[0].mafiaCount, expected);
      assert.ok((await config(1)).error);
      const roles = phones.map(s => new Promise(resolve => {
        function dealt(state) {
          if (!state.role) return;
          s.off('private_state', dealt);
          resolve(state);
        }
        s.on('private_state', dealt);
      }));
      assert.ok((await emit(phones[0], 'skip_intro')).ok);
      const hands = await Promise.all(roles);
      assert.equal(hands.filter(p => p.team === 'mafia').length, expected);
      assert.equal(hands.filter(p => p.role === 'godfather').length, Number(expected >= 2));
      assert.ok((await emit(phones[0], 'reset_game')).ok);
    }
  }
  for (let n = 15; n >= 10; n--) {
    const next = once(phones[0], 'game_state');
    assert.ok((await emit(phones[0], 'kick_player', { playerId: phones.pop().playerId })).ok);
    assert.equal((await next)[0].config.mafiaCount, Math.floor((n - 1) / 2));
  }
});
