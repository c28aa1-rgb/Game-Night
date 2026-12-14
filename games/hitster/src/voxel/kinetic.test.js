import test from 'node:test';
import assert from 'node:assert/strict';
import { kineticFrame, kineticPhrases } from './kinetic.js';
import { parseLrc } from './lrclib.js';

const [line] = parseLrc('[00:00]And every word comes back to you\n[00:07]Next', 10);

test('phrases partition words once, with no more than four words in a stack', () => {
  const phrases = kineticPhrases(line.words);
  assert.equal(phrases[0].start, 0);
  assert.equal(phrases.at(-1).end, line.words.length);
  phrases.forEach((phrase, index) => {
    assert.ok(phrase.end - phrase.start >= 1 && phrase.end - phrase.start <= 4);
    if (index) assert.equal(phrase.start, phrases[index - 1].end);
  });
});
test('adds words on their timestamps, retains sung words and never reveals future words', () => {
  const first = kineticFrame(line, 0);
  const second = kineticFrame(line, line.words[1].time);
  assert.equal(first.words.length, 1);
  assert.equal(second.words.length, 2);
  assert.equal(first.words[0].text, second.words[0].text);
  assert.equal(second.words.at(-1).current, true);
  assert.equal(second.words[0].current, false);
  assert.ok(second.words.every(word => word.time <= line.words[1].time));
});
test('derives the exact composition after backwards and forwards seeks', () => {
  const before = kineticFrame(line, line.words[1].time, 2);
  kineticFrame(line, 6, 2);
  assert.deepEqual(kineticFrame(line, line.words[1].time, 2), before);
  assert.equal(kineticFrame(line, -1).words.length, 0);
  assert.equal(kineticFrame(null, 3).words.length, 0);
});
test('font sizes and vertical bounds fit the composition for long and short words', () => {
  for (let i = 0; i < line.words.length; i++) {
    const frame = kineticFrame(line, line.words[i].time, i);
    assert.equal(frame.words.filter(word => word.current).length, 1);
    for (const word of frame.words) {
      assert.ok(Number.isFinite(word.size) && word.size > 0);
      assert.ok(word.width <= 591);
      assert.ok(Math.abs(word.y) + word.size * 0.42 <= 181);
    }
  }
});
test('punctuation ends a phrase and letter length affects layout', () => {
  const [punctuated] = parseLrc('[00:00]Wake up, another extraordinarilylongword\n[00:06]End', 10);
  const phrases = kineticPhrases(punctuated.words);
  assert.equal(phrases[0].end, 2);
  const long = kineticFrame(punctuated, punctuated.words[3].time);
  assert.ok(long.words.at(-1).size < 100);
});
