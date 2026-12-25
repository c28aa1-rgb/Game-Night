'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { score, scoring, group } = require('../farkle/rules');
const { start, submit, advance, view } = require('../farkle/engine');

function match(n = 2) {
  const g = { ids: Array.from({ length: n }, (_, i) => 'p' + i), round: 1, turn: 0 };
  start(g);
  return g;
}
const roll = (g, luck, keep) => { g.luck = luck; return submit(g, g.active, { action: 'roll', keep }); };
const bank = (g, keep) => submit(g, g.active, { action: 'bank', keep });

test('every combination on the score sheet', () => {
  const sheet = [
    [[1], 100], [[5], 50], [[1,1], 200], [[5,5], 100], [[1,5], 150],
    [[1,1,1], 300], [[2,2,2], 200], [[3,3,3], 300], [[4,4,4], 400], [[5,5,5], 500], [[6,6,6], 600],
    [[2,2,2,2], 1000], [[1,1,1,1], 1000], [[4,4,4,4,4], 2000], [[6,6,6,6,6,6], 3000], [[1,1,1,1,1,1], 3000],
    [[3,1,2,6,5,4], 1500], [[2,2,3,3,6,6], 1500], [[4,4,4,4,1,1], 1500], [[2,2,2,3,3,3], 2500],
    [[2,2,2,1,5], 350], [[4,4,4,4,1,5], 1150],
    // A die that doesn't score spoils the selection.
    [[2], 0], [[1,2], 0], [[3,3], 0], [[1,2,3,4,5], 0], [[6,6,6,2], 0], [[], 0],
  ];
  for (const [dice, points] of sheet) {
    assert.equal(score(dice).points, points, dice.join());
    assert.equal(score(dice).parts.reduce((sum, p) => sum + p.points, 0), points);
  }
});

test('a farkle is exactly a roll with no scoring selection', () => {
  // Compare with every possible subset, over every roll of one to six dice.
  for (let n = 1; n <= 6; n++) for (let code = 0; code < 6 ** n; code++) {
    const dice = Array.from({ length: n }, (_, i) => 1 + Math.floor(code / 6 ** i) % 6);
    let any = false;
    for (let mask = 1; mask < 2 ** n && !any; mask++) any = score(dice.filter((_, i) => mask >> i & 1)).points > 0;
    assert.equal(scoring(dice).length > 0, any, dice.join());
    // Keeping everything marked as scoring is always allowed, and so is any one tap.
    if (any) assert.ok(score(scoring(dice).map(i => dice[i])).points > 0, dice.join());
    dice.forEach((_, i) => assert.equal(score(group(dice, i).map(j => dice[j])).points > 0, scoring(dice).includes(i), dice.join()));
  }
});

test('setting dice aside builds the pot, and only the active player can act', () => {
  const g = match();
  assert.ok(bank(g, []));
  assert.ok(submit(g, 'p1', { action: 'roll' }));
  assert.equal(roll(g, [4,4,4,1,2,6]), undefined);
  assert.equal(g.phase, 'pick');
  for (const keep of [undefined, [], [4], [0,0], [0,1], [6], [-1], ['0'], [3,4], 'abc']) assert.ok(roll(g, [1,1,1,1,1,1], keep));
  assert.ok(submit(g, 'p1', { action: 'roll', keep: [3] }));
  const { turn } = g;
  assert.equal(submit(g, 'p0', { action: 'pick', keep: [3] }), undefined);
  assert.equal(g.turn, turn, 'choosing dice does not end the turn');
  assert.deepEqual(view(g).picked, [3]);
  assert.equal(roll(g, [5,2,3,1,1,1], [0,1,2]), undefined);
  assert.equal(g.pot, 400);
  assert.deepEqual(g.dice.map(d => d.face), [4,4,4,5,2,3]);
  assert.ok(bank(g, [0]), 'dice set aside earlier cannot be scored twice');
  assert.ok(bank(g, [3]), '450 is short of the opening 500');
  assert.equal(roll(g, [1,6,1,1,1,1], [3]), undefined);
  assert.equal(bank(g, [4]), undefined);
  assert.equal(g.scores.p0, 550);
  assert.equal(g.phase, 'banked');
  advance(g);
  assert.equal(g.active, 'p1');
  assert.equal(g.pot, 0);
});

test('a farkle loses the pot but not the bank', () => {
  const g = match();
  g.scores.p0 = 800;
  roll(g, [1,1,1,2,3,4]);
  roll(g, [2,3,4,1,1,1], [0,1,2]);
  assert.equal(g.phase, 'farkle');
  assert.deepEqual(g.result, { id: 'p0', lost: 300 });
  assert.equal(g.scores.p0, 800);
  assert.ok(g.deadline);
  advance(g);
  assert.equal(g.active, 'p1');
});

test('hot dice give all six back and keep the pot', () => {
  const g = match();
  roll(g, [1,2,3,4,5,6]);
  roll(g, [5,2,2,3,3,4], [0,1,2,3,4,5]);
  assert.equal(g.hot, true);
  assert.equal(g.pot, 1500);
  assert.ok(g.dice.every(d => !d.kept));
  bank(g, [0]);
  assert.equal(g.scores.p0, 1550);
});

test('after the opening bank any amount can be banked', () => {
  const g = match();
  g.scores.p0 = 500;
  roll(g, [5,2,2,3,3,4]);
  assert.equal(bank(g, [0]), undefined);
  assert.equal(g.scores.p0, 550);
});

test('reaching 10,000 gives everyone else exactly one more turn', () => {
  const g = match(3);
  g.scores = { p0: 9000, p1: 9950, p2: 9000 };
  g.active = 'p1';
  roll(g, [5,2,2,3,3,4]);
  bank(g, [0]);
  assert.equal(g.last, 'p1');
  assert.equal(g.result.triggered, true);
  advance(g);
  assert.equal(g.active, 'p2');
  roll(g, [2,2,2,3,3,3]);
  bank(g, [0,1,2,3,4,5]);
  assert.equal(g.last, 'p1', 'passing 10,000 later does not add another lap');
  advance(g);
  assert.equal(g.active, 'p0');
  roll(g, [2,2,3,3,4,6]);
  assert.equal(g.phase, 'farkle');
  advance(g);
  assert.equal(g.phase, 'end');
  assert.deepEqual(g.winners, ['p2']);
});

test('the upcoming dice never leave the server', () => {
  const g = match();
  roll(g, [1,2,2,3,3,4]);
  assert.equal(view(g).luck, undefined);
});

test('undoing a roll and rolling again gives the same dice', () => {
  const g = match();
  roll(g, [1,1,2,3,4,6]);
  const saved = structuredClone(g);
  submit(g, 'p0', { action: 'roll', keep: [0] });
  submit(saved, 'p0', { action: 'roll', keep: [0] });
  assert.deepEqual(saved.dice, g.dice);
  assert.equal(saved.phase, g.phase);
});

test('the host can pass over a player who has left', () => {
  const g = match();
  roll(g, [1,2,2,3,3,4]);
  advance(g);
  assert.equal(g.active, 'p1');
  assert.equal(g.scores.p0, 0);
});

test('complete random games with 2–10 players finish', () => {
  for (let n = 2; n <= 10; n++) {
    const g = match(n);
    for (let step = 0; g.phase !== 'end'; step++) {
      assert.ok(step < 20000);
      if (g.phase === 'ready') submit(g, g.active, { action: 'roll' });
      else if (g.phase === 'pick') {
        const live = g.dice.flatMap((d, i) => d.kept ? [] : [i]);
        const keep = scoring(live.map(i => g.dice[i].face)).map(i => live[i]);
        const action = live.length - keep.length > 2 || keep.length === live.length ? 'roll' : 'bank';
        if (submit(g, g.active, { action, keep })) assert.equal(submit(g, g.active, { action: 'roll', keep }), undefined);
      } else advance(g);
    }
    assert.ok(Math.max(...Object.values(g.scores)) >= 10000);
  }
});
