import { Fan, Crest } from '../../exploding-kittens/look';
import { base, game, info, Poster, Rules } from './common';

const themes = {
  'liars-dice': { room: 'Around the table', seat: 'You’re in!', loading: 'Shaking the cups…', host: 'Open the table' },
  farkle: { room: 'Who’s rolling?', seat: 'You’re in!', loading: 'Warming up the dice…', host: 'Open the table' },
  'exploding-kittens': { room: 'Gather the cats', seat: 'You’re in!', loading: 'Shuffling the deck…', host: 'Deal the cards' },
  quiplash: { room: 'Tonight’s lineup', seat: 'You’re on the bill!', loading: 'Testing the mics…', host: 'Host the show' },
  'secret-hitler': { room: 'Personnel roster', seat: 'Access granted', loading: 'Connecting to the Bureau…', host: 'Open control room' },
  dixit: { room: 'The storytellers', seat: 'Your seat is ready', loading: 'Hanging the paintings…', host: 'Open the gallery' },
};
export const theme = themes[game];

function Paintings() {
  return <div aria-hidden="true" className="exhibit">
    {[7, 3, 18].map(n => <img key={n} alt="" src={base + 'dixit/cards/' + n + '.webp'} />)}
  </div>;
}

function Signal() {
  return <div className="signal" aria-hidden="true">
    {Array.from({length: 11}, (_, i) => <i key={i} style={{ animationDelay: (i * -.23) + 's' }} />)}
  </div>;
}

export function Landing({ url, toPlay }) {
  const actions = <>
    <a className="primary" href={url + 'tv/'}>{theme.host} on TV <span>→</span></a>
    <form className="code" onSubmit={e => { e.preventDefault(); location.assign(toPlay(e.target.room.value.toUpperCase())); }}>
      <input name="room" aria-label="Room code" placeholder="Room code" required maxLength="4" pattern="[A-Za-z]{4}" autoComplete="off" />
      <button>Join</button>
    </form>
    <div className="links"><Rules /><button className="minor" data-tv-guide>TV setup</button></div>
  </>;
  const facts = <div className="facts">{info.range} <span>✦</span> {info.length}</div>;
  if (game === 'exploding-kittens') return <main className="ek-front">
    <a className="back" href={base}>← Game Night</a>
    <div><section><Fan/><h1>Exploding <em>Kittens</em></h1>{facts}</section>
    <section className="ek-ticket"><Crest/><h2>Take a seat</h2>{actions}</section></div>
  </main>;
  return <main className="landing">
    <a className="back" href={base}>← Game Night</a>
    <h1 className="sr">{info.title}</h1>
    {game === 'liars-dice' ? <div className="frontier">
      <Poster />
      <section className="ticket"><h2>Call their bluff</h2><p>{info.tagline}</p>{facts}{actions}</section>
    </div> : game === 'farkle' ? <div className="fk-cover">
      <Poster />
      <section className="ticket"><h2>Bank it or roll again?</h2><p>{info.tagline}</p>{facts}{actions}</section>
    </div> : game === 'quiplash' ? <div className="marquee">
      <Poster />
      <section className="ticket"><div className="eyebrow">Admit one group</div>{facts}{actions}</section>
    </div> : game === 'secret-hitler' ? <div className="dispatch">
      <div className="case"><div className="eyebrow">Bureau of Power &nbsp; // &nbsp; Classified</div><Poster />{facts}</div>
      <section className="ticket"><Signal /><h2>Who can you trust?</h2><p>{info.tagline}</p>{actions}</section>
    </div> : <div className="museum">
      <section className="ticket"><h2>Dixit</h2><p>One painting, one clue. Which picture tells your story?</p>{facts}{actions}</section>
      <Paintings />
    </div>}
  </main>;
}

export function PhonePass() {
  if (game === 'liars-dice') return <><Poster /><h2>Join the table</h2></>;
  if (game === 'farkle') return <><Poster /><h2>Grab the dice</h2></>;
  if (game === 'exploding-kittens') return <><Fan/><h2>Join the table</h2></>;
  if (game === 'dixit') return <><Paintings /><h2>Join the gallery</h2></>;
  if (game === 'secret-hitler') return <><div className="eyebrow">Bureau of Power &nbsp; // &nbsp; ID check</div><Poster /></>;
  return <><Poster /><h2>Get on the bill</h2></>;
}

export function Opening({ message }) {
  return <main className="opening">
    {game === 'exploding-kittens' ? <Fan/> : ['liars-dice', 'farkle'].includes(game) ? <Poster /> : game === 'dixit' ? <Paintings /> : game === 'quiplash' ? <><Poster /><Signal /></> :
      <div className="scanner"><div className="eyebrow">Bureau relay &nbsp; // &nbsp; {info.title}</div><Signal /></div>}
    <h2>{theme.loading}</h2>
    <p role="status">{message || 'Opening a room for your group…'}</p>
    <div className="links">
      <a className="minor" href={base}>← Game Night</a>
      <button className="minor" onClick={() => location.reload()}>Retry</button>
    </div>
  </main>;
}
