import React, { useEffect, useRef, useState } from 'react';
import { MAP } from './board';
import { CARD, PLAYERS } from './palette';

export const STORE_KEY = 'express-lines.player';
export const SHARED_NAME = 'arcade.name';
export const ROUTE_POINTS = { 1: 1, 2: 2, 3: 4, 4: 7, 5: 10, 6: 15 };

export function useRoomSocket(onPacket) {
  const [connected, setConnected] = useState(false);
  const socketRef = useRef(null);
  const callback = useRef(onPacket);
  callback.current = onPacket;
  useEffect(() => {
    const socket = window.io('/express-lines');
    const dispose = window.RoomControls?.bind(socket, STORE_KEY);
    socketRef.current = socket;
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('state', (state) => callback.current?.({ state }));
    socket.on('private_state', (mine) => callback.current?.({ mine }));
    socket.on('room_closed', ({ code }) => callback.current?.({ newRoom: code }));
    socket.on('seat_taken', (payload) => callback.current?.({ seatTaken: payload }));
    socket.on('kicked', () => callback.current?.({ kicked: true }));
    return () => { dispose?.(); socket.disconnect(); };
  }, []);
  function emit(event, payload = {}) {
    return new Promise((resolve) => {
      const socket = socketRef.current;
      if (!socket?.connected) return resolve({ error: 'Reconnecting to the room.' });
      socket.timeout(6000).emit(event, payload, (error, result) => {
        resolve(error ? { error: 'The room did not answer. Try again.' } : result || {});
      });
    });
  }
  return { connected, emit, socketRef };
}

export function seatOf(player) {
  return PLAYERS.find((p) => p.id === player?.seat) || PLAYERS[0];
}

export function seatIndex(player) {
  return Math.max(0, PLAYERS.findIndex((p) => p.id === player?.seat));
}

export function nameOf(state, id) {
  return state?.players?.find((p) => p.id === id)?.name || 'Someone';
}

export function stopName(id) {
  return MAP.stops[id]?.name || id;
}

export function routeName(route) {
  return `${stopName(route.a)} to ${stopName(route.b)}`;
}

// Claims use seat colours, which the engine knows by turn order.
export function claimSeats(state) {
  const order = state?.game?.players?.map((p) => p.id) || [];
  const out = {};
  for (const [routeId, index] of Object.entries(state?.game?.claims || {})) {
    const player = state.players.find((p) => p.id === order[index]);
    out[routeId] = seatIndex(player);
  }
  return out;
}

export function Mark({ kind, size = 22, color = 'currentColor' }) {
  const s = size;
  const paths = {
    circle: <circle cx="12" cy="12" r="7" />,
    triangle: <path d="M12 4l8 15H4z" />,
    square: <rect x="5" y="5" width="14" height="14" rx="2" />,
    leaf: <path d="M5 19C5 10 10 5 20 4c-1 10-6 15-15 15zM5 19l8-8" />,
    wave: <path d="M3 10q4-5 9 0t9 0M3 16q4-5 9 0t9 0" fill="none" strokeWidth="2.6" />,
    star: <path d="M12 3l2.6 5.6 6 .6-4.5 4 1.3 6L12 16l-5.4 3.2 1.3-6-4.5-4 6-.6z" />,
    moon: <path d="M15 3a9 9 0 1 0 6 12A7 7 0 0 1 15 3z" />,
    bolt: <path d="M13 2L5 14h6l-1 8 8-12h-6z" />,
    diamond: <path d="M12 2l9 10-9 10-9-10z" />,
  };
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill={kind === 'wave' ? 'none' : color} stroke={color} strokeWidth="1.2" strokeLinejoin="round" aria-hidden="true">
      {paths[kind]}
    </svg>
  );
}

// A train card. The car drawing is the same on every card; the colour and the
// mark tell them apart, so colour-blind players can still read a hand.
export function Card({ colour, count, small = false, dim = false, onClick, disabled, label }) {
  const info = CARD[colour] || CARD.gray;
  const express = colour === 'express';
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      className={`el-card${small ? ' is-small' : ''}${dim ? ' is-dim' : ''}${express ? ' is-express' : ''}`}
      style={{ '--fill': info.fill }}
      onClick={onClick} disabled={disabled} type={onClick ? 'button' : undefined}
      aria-label={label || `${info.name} card${count ? `, ${count}` : ''}`}
    >
      <span className="el-card__mark"><Mark kind={info.mark} size={small ? 16 : 22} color={info.ink} /></span>
      <svg className="el-card__car" viewBox="0 0 80 40" aria-hidden="true">
        <rect x="4" y="6" width="72" height="24" rx="5" fill={express ? '#2B2A2E' : 'rgba(0,0,0,.18)'} />
        <rect x="9" y="11" width="14" height="9" rx="2" fill={express ? '#F2C53D' : 'rgba(255,255,255,.55)'} />
        <rect x="27" y="11" width="14" height="9" rx="2" fill={express ? '#F2C53D' : 'rgba(255,255,255,.55)'} />
        <rect x="45" y="11" width="14" height="9" rx="2" fill={express ? '#F2C53D' : 'rgba(255,255,255,.55)'} />
        <circle cx="18" cy="33" r="4.5" fill="rgba(0,0,0,.45)" />
        <circle cx="62" cy="33" r="4.5" fill="rgba(0,0,0,.45)" />
      </svg>
      {count !== undefined && <b className="el-card__count">{count}</b>}
      {!small && <span className="el-card__name">{info.name}</span>}
    </Tag>
  );
}

const LAND_PATH = MAP.land.filter((r) => r.id !== 'staten-island').map((r) => r.d).join('');

export function TicketCard({ ticket, selected, onClick, complete, compact }) {
  const a = MAP.stops[ticket.a];
  const b = MAP.stops[ticket.b];
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      className={`el-ticket${selected ? ' is-selected' : ''}${complete ? ' is-complete' : ''}${compact ? ' is-compact' : ''}`}
      onClick={onClick} aria-pressed={onClick ? !!selected : undefined}
    >
      <svg className="el-ticket__map" viewBox={`0 0 ${MAP.width} ${MAP.height}`} aria-hidden="true">
        <rect width={MAP.width} height={MAP.height} fill="#B9D3CF" />
        <path d={LAND_PATH} fill="#EFE2BE" stroke="#8B7352" strokeWidth="5" />
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#C8412F" strokeWidth="14" strokeDasharray="30 22" strokeLinecap="round" />
        <circle cx={a.x} cy={a.y} r="34" fill="#C8412F" stroke="#fff" strokeWidth="10" />
        <circle cx={b.x} cy={b.y} r="34" fill="#C8412F" stroke="#fff" strokeWidth="10" />
      </svg>
      <span className="el-ticket__text">
        <span className="el-ticket__stops">{a.name}<i aria-hidden="true"> – </i>{b.name}</span>
        {complete !== undefined && <span className="el-ticket__state">{complete ? 'Connected' : 'Not yet'}</span>}
      </span>
      <b className="el-ticket__points" aria-label={`${ticket.points} points`}>{ticket.points}</b>
    </Tag>
  );
}

export function describe(state, e) {
  const who = nameOf(state, e.player);
  const route = e.route && MAP.routes.find((r) => r.id === e.route);
  switch (e.kind) {
    case 'claim': return `${who} claimed ${routeName(route)} for ${e.points} ${e.points === 1 ? 'point' : 'points'}`;
    case 'draw': return e.card ? `${who} took a face-up ${CARD[e.card].name} card` : `${who} drew from the pile`;
    case 'tickets_drawn': return `${who} is looking at new tickets`;
    case 'tickets_kept': return `${who} kept ${e.count} ${e.count === 1 ? 'ticket' : 'tickets'}`;
    case 'last_round': return `${who} is down to their last cars. Everyone gets one more turn.`;
    case 'market_reset': return 'Three Express cards face up: the row was dealt again';
    case 'reshuffle': return 'The discards were shuffled into a new pile';
    case 'first_turn': return `${who} goes first`;
    default: return '';
  }
}
