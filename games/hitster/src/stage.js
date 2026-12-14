import { animate } from 'motion/mini';
import { PlaybackClock } from 'voxel-utils/playback.js';
import { fetchLyrics, activeLineIndex, parseLrc } from 'voxel-utils/lrclib.js';
import { kineticPhrases } from 'voxel-utils/kinetic.js';
import { wordAnimationDuration } from 'voxel-utils/wordTiming.js';
import { createLights, roomPulse } from './lights.js';

const byId = id => document.getElementById(id);
const clock = new PlaybackClock();
const lights = createLights(byId('soundscape'));
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const mic = roomPulse(byId('mic-switch'), message => window.toast(message));
let phase = 'auth', lines = [], controller, uri, verse, phrase, source;
let moving = localStorage.getItem('hitster.lights') !== 'off';
let lyrics = localStorage.getItem('hitster.lyrics') !== 'off';
const bars = Array.from({length: 56}, () => byId('wave').appendChild(document.createElement('i')));

function settings() {
  const showMotion = moving && !reduced.matches;
  for (const [id, label, value] of [
    ['lyrics-switch', 'Reveal lyrics', lyrics], ['light-switch', 'Moving lights', showMotion],
  ]) {
    byId(id).textContent = label + (value ? ' · On' : ' · Off');
    byId(id).setAttribute('aria-pressed', String(value));
  }
  byId('light-switch').disabled = reduced.matches;
  byId('mic-switch').disabled = !showMotion;
  if (!showMotion) mic.stop();
}
byId('lyrics-switch').onclick = () => {
  lyrics = !lyrics;
  localStorage.setItem('hitster.lyrics', lyrics ? 'on' : 'off');
  settings();
  if (!lyrics) clearLookup();
  else if (source) lookup(source);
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
  phrase = null;
  verse?.replaceChildren();
}

export function reset() {
  clearLookup();
  clock.reset();
  source = uri = null;
}

function lookup(track) {
  if (!lyrics || !track.title || !track.artist) return;
  const { signal } = controller = new AbortController();
  fetchLyrics(track, signal).then(result => {
    if (!signal.aborted) lines = result.lines;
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
    // Only the TV player knows the current track. Never send lyrics to phones.
    if (phase !== 'lobby') lookup(source);
  }
  clock.update({ ...source, position: playback.position / 1000,
    status: playback.paused ? 'Paused' : 'Playing' }, performance.now());
}

export function setPhase(next) {
  if (phase === next) return;
  phase = document.body.dataset.phase = next;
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

function renderWords(line, index, time) {
  if (!verse || phase !== 'revealing') return;
  const word = line?.words[index];
  if (!lyrics || !word || time >= word.endTime + .35) {
    if (phrase) verse.replaceChildren();
    phrase = null;
    return;
  }
  if (phrase?.line !== line || index < phrase.start || index >= phrase.end) {
    phrase = {line, ...kineticPhrases(line.words).find(p => index >= p.start && index < p.end)};
    verse.replaceChildren();
    for (const token of line.words.slice(phrase.start, phrase.end)) {
      const span = document.createElement('span');
      span.textContent = token.text;
      verse.append(span, ' ');
    }
  }
  if (phrase.active === index) return;
  phrase.active = index;
  Array.from(verse.children).forEach((span, i) => {
    const offset = i + phrase.start - index;
    span.className = offset === 0 ? 'singing' : offset < 0 ? 'sung' : '';
    if (!offset && !reduced.matches && word.endTime > time) {
      animate(span, { transform: ['translateY(.08em)', 'translateY(0)'] },
        {duration: Math.min(word.endTime - time, wordAnimationDuration(word)), ease: 'easeOut'});
    }
  });
}

let frameTime = -Infinity, barTime, barEnergy;
function frame(now) {
  requestAnimationFrame(frame);
  if (now - frameTime < 32 || document.hidden) return;
  frameTime = now;
  const position = clock.positionAt(now);
  const line = clock.sample && lines[activeLineIndex(lines, position)];
  const index = line ? activeLineIndex(line.words, position) : -1;
  renderWords(line, index, position);
  const still = reduced.matches || !moving;
  const playing = clock.sample?.status === 'Playing';
  const word = line?.words[index];
  const hit = word ? Math.exp(-5 * (position - word.time)) : 0;
  const energy = still || !playing ? 0 : mic.read() ?? hit;
  const t = still ? 0 : phase === 'auth' ? now / 2500 : position;
  lights(t, energy, phase);
  if (phase === 'playing' || phase === 'steal_placing') {
    if (t === barTime && energy === barEnergy) return;
    barTime = t;
    barEnergy = energy;
    bars.forEach((bar, i) => {
      const ripple = Math.sin(i*.42 + t*2.2) * Math.cos(i*.17 - t*.8);
      bar.style.transform = 'scaleY(' + (.16 + Math.abs(ripple) * (.53 + .29*energy)) + ')';
    });
  }
}
requestAnimationFrame(frame);

export function demoTime(position, paused, lrc) {
  if (lrc) lines = parseLrc(lrc, 16);
  clock.update({title: 'Demo', artist: '', album: '', duration: 16, position,
    status: paused ? 'Paused' : 'Playing'}, performance.now());
}
