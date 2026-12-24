import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Board, routeById } from './board';
import { CARD, COLORS, PLAYERS } from './palette';
import {
  Card, Celebration, SHARED_NAME, STORE_KEY, TicketCard, claimSeats, nameOf, routeName, seatOf, useRoomSocket,
} from './shared';
import * as sfx from './sfx';

const HAND_ORDER = [...COLORS, 'express'];

function loadSeat() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch { return null; }
}

// The same payment rule the server uses, so the phone can offer only real choices.
function paymentOptions(hand, route) {
  const colours = route.color === 'gray' ? COLORS : [route.color];
  const out = [];
  for (const colour of colours) {
    const own = Math.min(hand[colour] || 0, route.length);
    const express = route.length - own;
    if (own > 0 && express <= (hand.express || 0)) out.push({ colour, cards: own, express });
  }
  if ((hand.express || 0) >= route.length) out.push({ colour: 'express', cards: 0, express: route.length });
  return out.sort((a, b) => a.express - b.express);
}

function buzz(pattern) {
  try { navigator.vibrate?.(pattern); } catch { /* not supported */ }
}

function App() {
  const params = new URLSearchParams(location.search);
  const [state, setState] = useState(null);
  const [mine, setMine] = useState(null);
  const [me, setMe] = useState(loadSeat);
  const [notice, setNotice] = useState(null);
  const { connected, emit } = useRoomSocket((packet) => {
    if (packet.state) setState(packet.state);
    if (packet.mine) setMine(packet.mine);
    if (packet.newRoom || packet.kicked) {
      localStorage.removeItem(STORE_KEY);
      setMe(null); setState(null); setMine(null);
      setNotice(packet.kicked ? 'The host removed you from the room.' : 'The host opened a new room. Join with the new code on the TV.');
    }
    if (packet.seatTaken) {
      setMe(null); setState(null); setMine(null);
      setNotice(`${packet.seatTaken.name} is playing on another device now.`);
    }
  });

  // Rejoin a stored seat after a refresh or a dropped connection.
  // A code in the link that isn't the stored room means a new game: forget
  // the old seat and join this one, rather than waiting on a seat in a room
  // the phone isn't going to.
  useEffect(() => {
    if (!connected || !me) return;
    const room = params.get('room');
    if (room && room.toUpperCase() !== me.code) {
      localStorage.removeItem(STORE_KEY);
      setMe(null);
      return;
    }
    emit('rejoin', { code: me.code, playerId: me.playerId }).then((res) => {
      if (res.error) { localStorage.removeItem(STORE_KEY); setMe(null); setNotice(res.error); }
    });
  }, [connected, me?.code]);

  // If the seat still hasn't come back after a few seconds, show the join
  // form instead of "Finding your seat…" forever.
  const seated = !!me && !!state && state.players.some((p) => p.id === me.playerId);
  useEffect(() => {
    if (!connected || !me || seated) return;
    const timer = setTimeout(() => {
      localStorage.removeItem(STORE_KEY);
      setMe(null);
      setNotice('Your seat wasn’t found. Join again with the code on the TV.');
    }, 7000);
    return () => clearTimeout(timer);
  }, [connected, me, seated]);

  async function join(name, code) {
    sfx.unlock();
    const res = await emit('join_game', { name, code });
    if (res.error) return res.error;
    const seat = { code: res.code, playerId: res.playerId };
    localStorage.setItem(STORE_KEY, JSON.stringify(seat));
    localStorage.setItem(SHARED_NAME, name);
    setMe(seat);
    setNotice(null);
    history.replaceState(null, '', location.pathname);
    return null;
  }

  const inRoom = me && state && state.players.some((p) => p.id === me.playerId);
  const player = inRoom ? state.players.find((p) => p.id === me.playerId) : null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="ph" style={player ? { '--seat': seatOf(player).fill, '--seat-dark': seatOf(player).dark, '--seat-light': seatOf(player).light } : undefined}>
        {!inRoom && <Join onJoin={join} notice={notice} initialCode={params.get('room') || me?.code || ''} waiting={!!me && connected} />}
        {inRoom && state.phase === 'lobby' && <Lobby state={state} player={player} emit={emit} />}
        {inRoom && state.phase !== 'lobby' && state.game && mine?.game && <Game state={state} mine={mine} player={player} emit={emit} />}
        {!connected && <div className="ph-offline" role="status">Reconnecting…</div>}
      </div>
    </MotionConfig>
  );
}

function Join({ onJoin, notice, initialCode, waiting }) {
  const [name, setName] = useState(() => localStorage.getItem(SHARED_NAME) || '');
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  if (waiting) return <div className="ph-center"><p className="ph-quiet">Finding your seat…</p></div>;
  return (
    <form className="ph-join" onSubmit={async (event) => {
      event.preventDefault();
      setBusy(true);
      setError(await onJoin(name.trim(), code.trim()));
      setBusy(false);
    }}>
      <a className="ph-back" href="/">← Game Night</a>
      <svg className="ph-join__art" viewBox="0 0 220 70" aria-hidden="true">
        <path d="M6 52 Q60 10 110 36 T214 20" fill="none" stroke="#2C241B" strokeWidth="3" strokeDasharray="14 6" />
        {[[6, 52], [110, 36], [214, 20]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="6" fill="#F6EBCF" stroke="#2C241B" strokeWidth="3" />)}
      </svg>
      <h1>Ticket to Ride</h1>
      <p className="ph-join__lede">Join the game on the TV.</p>
      {notice && <p className="ph-note" role="status">{notice}</p>}
      <label>Your name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={16} autoComplete="nickname" required /></label>
      <label>Room code<input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={8} autoCapitalize="characters" autoComplete="off" required /></label>
      {error && <p className="ph-error" role="alert">{error}</p>}
      <button className="ph-btn is-primary" disabled={busy || !name.trim() || !code.trim()}>{busy ? 'Joining…' : 'Join the game'}</button>
    </form>
  );
}

function Lobby({ state, player, emit }) {
  const [error, setError] = useState(null);
  const run = async (event, payload) => { const res = await emit(event, payload); setError(res.error || null); };
  return (
    <div className="ph-lobby">
      <header className="ph-lobby__head">
        <h1>Hi, {player.name}</h1>
        <p>Pick a colour for your trains.</p>
      </header>
      <div className="ph-seats" role="radiogroup" aria-label="Train colour">
        {PLAYERS.map((seat) => {
          const owner = state.players.find((p) => p.seat === seat.id);
          const mineSeat = owner?.id === player.id;
          return (
            <button key={seat.id} type="button" role="radio" aria-checked={mineSeat} disabled={owner && !mineSeat}
              className={`ph-seat${mineSeat ? ' is-mine' : ''}`} style={{ '--seat': seat.fill, '--seat-dark': seat.dark }}
              onClick={() => { sfx.flick(); run('pick_seat', { seat: seat.id }); }}>
              <svg viewBox="0 0 60 30" aria-hidden="true"><rect x="2" y="4" width="56" height="18" rx="4" /><rect x="8" y="8" width="10" height="7" rx="1.5" fill="rgba(255,255,255,.6)" /><rect x="24" y="8" width="10" height="7" rx="1.5" fill="rgba(255,255,255,.6)" /><rect x="40" y="8" width="10" height="7" rx="1.5" fill="rgba(255,255,255,.6)" /><circle cx="14" cy="25" r="3.5" /><circle cx="46" cy="25" r="3.5" /></svg>
              <span>{seat.name}</span>
              <small>{mineSeat ? 'Yours' : owner ? owner.name : 'Open'}</small>
            </button>
          );
        })}
      </div>
      <ul className="ph-lobby__players" aria-label="Players in the room">
        {state.players.map((p) => <li key={p.id} style={{ '--seat': seatOf(p).fill }}>{p.name}{p.isHost && <small> · host</small>}</li>)}
      </ul>
      {error && <p className="ph-error" role="alert">{error}</p>}
      {player.isHost ? (
        <button className="ph-btn is-primary" disabled={state.players.length < 2} onClick={() => { sfx.unlock(); run('start_game'); }}>
          {state.players.length < 2 ? 'Waiting for one more player' : `Start with ${state.players.length} players`}
        </button>
      ) : <p className="ph-quiet">The host starts the game when everyone is in.</p>}
    </div>
  );
}

function Game({ state, mine, player, emit }) {
  const g = state.game;
  const view = mine.game;
  const [tab, setTab] = useState('map');
  const [route, setRoute] = useState(null);
  const [error, setError] = useState(null);
  const [zoom, setZoom] = useState(2);
  const [cheer, setCheer] = useState(null);
  useEffect(() => {
    if (!cheer) return;
    const t = setTimeout(() => setCheer(null), 3000);
    return () => clearTimeout(t);
  }, [cheer?.n]);
  const lastTurn = useRef(view.myTurn);
  const seenPrivate = useRef(view.events.at(-1)?.n || 0);

  // A nudge when it becomes your turn, and a chime when a ticket connects.
  useEffect(() => {
    if (view.myTurn && !lastTurn.current) { sfx.turn(); buzz([40, 60, 40]); }
    lastTurn.current = view.myTurn;
    if (!view.myTurn) setRoute(null);
  }, [view.myTurn]);
  useEffect(() => {
    const fresh = view.events.filter((e) => e.n > seenPrivate.current);
    seenPrivate.current = view.events.at(-1)?.n || seenPrivate.current;
    const done = fresh.filter((e) => e.kind === 'ticket_done');
    if (done.length) {
      // Wait for the cars to land, then celebrate the ticket.
      setTimeout(() => { setCheer({ n: done[0].n, ticket: done[0].ticket }); sfx.celebrate(); buzz([30, 60, 120]); }, 900);
    }
  }, [view.events.at(-1)?.n]);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(t);
  }, [error]);

  async function run(event, payload) {
    const res = await emit(event, payload);
    if (res.error) { setError(res.error); sfx.miss(); buzz(120); return false; }
    return true;
  }

  function pickRoute(id) {
    setRoute(id);
    sfx.flick();
  }
  function closeRoute() {
    setRoute(null);
  }

  const claims = useMemo(() => claimSeats(state), [g.claims, state.players]);
  const blocked = useMemo(() => new Set(g.blocked || []), [g.blocked]);
  const selectable = useMemo(() => new Set(view.canClaim), [view.canClaim]);
  const ticketStops = useMemo(() => view.tickets.filter((t) => !t.complete).flatMap((t) => [t.a, t.b]), [view.tickets]);
  const me = g.players[view.seat];
  const current = state.players.find((p) => p.id === g.turnPlayer);
  const handCount = HAND_ORDER.reduce((sum, c) => sum + (view.hand[c] || 0), 0);

  const status = g.phase === 'over' ? 'Game over'
    : g.phase === 'setup' ? (view.offer.length ? 'Choose your tickets' : 'Waiting for the others to choose')
    : view.myTurn ? (g.drawn ? 'Take one more card' : 'Your turn')
    : `${current?.name || 'Someone'}’s turn`;

  return (
    <div className="ph-game">
      <AnimatePresence>
        {cheer && view.tickets.some((t) => t.id === cheer.ticket) && (() => {
          const ticket = view.tickets.find((t) => t.id === cheer.ticket);
          return (
            <Celebration key={cheer.n} seat={seatOf(player)} title="Ticket connected!"
              sub="Its points are on the board." points={ticket.points}
              ticket={<TicketCard ticket={ticket} />} />
          );
        })()}
      </AnimatePresence>
      <header className="ph-top">
        <span className="ph-top__chip" aria-hidden="true" />
        <div className="ph-top__who">
          <b>{player.name}</b>
          <span className={view.myTurn ? 'is-turn' : ''}>{status}</span>
        </div>
        <dl className="ph-top__stats">
          <div><dt>Points</dt><dd>{me.score}</dd></div>
          <div><dt>Cars</dt><dd>{me.cars}</dd></div>
        </dl>
        {player.isHost && <HostMenu state={state} emit={emit} setError={setError} />}
      </header>
      {g.finalTurns !== null && g.phase === 'play' && (
        <p className="ph-banner" role="status">Last round: {g.finalTurns} {g.finalTurns === 1 ? 'turn' : 'turns'} left in the game</p>
      )}

      <nav className="ph-tabs" aria-label="View">
        <button aria-pressed={tab === 'map'} onClick={() => setTab('map')}>Map</button>
        <button aria-pressed={tab === 'tickets'} onClick={() => setTab('tickets')}>
          Tickets <small>{view.tickets.filter((t) => t.complete).length}/{view.tickets.length}</small>
        </button>
      </nav>

      <main className="ph-main">
        {tab === 'map' ? (
          <MapView zoom={zoom} setZoom={setZoom} claims={claims} blocked={blocked} selectable={view.myTurn && !g.drawn ? selectable : null}
            onSelect={pickRoute} ticketStops={ticketStops} focus={route} />
        ) : (
          <div className="ph-ticketlist">
            {view.tickets.length ? view.tickets.slice().sort((a, b) => a.complete - b.complete || b.points - a.points)
              .map((t) => <TicketCard key={t.id} ticket={t} complete={t.complete} />)
              : <p className="ph-quiet">Your tickets appear here once you keep them.</p>}
            <p className="ph-quiet">A ticket scores its points the moment you connect it. Unfinished tickets subtract theirs at the end.</p>
          </div>
        )}
      </main>

      <section className="ph-tray" aria-label="Your cards and moves">
        <div className="ph-hand" aria-label={`Your hand, ${handCount} cards`}>
          {HAND_ORDER.filter((c) => view.hand[c]).map((c) => (
            <motion.div key={c} layout initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
              <Card colour={c} count={view.hand[c]} small />
            </motion.div>
          ))}
          {!handCount && <p className="ph-quiet">No cards yet</p>}
        </div>
        {g.phase === 'play' && view.myTurn && (
          <div className="ph-moves">
            <div className="ph-market" aria-label="Face-up cards">
              {g.market.map((c, i) => {
                const blockedExpress = c === 'express' && g.drawn;
                return c ? (
                  <Card key={`${i}-${c}`} colour={c} small disabled={blockedExpress}
                    label={`Take the face-up ${CARD[c].name} card`}
                    onClick={() => { sfx.flick(); buzz(15); run('draw_market', { slot: i }); }} />
                ) : <div key={i} className="el-card is-small is-empty" />;
              })}
              <button type="button" className="ph-deck" disabled={!g.deckCount} onClick={() => { sfx.flick(); buzz(15); run('draw_deck'); }}>
                <span aria-hidden="true" />Draw from the pile
              </button>
            </div>
            {!g.drawn && (
              <div className="ph-moves__row">
                <p className="ph-hint">{view.canClaim.length ? 'Or tap a lit route on the map to claim it.' : 'You can’t pay for any open route yet.'}</p>
                <button type="button" className="ph-btn is-small" disabled={!view.canTickets} onClick={async () => { sfx.paper(3); await run('draw_tickets'); }}>New tickets</button>
                {view.canPass && <button type="button" className="ph-btn is-small" onClick={() => run('pass_turn')}>Pass</button>}
              </div>
            )}
          </div>
        )}
        {g.phase === 'over' && <MyResult state={state} id={player.id} />}
      </section>

      <AnimatePresence>
        {route && view.myTurn && (
          <RouteSheet key={route} route={routeById[route]} hand={view.hand} carsLeft={me.cars}
            onClose={closeRoute}
            onPay={async (colour) => {
              if (await run('claim_route', { route, colour })) { sfx.clacks(routeById[route].length); buzz([20, 40, 20, 40, 20]); setRoute(null); }
            }} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {view.offer.length > 0 && (
          <TicketChooser key={view.offer.map((t) => t.id).join()} offer={view.offer} minKeep={view.minKeep} setup={g.phase === 'setup'}
            onKeep={async (keep) => { if (await run('keep_tickets', { keep })) sfx.paper(keep.length); }} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {error && <motion.p className="ph-toast" role="alert" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}>{error}</motion.p>}
      </AnimatePresence>
    </div>
  );
}

// The board is wider than a phone, so it scrolls; three zoom stops keep it simple.
function MapView({ zoom, setZoom, focus, ...board }) {
  const scroller = useRef(null);
  const ratio = useRef({ x: 0.4, y: 0.55 });
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const el = scroller.current;
      if (!el) return;
      const { x, y } = ratio.current;
      el.scrollLeft = x * el.scrollWidth - el.clientWidth / 2;
      el.scrollTop = y * el.scrollHeight - el.clientHeight / 2;
    });
    return () => cancelAnimationFrame(frame);
  }, [zoom]);
  function remember() {
    const el = scroller.current;
    if (!el.scrollWidth) return;
    ratio.current = { x: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth, y: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight };
  }
  return (
    <div className="ph-map">
      <div className="ph-map__scroll" ref={scroller} onScroll={remember}>
        <div className="ph-map__inner" style={{ width: `${zoom * 100}%` }}>
          <Board {...board} focus={focus} />
        </div>
      </div>
      <div className="ph-map__zoom" role="group" aria-label="Zoom">
        {[1, 2, 3].map((z) => <button key={z} type="button" aria-pressed={zoom === z} onClick={() => setZoom(z)}>{z}×</button>)}
      </div>
    </div>
  );
}

function describeRoute(route) {
  const cars = route.length === 1 ? 'car' : 'cars';
  const kind = route.color === 'gray' ? `${route.length} ${cars} of any one colour` : `${route.length} ${CARD[route.color].name.toLowerCase()} ${cars}`;
  return `${kind}${route.ferry ? ' across the water' : ''}`;
}

function RouteSheet({ route, hand, carsLeft, onClose, onPay }) {
  const options = paymentOptions(hand, route);
  const [busy, setBusy] = useState(false);
  return (
    <motion.div className="ph-sheet" role="dialog" aria-label={`Claim ${routeName(route)}`}
      initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 420, damping: 38 }}>
      <div className="ph-sheet__head">
        <div>
          <h2>{routeName(route)}</h2>
          <p>{describeRoute(route)}</p>
        </div>
        <button type="button" className="ph-sheet__close" onClick={onClose} aria-label="Close">×</button>
      </div>
      <p className="ph-sheet__sub">Pay with</p>
      <div className="ph-pay">
        {options.map((o) => (
          <button key={o.colour} type="button" className="ph-pay__option" disabled={busy}
            onClick={async () => { setBusy(true); await onPay(o.colour); setBusy(false); }}>
            <span className="ph-pay__cards">
              {o.cards > 0 && <Card colour={o.colour} count={o.cards} small />}
              {o.express > 0 && <Card colour="express" count={o.express} small />}
            </span>
            <span>{o.colour === 'express' ? `${o.express} Express` : `${o.cards} ${CARD[o.colour].name}${o.express ? ` + ${o.express} Express` : ''}`}</span>
          </button>
        ))}
      </div>
      <p className="ph-quiet">{carsLeft - route.length} cars left after this.</p>
    </motion.div>
  );
}

function TicketChooser({ offer, minKeep, setup, onKeep }) {
  const [keep, setKeep] = useState(() => new Set(offer.map((t) => t.id)));
  const [busy, setBusy] = useState(false);
  const toggle = (id) => {
    sfx.flick();
    setKeep((prev) => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  };
  return (
    <motion.div className="ph-chooser" role="dialog" aria-label="Choose destination tickets" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="ph-chooser__card">
        <h2>{setup ? 'Your first tickets' : 'New tickets'}</h2>
        <p>Keep at least {minKeep}. Connect the two stops with your own trains by the end to score the points. Any you miss count against you.</p>
        <div className="ph-chooser__list">
          {offer.map((t, i) => (
            <motion.div key={t.id} initial={{ y: 30, opacity: 0, rotate: -2 }} animate={{ y: 0, opacity: 1, rotate: 0 }} transition={{ delay: 0.08 * i }}>
              <TicketCard ticket={t} selected={keep.has(t.id)} onClick={() => toggle(t.id)} />
            </motion.div>
          ))}
        </div>
        <button className="ph-btn is-primary" disabled={busy || keep.size < minKeep}
          onClick={async () => { setBusy(true); await onKeep([...keep]); setBusy(false); }}>
          {keep.size < minKeep ? `Pick ${minKeep - keep.size} more` : `Keep ${keep.size} ${keep.size === 1 ? 'ticket' : 'tickets'}`}
        </button>
      </div>
    </motion.div>
  );
}

function HostMenu({ state, emit, setError }) {
  const [open, setOpen] = useState(false);
  const g = state.game;
  const turnAway = g.phase === 'play' && !state.players.find((p) => p.id === g.turnPlayer)?.connected;
  const setupAway = g.phase === 'setup' && g.players.some((p) => p.choosing && !state.players.find((x) => x.id === p.id)?.connected);
  const act = async (event) => { setOpen(false); const res = await emit(event); if (res.error) setError(res.error); };
  return (
    <div className="ph-host">
      <button type="button" className="ph-host__btn" aria-expanded={open} aria-label="Host options" onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
      </button>
      {open && (
        <div className="ph-host__menu" role="menu">
          {(turnAway || setupAway) && <button role="menuitem" onClick={() => act('skip_turn')}>{setupAway ? 'Choose tickets for absent players' : `Skip ${nameOf(state, g.turnPlayer)}’s turn`}</button>}
          <button role="menuitem" onClick={() => { if (confirm('End this game and go back to the lobby?')) act('end_game'); else setOpen(false); }}>Back to the lobby</button>
        </div>
      )}
    </div>
  );
}

function MyResult({ state, id }) {
  const { rows, winners } = state.game.result;
  const row = rows.find((r) => r.id === id);
  const rank = rows.slice().sort((a, b) => b.total - a.total).findIndex((r) => r.id === id) + 1;
  return (
    <div className="ph-result">
      <h2>{winners.includes(id) ? 'You win!' : `You finished ${['first', 'second', 'third', 'fourth', 'fifth'][rank - 1]}`}</h2>
      <dl>
        <div><dt>Tickets connected</dt><dd>+{row.ticketPoints}</dd></div>
        <div><dt>Tickets missed</dt><dd>{row.missedPoints ? `−${row.missedPoints}` : '0'}</dd></div>
        <div><dt>Longest line</dt><dd>{row.bonus ? '+10' : '—'}</dd></div>
        <div className="is-total"><dt>Total</dt><dd>{row.total}</dd></div>
      </dl>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
