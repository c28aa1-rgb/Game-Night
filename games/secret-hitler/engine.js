'use strict';
const { shuffle, turn } = require('../party/turn');

function start(g) {
  // Role assignment is independent of the public director rotation.
  g.spies = shuffle(g.ids).slice(0, g.ids.length >= 8 ? 3 : 2);
  g.light = g.dark = g.rejected = 0;
  g.log = [];
  g.reports = {};
  g.ready = {};
  turn(g, 'brief');
}

function nominate(g) {
  g.director = g.ids[(g.round - 1) % g.ids.length];
  g.operator = g.advice = g.result = null;
  g.ballots = {};
  turn(g, 'nominate');
}

function resolve(g, result) {
  g.result = result;
  if (result === 'light') g.light++;
  if (['dark', 'deadlock'].includes(result)) g.dark++;
  g.log.push({ director: g.director, operator: g.operator, result, ballots: g.ballots });
  turn(g, 'report');
}

function election(g) {
  const yes = Object.values(g.ballots).filter(Boolean).length;
  if (yes <= g.ids.length / 2) {
    g.rejected++;
    if (g.rejected < 2) return resolve(g, 'rejected');
    g.rejected = 0;
    return resolve(g, 'deadlock');
  }
  g.rejected = 0;
  g.safe = shuffle(['North', 'South'])[0];
  turn(g, 'signal');
}

function transmit(g, channel) {
  const witness = shuffle(g.ids.filter(id => id !== g.director && id !== g.operator))[0];
  // Only one independent listener learns whether the director changed the signal.
  (g.reports[witness] ||= []).push({ round: g.round, followed: channel === g.advice });
  resolve(g, channel === g.safe ? 'light' : 'dark');
}

function advance(g) {
  switch (g.phase) {
    case 'brief': return nominate(g);
    case 'nominate': return resolve(g, 'missed');
    case 'ballot': return election(g);
    case 'signal':
    case 'route': return resolve(g, 'missed');
    case 'report':
      if (Math.max(g.light, g.dark) === 3) {
        g.winners = g.ids.filter(id => g.spies.includes(id) === (g.dark === 3));
        return turn(g, 'end');
      }
      g.round++;
      return nominate(g);
  }
}

function submit(g, id, { nominee, yes, channel }) {
  if (g.phase === 'brief' && !g.ready[id]) {
    g.ready[id] = true;
    if (g.ids.every(p => g.ready[p])) nominate(g);
  } else if (g.phase === 'nominate' && id === g.director) {
    if (!g.ids.includes(nominee) || id === nominee || nominee === g.log.at(-1)?.operator) return 'Choose another eligible operator.';
    g.operator = nominee;
    turn(g, 'ballot');
  } else if (g.phase === 'ballot' && !(id in g.ballots) && typeof yes === 'boolean') {
    g.ballots[id] = yes;
    if (Object.keys(g.ballots).length === g.ids.length) election(g);
  } else if (['North', 'South'].includes(channel) && g.phase === 'signal' && g.operator === id) {
    g.advice = channel;
    turn(g, 'route');
  } else if (['North', 'South'].includes(channel) && g.phase === 'route' && g.director === id) {
    transmit(g, channel);
  } else return 'This is not your decision.';
}

function view(g, me) {
  const spy = g.spies.includes(me);
  return {
    light: g.light, dark: g.dark, rejected: g.rejected, log: g.log, result: g.result,
    director: g.director, operator: g.operator, spyCount: g.spies.length,
    ready: Object.keys(g.phase === 'brief' ? g.ready : g.ballots),
    ballots: ['signal', 'route'].includes(g.phase) ? g.ballots : undefined,
    ...(me && {
      spy, reports: g.reports[me] || [], vote: g.ballots?.[me],
      safe: g.phase === 'signal' && me === g.operator ? g.safe : undefined,
      advice: g.phase === 'route' && me === g.director ? g.advice : undefined,
    }),
    spies: spy || g.phase === 'end' ? g.spies : undefined,
  };
}
module.exports = { min: 5, max: 10, start, submit, advance, view };
