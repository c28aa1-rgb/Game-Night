'use strict';
const { turn, shuffle, finish, text } = require('../party/turn');

function start(g) {
  g.deck = shuffle(Array.from({ length: 96 }, (_, i) => i));
  g.hands = {};
  g.scores = {};
  for (const id of g.ids) {
    g.hands[id] = g.deck.splice(0, 4);
    g.scores[id] = 0;
  }
  next(g);
}

function next(g) {
  g.teller = g.ids[g.round - 1];
  g.clue = '';
  g.choices = {};
  g.votes = {};
  g.gallery = [];
  g.points = {};
  turn(g, 'clue');
}

function settle(g) {
  const real = g.choices[g.teller];
  const hits = Object.values(g.votes).filter(v => v.guess === real).length;
  for (const id of g.ids) {
    const fooled = Object.values(g.votes).filter(v => v.guess === g.choices[id]).length;
    const vote = g.votes[id];
    g.points[id] = id === g.teller
      ? (hits > 0 && hits < Object.keys(g.votes).length ? 3 : 0)
      : (vote?.guess === real ? 2 : 0) + (vote?.mirage === g.mirage ? 1 : 0) + fooled;
    g.scores[id] += g.points[id];
  }
  turn(g, 'reveal');
}

function advance(g) {
  if (g.phase === 'clue' || g.phase === 'reveal') {
    if (g.round === g.ids.length) return finish(g);
    for (const [id, card] of Object.entries(g.choices)) {
      g.hands[id][g.hands[id].indexOf(card)] = g.deck.pop();
    }
    g.round++;
    next(g);
  } else if (g.phase === 'decoy') {
    for (const id of g.ids) g.choices[id] ??= g.hands[id][0];
    g.mirage = g.deck.pop();
    g.gallery = shuffle([...Object.values(g.choices), g.mirage]);
    turn(g, 'guess');
  } else if (g.phase === 'guess') settle(g);
}

function submit(g, id, { card, clue, guess, mirage }) {
  if (g.phase === 'clue' || g.phase === 'decoy') {
    if (id in g.choices || (g.phase === 'clue') !== (id === g.teller) || !g.hands[id].includes(card)) return 'Pick a card from your hand on your turn.';
    if (id === g.teller) {
      if (!text(clue, 54)) return 'Give your painting a clue.';
      g.clue = text(clue, 54);
    }
    g.choices[id] = card;
    if (g.phase === 'clue') turn(g, 'decoy');
    else if (Object.keys(g.choices).length === g.ids.length) advance(g);
  } else if (g.phase === 'guess' && id !== g.teller && !(id in g.votes)) {
    if (guess === mirage || [guess, mirage].some(c => !g.gallery.includes(c) || c === g.choices[id])) return 'Pick two different paintings by other players or the gallery.';
    g.votes[id] = { guess, mirage };
    if (Object.keys(g.votes).length === g.ids.length - 1) settle(g);
  } else return 'Wait for the next turn.';
}

function view(g, me) {
  const reveal = g.phase === 'reveal';
  const selecting = ['clue', 'decoy'].includes(g.phase);
  return {
    clue: g.clue, teller: g.teller, gallery: g.gallery,
    hand: me && selecting ? g.hands[me] : undefined, own: g.choices[me], vote: g.votes[me],
    ready: Object.keys(selecting ? g.choices : g.votes),
    ...(reveal && { choices: g.choices, points: g.points, votes: g.votes, mirage: g.mirage }),
  };
}
module.exports = { min: 3, max: 8, start, submit, view, advance };
