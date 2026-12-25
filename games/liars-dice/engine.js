'use strict';

const { randomInt } = require('node:crypto');
const { turn, finish } = require('../party/turn');
const { minimum, matches, faces } = require('./rules');

function roll(g) {
  g.hands = Object.fromEntries(g.ids.map(id =>
    [id, Array.from({ length: g.scores[id] }, () => randomInt(1, 7))]));
  g.total = Object.values(g.scores).reduce((a, b) => a + b);
  g.bid = g.result = null;
  turn(g, 'bid');
}

// The host picks how many dice everyone starts with.
const settings = { dice: { label: 'Starting dice', min: 1, max: 10, value: 5 } };

function start(g) {
  const dice = g.settings?.dice || settings.dice.value;
  g.scores = Object.fromEntries(g.ids.map(id => [id, dice]));
  g.active = g.ids[0];
  roll(g);
}

function next(g, id) {
  let i = g.ids.indexOf(id);
  do { i = (i + 1) % g.ids.length; } while (!g.scores[g.ids[i]]);
  return g.ids[i];
}

function submit(g, id, { action, face, qty }) {
  if (g.phase !== 'bid') return 'Wait for the next round.';
  // Anyone still holding dice can call Liar on the standing bid, except
  // whoever made it. Bids still go round the table in turn.
  if (action === 'liar') {
    if (!g.bid) return 'Make a bid first.';
    if (!g.scores[id]) return 'You’re out of dice.';
    if (id === g.bid.id) return 'You can’t call Liar on your own bid.';
    return challenge(g, id);
  }
  if (id !== g.active) return 'Wait for your turn.';
  if (action === 'bid') {
    if (!faces.includes(face) || !Number.isInteger(qty) ||
        qty < minimum(g.bid, face) || qty > g.total) return 'Choose a higher bid.';
    g.bid = { id, face, qty };
    g.active = next(g, id);
    turn(g, 'bid');
    return;
  }
  return 'Make a bid or call Liar.';
}

function challenge(g, id) {
  const actual = Object.values(g.hands).flat().filter(d => matches(d, g.bid.face)).length;
  const right = actual < g.bid.qty;
  const loser = right ? g.bid.id : id;
  g.scores[loser]--;
  g.result = { caller: id, loser, actual, right };
  // A caller who catches a liar always starts the next round. Otherwise the
  // loser does, or the next player along if that cost them their last die.
  // Whoever was proved right starts the next round: the caller who caught a
  // liar, or the bidder who was wrongly called out.
  g.active = right ? id : g.bid.id;
  turn(g, 'reveal', 10);
}

// After every reveal the table is reseated in a random order. Whoever was
// proved right still starts, so the order is turned to begin with them.
function reseat(g) {
  const ids = [...g.ids];
  for (let i = ids.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const at = ids.indexOf(g.active);
  g.ids = at > 0 ? [...ids.slice(at), ...ids.slice(0, at)] : ids;
}

function advance(g) {
  if (g.phase !== 'reveal') return;
  if (Object.values(g.scores).filter(Boolean).length === 1) return finish(g);
  g.round++;
  reseat(g);
  roll(g);
}

function view(g, me) {
  const { ids, active, total, bid, result } = g;
  const visible = { ids, active, total, bid, result };
  if (g.phase === 'reveal') visible.hands = g.hands;
  else if (me && g.phase === 'bid') visible.hand = g.hands[me];
  return visible;
}

module.exports = { min: 2, max: 10, settings, start, submit, advance, view };
