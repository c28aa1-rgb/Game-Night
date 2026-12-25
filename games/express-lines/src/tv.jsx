import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { Board, GEOMETRY, MAP, MAP_CHOICES, routeById, useMap } from './board';
import { CARD, PLAYERS } from './palette';
import { Card, Celebration, TICKET_BY_ID, TicketCard, claimSeats, describe, nameOf, routeName, seatOf, ticketName, useRoomSocket } from './shared';
import * as sfx from './sfx';

const CODE_KEY = 'express-lines.tv';

// The board fills a 1424×1080 frame. The camera pushes in on a route as it
// is claimed, then pulls back out.
const FRAME = { w: 1424, h: 1080 };
const ZOOM_IN = 0.65;
function cameraOn(routeId) {
  const g = GEOMETRY[routeId];
  const route = routeById[routeId];
  const s = Math.max(1.5, Math.min(2.3, 2.5 - route.length * 0.16));
  // Maps that aren't the frame's shape are centred in it, with sea around.
  const f = Math.min(FRAME.w / MAP.width, FRAME.h / MAP.height);
  const px = (FRAME.w - MAP.width * f) / 2 + g.mid.x * f;
  const py = (FRAME.h - MAP.height * f) / 2 + g.mid.y * f;
  const clamp = (v, size) => Math.min(0, Math.max(size - size * s, v));
  return { scale: s, x: clamp(FRAME.w / 2 - px * s, FRAME.w), y: clamp(FRAME.h / 2 - py * s, FRAME.h) };
}

function useStageScale() {
  const [k, setK] = useState(1);
  useEffect(() => {
    const fit = () => setK(Math.min(window.innerWidth / 1920, window.innerHeight / 1080));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return k;
}

function App() {
  const [state, setState] = useState(null);
  const [join, setJoin] = useState(null);
  const [sound, setSound] = useState(false);
  const [toast, setToast] = useState(null);
  const [fresh, setFresh] = useState(null);
  const [camera, setCamera] = useState(null);
  const [celebrate, setCelebrate] = useState(null);
  const reduced = useReducedMotion();
  const seen = useRef(0);
  const k = useStageScale();
  useMap(state?.map);

  const { connected, emit } = useRoomSocket((packet) => {
    if (packet.state) setState(packet.state);
    if (packet.newRoom) sessionStorage.setItem(CODE_KEY, packet.newRoom);
  });

  useEffect(() => {
    if (!connected) return;
    emit('register_tv', { code: sessionStorage.getItem(CODE_KEY) || '' }).then((res) => {
      if (res.code) sessionStorage.setItem(CODE_KEY, res.code);
    });
  }, [connected]);

  useEffect(() => {
    if (!state?.code) return;
    fetch(`/express-lines/api/join-info?code=${encodeURIComponent(state.code)}`)
      .then((r) => r.json()).then(setJoin).catch(() => setJoin(null));
  }, [state?.code]);

  const actions = {
    lobby: () => emit('end_game').then((r) => { if (r.error) throw new Error(r.error); }),
    fresh: () => emit('new_room').then((r) => { if (r.error) throw new Error(r.error); sessionStorage.setItem(CODE_KEY, r.code); }),
  };

  // No sound gate: start the audio straight away where the browser allows it,
  // otherwise on the first click, tap or key press anywhere on the TV.
  useEffect(() => {
    const on = () => { sfx.unlock(); setSound(true); };
    sfx.unlock();
    if (sfx.running()) { setSound(true); return; }
    const t = setTimeout(() => { if (sfx.running()) setSound(true); }, 400);
    const events = ['pointerdown', 'keydown', 'touchstart'];
    events.forEach((e) => window.addEventListener(e, on, { once: true, passive: true }));
    return () => { clearTimeout(t); events.forEach((e) => window.removeEventListener(e, on)); };
  }, []);

  // Lobby music only while people are gathering.
  const phase = state?.phase || 'lobby';
  useEffect(() => {
    if (!sound) return;
    if (phase === 'lobby') window.LobbyMusic?.start({ key: 'express-lines' });
    else window.LobbyMusic?.stop();
  }, [phase, sound]);

  // Turn engine events into sound, toasts and the claim animation.
  const events = state?.game?.events || [];
  useEffect(() => {
    const latest = events.at(-1)?.n || 0;
    if (latest < seen.current) seen.current = 0;
    const fresh = events.filter((e) => e.n > seen.current);
    seen.current = latest;
    if (!state?.game || !fresh.length || fresh.length > 6) return;
    for (const e of fresh) {
      const text = describe(state, e);
      if (e.kind === 'claim') {
        const route = routeById[e.route];
        const zoom = reduced ? 0 : ZOOM_IN * 1000;
        const landed = zoom + sfx.clackTime(route.length) * 1000;
        const scored = fresh.filter((x) => x.kind === 'ticket_scored' && x.player === e.player);
        setFresh(e.route);
        if (!reduced) {
          setCamera({ ...cameraOn(e.route), n: e.n });
          setTimeout(() => setCamera((c) => (c?.n === e.n ? null : c)), landed + 1500);
        }
        setTimeout(() => sfx.clacks(route.length), zoom);
        if (scored.length) {
          setTimeout(() => setCelebrate({ n: e.n, player: e.player, points: scored.reduce((sum, x) => sum + x.points, 0), count: scored.length, tickets: scored.map((x) => x.ticket).filter(Boolean) }), landed + 1300);
        }
        setTimeout(() => (scored.length ? sfx.ticketDone() : sfx.chime(route.length)), landed);
        if (route.length >= 5) setTimeout(() => sfx.whistle(), landed + 700);
        const { parts, points } = summarise([e, ...scored]);
        setToast({ n: e.n, parts, player: e.player, points });
      } else if (e.kind === 'ticket_scored') {
        // A claim announces its own tickets; this is a ticket kept already connected.
        if (!fresh.some((x) => x.kind === 'claim')) {
          setCelebrate({ n: e.n, player: e.player, points: e.points, count: 1, tickets: e.ticket ? [e.ticket] : [] });
        }
      } else if (e.kind === 'turn') {
        // Say what the last player did, unless a claim already said it.
        const turns = turnsOf(events.filter((x) => x.n <= e.n));
        const done = turns.at(-2);
        if (done && !done.moves.some((m) => m.kind === 'claim') && !fresh.some((x) => x.kind === 'last_round')) {
          const { parts } = summarise(done.moves);
          setToast({ n: e.n, parts, player: done.player });
        }
        // After a claim, wait for the train to arrive and the chime to ring.
        const claim = fresh.find((x) => x.kind === 'claim');
        const scoredToo = fresh.some((x) => x.kind === 'ticket_scored');
        const wait = claim
          ? (reduced ? 0 : ZOOM_IN * 1000) + sfx.clackTime(routeById[claim.route].length) * 1000 + (scoredToo ? 4200 : routeById[claim.route].length >= 5 ? 2400 : 1500)
          : scoredToo ? 3200 : 350;
        setTimeout(() => sfx.turnChange(), wait);
      } else if (e.kind === 'draw') {
        sfx.flick(e.card);
      } else if (e.kind === 'tickets_drawn' || e.kind === 'tickets_kept') {
        sfx.paper(e.kind === 'tickets_drawn' ? 3 : 2);
      } else if (e.kind === 'last_round') {
        sfx.bell();
        setToast({ n: e.n, text, player: e.player, alert: true });
      } else if (e.kind === 'game_over') {
        setTimeout(() => sfx.fanfare(), 600);
      } else if (e.kind === 'market_reset' || e.kind === 'first_turn') {
        if (e.kind === 'first_turn') sfx.whistle();
        else sfx.paper(5);
        setToast({ n: e.n, text, player: e.player });
      }
    }
  }, [events.at(-1)?.n]);

  useEffect(() => {
    if (!celebrate) return;
    sfx.celebrate();
    const t = setTimeout(() => setCelebrate(null), 3400);
    return () => clearTimeout(t);
  }, [celebrate?.n]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.alert ? 6000 : 4200);
    return () => clearTimeout(t);
  }, [toast?.n]);

  const claims = useMemo(() => claimSeats(state), [state?.game?.claims, state?.players]);
  const blocked = useMemo(() => new Set(state?.game?.blocked || []), [state?.game?.blocked]);
  const result = state?.game?.result;

  return (
    <MotionConfig reducedMotion="user">
      <div className="tv" style={{ '--k': k }}>
        <div className="tv__stage">
          <div className="tv__board">
            <motion.div className="tv__camera"
              animate={camera ? { x: camera.x, y: camera.y, scale: camera.scale } : { x: 0, y: 0, scale: 1 }}
              transition={{ duration: camera ? ZOOM_IN : 0.9, ease: [0.45, 0, 0.2, 1] }}>
            <Board
              claims={claims}
              fresh={fresh}
              freshDelay={reduced ? 0 : ZOOM_IN}
              blocked={blocked}
              highlight={result ? new Set(result.rows.filter((r) => r.bonus).flatMap((r) => r.longestRoutes)) : null}
            />
            </motion.div>
            <AnimatePresence>
              {toast && !celebrate && <Toast key={toast.n} toast={toast} state={state} />}
            </AnimatePresence>
            <AnimatePresence>
              {celebrate && (
                <Celebration key={celebrate.n} seat={seatOf(state.players.find((p) => p.id === celebrate.player))}
                  title={celebrate.tickets?.length === 1
                    ? `${nameOf(state, celebrate.player)} connected ${ticketName(celebrate.tickets[0])}!`
                    : `${nameOf(state, celebrate.player)} connected ${celebrate.count > 1 ? `${celebrate.count} tickets` : 'a ticket'}!`}
                  sub={celebrate.tickets?.length > 1 ? celebrate.tickets.map(ticketName).join(' · ') : undefined}
                  ticket={celebrate.tickets?.[0] && TICKET_BY_ID[celebrate.tickets[0]] ? <TicketCard ticket={TICKET_BY_ID[celebrate.tickets[0]]} /> : null}
                  points={celebrate.points} />
              )}
            </AnimatePresence>
          </div>
          <aside className="tv__side">
            <header className="tv__bar">
              <span className="tv__code" aria-label={`Room code ${state?.code || ''}`}>
                <small>Room</small>{state?.code || '····'}
              </span>
              <game-menu actions={actions} active={!!state && state.phase !== 'lobby' && state.phase !== 'game_over'} />
            </header>
            {phase === 'lobby' && <Lobby state={state} join={join} />}
            {phase !== 'lobby' && state?.game && <Table state={state} />}
          </aside>
          <AnimatePresence>{result && <Results key="results" state={state} />}</AnimatePresence>
          {!connected && <div className="tv__offline" role="status">Reconnecting to the room…</div>}
        </div>
      </div>
    </MotionConfig>
  );
}

// Group the move log into turns: each starts when a player is handed the
// turn, and collects what they did with it.
const MOVES = ['draw', 'claim', 'tickets_drawn', 'tickets_kept', 'ticket_scored'];
function turnsOf(events) {
  const turns = [];
  let current = null;
  for (const e of events) {
    if (e.kind === 'first_turn' || e.kind === 'turn') {
      current = { player: e.player, n: e.n, moves: [] };
      turns.push(current);
    } else if (current && MOVES.includes(e.kind) && e.player === current.player) {
      current.moves.push(e);
    }
  }
  return turns;
}

// A finished turn in a few words, with card swatches: "took Red and a pile card".
function summarise(moves) {
  const scored = moves.filter((m) => m.kind === 'ticket_scored');
  const points = scored.reduce((sum, m) => sum + m.points, 0) || null;
  const named = scored.length === 1 && ticketName(scored[0].ticket);
  const connected = scored.length ? ` and connected ${named || (scored.length === 1 ? 'a ticket' : `${scored.length} tickets`)}` : '';
  const claim = moves.find((m) => m.kind === 'claim');
  if (claim) {
    const route = routeById[claim.route];
    return { parts: ['claimed ', <b key="r">{routeName(route)}</b>, connected || ` with ${route.length} ${route.length === 1 ? 'car' : 'cars'}`], points };
  }
  const kept = moves.find((m) => m.kind === 'tickets_kept');
  if (kept) return { parts: [`kept ${kept.count} new ${kept.count === 1 ? 'ticket' : 'tickets'}${connected}`], points };
  if (moves.some((m) => m.kind === 'tickets_drawn')) return { parts: ['is choosing new tickets'] };
  const draws = moves.filter((m) => m.kind === 'draw');
  if (!draws.length) return { parts: ['passed'] };
  const parts = ['took '];
  const face = draws.filter((d) => d.card);
  const blind = draws.length - face.length;
  face.forEach((d, i) => {
    if (i) parts.push(' and ');
    parts.push(<Swatch key={d.n} colour={d.card} />);
  });
  if (blind) parts.push(`${face.length ? ' and ' : ''}${blind === 1 ? 'a card' : `${blind} cards`} from the pile`);
  return { parts };
}

function Swatch({ colour }) {
  const card = CARD[colour];
  return <span className={`tv-swatch is-${colour}`} style={{ '--card': card.fill, '--card-ink': card.ink }}>{card.name}</span>;
}

// What the player on turn has done so far, line by line.
function moveLine(e) {
  if (e.kind === 'draw') return e.card ? <>Took <Swatch colour={e.card} /> from the row</> : <>Drew a card from the pile</>;
  if (e.kind === 'tickets_drawn') return <>Looking at {e.count || 3} new tickets</>;
  if (e.kind === 'tickets_kept') return <>Kept {e.count} {e.count === 1 ? 'ticket' : 'tickets'}</>;
  if (e.kind === 'claim') return <>Claimed {routeName(routeById[e.route])}</>;
  if (e.kind === 'ticket_scored') return <>Connected {ticketName(e.ticket) ? <b>{ticketName(e.ticket)}</b> : 'a ticket'} <b className="tv-turn__points">+{e.points}</b></>;
  return null;
}

function Toast({ toast, state }) {
  const player = state.players.find((p) => p.id === toast.player);
  const seat = seatOf(player);
  return (
    <motion.div
      className={`tv-toast${toast.alert ? ' is-alert' : ''}`}
      style={{ '--seat': seat.fill, '--seat-dark': seat.dark }}
      initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -30, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 28 }}
      role="status"
    >
      {player && <i className="tv-toast__seat" aria-hidden="true" />}
      <span>{toast.parts ? <><b className="tv-toast__who">{player?.name}</b> {toast.parts}</> : toast.text}</span>
      {toast.points ? <b className="tv-toast__points">+{toast.points}</b> : null}
    </motion.div>
  );
}

// The short address players can type: the Game Night home page, where
// Join a room takes any code.
function siteOf(url) {
  try {
    const link = new URL(url);
    return (link.host + link.pathname.replace(/\/(?:express-lines|j)\/.*$/, '')).replace(/\/$/, '');
  } catch {
    return 'the Game Night site';
  }
}

function Lobby({ state, join }) {
  const players = state?.players || [];
  const host = players.find((p) => p.isHost);
  return (
    <div className="tv-lobby">
      <h1 className="tv-lobby__title">All aboard</h1>
      <p className="tv-lobby__lede">Claim rail lines across the city, connect your tickets and run the longest line.</p>
      <div className="tv-join">
        {join?.qr ? <img src={join.qr} alt="QR code to join on a phone" /> : <div className="tv-join__qr" />}
        {join ? (
          <div className="tv-join__how">
            <p>Scan to join, or go to</p>
            <b className="tv-join__url">{siteOf(join.url).split(/(?=\/)/).map((part) => <span key={part}>{part}</span>)}</b>
            <p>and enter the code</p>
          </div>
        ) : (
          <p className="tv-join__how">Getting the join link ready…</p>
        )}
        <b className="tv-join__code">{state?.code}</b>
      </div>
      <ul className="tv-roster" aria-label="Players">
        {PLAYERS.map((seat) => {
          const player = players.find((p) => p.seat === seat.id);
          return (
            <motion.li key={seat.id} layout className={player ? 'is-in' : ''} style={{ '--seat': seat.fill, '--seat-dark': seat.dark }}>
              <svg viewBox="0 0 60 26" aria-hidden="true"><rect x="2" y="3" width="56" height="18" rx="4" /><circle cx="14" cy="23" r="3" /><circle cx="46" cy="23" r="3" /></svg>
              <span>{player ? player.name : 'Open seat'}</span>
              {player?.isHost && <small>Host</small>}
            </motion.li>
          );
        })}
      </ul>
      <p className="tv-lobby__map">Map: <b>{MAP_CHOICES.find((m) => m.id === state?.map)?.name || 'New York'}</b>
        {host ? <small> · {host.name} can change it</small> : null}</p>
      <p className="tv-lobby__hint">
        {players.length < 2 ? 'Two to five players. Each one needs a phone.'
          : `${host?.name || 'The host'} starts the game from their phone.`}
      </p>
    </div>
  );
}

function Table({ state }) {
  const g = state.game;
  const order = g.players;
  const current = state.players.find((p) => p.id === g.turnPlayer);
  const seat = seatOf(current);
  const setup = g.phase === 'setup';
  const turns = turnsOf(g.events);
  const now = turns.at(-1)?.player === g.turnPlayer ? turns.at(-1).moves : [];
  const recent = turns.slice(0, -1).filter((t) => t.moves.length).slice(-4).reverse();
  return (
    <div className="tv-table">
      {setup ? (
        <div className="tv-turn is-setup">
          <h2>Choosing tickets</h2>
          <p>Everyone keeps at least two of their three destination tickets.</p>
        </div>
      ) : (
        <motion.div key={g.turnPlayer + (g.phase === 'over')} className="tv-turn" style={{ '--seat': seat.fill, '--seat-dark': seat.dark }}
          initial={{ x: 30, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
          <h2>{g.phase === 'over' ? 'End of the line' : `${current?.name || 'Someone'}’s turn`}</h2>
          {g.phase === 'over' ? <p>Final scores are in.</p>
            : now.length ? (
              <ul className="tv-turn__moves">
                <AnimatePresence initial={false}>
                  {now.map((e) => (
                    <motion.li key={e.n} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>{moveLine(e)}</motion.li>
                  ))}
                </AnimatePresence>
                {g.drawn && <li className="is-next">Now taking a second card…</li>}
              </ul>
            ) : <p>Draw two cards, claim a route or take tickets</p>}
          {g.finalTurns !== null && g.phase !== 'over' && <span className="tv-turn__last">Last round · {g.finalTurns} {g.finalTurns === 1 ? 'turn' : 'turns'} left</span>}
        </motion.div>
      )}
      <ol className="tv-players">
        {order.map((p) => {
          const player = state.players.find((x) => x.id === p.id);
          const s = seatOf(player);
          const active = !setup && g.turnPlayer === p.id && g.phase !== 'over';
          return (
            <motion.li key={p.id} layout className={`${active ? 'is-turn' : ''}${player?.connected ? '' : ' is-away'}`} style={{ '--seat': s.fill, '--seat-dark': s.dark, '--seat-light': s.light }}>
              <span className="tv-players__chip" aria-hidden="true" />
              <span className="tv-players__name">{player?.name || '—'}{!player?.connected && <small>away</small>}</span>
              <motion.b className="tv-players__score" key={p.score} initial={{ scale: 1.6, color: '#FFFFFF' }} animate={{ scale: 1, color: '#FFE7A8' }}>{p.score}</motion.b>
              <span className="tv-players__stats">
                <span title="Cars left"><CarGlyph />{p.cars}</span>
                <span title="Cards in hand"><CardGlyph />{p.cards}</span>
                <span title="Tickets">{setup && p.choosing ? 'choosing…' : <><TicketGlyph />{p.tickets}</>}</span>
              </span>
              <span className="tv-players__cars" aria-hidden="true"><i style={{ width: `${(p.cars / 45) * 100}%` }} /></span>
            </motion.li>
          );
        })}
      </ol>
      <section className="tv-market" aria-label="Face-up cards">
        <div className="tv-market__row">
          <AnimatePresence mode="popLayout" initial={false}>
            {g.market.map((card, i) => (
              <motion.div key={`${i}-${card}-${g.deckCount}`} initial={{ rotateY: 90, opacity: 0 }} animate={{ rotateY: 0, opacity: 1 }} exit={{ y: -40, opacity: 0 }} transition={{ duration: 0.35 }}>
                {card ? <Card colour={card} /> : <div className="el-card is-empty" />}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        <div className="tv-market__piles">
          <div className="tv-pile"><span className="tv-pile__stack" />{g.deckCount}<small>cards in the pile</small></div>
          <div className="tv-pile is-tickets"><span className="tv-pile__stack" />{g.ticketCount}<small>tickets left</small></div>
        </div>
      </section>
      <section className="tv-recent" aria-label="Recent turns">
        <h3>Recent turns</h3>
        <ul>
          <AnimatePresence initial={false}>
            {recent.map((t) => {
              const who = state.players.find((p) => p.id === t.player);
              const s = seatOf(who);
              const { parts, points } = summarise(t.moves);
              return (
                <motion.li key={t.n} layout initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                  style={{ '--seat': s.fill, '--seat-dark': s.dark }}>
                  <i aria-hidden="true" />
                  <span><b>{who?.name || 'Someone'}</b> {parts}</span>
                  {points ? <em>+{points}</em> : null}
                </motion.li>
              );
            })}
          </AnimatePresence>
          {!recent.length && <li className="is-empty">Each finished turn shows up here.</li>}
        </ul>
      </section>
    </div>
  );
}

const CarGlyph = () => <svg viewBox="0 0 24 14" aria-hidden="true"><rect x="1" y="1" width="22" height="9" rx="2" /><circle cx="6" cy="12" r="2" /><circle cx="18" cy="12" r="2" /></svg>;
const CardGlyph = () => <svg viewBox="0 0 16 22" aria-hidden="true"><rect x="1" y="1" width="14" height="20" rx="3" /></svg>;
const TicketGlyph = () => <svg viewBox="0 0 24 16" aria-hidden="true"><path d="M1 3h22v3a2 2 0 0 0 0 4v3H1v-3a2 2 0 0 0 0-4z" /></svg>;

// Final scoring, revealed one column at a time like a departure board.
function Results({ state }) {
  const { rows, winners } = state.game.result;
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timers = [1, 2, 3, 4].map((s) => setTimeout(() => { setStep(s); sfx.tally(s); }, 900 + s * 1300));
    return () => timers.forEach(clearTimeout);
  }, []);
  const winnerNames = winners.map((id) => nameOf(state, id)).join(' and ');
  const sorted = step >= 4 ? rows.slice().sort((a, b) => b.total - a.total) : rows;
  return (
    <motion.div className="tv-results" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="tv-results__card">
        <h2>{step >= 4 ? `${winnerNames} ${winners.length > 1 ? 'share the win' : 'wins'}` : 'Counting the tickets'}</h2>
        <table>
          <thead>
            <tr><th scope="col">Player</th><th scope="col">Connected</th><th scope="col">Missed</th><th scope="col">Longest line</th><th scope="col">Total</th></tr>
          </thead>
          <tbody>
            {sorted.map((row) => {
              const player = state.players.find((p) => p.id === row.id);
              const seat = seatOf(player);
              const win = step >= 4 && winners.includes(row.id);
              return (
                <motion.tr key={row.id} layout className={win ? 'is-winner' : ''} style={{ '--seat': seat.fill, '--seat-dark': seat.dark }}>
                  <th scope="row"><i aria-hidden="true" />{player?.name}</th>
                  <td>{step >= 1 ? (
                    <span className="tv-results__tickets">
                      <b>+{row.ticketPoints}</b>
                      <small>{row.completed} of {row.tickets.length} tickets</small>
                    </span>
                  ) : '·'}</td>
                  <td>{step >= 2 ? (
                    <span className="tv-results__tickets">
                      <b className={row.missedPoints ? 'is-neg' : ''}>{row.missedPoints ? `−${row.missedPoints}` : '0'}</b>
                      <small>{row.tickets.length - row.completed} unfinished</small>
                    </span>
                  ) : '·'}</td>
                  <td>{step >= 3 ? (row.bonus ? <span className="tv-results__bonus">+10 <small>{row.longest} cars</small></span> : <small>{row.longest} cars</small>) : '·'}</td>
                  <td className="tv-results__total">{step >= 4 ? row.total : '·'}</td>
                </motion.tr>
              );
            })}
          </tbody>
        </table>
        <p>The glowing track on the map is the longest continuous line. The host can go back to the lobby for a rematch.</p>
      </div>
    </motion.div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
