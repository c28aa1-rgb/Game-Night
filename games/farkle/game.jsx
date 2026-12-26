import { useEffect, useRef, useState } from 'react';
import { animate, motion, useReducedMotion } from 'motion/react';
import { PhoneStatus, nameOf, own, tv } from '../party/src/common';
import { buzz } from '../party/src/haptics';
import { goal, opening, tumble, score, scoring, group } from './rules';
import { Pips, ScoreSheet, word } from './sheet';

const points = n => n.toLocaleString('en-US');

// The set on the cover: two cream, two teal, two red.
const tints = ['cream', 'teal', 'red', 'cream', 'teal', 'red'];
// The turn that brings each face to the front.
const facing = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };
// Where dice land, by how many were thrown, as percentages of the table.
const landings = {
  1: [[50, 37]],
  2: [[33, 36], [67, 39]],
  3: [[21, 38], [50, 32], [79, 39]],
  4: [[31, 21], [69, 23], [31, 58], [69, 59]],
  5: [[19, 23], [50, 21], [81, 23], [34, 59], [67, 58]],
  6: [[19, 23], [50, 21], [81, 23], [19, 58], [50, 59], [81, 57]],
};
const TRAY = 88;
// A steady scatter: the same roll always lands the same way on every screen.
const scatter = (roll, i, spread) => (((roll * 7 + i * 13) * 2654435761 >>> 8) % 1000 / 500 - 1) * spread;

// The game's own state arrives with the roll. This holds the outcome back
// until the dice have stopped.
function useSettled(rolls) {
  const [seen, see] = useState(rolls);
  useEffect(() => {
    if (seen === rolls) return;
    const timer = setTimeout(() => see(rolls), tumble);
    return () => clearTimeout(timer);
  }, [rolls]);
  return seen === rolls;
}

function Trail({ tint }) {
  return <svg className={'fk-trail ' + (tint === 'teal' ? 'cool' : '')} viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 96Q130 74 300 24L300 78Q150 88 0 96Z" />
    <path d="M40 78Q160 52 300 8L300 14Q160 60 40 78Z" />
    <path d="M30 98Q170 97 300 87L300 93Q170 102 30 98Z" />
  </svg>;
}

function Die({ i, die, at, roll, spin, rolling, state, onTap }) {
  const reduce = useReducedMotion();
  const [x, y] = at;
  const [rx, ry] = facing[die.face];
  const thrown = rolling && !reduce;
  const time = { duration: tumble / 1000 - .23, delay: i * .045 };
  const beats = [0, .2, .52, .74, .86, 1];
  const slot = thrown
    ? { x: [null, '-32%', x * .72 + '%', x + 1.5 + '%', x + '%', x + '%'], y: [null, '78%', y - 20 + '%', y + '%', y - 3.5 + '%', y + '%'] }
    : { x: x + '%', y: y + '%' };
  const turned = { rotateX: rx + spin * 720, rotateY: ry + spin * 360 };
  const Tag = onTap ? 'button' : 'div';
  return <motion.div className="fk-slot" initial={false} animate={slot}
    transition={thrown ? { ...time, times: beats, ease: ['easeIn', 'easeOut', 'easeIn', 'easeOut', 'easeIn'] } : { type: 'spring', stiffness: 260, damping: 26 }}>
    <Tag className={'fk-die ' + tints[i] + ' ' + state} {...(onTap
      ? { onClick: onTap, disabled: state === 'dud', 'aria-pressed': state === 'picked', 'aria-label': word(die.face) }
      : { role: 'img', 'aria-label': word(die.face) })}>
      {thrown && <motion.span key={roll} className="fk-wake" initial={{ opacity: 0, scaleX: .3 }}
        animate={{ opacity: [0, 0, 1, 1, 0], scaleX: [.3, .3, 1, .9, .1] }} transition={{ ...time, times: [0, .16, .24, .62, .82] }}><Trail tint={tints[i]} /></motion.span>}
      <span className="fk-shade" />
      <motion.span className="fk-turn" initial={false} animate={{ rotate: die.kept ? 0 : scatter(roll, i, tv ? 17 : 9) }}>
        <span className="fk-tilt">
          <motion.span className="fk-cube" initial={false} animate={turned}
            transition={thrown ? { ...time, delay: time.delay + .2, duration: time.duration - .25, ease: [.15, .6, .35, 1] } : { duration: .4 }}>
            {[1, 2, 3, 4, 5, 6].map(face => <span key={face} className={'fk-face f' + face + (face === die.face ? ' top' : '')}><Pips value={face} /></span>)}
          </motion.span>
        </span>
      </motion.span>
    </Tag>
  </motion.div>;
}

function Table({ s, settled, picked, tap, children }) {
  // Only the dice that were thrown spin; the ones in the tray sit still.
  const spins = useRef([0, 0, 0, 0, 0, 0]);
  const seen = useRef(s.rolls);
  if (seen.current !== s.rolls) {
    seen.current = s.rolls;
    spins.current = spins.current.map((n, i) => s.dice[i].kept ? n : n + 1);
  }
  const live = s.dice.flatMap((d, i) => d.kept ? [] : [i]);
  const usable = s.phase === 'pick' ? scoring(live.map(i => s.dice[i].face)).map(i => live[i]) : live;
  // The tray fills in the order dice were set aside.
  const order = useRef([]);
  order.current = [...order.current.filter(i => s.dice[i].kept),
    ...s.dice.flatMap((d, i) => d.kept && !order.current.includes(i) ? [i] : [])];
  return <div className={'fk-stage ' + (settled ? s.phase : 'rolling')}>
    <div className="fk-tray" role="img" aria-label={order.current.length + ' of 6 dice set aside'}>
      {s.dice.map((_, i) => <span key={i} />)}
    </div>
    <div className="fk-air"><div className="fk-ground">
    {s.dice.map((die, i) => {
      const spot = landings[live.length]?.[live.indexOf(i)];
      const at = die.kept ? [(order.current.indexOf(i) + .5) / 6 * 100, TRAY]
        : [spot[0] + (tv ? scatter(s.rolls, i + 6, 3) : 0), spot[1] + (tv ? scatter(s.rolls, i + 12, 3) : 0)];
      const state = die.kept ? 'kept' : !settled || s.phase === 'ready' ? 'idle' :
        s.phase !== 'pick' ? 'spent' : picked.includes(i) ? 'picked' : usable.includes(i) ? 'idle' : 'dud';
      return <Die key={i} i={i} die={die} at={at} roll={s.rolls} spin={spins.current[i]}
        rolling={!settled && !die.kept} state={state}
        onTap={tap && settled && s.phase === 'pick' && !die.kept ? () => tap(i) : null} />;
    })}
    </div></div>
    {children}
  </div>;
}

function Count({ value }) {
  const node = useRef();
  const from = useRef(value);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) { node.current.textContent = points(value); from.current = value; return; }
    const run = animate(from.current, value, { duration: .45, ease: 'easeOut',
      onUpdate: n => { from.current = n; node.current.textContent = points(Math.round(n)); } });
    return () => run.stop();
  }, [value]);
  return <span ref={node}>{points(from.current)}</span>;
}

// Everyone's run at 10,000, drawn as the cover's comet trails.
function Race({ s, pending = 0, ids = s.ids }) {
  return <ol className="fk-race" aria-label="Scores">{ids.map(id => {
    const total = s.scores[id];
    const active = s.phase !== 'end' && id === s.active;
    const reach = n => Math.min(100, n / goal * 100);
    const tint = tints[s.ids.indexOf(id) % 3];
    return <li key={id} className={(active ? 'active ' : '') + (s.winners?.includes(id) ? 'won' : '')}>
      <span className="fk-name">{nameOf(s, id)}{s.me === id && ' (you)'}</span>
      <b>{points(total)}</b>
      <span className={'fk-lane ' + tint}>
        {active && pending > 0 && <motion.i className="fk-pending" initial={false} animate={{ width: reach(total + pending) + '%' }} />}
        <motion.i className="fk-comet" initial={false} animate={{ width: reach(total) + '%' }} transition={{ type: 'spring', stiffness: 60, damping: 16 }} />
      </span>
    </li>;
  })}</ol>;
}

function Slam({ children, className = '' }) {
  return <motion.div className={'fk-slam ' + className} initial={{ opacity: 0, scale: 2.1, rotate: 4 }} animate={{ opacity: 1, scale: 1, rotate: -7 }}
    transition={{ type: 'spring', stiffness: 420, damping: 20 }}>{children}</motion.div>;
}

function Controls({ s, act, keep, set }) {
  const live = s.dice.flatMap((d, i) => d.kept ? [] : [i]);
  const best = scoring(live.map(i => s.dice[i].face)).map(i => live[i]);
  const { points: worth } = score(keep.map(i => s.dice[i].face));
  const pot = s.pot + worth;
  const left = live.length - keep.length;
  const short = s.scores[s.me] ? 0 : opening - pot;
  if (s.phase === 'ready') return <div className="fk-actions">
    <button className="primary fk-roll" onClick={() => act({ action: 'roll' })}>Roll the dice</button>
    {!s.scores[s.me] && <p>Bank {opening} or more in one turn to get on the board.</p>}
  </div>;
  return <div className="fk-actions">
    <button className="primary fk-roll" disabled={!worth} onClick={() => act({ action: 'roll', keep })}>
      {left && worth ? 'Roll ' + left + (left === 1 ? ' die' : ' dice') : worth ? 'Roll all 6' : 'Roll again'}</button>
    <button className="primary fk-bank" disabled={!worth || short > 0} onClick={() => act({ action: 'bank', keep })}>
      {worth ? 'Bank ' + points(pot) : 'Bank'}</button>
    <p>{!keep.length ? 'Tap the dice you want to keep.' : !worth ? 'Every die you keep has to score.' :
      short > 0 ? points(short) + ' more to make your first bank.' : left ? 'A roll with no score loses it all.' : 'All six scored. Roll them all again, or bank.'}</p>
    {!keep.length && <button className="minor" onClick={() => set(best)}>Take everything that scores</button>}
  </div>;
}

export default function Farkle({ s, act }) {
  const settled = useSettled(s.rolls);
  const mine = !tv && s.me === s.active;
  // The player's own taps show at once; everyone else follows the server.
  const [keep, hold] = useState([]);
  useEffect(() => { hold([]); }, [s.turn]);
  useEffect(() => {
    if (!mine || settled) return;
    // Three knocks as the dice land.
    const start = tumble * .72;
    buzz([0, 30, start - 30, 45, 90, 30, 80, 20], [start, start + 90, start + 190]);
  }, [s.rolls]);
  const picked = mine ? keep.filter(i => !s.dice[i].kept) : s.picked;
  function set(next) {
    hold(next);
    act({ action: 'pick', keep: next, draft: true });
  }
  function tap(i) {
    const live = s.dice.flatMap((d, n) => d.kept ? [] : [n]);
    const set1 = group(live.map(n => s.dice[n].face), live.indexOf(i)).map(n => live[n]);
    set(picked.includes(i) ? picked.filter(n => !set1.includes(n)) : [...new Set([...picked, ...set1])]);
  }
  const { points: worth, parts } = score(picked.map(i => s.dice[i].face));
  // Until the dice stop, the total stays put even if the roll has lost it.
  const pot = !settled ? s.result?.lost ?? s.pot : s.phase === 'pick' ? s.pot + worth : s.pot;
  const name = nameOf(s, s.active);
  const offline = !s.players.find(p => p.id === s.active)?.connected;
  const lead = Math.max(...Object.values(s.scores));
  const { result } = s;
  const headline = !settled ? (mine ? 'You roll…' : name + ' rolls…') :
    s.phase === 'farkle' ? (mine ? 'You farkled' : name + ' farkled') :
    s.phase === 'banked' ? (mine ? 'You bank ' : name + ' banks ') + points(result.banked) :
    offline ? 'Waiting for ' + name + ' to reconnect' : mine ? 'Your turn' : name + '’s turn';
  if (!tv && !mine) return <PhoneStatus title={name + '’s turn'} note={'Your score · ' + points(s.scores[s.me])}>
    {offline && own(s) && (s.phase === 'ready' || s.phase === 'pick') &&
      <button className="minor" onClick={() => act({ action: 'advance' })}>Skip {name}’s turn</button>}
  </PhoneStatus>;
  return <section className={'fk-board' + (mine ? ' mine' : '')}>
    <div className="fk-play">
      <h2 aria-live="polite">{headline}</h2>
      {s.last && s.phase !== 'banked' && <p className="fk-last">{mine ? 'Last turn! You need' : 'Last turn! They need'} more than {points(lead)}.</p>}
      <Table s={s} settled={settled} picked={picked} tap={mine ? tap : null}>
        {settled && s.phase === 'farkle' && <Slam className="bust"><strong>Farkle!</strong>
          <span>{result.lost ? points(result.lost) + ' points gone' : 'Nothing scored'}</span></Slam>}
        {settled && s.phase === 'pick' && s.hot && !picked.length && !mine && <Slam key={s.turn} className="hot"><strong>Hot dice!</strong></Slam>}
        {s.phase === 'banked' && result.triggered && <Slam><strong>{points(s.scores[result.id])}!</strong><span>Everyone else gets one last turn</span></Slam>}
      </Table>
      <div className="fk-pot">
        <span>This turn</span><strong><Count value={pot} /></strong>
        <ul>{settled && s.phase === 'pick' && parts.map(part => <li key={part.label}>{part.label} <b>{points(part.points)}</b></li>)}</ul>
      </div>
      {mine && settled && (s.phase === 'ready' || s.phase === 'pick') && <Controls s={s} act={act} keep={picked} set={set} />}
      {!tv && <p>Your score · {points(s.scores[s.me])}</p>}
    </div>
    {tv && <aside>
      <div className="fk-goal"><span>First to</span> <b>{points(goal)}</b></div>
      <Race s={s} pending={s.phase === 'banked' ? 0 : pot} />
      {tv && s.ids.length < 6 && <ScoreSheet />}
    </aside>}
  </section>;
}

export function FarkleWin({ s }) {
  const ids = [...s.ids].sort((a, b) => s.scores[b] - s.scores[a]);
  const names = s.winners.map(id => nameOf(s, id));
  return <section className="fk-win">
    <Slam><strong>{names.length > 1 ? names.join(' and ') + ' tie!' : names[0] + ' wins!'}</strong></Slam>
    <Race s={s} ids={ids} />
  </section>;
}
