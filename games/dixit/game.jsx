import { useState } from 'react';
import { PhoneStatus, Advance, Entrance, Scores, tv, base, nameOf } from '../party/src/common';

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
  const [pick, setPick] = useState(null);
  const reveal = s.phase === 'reveal';
  const canPick = !tv && !teller && !s.vote && !reveal;
  const story = s.choices?.[s.teller];
  const chosen = s.vote?.guess ?? pick;
  return <>
    {!reveal && <p>{s.vote ? 'Vote locked in' : teller ? 'The others are finding your painting.' :
      tv ? 'Find the storyteller’s painting on your phone.' : 'Which painting belongs to the storyteller?'}</p>}
    <div className="paintings gallery" style={{'--cols': s.gallery.length > 5 ? Math.ceil(s.gallery.length/2) : s.gallery.length}}>
      {s.gallery.map((card,i) => {
        const author = reveal && Object.keys(s.choices).find(id => s.choices[id] === card);
        const correct = reveal && card === story;
        const label = reveal ? correct ? '✦ ' + nameOf(s,author) : nameOf(s,author) :
          card === s.own ? 'Yours' : card === chosen ? 'Your vote' : null;
        const voters = reveal && s.players.filter(p => s.votes[p.id]?.guess === card);
        return <Art key={card} i={i} card={card} label={label}
          selected={reveal ? correct : card === chosen}
          disabled={!canPick || card === s.own} choose={() => setPick(card)}>
          {reveal && <div className="story-votes">
            <strong>{correct && '✦ Story · '}{voters.length || 'No'} {voters.length === 1 ? 'vote' : 'votes'}</strong>
            {voters.length > 0 && <div>{voters.map(p => p.id === s.me ? 'You' : p.name).join(', ')}</div>}
          </div>}
        </Art>;
      })}
    </div>
    {canPick && <button className="primary" disabled={pick == null} onClick={() => act({ guess: pick })}>Lock in vote</button>}
    {reveal && <>
      <Scores s={s} />
    </>}
  </>;
}

function RoundStatus({ s }) {
  const voting = s.phase === 'guess';
  const players = s.players.filter(p => p.id !== s.teller);
  const ready = players.filter(p => s.ready.includes(p.id));
  const waiting = players.filter(p => !s.ready.includes(p.id));
  return <div className="story-status" role="status">
    <div><b>✓ {voting ? 'Voted' : 'Card in'} · {ready.length}/{players.length}</b>
      <span>{ready.map(p => p.name).join(', ') || 'Nobody yet'}</span></div>
    {waiting.length > 0 && <div><b>◷ Waiting on</b>
      <span>{waiting.map(p => p.name + (p.connected ? '' : ' (offline)')).join(', ')}</span></div>}
  </div>;
}

export default function Atlas({ s, act }) {
  const teller = s.me === s.teller;
  const first = s.phase === 'clue';
  const reveal = s.phase === 'reveal';
  const gallery = reveal || s.phase === 'guess';
  const choosing = !tv && !gallery && (first === teller) && s.own == null;
  if (!tv && (reveal || (gallery && (teller || s.vote)))) return <PhoneStatus
    title={reveal ? 'Painting revealed' : teller ? 'The others are voting' : 'Vote locked in'}
    note={reveal ? 'You earned ' + s.points[s.me] + ' ★' : undefined}>
    <Advance s={s} act={act} label={reveal ? s.round === s.players.length ? 'Final standings' : 'Next storyteller' : 'Move on early'}
      warning={!reveal && 'Only submitted guesses will count.'}/>
  </PhoneStatus>;
  return <div className="atlas">
    <div className="eyebrow">Story {s.round} of {s.players.length} · {nameOf(s,s.teller)}</div>
    {first ? <h1>{teller ? 'Tell a story' : 'A story is forming…'}</h1> : <h2>“{s.clue}”</h2>}
    {choosing ? <Hand s={s} act={act} teller={teller} /> : gallery ? <Gallery s={s} act={act} teller={teller} /> : <>
      <div className="fan">{[0,1,2].map(i => <Entrance i={i} key={i}><div>✦</div></Entrance>)}</div>
      <p>{first ? nameOf(s,s.teller) + ' is choosing a painting and a clue.' : tv ? 'Choose a lookalike from your hand.' : 'Your painting is in. Keep it secret.'}</p>
    </>}
    {tv && !first && !reveal && <RoundStatus s={s} />}
    <Advance s={s} act={act} label={reveal ? s.round === s.players.length ? 'Final standings' : 'Next storyteller' : 'Move on early'}
      warning={!reveal && (first ? 'Skip this storyteller?' : gallery ? 'Only submitted guesses will count.' : 'Play the first painting for everyone still choosing?')} />
  </div>;
}
