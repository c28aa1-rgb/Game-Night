import { useState } from 'react';
import { cards } from './cards';

// Full card scans live alongside the party client. Leave a readable title
// for any card that doesn't have a scan yet.
const inks = {
  tap: '#577900', cap: '#ab272d', dare: '#b94b00', pass: '#195b9d',
  light: '#af174f', dig: '#875b38', sip: '#483120', grape: '#795412',
  banana: '#38591d', pickle: '#844714', toast: '#302425', swamp: '#663c87',
  shaken: '#241714',
};
export const color = type => inks[type];

const deck = ['Attack', 'Beard Cat', 'Defuse', 'Exploding Kitten', 'Favor', 'Nope', 'See the Future', 'Shuffle', 'Skip'];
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
        <optgroup label="In the deck">{deck.map(title => <option key={title}>{title}</option>)}</optgroup>
        <optgroup label="Expansion · reference only">{extras.map(title => <option key={title}>{title}</option>)}</optgroup>
      </select>
      <small>{deck.includes(name) ? 'In the deck' : 'Expansion · reference only'}</small>
      <img key={name} src={scanUrl(name)} alt={name} />
    </>}
  </details>;
}

export function Card({ type, small }) {
  const { name } = cards[type];
  const scan = deck.includes(name) && scanUrl(name);
  return <span className={'su-card' + (small ? ' small' : '')} style={{ '--card': color(type) }}>
    <b>{name}</b>
    {scan && <img src={scan} alt="" onError={event => { event.currentTarget.hidden = true; }} key={scan} />}
  </span>;
}
