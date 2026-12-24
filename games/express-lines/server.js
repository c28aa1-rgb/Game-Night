'use strict';

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const QRCode = require('qrcode');

const { app, io } = require('../../lib/host');
const joinCodes = require('../../lib/join');
const roomControls = require('../../lib/room-controls');
const Engine = require('./engine');

const BASE = require('../registry').find((game) => game.id === 'express-lines')?.basePath || '/express-lines';
const PORT = Number(process.env.PORT) || 3000;
const SEATS = ['scarlet', 'cobalt', 'clover', 'marigold', 'violet'];
const CODE_WORDS = ['TRAIN', 'TRACK', 'TRANSIT', 'FERRY', 'METRO', 'PLATFORM', 'LOCAL', 'EXPRESS', 'TOKEN', 'SWITCH', 'TUNNEL', 'BRIDGE', 'SIGNAL', 'DEPOT', 'LINE'];

const rooms = new Map();
const nsp = io.of(BASE);

app.use(BASE, express.static(path.join(__dirname, 'public')));

function freeCode() {
  const available = CODE_WORDS.filter((code) => code.length <= 8 && !rooms.has(code) && joinCodes.isFree(code));
  if (available.length) return available[Math.floor(Math.random() * available.length)];
  let code;
  do {
    code = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');
  } while (rooms.has(code) || !joinCodes.isFree(code));
  return code;
}

function createRoom() {
  const code = freeCode();
  const room = {
    code, players: [], hostId: null, game: null, tvSockets: new Set(),
    preview: null, createdAt: Date.now(), touchedAt: Date.now(),
  };
  rooms.set(code, room);
  joinCodes.claim(code, 'express-lines', `${BASE}/play`);
  return room;
}

function dropRoom(code) {
  rooms.delete(code);
  joinCodes.release(code);
}

const findPlayer = (room, id) => room.players.find((player) => player.id === id) || null;
const findBySocket = (room, socketId) => room.players.find((player) => player.socketId === socketId) || null;

function reassignHost(room) {
  if (findPlayer(room, room.hostId)?.connected) return;
  room.hostId = room.players.find((player) => player.connected)?.id || room.players[0]?.id || null;
}

function publicState(room) {
  const game = room.game ? Engine.publicView(room.game) : null;
  return {
    code: room.code,
    phase: room.game ? room.game.phase : 'lobby',
    minPlayers: Engine.MIN_PLAYERS,
    maxPlayers: Engine.MAX_PLAYERS,
    hostId: room.hostId,
    players: room.players.map((player) => ({
      id: player.id, name: player.name, seat: player.seat, connected: player.connected, isHost: player.id === room.hostId,
    })),
    game,
    preview: room.preview,
    // The board in play, or the one the host has picked for the next game.
    map: room.game?.map || room.map || 'nyc',
  };
}

function broadcast(room) {
  roomControls.publish(nsp, room, room.game ? 'Removing a player ends this game and returns everyone to the lobby.' : '');
  room.touchedAt = Date.now();
  nsp.to(`room:${room.code}`).emit('state', publicState(room));
  for (const player of room.players) {
    if (!player.connected || !player.socketId) continue;
    nsp.to(player.socketId).emit('private_state', {
      playerId: player.id,
      isHost: player.id === room.hostId,
      game: room.game ? Engine.privateView(room.game, player.id) : null,
    });
  }
}

function toLobby(room) {
  room.game = null;
  room.preview = null;
  reassignHost(room);
  broadcast(room);
}

function removePlayer(room, player) {
  room.players.splice(room.players.indexOf(player), 1);
  if (room.game) room.game = null;
  room.preview = null;
  reassignHost(room);
  broadcast(room);
}

const page = (file) => (req, res) => res.sendFile(path.join(__dirname, 'public', file));

app.get(BASE, (req, res, next) => {
  const code = String(req.query.room || '').toUpperCase();
  if (!/^[A-Z]{2,8}$/.test(code)) return next();
  return res.redirect(302, `${BASE}/play?room=${encodeURIComponent(code)}`);
});
app.get(BASE, page('start.html'));
app.get(`${BASE}/play`, page('play.html'));
app.get(`${BASE}/tv`, page('tv.html'));

app.get(`${BASE}/api/join-info`, async (req, res) => {
  const code = String(req.query.code || '').toUpperCase();
  const url = joinCodes.joinUrl(req, code);
  try {
    const qr = await QRCode.toDataURL(url, { margin: 1, width: 420, color: { dark: '#2C241B', light: '#F6EBCF' } });
    res.json({ url, qr });
  } catch {
    res.json({ url, qr: null });
  }
});

// The host's Undo puts back the board as it was before the last move.
const undoable = {
  only: ['game'],
  moves: ['keep_tickets', 'draw_market', 'draw_deck', 'draw_tickets', 'claim_route', 'pass_turn', 'skip_turn'],
  resets: ['start_game', 'end_game', 'new_room'],
  active: (room) => !!room.game,
};

nsp.on('connection', (socket) => {
  let roomCode = null;
  const currentRoom = () => (roomCode ? rooms.get(roomCode) || null : null);
  const ownsSeat = roomControls.bind(socket, currentRoom, broadcast, removePlayer, undoable);

  function attach(room) {
    if (roomCode && roomCode !== room.code) socket.leave(`room:${roomCode}`);
    roomCode = room.code;
    socket.join(`room:${room.code}`);
  }

  function isHost(room) {
    const player = findBySocket(room, socket.id);
    if (player?.id === room.hostId) return true;
    return room.tvSockets.has(socket.id) && !findPlayer(room, room.hostId)?.connected;
  }

  // Every game action goes through here: find the seat, run the rule, publish.
  function act(name, run) {
    socket.on(name, (payload = {}, ack) => {
      const room = currentRoom();
      const player = room && findBySocket(room, socket.id);
      if (!room || !player) return ack?.({ error: 'You are not in this game.' });
      if (!room.game) return ack?.({ error: 'The game has not started.' });
      try {
        const out = run(room, player, payload);
        if (room.preview?.player === player.id) room.preview = null;
        ack?.({ ok: true, ...(out?.card ? { card: out.card } : {}) });
        broadcast(room);
      } catch (error) {
        if (!error.rule) console.error(error);
        ack?.({ error: error.rule ? error.message : 'That move did not go through.' });
      }
    });
  }

  socket.on('register_tv', (payload = {}, ack) => {
    const requested = String(payload.code || '').toUpperCase();
    const room = (requested && rooms.get(requested)) || createRoom();
    attach(room);
    room.tvSockets.add(socket.id);
    ack?.({ ok: true, code: room.code });
    broadcast(room);
  });

  socket.on('new_room', (payload, ack) => {
    const old = currentRoom();
    if (!old) return ack?.({ error: 'That room is gone.' });
    if (!old.tvSockets.has(socket.id) && !isHost(old)) return ack?.({ error: 'Only the host can close the room.' });
    const room = createRoom();
    old.tvSockets.delete(socket.id);
    attach(room);
    room.tvSockets.add(socket.id);
    nsp.to(`room:${old.code}`).emit('room_closed', { code: room.code });
    dropRoom(old.code);
    ack?.({ ok: true, code: room.code });
    broadcast(room);
  });

  socket.on('join_game', (payload = {}, ack) => {
    const name = String(payload.name || '').trim().slice(0, 16);
    const code = String(payload.code || '').trim().toUpperCase();
    if (!name) return ack?.({ error: 'Enter your name.' });
    const room = rooms.get(code);
    if (!room) return ack?.({ error: `No Ticket to Ride game found with code ${code || '—'}.` });
    const returning = room.players.find((player) => player.name.toLowerCase() === name.toLowerCase());
    if (returning) {
      if (returning.connected) return ack?.({ error: `${returning.name} is already here.` });
      if (!ownsSeat(returning)) return ack?.({ error: 'Rejoin from the original phone.' });
      returning.connected = true;
      returning.socketId = socket.id;
      attach(room);
      reassignHost(room);
      ack?.({ ok: true, code: room.code, playerId: returning.id });
      return broadcast(room);
    }
    if (room.game) return ack?.({ error: 'This game is already underway.' });
    if (room.players.length >= Engine.MAX_PLAYERS) return ack?.({ error: `The table is full (${Engine.MAX_PLAYERS} players).` });
    const seat = SEATS.find((id) => !room.players.some((player) => player.seat === id));
    const player = { id: crypto.randomUUID(), socketId: socket.id, name, seat, connected: true };
    ownsSeat(player);
    room.players.push(player);
    reassignHost(room);
    attach(room);
    ack?.({ ok: true, code: room.code, playerId: player.id });
    broadcast(room);
  });

  socket.on('rejoin', (payload = {}, ack) => {
    const room = rooms.get(String(payload.code || '').toUpperCase());
    const player = room ? findPlayer(room, payload.playerId) : null;
    if (!room || !player) return ack?.({ error: 'That seat no longer exists.' });
    const displaced = player.socketId;
    if (!ownsSeat(player)) return ack?.({ error: 'Rejoin from the original phone.' });
    player.connected = true;
    player.socketId = socket.id;
    attach(room);
    reassignHost(room);
    if (displaced && displaced !== socket.id) nsp.to(displaced).emit('seat_taken', { name: player.name });
    ack?.({ ok: true, code: room.code, playerId: player.id });
    broadcast(room);
  });

  socket.on('pick_seat', (payload = {}, ack) => {
    const room = currentRoom();
    const player = room && findBySocket(room, socket.id);
    if (!room || !player) return ack?.({ error: 'You are not in this game.' });
    if (room.game) return ack?.({ error: 'Colours lock when the game starts.' });
    if (!SEATS.includes(payload.seat)) return ack?.({ error: 'Pick one of the five colours.' });
    if (room.players.some((other) => other !== player && other.seat === payload.seat)) return ack?.({ error: 'Someone already has that colour.' });
    player.seat = payload.seat;
    ack?.({ ok: true });
    broadcast(room);
  });

  // The host picks the board in the lobby.
  socket.on('set_map', (payload = {}, ack) => {
    const room = currentRoom();
    if (!room) return ack?.({ error: 'That room is gone.' });
    if (!isHost(room)) return ack?.({ error: 'Only the host can choose the map.' });
    if (room.game) return ack?.({ error: 'The map is set once the game starts.' });
    if (!Engine.MAPS[payload.map]) return ack?.({ error: 'Pick one of the three maps.' });
    room.map = payload.map;
    ack?.({ ok: true });
    broadcast(room);
  });

  socket.on('start_game', (payload, ack) => {
    const room = currentRoom();
    if (!room) return ack?.({ error: 'That room is gone.' });
    if (!isHost(room)) return ack?.({ error: 'Only the host can start.' });
    if (room.game) return ack?.({ error: 'The game has already started.' });
    try {
      // Seat order follows the colour order, so the turn order reads around the table.
      room.players.sort((a, b) => SEATS.indexOf(a.seat) - SEATS.indexOf(b.seat));
      room.game = Engine.createGame(room.players.map((player) => player.id), crypto.randomInt(1, 2 ** 31), room.map || 'nyc');
    } catch (error) {
      return ack?.({ error: error.message });
    }
    ack?.({ ok: true });
    broadcast(room);
  });

  act('keep_tickets', (room, player, payload) => Engine.keepTickets(room.game, player.id, Array.isArray(payload.keep) ? payload.keep : []));
  act('draw_market', (room, player, payload) => Engine.drawMarket(room.game, player.id, Number(payload.slot)));
  act('draw_deck', (room, player) => Engine.drawDeck(room.game, player.id));
  act('draw_tickets', (room, player) => Engine.drawTickets(room.game, player.id));
  act('claim_route', (room, player, payload) => Engine.claimRoute(room.game, player.id, String(payload.route), String(payload.colour)));
  act('pass_turn', (room, player) => Engine.passTurn(room.game, player.id));

  // A player looking at a route on their phone. The TV circles it.
  socket.on('preview_route', (payload = {}) => {
    const room = currentRoom();
    const player = room && findBySocket(room, socket.id);
    if (!room?.game || !player) return;
    const route = payload.route && Engine.ROUTES[payload.route] ? payload.route : null;
    const myTurn = room.game.players[room.game.turn]?.id === player.id;
    const next = route && myTurn ? { player: player.id, route } : null;
    if (JSON.stringify(next) === JSON.stringify(room.preview)) return;
    room.preview = next;
    broadcast(room);
  });

  // When the player whose turn it is has left, the host can move the game on.
  socket.on('skip_turn', (payload, ack) => {
    const room = currentRoom();
    if (!room?.game) return ack?.({ error: 'Nothing to skip.' });
    if (!isHost(room)) return ack?.({ error: 'Only the host can skip a turn.' });
    const g = room.game;
    if (g.phase === 'setup') {
      const gone = g.players.filter((seat) => seat.offer.length && !findPlayer(room, seat.id)?.connected);
      if (!gone.length) return ack?.({ error: 'Everyone still choosing is connected.' });
      for (const seat of gone) Engine.keepTickets(g, seat.id, seat.offer.slice(0, seat.minKeep));
      ack?.({ ok: true });
      return broadcast(room);
    }
    if (findPlayer(room, g.players[g.turn]?.id)?.connected) return ack?.({ error: 'Only a disconnected player’s turn can be skipped.' });
    try { Engine.skipTurn(g); } catch (error) { return ack?.({ error: error.message }); }
    ack?.({ ok: true });
    broadcast(room);
  });

  socket.on('end_game', (payload, ack) => {
    const room = currentRoom();
    if (!room) return ack?.({ error: 'That room is gone.' });
    if (!isHost(room) && !room.tvSockets.has(socket.id)) return ack?.({ error: 'Only the host can do that.' });
    toLobby(room);
    ack?.({ ok: true });
  });

  socket.on('disconnect', () => {
    const room = currentRoom();
    if (!room) return;
    room.tvSockets.delete(socket.id);
    const player = findBySocket(room, socket.id);
    if (player) {
      player.connected = false;
      if (room.preview?.player === player.id) room.preview = null;
      reassignHost(room);
    }
    if (!room.tvSockets.size && !room.players.some((entry) => entry.connected) && !room.game) {
      dropRoom(room.code);
      return;
    }
    broadcast(room);
  });
});

setInterval(() => {
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  for (const [code, room] of rooms) {
    if (!room.tvSockets.size && !room.players.some((player) => player.connected) && room.touchedAt < cutoff) dropRoom(code);
  }
}, 10 * 60 * 1000).unref();

module.exports = {
  onListen() {
    const lan = joinCodes.lanAddress();
    console.log('');
    console.log('  TICKET TO RIDE');
    console.log(`  TV screen     http://127.0.0.1:${PORT}${BASE}/tv`);
    console.log(`  Phones        ${lan ? `http://${lan}:${PORT}${BASE}` : `http://127.0.0.1:${PORT}${BASE}`}`);
    console.log('');
  },
  _test: { rooms, createRoom, publicState },
};
