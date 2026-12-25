'use strict';

const { randomInt } = require('node:crypto');
const { turn } = require('../party/turn');
const { cards, order, play, decks, composition } = require('./cards');

// Cards take effect at once and can be cancelled until the next move. Only a
// look at the deck waits, because nobody can unsee it. This is how long.
const PAUSE = 4;

// Everything a card can change. Cancelling swaps the table for the way it was
// before the card, and cancelling that swaps it back.
const table = ['hands', 'deck', 'discard', 'active', 'turns', 'dared', 'phase', 'pending', 'peek', 'gift'];
const copy = g => structuredClone(Object.fromEntries(table.map(key => [key, g[key]])));

function mix(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const alive = g => g.ids.filter(id => !g.out.includes(id));
const has = (g, id, type) => g.hands[id].find(c => c.type === type);
// Public news: the TV and every phone tell the story from this.
const news = (g, event) => { g.event = { ...event, n: (g.event?.n || 0) + 1 }; };

function take(g, id, at) {
  return g.hands[id].splice(at, 1)[0];
}
function toss(g, id, card) {
  g.discard.push(take(g, id, g.hands[id].indexOf(card)));
}

function start(g) {
  const counts = composition(g.settings?.deck, g.ids.length);
  let serial = 0;
  const make = (type, n) => Array.from({ length: n }, () => ({ id: ++serial, type }));
  const pool = mix(order.filter(type => type !== 'tap' && type !== 'shaken').flatMap(type => make(type, counts[type])));
  g.hands = Object.fromEntries(g.ids.map(id => [id, [...make('tap', 1), ...pool.splice(0, 7)]]));
  // Leftover Defuse cards go in the deck, at most two in a small game. There is
  // always one Exploding Kitten fewer than there are players.
  g.deck = mix([...pool, ...make('tap', counts.tap - g.ids.length), ...make('shaken', counts.shaken)]);
  g.discard = [];
  g.out = [];
  g.pending = g.peek = g.gift = g.event = g.open = null;
  begin(g, g.ids[0], 1, false);
}

function begin(g, id, turns, dared) {
  g.active = id;
  g.turns = turns;
  g.dared = dared;
  g.peek = null;
  turn(g, 'turn');
}
function following(g) {
  let i = g.ids.indexOf(g.active);
  do { i = (i + 1) % g.ids.length; } while (g.out.includes(g.ids[i]));
  return g.ids[i];
}
// One turn done. A dared player may have more to take.
function endTurn(g) {
  if (g.turns > 1) begin(g, g.active, g.turns - 1, g.dared);
  else begin(g, following(g), 1, false);
}

function draw(g) {
  const id = g.active;
  const card = g.deck.shift();
  g.peek = g.open = null;
  if (card.type !== 'shaken') {
    g.hands[id].push(card);
    g.drew = { id, card };
    news(g, { kind: 'draw', id });
    return endTurn(g);
  }
  const tap = has(g, id, 'tap');
  if (tap) {
    toss(g, id, tap);
    g.shaken = card;
    news(g, { kind: 'tap', id });
    return turn(g, 'tap');
  }
  g.out.push(id);
  g.discard.push(...g.hands[id].splice(0));
  news(g, { kind: 'burst', id });
  turn(g, 'burst', 7);
}

function hide(g, depth) {
  g.deck.splice(depth, 0, g.shaken);
  g.shaken = null;
  news(g, { kind: 'hidden', id: g.active });
  endTurn(g);
}

function submit(g, id, data) {
  const { action } = data;
  if (g.out.includes(id)) return 'You’re out. Enjoy the show!';
  if (action === 'cap') {
    if (!g.open) return 'There’s nothing to cancel.';
    if ((g.open.caps.at(-1) || g.open.id) === id) return 'You can’t cancel your own card.';
    const cap = has(g, id, 'cap');
    if (!cap) return 'You don’t have a ' + cards.cap.name + '.';
    return cancel(g, id, cap);
  }
  if (g.phase === 'sip') {
    if (id !== g.pending.target) return 'Wait for them to choose a card.';
    const at = g.hands[id].findIndex(c => c.id === data.card);
    if (action !== 'give' || at < 0) return 'Choose a card to give.';
    g.open = null;
    return give(g, at);
  }
  if (id !== g.active) return 'Wait for your turn.';
  if (g.phase === 'tap') {
    if (action !== 'hide' || !Number.isInteger(data.depth) || data.depth < 0 || data.depth > g.deck.length) return 'Choose where to hide the kitten.';
    return hide(g, data.depth);
  }
  if (g.phase !== 'turn') return 'Wait a moment.';
  if (action === 'draw') return draw(g);
  if (action !== 'play' || !Array.isArray(data.cards) || data.cards.length > 5) return 'Play a card or draw a card.';
  const chosen = [...new Set(data.cards)].map(n => g.hands[id].find(c => c.id === n));
  if (chosen.length !== data.cards.length || chosen.includes(undefined)) return 'Those cards aren’t in your hand.';
  const move = play(chosen.map(c => c.type));
  if (!move) return 'Those cards don’t do anything together.';
  if (move.target && (data.target === id || !alive(g).includes(data.target) || (move.kind !== 'targeted' && !g.hands[data.target].length))) return 'Choose a player with cards.';
  if (move.want === 'hand' && !(data.want in cards && data.want !== 'shaken')) return 'Name a card to ask for.';
  if (move.want === 'discard' && !g.discard.some(c => c.type === data.want)) return 'Choose a card from the discard pile.';
  for (const card of chosen) toss(g, id, card);
  g.pending = null;
  g.open = { id, kind: move.kind, types: chosen.map(c => c.type), caps: [],
    target: move.target ? data.target : null, want: move.want ? data.want : null };
  if (move.kind === 'light' || move.kind === 'vision') {
    news(g, { kind: 'play', id, move: move.kind });
    return turn(g, 'react', PAUSE);
  }
  g.open.other = copy(g);
  apply(g);
}

function cancel(g, id, cap) {
  const { open } = g;
  const on = open.caps.at(-1) || open.id;
  if (open.other) {
    const now = copy(g);
    // The spent card leaves both versions of the table, whoever holds it there.
    for (const side of [now, open.other]) {
      for (const hand of Object.values(side.hands)) {
        const at = hand.findIndex(c => c.id === cap.id);
        if (at >= 0) hand.splice(at, 1);
      }
      side.discard.push(cap);
    }
    Object.assign(g, open.other);
    open.other = now;
  } else toss(g, id, cap);
  open.caps.push(id);
  news(g, { kind: 'cap', id, on, move: open.kind, by: open.id, off: open.caps.length % 2 === 1 });
  turn(g, g.phase, g.phase === 'react' ? PAUSE : 0);
}

function give(g, at) {
  const { id, target } = g.pending;
  g.gift = { from: target, to: id, card: take(g, target, at) };
  g.hands[id].push(g.gift.card);
  g.pending = null;
  news(g, { kind: 'given', id, target });
  turn(g, 'turn');
}

function apply(g) {
  const { id, kind, target, want } = g.open;
  if (kind === 'sip') {
    g.pending = { id, target };
    news(g, { kind: 'asked', id, target });
    return turn(g, 'sip');
  }
  if (kind === 'pair') {
    g.pending = { id, target };
    return give(g, randomInt(0, g.hands[target].length));
  }
  if (kind === 'pass') { endTurn(g); return news(g, { kind: 'passed', id }); }
  if (kind === 'superSkip') {
    begin(g, following(g), 1, false);
    return news(g, { kind: 'passed', id });
  }
  if (kind === 'swap') {
    const last = g.deck.length - 1;
    [g.deck[0], g.deck[last]] = [g.deck[last], g.deck[0]];
    g.peek = null;
    news(g, { kind: 'play', id, move: kind });
    return turn(g, 'turn');
  }
  if (kind === 'bomb') {
    const safe = mix(g.deck.filter(card => card.type !== 'shaken'));
    g.deck = [...g.deck.filter(card => card.type === 'shaken'), ...safe];
    news(g, { kind: 'play', id, move: kind });
    return endTurn(g);
  }
  if (kind === 'dare' || kind === 'targeted') {
    const next = kind === 'targeted' ? target : following(g);
    const turns = (g.dared ? g.turns : 0) + 2;
    news(g, { kind: 'dared', id, target: next, turns });
    return begin(g, next, turns, true);
  }
  if (kind === 'dig') {
    mix(g.deck);
    g.peek = null;
    news(g, { kind: 'dug', id });
  } else {
    const from = kind === 'three' ? g.hands[target] : g.discard;
    const at = from.findLastIndex(c => c.type === want);
    if (at >= 0) g.hands[id].push(...from.splice(at, 1));
    news(g, { kind, id, target, want, found: at >= 0 });
  }
  turn(g, 'turn');
}

function look(g) {
  const { id, caps } = g.open;
  const cancelled = caps.length % 2;
  if (!cancelled) g.peek = g.deck.slice(0, g.open.kind === 'vision' ? 5 : 3).map(c => c.type);
  g.open = null;
  news(g, { kind: cancelled ? 'unseen' : 'peeked', id, count: g.peek?.length });
  turn(g, 'turn');
}

// Runs when a countdown ends. In the other phases it is the host moving the
// game along for someone who has left.
function advance(g) {
  if (g.phase === 'react') return look(g);
  if (g.phase === 'turn') return draw(g);
  if (g.phase === 'tap') return hide(g, randomInt(0, g.deck.length + 1));
  if (g.phase === 'sip') { g.open = null; return give(g, randomInt(0, g.hands[g.pending.target].length)); }
  if (g.phase !== 'burst') return;
  if (alive(g).length > 1) return begin(g, following(g), 1, false);
  g.winners = alive(g);
  turn(g, 'end');
}

function view(g, me) {
  const { ids, out, active, turns, event, open } = g;
  const visible = { ids, out, active, turns, event,
    held: Object.fromEntries(ids.map(id => [id, g.hands[id].length])),
    left: g.deck.length, shaken: alive(g).length - 1,
    empties: g.discard.map(c => c.type),
    asked: g.pending?.target,
    open: open && { id: open.id, kind: open.kind, last: open.caps.at(-1) || open.id } };
  if (!me) return visible;
  visible.hand = g.hands[me];
  if (me === active && g.phase === 'turn') visible.peek = g.peek;
  // The card behind the news, for the people who handled it.
  if (event?.kind === 'draw' && event.id === me) visible.got = g.drew.card.type;
  if (event?.kind === 'given' && [event.id, event.target].includes(me)) visible.got = g.gift.card.type;
  return visible;
}

const settings = { deck: { label: 'Deck', min: 0, max: decks.length - 1, value: 0 } };
module.exports = { settings, min: 2, max: 10, start, submit, advance, view };
