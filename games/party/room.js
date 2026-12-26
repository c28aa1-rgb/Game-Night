'use strict';

const { randomUUID, randomInt } = require('node:crypto');
const express = require('express');
const path = require('node:path');
const QRCode = require('qrcode');
const { app, io } = require('../../lib/host');
const codes = require('../../lib/join');
const controls = require('../../lib/room-controls');
const { shuffle, text } = require('./turn');

module.exports = function install(id, rules) {
  const base = '/' + id;
  const folder = path.join(__dirname, '..', id, 'public');
  const namespace = io.of(base);
  const rooms = new Map();
  for (const page of ['start', 'tv', 'play']) {
    app.get(base + (page === 'start' ? '' : '/' + page), (req, res) => {
      if (page === 'start' && req.query.room) return res.redirect(base + '/play?room=' + encodeURIComponent(req.query.room));
      res.sendFile(path.join(folder, page + '.html'));
    });
  }
  app.get(base + '/api/qr/:code', async (req, res, next) => {
    if (!rooms.has(req.params.code)) return res.sendStatus(404);
    try {
      const png = await QRCode.toBuffer(codes.joinUrl(req, req.params.code), { width: 360, margin: 3 });
      res.type('png').send(png);
    } catch (error) { next(error); }
  });
  app.use(base, express.static(folder));

  // `deck` is where this TV got to in the game's prompt deck, if it keeps one.
  function create(tv, deck) {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    let code;
    do {
      code = Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join('');
    } while (!codes.claim(code, id, base + '/play'));
    // Games can offer host settings, like Liar's Dice's starting dice.
    const settings = Object.fromEntries(Object.entries(rules.settings || {}).map(([k, o]) => [k, o.value]));
    // The audience (games that allow one) watch on their phones and vote, but
    // hold no seat: they can join a full room or a game already underway.
    const room = { code, key: randomUUID(), tv, players: [], audience: [], hostId: null, game: null, settings };
    if (rules.createDeck) room.deck = rules.createDeck(deck);
    rooms.set(code, room);
    return room;
  }

  function close(room) {
    clearTimeout(room.clock);
    clearTimeout(room.handoff);
    rooms.delete(room.code);
    codes.release(room.code);
    for (const player of [...room.players, ...room.audience]) {
      const socket = namespace.sockets.get(player.socketId);
      socket?.emit('room_closed');
      socket?.leave('room:' + room.code);
    }
  }

  function broadcast(room) {
    room.updated = Date.now();
    const game = room.game;
    const common = {
      code: room.code, host: room.hostId, min: rules.min, max: rules.max,
      players: room.players.map(({ id, name, connected }) => ({ id, name, connected })),
      crowd: rules.audience ? room.audience.filter(a => a.connected).length : undefined,
      phase: game?.phase || 'lobby', turn: game?.turn || 0, match: game?.match,
      remaining: game?.deadline ? Math.max(0, game.deadline - Date.now()) : null,
      round: game?.round, scores: game?.scores, winners: game?.winners,
      settings: room.settings, options: rules.settings,
    };
    // Build a separate projection for each recipient. Never send the game object.
    function send(socketId, me) {
      const peer = namespace.sockets.get(socketId);
      if (peer) peer.emit('state', { ...common, me, ...(game && rules.view(game, me)) });
    }
    const tv = namespace.sockets.get(room.tv);
    if (tv) tv.emit('state', { ...common, me: null, ...(rules.deckState && room.deck && { deck: rules.deckState(room.deck) }), ...(game && rules.view(game, null)) });
    for (const player of room.players) if (player.connected) send(player.socketId, player.id);
    for (const fan of room.audience) {
      const peer = fan.connected && namespace.sockets.get(fan.socketId);
      if (peer) peer.emit('state', { ...common, me: fan.id, watching: true, ...(game && rules.view(game, fan.id, true)) });
    }
    controls.publish(namespace, room, game ? 'Removing a player ends this match and returns everyone to the lobby.' : '');
    clearTimeout(room.clock);
    if (game?.deadline) {
      room.clock = setTimeout(() => {
        rules.advance(game);
        broadcast(room);
      }, Math.max(0, game.deadline - Date.now()));
    }
  }

  function hostCheck(room) {
    if (room.players.some(p => p.id === room.hostId && p.connected)) {
      clearTimeout(room.handoff);
      room.handoff = null;
    } else if (!room.handoff) {
      room.handoff = setTimeout(() => {
        room.handoff = null;
        const next = room.players.find(p => p.connected);
        if (next) {
          room.hostId = next.id;
          broadcast(room);
        } else room.hostId = null;
      }, 12000);
    }
  }

  // A removed seat cannot safely be reassigned a hidden hand or a faction.
  function remove(room, player) {
    room.players = room.players.filter(p => p !== player);
    if (room.game) rules.resetLobby?.(room.settings);
    room.game = null;
    broadcast(room);
  }

  setInterval(() => {
    for (const room of rooms.values()) {
      if (!room.tv && !room.players.some(p => p.connected) && Date.now() - room.updated > 30 * 60000) close(room);
    }
  }, 60000).unref();

  // The host's Undo puts back the match as it was before the last move.
  // Typing a Quiplash answer isn't a move; the timer gets the time it had.
  const undoable = {
    only: ['game'],
    moves: (event, data) => event === 'act' && !('draft' in data),
    resets: ['start', 'lobby', 'fresh'],
    active: room => !!room.game,
    capture: room => room.game?.deadline ? room.game.deadline - Date.now() : null,
    restore(room, left) {
      const g = room.game;
      if (!g) return;
      g.deadline = left == null ? null : Date.now() + Math.max(left, rules.undoGraceMs ?? 5000);
      // A fresh turn number, so taps sent before the undo can't land on it.
      g.turn = Math.max(g.turn, Date.now() % 1e9);
    },
  };

  namespace.on('connection', socket => {
    let room;
    const seat = () => room?.players.find(p => p.socketId === socket.id);
    const fan = () => room?.audience.find(a => a.socketId === socket.id);
    const current = () => rooms.get(room?.code) === room ? room : null;
    const bindDevice = controls.bind(socket, current, broadcast, remove, undoable);
    const on = (event, handler) => socket.on(event, (data, reply) => {
      const result = handler(data && typeof data === 'object' ? data : {});
      if (typeof reply === 'function') reply(typeof result === 'string' ? { error: result } : result || { ok: true });
    });

    on('screen', ({ code, key, deck }) => {
      if (room) return 'Screen already connected.';
      if (code) {
        const previous = rooms.get(code);
        if (!previous || previous.key !== key) return 'This TV session has ended.';
        namespace.sockets.get(previous.tv)?.emit('seat_taken');
        room = previous;
        room.tv = socket.id;
      } else room = create(socket.id, deck);
      broadcast(room);
      return { key: room.key, code: room.code };
    });

    on('fresh', () => {
      if (current()?.tv !== socket.id) return 'Only the TV can open a new lobby.';
      const deck = room.deck && rules.deckState?.(room.deck);
      close(room);
      room = create(socket.id, deck);
      broadcast(room);
      return { key: room.key, code: room.code };
    });

    on('lobby', () => {
      if (!current() || (room.tv !== socket.id && seat()?.id !== room.hostId)) return 'Only the TV or host can reset.';
      room.game = null;
      rules.resetLobby?.(room.settings);
      broadcast(room);
    });

    function join(data, returning) {
      const target = rooms.get(text(data.code, 8).toUpperCase());
      if (!target) return 'Check the room code on the TV.';
      if (room && (seat() || fan() || room.tv === socket.id)) return 'Already connected.';
      if (typeof socket.handshake.auth.device !== 'string' || socket.handshake.auth.device.length < 16) return 'Reconnect this device.';
      const watcher = rules.audience && (returning ? target.audience.find(a => a.id === data.playerId)
        : data.audience && { id: randomUUID(), name: text(data.name, 18) });
      if (watcher) {
        if (!returning) target.audience.push(watcher);
        namespace.sockets.get(watcher.socketId)?.emit('seat_taken');
        room = target;
        watcher.socketId = socket.id;
        watcher.connected = true;
        socket.join('room:' + room.code);
        broadcast(room);
        return { code: room.code, playerId: watcher.id, audience: true };
      }
      let player;
      if (returning) {
        player = target.players.find(p => p.id === data.playerId);
        if (!player || !bindDevice(player)) return 'This seat is unavailable.';
        const old = namespace.sockets.get(player.socketId);
        old?.leave('room:' + target.code);
        old?.emit('seat_taken');
      } else {
        const name = text(data.name, 18);
        if (target.game) return 'Wait for the next lobby.';
        if (!name) return 'Enter your name.';
        if (target.players.length >= rules.max) return 'This room is full.';
        if (target.players.some(p => p.name.toLowerCase() === name.toLowerCase())) return 'That name is taken.';
        player = { name, id: randomUUID() };
        bindDevice(player);
        target.players.push(player);
      }
      room = target;
      player.socketId = socket.id;
      player.connected = true;
      room.hostId ||= player.id;
      socket.join('room:' + room.code);
      hostCheck(room);
      broadcast(room);
      return { code: room.code, playerId: player.id };
    }
    on('join_game', data => join(data, false));
    on('rejoin', data => join(data, true));
    on('start', () => {
      if (!current() || seat()?.id !== room.hostId || room.game) return 'Only the host can start in the lobby.';
      if (room.players.length < rules.min) return 'More players needed.';
      if (room.players.some(p => !p.connected)) return 'Remove offline seats or wait for them to reconnect.';
      const ids = shuffle(room.players.map(p => p.id));
      room.game = { match: randomUUID(), ids, turn: 0, round: 1, settings: { ...room.settings } };
      room.deck ??= rules.createDeck?.();
      rules.start(room.game, room.deck);
      broadcast(room);
    });

    on('settings', data => {
      if (!current() || seat()?.id !== room.hostId || room.game) return 'Only the host can change settings in the lobby.';
      for (const [key, option] of Object.entries(rules.settings || {})) {
        const value = data[key];
        if (value === undefined) continue;
        if (!Number.isInteger(value) || value < option.min || value > option.max) return 'Choose ' + option.min + ' to ' + option.max + '.';
        room.settings[key] = value;
      }
      broadcast(room);
    });

    on('act', data => {
      const player = seat();
      if (!current() || !player || !room.game) return 'Join a game first.';
      const g = room.game;
      if (data.match !== g.match || data.turn !== g.turn || g.phase === 'end') return 'This turn has ended.';
      if (data.action === 'advance') {
        if (room.hostId !== player.id) return 'Only the host can advance.';
        if (rules.canAdvance && !rules.canAdvance(g, room.players)) return 'Wait for the player to choose.';
        rules.advance(g);
      } else {
        const result = rules.submit(g, player.id, data);
        if (typeof result === 'string') return result;
        if (result?.quiet) return;
      }
      broadcast(room);
    });
    // An audience vote. Not a game move, so the host's Undo never lands on one.
    on('cheer', data => {
      const watcher = fan();
      if (!current() || !watcher || !room.game || !rules.cheer) return 'Join a game first.';
      const g = room.game;
      if (data.match !== g.match || data.turn !== g.turn) return 'This turn has ended.';
      const result = rules.cheer(g, watcher.id, data);
      if (typeof result === 'string') return result;
      broadcast(room);
    });
    socket.on('disconnect', () => {
      if (!current()) return;
      const player = seat();
      const watcher = fan();
      if (watcher) {
        watcher.connected = false;
        watcher.socketId = null;
        return broadcast(room);
      }
      if (room.tv === socket.id) room.tv = null;
      else if (player) {
        player.socketId = null;
        player.connected = false;
        hostCheck(room);
      } else return;
      broadcast(room);
    });
  });
};
