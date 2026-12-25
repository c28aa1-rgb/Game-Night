'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start, view, submit, advance } = require('../liars-dice/engine');

function match(n = 2) {
  const g = { ids: Array.from({ length: n }, (_, i) => 'p' + i), round: 1, turn: 0 };
  start(g);
  return g;
}
const claim = (g, qty, face) => submit(g, g.active, { action: 'bid', qty, face });
const challenge = g => submit(g, g.active, { action: 'liar' });

test('only legal raises move the turn, including at the last possible claim', () => {
  const g = match();
  assert.ok(challenge(g));
  assert.ok(submit(g, 'p1', { action: 'bid', qty: 1, face: 2 }));
  for (const [qty, face] of [[1,1],[2,7],[2.1,2],[11,3],[0,3],['2',4]]) assert.ok(claim(g,qty,face));
  advance(g);
  assert.equal(g.turn, 1);
  assert.equal(claim(g, 2, 3), undefined);
  assert.ok(claim(g, 2, 3));
  assert.ok(claim(g, 1, 6));
  assert.equal(claim(g, 2, 4), undefined);
  assert.equal(claim(g, 3, 2), undefined);
  assert.equal(claim(g, 10, 6), undefined);
  assert.ok(claim(g, 10, 6));
  assert.equal(challenge(g), undefined);
  assert.ok(challenge(g));
});

test('ones count across hands, ties favor bidder, only reveal exposes all hands', () => {
  for (const qty of [3,4,5]) {
    const g = match();
    g.hands = {p0:[1,2,3,4,5], p1:[5,6,1,3,3]};
    claim(g, qty, 5);
    assert.deepEqual(view(g,'p0').hand, g.hands.p0);
    assert.equal(view(g,'p0').hands, undefined);
    assert.equal(view(g,null).hand, undefined);
    assert.equal(view(g,null).hands, undefined);
    challenge(g);
    assert.equal(g.result.actual, 4);
    assert.deepEqual(view(g,null).hands, g.hands);
    const loser = qty > 4 ? 'p0' : 'p1';
    assert.equal(g.scores[loser], 4);
    advance(g);
    // Whoever was proved right starts: p1 if p0 lied, otherwise p0.
    assert.equal(g.active, qty > 4 ? 'p1' : 'p0');
    assert.equal(g.hands[loser].length, 4);
    assert.equal(g.bid, null);
    assert.equal(view(g,null).hands, undefined);
  }
});

test('complete games with 2–10 players skip eliminated seats and end with one winner', () => {
  for (let n = 2; n <= 10; n++) {
    const g = match(n);
    let remaining = n * 5;
    while (g.phase !== 'end') {
      assert.equal(g.total, remaining--);
      assert.ok(g.scores[g.active]);
      assert.equal(claim(g, 1, 4), undefined);
      assert.ok(g.scores[g.active]);
      assert.equal(claim(g, 2, 2), undefined);
      assert.ok(g.scores[g.active]);
      assert.equal(challenge(g), undefined);
      assert.equal(g.phase, 'reveal');
      assert.ok(g.deadline);
      advance(g);
      assert.ok(remaining > 0);
    }
    assert.deepEqual(g.winners, g.ids.filter(id => g.scores[id]));
    assert.equal(g.winners.length, 1);
    assert.equal(g.scores[g.winners[0]], remaining);
    assert.equal(g.deadline, null);
  }
});

test('anyone holding dice can call Liar at any time, except on their own claim', () => {
  const g = match(4);
  g.hands = { p0: [2,2,3,4,5], p1: [6,6,6,6,6], p2: [3,3,3,3,3], p3: [4,4,4,4,4] };
  assert.equal(g.active, 'p0');
  claim(g, 6, 2);
  assert.equal(g.active, 'p1');
  assert.ok(submit(g, 'p0', { action: 'liar' }), 'the bidder cannot call their own claim');
  g.scores.p3 = 0;
  assert.ok(submit(g, 'p3', { action: 'liar' }), 'a player with no dice cannot call');
  g.scores.p3 = 5;
  assert.ok(submit(g, 'p2', { action: 'bid', qty: 7, face: 2 }), 'claims still wait for your turn');
  // p3 calls out of turn: only two 2s exist, so p0 lied and p3 starts next round.
  assert.equal(submit(g, 'p3', { action: 'liar' }), undefined);
  assert.equal(g.result.caller, 'p3');
  assert.equal(g.result.loser, 'p0');
  assert.equal(g.result.right, true);
  assert.equal(g.scores.p0, 4);
  assert.ok(submit(g, 'p2', { action: 'liar' }), 'only the first call counts');
  advance(g);
  assert.equal(g.active, 'p3');
});

test('a wrong call out of turn costs the caller, and the bidder starts', () => {
  const g = match(3);
  g.hands = { p0: [2,2,2,1,5], p1: [6,6,6,6,6], p2: [3,3,3,3,3] };
  claim(g, 3, 2);
  assert.equal(submit(g, 'p2', { action: 'liar' }), undefined);
  assert.equal(g.result.loser, 'p2');
  assert.equal(g.result.right, false);
  advance(g);
  assert.equal(g.active, 'p0');
});

test('the host can choose how many dice everyone starts with', () => {
  const g = { ids: ['p0', 'p1', 'p2'], round: 1, turn: 0, settings: { dice: 3 } };
  start(g);
  assert.deepEqual(Object.values(g.scores), [3, 3, 3]);
  assert.equal(g.total, 9);
  assert.ok(Object.values(g.hands).every(hand => hand.length === 3));
});

test('the table is reseated at random after every round, starting with whoever was right', () => {
  const g = match(6);
  const orders = new Set();
  for (let round = 0; round < 12 && g.phase !== 'end'; round++) {
    claim(g, 1, 2);
    challenge(g);
    const starter = g.active;
    advance(g);
    if (g.phase === 'end') break;
    assert.equal(g.ids[0], starter);
    assert.equal(g.active, starter);
    assert.deepEqual([...g.ids].sort(), ['p0', 'p1', 'p2', 'p3', 'p4', 'p5']);
    orders.add(g.ids.join());
  }
  assert.ok(orders.size > 3, 'the order should change from round to round');
});
