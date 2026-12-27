import { useEffect, useRef, useState } from 'react';
import { nameOf, tv } from '../party/src/common';
import { buzz } from '../party/src/haptics';
import { Card, Crest, Seat } from './look';
import { CardBack, FlipKitten, Orbit, seatPoint } from './effects';
import { cards, flavorHelp } from './cards';

export function Bolt() {
  return <svg className="ek-bolt" aria-hidden="true" viewBox="0 0 48 64">
    <path d="M24 2H45L28 25H43L6 62L18 34H3Z" fill="currentColor" stroke="#53180c" strokeWidth="2" strokeLinejoin="round"/>
  </svg>;
}

export function Attack({ s }) {
  const hit = s.event?.kind === 'dared' && s.event.target === s.active;
  return <div className="ek-attack" key={s.turns} role="status">
    <Bolt/><div><strong>Under attack</strong>
      <span>{hit && s.event.addedTo ? s.event.addedTo + ' + 2 turns' : s.turns === 1 ? 'Last turn' : 'Turns left'}</span>
    </div><b>×{s.turns}</b>
  </div>;
}

// Use the public event recipient, not the turn owner. Intercepts, Barking
// Kittens and Armageddon can all hit someone other than the active player.
function reaction(s, id) {
  const e = s.event;
  if (!e) return;
  if (e.kind === 'cap') return e.on === id ? 'cancel' : undefined;
  if (s.phase === 'react') return;
  if (e.id === id) {
    if (e.kind === 'danger') return e.move === 'implode' ? 'pull' : 'fuse';
    if (e.kind === 'burst') return e.move === 'implode' ? 'collapse' : 'blast';
    if (e.kind === 'flipped') return 'flip';
    if (e.kind === 'tap') return 'save';
    if (e.kind === 'hidden') return 'send';
    if (['draw','given','blocked','five'].includes(e.kind) || e.shielded || (e.kind === 'three' && e.found)) return 'catch';
  }
  if (e.victim === id) return 'save';
  if (e.revived === id) return 'revive';
  if (e.winner === id) return 'prize';
  if ((e.kind === 'dared' && e.target === id) ||
      (e.kind === 'play' && ['personal','deadAttack'].includes(e.move) && s.attacked && s.active === id)) return 'strike';
  if (e.target === id) {
    if (e.kind === 'blocked') return 'block';
    if (e.kind === 'given' || (e.kind === 'three' && e.found)) return 'send';
    return 'target';
  }
}

const status = {fuse:'In danger!', pull:'Imploding!', flip:'Face up', save:'Defused!', revive:'Revived!', prize:'Godcat!', block:'Blocked!'};

function Fuse() {
  return <svg className="ek-lit" viewBox="0 0 90 100" aria-hidden="true">
    <g stroke="#1a1026" strokeWidth="5" strokeLinejoin="round">
      <path d="M44 41Q27 3 65 20" fill="none" strokeWidth="9"/>
      <path d="M44 41Q27 3 65 20" fill="none" stroke="#ffce6e"/>
      <path fill="#30223d" d="M24 45l-2-12 24-6 4 12Q70 45 70 67A32 32 0 1 1 24 45Z"/>
      <path d="M14 65q2-11 12-14" stroke="#fff6d9" strokeLinecap="round" fill="none"/>
      <path d="M38 52l6 18m2 9v.3" stroke="#ffda65" strokeWidth="7" strokeLinecap="round"/>
    </g>
    <g className="ek-ember">
      <path fill="#ffe469" stroke="#fa601a" strokeWidth="4" d="M65 1l5 13 15-3-10 11 10 12-15-4-5 13-5-14-14 4 10-11-10-12 14 4Z"/>
      <circle cx="65" cy="22" r="6" fill="#fff"/>
    </g>
  </svg>;
}

function SeatEffect({ effect }) {
  if (effect === 'fuse') return <Fuse/>;
  if (['save','revive','block'].includes(effect)) return <svg className="ek-saved" viewBox="0 0 64 72" aria-hidden="true">
    <path fill="#1a7757" stroke="#bcffab" strokeWidth="5" d="M32 4Q48 13 60 13V31Q60 55 32 68Q4 55 4 31V13Q17 13 32 4Z"/>
    <path d="M17 34l10 10 20-22" fill="none" stroke="#fff9d8" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
  if (effect === 'blast' || effect === 'collapse') return <div className="ek-shards" aria-hidden="true">
    {Array.from({length:16}, (_,i) => <i key={i} style={{'--angle':(i*22.5+12)+'deg', '--range':(4 + i%4 * 1.8)+'em'}}/>)}
  </div>;
  if (effect === 'strike') return <div className="ek-zap"><Bolt/></div>;
}

export function Players({ s }) {
  return <ol className="su-players" aria-label="Players">{s.ids.map((id,i) => {
    const out = s.out.includes(id);
    const active = id === (s.hider || s.active) && !out;
    const [x,y] = seatPoint(s.ids,id);
    const effect = reaction(s,id);
    const hit = id === s.active && s.attacked && !out && !status[effect];
    const style = { left: x+'%', top: y+'%', '--arrival': s.event?.bottom ? '1.44s' : '.67s' };
    // Restart impacts on consecutive plays, without replaying them for
    // timer ticks or when another player reconnects.
    return <li key={effect ? id + ':' + s.event.n : id} className={out ? 'out' : active ? 'active' : ''} style={style}
      data-row={y < 50 ? 'top' : 'bottom'} data-hit={hit} data-effect={effect}>
      {effect && <SeatEffect effect={effect}/>}
      {['target','strike','prize','catch','revive'].includes(effect) &&
        <span className="ek-seat-pulse" data-good={['prize','catch','revive'].includes(effect)} aria-hidden="true"/>}
      <Seat index={i} out={out}/>
      <span>{nameOf(s, id)}</span>
      <b>{out ? 'Out' : status[effect] || s.held[id] + (s.held[id] === 1 ? ' card' : ' cards')}</b>
      {hit && <strong className="ek-strike" key={s.turns}><Bolt/>×{s.turns}</strong>}
    </li>;
  })}</ol>;
}

export function Risk({ s }) {
  return <div className="ek-risk" style={{'--risk': s.risk + '%'}}>
    <b>{s.risk}%</b><div><strong>{s.shaken} Exploding Kitten{s.shaken !== 1 && 's'}</strong>
    <small>{s.left} cards left · {s.face === 0 ? 'Imploding Kitten next' : 'Draw chance'}</small></div>
  </div>;
}

export function FaceDownHand({ s, target, slot, choose }) {
  const length = s.held[target];
  const size = Math.ceil(length / Math.max(1, Math.ceil(length / 7)));
  const fan = useRef(null);
  useEffect(() => { fan.current?.scrollIntoView({block:'center'}); }, [target]);
  if (!length) return null;
  return <div ref={fan} className="ek-steal">
    <strong>{target === s.me ? 'Pick a face-down card to give' : 'Pick a card from ' + nameOf(s,target)}</strong>
    <div className="ek-fingers" role="group" aria-label="Face-down hand">
      {Array.from({length:Math.ceil(length/size)}, (_,row) => {
        const n = Math.min(size, length - row * size);
        return <div key={row}>{Array.from({length:n}, (_,i) => {
          const j = row * size + i, offset = i - (n-1)/2;
          return <button key={j} style={{'--tilt':offset * 5 + 'deg','--lift':offset**2 * 2+'px'}}
            aria-label={'Card ' + (j+1) + ' of ' + length} aria-pressed={j===slot}
            onClick={() => {choose(j); buzz([20],[0]);}}><CardBack/><b>{j+1}</b></button>;
        })}</div>;
      })}
    </div>
  </div>;
}

export function Receipt({ s }) {
  const r = s.receipt;
  const [closed, close] = useState(null);
  if (!r || r.id === closed) return null;
  return <button key={r.id} className="ek-receipt" onClick={() => close(r.id)}>
    <Card type={r.type}/><span aria-live="polite">
      <small>{s.got && s.event.bottom && 'From the bottom · '}{r.sheltered ? 'Sheltered by Streaking Kitten' : 'You drew'}</small>
      <strong>{cards[r.type].name}</strong>
      {!r.sheltered && <span>{cards[r.type].help || flavorHelp}</span>}
    </span><b aria-label="Dismiss">×</b>
  </button>;
}

export function Danger({ s, act }) {
  const move = s.event.move;
  const safe = s.phase === 'defuse';
  const imploding = move === 'implode';
  return <div className="ek-danger" data-implode={imploding} role="status">
    <div className="ek-kicker">{tv ? nameOf(s,s.event.id) + ' drew' : 'In your hand'}{s.event.bottom && ' · From the bottom'}</div>
    <h2>{cards[move].name}!</h2>
    <div className="ek-danger-cards">
      {imploding && <Orbit/>}
      <Card type={move}/>{s.rescue && <Card type={s.rescue}/>}
    </div>
    {safe ? tv ? <p>Waiting for {nameOf(s,s.hider)} to defuse</p> : <>
      <p>You’re safe. Take your time.</p>
      <button className="primary" onClick={() => act({action:'defuse'})}>
        {s.rescue === 'tap' ? 'Defuse' : 'Defuse with ' + cards[s.rescue].name}
      </button></> : <p>{move === 'implode' ? 'Face up · cannot be defused' : 'No Defuse left!'}</p>}
  </div>;
}

export function Hide({ s, act }) {
  const [depth, set] = useState(0);
  const choose = n => {
    set(Math.max(0, Math.min(s.left,n)));
    if (n !== depth) buzz([10],[0]);
  };
  const portion = depth / Math.max(1,s.left);
  function drag(e) {
    const box = e.currentTarget.getBoundingClientRect();
    choose(Math.round((e.clientY - box.top) * s.left / box.height));
  }
  const text = depth === 0 ? 'On top · next draw' : depth === s.left ? 'At the bottom' : depth + (depth === 1 ? ' card above' : ' cards above');
  return <section className="ek-placement">
    <div className="ek-position">
      <div className="ek-column" role="slider" tabIndex={0} aria-label="Position in draw pile" aria-orientation="vertical"
        aria-valuemin={1} aria-valuemax={s.left+1} aria-valuenow={depth+1} aria-valuetext={text}
        onKeyDown={e => {
          const keys = {ArrowDown:depth+1, ArrowUp:depth-1, End:s.left, Home:0};
          if (e.key in keys) {e.preventDefault(); choose(keys[e.key]);}
        }}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag(e); }}
        onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e); }}>
        {Array.from({length:Math.min(24,s.left)}, (_,i) => {
          const fraction = (i+.5) / Math.min(24,s.left);
          return <i key={i} style={{top:fraction*100+'%', '--gap':fraction < portion ? '-18px':'18px'}}/>;
        })}
        <div style={{top:portion*100+'%'}}>{s.event.kind === 'flipped' ? <FlipKitten/> : <Card type={s.hazard}/>}<span>◀</span></div>
      </div>
      <div className="ek-depth">
        <small>Position</small>
        <output>{depth+1} <small>/ {s.left+1}</small></output>
        <strong>{text}</strong>
        <div><button aria-label="One higher" disabled={!depth} onClick={() => choose(depth-1)}>↑</button>
          <button aria-label="One lower" disabled={depth===s.left} onClick={() => choose(depth+1)}>↓</button></div>
        <p>Drag the card or use the arrows.</p>
      </div>
    </div>
    <div className="su-row">
      <button className="minor" onClick={() => choose(0)}>Top</button>
      <button className="minor" onClick={() => choose(Math.floor(Math.random()*(s.left+1)))}>Random</button>
      <button className="minor" onClick={() => choose(s.left)}>Bottom</button>
    </div>
    <button className="primary" onClick={() => act({action:'hide', depth})}>Put it here</button>
  </section>;
}

function Sparks({ win }) {
  return <div className="ek-sparks" aria-hidden="true">{Array.from({length:win ? 68 : 40}, (_,i) => {
    const angle = i * 2.4, radius = 16 + i % 7 * 4;
    return <i key={i} style={{'--x':(win ? (i*73)%106-53 : Math.cos(angle)*radius)+'vw',
      '--y':(win ? 115 : Math.sin(angle)*radius)+'vh', '--delay':(i%11)*(win ? .16 : .014)+'s',
      '--color':(win ? ['#ffcd69','#f67584','#b3f5cc','#f5ede0','#7dd9ff'] : ['#ffbd4a','#fff0c1','#ea4830'])[i%(win?5:3)]}}/>;
  })}</div>;
}

export function Burst({ s }) {
  const mine = s.me === s.event.id;
  const imploded = s.event.move === 'implode';
  return <div className="ek-boom" data-implode={imploded} role="status">
    {imploded ? <div className="ek-collapse"><Orbit/><strong>FWOMP!</strong></div> : <>
      <Sparks/>
      <div className="ek-cloud"><strong>BOOM!</strong></div>
    </>}
    <h2>{mine ? 'You’re' : nameOf(s,s.event.id)+' is'} out!</h2>
  </div>;
}

export function Victory({ s }) {
  const winner = s.winners[0];
  return <section className="ek-victory">
    <Sparks win/>
    <div className="ek-winner">
      <svg viewBox="0 0 150 84" className="ek-crown" aria-hidden="true">
        <path d="M22 71L6 11L48 41L75 4L102 41L144 11L128 71Z" fill="#ffcb53" stroke="#fff2ae" strokeWidth="5"/>
        <path d="M24 78H126" stroke="#ffb238" strokeWidth="9" strokeLinecap="round"/>
        <path d="M75 31L86 46L75 61L64 46Z" fill="#df3c35"/>
      </svg>
      <Crest/>
    </div>
    <div className="ek-kicker">Last one standing</div>
    <h1>{winner === s.me ? 'You win!' : nameOf(s,winner) + ' wins!'}</h1>
    <div className="ek-trophy-fan">{['pass','grape','tap','toast','cap'].map((type,i) =>
      <div key={type} style={{'--tilt':(i-2)*18+'deg'}}><Card type={type}/></div>)}</div>
    {tv && <ol>{[winner,...[...s.out].reverse()].map((id,i) =>
      <li key={id}><b>#{i+1}</b><span>{nameOf(s,id)}</span></li>)}</ol>}
  </section>;
}
