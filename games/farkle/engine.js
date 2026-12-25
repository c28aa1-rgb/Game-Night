'use strict';

const { randomInt } = require('node:crypto');
const { turn, finish } = require('../party/turn');
const { goal, opening, score, scoring } = require('./rules');

// The next six dice are thrown in advance and kept on the server, so a host
// who undoes a roll gets the same dice back instead of a second chance.
const luck = () => Array.from({ length: 6 }, () => randomInt(1, 7));

// `dice` always holds all six: `kept` ones are out of play until hot dice,
// `picked` ones are what the player has selected from the current roll.
function begin(g, id) {
  g.active = id;
  g.dice = Array.from({ length: 6 }, (_, i) => ({ face: i + 1, kept: false }));
  g.picked = [];
  g.pot = 0;
  g.hot = false;
  g.result = null;
  turn(g, 'ready');
}

function start(g) {
  g.scores = Object.fromEntries(g.ids.map(id => [id, 0]));
  g.last = null;
  g.rolls = 0;
  g.luck = luck();
  begin(g, g.ids[0]);
}

function roll(g) {
  g.hot = g.dice.every(d => d.kept);
  if (g.hot) for (const d of g.dice) d.kept = false;
  const live = g.dice.filter(d => !d.kept);
  live.forEach((d, i) => { d.face = g.luck[i]; });
  g.luck = luck();
  g.picked = [];
  g.rolls++;
  if (scoring(live.map(d => d.face)).length) return turn(g, 'pick');
  g.result = { id: g.active, lost: g.pot };
  g.pot = 0;
  // The dice tumble for a second and a half before anyone sees the farkle.
  turn(g, 'farkle', 6);
}

const canBank = (g, id, pot) => g.scores[id] > 0 || pot >= opening;

function submit(g, id, { action, keep }) {
  if (id !== g.active) return 'Wait for your turn.';
  if (g.phase === 'ready') return action === 'roll' ? roll(g) : 'Roll the dice first.';
  if (g.phase !== 'pick') return 'Wait for the next turn.';
  if (!Array.isArray(keep) || keep.length > 6 || new Set(keep).size !== keep.length ||
      !keep.every(i => Number.isInteger(i) && g.dice[i] && !g.dice[i].kept)) return 'Choose dice from this roll.';
  // Shown on the TV while the player makes up their mind.
  if (action === 'pick') {
    g.picked = keep;
    return;
  }
  const { points } = score(keep.map(i => g.dice[i].face));
  if (!points) return 'Every die you keep has to score.';
  if (action === 'roll') {
    for (const i of keep) g.dice[i].kept = true;
    g.pot += points;
    return roll(g);
  }
  if (action === 'bank') {
    const pot = g.pot + points;
    if (!canBank(g, id, pot)) return 'Your first bank needs at least ' + opening + ' points.';
    for (const i of keep) g.dice[i].kept = true;
    g.picked = [];
    g.pot = pot;
    g.scores[id] += pot;
    // The first player over the line gives everyone else one more turn.
    const triggered = !g.last && g.scores[id] >= goal;
    if (triggered) g.last = id;
    g.result = { id, banked: pot, triggered };
    return turn(g, 'banked', triggered ? 6 : 4);
  }
  return 'Roll or bank.';
}

function advance(g) {
  if (g.phase === 'end') return;
  // From a live turn this is the host passing over someone who has left.
  // They lose what they had not banked.
  const at = g.ids.indexOf(g.active);
  const next = g.ids[(at + 1) % g.ids.length];
  if (next === g.last) return finish(g);
  if (at + 1 === g.ids.length) g.round++;
  begin(g, next);
}

function view(g) {
  const { ids, active, dice, picked, pot, hot, result, last, rolls } = g;
  return { ids, active, dice, picked, pot, hot, result, last, rolls };
}

module.exports = { min: 2, max: 10, start, submit, advance, view };
