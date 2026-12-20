import { useEffect, useRef, useState } from 'react';
import { base, game } from './common';
import { instruments } from './band';
import { announcement, hostRotation, stageKey, timed, verdict } from './cues.mjs';

const comedy = game === 'quiplash';
const preference = game + '.sound';
const defaults = { effects: true, music: true, voice: true };
function load() {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(preference)) }; }
  catch { return defaults; }
}

// A TV owns one mixer. Every turn gets a new bus so even late downloads
// and scheduled sounds from the previous turn can be discarded safely.
function mixer(ctx, initial) {
  const assets = new Map();
  let options = initial, scene, lastReveal, previousTime, lastStage;
  const takeFor = hostRotation();
  const bus = destination => {
    const gain = ctx.createGain();
    gain.connect(destination);
    return gain;
  };
  function clip(name) {
    if (!assets.has(name)) {
      assets.set(name, fetch(base + 'hub/party/audio/' + name + '.mp3')
        .then(res => {
          if (!res.ok) throw new Error('Audio unavailable');
          return res.arrayBuffer();
        })
        .then(bytes => ctx.decodeAudioData(bytes))
        .catch(() => { assets.delete(name); return null; }));
    }
    return assets.get(name);
  }
  function stop() {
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
    scene.music.gain.setTargetAtTime(options.music ? (scene.speaking && options.voice ? .12 : .36) : 0, now, .06);
    scene.voice.gain.setTargetAtTime(options.voice ? .88 : 0, now, .02);
    scene.effects.gain.setTargetAtTime(options.effects ? .8 : 0, now, .02);
  }
  async function play(name, loop = false, delay = 0) {
    const target = scene;
    if (!target || (!loop && !options.voice)) return;
    if (loop) { if (target.hasLoop) return; target.hasLoop = true; }
    const start = ctx.currentTime;
    const take = loop ? null : ++target.take;
    const data = await clip(name);
    if (target !== scene) return;
    if (!data) {
      if (loop) target.hasLoop = false;
      return;
    }
    if (!loop && (take !== target.take || ctx.currentTime - start > 2.5 || !options.voice)) return;
    const source = ctx.createBufferSource();
    source.buffer = data;
    source.loop = loop;
    source.connect(loop ? scene.music : scene.voice);
    if (!loop) {
      if (scene.speaking) scene.speaking.stop();
      scene.speaking = source;
      setLevels();
    }
    scene.sources.add(source);
    source.onended = () => {
      target.sources.delete(source);
      if (target.speaking === source) { target.speaking = null; setLevels(); }
    };
    source.start(Math.max(ctx.currentTime, start + delay), loop && target.round === 2 ? 32 : 0);
  }
  function update(s) {
    if (!s || ctx.state !== 'running' || document.hidden) return stop();
    const count = s.phase === 'lobby' ? s.players.length : s.ready?.length || 0;
    const key = stageKey(s);
    if (scene?.key === key) {
      if (count > scene.count && options.effects) scene.sound(s.phase === 'lobby' ? 'join' : 'ready');
      scene.count = count;
      return;
    }
    stop();
    previousTime = null;
    const output = bus(ctx.destination);
    const effects = bus(output);
    scene = { key, count, take: 0, round: s.round, output, effects, voice: bus(output), music: bus(output),
      sound: instruments(ctx, effects, game), sources: new Set() };
    scene.music.gain.value = 0;
    setLevels();
    // Resume background music after a tab switch without replaying the reveal.
    if (comedy && s.phase === 'write' && options.music) play('late-set', true);
    if (key === lastStage) return;
    lastStage = key;
    if (s.phase === 'lobby') {
      lastReveal = null;
      if (comedy && options.music) clip('late-set');
      return;
    }
    const result = comedy && verdict(s);
    const cue = result || (s.phase === 'report' ? s.result :
      game === 'secret-hitler' && s.phase === 'end' ? (s.dark === 3 ? 'dark' : 'light') : s.phase);
    if (options.effects) scene.sound(cue);
    if (!comedy) return;
    const line = announcement(s, lastReveal);
    if (result) lastReveal = result;
    // Skip the intro on a late join, especially the ninety-second call.
    if (line && options.voice && (s.remaining == null || s.remaining > (line === 'write' ? 85000 : 5500))) {
      play(takeFor(line), false, result ? 1.15 : .27);
    }
  }
  return {
    stop, update,
    tick(s, seconds) {
      if (!scene || scene.key !== stageKey(s) || !timed(s) || seconds === previousTime) return;
      previousTime = seconds;
      if (seconds === 10 && s.phase === 'write' && options.voice) play(takeFor('ten'));
      if (seconds > 0 && seconds <= 5 && options.effects) scene.sound(seconds === 1 ? 'last' : 'tick');
    },
    configure(next, s, changed) {
      options = next;
      setLevels();
      if (!scene) return;
      if (changed === 'voice') {
        scene.take++;
        scene.speaking?.stop();
        if (next.voice) play('soundcheck');
      }
      if (changed === 'effects' && next.effects) scene.sound('join');
      if (changed === 'music' && next.music && s.phase === 'write' && !scene.hasLoop) play('late-set', true);
    },
  };
}

export default function AudioControls({ s, sound }) {
  const [prefs, setPrefs] = useState(load);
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
    const mix = sound.current = mixer(ctx, prefs);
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
  if (unsupported) return null;
  function toggle(key) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    try { localStorage.setItem(preference, JSON.stringify(next)); } catch { /* Session only. */ }
    sound.current?.configure(next, s, key);
  }
  const channels = comedy ? { music: 'Writing music', effects: 'Sound effects', voice: 'Announcer' } : { effects: 'Sound effects' };
  const enabled = Object.keys(channels).some(k => prefs[k]);
  return <>
    <button className="minor audio-control" onClick={() => dialog.current.showModal()} aria-haspopup="dialog">
      {locked && enabled ? 'Enable sound' : enabled ? 'Sound' : 'Sound off'}
    </button>
    <dialog className="mixer" ref={dialog} aria-label="TV sound">
      <h2>TV sound</h2>
      {Object.entries(channels).map(([key, label]) =>
        <button key={key} aria-pressed={prefs[key]} onClick={() => toggle(key)}>{label}<b>{prefs[key] ? 'On' : 'Off'}</b></button>)}
      <button className="primary" onClick={() => dialog.current.close()}>Done</button>
    </dialog>
  </>;
}
