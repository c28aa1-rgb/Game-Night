import { useRef, useState } from 'react';
import { cards, order, decks, expansions, composition, flavorHelp } from './cards';

// Full card scans live alongside the party client. Leave a readable title
// for any card that doesn't have a scan yet.
const inks = {
  targeted: '#b94b00', superSkip: '#195b9d', swap: '#a13534', vision: '#af174f', bomb: '#241714',
  tap: '#577900', cap: '#ab272d', dare: '#b94b00', pass: '#195b9d',
  light: '#af174f', dig: '#875b38', sip: '#483120', grape: '#795412',
  banana: '#38591d', pickle: '#844714', toast: '#302425', swamp: '#663c87',
  shaken: '#241714',
};
export const color = type => inks[type];

const deck = order.filter(type => cards[type].count || type === 'shaken').map(type => cards[type].name).sort();
const extras = ['Alter the Future 3x', 'Alter the Future 3x Now', 'Alter the Future 5x', 'Armageddon', 'Attack of the Dead', 'Barking Kitten', 'Bury', 'Catomic Bomb', 'Clairvoyance', 'Clone', 'Curse of the Cat Butt', 'Devilcat', 'Dig Deeper', 'Draw from the Bottom', 'Feed the Dead', 'Feral Cat', 'Garbage Collection', 'Godcat', 'Grave Robber', "I'll Take That", 'Imploding Kitten', 'Mark', 'Personal Attack', 'Potluck', 'Raising Heck', 'Reveal the Future', 'Reverse', 'See the Future 5x', 'Share the Future', 'Shuffle Now', 'Streaking Kitten', 'Super Skip', 'Swap Top and Bottom', 'Targeted Attack', 'Tower of Power', 'Zombie Kitten'];
const folder = (document.documentElement.dataset.base || '/') + 'hub/party/kittens/';
const scanUrl = name => folder + name.toLowerCase().replaceAll(' ', '-').replace("'", '') + '.jpg';

export function CardGuide() {
  const [name, select] = useState(deck[0]);
  const [open, toggle] = useState(false);
  return <details className="su-guide" onToggle={event => toggle(event.currentTarget.open)}>
    <summary>Browse card scans</summary>
    {open && <>
      <select aria-label="Card scan" value={name} onChange={event => select(event.target.value)}>
        <optgroup label="Classic deck">{deck.map(title => <option key={title}>{title}</option>)}</optgroup>
        <optgroup label="Expansion cards">{extras.map(title => <option key={title}>{title}</option>)}</optgroup>
      </select>
      <small>{deck.includes(name) ? 'Classic deck' : 'Expansion cards'}</small>
      <img key={name} src={scanUrl(name)} alt={name} />
    </>}
  </details>;
}

export function Card({ type, small }) {
  const { name } = cards[type];
  const scan = cards[type].textOnly ? null : scanUrl(name);
  return <span className={'su-card' + (small ? ' small' : '')} style={{ '--card': color(type) }}>
    <b>{name}</b>
    {scan && <img src={scan} alt="" onError={event => { event.currentTarget.hidden = true; }} key={scan} />}
  </span>;
}

export function DeckPicker({ s, send }) {
  const dialog = useRef();
  const current = s.settings.deck ?? 0;
  const [packs, setPacks] = useState(s.settings.packs || 0);
  const [index, choose] = useState(current);
  const players = Math.max(2, s.players.length);
  const counts = composition(index, players, packs);
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  if (!s.me || s.host !== s.me) return <p className="su-selected">{decks[current].name}{expansions.map((pack,i) => (s.settings.packs & (1 << i)) ? ' + ' + pack.name.split(' ')[0] : '')}</p>;
  return <>
    <button className="minor su-picker" onClick={() => { choose(current); setPacks(s.settings.packs || 0); dialog.current.showModal(); }}>
      {decks[current].name}{s.settings.packs ? " + expansions" : ""}　▾
    </button>
    <dialog ref={dialog} className="su-recipes" aria-label="Choose a deck">
      <div className="su-recipe-head">
        <h2>Choose a deck</h2>
        <button className="minor" onClick={() => dialog.current.close()}>Cancel</button>
      </div>
      <select aria-label="Base deck" value={index} onChange={e => choose(Number(e.target.value))}>
        {decks.map((deck,i) => <option key={deck.name} value={i}>{deck.name}</option>)}
      </select>
      <p>{decks[index].description}</p>
      <div className="su-options">{expansions.map((pack,i) =>
        <button key={pack.name} aria-pressed={!!(packs & (1 << i))} onClick={() => setPacks(packs ^ (1 << i))}>
          {pack.name.split(' ')[0]} +{Object.values(pack.counts).reduce((sum,n) => sum+n,0)}
        </button>)}</div>
      <b aria-live="polite">{total} cards · {players} players · scales with seats</b>
      <div className="su-list" key={index + '-' + packs}>
        <p>Includes opening hands{counts.god ? ' and the two Armageddon cards set aside' : ''}. Digital house rules are shown below.</p>{order.filter(type => counts[type]).map(type =>
        <div key={type}>
          <Card type={type} />
          <div><strong>{cards[type].name} × {counts[type]}</strong>
            <p>{cards[type].help || flavorHelp}</p></div>
        </div>)}</div>
      <button className="primary" onClick={async () => {
        const result = await send('settings', { deck: index, packs });
        if (result?.ok) dialog.current?.close();
      }}>Use {decks[index].name}</button>
    </dialog>
  </>;
}

export function Crest() {
  return <svg className="ek-crest" viewBox="0 0 120 120" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    <path d="M25 58 20 24 44 42Q60 36 76 42L100 24 95 58C111 117 9 117 25 58Z" fill="currentColor" fillOpacity=".08"/>
    <path d="M54 38C63 32 51 22 64 20S79 28 82 14M82 6V2M88 9l5-3M76 8l-4-4M31 72 9 68M31 78 8 83M89 72l22-4M89 78l23 5"/>
    <path d="M36 62q5-6 13 1-4 10-13-1m48 0q-5-6-13 1 4 10 13-1M56 73h8l-4 4Z" fill="currentColor"/>
    <path d="M60 77q-2 8-9 4M60 77q2 8 9 4M18 98q42 33 84 0" />
  </svg>;
}

export function Fan() {
  return <div className="ek-fan" aria-hidden="true">{['grape','swamp','toast','banana','pickle'].map((type,i) =>
    <div key={type} style={{'--angle': (i-2)*15+'deg'}}><Card type={type}/></div>)}</div>;
}

export function Seat({ index }) {
  return <i className="ek-seat" aria-hidden="true" style={{'--seat': ['#ffba81','#a6dfdd','#f4df96','#e7b5d4','#a6d395'][index%5]}}>
    <Crest/><b>{index+1}</b>
  </i>;
}

export function KittenLobby({ s, send, need, host, qr, tv }) {
  const owner = s.me && s.me === s.host;
  return <div className="ek-lobby">
    {tv && <section className="ek-invite">
      <Fan/><div className="ek-kicker">Scan to join</div>
      <strong>{s.code}</strong>
      <img src={qr} alt="Scan to join this room"/>
    </section>}
    <section className="ek-guests">
      <div className="ek-kicker">{s.players.length} of {s.max} seated</div>
      <h1>{tv ? 'At the table' : 'You’re in'}</h1>
      {tv ? <ol className="ek-roster">{s.players.map((p,i)=><li key={p.id}>
        <Seat index={i}/><span>{p.name}</span><small>{!p.connected?'Away':s.host===p.id?'Host':''}</small>
      </li>)}</ol> : <Fan/>}
      {!s.players.length && <p>Join on your phone. The first player hosts.</p>}
      {s.options?.deck && <DeckPicker s={s} send={send}/>}
      {owner ? <button className="primary" disabled={!!need} onClick={() => send('start')}>{need || 'Start game'}</button>
        : host && <p>{need || host+' starts the game'}</p>}
    </section>
  </div>;
}
