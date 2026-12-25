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
  superSkip: { name: 'Super Skip', count: 0, help: 'End all your remaining turns without drawing.' },
  targeted: { name: 'Targeted Attack', count: 0, help: 'Choose who takes two turns. Any attacks still owed carry over.' },
  swap: { name: 'Swap Top and Bottom', count: 0, help: 'Switch the top and bottom cards of the draw pile.' },
  vision: { name: 'See the Future 5x', count: 0, help: 'Privately look at the next five cards.' },
  bomb: { name: 'Catomic Bomb', count: 0, help: 'Shuffle the safe cards and put all the kittens on top. End one turn without drawing.' },
  shaken: { name: 'Exploding Kitten', count: 0, help: 'Use a Defuse or you’re out.' },
};
const flavorHelp = 'Does nothing alone. Play a pair, three of a kind, or five different cards.';
const order = Object.keys(cards);

// What a selection of card types does, or null if it isn't a play.
function play(types) {
  const kinds = new Set(types).size;
  if (types.length === 1) {
    const [type] = types;
    if (['dare', 'pass', 'light', 'dig', 'superSkip', 'swap', 'vision', 'bomb'].includes(type)) return { kind: type };
    if (type === 'sip' || type === 'targeted') return { kind: type, target: true };
  }
  if (types.length === 2 && kinds === 1) return { kind: 'pair', target: true };
  if (types.length === 3 && kinds === 1) return { kind: 'three', target: true, want: 'hand' };
  if (types.length === 5 && kinds === 5) return { kind: 'five', want: 'discard' };
  return null;
}

// House presets. The preview and the server use the same counts, including the deal.
const decks = [
  { name: 'Classic', description: 'The original mix of actions and matching cats.', counts: {} },
  { name: 'Crossfire', description: 'Choose who goes next and dodge stacked attacks.', counts: { targeted: 4, superSkip: 3, dare: 6 } },
  { name: 'Crystal Ball', description: 'Look five cards ahead and swap the ends of the pile.', counts: { vision: 3, swap: 4, light: 6 } },
  { name: 'Total Chaos', description: 'All five extra actions, including the Catomic Bomb.', counts: { targeted: 3, superSkip: 3, vision: 2, swap: 3, bomb: 1 } },
];
function composition(index = 0, players) {
  const sets = players > 5 ? 2 : 1;
  const counts = Object.fromEntries(order.map(type => [type, (decks[index].counts[type] ?? cards[type].count) * sets]));
  if (players <= 3) counts.tap = players + 2;
  counts.shaken = players - 1;
  return counts;
}

module.exports = { decks, composition, cards, order, flavorHelp, play };
