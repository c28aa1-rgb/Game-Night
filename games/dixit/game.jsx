import { useState } from 'react';
import { Advance, Entrance, Progress, Scores, tv, base, nameOf } from '../party/src/common';

const src = card => base + 'dixit/cards/' + card + '.webp';
function Art({ card, i, label, selected, disabled, choose, children }) {
  return <Entrance i={i} className={'art' + (selected ? ' selected' : '')}>
    <button type="button" onClick={choose} disabled={disabled} aria-pressed={!!selected}>
      <img alt={'Painting ' + (i+1)} src={src(card)} /><b>{i+1}</b>
      {label && <span>{label}</span>}
    </button>{children}
  </Entrance>;
}

function Hand({ s, act, teller }) {
  const [selected, pick] = useState(null);
  const [clue, write] = useState('');
  return <form className="hand" onSubmit={e => { e.preventDefault(); act({ card: selected, clue }); }}>
    <p>{teller ? 'Choose a painting. Aim for a clue only some people will get.' : 'Pick a lookalike. Each player it fools earns you a star.'}</p>
    <div className="paintings">
      {s.hand.map((card, i) => <Art key={card} i={i} card={card} selected={card === selected} choose={() => pick(card)} />)}
    </div>
    {teller && <input aria-label="Your clue" placeholder="A word or a phrase…" required maxLength={54} value={clue} onChange={e => write(e.target.value)} />}
    <button className="primary" disabled={selected == null || (teller && !clue.trim())}>{teller ? 'Share clue' : 'Submit painting'}</button>
  </form>;
}

function Gallery({ s, act, teller }) {
  const [picks, set] = useState([]);
  const reveal = s.phase === 'reveal';
  const canPick = !tv && !teller && !s.vote && !reveal;
  const story = s.choices?.[s.teller];
  const chosen = s.vote ? [s.vote.guess,s.vote.mirage] : picks;
  function choose(card) {
    if (picks.includes(card)) set(picks.slice(0,picks.indexOf(card)));
    else if (picks.length < 2) set([...picks,card]);
    else set([picks[0],card]);
  }
  return <>
    {!reveal && <p>{canPick ? ['First, find the storyteller’s painting.', 'Now pick the mirage, the painting nobody played.', 'Tap a pick to undo it.'][picks.length] :
      s.vote ? 'Guesses locked in' : 'Find the story and the mirage on your phone.'}</p>}
    <div className="paintings gallery" style={{'--cols': s.gallery.length > 5 ? Math.ceil(s.gallery.length/2) : s.gallery.length}}>
      {s.gallery.map((card,i) => {
        const author = reveal && Object.keys(s.choices).find(id => s.choices[id] === card);
        const correct = reveal && card === story;
        const random = reveal && card === s.mirage;
        const label = reveal ? correct ? '✦ Story' : random ? 'Mirage' : nameOf(s,author) :
          card === s.own ? 'Yours' : ['Story', 'Mirage'][chosen.indexOf(card)];
        const hits = reveal && Object.values(s.votes).filter(v => v.guess === card).length;
        return <Art key={card} i={i} card={card} label={label}
          selected={reveal ? correct : chosen.includes(card)}
          disabled={!canPick || card === s.own} choose={() => choose(card)}>
          {reveal && <small>{hits} {hits === 1 ? 'guess' : 'guesses'}</small>}
        </Art>;
      })}
    </div>
    {canPick && <button className="primary" disabled={picks.length !== 2} onClick={() => act({ guess: picks[0], mirage: picks[1] })}>Lock both guesses</button>}
    {reveal && <>
      {!tv && <p>You earned {s.points[s.me]} ★ {s.vote && '· Story ' + (s.vote.guess === story ? '✓' : '✕') + ' · Mirage ' + (s.vote.mirage === s.mirage ? '✓' : '✕')}</p>}
      <Scores s={s} />
    </>}
  </>;
}

export default function Atlas({ s, act }) {
  const teller = s.me === s.teller;
  const first = s.phase === 'clue';
  const reveal = s.phase === 'reveal';
  const gallery = reveal || s.phase === 'guess';
  const choosing = !tv && !gallery && (first === teller) && s.own == null;
  return <div className="atlas">
    <div className="eyebrow">Story {s.round} of {s.players.length} · {nameOf(s,s.teller)}</div>
    {first ? <h1>{teller ? 'Tell a story' : 'A story is forming…'}</h1> : <h2>“{s.clue}”</h2>}
    {choosing ? <Hand s={s} act={act} teller={teller} /> : gallery ? <Gallery s={s} act={act} teller={teller} /> : <>
      <div className="fan">{[0,1,2].map(i => <Entrance i={i} key={i}><div>✦</div></Entrance>)}</div>
      <p>{first ? nameOf(s,s.teller) + ' is choosing a painting and a clue.' : tv ? 'Choose a lookalike from your hand.' : 'Your painting is in. Keep it secret.'}</p>
    </>}
    {!first && !reveal && <Progress s={s} outOf={s.players.length-1} label={gallery ? 'guesses' : 'lookalikes'} offset={gallery ? 0 : 1} />}
    <Advance s={s} act={act} label={reveal ? s.round === s.players.length ? 'Final standings' : 'Next storyteller' : 'Move on early'}
      warning={!reveal && (first ? 'Skip this storyteller?' : gallery ? 'Only submitted guesses will count.' : 'Play the first painting for everyone still choosing?')} />
  </div>;
}
