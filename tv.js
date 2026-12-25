// Show only the Game Night home address: its Join a room takes any code.
const siteOf = (url) => {
  try {
    const link = new URL(url);
    return (link.host + link.pathname.replace(/\/(?:hitster|j)(?:\/.*)?$/, '')).replace(/\/$/, '');
  } catch {
    return '';
  }
};

// Only the SDK knows the current recording before the game reveals it.
const demoMode = new URLSearchParams(location.search).get('demo') === '1';
const socket = io({ autoConnect: !demoMode });
const el = (id) => document.getElementById(id);
const ROOM_KEY = 'hitster.tv.room';

let state = null;
let player = null;
let deviceId = null;
let reconnecting = null;
let accessToken = null;
let pendingUri = null;
let progressTimer = null;
let expectedTrackUri = null;
let reportedPlaybackUri = null;
/** Identifies the reveal currently on screen, so it animates exactly once. */
let shownRevealKey = null;
let shownPhase = null;
/** Local countdown state, refreshed from each broadcast's relative timings. */
let stealOpensAt = 0;
let placementDeadline = 0;
let answerDeadline = 0;
let clockTimer = null;

// A tiny, deliberately broad lobby crate. These are already resolved entries
// from this game's catalogue, so the playlist never depends on a search result
// or a region-specific matching pass at the moment people are joining.
const LOBBY_TRACKS = [
  'spotify:track:4YCnTYbq3oL1Lqpyxg33CU', // Chubby Checker — The Twist
  'spotify:track:0GjEhVFGZW8afUYGChu3Rr', // ABBA — Dancing Queen
  'spotify:track:5nIKYdgxzThw3xsSB7Wi62', // The Killers — Mr. Brightside
  'spotify:track:2R9U8R4ZcOoDWg3jjHjQLr', // OutKast — Hey Ya!
  'spotify:track:5IVuqXILoxVWvWEPm82Jxr', // Beyoncé — Crazy in Love
  'spotify:track:2SpEHTbUuebeLkgs9QB7Ue', // Dolly Parton — Jolene
  'spotify:track:69kOkLUCkxIZYexIgSG8rq', // Daft Punk — Get Lucky
  'spotify:track:0DiWol3AO6WpXZgp0goxAV', // Daft Punk — One More Time
];
const LOBBY_PLAYLIST_NAME = 'Hitster Lobby';
const LOBBY_PLAYLIST_KEY = 'hitster.lobbyPlaylist';
const LOBBY_FIRST_TRACK_KEY = 'hitster.lobbyFirstTrack';
let lobbyWanted = false;
let lobbyStarting = false;
let lobbyPlaybackStarted = false;

// Keep the record audible while the table reads the result and the next-turn
// countdown. It ducks briefly for spoken/UI moments, then returns to the
// slider's chosen level as soon as active play resumes.
let musicVolume = 60;
let musicDucked = false;
// A separate multiplier lets a song taper out without overwriting the
// room's saved volume setting. New tracks always restore it to full.
let trackFade = 1;
let fadeTimer = null;
let fadePromise = null;
let finishFade = null;
let gameTrackLoaded = false;

// ---------------------------------------------------------------------------
// Boot
//
// The Spotify SDK <script> tag calls window.onSpotifyWebPlaybackSDKReady() the
// moment it finishes loading its own runtime — on its own schedule, not ours.
// That can easily land before our async auth check resolves, so this callback
// has to exist synchronously from the first tick, not get assigned later
// inside an async function. If it doesn't exist yet when the SDK looks for it,
// the SDK just drops the call; nothing ever retries it.
// ---------------------------------------------------------------------------

let sdkLoaded = false;
/**
 * Whether this tab has been allowed to make sound yet. Browsers block audio
 * until the page has been interacted with, and the game is started from a
 * phone — so without an explicit tap here, playback fails silently forever.
 */
let audioReady = false;
// One startup job owns the SDK until the requested recording advances from zero.
let startingTrack = false;
let trackRequest = null;
let missingSince = 0;
let recoveryUsed = false;

window.onSpotifyWebPlaybackSDKReady = () => {
  // Retries can leave more than one copy of the SDK in flight, and a second
  // initPlayer() would register a second device and fight the first for
  // playback. First one home wins.
  if (sdkLoaded) return;
  sdkLoaded = true;
  clearTimeout(sdkRetryTimer);
  bootStatus('Connecting to Spotify…');
  if (accessToken) initPlayer();
};

/**
 * Keep trying to load the Web Playback SDK.
 *
 * The <script> tag in the page is a single shot: if it fails — and
 * sdk.scdn.co does go missing for minutes at a time — nothing ever retries it,
 * the ready callback never fires, and the screen is dead for the rest of the
 * night with no way back except a manual reload. Since the failure is
 * transient, simply asking again fixes it.
 */
let sdkRetryTimer = null;
let sdkAttempts = 0;

function ensureSdkLoaded() {
  if (sdkLoaded) return;
  // Grows, then settles: quick retries cover a blip, and the slower ones keep
  // going through the ~5 minutes a negative DNS answer stays cached.
  const backoff = [4000, 5000, 8000, 12000, 20000];
  const wait = backoff[Math.min(sdkAttempts, backoff.length - 1)];

  sdkRetryTimer = setTimeout(() => {
    if (sdkLoaded) return;
    sdkAttempts += 1;
    bootStatus(`Spotify’s player is slow to answer — trying again (attempt ${sdkAttempts + 1}).`);

    const script = document.createElement('script');
    // A fresh URL each time, so a cached failure is not what gets reused.
    script.src = `https://sdk.scdn.co/spotify-player.js?retry=${Date.now()}`;
    script.onerror = () => script.remove();
    document.head.appendChild(script);

    ensureSdkLoaded();
  }, wait);
}

(async function boot() {
  if (demoMode) {
    const demo = document.createElement('script');
    demo.src = '/Game-Night/tv-demo.js';
    document.body.append(demo);
    return;
  }
  accessToken = await SpotifyAuth.getToken();
  if (!accessToken) return showAuthGate();
  startSpotify();
})();

function startSpotify() {
  el('auth').hidden = true;
  // Something has to be on screen from here until the first game state, which
  // is several round trips away: the SDK has to load, the player has to reach
  // ready, and only then does this screen have a room to draw.
  showBooting();
  if (sdkLoaded) initPlayer();
  // else initPlayer() runs once onSpotifyWebPlaybackSDKReady fires above —
  // and this keeps asking for the SDK until that happens.
  else {
    const sdk = document.createElement('script');
    sdk.src = 'https://sdk.scdn.co/spotify-player.js';
    document.head.append(sdk);
    ensureSdkLoaded();
  }
}

/**
 * The connecting screen. Reports which step it is on, because the three ways
 * this stalls — a blocked SDK script, a token Spotify no longer accepts, an
 * account without Premium — are otherwise indistinguishable from each other
 * and from a page that simply failed to render.
 */
let bootWatchdog = null;

function showBooting() {
  el('booting').hidden = false;
  el('booting-reload').addEventListener('click', () => location.reload(), { once: true });
  el('booting-signout').addEventListener('click', () => {
    SpotifyAuth.logout();
    location.reload();
  }, { once: true });
  // Long enough not to fire on a slow-but-fine start, short enough that nobody
  // stands there wondering whether the screen is broken.
  bootWatchdog = setTimeout(async () => {
    el('booting-status').textContent = sdkLoaded
      ? 'Spotify is taking longer than it should. It usually means this account is not Premium, or the sign-in has expired.'
      : await diagnoseMissingSdk();
    el('booting-actions').hidden = false;
  }, 10000);
}

/**
 * "The script didn't load" has three very different causes, and telling someone
 * to check their wifi when Spotify's own CDN is down wastes their evening. So
 * ask the network: if this screen can reach the game server and the wider
 * internet but not the SDK host, the problem is at Spotify's end.
 */
async function diagnoseMissingSdk() {
  const reachable = async (url) => {
    try {
      await fetch(url, { mode: 'no-cors', cache: 'no-store' });
      return true;
    } catch {
      return false;
    }
  };

  const [sdkUp, spotifyUp] = await Promise.all([
    reachable('https://sdk.scdn.co/spotify-player.js'),
    reachable('https://open.spotify.com/'),
  ]);

  if (sdkUp) return 'The Spotify player script is reachable but has not started. Still trying — reloading may be quicker.';
  if (spotifyUp) {
    return 'Spotify’s player CDN (sdk.scdn.co) is not answering, though the rest of Spotify is. '
      + 'That is an outage at their end, and it usually passes within a few minutes. '
      + 'This screen keeps retrying on its own.';
  }
  return 'This screen cannot reach Spotify at all. Check its internet connection, '
    + 'or whether the network blocks sdk.scdn.co. It keeps retrying either way.';
}

function bootStatus(message) {
  if (el('booting').hidden) return;
  el('booting-status').textContent = message;
}

function hideBooting() {
  clearTimeout(bootWatchdog);
  el('booting').hidden = true;
}

function showAuthGate() {
  hideBooting();
  el('auth').hidden = false;
  const button = el('pair-btn');
  const local = el('auth-btn');
  const message = el('auth-error');
  const embedded = window.parent !== window;
  let pending;
  local.hidden = embedded;
  local.onclick = async () => {
    try {
      socket.emit('spotify_cancel');
      await SpotifyAuth.login('/Game-Night/hitster/tv/');
    } catch (err) { reset(err.message); }
  };

  function reset(reason) {
    pending = null;
    el('pair-card').hidden = true;
    el('auth-art').hidden = false;
    el('pair-qr').removeAttribute('src');
    button.disabled = local.disabled = false;
    button.textContent = 'Sign in with phone';
    message.textContent = reason;
  }

  async function pair() {
    reset('');
    button.textContent = 'Preparing QR code…';
    button.disabled = true;
    try {
      const { verifier, challenge } = await SpotifyAuth.createProof();
      const reply = await socket.timeout(15000).emitWithAck('spotify_pair', { challenge });
      if (reply.error) return reset(reply.error);
      pending = { id: reply.id, verifier };
      el('pair-qr').src = reply.qr;
      el('pair-pin').textContent = reply.pin;
      el('auth-art').hidden = true;
      el('pair-card').hidden = false;
      button.textContent = 'New QR code';
      button.disabled = false;
    } catch {
      reset('Couldn’t prepare sign-in. Check your connection and try again.');
    }
  }

  button.onclick = pair;
  socket.on('spotify_expired', id => {
    if (pending?.id === id) reset('This sign-in expired or was cancelled. Request a new QR code.');
  });
  socket.on('disconnect', () => {
    if (pending) reset('Connection interrupted. Request a new QR code.');
  });
  socket.on('spotify_code', async ({ id, code }, ack) => {
    if (pending?.id !== id) return ack({ ok: false });
    const { verifier } = pending;
    pending = null;
    button.disabled = local.disabled = true;
    button.textContent = 'Connecting Spotify…';
    el('pair-card').hidden = true;
    el('auth-art').hidden = false;
    try {
      accessToken = await SpotifyAuth.exchange(code, verifier);
    } catch {
      ack({ ok: false });
      return reset('Spotify could not connect. Scan a new QR code to try again.');
    }
    ack({ ok: true });
    startSpotify();
  });
  if (embedded) pair();
}

el('spotify-signout').onclick = () => {
  SpotifyAuth.logout();
  location.reload();
};


/**
 * Unblock audio on this tab.
 *
 * activateElement() is the SDK's hook for unmuting the underlying audio
 * element, and browsers only honour it once the page has been interacted with.
 * Rather than making that interaction a screen everyone has to clear, this is
 * attempted quietly: on player ready, and off the back of any stray click or
 * key press anywhere on the page. Most of the time one of those lands and the
 * gate is never seen at all.
 *
 * Returns whether audio is now live.
 */
async function tryUnlockAudio() {
  if (audioReady) return true;
  if (!player) return false;
  try {
    await player.activateElement();
  } catch {
    return false;
  }
  // The same gesture unlocks the effects; an AudioContext stays suspended
  // until one has happened.
  SFX.unlock();
  audioReady = true;
  el('audio').hidden = true;
  if (pendingUri) {
    playTrack(pendingUri);
  } else if (lobbyWanted) {
    startLobbyPlayback();
  }
  return true;
}

/**
 * Any interaction with the page is a good enough gesture, so every one of them
 * is treated as consent to make sound. Stays attached until it works — a click
 * that lands before the player exists must not use up the only chance.
 */
function watchForGesture() {
  const onGesture = async () => {
    if (await tryUnlockAudio()) {
      for (const type of ['pointerdown', 'keydown', 'touchend']) {
        document.removeEventListener(type, onGesture, true);
      }
    }
  };
  for (const type of ['pointerdown', 'keydown', 'touchend']) {
    document.addEventListener(type, onGesture, true);
  }
}

/**
 * The fallback, shown only when a track is genuinely waiting and the browser
 * has still refused every quiet attempt. It is not part of the normal path —
 * if it is on screen, the alternative is silence with no explanation.
 */
function showAudioGate() {
  el('audio').hidden = false;
  el('audio-btn').focus();
}

function wireAudioGate() {
  el('audio-btn').onclick = async () => {
    if (!await tryUnlockAudio()) el('audio-error').textContent = 'Sound is still blocked. Allow audio for this site and tap again.';
  };
  player.addListener('autoplay_failed', () => {
    audioReady = false;
    if (!expectedTrackUri) return;
    pendingUri = expectedTrackUri;
    cancelStart();
    showAudioGate();
  });
}

function initPlayer() {
  player = new Spotify.Player({
    name: 'Hitster TV',
    getOAuthToken: (cb) => SpotifyAuth.getToken().then((token) => {
      accessToken = token;
      cb(token);
    }),
    volume: savedVolume() / 100,
  });

  player.addListener('ready', async ({ device_id }) => {
    deviceId = device_id;
    // A replacement Spotify device still belongs to this room. Registering
    // again would replay song_started and cancel the recovery in progress.
    if (reconnecting) return;
    bootStatus('Opening the room…');
    await transferPlaybackHere();
    // joinRoom() sends register_tv, which is what attaches this socket to a
    // room server-side. spotify_ready must go out after that, or the server
    // finds no room for this socket yet and silently drops it.
    joinRoom();
    socket.emit('spotify_ready');
    // Worth a try without any gesture: a browser that has heard music from
    // this origin before will often just allow it, and then there is nothing
    // for anyone to dismiss.
    await tryUnlockAudio();
    if (pendingUri && audioReady) playTrack(pendingUri);
    // A room state can arrive before the browser accepts audio. Re-evaluate the
    // lobby here so the first qualifying gesture starts its playlist too.
    syncLobbyPlayback(state?.phase === 'lobby');
  });

  player.addListener('not_ready', ({ device_id } = {}) => {
    if (device_id && device_id !== deviceId) return;
    deviceId = null;
    if (['playing', 'steal_placing', 'steal_choosing', 'steal_verdict'].includes(state?.phase)
        && expectedTrackUri && !startingTrack && !pendingUri && !reconnecting) {
      playTrack(expectedTrackUri, true);
    }
  });

  player.addListener('initialization_error', ({ message }) => fatal(message));
  player.addListener('authentication_error', ({ message }) => {
    SpotifyAuth.logout();
    fatal(`${message} — sign in again.`);
  });
  player.addListener('account_error', () => {
    fatal('The Web Playback SDK needs a Spotify Premium account. Sign in with a Premium account on this screen.');
  });

  player.connect();
  watchForGesture();
  wireAudioGate();
  wireVolume();
  wireGameMenu();
  wireSetsPanel();
  startProgressLoop();
  startClockLoop();
}

function fatal(message) {
  hideBooting();
  el('pair-btn').disabled = false;
  el('pair-btn').textContent = 'Sign in again';
  el('pair-btn').onclick = () => { SpotifyAuth.logout(); location.reload(); };
  el('auth-btn').hidden = true;
  el('auth').hidden = false;
  el('auth-error').textContent = message;
}

// ---------------------------------------------------------------------------
// Spotify playback
// ---------------------------------------------------------------------------

async function spotifyFetch(path, options = {}) {
  const token = await SpotifyAuth.getToken();
  return fetch(`https://api.spotify.com/v1${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
}

/** Make this browser tab the active Spotify device without starting anything. */
function transferPlaybackHere(signal) {
  return spotifyFetch('/me/player', {
    method: 'PUT', signal,
    body: JSON.stringify({ device_ids: [deviceId], play: false }),
  }).catch(() => {});
}

/**
 * Every load of this page registers a fresh "Hitster TV" device, and Spotify
 * keeps the previous one listed for a while after the page is gone. Playback
 * can therefore land on a stale device rather than this player — and when it
 * does, getCurrentState() here returns null forever, so the progress bar sits
 * at 0:00 while Spotify reports the track as playing somewhere else.
 * Claiming the device before every play keeps this page authoritative.
 */
async function claimDevice(signal) {
  await transferPlaybackHere(signal);
  // Spotify needs a beat to move the session across.
  await new Promise((resolve) => setTimeout(resolve, 400));
}

function cancelStart() {
  trackRequest?.abort();
  trackRequest = null;
  startingTrack = false;
}

function clearTrack() {
  cancelStart();
  expectedTrackUri = reportedPlaybackUri = pendingUri = null;
  el('audio').hidden = true;
  missingSince = 0;
}

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

// Samsung's older Chromium supports AbortController but not throwIfAborted.
function checkRequest(signal) {
  if (signal.aborted) throw new Error('Playback request cancelled');
}

async function reconnectDevice(signal) {
  // A stalled SDK connection can outlive its request. Release its ready
  // handler on cancellation without affecting a newer connection.
  reconnecting = signal;
  const release = () => { if (reconnecting === signal) reconnecting = null; };
  signal.addEventListener('abort', release);
  deviceId = null;
  try {
    player.disconnect();
    if (await player.connect() === false) throw new Error('Spotify is offline');
    while (!deviceId) {
      checkRequest(signal);
      await delay(80);
    }
  } finally {
    signal.removeEventListener('abort', release);
    release();
  }
}

function isRecording(sample, uri) {
  const song = sample?.track_window?.current_track;
  // Spotify can substitute an equivalent recording in the listener's market.
  return song?.uri === uri || song?.linked_from?.uri === uri;
}

async function startAtZero(uri, signal, reconnect) {
  if (reconnect || !deviceId) await reconnectDevice(signal);
  checkRequest(signal);
  await claimDevice(signal);
  checkRequest(signal);
  const response = await spotifyFetch('/me/player/play?device_id=' + deviceId, {
    method: 'PUT', signal, body: JSON.stringify({ uris: [uri], position_ms: 0 }),
  });
  checkRequest(signal);
  if (!response.ok) {
    const error = new Error('Spotify rejected playback');
    error.status = response.status;
    throw error;
  }
  let rewound = false;
  let resumed = false;
  let firstPosition = null;
  let started = performance.now();
  while (true) {
    const sample = await player.getCurrentState().catch(() => null);
    checkRequest(signal);
    if (isRecording(sample, uri) && Number.isFinite(sample.position)) {
      // A slow SDK can deliver its first frame well after 300 ms. Validate
      // against elapsed time, then require movement on the same recording.
      const nearStart = sample.position <= performance.now() - started + 350;
      if (!nearStart && !rewound) {
        firstPosition = null;
        started = performance.now();
        await player.seek(0);
        rewound = true;
      } else if (sample.paused && !resumed) {
        await player.resume();
        resumed = true;
      } else if (!sample.paused && nearStart) {
        if (firstPosition !== null && sample.position > firstPosition) return;
        if (firstPosition === null) resetTrackFade();
        firstPosition = sample.position;
      }
    }
    await delay(60);
    checkRequest(signal);
  }
}

async function playTrack(uri, recovery = false, reconnect = false) {
  stopLobbyPlayback();
  clearTrack();
  HitsterStage.reset();
  expectedTrackUri = uri;
  if (!recovery) recoveryUsed = false;
  el('np-elapsed').textContent = '0:00';
  el('progress-fill').style.width = '0%';
  el('wave').classList.add('is-idle');
  if (!audioReady) {
    pendingUri = uri;
    showAudioGate();
    return;
  }

  const job = trackRequest = new AbortController();
  startingTrack = true;
  if (gameTrackLoaded) {
    await fadeOutTrack();
    if (job.signal.aborted) return;
    gameTrackLoaded = false;
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const request = new AbortController();
    const cancel = () => request.abort();
    job.signal.addEventListener('abort', cancel);
    const timer = setTimeout(cancel, 6000);
    try {
      setTrackFade(0);
      await Promise.race([
        startAtZero(uri, request.signal, reconnect),
        new Promise((_, reject) => request.signal.addEventListener('abort', () => reject(request.signal.reason))),
      ]);
      if (job.signal.aborted) return;
      startingTrack = false;
      gameTrackLoaded = true;
      reportedPlaybackUri = uri;
      socket.emit('playback_started', { spotifyUri: uri });
      return;
    } catch (error) {
      if (job.signal.aborted) return;
      reconnect = !deviceId || request.signal.aborted || error?.status === 404;
      if (!attempt) {
        await delay(350);
        if (job.signal.aborted) return;
      }
    } finally {
      clearTimeout(timer);
      job.signal.removeEventListener('abort', cancel);
    }
  }
  startingTrack = false;
  setTrackFade(0);
  socket.emit('playback_failed', { spotifyUri: uri });
}

/**
 * Make the one playlist this TV uses while a room fills. It is created in the
 * signed-in account just once, then the id is kept locally. A failed playlist
 * call is deliberately non-fatal: a stale Spotify grant must never stop the
 * actual game from working.
 */
async function lobbyPlaylistId() {
  const cached = localStorage.getItem(LOBBY_PLAYLIST_KEY);
  if (cached) {
    // Keep working if a user deleted the old playlist from Spotify. The next
    // lobby can transparently make a replacement instead of failing silently.
    const existing = await spotifyFetch(`/playlists/${encodeURIComponent(cached)}`).catch(() => null);
    // A private-playlist read can be denied for an older grant even though
    // playback of that playlist is still allowed. Only a definite 404 means
    // the cached id is gone; preserve it for auth/network errors.
    if (!existing || existing.ok || existing.status !== 404) return cached;
    localStorage.removeItem(LOBBY_PLAYLIST_KEY);
  }

  // Spotify retired POST /users/{user_id}/playlists in its 2026 Web API
  // migration. The current endpoint is scoped to the signed-in account.
  const made = await spotifyFetch('/me/playlists', {
    method: 'POST',
    body: JSON.stringify({
      name: LOBBY_PLAYLIST_NAME,
      description: 'A short shuffled warm-up playlist for Hitster game night.',
      public: false,
    }),
  });
  if (!made.ok) return null;
  const playlist = await made.json();
  if (!playlist?.id) return null;

  const filled = await spotifyFetch(`/playlists/${playlist.id}/items`, {
    method: 'POST',
    body: JSON.stringify({ uris: LOBBY_TRACKS }),
  });
  if (!filled.ok) return null;
  localStorage.setItem(LOBBY_PLAYLIST_KEY, playlist.id);
  return playlist.id;
}

function nextLobbyFirstTrack() {
  const previous = localStorage.getItem(LOBBY_FIRST_TRACK_KEY);
  const candidates = LOBBY_TRACKS.filter((uri) => uri !== previous);
  const choice = candidates[Math.floor(Math.random() * candidates.length)] || LOBBY_TRACKS[0];
  localStorage.setItem(LOBBY_FIRST_TRACK_KEY, choice);
  return choice;
}

function shuffledLobbyTracks() {
  const first = nextLobbyFirstTrack();
  const rest = LOBBY_TRACKS.filter((uri) => uri !== first);
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [first, ...rest];
}

function lobbyMusicStatus(message) {
  const node = el('lobby-music');
  if (node) node.textContent = message;
}

async function startLobbyPlayback() {
  if (!lobbyWanted || lobbyStarting || !deviceId || !audioReady) return;
  lobbyStarting = true;
  try {
    resetTrackFade();
    gameTrackLoaded = false;
    const playlistId = await lobbyPlaylistId().catch(() => null);
    // State can change while Spotify is creating the playlist. Do not bring
    // music back once the first card is already in play.
    if (!lobbyWanted || !deviceId || !audioReady) return;
    await claimDevice();
    if (!lobbyWanted) return;
    await spotifyFetch(`/me/player/shuffle?state=true&device_id=${deviceId}`, { method: 'PUT' });
    if (!lobbyWanted) return;
    const playBody = playlistId
      ? {
        context_uri: `spotify:playlist:${playlistId}`,
        offset: { uri: nextLobbyFirstTrack() },
        position_ms: 0,
      }
      : {
        // Playlist creation needs an extra Spotify permission. If it is not
        // available, play the same eight-song crate directly so the lobby is
        // never silent and still starts on a different song each time.
        uris: shuffledLobbyTracks(),
        position_ms: 0,
      };
    const response = await spotifyFetch(`/me/player/play?device_id=${deviceId}`, {
      method: 'PUT',
      body: JSON.stringify(playBody),
    });
    if (!response.ok && response.status !== 204) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error?.message || `Spotify returned ${response.status}.`);
    }
    if (!lobbyWanted) return;
    lobbyMusicStatus(playlistId ? 'Spotify warm-up playlist · shuffled' : 'Spotify warm-up · shuffled crate');
    lobbyPlaybackStarted = true;
  } catch {
    lobbyMusicStatus('Spotify warm-up could not start · reconnect Spotify on this screen');
  } finally {
    lobbyStarting = false;
  }
}

function stopLobbyPlayback() {
  const wasPlayingLobby = lobbyWanted || lobbyPlaybackStarted;
  lobbyWanted = false;
  lobbyPlaybackStarted = false;
  if (wasPlayingLobby && player) player.pause().catch(() => {});
}

function syncLobbyPlayback(inLobby) {
  if (!inLobby) {
    // render() runs for every game-state update. Only pause the warm-up track
    // on the actual lobby → game transition; repeatedly calling pause here
    // would also silence every song_started event in the round.
    if (lobbyWanted || lobbyPlaybackStarted) stopLobbyPlayback();
    return;
  }
  lobbyWanted = true;
  // game_state is broadcast whenever somebody joins. Do not restart the
  // warm-up song for every one of those roster updates.
  if (!lobbyPlaybackStarted) startLobbyPlayback();
}

function savedVolume() {
  return Number(localStorage.getItem('hitster.volume') ?? 60);
}

function wireVolume() {
  const sliders = [el('volume'), el('volume-lobby')].filter(Boolean);
  const apply = (value) => {
    musicVolume = Number(value);
    localStorage.setItem('hitster.volume', String(value));
    applyMusicVolume();
    for (const slider of sliders) slider.value = value;
  };

  const initial = String(savedVolume());
  musicVolume = Number(initial);
  for (const slider of sliders) {
    slider.value = initial;
    slider.addEventListener('input', () => apply(slider.value));
  }
  applyMusicVolume();
}

function applyMusicVolume() {
  const level = (musicDucked ? musicVolume * 0.38 : musicVolume) * trackFade;
  player?.setVolume(Math.max(0, Math.min(100, level)) / 100).catch(() => {});
}

function setTrackFade(value) {
  trackFade = Math.max(0, Math.min(1, value));
  applyMusicVolume();
}

function resetTrackFade() {
  clearTimeout(fadeTimer);
  fadeTimer = null;
  finishFade?.();
  finishFade = fadePromise = null;
  setTrackFade(1);
}

/** Taper the current music bed over one second before it is paused or replaced. */
function fadeOutTrack() {
  if (fadePromise) return fadePromise;
  if (!player || trackFade <= 0) return Promise.resolve();

  const from = trackFade;
  const startedAt = performance.now();
  fadePromise = new Promise((resolve) => {
    finishFade = resolve;
    const step = () => {
      const progress = Math.min(1, (performance.now() - startedAt) / 1000);
      setTrackFade(from * (1 - progress));
      if (progress >= 1) {
        fadeTimer = null;
        finishFade = fadePromise = null;
        resolve();
        return;
      }
      fadeTimer = window.setTimeout(step, 50);
    };
    step();
  });
  return fadePromise;
}

async function fadeAndPauseMusic() {
  await fadeOutTrack();
  if (expectedTrackUri || lobbyWanted) return;
  await player?.pause().catch(() => {});
  gameTrackLoaded = false;
}

function setMusicDucked(ducked) {
  if (musicDucked === ducked) return;
  musicDucked = ducked;
  applyMusicVolume();
}

// ---------------------------------------------------------------------------
// Song sets panel — the part of /resolve that belongs on the TV
// ---------------------------------------------------------------------------

/** Catalogue of every set with its per-set count. Fetched when first opened. */
let setCatalogue = null;
/** Guards against a second click while a toggle is still in flight. */
let setsBusy = false;

function wireSetsPanel() {
  el('sets-btn').addEventListener('click', openSetsPanel);
  el('topbar-sets').addEventListener('click', openSetsPanel);
  el('sets-close').addEventListener('click', closeSetsPanel);
  // Clicking the backdrop closes; clicking the panel itself must not.
  el('sets-panel').addEventListener('click', (event) => {
    if (event.target === el('sets-panel')) closeSetsPanel();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !el('sets-panel').hidden) closeSetsPanel();
  });
}

async function openSetsPanel() {
  el('sets-panel').hidden = false;
  renderSheetNote();
  try {
    setCatalogue = await (await fetch('https://game-night-qnpb.onrender.com/api/sets')).json();
    drawSheetChips();
  } catch {
    el('sheet-tally').textContent = 'Could not reach the server.';
  }
}

function closeSetsPanel() {
  el('sets-panel').hidden = true;
}

function drawSheetChips() {
  if (!setCatalogue) return;
  const { sets, counts, active } = setCatalogue;

  const group = (kind, target) => {
    el(target).innerHTML = sets
      .filter((set) => set.kind === kind)
      .map((set) => `
        <button class="chip" type="button" data-id="${set.id}"
          aria-pressed="${active.includes(set.id)}"
          ${set.blurb ? `title="${escapeHtml(set.blurb)}"` : ''}
          ${counts[set.id] === 0 ? 'disabled' : ''}>
          ${escapeHtml(set.label)} <span class="chip__n">${counts[set.id]}</span>
        </button>`)
      .join('');
  };
  group('special', 'sheet-special');
  group('genre', 'sheet-genre');
  group('era', 'sheet-era');

  for (const node of el('sets-panel').querySelectorAll('.chip')) {
    node.addEventListener('click', () => toggleSet(node.dataset.id));
  }

  const total = setCatalogue.activeTotal;
  const thin = total < 12;
  el('sheet-tally').className = `sheet__tally${thin ? ' sheet__tally--thin' : ''}`;
  el('sheet-tally').innerHTML = thin
    ? `<b>${total}</b> songs in play — not enough to start. Switch on more sets.`
    : `<b>${total}</b> songs in play`;
}

/** Changing sets mid-game is allowed, but it cannot touch the dealt deck. */
function renderSheetNote() {
  const midGame = state && state.phase !== 'lobby' && state.phase !== 'game_over';
  el('sheet-note').textContent = midGame
    ? 'This game keeps the deck it was dealt — changes apply to the next one.'
    : 'A set that is greyed out has no songs matched to Spotify yet.';
}

async function toggleSet(id) {
  if (setsBusy || !setCatalogue) return;
  const next = setCatalogue.active.includes(id)
    ? setCatalogue.active.filter((s) => s !== id)
    : [...setCatalogue.active, id];

  // The server refuses an empty selection; don't make it say so.
  if (!next.length) {
    toast('Leave at least one set switched on.');
    return;
  }

  setsBusy = true;
  try {
    const res = await fetch('https://game-night-qnpb.onrender.com/api/sets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sets: next }),
    });
    const data = await res.json();
    if (!res.ok) return toast(data.error || 'That did not stick.');
    // The rest of the page updates off the broadcast this triggers.
    setCatalogue.active = data.active;
    setCatalogue.activeTotal = data.activeTotal;
    setCatalogue.counts = data.counts || setCatalogue.counts;
    drawSheetChips();
  } catch {
    toast('Could not reach the server.');
  } finally {
    setsBusy = false;
  }
}

function startProgressLoop() {
  clearInterval(progressTimer);
  let latestSample = 0;

  progressTimer = setInterval(async () => {
    if (!player || startingTrack || pendingUri) return;
    const job = trackRequest;
    const requested = performance.now();
    const playback = await player.getCurrentState().catch(() => null);
    if (requested < latestSample || job !== trackRequest) return;
    latestSample = requested;
    const active = expectedTrackUri && ['playing', 'steal_placing', 'steal_choosing', 'steal_verdict'].includes(state?.phase);
    if (active && !reportedPlaybackUri) return;
    const matching = playback && (!expectedTrackUri || isRecording(playback, expectedTrackUri));
    HitsterStage.sample(matching ? playback : null, matching && expectedTrackUri ? playback.track_window.current_track.uri : expectedTrackUri);
    const running = matching && !playback.paused;
    el('disc').classList.toggle('is-playing', !!running);
    el('disc').classList.toggle('record--paused', !running);
    el('wave').classList.toggle('is-idle', !running);
    if (active && !running && !recoveryUsed && audioReady && deviceId) {
      // A transient SDK dropout is common. Only retry a sustained loss,
      // once per card, and never replay an unrelated Spotify session.
      missingSince ||= requested;
      if (requested - missingSince > 1800) {
        recoveryUsed = true;
        playTrack(expectedTrackUri, true);
      }
      return;
    }
    missingSince = 0;
    if (!matching || (!expectedTrackUri && !lobbyWanted)) return;
    const pct = playback.duration ? (playback.position / playback.duration) * 100 : 0;
    // Spotify does not expose its stream to Web Audio, but the player does
    // report duration and position. Ten small volume steps in this final
    // second make the natural end of every song feel intentional.
    if (!fadePromise) {
      const remaining = playback.duration - playback.position;
      setTrackFade(!playback.paused && playback.duration ? remaining / 1000 : 1);
    }
    el('progress-fill').style.width = `${pct}%`;
    el('np-elapsed').textContent = formatTime(playback.position);
  }, 100);
}

function wireGameMenu() {
  const trigger = el('game-menu-btn');
  const panel = el('game-menu');
  trigger.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    trigger.setAttribute('aria-expanded', String(!panel.hidden));
  });
}

function formatTime(ms) {
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Drives both countdowns. Runs at 100ms so the ring moves smoothly, but the
 * tick sound is gated on the displayed second changing, so it fires once per
 * second rather than ten times.
 */
let lastAnswerSecond = null;

function startClockLoop() {
  clearInterval(clockTimer);
  clockTimer = setInterval(() => {
    updateStealClock();
    updateAnswerClock();
  }, 100);
}

function updateStealClock() {
  const clock = el('steal-clock');
  if (!state || !['playing', 'steal_placing'].includes(state.phase)) {
    clock.hidden = true;
    return;
  }

  clock.hidden = false;
  if (placementDeadline) {
    clock.classList.remove('stealclock--open');
    el('steal-clock-label').textContent = 'Time to place';
    el('steal-clock-value').textContent = String(Math.max(0, Math.ceil((placementDeadline - Date.now()) / 1000)));
    return;
  }
  if (!state.stealClockStarted) {
    clock.classList.remove('stealclock--open');
    el('steal-clock-label').textContent = 'Steals start with';
    el('steal-clock-value').textContent = 'MUSIC';
    return;
  }
  const remaining = stealOpensAt - Date.now();

  if (remaining > 0) {
    clock.classList.remove('stealclock--open');
    el('steal-clock-label').textContent = 'Steals open in';
    el('steal-clock-value').textContent = String(Math.ceil(remaining / 1000));
    return;
  }

  clock.classList.add('stealclock--open');
  el('steal-clock-label').textContent = 'Steals are';
  el('steal-clock-value').textContent = 'OPEN';
}

function updateAnswerClock() {
  if (!answerDeadline) {
    lastAnswerSecond = null;
    return;
  }

  const ring = document.getElementById('answer-ring');
  const value = document.getElementById('answer-value');
  const wrap = document.getElementById('answer-clock');
  if (!ring || !value || !wrap) return;

  const total = state.stealQuestionMs;
  const remaining = Math.max(0, answerDeadline - Date.now());
  const seconds = Math.ceil(remaining / 1000);

  // r=54 → circumference 2πr ≈ 339.29, matching the dasharray in CSS.
  ring.style.strokeDashoffset = String(339.29 * (1 - remaining / total));
  value.textContent = String(seconds);
  wrap.classList.toggle('answerclock--urgent', remaining <= 1500);

  if (seconds !== lastAnswerSecond) {
    lastAnswerSecond = seconds;
    if (seconds > 0) (remaining <= 1500 ? SFX.tickUrgent() : SFX.tick());
  }
}

// ---------------------------------------------------------------------------
// Socket
// ---------------------------------------------------------------------------

function joinRoom() {
  const requested = new URLSearchParams(location.search).get('room') || localStorage.getItem(ROOM_KEY) || '';
  socket.emit('register_tv', { code: requested }, ({ code }) => {
    for (const menu of document.querySelectorAll('game-menu')) {
      menu.actions = GameMenu.socketActions(socket, 'return_to_lobby', 'new_room');
      // Until a game is running (sign-in, lobby) the menu acts on the first tap.
      if (!state || state.phase === 'lobby' || state.phase === 'game_over') menu.active = false;
    }
    localStorage.setItem(ROOM_KEY, code);
    loadJoinInfo(code);
  });
}

socket.on('connect', () => {
  if (!deviceId && !state?.code) return;
  joinRoom();
  socket.emit('spotify_ready');
});

socket.on('song_started', ({ spotifyUri, reconnect }) => playTrack(spotifyUri, false, reconnect));
// Older servers may still send these events. Treat them as a gentle duck so
// an in-flight song is never cut off during a steal question.
socket.on('pause_music', () => setMusicDucked(true));
socket.on('resume_music', () => setMusicDucked(false));
socket.on('stop_music', () => {
  clearTrack();
  if (!lobbyWanted) void fadeAndPauseMusic();
});

socket.on('steal_attempt', () => SFX.stealClaimed());

// The overlay itself comes from the steal_verdict phase; this is just the
// sound, which has to fire once rather than on every re-render.
socket.on('steal_result', ({ success }) => {
  answerDeadline = 0;
  if (success) SFX.correct(); else SFX.wrong();
});

socket.on('playback_failed', () => {
  toast('Playback stopped. The host can reconnect Spotify or skip this song.');
});

/** The room was abandoned; follow it to the fresh one. */
socket.on('room_closed', ({ code }) => {
  localStorage.setItem(ROOM_KEY, code);
  location.href = `/Game-Night/hitster/tv/?room=${code}`;
});

socket.on('game_state', (next) => {
  state = next;
  if (['turn_intro', 'lobby', 'game_over'].includes(next.phase)) clearTrack();

  // Countdowns arrive relative to the broadcast, so anchor them locally.
  placementDeadline = next.placementInMs == null ? 0 : Date.now() + next.placementInMs;
  stealOpensAt = next.stealOpensInMs > 0 ? Date.now() + next.stealOpensInMs : 0;
  answerDeadline = next.phase === 'steal_choosing' ? Date.now() + next.stealDeadlineInMs : 0;

  render();
});

async function loadJoinInfo(code) {
  el('lobby-code').textContent = code;
  try {
    const res = await fetch(`https://game-night-qnpb.onrender.com/api/join-info?code=${code}`);
    const { url, qr } = await res.json();
    el('lobby-url').textContent = 'or go to ' + siteOf(url);
    if (qr) el('lobby-qr').src = qr;
  } catch {
    el('lobby-url').textContent = 'Open this server’s address on your phone.';
  }
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

function render() {
  if (!state) return;

  // There is a room to draw now, so whatever was covering the wait can go.
  hideBooting();

  HitsterStage.setPhase(state.phase);
  // The game menu only asks to confirm while a game is underway.
  for (const menu of document.querySelectorAll('game-menu')) menu.active = state.phase !== 'lobby' && state.phase !== 'game_over';
  if (state.phase !== 'revealing') shownRevealKey = null;
  const inLobby = state.phase === 'lobby';
  el('lobby').hidden = !inLobby;
  el('game').hidden = inLobby;
  syncLobbyPlayback(inLobby);

  setMusicDucked(!state.winner && ['turn_intro', 'revealing', 'steal_choosing', 'steal_verdict'].includes(state.phase));

  renderSets();
  // The panel stays usable mid-game, but says so about what it can change.
  if (!el('sets-panel').hidden) renderSheetNote();

  if (inLobby) {
    // The winner overlay is fixed and lives outside #game, so hiding the game
    // alone leaves it covering a freshly restored lobby.
    hideOverlay();
    return renderLobby();
  }

  renderHeader();
  updateStealClock();
  renderNowPlaying();
  renderGroove();
  renderPlayerBar();
  renderMatchPoint();
  renderOverlay();

  shownPhase = state.phase;
}

/**
 * The active sets, named, wherever they are shown. Comes straight off the game
 * state, so it is right on every screen the moment anyone changes it — the
 * panel doesn't have to tell the rest of the page anything.
 */
function renderSets() {
  const { active = [], total = 0 } = state.sets || {};
  const labels = active.map((s) => s.label);

  el('lobby-sets').innerHTML = labels.length
    ? labels.map((label) => `<span class="setsline__chip">${escapeHtml(label)}</span>`).join('')
    : '<span class="setsline__chip setsline__chip--none">None</span>';
  el('lobby-sets-count').textContent = `${total} song${total === 1 ? '' : 's'} ready to deal`;

  // The topbar has one line to work with, so a long list collapses to a count.
  el('topbar-sets-label').textContent = labels.length > 2
    ? `${labels.length} sets`
    : (labels.join(' + ') || 'No sets');
  el('topbar-sets-count').textContent = total;
}

function renderLobby() {
  el('lobby-target').textContent = state.targetCards;

  const list = el('lobby-players');
  list.innerHTML = '';
  for (const p of state.players) {
    const item = document.createElement('li');
    item.className = `lobby__player${p.isHost ? ' lobby__player--host' : ''}`;
    const name = document.createElement('span');
    if (p.hue != null) item.style.borderLeft = `6px solid hsl(${p.hue}, 88%, 68%)`;
    name.textContent = p.name;
    item.append(name);
    list.appendChild(item);
  }

  const host = state.players.find((p) => p.isHost);
  if (!state.spotifyReady) {
    el('lobby-hint').textContent = 'Waiting for Spotify to connect on this screen.';
  } else if (state.players.length < 2) {
    el('lobby-hint').textContent = 'Two players minimum. Scan the code to join.';
  } else {
    el('lobby-hint').textContent = `${host ? host.name : 'The host'} starts the game from their phone.`;
  }
}

function renderHeader() {
  el('round-label').textContent = `Round ${state.round}`;
  const placer = state.players.find((p) => p.id === state.placerId);
  el('steal-clock-turn').textContent = placer ? `${placer.name}'s turn` : '—';
  el('turn-label').textContent = placer ? `${placer.name}'s turn` : '—';
}

function renderNowPlaying() {
  const reveal = state.lastReveal;
  const revealed = state.phase === 'revealing' && reveal;

  el('np-eyebrow').textContent = revealed ? 'That was' : 'Now playing';
  el('np-title').textContent = revealed ? reveal.card.title : 'Where does it go?';
  el('np-title').classList.toggle('is-hidden-track', !revealed);

  if (revealed) {
    el('np-sub').textContent = `${reveal.card.artist} · ${reveal.card.year}`;
  } else if (state.phase === 'turn_intro') {
    el('np-sub').textContent = 'Next song coming up.';
  } else if (state.phase === 'steal_choosing') {
    el('np-sub').textContent = `${state.stealClaim?.playerName} is naming it.`;
  } else if (state.phase === 'steal_verdict') {
    el('np-sub').textContent = state.stealOutcome?.success
      ? `${state.stealOutcome.playerName} stole it.`
      : `${state.stealOutcome?.playerName} missed${state.stealOutcome?.lostCard ? ' and lost a card' : ''}.`;
  } else {
    el('np-sub').textContent = 'Place the song on your timeline.';
  }

  const art = el('disc-art');
  if (revealed && reveal.card.albumArt) {
    // Art is decoration, and it comes from a host this app does not control —
    // a dead image must leave the spinning disc looking deliberate rather than
    // stamping a broken-image icon in the middle of the reveal.
    art.onerror = () => { art.hidden = true; };
    art.src = reveal.card.albumArt;
    art.hidden = false;
  } else {
    art.hidden = true;
    art.removeAttribute('src');
  }
}

function renderGroove() {
  const owner = state.players.find((p) => p.id === state.placerId) || state.players[0];
  el('groove-owner-name').textContent = owner ? owner.name : '—';

  const container = el('groove-cards');
  container.innerHTML = '';

  if (!owner || !owner.timeline.length) {
    const empty = document.createElement('p');
    empty.className = 'groove__empty';
    empty.textContent = 'No cards yet.';
    container.appendChild(empty);
    return;
  }

  const justPlaced = state.phase === 'revealing' && state.lastReveal?.correct ? state.lastReveal.card.year : null;

  owner.timeline.forEach((card, index) => {
    const item = document.createElement('article');
    item.className = `tcard${card.year === justPlaced ? ' tcard--new' : ''}`;
    item.style.animationDelay = `${Math.min(index * 45, 320)}ms`;
    item.innerHTML = `
      <span class="tcard__year">${card.year}</span>
      <span class="tcard__node"></span>
      <span class="tcard__drop"></span>
      <div class="tcard__body card">
        <p class="card__title">${escapeHtml(card.title)}</p>
        <p class="card__artist">${escapeHtml(card.artist)}</p>
      </div>`;
    container.appendChild(item);
  });

  fitGroove();

  // Keep a freshly placed card in view on long timelines.
  if (justPlaced !== null) {
    requestAnimationFrame(() => {
      container.querySelector('.tcard--new')?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    });
  }
}

/**
 * Shrink the timeline until it fits the screen.
 *
 * A full-size row runs out of width somewhere around the eighth card, and a
 * won game needs ten — so without this the closing stretch of every game is
 * played against a timeline that has slid halfway off the screen.
 *
 * The natural width is measured rather than calculated: the card size is a
 * clamp() of viewport units, so the only thing that reliably knows how wide a
 * row wants to be is the browser that just laid it out.
 */
function fitGroove() {
  const wrap = document.querySelector('.groove-wrap');
  const scroll = el('groove-scroll');
  const groove = el('groove');
  if (!wrap || !scroll || !groove) return;

  // Measure at full size, or each pass would compound the last one's shrink.
  wrap.style.setProperty('--tscale', '1');

  const available = scroll.clientWidth;
  const needed = groove.scrollWidth;
  if (!available || !needed) return;

  // A couple of pixels of slack, so rounding cannot leave a scrollbar behind.
  const scale = (available - 4) / needed;
  // Past this the text stops being readable from a sofa, and scrolling — which
  // still works — is the better failure. Ten cards never gets near it.
  const FLOOR = 0.55;
  wrap.style.setProperty('--tscale', String(Math.max(FLOOR, Math.min(1, scale))));
}

// The fit depends on the viewport, so it has to be redone when that changes.
window.addEventListener('resize', () => { if (state && state.phase !== 'lobby') fitGroove(); });

/** One card short of winning. */
function isMatchPoint(player) {
  return state.phase !== 'game_over' && player.score === state.targetCards - 1;
}

function renderPlayerBar() {
  const bar = el('playerbar');
  bar.replaceChildren();
  const count = state.players.length;
  // Balance full rooms across two rows so long names have more space.
  const columns = count > 6 ? Math.ceil(count / 2) : Math.max(1, count);
  bar.style.setProperty('--player-columns', String(columns));
  bar.style.setProperty('--player-scale', String(Math.min(1, 5 / columns)));
  for (const p of state.players) {
    const pill = document.createElement('div');
    const classes = ['pplayer'];
    if (p.id === state.placerId) classes.push('pplayer--active');
    if (!p.connected) classes.push('pplayer--offline');
    if (state.stealBlocked.includes(p.id)) classes.push('pplayer--blocked');
    const matchPoint = isMatchPoint(p);
    if (matchPoint) classes.push('pplayer--matchpoint');
    pill.className = classes.join(' ');
    if (p.hue != null) pill.style.borderLeft = `5px solid hsl(${p.hue}, 88%, 68%)`;
    // The announcement is gone in a few seconds; the tag is what keeps the
    // table aware that this person wins on their next correct card.
    pill.innerHTML = `
      <span class="pplayer__name">${escapeHtml(p.name)}</span>
      <span class="pplayer__count">${p.score}</span>
      ${matchPoint ? '<span class="pplayer__flag">1 to win</span>' : ''}`;
    bar.appendChild(pill);
  }
}

/**
 * Call out the moment somebody comes within one card of winning.
 *
 * Tracked as a set difference rather than a threshold test, because a failed
 * steal can knock a player back down — and if they climb to one-away a second
 * time, that deserves announcing again just as much as the first time did.
 */
let matchPointSeen = null;
let announceTimer = null;

function renderMatchPoint() {
  const now = new Set(state.players.filter(isMatchPoint).map((p) => p.id));

  // A TV that reloads mid-game, or joins one already in progress, must not
  // announce a position that was reached before it was watching.
  if (matchPointSeen === null) {
    matchPointSeen = now;
    return;
  }

  const arrived = state.players.find((p) => now.has(p.id) && !matchPointSeen.has(p.id));
  matchPointSeen = now;
  if (arrived) announceMatchPoint(arrived.name);
}

function announceMatchPoint(name) {
  clearTimeout(announceTimer);
  const node = el('announce');

  // Let the reveal say "Correct" first — two things landing on the same frame
  // reads as a glitch, and this is the bigger of the two.
  announceTimer = setTimeout(() => {
    el('announce-name').textContent = name;
    node.hidden = false;
    // Restart the entrance even if the banner is somehow still up.
    node.classList.remove('is-in');
    void node.offsetWidth;
    node.classList.add('is-in');
    SFX.matchPoint();

    announceTimer = setTimeout(() => { node.hidden = true; }, 4200);
  }, 1200);
}

// ---------------------------------------------------------------------------
// Overlays
// ---------------------------------------------------------------------------

function renderOverlay() {
  if (state.phase === 'game_over') return showWinnerOverlay();
  // Left the game-over screen — arm the celebration for the next win, since the
  // same TV plays game after game without ever reloading.
  fanfarePlayed = false;
  if (state.phase === 'turn_intro') return showTurnIntro();
  if (state.phase === 'steal_choosing') return showStealOverlay(state.stealClaim?.playerName);
  if (state.phase === 'steal_verdict') return showStealVerdict(state.stealOutcome);

  if (state.phase === 'revealing' && state.lastReveal) {
    const key = `${state.round}:${state.lastReveal.placerId}:${state.lastReveal.card.title}`;
    if (key !== shownRevealKey) {
      shownRevealKey = key;
      showRevealOverlay(state.lastReveal);
    }
    return;
  }

  hideOverlay();
}

function hideOverlay() {
  el('overlay').hidden = true;
  el('overlay').classList.remove('overlay--win');
  el('overlay-inner').innerHTML = '';
  Confetti.stop();
}

/**
 * Rendered from the steal_verdict phase, which the server holds for a couple of
 * seconds. Nobody can act during it, so the result is never talked over by the
 * next thing happening — and the music comes back on the server's cue, not a
 * timer here that could drift out of step with it.
 */
let shownVerdictFor = null;

function showStealVerdict(outcome) {
  if (!outcome) return;
  const overlay = el('overlay');
  overlay.hidden = false;

  // Re-renders during the hold must not restart the animations.
  const key = `${state.round}:${state.cardsLeft}:${outcome.playerName}:${outcome.success}`;
  if (key === shownVerdictFor) return;
  shownVerdictFor = key;

  const tone = outcome.success ? 'good' : 'bad';
  const lost = outcome.lostCard;
  const note = outcome.success
    ? 'The card is theirs to place.'
    : lost
      ? 'No steal, out for this song — and it costs them a card.'
      : 'No steal, and they are out for this song.';

  el('overlay-inner').innerHTML = `
    <div class="verdict verdict--${tone}">
      ${outcome.success ? '<div class="verdict__burst"></div>' : ''}
      <span class="verdict__word">${outcome.success ? 'Stolen' : 'Denied'}</span>
      <span class="verdict__who">${escapeHtml(outcome.playerName)}</span>
      <p class="verdict__note">${note}</p>
      ${lost ? `
      <div class="verdict__forfeit">
        <span class="verdict__forfeit-tag">Forfeited</span>
        <span class="verdict__forfeit-year">${lost.year}</span>
        <span class="verdict__forfeit-song">${escapeHtml(lost.title)} — ${escapeHtml(lost.artist)}</span>
      </div>` : ''}
    </div>`;
}

/**
 * "Alex is up", counting into the song. Rendered once per turn — the ticking
 * numbers are driven locally so the overlay doesn't depend on further traffic.
 */
let introKey = null;

function showTurnIntro() {
  const overlay = el('overlay');
  overlay.hidden = false;

  const who = nameOf(state.placerId) || 'Someone';
  const key = `${state.round}:${state.cardsLeft}:${state.placerId}`;
  if (key === introKey) return;
  introKey = key;

  const seconds = Math.max(1, Math.round((state.introMs || 3000) / 1000));
  el('overlay-inner').innerHTML = `
    <div class="intro">
      <span class="intro__who">${escapeHtml(who)}</span>
      <p class="intro__sub">is up next</p>
      <p class="intro__count" id="intro-count"><span>${seconds}</span></p>
    </div>`;

  let left = seconds;
  const countdown = setInterval(() => {
    left -= 1;
    const node = document.getElementById('intro-count');
    // The phase moved on, or the overlay was replaced — stop counting.
    if (!node || left < 1) return clearInterval(countdown);
    node.innerHTML = `<span>${left}</span>`;
  }, 1000);
}

function showStealOverlay(playerName) {
  if (!playerName) return;
  const overlay = el('overlay');
  overlay.hidden = false;
  const step = state.stealClaim.question === 'title' ? '1 of 2 · Name the song' : '2 of 2 · Name the artist';
  if (el('answer-clock')) {
    el('steal-step').textContent = step;
    updateAnswerClock();
    return;
  }
  el('overlay-inner').innerHTML = `
    <p class="steal-mark">Steal</p>
    <h2 class="overlay__headline">${escapeHtml(playerName)}</h2>
    <div class="answerclock" id="answer-clock">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle class="answerclock__track" cx="60" cy="60" r="54" fill="none" stroke-width="7" />
        <circle class="answerclock__ring" id="answer-ring" cx="60" cy="60" r="54" fill="none" stroke-width="7" />
      </svg>
      <span class="answerclock__value" id="answer-value">—</span>
    </div>
    <p class="overlay__sub" id="steal-step">${step}</p>`;
  updateAnswerClock();
}

function showRevealOverlay(reveal) {
  const overlay = el('overlay');
  overlay.hidden = false;

  const headline = reveal.timedOut ? 'Time’s up' : reveal.correct ? 'Correct' : 'Not quite';
  const sub = reveal.correct
    ? `${escapeHtml(reveal.placerName)} keeps the card.${reveal.wasSteal ? ' Stolen clean.' : ''}`
    : `${escapeHtml(reveal.placerName)} missed. Back in the crate.`;
  el('overlay-inner').innerHTML = `
    <section class="result">
      <div class="pressing" aria-hidden="true">
        <div class="record"><span class="record__label"></span></div>
        <div class="sleeve"></div>
      </div>
      <div class="result__text">
        <p class="result__verdict ${reveal.correct ? '' : 'is-miss'}">${headline} <span> · ${sub}</span></p>
        <div class="result__year">${Number(reveal.card.year)}</div>
        <h2>${escapeHtml(reveal.card.title)}</h2>
        <p class="result__artist">${escapeHtml(reveal.card.artist)}</p>
      </div>
      <div class="verse" aria-label="Synced lyrics" dir="auto"></div>
    </section>`;
  if (reveal.card.albumArt) {
    const image = new Image();
    image.alt = '';
    image.onerror = () => image.remove();
    image.src = reveal.card.albumArt;
    overlay.querySelector('.sleeve').append(image);
  }
  HitsterStage.reveal(overlay.querySelector('.verse'));
  if (!demoMode) {
    if (reveal.correct) SFX.correct(); else SFX.wrong();
  }
}

let fanfarePlayed = false;

function showWinnerOverlay() {
  const overlay = el('overlay');
  overlay.hidden = false;
  overlay.classList.add('overlay--win');
  const first = !fanfarePlayed;
  if (first) {
    fanfarePlayed = true;
    SFX.victory();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) Confetti.celebrate(5500);
  }

  const winner = state.winner;
  const drawn = winner?.tiedWith?.length > 1;
  const name = drawn ? 'It’s a draw' : winner?.name || 'Out of songs';
  const standings = [...state.players].sort((a, b) => b.score - a.score);
  const rows = standings.map(p => {
    const rank = standings.findIndex(other => other.score === p.score) + 1;
    return `<li class="${rank === 1 ? 'leader' : ''}"><b>${String(rank).padStart(2, '0')}</b>
      <span>${escapeHtml(p.name)}</span><strong>${p.score}</strong></li>`;
  }).join('');
  el('overlay-inner').innerHTML = `
    <div class="win${first ? ' win--enter' : ''}">
      <section class="win__hero">
        <div class="gold-record" aria-hidden="true"></div>
        <p class="win__ribbon">${drawn ? 'Joint champions' : winner ? 'Hitster champion' : 'Final round'}</p>
        <h1 class="winner-name" style="--letters:${Math.max(7, name.length)}">${escapeHtml(name)}</h1>
        <p class="win__score">${winner ? winner.score + (winner.score === 1 ? ' card' : ' cards') + (drawn ? ' each' : '') : 'Empty crate'}
          <span>✦</span> ${state.round} round${state.round === 1 ? '' : 's'}</p>
      </section>
      <section class="win__chart">
        <h2>Final standings</h2>
        <ol>${rows}</ol>
        <p>Use the Game menu to play again.</p>
      </section>
    </div>`;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let toastTimer = null;

function toast(message) {
  const node = el('toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 4200);
}

function nameOf(playerId) {
  return state?.players.find((p) => p.id === playerId)?.name || null;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

// Before sign-in and before any game has started, the game menu acts on the
// first tap; render() switches confirmation back on once a game is running.
customElements.whenDefined('game-menu').then(() => {
  if (state && state.phase !== 'lobby' && state.phase !== 'game_over') return;
  for (const menu of document.querySelectorAll('game-menu')) menu.active = false;
});
