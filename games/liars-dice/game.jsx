import { useEffect, useState } from 'react';
import { Advance, nameOf, tv } from '../party/src/common';
import { faces, minimum, matches } from './rules';
import { instruments } from '../party/src/band';

// Phones roll their own dice: the cup rattle from the TV, and a buzz that
// follows the roll. The sound needs one tap on the page first (a browser rule).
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

// The roll, matched to the sound: four shakes, the slam, then the dice settling.
const ROLL_MS = 2500;
const SLAM_MS = 1550;
const SHAKES = [0, 370, 740, 1110];
const BOUNCES = [1600, 1650, 1710, 1780, 1860, 1950, 2050, 2160, 2280];

// Android: one continuous pattern of buzzes and gaps.
function buzzPattern() {
  const pulses = [...SHAKES.map(at => [at, 190]), [SLAM_MS, 110], ...BOUNCES.map((at, i) => [at, Math.max(14, 40 - i * 3)])];
  // Vibrate and pause alternate, starting with a zero-length vibrate.
  const pattern = [0];
  let now = 0;
  for (const [at, length] of pulses) {
    pattern.push(Math.max(0, at - now), length);
    now = at + length;
  }
  return pattern;
}

// iPhone: Safari ignores navigator.vibrate, but since iOS 18 toggling a
// switch control gives a light tap. Tap rapidly through each shake.
let haptic = null;
function tapHaptic() {
  if (!haptic) {
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    label.append(input);
    document.body.append(label);
    haptic = label;
  }
  haptic.click();
}
function rollFeel() {
  try {
    if (navigator.vibrate) navigator.vibrate(buzzPattern());
  } catch { /* not supported */ }
  if (/iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent))) {
    const taps = [...SHAKES.flatMap(at => [0, 45, 90, 135].map(d => at + d)), SLAM_MS, ...BOUNCES.slice(0, 6)];
    taps.forEach(at => setTimeout(tapHaptic, at));
  }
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
  return <button className={'ld-hand' + (rolling ? ' is-' + rolling : '')} onClick={() => {
    sessionStorage.setItem('ld-hidden', hidden ? 'no' : 'yes');
    hide(!hidden);
  }}>
    <small>{rolling === 'shake' ? 'Shaking your cup…' : 'Your dice · Tap to ' + (hidden ? 'peek' : 'hide')}</small>
    <span className="ld-row">{hand.map((d,i) => hidden || rolling === 'shake' ? <span className="ld-back" key={i}>★</span> : <Die value={d} key={i}/>)}</span>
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
  // 'shake' while the cup rattles, 'land' as the dice tumble out, then done.
  const [rolling, setRolling] = useState(null);
  useEffect(() => {
    if (tv || !rollKey || !s.hand?.length) return;
    rollFeel();
    setRolling('shake');
    const land = setTimeout(() => setRolling('land'), SLAM_MS);
    const done = setTimeout(() => setRolling(null), ROLL_MS);
    return () => { clearTimeout(land); clearTimeout(done); };
  }, [rollKey]);
  const offline = !s.players.find(p => p.id === active)?.connected;
  const final = Object.values(scores).filter(Boolean).length === 1;
  return <section className="ld-table">
    {!tv ? <div className="eyebrow">Round {round} · {total} dice · Ones wild</div> : <div className="ld-status">
      <span className="ld-chip"><small>Round</small><b>{round}</b></span>
      <span className="ld-chip"><small>Dice in play</small><b>{total}</b></span>
      <span className="ld-chip ld-wild"><Die value={1}/><small>Ones are<br/>wild</small></span>
    </div>}
    {result ? <>
      <h2>{nameOf(s,result.caller)} called Liar!</h2>
      <div className="ld-row ld-count"><Die value={s.bid.face}/> {result.actual} found · {s.bid.qty} bid</div>
      <p>{nameOf(s,result.loser)} {scores[result.loser] ? 'loses a die' : 'is out'}!
        {!final && ' ' + (result.right ? nameOf(s,result.caller) + ' was right and starts the next round, in a new seating order.'
          : nameOf(s,s.bid.id) + ' told the truth and starts the next round, in a new seating order.')}</p>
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
