import { alignEstimates, inferPulse } from './rhythm.js';

const reducedWords = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'i', 'in', 'is', 'it', 'of', 'on', 'or', 'the', 'to', 'we', 'you', 'your']);
const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

export function vocalWeight(text) {
  const letters = text.toLowerCase().replace(/[^\p{L}]/gu, '');
  if (!letters) return 0.5;
  if (reducedWords.has(letters)) return 0.6;
  // A syllable approximation avoids spelling length giving one-syllable words
  // such as "stressed" several times as much time as "out".
  if (/[^a-z]/.test(letters)) return Math.max(1, [...letters].length * 0.6);
  let syllables = (letters.match(/[aeiouy]+/g) || []).length;
  if (letters.length >= 3 && /[^aeiouy]e$/.test(letters) && !/[^aeiouy]le$/.test(letters)) syllables--;
  if (letters.length > 4 && /[^td]ed$/.test(letters)) syllables--;
  return Math.max(1, syllables) + (/[,:;]$/.test(text) ? 0.15 : 0);
}

export function distributeWords(tokens, start, end) {
  const weights = tokens.map(vocalWeight);
  const total = weights.reduce((sum, value) => sum + value, 0);
  let cursor = start;
  return tokens.map((text, index) => {
    const time = cursor;
    cursor = index === tokens.length - 1 ? end : cursor + Math.max(0, end - start) * weights[index] / total;
    return { text, time, endTime: cursor };
  });
}

function anchoredWords(line) {
  if (!line.anchors?.length) return null;
  const anchors = line.anchors.slice();
  // Some files put the closing marker into the next line. Only the empty
  // closing marker may be clipped. Never shift an actual sung word.
  const last = anchors.at(-1);
  if (!last.tokens.length && last.time > line.endTime) anchors.pop();
  if (!anchors.length || !anchors.every((anchor, i) =>
    Number.isFinite(anchor.time) && anchor.time >= line.time && anchor.time <= line.endTime &&
    (!i || anchor.time >= anchors[i - 1].time))) return null;
  return anchors.flatMap((anchor, i) =>
    distributeWords(anchor.tokens, anchor.time, anchors[i + 1]?.time ?? line.endTime));
}

function repeatKey(tokens) {
  return tokens.map(token => token.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')).join(' ');
}

function copyRhythm(line, template) {
  const duration = line.endTime - line.time;
  const span = template.span;
  // Compress a short repeat to fit, but don't stretch it across an outro.
  const scale = Math.min(1, duration / span);
  const at = t => Math.min(line.endTime, line.time + (t - template.time) * scale);
  return template.words.map((word, i) => ({
    text: line.tokens[i], time: at(word.time),
    endTime: line.endsAtRest && i === template.words.length - 1 ? line.endTime : at(word.endTime),
  }));
}

export function estimateWordTimings(lines) {
  const pulse = inferPulse(lines);
  const repeats = new Map();
  const candidates = lines.map(line => {
    const units = line.tokens.reduce((sum, text) => sum + vocalWeight(text), 0);
    const duration = line.endTime - line.time;
    const words = anchoredWords(line);
    const key = repeatKey(line.tokens);
    let group = repeats.get(key);
    if (!group) {
      group = { durations: [] };
      repeats.set(key, group);
    }
    if (duration >= .35 && duration <= 12) group.durations.push(duration);
    // Only copy measured, individually stamped words. A single marker
    // followed by a whole phrase is not evidence for its internal rhythm.
    if (words?.length >= 2 && line.anchors.every(a => a.tokens.length <= 1) &&
        words.every(word => word.endTime > word.time) &&
        (!group.template || words.at(-1).endTime - line.time < group.template.span)) {
      group.template = { time: line.time, words, span: words.at(-1).endTime - line.time };
    }
    return { units, duration, rate: units / duration, words, group };
  });
  for (const group of repeats.values()) {
    if (group.durations.length < 2) continue;
    const typical = median(group.durations);
    if (group.durations.filter(d => Math.abs(d - typical) <= typical * .2).length >= 2) {
      group.typical = typical;
    }
  }
  return lines.map((line, index) => {
    const { words, group, units, duration } = candidates[index];
    const base = { time: line.time, text: line.text, endTime: line.endTime };
    if (words) {
      // A single marker on a whole phrase still needs interpolation.
      const measured = line.anchors.every(a => a.tokens.length <= 1);
      return { ...base, words, timing: measured ? 'word' : 'estimated' };
    }
    if (group.template) return { ...base, words: copyRhythm(line, group.template), timing: 'estimated' };

    const rates = candidates.slice(Math.max(0, index - 4), index + 5).filter((candidate, i) => {
      const actualIndex = Math.max(0, index - 4) + i;
      return actualIndex !== index && candidate.units > 0 && candidate.duration >= 0.35 && candidate.duration <= 12 && candidate.rate >= 0.6 && candidate.rate <= 12;
    }).map(candidate => candidate.rate);
    let vocalDuration = duration;
    let hold = 0;
    if (group.typical && line.tokens.length >= 4 && !line.endsAtRest && duration > group.typical * 1.8) {
      vocalDuration = group.typical;
    } else if (rates.length >= 3) {
      const rate = median(rates);
      const consistent = rates.filter(value => value >= rate / 1.8 && value <= rate * 1.8);
      const expected = units / rate;
      if (consistent.length >= Math.ceil(rates.length * .6)) {
        // Extra space at the end of a sung phrase is often a sustained
        // note or breath. Keep the local pace up to the final word.
        if (duration > expected * 1.15 && line.tokens.length >= 2) {
          hold = Math.min(duration * .4, (duration - expected) * .8);
        }
        if (line.tokens.length >= 4 && !line.endsAtRest && duration > expected * 1.8) {
          vocalDuration = Math.min(duration, Math.max(.3, expected * 1.35));
          hold = Math.max(0, vocalDuration - expected);
        }
      }
    }
    if (index === lines.length - 1 && line.tokens.length && !rates.length && !line.endsAtRest && !group.typical) {
      vocalDuration = Math.min(duration, Math.max(1, units / 2.5));
    }
    const end = line.time + Math.max(0, vocalDuration);
    const estimated = distributeWords(line.tokens, line.time, end - hold);
    if (estimated.length) estimated.at(-1).endTime = end;
    return { ...base, words: alignEstimates(estimated, pulse), timing: 'estimated' };
  });
}

export function wordAnimationDuration(word) {
  return Math.max(0, Math.min(0.18, (word.endTime - word.time) * 0.45));
}
