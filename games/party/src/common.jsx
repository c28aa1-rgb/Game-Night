import { CardGuide } from '../../exploding-kittens/look';
import { motion, useReducedMotion } from 'motion/react';
import { useRef, useState, useEffect } from 'react';
import { ScoreSheet } from '../../farkle/sheet';

export const { game, page, base = '/' } = document.documentElement.dataset;
export const info = document.getElementById('root').dataset;
export const tv = page === 'tv';
export const nameOf = (s, id) => s.players.find(p => p.id === id)?.name;
export const own = s => s.host === s.me;

const rules = {
  'liars-dice': [
    'Everyone rolls hidden dice (five each, or however many the host picks). Bid how many dice across the whole table show a face from 2 to 6. Ones are wild and count toward any bid.',
    'On your turn, raise the quantity or keep it and pick a higher face. You can bluff!',
    'Anyone can call “Liar!” on the latest bid at any time, except the player who made it. All dice are revealed. If there are at least as many matches as bid, the caller loses a die. Otherwise the bidder loses one.',
    'Roll again in a fresh random seating order. Whoever was right starts the next round: the caller if they caught a liar, or the bidder if they told the truth. Last player with dice wins.',
  ],
  'farkle': [
    'On your turn, roll all six dice. Tap the ones you want to keep. Every die you keep has to score.',
    'Then choose: bank your points and end your turn, or roll the dice you have left to add more.',
    'If a roll has nothing that scores, that’s a farkle. You lose everything you haven’t banked this turn.',
    'Score with all six dice and they’re hot: roll all six again and keep adding.',
    'Your first bank has to be at least 500 points. After that, bank any amount.',
    'When someone reaches 10,000, everyone else gets one last turn. Highest score wins.',
  ],
  'exploding-kittens': [
    'On your turn, play any number of cards, or none. Draw a card to end your turn. Last player standing wins.',
    'Draw an Exploding Kitten and you’re out unless you have a Defuse. Tap Defuse at your own pace, then choose a position in the deck. An Imploding Kitten flips face up on its first draw and can’t be defused on its second.',
    'Skip ends one turn without drawing. Attack passes your turns to the next player and makes them take two turns. Attacks stack.',
    'See the Future lets you peek at the next three cards. You have three seconds to Nope a peek. Shuffle mixes the deck. Favor makes a player give you a card of their choice.',
    'Play a matching pair to pick a face-down card from another hand, three of a kind to request a specific card, or five different cards to take one from the discard pile.',
    'Play Nope before the next move to cancel an action or combo, even another Nope. You can’t cancel a Defuse or an Exploding Kitten.',
    'Everyone starts with seven random cards and a Defuse or Zombie Kitten. The mix scales with the number of players. The host can add expansions before the deal.',
  ],
  'quiplash': [
    'Rounds 1 and 2 • Write two punchlines. Everyone except the two writers votes on each matchup.',
    'Round 3 • All players answer the same new question. Everyone gets three votes to give to other players’ answers: all three to one, or spread them out.',
    'Player votes are worth 100, 200, then 300 points. Winning outright adds one full vote’s worth. Highest total wins.',
    'Each audience member picks one answer per vote, even in Round 3. The audience favorite gets half a vote in total. A split for first gives no bonus.',
  ],
  'secret-hitler': [
    'The Bureau wants three lit districts. Hidden agents of the Blackout want three outages. Agents know their teammates.',
    'The director picks an operator. Everyone votes. More than half must approve. Two rejected teams in a row cause an outage.',
    'Only the operator knows the safe channel. They send advice. The director can follow it or switch. The wrong channel causes an outage.',
    'One other player privately learns if the director switched. Debate who lied. The director rotates and the last operator sits out the next nomination.',
  ],
  'dixit': [
    'Take turns as storyteller. Pick a painting and give it a clue. Earn 3 stars if some but not all guessers find it.',
    'Everyone else plays a lookalike, then votes for the storyteller’s painting. You can’t vote for your own.',
    'Find the story for 2 stars. Get 1 more for every guess your lookalike attracts. Most stars after everyone tells a story wins.',
  ],
};

export function Rules() {
  const dialog = useRef();
  return <>
    <button className="minor" onClick={() => dialog.current.showModal()}>How to play</button>
    <dialog ref={dialog} aria-label="How to play">
      <div className="eyebrow">{info.title} · House rules</div>
      <h2>How to play</h2>
      <ol>{rules[game].map(line => <li key={line}>{line}</li>)}</ol>
      {game === 'farkle' && <ScoreSheet />}
      {game === 'exploding-kittens' && <CardGuide />}
      <button className="primary" onClick={() => dialog.current.close()}>Got it</button>
    </dialog>
  </>;
}

export function Poster() {
  return <img className="poster" src={base + 'hub/art/' + game + '.webp'} alt={info.title} />;
}

export function Timer({ remaining, onSecond }) {
  const [seconds, set] = useState(Math.ceil(remaining / 1000));
  useEffect(() => {
    const end = Date.now() + remaining;
    const tick = () => set(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [remaining]);
  useEffect(() => { onSecond?.(seconds); }, [seconds]);
  return <strong className={'timer' + (onSecond && seconds <= 5 ? ' urgent' : '')}>{seconds}s</strong>;
}

export function Progress({ s, outOf, label, offset = 0 }) {
  const filled = s.ready.length - offset;
  return <div className="progress"><b>{filled} / {outOf} {label}</b>
    <div>{Array.from({ length: outOf }, (_, i) => <i key={i} className={i < filled ? 'filled' : ''} />)}</div>
  </div>;
}

export function Entrance({ children, type = 'deal', i = 0, className = '' }) {
  const reduce = useReducedMotion();
  const poses = {
    deal: { opacity: 0, y: 30, rotate: -5, rotateY: 45 },
    slam: { opacity: 0, scale: 1.55, rotate: -12 },
    pop: { opacity: 0, y: 10, scale: .75, rotate: i % 2 ? 6 : -6 },
  };
  return <motion.div className={className} initial={reduce ? false : poses[type]}
    animate={{ opacity: 1, y: 0, rotate: 0, rotateY: 0, scale: 1 }}
    transition={{ duration: type === 'slam' ? .32 : .45, delay: Math.min(i * .055, .45), ease: [.18,.92,.3,1.1] }}>
    {children}
  </motion.div>;
}

// Keep the shared reveal on the TV. A phone acknowledges the local action
// and still offers any host controls for this phase.
export function PhoneStatus({ title, note, children }) {
  return <section className="phone-status">
    <svg viewBox="0 0 80 62" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="5" width="72" height="43" rx="8"/>
      <path d="M25 57h30M40 49v8M29 26l8 8 15-16"/>
    </svg>
    <div role="status"><h2>{title}</h2><p>{note || 'Watch the TV for the results.'}</p></div>
    {children}
  </section>;
}

export function Advance({ s, act, label, warning }) {
  const [armed, set] = useState(false);
  if (!own(s)) return null;
  return <div className="advance">
    {armed && <p>{warning}</p>}
    <button className={warning ? 'minor' : 'primary'} onClick={() => {
      if (warning && !armed) return set(true);
      act({ action: 'advance' });
    }}>{armed ? 'Confirm' : label}</button>
    {armed && <button className="minor" onClick={() => set(false)}>Cancel</button>}
  </div>;
}

export function Scores({ s }) {
  return <div className="scorelist">
    {[...s.players].sort((a,b) => s.scores[b.id] - s.scores[a.id]).map(({ id, name }, i) =>
      <Entrance i={i} type="pop" key={id} className={s.winners?.includes(id) ? 'top' : ''}>
        <span>{name}{s.me === id && ' · You'}</span>
        {!!s.points?.[id] && <small>+{s.points[id]}</small>}<b>{s.scores[id]}</b>
      </Entrance>)}
  </div>;
}
