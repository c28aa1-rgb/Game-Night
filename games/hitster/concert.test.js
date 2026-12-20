'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { io: connect } = require('socket.io-client');
const deck = require('../../apple-tv/Assets/Music/deck.json');
Object.assign(process.env, { INTRO_MS: '20', TARGET_CARDS: '2', REVEAL_MS: '180', STEAL_LOCK_MS: '80' });
require('./server');
const { server, io } = require('../../lib/host');

test('Apple TV keeps its bundled deck, clock and resume key separate from web playback', { timeout: 10000 }, async t => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const clients = [];
  function screen() {
    const socket = connect('http://127.0.0.1:' + server.address().port, { forceNew: true, transports: ['websocket'] });
    clients.push(socket);
    return socket;
  }
  t.after(() => {
    clients.forEach(c => c.disconnect());
    io.close();
  });
  const send = (peer, name, data = {}) => peer.timeout(2000).emitWithAck(name, data);
  const [tv, web, host] = [screen(), screen(), screen()];
  const session = await send(tv, 'concert_tv');
  const { code } = session;
  assert.ok(code && session.key);
  assert.ok((await send(web, 'concert_tv', { code, key: 'bad' })).error);
  assert.ok((await send(web, 'register_tv', { code })).error);
  const [webState] = await Promise.all([once(web, 'game_state'), send(web, 'register_tv')]);
  assert.notEqual(webState[0].code, code);
  assert.equal(webState[0].spotifyReady, false);
  assert.ok((await send(host, 'join_game', { code, name: 'Ada' })).ok);
  for (let i = 2; i <= 10; i++) {
    assert.ok((await send(screen(), 'join_game', { code, name: 'Guest ' + i })).ok);
  }
  let state;
  const requests = [];
  host.on('game_state', s => { state = s; });
  host.on('song_started', payload => requests.push(payload));
  const next = once(tv, 'song_started');
  assert.ok((await send(host, 'start_game')).ok);
  const [request] = await next;
  const song = deck.find(card => card.id === request.track);
  assert.ok(song);
  assert.deepEqual(Object.keys(request), ['track']);
  assert.ok(!JSON.stringify(state).includes(session.key));
  assert.ok(state.players.every(p => p.timeline.length === 1 && p.timeline[0].id !== song.id));
  assert.deepEqual(requests, []);
  tv.disconnect();
  const resumed = screen();
  const again = once(resumed, 'song_started');
  assert.deepEqual(await send(resumed, 'concert_tv', session), session);
  assert.deepEqual((await again)[0], request);
  resumed.emit('playback_started', { track: 'wrong' });
  assert.ok((await send(host, 'place_card', { gapIndex: 0 })).error);
  const clock = once(resumed, 'game_state');
  resumed.emit('playback_started', request);
  assert.equal((await clock)[0].stealClockStarted, true);
  const reveal = once(resumed, 'game_state');
  const stopped = once(resumed, 'stop_music');
  const gapIndex = song.year < state.players[0].timeline[0].year ? 0 : 1;
  assert.ok((await send(host, 'place_card', { gapIndex })).ok);
  const [revealed] = await reveal;
  assert.equal(revealed.lastReveal.card.title, song.title);
  assert.equal(revealed.lastReveal.correct, true);
  assert.equal(revealed.phase, 'revealing');
  await stopped;
  assert.ok((await send(resumed, 'return_to_lobby')).ok);
  const invite = once(resumed, 'concert_room');
  const newRoom = await send(host, 'new_room');
  const [ticket] = await invite;
  assert.equal(ticket.code, newRoom.code);
  assert.notEqual(ticket.key, session.key);
  assert.deepEqual(await send(resumed, 'concert_tv', ticket), ticket);
});
