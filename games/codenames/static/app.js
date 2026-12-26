import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  deleteDoc,
  doc,
  getDoc,
  initializeFirestore,
  onSnapshot,
  runTransaction,
  setDoc,
  Timestamp,
  updateDoc
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";
import * as rawSfx from "./audio.js?v=assassin3";
import { spyMusic } from "./music.js?v=spy3";
import { deal } from "./motion.js?v=assassin1";
import { showAssassin } from "./assassin.js?v=3";
import { WORD_BANK } from "./words.js";

// The spymaster's phone must never make sound — only the shared board does.
// Wrapping the whole audio module once here means every sfx.playX() call
// site below stays untouched; control functions (mute toggle, unlock) always
// pass through since they aren't playback.
const SFX_CONTROL_FNS = new Set(["toggleMute", "unlockAudio", "onMuteChange", "isMuted"]);

// Recorded spy tracks for the board (see music.js). Everything below goes
// through syncLobbyMusic() and never touches it directly.
const music = spyMusic;
const sfx = new Proxy(rawSfx, {
  get(target, prop) {
    const original = target[prop];

    if (typeof original !== "function" || SFX_CONTROL_FNS.has(prop)) {
      return original;
    }

    return (...args) => {
      if (view.screen === "spymaster") return;
      return original(...args);
    };
  }
});

/* ── Constants ────────────────────────────────────────────── */

const HOST_ROOM_KEY = "codenames-host-room";
const START_NOTICE_KEY = "codenames-start-notice";
const KICK_NOTICE_KEY = "codenames-last-kick";
const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const COLUMNS = 5;
const CARD_COUNT = 25;

// Seat presence. `beforeunload` is not dependable — iOS Safari usually skips
// it, and it never fires on a crash, force-quit, or dropped connection — so a
// seated spymaster also pings, and anyone who can see the room clears seats
// that have gone quiet.
//
// This window is deliberately aggressive, chosen so a closed tab frees its
// seat in about ten seconds. The cost is real and unavoidable: from the
// outside, a closed tab and a backgrounded one are the same thing — both just
// stop pinging — and browsers suspend timers the moment a phone locks. A
// spymaster who sets their phone down between turns WILL lose the seat, and
// at this timeout that happens most turns. reclaimSeat() below is what makes
// it survivable: they take it straight back, silently, the moment they look
// at their phone again, and never see that it happened.
//
// The heartbeat must stay fast enough to fit ~3 pings inside the timeout. If
// only one ping fits, a single dropped write costs someone their seat — so
// these two numbers have to move together, not independently.
const HEARTBEAT_MS = 3000;
const CLAIM_TIMEOUT_MS = 10000;
const REAP_THROTTLE_MS = 2000;

// Both seats empty means nobody is holding the game, so the board deals the
// next round itself and puts the join code back up. Each grace period is
// measured from the moment that becomes true, and any seat filling again
// cancels it — including a phone waking up and silently reclaiming.
//
// The two windows are wildly different on purpose, because what a wipe costs
// is wildly different:
//
//   Finished — the round is over and the result has been read. Resetting
//   costs nothing, so it happens promptly.
//
//   Still in progress — resetting throws away a live game. This has to be
//   long enough that it cannot fire on two spymasters who both happen to put
//   their phones down during one long team discussion. Two minutes of both
//   phones dark, with neither waking to reclaim, is genuinely abandoned; a
//   real pause is nowhere near that, and the first phone to wake cancels it.
//   Without this the board just sits on a half-played game forever, showing
//   no join code, which is the one state the room cannot recover from alone.
const AUTO_NEW_GAME_GRACE_MS = 10000;
const ABANDONED_ROUND_MS = 120000;

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const clientId = getClientId();
const hasConfig = !Object.values(firebaseConfig).some((v) => String(v).startsWith("PASTE_YOUR_"));
const app = hasConfig ? initializeApp(firebaseConfig) : null;

// autoDetectLongPolling matters: school and workplace proxies frequently break
// Firestore's default streaming transport, which shows up as multi-second stalls
// between actions. This makes the SDK fall back to long polling automatically.
const db = hasConfig
  ? initializeFirestore(app, { experimentalAutoDetectLongPolling: true })
  : null;

/* ── Elements ─────────────────────────────────────────────── */

const $ = (id) => document.getElementById(id);

const screens = {
  home: $("homeScreen"),
  join: $("joinScreen"),
  teams: $("teamScreen"),
  board: $("boardScreen"),
  spymaster: $("spymasterScreen")
};

const el = {
  hostBoardChoice: $("hostBoardChoice"),
  spymasterChoice: $("spymasterChoice"),
  joinBoardChoice: $("joinBoardChoice"),
  homeMessage: $("homeMessage"),

  joinEyebrow: $("joinEyebrow"),
  joinScreenTitle: $("joinScreenTitle"),
  joinScreenSubtitle: $("joinScreenSubtitle"),
  joinCodeInput: $("joinCodeInput"),
  joinCodeButton: $("joinCodeButton"),
  backToHomeFromJoin: $("backToHomeFromJoin"),
  joinMessage: $("joinMessage"),

  teamScreenLabel: $("teamScreenLabel"),
  redTeamButton: $("redTeamButton"),
  blueTeamButton: $("blueTeamButton"),
  redTeamStatus: $("redTeamStatus"),
  blueTeamStatus: $("blueTeamStatus"),
  confirmTeamButton: $("confirmTeamButton"),
  backToJoinButton: $("backToJoinButton"),
  teamMessage: $("teamMessage"),

  boardTitle: $("boardTitle"),
  boardStatus: $("boardStatus"),
  showQrButton: $("showQrButton"),
  qrOverlay: $("qrOverlay"),
  qrOverlayImage: $("qrOverlayImage"),
  qrOverlayCode: $("qrOverlayCode"),
  closeQrButton: $("closeQrButton"),
  boardMenu: $("boardMenu"),
  soundToggleBoard: $("soundToggleBoard"),
  boardRedOccupancyCard: $("boardRedOccupancyCard"),
  boardBlueOccupancyCard: $("boardBlueOccupancyCard"),
  boardRedOccupancy: $("boardRedOccupancy"),
  boardBlueOccupancy: $("boardBlueOccupancy"),
  boardRedRemaining: $("boardRedRemaining"),
  boardBlueRemaining: $("boardBlueRemaining"),
  boardRedChip: $("boardRedChip"),
  boardBlueChip: $("boardBlueChip"),
  boardWaiting: $("boardWaiting"),
  boardWaitingMessage: $("boardWaitingMessage"),
  board: $("board"),
  resultBanner: $("resultBanner"),
  resultBannerText: $("resultBannerText"),
  linkState: $("linkState"),
  linkStateText: $("linkStateText"),

  spymasterTitle: $("spymasterTitle"),
  spymasterRole: $("spymasterRole"),
  spymasterStatus: $("spymasterStatus"),
  spyRedOccupancy: $("spyRedOccupancy"),
  spyBlueOccupancy: $("spyBlueOccupancy"),
  startGameButton: $("startGameButton"),
  leaveTeamButton: $("leaveTeamButton"),
  keyTabButton: $("keyTabButton"),
  boardTabButton: $("boardTabButton"),
  listTabButton: $("listTabButton"),
  keyTabPanel: $("keyTabPanel"),
  boardTabPanel: $("boardTabPanel"),
  listTabPanel: $("listTabPanel"),
  spymasterBoard: $("spymasterBoard"),
  spymasterPublicBoard: $("spymasterPublicBoard"),
  spymasterListView: $("spymasterListView"),

  cardActionMenu: $("cardActionMenu"),
  revealCardButton: $("revealCardButton"),
  newCardButton: $("newCardButton"),
  closeCardMenuButton: $("closeCardMenuButton"),

  hostKickMenu: $("hostKickMenu"),
  kickCluegiverButton: $("kickCluegiverButton"),
  closeHostKickMenuButton: $("closeHostKickMenuButton"),

  startTeamOverlay: $("startTeamOverlay"),
  startTeamText: $("startTeamText"),
  dismissStartTeamButton: $("dismissStartTeamButton"),

  fxLayer: $("fxLayer")
};

/* ── State ────────────────────────────────────────────────── */

let unsubscribeRoom = null;

const view = {
  screen: "home",
  roomCode: "",
  mode: "",
  joinMode: "spymaster",
  selectedTeam: "",
  pendingTeam: "",
  room: null,
  tab: "key",
  menuIndex: null,
  kickTeam: ""
};

// Tracks what this device has already animated, so a snapshot never replays
// an animation the player has already seen.
const anim = {
  boardVersion: -1,
  primed: false,
  seen: new Set(),
  exposed: false
};

// End any active presentation on reset, exit or a superseding move.
let revealTimer;
let stopDeal;
let stopAssassin;

function cancelDeal() {
  stopDeal?.();
  stopDeal = null;
}

function clearBoardEffects() {
  clearTimeout(revealTimer);
  cancelDeal();
  stopAssassin?.();
  stopAssassin = null;
}

let listSignature;
const identity = { red: "Red agent", blue: "Blue agent", neutral: "Bystander", assassin: "Assassin" };

// One built DOM tree per mount point, reused across snapshots.
const boardViews = new Map();
const counters = new WeakMap();
let layoutQueued = false;
let heartbeatTimer = null;
let presenceTimer = null;
let lastReapAt = 0;
let autoNewGameArmedAt = 0;
let autoNewGameArmedMode = "";
let autoNewGameInFlight = false;
// The last-agent sting fires once on the way down to one, never on a loop —
// these remember which sides have already had it on this board.
const lastAgentStung = { red: false, blue: false };

/**
 * How many of one side's own cards have come up in a row.
 *
 * This is the closest thing to turn tracking the app can honestly do. It
 * never asks whose turn it is — it only counts consecutive reveals of the
 * same colour, which is what a team guessing correctly several times looks
 * like from the outside. Any other card ends the run, which is also exactly
 * what ends a turn, so the two line up without the app having to model
 * passing (which it cannot see).
 *
 * Counted only from reveals this device actually watched: `room.revealed` is
 * a map, and its key order is Firestore's, not the order they were turned
 * over, so a run cannot be reconstructed after the fact. A device joining
 * mid-round simply starts counting from the next card — and since only the
 * board makes sound, that divergence is never audible anywhere.
 */
const streak = { team: "", count: 0, last: "" };

/** Advances or breaks the run, and returns the length to sound out. */
function trackStreak(owner) {
  if (owner !== "red" && owner !== "blue") {
    streak.team = "";
    streak.count = 0;
    return 0;
  }

  streak.last = owner;
  if (streak.team === owner) {
    streak.count += 1;
  } else {
    streak.team = owner;
    streak.count = 1;
  }

  return streak.count;
}
// `null` until the first snapshot, so joining a room that is already full
// doesn't chime as if the seat had just been taken in front of you.
let prevBothSeated = null;
/* ── Boot ─────────────────────────────────────────────────── */

const boardControls = window.RoomControls?.create(managePlayer, el.boardMenu.parentElement);
const spyControls = window.RoomControls?.create(managePlayer, el.spymasterStatus.parentElement.querySelector('.bar-left'));

function updateControls(room) {
  let roster = null;
  if (room && isHost(room)) {
    const board = room.boardHostId || room.hostId;
    const players = [{ id: board, name: "Shared board", connected: true, permanent: true }];
    for (const team of ["red", "blue"]) {
      const id = room.occupancy?.[team];
      if (id && id !== board) players.push({ id, name: cap(team) + " spymaster", connected: true });
    }
    roster = { players, hostId: room.hostId, undoable: true,
      canUndo: !!room.gameStarted && revealHistory.some(i => isRevealed(room, i)) };
  }
  boardControls?.update(view.screen === "board" ? roster : null);
  spyControls?.update(view.screen === "spymaster" ? roster : null);
}

// The order cards were turned over on this board, for the host's Undo. Kept
// on this device: the shared board sees every reveal as it happens.
let revealHistory = [];
let historyBoard = null;
function trackReveals(room) {
  if (room.boardVersion !== historyBoard || !room.gameStarted) {
    historyBoard = room.boardVersion;
    revealHistory = [];
  }
  revealHistory = revealHistory.filter(i => isRevealed(room, i));
  for (const key of Object.keys(room.revealed || {})) {
    const index = Number(key);
    if (isRevealed(room, index) && !revealHistory.includes(index)) revealHistory.push(index);
  }
}

// Undo turns the last revealed card face down again and reopens a finished game.
async function undoReveal() {
  const room = view.room;
  if (!room || !isHost(room)) throw new Error("Only the current host can undo.");
  const index = [...revealHistory].reverse().find(i => isRevealed(room, i));
  if (index === undefined || !room.gameStarted) throw new Error("There is no card to undo.");
  const revealed = { ...(room.revealed || {}) };
  delete revealed[index];
  await updateDoc(getRoomRef(view.roomCode), {
    revealed,
    gameResult: null,
    lastEvent: { kind: "undo", index, nonce: `${Date.now()}-${Math.random()}` },
    updatedAtMs: Date.now()
  });
  revealHistory = revealHistory.filter(i => i !== index);
  sfx.playFlip?.();
}

async function managePlayer(action, id) {
  if (action === "undo_move") return undoReveal();
  const ref = getRoomRef(view.roomCode);
  await runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists() || !isHost(snap.data())) throw new Error("Only the current host can do that.");
    const room = snap.data();
    const board = room.boardHostId || room.hostId;
    const team = ["red", "blue"].find(side => room.occupancy?.[side] === id);
    if (!id || id === clientId || (!team && id !== board)) throw new Error("Choose another player.");
    if (action === "transfer_host") {
      tx.update(ref, { boardHostId: board, hostId: id, updatedAtMs: Date.now() });
    } else if (team && id !== board) {
      tx.update(ref, {
        [`occupancy.${team}`]: "", [`heartbeat.${team}`]: 0,
        kickEvent: { team, clientId: id, nonce: Date.now() }, updatedAtMs: Date.now()
      });
    }
  });
}

const entryParams = new URLSearchParams(window.location.search);
const entryHash = window.location.hash.replace(/^#/, "").trim();
const hashMatch = entryHash.match(/^(?:spymaster|cluegiver)[:=-]([A-Z0-9]+)$/i);
const entryRoom = (entryParams.get("room") || hashMatch?.[1] || "").trim().toUpperCase();

bindEvents();
showScreen("home");

if (!hasConfig) {
  el.homeMessage.textContent = "Add your Firebase keys to firebase-config.js before creating rooms.";
} else if (entryRoom) {
  prepareJoin("spymaster");
  el.joinCodeInput.value = entryRoom;
  openRoom();
} else if (sessionStorage.getItem(HOST_ROOM_KEY)) {
  // Refreshing the TV mid-game should put the board straight back, not dump
  // the room on the floor.
  resumeHostedBoard(sessionStorage.getItem(HOST_ROOM_KEY));
}

function handleHashRoute() {
  const match = window.location.hash
    .replace(/^#/, "")
    .trim()
    .match(/^(?:spymaster|cluegiver)[:=-]([A-Z0-9]+)$/i);

  const code = match?.[1]?.toUpperCase();

  if (!code || code === view.roomCode) return;

  unsubscribe();
  view.mode = "";
  view.pendingTeam = "";
  prepareJoin("spymaster");
  el.joinCodeInput.value = code;
  openRoom();
}

async function resumeHostedBoard(code) {
  try {
    const snap = await getDoc(getRoomRef(code));

    if (!snap.exists() || isExpired(snap.data())) {
      sessionStorage.removeItem(HOST_ROOM_KEY);
      return;
    }

    view.roomCode = code;
    view.mode = "host";
    subscribe(code);
    showScreen("board");
  } catch (error) {
    sessionStorage.removeItem(HOST_ROOM_KEY);
    console.error(error);
  }
}

/* ── Events ───────────────────────────────────────────────── */

function bindEvents() {
  el.hostBoardChoice.addEventListener("click", createRoom);
  el.spymasterChoice.addEventListener("click", () => prepareJoin("spymaster"));
  el.joinBoardChoice.addEventListener("click", () => prepareJoin("board"));

  el.joinCodeInput.addEventListener("input", () => {
    el.joinCodeInput.value = el.joinCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  });
  el.joinCodeInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") openRoom();
  });
  el.joinCodeButton.addEventListener("click", openRoom);
  el.backToHomeFromJoin.addEventListener("click", () => showScreen("home"));

  el.redTeamButton.addEventListener("click", () => selectTeam("red"));
  el.blueTeamButton.addEventListener("click", () => selectTeam("blue"));
  el.confirmTeamButton.addEventListener("click", claimTeam);
  el.backToJoinButton.addEventListener("click", () => {
    view.selectedTeam = "";
    el.teamMessage.textContent = "";
    showScreen("join");
  });

  $("redealDialog").addEventListener("close", () => {
    if ($("redealDialog").returnValue === "redeal") newGame();
  });
  el.showQrButton.addEventListener("click", openQrOverlay);
  $("lobbyQrButton").addEventListener("click", openQrOverlay);
  el.cardActionMenu.addEventListener("cancel", closeCardMenu);
  el.cardActionMenu.addEventListener("click", event => {
    if (event.target !== el.cardActionMenu) return;
    const box = el.cardActionMenu.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) closeCardMenu();
  });
  el.closeQrButton.addEventListener("click", () => closeQrOverlay());
  el.qrOverlay.addEventListener("click", (e) => {
    if (e.target === el.qrOverlay) closeQrOverlay();
  });
  el.boardRedOccupancyCard.addEventListener("click", (e) => openKickMenu("red", e));
  el.boardBlueOccupancyCard.addEventListener("click", (e) => openKickMenu("blue", e));

  el.startGameButton.addEventListener("click", primaryGameAction);
  el.leaveTeamButton.addEventListener("click", leaveTeam);
  el.keyTabButton.addEventListener("click", () => setTab("key"));
  el.boardTabButton.addEventListener("click", () => setTab("board"));
  el.listTabButton.addEventListener("click", () => setTab("list"));

  el.revealCardButton.addEventListener("click", () => revealCard(view.menuIndex));
  el.newCardButton.addEventListener("click", () => swapWord(view.menuIndex));
  el.closeCardMenuButton.addEventListener("click", closeCardMenu);

  el.kickCluegiverButton.addEventListener("click", kickSpymaster);
  el.closeHostKickMenuButton.addEventListener("click", closeKickMenu);
  el.dismissStartTeamButton.addEventListener("click", dismissStartNotice);

  el.soundToggleBoard.addEventListener("click", () => rawSfx.toggleMute());
  rawSfx.onMuteChange((m) => {
    // The note glyph stays put; the button itself turns maroon to show muting.
    el.soundToggleBoard.setAttribute("aria-pressed", m ? "false" : "true");
    el.soundToggleBoard.classList.toggle("is-muted", m);
    el.soundToggleBoard.title = m ? "Sound off" : "Sound on";
    // Muting the board mutes everything coming out of it, music included.
    syncLobbyMusic();
  });

  document.addEventListener("click", handleGlobalPointer);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeCardMenu();
      closeKickMenu();
      closeQrOverlay();
    }
  });

  // One gesture is all the browser needs to let us make sound.
  ["pointerdown", "keydown"].forEach((evt) => {
    window.addEventListener(evt, () => {
      sfx.unlockAudio();
      // The bed would catch this gesture on its own; doing it here means it
      // comes up with everything else rather than a beat behind.
      if (music) music.unlock();
    }, { once: true });
  });

  // Following a room link while already in a room only changes the hash — the
  // page never reloads — so route it by hand or the player just sits in the
  // old room wondering why nothing happened.
  window.addEventListener("hashchange", handleHashRoute);
  window.addEventListener("resize", scheduleLayout, { passive: true });
  // Timers stall in background tabs, so re-announce the moment we're back —
  // and sweep straight away too, since our own sweep timer was stalled for
  // exactly as long and a seat may have gone stale while we weren't looking.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;

    sendHeartbeat();

    const room = view.room;
    if (!room) return;

    reapStaleClaims(room);

    // Coming back is exactly when we are most likely to have been swept, so
    // take the seat back here rather than waiting for the next snapshot to
    // happen along — there may not be one, since nothing else is writing.
    if (view.mode === "spymaster" && view.selectedTeam
      && !claimedTeam(room) && !room.occupancy?.[view.selectedTeam]) {
      reclaimSeat(view.selectedTeam);
    }
  });

  // Best-effort only, on both events: `pagehide` fires in cases `beforeunload`
  // does not (iOS Safari especially), but neither is guaranteed to flush the
  // write before the page dies, and neither fires at all on a crash or a
  // dropped connection. The sweep above is what actually frees the seat; this
  // just makes the common case immediate instead of waiting out the timeout.
  const release = () => {
    if (view.mode === "spymaster") releaseClaim().catch(() => {});
  };

  window.addEventListener("beforeunload", release);
  window.addEventListener("pagehide", release);
}

/* ── Room lifecycle ───────────────────────────────────────── */

async function createRoom() {
  if (!requireDb(el.homeMessage)) return;

  sfx.playUi();
  el.hostBoardChoice.disabled = true;
  el.homeMessage.textContent = "Opening a room…";

  try {
    const reservation = await generateRoomCode();
    const { code, token } = reservation;
    try {
      await setDoc(getRoomRef(code), buildRoom(code, await claimDeckIndex()));
      // The route stays claimed for the Firebase room's 24-hour lifetime; this
      // only discards the one-use rollback token held by the bridge.
      confirmJoinCode(code, token).catch(() => {});
    } catch (error) {
      releaseJoinCode(code, token).catch(() => {});
      throw error;
    }

    sessionStorage.setItem(HOST_ROOM_KEY, code);
    view.roomCode = code;
    view.mode = "host";
    view.room = null;
    resetAnim(-1);
    el.homeMessage.textContent = "";
    subscribe(code);
    showScreen("board");
    sfx.playJoin();
  } catch (error) {
    el.homeMessage.textContent = friendlyError(error, "Could not open a room.");
    console.error(error);
  } finally {
    el.hostBoardChoice.disabled = false;
  }
}

function prepareJoin(mode) {
  sfx.playUi();
  view.joinMode = mode;
  view.roomCode = "";
  view.mode = "";
  view.selectedTeam = "";
  el.joinCodeInput.value = "";
  el.joinMessage.textContent = "";

  const spy = mode === "spymaster";
  el.joinEyebrow.textContent = spy ? "Spymaster" : "Second screen";
  el.joinScreenTitle.textContent = spy ? "Enter the room code" : "Open an existing board";
  el.joinScreenSubtitle.textContent = spy
    ? "Four characters, shown on the board screen."
    : "Mirrors the public board. No key, no controls.";
  el.joinCodeButton.textContent = spy ? "Open room" : "Open board";

  showScreen("join");
  el.joinCodeInput.focus();
}

async function openRoom() {
  if (!requireDb(el.joinMessage)) return;

  const code = el.joinCodeInput.value.trim();

  if (!code) {
    el.joinMessage.textContent = "Enter a room code first.";
    sfx.playError();
    return;
  }

  el.joinMessage.textContent = "Connecting…";

  try {
    const snap = await getDoc(getRoomRef(code));

    if (!snap.exists()) {
      el.joinMessage.textContent = "No room with that code.";
      sfx.playError();
      return;
    }

    if (isExpired(snap.data())) {
      el.joinMessage.textContent = "That room has expired.";
      deleteDoc(getRoomRef(code)).catch(() => {});
      sfx.playError();
      return;
    }

    view.roomCode = code;
    view.selectedTeam = "";
    // Drop the previous room before listening to a new one, so a stale board
    // can never drive a render between here and the first snapshot.
    view.room = null;
    resetAnim(-1);
    el.joinMessage.textContent = "";
    subscribe(code);

    if (view.joinMode === "board") {
      view.mode = "board";
      showScreen("board");
    } else {
      showScreen("teams");
    }

    sfx.playJoin();
  } catch (error) {
    el.joinMessage.textContent = friendlyError(error, "Could not reach that room.");
    console.error(error);
  }
}

function subscribe(code) {
  unsubscribe();
  startPresenceSweep();

  unsubscribeRoom = onSnapshot(
    getRoomRef(code),
    { includeMetadataChanges: true },
    (snap) => {
      setLinkState(snap.metadata);

      if (!snap.exists()) {
        // A local-cache miss right after creating a room is not a closed room.
        if (snap.metadata.fromCache) return;

        unsubscribe();
        view.room = null;
        el.homeMessage.textContent = "That room was closed.";
        showScreen("home");
        return;
      }

      const room = snap.data();
      trackReveals(room);

      if (isExpired(room)) {
        unsubscribe();
        view.room = null;
        deleteDoc(getRoomRef(code)).catch(() => {});
        el.homeMessage.textContent = "That room has expired.";
        showScreen("home");
        return;
      }

      view.room = room;

      if (handleKick(room)) return;

      render();
    },
    (error) => {
      console.error(error);
      setLinkState({ fromCache: true });
      el.boardStatus.textContent = "Connection lost. Retrying…";
    }
  );
}

function unsubscribe() {
  updateControls(null);
  if (unsubscribeRoom) unsubscribeRoom();
  unsubscribeRoom = null;
  stopPresenceSweep();
}

function exitRoom() {
  sfx.playUi();
  unsubscribe();

  if (view.mode === "host") sessionStorage.removeItem(HOST_ROOM_KEY);

  view.roomCode = "";
  view.mode = "";
  view.room = null;
  resetAnim(-1);
  showScreen("home");
}

/* ── Team claim ───────────────────────────────────────────── */

function selectTeam(team) {
  const room = view.room;
  if (!room) return;

  if (room.occupancy?.[team] && room.occupancy[team] !== clientId) {
    el.teamMessage.textContent = `${cap(team)} is taken.`;
    sfx.playError();
    return;
  }

  sfx.playUi();
  view.selectedTeam = team;
  el.teamMessage.textContent = "";
  renderTeams();
}

async function claimTeam() {
  if (!requireDb(el.teamMessage) || !view.selectedTeam) return;

  const team = view.selectedTeam;

  // The snapshot carrying our claim may land after this call resolves, so mark
  // the claim as in flight — otherwise the spymaster screen sees an unclaimed
  // room for one frame and bounces straight back to the team picker.
  view.pendingTeam = team;

  try {
    // Claiming is the one place a transaction earns its cost: two people can
    // race for the same side.
    await runTransaction(db, async (tx) => {
      const ref = getRoomRef(view.roomCode);
      const snap = await tx.get(ref);

      if (!snap.exists()) throw new Error("Room missing");

      const held = snap.data().occupancy?.[team];
      if (held && held !== clientId) throw new Error("Team taken");

      tx.update(ref, {
        [`occupancy.${team}`]: clientId,
        [`heartbeat.${team}`]: Date.now(),
        updatedAtMs: Date.now()
      });
    });

    view.mode = "spymaster";
    el.teamMessage.textContent = "";
    showScreen("spymaster");
    sfx.playJoin();
  } catch (error) {
    view.pendingTeam = "";
    el.teamMessage.textContent =
      error.message === "Team taken" ? `${cap(team)} was just taken.` : friendlyError(error, "Could not take that side.");
    sfx.playError();
  }
}

/**
 * Silently retakes a seat we were swept out of while the seat is still empty.
 *
 * This is the counterweight to the short presence timeout. Because a
 * backgrounded tab is indistinguishable from a closed one, an active
 * spymaster who locks their phone between turns loses the seat — so the seat
 * has to come back on its own the instant they return, with no message and no
 * trip through the team picker. The transaction still refuses if someone
 * genuinely claimed the side in the meantime; losing a race is the one case
 * where the player does need to be told.
 */
async function reclaimSeat(team) {
  if (!db || !view.roomCode || view.pendingTeam) return;

  view.pendingTeam = team;

  try {
    await runTransaction(db, async (tx) => {
      const ref = getRoomRef(view.roomCode);
      const snap = await tx.get(ref);

      if (!snap.exists()) throw new Error("Room missing");

      const held = snap.data().occupancy?.[team];
      if (held && held !== clientId) throw new Error("Team taken");

      tx.update(ref, {
        [`occupancy.${team}`]: clientId,
        [`heartbeat.${team}`]: Date.now(),
        updatedAtMs: Date.now()
      });
    });
  } catch (error) {
    // Let the next render fall through to the team picker and explain there.
    view.pendingTeam = "";
  }
}

async function leaveTeam() {
  sfx.playUi();

  try {
    await releaseClaim();
  } catch (error) {
    console.error(error);
  }

  view.selectedTeam = "";
  view.pendingTeam = "";
  view.mode = "";
  showScreen("teams");
}

/* ── Seat presence ────────────────────────────────────────── */

function startHeartbeat() {
  stopHeartbeat();
  sendHeartbeat();
  heartbeatTimer = window.setInterval(sendHeartbeat, HEARTBEAT_MS);
}

function stopHeartbeat() {
  if (heartbeatTimer) window.clearInterval(heartbeatTimer);
  heartbeatTimer = null;
}

/** "I'm still here." One tiny field write; no transaction needed. */
async function sendHeartbeat() {
  const room = view.room;
  if (!db || !room || view.mode !== "spymaster") return;

  const team = claimedTeam(room);
  if (!team) return;

  try {
    await updateDoc(getRoomRef(view.roomCode), { [`heartbeat.${team}`]: Date.now() });
  } catch (error) {
    // A missed beat is fine — the next one covers it.
  }
}

/**
 * Drives the sweep on its own clock.
 *
 * The sweep used to run only from render(), which only runs when a Firestore
 * snapshot arrives — and the thing being swept for is a client that has
 * stopped writing. With one spymaster seated, closing their tab stopped the
 * only source of writes to the room, so no snapshot ever landed, render()
 * never ran again, and the seat stayed claimed forever. It appeared to work
 * with two spymasters seated only because the surviving one's heartbeat kept
 * producing the snapshots that incidentally drove the sweep.
 */
function startPresenceSweep() {
  stopPresenceSweep();
  presenceTimer = window.setInterval(() => {
    if (!view.room) return;
    reapStaleClaims(view.room);
    // Has to run on the timer, not only on snapshots, for the same reason the
    // sweep does: an abandoned room is precisely one where nothing is writing,
    // so no snapshot will arrive to notice the grace period has elapsed.
    maybeAutoNewGame(view.room);
  }, REAP_THROTTLE_MS);
}

function stopPresenceSweep() {
  if (presenceTimer) window.clearInterval(presenceTimer);
  presenceTimer = null;
}

/**
 * Frees seats whose occupant has gone silent.
 *
 * Every client subscribed to the room sweeps, with no screen or host gate.
 * Two earlier, narrower versions both left real setups with nobody sweeping:
 * gating on isHost() missed boards opened by typing the room code (hostId
 * belongs to whoever created the room), and adding a board/teams screen check
 * still missed two phones playing with no board open at all. Occupancy is now
 * load-bearing — bothSeated() gates starting a round — so a seat nobody is
 * watching would let a round start against a spymaster who had already gone.
 *
 * Several clients noticing the same dead seat just write the same eviction
 * twice; it is idempotent, and the throttle keeps it cheap.
 */
async function reapStaleClaims(room) {
  if (!db || !view.roomCode || !room) return;

  const now = Date.now();
  if (now - lastReapAt < REAP_THROTTLE_MS) return;

  const mine = claimedTeam(room);
  const updates = {};

  for (const team of ["red", "blue"]) {
    if (!room.occupancy?.[team] || team === mine) continue;

    const beat = Number(room.heartbeat?.[team]) || 0;

    if (!beat) {
      // Seat claimed before heartbeats existed (or mid-claim): start its clock
      // rather than evicting someone who may well be present.
      updates[`heartbeat.${team}`] = now;
      continue;
    }

    if (now - beat > CLAIM_TIMEOUT_MS) {
      updates[`occupancy.${team}`] = "";
      updates[`heartbeat.${team}`] = 0;
    }
  }

  if (!Object.keys(updates).length) return;

  lastReapAt = now;

  try {
    await updateSeats(view.roomCode, updates, room);
  } catch (error) {
    // Another client probably got there first.
  }
}

// Sweep and leave can race a handoff, a new claim, or a fresh heartbeat.
async function updateSeats(code, updates, seen) {
  const ref = getRoomRef(code);
  await runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const room = snap.data();
    const patch = { ...updates };
    for (const team of ["red", "blue"]) {
      if (!(`heartbeat.${team}` in patch)) continue;
      const id = room.occupancy?.[team];
      if (id !== seen.occupancy?.[team] ||
          (id !== clientId && room.heartbeat?.[team] !== seen.heartbeat?.[team])) return;
      if (patch[`occupancy.${team}`] === "" && id === room.hostId && room.boardHostId) {
        patch.hostId = room.boardHostId;
      }
    }
    tx.update(ref, patch);
  });
}

async function releaseClaim() {
  if (!db || !view.roomCode || !view.room) return;

  const updates = { updatedAtMs: Date.now() };

  if (view.room.occupancy?.red === clientId) {
    updates["occupancy.red"] = "";
    updates["heartbeat.red"] = 0;
  }

  if (view.room.occupancy?.blue === clientId) {
    updates["occupancy.blue"] = "";
    updates["heartbeat.blue"] = 0;
  }

  if (Object.keys(updates).length > 1) {
    await updateSeats(view.roomCode, updates, view.room);
  }
}

/* ── Play actions — all immediate, no approvals ───────────── */

async function revealCard(index) {
  const room = view.room;
  if (!db || index === null || !room?.gameStarted || room.gameResult) return;
  if (isRevealed(room, index)) {
    closeCardMenu();
    return;
  }

  closeCardMenu();

  const card = room.cards[index];
  const nextRevealed = { ...(room.revealed || {}), [index]: true };
  const result = evaluateResult(room.cards, nextRevealed);

  const patch = {
    [`revealed.${index}`]: true,
    lastEvent: { kind: "reveal", index, owner: card.owner, nonce: `${Date.now()}-${Math.random()}` },
    updatedAtMs: Date.now()
  };

  if (result) patch.gameResult = result;
  // The assassin first shows up in the color of whoever pressed the card.
  if (card.owner === "assassin") patch.lastEvent.by = claimedTeam(room);

  try {
    // No transaction, no serverTimestamp: this write lands in the local cache
    // immediately and the snapshot fires before the network round-trip.
    await updateDoc(getRoomRef(view.roomCode), patch).catch(error => {
      // Rules that do not know the color must not cost anyone the reveal
      if (error?.code !== "permission-denied" || !("by" in patch.lastEvent)) throw error;
      delete patch.lastEvent.by;
      return updateDoc(getRoomRef(view.roomCode), patch);
    });
  } catch (error) {
    el.spymasterStatus.textContent = friendlyError(error, "Could not reveal that card.");
    sfx.playError();
  }
}

async function swapWord(index) {
  const room = view.room;
  if (!db || index === null || !room?.gameStarted || room.gameResult) return;
  if (isRevealed(room, index)) return;

  closeCardMenu();

  try {
    const { word, usedWords } = pickReplacement(room, index);
    const nextCards = room.cards.map((c, i) => (i === index ? { ...c, word } : c));

    await updateDoc(getRoomRef(view.roomCode), {
      cards: nextCards,
      usedWords,
      lastEvent: { kind: "swap", index, nonce: `${Date.now()}-${Math.random()}` },
      updatedAtMs: Date.now()
    });

    sfx.playFlip();
  } catch (error) {
    el.spymasterStatus.textContent = friendlyError(error, "Could not swap that word.");
    sfx.playError();
  }
}

async function primaryGameAction() {
  const room = view.room;
  if (!room) return;

  sfx.playUi();

  if (room.gameStarted || room.gameResult) {
    requestNewGame();
  } else {
    await startGame();
  }
}

async function startGame() {
  if (!db || !view.room || view.room.gameStarted) return;

  // The button is already disabled without both seats, but a seat can be swept
  // between the render that enabled it and the tap that follows — and with a
  // 10s presence timeout that gap is not hypothetical.
  if (!bothSeated(view.room)) {
    el.spymasterStatus.textContent = "Both spymasters need to be connected to start.";
    sfx.playError();
    return;
  }

  try {
    await updateDoc(getRoomRef(view.roomCode), {
      gameStarted: true,
      startedAtMs: Date.now(),
      updatedAtMs: Date.now()
    });
  } catch (error) {
    el.spymasterStatus.textContent = friendlyError(error, "Could not start the game.");
    sfx.playError();
  }
}

function canDeal() {
  return view.room && (view.screen === "board" ? isHost(view.room)
    : view.screen === "spymaster" && claimedTeam(view.room));
}

function requestNewGame() {
  if (!canDeal()) return;
  if (view.room.gameResult) return newGame();
  const dialog = $("redealDialog");
  dialog.returnValue = "";
  dialog.showModal();
}

async function newGame() {
  if (!db || !canDeal()) return;

  sfx.playUi();

  try {
    const deckIndex = await claimDeckIndex();
    await updateDoc(getRoomRef(view.roomCode), {
      ...buildBoard((view.room.boardVersion || 0) + 1, usedWordsOf(view.room), deckIndex),
      revealed: {},
      gameStarted: false,
      gameResult: null,
      lastEvent: null,
      updatedAtMs: Date.now()
    });
    return true;
  } catch (error) {
    el.boardStatus.textContent = friendlyError(error, "Could not deal a new board.");
    sfx.playError();
    return false;
  }
}

/**
 * Deals the next round unattended once a finished board has been abandoned.
 *
 * This is what lets the room run on its own: a group finishes, walks away,
 * their seats time out, and the board resets itself and puts the join code
 * back up for whoever wanders over next — nobody has to press anything.
 *
 * The write is a transaction purely to settle who deals. Two boards open on
 * the same room would otherwise both notice the same abandoned game and each
 * deal a different set of cards. Re-reading inside the transaction means the
 * second one sees gameResult already cleared and stands down.
 */
async function maybeAutoNewGame(room) {
  if (!db || view.screen !== "board" || autoNewGameInFlight) return;

  const abandoned = room && !room.occupancy?.red && !room.occupancy?.blue;
  // A dealt-but-unstarted board sitting empty is the normal idle state — the
  // room waiting for players, not a game that needs clearing.
  const mode = !abandoned ? "" : room.gameResult ? "finished" : room.gameStarted ? "in-progress" : "";

  if (!mode) {
    // Somebody is seated, or there is nothing to reset — drop the clock.
    autoNewGameArmedAt = 0;
    autoNewGameArmedMode = "";
    return;
  }

  const now = Date.now();

  // A round finishing while the long clock is already running re-arms it on
  // the short one, rather than leaving a finished board waiting out the rest
  // of an in-progress timer it no longer qualifies for.
  if (!autoNewGameArmedAt || autoNewGameArmedMode !== mode) {
    autoNewGameArmedAt = now;
    autoNewGameArmedMode = mode;
    return;
  }

  const grace = mode === "finished" ? AUTO_NEW_GAME_GRACE_MS : ABANDONED_ROUND_MS;
  if (now - autoNewGameArmedAt < grace) return;

  autoNewGameInFlight = true;

  try {
    const deckIndex = await claimDeckIndex();
    await runTransaction(db, async (tx) => {
      const ref = getRoomRef(view.roomCode);
      const snap = await tx.get(ref);

      if (!snap.exists()) throw new Error("Room missing");

      const current = snap.data();

      // Someone sat down in the moment between arming and committing, or
      // another board got here first — in which case the room is already back
      // to a fresh, unstarted board and there is nothing left to clear.
      if (current.occupancy?.red || current.occupancy?.blue) {
        throw new Error("No longer abandoned");
      }

      if (!current.gameResult && !current.gameStarted) {
        throw new Error("Already dealt");
      }

      tx.update(ref, {
        ...buildBoard((current.boardVersion || 0) + 1, usedWordsOf(current), deckIndex),
        revealed: {},
        gameStarted: false,
        gameResult: null,
        lastEvent: null,
        updatedAtMs: Date.now()
      });
    });
  } catch (error) {
    // Losing the race is the expected outcome for every board but one.
  } finally {
    autoNewGameArmedAt = 0;
    autoNewGameArmedMode = "";
    autoNewGameInFlight = false;
  }
}

async function kickSpymaster() {
  const team = view.kickTeam;
  if (!db || !view.room || !team) return;

  try {
    await managePlayer("kick_player", view.room.occupancy[team]);

    el.boardStatus.textContent = `${cap(team)} spymaster removed.`;
    closeKickMenu();
  } catch (error) {
    el.boardStatus.textContent = friendlyError(error, "Could not remove that spymaster.");
  }
}

function handleKick(room) {
  const ev = room.kickEvent;
  if (view.mode !== "spymaster" || !ev || ev.clientId !== clientId) return false;

  const sig = `${room.code}:${ev.nonce}`;
  if (sessionStorage.getItem(KICK_NOTICE_KEY) === sig) return false;

  sessionStorage.setItem(KICK_NOTICE_KEY, sig);
  unsubscribe();
  closeCardMenu();
  view.roomCode = "";
  view.room = null;
  view.mode = "";
  view.pendingTeam = "";
  el.homeMessage.textContent = "The host removed you from the room.";
  showScreen("home");
  return true;
}

/* ── Render ───────────────────────────────────────────────── */

function render() {
  const room = view.room;
  if (!room) return;

  if (room.boardVersion !== anim.boardVersion) resetAnim(room.boardVersion, room);
  if (room.gameResult || !canDeal()) $("redealDialog").close("");

  updateControls(room);

  // A guess can arrive before the shared screen has finished dealing.
  if (stopDeal && Object.keys(room.revealed || {}).length) cancelDeal();
  if (view.screen === "teams") renderTeams();
  if (view.screen === "board") renderBoardScreen();
  if (view.screen === "spymaster") renderSpymasterScreen();

  processEvents(room);
  reapStaleClaims(room);
  maybeAutoNewGame(room);
}

function renderTeams() {
  const room = view.room;
  if (!room) return;

  el.teamScreenLabel.textContent = `Room ${room.code}`;

  [
    ["red", el.redTeamButton, el.redTeamStatus],
    ["blue", el.blueTeamButton, el.blueTeamStatus]
  ].forEach(([team, button, label]) => {
    const held = room.occupancy?.[team];
    const takenByOther = Boolean(held && held !== clientId);

    button.classList.toggle("is-taken", takenByOther);
    if (takenByOther && view.selectedTeam === team) view.selectedTeam = "";
    button.classList.toggle("is-selected", view.selectedTeam === team);
    button.setAttribute("aria-pressed", String(view.selectedTeam === team));
    button.disabled = takenByOther;
    label.textContent = takenByOther ? "Taken" : held === clientId ? "You" : "Open";
  });

  el.confirmTeamButton.disabled = !view.selectedTeam;
}

function renderBoardScreen() {
  const room = view.room;

  el.boardTitle.textContent = room.code;
  const started = Boolean(room.gameStarted);
  const justStarted = started && screens.board.dataset.playing !== "true";
  if (justStarted || (prevBothSeated === false && bothSeated(room))) closeQrOverlay({ silent: true });
  screens.board.dataset.playing = String(started);
  el.boardStatus.textContent = started
    ? room.gameResult ? "Round complete" : "Public board"
    : bothSeated(room) ? "Ready to start" : "Spymaster check-in";
  if (!started) {
    $("lobbyCode").textContent = room.code;
    const qr = $("lobbyQr");
    if (qr.dataset.code !== room.code) {
      qr.dataset.code = room.code;
      qr.src = qrUrlFor(room.code, 520);
    }
  }
  syncReadyChime(room);

  // The game menu only asks to confirm while a round is being played.
  el.boardMenu.active = !!room.gameStarted && !room.gameResult;
  el.boardMenu.actions = {
    lobby: isHost(room) ? async () => {
      if (!view.room?.gameStarted && !view.room?.gameResult) return;
      if (!await newGame()) throw new Error(el.boardStatus.textContent || "Could not reset this board.");
    } : null,
    fresh: async () => {
      const previous = view.roomCode;
      await createRoom();
      if (view.roomCode === previous) throw new Error(el.homeMessage.textContent || "Could not open a room.");
    },
  };

  renderOccupancy(room);
  syncKickControls(room);

  el.boardWaitingMessage.textContent = waitingMessage(room);

  // The music plays behind the waiting plate and fades out when the round is dealt.
  syncLobbyMusic();

  if (started) {
    paintBoard(el.board, room, { showKey: false, interactive: false });
    updateCounters(room);
    const last = room.lastEvent;
    const intel = $("boardIntel");
    const recent = last?.kind === "reveal" && isRevealed(room, last.index)
      ? room.cards[last.index] : null;
    intel.textContent = recent
      ? recent.word + " · " + identity[recent.owner]
      : last?.kind === "swap" ? "Word swapped" : last?.kind === "undo" ? "Card turned back over" : cap(room.startingTeam) + " starts";
    intel.dataset.team = recent?.owner || (last ? "" : room.startingTeam);
  }

  syncResult(room);
}

function renderSpymasterScreen() {
  const room = view.room;
  const team = claimedTeam(room);

  if (!team) {
    // Still waiting on the write to come back around; hold this screen.
    if (view.pendingTeam) return;

    // We held this seat a moment ago and it is still empty, so nobody wanted
    // it — we were swept for going quiet. At a 20s timeout that is the normal
    // consequence of locking a phone mid-turn, not an error worth a screenful
    // of explanation, so take it straight back and stay where we are.
    if (view.selectedTeam && !room.occupancy?.[view.selectedTeam]) {
      reclaimSeat(view.selectedTeam);
      return;
    }

    // Genuinely gone: somebody else is sitting there now.
    el.teamMessage.textContent = view.selectedTeam
      ? "Someone else took your side while you were away."
      : "";

    view.mode = "";
    view.selectedTeam = "";
    showScreen("teams");
    return;
  }

  view.pendingTeam = "";
  view.selectedTeam = team;
  el.spymasterRole.textContent = `${cap(team)} spymaster`;
  el.spymasterTitle.textContent = room.code;
  el.spymasterStatus.textContent = spymasterStatus(room, team);
  el.spymasterRole.dataset.team = team;
  $("phoneWaiting").dataset.team = team;

  renderOccupancy(room);

  // Dealing a fresh board alone is fine; beginning a round is not. Only the
  // start is gated, and since "New game" resets gameStarted the button comes
  // back round to a gated "Start game" anyway.
  const isRestart = room.gameStarted || room.gameResult;
  el.startGameButton.textContent = isRestart ? "New game" : "Start game";
  el.startGameButton.disabled = !isRestart && !bothSeated(room);

  const started = Boolean(room.gameStarted);
  screens.spymaster.dataset.playing = String(started);
  $("spyTeam").textContent = cap(team) + " spymaster";
  if (view.menuIndex !== null && (room.gameResult || isRevealed(room, view.menuIndex)
    || room.cards[view.menuIndex]?.word !== $("selectedWord").textContent)) closeCardMenu();

  if (started) {
    paintBoard(el.spymasterBoard, room, { showKey: true, interactive: true });
    paintBoard(el.spymasterPublicBoard, room, { showKey: false, interactive: false });
    renderList(room);
  } else {
    clearBoard(el.spymasterBoard);
    clearBoard(el.spymasterPublicBoard);
    el.spymasterListView.innerHTML = "";
    closeCardMenu();
  }

  syncTabs();
  syncStartNotice(room);
}

function renderOccupancy(room) {
  const label = (team) => {
    const held = room.occupancy?.[team];
    return held ? (held === clientId ? "You" : "Connected") : "Waiting";
  };

  const red = label("red");
  const blue = label("blue");

  el.boardRedOccupancy.textContent = red;
  el.boardBlueOccupancy.textContent = blue;
  for (const [team, node] of [["red", el.spyRedOccupancy], ["blue", el.spyBlueOccupancy]]) {
    const count = room.cards.filter((card, i) => card.owner === team && !isRevealed(room, i)).length;
    node.textContent = room.gameStarted && room.occupancy?.[team] ? count + " left" : label(team);
  }
  for (const team of ["red", "blue"]) {
    screens.board.querySelector(".occ-" + team).classList.toggle("online", !!room.occupancy?.[team]);
  }
}

/**
 * Builds the 25 cards once per board, then only mutates what changed.
 * The previous version rebuilt every card on every snapshot, which is what
 * made the board flicker and killed every transition mid-flight.
 */
function paintBoard(mount, room, { showKey, interactive }) {
  const signature = `${room.boardVersion}:${room.cards.length}`;
  let entry = boardViews.get(mount);

  if (!entry || entry.signature !== signature) {
    mount.innerHTML = "";
    const nodes = [];

    for (let i = 0; i < room.cards.length; i += 1) {
      const node = buildCard(i, room.cards[i], interactive);
      nodes.push(node);
      mount.appendChild(node.root);
    }

    entry = { signature, nodes, dealt: false };
    boardViews.set(mount, entry);
  }

  for (let i = 0; i < entry.nodes.length; i += 1) {
    const node = entry.nodes[i];
    const card = room.cards[i];
    const revealed = isRevealed(room, i);

    if (node.word !== card.word) {
      node.word = card.word;
      node.frontText.textContent = card.word;
      node.backText.textContent = card.word;
      node.root.classList.remove("just-swapped");
      void node.root.offsetWidth;
      node.root.classList.add("just-swapped");
    }

    // Only put public identities in the DOM once the card has turned over.
    const visible = showKey || revealed || Boolean(room.gameResult);
    if (visible) node.root.dataset.owner = card.owner;
    else delete node.root.dataset.owner;
    node.badge.textContent = visible ? identity[card.owner] : "";
    node.root.classList.toggle("is-revealed", revealed);
    node.root.dataset.length = String(card.word.length);
    const label = visible ? card.word + ", " + identity[card.owner] : card.word;
    node.root.setAttribute("aria-label", label + (revealed ? ", revealed" : ""));
    node.root.classList.toggle("show-key", Boolean(showKey));
    node.root.classList.toggle("is-locked", Boolean(room.gameResult) || revealed);

    if (interactive) node.root.disabled = Boolean(room.gameResult) || revealed;
  }

  if (!entry.dealt && room.gameStarted) {
    entry.dealt = true;
    if (!reduceMotion && mount === el.board && !Object.keys(room.revealed || {}).length) {
      stopDeal = deal(mount, entry.nodes, COLUMNS, sfx, cancelDeal);
    }
  }
}

function buildCard(index, card, interactive) {
  const root = document.createElement(interactive ? "button" : "div");
  root.className = "card";
  root.dataset.index = String(index);
  if (!interactive) root.setAttribute("role", "img");

  if (interactive) {
    root.type = "button";
    root.addEventListener("click", (e) => openCardMenu(index, e));
  }

  const inner = document.createElement("span");
  inner.className = "card-inner";

  const front = document.createElement("span");
  front.className = "card-face card-front";
  const frontText = document.createElement("span");
  frontText.className = "card-word";
  frontText.textContent = card.word;
  front.appendChild(frontText);

  const back = document.createElement("span");
  back.className = "card-face card-back";
  const backText = document.createElement("span");
  backText.className = "card-word";
  backText.textContent = card.word;
  const badge = document.createElement("span");
  badge.className = "card-identity";
  back.append(badge, backText);
  inner.setAttribute("aria-hidden", "true");

  inner.append(front, back);
  root.appendChild(inner);

  return { root, frontText, backText, badge, word: card.word };
}

function clearBoard(mount) {
  mount.innerHTML = "";
  boardViews.delete(mount);
}

function renderList(room) {
  // A heartbeat should leave keyboard focus and scroll position intact.
  const signature = JSON.stringify([room.cards, room.revealed, !!room.gameResult]);
  if (el.spymasterListView.firstChild && signature === listSignature) return;
  listSignature = signature;

  const groups = [
    { key: "red", label: "Red", cls: "grp-red" },
    { key: "blue", label: "Blue", cls: "grp-blue" },
    { key: "neutral", label: "Bystanders", cls: "grp-neutral" },
    { key: "assassin", label: "Assassin", cls: "grp-assassin" }
  ];

  const frag = document.createDocumentFragment();

  for (const group of groups) {
    const section = document.createElement("section");
    section.className = `list-section ${group.cls}`;

    const heading = document.createElement("h3");
    heading.className = "list-heading";
    const remaining = room.cards.filter((c, i) => c.owner === group.key && !isRevealed(room, i)).length;
    heading.innerHTML = `<span>${group.label}</span><span class="list-count">${remaining}</span>`;
    section.appendChild(heading);

    const items = document.createElement("div");
    items.className = "list-items";

    room.cards
      .map((card, index) => ({ ...card, index }))
      .filter((card) => card.owner === group.key)
      .sort((a, b) => {
        const ra = isRevealed(room, a.index);
        const rb = isRevealed(room, b.index);
        return ra === rb ? a.word.localeCompare(b.word) : ra ? 1 : -1;
      })
      .forEach((card) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "list-word";
        item.textContent = card.word;

        if (isRevealed(room, card.index)) {
          item.classList.add("is-revealed");
          item.disabled = true;
        } else if (room.gameResult) {
          item.disabled = true;
        } else {
          item.addEventListener("click", (e) => openCardMenu(card.index, e));
        }

        items.appendChild(item);
      });

    section.appendChild(items);
    frag.appendChild(section);
  }

  el.spymasterListView.innerHTML = "";
  el.spymasterListView.appendChild(frag);
}

/* ── Animation orchestration ──────────────────────────────── */

function resetAnim(boardVersion, room = null) {
  anim.boardVersion = boardVersion;
  anim.primed = false;
  anim.seen = new Set(room ? Object.keys(room.revealed || {}) : []);
  anim.exposed = false;

  if (boardVersion === -1) {
    prevBothSeated = null;
  }
  autoNewGameArmedAt = 0;
  autoNewGameArmedMode = "";

  // A fresh board is nine agents a side again, so the sting is re-armed and
  // any glow left over from the last round comes off. The run starts over
  // too — nothing carries across a deal.
  lastAgentStung.red = false;
  lastAgentStung.blue = false;
  streak.team = "";
  streak.count = 0;
  el.boardRedChip.classList.remove("is-critical");
  el.boardBlueChip.classList.remove("is-critical");

  clearBoardEffects();
  $("redealDialog").close("");
  closeCardMenu();

  el.resultBanner.classList.remove("is-victory");
  el.fxLayer.innerHTML = "";
  boardViews.forEach((entry) => {
    entry.dealt = false;
  });
  [el.board, el.spymasterBoard, el.spymasterPublicBoard].forEach((b) => b.classList.remove("board-exposed"));
}

/**
 * Fires animations and sound for state this device has not seen yet.
 * The first snapshot of a board only primes the set, so joining a game already
 * in progress does not replay a dozen reveals at once.
 */
function processEvents(room) {
  const revealedKeys = Object.keys(room.revealed || {});

  if (!anim.primed) {
    anim.primed = true;
    revealedKeys.forEach((k) => anim.seen.add(k));
    if (room.gameResult) exposeBoard(room, false);
    return;
  }

  const fresh = revealedKeys.filter((k) => !anim.seen.has(k));
  fresh.forEach((k) => anim.seen.add(k));

  if (fresh.length) {
    fresh.forEach((key, order) => {
      const index = Number(key);
      const owner = room.cards[index]?.owner;
      const pan = ((index % COLUMNS) / (COLUMNS - 1)) * 1.2 - 0.6;

      // Advanced out here rather than inside the timeout: the timeouts are
      // staggered and would otherwise all read the counter after every one of
      // them had already run, giving each card the same number.
      const run = trackStreak(owner);
      if (owner === "assassin") return; // Scored with the end-of-round sequence.

      window.setTimeout(() => {
        if (owner === "neutral") {
          sfx.playRevealNeutral(pan);
          puffNeutral(index);
        } else {
          sfx.playRevealTeam(owner, pan, run);
        }
      }, order * 90);
    });

    updateCounters(room, true);
  }

  if (room.gameResult && !anim.exposed) exposeBoard(room, true);
}

/** End of round: every remaining card turns over. */
function exposeBoard(room, withSound) {
  anim.exposed = true;
  const assassin = room.gameResult.style === "assassin";
  const index = assassin ? room.cards.findIndex(c => c.owner === "assassin") : -1;
  const animate = withSound && !reduceMotion;
  if (index >= 0 && animate && view.screen === "spymaster") {
    const card = el.spymasterBoard.children[index];
    card?.animate?.([{ transform: "scale(.94)" }, { transform: "scale(1.05)" },
      { transform: "scale(1)" }], { duration: 740, easing: "ease-in-out" });
  }
  // Not the spymaster's key board — it already shows every identity, so there
  // is nothing to expose there, and flipping it only risked mirrored text.
  const boards = [el.board, el.spymasterPublicBoard];
  const turnOver = () => {
    boards.forEach((b) => b.classList.add("board-exposed"));

    if (withSound) {
      const hidden = room.cards.filter((_, i) => !isRevealed(room, i)).length;
      sfx.playCascade(Math.min(hidden, 16));

      // Gated on withSound, same as the sound above: this only fires the
      // moment the win is freshly observed, not every time a device loads
      // into (or refreshes on top of) a game that already finished.
      if (room.gameResult?.winner) {
        celebrateVictory(room.gameResult.winner);
      }
    }
  };

  if (index >= 0 && animate && view.screen === "board") {
    // He poses as the team that pressed the card, so it looks like a hit.
    const disguise = room.lastEvent?.by || streak.last || (index % 2 ? "red" : "blue");
    stopAssassin = showAssassin({ board: el.board, index, word: room.cards[index].word, disguise,
      names: identity, columns: COLUMNS, sfx, onReveal: turnOver });
    if (stopAssassin) return;
  }
  revealTimer = window.setTimeout(turnOver, animate ? 820 : 0);
}

/** A team reveals all their own cards outright — the actual win condition,
 *  distinct from the assassin ending the round early. */
function celebrateVictory(team) {
  el.resultBanner.classList.add("is-victory");

  spawnConfetti(team);
  window.setTimeout(() => sfx.playVictory(team), 350);
}

function spawnConfetti(team) {
  if (reduceMotion) return;

  const palette = team === "red"
    ? ["#d14a42", "#8e2a26", "#e8a33d", "#e9e5db"]
    : ["#3e92be", "#1e5a7a", "#e8a33d", "#e9e5db"];

  const frag = document.createDocumentFragment();
  const count = 90;

  for (let i = 0; i < count; i += 1) {
    const piece = document.createElement("div");
    piece.className = "fx-confetti";
    const size = 6 + Math.random() * 7;

    piece.style.left = `${Math.random() * window.innerWidth}px`;
    piece.style.setProperty("--dx", `${(Math.random() - 0.5) * 280}px`);
    piece.style.setProperty("--spin", `${(Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 540)}deg`);
    piece.style.setProperty("--w", `${size}px`);
    piece.style.setProperty("--h", `${size * 1.6}px`);
    piece.style.setProperty("--d", `${2400 + Math.random() * 1600}ms`);
    piece.style.animationDelay = `${Math.random() * 500}ms`;
    piece.style.background = palette[i % palette.length];

    frag.appendChild(piece);
  }

  el.fxLayer.appendChild(frag);

  // Only the confetti we just added, in case anything else is sharing this
  // layer. The longest possible piece (max duration + max delay) lands
  // around 4500ms.
  window.setTimeout(() => {
    el.fxLayer.querySelectorAll(".fx-confetti").forEach((p) => p.remove());
  }, 5200);
}

/** Every painted copy of one card — the board, and both spymaster views. */
function cardNodes(index) {
  return [el.board, el.spymasterPublicBoard, el.spymasterBoard]
    .map((mount) => mount?.querySelector(`.card[data-index="${index}"]`))
    .filter(Boolean);
}

function puffNeutral(index) {
  if (reduceMotion) return;

  const spawned = [];

  cardNodes(index).forEach((card) => {
    const box = card.getBoundingClientRect();
    const unit = Math.round(Math.min(box.width, box.height)) || 100;
    card.style.setProperty("--unit", `${unit}px`);
    card.classList.add("is-puffing");

    const frag = document.createDocumentFragment();

    // A soft body behind the flecks — on its own the specks read as a few
    // stray dots rather than something being knocked off the card.
    const haze = document.createElement("span");
    haze.className = "fx-haze";
    frag.appendChild(haze);
    spawned.push(haze);

    for (let i = 0; i < 12; i += 1) {
      const fleck = document.createElement("span");
      fleck.className = "fx-dust";

      // Fanned upward — dust knocked loose, not an explosion.
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const distance = 0.22 + Math.random() * 0.32;

      fleck.style.setProperty("--dx", (Math.cos(angle) * distance).toFixed(3));
      fleck.style.setProperty("--dy", (Math.sin(angle) * distance).toFixed(3));
      fleck.style.setProperty("--s", (0.055 + Math.random() * 0.055).toFixed(3));
      fleck.style.animationDelay = `${Math.round(Math.random() * 90)}ms`;

      frag.appendChild(fleck);
      spawned.push(fleck);
    }

    card.appendChild(frag);
  });

  // Only the flecks this call made — a second bystander turning over while
  // these are still in the air must not sweep them up early.
  window.setTimeout(() => {
    spawned.forEach((fleck) => fleck.remove());
    cardNodes(index).forEach((card) => card.classList.remove("is-puffing"));
  }, 900);
}

/** Counters roll downward when a side loses an agent. */
function updateCounters(room, animate = false) {
  const red = room.cards.filter((c, i) => c.owner === "red" && !isRevealed(room, i)).length;
  const blue = room.cards.filter((c, i) => c.owner === "blue" && !isRevealed(room, i)).length;

  setCounter(el.boardRedRemaining, red, animate);
  setCounter(el.boardBlueRemaining, blue, animate);

  syncLastAgent(room, "red", red, animate);
  syncLastAgent(room, "blue", blue, animate);
}

/**
 * One agent from winning.
 *
 * The glow is driven off current state rather than the transition, so a phone
 * that joins mid-round still shows the side that is one away. The sting is the
 * opposite — it marks the moment, so it is gated on `animate` (only true for a
 * reveal this device actually watched happen) and latched per side, or every
 * later snapshot would sound it again.
 */
function syncLastAgent(room, team, remaining, animate) {
  const chip = team === "red" ? el.boardRedChip : el.boardBlueChip;
  const critical = remaining === 1 && !room.gameResult;

  chip.classList.toggle("is-critical", critical);

  if (!critical) {
    lastAgentStung[team] = false;
    return;
  }

  if (animate && !lastAgentStung[team]) {
    lastAgentStung[team] = true;
    // Behind the reveal that caused it, so the two do not stack on one beat.
    window.setTimeout(() => sfx.playLastAgent(team), 420);
  }
}

function setCounter(node, value, animate) {
  const previous = counters.get(node);
  counters.set(node, value);

  if (previous === value) return;

  if (!animate || previous === undefined || reduceMotion || value > previous) {
    node.textContent = String(value);
    return;
  }

  const ghost = document.createElement("span");
  ghost.className = "counter-ghost";
  ghost.textContent = String(previous);

  node.textContent = "";
  node.append(document.createTextNode(String(value)), ghost);
  node.classList.remove("counter-tick");
  void node.offsetWidth;
  node.classList.add("counter-tick");

  sfx.playTick(value);

  window.setTimeout(() => {
    ghost.remove();
    node.classList.remove("counter-tick");
  }, 520);
}

/* ── Card menu ────────────────────────────────────────────── */

function openCardMenu(index, event) {
  event.preventDefault();
  event.stopPropagation();
  closeKickMenu();

  const room = view.room;
  if (!room?.gameStarted || room.gameResult || isRevealed(room, index)) return;

  sfx.playUi();

  const card = room.cards[index];
  view.menuIndex = index;
  $("selectedWord").textContent = card.word;
  $("selectedIdentity").textContent = identity[card.owner];
  el.cardActionMenu.dataset.owner = card.owner;
  el.cardActionMenu.showModal();
}

function closeCardMenu() {
  view.menuIndex = null;
  el.cardActionMenu.close();
}

function openKickMenu(team, event) {
  event.preventDefault();
  event.stopPropagation();

  const room = view.room;
  if (!room || !isHost(room) || !room.occupancy?.[team]) return;

  closeCardMenu();
  sfx.playUi();

  view.kickTeam = team;
  el.kickCluegiverButton.textContent = `Remove ${cap(team)}`;
  el.hostKickMenu.style.display = "grid";
  const bounds = event.currentTarget.getBoundingClientRect();
  const menu = el.hostKickMenu;
  const x = event.detail ? event.clientX : bounds.left;
  const y = event.detail ? event.clientY : bounds.bottom;
  menu.style.left = Math.max(8, Math.min(x, window.innerWidth - menu.offsetWidth - 8)) + "px";
  menu.style.top = Math.max(8, Math.min(y, window.innerHeight - menu.offsetHeight - 8)) + "px";
}

function closeKickMenu() {
  view.kickTeam = "";
  el.hostKickMenu.style.display = "none";
}

function syncKickControls(room) {
  const canKick = isHost(room);

  [["red", el.boardRedOccupancyCard], ["blue", el.boardBlueOccupancyCard]].forEach(([team, node]) => {
    const kickable = canKick && Boolean(room.occupancy?.[team]);
    node.classList.toggle("is-kickable", kickable);
    node.title = kickable ? `Remove the ${cap(team)} spymaster` : "";
  });

  if (!canKick || !room.occupancy?.[view.kickTeam]) closeKickMenu();
}

function handleGlobalPointer(event) {
  if (el.hostKickMenu.style.display === "grid") {
    const inside = el.hostKickMenu.contains(event.target);
    const onTrigger = event.target.closest?.(".occ-card");
    if (!inside && !onTrigger) closeKickMenu();
  }
}

/* ── Screen + chrome ──────────────────────────────────────── */

/**
 * Spy music on the public board.
 *
 * It plays only on the board's waiting screen, behind the join code, and
 * fades out when the round is dealt so the game itself is quiet. The home, join and team
 * screens are usually somebody's phone, and a phone that starts humming in a
 * pocket is a fault report, not a feature.
 *
 * The board's own sound button silences this too, but only for as long as the
 * board is muted: that mute is deliberately not remembered (see audio.js), and
 * writing it through to the site-wide music preference would quietly turn the
 * music off in every other game as well.
 *
 * Called from everywhere a screen or a room changes. Safe to call as often as
 * that happens — play() only acts when the level changes and stop() only acts if
 * something is playing.
 */
function syncLobbyMusic() {
  if (!music) return;

  const waiting = view.screen === "board" && !view.room?.gameStarted;

  if (waiting && !rawSfx.isMuted()) music.play("lobby");
  else music.stop();
}

function showScreen(name) {
  if (name !== "board" && view.screen === "board") clearBoardEffects();
  Object.entries(screens).forEach(([key, node]) => node.classList.toggle("active", key === name));

  $("redealDialog").close("");
  view.screen = name;
  if (name === "board") sfx.loadAssassin();
  updateControls(view.room);
  document.body.dataset.screen = name;

  closeCardMenu();
  closeKickMenu();

  if (name !== "spymaster") el.startTeamOverlay.classList.remove("is-open");
  if (name !== "board") el.qrOverlay.classList.remove("is-open");

  if (name === "spymaster") startHeartbeat();
  else stopHeartbeat();

  // Leaving the board is a stop; arriving on it may be a start. render() below
  // reaches the same place, but only once there is a room to render.
  syncLobbyMusic();

  if (view.room) render();
  scheduleLayout();
}

function setTab(tab) {
  sfx.playUi();
  view.tab = tab;
  closeCardMenu();
  syncTabs();
}

function syncTabs() {
  [
    ["key", el.keyTabButton, el.keyTabPanel],
    ["board", el.boardTabButton, el.boardTabPanel],
    ["list", el.listTabButton, el.listTabPanel]
  ].forEach(([name, button, panel]) => {
    const active = view.tab === name;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", active ? "true" : "false");
    panel.classList.toggle("active", active);
  });

}

function syncResult(room) {
  const has = Boolean(room.gameResult);
  el.resultBanner.classList.toggle("is-open", has);
  el.resultBanner.dataset.style = has ? room.gameResult.style || "" : "";

  if (has) el.resultBannerText.textContent = room.gameResult.message;
}

function openQrOverlay() {
  const room = view.room;
  if (!room) return;
  sfx.playUi();

  const src = qrUrlFor(room.code, 520);

  // Only reassign when the room actually changed, so reopening the overlay
  // shows the cached image instead of refetching and flashing empty.
  if (el.qrOverlayImage.dataset.code !== room.code) {
    el.qrOverlayImage.dataset.code = room.code;
    el.qrOverlayImage.src = src;
  }

  el.qrOverlayCode.textContent = room.code;
  el.qrOverlay.classList.add("is-open");
  el.closeQrButton.focus();
}

// Only chime on a transition. A screen joining a full lobby stays quiet.
function syncReadyChime(room) {
  const seated = bothSeated(room);

  if (prevBothSeated === false && seated) sfx.playReady();

  prevBothSeated = seated;
}

/** `silent` is for auto-dismissal, where a click tick and a focus jump would
 *  both be unexplained — nobody pressed anything. */
function closeQrOverlay({ silent = false } = {}) {
  if (!el.qrOverlay.classList.contains("is-open")) return;

  el.qrOverlay.classList.remove("is-open");

  if (!silent) {
    sfx.playUi();
    el.showQrButton.focus();
  }
}

function syncStartNotice(room) {
  const sig = `${room.code}:${room.boardVersion}:${room.startingTeam}`;
  const show = room.gameStarted && !room.gameResult && sessionStorage.getItem(START_NOTICE_KEY) !== sig;

  el.startTeamOverlay.dataset.team = room.startingTeam;
  el.startTeamText.textContent = `${cap(room.startingTeam)} starts`;
  el.startTeamOverlay.classList.toggle("is-open", show);
}

function dismissStartNotice() {
  const room = view.room;
  if (!room) return;

  sfx.playUi();
  sessionStorage.setItem(START_NOTICE_KEY, `${room.code}:${room.boardVersion}:${room.startingTeam}`);
  el.startTeamOverlay.classList.remove("is-open");
}

function setLinkState(metadata) {
  const offline = metadata.fromCache && !metadata.hasPendingWrites;
  const syncing = metadata.hasPendingWrites;
  const state = offline ? "offline" : syncing ? "syncing" : "live";

  if (el.linkState.dataset.state === state) return;

  el.linkState.dataset.state = state;
  el.linkStateText.textContent = offline ? "Offline" : syncing ? "Syncing" : "Live";
}

function scheduleLayout() {
  if (layoutQueued) return;
  layoutQueued = true;

  requestAnimationFrame(() => {
    layoutQueued = false;
    document.documentElement.style.setProperty("--vh", `${window.innerHeight * 0.01}px`);
  });
}

/* ── Board data ───────────────────────────────────────────── */

function buildRoom(code, deckIndex) {
  const expiresAtMs = Date.now() + ROOM_TTL_MS;

  return {
    code,
    hostId: clientId,
    boardHostId: clientId,
    // Two forms of the same deadline, on purpose:
    //   expiresAtMs — a plain number the client checks instantly, so a room
    //                 stops working the moment it turns 24 hours old.
    //   expiresAt   — a real Timestamp, which is the only type Firestore's TTL
    //                 policy will act on. This is what actually deletes the doc.
    expiresAtMs,
    expiresAt: Timestamp.fromMillis(expiresAtMs),
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
    ...buildBoard(1, [], deckIndex),
    revealed: {},
    occupancy: { red: "", blue: "" },
    heartbeat: { red: 0, blue: 0 },
    gameStarted: false,
    gameResult: null,
    lastEvent: null,
    kickEvent: null
  };
}

/* ── The word deck ──────────────────────────────────────────
 * Every computer deals from the same schedule. The 400 words are shuffled in
 * a fixed order per cycle and cut into 16 boards of 25, so no word comes back
 * within a cycle, and never sooner than nine boards; each cycle reshuffles. A shared
 * counter in Firestore (wordDeck/state) says which board is next across every
 * room and computer. If that document can't be written, the clock stands in
 * for it: each 25 minutes moves the schedule on one board, the same
 * everywhere. Each screen's own boards only ever move forward. */
const BOARDS_PER_CYCLE = Math.floor(WORD_BANK.length / CARD_COUNT);
const DECK_EPOCH = Date.UTC(2026, 0, 1);
const DECK_TICK_MS = 25 * 60 * 1000;

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle(list, seed) {
  const random = seeded(seed);
  const order = [...list];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

// The words split for good into two halves: one always fills the first eight
// boards of a cycle, the other the last eight, each reshuffled every cycle. A
// word therefore never comes back within nine boards, even across cycles.
const HALF_BOARDS = Math.floor(BOARDS_PER_CYCLE / 2);
const DECK_HALVES = (() => {
  const all = seededShuffle(WORD_BANK, 0x5eed);
  return [all.slice(0, HALF_BOARDS * CARD_COUNT), all.slice(HALF_BOARDS * CARD_COUNT)];
})();

function deckWords(index) {
  const cycle = Math.floor(index / BOARDS_PER_CYCLE);
  const position = index % BOARDS_PER_CYCLE;
  const half = position < HALF_BOARDS ? 0 : 1;
  const order = seededShuffle(DECK_HALVES[half], 0x9e3779b9 ^ Math.imul(cycle * 2 + half + 1, 2654435761));
  const slot = position - half * HALF_BOARDS;
  return order.slice(slot * CARD_COUNT, (slot + 1) * CARD_COUNT);
}

function clockDeckIndex() {
  return Math.max(0, Math.floor((Date.now() - DECK_EPOCH) / DECK_TICK_MS));
}

// The last board this browser dealt, so its own boards only move forward.
// Kept on the device, not in the room document, so room writes are unchanged.
const DECK_LAST_KEY = "codenames.deck.last";

async function claimDeckIndex() {
  const last = Number(localStorage.getItem(DECK_LAST_KEY));
  const after = Number.isInteger(last) && localStorage.getItem(DECK_LAST_KEY) !== null ? last + 1 : 0;
  const index = await claimSharedDeckIndex(after);
  try { localStorage.setItem(DECK_LAST_KEY, String(index)); } catch {}
  return index;
}

async function claimSharedDeckIndex(after) {
  try {
    return await runTransaction(db, async (tx) => {
      const ref = doc(db, "wordDeck", "state");
      const snap = await tx.get(ref);
      const stored = snap.exists() ? Number(snap.data().next) : NaN;
      const next = Math.max(Number.isInteger(stored) ? stored : clockDeckIndex(), after);
      tx.set(ref, { next: next + 1, updatedAtMs: Date.now() });
      return next;
    });
  } catch {
    return Math.max(clockDeckIndex(), after);
  }
}

function buildBoard(boardVersion, usedWords, deckIndex) {
  const startingTeam = Math.random() < 0.5 ? "red" : "blue";
  const other = startingTeam === "red" ? "blue" : "red";

  const owners = shuffle([
    ...Array(9).fill(startingTeam),
    ...Array(8).fill(other),
    ...Array(7).fill("neutral"),
    "assassin"
  ]);

  const words = deckWords(deckIndex);
  const history = Array.isArray(usedWords) ? usedWords : [];
  // Swapped-in words still avoid what this room has seen; the list restarts
  // when it would leave too few words to swap with.
  const base = history.length + CARD_COUNT > WORD_BANK.length - CARD_COUNT ? [] : history;

  return {
    cards: words.map((word, i) => ({ word, owner: owners[i] })),
    startingTeam,
    boardVersion,
    usedWords: [...new Set([...base, ...words])]
  };
}

function pickReplacement(room, index) {
  const active = new Set(room.cards.filter((_, i) => i !== index).map((c) => c.word));
  const history = Array.isArray(room.usedWords) ? room.usedWords : [];

  let pool = WORD_BANK.filter((w) => !history.includes(w) && !active.has(w));

  if (!pool.length) pool = WORD_BANK.filter((w) => !active.has(w));
  if (!pool.length) throw new Error("No words left to swap in.");

  const word = pool[Math.floor(Math.random() * pool.length)];
  return { word, usedWords: [...new Set([...history, word])] };
}

function evaluateResult(cards, revealed) {
  const isUp = (i) => Boolean(revealed[i]);

  if (cards.some((c, i) => c.owner === "assassin" && isUp(i))) {
    return { style: "assassin", winner: null, message: "Assassin found" };
  }

  const red = cards.filter((c, i) => c.owner === "red" && !isUp(i)).length;
  const blue = cards.filter((c, i) => c.owner === "blue" && !isUp(i)).length;

  if (red === 0) return { style: "red", winner: "red", message: "Red wins" };
  if (blue === 0) return { style: "blue", winner: "blue", message: "Blue wins" };

  return null;
}

function usedWordsOf(room) {
  const history = Array.isArray(room?.usedWords) ? room.usedWords : [];
  const active = Array.isArray(room?.cards) ? room.cards.map((c) => c.word) : [];
  return [...new Set([...history, ...active])];
}

/* ── Copy ─────────────────────────────────────────────────── */

function waitingMessage(room) {
  if (!room.occupancy?.red && !room.occupancy?.blue) return "Waiting for both spymasters";
  if (!room.occupancy?.red || !room.occupancy?.blue) {
    const missing = !room.occupancy?.red ? "Red" : "Blue";
    return `Waiting for the ${missing} spymaster`;
  }

  return "Both sides ready. Start the round from either phone.";
}

function spymasterStatus(room, team) {
  if (room.gameResult) return `${room.gameResult.message}. Deal a new board when you're ready.`;
  if (room.gameStarted) return "Keep the key private. Tap a word to reveal or swap it.";

  const other = team === "red" ? "blue" : "red";
  if (!room.occupancy?.[other]) return `Waiting for the ${cap(other)} spymaster to join.`;

  return "Both sides are in. Start when the room is ready.";
}

/* ── Utilities ────────────────────────────────────────────── */

function isRevealed(room, index) {
  return Boolean(room.revealed?.[index]);
}

/** Both sides seated. A round needs two spymasters to be playable at all. */
function bothSeated(room) {
  return Boolean(room?.occupancy?.red) && Boolean(room?.occupancy?.blue);
}

function claimedTeam(room) {
  if (room.occupancy?.red === clientId) return "red";
  if (room.occupancy?.blue === clientId) return "blue";
  return "";
}

function isHost(room) {
  return room.hostId === clientId;
}

function getRoomRef(code) {
  return doc(db, "rooms", code);
}

function isExpired(room) {
  return Number(room?.expiresAtMs) > 0 && Date.now() >= Number(room.expiresAtMs);
}

async function generateRoomCode() {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const code = Math.random().toString(36).slice(2, 6).toUpperCase();
    const reservation = await claimJoinCode(code);
    if (!reservation) continue;

    try {
      const snap = await getDoc(getRoomRef(code));
      if (!snap.exists()) return { code, token: reservation.token };

      if (isExpired(snap.data())) {
        await deleteDoc(getRoomRef(code)).catch(() => {});
        return { code, token: reservation.token };
      }
    } catch (error) {
      await releaseJoinCode(code, reservation.token).catch(() => {});
      throw error;
    }

    await releaseJoinCode(code, reservation.token).catch(() => {});
  }

  throw new Error("Could not find a free room code. Try again.");
}

async function claimJoinCode(code) {
  const response = await fetch(`/codenames/api/join-code?code=${encodeURIComponent(code)}`, {
    method: "POST"
  });
  if (response.status === 409) return null;
  if (!response.ok) throw new Error("Could not reserve a room code.");
  return response.json();
}

function releaseJoinCode(code, token) {
  return fetch(`/codenames/api/join-code?code=${encodeURIComponent(code)}&token=${encodeURIComponent(token)}`, {
    method: "DELETE"
  });
}

function confirmJoinCode(code, token) {
  return fetch(`/codenames/api/join-code/confirm?code=${encodeURIComponent(code)}&token=${encodeURIComponent(token)}`, {
    method: "POST"
  });
}

function qrUrlFor(code, size = 200) {
  // Generate the PNG on our server so the code stays out of third-party services.
  return `/codenames/api/join-qr?code=${encodeURIComponent(code)}&size=${Math.round(size)}`;
}

function getClientId() {
  const key = "codenames-client-id";
  let id = sessionStorage.getItem(key);

  if (!id) {
    id = `client-${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(key, id);
  }

  return id;
}

function requireDb(target) {
  if (db) return true;
  target.textContent = "Firebase config is missing in firebase-config.js.";
  return false;
}

function shuffle(array) {
  for (let i = array.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }

  return array;
}

function cap(value) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : "";
}

function friendlyError(error, fallback) {
  if (error?.code === "permission-denied") return "The database rejected that write. Check your Firestore rules.";
  if (error?.code === "unavailable") return "Network unreachable. It will retry automatically.";
  return error?.message?.trim() || fallback;
}

scheduleLayout();
