import { useState } from 'react';
import { motion } from 'motion/react';
import { Advance, Entrance, Progress, tv, nameOf } from '../party/src/common';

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

export default function Comedy({ s, act }) {
  const writing = s.phase === 'write';
  const reveal = s.phase === 'reveal';
  const encore = s.round === 2;
  const sent = s.ready.includes(s.me);
  return <div className="show">
    <div className="eyebrow">{encore ? 'Encore · Double votes' : writing ? 'Opening act' : 'Face-off ' + (s.index + 1) + ' of ' + s.count}</div>
    {writing ? <>
      {!tv && !sent ? <Writer s={s} act={act} /> : <>
        <h1>{sent ? 'You’re on the bill!' : encore ? s.prompt : 'Write two punchlines'}</h1>
        {s.callback && <q>{s.callback}</q>}
        <p>{sent ? 'Keep your answers secret.' : 'Check your phone. Make the room laugh.'}</p>
        <div className="comics">{s.players.map(p => <span key={p.id} className={s.ready.includes(p.id) ? 'done' : ''}>
          {s.ready.includes(p.id) && '✓ '}{p.name}</span>)}</div>
      </>}
    </> : <>
      <h2>{s.prompt}</h2>{s.callback && <q>{s.callback}</q>}
      {!reveal && <p>{tv ? 'Vote for your favorite on your phone' : sent ? 'Vote locked in' : s.canVote ? 'Pick your favorite' : 'Your joke is on stage. Sit this vote out.'}</p>}
      <div className={encore ? 'lines encore' : 'lines'}>
        {s.options.map((o, i) => <Entrance className={o.won ? 'winner' : ''} type="pop" key={i} i={i}>
          <button disabled={!s.canVote || o.mine} className={'joke' + (s.pick === i ? ' picked' : '')} onClick={() => act({ pick: i })}>
            <small>{String.fromCharCode(65+i)}{o.mine ? ' · Yours' : s.pick === i ? ' · Your pick' : ''}</small>
            <strong>{o.line}</strong>
            {reveal && <>
              <motion.i initial={{ scaleX: 0 }} animate={{ scaleX: o.votes / s.total }} transition={{ delay: .35, duration: .6 }} />
              <span>{nameOf(s, o.author)} · {o.votes} {o.votes === 1 ? 'vote' : 'votes'} · +{o.points}</span>
            </>}
          </button>
        </Entrance>)}
      </div>
      {!s.options.length && <p>Nobody sent a line this time.</p>}
      {reveal && !encore && <p className="leader">In the lead · {s.players.filter(p => s.scores[p.id] === Math.max(...Object.values(s.scores))).map(p => p.name).join(', ')}</p>}
    </>}
    {!reveal && <Progress s={s} outOf={s.total} label={writing ? 'ready' : 'votes'} />}
    <Advance s={s} act={act} label={reveal ? encore ? 'Final scores' : 'Continue' : 'Close early'}
      warning={!reveal && 'Missing submissions will be skipped.'} />
  </div>;
}
