import {
  React, AnimatePresence, MotionConfig, motion, useEffect, useState,
  Brand, PHASE_LABELS, PhaseShell, PlayerChip, ScoreStrip, WordGrid,
  formatClock, playerById, resultCopy, roomFromUrl, useChameleonAudio, useClock, useRoomSocket,
} from './shared.jsx';
import { createRoot } from 'react-dom/client';

function TV() {
  const [state, setState] = useState(null);
  const [join, setJoin] = useState(null);
  const [notice, setNotice] = useState('Opening a new hiding place…');
  const [sound, setSound] = useState(() => localStorage.getItem('chameleon.sound') !== 'off');
  const [menuOpen, setMenuOpen] = useState(false);
  const [armedAction, setArmedAction] = useState(null);
  const { connected, emit } = useRoomSocket(({ state: next }) => next && setState(next));
  const clock = useClock(state);
  useChameleonAudio(state, sound);

  useEffect(() => {
    if (!connected) return;
    emit('register_tv', { code: roomFromUrl() }).then((result) => {
      if (result.error) return setNotice(result.error);
      window.history.replaceState({}, '', `/chameleon/tv?room=${result.code}`);
      setNotice('Scan the code and choose a calling card.');
    });
  }, [connected]);

  useEffect(() => {
    if (!state?.code) return;
    setJoin(null);
    fetch(`/chameleon/api/join-info?code=${encodeURIComponent(state.code)}`)
      .then((response) => response.json()).then(setJoin).catch(() => setJoin(null));
  }, [state?.code]);

  function toggleSound() {
    const next = !sound;
    if (next) window.ChameleonAudio?.unlock();
    setSound(next);
    localStorage.setItem('chameleon.sound', next ? 'on' : 'off');
  }

  function requestAction(action) {
    if (armedAction !== action) {
      setArmedAction(action);
      window.setTimeout(() => setArmedAction((current) => current === action ? null : current), 2600);
      return;
    }
    setArmedAction(null);
    setMenuOpen(false);
    if (action === 'gamenight') {
      window.location.assign('/');
      return;
    }
    emit(action === 'new' ? 'new_room' : 'end_game').then((result) => {
      if (result.error) return setNotice(result.error);
      if (action === 'new') {
        window.history.replaceState({}, '', `/chameleon/tv?room=${result.code}`);
        setNotice('Scan the new code and choose a calling card.');
      } else {
        setNotice('Same room, same players. Ready for another match.');
      }
    });
  }

  if (!state) return <main className="tv tv--loading"><Brand /><p className="utility">{notice}</p></main>;
  const activeSpeaker = playerById(state, state.activeSpeakerId);
  const guessingPlayer = playerById(state, state.guessingPlayerId);

  return <main className={`tv tv--${state.phase}`}>
    <div className="camouflage" aria-hidden="true"></div>
    <header className="tvbar">
      {state.phase === 'lobby' ? <a className="back" href="/">← Game Night</a> : <>
        <Brand small />
        <div className="tvbar__phase"><span className="utility">Round {state.roundNo}</span><strong>{PHASE_LABELS[state.phase]}</strong></div>
      </>}
      {state.phaseMs > 0 && <div className="deadline" style={{ transform: `scaleX(${Math.min(1,clock / state.phaseMs)})` }} />}
      <div className="tvbar__actions">
        {state.phase !== 'lobby' && state.phase !== 'game_over' && (state.phaseMs > 0 || state.paused) && <span className={`clock ${clock > 0 && clock < 10000 ? 'is-urgent' : ''}`}>{state.paused ? 'PAUSED' : formatClock(clock)}</span>}
        {state.phase !== 'lobby' && <div className="gamemenu"><button className="newroombtn" type="button" onClick={() => { setMenuOpen(!menuOpen); setArmedAction(null); }} aria-expanded={menuOpen}>Game menu <span>⌄</span></button>{menuOpen && <motion.div className="gamemenu__list" initial={{ opacity: 0, y: -7, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }}><button onClick={() => requestAction('new')}>{armedAction === 'new' ? 'Tap again · New game' : 'New game'}</button><button onClick={() => requestAction('lobby')}>{armedAction === 'lobby' ? 'Tap again · Return to lobby' : 'Return to lobby'}</button><button onClick={() => requestAction('gamenight')}>{armedAction === 'gamenight' ? 'Tap again · Return to game night' : 'Return to game night'}</button></motion.div>}</div>}
        <button className="soundbtn" type="button" onClick={toggleSound} aria-pressed={sound}>{sound ? 'Sound on' : 'Sound off'}</button>
        <span className={`connection ${connected ? 'is-on' : ''}`} aria-label={connected ? 'Connected' : 'Reconnecting'} />
      </div>
    </header>

    {!['lobby', 'game_over'].includes(state.phase) && <ScoreStrip state={state} />}

    <AnimatePresence mode="wait">
      {state.phase === 'lobby' && <Lobby key="lobby" state={state} join={join} notice={notice} />}
      {state.phase === 'deal' && <Deal key="deal" state={state} />}
      {state.phase === 'clue' && <Clue key="clue" state={state} speaker={activeSpeaker} />}
      {state.phase === 'voting' && <Vote key="voting" state={state} runoff={false} />}
      {state.phase === 'runoff' && <Vote key="runoff" state={state} runoff />}
      {state.phase === 'tally' && <Tally key={`tally-${state.roundNo}-${state.tally?.ballots?.length}`} state={state} />}
      {state.phase === 'chameleon_guess' && <Guess key="guess" state={state} player={guessingPlayer} />}
      {state.phase === 'reveal' && <Reveal key={`reveal-${state.roundNo}`} state={state} />}
      {state.phase === 'game_over' && <GameOver key="game-over" state={state} />}
    </AnimatePresence>
  </main>;
}

function Lobby({ state, join, notice }) {
  const remaining = state.minPlayers - state.players.length;
  return <PhaseShell phase="lobby" className="lobby">
    <div className="lobby__copy">
      <h1 className="poster" aria-label="Chameleon" />
      <div className="lobby__join">
        <div className="qrframe">{join?.qr && <img src={join.qr} alt={`Join room ${state.code}`} />}</div>
        <div><span className="utility">Scan to join on your phone</span><strong className="roomcode">{state.code}</strong><small>{join?.url?.split('://').at(-1) || notice}</small></div>
      </div>
    </div>
    <div className="lobby__roster">
      <div className="rosterhead"><h2>In the room</h2><b>{state.players.length} / {state.maxPlayers}</b></div>
      {state.players.length === 0 ? <div className="empty">
        <span className="portrait" />
        <strong>Who’s the Chameleon?</strong>
        <p>Everyone but one player gets a secret word. Give a clue, listen closely and vote for the player bluffing.</p>
      </div> : <div className="playerlist">
        {state.players.map((player) => <PlayerChip key={player.id} player={player} />)}
      </div>}
      <p className="lobby__status">{remaining > 0 ? `Waiting for ${remaining} more player${remaining === 1 ? '' : 's'}` : `${state.hostName} can deal the roles`}</p>
    </div>
  </PhaseShell>;
}

function Deal({ state }) {
  return <PhaseShell phase="deal" className="boardphase boardphase--deal">
    <div className="phasecopy"><span className="kicker">Category · {state.category}</span><h1>Check your phone.</h1></div>
    <WordGrid words={state.grid} muted phaseKey={`deal-${state.roundNo}`} />
    <div className="dealpulse"><span />Peek at your role in private</div>
  </PhaseShell>;
}

function Clue({ state, speaker }) {
  const nextId = state.clueOrder[state.clueAt + 1] ?? (state.clueRound < state.config.clueRounds ? state.clueOrder[0] : null);
  const next = playerById(state, nextId);
  return <PhaseShell phase="clue" className="boardphase">
    <div className="phasecopy phasecopy--row">
      <div><span className="kicker">{state.category} · clue round {state.clueRound} of {state.config.clueRounds}</span><h1><i style={{ '--speaker': speaker?.colour?.hex }}>{speaker?.name || 'Someone'}</i>, give one clue.</h1></div>
      <div key={speaker?.id} className="speakerbadge" style={{ '--speaker': speaker?.colour?.hex }}><span style={{ '--player-ink': speaker?.colour.ink }}>{speaker?.name?.slice(0, 1)}</span><small>{state.clueAt + 1} of {state.clueOrder.length}</small></div>
    </div>
    <WordGrid words={state.grid} phaseKey={`clue-${state.roundNo}`} />
    <div className="instruction">
      <div className="turns">{state.clueOrder.map((id, i) => <span key={id} className={i === state.clueAt ? 'now' : ''} style={{ background: playerById(state,id)?.colour.hex, opacity: i < state.clueAt ? .25 : 1 }} />)}</div>
      <span>Up next <b>{next?.name || 'Secret ballot'}</b></span>
    </div>
  </PhaseShell>;
}

function Vote({ state, runoff }) {
  const eligible = runoff ? state.players.filter((player) => state.runoffCandidates.includes(player.id)) : state.players;
  return <PhaseShell phase={runoff ? 'runoff' : 'voting'} className="votescene">
    <div className="phasecopy">
      <span className="kicker">{runoff ? 'Second ballot' : 'Secret ballot'}</span>
      <h1>{runoff ? 'No majority. Vote again.' : 'Who didn’t know the word?'}</h1>
      <p>{runoff ? 'Choose a finalist on your phone. A tie lets the Chameleon escape.' : 'Vote on your phone. A check means that player has voted.'}</p>
    </div>
    <div className="suspects">
      {eligible.map((player) => <PlayerChip key={player.id} player={player} compact voted={!runoff && state.votedIds.includes(player.id)} />)}
    </div>
    <div className="voteprogress"><span style={{ width: `${(state.votesIn / Math.max(1, state.players.length)) * 100}%` }} /><b>{state.votesIn} / {state.players.length} votes</b></div>
  </PhaseShell>;
}

function Tally({ state }) {
  const ballot = state.tally?.ballots?.at(-1);
  const rows = state.players
    .map((player) => ({ player, count: ballot?.counts?.[player.id] || 0 }))
    .sort((a, b) => b.count - a.count || a.player.name.localeCompare(b.player.name));
  const max = Math.max(1, ...rows.map((row) => row.count));
  const accused = playerById(state, state.accusedId);
  let verdict = 'The room is split.';
  let next = 'A second ballot is coming.';
  if (state.roundResult?.reason === 'runoff_tie') {
    verdict = 'The vote tied.';
    next = 'The Chameleon escaped.';
  } else if (accused && state.roundResult?.caught) {
    verdict = `${accused.name} was the Chameleon.`;
    next = 'One last guess for 1 point.';
  } else if (accused) {
    verdict = `${accused.name} was not the Chameleon.`;
    next = 'The real Chameleon is about to be revealed.';
  }
  return <PhaseShell phase={`tally-${state.roundNo}`} className="tallyscene">
    <div className="phasecopy"><span className="kicker">Ballot locked</span><h1>The votes are in.</h1></div>
    <motion.div className="tallyboard" initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: .11, delayChildren: .18 } } }}>
      {rows.map(({ player, count }) => <motion.div key={player.id} className="tallyrow" style={{ '--player': player.colour.hex }} variants={{ hidden: { opacity: 0, x: -22 }, show: { opacity: 1, x: 0 } }} transition={{ duration: .32, ease: [0.2, 0, 0, 1] }}><b>{player.name}</b><span><motion.i initial={{ scaleX: 0 }} animate={{ scaleX: count / max }} transition={{ duration: .68, delay: .45, ease: [0.05, .7, .1, 1] }} /></span><strong>{count}</strong></motion.div>)}
    </motion.div>
    <motion.div className="tallyverdict" initial={{ opacity: 0, y: 18, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: .55, delay: 2.35, ease: [0.05, .7, .1, 1] }}><strong>{verdict}</strong><span>{next}</span></motion.div>
  </PhaseShell>;
}

function Guess({ state, player }) {
  return <PhaseShell phase="chameleon_guess" className="boardphase">
    <div className="phasecopy"><span className="kicker">{state.category} · Last chance</span>
      <h1>{player?.name || 'The Chameleon'} is choosing.</h1>
    </div>
    <WordGrid words={state.grid} phaseKey={`guess-${state.roundNo}`} />
    <p className="instruction">Can the Chameleon guess the secret word?</p>
  </PhaseShell>;
}

function Reveal({ state }) {
  const copy = resultCopy(state);
  const chameleon = state.players.find((player) => player.revealedRole === 'chameleon');
  const ballot = state.tally?.ballots?.at(-1);
  const voteRows = ballot ? state.players
    .map((player) => ({ player, count: ballot.counts[player.id] || 0 }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count) : [];
  return <PhaseShell phase={`reveal-${state.roundNo}`} className="boardphase boardphase--reveal">
    <div className="phasecopy phasecopy--row">
      <div><span className="kicker">{copy.eyebrow}</span><h1>{copy.title}</h1><p>{copy.detail}</p></div>
      <div className="revealrole" style={{ '--player': chameleon?.colour?.hex }}><i className="portrait" /><span>{chameleon?.name || '—'}</span><b>was the Chameleon</b></div>
    </div>
    <WordGrid words={state.grid} targetWord={state.targetWord} phaseKey={`reveal-${state.roundNo}`} />
    <div className="revealfoot"><span>Secret word <strong>{state.targetWord}</strong></span><span>Final guess <strong>{state.chameleonGuess || 'No guess'}</strong></span></div>
    {voteRows.length > 0 && <div className="revealtally" aria-label={`${ballot.kind} vote tally`}>
      {voteRows.map(({ player, count }) => <span key={player.id} style={{ '--player': player.colour.hex }}><b>{player.name}</b><strong>{count}</strong></span>)}
    </div>}
  </PhaseShell>;
}

function GameOver({ state }) {
  const winner = playerById(state, state.winner);
  return <PhaseShell phase="game_over" className="overscene">
    <span className="portrait" /><span className="kicker">Match complete · {state.history.length} rounds</span>
    <h1>{winner?.name || 'Top player'} wins!</h1>
    <ScoreStrip state={state} full />
    <p>Play again on the host’s phone or use the <b>Game menu</b>.</p>
  </PhaseShell>;
}

createRoot(document.getElementById('root')).render(<MotionConfig reducedMotion="user"><TV /></MotionConfig>);
