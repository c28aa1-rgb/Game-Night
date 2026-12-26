'use strict';

// Shared by the server, the phones and the TV. `share` is how common an action
// card is next to the others; deck() turns that into counts for a group.
const cards = {
  tap: { name: 'Tap Tap', help: 'Saves you from a shaken can. Used automatically.' },
  cap: { name: 'Cap It', share: 5, help: 'Cancel any card or combo, even on someone else’s turn. A second Cap It cancels the first.' },
  dare: { name: 'Double Dare', share: 4, help: 'End your turn without grabbing a can. The next player takes two turns.' },
  pass: { name: 'Not Thirsty', share: 4, help: 'End this turn without grabbing a can.' },
  light: { name: 'Flashlight', share: 5, help: 'Secretly look at the next three cans.' },
  dig: { name: 'Dig Around', share: 4, help: 'Shuffle the cooler.' },
  sip: { name: 'Bum a Sip', share: 4, help: 'Pick a player. They choose a card to give you.' },
  grape: { name: 'Gravel Grape', flavor: true },
  banana: { name: 'Banana Static', flavor: true },
  pickle: { name: 'Pickle Lime', flavor: true },
  toast: { name: 'Burnt Toast', flavor: true },
  swamp: { name: 'Swamp Melon', flavor: true },
  shaken: { name: 'Shaken Can', help: 'Tap it down or you’re out.' },
};
const flavorHelp = 'Does nothing alone. Play a pair, three of a kind, or five different cards.';
const order = Object.keys(cards);

const HAND = 7;
// The deck grows with the group: seven cards each, then enough left in the
// cooler for a few trips around the table. Small groups get fewer flavors, not
// fewer of each, so pairs and threes still turn up.
function deck(players) {
  const flavors = order.filter(type => cards[type].flavor).slice(0, Math.min(5, players + 1));
  const actions = order.filter(type => cards[type].share);
  const size = 9 * players + 8;
  const each = Math.max(4, Math.round(size * .44 / flavors.length));
  const counts = Object.fromEntries(flavors.map(type => [type, each]));
  // Share out the rest, giving leftovers to whoever was rounded down furthest.
  const rest = size - each * flavors.length;
  const total = actions.reduce((sum, type) => sum + cards[type].share, 0);
  const exact = type => rest * cards[type].share / total;
  for (const type of actions) counts[type] = Math.floor(exact(type));
  const missing = rest - actions.reduce((sum, type) => sum + counts[type], 0);
  [...actions].sort((a, b) => exact(b) % 1 - exact(a) % 1).slice(0, missing).forEach(type => counts[type]++);
  // Everyone is dealt a Tap Tap and a few more go in the cooler. There is
  // always one shaken can fewer than there are players.
  return { ...counts, tap: players + (players < 8 ? 2 : 3), shaken: players - 1 };
}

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

module.exports = { cards, order, flavorHelp, play, deck, HAND };
