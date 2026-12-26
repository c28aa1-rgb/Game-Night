import { useState } from 'react';
import { Advance, Entrance, Progress, tv, nameOf } from '../party/src/common';

const outcomes = {
  light: ['Lights on', 'The director used the safe channel. The Bureau scores.'],
  dark: ['Grid down', 'The director used the wrong channel. Blackout scores.'],
  deadlock: ['Deadlock', 'Two rejections in a row. Blackout scores.'],
  rejected: ['Rejected', 'Another rejection will cause an outage.'],
  missed: ['No signal', 'The host skipped this mission. Neither side scores.'],
};

function Dossier({ s, act }) {
  const [open, flip] = useState(false);
  return <div className="dossier">
    <button className="minor" aria-expanded={open} onClick={() => flip(!open)}>{open ? 'Hide' : 'View'} my identity</button>
    {open && <Entrance type="slam" className="file">
      <div className="eyebrow">For your eyes only</div>
      <h2>{s.spy ? 'Blackout' : 'Bureau'}</h2>
      {s.spy ? <p>Cause three outages. Mislead the team without giving yourself away. Your allies are {s.spies.filter(p => p !== s.me).map(id => nameOf(s,id)).join(', ')}.</p>
        : <p>Restore three districts. Elect people you trust and use the safe channel. There are {s.spyCount} hidden Blackout agents.</p>}
      {s.phase === 'brief' && !s.ready.includes(s.me) && <button className="primary" onClick={() => { flip(false); act({}); }}>Hide and mark ready</button>}
    </Entrance>}
  </div>;
}

function Track({ label, value }) {
  return <div><b>{label} · {value}</b>
    {[1,2,3].map(n => <i key={n} className={n <= value ? 'lit' : ''} />)}</div>;
}

function Ballots({ s, ballots }) {
  return <div className="ballots">
    {s.players.map(({id,name}) => <span key={id} className={ballots[id] ? 'aye' : ''}>{name} · {id in ballots ? ballots[id] ? 'Yes' : 'No' : 'Pass'}</span>)}
  </div>;
}

export default function Bureau({ s, act }) {
  const { phase, me } = s;
  const name = id => nameOf(s, id);
  const director = me === s.director;
  const transmitting = phase === 'signal' || phase === 'route';
  const report = phase === 'report';
  const done = s.ready.includes(me);
  const deciding = phase === 'signal' ? me === s.operator : director;
  const listener = s.reports?.find(row => row.round === s.round);
  const result = outcomes[s.result];
  return <div className="bureau">
    {tv && <div className="track"><Track label="Bureau" value={s.light} /><Track label="Blackout" value={s.dark} /></div>}
    <div className="eyebrow">Mission {String(s.round).padStart(2,'0')} · {s.spyCount} hidden agents</div>
    {phase === 'brief' ? <>
      <h1>{tv ? 'Check your identity' : done ? 'Identity secured' : 'Private briefing'}</h1>
      <p>{tv ? 'Keep your phone private. The first faction to three wins.' : 'Open your file privately. Keep your allegiance secret.'}</p>
    </> : <>
      <div className="officers">
        <div><small>Director</small><b>{name(s.director)}</b></div><span>✦</span>
        <div><small>Operator</small><b>{name(s.operator) || 'Unfilled'}</b></div>
      </div>
      {phase === 'nominate' && <>
        <h2>{director ? 'Choose an operator' : name(s.director) + ' is choosing an operator'}</h2>
        <p>{s.rejected ? 'Another rejection means an outage.' : 'Trust matters. Only the operator will know the safe channel.'}</p>
        {director && <div className="choices">{s.players.filter(p => p.id !== me && p.id !== s.log.at(-1)?.operator).map(p =>
          <button key={p.id} onClick={() => act({ nominee: p.id })}>{p.name}{!p.connected && ' · Away'}</button>)}</div>}
      </>}
      {phase === 'ballot' && <>
        <h2>{done ? 'Vote sealed' : 'Approve this team?'}</h2>
        <p>{Math.floor(s.players.length/2)+1} yes votes needed. {s.rejected ? 'Rejection causes an outage.' : 'Discuss before you vote.'}</p>
        {!tv && !done && <div className="choices"><button onClick={() => act({ yes: true })}>Approve</button><button onClick={() => act({ yes: false })}>Reject</button></div>}
      </>}
      {transmitting && <>
        <h2>{phase === 'signal' ? 'Send a signal' : 'Route the power'}</h2>
        {deciding ? <div className="file">
          <strong>{s.safe ? 'Safe channel · ' + s.safe : 'Operator advises · ' + s.advice}</strong>
          <p>{s.safe ? 'Choose the channel to recommend privately to the director.' : 'Choose the actual channel. One listener learns if you switch.'}</p>
          <div className="choices">{['North','South'].map(channel => <button key={channel} onClick={() => act({ channel })}>{channel}</button>)}</div>
        </div> : <p>{phase === 'signal' ? 'The operator is sending private advice.' : 'The director is choosing the final channel.'}</p>}
        {tv && <Ballots s={s} ballots={s.ballots} />}
      </>}
      {report && <>
        {tv ? <><Entrance type="slam"><h1 className={'stamp ' + s.result}>{result[0]}</h1></Entrance>
        <p>{result[1]}</p></> : <p>Mission report on TV</p>}
        {listener && <div className="file"><b>Private intercept</b><p>The director {listener.followed ? 'followed' : 'changed'} the operator’s recommendation.</p></div>}
        {tv && ['dark','light'].includes(s.result) && <p>One listener knows if the director switched. Who do you believe?</p>}
        {tv && s.operator && <Ballots s={s} ballots={s.log.at(-1).ballots} />}
      </>}
    </>}
    {!tv && <Dossier s={s} act={act} />}
    {tv && ['brief','ballot'].includes(phase) && <Progress s={s} outOf={s.players.length} label={phase === 'brief' ? 'ready' : 'votes'} />}
    <Advance s={s} act={act} label={report ? Math.max(s.dark,s.light) === 3 ? 'Reveal identities' : 'Next mission' : 'Move on early'}
      warning={!report && (phase === 'brief' ? 'Start before everyone is ready?' : phase === 'ballot' ? 'Missing votes count as passes.' : 'Skip this mission with no points?')} />
    {!tv && !!s.log.length && <details><summary>Mission log</summary>{s.log.map((row, i) => {
      const intercept = s.reports.find(r => r.round === i+1);
      return <section key={i}>
        <b>{i+1}. {name(row.director)} / {name(row.operator) || '—'} · {outcomes[row.result][0]}</b>
        {intercept && <p>Private · Director {intercept.followed ? 'followed' : 'switched'}</p>}
        <Ballots s={s} ballots={row.ballots} />
      </section>;
    })}</details>}
  </div>;
}
