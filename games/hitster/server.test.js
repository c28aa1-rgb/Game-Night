'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { io: connect } = require('socket.io-client');
const songs = require('./songs.json');

Object.assign(process.env, { TARGET_CARDS: '2', INTRO_MS: '30', VERDICT_MS: '30',
  STEAL_LOCK_MS: '120', FINAL_PLACEMENT_MS: '450', REVEAL_MS: '300' });
require('./server');
const { server, io } = require('../../lib/host');

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const send = (socket, event, payload = {}) => socket.timeout(2000).emitWithAck(event, payload);

test('steal back, final placement expiry and winning music handover', async t => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const clients = Array.from({ length: 3 }, () => connect('http://127.0.0.1:' + server.address().port,
    { forceNew: true, transports: ['websocket'] }));
  t.after(() => {
    clients.forEach(client => client.disconnect());
    io.close();
  });
  const [tv, a, b] = clients;
  let state, uri;
  const stops = [];
  tv.on('game_state', value => { state = value; });
  tv.on('song_started', value => { uri = value.spotifyUri; });
  tv.on('stop_music', () => stops.push(state.phase));
  const { code } = await send(tv, 'register_tv');
  tv.emit('spotify_ready');
  const host = await send(a, 'join_game', { code, name: 'Alex' });
  const other = await send(b, 'join_game', { code, name: 'Sam' });
  async function until(condition) {
    const end = Date.now() + 2500;
    while (!condition()) {
      assert.ok(Date.now() < end, 'stuck in ' + state?.phase);
      await wait(10);
    }
  }
  async function steal(phone) {
    const card = songs.find(song => song.id === uri);
    const title = once(phone, 'steal_choices');
    assert.ok((await send(phone, 'attempt_steal')).ok);
    const [first] = await title;
    const artist = once(phone, 'steal_choices');
    await send(phone, 'submit_steal_answer', { questionId: first.questionId, index: first.options.indexOf(card.title) });
    const [second] = await artist;
    let index = second.options.indexOf(card.artist);
    if (index < 0) index = second.options.findIndex(name => card.artist.startsWith(name + ' '));
    assert.ok((await send(phone, 'submit_steal_answer', { questionId: second.questionId, index })).correct);
  }

  assert.ok((await send(a, 'start_game')).ok);
  await until(() => uri);
  assert.ok((await send(a, 'place_card', {gapIndex: 0})).error);
  tv.emit('playback_started', {spotifyUri: uri});
  await until(() => state.stealClockStarted);
  await wait(135);
  await steal(b);
  await until(() => state.phase === 'steal_placing' && state.placerId === other.playerId);
  assert.match((await send(a, 'attempt_steal')).error, /until stealing opens/);
  await wait(135);
  await steal(a);
  await until(() => state.placerId === host.playerId && state.placementInMs > 0);
  assert.ok((await send(b, 'attempt_steal')).error);
  await until(() => state.phase === 'revealing');
  assert.equal(state.lastReveal.timedOut, true);
  assert.equal(state.lastReveal.correct, false);
  assert.equal(state.players[0].score, 1);
  const old = uri;
  await until(() => uri !== old);
  tv.emit('playback_started', { spotifyUri: uri });
  await until(() => state.stealClockStarted);
  const card = songs.find(song => song.id === uri);
  const gapIndex = Number(card.year >= state.players[1].timeline[0].year);
  assert.ok((await send(b, 'place_card', {gapIndex})).ok);
  await until(() => state.winner);
  assert.equal(state.phase, 'revealing');
  assert.deepEqual(stops, []);
  await until(() => stops.length);
  assert.deepEqual(stops, ['game_over']);
  assert.equal(state.winner.id, other.playerId);
});
