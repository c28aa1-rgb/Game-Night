'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const net = require('node:net');
const { io } = require('socket.io-client');

const Engine = require('./engine');
const decks = require('./decks.json');

function roomWithPlayers(count = 4) {
  const room = Engine.createGameState('TEST');
  room.players = Array.from({ length: count }, (_, index) => ({ id: `p${index + 1}`, name: `Player ${index + 1}` }));
  room.hostId = room.players[0].id;
  return room;
}

function start(room, options = {}) {
  room.config = Engine.clampConfig({ ...room.config, ...options });
  Engine.startMatch(room, decks, () => 0);
  return room;
}

test('all bundled decks are valid, unique 5×5 grids', () => {
  assert.equal(Engine.validateDecks(decks), true);
  for (const pack of decks) {
    assert.equal(pack.words.length, 25);
    assert.equal(new Set(pack.words.map((word) => word.toLowerCase())).size, 25);
  }
});

test('deck validation rejects duplicate and incomplete content', () => {
  assert.throws(() => Engine.validateDecks([{ id: 'bad', category: 'Bad', words: Array(25).fill('Same') }]), /duplicate/i);
  assert.throws(() => Engine.validateDecks([{ id: 'short', category: 'Short', words: ['One'] }]), /exactly 25/i);
});

test('deal selects one target exactly once and rotates the Chameleon', () => {
  const room = start(roomWithPlayers());
  const first = room.chameleonId;
  assert.equal(room.grid.length, 25);
  assert.equal(room.grid.filter((word) => word === room.targetWord).length, 1);
  room.phase = Engine.PHASES.REVEAL;
  Engine.startRound(room, decks, () => 0);
  assert.notEqual(room.chameleonId, first);
});

test('one to three clue rounds advance every player exactly once per round', () => {
  const room = start(roomWithPlayers(), { clueRounds: 3 });
  Engine.openClues(room);
  let advances = 0;
  while (room.phase === Engine.PHASES.CLUE) {
    const active = Engine.activeSpeakerId(room);
    Engine.advanceClue(room, active);
    advances += 1;
  }
  assert.equal(advances, 12);
  assert.equal(room.phase, Engine.PHASES.VOTING);
});

test('clue advancement rejects a player speaking out of order', () => {
  const room = start(roomWithPlayers());
  Engine.openClues(room);
  const wrong = room.players.find((player) => player.id !== Engine.activeSpeakerId(room));
  assert.throws(() => Engine.advanceClue(room, wrong.id), /not your clue turn/i);
});

test('only the caught Chameleon scores one point for a correct guess', () => {
  const room = start(roomWithPlayers());
  Engine.openClues(room);
  while (room.phase === Engine.PHASES.CLUE) Engine.advanceClue(room, Engine.activeSpeakerId(room));
  const cham = room.chameleonId;
  const town = room.players.filter((player) => player.id !== cham);
  Engine.castVote(room, town[0].id, cham);
  Engine.castVote(room, town[1].id, cham);
  Engine.castVote(room, town[2].id, cham);
  Engine.castVote(room, cham, town[0].id);
  assert.equal(room.phase, Engine.PHASES.CHAMELEON_GUESS);
  assert.ok(Object.values(room.scores).every((score) => score === 0));
  Engine.submitChameleonGuess(room, cham, room.targetWord);
  assert.equal(room.phase, Engine.PHASES.REVEAL);
  assert.deepEqual(room.scores, { p1: 1, p2: 0, p3: 0, p4: 0 });
  assert.equal(room.roundResult.guessCorrect, true);
  assert.equal(room.history.at(-1).ballots.length, 1);
  assert.equal(room.history.at(-1).ballots[0].counts[cham], 3);
});

test('a miss gives two points to every other player, even one voting incorrectly', () => {
  const room = start(roomWithPlayers());
  Engine.openClues(room);
  while (room.phase === Engine.PHASES.CLUE) Engine.advanceClue(room, Engine.activeSpeakerId(room));
  const cham = room.chameleonId;
  const town = room.players.filter((player) => player.id !== cham);
  town.forEach((player, i) => Engine.castVote(room, player.id, i === 0 ? town[1].id : cham));
  Engine.castVote(room, cham, town[0].id);
  if (room.phase === Engine.PHASES.RUNOFF) {
    town.forEach((player) => Engine.castVote(room, player.id, cham));
    Engine.castVote(room, cham, town[0].id);
  }
  const wrong = room.grid.find((word) => word !== room.targetWord);
  Engine.submitChameleonGuess(room, cham, wrong);
  assert.deepEqual(room.scores, { p1: 0, p2: 2, p3: 2, p4: 2 });
  assert.equal(room.roundResult.guessCorrect, false);
});

test('plurality without a majority enters a runoff; a wrong runoff accusation resolves immediately', () => {
  const room = start(roomWithPlayers());
  Engine.openClues(room);
  while (room.phase === Engine.PHASES.CLUE) Engine.advanceClue(room, Engine.activeSpeakerId(room));
  const [a, b, c, d] = room.players.map((player) => player.id);
  Engine.castVote(room, a, b);
  Engine.castVote(room, b, a);
  Engine.castVote(room, c, a);
  Engine.castVote(room, d, c);
  assert.equal(room.phase, Engine.PHASES.RUNOFF);
  const wrong = room.runoffCandidates.find((id) => id !== room.chameleonId);
  const other = room.runoffCandidates.find((id) => id !== wrong);
  for (const voter of room.players) {
    const target = voter.id === wrong ? other : wrong;
    Engine.castVote(room, voter.id, target);
  }
  assert.equal(room.phase, Engine.PHASES.REVEAL);
  assert.equal(room.roundResult.reason, 'wrong_accusation');
  assert.deepEqual(room.scores, { p1: 2, p2: 0, p3: 0, p4: 0 });
});

test('a tied runoff means nobody caught the Chameleon', () => {
  const room = start(roomWithPlayers());
  Engine.openClues(room);
  while (room.phase === Engine.PHASES.CLUE) Engine.advanceClue(room, Engine.activeSpeakerId(room));
  const [a, b, c, d] = room.players.map((player) => player.id);
  Engine.castVote(room, a, b); Engine.castVote(room, b, a); Engine.castVote(room, c, d); Engine.castVote(room, d, c);
  assert.equal(room.phase, Engine.PHASES.RUNOFF);
  const [x, y] = room.runoffCandidates;
  const remaining = [a, b, c, d].filter((id) => id !== x && id !== y);
  Engine.castVote(room, x, y);
  Engine.castVote(room, y, x);
  Engine.castVote(room, remaining[0], x);
  Engine.castVote(room, remaining[1], y);
  assert.equal(room.phase, Engine.PHASES.REVEAL);
  assert.equal(room.roundResult.reason, 'runoff_tie');
  assert.deepEqual(room.scores, { p1: 2, p2: 0, p3: 0, p4: 0 });
});

test('self-votes and out-of-grid guesses are rejected', () => {
  const room = start(roomWithPlayers());
  Engine.openClues(room);
  while (room.phase === Engine.PHASES.CLUE) Engine.advanceClue(room, Engine.activeSpeakerId(room));
  assert.throws(() => Engine.castVote(room, 'p1', 'p1'), /somebody else/i);
  room.phase = Engine.PHASES.CHAMELEON_GUESS;
  room.roundResult = { caught: true };
  assert.throws(() => Engine.submitChameleonGuess(room, room.chameleonId, 'Not on the grid'), /from the grid/i);
});

test('timeout with 12 players scores once and names the individual winner', () => {
  const room = start(roomWithPlayers(12), { targetScore: 5 });
  room.scores.p12 = 4;
  room.phase = Engine.PHASES.CHAMELEON_GUESS;
  room.roundResult = { caught: true };
  Engine.closeGuessOnTimer(room);
  assert.equal(room.winner, 'p12');
  assert.equal(room.scores.p12, 6);
  assert.equal(room.scores.p1, 0);
  assert.equal(room.scores.p3, 2);
  assert.throws(() => Engine.closeGuessOnTimer(room), /closed/);
  Engine.finishReveal(room, decks);
  assert.equal(room.phase, Engine.PHASES.GAME_OVER);
});

test('equal scores at the target continue into sudden death', () => {
  const room = start(roomWithPlayers(), { targetScore: 5 });
  room.scores = { p1: 4, p2: 5, p3: 1, p4: 0 };
  room.phase = Engine.PHASES.CHAMELEON_GUESS;
  room.roundResult = { reason: 'vote', accusedId: room.chameleonId, caught: true, guessCorrect: null };
  Engine.submitChameleonGuess(room, room.chameleonId, room.targetWord);
  assert.deepEqual(room.scores, { p1: 5, p2: 5, p3: 1, p4: 0 });
  assert.equal(room.winner, null);
  Engine.finishReveal(room, decks, () => 0.5);
  assert.equal(room.phase, Engine.PHASES.DEAL);
});

function emitAck(socket, event, payload = {}) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`${event} timed out`)), 3000);
    socket.emit(event, payload, (result = {}) => { clearTimeout(timeout); resolve(result); });
  });
}

function makeClient(base) {
  const socket = io(`${base}/chameleon`, { transports: ['websocket'], forceNew: true, reconnection: false });
  const client = { socket, state: null, privateState: null };
  socket.on('state', (state) => { client.state = state; });
  socket.on('private_state', (priv) => { client.privateState = priv; });
  return client;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function waitUntil(predicate, message, timeout = 5000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(message);
}

test('full Socket.IO match keeps the secret private and reaches game over', { timeout: 60000 }, async (t) => {
  const root = path.resolve(__dirname, '..', '..');
  const port = await getFreePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: root,
    env: { ...process.env, PORT: String(port), CHAMELEON_DEAL_MS: '5000', CHAMELEON_TALLY_MS: '60' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  let stdout = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  t.after(() => child.kill());
  const base = `http://127.0.0.1:${port}`;
  await waitUntil(async () => {
    try { return (await fetch(`${base}/chameleon`)).ok; } catch { return false; }
  }, `server did not start:\n${stderr || stdout}`, 30000);

  const tv = makeClient(base);
  const tallies = [];
  tv.socket.on('state', (state) => {
    if (state.phase === 'tally') tallies.push(state);
  });
  const players = Array.from({ length: 4 }, () => makeClient(base));
  t.after(() => [tv, ...players].forEach((client) => client.socket.close()));
  await Promise.all([tv, ...players].map((client) => new Promise((resolve) => client.socket.on('connect', resolve))));
  const room = await emitAck(tv.socket, 'register_tv');
  assert.equal(room.ok, true);

  for (let index = 0; index < players.length; index += 1) {
    const joined = await emitAck(players[index].socket, 'join_game', { name: `Guest ${index + 1}`, code: room.code });
    assert.equal(joined.ok, true);
    assert.match(joined.colour, /^[a-z]+$/);
  }
  await waitUntil(() => new Set(tv.state?.players.map((player) => player.colour.id)).size === players.length, 'players did not receive unique colours');
  await waitUntil(() => players.every((client) => client.privateState?.playerId), 'private identities were not delivered');
  await emitAck(players[0].socket, 'set_config', { targetScore: 5, clueRounds: 1, timers: false });
  assert.equal((await emitAck(players[0].socket, 'start_game')).ok, true);
  await waitUntil(() => players.every((client) => client.privateState?.role), 'roles were not dealt');
  const chameleons = players.filter((client) => client.privateState.role === 'chameleon');
  assert.equal(chameleons.length, 1);
  assert.equal(chameleons[0].privateState.targetWord, null);
  const knownWords = new Set(players.filter((client) => client.privateState.role === 'town').map((client) => client.privateState.targetWord));
  assert.equal(knownWords.size, 1);
  assert.equal(tv.state.targetWord, null);

  await emitAck(players[0].socket, 'force_advance');
  await waitUntil(() => tv.state?.phase === 'clue', 'clue phase did not open');
  assert.equal((await emitAck(players[0].socket, 'set_paused', { paused: true })).ok, true);
  const pausedSpeaker = players.find((client) => client.privateState.playerId === tv.state.activeSpeakerId);
  assert.match((await emitAck(pausedSpeaker.socket, 'clue_ready')).error, /paused/i);
  assert.equal((await emitAck(players[0].socket, 'set_paused', { paused: false })).ok, true);
  while (tv.state.phase === 'clue') {
    const active = players.find((client) => client.privateState.playerId === tv.state.activeSpeakerId);
    assert.ok(active);
    await emitAck(active.socket, 'clue_ready');
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  assert.equal(tv.state.phase, 'voting');

  const cham = players.find((client) => client.privateState.role === 'chameleon');
  const town = players.filter((client) => client !== cham);
  for (const voter of town) await emitAck(voter.socket, 'cast_vote', { targetId: cham.privateState.playerId });
  await emitAck(cham.socket, 'cast_vote', { targetId: town[0].privateState.playerId });
  await waitUntil(() => tv.state.phase === 'chameleon_guess', 'Chameleon guess did not open');
  const target = Array.from(knownWords)[0];
  assert.equal((await emitAck(cham.socket, 'submit_chameleon_guess', { word: target })).ok, true);
  await waitUntil(() => tv.state.phase === 'reveal', 'round did not reveal');
  assert.equal(tv.state.targetWord, target);
  const firstScores = Object.fromEntries(players.map((p) => [p.privateState.playerId, p === cham ? 1 : 0]));
  assert.deepEqual(tv.state.scores, firstScores);
  assert.equal(tv.state.tally.ballots.at(-1).counts[cham.privateState.playerId], 3);

  await emitAck(players[0].socket, 'continue_round');
  await waitUntil(() => tv.state.phase === 'deal', 'second deal did not start');
  await emitAck(players[0].socket, 'force_advance');
  await waitUntil(() => tv.state.phase === 'clue', 'second clue phase did not open');
  while (tv.state.phase === 'clue') {
    const active = players.find((client) => client.privateState.playerId === tv.state.activeSpeakerId);
    await emitAck(active.socket, 'clue_ready');
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  const secondCham = players.find((client) => client.privateState.role === 'chameleon');
  const wrong = players.find((client) => client !== secondCham);
  const voters = players.filter((client) => client !== wrong);
  for (const voter of voters) await emitAck(voter.socket, 'cast_vote', { targetId: wrong.privateState.playerId });
  await emitAck(wrong.socket, 'cast_vote', { targetId: voters[0].privateState.playerId });
  await waitUntil(() => tv.state.phase === 'reveal', 'wrong accusation did not resolve');
  assert.deepEqual(tv.state.scores, { ...firstScores, [secondCham.privateState.playerId]: 2 });
  assert.equal(tv.state.winner, null);
  assert.equal(tv.state.history.length, 2);
  assert.ok(tallies.some((state) => state.roundNo === 2));
  for (const state of tallies) {
    assert.equal(state.targetWord, null);
    assert.equal(state.roundResult?.awards, undefined);
    assert.equal(state.winner, null);
    if (state.roundNo === 2) assert.deepEqual(state.scores, firstScores);
    assert.equal(state.history.length, state.roundNo - 1);
  }
  for (const record of tv.state.history) {
    assert.ok(record.ballots.length);
    for (const ballot of record.ballots) {
      assert.ok(ballot.counts);
      assert.equal(ballot.ballots, undefined);
    }
  }
  // Keep the second Chameleon in the lead regardless of the next deals.
  // They escape if drawn again, or earn two points from a missed guess.
  const leader = secondCham.privateState.playerId;
  for (const round of [3, 4]) {
    await emitAck(players[0].socket, 'continue_round');
    await waitUntil(() => tv.state.phase === 'deal' && players.every((p) =>
      p.state.roundNo === round && p.state.phase === 'deal'), 'missing deal');
    for (let i = 0; i <= players.length; i++) {
      assert.equal((await emitAck(players[0].socket, 'force_advance')).ok, true);
    }
    await waitUntil(() => players.every((p) => p.state.phase === 'voting'), 'missing vote');
    const mimic = players.find((p) => p.privateState.role === 'chameleon');
    const other = players.find((p) => p !== mimic);
    const suspect = mimic === secondCham ? other : mimic;
    for (const voter of players) {
      const target = voter === suspect ? players.find((p) => p !== voter) : suspect;
      assert.equal((await emitAck(voter.socket, 'cast_vote', { targetId: target.privateState.playerId })).ok, true);
    }
    if (mimic !== secondCham) {
      await waitUntil(() => tv.state.phase === 'chameleon_guess', 'missing final guess');
      const word = tv.state.grid.find((w) => w !== other.privateState.targetWord);
      assert.equal((await emitAck(mimic.socket, 'submit_chameleon_guess', { word })).ok, true);
    }
    await waitUntil(() => tv.state.phase === 'reveal', 'missing score reveal');
    assert.equal(tv.state.scores[leader], (round - 1) * 2);
  }
  await emitAck(players[0].socket, 'continue_round');
  await waitUntil(() => tv.state.phase === 'game_over', 'match did not end');
  assert.equal(tv.state.winner, leader);
  assert.equal((await emitAck(tv.socket, 'end_game')).ok, true);
  await waitUntil(() => tv.state.phase === 'lobby', 'TV end-game control did not return to lobby');
  assert.deepEqual(Object.values(tv.state.scores), [0, 0, 0, 0]);
  const closed = [];
  for (const p of players) p.socket.once('room_closed', (payload) => closed.push(payload.code));
  const fresh = await emitAck(tv.socket, 'new_room');
  assert.notEqual(fresh.code, room.code);
  await waitUntil(() => tv.state.code === fresh.code && closed.length === 4, 'phones did not receive the new lobby');
  assert.deepEqual(closed, Array(4).fill(fresh.code));
  assert.equal(tv.state.players.length, 0);
});
