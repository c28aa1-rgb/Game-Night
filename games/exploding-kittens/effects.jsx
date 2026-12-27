import { useReducedMotion } from 'motion/react';
import { Card, Crest } from './look';

export function CardBack() {
  return <span className="ek-back" aria-hidden="true"><Crest/></span>;
}

export function seatPoint(ids, id) {
  // Clockwise across the top and back along the bottom. Eliminated seats
  // stay put so a revival or a card flight always lands in the same spot.
  const index = ids.indexOf(id);
  const split = Math.ceil(ids.length / 2);
  const top = index < split;
  const count = top ? split : ids.length - split;
  const column = top ? index : ids.length - 1 - index;
  const spacing = Math.min(27, 94 / count);
  return [50 + (column - (count - 1) / 2) * spacing, top ? 8.6 : 91.4];
}

// Keep the markers on the original cards through the crossing. The bottom
// card starts behind the stack. Neither end reveals a hidden card face.
export function DeckEffect({ s }) {
  const e = s.event;
  if (e?.kind === 'play' && e.move === 'swap' && s.left > 1) return <div className="ek-exchange" aria-hidden="true">
    {['Top','Bottom'].map(label => <div key={label}><CardBack/><b>{label}</b></div>)}
  </div>;
  if (e?.kind === 'raised' || (e?.kind === 'draw' && e.bottom) ||
      (s.phase === 'inspect' && s.arranging === 'heck')) {
    return <div className={'ek-under ' + (e.kind === 'raised' ? 'raised' : '')} aria-hidden="true">
      <CardBack/><b>Bottom</b>
    </div>;
  }
  const count = e?.kind === 'peeked' || e?.kind === 'sorted' ? e.count :
    s.phase === 'arrange' ? Math.min(s.left, e?.move === 'alter5' ? 5 : 3) :
    s.phase === 'inspect' ? 1 : 0;
  if (!count) return null;
  return <div className={'ek-spread-backs' + (e.kind === 'sorted' ? ' sorted' : '')} aria-hidden="true">
    {Array.from({length:count}, (_,i) => <div key={i} style={{'--angle':(i-(count-1)/2)*16+'deg'}}><CardBack/></div>)}
  </div>;
}

// Only backs travel between seats. A fresh event remounts this layer so a
// fast next play, an Undo or a Nope clears the previous flight immediately.
export function Flights({ s }) {
  const e = s.event;
  const reduced = useReducedMotion();
  if (!e || reduced || !['turn','sip'].includes(s.phase)) return null;
  const point = id => seatPoint(s.ids,id);
  const pile = [42,53], discard = [58,53];
  const routes = [];
  if (e.kind === 'given' || (e.kind === 'three' && e.found)) routes.push([point(e.target),point(e.id)]);
  if (e.kind === 'five') routes.push([discard,point(e.id)]);
  if (e.kind === 'draw' || e.shielded) routes.push([e.bottom ? [37,60] : pile,point(e.id)]);
  if (e.kind === 'hidden') routes.push([point(e.id),pile]);
  if (e.kind === 'blocked') routes.push([point(e.target),point(e.id)]);
  for (const id of e.from || []) routes.push([point(id),e.move === 'feed' ? point(e.target) : pile]);
  if (!routes.length) return null;
  return <div className="ek-flights" aria-hidden="true">
    {routes.map(([[x,y],[u,v]],i) => <div key={i} style={{
      left:x+'%', top:y+'%', '--dx':u-x+'cqw','--dy':v-y+'cqh',
      '--tilt':(u>x ? 1 : -1)*20+'deg', animationDelay:(e.bottom ? .77 : i*.07)+'s'
    }}><CardBack/></div>)}
  </div>;
}

export function accent(e, phase) {
  if (!e) return;
  if (e.kind === 'cap') return e.off ? 'NOPE!' : 'BACK ON!';
  if (phase === 'react') return;
  if (e.kind === 'passed') return e.move === 'superSkip' ? 'SUPER SKIP!' : 'SKIP!';
  if (e.kind === 'asked') return 'FAVOR';
  if (e.kind === 'blocked') return 'BLOCKED!';
  if (e.kind === 'three' && !e.found) return 'MISS!';
  if (e.kind === 'play') return {
    reverse:'REVERSE!', blind:'BLINDED!', mark:'MARKED!', steal:'DIBS!',
    tower:e.shielded && 'SHIELDED!', bark:e.victim ? 'DEFUSED!' : 'WOOF!',
    arm:'GODCAT VS DEVILCAT', bomb:'CATOMIC!', deadAttack:'ATTACK OF THE DEAD'
  }[e.move];
}

export function Stamp({ s }) {
  const text = accent(s.event,s.phase);
  if (!text) return null;
  return <span aria-hidden="true" className="ek-stamp" data-stop={s.event.kind==='cap' && s.event.off}>{text}</span>;
}

export function Orbit() {
  return <div aria-hidden="true" className="ek-orbit">
    <div className="ek-horizon"/>
    {Array.from({length:27},(_,i) => <span key={i} style={{
      '--angle': i*137.5+'deg', '--delay': (i%9)*.076+'s', '--distance': 30 + i%5*5+'%'
    }}/>)}
  </div>;
}

export function FlipKitten() {
  return <div className="ek-flip"><Orbit/><div className="ek-flipper">
    <CardBack/><Card type="implode"/>
  </div></div>;
}
