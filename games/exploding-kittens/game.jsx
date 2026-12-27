import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { nameOf, own, tv, Timer } from '../party/src/common';
import { buzz } from '../party/src/haptics';
import { cards, decks, order, composition, flavorHelp, play } from './cards';
import { Card, color, Crest } from './look';
import { CardBack, DeckEffect, Flights, FlipKitten, Stamp } from './effects';
import { Sidelines } from './sidelines';
import { Attack, Burst, Danger, Hide, Players, Receipt, Risk, FaceDownHand } from './scenes';
export { Victory as ExplodingKittensWin } from './scenes';


const label = { pair: 'pair', three: 'three of a kind', five: 'five different cards' };
const called = kind => cards[kind]?.name || label[kind];
const count = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);

// One sentence for the latest thing that happened.
function story(s) {
  const e = s.event;
  if (!e) return 'Eight cards each, including a ' + (s.settings?.deck === 4 ? 'Zombie Kitten' : 'Defuse') + '.';
  const who = id => id === s.me ? 'You' : nameOf(s, id);
  const whom = id => id === s.me ? 'you' : nameOf(s, id);
  const a = who(e.id), b = whom(e.target);
  switch (e.kind) {
    case 'draw': return (s.got ? 'You drew ' + cards[s.got].name : a + ' drew a card') + (e.bottom ? ' from the bottom.' : '.');
    case 'raised': return a + ' moved the bottom card to the top.';
    case 'sorted': return a + ' reordered the top ' + count(e.count, 'card') + '.';
    case 'blocked': return who(e.target) + ' blocked the theft with Tower of Power.';
    case 'danger': return a + ' drew an ' + cards[e.move].name + '!';
    case 'flipped': return a + ' flipped the Imploding Kitten face up.';
    case 'tap': return a + ' used ' + cards[e.move].name + (e.revived ? ' and revived ' + whom(e.revived) : '') + '.';
    case 'bury': return a + ' chose a card to bury.';
    case 'burst': return a + (e.move === 'implode' ? ' imploded!' : ' exploded!');
    case 'hidden': return a + ' returned a card to the deck.';
    case 'play':
      if (e.winner) return who(e.winner) + ' got Godcat. ' + who(e.victim) + ' defused Devilcat.';
      if (e.victim) return who(e.victim) + ' defused Barking Kitten.';
      return a + ' played ' + called(e.move) + (e.target && ['blind','steal','mark'].includes(e.move) ? ' on ' + b : '') + '.';
    case 'cap': return a + ' played ' + cards.cap.name + '. ' + (e.on === s.me ? 'Your' : nameOf(s, e.on) + '’s') + ' card is cancelled'
      + (e.off ? '.' : ', so ' + called(e.move) + ' is back on.');
    case 'asked': return a + ' asked ' + b + ' for a card.';
    case 'given': return a + ' took ' + (s.got ? cards[s.got].name : 'a card') + ' from ' + b + '.';
    case 'passed': return a + (e.move === 'superSkip' ? ' skipped all remaining turns.' : ' skipped a turn.');
    case 'dared': return a + ' attacked ' + b + ' · ' + e.turns + ' turns.';
    case 'dug': return a + ' shuffled the deck.';
    case 'peeked': return a + ' looked at ' + count(e.count, 'card') + '.';
    case 'unseen': return 'Action cancelled.';
    case 'three': return a + ' asked ' + b + ' for ' + cards[e.want].name + (e.found ? ' and got it.' : '. No luck.');
    case 'five': return a + ' took ' + cards[e.want].name + ' from the discard pile.';
  }
}

function headline(s) {
  const mine = s.me === s.active, name = nameOf(s, s.active);
  if (s.phase === 'defuse' || s.phase === 'danger') return called(s.event.move) + '!';
  if (s.phase === 'burst') return s.event.id === s.me ? 'You’re out!' : nameOf(s,s.event.id) + ' is out!';
  if (s.phase === 'react') return called(s.open.kind);
  if (s.phase === 'arrange' || s.phase === 'inspect') return mine ? cards[s.arranging].name : name + ' is choosing';
  if (s.phase === 'sip') return s.asked === s.me ? 'Give ' + name + ' a card' : nameOf(s, s.asked) + ' is choosing a card';
  if (s.phase === 'tap') return s.hider === s.me ? (s.event.kind === 'tap' ? 'Defused!' : 'Choose a position') : nameOf(s,s.hider) + ' is placing a card';
  if (!s.players.find(p => p.id === s.active)?.connected) return 'Waiting for ' + name + ' to reconnect';
  return mine ? 'Your turn' : name + '’s turn';
}

function DrawPile({ s }) {
  const shuffling = s.event?.kind === 'dug' || (s.event?.kind === 'play' && s.phase !== 'react' && ['bomb','collect','grave'].includes(s.event?.move));
  return <div className="su-deck">
    <div className="su-pile" role="img" aria-label={s.left + ' cards left in the deck'}>
      {Array.from({ length: Math.min(5, Math.ceil(s.left / 8)) }, (_, i) => <i key={i} style={{ '--i': i }} />)}
      <strong><Crest/>{s.left}</strong>
      {shuffling && <div key={s.event.n} className="ek-shuffle">{Array.from({length:8},(_,i) =>
        <div key={i} style={{'--offset':(i%2 ? 85 : -85)+'%', '--tilt':(i%2 ? 22 : -22)+'deg',animationDelay:i*.063+'s'}}><CardBack/></div>)}</div>}
      <DeckEffect key={s.event?.n} s={s}/>
    </div>
    <span>Draw pile</span>
  </div>;
}

function DiscardPile({ s }) {
  const reduced = useReducedMotion();
  const top = s.empties.slice(-4);
  return <div className="su-discard">
    <div className="su-fan">{!top.length && <i><Crest/></i>}
      <AnimatePresence initial={false}>{top.map((type, i) => {
        const n = s.empties.length - top.length + i;
        return <motion.span key={n + type} initial={{ y: -90, opacity: 0, rotate: 24 }} animate={{ x: (i - top.length + 1) * 10 + '%', y: 0, opacity: 1, rotate: (n * 47 % 13) - 6 }}
          exit={{ opacity: 0 }} transition={reduced ? {duration:0} : {type:'spring', stiffness:320, damping:24}}><Card type={type} /></motion.span>;
      })}</AnimatePresence>
    </div>
    <span>Discard pile</span>
  </div>;
}

function Hand({ s, picked, tap, multiple = false }) {
  // Keep both reactions visible even if the hand scrolls to several rows.
  const first = s.hazard ? [s.hazard, s.rescue].filter(Boolean) : [];
  const types = [...first, ...order.filter(type => !first.includes(type))].filter(type => s.hand.some(c => c.type === type));
  const columns = Math.min(4, types.length);
  return <><div className="su-count">Your hand <b>{count(s.hand.length, "card")}</b></div><div className="su-hand" role="group" aria-label="Your hand">{types.map((type,i) => {
    const center = (Math.min(columns,types.length - Math.floor(i/columns)*columns)-1)/2;
    const offset = i%columns-center;
    const tilt = i%8 - (Math.min(8,types.length-Math.floor(i/8)*8)-1)/2;
    const stack = s.hand.filter(card => card.type === type);
    const selected = stack.filter(card => picked.includes(card.id)).length;
    const total = stack.length;
    return <button key={type} style={{'--angle':offset*4+'deg','--rise':offset**2*3+'px','--wide':tilt*3+'deg','--arc':tilt**2*1.45+'px'}}
      data-hazard={type === s.hazard} data-rescue={type === s.rescue}
      data-fresh={s.receipt?.type === type} aria-pressed={selected > 0} className={total > 1 ? 'stack' : ''}
      aria-label={cards[type].name + ', ' + total + ' held, ' + selected + ' selected'}
      onClick={() => {buzz([12],[0]); multiple ? tap(stack, selected) : tap(stack[0].id);}}>
      <Card type={type} />
      {total > 1 && <span className="su-quantity">{selected ? selected + '/' + total : '×' + total}</span>}
    </button>;
  })}</div></>;
}

function Turn({ s, act }) {
  const [picked, pick] = useState([]);
  const [target, aim] = useState(null);
  const [slot, choose] = useState(null);
  const [want, ask] = useState(null);
  useEffect(() => { pick([]); aim(null); ask(null); choose(null); }, [s.turn]);
  const chosen = picked.map(id => s.hand.find(c => c.id === id)).filter(Boolean);
  const move = play(chosen.map(c => c.type), s.empties[s.empties.length - 1]);
  const counts = composition(s.settings?.deck, s.ids.length, s.settings?.packs);
  const wanted = move?.want === 'hand' ? order.filter(type => type !== 'shaken' && counts[type]) : move?.want === 'discard' ? order.filter(type => s.empties.includes(type)) : [];
  const ready = move && (move.kind !== 'pair' || slot !== null) && (!move.target || target) && (!move.want || wanted.includes(want));
  const only = chosen.length === 1 && cards[chosen[0].type];
  const hint = !chosen.length ? 'Tap a stack again for a pair or triple. Draw to end your turn.' :
    only ? only.flavor ? flavorHelp : only.help : move?.kind === 'pair' ? 'Choose a player, then pick one of their face-down cards.' :
    move?.kind === 'three' ? 'Name a card. If they have it, it’s yours.' :
    move?.kind === 'five' ? wanted.length ? 'Take any card from the discard pile.' : 'No cards discarded yet.' : 'Those cards don’t do anything together.';
  function tap(stack, selected) {
    const other = chosen.filter(card => card.type !== stack[0].type);
    // Pairs and triples use distinct card IDs. Five-card combos require five different types.
    const limit = Math.min(3, stack.length, 5 - other.length);
    if (!limit) return;
    pick([...other, ...stack.slice(0, selected < limit ? selected + 1 : 0)].map(card => card.id));
    aim(null); ask(null); choose(null);
  }
  return <>
    {s.peek && <section className="su-panel su-peek"><p>Next cards, starting from the top</p>
      <div>{s.peek.map((type, i) => <Card key={i} type={type} small />)}</div></section>}
    <Hand s={s} picked={picked} tap={tap} multiple />
    <p className="su-hint" aria-live="polite">{only && <strong>{only.name} · </strong>}{hint}</p>
    {move?.target && <div className="su-choose" role="group" aria-label="Choose a player">{s.ids.filter(id => id !== s.me && !s.out.includes(id)).map(id =>
      <button key={id} aria-pressed={target === id} disabled={['sip','mark','pair','three'].includes(move.kind) && !s.held[id]} onClick={() => {aim(id); choose(null);}}>{nameOf(s, id)} <small>{s.held[id]}</small></button>)}</div>}
    {move?.kind === 'pair' && target && <FaceDownHand s={s} target={target} slot={slot} choose={choose}/>}
    {move?.want && <div className="su-choose" role="group" aria-label="Choose a card">{wanted.map(type =>
      <button key={type} aria-pressed={want === type} style={{ '--card': color(type) }} onClick={() => ask(type)}>{cards[type].name}</button>)}</div>}
    {chosen.length > 0 && <button className="su-clear" onClick={() => { pick([]); aim(null); ask(null); choose(null); }}>Clear selection · {chosen.length}</button>}
    <div className="su-actions">
      <button className="su-play" disabled={!ready} onClick={() => act({ action: 'play', cards: picked, target, want, slot })}>
        {move?.kind === 'pair' ? (slot === null ? 'Take card' : 'Take card #' + (slot+1)) : move ? 'Play ' + called(move.kind) : 'Play'}</button>
      <button className="primary" onClick={() => act({ action: 'draw' })}>Draw a card</button>
    </div>
  </>;
}

function Give({ s, act }) {
  const [picked, pick] = useState(null);
  return <>
    {s.blind ? <FaceDownHand s={s} target={s.me} slot={picked} choose={pick}/> :
      <Hand s={s} picked={[picked]} tap={pick} />}
    <div className="su-actions"><button className="primary" disabled={picked == null} onClick={() => act(s.blind ? {action:'give', slot:picked} : {action:'give', card:picked})}>Give this card</button></div>
  </>;
}

// Stays on screen until the next move, on everyone's turn.
function Nope({ s, act }) {
  if (!s.open || s.open.last === s.me || s.out.includes(s.me)) return null;
  const caps = s.hand.filter(c => c.type === 'cap').length;
  if (!caps) return null;
  const whose = s.open.last === s.open.id ? called(s.open.kind) : cards.cap.name;
  return <button className="su-cap" onClick={() => act({ action: 'cap' })}>
    <b>{cards.cap.name}</b><span>Cancel {nameOf(s, s.open.last)}’s {whose}</span></button>;
}

function Review({ s, act }) {
  const [positions, set] = useState(s.peek.map((_,i)=>i));
  const sorting = s.phase === 'arrange';
  return <div className="su-panel su-review">
    <p>{sorting ? 'Tap a card to move it to the top. Left draws first.' : cards[s.arranging].help}</p>
    <div>{positions.map(i => <button key={i} disabled={!sorting} onClick={() => set([i,...positions.filter(n=>n!==i)])}>
      <Card type={s.peek[i]} />{cards[s.peek[i]].name}</button>)}</div>
    <button className="primary" onClick={() => act({action:'resolve', order:positions, choice:'keep'})}>
      {sorting ? 'Confirm order' : s.arranging === 'bury' ? 'Choose a position' : 'Draw this card'}</button>
    {!sorting && s.arranging !== 'bury' && <button onClick={() => act({action:'resolve',choice:'other'})}>
      {s.arranging === 'heck' ? 'Move to top' : 'Draw the next card'}</button>}
  </div>;
}

function Phone({ s, act }) {
  const mine = s.me === s.active, out = s.out.includes(s.me);
  const waiting = s.phase === 'sip' ? s.asked : s.hider || s.active;
  const offline = !s.players.find(p => p.id === waiting)?.connected;
  const [look, see] = useState(null);
  useEffect(() => { see(null); }, [s.turn]);
  const peeked = s.hand.find(c => c.id === look);
  useEffect(() => {
    if (s.phase === 'burst' || ['danger','defuse'].includes(s.phase) && s.me === s.hider || s.event?.kind === 'dared' && mine) buzz([90, 40, 90, 40, 300], [0, 90, 180, 270, 360, 450]);
    else if (s.phase === 'turn' && mine || s.phase === 'sip' && s.asked === s.me) buzz([40], [0]);
  }, [s.phase, s.active, s.turns]);
  if (s.phase === 'burst' && s.event.id === s.me) return <Burst s={s}/>;
  const hazard = ['defuse','danger'].includes(s.phase);
  if (hazard && s.hider === s.me) return <section className="su-phone">
    <Danger s={s} act={act}/>
    <Hand s={s} picked={[look]} tap={id => see(id === look ? null : id)}/>
    {peeked && <p className="su-hint">{cards[peeked.type].name} · {cards[peeked.type].help || flavorHelp}</p>}
  </section>;
  const placing = s.phase === 'tap' && s.hider === s.me;
  return <section className="su-phone" data-active={mine && !out}>
    {mine && s.attacked && !placing && <Attack s={s}/>}
    <div className="ek-person"><div className="ek-emblem" key={s.event?.n}><Crest/>{s.event?.id === s.me && <DeckEffect s={s}/>}</div><div><h2>{headline(s)}{mine && s.turns > 1 && s.phase === 'turn' && <small>{s.turns} turns to take</small>}</h2>
    <p key={s.event?.n} className="su-story" aria-live="polite">{s.phase === 'burst' ? 'Next turn coming up' : story(s)}</p>

    </div></div>
    {!placing && !out && <Risk s={s}/>}
    {!placing && !out && s.phase === 'turn' && <Receipt s={s}/>}
    {s.got && s.event.kind === 'given' && <div className="ek-gift"><Card type={s.got}/>
      {s.me === s.event.id ? 'You took ' : 'You gave away '}{cards[s.got].name}</div>}
    {s.clue != null && <p className="ek-secret">Clairvoyance · position {s.clue+1}</p>}
    {s.shared && <p className="ek-secret">Shared with you · {s.shared.map(t=>cards[t].name).join(' → ')}</p>}
    <Nope s={s} act={act} />
    {s.phase === 'react' && <p className="su-wait">Nope window <Timer key={s.turn} remaining={s.remaining} /></p>}
    {out ? <p className="su-hint">You’re out. Watch the table to see who survives.</p> :
      placing ? <Hide s={s} act={act} /> :
      s.phase === 'sip' && s.asked === s.me ? <Give s={s} act={act} /> :
      mine && ['inspect','arrange'].includes(s.phase) ? <Review key={s.turn} s={s} act={act} /> :
      s.blind ? <div className="su-panel">Your hand is hidden until you draw.{mine && s.phase === 'turn' && <>
        <button onClick={() => act({action:'blind'})}>Try Skip or Shuffle, otherwise draw</button>
        <button className="primary" onClick={() => act({action:'draw'})}>Draw a card</button></>}</div> :
      s.phase === 'turn' && mine ? <Turn s={s} act={act} /> :
      <><Hand s={s} picked={[look]} tap={id => see(id === look ? null : id)} />
        <p className="su-hint">{peeked ? cards[peeked.type].name + " · " + (cards[peeked.type].help || flavorHelp) : 'Tap a card to see what it does.'}</p></>}
    {offline && own(s) && waiting !== s.me && ['turn', 'defuse', 'tap', 'sip', 'arrange', 'inspect'].includes(s.phase) &&
      <button className="minor" onClick={() => act({ action: 'advance' })}>Move on without {nameOf(s, waiting)}</button>}
  </section>;
}

function Table({ s }) {
  const event = s.event;
  const live = s.ids.filter(id => !s.out.includes(id));
  const next = live[(live.indexOf(s.active) + s.direction + live.length) % live.length];
  if (s.phase === 'burst') return <Burst s={s}/>;
  if (s.phase === 'defuse' || s.phase === 'danger') return <Danger s={s}/>;
  if (s.phase === 'tap') return <div className="ek-return" data-flipped={event.kind==='flipped'}>
    {event.kind === 'bury' ? <CardBack/> : event.kind === 'flipped' ? <FlipKitten/> : <Card type={event.move}/>}
    <div><div className="ek-kicker">{event.kind === 'tap' ? 'Defused!' : event.kind === 'flipped' ? 'Face up · Lethal when drawn again' : 'Bury'}</div>
      <h2>{headline(s)}</h2><p>{story(s)}</p></div>
  </div>;
  return <div className="su-center">
    <div className="ek-kicker">{decks[s.settings?.deck || 0].name}</div>
    <h2>{headline(s)}</h2>
    <div className="ek-mid">
      <Risk s={s}/>
      <div className="su-piles"><DrawPile s={s}/><DiscardPile s={s}/><Stamp key={event?.n} s={s}/></div>
      {s.attacked ? <Attack s={s}/> :
        <div className="ek-next"><span>{s.direction === 1 ? '↻' : '↺'}</span><small>Up next</small><strong>{nameOf(s,next)}</strong></div>}
    </div>
    <p key={event?.n} className="su-story" aria-live="polite">{story(s)}</p>
    {s.reveal && <p className="ek-secret">{s.reveal.map(t=>cards[t].name).join(' → ')}</p>}
    {s.face >= 0 && <p>Imploding Kitten · position {s.face+1}</p>}
    {s.marked?.length > 0 && <small>{s.marked.map(({id,type}) => nameOf(s,id)+' · '+cards[type].name).join(' / ')}</small>}
    <p className="su-wait">{s.phase === 'react' ? <>Nope window <Timer key={s.turn} remaining={s.remaining}/></> :
      s.open ? 'Nope works until the next move.' : ''}</p>
  </div>;
}

export default function ExplodingKittens({ s, act }) {
  if (!tv) return <Phone s={s} act={act}/>;
  return <section className={'su-table ' + s.phase}>
    <Sidelines/>
    <Players s={s}/>
    <Table s={s}/>
    <Flights key={s.event?.n} s={s}/>
  </section>;
}
