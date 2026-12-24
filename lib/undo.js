'use strict';

// Undo for the host's "Undo last move" button, shared by every server game.
//
// Before a move, save(room) records the game. If the move turned out to change
// nothing (a refused tap), settle(room) drops that record again. undo(room)
// puts the last record back. Only the game is restored: who is in the room,
// their phones, sockets and timers are left as they are, and players who
// joined since stay. Records live in a WeakMap, so no game ever serializes them.
//
// Options, given once per game:
//   only        restore just these room keys (e.g. ['game']); otherwise every
//               room key except the room's own (code, host, sockets...).
//   keep        more room keys to leave alone.
//   players     false to leave player objects alone, or a function returning
//               them when room.players isn't the list.
//   keepPlayer  more player keys to leave alone.
//   capture     (room) => anything, saved as is (not copied) with the record:
//               timers' callbacks and time left, for example.
//   restore     (room, captured, record) => void, called after the game is put
//               back: re-arm timers here.
//   active      (room) => whether a game is under way (no undo in the lobby).

const LIMIT = 30;
const stacks = new WeakMap();
const configs = new WeakMap();

const ROOM_KEEP = new Set(['code', 'hostId', 'tvSockets', 'tv', 'key', 'createdAt', 'touchedAt', 'updated',
  'players', 'clock', 'handoff', 'timer', 'timers']);
const PLAYER_KEEP = new Set(['id', 'name', 'socketId', 'connected', 'lastSeen', 'joinedAt', 'device',
  'disconnectedAt', 'graceTimer', 'seat', 'colour', 'color', 'avatar', 'isHost']);

const volatile = value => typeof value === 'function' ||
  (value && typeof value === 'object' && /^(Timeout|Immediate|Socket|Namespace|Server)$/.test(value.constructor?.name || ''));

function clone(value, seen = new Map()) {
  if (value === null || typeof value !== 'object') return value;
  if (volatile(value)) return undefined;
  if (seen.has(value)) return seen.get(value);
  if (value instanceof Date) return new Date(value);
  if (value instanceof Map) {
    const out = new Map();
    seen.set(value, out);
    for (const [k, v] of value) if (!volatile(v)) out.set(k, clone(v, seen));
    return out;
  }
  if (value instanceof Set) {
    const out = new Set();
    seen.set(value, out);
    for (const v of value) if (!volatile(v)) out.add(clone(v, seen));
    return out;
  }
  const out = Array.isArray(value) ? [] : {};
  seen.set(value, out);
  for (const key of Object.keys(value)) {
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (desc.get || volatile(desc.value)) continue;
    out[key] = clone(desc.value, seen);
  }
  return out;
}

// A fingerprint, to tell whether a move changed anything.
function signature(value) {
  const seen = new WeakSet();
  return JSON.stringify(value, function (key, v) {
    if (volatile(v)) return undefined;
    if (v instanceof Map) return { __map: [...v] };
    if (v instanceof Set) return { __set: [...v] };
    if (v && typeof v === 'object') {
      if (seen.has(v)) return '[cycle]';
      seen.add(v);
    }
    return v;
  });
}

function fieldsOf(object, keep, extra = []) {
  const out = {};
  if (!object) return out;
  for (const key of Object.keys(object)) {
    const desc = Object.getOwnPropertyDescriptor(object, key);
    if (desc.get || keep.has(key) || extra.includes(key) || volatile(desc.value)) continue;
    out[key] = desc.value;
  }
  return out;
}

function roomFields(room, o) {
  if (o.only) return Object.fromEntries(o.only.map(key => [key, room[key]]));
  return fieldsOf(room, ROOM_KEEP, o.keep);
}

function playerList(room, o) {
  if (o.players === false || o.only) return [];
  return (typeof o.players === 'function' ? o.players(room) : room.players) || [];
}

function state(room, o) {
  return {
    room: roomFields(room, o),
    players: Object.fromEntries(playerList(room, o).map(p => [p.id, fieldsOf(p, PLAYER_KEEP, o.keepPlayer)])),
  };
}

function configure(room, options) {
  if (room && options) configs.set(room, options);
}

/** Record the game as it is now, before a move changes it. */
function save(room, options = configs.get(room) || {}) {
  configure(room, options);
  const now = state(room, options);
  const stack = stacks.get(room) || [];
  const sig = signature(now);
  // Saving the same state twice (after a refused move) keeps one record.
  if (stack.length && stack[stack.length - 1].sig === sig) return;
  stack.push({ at: Date.now(), sig, data: clone(now), captured: options.capture?.(room) });
  if (stack.length > LIMIT) stack.shift();
  stacks.set(room, stack);
}

/** Drop the last record if the move after it changed nothing. */
function settle(room, options = configs.get(room) || {}) {
  const stack = stacks.get(room);
  if (stack?.length && stack[stack.length - 1].sig === signature(state(room, options))) stack.pop();
}

/** Whether this room's game offers undo at all. */
function supports(room) {
  return !!room && configs.has(room);
}

function canUndo(room) {
  if (!room || !stacks.get(room)?.length) return false;
  const active = configs.get(room)?.active;
  return active ? !!active(room) : true;
}

/** Put the last record back. Returns false when there is nothing to undo. */
function undo(room, options = configs.get(room) || {}) {
  if (!canUndo(room)) return false;
  const record = stacks.get(room).pop();
  const data = clone(record.data);
  if (!options.only) {
    for (const key of Object.keys(roomFields(room, options))) if (!(key in data.room)) delete room[key];
  }
  Object.assign(room, data.room);
  for (const player of playerList(room, options)) {
    const before = data.players[player.id];
    if (!before) continue;
    for (const key of Object.keys(fieldsOf(player, PLAYER_KEEP, options.keepPlayer))) {
      if (!(key in before)) delete player[key];
    }
    Object.assign(player, before);
  }
  options.restore?.(room, record.captured, record);
  return true;
}

/** Forget every record, when a new game starts or the room returns to the lobby. */
function clear(room) {
  if (room) stacks.delete(room);
}

module.exports = { save, settle, undo, canUndo, supports, clear, configure, clone, signature };
