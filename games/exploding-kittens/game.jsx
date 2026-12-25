import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { nameOf, own, tv, Timer } from '../party/src/common';
import { buzz } from '../party/src/haptics';
import { cards, decks, order, composition, flavorHelp, play } from './cards';
import { Card, color, Crest, Seat, Fan } from './look';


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
    case 'draw': return s.got ? 'You drew ' + cards[s.got].name + '.' : a + ' drew a safe card.';
    case 'tap': if (e.move === 'implode') return a + ' flipped the Imploding Kitten.'; return a + ' defused an Exploding Kitten!';
    case 'burst': return a + ' exploded!';
    case 'hidden': return a + ' returned a card to the deck.';
    case 'play': return a + ' played ' + called(e.move) + '.';
    case 'cap': return a + ' played ' + cards.cap.name + '. ' + (e.on === s.me ? 'Your' : nameOf(s, e.on) + '’s') + ' card is cancelled'
      + (e.off ? '.' : ', so ' + called(e.move) + ' is back on.');
    case 'asked': return a + ' asked ' + b + ' for a card.';
    case 'given': return a + ' took ' + (s.got ? cards[s.got].name : 'a card') + ' from ' + b + '.';
    case 'passed': return a + ' skipped a turn.';
    case 'dared': return a + ' attacked ' + b + ' · ' + e.turns + ' turns.';
    case 'dug': return a + ' shuffled the deck.';
    case 'peeked': return a + ' looked at ' + count(e.count, 'card') + '.';
    case 'unseen': return a + ' didn’t get to look.';
    case 'three': return a + ' asked ' + b + ' for ' + cards[e.want].name + (e.found ? ' and got it.' : '. No luck.');
    case 'five': return a + ' took ' + cards[e.want].name + ' from the discard pile.';
  }
}

function headline(s) {
  const mine = s.me === s.active, name = nameOf(s, s.active);
  if (s.phase === 'burst') return s.event.id === s.me ? 'You’re out!' : nameOf(s,s.event.id) + ' is out!';
  if (s.phase === 'arrange' || s.phase === 'inspect') return mine ? cards[s.arranging].name : name + ' is choosing';
  if (s.phase === 'sip') return s.asked === s.me ? 'Give ' + name + ' a card' : nameOf(s, s.asked) + ' is choosing a card';
  if (s.phase === 'tap') return s.hider === s.me ? 'Return the card' : nameOf(s,s.hider) + ' is placing a card';
  if (!s.players.find(p => p.id === s.active)?.connected) return 'Waiting for ' + name + ' to reconnect';
  return mine ? 'Your turn' : name + '’s turn';
}

function Players({ s, side }) {
  return <ol className="su-players" aria-label="Players">{s.ids.map((id,i) => {
    if ((i < Math.ceil(s.ids.length/2)) !== (side === 0)) return null;
    const out = s.out.includes(id);
    return <li key={id} className={out ? 'out' : id === s.active ? 'active' : ''}>
      <Seat index={i}/><span>{nameOf(s, id)}</span>
      {id === s.active && s.turns > 1 && !out && <em>{s.turns} turns</em>}
      <b>{out ? 'Out' : count(s.held[id], 'card')}</b>
    </li>;
  })}</ol>;
}

function DrawPile({ s }) {
  return <div className="su-deck">
    <div className="su-pile" role="img" aria-label={s.left + ' cards left in the deck'}>
      {Array.from({ length: Math.min(5, Math.ceil(s.left / 8)) }, (_, i) => <i key={i} style={{ '--i': i }} />)}
      <strong><Crest/>{s.left}</strong>
    </div>
    <span>Draw pile</span>
  </div>;
}

function DiscardPile({ s }) {
  const top = s.empties.slice(-4);
  return <div className="su-discard">
    <div className="su-fan">{!top.length && <i><Crest/></i>}
      <AnimatePresence initial={false}>{top.map((type, i) => {
        const n = s.empties.length - top.length + i;
        return <motion.span key={n + type} initial={{ y: -90, opacity: 0, rotate: 24 }} animate={{ x: (i - top.length + 1) * 10 + '%', y: 0, opacity: 1, rotate: (n * 47 % 13) - 6 }}
          exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 24 }}><Card type={type} /></motion.span>;
      })}</AnimatePresence>
    </div>
    <span>Discard pile</span>
  </div>;
}

function Hand({ s, picked, tap, multiple = false }) {
  return <><div className="su-count">Your hand <b>{count(s.hand.length, "card")}</b></div><div className="su-hand" role="group" aria-label="Your hand">{order.map(type => {
    const stack = s.hand.filter(card => card.type === type);
    if (!stack.length) return null;
    const selected = stack.filter(card => picked.includes(card.id)).length;
    const total = stack.length;
    return <button key={type} aria-pressed={selected > 0} className={total > 1 ? 'stack' : ''}
      aria-label={cards[type].name + ', ' + total + ' held, ' + selected + ' selected'}
      onClick={() => multiple ? tap(stack, selected) : tap(stack[0].id)}>
      <Card type={type} />
      {total > 1 && <span className="su-quantity">{selected ? selected + '/' + total : '×' + total}</span>}
    </button>;
  })}</div></>;
}

function Hide({ s, act }) {
  const [depth, set] = useState(0);
  return <section className="su-panel">
    <p>Only you will know where it is.</p>
    <output>{depth === 0 ? 'On top · next draw' : depth === s.left ? 'At the very bottom' : count(depth, 'card') + ' above it'}</output>
    <input type="range" min="0" max={s.left} value={depth} aria-label="How deep to hide the kitten" onChange={e => set(+e.target.value)} />
    <div className="su-row">
      <button className="minor" onClick={() => set(0)}>Top</button>
      <button className="minor" onClick={() => set(Math.floor(Math.random() * (s.left + 1)))}>Random</button>
      <button className="minor" onClick={() => set(s.left)}>Bottom</button>
    </div>
    <button className="primary" onClick={() => act({ action: 'hide', depth })}>Put it here</button>
  </section>;
}

function Turn({ s, act }) {
  const [picked, pick] = useState([]);
  const [target, aim] = useState(null);
  const [want, ask] = useState(null);
  useEffect(() => { pick([]); aim(null); ask(null); }, [s.turn]);
  const chosen = picked.map(id => s.hand.find(c => c.id === id)).filter(Boolean);
  const move = play(chosen.map(c => c.type), s.empties[s.empties.length - 1]);
  const counts = composition(s.settings?.deck, s.ids.length, s.settings?.packs);
  const wanted = move?.want === 'hand' ? order.filter(type => type !== 'shaken' && counts[type]) : move?.want === 'discard' ? order.filter(type => s.empties.includes(type)) : [];
  const ready = move && (!move.target || target) && (!move.want || wanted.includes(want));
  const only = chosen.length === 1 && cards[chosen[0].type];
  const hint = !chosen.length ? 'Tap a stack again for a pair or triple. Draw to end your turn.' :
    only ? only.flavor ? flavorHelp : only.help : move?.kind === 'pair' ? 'Steal a random card.' :
    move?.kind === 'three' ? 'Name a card. If they have it, it’s yours.' :
    move?.kind === 'five' ? wanted.length ? 'Take any card from the discard pile.' : 'No cards discarded yet.' : 'Those cards don’t do anything together.';
  function tap(stack, selected) {
    const other = chosen.filter(card => card.type !== stack[0].type);
    // Pairs and triples use distinct card IDs. Five-card combos require five different types.
    const limit = Math.min(3, stack.length, 5 - other.length);
    if (!limit) return;
    pick([...other, ...stack.slice(0, selected < limit ? selected + 1 : 0)].map(card => card.id));
    ask(null);
  }
  return <>
    {s.peek && <section className="su-panel su-peek"><p>Next cards, starting from the top</p>
      <div>{s.peek.map((type, i) => <Card key={i} type={type} small />)}</div></section>}
    <Hand s={s} picked={picked} tap={tap} multiple />
    <p className="su-hint" aria-live="polite">{only && <strong>{only.name} · </strong>}{hint}</p>
    {move?.target && <div className="su-choose" role="group" aria-label="Choose a player">{s.ids.filter(id => id !== s.me && !s.out.includes(id)).map(id =>
      <button key={id} aria-pressed={target === id} disabled={['sip','mark','pair','three'].includes(move.kind) && !s.held[id]} onClick={() => aim(id)}>{nameOf(s, id)} <small>{s.held[id]}</small></button>)}</div>}
    {move?.want && <div className="su-choose" role="group" aria-label="Choose a card">{wanted.map(type =>
      <button key={type} aria-pressed={want === type} style={{ '--card': color(type) }} onClick={() => ask(type)}>{cards[type].name}</button>)}</div>}
    {chosen.length > 0 && <button className="su-clear" onClick={() => { pick([]); aim(null); ask(null); }}>Clear selection · {chosen.length}</button>}
    <div className="su-actions">
      <button className="su-play" disabled={!ready} onClick={() => act({ action: 'play', cards: picked, target, want })}>
        {move ? 'Play ' + called(move.kind) : 'Play'}</button>
      <button className="primary" onClick={() => act({ action: 'draw' })}>Draw a card</button>
    </div>
  </>;
}

function Give({ s, act }) {
  const [picked, pick] = useState(null);
  return <>
    <Hand s={s} picked={[picked]} tap={pick} />
    <div className="su-actions"><button className="primary" disabled={!picked} onClick={() => act({ action: 'give', card: picked })}>Give this card</button></div>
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
    if (s.phase === 'burst' || s.phase === 'tap' && mine) buzz([90, 40, 90, 40, 300], [0, 90, 180, 270, 360, 450]);
    else if (s.phase === 'turn' && mine || s.phase === 'sip' && s.asked === s.me) buzz([40], [0]);
  }, [s.phase, s.active, s.turns]);
  return <section className="su-phone" data-active={mine && !out}>
    <div className="ek-person"><Crest/><div><h2>{headline(s)}{mine && s.turns > 1 && s.phase === 'turn' && <small>{s.turns} turns to take</small>}</h2>
    <p key={s.event?.n} className="su-story" aria-live="polite">{story(s)}</p>

    </div></div>
    {s.clue != null && <p>Clairvoyance · position {s.clue+1}</p>}
    {s.shared && <p>Shared with you · {s.shared.map(t=>cards[t].name).join(' → ')}</p>}
    <Nope s={s} act={act} />
    {s.phase === 'react' && <p className="su-wait">Anyone can cancel this. <Timer key={s.turn} remaining={s.remaining} /></p>}
    {out ? <p className="su-hint">You’re out. Watch the table to see who survives.</p> :
      s.phase === 'tap' && s.hider === s.me ? <Hide s={s} act={act} /> :
      s.phase === 'sip' && s.asked === s.me ? <Give s={s} act={act} /> :
      mine && ['inspect','arrange'].includes(s.phase) ? <Review key={s.turn} s={s} act={act} /> :
      s.blind ? <div className="su-panel">Your hand is hidden until you draw.{mine && <>
        <button onClick={() => act({action:'blind'})}>Try Skip or Shuffle, otherwise draw</button>
        <button className="primary" onClick={() => act({action:'draw'})}>Draw a card</button></>}</div> :
      s.phase === 'turn' && mine ? <Turn s={s} act={act} /> :
      <><Hand s={s} picked={[look]} tap={id => see(id === look ? null : id)} />
        <p className="su-hint">{peeked ? cards[peeked.type].name + " · " + (cards[peeked.type].help || flavorHelp) : 'Tap a card to see what it does.'}</p></>}
    {offline && own(s) && waiting !== s.me && ['turn', 'tap', 'sip', 'arrange', 'inspect'].includes(s.phase) &&
      <button className="minor" onClick={() => act({ action: 'advance' })}>Move on without {nameOf(s, waiting)}</button>}
  </section>;
}

function Splash({ s }) {
  return <motion.div className="su-splash" initial={{ opacity: 0, scale: .3, rotate: -14 }} animate={{ opacity: 1, scale: 1, rotate: -4 }}
    transition={{ type: 'spring', stiffness: 380, damping: 17 }}>
    <Card type={s.event.move || "shaken"} /><strong>{nameOf(s, s.event.id)} is out!</strong>
  </motion.div>;
}

export default function ExplodingKittens({ s, act }) {
  if (!tv) return <Phone s={s} act={act} />;
  return <section className={'su-table ' + s.phase}>
    <Players s={s} side={0}/>
    <div className="su-center">
      <div className="ek-kicker">{decks[s.settings?.deck || 0].name} · {count(s.shaken, 'kitten')} left</div>
      <h2>{headline(s)}</h2>
      <div className="su-piles"><DrawPile key={s.left} s={s} /><DiscardPile s={s} />{s.phase === 'burst' && <Splash s={s} />}</div>
      <p key={s.event?.n} className="su-story" aria-live="polite">{story(s)}</p>
      {s.reveal && <p>{s.reveal.map(t=>cards[t].name).join(' → ')}</p>}
      {s.face >= 0 && <p>Imploding Kitten · position {s.face+1}</p>}
      {s.marked?.map(({id,type}) => <small key={id}>{nameOf(s,id)} · {cards[type].name}</small>)}
      <p className="su-wait">{s.phase === 'react' ? <>Anyone can cancel this. <Timer key={s.turn} remaining={s.remaining} /></> :
        s.open ? cards.cap.name + ' works until the next move.' : ''}</p>
    </div>
    <Players s={s} side={1}/>
  </section>;
}

export function ExplodingKittensWin({ s }) {
  // Winner first, then the others by how long they lasted.
  const places = [...s.winners, ...[...s.out].reverse()];
  return <section className="su-win"><Fan/><div className="ek-kicker">Last one standing</div>
    <motion.h1 initial={{ scale: .5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 15 }}>
      {s.winners[0] === s.me ? 'You win!' : nameOf(s, s.winners[0]) + ' wins!'}</motion.h1>
    {tv && <ol className={'su-players' + (tv && places.length > 5 ? ' wide' : '')}>{places.map((id, i) => <li key={id} className={i ? '' : 'active'}><span>{nameOf(s, id)}</span><b>{i ? i + 1 : 'Winner'}</b></li>)}</ol>}
  </section>;
}
