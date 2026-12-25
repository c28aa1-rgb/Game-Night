/**
 * Spy music for the shared board: a playlist of recorded tracks that plays
 * behind the waiting screen and, quieter, through the game itself.
 *
 * Tracks live in ./music/ (loudness-normalised to -18 LUFS). To add a song,
 * drop the file there and add its name to TRACKS. They play in turn, one after
 * another, and the board remembers where it got to so the next session starts
 * on the next song rather than the same opener every time.
 *
 * Only the board ever calls this — spymaster phones stay silent.
 */

const TRACKS = ["jazz-spy", "double-agent", "far-nights"];

// Waiting for agents: the music can be heard. Mid-game: it sits under the
// card flips and the room's arguing.
const LEVELS = { lobby: 0.55, game: 0.3 };
const FADE_MS = 900;
const STORE = "codenames.music.next";

let audio = null;
let index = 0;
let wanted = null;   // "lobby" | "game" | null
let fadeTimer = null;

try { index = (Number(localStorage.getItem(STORE)) || 0) % TRACKS.length; } catch { /* Session only. */ }

function load(i) {
  index = i % TRACKS.length;
  try { localStorage.setItem(STORE, String((index + 1) % TRACKS.length)); } catch { /* Session only. */ }
  const next = new Audio(new URL("./music/" + TRACKS[index] + ".mp3", import.meta.url).href);
  next.preload = "auto";
  next.volume = 0;
  next.addEventListener("ended", () => {
    if (audio !== next) return;
    audio = load(index + 1);
    if (wanted) begin();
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
  // Before the first tap the browser may refuse; unlock() tries again.
  if (playing) playing.catch(() => {});
  fadeTo(LEVELS[wanted]);
}

export const spyMusic = {
  /** Play (or keep playing) at the level for this part of the game. */
  play(mode) {
    if (wanted === mode && audio && !audio.paused) return;
    wanted = mode;
    begin();
  },
  /** Fade out and pause; play() picks the song back up where it stopped. */
  stop() {
    if (!wanted) return;
    wanted = null;
    if (audio && !audio.paused) fadeTo(0, () => { if (!wanted) audio.pause(); });
  },
  /** Call on the first tap or key press, when the browser allows sound. */
  unlock() {
    if (wanted && audio?.paused) begin();
  },
};
