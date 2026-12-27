/**
 * Wavelength -- a two-team game of social calibration.
 *
 * The TV only sees what the room should see. The target travels in a private
 * payload to the active clue-giver's team phone and is erased as soon as that
 * phone enters the handoff/guess phase.
 */
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const QRCode = require('qrcode');

const { app, io } = require('../../lib/host');
const joinCodes = require('../../lib/join');
const BASE = '/wavelength';

const nsp = io.of(BASE);
const rooms = new Map();
const POSITIONS = 61;
const MIDPOINT = 30;
const MIN_ROUNDS = 3;
const MAX_ROUNDS = 10;
// One phone per team, passed between the clue giver and the guessers.
const PHONE_ROLES = ['phone'];
const CODE_WORDS = [
  'WAVE', 'TONE', 'PULSE', 'ECHO', 'VIBE', 'SYNC', 'BAND', 'BEAM', 'HERTZ', 'LENS',
  'DIAL', 'NODE', 'SIGN', 'RING', 'GLOW', 'PHASE', 'METER', 'CHORD', 'AMPX', 'FREQ',
];

const PROMPTS = [
  ['Overrated', 'Underrated'], ['Quiet', 'Loud'],
  ['Ordinary', 'Bizarre'], ['Cheap', 'Expensive'],
  ['Useless superpower', 'Great superpower'], ['Party killer', 'Life of the party'],
  ['No big deal', 'Total disaster'], ['Harmless', 'Terrifying'],
  ['Forgettable', 'Iconic'], ['Terrible road trip snack', 'Perfect road trip snack'],
  ['Barely a sport', 'Definitely a sport'], ['Bad advice', 'Great advice'],
  ['Awkward', 'Romantic'], ['Nightmare job', 'Dream job'],
  ['Awful pet', 'Perfect pet'], ['Skip the movie', 'Watch it on repeat'],
  ['Easy to fake', 'Impossible to fake'], ['Hero name', 'Villain name'],
  ['Perfectly calm', 'Pure chaos'], ['Terrible first date', 'Perfect first date'],
  ['Totally safe', 'Huge risk'], ['Cursed food combo', 'Genius food combo'],
  ['Souvenir you toss', 'Souvenir you keep'], ['Feels futuristic', 'Instant nostalgia'],
  ['Terrible band name', 'Great band name'], ['Not worth a minute', 'Worth a two-hour wait'],
  ['Mild opinion', 'Hot take'], ['Easy for a beginner', 'Takes years to master'],
  ['Tastes better cold', 'Tastes better hot'], ['Better alone', 'Better with friends'],
  ['Nightmare roommate', 'Ideal roommate'], ['Would lend to anyone', 'Would never lend out'],
  ['A light snack', 'A full meal'], ['Ruins a playlist', 'Saves a playlist'],
  ['Would never live there', 'Would move tomorrow'], ['Weak excuse', 'Totally believable'],
  ['Fine in an elevator', 'Weird in an elevator'], ['Sleep through it', 'Wakes the house'],
  ['Terrible pizza topping', 'Perfect pizza topping'], ['Throw it away', 'Repair it forever'],
  ['Ruins a wedding', 'Makes a wedding'], ['Villain behavior', 'Hero behavior'],
  ['Never pack it', 'Travel essential'], ['Text is fine', 'Needs a phone call'],
  ['Worst thing to step on', 'Best thing to step on'], ['Slowest way to travel', 'Fastest way to travel'],
  ['Fun once', 'Fun every time'], ['Easy to keep secret', 'Impossible to hide'],
  ['Tacky', 'Elegant'], ['Horrible alarm sound', 'Perfect alarm sound'],
  ['Ruins a picnic', 'Makes a picnic'], ['A fair trade', 'A total rip-off'],
  ['Easy to draw', 'Hard to draw'], ['Smells awful', 'Smells amazing'],
  ['Better in real life', 'Better in photos'], ['Boring museum', 'Amazing museum'],
  ['No training needed', 'Needs a license'], ['Would skip the sequel', 'Needs a sequel'],
  ['Terrible school mascot', 'Perfect school mascot'], ['Feels like a chore', 'Feels like a reward'],
  ['Terrible hiding spot', 'Perfect hiding spot'], ['Only fun to watch', 'Only fun to play'],
  ['Worst place to nap', 'Best place to nap'], ['Regret buying it', 'Worth every penny'],
];

function randomId(bytes = 16) { return crypto.randomBytes(bytes).toString('hex'); }
function randomItem(items) { return items[Math.floor(Math.random() * items.length)]; }
function isCode(value) { return /^[A-Z]{4,8}$/.test(String(value || '')); }
function normalCode(value) { return String(value || '').trim().toUpperCase(); }

function freeCode() {
  const available = CODE_WORDS.filter((code) => !rooms.has(code) && joinCodes.isFree(code));
  if (available.length) return randomItem(available);
  for (let tries = 0; tries < 100; tries++) {
    const code = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 6);
    if (!rooms.has(code) && joinCodes.isFree(code)) return code;
  }
  throw new Error('Could not create a free room code.');
}

function newRoom() {
  const code = freeCode();
  const room = {
    code,
    phase: 'lobby',
    hostId: null,
    get players() { return this.teams.flatMap(team => PHONE_ROLES.map(role => team[role])).filter(Boolean); },
    teams: [
      { phone: null },
      { phone: null },
    ],
    tvSockets: new Set(),
    roundCount: 6,
    turn: 0,
    activeTeam: Math.random() < 0.5 ? 0 : 1,
    prompt: null,
    targetIndex: null,
    markerIndex: MIDPOINT,
    scores: [0, 0],
    lastScore: null,
    usedPrompts: new Set(),
    tiebreaker: false,
    tiebreakTurnsRemaining: 0,
    lastTouched: Date.now(),
  };
  rooms.set(code, room);
  joinCodes.claim(code, 'wavelength', `${BASE}/play`);
  return room;
}

function activeSession(room, socketId) {
  for (let team = 0; team < room.teams.length; team += 1) {
    for (const role of PHONE_ROLES) {
      const session = room.teams[team][role];
      if (session?.socketId === socketId) return session;
    }
  }
  return null;
}

function publicState(room) {
  const targetVisible = room.phase === 'reveal' || room.phase === 'game_over';
  return {
    code: room.code,
    phase: room.phase,
    teams: room.teams.map((team, index) => ({
      id: index,
      connected: !!team.phone?.socketId,
    })),
    roundCount: room.roundCount,
    turn: room.turn,
    roundsRemaining: room.tiebreaker ? null : Math.max(0, room.roundCount - room.turn),
    activeTeam: room.activeTeam,
    prompt: room.prompt ? { low: room.prompt[0], high: room.prompt[1] } : null,
    markerIndex: room.markerIndex,
    positions: POSITIONS,
    scores: room.scores,
    reveal: targetVisible && room.targetIndex !== null ? {
      targetIndex: room.targetIndex,
      points: room.lastScore?.points || 0,
      band: room.lastScore?.band || 'miss',
      team: room.lastScore?.team,
    } : null,
    tiebreaker: room.tiebreaker,
    tiebreakTurnsRemaining: room.tiebreakTurnsRemaining,
    winner: room.phase === 'game_over' && room.scores[0] !== room.scores[1]
      ? (room.scores[0] > room.scores[1] ? 0 : 1) : null,
  };
}

function privateState(room, session) {
  const { team, role } = session;
  const isActive = team === room.activeTeam;
  return {
    team,
    role,
    roleLabel: 'TEAM PHONE',
    isActive,
    canHost: session.id === room.hostId,
    // The target goes to the team's phone only while the clue giver holds
    // it; once they've given the clue the phone is passed on without it.
    canShowTarget: room.phase === 'clue' && isActive,
    targetIndex: room.phase === 'clue' && isActive ? room.targetIndex : null,
    canMove: room.phase === 'guess' && isActive,
    canLock: room.phase === 'guess' && isActive,
    canSkip: room.phase === 'clue' && isActive,
  };
}

const roomControls = require('../../lib/room-controls');

function removePlayer(room, player) {
  room.teams[player.team][player.role] = null;
  broadcast(room);
}

function broadcastBoard(room) {
  room.lastTouched = Date.now();
  nsp.to(`room:${room.code}`).emit('state', publicState(room));
}

function broadcast(room) {
  if (!room.players.some(p => p.id === room.hostId && p.socketId)) {
    room.hostId = room.players.find(p => p.socketId)?.id || null;
  }
  roomControls.publish(nsp, room, 'The seat will open for a replacement phone.');
  broadcastBoard(room);
  room.teams.forEach((team) => {
    PHONE_ROLES.forEach((role) => {
      const session = team[role];
      if (session?.socketId) nsp.to(session.socketId).emit('private_state', privateState(room, session));
    });
  });
}

function drawPrompt(room) {
  if (room.usedPrompts.size >= PROMPTS.length) room.usedPrompts.clear();
  const choices = PROMPTS.map((prompt, id) => ({ prompt, id })).filter(({ id }) => !room.usedPrompts.has(id));
  const picked = randomItem(choices);
  room.usedPrompts.add(picked.id);
  room.prompt = picked.prompt;
  // The physical board wraps across its two bottom corners: a target at the
  // far left continues at the far right, and vice versa.
  room.targetIndex = Math.floor(Math.random() * POSITIONS);
  room.markerIndex = MIDPOINT;
  room.lastScore = null;
}

function beginTurn(room) {
  drawPrompt(room);
  room.phase = 'clue';
}

// The drag control sends an absolute notch. Keep nudges for older phones.
function markerPosition(current, payload) {
  if (!payload) return null;
  const { index, delta } = payload;
  if (index !== undefined) {
    return Number.isInteger(index) && index >= 0 && index < POSITIONS ? index : null;
  }
  if (delta !== -1 && delta !== 1) return null;
  return Math.max(0, Math.min(POSITIONS - 1, current + delta));
}

function pointsFor(marker, target) {
  const direct = Math.abs(marker - target);
  const distance = Math.min(direct, (POSITIONS - 1) - direct);
  if (distance <= 1) return { points: 4, band: 'center' };
  if (distance <= 4) return { points: 3, band: 'inner' };
  if (distance <= 7) return { points: 2, band: 'outer' };
  return { points: 0, band: 'miss' };
}

function startGame(room) {
  room.scores = [0, 0];
  room.turn = 0;
  room.tiebreaker = false;
  room.tiebreakTurnsRemaining = 0;
  room.usedPrompts.clear();
  room.activeTeam = Math.random() < 0.5 ? 0 : 1;
  beginTurn(room);
}

function resetRoom(room) {
  room.phase = 'lobby';
  room.turn = 0;
  room.activeTeam = Math.random() < 0.5 ? 0 : 1;
  room.prompt = null;
  room.targetIndex = null;
  room.markerIndex = MIDPOINT;
  room.scores = [0, 0];
  room.lastScore = null;
  room.usedPrompts.clear();
  room.tiebreaker = false;
  room.tiebreakTurnsRemaining = 0;
}

function advance(room) {
  if (room.phase !== 'reveal') return false;
  if (!room.tiebreaker && room.turn < room.roundCount) {
    room.activeTeam = room.activeTeam === 0 ? 1 : 0;
    beginTurn(room);
    return true;
  }
  if (!room.tiebreaker && room.scores[0] === room.scores[1]) {
    room.tiebreaker = true;
    room.tiebreakTurnsRemaining = 2;
    room.activeTeam = room.activeTeam === 0 ? 1 : 0;
    beginTurn(room);
    return true;
  }
  if (!room.tiebreaker) {
    room.phase = 'game_over';
    return true;
  }

  room.tiebreakTurnsRemaining -= 1;
  if (room.tiebreakTurnsRemaining > 0) {
    room.activeTeam = room.activeTeam === 0 ? 1 : 0;
    beginTurn(room);
    return true;
  }
  if (room.scores[0] !== room.scores[1]) {
    room.phase = 'game_over';
    return true;
  }
  room.tiebreakTurnsRemaining = 2;
  room.activeTeam = room.activeTeam === 0 ? 1 : 0;
  beginTurn(room);
  return true;
}

const page = (file) => (req, res) => res.sendFile(path.join(__dirname, 'public', file));
app.use(BASE, express.static(path.join(__dirname, 'public')));
app.get(BASE, (req, res, next) => {
  const code = normalCode(req.query.room);
  if (isCode(code)) return res.redirect(302, `${BASE}/play?room=${encodeURIComponent(code)}`);
  return next();
});
app.get(BASE, page('start.html'));
app.get(`${BASE}/tv`, page('tv.html'));
app.get(`${BASE}/play`, page('play.html'));
app.get(`${BASE}/api/join-info`, async (req, res) => {
  const code = normalCode(req.query.code);
  const url = joinCodes.joinUrl(req, code);
  const room = rooms.get(code);
  const teams = room ? room.teams.map((team) => ({
    phone: { occupied: !!team.phone, connected: !!team.phone?.socketId },
  })) : [];
  try {
    const qr = await QRCode.toDataURL(url, { margin: 1, width: 420, color: { dark: '#06111E', light: '#FFFFFF' } });
    res.json({ url, qr, teams });
  } catch { res.json({ url, qr: null, teams }); }
});

// The host's Undo puts back the dial, scores and turn from before the last
// move. Nudging the marker isn't a move; the seats are left alone.
const undoable = {
  players: false,
  keep: ['teams', 'lastTouched'],
  moves: ['clue_given', 'skip_prompt', 'lock_guess', 'advance'],
  resets: ['start_game', 'reset_room', 'return_to_lobby'],
  active: (room) => room.phase !== 'lobby',
};

nsp.on('connection', (socket) => {
  let roomCode = null;
  function room() { return roomCode ? rooms.get(roomCode) || null : null; }
  roomControls.bind(socket, room, broadcast, removePlayer, undoable);

  function attach(target) {
    if (roomCode && roomCode !== target.code) socket.leave(`room:${roomCode}`);
    roomCode = target.code;
    socket.join(`room:${target.code}`);
  }
  function phone(target, ack) {
    const session = activeSession(target, socket.id);
    if (!session) { ack?.({ error: 'Join a team first.' }); return null; }
    return session;
  }

  socket.on('create_room', (payload = {}, ack) => {
    const target = newRoom();
    target.tvSockets.add(socket.id);
    attach(target);
    broadcast(target);
    ack?.({ code: target.code });
  });

  socket.on('watch_room', (payload = {}, ack) => {
    const target = rooms.get(normalCode(payload.code));
    if (!target) return ack?.({ error: 'That Wavelength room has ended.' });
    target.tvSockets.add(socket.id);
    attach(target);
    broadcast(target);
    ack?.({ ok: true });
  });

  socket.on('join_team', (payload = {}, ack) => {
    const target = rooms.get(normalCode(payload.code));
    const team = Number(payload.team);
    const role = 'phone';
    if (!target) return ack?.({ error: 'That room has ended.' });
    if (!Number.isInteger(team) || team < 0 || team > 1) return ack?.({ error: 'Choose Team 1 or Team 2.' });
    const existing = target.teams[team][role];
    const token = String(payload.token || '');
    if (token && token !== existing?.token) return ack?.({ error: 'This seat was released. Choose an available seat.', released: true });
    if (existing && existing.token !== token && existing.socketId) return ack?.({ error: `Team ${team + 1} already has its phone.` });
    if (existing && existing.token !== token && !existing.socketId) return ack?.({ error: `Team ${team + 1}'s phone is reserved. Rejoin from that phone.` });
    if (activeSession(target, socket.id) && activeSession(target, socket.id) !== existing) return ack?.({ error: 'Already seated.' });
    const session = existing || {
      id: randomId(), token: randomId(), team, role,
      name: `Team ${team + 1}`,
    };
    if (session.socketId && session.socketId !== socket.id) {
      const displaced = nsp.sockets.get(session.socketId);
      if (displaced) {
        displaced.data.roster = null;
        displaced.emit('host_roster', null);
        displaced.leave('room:' + target.code);
      }
    }
    session.socketId = socket.id;
    target.teams[team][role] = session;
    attach(target);
    broadcast(target);
    ack?.({ ok: true, team, role, token: session.token });
  });

  socket.on('set_rounds', (payload = {}, ack) => {
    const target = room(); const session = target && phone(target, ack);
    if (!session) return;
    if (target.phase !== 'lobby' || session.id !== target.hostId) return ack?.({ error: 'Only the host can set up the game.' });
    const rounds = Number(payload.rounds);
    if (!Number.isInteger(rounds) || rounds < MIN_ROUNDS || rounds > MAX_ROUNDS) return ack?.({ error: 'Choose 3 to 10 rounds.' });
    target.roundCount = rounds;
    broadcast(target); ack?.({ ok: true });
  });

  socket.on('start_game', (payload = {}, ack) => {
    const target = room(); const session = target && phone(target, ack);
    if (!session) return;
    if (target.phase !== 'lobby' || session.id !== target.hostId) return ack?.({ error: 'Only the host can set up the game.' });
    const ready = target.teams.every((team) => PHONE_ROLES.every((role) => !!team[role]?.socketId));
    if (!ready) return ack?.({ error: 'Each team needs its phone to join.' });
    startGame(target); broadcast(target); ack?.({ ok: true });
  });

  socket.on('clue_given', (payload = {}, ack) => {
    const target = room(); const session = target && phone(target, ack);
    if (!session || target.phase !== 'clue' || session.team !== target.activeTeam) return ack?.({ error: 'Only the team giving the clue can finish it.' });
    target.phase = 'guess'; broadcast(target); ack?.({ ok: true });
  });

  socket.on('skip_prompt', (payload = {}, ack) => {
    const target = room(); const session = target && phone(target, ack);
    if (!session || target.phase !== 'clue' || session.team !== target.activeTeam) {
      return ack?.({ error: 'Only the team giving the clue can skip this prompt.' });
    }
    drawPrompt(target);
    broadcast(target);
    ack?.({ ok: true });
  });

  socket.on('move_marker', (payload = {}, ack) => {
    const target = room(); const session = target && phone(target, ack);
    if (!session || target.phase !== 'guess' || session.team !== target.activeTeam) return ack?.({ error: 'Only the guessing team can move the marker.' });
    const index = markerPosition(target.markerIndex, payload);
    if (index === null) return ack?.({ error: 'Choose a position on the dial.' });
    target.markerIndex = index;
    // Tuning never changes the roster or the private clues.
    broadcastBoard(target);
    ack?.({ ok: true, markerIndex: target.markerIndex });
  });

  socket.on('lock_guess', (payload = {}, ack) => {
    const target = room(); const session = target && phone(target, ack);
    if (!session || target.phase !== 'guess' || session.team !== target.activeTeam) return ack?.({ error: 'Only the guessing team can lock the marker.' });
    const result = pointsFor(target.markerIndex, target.targetIndex);
    target.scores[target.activeTeam] += result.points;
    target.lastScore = { ...result, team: target.activeTeam };
    target.turn += 1;
    target.phase = 'reveal';
    broadcast(target); ack?.({ ok: true });
  });

  socket.on('advance', (payload = {}, ack) => {
    const target = room(); const session = target && phone(target, ack);
    if (!session) return;
    if (!advance(target)) return ack?.({ error: 'Nothing is ready to advance.' });
    broadcast(target); ack?.({ ok: true });
  });

  function returnToLobby(payload = {}, ack) {
    const target = room();
    if (!target) return ack?.({ error: 'That Wavelength room has ended.' });
    if (!target.tvSockets.has(socket.id) && activeSession(target, socket.id)?.id !== target.hostId) return ack?.({ error: 'Only the host can reset.' });
    resetRoom(target); broadcast(target); ack?.({ ok: true });
  }

  socket.on('reset_room', returnToLobby);
  socket.on('return_to_lobby', returnToLobby);

  socket.on('disconnect', () => {
    const target = room();
    if (!target) return;
    target.tvSockets.delete(socket.id);
    target.teams.forEach((team) => PHONE_ROLES.forEach((role) => {
      if (team[role]?.socketId === socket.id) team[role].socketId = null;
    }));
    broadcast(target);
  });
});

setInterval(() => {
  const cutoff = Date.now() - 1000 * 60 * 90;
  for (const room of rooms.values()) {
    const hasPhone = room.teams.some((team) => PHONE_ROLES.some((role) => team[role]?.socketId));
    if (room.lastTouched < cutoff && !hasPhone && !room.tvSockets.size) {
      rooms.delete(room.code); joinCodes.release(room.code);
    }
  }
}, 1000 * 60 * 15).unref();

module.exports = {
  onListen() { console.log(`  \u00b7 Wavelength   ${BASE}`); },
  _test: { markerPosition, advance, PROMPTS, drawPrompt, activeSession, newRoom, pointsFor, privateState, publicState, resetRoom },
};
