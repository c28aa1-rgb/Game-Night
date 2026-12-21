import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Board, MAP, routeById } from './board';
import { CARD, PLAYERS } from './palette';
import { Card, claimSeats, describe, nameOf, routeName, seatOf, useRoomSocket } from './shared';
import * as sfx from './sfx';

const CODE_KEY = 'express-lines.tv';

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
  const seen = useRef(0);
  const k = useStageScale();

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
        setFresh(e.route);
        sfx.clacks(route.length);
        setTimeout(() => sfx.chime(e.points), 140 * route.length + 120);
        if (route.length >= 5) setTimeout(() => sfx.whistle(), 140 * route.length + 500);
        setToast({ n: e.n, text, player: e.player, points: e.points });
      } else if (e.kind === 'draw') {
        sfx.flick();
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
            <Board
              claims={claims}
              fresh={fresh}
              blocked={blocked}
              focus={state?.preview?.route}
              highlight={result ? new Set(result.rows.filter((r) => r.bonus).flatMap((r) => r.longestRoutes)) : null}
            />
            <AnimatePresence>
              {toast && <Toast key={toast.n} toast={toast} state={state} />}
            </AnimatePresence>
          </div>
          <aside className="tv__side">
            <header className="tv__bar">
              <span className="tv__code" aria-label={`Room code ${state?.code || ''}`}>
                <small>Room</small>{state?.code || '····'}
              </span>
              <game-menu actions={actions} />
            </header>
            {phase === 'lobby' && <Lobby state={state} join={join} />}
            {phase !== 'lobby' && state?.game && <Table state={state} />}
          </aside>
          <AnimatePresence>{result && <Results key="results" state={state} />}</AnimatePresence>
          {!sound && (
            <button className="tv__gate" type="button" onClick={() => { sfx.unlock(); sfx.chime(); setSound(true); }}>
              <span>Ticket to Ride</span>
              <b>Turn on sound</b>
              <small>The TV plays the station chimes and the train whistles.</small>
            </button>
          )}
          {!connected && <div className="tv__offline" role="status">Reconnecting to the room…</div>}
        </div>
      </div>
    </MotionConfig>
  );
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
      <span>{toast.text}</span>
      {toast.points ? <b>+{toast.points}</b> : null}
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
  const ticker = g.events.filter((e) => ['claim', 'tickets_kept', 'last_round'].includes(e.kind)).slice(-5).reverse();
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
          <p>{g.phase === 'over' ? 'Final scores are in.'
            : g.drawn ? 'Taking a second card' : 'Draw two cards, claim a route or take tickets'}</p>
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
              <motion.b className="tv-players__score" key={p.routePoints} initial={{ scale: 1.5 }} animate={{ scale: 1 }}>{p.routePoints}</motion.b>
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
      <ul className="tv-ticker" aria-label="Recent moves">
        <AnimatePresence initial={false}>
          {ticker.map((e) => (
            <motion.li key={e.n} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0 }}>
              {describe(state, e)}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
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
            <tr><th scope="col">Player</th><th scope="col">Routes</th><th scope="col">Tickets</th><th scope="col">Longest line</th><th scope="col">Total</th></tr>
          </thead>
          <tbody>
            {sorted.map((row) => {
              const player = state.players.find((p) => p.id === row.id);
              const seat = seatOf(player);
              const win = step >= 4 && winners.includes(row.id);
              return (
                <motion.tr key={row.id} layout className={win ? 'is-winner' : ''} style={{ '--seat': seat.fill, '--seat-dark': seat.dark }}>
                  <th scope="row"><i aria-hidden="true" />{player?.name}</th>
                  <td>{step >= 1 ? row.routePoints : '·'}</td>
                  <td>{step >= 2 ? (
                    <span className="tv-results__tickets">
                      <b className={row.ticketPoints < 0 ? 'is-neg' : ''}>{row.ticketPoints > 0 ? '+' : ''}{row.ticketPoints}</b>
                      <small>{row.completed} of {row.tickets.length} connected</small>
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
