'use strict';

// Shared by the server and the phones, so a phone can price a selection
// before it is sent.
const goal = 10000;
const opening = 500;
// How long thrown dice tumble, in milliseconds. Nobody is told the outcome sooner.
const tumble = 1500;

const names = ['', 'ones', 'twos', 'threes', 'fours', 'fives', 'sixes'];
const kinds = { 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six' };
const flat = { 4: 1000, 5: 2000, 6: 3000 };

const count = dice => dice.reduce((tally, d) => { tally[d]++; return tally; }, [0, 0, 0, 0, 0, 0, 0]);

// Combinations that need all six dice.
function sweep(tally) {
  const groups = tally.filter(Boolean).sort().join('');
  if (groups === '111111') return { label: 'Straight', points: 1500 };
  if (groups === '33') return { label: 'Two triplets', points: 2500 };
  // Four of a kind with a pair also counts as three pairs.
  if (groups === '222' || groups === '24') return { label: 'Three pairs', points: 1500 };
  return null;
}

// What a set of dice is worth. Every die has to earn its place: one that
// scores nothing makes the whole selection worth 0.
function score(dice) {
  const tally = count(dice);
  const all = dice.length === 6 && sweep(tally);
  if (all) return { points: all.points, parts: [all] };
  const parts = [];
  for (let face = 1; face <= 6; face++) {
    const n = tally[face];
    if (!n) continue;
    if (n >= 3) {
      parts.push({ label: kinds[n] + ' ' + names[face],
        points: flat[n] || (face === 1 ? 300 : face * 100) });
    } else if (face === 1 || face === 5) {
      parts.push({ label: n === 2 ? 'Two ' + names[face] : face === 1 ? 'One' : 'Five',
        points: n * (face === 1 ? 100 : 50) });
    } else return { points: 0, parts: [] };
  }
  return { points: parts.reduce((sum, part) => sum + part.points, 0), parts };
}

// Positions of every die that can score, or [] for a farkle.
function scoring(dice) {
  const tally = count(dice);
  if (dice.length === 6 && sweep(tally)) return dice.map((_, i) => i);
  return dice.flatMap((d, i) => d === 1 || d === 5 || tally[d] >= 3 ? [i] : []);
}

// The dice one tap picks up. Ones and fives stand alone; anything else only
// scores with its whole group.
function group(dice, at) {
  const face = dice[at];
  if (face === 1 || face === 5) return [at];
  const same = dice.flatMap((d, i) => d === face ? [i] : []);
  if (same.length >= 3) return same;
  return scoring(dice).includes(at) ? dice.map((_, i) => i) : [];
}

module.exports = { goal, opening, tumble, score, scoring, group };
