const test = require('node:test');
const assert = require('node:assert/strict');
const comedy = require('../quiplash/engine');
const prompts = require('../quiplash/prompts.json');

const formats = new Map(Object.entries(prompts).flatMap(([format, cards]) =>
  cards.map(card => [card, format])));

function play(deck, count) {
  const ids = Array.from({ length: count }, (_, i) => 'guest-' + i);
  const g = { ids, round: 1, turn: 0 };
  comedy.start(g, deck);
  comedy.advance(g);
  const questions = g.sets.map(set => set.prompt);
  assert.equal(new Set(questions).size, count, 'duplicate in the same game');
  assert.equal(new Set(questions.map(q => formats.get(q))).size,
    Math.min(count, Object.keys(prompts).length));
  for (const id of ids) {
    const [a, b] = comedy.view(g, id).tasks;
    assert.notEqual(formats.get(a), formats.get(b), 'both prompts use the same format');
  }
  return questions;
}

test('prompt piles are balanced, unique and readable on a phone', () => {
  const seen = new Set();
  for (const [format, cards] of Object.entries(prompts)) {
    assert.equal(cards.length, prompts.blanks.length);
    for (const card of cards) {
      assert.ok(card.length && card.length <= 64, card);
      assert.equal(card.trim(), card);
      assert.equal(card.includes('____'), format === 'blanks', card);
      const key = card.toLowerCase().replace(/[^a-z0-9]/g, '');
      assert.ok(!seen.has(key), card);
      seen.add(key);
    }
  }
});

test('same-room rematches exhaust the deck, even as the number of players changes', () => {
  const deck = comedy.createDeck();
  let seen = new Set();
  for (let game = 0; game < 100; game++) {
    const count = comedy.min + game % (comedy.max - comedy.min + 1);
    for (const card of play(deck, count)) {
      if (seen.size === formats.size) seen.clear();
      assert.ok(!seen.has(card), card);
      seen.add(card);
    }
  }
});

test('two rooms keep separate decks and each covers every prompt before repeating', () => {
  const a = comedy.createDeck(), b = comedy.createDeck();
  const first = new Set(), second = new Set();
  for (let i = 0; i < formats.size / 12; i++) {
    play(a, 12).forEach(q => first.add(q));
    play(b, 12).forEach(q => second.add(q));
  }
  assert.equal(first.size, formats.size);
  assert.equal(second.size, formats.size);
});

test('a three-round show never repeats a question across deck refills', () => {
  const deck = comedy.createDeck();
  for (let i = 0; i < 100; i++) {
    const g = { ids: Array.from({length: 12}, (_, j) => 'guest-' + j), round: 1, turn: 0 };
    comedy.start(g, deck);
    while (g.phase !== 'end') comedy.advance(g);
    assert.equal(g.used.size, 25);
  }
});

test('a TV picks up where its last room left off, so nights don’t repeat prompts', () => {
  const tonight = comedy.createDeck();
  const seen = new Set();
  for (let i = 0; i < 5; i++) play(tonight, 8).forEach(q => seen.add(q));
  // Tomorrow: a new room, started from the positions the TV saved.
  const saved = JSON.parse(JSON.stringify(comedy.deckState(tonight)));
  const tomorrow = comedy.createDeck(saved);
  for (let i = 0; i < 5; i++) for (const q of play(tomorrow, 8)) {
    assert.ok(!seen.has(q), 'repeated from last night: ' + q);
    seen.add(q);
  }
  // Rubbish from storage is ignored rather than trusted.
  assert.deepEqual(Object.values(comedy.deckState(comedy.createDeck({ blanks: -4, names: 'x', quick: 2.5 }))), [0, 0, 0, 0, 0, 0]);
});
