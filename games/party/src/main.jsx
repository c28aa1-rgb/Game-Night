import { createRoot } from 'react-dom/client';
import { useEffect, useState, useRef } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { page, tv, game, base, info, Poster, Rules, Timer, own, nameOf, Scores, Entrance } from './common';
import Comedy from '../../quiplash/game';
import Bureau from '../../secret-hitler/game';
import Atlas from '../../dixit/game';

const Game = { 'quiplash': Comedy, 'secret-hitler': Bureau, 'dixit': Atlas }[game];
const url = base + game + '/';
const api = document.documentElement.dataset.backend || '';
const code = new URL(location.href).searchParams.get('room')?.toUpperCase() || '';
const key = room => game + '.seat.' + room;
const tvKey = game + '.screen';
const root = document.getElementById('root');
const lastName = 'party.player';
const toPlay = room => url + 'play/?room=' + encodeURIComponent(room);

function Landing() {
  return <main className="landing">
    <div className="hero">
      <a className="back" href={base}>← Game Night</a>
      <Entrance><h1 className="sr">{info.title}</h1><Poster /></Entrance>
      <div className="facts">{info.range} <span>✦</span> {info.length}</div>
    </div>
    <Entrance className="ticket" i={3}>
      <div className="eyebrow">House rules</div><h2>{info.tagline}</h2>
      <a className="primary" href={url + 'tv/'}>Host on TV <span>→</span></a>
      <form className="code" onSubmit={e => { e.preventDefault(); location.assign(toPlay(e.target.room.value.toUpperCase())); }}>
        <input name="room" aria-label="Room code" placeholder="Room code" required maxLength="4" pattern="[A-Za-z]{4}" autoComplete="off" />
        <button>Join</button>
      </form>
      <div className="links"><Rules /><button className="minor" data-tv-guide>TV setup</button></div>
    </Entrance>
  </main>;
}

function Join({ send }) {
  return <main className="join">
    <a className="back" href={base}>← Game Night</a>
    <Poster />
    <form onSubmit={async e => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target));
      const result = await send('join_game', data);
      if (!result?.playerId) return;
      localStorage.setItem(key(result.code), result.playerId);
      localStorage.setItem(lastName, data.name.trim());
      history.replaceState(null, '', toPlay(result.code));
    }}>
      <label>Your name<input name="name" required maxLength="18" autoComplete="name" placeholder="Your name" defaultValue={localStorage.getItem(lastName) || ''} /></label>
      <label>Room code<input name="code" required autoComplete="off" placeholder="ABCD" defaultValue={code} maxLength="4" pattern="[A-Za-z]{4}" /></label>
      <button className="primary">Join game</button>
    </form>
    <Rules />
  </main>;
}

function Lobby({ s, send }) {
  const left = s.min - s.players.length;
  const offline = s.players.some(p => !p.connected);
  const host = nameOf(s, s.host);
  const need = left > 0 ? 'Waiting for ' + left + ' more' : offline ? 'Waiting for offline players' : '';
  return <div className="lobby">
    {tv && <section>
      <Poster />
      <div className="invite">
        <img alt="Scan to join this room" src={api + '/' + game + '/api/qr/' + s.code} />
        <div><div className="eyebrow">Scan to join</div><strong>{s.code}</strong><span>One phone each</span></div>
      </div>
    </section>}
    <section className="roll">
      <div className="eyebrow">{info.range} · {info.length}</div>
      <h1>{tv ? 'Who’s in?' : 'You’re in!'}</h1>
      {!tv && <p>{info.tagline}</p>}
      <div className="roster">
        {s.players.map((p, i) => <Entrance type="pop" key={p.id}>
          <small>{String(i + 1).padStart(2,'0')}</small>
          <b>{p.name}</b><em>{!p.connected ? 'Away' : s.host === p.id ? 'Host' : s.me === p.id ? 'You' : ''}</em>
        </Entrance>)}
      </div>
      {own(s) ? <>
        {offline && <p>Remove offline seats in Players or wait for them to return.</p>}
        <button className="primary" disabled={!!need} onClick={() => send('start')}>{need || 'Start game'}</button>
      </> : <p className="status">{need || (host ? host + ' starts the game' : 'Waiting for a host')}</p>}
    </section>
  </div>;
}

function Ending({ s, send }) {
  const bureau = game === 'secret-hitler';
  const names = s.winners.map(id => nameOf(s, id));
  const title = bureau ? s.dark === 3 ? 'Blackout wins' : 'The Bureau wins' :
    names.length > 1 ? 'Shared victory' : names[0] + ' wins!';
  return <div className="ending">
    <Entrance type="slam"><div className="eyebrow">{bureau ? 'Declassified' : 'Final scores'}</div>
      <h1>{title}</h1></Entrance>
    {bureau ? <>
      <p>{s.light} lit · {s.dark} dark</p>
      <div className="scorelist">{s.players.map(({ id, name }, i) =>
        <Entrance i={i} key={id} className={s.winners.includes(id) ? 'top' : ''}>
          <span>{name}</span><b>{s.spies.includes(id) ? 'Blackout' : 'Bureau'}</b>
        </Entrance>)}</div>
    </> : <Scores s={s} />}
    {own(s) && <button className="primary" onClick={() => send('lobby')}>Return to lobby</button>}
    {tv && <p>Use Game menu to return to the lobby or start fresh.</p>}
  </div>;
}

function Room() {
  const [s, set] = useState(null);
  const [error, warn] = useState('');
  const [online, connect] = useState(false);
  const [ended, end] = useState(false);
  const [socket] = useState(() => window.io('/' + game, { autoConnect: false }));
  const menu = useRef();
  async function send(event, data = {}) {
    warn('');
    try {
      if (!socket.connected) throw new Error();
      const reply = await socket.timeout(8000).emitWithAck(event, data);
      if (reply.error) warn(reply.error);
      if (tv && reply.key) sessionStorage.setItem(tvKey, JSON.stringify(reply));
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
    socket.on('state', state => { set(state); warn(''); });
    socket.on('connect_error', () => warn('Waiting for the game server…'));
    socket.on('connect', async () => {
      connect(true);
      warn('');
      if (tv) {
        const resume = sessionStorage.getItem(tvKey);
        const result = await send('screen', resume ? JSON.parse(resume) : {});
        if (result?.error && resume) {
          sessionStorage.removeItem(tvKey);
          await send('screen');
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
    return () => { if (unbind) unbind(); socket.disconnect(); };
  }, []);
  useEffect(() => {
    if (menu.current) menu.current.actions = { lobby: () => send('lobby'), fresh: () => send('fresh') };
  }, [!!s]);
  useEffect(() => { window.scrollTo(0, 0); }, [s?.turn]);
  const act = data => send('act', { ...data, match: s.match, turn: s.turn });
  return <>
    {ended ? <main className="join"><h1>Session ended</h1><a href={url} className="primary">Back to {info.title}</a></main> :
      !s ? (tv ? <main className="join"><Poster /><p>Opening the room…</p><button className="minor" onClick={() => location.reload()}>Retry</button></main> : <Join send={send} />) :
      <>
        <header>
          <strong>{info.title}</strong><span className="room">{s.code}</span>
          {s.remaining != null && <Timer key={s.turn} remaining={s.remaining} />}
          <Rules />
          {tv && <game-menu ref={menu} />}
        </header>
        <main className={'phase ' + s.phase}>
          <motion.div key={s.match + ':' + s.turn} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .24 }}>
            {s.phase === 'lobby' ? <Lobby s={s} send={send} /> : s.phase === 'end' ? <Ending s={s} send={send} /> :
              <Game s={s} act={act} />}
          </motion.div>
        </main>
      </>}
    {!ended && (error || !online) && <div role="alert">{error || 'Connecting…'}</div>}
  </>;
}

if (page === 'start' && code) location.replace(toPlay(code));
else createRoot(root).render(<MotionConfig reducedMotion="user">{page === 'start' ? <Landing /> : <Room />}</MotionConfig>);
