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
