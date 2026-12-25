'use strict';

const { randomInt } = require('node:crypto');
const { turn } = require('../party/turn');
const { cards, order, play } = require('./cards');

// Everyone gets this long to play a Cap It before a card takes effect.
const WINDOW = 5;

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
  const sets = g.ids.length > 5 ? 2 : 1;
  let serial = 0;
  const make = (type, n) => Array.from({ length: n }, () => ({ id: ++serial, type }));
  const pool = mix(order.filter(type => type !== 'tap').flatMap(type => make(type, cards[type].count * sets)));
  g.hands = Object.fromEntries(g.ids.map(id => [id, [...make('tap', 1), ...pool.splice(0, 7)]]));
  // Leftover Tap Taps go in the cooler, at most two in a small game. There is
  // always one shaken can fewer than there are players.
  const spare = cards.tap.count * sets - g.ids.length;
  g.deck = mix([...pool, ...make('tap', g.ids.length <= 3 ? Math.min(2, spare) : spare), ...make('shaken', g.ids.length - 1)]);
  g.discard = [];
  g.out = [];
  g.pending = g.peek = g.event = null;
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
  g.peek = null;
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
    if (g.phase !== 'react') return 'There’s nothing to cancel.';
    const last = g.pending.caps.at(-1) || g.pending.id;
    if (last === id) return 'You can’t cancel your own card.';
    const cap = has(g, id, 'cap');
    if (!cap) return 'You don’t have a Cap It.';
    toss(g, id, cap);
    g.pending.caps.push(id);
    news(g, { kind: 'cap', id, on: last });
    return turn(g, 'react', WINDOW);
  }
  if (g.phase === 'sip') {
    if (id !== g.pending.target) return 'Wait for them to choose a card.';
    const at = g.hands[id].findIndex(c => c.id === data.card);
    if (action !== 'give' || at < 0) return 'Choose a card to give.';
    return give(g, at);
  }
  if (id !== g.active) return 'Wait for your turn.';
  if (g.phase === 'tap') {
    if (action !== 'hide' || !Number.isInteger(data.depth) || data.depth < 0 || data.depth > g.deck.length) return 'Choose where to hide the can.';
    return hide(g, data.depth);
  }
  if (g.phase !== 'turn') return 'Wait a moment.';
  if (action === 'draw') return draw(g);
  if (action !== 'play' || !Array.isArray(data.cards) || data.cards.length > 5) return 'Play a card or grab a can.';
  const chosen = [...new Set(data.cards)].map(n => g.hands[id].find(c => c.id === n));
  if (chosen.length !== data.cards.length || chosen.includes(undefined)) return 'Those cards aren’t in your hand.';
  const move = play(chosen.map(c => c.type));
  if (!move) return 'Those cards don’t do anything together.';
  if (move.target && (data.target === id || !alive(g).includes(data.target) || !g.hands[data.target].length)) return 'Choose a player with cards.';
  if (move.want === 'hand' && !(data.want in cards && data.want !== 'shaken')) return 'Name a card to ask for.';
  if (move.want === 'discard' && !g.discard.some(c => c.type === data.want)) return 'Choose a card from the empties.';
  for (const card of chosen) toss(g, id, card);
  g.pending = { id, kind: move.kind, types: chosen.map(c => c.type), caps: [],
    target: move.target ? data.target : null, want: move.want ? data.want : null };
  news(g, { ...g.pending, kind: 'play', move: move.kind, caps: undefined });
  turn(g, 'react', WINDOW);
}

function give(g, at) {
  const { id, target } = g.pending;
  const card = take(g, target, at);
  g.hands[id].push(card);
  g.gift = { from: target, to: id, card };
  g.pending = null;
  news(g, { kind: 'given', id, target });
  turn(g, 'turn');
}

function resolve(g) {
  const { id, kind, target, want, caps } = g.pending;
  if (caps.length % 2) {
    g.pending = null;
    news(g, { kind: 'capped', id, move: kind });
    return turn(g, 'turn');
  }
  // Caps can empty a hand between the ask and the answer.
  if (kind === 'sip' && g.hands[target].length) {
    news(g, { kind: 'choosing', id, target });
    return turn(g, 'sip');
  }
  if (kind === 'pair' && g.hands[target].length) return give(g, randomInt(0, g.hands[target].length));
  g.pending = null;
  if (kind === 'pass') { news(g, { kind: 'passed', id }); return endTurn(g); }
  if (kind === 'dare') {
    const next = following(g);
    const turns = (g.dared ? g.turns : 0) + 2;
    news(g, { kind: 'dared', id, target: next, turns });
    return begin(g, next, turns, true);
  }
  if (kind === 'light') {
    g.peek = g.deck.slice(0, 3).map(c => c.type);
    news(g, { kind: 'peeked', id });
  } else if (kind === 'dig') {
    mix(g.deck);
    g.peek = null;
    news(g, { kind: 'dug', id });
  } else if (kind === 'three' || kind === 'five') {
    const from = kind === 'three' ? g.hands[target] : g.discard;
    const at = from.findLastIndex(c => c.type === want);
    if (at >= 0) g.hands[id].push(...from.splice(at, 1));
    news(g, { kind, id, target, want, found: at >= 0 });
  } else news(g, { kind: 'missed', id, target });
  turn(g, 'turn');
}

// Runs when a countdown ends. In the other phases it is the host moving the
// game along for someone who has left.
function advance(g) {
  if (g.phase === 'react') return resolve(g);
  if (g.phase === 'turn') return draw(g);
  if (g.phase === 'tap') return hide(g, randomInt(0, g.deck.length + 1));
  if (g.phase === 'sip') return give(g, randomInt(0, g.hands[g.pending.target].length));
  if (g.phase !== 'burst') return;
  if (alive(g).length > 1) return begin(g, following(g), 1, false);
  g.winners = alive(g);
  turn(g, 'end');
}

function view(g, me) {
  const { ids, out, active, turns, event } = g;
  const visible = { ids, out, active, turns, event,
    held: Object.fromEntries(ids.map(id => [id, g.hands[id].length])),
    left: g.deck.length, shaken: alive(g).length - 1,
    empties: g.discard.map(c => c.type),
    pending: g.pending };
  if (!me) return visible;
  visible.hand = g.hands[me];
  if (me === active && g.phase === 'turn') visible.peek = g.peek;
  // The card behind the news, for the people who handled it.
  if (event?.kind === 'draw' && event.id === me) visible.got = g.drew.card.type;
  if (event?.kind === 'given' && [event.id, event.target].includes(me)) visible.got = g.gift.card.type;
  return visible;
}

module.exports = { min: 2, max: 10, start, submit, advance, view };
