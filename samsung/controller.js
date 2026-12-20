/**
 * Controller — the phone view.
 *
 * A thin client: it renders whatever the server says the game looks like and
 * sends back intents. It is never told the hidden song's year, title or artist
 * until the server publishes a reveal — which is the whole game, so the
 * placement screen deliberately shows a blank card rather than a title.
 */

const socket = io();
const el = (id) => document.getElementById(id);
const STORE = 'hitster.player';
window.RoomControls.bind(socket, STORE);
// A name is a person-level preference, not a room-level one. Keep the
// Hitster session for reconnecting, but share this small convenience with the
// other arcade games so moving between them does not mean typing it again.
const SHARED_NAME = 'arcade.name';

let state = null;
let me = null;
/** Which slot in the wheel is currently centred. */
let selectedGap = 0;
/** Cheap signature of the rendered wheel, so we only rebuild when it changes. */
let reelSignature = null;
let lastRevealKey = null;
/**
 * Only the options for the current question arrive here. The server keeps
 * the first pick and checks both answers after the second tap.
 */
let stealChoices = null;
/** Local mirror of the server's answer deadline, for the on-screen clock. */
let quizDeadline = 0;
let quizTimer = null;

// ---------------------------------------------------------------------------
// Identity and joining
// ---------------------------------------------------------------------------

function readIdentity() {
  try {
    return JSON.parse(localStorage.getItem(STORE) || 'null');
  } catch {
    return null;
  }
}

function saveIdentity(next) {
  localStorage.setItem(STORE, JSON.stringify(next));
}

function readSharedName() {
  try {
    return localStorage.getItem(SHARED_NAME) || '';
  } catch {
    // Storage can be unavailable in a private or embedded browser. Joining is
    // still perfectly valid; it just will not be remembered for next time.
    return '';
  }
}

function rememberName(name) {
  try {
    localStorage.setItem(SHARED_NAME, name);
  } catch {
    // See readSharedName().
  }
}

const palette = [
  ['Cherry', 350], ['Tangerine', 22], ['Gold', 46], ['Lime', 88], ['Emerald', 145],
  ['Lagoon', 177], ['Sky', 201], ['Indigo', 232], ['Violet', 269], ['Bubblegum', 317],
];
let chosenHue;
function chooseColor(hue) {
  const choice = palette.find(([, value]) => value === hue);
  if (!choice) return;
  chosenHue = hue;
  document.documentElement.style.setProperty('--hue', hue);
  document.querySelector('meta[name="theme-color"]').content = 'hsl(' + hue + ', 64%, 12%)';
  el('color-name').textContent = choice[0];
  for (const button of el('swatches').children) {
    button.setAttribute('aria-pressed', String(Number(button.value) === hue));
  }
}
for (const [label, hue] of palette) {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.style.setProperty('--swatch', hue);
  button.value = hue;
  button.addEventListener('click', () => chooseColor(hue));
  el('swatches').append(button);
}
chooseColor(readIdentity()?.hue ?? Number(localStorage.getItem('hitster.hue')));
if (chosenHue == null) chooseColor(palette[Math.floor(Math.random() * palette.length)][1]);

(function prefill() {
  const saved = readIdentity();
  const roomParam = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
  if (roomParam) {
    el('code-input').value = roomParam;
    el('code-field').hidden = true;
  } else if (saved?.code) {
    el('code-input').value = saved.code;
  }
  // The room-specific identity wins so reconnecting always supplies the name
  // the server knows. A fresh Hitster visit falls back to the arcade-wide one.
  el('name-input').value = saved?.name || readSharedName();
})();

// Read storage fresh on every connect: a player who joined during this page
// session also needs to be restored after a dropped connection.
socket.on('connect', () => {
  const saved = readIdentity();
  if (!saved?.playerId) return;
  socket.emit('rejoin', saved, (res) => {
    if (res?.error) {
      localStorage.removeItem(STORE);
      show('screen-join');
    }
  });
});

el('join-btn').addEventListener('click', join);
el('name-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
el('code-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });

function join() {
  const name = el('name-input').value.trim();
  const code = el('code-input').value.trim().toUpperCase();
  if (!name) {
    el('join-error').textContent = 'Enter a name to join.';
    return;
  }

  el('join-btn').disabled = true;
  const hue = chosenHue;
  socket.emit('join_game', { name, code, hue }, (res) => {
    el('join-btn').disabled = false;
    if (res?.error) {
      el('join-error').textContent = res.error;
      return;
    }
    el('join-error').textContent = '';
    saveIdentity({ playerId: res.playerId, code: res.code, name, hue });
    localStorage.setItem('hitster.hue', String(hue));
    // Only persist a name after the room accepts it. A rejected duplicate or
    // malformed name should not replace the one used in every other game.
    rememberName(name);
  });
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function send(event, payload) {
  socket.emit(event, payload || {}, (res) => {
    if (res?.error) toast(res.error);
  });
}

el('start-btn').addEventListener('click', () => send('start_game'));
el('new-room-btn').addEventListener('click', () => send('new_room'));
el('return-lobby-btn').addEventListener('click', () => send('return_to_lobby'));
el('next-btn').addEventListener('click', () => send('ready_next_turn'));
el('steal-btn').addEventListener('click', () => {
  el('steal-btn').disabled = true;
  send('attempt_steal');
});
for (const suffix of ['', '-2']) {
  for (const action of ['skip', 'retry']) {
    const button = el(action + '-btn' + suffix);
    button.addEventListener('click', () => {
      button.disabled = true;
      socket.timeout(5000).emit(action + '_song', {}, (error, result) => {
        button.disabled = false;
        if (error) return toast('No response. Check the TV connection and try again.');
        if (result?.error) return toast(result.error);
        toast(action === 'retry' ? 'Reconnecting Spotify on the TV…' : 'Loading a different song…');
      });
    });
  }
}

function rescue(suffix, visible) {
  el('rescue' + suffix).hidden = !visible;
  el('skip-btn' + suffix).hidden = !visible;
  el('retry-btn' + suffix).hidden = !visible || !state.canRetry;
}

el('place-btn').addEventListener('click', () => {
  el('place-btn').disabled = true;
  send('place_card', { gapIndex: selectedGap });
});

// Scrolling the wheel is the whole interaction; scroll-snap does the settling
// and this just reports which slot ended up under the beam.
let wheelSettleTimer = null;
el('wheel-scroll').addEventListener('scroll', () => {
  requestAnimationFrame(updateWheel);
  clearTimeout(wheelSettleTimer);
  wheelSettleTimer = setTimeout(() => {
    const scroller = el('wheel-scroll');
    const mark = el('wheel-rail').querySelector(`.wmark[data-gap="${selectedGap}"]`);
    if (!mark) return;
    const target = mark.offsetTop - scroller.clientHeight / 2;
    // Native momentum can stop a fraction away from a zero-ish target on some
    // phones. Finish on the one legal gap, never an in-between pseudo-slot.
    if (Math.abs(scroller.scrollTop - target) > 1) scroller.scrollTo({ top: target, behavior: 'smooth' });
  }, 110);
}, { passive: true });

// Arrow keys for anyone not using a touchscreen.
el('wheel-scroll').addEventListener('keydown', (e) => {
  const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  scrollToGap(Math.min(Math.max(selectedGap + step, 0), me.timeline.length));
});

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

socket.on('game_state', (next) => {
  state = next;
  me = state.players.find((p) => p.id === readIdentity()?.playerId) || null;

  if (me?.hue != null && me.hue !== chosenHue) chooseColor(me.hue);

  // Clear stale choices once this steal is no longer live, so the next one
  // never flashes an old question before its own steal_choices arrives.
  const stillMyChoice = state.phase === 'steal_choosing' && state.stealClaim?.playerId === me?.id;
  if (!stillMyChoice) {
    stealChoices = null;
    quizDeadline = 0;
    clearInterval(quizTimer);
  } else {
    if (stealChoices?.question !== state.stealClaim.question) stealChoices = null;
    // Re-anchor from the server in case this phone reconnected mid-question.
    quizDeadline = Date.now() + state.stealDeadlineInMs;
  }

  placementDeadline = state.placementInMs == null ? 0 : Date.now() + state.placementInMs;
  stealOpensAt = state.stealOpensInMs > 0 ? Date.now() + state.stealOpensInMs : 0;

  render();
});

socket.on('steal_choices', (choices) => {
  if (state?.phase !== 'steal_choosing' || state.stealClaim?.question !== choices.question) return;
  stealChoices = choices;
  startQuizClock();
  render();
});

/** This room was abandoned; start fresh on the join screen with the new code. */
socket.on('room_closed', ({ code }) => {
  localStorage.removeItem(STORE);
  location.href = `/Game-Night/hitster/play/?room=${code}`;
});

const SCREENS = ['screen-join', 'screen-lobby', 'screen-waiting', 'screen-place', 'screen-steal-choice', 'screen-reveal', 'screen-over'];

function show(id) {
  for (const screen of SCREENS) el(screen).hidden = screen !== id;
  // Each screen owns its countdown.
  clearInterval(stealCountdown);
}

function render() {
  if (!me) return show('screen-join');

  switch (state.phase) {
    case 'lobby': return renderLobby();
    case 'game_over': return renderOver();
    case 'revealing': return renderReveal();
    // The intro and the verdict belong to the TV; phones wait them out. Not
    // handing the placer their wheel back until the verdict is over is the
    // point — otherwise they can commit a card while the room is still
    // reading the result.
    case 'turn_intro':
    case 'steal_verdict': return renderWaiting();
    case 'steal_choosing':
      return state.stealClaim?.playerId === me.id ? renderStealChoice() : renderWaiting();
    default:
      return state.placerId === me.id ? renderPlace() : renderWaiting();
  }
}

function renderLobby() {
  show('screen-lobby');
  reelSignature = null;
  lastRevealKey = null;
  el('lobby-code-label').textContent = state.code;

  const list = el('lobby-list');
  list.innerHTML = '';
  for (const p of state.players) {
    const item = document.createElement('li');
    item.className = `roster__item${p.id === me.id ? ' roster__item--you' : ''}${p.connected ? '' : ' roster__item--offline'}`;
    item.innerHTML = `<span>${escapeHtml(p.name)}</span>`;
    if (p.hue != null) item.style.borderLeft = `5px solid hsl(${p.hue}, 88%, 68%)`;

    if (p.isHost) {
      item.insertAdjacentHTML('beforeend', '<span class="roster__tag">host</span>');
    }

    list.appendChild(item);
  }

  const enough = state.players.length >= 2;
  el('start-btn').hidden = !me.isHost;
  el('start-btn').disabled = !enough || !state.spotifyReady;

  if (!state.spotifyReady) {
    el('lobby-note').textContent = state.sets?.active?.some(set => set.id === 'classics' || set.id === 'catalog')
      ? 'Waiting for the Apple TV to reconnect.'
      : 'The TV screen still needs to connect to Spotify.';
  } else if (!enough) {
    el('lobby-note').textContent = 'Waiting for one more player.';
  } else if (me.isHost) {
    el('lobby-note').textContent = 'Everyone in? Start when you are ready.';
  } else {
    const host = state.players.find((p) => p.isHost);
    el('lobby-note').textContent = `${host ? host.name : 'The host'} starts the game.`;
  }
}

function renderWaiting() {
  show('screen-waiting');
  reelSignature = null;

  const placer = state.players.find((p) => p.id === state.placerId);
  const playing = state.phase === 'playing' || state.phase === 'steal_placing';
  const intro = state.phase === 'turn_intro';
  const verdict = state.phase === 'steal_verdict' ? state.stealOutcome : null;
  const stealerName = state.stealClaim?.playerName;

  if (verdict) {
    const mine = verdict.playerName === me.name;
    el('waiting-eyebrow').textContent = verdict.success ? 'Stolen' : 'Denied';
    el('waiting-title').textContent = verdict.success
      ? (mine ? 'You got it' : `${verdict.playerName} got it`)
      : (mine ? 'Not this time' : `${verdict.playerName} missed`);
    el('waiting-note').textContent = verdict.success
      ? 'The card goes to them to place.'
      : verdict.lostCard
        ? `A wrong steal costs a card: ${verdict.lostCard.year} — ${verdict.lostCard.title} goes back in the crate.`
        : 'The song picks up where it left off.';
  } else {
    el('waiting-eyebrow').textContent = intro ? 'Next up' : playing ? 'Listening' : 'Hold on';
    el('waiting-title').textContent = playing || intro
      ? (placer ? `${placer.name} is up` : 'Waiting')
      : (stealerName ? `${stealerName} is naming it` : 'Waiting');
    el('waiting-note').textContent = intro
      ? 'The next song is about to start.'
      : playing
        ? state.phase === 'steal_placing' ? 'They stole the song. Watch the clock.' : 'A song is playing on the TV. No year, no title, no clues.'
        : (stealerName ? `${stealerName} is picking their answer.` : 'The table is sorting something out.');
  }

  if (playing && state.playbackFailed) {
    el('waiting-eyebrow').textContent = 'Playback paused';
    el('waiting-note').textContent = me.isHost
      ? state.canRetry ? 'Retry reconnects Spotify and keeps this song.' : 'Skip this song to keep playing.'
      : 'Waiting for the host to fix the music.';
  }
  const wave = el('waiting-wave');
  if (!wave.childElementCount) buildWave(wave, 28);
  wave.classList.toggle('is-idle', !playing || state.playbackFailed);

  renderVerticalTimeline(el('waiting-timeline'));
  renderStealButton(playing);

  // Not a Hitster rule — only offered when a track has actually failed to play.
  rescue('', me.isHost && playing && state.playbackFailed);
}

/**
 * The steal button spends most of a song locked. It counts itself down rather
 * than just sitting greyed out, so the wait reads as part of the game.
 */
let stealOpensAt = 0;
let placementDeadline = 0;
let stealCountdown = null;

function renderStealButton(playing) {
  const button = el('steal-btn');
  const note = el('steal-note');
  const blocked = state.stealBlocked.includes(me.id);

  clearInterval(stealCountdown);

  if (placementDeadline) {
    button.disabled = true;
    note.textContent = 'No steals left. The song goes back in the crate if time runs out.';
    const tick = () => { button.textContent = 'Time to place · ' + secondsLeft(placementDeadline) + 's'; };
    tick();
    stealCountdown = setInterval(tick, 200);
    return;
  }
  if (!playing || blocked || state.stealClaim) {
    button.disabled = true;
    button.textContent = 'Steal';
    note.textContent = blocked
      ? 'You already used your steal on this song.'
      : 'The steal window is closed.';
    return;
  }

  const tick = () => {
    if (!state.stealClockStarted) {
      button.disabled = true;
      button.textContent = 'Waiting for music';
      note.textContent = 'The steal clock starts with the first audible note.';
      return;
    }
    const remaining = stealOpensAt - Date.now();
    if (remaining > 0) {
      button.disabled = true;
      button.textContent = `Steal in ${Math.ceil(remaining / 1000)}`;
      note.textContent = state.phase === 'steal_placing'
        ? 'Get ready to steal it back.'
        : 'Listen first. Stealing opens when the countdown ends.';
      return;
    }
    clearInterval(stealCountdown);
    button.disabled = false;
    button.textContent = 'Steal';
    note.textContent = `${state.stealQuestionMs / 1000}s for the title, then ${state.stealQuestionMs / 1000}s for the artist.`;
  };

  stealCountdown = setInterval(tick, 200);
  tick();
}

// ---------------------------------------------------------------------------
// Placement wheel
// ---------------------------------------------------------------------------

/** Year row height in px. Must match .wrow in the stylesheet. */
const ROW_H = 62;

function secondsLeft(deadline) {
  return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
}

function renderPlace() {
  show('screen-place');
  const tick = () => {
    const stolen = state.phase === 'steal_placing';
    const left = secondsLeft(placementDeadline || stealOpensAt);
    el('place-label').textContent = placementDeadline ? 'Time to place'
      : !stolen ? 'Your turn' : left ? 'Stolen · Steals in' : 'Stolen · Steals open';
    const timer = el('place-time');
    timer.hidden = !placementDeadline && !(stolen && left);
    timer.textContent = timer.hidden ? '' : left + 's';
  };
  tick();
  if (placementDeadline || state.phase === 'steal_placing') stealCountdown = setInterval(tick, 200);
  el('place-btn').disabled = !state.stealClockStarted;
  el('place-btn').textContent = state.stealClockStarted ? 'Place it here' : state.playbackFailed ? 'Playback failed' : state.sets?.active?.some(set => set.id === 'catalog')
    ? 'Open guesses on the TV' : 'Waiting for music…';
  rescue('-2', me.isHost && state.playbackFailed);

  const timeline = me.timeline;
  // cardsLeft ticks down once per turn, so a wrong guess — which leaves the
  // timeline untouched — still counts as a new turn and recentres the wheel.
  const signature = `${timeline.map((c) => c.year).join(',')}|${state.cardsLeft}`;

  const fresh = signature !== reelSignature;
  if (fresh) {
    reelSignature = signature;
    buildWheel(timeline);
    // Open in the middle so the first scroll is short in either direction.
    scrollToGap(Math.floor(timeline.length / 2), false);
  }
  updateWheel();

  // The screen was hidden a moment ago, so the scroller only reaches its real
  // height after this frame. Re-measure once it has, or the end slots can't
  // reach the beam.
  requestAnimationFrame(() => {
    if (el('screen-place').hidden) return;
    if (sizeWheelPadding() || fresh) scrollToGap(selectedGap, false);
  });
}

function buildWheel(timeline) {
  const rail = el('wheel-rail');
  rail.innerHTML = '';

  const pad = document.createElement('div');
  pad.className = 'wheel__pad';
  rail.appendChild(pad);

  // marker, year, marker, year … marker. The markers are the snap targets;
  // the years are just labels that part around the fixed centre card.
  for (let i = 0; i <= timeline.length; i++) {
    const mark = document.createElement('div');
    mark.className = 'wmark';
    mark.dataset.gap = String(i);
    mark.setAttribute('role', 'option');
    rail.appendChild(mark);

    const card = timeline[i];
    if (!card) continue;
    const row = document.createElement('div');
    row.className = 'wrow';
    row.textContent = card.year;
    rail.appendChild(row);
  }

  const padEnd = document.createElement('div');
  padEnd.className = 'wheel__pad';
  rail.appendChild(padEnd);

  sizeWheelPadding();
}

/**
 * Half a viewport of padding at each end, so the boundaries before the first
 * year and after the last can still reach the centre. The markers are
 * zero-height, so this is exactly half the scroller rather than half a row.
 */
function sizeWheelPadding() {
  const scroller = el('wheel-scroll');
  const pads = el('wheel-rail').querySelectorAll('.wheel__pad');
  const height = Math.max(0, scroller.clientHeight / 2);
  let changed = false;
  pads.forEach((pad) => {
    const next = `${height}px`;
    if (pad.style.height !== next) { pad.style.height = next; changed = true; }
  });
  return changed;
}

/*
 * The scroller only reaches its real height once the flex layout settles, and
 * the first sizing pass runs before that — leaving the padding too short and
 * the end slots unreachable. Watching the element catches that settle, plus
 * every later resize, without guessing at timings.
 */
if (window.ResizeObserver) {
  new ResizeObserver(() => {
    if (el('screen-place').hidden) return;
    if (sizeWheelPadding()) scrollToGap(selectedGap, false);
  }).observe(el('wheel-scroll'));
}

function scrollToGap(index, smooth = true) {
  const scroller = el('wheel-scroll');
  const mark = el('wheel-rail').querySelector(`.wmark[data-gap="${index}"]`);
  if (!mark) return;
  scroller.scrollTo({ top: mark.offsetTop - scroller.clientHeight / 2, behavior: smooth ? 'smooth' : 'auto' });
  // Snap picks this up on settle, but update immediately so the label is right.
  selectedGap = index;
  updateWheel();
}

// The full phone becomes the scroll surface when it is this player's turn.
// Reaching for the thin rail wastes the short placement window; controls keep
// their normal click/tap behaviour because only wheel input is redirected.
document.addEventListener('wheel', (event) => {
  if (el('screen-place').hidden || event.ctrlKey) return;
  const delta = event.deltaY || event.deltaX;
  if (!delta) return;
  event.preventDefault();
  el('wheel-scroll').scrollBy({ top: delta, behavior: 'auto' });
}, { passive: false });

let wheelTouchY = null;
document.addEventListener('touchstart', (event) => {
  if (!el('screen-place').hidden) wheelTouchY = event.touches[0]?.clientY ?? null;
}, { passive: true });
document.addEventListener('touchmove', (event) => {
  if (el('screen-place').hidden || wheelTouchY === null) return;
  const y = event.touches[0]?.clientY;
  if (y === undefined) return;
  const delta = wheelTouchY - y;
  if (!delta) return;
  event.preventDefault();
  el('wheel-scroll').scrollBy({ top: delta, behavior: 'auto' });
  wheelTouchY = y;
}, { passive: false });
document.addEventListener('touchend', () => { wheelTouchY = null; }, { passive: true });

/** How far the years part to make room for the card sitting between them. */
const GAP_H = 74;

/**
 * Parts the years around the centre card, fades them off with distance, and
 * works out which boundary is currently under it. Runs on every scroll frame,
 * so it only writes inline custom properties — no layout thrash.
 */
function updateWheel() {
  const scroller = el('wheel-scroll');
  const rail = el('wheel-rail');
  if (!rail.childElementCount) return;

  const centre = scroller.scrollTop + scroller.clientHeight / 2;
  let bestGap = selectedGap;
  let bestDistance = Infinity;

  for (const node of rail.children) {
    if (node.classList.contains('wheel__pad')) continue;

    const nodeCentre = node.offsetTop + node.offsetHeight / 2;
    const offset = nodeCentre - centre;

    if (node.classList.contains('wmark')) {
      const distance = Math.abs(offset);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestGap = Number(node.dataset.gap);
      }
      continue;
    }

    // Years above the centre slide up, years below slide down — that split is
    // the gap the card occupies, and it's always in the middle.
    node.style.setProperty('--shift', `${offset < 0 ? -GAP_H / 2 : GAP_H / 2}px`);

    // Fall off over roughly three rows, then hold, so distant years stay
    // legible rather than collapsing to nothing.
    const falloff = Math.min(Math.abs(offset) / (ROW_H * 3), 1);
    node.style.setProperty('--s', String(1 - falloff * 0.3));
    node.style.setProperty('--o', String(1 - falloff * 0.6));
  }

  selectedGap = bestGap;
  el('gap-label').textContent = gapLabel(me.timeline, bestGap);
}

window.addEventListener('resize', () => {
  if (el('screen-place').hidden) return;
  sizeWheelPadding();
  scrollToGap(selectedGap, false);
});

function gapLabel(timeline, index) {
  const before = timeline[index - 1];
  const after = timeline[index];
  if (!before && !after) return 'Anywhere';
  if (!before) return `Before ${after.year}`;
  if (!after) return `After ${before.year}`;
  return `Between ${before.year} and ${after.year}`;
}

// ---------------------------------------------------------------------------
// Steal quiz — one question per screen, tap to answer, no confirm.
// ---------------------------------------------------------------------------

function renderStealChoice() {
  show('screen-steal-choice');

  if (!stealChoices) {
    // steal_choices lands a beat after game_state; nothing to show yet.
    el('quiz-choices').innerHTML = '';
    return;
  }

  const onTitle = stealChoices.question === 'title';
  el('quiz-step').textContent = onTitle ? 'Question 1 of 2' : 'Question 2 of 2';
  el('quiz-title').textContent = onTitle ? 'Which song is this?' : 'Who is it by?';

  const { options } = stealChoices;
  const container = el('quiz-choices');
  container.innerHTML = '';

  options.forEach((text, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'choice';
    button.textContent = text;
    button.addEventListener('click', () => pickAnswer(i), { once: true });
    container.appendChild(button);
  });
}

function pickAnswer(index) {
  if (!stealChoices) return;

  const { questionId } = stealChoices;
  stealChoices = null;
  el('quiz-choices').replaceChildren();
  send('submit_steal_answer', { questionId, index });
}

/** Mirrors the server's deadline so the stealer can see it running out. */
function startQuizClock() {
  clearInterval(quizTimer);
  const tick = () => {
    if (!quizDeadline) return;
    const total = state.stealQuestionMs;
    const remaining = Math.max(0, quizDeadline - Date.now());
    const seconds = Math.ceil(remaining / 1000);

    el('quiz-clock').textContent = String(seconds);
    el('quiz-clock').classList.toggle('quiz__clock--urgent', remaining <= 1500);
    el('quiz-bar-fill').style.transform = `scaleX(${remaining / total})`;
    el('quiz-bar-fill').parentElement.classList.toggle('quiz__bar--urgent', remaining <= 1500);
  };
  tick();
  quizTimer = setInterval(tick, 50);
}

function renderReveal() {
  show('screen-reveal');
  reelSignature = null;

  const reveal = state.lastReveal;
  if (!reveal) return;

  const mine = reveal.placerId === me.id;
  const tone = reveal.correct ? 'good' : 'bad';
  const headline = reveal.timedOut ? 'Time’s up' : reveal.correct
    ? (mine ? 'You got it' : `${reveal.placerName} got it`)
    : (mine ? 'Not quite' : `${reveal.placerName} missed`);

  el('reveal-body').className = `reveal reveal--${tone}`;
  el('reveal-body').innerHTML = `
    <div class="reveal__emoji">${reveal.correct ? '🎉' : '😬'}</div>
    <p class="reveal__headline reveal__headline--${tone}">${escapeHtml(headline)}</p>
    ${reveal.card.albumArt ? `<img class="reveal__art" src="${reveal.card.albumArt}" alt="" onerror="this.remove()" />` : ''}
    <span class="reveal__year">${reveal.card.year}</span>
    <p class="reveal__track">${escapeHtml(reveal.card.title)}</p>
    <p class="reveal__artist">${escapeHtml(reveal.card.artist)}</p>
    <p class="note">${reveal.correct ? '+1 card' : 'The card goes back in the crate.'}</p>`;

  // The game advances itself; this button only cuts the wait short.
  el('next-btn').hidden = !(mine || me.isHost);
  el('next-btn').disabled = false;
  el('next-btn').textContent = 'Skip ahead';

  const key = `${state.round}:${reveal.placerId}:${reveal.card.title}`;
  if (key !== lastRevealKey) {
    lastRevealKey = key;
    // A phone rejoining mid-reveal should see only the remaining time.
    const elapsed = state.revealMs - (state.revealRemainingMs ?? state.revealMs);
    el('reveal-note').innerHTML = `<span class="nextbar"><i style="animation-duration:${state.revealMs}ms;animation-delay:-${elapsed}ms"></i></span>`;
    if (reveal.correct && mine) confetti();
  }
}

function renderOver() {
  show('screen-over');
  const winner = state.winner;
  // Running the crate dry is the only ending that can be shared, and claiming
  // a clean win to everyone in a four-way tie would be a lie on every phone
  // except one.
  const drawn = winner?.tiedWith?.length > 1 ? winner.tiedWith : null;

  if (drawn) {
    const names = drawn.length <= 2
      ? drawn.join(' & ')
      : `${drawn.slice(0, -1).join(', ')} & ${drawn[drawn.length - 1]}`;
    el('over-title').textContent = drawn.includes(me.name) ? 'You draw' : 'It’s a draw';
    el('over-note').textContent = `${names} — ${winner.score} cards each.`;
  } else if (winner) {
    el('over-title').textContent = winner.id === me.id ? 'You win' : `${winner.name} wins`;
    el('over-note').textContent = `${winner.score} card${winner.score === 1 ? '' : 's'} on the timeline.`;
  } else {
    el('over-title').textContent = 'Out of songs';
    el('over-note').textContent = 'The crate is empty.';
  }

  const list = el('over-list');
  list.innerHTML = '';
  for (const p of [...state.players].sort((a, b) => b.score - a.score)) {
    const item = document.createElement('li');
    item.className = `roster__item${p.id === me.id ? ' roster__item--you' : ''}`;
    if (p.score === winner?.score) item.classList.add('leader');
    item.innerHTML = `<span>${escapeHtml(p.name)}${p.id === me.id ? ' (you)' : ''}</span><span class="roster__score">${p.score}</span>`;
    list.appendChild(item);
  }

  el('return-lobby-btn').hidden = !me.isHost;
  el('new-room-btn').hidden = !me.isHost;
  el('over-hint').textContent = me.isHost
    ? 'Return to lobby keeps this room and everyone in it. New room changes the code.'
    : 'The host can return everyone to this lobby, or open a new room.';
}

function renderVerticalTimeline(container) {
  container.innerHTML = '';

  if (!me.timeline.length) {
    const empty = document.createElement('li');
    empty.className = 'note';
    empty.textContent = 'No cards yet.';
    container.appendChild(empty);
    return;
  }

  for (const card of me.timeline) {
    const item = document.createElement('li');
    item.className = 'trow';
    item.innerHTML = `
      <span class="trow__year">${card.year}</span>
      <span class="trow__meta">
        <p class="trow__title">${escapeHtml(card.title)}</p>
        <p class="trow__artist">${escapeHtml(card.artist)}</p>
      </span>`;
    container.appendChild(item);
  }
}

// ---------------------------------------------------------------------------
// Flourishes
// ---------------------------------------------------------------------------

function buildWave(node, count) {
  node.innerHTML = '';
  for (let i = 0; i < count; i++) {
    const bar = document.createElement('i');
    bar.style.animationDuration = `${420 + Math.random() * 640}ms`;
    bar.style.animationDelay = `${-Math.random() * 900}ms`;
    node.appendChild(bar);
  }
}

function confetti() {
  const stage = el('confetti');
  const colors = ['#4A6FA5', '#E08A3C', '#C4453D', '#A9BDD6'];
  for (let i = 0; i < 60; i++) {
    const piece = document.createElement('i');
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = colors[i % colors.length];
    piece.style.animationDuration = `${1.6 + Math.random() * 1.4}s`;
    piece.style.animationDelay = `${Math.random() * 0.35}s`;
    piece.style.transform = `rotate(${Math.random() * 360}deg)`;
    stage.appendChild(piece);
    setTimeout(() => piece.remove(), 3600);
  }
  if (navigator.vibrate) navigator.vibrate([12, 40, 12]);
}

let toastTimer = null;

function toast(message) {
  const node = el('phone-toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 3600);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}
