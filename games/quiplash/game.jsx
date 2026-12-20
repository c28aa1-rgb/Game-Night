import { useState } from 'react';
import { createPortal } from 'react-dom';
import { verdict } from '../party/src/cues.mjs';
import { Advance, Progress, tv, nameOf } from '../party/src/common';

function Writer({ s, act }) {
  const [lines, set] = useState(s.tasks.map(() => ''));
  const limit = s.round === 2 ? 36 : 76;
  return <form className="writer" onSubmit={e => { e.preventDefault(); act({ lines }); }}>
    {s.tasks.map((prompt, i) => <label key={prompt}>
      <strong>{prompt}</strong>
      {s.callback && <q>{s.callback}</q>}
      <textarea required rows="2" maxLength={limit} value={lines[i]} placeholder={s.callback ? 'Movie title…' : 'Your punchline…'}
        onChange={e => set(lines.map((line, j) => j === i ? e.target.value : line))} />
      <small>{lines[i].length} / {limit}</small>
    </label>)}
    <button className="primary" disabled={lines.some(t => !t.trim())}>Send to the stage</button>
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

function Board({ s, act, sent }) {
  const encore = s.round === 2;
  const outcome = verdict(s);
  const reveal = Boolean(outcome);
  const votes = s.ready.length;
  const match = !encore && s.options.length === 2;
  const status = tv ? 'Vote on your phone' : sent ? 'Vote locked in' :
    s.canVote ? 'Tap your favorite' : 'You wrote one of these. Sit this vote out.';
  const results = {
    sweep: 'Clean sweep!', win: 'Winner', tie: 'It’s a tie!', empty: 'No votes this time',
    solo: s.options.length ? 'Solo act' : 'Nobody sent a line this time.',
  };
  return <>
    <h2>{s.prompt}</h2>
    {s.callback && <q>{s.callback}</q>}
    {!reveal && <p role="status" className={'ballot-hint' + (sent ? ' locked' : '')}>{sent && '✓ '}{status}</p>}
    <div className={'lines ' + (encore ? 'encore' : match ? 'duel' : 'solo')}>
      {s.options.map((o, i) => {
        const picked = s.pick === i;
        const mine = o.mine || (reveal && s.me === o.author);
        const letter = String.fromCharCode(65 + i);
        const caption = mine ? 'Your answer' : picked ? 'Your pick' : '';
        return <div className={'entry' + (o.won ? ' winner' : '')} key={i} style={{ '--n': i }}>
          <button disabled={!s.canVote || mine} aria-pressed={picked}
            className={'joke' + (picked ? ' picked' : '') + (mine ? ' mine' : '')}
            onClick={() => act({ pick: i })}>
            <span className="line-label">
              <b>{letter}</b>
              {caption && <small>{picked && '✓ '}{caption}</small>}
              {o.won && <em>★ {results[outcome]}</em>}
            </span>
            <strong>{o.line}</strong>
            {reveal && <div className="tally">
              <div className="vote-track"><i style={{ transform: 'scaleX(' + o.votes / Math.max(1, votes) + ')' }} /></div>
              <div className="credit"><b>{nameOf(s, o.author)}</b><span>{o.votes} {o.votes === 1 ? 'vote' : 'votes'}</span><em>+{o.points}</em></div>
            </div>}
          </button>
        </div>;
      })}
      {match && !reveal && <div className="versus" aria-hidden="true">VS</div>}
    </div>
    {reveal && !s.options.some(o => o.won) && <p className="decision">{results[outcome]}</p>}
    {reveal && !encore && <p className="leader">In the lead · {s.players.filter(p => s.scores[p.id] === Math.max(...Object.values(s.scores))).map(p => p.name).join(', ')}</p>}
    {outcome === 'sweep' && tv && createPortal(<Ovation />, document.body)}
  </>;
}

export default function Comedy({ s, act }) {
  const writing = s.phase === 'write';
  const reveal = s.phase === 'reveal';
  const encore = s.round === 2;
  const sent = s.ready.includes(s.me);
  return <div className={'show' + (encore ? ' final-set' : '')}>
    <div className="eyebrow">{encore ? 'Encore · Double votes' : writing ? 'Opening act' : 'Face-off ' + (s.index + 1) + ' of ' + s.count}</div>
    {writing ? <>
      {!tv && !sent ? <Writer s={s} act={act} /> : <>
        <h1>{sent ? 'You’re on the bill!' : encore ? s.prompt : 'Write two punchlines'}</h1>
        {s.callback && <q>{s.callback}</q>}
        <p>{sent ? 'Keep your answers secret.' : 'Check your phone. Make the room laugh.'}</p>
        <div className="comics">{s.players.map(p => <span key={p.id} className={s.ready.includes(p.id) ? 'done' : ''}>
          {s.ready.includes(p.id) && '✓ '}{p.name}</span>)}</div>
      </>}
    </> : <Board s={s} act={act} sent={sent} />}
    {!reveal && <Progress s={s} outOf={s.total} label={writing ? 'ready' : 'votes'} />}
    <Advance s={s} act={act} label={reveal ? encore ? 'Final scores' : 'Continue' : 'Close early'}
      warning={!reveal && 'Missing submissions will be skipped.'} />
  </div>;
}
