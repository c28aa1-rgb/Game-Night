'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const wavelength = require('./server');

const { activeSession, newRoom, pointsFor, privateState, publicState, resetRoom } = wavelength._test;

test('score bands wrap across the two bottom corners', () => {
  assert.deepEqual(pointsFor(60, 0), { points: 4, band: 'center' });
  assert.deepEqual(pointsFor(57, 0), { points: 3, band: 'inner' });
  assert.deepEqual(pointsFor(54, 0), { points: 2, band: 'outer' });
  assert.deepEqual(pointsFor(0, 60), { points: 4, band: 'center' });
});

test('one phone per team shows the target only until the clue is given', () => {
  const room = newRoom();
  const mine = { token: 'a-token', socketId: 'a-socket', team: 0, role: 'phone' };
  const theirs = { token: 'b-token', socketId: 'b-socket', team: 1, role: 'phone' };
  room.teams[0].phone = mine;
  room.teams[1].phone = theirs;
  room.phase = 'clue';
  room.activeTeam = 0;
  room.targetIndex = 0;

  assert.equal(activeSession(room, mine.socketId), mine);
  assert.equal(privateState(room, mine).targetIndex, 0);
  assert.equal(privateState(room, mine).canSkip, true);
  assert.equal(privateState(room, theirs).targetIndex, null);
  assert.equal(privateState(room, theirs).canSkip, false);
  assert.equal(publicState(room).reveal, null);
  assert.equal(publicState(room).teams[0].connected, true);
  assert.equal(room.players.length, 2);

  // Passed to the guessers: the same phone moves the marker but no longer has the target.
  room.phase = 'guess';
  assert.equal(publicState(room).reveal, null);
  assert.equal(privateState(room, mine).targetIndex, null);
  assert.equal(privateState(room, mine).canMove, true);
  assert.equal(privateState(room, theirs).canMove, false);
});

test('returning to the lobby clears the match but preserves team seats', () => {
  const room = newRoom();
  const phone = { token: 'a-token', socketId: 'a-socket', team: 0, role: 'phone' };
  room.teams[0].phone = phone;
  room.phase = 'guess';
  room.turn = 3;
  room.prompt = ['Low', 'High'];
  room.targetIndex = 18;
  room.scores = [5, 2];

  resetRoom(room);

  assert.equal(room.phase, 'lobby');
  assert.equal(room.turn, 0);
  assert.equal(room.prompt, null);
  assert.equal(room.targetIndex, null);
  assert.deepEqual(room.scores, [0, 0]);
  assert.equal(room.teams[0].phone, phone);
});

test('the 64 prompt pairs fit the dial and cycle without repeats', () => {
  const { PROMPTS, drawPrompt } = wavelength._test;
  const room = newRoom();
  const seen = new Set();
  assert.equal(PROMPTS.length, 64);
  for (let i = 0; i < PROMPTS.length; i++) {
    drawPrompt(room);
    const [low, high] = room.prompt;
    assert.notEqual(low, high);
    assert.ok([low, high].every(side => side.trim() && side.length <= 24));
    seen.add([low, high].sort().join('|'));
  }
  assert.equal(seen.size, PROMPTS.length);
  drawPrompt(room);
  assert.equal(room.usedPrompts.size, 1);
});

test('the tuner accepts every notch and keeps single-step controls within the dial', () => {
  const { markerPosition } = wavelength._test;
  for (let index = 0; index <= 60; index++) {
    assert.equal(markerPosition(30, { index }), index);
  }
  assert.equal(markerPosition(0, { delta: -1 }), 0);
  assert.equal(markerPosition(60, { delta: 1 }), 60);
  assert.equal(markerPosition(30, { delta: -1 }), 29);
  assert.equal(markerPosition(30, { delta: 1 }), 31);
  for (const payload of [null, {}, { delta: 4 }, { index: -1 }, { index: 61 }, { index: 1.5 }, { index: '8' }]) {
    assert.equal(markerPosition(30, payload), null);
  }
});

test('the dial awards points at the edges of each colored band', () => {
  for (const target of [0, 1, 30, 59, 60]) {
    for (const direction of [-1, 1]) {
      [4, 4, 3, 3, 3, 2, 2, 2, 0].forEach((expected, offset) => {
        const marker = (target + offset * direction + 60) % 60;
        assert.equal(pointsFor(marker, target).points, expected);
      });
    }
  }
});

test('both teams get a tiebreak turn before declaring a winner', () => {
  const { advance } = wavelength._test;
  const room = newRoom();
  room.phase = 'reveal';
  room.turn = room.roundCount;
  room.activeTeam = 0;
  room.scores = [4, 4];
  advance(room);
  assert.equal(room.tiebreakTurnsRemaining, 2);
  assert.equal(room.activeTeam, 1);
  assert.equal(room.phase, 'clue');
  room.phase = 'reveal';
  room.scores[1] += 3;
  advance(room);
  assert.equal(room.tiebreakTurnsRemaining, 1);
  assert.equal(room.activeTeam, 0);
  assert.equal(room.phase, 'clue');
  assert.equal(publicState(room).winner, null);
  room.phase = 'reveal';
  advance(room);
  assert.equal(room.phase, 'game_over');
  assert.equal(publicState(room).winner, 1);
});
