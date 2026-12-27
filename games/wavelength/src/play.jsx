import { React, Ends, Mascot, SpectrumArc, useRoomSocket, readRoomFromUrl, teamName, useEffect, useRef, useState } from './shared.jsx';
import { createRoot } from 'react-dom/client';

function App() {
  const [state, setState] = useState(null);
  const [privateState, setPrivateState] = useState(null);
  const [joined, setJoined] = useState(null);
  const [error, setError] = useState('');
  const { connected, emit } = useRoomSocket((update) => {
    if (update.state) setState(update.state);
    if (update.privateState) setPrivateState(update.privateState);
  });
  const codeFromUrl = readRoomFromUrl();

  useEffect(() => {
    if (!connected || !joined) return;
    emit('join_team', { code: joined.code, team: joined.team, role: joined.role, token: joined.token }).then((result) => {
      if (result.released) { localStorage.removeItem(`arcade.wavelength.${joined.code}`); setJoined(null); }
      if (result.error) setError(result.error);
      else if (result.token && result.token !== joined.token) {
        const next = { ...joined, token: result.token };
        setJoined(next); localStorage.setItem(`arcade.wavelength.${next.code}`, JSON.stringify(next));
      }
    });
  }, [connected]);

  async function join(code, team, role) {
    const remembered = (() => { try { return JSON.parse(localStorage.getItem(`arcade.wavelength.${code}`) || 'null'); } catch { return null; } })();
    const sameSeat = remembered?.team === team && remembered?.role === role;
    const result = await emit('join_team', { code, team, role, token: sameSeat ? remembered.token : '' });
    if (result.released) localStorage.removeItem(`arcade.wavelength.${code}`);
    if (result.error) return setError(result.error);
    const next = { code, team, role, token: result.token };
    localStorage.setItem(`arcade.wavelength.${code}`, JSON.stringify(next));
    setJoined(next); setError('');
  }

  if (!joined) return <Join code={codeFromUrl} connected={connected} onJoin={join} error={error} />;
  if (!state || !privateState) return <main className="play play--loading"><p className="readout">SYNCING WITH THE TV...</p></main>;
  return <Controller connected={connected} state={state} privateState={privateState} emit={emit} error={error} setError={setError} />;
}

function Join({ code: initialCode, connected, onJoin, error }) {
  const [code, setCode] = useState(initialCode);
  const [teams, setTeams] = useState(null);
  const roomCode = code.trim().toUpperCase();
  useEffect(() => {
    setTeams(null);
    if (roomCode.length < 4) return;
    let active = true;
    async function refresh() {
      try {
        const response = await fetch(`/wavelength/api/join-info?code=${encodeURIComponent(roomCode)}`,{cache:'no-store'});
        const data = await response.json();
        if (active) setTeams(data.teams || []);
      } catch { if (active) setTeams([]); }
    }
    refresh();
    const timer = setInterval(refresh, 4500);
    return () => { active = false; clearInterval(timer); };
  }, [roomCode]);
  const remembered = (() => { try { return JSON.parse(localStorage.getItem(`arcade.wavelength.${roomCode}`) || 'null'); } catch { return null; } })();
  return <main className="play join-screen">
    <a className="back-link" href="/">← Game Night</a>
    <h1>Wavelength</h1>
    <p>Join with one phone per team.</p>
    <label className="code-field"><span className="readout">Room code</span>
      <input value={code} maxLength="8" onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,''))} autoComplete="off" placeholder="WAVE"/>
    </label>
    <div className="join-teams">{[0,1].map(team => {
      const seat = teams?.[team]?.phone;
      const mine = seat?.occupied && remembered?.team === team;
      const taken = seat?.occupied && !mine;
      return <button className="team-choice" data-team={team} key={team} disabled={!connected || !seat || taken} onClick={() => onJoin(roomCode,team,'phone')}>
        <Mascot team={team}/><strong>{teamName(team)}</strong>
        <small>{taken ? 'Already joined' : mine ? 'Rejoin →' : seat ? 'Join →' : 'Waiting'}</small>
      </button>;
    })}</div>
    <p role="status">{error || (!connected ? 'Connecting…' : roomCode.length < 4 ? 'Enter the code on the TV.' : !teams ? 'Checking room…' : !teams.length ? 'No room found. Check your code.' : teams.every(t=>t.phone.occupied) && !remembered ? 'Both teams already have phones.' : 'Choose your team to join.')}</p>
  </main>;
}

function Controller({ state, privateState, connected, emit, error, setError }) {
  const { team, canHost } = privateState;
  async function act(event, payload) {
    if (!connected) return;
    const result = await emit(event, payload);
    setError(result.error || '');
  }
  let panel;
  if (!connected) panel = <Wait team={team} text="Reconnecting…" note="Keep this screen open."/>;
  else if (state.phase === 'lobby') panel = <Setup state={state} act={act} host={canHost} team={team}/>;
  else if (state.phase === 'clue' && privateState.canShowTarget) panel = <Clue state={state} privateState={privateState} act={act}/>;
  else if (state.phase === 'guess' && privateState.canMove) panel = <Guess state={state} act={act}/>;
  else if (state.phase === 'reveal') panel = <Reveal team={team} state={state} act={act}/>;
  else if (state.phase === 'game_over') {
    panel = <Wait team={team} text="Game over" note={canHost ? 'Play again with the same teams.' : 'The host can start another game.'}>
      {canHost && <button className="primary" onClick={()=>act('reset_room')}>Back to lobby</button>}
    </Wait>;
  } else panel = <Wait team={team} text={teamName(state.activeTeam)+(state.phase === 'clue' ? ' is giving a clue' : ' is guessing')} note="Watch the TV. We’ll let you know when it’s your turn."/>;
  return <main className="play" data-team={team}>
    <header className="play__bar"><a href="/wavelength" className="wordmark">Wavelength</a><strong>{teamName(team)}</strong><b>{state.code}</b></header>
    <section className={'phone-panel '+state.phase} key={state.phase+'-'+state.turn+'-'+team}>{panel}</section>
    {error && <p className="error" role="alert">{error}</p>}
  </main>;
}

function Reveal({team,state,act}) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // Let the target and points land on the TV before either phone can advance.
    const timer = setTimeout(() => setReady(true), 1250);
    return () => clearTimeout(timer);
  }, []);
  const last = state.tiebreaker ? state.tiebreakTurnsRemaining === 1 : state.turn >= state.roundCount;
  const done = last && state.scores[0] !== state.scores[1];
  return <Wait team={team} text="Watch the reveal" note="Either team can continue.">
    <button className="primary" disabled={!ready} onClick={()=>act('advance')}>
      {!ready ? 'Revealing…' : done ? 'Show winner →' : 'Next round →'}
    </button>
  </Wait>;
}

function Setup({state,act,host,team}) {
  const ready = state.teams.every(t=>t.connected);
  return <>
    <Mascot team={team}/>
    <h1>{teamName(team)} is in!</h1>
    <p>Choose your first clue giver. Pass the phone around so everyone gets a turn.</p>
    <div className="round-stepper">
      {host && <button aria-label="Fewer rounds" disabled={state.roundCount<=3} onClick={()=>act('set_rounds',{rounds:state.roundCount-1})}>−</button>}
      <div><b>{state.roundCount}</b><span className="readout">Rounds</span></div>
      {host && <button aria-label="More rounds" disabled={state.roundCount>=10} onClick={()=>act('set_rounds',{rounds:state.roundCount+1})}>+</button>}
    </div>
    {!ready && <p role="status">Waiting for {teamName(1-team)} to join…</p>}
    {host ? <button className="primary" disabled={!ready} onClick={()=>act('start_game')}>Start game →</button> :
      ready && <p className="readout">Waiting for the host</p>}
  </>;
}

function Clue({state,privateState,act}) {
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [shown, setShown] = useState(false);
  useEffect(()=>{
    const hide = () => { setShown(false); setConfirmSkip(false); };
    document.addEventListener('visibilitychange',hide);
    return ()=>document.removeEventListener('visibilitychange',hide);
  },[]);
  if (!shown) return <>
    <Mascot team={privateState.team}/>
    <span className="readout">Your turn</span>
    <h1>Pass to the clue giver</h1>
    <p>Keep the next screen hidden from everyone else.</p>
    <button className="primary" onClick={()=>setShown(true)}>Show secret target</button>
  </>;
  return <>
    <span className="readout">Clue giver only</span><h1>Say one clue aloud</h1>
    <p>Aim for the orange 4. Don’t give a number.</p>
    <div className="private-spectrum" key={state.prompt.low+state.prompt.high}>
      <SpectrumArc markerIndex={privateState.targetIndex} targetIndex={privateState.targetIndex} privateView/>
      <Ends prompt={state.prompt}/>
    </div>
    {confirmSkip ? <div className="skip-confirm"><p>Replace this prompt and target?</p>
      <button className="secondary" onClick={()=>setConfirmSkip(false)}>Keep it</button>
      <button className="primary" onClick={()=>{act('skip_prompt');setConfirmSkip(false);}}>Replace</button>
    </div> : <>
      <button className="primary" onClick={()=>{setShown(false);act('clue_given');}}>Hide target &amp; pass phone →</button>
      <button className="link" onClick={()=>setConfirmSkip(true)}>Skip this prompt</button>
    </>}
  </>;
}

function Guess({state,act}) {
  const [value, setValue] = useState(state.markerIndex);
  const position = useRef(value);
  const lastSent = useRef(value);
  const pending = useRef(null);
  const repeat = useRef(null);
  const max = state.positions-1;
  // Send the latest notch at most 25 times per second. Socket.IO preserves
  // event order, so flushing before lock scores the final visible setting.
  function flush() {
    clearTimeout(pending.current);
    pending.current = null;
    if (lastSent.current !== position.current) {
      lastSent.current = position.current;
      act('move_marker',{index:position.current});
    }
  }
  function tune(next) {
    next = Math.max(0,Math.min(max,next));
    if (next === position.current) return;
    setValue(next);
    position.current = next;
    if (!pending.current) pending.current = setTimeout(flush,40);
  }
  function stop() {
    clearTimeout(repeat.current);
    repeat.current = null;
    flush();
  }
  function start(delta,e) {
    if (e.button !== 0) return;
    stop();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    tune(position.current+delta);
    function step() {
      tune(position.current+delta);
      repeat.current = setTimeout(step,85);
    }
    repeat.current = setTimeout(step,320);
  }
  useEffect(()=>{
    window.addEventListener('blur',stop);
    document.addEventListener('visibilitychange',stop);
    return ()=>{
      clearTimeout(repeat.current); clearTimeout(pending.current);
      window.removeEventListener('blur',stop);
      document.removeEventListener('visibilitychange',stop);
    };
  },[]);
  const arrow = delta => <button className="arrow" aria-label={'Move marker '+(delta<0?'left':'right')}
    onPointerDown={e=>start(delta,e)} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
    onClick={e=>{if(e.detail===0)tune(position.current+delta);}}>{delta<0?'−':'+'}</button>;
  return <>
    <span className="readout">Guessers</span><h1>Turn the dial</h1>
    <p>Drag to move the TV needle. Use − and + to fine-tune.</p>
    <div className="tuner">
      <Ends prompt={state.prompt}/>
      <div className="scale"><input aria-label="Needle position" type="range" min="0" max={max} step="1" value={value} onChange={e=>tune(Number(e.target.value))} onPointerUp={flush}/></div>
      <div className="controller">{arrow(-1)}<output>{value+1}<small> / {state.positions}</small></output>{arrow(1)}</div>
    </div>
    <button className="primary" onClick={()=>{stop(); act('lock_guess');}}>Lock in guess</button>
  </>;
}

function Wait({team,text,note,children}) {
  return <><Mascot team={team}/><h1>{text}</h1><p>{note}</p>{children}</>;
}

createRoot(document.getElementById('root')).render(<App/>);
