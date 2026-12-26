import { useEffect, useRef, useState } from 'react';
import { clipUrl, readingFor } from './recordings';
import { game } from './common';
import { instruments } from './band';
import { announcement, hostLines, hostRotation, stageKey, timed, verdict } from './cues.mjs';

const comedy = game === 'quiplash';
// Background loops: Quiplash's late-night band plays throughout. Liar's Dice
// and Farkle play theirs (ElevenLabs sound-effects loops) in the lobby only,
// mixed lower, and go quiet once the dice are rolled.
const MUSIC = { 'exploding-kittens': ['catwalk', .82], quiplash: ['late-set', 1], 'liars-dice': ['saloon', .75, 'lobby'], farkle: ['boogaloo', .75, 'lobby'] };
const [track, trackLevel, onlyIn] = MUSIC[game] || [null, 1];
const preference = game + '.sound';
const defaults = { effects: true, music: true, voice: true };
function load() {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(preference)) }; }
  catch { return defaults; }
}

// A TV owns one mixer. Every turn gets a new bus so even late downloads
// and scheduled sounds from the previous turn can be discarded safely.
function mixer(ctx, initial, onFailure) {
  const assets = new Map();
  let options = initial, scene, lastReveal, previousTime, lastStage, introduced;
  const takeFor = hostRotation(typeof localStorage === 'undefined' ? null : localStorage);
  const bus = destination => {
    const gain = ctx.createGain();
    gain.connect(destination);
    return gain;
  };
  // Keep the band playing across turns, even if a vote takes just a second.
  const music = bus(ctx.destination);
  music.gain.value = 0;
  let band;
  const musicAllowed = () => !onlyIn || scene?.phase === onlyIn;
  function stopMusic() {
    if (!band) return;
    music.gain.setTargetAtTime(0, ctx.currentTime, .3);
    band.stop(ctx.currentTime + 1.5);
    band = null;
  }
  async function startMusic() {
    if (!track || !options.music || band || !musicAllowed()) return;
    const data = await clip(track);
    if (!scene || !data || band || !options.music || !musicAllowed()) return;
    band = ctx.createBufferSource();
    band.buffer = data;
    band.loop = true;
    band.connect(music);
    band.start();
  }
  function clip(name) {
    if (!assets.has(name)) {
      assets.set(name, fetch(clipUrl(name))
        .then(res => {
          if (!res.ok) throw new Error('Audio unavailable');
          return res.arrayBuffer();
        })
        .then(bytes => ctx.decodeAudioData(bytes))
        .catch(() => { assets.delete(name); return null; }));
    }
    return assets.get(name);
  }
  function stop(keepBand = false) {
    if (!keepBand && band) {
      music.gain.setTargetAtTime(0, ctx.currentTime, .035);
      band.stop(ctx.currentTime + .18);
      band = null;
    }
    if (!scene) return;
    const old = scene;
    scene = null;
    old.output.gain.setTargetAtTime(0, ctx.currentTime, .035);
    for (const source of old.sources) source.stop(ctx.currentTime + .18);
    setTimeout(() => old.output.disconnect(), 240);
  }
  function setLevels() {
    if (!scene) return;
    const now = ctx.currentTime;
    music.gain.setTargetAtTime(options.music && musicAllowed() ? (scene.speaking && options.voice ? .09 : scene.level * trackLevel) : 0, now, .06);
    scene.voice.gain.setTargetAtTime(options.voice ? .88 : 0, now, .02);
    scene.effects.gain.setTargetAtTime(options.effects ? .8 : 0, now, .02);
  }
  async function play(name, delay = 0, follow) {
    const target = scene;
    if (!target || !options.voice) return;
    const start = ctx.currentTime;
    const take = ++target.take;
    let data = await clip(name);
    if (!data && target === scene && take === target.take) data = await clip(name);
    if (name.startsWith('cards/')) assets.delete(name);
    if (target !== scene || take !== target.take || !options.voice) return;
    onFailure(!data);
    if (!data) return;
    const source = ctx.createBufferSource();
    source.buffer = data;
    source.connect(target.voice);
    target.speaking?.stop();
    target.speaking = source;
    setLevels();
    target.sources.add(source);
    source.onended = () => {
      target.sources.delete(source);
      if (target.speaking === source) { target.speaking = null; setLevels(); }
      if (follow && scene === target && take === target.take && target.key === lastStage && !target.revealed) {
        play(follow, .22);
      }
    };
    source.start(Math.max(ctx.currentTime, start + delay));
  }
  function update(s) {
    if (!s || ctx.state !== 'running' || document.hidden) return stop();
    if (comedy && !s.reading && s.prompt) s = { ...s, reading: readingFor(s.prompt) };
    const count = s.phase === 'lobby' ? s.players.length : (s.ready || s.picked)?.length || 0;
    const preview = s.phase === 'lobby' && s.settings?.picking;
    const key = stageKey(s) + (preview ? ':' + s.settings.deck + ':' + s.settings.packs : '');
    if (scene?.key === key) {
      if (count > scene.count && options.effects) scene.sound(s.phase === 'lobby' ? 'join' : 'ready', s);
      scene.count = count;
      return;
    }
    // A three-player duel needs only one vote. Let the question finish
    // over the reveal when that vote arrives immediately.
    if (s.phase === 'reveal' && s.reading && scene?.reading === s.reading &&
        (scene.speaking || scene.pending)) {
      scene.revealed = true;
      scene.key = key;
      scene.count = count;
      lastStage = key;
      lastReveal = verdict(s);
      if (options.effects) scene.sound(lastReveal, s);
      return;
    }
    const skippedVote = s.phase === 'reveal' && s.reading && scene?.reading !== s.reading;
    stop(true);
    previousTime = null;
    const output = bus(ctx.destination);
    const effects = bus(output);
    scene = { key, count, take: 0, phase: s.phase, reading: s.reading, output, effects, voice: bus(output), level: ({ write: .36, vote: .23, end: .41 })[s.phase] || .27,
      sound: instruments(ctx, effects, game, clip), sources: new Set() };
    if (musicAllowed()) startMusic(); else stopMusic();
    setLevels();
    if (key === lastStage && !scene.reading) return;
    onFailure(false);
    lastStage = key;
    if (s.phase === 'lobby') {
      lastReveal = null;
      if (preview && options.effects) scene.sound('browse', s);
      if (comedy && options.voice) {
        // Load every host line now, while people join. A line fetched only
        // when its moment arrives starts late on a slow connection, and the
        // round intros would then be cut off when the timer moves on.
        clip('intro1');
        for (const takes of Object.values(hostLines)) takes.forEach(clip);
        scene.opener = takeFor('soundcheck');
        play(scene.opener, .25);
      }
      return;
    }
    const result = comedy && verdict(s);
    const cue = game === 'liars-dice' && s.phase === 'bid' ? (s.bid ? 'raise' : 'roll') :
      result || (s.phase === 'report' ? s.result :
      game === 'secret-hitler' && s.phase === 'end' ? (s.dark === 3 ? 'dark' : 'light') : s.phase);
    if (options.effects) scene.sound(cue, s);
    if (!comedy) return;
    let line = announcement(s, lastReveal);
    if (s.phase === 'intro') introduced = s.match;
    // Still explain the game if the TV joins after the intro or the server
    // was on an earlier release when this room opened.
    if (s.phase === 'write' && s.round === 1 && introduced !== s.match) {
      line = 'intro1';
      introduced = s.match;
    }
    if (result) lastReveal = result;
    if (s.reading && (s.phase === 'vote' || s.phase === 'write' || skippedVote)) {
      const target = scene;
      target.pending = true;
      const follow = s.phase === 'vote' && s.index === 0 ? (s.round === 3 ? 'ballot3' : 'ballot') : null;
      play(s.reading, .28, follow).finally(() => { target.pending = false; });
    } else if (line && options.voice && (s.remaining == null || s.remaining > 1800)) {
      play(takeFor(line), result ? 1.15 : .27);
    }
  }
  function replay(s) {
    if (!s || !scene) return;
    const line = announcement(s);
    if (s.phase === 'lobby') scene.opener ??= takeFor('soundcheck');
    play(scene.reading || scene.opener || (line ? takeFor(line) : 'soundcheck'));
  }
  return {
    stop, update, replay,
    tick(s, seconds) {
      if (!scene || scene.key !== stageKey(s) || !timed(s) || seconds === previousTime) return;
      previousTime = seconds;
      if (s.phase === 'write' && seconds === (s.round === 3 ? 30 : 52) && options.voice) play(takeFor('break'));
      if (seconds === 10 && s.phase === 'write' && options.voice) play(takeFor('ten'));
      if (seconds > 0 && seconds <= 5 && options.effects) scene.sound(seconds === 1 ? 'last' : 'tick');
      if (comedy && options.effects && seconds === 10) scene.sound('hurry', s);
      if (comedy && options.effects && seconds === 0) scene.sound('buzzer', s);
    },
    configure(next, s, changed) {
      options = next;
      setLevels();
      if (!scene) return;
      if (changed === 'voice') {
        scene.take++;
        scene.speaking?.stop();
        if (next.voice) replay(s);
      }
      if (changed === 'effects' && next.effects) scene.sound('join');
      if (changed === 'music' && next.music) startMusic();
    },
  };
}

export default function AudioControls({ s, sound }) {
  const [prefs, setPrefs] = useState(load);
  const [failed, setFailed] = useState(false);
  const [locked, setLocked] = useState(true);
  const [unsupported, setUnsupported] = useState(false);
  const dialog = useRef();
  const current = useRef();
  useEffect(() => {
    current.current = s && { state: s, received: Date.now() };
  }, [s]);
  useEffect(() => {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) { setUnsupported(true); return; }
    let ctx;
    try { ctx = new Audio(); } catch { setUnsupported(true); return; }
    const mix = sound.current = mixer(ctx, prefs, setFailed);
    const sync = () => {
      setLocked(ctx.state !== 'running');
      const { state, received } = current.current || {};
      mix.update(state?.remaining == null ? state : { ...state, remaining: state.remaining - (Date.now() - received) });
    };
    const unlock = () => {
      if (ctx.state !== 'running') ctx.resume().catch(() => setLocked(true));
    };
    ctx.onstatechange = sync;
    document.addEventListener('visibilitychange', sync);
    for (const name of ['pointerdown', 'keydown', 'click']) window.addEventListener(name, unlock, true);
    sync();
    return () => {
      for (const name of ['pointerdown', 'keydown', 'click']) window.removeEventListener(name, unlock, true);
      document.removeEventListener('visibilitychange', sync);
      ctx.onstatechange = null;
      mix.stop();
      sound.current = null;
      ctx.close().catch(() => {});
    };
  }, []);
  useEffect(() => { sound.current?.update(s); }, [s]);
  if (unsupported) return comedy ? <small>Audio unavailable</small> : null;
  function toggle(key) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    try { localStorage.setItem(preference, JSON.stringify(next)); } catch { /* Session only. */ }
    sound.current?.configure(next, s, key);
  }
  const channels = comedy ? { music: 'Background music', effects: 'Sound effects', voice: 'Announcer' }
    : MUSIC[game] ? { music: 'Background music', effects: 'Sound effects' } : { effects: 'Sound effects' };
  const enabled = Object.keys(channels).some(k => prefs[k]);
  return <>
    {comedy && prefs.voice && s && (locked || failed || s.prompt || s.phase === 'intro' || s.phase === 'lobby') &&
      <button className={'minor host-cue' + (locked || failed ? ' needs-input' : '')}
        onClick={() => { if (!locked) sound.current?.replay(s); }}>
        {locked ? '▶ Enable host audio' : failed ? 'Retry host audio' : s.prompt ? '▶ Read again' :
          s.phase === 'intro' ? '▶ Replay rules' : '▶ Test host'}
      </button>}
    <button className="minor audio-control" onClick={() => dialog.current.showModal()} aria-haspopup="dialog">
      {comedy && !prefs.voice ? 'Host muted' : locked && enabled ? 'Enable sound' : enabled ? 'Sound' : 'Sound off'}
    </button>
    <dialog className="mixer" ref={dialog} aria-label="TV sound">
      <h2>TV sound</h2>
      {Object.entries(channels).map(([key, label]) =>
        <button key={key} aria-pressed={prefs[key]} onClick={() => toggle(key)}>{label}<b>{prefs[key] ? 'On' : 'Off'}</b></button>)}
      <button className="primary" onClick={() => dialog.current.close()}>Done</button>
    </dialog>
  </>;
}
