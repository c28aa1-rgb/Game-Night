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
export const color = type => inks[type] || '#1c5744';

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

// Three real cards from each edition, in display order. Keep the scene the
// same on every device, even if someone joins halfway through selection.
const covers = [
  ['#0b483f', '#e9aa4d', 'tap', 'grape', 'cap'],
  ['#492577', '#ff7c9e', 'targeted', 'feral', 'alter'],
  ['#773120', '#ffc34b', 'implode', 'bark', 'reverse'],
  ['#3f1c42', '#ff8960', 'god', 'arm', 'devil'],
  ['#113e47', '#a6ed62', 'deeper', 'zombie', 'clone'],
  ['#183e74', '#6ce1ef', 'grape', 'swamp', 'toast'],
  ['#30345f', '#dac593', 'grape', 'toast', 'pickle'],
  ['#711e43', '#f8ad9c', 'cap', 'pickle', 'dig'],
  ['#6d2126', '#f88448', 'targeted', 'dare', 'superSkip'],
  ['#352967', '#dbabff', 'swap', 'vision', 'light'],
  ['#66254d', '#ffaf45', 'superSkip', 'bomb', 'targeted'],
];
const packArt = ['implode', 'streak', 'bark'];
const wrap = index => (index + decks.length) % decks.length;
const number = index => String(index + 1).padStart(2, '0');
const theme = index => ({ '--scene': covers[index][0], '--flash': covers[index][1] });

function Showcase({ index }) {
  const art = covers[index].slice(2);
  return <div className="ek-showcase" aria-hidden="true">
    <svg viewBox="0 0 500 410" className="ek-rays">
      <circle cx="250" cy="205" r="177" fill="none" stroke="currentColor" strokeDasharray="2 6" strokeWidth="2" />
      <circle cx="250" cy="205" r="187" fill="none" stroke="currentColor" opacity=".5" />
      <path fill="currentColor" d="M249 6l24 62 47-45-7 64 70-44-23 72 96-49-50 82 78-8-63 58 73 32-77 22 64 46-96-1 30 62-75-39 8 64-58-35-38 55-33-56-55 47 9-79-98 51 42-76-97 16 64-66-77-8 66-44-67-38 85-8-60-70 99 30-24-59 75 34-4-61 50 47Z" />
      <path fill="#fff2bb" d="M83 5q2 37 32 40-30 3-32 40-4-37-33-40Q79 42 83 5M448 292q2 34 30 37-28 3-30 37-3-34-30-37 27-3 30-37M423 36l5 16 16 5-16 5-5 16-5-16-16-5 16-5Z" />
    </svg>
    {art.map(type => <div key={type}><Card type={type}/></div>)}
  </div>;
}

function DeckStage({ s, send, need, tv, qr, owner }) {
  const dialog = useRef();
  const { deck: index, packs = 0 } = s.settings;
  const deck = decks[index];
  const players = Math.max(s.min, s.players.length);
  const counts = composition(index, players, packs);
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const update = change => send('settings', change);
  const choose = i => update({ deck: wrap(i) });
  const selected = i => !!(packs & (1 << i));
  const summary = total + ' cards for ' + players + ' players';
  const addons = expansions.map((pack, i) => selected(i) &&
    <span key={pack.name}><Card type={packArt[i]}/>{pack.name}</span>);

  if (tv) return <section className="ek-show" style={theme(index)}>
    <div className="ek-show-top">
      <span><Crest/> Choosing a deck</span>
      <span>{s.players.length} of {s.max} seated</span>
    </div>
    <div className="ek-feature" key={index}>
      <div>
        <div className="ek-index">{index >= 8 ? 'House mix' : 'Edition'}　{number(index)} / {decks.length}</div>
        <h1>{deck.name}</h1>
        <p>{deck.description}</p>
        <b>{summary}</b>
        {!!packs && <div className="ek-addons">{addons}</div>}
      </div>
      <Showcase index={index}/>
    </div>
    <footer>
      <div className="ek-reel">{[-2,-1,0,1,2].map(offset => {
        const i = wrap(index + offset);
        return <div key={i} aria-current={!offset} style={theme(i)}>
          <Card type={covers[i][3]}/><span>{decks[i].name}</span>
        </div>;
      })}</div>
      {s.players.length < s.max && <img alt="Scan to join" src={qr}/>}
    </footer>
  </section>;

  return <section className="ek-pick" style={theme(index)}>
    {owner ? <div className="ek-browse">
      <button className="minor" onClick={() => update({ picking: 0 })}>‹ Lobby</button>
      <label>All decks ▾
        <select aria-label="Base deck" value={index} onChange={e => choose(Number(e.target.value))}>
          {decks.map((d, i) => <option key={d.name} value={i}>{d.name}</option>)}
        </select>
      </label>
    </div> : <div className="ek-kicker">Host is choosing a deck</div>}
    <div className="ek-cover">
      <div className="ek-index">Deck {number(index)} / {decks.length}</div>
      <Showcase key={index} index={index}/>
      {owner && <>
        <button aria-label="Previous deck" onClick={() => choose(index - 1)}>‹</button>
        <button aria-label="Next deck" onClick={() => choose(index + 1)}>›</button>
      </>}
      <h1 aria-live="polite">{deck.name}</h1>
      <p>{deck.description}</p>
    </div>
    {owner ? <>
      <div className="ek-pack-label">Add expansions <small>Optional</small></div>
      <div className="su-options" role="group" aria-label="Optional expansions">
        {expansions.map((pack, i) =>
          <button key={pack.name} aria-pressed={selected(i)} onClick={() => update({ packs: packs ^ (1 << i) })}>
            <Card type={packArt[i]}/>{pack.name.split(' ')[0]}
          </button>)}
      </div>
      <button className="ek-inspect" onClick={() => dialog.current.showModal()}>
        <span aria-live="polite">{summary}</span><strong>View cards ›</strong>
      </button>
      <dialog ref={dialog} className="su-recipes" aria-label="Cards in this deck">
        <div className="su-recipe-head">
          <h2>{deck.name}</h2>
          <button className="minor" onClick={() => dialog.current.close()}>Done</button>
        </div>
        <div className="su-list">
          <p>The mix adjusts as players join.{counts.god ? ' Godcat and Devilcat start on the side.' : ''} These descriptions explain our house rules.</p>
          {order.filter(type => counts[type]).map(type => <div key={type}>
            <Card type={type}/>
            <div><strong>{cards[type].name}</strong><p>{cards[type].help || flavorHelp}</p></div>
          </div>)}
        </div>
      </dialog>
      <div className="ek-deal"><button className="primary" disabled={!!need} onClick={() => send('start')}>{need || 'Deal cards'}</button></div>
    </> : <>
      {!!packs && <div className="ek-addons">{addons}</div>}
      <p>{need || 'Waiting for the host to deal'}</p>
    </>}
  </section>;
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
  if (s.settings.picking) return <DeckStage {...{s, send, need, tv, qr, owner}}/>;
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
      {owner && (s.options?.picking
        ? <button className="primary su-picker" onClick={() => send('settings', { picking: 1 })}>Choose a deck　›</button>
        : <button className="primary" disabled={!!need} onClick={() => send('start')}>{need || 'Start game'}</button>)}
      {!owner && host && <p>{need || host + (s.options?.picking ? ' chooses the deck' : ' starts the game')}</p>}
    </section>
  </div>;
}
