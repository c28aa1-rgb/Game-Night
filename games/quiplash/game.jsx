import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { verdict } from '../party/src/cues.mjs';
import { PhoneStatus, Advance, Progress, tv, nameOf } from '../party/src/common';

// A big countdown for writing and voting. The last ten seconds turn red,
// pulse and glow round the edge of the screen so nobody misses them.
function Countdown({ s }) {
  const [seconds, set] = useState(() => Math.ceil((s.remaining || 0) / 1000));
  useEffect(() => {
    if (s.remaining == null) return;
    const end = Date.now() + s.remaining;
    const tick = () => set(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [s.remaining]);
  if (s.remaining == null) return null;
  const level = seconds <= 5 ? ' final' : seconds <= 10 ? ' hurry' : '';
  return <>
    <div className={'countdown' + level} role="timer" aria-live={seconds <= 10 ? 'assertive' : 'off'}>
      <b>{seconds}</b><span>{seconds <= 10 ? (seconds === 1 ? 'second left!' : 'seconds left!') : 'seconds'}</span>
    </div>
    {level && createPortal(<div className={'hurry-glow' + level} aria-hidden="true" />, document.body)}
  </>;
}

function Writer({ s, act }) {
  const [lines, setLines] = useState(() => s.tasks.map((_, i) => s.draft?.[i] || ''));
  // Save what's typed as it's typed: it goes in automatically at the buzzer.
  const saving = useRef();
  function set(next) {
    setLines(next);
    clearTimeout(saving.current);
    saving.current = setTimeout(() => act({ draft: next }), 250);
  }
  useEffect(() => () => clearTimeout(saving.current), []);
  const limit = 76;
  return <form className="writer" onSubmit={e => { e.preventDefault(); clearTimeout(saving.current); act({ lines }); }}>
    <Countdown s={s} />
    {s.tasks.map((prompt, i) => <div className="prompt-paper" key={prompt}>
      <label htmlFor={'line-' + i}><strong>{prompt}</strong></label>
      <textarea id={'line-' + i} required rows="2" maxLength={limit} value={lines[i]} placeholder={'Your punchline…'}
        onChange={e => set(lines.map((line, j) => j === i ? e.target.value : line))} />
      <div className="prompt-tools">
        <small>{lines[i].length} / {limit}</small>
      </div>
    </div>)}
    <button className="primary" disabled={lines.some(t => !t.trim())}>Send to the stage</button>
    <p className="autosend">Whatever you’ve typed is sent automatically when time runs out.</p>
  </form>;
}

function Ovation() {
  // Static geometry keeps a reconnect or roster update from rerolling particles.
  return <div className="ovation" aria-hidden="true">
    {Array.from({ length: 42 }, (_, i) => <i key={i} style={{
      '--x': (i % 2 ? 1 : -1) * (12 + i * 31 % 48) + 'vw',
      '--y': (-15 - i * 13 % 42) + 'vh',
      '--wait': (680 + i * 43 % 290) + 'ms',
      '--spin': (i % 2 ? -1 : 1) * (240 + i * 47 % 520) + 'deg',
    }} />)}
    <div className="punch"><div>Quip<em>lash!</em></div></div>
  </div>;
}

function AudienceChoice({ bonus }) {
  return <span className="crowd-pick">
    <svg viewBox="0 0 48 32" aria-hidden="true" fill="currentColor">
      {[8,40,24].map((x,i) => <g key={x} style={{'--person':i}}>
        <circle cx={x} cy={i===2 ? 7 : 13} r={i===2 ? 7 : 5}/>
        <path d={i===2 ? 'M12 31 Q12 15 24 15 Q36 15 36 31Z' : x===8 ? 'M0 31 Q0 15 13 21 L9 31Z' : 'M48 31 Q48 15 35 21 L39 31Z'}/>
      </g>)}
    </svg>
    Audience choice <b>+{bonus === .5 ? '½' : bonus} vote</b>
  </span>;
}

function Board({ s, act, sent }) {
  const encore = s.round === 3;
  const outcome = verdict(s);
  const reveal = Boolean(outcome);
  // Round 3: three votes each, on one answer or spread out.
  const many = Array.isArray(s.pick);
  const cast = many ? s.pick.length : 0;
  const left = (s.ballot || 1) - cast;
  const weight = o => (o.votes || 0) + (o.crowdBonus || 0);
  const votes = s.options.reduce((n,o) => n + weight(o), 0);
  const split = reveal && s.options.some(o => o.cheers) && !s.options.some(o => o.crowd);
  const match = !encore && s.options.length === 2;
  const status = tv ? (encore ? 'Three votes each · vote on your phone' : 'Vote on your phone') + (s.crowd ? ' · audience too' : '') :
    s.watching ? (sent ? 'Audience vote locked in' : 'Audience vote · tap your favorite') :
    sent ? (many ? 'All three votes in' : 'Vote locked in') :
    !s.canVote ? 'You wrote one of these. Sit this vote out.' :
    many ? (cast ? left + (left === 1 ? ' vote' : ' votes') + ' left · tap again to stack them' : 'You have 3 votes · give them to one answer or spread them out') :
    'Tap your favorite';
  const results = {
    sweep: 'Clean sweep!', win: 'Winner', tie: 'It’s a tie!', empty: 'No votes this time',
    solo: s.options.length ? 'Solo act' : 'Nobody sent a line this time.',
  };
  return <>
    <h2>{s.prompt}</h2>
    {!reveal && <Countdown s={s} />}
    {!reveal && <p role="status" className={'ballot-hint' + (sent ? ' locked' : '')}>{sent && '✓ '}{status}</p>}
    <div className={'lines ' + (encore ? 'encore' : match ? 'duel' : 'solo')}>
      {s.options.map((o, i) => {
        const total = weight(o);
        const count = Number.isInteger(total) ? total : (o.votes || '') + '½';
        const given = many ? s.pick.filter(p => p === i).length : 0;
        const picked = many ? given > 0 : s.pick === i;
        const mine = o.mine || (reveal && s.me === o.author);
        const caption = mine ? 'Your answer' : many && given ? (given === 1 ? '1 vote' : given + ' votes') : picked ? 'Your pick' : '';
        return <div className={'entry' + (o.won ? ' winner' : '')} key={i} style={{ '--n': i }}>
          <button disabled={!s.canVote || mine} aria-pressed={picked}
            className={'joke' + (picked ? ' picked' : '') + (mine ? ' mine' : '')}
            onClick={() => act({ pick: i })}>
            <span className="line-label">
              {caption && <small>{picked && '✓ '}{caption}</small>}
              {o.won && <em>★ {results[outcome]}</em>}
            </span>
            <strong>{o.line}</strong>
            {reveal && o.crowd && <AudienceChoice bonus={o.crowdBonus ?? 1}/>}
            {reveal && <div className="tally">
              <div className="vote-track"><i style={{ transform: 'scaleX(' + weight(o) / (votes || 1) + ')' }} /></div>
              <div className="credit"><b>{nameOf(s, o.author)}</b><span>{count} {total > 0 && total <= 1 ? 'vote' : 'votes'}</span><em>+{o.points}</em></div>
              {o.voters?.length > 0 && <div className="voters">{[...new Set(o.voters)].map((id, k) => {
                const times = o.voters.filter(v => v === id).length;
                return <span key={id} style={{ '--k': k }}>{nameOf(s, id)}{times > 1 && ' ×' + times}</span>;
              })}</div>}
            </div>}
          </button>
        </div>;
      })}
      {match && !reveal && <div className="versus" aria-hidden="true">VS</div>}
    </div>
    {many && !tv && !reveal && cast > 0 && <button type="button" className="undo-vote" onClick={() => act({ unpick: true })}>Take back last vote</button>}
    {split && <p className="audience-split">Audience tied · no bonus</p>}
    {reveal && !s.options.some(o => o.won) && <p className="decision">{results[outcome]}</p>}
    {reveal && !encore && <p className="leader">In the lead · {s.players.filter(p => s.scores[p.id] === Math.max(...Object.values(s.scores))).map(p => p.name).join(', ')}</p>}
    {outcome === 'sweep' && tv && createPortal(<Ovation />, document.body)}
  </>;
}

const acts = ['', 'Opening act', 'Double trouble', 'Last laugh'];

function Standings({ s }) {
  const order = [...s.players].sort((a,b) => s.scores[b.id] - s.scores[a.id]);
  const final = s.phase === 'end';
  return <div className={'bill' + (order.length > 6 ? ' packed' : '')}>
    {order.map(({ id, name }, i) => {
      const rank = 1 + order.findIndex(p => s.scores[p.id] === s.scores[id]);
      return <div key={id} className={'bill-row' + (rank === 1 ? ' star' : '')} style={{ '--i': i }}>
        <b>{rank}</b><strong>{name}</strong>
        {!final && <span>+{s.history[s.round - 1][id]}</span>}
        <em>{s.scores[id]}</em>
      </div>;
    })}
  </div>;
}

export function CurtainCall({ s }) {
  const ids = s.winners;
  return <section className="curtain-call">
    <div className="shower" aria-hidden="true">{Array.from({length: 55}, (_, i) =>
      <i key={i} style={{left: (i * 37 % 100) + '%', animationDelay: (i * 67 % 1400) + 'ms'}} />)}</div>
    <svg className="gold-mic" viewBox="0 0 220 144" aria-hidden="true">
      <defs><linearGradient id="brass"><stop stopColor="#cb6618"/><stop offset=".36" stopColor="#fff8bd"/><stop offset=".7" stopColor="#ffca43"/><stop offset="1" stopColor="#be5814"/></linearGradient></defs>
      <g stroke="#ffcc47" strokeWidth="5" strokeLinecap="round">
        <path d="M43 61H14m34-18L22 30m38-2L48 10M177 61h29m-34-18 26-13m-38-2 12-18"/>
      </g>
      <g fill="url(#brass)" stroke="#4a1820" strokeWidth="3">
        <path d="M103 102h14v22l25 6v9H78v-9l25-6Z"/>
        <path d="M67 52h11v13a32 32 0 0 0 64 0V52h11v13a43 43 0 0 1-86 0Z"/>
        <rect x="85" y="6" width="50" height="83" rx="25"/>
      </g>
      {[28,40,52,64].map(y => <path key={y} d={'M87 '+y+'h13m20 0h13'} stroke="#4a1820" strokeWidth="6" strokeLinecap="round"/>)}
    </svg>
    <div className="eyebrow">{ids.length === 1 ? '★ Comic of the night ★' : '★ Shared spotlight ★'}</div>
    <h1 className={ids.length > 2 ? 'crowd' : ''}>{ids.map(id => nameOf(s,id)).join(' & ')}</h1>
    <div className="ribbon">{s.scores[ids[0]]} points{ids.length > 1 && ' each'}</div>
    <Standings s={s} />
  </section>;
}

function Interlude({ s, act }) {
  const intro = s.phase === 'intro';
  const last = s.round === 3;
  const points = 100 * s.round;
  return <div className="show">
    <div className="eyebrow">Round {s.round} of 3</div>
    <h1>{intro ? acts[s.round] : 'Round results'}</h1>
    {intro ? <div className="cue-card">
      <strong>{last ? 'One question for the whole room' : 'Two prompts on your phone'}</strong>
      <p>{last ? 'Write one punchline in 60 seconds. Then everyone gets three votes: stack them on one answer or spread them out. Not on your own!' :
        'Write two punchlines in 90 seconds. Each goes head-to-head with another player’s answer. Vote whenever you’re sitting out.'}</p>
      <b>{points} points per vote · {points} bonus for winning outright</b>
    </div> : <>
      <p>Points this round · Running total</p>
      <Standings s={s} />
    </>}
    <Advance s={s} act={act} label={intro ? 'Skip intro' : 'Round ' + (s.round + 1)} />
  </div>;
}

export default function Comedy({ s, act }) {
  if (!tv && (s.phase === 'intro' || s.phase === 'tally')) {
    const intro = s.phase === 'intro';
    return <PhoneStatus title={'Round ' + s.round + (intro ? '' : ' complete')}
      note={intro ? (s.watching ? 'You’ll vote when the answers are in.' : 'Listen to the host. Your prompt will appear here.') : 'Standings are on the TV.'}>
      <Advance s={s} act={act} label={intro ? 'Skip intro' : 'Round ' + (s.round + 1)}/>
    </PhoneStatus>;
  }
  if (s.phase === 'intro' || s.phase === 'tally') return <Interlude s={s} act={act} />;
  const writing = s.phase === 'write';
  const reveal = s.phase === 'reveal';
  const encore = s.round === 3;
  const sent = s.watching ? s.pick !== undefined : s.ready.includes(s.me);
  const next = !reveal ? 'Close early' : encore ? 'Crown the winner' : s.index + 1 === s.count ? 'Round results' : 'Continue';
  if (!tv && (reveal || (writing && (sent || s.watching)) || (!writing && !s.canVote))) {
    const title = reveal ? 'Results on TV' : writing ? (s.watching ? 'The comics are writing' : 'Answers sent') :
      sent ? 'Vote locked in' : 'Your answer is up!';
    const note = reveal ? (encore ? 'Watch the final reveal.' : 'Your next task will appear here.') :
      writing ? 'Get ready to vote.' : sent ? 'Watch the TV for the reveal.' : 'Sit this vote out.';
    return <PhoneStatus title={title} note={note}>
      {!reveal && !writing && encore && !s.watching && sent &&
        <button className="undo-vote" onClick={() => act({unpick:true})}>Take back last vote</button>}
      <Advance s={s} act={act} label={next} warning={!reveal && 'Missing submissions will be skipped.'}/>
    </PhoneStatus>;
  }
  return <div className={'show' + (encore ? ' final-set' : '')}>
    <div className="eyebrow">Round {s.round} · {encore || writing ? acts[s.round] : 'Face-off ' + (s.index + 1) + ' of ' + s.count}</div>
    {writing ? <>
      {!tv && !sent ? <Writer s={s} act={act} /> : <>
        <h1>{sent ? 'You’re on the bill!' : encore ? s.prompt : 'Write two punchlines'}</h1>
        <p>{sent ? 'Keep your answers secret.' : 'Check your phone. Make the room laugh.'}</p>
        <Countdown s={s} />
        <div className="comics">{s.players.map(p => <span key={p.id} className={s.ready.includes(p.id) ? 'done' : ''}>
          {s.ready.includes(p.id) && '✓ '}{p.name}</span>)}</div>
      </>}
    </> : <Board s={s} act={act} sent={sent} />}
    {tv && !reveal && <Progress s={s} outOf={s.total} label={writing ? 'ready' : 'votes'} />}
    <Advance s={s} act={act} label={next}
      warning={!reveal && 'Missing submissions will be skipped.'} />
  </div>;
}
