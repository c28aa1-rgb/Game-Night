'use strict';

const cards = {
  tap: { name: 'Defuse', count: 6, help: 'Tap Defuse to save yourself, then choose where the kitten goes back. There’s no timer.' },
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
  bottom: { name: 'Draw from the Bottom', help: 'Draw the bottom card to end one turn.' },
  feral: { name: 'Feral Cat', help: 'Match any cat design in a pair or triple.' },
  alter: { name: 'Alter the Future 3x', help: 'Arrange the next three cards in secret.' },
  alter5: { name: 'Alter the Future 5x', help: 'Arrange the next five cards in secret.' },
  alterNow: { name: 'Alter the Future 3x Now', help: 'On your turn, arrange the top three cards immediately.' },
  share: { name: 'Share the Future', help: 'Arrange the next three cards. The next player sees the new order too.' },
  reverse: { name: 'Reverse', help: 'Change direction and skip one turn.' },
  bury: { name: 'Bury', help: 'Look at the top card and hide it anywhere in the pile. Ends one turn.' },
  collect: { name: 'Garbage Collection', help: 'Each living player returns a random card to the pile. Shuffle it.' },
  steal: { name: "I'll Take That", help: 'Take the next draw of a player you choose, including any kitten.' },
  mark: { name: 'Mark', help: 'Expose a random card on the table until it leaves that hand.' },
  personal: { name: 'Personal Attack', help: 'Take three turns in a row, including this one.' },
  bark: { name: 'Barking Kitten', help: 'The other holder must defuse or explode. If no one has it, the next Barking Kitten targets you.' },
  streak: { name: 'Streaking Kitten', help: 'Automatically shelter one Exploding Kitten. Both cards stay locked in your hand.' },
  implode: { name: 'Imploding Kitten', help: 'First draw flips it face up for reinsertion. Next draw eliminates the player, even with a Defuse.' },
  blind: { name: 'Curse of the Cat Butt', help: 'Hide a player’s shuffled hand until their next draw. They can draw or play a random Skip or Shuffle.' },
  pot: { name: 'Potluck', help: 'Everyone puts a random card on top, starting with you and continuing in order.' },
  tower: { name: 'Tower of Power', help: 'Shield your hand from the next theft with a random safe card from the pile.' },
  god: { name: 'Godcat', help: 'Armageddon prize. Use it to defuse one explosion.' },
  devil: { name: 'Devilcat', help: 'Armageddon penalty. Spend a life or explode.' },
  arm: { name: 'Armageddon', help: 'Challenge a player. One receives Godcat at random. The other faces Devilcat. Ends your turn.' },
  heck: { name: 'Raising Heck', help: 'Inspect the bottom card. Draw it or send it to the top and end a turn.' },
  reveal: { name: 'Reveal the Future', help: 'Show the next three cards on the table until the next move.' },
  zombie: { name: 'Zombie Kitten', help: 'Defuse and revive the most recently eliminated player, if any.' },
  deadAttack: { name: 'Attack of the Dead', help: 'Pass three turns per eliminated player. With no eliminations, skip this turn.' },
  clair: { name: 'Clairvoyance', help: 'Automatically learn where the next Zombie Kitten hides a kitten.' },
  clone: { name: 'Clone', help: 'Repeat the last single action on the discard pile. Pick any new target.' },
  deeper: { name: 'Dig Deeper', help: 'Inspect the top card. Draw it or take the second card instead.' },
  feed: { name: 'Feed the Dead', help: 'Give the last eliminated player a random card from each other living hand.' },
  grave: { name: 'Grave Robber', help: 'Shuffle one random card from each eliminated hand into the pile.' },
  now: { name: 'Shuffle Now', help: 'Shuffle immediately on your turn.' },
  shaken: { name: 'Exploding Kitten', help: 'Use a Defuse or you’re out.' },
};
for (const name of ['Zombie Cat', 'Horse Cat', 'Knight Cat', 'Mercat', 'Troll Cat', 'Cat-O-Lantern', 'De-Cat-Ipated', 'Electrocat', 'Vampire Cat']) {
  cards[name] = { name, flavor: true, textOnly: true };
}
const flavorHelp = 'Play two matching cats to pick a face-down card, or three to request a specific card.';
const order = Object.keys(cards);
const targets = ['sip', 'targeted', 'steal', 'mark', 'blind', 'arm'];
const passive = ['tap', 'cap', 'shaken', 'implode', 'streak', 'zombie', 'god', 'devil', 'clair', 'feral'];

function play(types, top) {
  const kinds = new Set(types).size;
  if (types.length === 1) {
    const type = types[0] === 'clone' ? top : types[0];
    if (!cards[type] || cards[type].flavor || passive.includes(type) || type === 'clone') return null;
    return targets.includes(type) ? { kind: type, target: true } : { kind: type };
  }
  const cats = types.filter(t => t !== 'feral');
  const match = kinds === 1 || (cats.every(t => cards[t]?.flavor) && new Set(cats).size === 1);
  if (types.length === 2 && match) return { kind: 'pair', target: true };
  if (types.length === 3 && match) return { kind: 'three', target: true, want: 'hand' };
  if (types.length === 5 && kinds === 5) return { kind: 'five', want: 'discard' };
  return null;
}

const original = { ...Object.fromEntries(order.filter(t => cards[t].count).map(t => [t, cards[t].count])), shaken: 4 };
const family = (names, n = 4) => Object.fromEntries(names.map(name => [name,n]));
// Reference sizes are the inventory totals, before adjusting for the table.
const decks = [
  { name: 'Original Edition', size: 5, description: 'A balanced mix of matching cats, tricks and narrow escapes.', counts: original },
  { name: 'Party Pack', size: 10, description: 'Target rivals, draw from below and rearrange the future.', counts: {
    shaken:9, tap:10, alter:6, dare:5, bottom:7, sip:6, feral:6, cap:9, light:6, dig:6, pass:10, targeted:5,
    ...family(['toast','banana','pickle','swamp','grape'],7) } },
  { name: 'Recipes for Disaster', size: 7, description: 'A long game with risky draws, extra lives and surprise reversals.', counts: {
    shaken:6, implode:4, streak:1, bark:2, tap:8, alter:3, alterNow:2, dare:6, bury:4, bomb:1, bottom:3, feral:6,
    collect:2, steal:4, mark:4, cap:8, personal:4, reverse:5, light:6, vision:3, share:4, dig:5, pass:5,
    superSkip:2, swap:3, targeted:4, ...family(['toast','swamp','grape','Zombie Cat']) } },
  { name: 'Good vs. Evil', size: 5, description: 'Challenge another player for Godcat. Devilcat awaits the loser.', counts: {
    shaken:4, tap:6, god:1, devil:1, arm:3, dare:2, sip:4, feral:4, cap:5, heck:2, reveal:3, dig:2, targeted:2,
    ...family(['Horse Cat','Knight Cat','Mercat','Troll Cat']) } },
  { name: 'Zombie Kittens', size: 5, description: 'An eliminated player can come back when someone defuses.', counts: {
    shaken:4, zombie:5, dare:2, deadAttack:3, clair:2, clone:3, deeper:4, sip:3, feed:2, grave:1, cap:5, light:4,
    now:2, pass:3, superSkip:2, ...family(['Cat-O-Lantern','De-Cat-Ipated','Electrocat','Vampire Cat']) } },
  { name: 'Two-Player Edition', size: 2, description: 'A compact two-seat mix with three cat designs. Scales up for larger tables.', counts: {
    shaken:1, tap:3, dare:2, sip:3, cap:3, light:3, dig:2, pass:3, toast:4, swamp:4, grape:4 } },
  { name: 'Cat Burglar Edition', size: 5, description: 'Original distribution with the standard scans. No physical accessories.', counts: original },
  { name: 'NSFW Edition', size: 5, description: 'Original distribution. Uses the same family-friendly cat scans.', counts: original },
  { name: 'Crossfire', size: 5, description: 'House mix with extra attacks.', counts:{...original, targeted:4, superSkip:3, dare:6} },
  { name: 'Crystal Ball', size: 5, description: 'House mix with more ways to predict the next draw.', counts:{...original, vision:3, swap:4, light:6} },
  { name: 'Total Chaos', size: 5, description: 'House mix with five extra actions.', counts:{...original, targeted:3, superSkip:3, vision:2, swap:3, bomb:1} },
];
const expansions = [
  { name:'Imploding Kittens', counts:{implode:1, alter:4, bottom:4, feral:4, reverse:4, targeted:3} },
  { name:'Streaking Kittens', counts:{shaken:1, streak:1, alter5:1, bomb:1, blind:2, collect:1, mark:3, vision:1, superSkip:1, swap:3} },
  { name:'Barking Kittens', counts:{bark:2, alterNow:2, bury:2, steal:4, personal:4, pot:2, share:2, superSkip:1, tower:1} },
];

function composition(index = 0, players, packs = 0) {
  const { size, counts } = decks[index];
  const result = Object.fromEntries(order.map(t => [t,0]));
  // Apportion regular cards by weight. Preserve playable pairs and at least one
  // of each action. Reserve seven safe draws per seat plus a playable pile.
  const fixed = ['shaken','tap','zombie','streak','implode','god','devil','bark'];
  const pool = Object.keys(counts).filter(t => !fixed.includes(t));
  const weight = pool.reduce((sum,t) => sum + counts[t],0);
  // Keep a substantial pile after the eight-card opening hands at big tables.
  const reserve = 8 + 12 * Math.max(0, players - 5);
  const target = Math.max(7 * players + reserve, Math.round(weight * (players + 1) / (size + 1)));
  let left = target;
  for (const t of pool) {
    result[t] = cards[t].flavor ? 2 : 1;
    left -= result[t];
  }
  while (left-- > 0) {
    const deficit = t => target * counts[t] / weight - result[t];
    result[pool.reduce((a,b) => deficit(a) >= deficit(b) ? a : b)]++;
  }
  for (const t of fixed) result[t] = counts[t] || 0;
  result.shaken = players - 1;
  if (counts.zombie) result.zombie = players;
  else result.tap = players + (counts === original && players <= 3 ? 2 : Math.round((counts.tap - size) * players / size));
  result.implode = Math.min(result.implode, players - 1);
  expansions.forEach(({ counts: extra }, i) => {
    if (!(packs & (1 << i))) return;
    // Use the supplied pack at five seats. Scale repeated actions with the
    // table while keeping one-off cards and linked kittens together.
    for (const [type, n] of Object.entries(extra)) {
      result[type] += fixed.includes(type) || n === 1 ? n : Math.round(n * (players + 1) / 6);
    }
  });
  return result;
}

module.exports = { decks, expansions, composition, cards, order, flavorHelp, play };
