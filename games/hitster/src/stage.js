import { animate } from 'motion/mini';
import { PlaybackClock } from './voxel/playback.js';
import { fetchLyrics, activeLineIndex, parseLrc } from './voxel/lrclib.js';
import { inferPulse } from './voxel/rhythm.js';
import { kineticFrame } from './voxel/kinetic.js';
import { wordAnimationDuration } from './voxel/wordTiming.js';
import { createLights, roomPulse } from './lights.js';

const byId = id => document.getElementById(id);
const clock = new PlaybackClock();
const lights = createLights(byId('soundscape'));
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const mic = roomPulse(byId('mic-switch'), message => window.toast(message));
let phase = 'auth', lines = [], controller, uri, verse, phrase, source;
const liveStage = byId('live-lyrics');
const offsetControl = byId('lyrics-offset');
offsetControl.value = localStorage.getItem('hitster.offset') || '0';
function displayOffset() {
  const value = offsetControl.valueAsNumber;
  byId('offset-value').textContent = (value > 0 ? '+' : '') + value.toFixed(1) + 's';
}
offsetControl.oninput = () => {
  localStorage.setItem('hitster.offset', offsetControl.value);
  displayOffset();
};
displayOffset();
let live = localStorage.getItem('hitster.live') !== 'off';
let masked = new Set();
let pulse = null;
let moving = localStorage.getItem('hitster.lights') !== 'off';
let lyrics = localStorage.getItem('hitster.lyrics') !== 'off';
const bars = Array.from({length: 56}, () => byId('wave').appendChild(document.createElement('i')));

function settings() {
  const showMotion = moving && !reduced.matches;
  for (const [id, label, value] of [
    ['live-switch', 'Live lyrics', live], ['lyrics-switch', 'Reveal lyrics', lyrics], ['light-switch', 'Moving lights', showMotion],
  ]) {
    byId(id).textContent = label + (value ? ' · On' : ' · Off');
    byId(id).setAttribute('aria-pressed', String(value));
  }
  byId('light-switch').disabled = reduced.matches;
  byId('mic-switch').disabled = !showMotion;
  if (!showMotion) mic.stop();
}
function updateCaptions() {
  settings();
  if (!lyrics && !live) clearLookup();
  else if (!controller && source && phase !== 'lobby') lookup(source);
}
byId('live-switch').onclick = () => {
  live = !live;
  localStorage.setItem('hitster.live', live ? 'on' : 'off');
  updateCaptions();
};
byId('lyrics-switch').onclick = () => {
  lyrics = !lyrics;
  localStorage.setItem('hitster.lyrics', lyrics ? 'on' : 'off');
  updateCaptions();
};
byId('light-switch').onclick = () => {
  moving = !moving;
  localStorage.setItem('hitster.lights', moving ? 'on' : 'off');
  settings();
};
reduced.addEventListener('change', settings);
settings();

function clearLookup() {
  controller?.abort();
  controller = null;
  lines = [];
  pulse = null;
  phrase = null;
  liveStage.hidden = true;
  liveStage.replaceChildren();
  verse?.replaceChildren();
}

export function reset() {
  clearLookup();
  clock.reset();
  source = uri = null;
}

function lookup(track) {
  if ((!lyrics && !live) || !track.title || !track.artist) return;
  const { signal } = controller = new AbortController();
  fetchLyrics(track, signal).then(result => {
    if (signal.aborted) return;
    lines = result.lines;
    pulse = inferPulse(lines);
  }).catch(() => {}); // Playback and the reveal never wait for the provider.
}

export function sample(playback, expected) {
  const song = playback?.track_window?.current_track;
  if (['auth', 'turn_intro', 'game_over'].includes(phase)) return;
  if (!song?.uri || (phase !== 'lobby' && song.uri !== expected)) {
    if (clock.sample) clock.reset();
    return;
  }
  if (uri !== song.uri) {
    reset();
    uri = song.uri;
    source = {
      title: song.name || '', artist: song.artists?.[0]?.name || '',
      album: song.album?.name || '', duration: playback.duration / 1000,
    };
    masked = clueWords([song.name, ...(song.artists || []).map(artist => artist.name)]);
    // Only the TV player knows the current track. Never send lyrics to phones.
    if (phase !== 'lobby') lookup(source);
  }
  clock.update({ ...source, position: playback.position / 1000,
    status: playback.paused ? 'Paused' : 'Playing' }, performance.now());
}

export function setPhase(next) {
  if (phase === next) return;
  phase = document.body.dataset.phase = next;
  liveStage.replaceChildren();
  liveStage.hidden = true;
  verse = phrase = null;
  if (['lobby','game_over','turn_intro'].includes(phase)) {
    reset();
    if (phase !== 'turn_intro') mic.stop();
  }
}

export function reveal(node) {
  verse = node;
  phrase = null;
  if (!reduced.matches) {
    animate(document.querySelector('.result .pressing'), {
      transform: ['translateY(22px) rotate(-14deg)', 'translateY(0) rotate(-8deg)'],
      opacity: [0, 1],
    }, { duration: .54, ease: [.16,1,.3,1] });
  }
}

// Keep answer words off the guessing screen, even in split phrases or
// unaccented lyrics. Only the replacement text ever enters the DOM.
const normalize = text => text.normalize('NFKD').toLowerCase().replace(/\p{M}|['’]/gu, '');
const tokens = text => normalize(text).match(/[\p{L}\p{N}]+/gu) || [];
function clueWords(names) {
  return new Set(names.filter(Boolean).flatMap(tokens));
}
function isClue(text) {
  return tokens(text).some(token => masked.has(token) || /^(?:18|19|20)\d\d$/.test(token));
}

function renderWords(line, index, time, lineIndex) {
  const guessing = phase === 'playing' || phase === 'steal_placing';
  const node = guessing ? liveStage : verse;
  if (!node) return;
  const enabled = guessing ? live : lyrics;
  const word = line?.words[index];
  const hideLive = !enabled || !lines.length;
  if (guessing && liveStage.hidden !== hideLive) liveStage.hidden = hideLive;
  if (!enabled || !word || time >= word.endTime + .35) {
    if (phrase) node.replaceChildren();
    phrase = null;
    return;
  }
  if (phrase?.line === line && phrase.index === index) return;
  if (!guessing) node.parentElement.classList.add('has-lyrics');
  const frame = kineticFrame(line, time, lineIndex);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '-370 -230 740 460');
  const previous = phrase?.key === frame.key && index === phrase.index + 1 ? phrase.words : [];
  phrase = {line, index, key: frame.key, words: frame.words};
  const duration = Math.max(0, Math.min(word.endTime - time, wordAnimationDuration(word)));
  for (const [i, slot] of frame.words.entries()) {
    const text = document.createElementNS(svg.namespaceURI, 'text');
    const hidden = guessing && isClue(slot.text);
    text.textContent = hidden ? '•••' : slot.text;
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('dominant-baseline', 'central');
    text.setAttribute('class', slot.current ? 'singing' : slot.short ? 'sung short' : 'sung');
    text.setAttribute('font-size', hidden ? Math.min(144, slot.size) : slot.size);
    const pose = (x, y, angle, scale) => 'translate(' + x + 'px,' + y + 'px) rotate(' + angle + 'deg) scale(' + scale + ')';
    const end = pose(slot.x, slot.y, reduced.matches ? 0 : slot.rotate, 1);
    text.style.transform = end;
    svg.append(text);
    if (!reduced.matches && duration > 0) {
      const from = previous[i];
      const start = from ? pose(from.x, from.y, from.rotate, from.size / slot.size)
        : pose(slot.x, slot.y + 24, slot.rotate - 6, .82);
      text.animate([{transform:start}, {transform:end}], {
        duration:duration*1000, easing:'cubic-bezier(.16,1,.3,1)',
      });
    }
  }
  node.replaceChildren(svg);
}

let frameTime = -Infinity, barTime, barEnergy;
function frame(now) {
  requestAnimationFrame(frame);
  if (now - frameTime < 32 || document.hidden) return;
  frameTime = now;
  const playbackTime = clock.positionAt(now);
  const position = playbackTime + offsetControl.valueAsNumber;
  const lineIndex = clock.sample ? activeLineIndex(lines, position) : -1;
  const line = lines[lineIndex];
  const index = line ? activeLineIndex(line.words, position) : -1;
  renderWords(line, index, position, lineIndex);
  const still = reduced.matches || !moving;
  const playing = clock.sample?.status === 'Playing';
  const word = line?.words[index];
  const onset = word ? Math.exp(-7 * (position - word.time)) : 0;
  // Derive the pulse from the same clock as the captions so it follows
  // seeks, including through gaps between lines. Prefer real room audio.
  const cycles = pulse ? (playbackTime - pulse.origin) / pulse.period : 0;
  const beat = pulse ? Math.exp(-5 * (cycles - Math.floor(cycles))) : 0;
  const energy = still || !playing ? 0 : mic.read() ?? Math.max(beat, onset * (pulse ? .55 : 1));
  const t = still ? 0 : phase === 'auth' ? now / 2500 : playbackTime;
  lights(t, energy, phase);
  if (phase === 'playing' || phase === 'steal_placing') {
    if (t === barTime && energy === barEnergy) return;
    barTime = t;
    barEnergy = energy;
    bars.forEach((bar, i) => {
      const ripple = Math.sin(i*.42 + t*2.2) * Math.cos(i*.17 - t*.8);
      bar.style.transform = 'scaleY(' + (.1 + .32*energy + Math.abs(ripple) * (.34 + .24*energy)) + ')';
    });
  }
}
requestAnimationFrame(frame);

export function demoTime(position, paused, lrc) {
  if (lrc) {
    lines = parseLrc(lrc, 16);
    pulse = {period: .5, origin: 0}; // The demo kick plays every half second.
    masked = clueWords(['Neon Sky','The Afterglow']);
  }
  clock.update({title: 'Demo', artist: '', album: '', duration: 16, position,
    status: paused ? 'Paused' : 'Playing'}, performance.now());
}
