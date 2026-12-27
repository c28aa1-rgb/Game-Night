/**
 * Noir music for the TV's lobby: a playlist of recorded tracks in place of
 * the synthesized bed other games share from /hub/lobby-music.js. It answers
 * to the same calls (start, stop, setEnabled, isEnabled), so tv.js and its
 * Music button work unchanged, and it shares that file's on/off setting.
 *
 * Tracks live in ./music/ (loudness-normalised to -18 LUFS). They play in
 * turn, and the TV remembers where it got to, so the next session starts on
 * the next song. stop() fades out and keeps the song's place.
 */
window.MafiaMusic = (() => {
  const TRACKS = ['noir-alley', 'big-band', 'midnight-mystery'];
  const LEVEL = 0.55;
  const FADE_MS = 900;
  const NEXT = 'mafia.music.next';
  const ENABLED = 'arcade.lobbyMusic';

  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* Session only. */ } };

  let enabled = read(ENABLED) !== 'off';
  let index = (Number(read(NEXT)) || 0) % TRACKS.length;
  let audio = null;
  let wanted = false;
  let fadeTimer = null;

  function load(i) {
    index = i % TRACKS.length;
    write(NEXT, String((index + 1) % TRACKS.length));
    const next = new Audio('/Game-Night/mafia/music/' + TRACKS[index] + '.mp3');
    next.preload = 'auto';
    next.volume = 0;
    next.addEventListener('ended', () => {
      if (audio !== next) return;
      audio = load(index + 1);
      if (wanted && enabled) begin();
    });
    return next;
  }

  function fadeTo(target, then) {
    clearInterval(fadeTimer);
    const el = audio;
    if (!el) return;
    const from = el.volume;
    const started = performance.now();
    fadeTimer = setInterval(() => {
      const t = Math.min(1, (performance.now() - started) / FADE_MS);
      el.volume = from + (target - from) * t;
      if (t === 1) { clearInterval(fadeTimer); then?.(); }
    }, 30);
  }

  function begin() {
    if (!audio) audio = load(index);
    const playing = audio.play();
    // Before the first tap the browser may refuse; the next gesture retries.
    if (playing) playing.catch(() => {});
    fadeTo(LEVEL);
  }

  function silence() {
    if (audio && !audio.paused) fadeTo(0, () => { if (!wanted || !enabled) audio.pause(); });
  }

  for (const gesture of ['pointerdown', 'keydown', 'touchend']) {
    addEventListener(gesture, () => { if (wanted && enabled && audio?.paused !== false) begin(); }, { capture: true });
  }

  return {
    /** Play (or keep playing) for the lobby. */
    start() {
      if (wanted && audio && !audio.paused) return;
      wanted = true;
      if (enabled) begin();
    },
    /** Fade out; start() picks the song back up where it stopped. */
    stop() {
      wanted = false;
      silence();
    },
    setEnabled(on) {
      enabled = !!on;
      write(ENABLED, enabled ? 'on' : 'off');
      if (enabled && wanted) begin();
      else silence();
    },
    isEnabled() {
      return enabled;
    },
  };
})();
