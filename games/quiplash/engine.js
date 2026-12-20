'use strict';
const { createHash } = require('node:crypto');
const prompts = require('./prompts.json');
const { shuffle, turn, text, finish } = require('../party/turn');

// Keep a shuffled ring of formats for the lifetime of this room. Each writer
// gets two neighbouring prompts, including the last and first in the ring.
function createDeck() {
  return shuffle(Object.keys(prompts)).map(format => ({ format, remaining: [] }));
}

function deal(deck, count, used) {
  const cards = [];
  const left = deck.reduce((n, pile) => n + pile.remaining.length, 0);
  for (let i = 0; i < count; i++) {
    const pile = deck.shift();
    deck.push(pile);
    if (!pile.remaining.length) {
      pile.remaining = shuffle(prompts[pile.format]);
      // Draw from the end. A refill can supply several more cards this match.
      pile.remaining.sort((a, b) => Number(used.has(b)) - Number(used.has(a)));
    }
    cards.push(pile.remaining.pop());
    used.add(cards.at(-1));
  }
  const reruns = new Set(left ? cards.slice(left) : []);
  // With seven players the last format wraps back to the first.
  if (count > 1 && count % deck.length === 1) {
    [cards[count - 2], cards[count - 1]] = [cards[count - 1], cards[count - 2]];
  }
  return { cards, reruns };
}

function start(g, deck = createDeck()) {
  g.scores = Object.fromEntries(g.ids.map(id => [id, 0]));
  g.deck = deck;
  g.used = new Set();
  g.history = [];
  intro(g);
}

function intro(g) {
  g.before = { ...g.scores };
  turn(g, 'intro', g.round === 1 ? 20 : 15);
}

function write(g) {
  g.submitted = {};
  g.index = 0;
  const finale = g.round === 3;
  const order = shuffle(g.ids);
  const { cards, reruns } = deal(g.deck, finale ? 1 : order.length, g.used);
  if (finale) {
    g.sets = [{ prompt: cards[0], writers: order, lines: {} }];
    return turn(g, 'write', 60);
  }
  // Each comic shares one prompt with each neighbour. Shuffle show order
  // independently so nobody can deduce the writers from the next matchup.
  g.sets = shuffle(order.map((id, i) => ({
    prompt: cards[i], writers: [id, order[(i + 1) % order.length]], lines: {},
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
  g.eligible = g.ids.filter(id => g.round === 3 || !set.writers.includes(id));
  if (g.options.length < 2) return reveal(g);
  turn(g, 'vote', g.round === 3 ? 40 : 22);
}

function reveal(g) {
  for (const [i, option] of g.options.entries()) {
    option.votes = Object.values(g.votes).filter(n => n === i).length;
  }
  const best = Math.max(...g.options.map(o => o.votes));
  const unique = g.options.filter(o => o.votes === best).length === 1;
  for (const o of g.options) {
    o.won = unique && o.votes === best;
    o.points = 100 * g.round * (o.votes + (o.won ? 1 : 0));
    g.scores[o.author] += o.points;
  }
  turn(g, 'reveal', g.round === 3 ? 20 : 10);
}

function advance(g) {
  if (g.phase === 'intro') return write(g);
  if (g.phase === 'write') return vote(g);
  if (g.phase === 'vote') return reveal(g);
  if (g.phase === 'tally') {
    if (g.round === 3) return finish(g);
    g.round++;
    return intro(g);
  }
  if (g.phase !== 'reveal') return;
  if (++g.index < g.sets.length) return vote(g);
  g.history.push(Object.fromEntries(g.ids.map(id => [id, g.scores[id] - g.before[id]])));
  turn(g, 'tally', 15);
}

function submit(g, id, { lines, pick }) {
  if (g.phase === 'write' && !g.submitted[id]) {
    const sets = assignments(g, id);
    const entries = sets.map((_, i) => text(lines?.[i], 76));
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
  if (['intro', 'tally', 'end'].includes(g.phase)) return { history: g.history };
  const writing = g.phase === 'write';
  const prompt = !writing || g.round === 3 ? g.sets[g.index].prompt : undefined;
  return {
    index: g.index, count: g.sets.length, prompt,
    reading: prompt && 'cards/' + createHash('sha256').update(prompt).digest('hex').slice(0, 12),
    tasks: writing && me ? assignments(g, me).map(s => s.prompt) : undefined,
    ready: Object.keys(writing ? g.submitted : g.votes),
    total: writing ? g.ids.length : g.eligible.length,
    canVote: g.phase === 'vote' && g.eligible.includes(me) && !(me in g.votes),
    pick: writing ? undefined : g.votes[me],
    options: !writing && g.options.map(o => g.phase === 'vote' ? { line: o.line, mine: o.author === me } : o),
  };
}
module.exports = { min: 3, max: 12, createDeck, start, advance, submit, view };
