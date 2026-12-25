'use strict';

// Shared by the server, the phones and the TV. `count` is for one deck of
// 2–5 players; six or more play with two decks shuffled together.
const cards = {
  tap: { name: 'Defuse', count: 6, help: 'Automatically saves you from an Exploding Kitten. Hide it back in the deck.' },
  cap: { name: 'Nope', count: 5, help: 'Cancel any card or combo, even on someone else’s turn. A second Nope cancels the first.' },
  dare: { name: 'Attack', count: 4, help: 'End your turn without drawing. The next player takes two turns.' },
  pass: { name: 'Skip', count: 4, help: 'End this turn without drawing.' },
  light: { name: 'See the Future', count: 5, help: 'Secretly look at the next three cards.' },
  dig: { name: 'Shuffle', count: 4, help: 'Shuffle the deck.' },
  sip: { name: 'Favor', count: 4, help: 'Pick a player. They choose a card to give you.' },
  grape: { name: 'Tacocat', count: 4, flavor: true },
  banana: { name: 'Cattermelon', count: 4, flavor: true },
  pickle: { name: 'Hairy Potato Cat', count: 4, flavor: true },
  toast: { name: 'Beard Cat', count: 4, flavor: true },
  swamp: { name: 'Rainbow-Ralphing Cat', count: 4, flavor: true },
  shaken: { name: 'Exploding Kitten', count: 0, help: 'Use a Defuse or you’re out.' },
};
const flavorHelp = 'Does nothing alone. Play a pair, three of a kind, or five different cards.';
const order = Object.keys(cards);

// What a selection of card types does, or null if it isn't a play.
function play(types) {
  const kinds = new Set(types).size;
  if (types.length === 1) {
    const [type] = types;
    if (['dare', 'pass', 'light', 'dig'].includes(type)) return { kind: type };
    if (type === 'sip') return { kind: 'sip', target: true };
  }
  if (types.length === 2 && kinds === 1) return { kind: 'pair', target: true };
  if (types.length === 3 && kinds === 1) return { kind: 'three', target: true, want: 'hand' };
  if (types.length === 5 && kinds === 5) return { kind: 'five', want: 'discard' };
  return null;
}

module.exports = { cards, order, flavorHelp, play };
