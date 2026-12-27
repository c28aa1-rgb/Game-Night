import { KittenLobby } from '../../exploding-kittens/look';
import { Landing, Opening, PhonePass, theme } from './entry';
import { createRoot } from 'react-dom/client';
import { useEffect, useState, useRef } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { PhoneStatus, page, tv, game, base, info, Poster, Rules, Timer, own, nameOf, Scores, Entrance } from './common';
import { timed } from './cues.mjs';
import AudioControls from './audio';
import Comedy, { CurtainCall } from '../../quiplash/game';
import Bureau from '../../secret-hitler/game';
import Dice from '../../liars-dice/game';
import Farkle, { FarkleWin } from '../../farkle/game';
import ExplodingKittens, { ExplodingKittensWin } from '../../exploding-kittens/game';
import Atlas from '../../dixit/game';

const Game = { 'liars-dice': Dice, 'quiplash': Comedy, 'secret-hitler': Bureau, 'dixit': Atlas, 'farkle': Farkle, 'exploding-kittens': ExplodingKittens }[game];
// These keep one board on screen all match, so pieces can move between turns.
const steady = game === 'farkle' || game === 'exploding-kittens';
const url = base + game + '/';
const api = document.documentElement.dataset.backend || '';
const code = new URL(location.href).searchParams.get('room')?.toUpperCase() || '';
const key = room => game + '.seat.' + room;
const tvKey = game + '.screen';
const root = document.getElementById('root');
const lastName = 'party.player';
// Every Game Night game shares this one, so a phone only types its name once.
const sharedName = 'arcade.name';
const toPlay = room => url + 'play/?room=' + encodeURIComponent(room);

if (page === 'start' && api) {
  fetch(api + '/healthz', { mode: 'no-cors', credentials: 'omit', cache: 'no-store', keepalive: true }).catch(() => {});
}

// Games whose rooms take an audience: watchers who vote but hold no seat.
const audience = game === 'quiplash';

function Join({ send }) {
  return <main className="join pass">
    <a className="back" href={base}>← Game Night</a>
    <PhonePass />
    <form onSubmit={async e => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target));
      if (e.nativeEvent.submitter?.value === 'audience') data.audience = true;
      const result = await send('join_game', data);
      if (!result?.playerId) return;
      localStorage.setItem(key(result.code), result.playerId);
      localStorage.setItem(lastName, data.name.trim());
      localStorage.setItem(sharedName, data.name.trim());
      history.replaceState(null, '', toPlay(result.code));
    }}>
      <label>Your name<input name="name" required maxLength="18" autoComplete="name" placeholder="Your name" defaultValue={localStorage.getItem(sharedName) || localStorage.getItem(lastName) || ''} /></label>
      <label>Room code<input name="code" required autoComplete="off" placeholder="ABCD" defaultValue={code} maxLength="4" pattern="[A-Za-z]{4}" /></label>
      <button className="primary">Join game</button>
      {audience && <button className="minor audience-join" value="audience">Join as audience</button>}
      {audience && <p className="audience-note">Full room or game already going? Join the audience and vote on every face-off.</p>}
    </form>
    <Rules />
  </main>;
}

function Lobby({ s, send }) {
  const left = s.min - s.players.length;
  const offline = s.players.some(p => !p.connected);
  const host = nameOf(s, s.host);
  const need = left > 0 ? 'Waiting for ' + left + ' more' : offline ? 'Waiting for offline players' : '';
  if (game === 'exploding-kittens') return <KittenLobby s={s} send={send} need={need} host={host} tv={tv}
    qr={[api, game, 'api', 'qr', s.code].join('/')} />;
  if (!tv && !own(s)) return <PhoneStatus
    title={s.watching ? 'You’re in the audience' : nameOf(s, s.me) + ', you’re in!'}
    note={s.watching ? 'You’ll vote on every face-off. Watch the TV for the first prompt.'
      : need || (host ? host + ' starts the game.' : 'Waiting for a host.')} />;
  return <div className="lobby">
    {tv && <section>
      <Poster />
      <div className="invite">
        <img alt="Scan to join this room" src={[api, game, 'api', 'qr', s.code].join('/')} />
        <div><div className="eyebrow">Scan to join</div><strong>{s.code}</strong><span>{audience ? 'One phone each · audience welcome' : 'One phone each'}</span></div>
      </div>
    </section>}
    <section className="roll">
      <div className="eyebrow">{info.range} · {info.length}</div>
      <h1>{tv ? theme.room : theme.seat}</h1>
      {!tv && <p>{info.tagline}</p>}
      <div className="roster">
        {s.players.map((p, i) => <Entrance type="pop" key={p.id}>
          <small>{String(i + 1).padStart(2,'0')}</small>
          <b>{p.name}</b><em>{!p.connected ? 'Away' : s.host === p.id ? 'Host' : s.me === p.id ? 'You' : ''}</em>
        </Entrance>)}
      </div>
      {s.crowd > 0 && <p className="crowd-count">+ {s.crowd} in the audience</p>}
      <Settings s={s} send={send} />
      {own(s) ? <>
        {offline && <p>Remove offline seats in Players or wait for them to return.</p>}
        <button className="primary" disabled={!!need} onClick={() => send('start')}>{need || 'Start game'}</button>
      </> : <p className="status">{need || (host ? host + ' starts the game' : 'Waiting for a host')}</p>}
    </section>
  </div>;
}

// Host settings such as starting dice: a stepper for the host, a note for everyone else.
function Settings({ s, send }) {
  if (!s.options) return null;

  return <div className="settings">{Object.entries(s.options).map(([key, option]) => {
    const value = s.settings?.[key] ?? option.value;
    return own(s) ? <div className="stepper" key={key}>
      <span>{option.label}</span>
      <button aria-label={'Fewer ' + option.label.toLowerCase()} disabled={value <= option.min} onClick={() => send('settings', { [key]: value - 1 })}>−</button>
      <b aria-live="polite">{value}</b>
      <button aria-label={'More ' + option.label.toLowerCase()} disabled={value >= option.max} onClick={() => send('settings', { [key]: value + 1 })}>+</button>
    </div> : <p className="setting" key={key}>{option.label}: <b>{value}</b></p>;
  })}</div>;
}

function Ending({ s, send }) {
  if (!tv) return <PhoneStatus title={s.winners.includes(s.me) ? 'You won!' : 'Game over'} note="See the final results on TV.">
    {own(s) && <button className="primary" onClick={() => send('lobby')}>Return to lobby</button>}
  </PhoneStatus>;
  const bureau = game === 'secret-hitler';
  const names = s.winners.map(id => nameOf(s, id));
  const title = bureau ? s.dark === 3 ? 'Blackout wins' : 'The Bureau wins' :
    names.length > 1 ? 'Shared victory' : names[0] + ' wins!';
  return <div className="ending">
    {game === 'liars-dice' ? <Dice s={s} /> : game === 'quiplash' ? <CurtainCall s={s} /> :
      game === 'farkle' ? <FarkleWin s={s} /> : game === 'exploding-kittens' ? <ExplodingKittensWin s={s} /> : <>
    <Entrance type="slam"><div className="eyebrow">{bureau ? 'Declassified' : 'Final scores'}</div>
      <h1>{title}</h1></Entrance>
    {bureau ? <>
      <p>{s.light} lit · {s.dark} dark</p>
      <div className="scorelist">{s.players.map(({ id, name }, i) =>
        <Entrance i={i} key={id} className={s.winners.includes(id) ? 'top' : ''}>
          <span>{name}</span><b>{s.spies.includes(id) ? 'Blackout' : 'Bureau'}</b>
        </Entrance>)}</div>
    </> : <Scores s={s} />}
    </>}
    <p>Use Game menu to return to the lobby or start fresh.</p>
  </div>;
}

function Room() {
  const [s, set] = useState(null);
  const [error, warn] = useState('');
  const [online, connect] = useState(false);
  const [ended, end] = useState(false);
  const [socket] = useState(() => window.io('/' + game, { autoConnect: false, transports: ['websocket', 'polling'], tryAllTransports: true }));
  const menu = useRef();
  const sound = useRef();
  async function send(event, data = {}) {
    warn('');
    try {
      if (!socket.connected) throw new Error();
      const reply = await socket.timeout(8000).emitWithAck(event, data);
      if (reply.error) warn(reply.error);
      if (tv && reply.key) {
        try { sessionStorage.setItem(tvKey, JSON.stringify(reply)); }
        catch { /* The room can run without reload recovery. */ }
      }
      return reply;
    } catch {
      warn('Connection interrupted. Try again.');
    }
  }
  useEffect(() => {
    const unbind = !tv && window.RoomControls.bind(socket, key);
    const stop = () => { set(null); end(true); socket.disconnect(); };
    socket.on('seat_taken', stop);
    socket.on('room_closed', stop);
    socket.on('disconnect', () => connect(false));
    socket.on('state', state => {
      set(state); warn('');
      // The TV remembers how far it has got through the prompt deck, so the
      // next room (tonight or another night) carries on without repeats.
      if (tv && state.deck) try { localStorage.setItem(game + '.deck', JSON.stringify(state.deck)); } catch { /* Session only. */ }
    });
    // Socket.IO stops retrying rejected namespaces. A screen opened while
    // the backend is updating must also recover when the new server arrives.
    let retry;
    socket.on('connect_error', err => {
      clearTimeout(retry);
      if (err.message === 'Invalid namespace') {
        warn('The server doesn’t have ' + info.title + ' yet. Retrying in 5 seconds…');
      } else {
        warn('The game server isn’t responding yet. Retrying…');
      }
      if (!socket.active) retry = setTimeout(() => socket.connect(), 5000);
    });
    socket.on('connect', async () => {
      clearTimeout(retry);
      connect(true);
      warn('');
      if (tv) {
        let resume;
        try { resume = JSON.parse(sessionStorage.getItem(tvKey)); }
        catch { /* Storage may be unavailable in an embedded TV browser. */ }
        let deck;
        try { deck = JSON.parse(localStorage.getItem(game + '.deck')); } catch { /* None yet. */ }
        const result = await send('screen', { ...(resume || {}), deck });
        if (result?.error && resume) {
          sessionStorage.removeItem(tvKey);
          await send('screen', { deck });
        }
      } else {
        const room = new URL(location.href).searchParams.get('room')?.toUpperCase();
        const playerId = localStorage.getItem(key(room));
        if (room && playerId) {
          const reply = await send('rejoin', { code: room, playerId });
          if (reply?.error) { localStorage.removeItem(key(room)); set(null); }
        }
      }
    });
    socket.connect();
    return () => { clearTimeout(retry); if (unbind) unbind(); socket.disconnect(); };
  }, []);
  useEffect(() => {
    if (menu.current) menu.current.actions = { lobby: () => send('lobby'), fresh: () => send('fresh') };
  }, [!!s]);
  // No confirmation needed in the menu unless a game is underway.
  useEffect(() => {
    if (menu.current) menu.current.active = !!s && s.phase !== 'lobby' && s.phase !== 'end';
  }, [s?.phase, !!s]);
  // A steady board only jumps to the top for a new player, not after each card.
  useEffect(() => { window.scrollTo(0, 0); }, [steady ? s?.phase + ':' + s?.active + ':' + s?.settings?.picking : s?.turn]);
  const picking = s?.phase === 'lobby' && s.settings?.picking;
  // Audience members vote through their own event; everything else is a move.
  const act = data => send(s.watching ? 'cheer' : 'act', { ...data, match: s.match, turn: s.turn });
  return <>
    {ended ? <main className="join"><h1>Session ended</h1><a href={url} className="primary">Back to {info.title}</a></main> :
      !s ? (tv ? <Opening message={error} /> : <Join send={send} />) :
      <>
        <header>
          <strong>{info.title}</strong><span className="room">{s.code}</span>
          {/* Farkle's countdown would give a roll away; Exploding Kittens shows its own. */}
          {s.remaining != null && !steady && <Timer key={s.turn} remaining={s.remaining}
            onSecond={game === 'quiplash' && timed(s) ? seconds => sound.current?.tick(s, seconds) : null} />}
          {tv && <AudioControls s={online ? s : null} sound={sound} />}
          <Rules />
          {tv && <game-menu ref={menu} />}
        </header>
        <main className={'phase ' + (picking ? 'picking' : s.phase)}>
          <motion.div key={steady && s.phase !== 'end' ? s.match : s.match + ':' + s.turn} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .24 }}>
            {s.phase === 'lobby' ? <Lobby s={s} send={send} /> : s.phase === 'end' ? <Ending s={s} send={send} /> :
              <Game s={s} act={act} />}
          </motion.div>
        </main>
      </>}
    {!ended && (!tv || s) && (error || !online) && <div role="alert">{error || 'Connecting…'}</div>}
  </>;
}

if (page === 'start' && code) location.replace(toPlay(code));
else createRoot(root).render(<MotionConfig reducedMotion="user">{page === 'start' ? <Landing url={url} toPlay={toPlay} /> : <Room />}</MotionConfig>);
