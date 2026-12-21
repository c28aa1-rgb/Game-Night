import { useState } from 'react';
import { Advance, nameOf, tv } from '../party/src/common';
import { faces, minimum, matches } from './rules';

const pips = ['', '4', '26', '246', '0268', '02468', '023568'];
function Die({ value, dim }) {
  return <span role="img" aria-label={value === 1 ? 'Wild one' : String(value)}
    className={'ld-die' + (value === 1 ? ' wild' : '') + (dim ? ' dim' : '')}>
    {[...pips[value]].map(n => <i key={n} style={{ gridArea: (1 + Math.floor(n / 3)) + ' / ' + (1 + n % 3) }}/>)}
  </span>;
}

function Roster({ s }) {
  return <div className="ld-roster">{s.ids.map(id => {
    const dice = s.hands?.[id];
    return <div key={id} className={s.result ? id === s.result.loser ? 'lost' : '' : id === s.active ? 'current' : ''}>
      <strong>{nameOf(s, id)}</strong>
      {dice?.length ? <div className="ld-row">{dice.map((d,i) =>
        <Die key={i} value={d} dim={!matches(d,s.bid.face)}/>)}</div> :
        <span>{s.scores[id] ? '◆'.repeat(s.scores[id]) : 'Out'}</span>}
    </div>;
  })}</div>;
}

function Claim({ s }) {
  return s.bid ? <>
    <p>{nameOf(s,s.bid.id)} claims</p>
    <div className="ld-claim">{s.bid.qty} × <Die value={s.bid.face}/></div>
  </> : <h2>Opening claim</h2>;
}

function Controls({ s, act }) {
  const available = faces.filter(f => minimum(s.bid, f) <= s.total);
  const [face, choose] = useState(available.find(f => minimum(s.bid, f) === s.bid?.qty) || available[0]);
  const min = minimum(s.bid, face);
  const [qty, set] = useState(min);
  return <div className="ld-controls">
    {face ? <>
      <div className="ld-row ld-step">
        <button disabled={qty <= min} aria-label="Decrease quantity" onClick={() => set(qty - 1)}>−</button>
        <b>{qty} of {s.total}</b>
        <button disabled={qty >= s.total} aria-label="Increase quantity" onClick={() => set(qty + 1)}>+</button>
      </div>
      <div className="ld-row">{faces.map(f =>
        <button key={f} disabled={!available.includes(f)} aria-pressed={face === f}
          onClick={() => { choose(f); set(Math.max(qty, minimum(s.bid, f))); }}>
          <Die value={f}/>
        </button>)}</div>
      <button className="primary" onClick={() => act({ action:'bid', qty, face })}>
        {s.bid ? 'Raise to' : 'Claim'} {qty} × {face}
      </button>
    </> : <p>That’s the highest possible claim.</p>}
    {s.bid && <button className="ld-call" onClick={() => act({ action:'liar' })}>Call Liar!</button>}
  </div>;
}

function Hand({ hand }) {
  const [hidden, hide] = useState(() => sessionStorage.getItem('ld-hidden') === 'yes');
  return <button className="ld-hand" onClick={() => {
    sessionStorage.setItem('ld-hidden', hidden ? 'no' : 'yes');
    hide(!hidden);
  }}>
    <small>Your dice · Tap to {hidden ? 'peek' : 'hide'}</small>
    <span className="ld-row">{hand.map((d,i) => hidden ? <span className="ld-back" key={i}>★</span> : <Die value={d} key={i}/>)}</span>
  </button>;
}

export default function Dice({ s, act }) {
  const { result, active, scores, round, total } = s;
  if (s.phase === 'end') {
    const id = s.winners[0];
    return <section className="ld-win">
      <div className="ld-row"><Die value={5}/>★<Die value={6}/></div>
      <small>Last player standing</small>
      <h1>{nameOf(s,id)} wins!</h1>
      <p>{round} rounds · {scores[id]} {scores[id] === 1 ? 'die' : 'dice'} left</p>
    </section>;
  }
  const mine = s.me === active;
  const offline = !s.players.find(p => p.id === active)?.connected;
  const final = Object.values(scores).filter(Boolean).length === 1;
  return <section className="ld-table">
    <div className="eyebrow">Round {round} · {total} dice · Ones wild</div>
    {result ? <>
      <h2>{nameOf(s,result.caller)} called Liar!</h2>
      <div className="ld-row ld-count"><Die value={s.bid.face}/> {result.actual} found · {s.bid.qty} claimed</div>
      <p>{nameOf(s,result.loser)} {scores[result.loser] ? 'loses a die' : 'is out'}!</p>
      <Roster s={s}/>
      <Advance s={s} act={act} label={final ? 'Show winner' : 'Roll again'}/>
    </> : <>
      <div className="ld-center"><Claim s={s}/></div>
      <strong className="ld-turn" aria-live="polite">{offline ? 'Waiting for ' + nameOf(s,active) + ' to reconnect' :
        mine ? 'Your turn' : nameOf(s,active) + '’s turn'}</strong>
      {tv ? <Roster s={s}/> : <>
        {s.hand.length ? <Hand hand={s.hand}/> : <p>You’re out. Stay for the showdown!</p>}
        {mine ? <Controls s={s} act={act}/> : <Roster s={s}/>}
      </>}
    </>}
  </section>;
}
