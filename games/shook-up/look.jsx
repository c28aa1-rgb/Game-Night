import { cards } from './cards';

// The theme lives here and in cards.js: a color and a drawing for each card.
const Can = ({ body, children }) => <>
  <path d="M30 20h40l6 10v52l-6 9H30l-6-9V30z" fill={body} />
  <path d="M30 20h40l6 10H24zM24 82h52l-6 9H30z" fill="#dbe7ea" />
  <path d="M43 20q7-9 14 0z" fill="#8fa6ad" />
  {children}
</>;
const looks = {
  tap: ['#1f9d6b', <><Can body="#38c98b" /><path d="M8 52q9-6 10 4M8 66q8-4 10 4" className="line" /><path d="M92 38 72 50l4 9 20-7z" fill="#ffd9b8" /></>],
  cap: ['#d8342c', <><path d="M50 14l9 7 11-2 5 10 11 4-1 12 8 8-8 8 1 12-11 4-5 10-11-2-9 7-9-7-11 2-5-10-11-4 1-12-8-8 8-8-1-12 11-4 5-10 11 2z" fill="#fff" /><circle cx="50" cy="53" r="24" fill="#ff5a4e" /><path d="M36 53h28" stroke="#fff" strokeWidth="9" /></>],
  dare: ['#e07a00', <><g transform="translate(-13 6) scale(.8)"><Can body="#ffb02e" /></g><g transform="translate(33 6) scale(.8)"><Can body="#ff7a3d" /></g></>],
  pass: ['#2f6fd0', <><Can body="#6fa8f5" /><path d="M14 86 86 16" stroke="#fff" strokeWidth="10" strokeLinecap="round" /></>],
  light: ['#6a4bc4', <><path d="M46 40 92 12v56z" fill="#ffe96b" /><path d="M8 50l28-16 14 6v18l-14 8z" fill="#2a1a66" transform="rotate(-14 30 50)" /></>],
  dig: ['#0b7f93', <><path d="M50 14c30 0 40 34 20 50" className="line" /><path d="M62 62l10 4 2-12z" fill="#fff" /><path d="M50 88C20 88 10 54 30 38" className="line" /><path d="M38 40l-10-4-2 12z" fill="#fff" /><circle cx="50" cy="51" r="11" fill="#bff0f5" /></>],
  sip: ['#c23a86', <><path d="M27 34h46l-6 56H33z" fill="#ff9ed0" /><path d="M29 50h42l-4 40H33z" fill="#7d1b52" /><path d="M42 74 54 12l18-3" className="line" /></>],
  grape: ['#7440a8', <Can body="#9b62d6">{[[40, 44], [56, 44], [48, 56], [62, 58], [36, 60], [50, 70]].map(([x, y]) => <circle key={x + y} cx={x} cy={y} r="6" fill="#3d1766" />)}</Can>],
  banana: ['#b79100', <Can body="#ffd83b"><path d="M30 62l10-14 8 14 8-16 8 16 8-10" fill="none" stroke="#5b4300" strokeWidth="6" strokeLinejoin="round" /></Can>],
  pickle: ['#5a8a1c', <Can body="#a5d63f"><rect x="42" y="38" width="17" height="38" rx="8.5" fill="#33610b" transform="rotate(24 50 57)" /></Can>],
  toast: ['#8a4b22', <Can body="#d98b4c"><path d="M35 44q15-12 30 0v28H35z" fill="#40200b" /></Can>],
  swamp: ['#24745a', <Can body="#5cc2a0"><path d="M26 58q8-9 16 0t16 0 16 0v18H26z" fill="#0c4433" /><circle cx="56" cy="46" r="5" fill="#0c4433" /></Can>],
  shaken: ['#c4162a', <><path d="M50 2l7 14 14-9 1 16 17-1-8 14 17 6-15 8 11 13-17-1 2 16-15-8-14 13-14-13-15 8 2-16-17 1 11-13-15-8 17-6-8-14 17 1 1-16 14 9z" fill="#ffe14d" /><g transform="rotate(12 50 54) translate(20 20) scale(.6)"><Can body="#ff3b4b" /></g></>],
};
export const color = type => looks[type][0];

export function Card({ type, small }) {
  return <span className={'su-card' + (small ? ' small' : '')} style={{ '--card': color(type) }}>
    <svg viewBox="0 0 100 100" aria-hidden="true">{looks[type][1]}</svg>
    <b>{cards[type].name}</b>
  </span>;
}
