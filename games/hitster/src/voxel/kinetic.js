import { activeLineIndex } from './lrclib.js';

const smallWords = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'i', 'in', 'is', 'it', 'my', 'of', 'on', 'or', 'so', 'the', 'to', 'we', 'you', 'your']);
const clean = text => text.toLowerCase().replace(/[^\p{L}]/gu, '');

// Short, bounded phrases retain the words that have just been sung. Seeking derives
// the same frame directly from time, with no animation queue to catch up or replay.
export function kineticPhrases(words) {
  const phrases = [];
  let start = 0;
  while (start < words.length) {
    let end = start + 1;
    let letters = [...words[start].text].length;
    while (end < words.length && end - start < 4) {
      const previous = words[end - 1];
      const next = words[end];
      if (/[,.!?;:]$/.test(previous.text)) break;
      if (end - start >= 2 && (letters + [...next.text].length > 19 || next.endTime - words[start].time > 3.2)) break;
      letters += [...next.text].length;
      end++;
    }
    phrases.push({ start, end });
    start = end;
  }
  return phrases;
}

function textUnits(text) {
  return [...text].reduce((sum, character) => sum + (/[ilIjtfr.,'!]/.test(character) ? 0.30 : /[MWmw@]/.test(character) ? 0.91 : /[^\x00-\x7F]/.test(character) ? 0.95 : 0.62), 0);
}

export function kineticFrame(line, position, seed = 0) {
  if (!line?.words.length) return { key: 'rest', words: [] };
  const current = activeLineIndex(line.words, position);
  if (current < 0) return { key: 'rest', words: [] };
  const phrases = kineticPhrases(line.words);
  const phraseIndex = phrases.findIndex(phrase => current >= phrase.start && current < phrase.end);
  const phrase = phrases[phraseIndex];
  const variant = (Math.max(0, seed) + phraseIndex) % 4;
  const visible = line.words.slice(phrase.start, current + 1);
  const slots = visible.map((word, index) => {
    const isCurrent = index === visible.length - 1;
    const short = smallWords.has(clean(word.text));
    const maxSize = isCurrent ? short && word.text.length > 2 ? 156 : 226 : short ? 75 : 122;
    const size = Math.min(maxSize, 590 / Math.max(1, textUnits(word.text)));
    return { ...word, index: phrase.start + index, current: isCurrent, size, short };
  });
  const gap = slots.length > 2 ? 2 : 5;
  const rawHeight = slots.reduce((sum, word) => sum + word.size * 0.84, 0) + gap * (slots.length - 1);
  const fit = Math.min(1, 360 / rawHeight);
  let top = -rawHeight * fit / 2;
  const words = slots.map((word, index) => {
    const size = word.size * fit;
    const height = size * 0.84;
    const y = top + height / 2;
    top += height + gap * fit;
    const rotate = variant === 0 ? index % 2 ? -4 : 2 : variant === 1 ? index % 2 ? 4 : -3 : variant === 2 ? -2 : index % 2 ? 3 : -4;
    return {
      ...word, size, x: slots.length === 1 ? 0 : (index % 2 ? 13 : -13), y, rotate,
      width: textUnits(word.text) * size,
      highlight: variant === 2 && word.current,
      color: word.current ? '#ff3214' : word.short ? '#dc8d27' : '#ffad57',
    };
  });
  return { key: `${line.time}:${phrase.start}`, words, variant };
}
