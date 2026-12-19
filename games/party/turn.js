'use strict';

function shuffle(items) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// A monotonically increasing turn keeps double taps from voting in the next ballot.
function turn(game, phase, seconds = 0) {
  game.turn++;
  game.phase = phase;
  game.deadline = seconds ? Date.now() + seconds * 1000 : null;
}

function finish(game) {
  const best = Math.max(...Object.values(game.scores));
  game.winners = game.ids.filter(id => game.scores[id] === best);
  turn(game, 'end');
}

function text(value, limit) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, limit) : '';
}

module.exports = { shuffle, turn, finish, text };
