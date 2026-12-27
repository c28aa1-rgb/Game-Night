// Run against a local arcade server. The six socket rooms run concurrently.
const { io } = require('socket.io-client');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const base = process.env.ARCADE_URL || 'http://127.0.0.1:3000';
const { randomUUID } = require('node:crypto');
const emit = (socket, event, data = {}) => socket.timeout(4500).emitWithAck(event, data);
const check = result => { assert.ok(result.ok, JSON.stringify(result)); return result; };

async function until(condition, label) {
  const deadline = Date.now() + 5000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for ' + label);
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

async function exercise(game, count) {
  const sockets = [];
  const wavelength = game === 'wavelength';
  async function connect() {
    const socket = io(base + (game === 'hitster' ? '/' : '/' + game), {
      forceNew: true, transports: ['websocket'], auth: { device: randomUUID() },
    });
    sockets.push(socket);
    for (const event of ['state', 'game_state']) socket.on(event, state => { socket.state = state; });
    socket.on('private_state', data => { socket.private = data; });
    socket.on('host_roster', roster => { socket.roster = roster; });
    await once(socket, 'connect', { signal: AbortSignal.timeout(5000) });
    return socket;
  }
  try {
    const tv = await connect();
    const { code } = await emit(tv, wavelength ? 'create_room' : 'register_tv');
    assert.ok(code);
    const players = await Promise.all(Array.from({ length: count }, connect));
    const seats = [];
    for (const [i, player] of players.entries()) {
      const args = wavelength ? { code, team: i } : { code, name: 'Guest ' + i };
      seats.push({ ...args, ...check(await emit(player, wavelength ? 'join_team' : 'join_game', args)) });
    }
    const [first, second, third] = players;
    assert.ok((await emit(first, 'kick_player', {})).error);
    const roster = first.roster;
    assert.equal(roster.players.length, count);
    const id = index => ({ playerId: roster.players[index].id });
    assert.ok((await emit(second, 'kick_player', id(0))).error);
    assert.ok((await emit(first, 'kick_player', id(0))).error);
    assert.ok((await emit(tv, 'transfer_host', id(1))).error);
    if (!wavelength) assert.ok((await emit(await connect(), 'rejoin', { code, ...id(0) })).error);
    check(await emit(first, 'transfer_host', id(1)));
    assert.equal(first.roster, null);
    assert.ok((await emit(first, 'kick_player', id(1))).error);
    check(await emit(second, 'start_game'));
    assert.equal(second.roster.hostId, id(1).playerId);
    if (wavelength) {
      // The active team passes its one phone from clue giver to guessers.
      await until(() => players.some(p => p.private?.canShowTarget), 'private clue');
      const active = players.find(p => p.private.canShowTarget);
      const other = players.find(p => p !== active);
      assert.ok(Number.isInteger(active.private.targetIndex));
      assert.equal(other.private.targetIndex, null);
      assert.ok((await emit(other, 'clue_given')).error);
      check(await emit(active, 'clue_given'));
      await until(() => active.private.canMove, 'guess controls');
      assert.equal(active.private.targetIndex, null);
      assert.equal(other.private.targetIndex, null);
      check(await emit(active, 'lock_guess'));
    }
    const kicked = once(first, 'kicked', { signal: AbortSignal.timeout(4000) });
    check(await emit(second, 'kick_player', id(0)));
    await kicked;
    assert.equal(second.roster.players.length, count - 1);
    assert.ok((await emit(first, wavelength ? 'join_team' : 'rejoin', seats[0])).error);
    if (wavelength) {
      check(await emit(first, 'join_team', { code, team: 0 }));
      await until(() => second.roster?.players.length === count, 'replacement phone');
      const replacement = second.roster.players.find(p => p.id !== id(1).playerId);
      assert.notEqual(replacement.id, id(0).playerId);
      check(await emit(second, 'transfer_host', { playerId: replacement.id }));
      await until(() => first.private.canHost, 'replacement host');
      console.log(game, count, 'passed');
      return;
    }
    const last = players.at(-1);
    const offline = once(second, 'host_roster', { signal: AbortSignal.timeout(4000) });
    last.disconnect();
    await offline;
    assert.equal(second.roster.players.find(p => p.id === id(count - 1).playerId).connected, false);
    assert.ok((await emit(second, 'transfer_host', id(count - 1))).error);
    check(await emit(second, 'kick_player', id(count - 1)));
    check(await emit(second, 'transfer_host', id(2)));
    await until(() => third.roster?.hostId === id(2).playerId, 'second handoff');
    const remaining = players.slice(1, -1);
    if (game === 'hitster') assert.equal(third.state.currentPlayerId, id(1).playerId);
    if (game === 'chameleon') {
      assert.equal(third.state.roundNo, 1);
      assert.equal(third.state.phase, 'deal');
    }
    if (game === 'herd-mentality') {
      await until(() => third.state.phase === 'answering', 'answer window');
      for (const phone of remaining) check(await emit(phone, 'submit_answer', { answer: 'Apple' }));
      await until(() => third.state.phase === 'reveal', 'round scores');
      check(await emit(third, 'kick_player', id(3)));
      assert.equal(third.state.groups[0].answers.length, remaining.length - 1);
      assert.ok(third.state.players.every(p => p.score === 1));
    }
    if (game === 'mafia') {
      tv.emit('narration', { speaking: true });
      tv.emit('narration', { speaking: false });
      await until(() => remaining.every(p => p.private?.role), 'role deal');
      const victim = remaining.find(p => p !== third && p.private.team === 'town');
      const role = third.private.role;
      check(await emit(third, 'kick_player', { playerId: victim.private.playerId }));
      assert.equal(third.private.role, role);
      assert.equal(third.state.aliveCount, remaining.length - 1);
    }
    if (game === 'hues-cues') {
      const giver = remaining.find(p => p.private.playerId === third.state.clueGiverId);
      check(await emit(giver, 'pick_target', giver.private.candidates[0]));
      check(await emit(giver, 'open_guessing'));
      await until(() => third.state.activeGuesserId, 'active guesser');
      const target = third.state.activeGuesserId;
      if (target === third.private.playerId) {
        check(await emit(third, 'transfer_host', { playerId: giver.private.playerId }));
      }
      check(await emit(target === third.private.playerId ? giver : third, 'kick_player', { playerId: target }));
      await until(() => giver.state.activeGuesserId && giver.state.activeGuesserId !== target, 'next guesser');
    }
    if (game === 'chameleon' || game === 'herd-mentality') {
      const reset = game === 'chameleon' ? 'end_game' : 'reset_to_lobby';
      assert.ok((await emit(second, reset)).error);
      assert.ok((await emit(second, 'new_room')).error);
      const seated = third.state.players.map(p => p.id);
      check(await emit(tv, reset));
      await until(() => third.state.phase === 'lobby', 'return to lobby');
      assert.deepEqual(third.state.players.map(p => p.id), seated);
      assert.equal(third.state.code, code);
      const closed = once(third, 'room_closed', { signal: AbortSignal.timeout(4000) });
      const fresh = check(await emit(tv, 'new_room'));
      assert.notEqual(fresh.code, code);
      assert.equal((await closed)[0].code, fresh.code);
      await until(() => tv.state.code === fresh.code, 'new lobby');
      assert.equal(tv.state.players.length, 0);
    }
    console.log(game, count, 'passed');
  } finally { sockets.forEach(socket => socket.disconnect()); }
}
Promise.all(Object.entries({ hitster: 10, mafia: 12, 'hues-cues': 10, chameleon: 12, 'herd-mentality': 12, wavelength: 2 })
  .map(([game, count]) => exercise(game, count).catch(err => {
    console.error(game, err); process.exitCode = 1;
  })));

async function karaoke() {
  const api = base + '/karaoke-api/rooms';
  const { code, hostToken } = await (await fetch(api, { method: 'POST' })).json();
  const streams = [];
  async function listen(params) {
    const response = await fetch(api + '/' + code + '/events?' + new URLSearchParams(params));
    const reader = response.body.getReader();
    streams.push(reader);
    return reader;
  }
  async function action(who, action, payload = {}, status = 200) {
    const res = await fetch(api + '/' + code + '/actions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...who, action, ...payload }),
    });
    const body = await res.json();
    assert.equal(res.status, status, JSON.stringify(body));
    return body.state;
  }
  try {
    const tv = { hostToken };
    await listen({ host: hostToken });
    const phones = Array.from({ length: 12 }, () => ({ deviceId: randomUUID(), deviceKey: randomUUID() }));
    await Promise.all(phones.map(({ deviceId, deviceKey }, i) =>
      listen({ id: deviceId, key: deviceKey, name: 'Singer ' + i })));
    const [host, guest] = phones;
    const target = { playerId: guest.deviceId };
    await action(guest, 'kick_player', { playerId: host.deviceId }, 403);
    const room = await action(tv, 'transfer_host', { playerId: host.deviceId });
    assert.equal(room.phones, 12);
    assert.ok(!JSON.stringify(room).includes(host.deviceKey));
    await action(tv, 'kick_player', target, 403);
    await action({ ...host, deviceKey: guest.deviceKey }, 'kick_player', target, 403);
    for (const who of [guest, host, guest]) {
      await action(who, 'add', { singer: 'Test', song: { title: randomUUID(), artist: 'Test' } });
    }
    await action(host, 'startShow');
    const after = await action(host, 'kick_player', target);
    assert.equal(after.current.deviceId, host.deviceId);
    assert.equal(after.queue.length, 0);
    assert.equal(after.phones, 11);
    await action(guest, 'shuffle', {}, 403);
    assert.equal((await action(host, 'transfer_host', { playerId: 'tv' })).hostId, 'tv');
    await action(host, 'kick_player', { playerId: phones[2].deviceId }, 403);
    console.log('karaoke 12 passed');
  } finally { await Promise.all(streams.map(reader => reader.cancel())); }
}
karaoke().catch(err => { console.error('karaoke', err); process.exitCode = 1; });
