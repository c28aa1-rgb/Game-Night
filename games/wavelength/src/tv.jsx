import { useScreenSound } from '../../party/src/useScreenSound';
import { React, Ends, Mascot, SpectrumArc, useRoomSocket, readRoomFromUrl, scoreWords, teamName, useEffect, useRef, useState } from './shared.jsx';
import { createRoot } from 'react-dom/client';

// Show only the Game Night home address: its Join a room takes any code.
function siteOf(url) {
  try {
    const link = new URL(url);
    return (link.host + link.pathname.replace(/\/(?:wavelength|j)(?:\/.*)?$/, '')).replace(/\/$/, '');
  } catch {
    return '';
  }
}

const CONFETTI = Array.from({ length: 72 }, (_, index) => ({
  id: index,
  left: (index * 37) % 100,
  delay: -((index * 83) % 2200),
  duration: 2200 + ((index * 97) % 1900),
  drift: ((index % 9) - 4) * 18,
  colour: ['#e97257', '#f4c85a', '#6cc0d4', '#47799e', '#fffaf1'][index % 5],
}));

function App() {
  const [state, setState] = useState(null);
  const [notice, setNotice] = useState('Opening a room…');
  const [soundOn, setSoundOn] = useState(() => window.WavelengthSFX?.enabled ?? true);
  const effects = useScreenSound(window.WavelengthSFX, soundOn, setSoundOn);
  const [result, setResult] = useState(null);
  const last = useRef({ phase: null, marker: null, prompt: null, seats: null });
  const { connected, emit } = useRoomSocket(({ state: next }) => next && setState(next));

  useEffect(() => {
    if (!connected) return;
    const code = readRoomFromUrl();
    (async () => {
      const response = code ? await emit('watch_room', { code }) : await emit('create_room');
      if (response.error) setNotice(response.error);
      if (response.code) {
        window.history.replaceState({}, '', `/wavelength/tv?room=${response.code}`);

      }
    })();
  }, [connected]);

  const [join, setJoin] = useState(null);
  useEffect(() => {
    if (!state?.code) return;
    fetch(`/wavelength/api/join-info?code=${encodeURIComponent(state.code)}`)
      .then((response) => response.json()).then(setJoin).catch(() => setJoin(null));
  }, [state?.code]);

  useEffect(() => {
    if (state && soundOn) window.WavelengthSFX?.lobby(state.phase === 'lobby');
  }, [state?.phase, soundOn, effects.active]);

  const revealedResult = state?.phase === 'reveal' ? state.reveal : null;
  const resultSignature = revealedResult
    ? `${state.code}:${state.turn}:${revealedResult.team}:${revealedResult.targetIndex}:${revealedResult.points}`
    : null;
  useEffect(() => {
    if (!revealedResult || !resultSignature) { setResult(null); return undefined; }
    const delay = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 940;
    const timer = setTimeout(() => {
      setResult(revealedResult);
      window.WavelengthSFX?.reveal(revealedResult.points);
    }, delay);
    return () => clearTimeout(timer);
  }, [resultSignature]);

  useEffect(() => {
    if (!state || !soundOn || !window.WavelengthSFX) return;
    const sound = window.WavelengthSFX;
    const prompt = `${state.prompt?.low || ''}|${state.prompt?.high || ''}`;
    const seats = state.teams.reduce((total, team) => total + Number(team.connected), 0);
    if (state.phase === 'lobby' && last.current.seats !== null && seats > last.current.seats) sound.seatReady(seats);
    if (last.current.phase !== state.phase && state.phase === 'clue') sound.roundStart();
    if (last.current.phase !== state.phase && state.phase === 'guess') sound.guessOpen();
    if (last.current.phase === 'clue' && state.phase === 'clue' && last.current.prompt && last.current.prompt !== prompt) sound.skip();
    if (last.current.marker !== null && last.current.marker !== state.markerIndex && state.phase === 'guess') sound.tick(state.markerIndex);
    if (last.current.phase !== state.phase && state.phase === 'reveal') sound.lock();
    if (last.current.phase !== state.phase && state.phase === 'game_over') sound.win();
    last.current = { phase: state.phase, marker: state.markerIndex, prompt, seats };
  }, [state, soundOn, effects.active]);

  if (!state) return <main className="tv loading"><p>{notice}</p><a className="primary" href="/wavelength/tv">Open a new room</a></main>;
  return <main className={'tv '+state.phase}>
    <header className="tv__bar">
      <a className="wordmark" href="/wavelength">Wavelength</a>
      <span className="code" data-connected={connected}>{connected ? state.code : 'Reconnecting…'}</span>
      <div className="tv__actions">
        <button className="sound-toggle" type="button" data-screen-sound="" onClick={effects.toggle} aria-pressed={effects.active}>{effects.label}</button>
        <game-menu active={state.phase !== 'lobby' && state.phase !== 'game_over'} actions={{
          lobby: () => emit('return_to_lobby'),
          fresh: () => window.location.replace('/wavelength/tv'),
        }} />
      </div>
    </header>
    {state.phase === 'lobby' ? <Lobby state={state} join={join}/> :
      state.phase === 'game_over' ? <Winner state={state}/> : <Board state={state} result={revealedResult && result}/>}
  </main>;
}

function Confetti() {
  return <div className="confetti-field" aria-hidden="true">{CONFETTI.map(piece => <i key={piece.id} style={{ '--left': piece.left+'%', '--delay': piece.delay+'ms', '--duration': piece.duration+'ms', '--drift': piece.drift+'px', '--confetti':piece.colour }}/>)}</div>;
}

function Winner({ state }) {
  return <section className="winner">
    <Confetti/>
    <div className="champion" data-team={state.winner}>
      <Mascot team={state.winner}/><span className="readout">{state.tiebreaker ? 'Tiebreak winner' : 'Final score'}</span>
      <h1>{teamName(state.winner)} wins!</h1>
      <div className="final">{state.scores.map((n,i)=><strong key={i} data-team={i}>{teamName(i)} <b>{n}</b></strong>)}</div>
    </div>
  </section>;
}

function Board({state,result}) {
  const team = state.activeTeam;
  const round = state.turn + Number(state.phase !== 'reveal');
  const score = state.reveal;
  const offline = !state.teams[team].connected;
  const text = offline ? 'Reconnect '+teamName(team)+'’s phone' : state.phase === 'clue' ? teamName(team)+', give a clue' :
    state.phase === 'guess' ? teamName(team)+', move the dial' : result ? scoreWords(result.points) : 'Locked in!';
  return <section className="board" data-team={team}>
    <div className="rails" aria-hidden="true"/>
    <div className="phase-heading">
      <span className="readout">{state.tiebreaker ? 'Tiebreak' : 'Round '+round+' of '+state.roundCount}</span>
      <h1 key={text}>{text}</h1>
    </div>
    {state.teams.map(({connected},i)=>{
      const active = i === team;
      const points = state.scores[i] - (active && score && !result ? score.points : 0);
      return <aside key={i} className="score" data-team={i} data-active={active} aria-label={teamName(i)+' score'}>
        <div className="buddy" key={active && result ? 'react' : 'ready'}><Mascot team={i}/></div>
        <strong>{teamName(i)}</strong><b key={points}>{points}</b>
        {active && result && <span className="earned">+{result.points}</span>}
        {!connected && <small>Offline</small>}
      </aside>;
    })}
    <div className="tv-dial">
      <SpectrumArc markerIndex={state.markerIndex} targetIndex={score?.targetIndex}/>
    </div>
    <div className="tv-ends" key={state.prompt.low+state.prompt.high}><Ends prompt={state.prompt}/></div>
    {result?.points === 4 && <Confetti/>}
  </section>;
}

function Lobby({state,join}) {
  return <section className="tv-lobby">
    <div className="billboard">
      <div className="lobby-art"><SpectrumArc demo/><i className="star"/><i className="star"/></div>
      <h1>Wavelength</h1>
      <p>Two teams. One phone per team.</p>
      <div className="teams">{state.teams.map((team,i)=>
        <div key={i} data-team={i} className="team" data-ready={team.connected}>
          <Mascot team={i}/><div><strong>{teamName(i)}</strong>
            <span>{team.connected ? '✓ Connected' : 'Waiting to join'}</span></div>
        </div>)}</div>
      <a href="/draft">Need teams? Spin for them →</a>
    </div>
    <div className="ticket">
      <h2>Scan to join</h2>
      {join?.qr ? <img src={join.qr} alt={'Join room '+state.code}/> : <div className="qr-placeholder">Enter the code on your phone</div>}
      <strong>{state.code}</strong>
      {join?.url && <small>{siteOf(join.url)}</small>}
      <span className="readout">{state.roundCount} rounds</span>
    </div>
  </section>;
}

createRoot(document.getElementById('root')).render(<App/>);
