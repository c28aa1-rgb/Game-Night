'use strict';
const { createHash } = require('node:crypto');
const prompts = require('./prompts.json');
const { shuffle, turn, text, finish } = require('../party/turn');

// Every format has a fixed order of prompts, reshuffled the same way each
// time it comes round again (a "cycle"), so where a room has got to is just a
// count per format. The TV keeps those counts between sessions and the next
// room carries on from them: no prompt repeats, across nights and rooms on
// that TV, until every prompt in its format has been played. A ring of
// formats spreads each game across them; each writer gets two neighbouring
// prompts, including the last and first in the ring.
function seeded(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function cycleOrder(format, cycle) {
  const seed = [...format].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) + cycle * 7919;
  const random = seeded(seed);
  const cards = [...prompts[format]];
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

function createDeck(start = {}) {
  return shuffle(Object.keys(prompts)).map(format => {
    const pos = Number(start?.[format]);
    return { format, pos: Number.isInteger(pos) && pos > 0 ? pos : 0 };
  });
}

// What the TV saves: how far each format has got.
function deckState(deck) {
  return Object.fromEntries(deck.map(pile => [pile.format, pile.pos]));
}

function draw(pile, used) {
  const size = prompts[pile.format].length;
  const cycle = Math.floor(pile.pos / size);
  if (pile.cycle !== cycle || !pile.order) { pile.cycle = cycle; pile.order = cycleOrder(pile.format, cycle); }
  const i = pile.pos % size;
  // A new cycle can bring back a prompt this show has already had: swap in a fresh one.
  if (used.has(pile.order[i])) {
    const j = pile.order.findIndex((card, k) => k > i && !used.has(card));
    if (j > 0) [pile.order[i], pile.order[j]] = [pile.order[j], pile.order[i]];
  }
  pile.pos++;
  return pile.order[i];
}

function deal(deck, count, used) {
  const cards = [];
  const left = deck.reduce((n, pile) => {
    const size = prompts[pile.format].length;
    return n + (pile.pos % size ? size - pile.pos % size : 0);
  }, 0);
  for (let i = 0; i < count; i++) {
    const pile = deck.shift();
    deck.push(pile);
    cards.push(draw(pile, used));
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
  // Each round's intro lasts as long as the host's recording for it (the TV
  // preloads them), plus about a second, so the prompts reach the phones just
  // as the host finishes: intro1.mp3 22.2s, intro2.mp3 7.5s, intro3.mp3 14.6s.
  turn(g, 'intro', ({ 1: 24, 2: 9, 3: 16 })[g.round] || 16);
}

function write(g) {
  g.submitted = {};
  g.drafts = {};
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

// When time runs out (or the host closes early), whatever is typed in a
// player's boxes goes in, even if they never pressed Send.
function collect(g) {
  for (const id of g.ids) {
    if (g.submitted[id] || !g.drafts?.[id]) continue;
    assignments(g, id).forEach((set, i) => {
      const line = text(g.drafts[id][i], 76);
      if (line) set.lines[id] = line;
    });
  }
}

function vote(g) {
  const set = g.sets[g.index];
  g.options = shuffle(Object.entries(set.lines).map(([author, line]) => ({ author, line })));
  g.votes = {};
  g.crowd = {};
  g.eligible = g.ids.filter(id => g.round === 3 || !set.writers.includes(id));
  if (g.options.length < 2) return reveal(g);
  // The final round puts every player's line on screen with three votes
  // each, so it gets more time the more players there are: 40 seconds for up
  // to six, plus 3 seconds a player after that (64 seconds for 14, 70 for 16).
  turn(g, 'vote', g.round === 3 ? Math.min(70, 40 + 3 * Math.max(0, g.ids.length - 6)) : 22);
}

// Round 3 gives everyone three votes to spread however they like, so a
// ballot there is a list of picks. A repeated name means repeated votes.
const BALLOT = 3;
function done(g, id) {
  return g.round === 3 ? g.votes[id]?.length === BALLOT : id in g.votes;
}

function reveal(g) {
  const ballots = Object.entries(g.votes).flatMap(([id, v]) => [].concat(v).map(pick => [id, pick]));
  for (const [i, option] of g.options.entries()) {
    option.voters = ballots.filter(([, pick]) => pick === i).map(([id]) => id);
    option.votes = option.voters.length;
  }
  // The audience's favourite line, if they agree on one, gets half a
  // vote in total, however many are watching. It can break a tie between the comics.
  const cheers = Object.values(g.crowd || {});
  const counts = g.options.map((_, i) => cheers.filter(pick => pick === i).length);
  const top = Math.max(0, ...counts);
  const favourite = top && counts.filter(n => n === top).length === 1 ? counts.indexOf(top) : -1;
  g.options.forEach((o, i) => { o.crowd = i === favourite; o.crowdBonus = o.crowd ? .5 : 0; o.cheers = counts[i]; });
  const total = o => o.votes + o.crowdBonus;
  const best = Math.max(...g.options.map(total));
  const unique = g.options.filter(o => total(o) === best).length === 1;
  for (const o of g.options) {
    o.won = unique && total(o) === best;
    o.points = 100 * g.round * (total(o) + (o.won ? 1 : 0));
    g.scores[o.author] += o.points;
  }
  turn(g, 'reveal', g.round === 3 ? 20 : 10);
}

function advance(g) {
  if (g.phase === 'intro') return write(g);
  if (g.phase === 'write') { collect(g); return vote(g); }
  if (g.phase === 'vote') return reveal(g);
  if (g.phase === 'tally') {
    g.round++;
    return intro(g);
  }
  if (g.phase !== 'reveal') return;
  if (++g.index < g.sets.length) return vote(g);
  g.history.push(Object.fromEntries(g.ids.map(id => [id, g.scores[id] - g.before[id]])));
  if (g.round === 3) return finish(g);
  turn(g, 'tally', 15);
}

function submit(g, id, { lines, pick, draft, unpick }) {
  // Drafts are saved quietly as players type; nobody else needs an update.
  if (draft !== undefined) {
    if (g.phase === 'write' && !g.submitted[id] && Array.isArray(draft)) {
      g.drafts[id] = draft.slice(0, 2).map(line => typeof line === 'string' ? line.slice(0, 200) : '');
    }
    return { quiet: true };
  }
  if (g.phase === 'write' && !g.submitted[id]) {
    const sets = assignments(g, id);
    const entries = sets.map((_, i) => text(lines?.[i], 76));
    if (entries.some(line => !line)) return 'Fill in every punchline.';
    sets.forEach((set, i) => { set.lines[id] = entries[i]; });
    g.submitted[id] = true;
    if (g.ids.every(p => g.submitted[p])) vote(g);
  } else if (g.phase === 'vote' && g.eligible.includes(id) && (g.round === 3 || !(id in g.votes))) {
    if (g.round === 3 && unpick) {
      g.votes[id]?.pop();
      if (!g.votes[id]?.length) delete g.votes[id];
      return;
    }
    if (!Number.isInteger(pick) || !g.options[pick] || g.options[pick].author === id) return 'Pick another comic’s line.';
    if (g.round === 3) {
      const mine = g.votes[id] ||= [];
      if (mine.length >= BALLOT) return 'You’ve used all ' + BALLOT + ' votes.';
      mine.push(pick);
    } else g.votes[id] = pick;
    if (g.eligible.every(p => done(g, p))) reveal(g);
  } else return 'You cannot submit right now.';
}

// An audience member's vote: one pick per face-off, round 3 included.
function cheer(g, id, { pick }) {
  if (g.phase !== 'vote') return 'Voting is closed.';
  if (id in g.crowd) return 'Your vote is in.';
  if (!Number.isInteger(pick) || !g.options[pick]) return 'Pick a line.';
  g.crowd[id] = pick;
}

function view(g, me, watching) {
  if (['intro', 'tally', 'end'].includes(g.phase)) return { history: g.history };
  if (watching) {
    const prompt = g.phase === 'write' ? (g.round === 3 ? g.sets[0].prompt : undefined) : g.sets[g.index].prompt;
    return {
      index: g.index, count: g.sets.length, prompt, ballot: 1,
      ready: g.phase === 'write' ? Object.keys(g.submitted) : g.eligible.filter(id => done(g, id)),
      total: g.phase === 'write' ? g.ids.length : g.eligible.length,
      canVote: g.phase === 'vote' && !(me in g.crowd),
      pick: g.crowd?.[me],
      options: g.phase !== 'write' && g.options.map(o => g.phase === 'vote' ? { line: o.line, mine: false } : o),
    };
  }
  const writing = g.phase === 'write';
  const prompt = !writing || g.round === 3 ? g.sets[g.index].prompt : undefined;
  return {
    index: g.index, count: g.sets.length, prompt,
    reading: prompt && 'cards/' + createHash('sha256').update(prompt).digest('hex').slice(0, 12),
    tasks: writing && me ? assignments(g, me).map(s => s.prompt) : undefined,
    draft: writing && me ? g.drafts?.[me] : undefined,
    ready: writing ? Object.keys(g.submitted) : g.eligible.filter(id => done(g, id)),
    ballot: g.round === 3 ? BALLOT : 1,
    total: writing ? g.ids.length : g.eligible.length,
    canVote: g.phase === 'vote' && g.eligible.includes(me) && !done(g, me),
    pick: writing ? undefined : g.round === 3 ? g.votes[me] || [] : g.votes[me],
    options: !writing && g.options.map(o => g.phase === 'vote' ? { line: o.line, mine: o.author === me } : o),
  };
}
module.exports = { min: 3, max: 16, audience: true, createDeck, deckState, start, advance, submit, cheer, view };
