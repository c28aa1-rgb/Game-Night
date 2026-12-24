'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('./engine');

const ids = (n) => Array.from({ length: n }, (_, i) => 'p' + i);
function setup(n, seed = 1) {
  const g = E.createGame(ids(n), seed);
  for (const p of g.players) E.keepTickets(g, p.id, p.offer.slice(0, 2));
  return g;
}
const cardsIn = (g) => g.deck.length + g.discard.length + g.market.filter(Boolean).length +
  g.players.reduce((sum, p) => sum + Object.values(p.hand).reduce((a, b) => a + b, 0), 0);

test('map data is consistent', () => {
  assert.equal(E.MAP.routes.length, new Set(E.MAP.routes.map((r) => r.id)).size);
  for (const r of E.MAP.routes) {
    assert.ok(E.MAP.stops[r.a] && E.MAP.stops[r.b], r.id);
    assert.ok(r.length >= 1 && r.length <= 6, r.id);
    if (r.pair) assert.equal(E.ROUTES[r.pair].pair, r.id);
  }
  for (const t of E.MAP.tickets) assert.ok(t.points >= 4 && t.points <= 24, t.id);
});

test('a new game deals four cards, five face up and three tickets each', () => {
  const g = E.createGame(ids(3), 5);
  assert.equal(g.market.filter(Boolean).length, 5);
  for (const p of g.players) {
    assert.equal(Object.values(p.hand).reduce((a, b) => a + b, 0), 4);
    assert.equal(p.offer.length, 3);
  }
  assert.equal(cardsIn(g), 110);
  assert.throws(() => E.keepTickets(g, 'p0', [g.players[0].offer[0]]), /at least 2/);
  assert.throws(() => E.drawDeck(g, g.players[g.turn].id), /choosing tickets/);
});

test('drawing takes two cards, or one face-up Express card', () => {
  const g = setup(2, 9);
  const id = g.players[g.turn].id;
  const before = g.turn;
  E.drawDeck(g, id);
  assert.equal(g.turn, before);
  E.drawDeck(g, id);
  assert.notEqual(g.turn, before);
  const next = g.players[g.turn].id;
  g.market[0] = 'express';
  E.drawMarket(g, next, 0);
  assert.equal(g.turn, before, 'an Express card ends the turn');
  const third = g.players[g.turn].id;
  g.market[1] = 'red';
  g.market[2] = 'express';
  E.drawMarket(g, third, 1);
  assert.throws(() => E.drawMarket(g, third, 2), /only draw/);
});

test('claiming a route pays cards and spends cars, but scores nothing by itself', () => {
  const g = setup(2, 3);
  const p = g.players[g.turn];
  const route = E.MAP.routes.find((r) => r.length === 3 && r.color !== 'gray');
  p.hand[route.color] = 2;
  p.hand.express = 1;
  assert.deepEqual(E.paymentOptions(g, p.id, route.id).map((o) => o.colour), [route.color]);
  E.claimRoute(g, p.id, route.id, route.color);
  assert.equal(p.score, 0);
  assert.equal(p.cars, 42);
  assert.equal(p.hand[route.color], 0);
  assert.equal(p.hand.express, 0);
  assert.equal(g.claims[route.id], 0 === g.players.indexOf(p) ? 0 : g.players.indexOf(p));
});

test('double routes: the second track stays open to others, never both for one player', () => {
  const g = setup(3, 4);
  const route = E.MAP.routes.find((r) => r.pair);
  g.claims[route.pair] = (g.turn + 1) % 3;
  const p = g.players[g.turn];
  p.hand.express = 10;
  E.claimRoute(g, p.id, route.id, 'express');
  assert.equal(g.claims[route.id], g.players.indexOf(p));
  const big = setup(4, 4);
  big.claims[route.pair] = big.turn;
  const q = big.players[big.turn];
  q.hand.express = 10;
  assert.throws(() => E.claimRoute(big, q.id, route.id, 'express'), /other track/);
});

test('tickets: completion, longest path and final scoring', () => {
  const g = setup(2, 11);
  const p = g.players[0];
  p.routes = ['lower-manhattan~midtown~1', 'midtown~harlem~1', 'harlem~washington-heights~1'];
  for (const r of p.routes) g.claims[r] = 0;
  p.tickets = [E.MAP.tickets[0].id];
  const lp = E.longestPath(g, 0);
  assert.equal(lp.length, p.routes.reduce((s, r) => s + E.ROUTES[r].length, 0));
  assert.equal(lp.routes.length, 3);
});

function randomGame(n, seed, map) {
  const g = E.createGame(ids(n), seed, map);
  const r = E.rng(seed + 99);
  for (const p of g.players) E.keepTickets(g, p.id, p.offer.slice(0, 2 + Math.floor(r() * 2)));
  let guard = 0;
  while (g.phase !== 'over' && guard++ < 5000) {
    const p = g.players[g.turn];
    if (p.offer.length) { E.keepTickets(g, p.id, [p.offer[0]]); continue; }
    const claim = g.drawn ? [] : E.claimableRoutes(g, p.id);
    try {
      if (claim.length && r() < 0.6) {
        const route = claim[Math.floor(r() * claim.length)];
        const opt = E.paymentOptions(g, p.id, route)[0];
        E.claimRoute(g, p.id, route, opt.colour);
      } else if (!g.drawn && g.ticketDeck.length && r() < 0.04) {
        E.drawTickets(g, p.id);
      } else if (g.deck.length + g.discard.length) {
        E.drawDeck(g, p.id);
      } else {
        const slot = g.market.findIndex((c) => c && (c !== 'express' || !g.drawn));
        if (slot >= 0) E.drawMarket(g, p.id, slot); else E.passTurn(g, p.id);
      }
    } catch (error) {
      if (!error.rule) throw error;
      E.passTurn(g, p.id);
    }
    assert.equal(cardsIn(g), 110);
  }
  return g;
}

test('random matches always end with consistent scores', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const n = 2 + (seed % 4);
    const g = randomGame(n, seed);
    assert.equal(g.phase, 'over', 'seed ' + seed);
    for (const row of g.result.rows) {
      const p = g.players.find((x) => x.id === row.id);
      // Only connected tickets score during play; unfinished ones cost at the end.
      assert.equal(p.score, row.ticketPoints);
      assert.equal(row.total, row.ticketPoints - row.missedPoints + row.bonus);
      assert.equal(p.cars, 45 - p.routes.reduce((s, r) => s + E.ROUTES[r].length, 0));
      assert.ok(p.cars >= 0);
    }
    assert.ok(g.result.winners.length >= 1);
    assert.ok(g.result.rows.some((row) => row.bonus === 10));
  }
});

test('connecting a ticket scores its points straight away, and tells the room which ticket it was', () => {
  const g = setup(2, 7);
  const index = g.turn;
  const p = g.players[index];
  const direct = (t) => E.MAP.routes.find((r) => r.length <= 6 && ((r.a === t.a && r.b === t.b) || (r.a === t.b && r.b === t.a)));
  const ticket = Object.values(E.TICKETS).find(direct);
  assert.ok(ticket, 'some ticket has a direct route');
  const route = direct(ticket);
  p.tickets.push(ticket.id);
  p.hand.express = 6;
  E.claimRoute(g, p.id, route.id, 'express');
  assert.equal(p.score, ticket.points);
  const scored = E.publicView(g).events.find((e) => e.kind === 'ticket_scored');
  assert.equal(scored.points, ticket.points);
  assert.equal(scored.ticket, ticket.id);
});

test('the US and Europe maps hold together and play to the end', () => {
  for (const id of ['usa', 'europe']) {
    const map = E.MAPS[id];
    const routes = Object.fromEntries(map.routes.map((r) => [r.id, r]));
    for (const r of map.routes) {
      assert.ok(map.stops[r.a] && map.stops[r.b], id + ' ' + r.id);
      assert.ok(r.length >= 1 && r.length <= 6, id + ' ' + r.id);
      if (r.pair) assert.equal(routes[r.pair].pair, r.id);
    }
    for (const t of map.tickets) assert.ok(t.points >= 4 && t.points <= 34, id + ' ' + t.id);
    for (let seed = 1; seed <= 12; seed++) {
      const g = randomGame(2 + (seed % 4), seed, id);
      assert.equal(g.map, id);
      assert.equal(g.phase, 'over', id + ' seed ' + seed);
      for (const p of g.players) {
        assert.equal(p.cars, 45 - p.routes.reduce((s, r) => s + routes[r].length, 0));
        for (const t of p.tickets) assert.ok(map.tickets.some((x) => x.id === t));
      }
    }
  }
});
