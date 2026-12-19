'use strict';

const { isKnownAnswer } = require('./word-confidence');

const numeric = /^-?\d+(?:\.\d+)?$/;
const numbers = new Map('zero one two three four five six seven eight nine ten eleven twelve'
  .split(' ').map((name, i) => [name, String(i)]));

// Only whole answers are interchangeable. Don't turn "chocolate ice cream"
// into "chocolate" or a particular breed into "dog".
const aliases = new Map([
  ['t v', 'tv'], ['television', 'tv'], ['tv remote', 'remote control'],
  ['cell phone', 'phone'], ['cellphone', 'phone'], ['mobile phone', 'phone'],
  ['sofa', 'couch'], ['automobile', 'car'], ['aeroplane', 'airplane'],
  ['movie theatre', 'cinema'], ['movie theater', 'cinema'],
  ['icecream', 'ice cream'], ['peanutbutter', 'peanut butter'],
  ['wi fi', 'wifi'], ['videogame', 'video game'],
]);

function surface(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLocaleLowerCase('en-US')
    .replace(/[’']/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}\p{Extended_Pictographic}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:a|an|the)\s+/, '');
}

function normalizeAnswer(value) {
  const answer = surface(value);
  // Avoid stripping the s from words such as "news", or turning "cookies"
  // into "cooky". Leave uncertain plurals for the semantic check.
  if (!/^[a-z]{3,}s$/.test(answer) || /(?:ss|us|is|ous|news|glasses|pants|shorts|chips|fries)$/.test(answer)) return answer;
  if (/^(mon|tues|wednes|thurs|fri|satur|sun)days$/.test(answer)) return answer.slice(0, -1);
  const candidates = [answer.slice(0, -1)];
  if (/ies$/.test(answer)) candidates.push(answer.slice(0, -3) + 'y');
  if (/(?:ch|sh|x|z|ss)es$/.test(answer)) candidates.unshift(answer.slice(0, -2));
  else if (/[so]es$/.test(answer)) candidates.push(answer.slice(0, -2));
  return candidates.find(isKnownAnswer) || answer;
}

function questionKey(answer, question) {
  const key = aliases.get(answer) || answer;
  if (/\b(number|how many)\b/i.test(question)) {
    const unit = question.match(/how many (\w+)s\b/i)?.[1]?.toLowerCase();
    const count = key.replace(/^number /, '').replace(/ (\w+)$/, (suffix, word) =>
      unit && (word === unit || word === unit + 's') ? '' : suffix);
    if (numbers.has(count)) return numbers.get(count);
    if (/^\d+$/.test(count)) return count.replace(/^0+(?=\d)/, '');
  }
  if (/\bpizza topping/i.test(question) && key.endsWith(' pizza')) return normalizeAnswer(key.slice(0, -6));
  if (/ice cream flavou?r/i.test(question)) return key.replace(/ ice ?cream$/, '');
  if (/\btime\b/i.test(question)) return key.replace(/^(\d+) (am|pm)$/, '$1$2');
  if (/\b(place|pet|animal|room)\b/i.test(question) && key.startsWith('my ')) {
    const noun = normalizeAnswer(key.slice(3));
    return aliases.get(noun) || noun;
  }
  if (/\bseason\b/i.test(question) && key === 'autumn') return 'fall';
  if (/\bchore\b/i.test(question)) {
    if (/^(?:(?:doing|washing|cleaning) (?:the )?)?dish(?:es)?$/.test(key)) return 'dishes';
    if (/^(?:doing|washing) (?:the )?laundry$/.test(key)) return 'laundry';
  }
  if (/\btoast\b/i.test(question) && key === 'pb') return 'peanut butter';
  return key;
}

// Only fix a typo toward a word someone actually submitted. Accept a
// missing/extra letter or a swapped pair, never a generic similarity score.
function oneSlip(a, b) {
  if (a.length > b.length) return oneSlip(b, a);
  if (a.length < 4 || b.length - a.length > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (b.length > a.length) return a.slice(i) === b.slice(i + 1);
  return i + 1 < a.length && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}

function buildGroups(room) {
  const question = room.currentQuestion?.text || '';
  const entries = Array.from(room.submissions, ([playerId, rawAnswer]) => ({
    playerId, rawAnswer, word: surface(rawAnswer),
  }));
  const words = [...new Set(entries.map(e => e.word).filter(word => /^[a-z]{4,}$/.test(word)))];
  const known = words.filter(isKnownAnswer);
  const corrections = new Map();
  for (const word of words) {
    if (isKnownAnswer(word)) continue;
    const targets = known.filter(candidate => oneSlip(word, candidate));
    if (targets.length === 1) corrections.set(word, targets[0]);
  }

  const groups = new Map();
  for (const { playerId, rawAnswer, word } of entries) {
    const corrected = corrections.get(word);
    const value = corrected || rawAnswer;
    // Preserve signs and decimal points on numbers (e.g. 1.5 vs 15).
    const canonical = numeric.test(value) ? value.replace(/^0+(?=\d)/, '')
      : questionKey(normalizeAnswer(value), question) || rawAnswer.toLowerCase();
    if (!groups.has(canonical)) {
      groups.set(canonical, { id: 'herd-' + (groups.size + 1), canonical, answers: [] });
    }
    const group = groups.get(canonical);
    group.answers.push({ playerId, rawAnswer });
    // Prefer a clean spelling even when the typo was submitted first.
    if (!corrected) group.example ??= rawAnswer;
  }
  return [...groups.values()];
}

function needsSemanticReview(groups) {
  return groups.length > 1 && !groups.every(group => numeric.test(group.canonical));
}

module.exports = { normalizeAnswer, buildGroups, needsSemanticReview, numeric };
