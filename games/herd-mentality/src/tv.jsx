import { useScreenSound } from '../../party/src/useScreenSound';
import {
  React, AnimatePresence, motion, useEffect, useRef, useState,
  Brand, CowToken, EarTag, Phase, ScoreRail,
  answerLabels, playerById, resultHeadline, roomFromUrl, useClock, useHerdAudio, useReducedMotion, useRoomSocket,
} from './shared.jsx';
import { createRoot } from 'react-dom/client';

// Show only the Game Night home address: its Join a room takes any code.
function siteOf(url) {
  try {
    const link = new URL(url);
    return (link.host + link.pathname.replace(/\/(?:herd-mentality|j)(?:\/.*)?$/, '')).replace(/\/$/, '');
  } catch {
    return '';
  }
}


function TVApp() {
  const [state, setState] = useState(null);
  const [join, setJoin] = useState(null);
  const [notice, setNotice] = useState('Opening the pasture...');
  const [sound, setSound] = useState(() => localStorage.getItem('herd-mentality.sound.tv') !== 'off');
  const effects = useScreenSound(window.HerdAudio, sound, setSound, 'herd-mentality.sound.tv');
  const registered = useRef(false);
  const { connected, emit } = useRoomSocket({ state: setState });
  useHerdAudio(state, sound, { music: true, cues: true });
  useEffect(() => {
    window.HerdAudio?.phaseMusic(connected ? state?.phase : null, state?.msLeft);
  }, [connected, state?.phase, state?.roundNo, state?.msLeft]);

  useEffect(() => {
    if (!connected) {
      registered.current = false;
      return;
    }
    if (registered.current) return;
    registered.current = true;
    emit('register_tv', { code: roomFromUrl() }).then((result) => {
      if (result.error) return setNotice(result.error);
      window.history.replaceState({}, '', `/herd-mentality/tv?room=${result.code}`);
      setNotice('Scan the code to join the herd.');
    });
  }, [connected]);

  useEffect(() => {
    if (!state?.code) return;
    setJoin(null);
    fetch(`/herd-mentality/api/join-info?code=${encodeURIComponent(state.code)}`)
      .then((response) => response.json()).then(setJoin).catch(() => setJoin(null));
  }, [state?.code]);

  const actions = {
    lobby: () => state.phase === 'lobby' ? undefined : emit('reset_to_lobby'),
    fresh: async () => {
      const result = await emit('new_room');
      if (result.error) return result;
      window.history.replaceState({}, '', `/herd-mentality/tv?room=${result.code}`);
    },
  };

  if (!state) return <main className="tv tv--loading"><div className="papergrain" /><Brand /><div className="loadingdots"><i /><i /><i /></div><p>{notice}</p></main>;

  return <main className={`tv tv--${state.phase}`}>
    <div className="pasturelines" aria-hidden="true" />
    <header className="tvbar">
      <Brand compact />
      <div className="tvbar__round"><small>{state.phase === 'lobby' ? 'Room' : 'Round'}</small><b>{state.phase === 'lobby' ? state.code : state.roundNo}</b></div>
      <div className="tvbar__status"><span>{phaseLabel(state.phase)}</span><i aria-hidden="true" className={`connection ${connected ? 'is-on' : ''}`} /></div>
      <button className="soundbtn" type="button" data-screen-sound="" onClick={effects.toggle} aria-pressed={effects.active}>{effects.label}</button>
      <game-menu actions={actions} active={!!state && state.phase !== 'lobby' && state.phase !== 'game_over'} />
    </header>
    {!['lobby', 'game_over'].includes(state.phase) && <ScoreRail state={state} compact />}
    <AnimatePresence mode="wait">
      {state.phase === 'lobby' && <Lobby key="lobby" state={state} join={join} notice={notice} />}
      {state.phase === 'question_open' && <QuestionOpening key={`open-${state.roundNo}`} state={state} />}
      {state.phase === 'answering' && <Answering key={`answer-${state.roundNo}`} state={state} />}
      {state.phase === 'review' && <Review key={`review-${state.roundNo}`} state={state} />}
      {state.phase === 'reveal' && <Reveal key={`reveal-${state.roundNo}`} state={state} />}
      {state.phase === 'game_over' && <GameOver key="game-over" state={state} />}
    </AnimatePresence>
  </main>;
}

function phaseLabel(phase) {
  return ({
    lobby: 'Gather the herd', question_open: 'New question', answering: 'Answers open',
    review: 'Matching answers', reveal: 'The reveal', game_over: 'Final result',
  })[phase] || phase;
}

function Lobby({ state, join, notice }) {
  const missing = Math.max(0, state.minPlayers - state.players.length);
  return <Phase phaseKey="tv-lobby" className="tvlobby">
    <div className="tvlobby__pitch">
      <span className="kicker">4–12 players · One phone each</span>
      <h1>Join the<br /><em>herd!</em></h1>
      <p>Pick the most popular answer to earn a cow. First to {state.targetScore} wins, unless they’re holding the Pink Cow.</p>
      <div className="joinblock">
        <div className="qrframe">{join?.qr ? <img src={join.qr} alt={`Join room ${state.code}`} /> : <span />}</div>
        <div><small>Scan to join</small><b>{state.code}</b><p>{join?.url ? `or go to ${siteOf(join.url)}` : notice}</p></div>
      </div>
    </div>
    <div className="tvlobby__pen">
      <header><span>In the pasture</span><b>{state.players.length}/{state.maxPlayers}</b></header>
      <div className="tvroster">
        <AnimatePresence mode="popLayout">
          {state.players.map((player) => <EarTag key={player.id} player={player} />)}
        </AnimatePresence>
        {!state.players.length && <div className="emptytag"><CowToken />The first player to join is the host.</div>}
      </div>
      <div className={`readystamp ${missing ? '' : 'is-ready'}`}>{missing ? `Waiting for ${missing} more ${missing === 1 ? 'player' : 'players'}` : `${state.hostName} can start the game`}</div>
    </div>
  </Phase>;
}

function QuestionOpening({ state }) {
  return <Phase phaseKey={`tv-question-open-${state.roundNo}`} className="tvquestion tvquestion--opening">
    <div className="questioncard">
      <span className="kicker">Round {state.roundNo}</span>
      <h1>{state.currentQuestion.text}</h1>
    </div>
    <p>Get ready to answer on your phone</p>
  </Phase>;
}

function Answering({ state }) {
  const seconds = Math.ceil(useClock(state) / 1000);
  return <Phase phaseKey={`tv-answering-${state.roundNo}`} className="tvquestion">
    <div className="questioncard">
      <span className="kicker">Answer on your phone</span>
      <h1>{state.currentQuestion.text}</h1>
      <div className={`answerclock ${seconds <= 10 ? 'is-urgent' : ''}`} role="timer">{seconds}s</div>
    </div>
    <div className="herdrail">
      <strong>{state.submissionsIn} of {state.players.length} answers in</strong>
      <div className="herdrail__track" aria-hidden="true">
        {state.players.map((p, i) => <i key={i} className={i < state.submissionsIn ? 'is-in' : ''} />)}
      </div>
    </div>
  </Phase>;
}

function Review({ state }) {
  return <Phase phaseKey={`tv-review-${state.roundNo}`} className="tvreview">
    <CowToken pulse />
    <h1>Matching answers…</h1>
    <div className="loadingdots"><i /><i /><i /></div>
  </Phase>;
}

function Reveal({ state }) {
  const reduceMotion = useReducedMotion();
  const headline = resultHeadline(state);
  const clock = useClock(state);
  const groups = state.groups.slice().sort((a, b) => b.answers.length - a.answers.length);
  const oddPlayer = playerById(state, state.roundResult?.oddPlayerId);
  return <Phase phaseKey={`tv-reveal-${state.roundNo}`} className="tvreveal">
    <div className="tvreveal__headline"><div><span className="kicker">{headline}</span><h1>{state.currentQuestion.text}</h1></div><small>{state.winnerIds.length ? 'Final result' : 'Next round'} {Math.ceil(clock / 1000)}s</small></div>
    <motion.div className={`revealherds revealherds--${groups.length}`} initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: reduceMotion ? 0 : .055, delayChildren: .12 } } }}>
      {groups.map((group) => {
        const majority = state.roundResult.majorityGroupId === group.id;
        const odd = group.answers.some((answer) => answer.playerId === state.roundResult.oddPlayerId);
        return <motion.article layout key={group.id} className={`revealherd ${majority ? 'is-majority' : ''} ${odd ? 'is-odd' : ''}`} variants={{ hidden: { opacity: 0, y: 28, scale: .95 }, show: { opacity: 1, y: 0, scale: 1 } }} transition={{ duration: .45, ease: [0.2, .8, .2, 1] }}>
          <header><span>{majority ? '+1 cow each' : odd ? 'Pink Cow' : 'Votes'}</span><b>{group.answers.length}</b></header>
          <h2>{answerLabels(group).map((answer) => <span key={answer}>{answer}</span>)}</h2>
          <div>{group.answers.map((answer) => <span key={answer.playerId} style={{ '--player': playerById(state, answer.playerId)?.colour }}>{answer.playerName}</span>)}</div>

        </motion.article>;
      })}
    </motion.div>
    <div className={`tvverdict ${state.roundResult.tied ? 'is-tied' : oddPlayer ? 'has-pink' : ''}`}>
      {state.roundResult.tied ? <><b>No clear favorite.</b><span>Nobody scores. The Pink Cow stays put.</span></> : oddPlayer ? <><CowToken small /><b>{oddPlayer.name} takes the Pink Cow.</b><span>Pass it on before you can win.</span></> : <><b>The Pink Cow stays put.</b><span>Only a single odd answer moves it.</span></>}
    </div>
  </Phase>;
}

function GameOver({ state }) {
  const winners = state.players.filter((player) => state.winnerIds.includes(player.id));
  return <Phase phaseKey="tv-game-over" className="tvgameover">
    <motion.div className="winnerburst" initial={{ scale: .5, rotate: -10 }} animate={{ scale: 1, rotate: 0 }} exit={{ opacity: 0, scale: .94 }} transition={{ type: 'spring', stiffness: 180, damping: 16 }}><span>Herd champion</span></motion.div>
    <span className="kicker">{state.historyLength} rounds - final score</span>
    <h1>{winners.map((player) => player.name).join(' & ')}<br /><em>{winners.length === 1 ? 'wins!' : 'win!'}</em></h1>
    <ScoreRail state={state} />
    <p>{state.hostName} can start another game from their phone.</p>
  </Phase>;
}

createRoot(document.getElementById('root')).render(<TVApp />);
