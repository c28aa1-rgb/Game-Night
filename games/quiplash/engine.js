'use strict';
const prompts = require('./prompts.json');
const { shuffle, turn, text, finish } = require('../party/turn');

// Keep a shuffled ring of formats for the lifetime of this room. Each writer
// gets two neighbouring prompts, including the last and first in the ring.
function createDeck() {
  return shuffle(Object.keys(prompts)).map(format => ({ format, remaining: [] }));
}

function deal(deck, count) {
  const cards = [];
  const left = deck.reduce((n, pile) => n + pile.remaining.length, 0);
  for (let i = 0; i < count; i++) {
    const pile = deck.shift();
    deck.push(pile);
    if (!pile.remaining.length) {
      pile.remaining = shuffle(prompts[pile.format]);
      // A pile can be used twice in one match, even across a refill.
      if (cards.includes(pile.remaining.at(-1))) {
        pile.remaining.unshift(pile.remaining.pop());
      }
    }
    cards.push(pile.remaining.pop());
  }
  const reruns = new Set(left ? cards.slice(left) : []);
  // With seven players the last format wraps back to the first.
  if (count % deck.length === 1) {
    [cards[count - 2], cards[count - 1]] = [cards[count - 1], cards[count - 2]];
  }
  return { cards, reruns };
}

function start(g, deck = createDeck()) {
  g.scores = Object.fromEntries(g.ids.map(id => [id, 0]));
  g.jokes = [];
  g.submitted = {};
  g.index = 0;
  const { cards, reruns } = deal(deck, g.ids.length);
  // Each comic shares one prompt with each neighbour. Shuffle show order
  // independently so nobody can deduce the writers from the next matchup.
  g.sets = shuffle(g.ids.map((id, i) => ({
    prompt: cards[i], writers: [id, g.ids[(i + 1) % g.ids.length]], lines: {},
  })));
  // If this game crosses the deck boundary, reveal the unseen prompts first.
  if (reruns.size) g.sets.sort((a, b) => Number(reruns.has(a.prompt)) - Number(reruns.has(b.prompt)));
  turn(g, 'write', 90);
}

function assignments(g, id) {
  return g.sets.filter(set => set.writers.includes(id));
}

function vote(g) {
  const set = g.sets[g.index];
  g.options = shuffle(Object.entries(set.lines).map(([author, line]) => ({ author, line })));
  g.votes = {};
  g.eligible = g.ids.filter(id => g.round === 2 || !set.writers.includes(id));
  if (g.options.length < 2) return reveal(g);
  turn(g, 'vote', g.round === 2 ? 40 : 22);
}

function reveal(g) {
  for (const [i, option] of g.options.entries()) {
    option.votes = Object.values(g.votes).filter(n => n === i).length;
  }
  const best = Math.max(...g.options.map(o => o.votes));
  const unique = g.options.filter(o => o.votes === best).length === 1;
  for (const o of g.options) {
    o.won = unique && o.votes === best;
    o.points = o.votes * (g.round === 2 ? 200 : 100) + (o.won ? 100 : 0);
    g.scores[o.author] += o.points;
    g.jokes.push(o);
  }
  turn(g, 'reveal', g.round === 2 ? 20 : 10);
}

function advance(g) {
  if (g.phase === 'write') return vote(g);
  if (g.phase === 'vote') return reveal(g);
  if (g.phase !== 'reveal') return;
  if (++g.index < g.sets.length) return vote(g);
  if (g.round === 2) return finish(g);
  const callback = shuffle(g.jokes).sort((a, b) => b.votes - a.votes)[0];
  const prompt = callback ? 'Name the movie that ends with this line…' : 'What’s the worst movie title of all time?';
  g.round = 2;
  g.callback = callback?.line;
  g.submitted = {};
  g.sets = [{ prompt, writers: g.ids, lines: {} }];
  g.index = 0;
  turn(g, 'write', 60);
}

function submit(g, id, { lines, pick }) {
  if (g.phase === 'write' && !g.submitted[id]) {
    const sets = assignments(g, id);
    const entries = sets.map((_, i) => text(lines?.[i], g.round === 2 ? 36 : 76));
    if (entries.some(line => !line)) return 'Fill in every punchline.';
    sets.forEach((set, i) => { set.lines[id] = entries[i]; });
    g.submitted[id] = true;
    if (g.ids.every(p => g.submitted[p])) vote(g);
  } else if (g.phase === 'vote' && g.eligible.includes(id) && !(id in g.votes)) {
    if (!Number.isInteger(pick) || !g.options[pick] || g.options[pick].author === id) return 'Pick another comic’s line.';
    g.votes[id] = pick;
    if (g.eligible.every(p => p in g.votes)) reveal(g);
  } else return 'You cannot submit right now.';
}

function view(g, me) {
  const writing = g.phase === 'write';
  return {
    index: g.index, count: g.sets.length, callback: g.callback,
    prompt: !writing || g.round === 2 ? g.sets[g.index]?.prompt : undefined,
    tasks: writing && me ? assignments(g, me).map(s => s.prompt) : undefined,
    ready: Object.keys(writing ? g.submitted : g.votes),
    total: writing ? g.ids.length : g.eligible.length,
    canVote: g.phase === 'vote' && g.eligible.includes(me) && !(me in g.votes),
    pick: g.votes?.[me],
    options: !writing && g.options.map(o => g.phase === 'vote' ? { line: o.line, mine: o.author === me } : o),
  };
}
module.exports = { min: 3, max: 12, createDeck, start, advance, submit, view };
