'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomInt } = require('node:crypto');
const { play, order } = require('../shook-up/cards');
const { start, submit, advance, view } = require('../shook-up/engine');

function match(n = 3) {
  const g = { ids: Array.from({ length: n }, (_, i) => 'p' + i), round: 1, turn: 0 };
  start(g);
  return g;
}
let serial = 1000;
const card = type => ({ id: ++serial, type });
// Sets the hands and the next cans, so a test knows what is coming.
function table(hands, deck, n = Object.keys(hands).length) {
  const g = match(n);
  for (const id in hands) g.hands[id] = hands[id].map(card);
  g.deck = deck.map(card);
  return g;
}
const put = (g, id, types, extra) => {
  const hand = [...g.hands[id]];
  const cards = types.map(type => hand.splice(hand.findIndex(c => c.type === type), 1)[0].id);
  return submit(g, id, { action: 'play', cards, ...extra });
};
const types = (g, id) => g.hands[id].map(c => c.type);

test('the deal: eight cards each with one Tap Tap, one shaken can fewer than players', () => {
  for (let n = 2; n <= 10; n++) {
    const g = match(n);
    for (const id of g.ids) {
      assert.equal(g.hands[id].length, 8);
      assert.equal(types(g, id).filter(t => t === 'tap').length, 1);
      assert.ok(!types(g, id).includes('shaken'));
    }
    assert.equal(g.deck.filter(c => c.type === 'shaken').length, n - 1);
    assert.equal(g.deck.filter(c => c.type === 'tap').length, n <= 3 ? 2 : n <= 5 ? 6 - n : 12 - n);
    const all = [...g.deck, ...Object.values(g.hands).flat()];
    assert.equal(new Set(all.map(c => c.id)).size, all.length);
  }
});

test('which selections are plays', () => {
  for (const type of ['dare', 'pass', 'light', 'dig', 'sip']) assert.equal(play([type]).kind, type);
  for (const type of ['tap', 'cap', 'grape', 'shaken']) assert.equal(play([type]), null);
  assert.equal(play(['grape', 'grape']).kind, 'pair');
  assert.equal(play(['dig', 'dig']).kind, 'pair');
  assert.equal(play(['grape', 'toast']), null);
  assert.equal(play(['toast', 'toast', 'toast']).kind, 'three');
  assert.equal(play(['toast', 'toast', 'grape']), null);
  assert.equal(play(['toast', 'swamp', 'grape', 'pickle', 'dig']).kind, 'five');
  assert.equal(play(['toast', 'toast', 'grape', 'pickle', 'dig']), null);
  assert.equal(play([]), null);
});

test('grabbing a safe can ends the turn, and only its owner learns what it was', () => {
  const g = table({ p0: ['tap'], p1: ['tap'] }, ['grape', 'dig', 'shaken']);
  assert.ok(submit(g, 'p1', { action: 'draw' }));
  assert.equal(submit(g, 'p0', { action: 'draw' }), undefined);
  assert.equal(g.active, 'p1');
  assert.equal(view(g, 'p0').got, 'grape');
  for (const me of ['p1', null]) assert.ok(!JSON.stringify(view(g, me)).includes('grape'));
});

test('a Tap Tap saves you and the can goes back where you choose', () => {
  const g = table({ p0: ['tap', 'dig'], p1: ['tap'] }, ['shaken', 'grape', 'toast']);
  submit(g, 'p0', { action: 'draw' });
  assert.equal(g.phase, 'tap');
  assert.deepEqual(types(g, 'p0'), ['dig']);
  for (const depth of [-1, 3, 1.5, '1', undefined]) assert.ok(submit(g, 'p0', { action: 'hide', depth }));
  assert.equal(submit(g, 'p0', { action: 'hide', depth: 1 }), undefined);
  assert.deepEqual(g.deck.map(c => c.type), ['grape', 'shaken', 'toast']);
  assert.equal(g.active, 'p1');
  assert.equal(JSON.stringify(view(g, 'p1')).includes('depth'), false);
});

test('without one you are out, and the last player dry wins', () => {
  const g = table({ p0: ['dig'], p1: ['tap'], p2: ['tap'] }, ['shaken', 'grape', 'toast', 'shaken']);
  submit(g, 'p0', { action: 'draw' });
  assert.equal(g.phase, 'burst');
  assert.deepEqual(g.out, ['p0']);
  assert.ok(g.deadline);
  advance(g);
  assert.equal(g.active, 'p1');
  assert.ok(submit(g, 'p0', { action: 'draw' }));
  g.hands.p1 = [];
  g.deck.unshift(card('shaken'));
  submit(g, 'p1', { action: 'draw' });
  advance(g);
  assert.equal(g.phase, 'end');
  assert.deepEqual(g.winners, ['p2']);
});

test('dares hand over two turns and stack', () => {
  const g = table({ p0: ['dare'], p1: ['dare', 'pass'], p2: ['tap'] }, Array(9).fill('grape'));
  put(g, 'p0', ['dare']); advance(g);
  assert.deepEqual([g.active, g.turns], ['p1', 2]);
  // Not Thirsty covers only one of the two turns.
  put(g, 'p1', ['pass']); advance(g);
  assert.deepEqual([g.active, g.turns], ['p1', 1]);
  put(g, 'p1', ['dare']); advance(g);
  assert.deepEqual([g.active, g.turns], ['p2', 3]);
  for (let i = 0; i < 3; i++) submit(g, 'p2', { action: 'draw' });
  assert.deepEqual([g.active, g.turns], ['p0', 1]);
});

test('Cap It cancels, and a second one cancels the first', () => {
  for (const caps of [0, 1, 2, 3]) {
    const g = table({ p0: ['pass', 'cap', 'cap'], p1: ['cap', 'cap'] }, ['grape', 'toast']);
    put(g, 'p0', ['pass']);
    assert.equal(g.phase, 'react');
    assert.ok(submit(g, 'p0', { action: 'cap' }), 'not on your own card');
    for (let i = 0; i < caps; i++) assert.equal(submit(g, i % 2 ? 'p0' : 'p1', { action: 'cap' }), undefined);
    advance(g);
    assert.equal(g.active, caps % 2 ? 'p0' : 'p1');
    assert.equal(g.phase, 'turn');
    assert.equal(g.discard.length, 1 + caps);
  }
});

test('Flashlight shows three cans to one player until the cooler changes', () => {
  const g = table({ p0: ['light', 'dig'], p1: ['tap'] }, ['toast', 'shaken', 'swamp', 'pickle']);
  put(g, 'p0', ['light']); advance(g);
  assert.deepEqual(view(g, 'p0').peek, ['toast', 'shaken', 'swamp']);
  assert.equal(view(g, 'p1').peek, undefined);
  assert.equal(view(g, null).peek, undefined);
  put(g, 'p0', ['dig']); advance(g);
  assert.equal(view(g, 'p0').peek, null);
  assert.equal(g.active, 'p0');
});

test('asking, stealing and naming cards', () => {
  let g = table({ p0: ['sip'], p1: ['toast', 'cap'], p2: [] }, ['grape']);
  assert.ok(put(g, 'p0', ['sip'], { target: 'p0' }));
  assert.ok(put(g, 'p0', ['sip'], { target: 'p2' }), 'nobody to ask without cards');
  put(g, 'p0', ['sip'], { target: 'p1' }); advance(g);
  assert.equal(g.phase, 'sip');
  assert.ok(submit(g, 'p0', { action: 'give', card: g.hands.p1[0].id }));
  assert.equal(submit(g, 'p1', { action: 'give', card: g.hands.p1[0].id }), undefined);
  assert.deepEqual([types(g, 'p0'), types(g, 'p1')], [['toast'], ['cap']]);
  assert.equal(view(g, 'p2').got, undefined);

  g = table({ p0: ['grape', 'grape'], p1: ['cap'] }, ['grape']);
  put(g, 'p0', ['grape', 'grape'], { target: 'p1' }); advance(g);
  assert.deepEqual(types(g, 'p0'), ['cap']);

  for (const want of ['tap', 'light']) {
    g = table({ p0: ['toast', 'toast', 'toast'], p1: ['tap', 'dig'] }, ['grape']);
    assert.ok(put(g, 'p0', ['toast', 'toast', 'toast'], { target: 'p1', want: 'shaken' }));
    put(g, 'p0', ['toast', 'toast', 'toast'], { target: 'p1', want }); advance(g);
    assert.deepEqual(types(g, 'p0'), want === 'tap' ? ['tap'] : []);
    assert.equal(g.event.found, want === 'tap');
  }

  g = table({ p0: ['toast', 'swamp', 'grape', 'pickle', 'dig'], p1: ['tap'] }, ['grape']);
  assert.ok(put(g, 'p0', types(g, 'p0'), { want: 'tap' }), 'only from the empties');
  g.discard.push(card('tap'));
  put(g, 'p0', types(g, 'p0'), { want: 'tap' }); advance(g);
  assert.deepEqual(types(g, 'p0'), ['tap']);
});

test('a hand emptied by a Cap It has nothing to give', () => {
  const g = table({ p0: ['sip', 'cap'], p1: ['cap'] }, ['grape']);
  put(g, 'p0', ['sip'], { target: 'p1' });
  submit(g, 'p1', { action: 'cap' });
  submit(g, 'p0', { action: 'cap' });
  advance(g);
  assert.equal(g.phase, 'turn');
  assert.equal(g.active, 'p0');
});

test('random complete games keep every card, leak no hands and end with one winner', () => {
  for (let n = 2; n <= 10; n++) for (let game = 0; game < 25; game++) {
    const g = match(n);
    const size = () => g.deck.length + g.discard.length + Object.values(g.hands).flat().length + (g.shaken ? 1 : 0) + g.out.length;
    const total = size();
    for (let step = 0; g.phase !== 'end'; step++) {
      assert.ok(step < 3000);
      const id = g.ids[randomInt(0, n)];
      if (g.phase === 'react' && randomInt(0, 3)) submit(g, id, { action: 'cap' });
      else if (g.phase === 'sip') submit(g, g.pending.target, { action: 'give', card: g.hands[g.pending.target][0].id });
      else if (g.phase === 'tap') submit(g, g.active, { action: 'hide', depth: randomInt(0, g.deck.length + 1) });
      else if (g.phase === 'turn' && g.hands[g.active].length && randomInt(0, 2)) {
        const hand = g.hands[g.active], k = [1, 1, 2, 3, 5][randomInt(0, 5)];
        const same = hand.filter(c => c.type === hand[0].type).slice(0, k);
        submit(g, g.active, { action: 'play', cards: (k === 1 ? [hand[randomInt(0, hand.length)]] : same).map(c => c.id), target: id, want: order[randomInt(0, 12)] });
      } else advance(g);
      assert.equal(size(), total);
      const tv = view(g, null);
      assert.ok(!('hand' in tv || 'peek' in tv || 'got' in tv || 'deck' in tv || 'hands' in tv));
    }
    assert.equal(g.winners.length, 1);
    assert.equal(g.out.length, n - 1);
  }
});
