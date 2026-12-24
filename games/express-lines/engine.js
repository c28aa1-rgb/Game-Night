'use strict';

// Rules for Ticket to Ride. Pure functions over a plain state object, so the
// server can own the room and the tests can drive a whole match.

const MAP = require('./map.json');

const COLORS = MAP.colors;
const CARS = 45;
const HAND = 4;
const MARKET = 5;
const PER_COLOR = 12;
const EXPRESS = 14;
const LONGEST_BONUS = 10;
const ROUTE_POINTS = { 1: 1, 2: 2, 3: 4, 4: 7, 5: 10, 6: 15 };
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 5;

// Three boards. A game keeps the id of the one it is played on.
const MAPS = {
  nyc: MAP,
  usa: require('./maps/usa.json'),
  europe: require('./maps/europe.json'),
};
const BOARDS = Object.fromEntries(Object.entries(MAPS).map(([id, map]) => [id, {
  map,
  routes: Object.fromEntries(map.routes.map((route) => [route.id, route])),
  tickets: Object.fromEntries(map.tickets.map((ticket) => [ticket.id, ticket])),
}]));
const board = (g) => BOARDS[g?.map] || BOARDS.nyc;
const ROUTES = BOARDS.nyc.routes;
const TICKETS = BOARDS.nyc.tickets;

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

function shuffle(list, random) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function fail(message) {
  const error = new Error(message);
  error.rule = true;
  throw error;
}

function emptyHand() {
  return Object.fromEntries([...COLORS, 'express'].map((colour) => [colour, 0]));
}

function createGame(playerIds, seed = Date.now(), map = 'nyc') {
  if (!BOARDS[map]) map = 'nyc';
  if (playerIds.length < MIN_PLAYERS) fail(`Ticket to Ride needs at least ${MIN_PLAYERS} players.`);
  if (playerIds.length > MAX_PLAYERS) fail(`Ticket to Ride seats at most ${MAX_PLAYERS} players.`);
  const random = rng(seed);
  const cards = [];
  for (const colour of COLORS) for (let i = 0; i < PER_COLOR; i++) cards.push(colour);
  for (let i = 0; i < EXPRESS; i++) cards.push('express');
  const g = {
    map,
    seed,
    random: null,
    deck: shuffle(cards, random),
    discard: [],
    market: [],
    ticketDeck: shuffle(Object.keys(BOARDS[map].tickets), random),
    players: playerIds.map((id) => ({
      id, hand: emptyHand(), tickets: [], offer: [], minKeep: 2,
      cars: CARS, score: 0, routes: [],
    })),
    claims: {},
    phase: 'setup',
    turn: 0,
    drawn: 0,
    finalTurns: null,
    turnNo: 0,
    events: [],
    result: null,
  };
  // Keep the generator's state on the object so a restored game continues.
  g.random = random;
  for (const player of g.players) {
    for (let i = 0; i < HAND; i++) player.hand[take(g)]++;
    player.offer = g.ticketDeck.splice(0, 3);
  }
  refillMarket(g);
  g.turn = Math.floor(random() * g.players.length);
  return g;
}

function take(g) {
  if (!g.deck.length && g.discard.length) {
    g.deck = shuffle(g.discard, g.random);
    g.discard = [];
    event(g, { kind: 'reshuffle' });
  }
  return g.deck.shift() || null;
}

function marketExpress(g) {
  return g.market.filter((card) => card === 'express').length;
}

function refillMarket(g) {
  for (let i = 0; i < MARKET; i++) {
    if (!g.market[i]) g.market[i] = take(g);
  }
  // Three Express cards face up: clear the row and deal again. Stop if the
  // cards left can't avoid it, or the game would loop forever.
  let guard = 0;
  while (marketExpress(g) >= 3 && guard++ < 5) {
    const supply = g.deck.length + g.discard.length;
    const nonExpress = g.deck.concat(g.discard).filter((card) => card !== 'express').length;
    if (supply < MARKET || nonExpress < 3) break;
    g.discard.push(...g.market.filter(Boolean));
    g.market = [];
    for (let i = 0; i < MARKET; i++) g.market[i] = take(g);
    event(g, { kind: 'market_reset' });
  }
}

function event(g, payload) {
  g.events.push({ n: (g.events.at(-1)?.n || 0) + 1, ...payload });
  if (g.events.length > 40) g.events.shift();
}

function playerIndex(g, id) {
  const index = g.players.findIndex((player) => player.id === id);
  if (index < 0) fail('You are not seated in this game.');
  return index;
}

function requireTurn(g, id) {
  if (g.phase === 'setup') fail('Everyone is still choosing tickets.');
  if (g.phase === 'over') fail('The game is over.');
  const index = playerIndex(g, id);
  if (index !== g.turn) fail("It's not your turn.");
  const player = g.players[index];
  if (player.offer.length) fail('Choose which tickets to keep first.');
  return player;
}

function keepTickets(g, id, keep) {
  const player = g.players[playerIndex(g, id)];
  if (!player.offer.length) fail('You have no tickets to choose from.');
  const chosen = [...new Set(keep)].filter((ticket) => player.offer.includes(ticket));
  if (chosen.length < Math.min(player.minKeep, player.offer.length)) {
    fail(`Keep at least ${player.minKeep} ticket${player.minKeep === 1 ? '' : 's'}.`);
  }
  player.tickets.push(...chosen);
  g.ticketDeck.push(...player.offer.filter((ticket) => !chosen.includes(ticket)));
  const setup = g.phase === 'setup';
  player.offer = [];
  event(g, { kind: 'tickets_kept', player: id, count: chosen.length });
  // A new ticket can already be connected by routes you hold.
  scoreTickets(g, playerIndex(g, id));
  if (setup) {
    if (g.players.every((p) => !p.offer.length)) {
      g.phase = 'play';
      event(g, { kind: 'first_turn', player: g.players[g.turn].id });
    }
  } else {
    endTurn(g);
  }
}

function drawMarket(g, id, slot) {
  const player = requireTurn(g, id);
  const card = g.market[slot];
  if (!card) fail('That card slot is empty.');
  if (card === 'express' && g.drawn === 1) fail('An Express card must be your only draw this turn.');
  player.hand[card]++;
  g.market[slot] = null;
  refillMarket(g);
  event(g, { kind: 'draw', player: id, card, slot });
  if (card === 'express' || g.drawn === 1) return endTurn(g);
  g.drawn = 1;
  if (!canDrawAgain(g)) endTurn(g);
}

function drawDeck(g, id) {
  const player = requireTurn(g, id);
  const card = take(g);
  if (!card) fail('The draw pile is empty.');
  player.hand[card]++;
  event(g, { kind: 'draw', player: id, card: null, slot: null });
  // Only the drawer learns the card; it goes back to their phone alone.
  if (g.drawn === 1) {
    endTurn(g);
    return { card };
  }
  g.drawn = 1;
  if (!canDrawAgain(g)) endTurn(g);
  return { card };
}

function canDrawAgain(g) {
  return g.deck.length + g.discard.length > 0 || g.market.some((card) => card && card !== 'express');
}

// Which colours can pay for a route, and how many Express cards each needs.
function paymentOptions(g, id, routeId) {
  const route = board(g).routes[routeId];
  const player = g.players[playerIndex(g, id)];
  const colours = route.color === 'gray' ? COLORS : [route.color];
  const options = [];
  for (const colour of colours) {
    const own = Math.min(player.hand[colour], route.length);
    const express = route.length - own;
    if (own > 0 && express <= player.hand.express) options.push({ colour, cards: own, express });
  }
  if (player.hand.express >= route.length) options.push({ colour: 'express', cards: 0, express: route.length });
  return options;
}

function routeBlock(g, index, routeId) {
  const route = board(g).routes[routeId];
  if (!route) return 'There is no such route.';
  if (g.claims[routeId] !== undefined) return 'Someone already claimed that route.';
  if (route.pair && g.claims[route.pair] !== undefined) {
    // Both tracks stay open at any table size; one player just can't own both.
    if (g.claims[route.pair] === index) return 'You already own the other track on this route.';
  }
  if (g.players[index].cars < route.length) return `You need ${route.length} cars and have ${g.players[index].cars}.`;
  return null;
}

function claimableRoutes(g, id) {
  const index = playerIndex(g, id);
  return board(g).map.routes
    .filter((route) => !routeBlock(g, index, route.id) && paymentOptions(g, id, route.id).length)
    .map((route) => route.id);
}

function blockedRoutes() {
  // Double tracks are never closed: the second one stays open to everyone else.
  return [];
}

function claimRoute(g, id, routeId, colour) {
  const player = requireTurn(g, id);
  if (g.drawn) fail('Finish drawing cards: you already took one this turn.');
  const index = g.turn;
  const block = routeBlock(g, index, routeId);
  if (block) fail(block);
  const route = board(g).routes[routeId];
  const option = paymentOptions(g, id, routeId).find((entry) => entry.colour === colour);
  if (!option) fail(`You can't pay for that route with ${colour === 'express' ? 'Express cards' : colour + ' cards'}.`);
  if (option.colour !== 'express') player.hand[option.colour] -= option.cards;
  player.hand.express -= option.express;
  for (let i = 0; i < option.cards; i++) g.discard.push(option.colour);
  for (let i = 0; i < option.express; i++) g.discard.push('express');
  g.claims[routeId] = index;
  player.routes.push(routeId);
  player.cars -= route.length;
  event(g, { kind: 'claim', player: id, route: routeId, colour: option.colour });
  scoreTickets(g, index);
  refillMarket(g);
  endTurn(g);
}

// House rule: routes score nothing on their own. A ticket pays its points the
// moment it is connected. Everyone sees the points; only its owner sees which
// ticket it was.
function scoreTickets(g, index) {
  const player = g.players[index];
  for (const ticket of player.tickets) {
    if (!player.done?.includes(ticket) && ticketComplete(g, index, ticket)) {
      player.done = [...(player.done || []), ticket];
      player.score += board(g).tickets[ticket].points;
      event(g, { kind: 'ticket_done', player: player.id, ticket, private: true });
      // Which ticket it was goes public too, so the TV can say where it ran.
      event(g, { kind: 'ticket_scored', player: player.id, points: board(g).tickets[ticket].points, ticket });
    }
  }
}

function drawTickets(g, id) {
  const player = requireTurn(g, id);
  if (g.drawn) fail('Finish drawing cards: you already took one this turn.');
  if (!g.ticketDeck.length) fail('No tickets are left.');
  player.offer = g.ticketDeck.splice(0, 3);
  player.minKeep = 1;
  event(g, { kind: 'tickets_drawn', player: id, count: player.offer.length });
}

function canAct(g, index) {
  const id = g.players[index].id;
  if (g.deck.length + g.discard.length > 0 || g.market.some(Boolean)) return true;
  if (g.ticketDeck.length) return true;
  return claimableRoutes(g, id).length > 0;
}

function passTurn(g, id) {
  requireTurn(g, id);
  if (canAct(g, g.turn) && g.drawn === 0) fail('You still have a move to make.');
  endTurn(g);
}

// The host moves past a player who has left: keep their minimum tickets or
// end their turn as it stands.
function skipTurn(g) {
  if (g.phase === 'over') fail('The game is over.');
  if (g.phase === 'setup') {
    for (const p of g.players) if (p.offer.length) keepTickets(g, p.id, p.offer.slice(0, p.minKeep));
    return;
  }
  const p = g.players[g.turn];
  if (p.offer.length) return keepTickets(g, p.id, p.offer.slice(0, p.minKeep));
  endTurn(g);
}

function endTurn(g) {
  const player = g.players[g.turn];
  g.drawn = 0;
  g.turnNo++;
  if (g.finalTurns !== null) {
    g.finalTurns--;
    if (g.finalTurns <= 0) return finish(g);
  } else if (player.cars <= 2) {
    // Everyone, including this player, gets one last turn.
    g.finalTurns = g.players.length;
    event(g, { kind: 'last_round', player: player.id });
  }
  g.turn = (g.turn + 1) % g.players.length;
  event(g, { kind: 'turn', player: g.players[g.turn].id });
}

function components(g, index) {
  const parent = {};
  const find = (x) => (parent[x] === undefined || parent[x] === x ? (parent[x] = x) : (parent[x] = find(parent[x])));
  for (const routeId of g.players[index].routes) {
    const route = board(g).routes[routeId];
    parent[find(route.a)] = find(route.b);
  }
  return find;
}

function ticketComplete(g, index, ticketId) {
  const ticket = board(g).tickets[ticketId];
  const find = components(g, index);
  return find(ticket.a) === find(ticket.b);
}

// Longest continuous path: a trail that may revisit stops but uses each of the
// player's routes at most once.
function longestPath(g, index) {
  const routes = g.players[index].routes.map((routeId) => board(g).routes[routeId]);
  const adj = {};
  routes.forEach((route, i) => {
    (adj[route.a] ||= []).push([route.b, i]);
    (adj[route.b] ||= []).push([route.a, i]);
  });
  let best = 0;
  let bestPath = [];
  const used = new Array(routes.length).fill(false);
  const trail = [];
  function walk(stop, length) {
    if (length > best) { best = length; bestPath = trail.slice(); }
    for (const [next, i] of adj[stop] || []) {
      if (used[i]) continue;
      used[i] = true; trail.push(routes[i].id);
      walk(next, length + routes[i].length);
      used[i] = false; trail.pop();
    }
  }
  for (const stop of Object.keys(adj)) walk(stop, 0);
  return { length: best, routes: bestPath };
}

function finish(g) {
  g.phase = 'over';
  const paths = g.players.map((_, i) => longestPath(g, i));
  const longest = Math.max(...paths.map((path) => path.length));
  const rows = g.players.map((player, i) => {
    const tickets = player.tickets.map((ticketId) => ({
      id: ticketId, ...board(g).tickets[ticketId], complete: ticketComplete(g, i, ticketId),
    }));
    const ticketPoints = tickets.reduce((sum, t) => sum + (t.complete ? t.points : 0), 0);
    const missedPoints = tickets.reduce((sum, t) => sum + (t.complete ? 0 : t.points), 0);
    const bonus = longest > 0 && paths[i].length === longest ? LONGEST_BONUS : 0;
    return {
      id: player.id,
      tickets,
      ticketPoints,
      missedPoints,
      completed: tickets.filter((t) => t.complete).length,
      longest: paths[i].length,
      longestRoutes: paths[i].routes,
      bonus,
      total: ticketPoints - missedPoints + bonus,
    };
  });
  // Ties go to the most completed tickets, then to the longest route.
  const ranked = rows.slice().sort((a, b) => b.total - a.total || b.completed - a.completed || b.longest - a.longest);
  const top = ranked[0];
  const winners = ranked.filter((row) => row.total === top.total && row.completed === top.completed && row.longest === top.longest)
    .map((row) => row.id);
  g.result = { rows, winners, longest };
  event(g, { kind: 'game_over', winners });
}

function publicView(g) {
  return {
    phase: g.phase,
    turn: g.turn,
    turnPlayer: g.players[g.turn]?.id || null,
    drawn: g.drawn,
    market: g.market.slice(),
    deckCount: g.deck.length,
    discardCount: g.discard.length,
    ticketCount: g.ticketDeck.length,
    claims: { ...g.claims },
    blocked: blockedRoutes(g),
    finalTurns: g.finalTurns,
    players: g.players.map((player) => ({
      id: player.id,
      cars: player.cars,
      score: player.score,
      cards: Object.values(player.hand).reduce((a, b) => a + b, 0),
      tickets: player.tickets.length,
      choosing: player.offer.length > 0,
    })),
    events: g.events.filter((e) => !e.private).slice(-40),
    result: g.result,
  };
}

function privateView(g, id) {
  const index = g.players.findIndex((player) => player.id === id);
  if (index < 0) return null;
  const player = g.players[index];
  const myTurn = g.phase !== 'setup' && g.phase !== 'over' && g.turn === index && !player.offer.length;
  return {
    seat: index,
    hand: { ...player.hand },
    tickets: player.tickets.map((ticketId) => ({ ...board(g).tickets[ticketId], complete: ticketComplete(g, index, ticketId) })),
    offer: player.offer.map((ticketId) => ({ ...board(g).tickets[ticketId] })),
    minKeep: player.minKeep,
    myTurn,
    canClaim: myTurn && g.drawn === 0 ? claimableRoutes(g, id) : [],
    canTickets: myTurn && g.drawn === 0 && g.ticketDeck.length > 0,
    canPass: myTurn && (!canAct(g, index)),
    events: g.events.filter((e) => e.private && e.player === id).slice(-5),
  };
}

module.exports = {
  MAP, MAPS, COLORS, CARS, ROUTE_POINTS, LONGEST_BONUS, MIN_PLAYERS, MAX_PLAYERS, ROUTES, TICKETS,
  createGame, keepTickets, drawMarket, drawDeck, claimRoute, drawTickets, passTurn, skipTurn,
  paymentOptions, claimableRoutes, ticketComplete, longestPath, publicView, privateView, rng,
};
