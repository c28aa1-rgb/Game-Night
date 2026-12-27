'use strict';

const { randomInt } = require('node:crypto');
const { turn } = require('../party/turn');
const { cards, order, play, decks, composition, expansions } = require('./cards');

// Cards take effect at once and can be cancelled until the next move. Only a
// look at the deck waits, because nobody can unsee it. This is how long.
const PAUSE = 3;

// Everything a card can change. Cancelling swaps the table for the way it was
// before the card, and cancelling that swaps it back.
const table = ['hands', 'deck', 'discard', 'active', 'turns', 'dared', 'phase', 'pending', 'peek', 'gift', 'direction', 'marked', 'blind', 'shield', 'intercept', 'barker', 'out', 'deadHands', 'lost', 'prize', 'shared', 'reveal'];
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
  const counts = composition(g.settings?.deck, g.ids.length, g.settings?.packs);
  const life = counts.zombie ? 'zombie' : 'tap';
  g.direction = 1;
  g.godId = 0;
  g.marked = {};
  g.blind = {};
  g.shield = {};
  g.intercept = {};
  g.deadHands = {};
  g.lost = {};
  g.prize = counts.god > 0;
  g.barker = g.shared = g.reveal = null;
  let serial = 0;
  const make = (type, n) => Array.from({ length: n }, () => ({ id: ++serial, type }));
  const pool = mix(order.filter(type => ![life,'shaken','implode','god','devil'].includes(type)).flatMap(type => make(type, counts[type])));
  g.hands = Object.fromEntries(g.ids.map(id => [id, [...make(life, 1), ...pool.splice(0, 7)]]));
  g.deck = mix([...pool, ...make(life, counts[life] - g.ids.length), ...make('shaken', counts.shaken), ...make('implode', counts.implode)]);
  // Secret permutation keeps the free Defuse and recent draws from occupying
  // predictable positions. A pick sends only a slot, never a card identity.
  g.fanRank = mix(Array.from({ length: serial + 1 }, (_, i) => i));
  g.receipts = {};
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
function following(g, from = g.active) {
  let i = g.ids.indexOf(from);
  do { i = (i + g.direction + g.ids.length) % g.ids.length; } while (g.out.includes(g.ids[i]));
  return g.ids[i];
}
// One turn done. A dared player may have more to take.
function endTurn(g) {
  if (g.turns > 1) begin(g, g.active, g.turns - 1, g.dared);
  else begin(g, following(g), 1, false);
}

function eliminate(g, id, card, cause) {
  g.out.push(id);
  if (card) g.lost[id] = card;
  if (g.settings?.deck === 4) g.deadHands[id] = g.hands[id].splice(0);
  else g.discard.push(...g.hands[id].splice(0));
  g.open = null;
  news(g, { kind: 'burst', id, move: card?.type || cause });
  turn(g, 'burst', 4);
}

const protection = (g, id) => has(g, id, 'god') || has(g, id, 'tap') || has(g, id, 'zombie');

function spendLife(g, id) {
  const life = protection(g, id);
  if (!life) return;
  if (life.type === 'god') {
    take(g,id,g.hands[id].indexOf(life));
    g.prize = true;
  } else toss(g,id,life);
  if (life.type === 'zombie' && g.out.length) {
    const revived = g.out.pop();
    g.hands[revived] = g.deadHands[revived] || [];
    delete g.deadHands[revived];
    if (g.lost[revived]) {
      g.deck.push(g.lost[revived]);
      delete g.lost[revived];
      mix(g.deck);
    }
  }
  return life.type;
}

function draw(g, source = 'top') {
  const at = source === 'bottom' ? g.deck.length - 1 : source === 'second' ? 1 : 0;
  // Animate the public move without exposing card IDs or a private inspection.
  const report = event => news(g, source === 'bottom' ? { ...event, bottom: true } : event);
  const actor = g.active;
  const thief = g.intercept[actor];
  const id = alive(g).includes(thief) ? thief : actor;
  delete g.intercept[actor];
  delete g.blind[actor];
  const card = g.deck.splice(at,1)[0];
  g.peek = g.open = g.shared = g.reveal = g.clues = null;
  delete g.receipts[id];
  if (card.type !== 'shaken' && card.type !== 'implode') {
    g.hands[id].push(card);
    g.receipts[id] = { type: card.type, id: card.id };
    report({ kind: 'draw', id });
    return endTurn(g);
  }
  if (card.type === 'shaken' && has(g,id,'streak') && g.deck.filter(c => ['shaken','implode'].includes(c.type)).length >= alive(g).length - 1) {
    // The protected pair is reserved outside the playable hand.
    const streak = has(g,id,'streak');
    g.sheltered ??= {};
    (g.sheltered[id] ??= []).push(card,take(g,id,g.hands[id].indexOf(streak)));
    g.receipts[id] = { type: card.type, id: card.id, sheltered: true };
    report({ kind:'draw', id });
    return endTurn(g);
  }
  g.shaken = card;
  g.hider = id;
  if (card.type === 'implode' && !card.face) {
    card.face = true;
    report({ kind: 'flipped', id, move: card.type });
    return turn(g, 'tap');
  }
  const safe = card.type === 'shaken' && protection(g, id);
  report({ kind: 'danger', id, move: card.type });
  // Only an unavoidable loss has a countdown, to show what was drawn.
  turn(g, safe ? 'defuse' : 'danger', safe ? 0 : 2.4);
}

function defuse(g) {
  const lastOut = g.out.at(-1);
  const life = spendLife(g, g.hider);
  g.watch = life === 'zombie';
  news(g, { kind: 'tap', id: g.hider, move: life, revived: g.watch ? lastOut : undefined });
  turn(g, 'tap');
}

function hide(g, depth) {
  g.deck.splice(depth, 0, g.shaken);
  if (g.watch) for (const id of alive(g)) {
    const eye = has(g,id,'clair');
    if (eye) { toss(g,id,eye); (g.clues ??= {})[id] = depth; }
  }
  g.shaken = g.watch = null;
  news(g, { kind:'hidden', id:g.hider });
  g.hider = null;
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
    // A cursed player still chooses a card for Favor, from their shuffled backs.
    const at = g.blind[id] ? data.slot : g.hands[id].findIndex(c => c.id === data.card);
    if (action !== 'give' || !Number.isInteger(at) || at < 0 || at >= g.hands[id].length) return 'Choose a card to give.';
    g.open = null;
    return give(g, at);
  }
  if (id !== (g.hider || g.active)) return 'Wait for your turn.';
  if (g.phase === 'defuse') {
    if (action !== 'defuse') return 'Tap Defuse first.';
    return defuse(g);
  }
  if (g.phase === 'arrange' || g.phase === 'inspect') return resolve(g,data);
  if (g.phase === 'tap') {
    if (action !== 'hide' || !Number.isInteger(data.depth) || data.depth < 0 || data.depth > g.deck.length) return 'Choose where to hide the kitten.';
    return hide(g, data.depth);
  }
  if (g.phase !== 'turn') return 'Wait a moment.';
  if (action === 'draw') return draw(g);
  if (g.blind[id]) {
    if (action !== 'blind') return 'Draw to see your hand again.';
    const card = g.hands[id].find(c => c.type === 'pass' || c.type === 'dig');
    if (!card) return draw(g);
    data = { cards:[card.id] };
  } else if (action !== 'play') return 'Choose cards first.';
  if (!Array.isArray(data.cards) || data.cards.length > 5) return 'Play a card or draw a card.';
  const chosen = [...new Set(data.cards)].map(n => g.hands[id].find(c => c.id === n));
  if (chosen.length !== data.cards.length || chosen.includes(undefined)) return 'Those cards aren’t in your hand.';
  const move = play(chosen.map(c => c.type), g.discard.at(-1)?.type);
  if (!move) return 'Those cards don’t do anything together.';
  if (move.target && (data.target === id || !alive(g).includes(data.target) || (['sip','mark','pair','three'].includes(move.kind) && !g.hands[data.target].length))) return 'Choose a player with cards.';
  if (move.kind === 'pair' && (!Number.isInteger(data.slot) || data.slot < 0 ||
      data.slot >= g.hands[data.target].length)) return 'Choose a face-down card.';
  if (move.want === 'hand' && !(data.want in cards && data.want !== 'shaken')) return 'Name a card to ask for.';
  if (move.want === 'discard' && !g.discard.some(c => c.type === data.want)) return 'Choose a card from the discard pile.';
  if (move.kind === 'arm' && !g.prize) return 'Godcat is already in a hand.';
  g.reveal = g.clues = g.shared = null;
  delete g.receipts[id];
  for (const card of chosen) toss(g, id, card);
  g.pending = null;
  g.open = { id, kind: move.kind, types: chosen.map(c => c.type), caps: [],
    target: move.target ? data.target : null, want: move.want ? data.want : null };
  if (['light','vision','alter','alter5','share','reveal','bottom','bury','deeper','heck','arm','bark','collect','pot','feed','grave','tower','mark'].includes(move.kind)) {
    news(g, { kind: 'play', id, move: move.kind });
    return turn(g, 'react', PAUSE);
  }
  if (move.kind === 'alterNow') return look(g);
  g.open.other = copy(g);
  apply(g, data.slot);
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

function apply(g, slot) {
  const { id, kind, target, want } = g.open;
  if (['sip','pair','three'].includes(kind) && g.shield[target]) {
    g.hands[id].push(g.shield[target]);
    delete g.shield[target];
    news(g,{kind:'blocked',id,target});
    return turn(g,'turn');
  }
  if (kind === 'sip') {
    g.pending = { id, target };
    news(g, { kind: 'asked', id, target });
    return turn(g, 'sip');
  }
  if (kind === 'pair') {
    g.pending = { id, target };
    const hand = g.hands[target];
    const rank = c => g.fanRank[c.id] ?? c.id;
    const chosen = [...hand].sort((a, b) => rank(a) - rank(b))[slot];
    return give(g, hand.indexOf(chosen));
  }
  if (['personal','reverse','deadAttack','blind','steal'].includes(kind)) {
    news(g,{kind:'play',id,move:kind,target});
    if (kind === 'personal') return begin(g,id,3,true);
    if (kind === 'reverse') { g.direction *= -1; return endTurn(g); }
    if (kind === 'deadAttack') return g.out.length ? begin(g, following(g), 3 * g.out.length, true) : endTurn(g);
    if (kind === 'blind') { mix(g.hands[target]); g.blind[target] = true; }
    if (kind === 'steal') g.intercept[target] = id;
    return turn(g,'turn');
  }
  if (kind === 'pass') { endTurn(g); return news(g, { kind: 'passed', id, move: kind }); }
  if (kind === 'superSkip') {
    begin(g, following(g), 1, false);
    return news(g, { kind: 'passed', id, move: kind });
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
    news(g, { kind: 'dared', id, target: next, turns, addedTo: g.dared ? g.turns : 0 });
    return begin(g, next, turns, true);
  }
  if (kind === 'dig' || kind === 'now') {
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

// Commit effects that reveal cards only once the Nope window closes.
function look(g) {
  const { id, caps, kind, target } = g.open;
  g.open = null;
  if (caps.length % 2) {
    news(g,{kind:'unseen',id});
    return turn(g,'turn');
  }
  news(g,{kind:'play',id,move:kind,target});
  const top = g.deck.slice(0, ['vision','alter5'].includes(kind) ? 5 : 3).map(c=>c.type);
  if (kind === 'bottom') return draw(g,'bottom');
  if (['alter','alterNow','alter5','share'].includes(kind)) {
    g.peek = top;
    g.arranging = kind;
    return turn(g,'arrange');
  }
  if (['bury','deeper','heck'].includes(kind)) {
    g.peek = [g.deck[kind === 'heck' ? g.deck.length-1 : 0].type];
    g.arranging = kind;
    return turn(g,'inspect');
  }
  if (kind === 'light' || kind === 'vision') {
    g.peek = top;
    news(g,{ kind:'peeked',id,count:top.length });
    return turn(g,'turn');
  }
  g.peek = g.shared = null;
  if (kind === 'reveal') g.reveal = top;
  if (kind === 'mark') g.marked[target] = g.hands[target][randomInt(g.hands[target].length)].id;
  if (kind === 'tower') {
    const at = g.deck.findIndex(c => !['shaken','implode'].includes(c.type));
    if (at >= 0) {
      if (g.shield[id]) g.hands[id].push(g.shield[id]);
      g.shield[id] = g.deck.splice(at,1)[0];
      g.event.shielded = true;
    }
  }
  if (kind === 'arm') {
    const [winner,loser] = randomInt(2) ? [id,target] : [target,id];
    g.prize = false;
    g.hands[winner].push({type:'god',id:--g.godId});
    if (!spendLife(g,loser)) return eliminate(g,loser,null,'devil');
    g.event.winner = winner;
    g.event.victim = loser;
    return endTurn(g);
  }
  if (kind === 'bark') {
    const holder = alive(g).find(p => p !== id && has(g,p,'bark'));
    const victim = holder || (alive(g).includes(g.barker) && g.barker);
    g.barker = victim ? null : id;
    if (holder) toss(g,holder,has(g,holder,'bark'));
    if (victim && !spendLife(g,victim)) return eliminate(g,victim,null,'bark');
    g.event.victim = victim;
  }
  if (['collect','pot','grave','feed'].includes(kind)) {
    const dead = g.out.at(-1);
    const contributors = kind === 'grave' ? Object.keys(g.deadHands) : [];
    if (kind !== 'grave') {
      let player = id;
      do {
        if (kind !== 'feed' || (dead && player !== id)) contributors.push(player);
        player = following(g,player);
      } while (player !== id);
    }
    g.event.from = [];
    if (kind === 'feed') g.event.target = dead;
    for (const player of contributors) {
      const hand = kind === 'grave' ? g.deadHands[player] : g.hands[player];
      if (!hand.length) continue;
      g.event.from.push(player);
      const [card] = hand.splice(randomInt(hand.length),1);
      if (kind === 'feed') g.deadHands[dead].push(card);
      else g.deck.unshift(card);
    }
    if (kind === 'collect' || kind === 'grave') mix(g.deck);
  }
  turn(g,'turn');
}

function resolve(g, data) {
  const kind = g.arranging;
  if (g.phase === 'arrange') {
    const indices = data.order;
    const n = g.peek.length;
    if (!Array.isArray(indices) || indices.length !== n || new Set(indices).size !== n ||
        !indices.every(i => Number.isInteger(i) && i >= 0 && i < n)) return 'Choose each card once.';
    const top = g.deck.splice(0,n);
    g.deck.unshift(...indices.map(i => top[i]));
    g.peek = g.deck.slice(0,n).map(c => c.type);
    if (kind === 'share') g.shared = {id:following(g),types:g.peek};
    g.arranging = null;
    news(g, { kind: 'sorted', id: g.active, move: kind, count: n });
    return turn(g,'turn');
  }
  g.arranging = g.peek = null;
  if (kind === 'bury') {
    g.shaken = g.deck.shift();
    g.hider = g.active;
    news(g, { kind: 'bury', id: g.active });
    return turn(g,'tap');
  }
  if (kind === 'heck' && data.choice === 'other') {
    g.deck.unshift(g.deck.pop());
    news(g, { kind: 'raised', id: g.active });
    return endTurn(g);
  }
  return draw(g, kind === 'heck' ? 'bottom' : data.choice === 'other' && g.deck.length > 1 ? 'second' : 'top');
}

// Runs when a countdown ends. In the other phases it is the host moving the
// game along for someone who has left.
function advance(g) {
  if (g.phase === 'danger') {
    const { hider, shaken } = g;
    g.hider = g.shaken = null;
    return eliminate(g, hider, shaken);
  }
  if (g.phase === 'defuse') return defuse(g);
  if (g.phase === 'react') return look(g);
  if (g.phase === 'arrange') return resolve(g,{order:g.peek.map((_,i)=>i)});
  if (g.phase === 'inspect') return resolve(g,{choice:'keep'});
  if (g.phase === 'turn') return draw(g);
  if (g.phase === 'tap') return hide(g, randomInt(0, g.deck.length + 1));
  if (g.phase === 'sip') { g.open = null; return give(g, randomInt(0, g.hands[g.pending.target].length)); }
  if (g.phase !== 'burst') return;
  if (alive(g).length > 1) {
    if (!g.out.includes(g.active)) return endTurn(g);
    return begin(g, following(g), 1, false);
  }
  g.winners = alive(g);
  turn(g, 'end');
}

function view(g, me) {
  const { ids, out, active, turns, event, open } = g;
  const shaken = g.deck.filter(c => c.type === 'shaken').length;
  const face = g.deck.findIndex(c => c.face);
  const unknown = g.deck.filter(c => !c.face).length;
  const visible = { ids, out, active, turns, event,
    attacked: !!g.dared,
    held: Object.fromEntries(ids.map(id => [id, g.hands[id].length])),
    left: g.deck.length, shaken, face,
    // Public odds exclude face-up cards and never reveal private peeks.
    risk: face === 0 || !unknown ? 0 : Math.round(1000 * shaken / unknown) / 10,
    hider: g.hider, reveal: g.reveal,
    direction:g.direction, arranging:g.arranging, marked:ids.flatMap(id => {
      const c = g.hands[id].find(c => c.id === g.marked[id]);
      return c ? [{id,type:c.type}] : [];
    }),
    empties: g.discard.map(c => c.type),
    asked: g.pending?.target,
    open: open && { id: open.id, kind: open.kind, last: open.caps.at(-1) || open.id } };
  if (!me) return visible;
  visible.blind = !!g.blind[me];
  visible.hand = visible.blind ? [] : g.hands[me];
  visible.clue = g.clues?.[me];
  if (g.shared?.id === me) visible.shared = g.shared.types;
  if (me === active && ['turn','inspect','arrange'].includes(g.phase)) visible.peek = g.peek;
  // The card behind the news, for the people who handled it.
  const receipt = g.receipts[me];
  if (!visible.blind && receipt && (receipt.sheltered || g.hands[me].some(c => c.id === receipt.id))) {
    visible.receipt = receipt;
    if (event?.kind === 'draw' && event.id === me) visible.got = receipt.type;
  }
  if (g.hider === me) {
    visible.hazard = g.shaken.type;
    if (g.phase === 'defuse') visible.rescue = protection(g, me).type;
    if (['danger', 'defuse'].includes(g.phase) || event.kind === 'flipped') {
      visible.hand = [g.shaken, ...visible.hand];
      visible.got = g.shaken.type;
    }
  }
  if (event?.kind === 'given' && [event.id, event.target].includes(me)) visible.got = g.gift.card.type;
  return visible;
}

const settings = {
  picking: { label: 'Choosing a deck', min: 0, max: 1, value: 0 },
  packs: { label: 'Expansions', min: 0, max: (1 << expansions.length) - 1, value: 0 },
  deck: { label: 'Deck', min: 0, max: decks.length - 1, value: 0 },
};
function resetLobby(settings) {
  settings.picking = 0;
}
function canAdvance(g, players) {
  const waiting = g.phase === 'sip' ? g.pending.target : g.hider || g.active;
  return !g.deadline && players.some(p => p.id === waiting && !p.connected);
}
module.exports = { settings, resetLobby, canAdvance, undoGraceMs: PAUSE * 1000, min: 2, max: 10, start, submit, advance, view };
