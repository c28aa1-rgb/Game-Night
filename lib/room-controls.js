'use strict';

const undo = require('./undo');

// Keep the device proof off player objects. Some games serialize their roster.
const devices = new WeakMap();
const notices = new WeakMap();

// Players may leave on their own only before a game starts. Most rooms keep a
// phase; the party games and Ticket to Ride have no game object until then.
function pregame(room) {
  return room.phase !== undefined ? room.phase === 'lobby' : !room.game;
}

function publish(namespace, room, notice = notices.get(room) || '') {
  notices.set(room, notice);
  // Every seated phone learns whether it can leave right now.
  const canLeave = pregame(room);
  for (const player of room.players) {
    const peer = player.socketId && namespace.sockets.get(player.socketId);
    if (!peer || peer.data.canLeave === canLeave) continue;
    peer.data.canLeave = canLeave;
    peer.emit('seat_controls', { canLeave });
  }
  const host = room.players.find(p => p.id === room.hostId && p.socketId);
  const socket = host && namespace.sockets.get(host.socketId);
  if (!socket) return;
  const roster = {
    code: room.code, hostId: host.id, notice,
    ...(undo.supports(room) && { undoable: true, canUndo: undo.canUndo(room) }),
    players: room.players.map(({ id, name, socketId, connected }) => ({ id, name, connected: connected ?? !!socketId })),
  };
  const key = JSON.stringify(roster);
  if (socket.data.roster !== key) {
    socket.data.roster = key;
    socket.emit('host_roster', roster);
  }
}

// undoable (optional) turns on the host's "Undo last move" button:
//   moves   event names (or a function of event and payload) that are game moves
//   resets  event names that start or end a game, which forget the history
//   ...and the options lib/undo.js takes (only, keep, capture, restore, active).
function bind(socket, getRoom, broadcast, remove, undoable = null) {
  const device = socket.handshake.auth?.device;
  if (undoable) {
    const isMove = typeof undoable.moves === 'function' ? undoable.moves
      : (event) => undoable.moves.includes(event);
    socket.use(([event, payload], next) => {
      const room = getRoom();
      if (room && undoable.resets?.includes(event)) {
        undo.configure(room, undoable);
        setImmediate(() => { undo.clear(room); publish(socket.nsp, room); });
      } else if (room && isMove(event, payload && typeof payload === 'object' ? payload : {}, room)
          && (!undoable.active || undoable.active(room))) {
        undo.save(room, undoable);
        // Handlers run right after this; a move that was refused leaves no record.
        setImmediate(() => { undo.settle(room, undoable); publish(socket.nsp, room); });
      }
      next();
    });
    socket.on('undo_move', (payload, ack) => {
      const room = getRoom();
      const host = room?.players.find(p => p.id === room.hostId && p.socketId === socket.id);
      if (!host) return ack?.({ error: 'Only the current host can undo.' });
      if (!undo.undo(room, undoable)) return ack?.({ error: 'There is no move to undo.' });
      broadcast(room);
      publish(socket.nsp, room);
      ack?.({ ok: true });
    });
  }
  socket.use(([event, payload, ack], next) => {
    if (event === 'join_game' || event === 'join_team' || event === 'rejoin') {
      const current = getRoom();
      const seated = current?.players.find(p => p.socketId === socket.id);
      if (seated && (event === 'join_game' || current.code !== String(payload?.code).toUpperCase()
          || (event === 'rejoin' && seated.id !== payload?.playerId))) {
        return ack?.({ error: 'This phone already has a seat.' });
      }
    }
    next();
  });

  for (const action of ['kick_player', 'transfer_host']) {
    socket.on(action, (payload, ack) => {
      const room = getRoom();
      const host = room?.players.find(p => p.id === room.hostId && p.socketId === socket.id);
      if (!host) return ack?.({ error: 'Only the current host can manage players.' });
      const player = room.players.find(p => p.id === payload?.playerId);
      if (!player || player === host) return ack?.({ error: 'Choose another player in this room.' });
      const peer = socket.nsp.sockets.get(player.socketId);
      if (action === 'transfer_host') {
        if (!peer || !peer.rooms.has('room:' + room.code)) return ack?.({ error: 'That player is offline.' });
        room.hostId = player.id;
        socket.data.roster = null;
        socket.emit('host_roster', null);
        broadcast(room);
      } else {
        if (peer?.rooms.has('room:' + room.code)) {
          peer.leave('room:' + room.code);
          peer.emit('kicked', { code: room.code });
        }
        remove(room, player);
      }
      ack?.({ ok: true });
    });
  }

  socket.on('leave_game', (payload, ack) => {
    const room = getRoom();
    const player = room?.players.find(p => p.socketId === socket.id);
    if (!player) return ack?.({ error: 'This phone is not in a room.' });
    if (!pregame(room)) return ack?.({ error: 'You can leave from the lobby, before the next game starts.' });
    if (room.hostId === player.id) {
      room.hostId = room.players.find(p => p !== player && p.socketId && p.connected !== false)?.id ?? null;
    }
    socket.leave('room:' + room.code);
    socket.data.roster = null;
    socket.data.canLeave = undefined;
    remove(room, player);
    ack?.({ ok: true, code: room.code });
  });

  // Seats created on modern phones cannot be reclaimed using a public id alone.
  return player => {
    if (devices.has(player) && devices.get(player) !== device) return false;
    if (player.connected && player.socketId !== socket.id) {
      if (!devices.has(player)) return false;
      const old = socket.nsp.sockets.get(player.socketId);
      if (old) {
        old.data.roster = null;
        old.emit('host_roster', null);
      }
    }
    if (typeof device === 'string' && device.length >= 16) devices.set(player, device);
    return true;
  };
}

module.exports = { bind, publish, pregame };
