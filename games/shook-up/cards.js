'use strict';

// Shared by the server, the phones and the TV. `count` is for one deck of
// 2–5 players; six or more play with two decks shuffled together.
const cards = {
  tap: { name: 'Tap Tap', count: 6, help: 'Saves you from a shaken can. Used automatically.' },
  cap: { name: 'Cap It', count: 5, help: 'Cancel any card or combo, even on someone else’s turn. A second Cap It cancels the first.' },
  dare: { name: 'Double Dare', count: 4, help: 'End your turn without grabbing a can. The next player takes two turns.' },
  pass: { name: 'Not Thirsty', count: 4, help: 'End this turn without grabbing a can.' },
  light: { name: 'Flashlight', count: 5, help: 'Secretly look at the next three cans.' },
  dig: { name: 'Dig Around', count: 4, help: 'Shuffle the cooler.' },
  sip: { name: 'Bum a Sip', count: 4, help: 'Pick a player. They choose a card to give you.' },
  grape: { name: 'Gravel Grape', count: 4, flavor: true },
  banana: { name: 'Banana Static', count: 4, flavor: true },
  pickle: { name: 'Pickle Lime', count: 4, flavor: true },
  toast: { name: 'Burnt Toast', count: 4, flavor: true },
  swamp: { name: 'Swamp Melon', count: 4, flavor: true },
  shaken: { name: 'Shaken Can', count: 0, help: 'Tap it down or you’re out.' },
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
