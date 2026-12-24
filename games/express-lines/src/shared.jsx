import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { MAP, TICKET_BY_ID } from './board';

export { TICKET_BY_ID };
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

export function ticketName(id) {
  const t = TICKET_BY_ID[id];
  return t ? `${stopName(t.a)} to ${stopName(t.b)}` : null;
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

const MARK_PATHS = {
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

function MarkShape({ kind, color }) {
  return (
    <g fill={kind === 'wave' ? 'none' : color} stroke={color} strokeWidth="1.2" strokeLinejoin="round">{MARK_PATHS[kind]}</g>
  );
}

export function Mark({ kind, size = 22, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><MarkShape kind={kind} color={color} /></svg>
  );
}

// A train card, drawn as one SVG so it stays crisp from the phone hand to the TV.
// The carriage is the same on every card; the colour, the corner mark and the
// name tell them apart, so colour-blind players can still read a hand.
const RAINBOW = ['#D23B2E', '#EE8A2A', '#F2C53D', '#4E9A3E', '#219C99', '#2F62B0', '#7A4CA8'];

function CardArt({ colour, small }) {
  const info = CARD[colour] || CARD.gray;
  const express = colour === 'express';
  const panel = express ? '#24232B' : info.fill;
  const body = express ? '#F2C53D' : '#FBF3DD';
  const glass = express ? '#24232B' : info.fill;
  const text = express ? '#FBF3DD' : info.ink;
  const id = `el-card-${colour}`;
  const pip = express ? '#24232B' : colour === 'yellow' ? '#9A7410' : info.fill;
  return (
    <svg className="el-card__art" viewBox="0 0 100 140" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-sheen`} cx=".28" cy=".18" r=".9">
          <stop offset="0" stopColor="#fff" stopOpacity=".38" />
          <stop offset=".55" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".22" />
        </radialGradient>
        <clipPath id={`${id}-clip`}><rect x="6" y="6" width="88" height="85" rx="6" /></clipPath>
      </defs>
      <rect x="1" y="1" width="98" height="138" rx="10" fill="#FBF3DD" stroke="#2C241B" strokeWidth="2" />
      <rect x="6" y="6" width="88" height="128" rx="6" fill={panel} />
      {express && (
        <g clipPath={`url(#${id}-clip)`}>
          {[...RAINBOW, ...RAINBOW].map((c, i) => {
            const a0 = (i / 14) * Math.PI * 2 - Math.PI / 2;
            const a1 = a0 + (Math.PI * 2) / 14 + 0.01;
            const p = (a) => `${50 + 120 * Math.cos(a)} ${70 + 120 * Math.sin(a)}`;
            return <path key={i} d={`M50 70L${p(a0)}L${p(a1)}Z`} fill={c} />;
          })}
        </g>
      )}
      <rect x="6" y="6" width="88" height="128" rx="6" fill={`url(#${id}-sheen)`} />
      {!small && <rect x="10.5" y="10.5" width="79" height="119" rx="4" fill="none" stroke={text} strokeOpacity=".4" strokeWidth="1" />}

      <g transform={small ? 'translate(0 4)' : undefined}>
        <line x1="12" y1="91" x2="88" y2="91" stroke={text} strokeOpacity=".55" strokeWidth="2" />
        {[16, 26, 36, 46, 56, 66, 76].map((x) => <rect key={x} x={x} y="91" width="5" height="3" fill={text} opacity=".35" />)}
        <rect x="12" y="74" width="4" height="5" rx="1" fill="#2C241B" />
        <rect x="84" y="74" width="4" height="5" rx="1" fill="#2C241B" />
        <rect x="18" y="50" width="64" height="7" rx="3.5" fill="#2C241B" opacity=".85" />
        <rect x="15" y="55" width="70" height="30" rx="6" fill={body} stroke="#2C241B" strokeWidth="2" />
        {[0, 1, 2, 3].map((i) => <rect key={i} x={20.5 + i * 15.5} y="60" width="11" height="10" rx="2" fill={glass} stroke="#2C241B" strokeWidth="1.2" />)}
        <rect x="15" y="74" width="70" height="3.5" fill={express ? '#C8412F' : info.fill} />
        {[26, 37, 63, 74].map((x) => <circle key={x} cx={x} cy="86" r="4.6" fill="#2C241B" stroke={body} strokeWidth="1.4" />)}
      </g>

      {(small ? [21] : [21, 79]).map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="21" r="10" fill="#FBF3DD" stroke="#2C241B" strokeWidth="1.4" />
          <g transform={`translate(${cx - 8} 13) scale(.667)`}><MarkShape kind={info.mark} color={pip} /></g>
        </g>
      ))}
      {!small && <text x="50" y="119" textAnchor="middle" className="el-card__name" fill={text}>{info.name}</text>}
    </svg>
  );
}

export function Card({ colour, count, small = false, dim = false, onClick, disabled, label }) {
  const info = CARD[colour] || CARD.gray;
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      className={`el-card${small ? ' is-small' : ''}${dim ? ' is-dim' : ''}${colour === 'express' ? ' is-express' : ''}`}
      onClick={onClick} disabled={disabled} type={onClick ? 'button' : undefined}
      aria-label={label || `${info.name} card${count ? `, ${count}` : ''}`}
    >
      <CardArt colour={colour} small={small} />
      {count !== undefined && <b className="el-card__count">{count}</b>}
    </Tag>
  );
}

// The ticket thumbnail's land, worked out once per map.
const landPaths = {};
const landPath = () => (landPaths[MAP.id] ??= MAP.land.filter((r) => r.id !== 'staten-island').map((r) => r.d).join(''));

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
        <path d={landPath()} fill="#EFE2BE" stroke="#8B7352" strokeWidth="5" />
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
    case 'claim': return `${who} claimed ${routeName(route)}`;
    case 'ticket_scored': return e.ticket && TICKET_BY_ID[e.ticket]
      ? `${who} connected ${stopName(TICKET_BY_ID[e.ticket].a)} to ${stopName(TICKET_BY_ID[e.ticket].b)} for ${e.points} points`
      : `${who} connected a ticket for ${e.points} points`;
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

// A ticket connecting: the ticket flies in, CONNECTED is stamped across it
// and confetti bursts in the player's colour. Phones show the real ticket;
// the TV shows a face-down one so nobody learns where it went.
const BITS = Array.from({ length: 46 }, (_, i) => {
  const angle = (i / 46) * Math.PI * 2 + Math.sin(i * 7.3) * 0.4;
  const reach = 260 + ((i * 53) % 220);
  return { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach * 0.75 - 80, spin: ((i * 97) % 720) - 360, tone: i % 3, w: 10 + (i % 4) * 4, delay: 0.42 + (i % 5) * 0.025 };
});

export function Celebration({ seat, title, sub, points, ticket = null }) {
  const colours = [seat.fill, '#FFE7A8', '#FBF3DD'];
  return (
    <motion.div className="el-cheer" style={{ '--seat': seat.fill, '--seat-dark': seat.dark }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.4 } }} role="status">
      <div className="el-cheer__burst" aria-hidden="true">
        {BITS.map((b, i) => (
          <motion.i key={i} style={{ background: colours[b.tone], width: b.w, height: b.w * 0.45 }}
            initial={{ x: 0, y: 0, rotate: 0, opacity: 0 }}
            animate={{ x: b.x, y: [0, b.y, b.y + 320], rotate: b.spin, opacity: [0, 1, 1, 0] }}
            transition={{ delay: b.delay, duration: 1.9, ease: 'easeOut', y: { delay: b.delay, duration: 1.9, times: [0, 0.35, 1], ease: ['easeOut', 'easeIn'] }, opacity: { delay: b.delay, duration: 1.9, times: [0, 0.05, 0.75, 1] } }} />
        ))}
      </div>
      <motion.div className="el-cheer__ticket"
        initial={{ y: 260, rotate: -14, scale: 0.7 }}
        animate={{ y: 0, rotate: [-14, -3, -3, -1.5, -3], scale: 1, x: [0, 0, -7, 6, 0] }}
        transition={{ type: 'spring', stiffness: 300, damping: 20, x: { delay: 0.42, duration: 0.22 }, rotate: { duration: 0.64, times: [0, 0.6, 0.66, 0.8, 1] } }}>
        {ticket || (
          <div className="el-cheer__face" aria-hidden="true">
            <span>Destination ticket</span>
            <svg viewBox="0 0 120 40"><path d="M6 30 Q40 4 60 20 T114 10" fill="none" stroke="#C8412F" strokeWidth="5" strokeDasharray="10 7" strokeLinecap="round" /><circle cx="6" cy="30" r="6" fill="#C8412F" /><circle cx="114" cy="10" r="6" fill="#C8412F" /></svg>
          </div>
        )}
        <motion.b className="el-cheer__stamp" initial={{ scale: 3.2, opacity: 0, rotate: -4 }} animate={{ scale: 1, opacity: 1, rotate: -12 }}
          transition={{ delay: 0.38, type: 'spring', stiffness: 700, damping: 26 }}>Connected</motion.b>
      </motion.div>
      <motion.div className="el-cheer__text" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.6 }}>
        <h2>{title}</h2>
        {sub && <p>{sub}</p>}
      </motion.div>
      <motion.b className="el-cheer__points" initial={{ scale: 0, rotate: 20 }} animate={{ scale: [0, 1.35, 1], rotate: 0 }}
        transition={{ delay: 0.75, duration: 0.5 }}>+{points}</motion.b>
    </motion.div>
  );
}
