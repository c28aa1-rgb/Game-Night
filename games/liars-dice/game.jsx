import { useEffect, useState } from 'react';
import { Advance, nameOf, tv } from '../party/src/common';
import { faces, minimum, matches } from './rules';
import { instruments } from '../party/src/band';

// Phones roll their own dice: the cup rattle from the TV, and a buzz that
// lasts as long as the roll. The sound needs one tap first (browser rule),
// and the buzz only works where the browser allows it (not on iPhone).
let phoneAudio = null;
function unlockPhoneAudio() {
  if (tv || phoneAudio) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  const ctx = new Ctx();
  const level = ctx.createGain();
  level.gain.value = .8;
  level.connect(ctx.destination);
  phoneAudio = { ctx, play: instruments(ctx, level, 'liars-dice') };
}
if (typeof window !== 'undefined' && !tv) {
  for (const type of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(type, unlockPhoneAudio, { once: true, capture: true });
}
const ROLL_MS = 1000;
// Rattle in the cup, then the bounces settling: matched to the roll sound.
const ROLL_BUZZ = [90, 40, 90, 60, 45, 25, 40, 25, 35, 30, 30, 35, 25, 40, 20, 45, 15];
function rollFeel() {
  try { navigator.vibrate?.(ROLL_BUZZ); } catch { /* not supported */ }
  if (phoneAudio) {
    phoneAudio.ctx.resume?.();
    phoneAudio.play('roll');
  }
}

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
    <p>{nameOf(s,s.bid.id)} bids</p>
    <div className="ld-claim">{s.bid.qty} × <Die value={s.bid.face}/></div>
  </> : <h2>Opening bid</h2>;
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
        {s.bid ? 'Raise to' : 'Bid'} {qty} × {face}
      </button>
    </> : <p>That’s the highest possible bid.</p>}
    {s.bid && <button className="ld-call" onClick={() => act({ action:'liar' })}>Call Liar!</button>}
  </div>;
}

function Hand({ hand, rolling }) {
  const [hidden, hide] = useState(() => sessionStorage.getItem('ld-hidden') === 'yes');
  return <button className={'ld-hand' + (rolling ? ' rolling' : '')} onClick={() => {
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
  // Every fresh hand rolls on the phone.
  const rollKey = s.phase === 'bid' && !s.bid ? s.match + ':' + round : null;
  const [rolling, setRolling] = useState(false);
  useEffect(() => {
    if (tv || !rollKey || !s.hand?.length) return;
    rollFeel();
    setRolling(true);
    const t = setTimeout(() => setRolling(false), ROLL_MS);
    return () => clearTimeout(t);
  }, [rollKey]);
  const offline = !s.players.find(p => p.id === active)?.connected;
  const final = Object.values(scores).filter(Boolean).length === 1;
  return <section className="ld-table">
    <div className="eyebrow">Round {round} · {total} dice · Ones wild</div>
    {result ? <>
      <h2>{nameOf(s,result.caller)} called Liar!</h2>
      <div className="ld-row ld-count"><Die value={s.bid.face}/> {result.actual} found · {s.bid.qty} bid</div>
      <p>{nameOf(s,result.loser)} {scores[result.loser] ? 'loses a die' : 'is out'}!
        {!final && ' ' + (result.right ? nameOf(s,result.caller) + ' was right and starts the next round.'
          : nameOf(s,active) + ' starts the next round.')}</p>
      <Roster s={s}/>
      <Advance s={s} act={act} label={final ? 'Show winner' : 'Roll again'}/>
    </> : <>
      <div className="ld-center"><Claim s={s}/></div>
      <strong className="ld-turn" aria-live="polite">{offline ? 'Waiting for ' + nameOf(s,active) + ' to reconnect' :
        mine ? 'Your turn' : nameOf(s,active) + '’s turn'}</strong>
      {tv ? <>
        <Roster s={s}/>
        {s.bid && <p className="ld-anyone">Anyone can call Liar at any time</p>}
      </> : <>
        {s.hand.length ? <Hand hand={s.hand} rolling={rolling}/> : <p>You’re out. Stay for the showdown!</p>}
        {mine ? <Controls s={s} act={act}/> : <>
          {s.bid && s.hand.length > 0 && s.bid.id !== s.me &&
            <button className="ld-call" onClick={() => act({ action:'liar' })}>Call Liar!</button>}
          <Roster s={s}/>
        </>}
      </>}
    </>}
  </section>;
}
