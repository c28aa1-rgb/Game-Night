const test = require('node:test');
const assert = require('node:assert/strict');
const { verdict, announcement, stageKey, timed, hostRotation } = require('./src/cues.mjs');

function reveal(a, b, total = a + b) {
  return {
    phase: 'reveal', round: 1, total, index: 0,
    options: [{ votes: a, won: a > b }, { votes: b, won: b > a }],
  };
}

test('the sweep needs two answers and every eligible vote, including in a three-player room', () => {
  assert.equal(verdict(reveal(1, 0)), 'sweep');
  assert.equal(verdict(reveal(0, 10)), 'sweep');
  assert.equal(verdict(reveal(8, 0, 10)), 'win');
  assert.equal(verdict(reveal(9, 1)), 'win');
  assert.equal(verdict(reveal(3, 3)), 'tie');
  assert.equal(verdict(reveal(0, 0, 3)), 'empty');
  assert.equal(verdict({ ...reveal(3, 0), options: [{ won: true, votes: 0 }] }), 'solo');
  assert.equal(verdict({ ...reveal(3, 0), round: 2 }), 'sweep');
  assert.equal(verdict({ ...reveal(3, 0), round: 3 }), 'win');
  assert.equal(verdict({ ...reveal(3, 0), phase: 'vote' }), '');
});

test('the announcer leaves room for discussion and skips repeated calls', () => {
  assert.equal(announcement(reveal(1, 0)), 'one');
  assert.equal(announcement(reveal(2, 0)), 'sweep');
  assert.equal(announcement(reveal(1, 0), 'sweep'), undefined);
  assert.equal(announcement(reveal(1, 1), 'tie'), undefined);
  assert.equal(announcement({ phase: 'vote', round: 1, index: 2 }), undefined);
  assert.equal(announcement({ phase: 'intro', round: 2 }), 'intro2');
  assert.equal(announcement({ phase: 'end', winners: ['a', 'b'] }), 'shared');
});

test('countdowns only run for writing and voting, and submissions do not restart cues', () => {
  const s = { code: 'ABCD', match: 'a', phase: 'write', turn: 1 };
  assert.ok(timed(s));
  assert.ok(timed({ phase: 'vote' }));
  assert.ok(!timed({ phase: 'reveal' }));
  assert.equal(stageKey(s), stageKey({ ...s, ready: ['a'], remaining: 12500 }));
  assert.notEqual(stageKey(s), stageKey({ ...s, turn: 2 }));
  assert.notEqual(stageKey(s), stageKey({ ...s, match: 'b' }));
});

test('the host rotates reactions independently of countdowns and other calls', () => {
  const take = hostRotation();
  assert.equal(take('sweep'), 'sweep');
  assert.equal(take('ten'), 'ten');
  assert.equal(take('sweep'), 'sweep-b');
  assert.equal(take('ten'), 'ten-b');
  assert.equal(take('sweep'), 'sweep-c');
  for (const next of ['sweep-d', 'sweep-e', 'sweep-f', 'sweep']) assert.equal(take('sweep'), next);
});

test('lobby openings rotate across TV reloads and keep the original soundcheck', () => {
  const data = {};
  const store = { getItem: k => data[k], setItem: (k, v) => { data[k] = v; } };
  const openings = Array.from({ length: 8 }, () => hostRotation(store)('soundcheck'));
  assert.equal(new Set(openings).size, 4);
  assert.equal(openings.filter(name => name === 'soundcheck').length, 2);
  assert.ok(openings.every((name, i) => !i || name !== openings[i - 1]));
});

test('a new session carries on through the takes where the last one stopped', () => {
  const data = {};
  const store = { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
  const tonight = hostRotation(store);
  assert.equal(tonight('win'), 'win1');
  assert.equal(tonight('win'), 'win2');
  const tomorrow = hostRotation(store);
  assert.equal(tomorrow('win'), 'win3');
  assert.equal(tomorrow('sweep'), 'sweep');
});

test('every introduction, writing round and tally has a host cue or public reading', () => {
  for (const round of [1, 2, 3]) {
    assert.equal(announcement({ phase: 'intro', round }), 'intro' + round);
    assert.equal(announcement({ phase: 'write', round }), round < 3 ? 'pencils' + round : undefined);
    assert.equal(announcement({ phase: 'tally', round }), 'stand' + round);
  }
});

test('a dissenting audience prevents the unanimous sweep animation', () => {
  const state = reveal(2, 0);
  state.options[1].cheers = 1;
  assert.equal(verdict(state), 'win');
});
