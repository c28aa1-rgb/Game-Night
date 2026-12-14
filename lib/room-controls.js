'use strict';

// Keep the device proof off player objects. Some games serialize their roster.
const devices = new WeakMap();

function publish(namespace, room, notice = '') {
  const host = room.players.find(p => p.id === room.hostId && p.socketId);
  const socket = host && namespace.sockets.get(host.socketId);
  if (!socket) return;
  const roster = {
    code: room.code, hostId: host.id, notice,
    players: room.players.map(({ id, name, socketId, connected }) => ({ id, name, connected: connected ?? !!socketId })),
  };
  const key = JSON.stringify(roster);
  if (socket.data.roster !== key) {
    socket.data.roster = key;
    socket.emit('host_roster', roster);
  }
}

function bind(socket, getRoom, broadcast, remove) {
  const device = socket.handshake.auth?.device;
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

module.exports = { bind, publish };
