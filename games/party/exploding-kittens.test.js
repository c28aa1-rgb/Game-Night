'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomInt } = require('node:crypto');
const { play, order, decks, composition, expansions } = require('../exploding-kittens/cards');
const { start, submit, advance, view, canAdvance } = require('../exploding-kittens/engine');

function match(n = 3, deck = 0, packs = 0) {
  const g = { settings: { deck, packs }, ids: Array.from({ length: n }, (_, i) => 'p' + i), round: 1, turn: 0 };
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

test('the deal: eight cards each with one Defuse, one Exploding Kitten fewer than players', () => {
  for (let n = 2; n <= 10; n++) {
    const g = match(n);
    for (const id of g.ids) {
      assert.equal(g.hands[id].length, 8);
      assert.equal(types(g, id).filter(t => t === 'tap').length, 1);
      assert.ok(!types(g, id).includes('shaken'));
    }
    assert.equal(g.deck.filter(c => c.type === 'shaken').length, n - 1);
    assert.equal(g.deck.filter(c => c.type === 'tap').length, n <= 3 ? 2 : Math.round(n / 5));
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

test('drawing a safe card ends the turn, and only its owner learns what it was', () => {
  const g = table({ p0: ['tap'], p1: ['tap'] }, ['grape', 'dig', 'shaken']);
  assert.ok(submit(g, 'p1', { action: 'draw' }));
  assert.equal(submit(g, 'p0', { action: 'draw' }), undefined);
  assert.equal(g.active, 'p1');
  assert.equal(view(g, 'p0').got, 'grape');
  for (const me of ['p1', null]) assert.ok(!JSON.stringify(view(g, me)).includes('grape'));
});

test('a Defuse saves you and the kitten goes back where you choose', () => {
  const g = table({ p0: ['tap', 'dig'], p1: ['tap'] }, ['shaken', 'grape', 'toast']);
  submit(g, 'p0', { action: 'draw' });
  assert.equal(g.phase, 'defuse');
  assert.equal(g.deadline, null);
  assert.deepEqual(types(g, 'p0'), ['tap', 'dig']);
  assert.equal(view(g, 'p0').hand[0].type, 'shaken');
  assert.equal(view(g, 'p0').rescue, 'tap');
  assert.equal(canAdvance(g, [{id:'p0', connected:true}, {id:'p1', connected:false}]), false);
  assert.equal(canAdvance(g, [{id:'p0', connected:false}]), true);
  assert.equal(view(g, null).rescue, undefined);
  assert.ok(submit(g, 'p1', { action: 'defuse' }));
  assert.ok(submit(g, 'p0', { action: 'hide', depth: 1 }));
  assert.equal(submit(g, 'p0', { action: 'defuse' }), undefined);
  assert.equal(g.phase, 'tap');
  assert.equal(g.deadline, null);
  assert.deepEqual(types(g, 'p0'), ['dig']);
  for (const depth of [-1, 3, 1.5, '1', undefined]) assert.ok(submit(g, 'p0', { action: 'hide', depth }));
  assert.equal(submit(g, 'p0', { action: 'hide', depth: 1 }), undefined);
  assert.deepEqual(g.deck.map(c => c.type), ['grape', 'shaken', 'toast']);
  assert.equal(g.active, 'p1');
  assert.equal(JSON.stringify(view(g, 'p1')).includes('depth'), false);
});

test('without one you are out, and the last player standing wins', () => {
  const g = table({ p0: ['dig'], p1: ['tap'], p2: ['tap'] }, ['shaken', 'grape', 'toast', 'shaken']);
  submit(g, 'p0', { action: 'draw' });
  assert.equal(g.phase, 'danger');
  assert.equal(view(g, 'p0').hand[0].type, 'shaken');
  advance(g);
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
  advance(g);
  assert.equal(g.phase, 'end');
  assert.deepEqual(g.winners, ['p2']);
});

test('attacks hand over two turns and stack', () => {
  const g = table({ p0: ['dare'], p1: ['dare', 'pass'], p2: ['tap'] }, Array(9).fill('grape'));
  put(g, 'p0', ['dare']);
  assert.deepEqual([g.active, g.turns], ['p1', 2]);
  // Not Thirsty covers only one of the two turns.
  put(g, 'p1', ['pass']);
  assert.deepEqual([g.active, g.turns], ['p1', 1]);
  put(g, 'p1', ['dare']);
  assert.deepEqual([g.active, g.turns], ['p2', 3]);
  for (let i = 0; i < 3; i++) submit(g, 'p2', { action: 'draw' });
  assert.deepEqual([g.active, g.turns], ['p0', 1]);
});

test('cards work at once, and Nope swaps the effect off and on until the next move', () => {
  for (const type of ['pass', 'light']) for (const caps of [0, 1, 2, 3]) {
    const g = table({ p0: [type, 'cap', 'cap'], p1: ['cap', 'cap'] }, ['grape', 'toast', 'swamp']);
    put(g, 'p0', [type]);
    if (type === 'pass') assert.equal(g.active, 'p1', 'no waiting');
    assert.ok(submit(g, 'p0', { action: 'cap' }), 'not on your own card');
    for (let i = 0; i < caps; i++) assert.equal(submit(g, i % 2 ? 'p0' : 'p1', { action: 'cap' }), undefined);
    if (type === 'light') { assert.equal(g.phase, 'react'); advance(g); }
    assert.equal(g.phase, 'turn');
    assert.equal(g.active, type === 'pass' && !(caps % 2) ? 'p1' : 'p0');
    assert.equal(!!g.peek, type === 'light' && !(caps % 2));
    assert.equal(g.discard.length, 1 + caps);
  }
  const g = table({ p0: ['pass'], p1: ['cap', 'tap'] }, ['grape', 'toast']);
  put(g, 'p0', ['pass']);
  submit(g, 'p1', { action: 'draw' });
  assert.ok(submit(g, 'p1', { action: 'cap' }), 'too late after the next move');
});

test('cancelling puts back stolen cards, the shuffle and an attack', () => {
  let g = table({ p0: ['grape', 'grape'], p1: ['cap'], p2: ['cap'] }, ['grape']);
  put(g, 'p0', ['grape', 'grape'], { target: 'p1', slot: 0 });
  assert.deepEqual(types(g, 'p0'), ['cap']);
  submit(g, 'p2', { action: 'cap' });
  assert.deepEqual([types(g, 'p0'), types(g, 'p1')], [[], ['cap']]);
  // p1 spends the very card that was being stolen: the theft is back on, but it is gone.
  submit(g, 'p1', { action: 'cap' });
  assert.deepEqual([types(g, 'p0'), types(g, 'p1'), types(g, 'p2')], [[], [], []]);
  assert.equal(g.discard.length, 4);

  g = table({ p0: ['dig'], p1: ['cap'] }, ['toast', 'shaken', 'swamp', 'pickle', 'grape', 'dig', 'cap', 'tap']);
  const before = g.deck.map(c => c.id).join();
  put(g, 'p0', ['dig']);
  submit(g, 'p1', { action: 'cap' });
  assert.equal(g.deck.map(c => c.id).join(), before);

  g = table({ p0: ['dare'], p1: ['cap'] }, ['toast', 'grape']);
  put(g, 'p0', ['dare']);
  submit(g, 'p1', { action: 'cap' });
  assert.deepEqual([g.active, g.turns, g.dared], ['p0', 1, false]);

  g = table({ p0: ['sip'], p1: ['cap', 'toast'] }, ['toast', 'grape']);
  put(g, 'p0', ['sip'], { target: 'p1' });
  submit(g, 'p1', { action: 'cap' });
  assert.deepEqual([g.phase, types(g, 'p0'), types(g, 'p1')], ['turn', [], ['toast']]);
});

test('See the Future shows three cards privately until the deck changes', () => {
  const g = table({ p0: ['light', 'dig'], p1: ['tap'] }, ['toast', 'shaken', 'swamp', 'pickle']);
  const now = Date.now();
  put(g, 'p0', ['light']);
  assert.ok(g.deadline >= now + 3000 && g.deadline <= Date.now() + 3000);
  assert.equal(view(g, 'p0').peek, undefined);
  advance(g);
  assert.deepEqual(view(g, 'p0').peek, ['toast', 'shaken', 'swamp']);
  assert.equal(view(g, 'p1').peek, undefined);
  assert.equal(view(g, null).peek, undefined);
  put(g, 'p0', ['dig']);
  assert.equal(view(g, 'p0').peek, null);
  assert.equal(g.active, 'p0');
});

test('asking, stealing and naming cards', () => {
  let g = table({ p0: ['sip'], p1: ['toast', 'cap'], p2: [] }, ['grape']);
  assert.ok(put(g, 'p0', ['sip'], { target: 'p0' }));
  assert.ok(put(g, 'p0', ['sip'], { target: 'p2' }), 'nobody to ask without cards');
  put(g, 'p0', ['sip'], { target: 'p1' });
  assert.equal(g.phase, 'sip');
  assert.ok(submit(g, 'p0', { action: 'give', card: g.hands.p1[0].id }));
  assert.equal(submit(g, 'p1', { action: 'give', card: g.hands.p1[0].id }), undefined);
  assert.deepEqual([types(g, 'p0'), types(g, 'p1')], [['toast'], ['cap']]);
  assert.equal(view(g, 'p2').got, undefined);

  g = table({ p0: ['grape', 'grape'], p1: ['cap'] }, ['grape']);
  put(g, 'p0', ['grape', 'grape'], { target: 'p1', slot: 0 });
  assert.deepEqual(types(g, 'p0'), ['cap']);

  for (const want of ['tap', 'light']) {
    g = table({ p0: ['toast', 'toast', 'toast'], p1: ['tap', 'dig'] }, ['grape']);
    assert.ok(put(g, 'p0', ['toast', 'toast', 'toast'], { target: 'p1', want: 'shaken' }));
    put(g, 'p0', ['toast', 'toast', 'toast'], { target: 'p1', want });
    assert.deepEqual(types(g, 'p0'), want === 'tap' ? ['tap'] : []);
    assert.equal(g.event.found, want === 'tap');
  }

  g = table({ p0: ['toast', 'swamp', 'grape', 'pickle', 'dig'], p1: ['tap'] }, ['grape']);
  assert.ok(put(g, 'p0', types(g, 'p0'), { want: 'tap' }), 'only from the empties');
  g.discard.push(card('tap'));
  put(g, 'p0', types(g, 'p0'), { want: 'tap' });
  assert.deepEqual(types(g, 'p0'), ['tap']);
});

test('random complete games keep every card, leak no hands and end with one winner', () => {
  for (let n = 2; n <= 10; n++) for (let game = 0; game < 25; game++) {
    const g = match(n, game % 11, game % 8);
    const size = () => g.deck.length + g.discard.length + Object.values(g.hands).flat().length + (g.shaken ? 1 : 0) + Object.keys(g.lost).length
      + Object.values(g.deadHands).flat().length + Object.values(g.sheltered || {}).flat().length
      + Object.keys(g.shield).length + Number(g.prize);
    const total = size();
    for (let step = 0; g.phase !== 'end'; step++) {
      assert.ok(step < 3000);
      const id = g.ids[randomInt(0, n)];
      if (g.open && randomInt(0, 3)) submit(g, id, { action: 'cap' });
      else if (g.phase === 'sip') submit(g, g.pending.target, { action: 'give', card: g.hands[g.pending.target][0].id, slot: 0 });
      else if (g.phase === 'tap') submit(g, g.hider, { action: 'hide', depth: randomInt(0, g.deck.length + 1) });
      else if (g.phase === 'turn' && g.hands[g.active].length && randomInt(0, 2)) {
        const hand = g.hands[g.active], k = [1, 1, 2, 3, 5][randomInt(0, 5)];
        const same = hand.filter(c => c.type === hand[0].type).slice(0, k);
        submit(g, g.active, { action: 'play', cards: (k === 1 ? [hand[randomInt(0, hand.length)]] : same).map(c => c.id), target: id, slot: 0, want: order[randomInt(0, 12)] });
      } else advance(g);
      assert.equal(size(), total);
      const tv = view(g, null);
      assert.ok(!('hand' in tv || 'peek' in tv || 'got' in tv || 'deck' in tv || 'hands' in tv || tv.open?.other));
    }
    assert.equal(g.winners.length, 1);
    assert.equal(g.out.length, n - 1);
  }
});

test('decks and expansions scale with seats and match the supplied inventories at reference sizes', () => {
  const total = counts => Object.values(counts).reduce((sum, n) => sum + n, 0);
  decks.forEach(({ counts, size }, index) => {
    const reference = composition(index, size);
    // The Party Pack needs more safe cards than its printed inventory at ten seats.
    if (size === 10) {
      for (const [type, n] of Object.entries(counts)) assert.ok(reference[type] >= n);
    } else assert.deepEqual(Object.fromEntries(Object.entries(reference).filter(([, n]) => n)), counts);
    for (let n = 3; n <= 10; n++) {
      assert.ok(total(composition(index, n)) > total(composition(index, n - 1)));
    }
  });
  expansions.forEach(({ counts }, i) => {
    const extra = n => total(composition(0, n, 1 << i)) - total(composition(0, n));
    assert.ok(extra(2) < extra(5) && extra(5) < extra(10));
    const withPack = composition(0, 5, 1 << i);
    const base = composition(0, 5);
    for (const type of order) assert.equal(withPack[type] - base[type], counts[type] || 0);
  });
});

test('the host preview matches the deal at every player count', () => {
  decks.forEach((_, index) => {
    for (let n = 2; n <= 10; n++) {
      for (let packs = 0; packs < 8; packs++) {
        const g = match(n, index, packs);
        if (n === 7) assert.ok(g.deck.length >= 38);
        const expected = composition(index, n, packs);
        if (g.prize) { expected.god--; expected.devil--; }
        assert.ok(Object.values(g.hands).every(h => h.length === 8 && !h.some(c => ['shaken','implode'].includes(c.type))));
        for (const c of [...g.deck, ...Object.values(g.hands).flat()]) expected[c.type]--;
        assert.ok(Object.values(expected).every(value => value === 0));
      }
    }
  });
});

test('extra actions respect private views, turn counts and Nope', () => {
  const g = table({ p0: ['vision', 'swap', 'targeted'], p1: ['cap'], p2: ['superSkip', 'bomb'] },
    ['sip', 'shaken', 'dig', 'cap', 'pass', 'shaken']);
  put(g, 'p0', ['vision']);
  advance(g);
  assert.equal(view(g, 'p0').peek.length, 5);
  assert.equal(view(g, 'p1').peek, undefined);
  put(g, 'p0', ['swap']);
  assert.equal(g.deck[0].type, 'shaken');
  assert.equal(g.peek, null);
  submit(g, 'p1', { action: 'cap' });
  assert.equal(g.deck[0].type, 'sip');
  put(g, 'p0', ['targeted'], { target: 'p2' });
  assert.equal(g.active, 'p2');
  assert.equal(g.turns, 2);
  put(g, 'p2', ['superSkip']);
  assert.equal(g.active, 'p0');
  submit(g, 'p0', { action: 'draw' });
  submit(g, 'p1', { action: 'draw' });
  advance(g); // show the kitten, then the elimination
  advance(g);
  put(g, 'p2', ['bomb']);
  assert.equal(g.deck[0].type, 'shaken');
  assert.equal(g.active, 'p0');
});

test('private draw receipt survives the next move and odds count only Exploding Kittens', () => {
  const g = table({ p0: ['tap'], p1: ['dig'] }, ['grape', 'implode', 'shaken', 'dig']);
  assert.deepEqual([view(g, null).shaken, view(g, null).risk], [1, 25]);
  submit(g, 'p0', { action: 'draw' });
  assert.equal(view(g, null).risk, 33.3);
  put(g, 'p1', ['dig']);
  assert.equal(view(g, 'p0').receipt.type, 'grape');
  assert.equal(view(g, 'p1').receipt, undefined);
  assert.equal(view(g, null).receipt, undefined);
});

test('pick a slot without sending the other hand, rank or card IDs', () => {
  const g = table({ p0: ['toast', 'toast'], p1: ['cap', 'tap', 'light'] }, ['shaken']);
  const [a,b,c] = g.hands.p1;
  g.fanRank[a.id] = 2;
  g.fanRank[b.id] = 0;
  g.fanRank[c.id] = 1;
  for (const me of ['p0', null]) {
    const v = view(g, me);
    assert.equal(v.fanRank, undefined);
    assert.ok(!JSON.stringify(v).includes('light'));
  }
  for (const slot of [undefined, -1, 3, 0.2, '1']) {
    assert.ok(put(g, 'p0', ['toast', 'toast'], { target: 'p1', slot }));
    assert.equal(g.hands.p0.length, 2);
  }
  put(g, 'p0', ['toast', 'toast'], { target: 'p1', slot: 1 });
  assert.deepEqual(types(g, 'p0'), ['light']);
  assert.equal(view(g, null).got, undefined);
  submit(g, 'p1', { action: 'cap' });
  assert.deepEqual(types(g, 'p1'), ['tap', 'light']);
});

test('Imploding Kitten flips, returns at the chosen position and ignores Defuse on redraw', () => {
  const g = table({ p0: ['tap'], p1: ['tap'] }, ['implode', 'shaken', 'dig']);
  submit(g, 'p0', { action: 'draw' });
  assert.equal(g.phase, 'tap');
  assert.equal(view(g, 'p0').hazard, 'implode');
  submit(g, 'p0', { action: 'hide', depth: 0 });
  assert.deepEqual([view(g, null).face, view(g, null).risk], [0, 0]);
  submit(g, 'p1', { action: 'draw' });
  assert.equal(g.phase, 'danger');
  assert.ok(submit(g, 'p1', { action: 'defuse' }));
  advance(g);
  assert.deepEqual(g.out, ['p1']);
});

test('Bury uses private placement without exposing the buried card', () => {
  const g = table({ p0: ['bury'], p1: ['tap'] }, ['grape','dig','shaken']);
  put(g, 'p0', ['bury']);
  advance(g);
  submit(g, 'p0', {action:'resolve', choice:'keep'});
  assert.equal(view(g,'p0').hazard, 'grape');
  assert.ok(!JSON.stringify(view(g,null)).includes('grape'));
  submit(g, 'p0', {action:'hide', depth:2});
  assert.equal(g.deck.at(-1).type, 'grape');
});

test('attacks pass 2, 4 and 6 turns and only stack the unpaid balance', () => {
  const g = table({ p0: ['dare','dare'], p1: ['dare'], p2: ['targeted'] }, Array(12).fill('toast'));
  for (const [player, kind, target, turns] of [
    ['p0', 'dare', 'p1', 2], ['p1', 'dare', 'p2', 4], ['p2', 'targeted', 'p0', 6]
  ]) {
    put(g, player, [kind], { target });
    assert.deepEqual([g.active, g.turns, g.event.addedTo], [target, turns, turns - 2]);
    assert.equal(view(g, null).attacked, true);
  }
  submit(g, 'p0', {action:'draw'});
  assert.equal(g.turns, 5);
  put(g, 'p0', ['dare']);
  assert.equal(g.turns, 7);
  for (let i = 0; i < 7; i++) submit(g, 'p1', {action:'draw'});
  assert.equal(g.active, 'p2');
  assert.equal(view(g, null).attacked, false);
});

// Exercise every standalone action through the real play path, including
// moves that publish a second, different event after the Nope window.
test('each action produces the matching public cue and only the intended private information', () => {
  const actions = {
    dare: 'dared', targeted: 'dared', pass: 'passed', superSkip: 'passed', dig: 'dug', now: 'dug',
    light: 'peeked', vision: 'peeked', sip: 'asked', bottom: 'draw', clone: 'swap',
    swap: 'swap', bomb: 'bomb', reverse: 'reverse', personal: 'personal', blind: 'blind', steal: 'steal',
    alter: 'alter', alter5: 'alter5', alterNow: 'alterNow', share: 'share', reveal: 'reveal',
    bury: 'bury', deeper: 'deeper', heck: 'heck', pot: 'pot', collect: 'collect', tower: 'tower',
    mark: 'mark', bark: 'bark', arm: 'arm', deadAttack: 'deadAttack', feed: 'feed', grave: 'grave',
  };
  assert.deepEqual(order.filter(t => play([t], 'swap')).sort(), Object.keys(actions).sort());
  for (const [type, cue] of Object.entries(actions)) {
    const pile = ['grape','swamp','toast','shaken','pass','dig'];
    const g = table({p0:[type,'tap'],p1:['tap'],p2:['tap'],p3:[]},pile);
    g.out = ['p3'];
    g.deadHands.p3 = [card('toast')];
    if (type === 'arm') g.prize = true;
    if (type === 'clone') g.discard.push(card('swap'));
    assert.equal(put(g,'p0',[type],{target:'p1'}), undefined, type);
    if (g.phase === 'react') {
      assert.equal(view(g,'p0').peek, undefined, type);
      advance(g);
    }
    const publicView = view(g,null);
    const e = publicView.event;
    assert.equal(e.kind === 'play' ? e.move : e.kind, cue, type);
    for (const key of ['hand','receipt','got','peek','clue','shared']) assert.ok(!(key in publicView), type);
    switch (type) {
      case 'swap': case 'clone':
        assert.deepEqual(g.deck.map(c=>c.type), ['dig',...pile.slice(1,-1),'grape']); break;
      case 'now': case 'dig':
        assert.deepEqual(g.deck.map(c=>c.type).sort(),pile.slice().sort()); break;
      case 'pass': case 'superSkip': assert.equal(g.active,'p1'); break;
      case 'dare': case 'targeted': assert.deepEqual([g.active,g.turns],['p1',2]); break;
      case 'deadAttack': assert.deepEqual([g.active,g.turns],['p1',3]); break;
      case 'personal': assert.deepEqual([g.active,g.turns],['p0',3]); break;
      case 'reverse': assert.deepEqual([g.active,g.direction],['p2',-1]); break;
      case 'light': case 'vision': assert.equal(view(g,'p0').peek.length,type === 'light' ? 3 : 5); break;
      case 'sip': assert.equal(publicView.asked,'p1'); break;
      case 'reveal': assert.deepEqual(publicView.reveal,pile.slice(0,3)); break;
      case 'alter': case 'alter5': case 'alterNow': case 'share': {
        const n = type === 'alter5' ? 5 : 3;
        assert.equal(g.phase,'arrange');
        const order = Array.from({length:n},(_,i)=>n-1-i);
        assert.equal(submit(g,'p0',{action:'resolve',order}), undefined);
        assert.equal(g.event.kind,'sorted');
        assert.deepEqual(g.deck.slice(0,n).map(c=>c.type),pile.slice(0,n).reverse());
        assert.equal(Boolean(view(g,'p1').shared),type === 'share');
        assert.equal(view(g,'p2').shared,undefined);
        break;
      }
      case 'bottom':
        assert.equal(e.bottom,true);
        assert.equal(view(g,'p0').got,'dig');
        assert.equal(view(g,'p1').got,undefined); break;
      case 'heck': case 'deeper': case 'bury':
        assert.equal(g.phase,'inspect');
        assert.deepEqual(view(g,'p0').peek,[type === 'heck' ? 'dig' : 'grape']);
        assert.equal(submit(g,'p0',{action:'resolve',choice:type === 'bury' ? 'keep' : 'other'}),undefined);
        if (type === 'deeper') assert.equal(view(g,'p0').got,'swamp');
        if (type === 'heck') assert.deepEqual([g.event.kind,g.deck[0].type],['raised','dig']);
        if (type === 'bury') assert.equal(view(g,'p0').hazard,'grape');
        break;
      case 'bomb': assert.equal(g.deck[0].type,'shaken'); break;
      case 'pot': case 'collect': assert.deepEqual(e.from,['p0','p1','p2']); break;
      case 'feed': assert.deepEqual([e.from,e.target,g.deadHands.p3.length],[['p1','p2'],'p3',3]); break;
      case 'grave': assert.deepEqual([e.from,g.deadHands.p3.length],[['p3'],0]); break;
      case 'mark': assert.deepEqual(publicView.marked,[{id:'p1',type:'tap'}]); break;
      case 'blind': assert.deepEqual(view(g,'p1').hand,[]); break;
      case 'steal':
        submit(g,'p0',{action:'draw'});
        submit(g,'p1',{action:'draw'});
        assert.equal(view(g,'p0').got,'swamp'); break;
      case 'tower':
        assert.equal(e.shielded,true);
        submit(g,'p0',{action:'draw'});
        g.hands.p1.push(card('sip'));
        put(g,'p1',['sip'],{target:'p0'});
        assert.equal(g.event.kind,'blocked'); break;
      case 'bark': assert.equal(g.barker,'p0'); break;
      case 'arm':
        assert.ok(types(g,e.winner).includes('god'));
        assert.equal(types(g,e.victim).length,0); break;
    }
  }
});

test('every cat design uses the same pair and wild-card transfers', () => {
  const { cards } = require('../exploding-kittens/cards');
  const cats = order.filter(t=>cards[t].flavor);
  assert.equal(cats.length,14);
  for (const type of cats) {
    assert.equal(play([type]),null);
    assert.equal(play([type,type,'feral']).kind,'three');
    for (const partner of [type,'feral']) {
      const g = table({p0:[type,partner],p1:['pass']},['shaken']);
      assert.equal(put(g,'p0',[type,partner],{target:'p1',slot:0}),undefined);
      assert.equal(g.event.kind,'given');
      assert.equal(view(g,'p0').got,'pass');
      assert.equal(view(g,null).got,undefined);
    }
  }
});

test('passive cards trigger only at their relevant event, including bottom hazards', () => {
  for (const type of ['god','tap','zombie']) {
    const g = table({p0:['bottom',type],p1:['clair'],p2:[]},['dig','shaken']);
    g.out = ['p2']; g.deadHands.p2 = [card('toast')];
    put(g,'p0',['bottom']);
    advance(g);
    assert.equal(g.event.bottom,true);
    assert.equal(view(g,'p0').rescue,type);
    submit(g,'p0',{action:'defuse'});
    assert.equal(g.event.revived,type === 'zombie' ? 'p2' : undefined);
    submit(g,'p0',{action:'hide',depth:1});
    assert.equal(view(g,'p1').clue,type === 'zombie' ? 1 : undefined);
    assert.equal(view(g,null).clue,undefined);
  }
  const sheltered = table({p0:['streak'],p1:[]},['shaken','shaken']);
  submit(sheltered,'p0',{action:'draw'});
  assert.equal(view(sheltered,'p0').receipt.sheltered,true);
  assert.equal(view(sheltered,null).event.kind,'draw');
  for (const type of ['arm','bark']) {
    const g = table({p0:[type],p1:type === 'bark' ? ['bark'] : []},['shaken']);
    g.prize = type === 'arm';
    put(g,'p0',[type],{target:'p1'});
    advance(g);
    assert.equal(g.phase,'burst');
    assert.equal(g.event.move,type === 'arm' ? 'devil' : 'bark');
  }
});

test('a cursed hand stays hidden during reactions and gives a face-down slot for Favor', () => {
  const g = table({p0:['blind','light','sip'],p1:['tap','dig']},['toast','shaken']);
  put(g,'p0',['blind'],{target:'p1'});
  put(g,'p0',['light']);
  assert.deepEqual(view(g,'p1').hand,[]);
  advance(g);
  put(g,'p0',['sip'],{target:'p1'});
  assert.deepEqual(view(g,'p1').hand,[]);
  const first = g.hands.p1[0];
  assert.ok(submit(g,'p1',{action:'give',card:first.id}));
  assert.ok(submit(g,'p1',{action:'give',slot:2}));
  assert.equal(submit(g,'p1',{action:'give',slot:0}),undefined);
  assert.equal(view(g,'p0').got,first.type);
  assert.deepEqual(view(g,'p1').hand,[]);
  submit(g,'p0',{action:'draw'});
  submit(g,'p1',{action:'draw'});
  assert.equal(view(g,'p1').blind,false);
});
