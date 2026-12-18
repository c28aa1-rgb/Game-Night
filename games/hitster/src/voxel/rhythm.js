// Ease the beat, lyric and mic inputs alike. Cap the step even after a slow
// frame or a hidden tab so a single transient can't snap the ribbons outward.
export function smoothPulse(previous, target, elapsedMs) {
  const tau = target > previous ? 85 : 165;
  const blend = 1 - Math.exp(-Math.min(elapsedMs, 50) / tau);
  const change = Math.max(-.16, Math.min(.16, (target - previous) * blend));
  const level = previous + change;
  return level < .001 ? 0 : level;
}

// Estimate a pulse only when many independent lyric entrances share a phase.
// No audio is available from the playback APIs. Avoid inventing a beat when
// the line starts are sparse or the tempo changes through the recording.
export function inferPulse(lines) {
  const starts = lines.filter(line => line.text).map(line => line.time).slice(0, 300);
  const span = starts.at(-1) - starts[0];
  if (starts.length < 8 || span < 12) return null;

  // Search for circular concentration, allowing a pickup before beat one.
  // Use finer resolution on long tracks so the pulse stays in phase.
  const increment = Math.max(.025, Math.min(.25, 12 / span));
  let best = null;
  const tau = 2 * Math.PI;
  for (let step = 0; step * increment <= 90; step++) {
    const bpm = 75 + step * increment;
    const period = 60 / bpm;
    let x = 0, y = 0;
    for (const time of starts) {
      const angle = time * tau / period;
      x += Math.cos(angle);
      y += Math.sin(angle);
    }
    const strength = Math.hypot(x, y) / starts.length;
    // Multiple tempos can fit the same pattern. Use a weak mid-tempo
    // preference only to break near ties.
    const score = strength - Math.abs(bpm - 116) * .001;
    if (!best || score > best.score) {
      best = {period, origin: Math.atan2(y, x) * period / tau, strength, score};
    }
  }
  if (best.strength < Math.max(.5, 2.45 / Math.sqrt(starts.length))) return null;
  return {period: best.period, origin: best.origin};
}

// Pull estimated syllable boundaries toward nearby eighth notes. Never
// move a source anchor, reorder fast words or force off-grid lines to fit.
export function alignEstimates(words, pulse) {
  if (!pulse || words.length < 2) return words;
  const step = pulse.period / 2;
  const nearest = time => pulse.origin + Math.round((time - pulse.origin) / step) * step;
  if (Math.abs(nearest(words[0].time) - words[0].time) > .07) return words;
  for (let i = 1; i < words.length; i++) {
    const word = words[i];
    const before = words[i - 1];
    const target = nearest(word.time);
    if (Math.abs(target - word.time) > Math.min(.085, step * .38)) continue;
    if (target - before.time < .1 || word.endTime - target < .1) continue;
    before.endTime = word.time = target;
  }
  return words;
}
