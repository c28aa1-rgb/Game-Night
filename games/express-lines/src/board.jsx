import React, { memo, useMemo } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import NYC from '../map.json';
import USA from '../maps/usa.json';
import EUROPE from '../maps/europe.json';
import { CARD, LAND, PLAYERS } from './palette';

// The three boards. The screens switch the live one with useMap(id) before
// they draw; everything below reads MAP, GEOMETRY and the lookups from it.
export const MAPS = {
  nyc: { ...NYC, id: 'nyc', title: 'Ticket to Ride', subtitle: 'New York and its neighbours' },
  usa: USA,
  europe: EUROPE,
};
export const MAP_CHOICES = [
  { id: 'nyc', name: 'New York', blurb: 'The five boroughs and their neighbours' },
  { id: 'usa', name: 'United States', blurb: 'Coast to coast, Seattle to Miami' },
  { id: 'europe', name: 'Europe', blurb: 'Lisbon to Athens, Dublin to Riga' },
];
export let MAP = MAPS.nyc;
export let GEOMETRY = {};
export let routeById = {};
export let TICKET_BY_ID = {};
function derive() {
  GEOMETRY = Object.fromEntries(MAP.routes.map((route) => [route.id, geometry(route)]));
  routeById = Object.fromEntries(MAP.routes.map((route) => [route.id, route]));
  TICKET_BY_ID = Object.fromEntries(MAP.tickets.map((t) => [t.id, t]));
}
export function useMap(id) {
  const next = MAPS[id] || MAPS.nyc;
  if (next !== MAP || !Object.keys(GEOMETRY).length) {
    MAP = next;
    derive();
  }
  return MAP;
}

const STOP_R = 13;
const LANE = 11;
const SLOT_H = 17;
const GAP = 5;

// Labels sit to the right of a stop unless a neighbour or the coast is there.
const LABELS = {
  'washington-heights': [-16, 16, 'end'], hackensack: [-16, -12, 'end'],
  'lower-manhattan': [-18, 6, 'end'], midtown: [-18, -10, 'end'], 'central-park': [-17, -4, 'end'],
  harlem: [-17, 6, 'end'], riverdale: [-16, -10, 'end'],
  hoboken: [-17, -9, 'end'], 'jersey-city': [-17, 10, 'end'], bayonne: [-16, 12, 'end'],
  secaucus: [-16, -10, 'end'],
  newark: [-17, -10, 'end'], elizabeth: [-12, 44, 'start'], montclair: [-10, -20, 'start'], paterson: [-16, -10, 'end'],
  'downtown-brooklyn': [-16, 14, 'end'], 'park-slope': [-17, 8, 'end'], 'bay-ridge': [-16, 12, 'end'],
  'coney-island': [0, 32, 'middle'], rockaway: [0, 32, 'middle'], 'long-beach': [0, 32, 'middle'],
  'yankee-stadium': [17, 14, 'start'], 'long-island-city': [16, 16, 'start'], astoria: [16, -10, 'start'],
  williamsburg: [17, 2, 'start'], bushwick: [17, -9, 'start'], flatbush: [17, 12, 'start'],
  stamford: [0, -22, 'middle'], greenwich: [0, -22, 'middle'], 'white-plains': [0, -22, 'middle'],
  'port-chester': [16, 14, 'start'], huntington: [6, -22, 'middle'], 'oyster-bay': [-16, 30, 'end'],
};

export function geometry(route) {
  const a = MAP.stops[route.a];
  const b = MAP.stops[route.b];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const off = route.lane * LANE;
  const start = STOP_R + 3;
  const usable = len - start * 2;
  const slot = (usable - GAP * (route.length - 1)) / route.length;
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const slots = [];
  for (let i = 0; i < route.length; i++) {
    const t = start + slot / 2 + i * (slot + GAP);
    slots.push({ x: a.x + ux * t + nx * off, y: a.y + uy * t + ny * off });
  }
  return {
    slots, slot, angle,
    mid: { x: (a.x + b.x) / 2 + nx * off, y: (a.y + b.y) / 2 + ny * off },
    from: { x: a.x + ux * start + nx * off, y: a.y + uy * start + ny * off },
    to: { x: b.x - ux * start + nx * off, y: b.y - uy * start + ny * off },
  };
}

useMap('nyc');

const Terrain = memo(function Terrain() {
  const coast = MAP.land.map((region) => region.d).join('');
  return (
    <g>
      <defs>
        <filter id="el-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.27  0 0 0 0 0.18  0 0 0 0.16 0" />
        </filter>
        <filter id="el-wash" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.006" numOctaves="3" seed="9" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.25  0 0 0 0 0.18  0 0 0 0 0.1  0 0 0 0.22 -0.04" />
        </filter>
        <filter id="el-shadow" x="-20%" y="-20%" width="140%" height="160%">
          <feDropShadow dx="1.5" dy="2.5" stdDeviation="0.6" floodColor="#2A1E12" floodOpacity="0.35" />
        </filter>
        <radialGradient id="el-sea" cx="50%" cy="45%" r="75%">
          <stop offset="0" stopColor="#AECBC6" />
          <stop offset="0.7" stopColor="#94B8B5" />
          <stop offset="1" stopColor="#7499A0" />
        </radialGradient>
        <pattern id="el-waves" width="46" height="22" patternUnits="userSpaceOnUse">
          <path d="M4 14q5-6 10 0t10 0" fill="none" stroke="#6F9EA6" strokeWidth="1.2" strokeLinecap="round" opacity=".45" />
          <path d="M27 5q5-6 10 0" fill="none" stroke="#6F9EA6" strokeWidth="1.2" strokeLinecap="round" opacity=".35" />
        </pattern>
        <clipPath id="el-land"><path d={coast} /></clipPath>
      </defs>
      <rect width={MAP.width} height={MAP.height} fill="url(#el-sea)" />
      <rect width={MAP.width} height={MAP.height} fill="url(#el-waves)" />
      {/* Hand-inked coastline: rings of shallower water, then an ink edge. */}
      <path d={coast} fill="none" stroke="#B6D9D4" strokeWidth="30" strokeLinejoin="round" opacity=".35" />
      <path d={coast} fill="none" stroke="#C3E1DA" strokeWidth="16" strokeLinejoin="round" opacity=".55" />
      <path d={coast} fill="none" stroke="#5E8F96" strokeWidth="7" strokeLinejoin="round" opacity=".35" />
      {MAP.land.map((region) => (
        <path key={region.id} d={region.d} fill={region.fill || LAND[region.id]} stroke="#6B5236" strokeWidth="1.6" strokeLinejoin="round" />
      ))}
      <g clipPath="url(#el-land)">
        <rect width={MAP.width} height={MAP.height} filter="url(#el-wash)" />
        {MAP.land.map((region) => (
          <path key={region.id} d={region.d} fill="none" stroke="#FFF8E4" strokeWidth="5" opacity=".5" transform="translate(1.5 2)" />
        ))}
        {MAP.parks.map((park) => (
          <path key={park.name} d={park.d} fill="#A8C07A" stroke="#6E8A48" strokeWidth="1.2" opacity=".9" />
        ))}
      </g>
      <rect width={MAP.width} height={MAP.height} filter="url(#el-grain)" style={{ mixBlendMode: 'multiply' }} />
      <WaterLabels />
      <RegionLabels />
      <Landmarks />
      <Cartouche />
      <Compass x={MAP.compass?.x ?? MAP.width - 108} y={MAP.compass?.y ?? MAP.height - 120} />
      <rect x="6" y="6" width={MAP.width - 12} height={MAP.height - 12} fill="none" stroke="#3A2E22" strokeWidth="3" rx="10" />
      <rect x="14" y="14" width={MAP.width - 28} height={MAP.height - 28} fill="none" stroke="#3A2E22" strokeWidth="1" rx="6" opacity=".6" />
    </g>
  );
});

function WaterLabels() {
  if (MAP.water) {
    return MAP.water.map((w) => (
      <text key={w.name} x={w.x} y={w.y} transform={`rotate(${w.rot} ${w.x} ${w.y})`} className="el-water">{w.name}</text>
    ));
  }
  const items = [
    ['Long Island Sound', 1100, 335, -14],
    ['Atlantic Ocean', 1290, 1172, -3],
    ['Hudson River', 592, 160, -64],
  ];
  return items.map(([text, x, y, rot]) => (
    <text key={text} x={x} y={y} transform={`rotate(${rot} ${x} ${y})`} className="el-water">{text}</text>
  ));
}

function RegionLabels() {
  if (MAP.id !== 'nyc') {
    return MAP.land.filter((r) => r.label && r.name).map((r) => (
      <text key={r.id} x={r.label.x} y={r.label.y} transform={`rotate(${r.label.rot || 0} ${r.label.x} ${r.label.y})`}
        className="el-region" style={r.label.size ? { fontSize: r.label.size } : undefined}>{r.name}</text>
    ));
  }
  const items = [
    ['New Jersey', 215, 420], ['Westchester', 760, 160, -10], ['Connecticut', 1450, 130],
    ['Long Island', 1380, 910], ['Brooklyn', 610, 985], ['Queens', 748, 806],
    ['The Bronx', 808, 352, -4, 26], ['Staten Island', 210, 1060],
  ];
  return items.map(([text, x, y, rot = 0, size]) => (
    <text key={text} x={x} y={y} transform={`rotate(${rot} ${x} ${y})`} className="el-region" style={size ? { fontSize: size } : undefined}>{text}</text>
  ));
}

const INK = '#3A2E22';

function Cartouche() {
  const at = MAP.cartouche || { x: 44, y: 40 };
  return (
    <g transform={`translate(${at.x} ${at.y})`} className="el-cartouche">
      <path d="M0 18Q0 0 18 0H352Q370 0 370 18V140Q370 158 352 158H18Q0 158 0 140Z" fill="#F6EBCF" stroke={INK} strokeWidth="2.5" />
      <path d="M10 24Q10 10 24 10H346Q360 10 360 24V134Q360 148 346 148H24Q10 148 10 134Z" fill="none" stroke={INK} strokeWidth="1" opacity=".55" />
      <text x="185" y="72" textAnchor="middle" className="el-title">{MAP.title}</text>
      <path d="M70 92H300" stroke="#C8412F" strokeWidth="2" />
      <path d="M180 92l5-5 5 5-5 5z" fill="#C8412F" />
      <text x="185" y="124" textAnchor="middle" className="el-subtitle">{MAP.subtitle}</text>
    </g>
  );
}

function Icon({ x, y, s = 1, children }) {
  return <g transform={`translate(${x} ${y}) scale(${s})`} fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity=".78">{children}</g>;
}

function Landmarks() {
  if (MAP.id !== 'nyc') return null;
  return (
    <g className="el-landmarks" pointerEvents="none">
      {/* Liberty on her island in the Upper Bay */}
      <Icon x={392} y={968} s={1.05}>
        <ellipse cx="0" cy="30" rx="20" ry="6" fill="#DCCFA8" />
        <path d="M-8 30L-6 4H6L8 30Z" fill="#9FC7B4" />
        <path d="M0 4V-8M-5-8H5M0-8L-4-14M0-8L4-14M0-8V-15" />
        <path d="M6 2L12-18" strokeWidth="2.4" /><path d="M10-22q2-6 4 0z" fill="#E9A23B" stroke="none" />
      </Icon>
      {/* Coney Island wonder wheel */}
      <Icon x={612} y={1150} s={0.95}>
        <circle r="20" fill="#F6EBCF" /><circle r="3" fill={INK} />
        {[0, 30, 60, 90, 120, 150].map((a) => <path key={a} d={`M${-20 * Math.cos(a * Math.PI / 180)} ${-20 * Math.sin(a * Math.PI / 180)}L${20 * Math.cos(a * Math.PI / 180)} ${20 * Math.sin(a * Math.PI / 180)}`} strokeWidth="1.2" />)}
        <path d="M-10 32L0 4 10 32" />
      </Icon>
      {/* A plane leaving JFK */}
      <Icon x={958} y={1036} s={1}>
        <path d="M-22 6L20-6Q28-8 26-2L-16 10Z" fill="#F6EBCF" />
        <path d="M2 0L-8 18H-2L10-2M-4 2L-12-12H-7L4-1M-18 8L-24-2H-20L-14 6" fill="#F6EBCF" />
      </Icon>
      {/* Boats on the Sound and the Atlantic */}
      <Icon x={1180} y={420} s={1.1}>
        <path d="M-16 8H16L11 15H-11Z" fill="#C8412F" /><path d="M0 8V-18L13 6Z" fill="#F6EBCF" /><path d="M-2 6L-12 6 -2-12Z" fill="#F6EBCF" />
      </Icon>
      <Icon x={1030} y={420} s={0.9}>
        <path d="M-16 8H16L11 15H-11Z" fill="#2F62B0" /><path d="M0 8V-18L13 6Z" fill="#F6EBCF" />
      </Icon>
      <Icon x={1420} y={1060} s={1.1}>
        <path d="M-30 6H30L22 16H-24Z" fill="#3A2E22" /><path d="M-18 6V-4H14V6" fill="#F6EBCF" /><path d="M-6-4V-14H4V-4" fill="#C8412F" />
        <path d="M8-18q6-6 12-2" strokeWidth="1.4" />
      </Icon>
      {/* Lighthouse at the mouth of the harbour */}
      <Icon x={336} y={1140} s={1}>
        <path d="M-7 22L-4-8H4L7 22Z" fill="#F6EBCF" /><path d="M-5 0H5M-6 10H6" stroke="#C8412F" strokeWidth="4" />
        <path d="M-6-8H6L0-16Z" fill={INK} /><path d="M8-12L26-18M8-10L26-4" strokeWidth="1.2" opacity=".7" />
      </Icon>
      {/* Midtown skyline */}
      <Icon x={594} y={626} s={0.7}>
        <path d="M-14 0V-26H-6V0M-4 0V-44L0-52 4-44V0M6 0V-20H14V0" fill="#F6EBCF" strokeWidth="1.6" />
      </Icon>
    </g>
  );
}

function Compass({ x, y }) {
  return (
    <g transform={`translate(${x} ${y})`} className="el-compass">
      <circle r="58" fill="#F6EBCF" stroke="#3A2E22" strokeWidth="2" opacity=".92" />
      <circle r="49" fill="none" stroke="#3A2E22" strokeWidth="1" strokeDasharray="2 5" />
      <path d="M0-48 9-9 48 0 9 9 0 48-9 9-48 0-9-9z" fill="#E9D5A6" stroke="#3A2E22" strokeWidth="1.5" />
      <path d="M0-48 9-9 0 0zM48 0 9 9 0 0zM0 48-9 9 0 0zM-48 0-9-9 0 0z" fill="#3A2E22" />
      <path d="M0-48 9-9 0 0z" fill="#C8412F" />
      <text y="-62" textAnchor="middle" className="el-compass-n">N</text>
    </g>
  );
}

function Slot({ x, y, w, angle, fill, stroke, dash }) {
  return (
    <rect
      x={x - w / 2} y={y - SLOT_H / 2} width={w} height={SLOT_H} rx="3.5"
      transform={`rotate(${angle} ${x} ${y})`}
      fill={fill} stroke={stroke} strokeWidth="1.8" strokeDasharray={dash}
    />
  );
}

function Car({ x, y, w, angle, player, delay, animate, from }) {
  const p = PLAYERS[player] || PLAYERS[0];
  const H = SLOT_H + 4;
  const L = w + 1;
  const left = x - L / 2;
  const top = y - H / 2;
  const vents = L > 30 ? 3 : 2;
  const ventW = Math.max(3, (L - 18 - (vents - 1) * 3) / vents);
  return (
    <motion.g
      // The whole train rolls in along the track from the first station and
      // stops with a small jolt, as if the couplings had just taken up.
      initial={animate ? { opacity: 0, x: from.x, y: from.y } : false}
      animate={animate ? { opacity: [0, 1, 1, 1], x: [from.x, from.x * 0.25, -from.x * 0.04, 0], y: [from.y, from.y * 0.25, -from.y * 0.04, 0] } : { opacity: 1, x: 0, y: 0 }}
      transition={animate ? { delay, duration: 1.05, times: [0, 0.55, 0.82, 1], ease: ['easeOut', 'easeOut', 'easeInOut'] } : undefined}
      style={{ transformOrigin: `${x}px ${y}px`, transformBox: 'view-box' }}
    >
      <g transform={`rotate(${angle} ${x} ${y})`}>
        <rect x={left + 1.5} y={top + 3.5} width={L} height={H} rx="5" fill="#2A1E12" opacity=".35" />
        {/* buffers: they meet the next car's, so a route reads as one coupled train */}
        <rect x={left - 2.5} y={y - 3.5} width={L + 5} height="7" rx="2" fill="#2C241B" />
        <rect x={left} y={top} width={L} height={H} rx="5" fill={`url(#el-car-${p.id})`} stroke="#2C241B" strokeWidth="1.6" />
        <rect x={left + 3} y={top + 2.6} width={L - 6} height="2" rx="1" fill="#FFFDF5" opacity=".55" />
        {Array.from({ length: vents }, (_, i) => (
          <rect key={i} x={left + 9 + i * (ventW + 3)} y={y - 2.5} width={ventW} height="5.5" rx="1.2" fill="#FFF3D6" stroke={p.dark} strokeWidth=".8" />
        ))}
      </g>
    </motion.g>
  );
}

const RouteSlots = memo(function RouteSlots({ claimed }) {
  return MAP.routes.map((route) => {
    if (claimed[route.id] !== undefined) return null;
    const g = GEOMETRY[route.id];
    const colour = CARD[route.color];
    return (
      <g key={route.id} filter="url(#el-shadow)">
        {route.ferry && (
          <line x1={g.from.x} y1={g.from.y} x2={g.to.x} y2={g.to.y} stroke="#F6EBCF" strokeWidth="26" strokeLinecap="round" opacity=".35" />
        )}
        {g.slots.map((s, i) => (
          <Slot key={i} x={s.x} y={s.y} w={g.slot} angle={g.angle} fill={colour.fill} stroke="#2C241B" dash={route.ferry ? '4 3' : undefined} />
        ))}
      </g>
    );
  });
});

export function Board({
  claims = {}, fresh = null, freshDelay = 0, highlight = null, focus = null, onSelect, selectable = null,
  ticketStops = null, className = '', blocked = null,
}) {
  const reduced = useReducedMotion();
  const claimed = useMemo(() => {
    const out = {};
    for (const [routeId, player] of Object.entries(claims)) out[routeId] = player;
    return out;
  }, [claims]);
  const marked = new Set(ticketStops || []);

  return (
    <svg className={`el-board ${className}`} viewBox={`0 0 ${MAP.width} ${MAP.height}`} role="img" aria-label="Ticket to Ride map of New York City and its neighbours">
      <defs>
        {PLAYERS.map((p) => (
          <linearGradient key={p.id} id={`el-car-${p.id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={p.fill} />
            <stop offset=".6" stopColor={p.fill} />
            <stop offset="1" stopColor={p.dark} />
          </linearGradient>
        ))}
      </defs>
      <Terrain map={MAP.id} />
      {selectable && (
        <g className="el-lit" pointerEvents="none">
          {MAP.routes.filter((route) => selectable.has(route.id) && claimed[route.id] === undefined).map((route) => {
            const g = GEOMETRY[route.id];
            return <line key={route.id} x1={g.from.x} y1={g.from.y} x2={g.to.x} y2={g.to.y} stroke="#FFF6D2" strokeWidth={route.pair ? 26 : 30} strokeLinecap="round" />;
          })}
        </g>
      )}
      <RouteSlots claimed={claimed} map={MAP.id} />
      {blocked && MAP.routes.filter((route) => blocked.has(route.id) && claimed[route.id] === undefined).map((route) => {
        const g = GEOMETRY[route.id];
        return <line key={route.id} x1={g.from.x} y1={g.from.y} x2={g.to.x} y2={g.to.y} stroke="#3A2E22" strokeWidth="4" strokeDasharray="2 6" strokeLinecap="round" opacity=".55" />;
      })}
      {Object.entries(claimed).map(([routeId, player]) => {
        const g = GEOMETRY[routeId];
        if (!g) return null;
        const animate = !reduced && fresh === routeId;
        // Double routes sit close together: a narrower band keeps the other track clear.
        const band = routeById[routeId]?.pair ? [9, 6, 3] : [17, 12, 6];
        return (
          <g key={routeId}>
            {animate && (
              <motion.line x1={g.from.x} y1={g.from.y} x2={g.to.x} y2={g.to.y} stroke={(PLAYERS[player] || PLAYERS[0]).fill}
                strokeWidth="26" strokeLinecap="round" fill="none" pointerEvents="none"
                initial={{ pathLength: 0, opacity: 0.9 }} animate={{ pathLength: 1, opacity: [0.9, 0.9, 0] }}
                transition={{ pathLength: { delay: freshDelay, duration: 0.6, ease: 'easeOut' }, opacity: { delay: freshDelay, duration: 1.4, times: [0, 0.6, 1] } }}
                style={{ filter: 'blur(5px)' }} />
            )}
            {/* A cream band with a dark edge under a claimed train, so it stands
                out from the coloured routes still open around it. */}
            <motion.g initial={animate ? { opacity: 0 } : false} animate={{ opacity: 1 }}
              transition={{ delay: animate ? freshDelay + 0.55 : 0, duration: 0.35 }} pointerEvents="none">
              <line x1={g.from.x} y1={g.from.y} x2={g.to.x} y2={g.to.y} stroke="#2C241B" strokeWidth={SLOT_H + band[0]} strokeLinecap="round" />
              <line x1={g.from.x} y1={g.from.y} x2={g.to.x} y2={g.to.y} stroke="#FFF7E0" strokeWidth={SLOT_H + band[1]} strokeLinecap="round" />
              <line x1={g.from.x} y1={g.from.y} x2={g.to.x} y2={g.to.y} stroke={(PLAYERS[player] || PLAYERS[0]).light} strokeWidth={SLOT_H + band[2]} strokeLinecap="round" opacity=".7" />
            </motion.g>
            <g filter="url(#el-shadow)">
              {g.slots.map((s, i) => (
                <Car key={i} x={s.x} y={s.y} w={g.slot} angle={g.angle} player={player} delay={animate ? freshDelay + 0.03 * (g.slots.length - 1 - i) : 0} animate={animate}
                  from={{ x: g.from.x - g.to.x, y: g.from.y - g.to.y }} />
              ))}
            </g>
            {/* On arrival: both stations ring out and sparks fly from the train. */}
            {animate && [g.from, g.to].map((pt, i) => (
              <g key={'ring' + i} pointerEvents="none">
                {[0, 0.18].map((lag) => (
                  <motion.circle key={lag} cx={pt.x} cy={pt.y} r="18" fill="none" stroke={(PLAYERS[player] || PLAYERS[0]).fill} strokeWidth="5"
                    initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: [0.5, 3.2], opacity: [0, 1, 0] }}
                    transition={{ delay: freshDelay + 0.7 + lag + i * 0.08, duration: 0.8, ease: 'easeOut' }}
                    style={{ transformOrigin: `${pt.x}px ${pt.y}px`, transformBox: 'view-box' }} />
                ))}
              </g>
            ))}
            {animate && Array.from({ length: 14 }, (_, i) => {
              const s0 = g.slots[i % g.slots.length];
              const a = (i / 14) * Math.PI * 2 + i;
              const d = 38 + (i % 4) * 14;
              const colour = i % 3 ? '#FFE7A8' : (PLAYERS[player] || PLAYERS[0]).light;
              return (
                <motion.circle key={'spark' + i} cx={s0.x} cy={s0.y} r={i % 2 ? 4 : 6} fill={colour} pointerEvents="none"
                  initial={{ x: 0, y: 0, opacity: 0 }} animate={{ x: Math.cos(a) * d, y: Math.sin(a) * d, opacity: [0, 1, 0] }}
                  transition={{ delay: freshDelay + 0.78, duration: 0.7, ease: 'easeOut' }} />
              );
            })}
          </g>
        );
      })}
      {highlight && [...highlight].map((routeId) => {
        const g = GEOMETRY[routeId];
        if (!g) return null;
        return (
          <motion.line
            key={'h' + routeId} x1={g.from.x} y1={g.from.y} x2={g.to.x} y2={g.to.y}
            stroke="#FFF7DC" strokeWidth="30" strokeLinecap="round" fill="none"
            initial={{ opacity: 0 }} animate={{ opacity: [0.25, 0.7, 0.25] }}
            transition={{ duration: 1.4, repeat: Infinity }}
            style={{ mixBlendMode: 'screen', pointerEvents: 'none' }}
          />
        );
      })}
      {Object.entries(MAP.stops).map(([id, stop]) => {
        const [dx, dy, anchor] = (MAP.labels || LABELS)[id] || [16, 5, 'start'];
        const active = marked.has(id);
        return (
          <g key={id} className={`el-stop${active ? ' is-ticket' : ''}`}>
            {active && (
              <motion.circle
                cx={stop.x} cy={stop.y} r={STOP_R + 10} fill="none" stroke="#C8412F" strokeWidth="4"
                animate={reduced ? undefined : { r: [STOP_R + 6, STOP_R + 14, STOP_R + 6] }}
                transition={{ duration: 1.8, repeat: Infinity }}
              />
            )}
            <circle cx={stop.x} cy={stop.y} r={STOP_R} fill="#FBF3DD" stroke="#3A2E22" strokeWidth="3.2" />
            <circle cx={stop.x} cy={stop.y} r="4.5" fill={active ? '#C8412F' : '#3A2E22'} />
            <text x={stop.x + dx} y={stop.y + dy} textAnchor={anchor} className="el-label">{stop.name}</text>
          </g>
        );
      })}
      {selectable && MAP.routes.map((route) => {
        if (claimed[route.id] !== undefined || !selectable.has(route.id)) return null;
        const g = GEOMETRY[route.id];
        return (
          <line
            key={'s' + route.id} x1={g.from.x} y1={g.from.y} x2={g.to.x} y2={g.to.y}
            stroke="transparent" strokeWidth={route.pair ? 22 : 34} strokeLinecap="round"
            className="el-hit is-open" role="button" aria-label={`Claim ${MAP.stops[route.a].name} to ${MAP.stops[route.b].name}`}
            onClick={() => onSelect?.(route.id)}
          />
        );
      })}
      {focus && GEOMETRY[focus] && (
        <circle cx={GEOMETRY[focus].mid.x} cy={GEOMETRY[focus].mid.y} r="40" fill="none" stroke="#C8412F" strokeWidth="5" strokeDasharray="8 7" pointerEvents="none">
          {!reduced && <animateTransform attributeName="transform" type="rotate" from={`0 ${GEOMETRY[focus].mid.x} ${GEOMETRY[focus].mid.y}`} to={`360 ${GEOMETRY[focus].mid.x} ${GEOMETRY[focus].mid.y}`} dur="6s" repeatCount="indefinite" />}
        </circle>
      )}
    </svg>
  );
}
