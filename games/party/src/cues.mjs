// Only public tallies drive the reveal. A timeout with missing votes or a
// single submission must never earn the unanimous-vote celebration.
export function verdict(s) {
  if (s.phase !== 'reveal' || !s.options) return '';
  if (s.options.length < 2) return 'solo';
  const winner = s.options.find(option => option.won);
  if (!winner) return s.options.some(option => option.votes) ? 'tie' : 'empty';
  if (s.round !== 3 && s.total > 0 && winner.votes === s.total && !s.options.some(o => !o.won && o.cheers)) return 'sweep';
  return 'win';
}

export function stageKey(s) {
  return [s.code, s.match, s.turn, s.phase].join(':');
}

// The TV rotates takes independently for each moment, including across rematches.
export const hostLines = {
  pencils1: ['pencils1', 'pencils1-b', 'pencils1-c', 'pencils1-d', 'pencils1-e'],
  pencils2: ['pencils2', 'pencils2-b', 'pencils2-c', 'pencils2-d', 'pencils2-e'],
  ballot: ['ballot', 'ballot-b', 'ballot-c', 'ballot-d', 'ballot-e', 'ballot-f'],
  ballot3: ['ballot3', 'ballot3-b', 'ballot3-c', 'ballot3-d', 'ballot3-e'],
  intro1: ['intro1'], intro2: ['intro2'], intro3: ['intro3'],
  stand1: ['stand1', 'stand1-b', 'stand1-c', 'stand1-d', 'stand1-e'],
  stand2: ['stand2', 'stand2-b', 'stand2-c', 'stand2-d', 'stand2-e'],
  stand3: ['stand3', 'stand3-b', 'stand3-c', 'stand3-d', 'stand3-e'],
  break: Array.from({ length: 12 }, (_, i) => 'break' + (i + 1)),
  win: Array.from({ length: 12 }, (_, i) => 'win' + (i + 1)),
  ten: ['ten', 'ten-b', 'ten-c', 'ten-d', 'ten-e', 'ten-f'],
  sweep: ['sweep', 'sweep-b', 'sweep-c', 'sweep-d', 'sweep-e', 'sweep-f'],
  one: ['one', 'one-b', 'one-c', 'one-d', 'one-e', 'one-f'],
  tie: ['tie', 'tie-b', 'tie-c', 'tie-d', 'tie-e', 'tie-f'],
  end: ['finish1', 'finish2', 'end', 'end-b', 'end-c', 'end-d', 'end-e'],
  shared: ['shared', 'shared-b', 'shared-c', 'shared-d', 'shared-e'], soundcheck: ['break3', 'break4', 'soundcheck', 'break6'],
};

// Where each rotation is up to is remembered on the TV between sessions (when
// a store is given), so a new game night carries on through the takes instead
// of opening with the same lines as last time.
export function hostRotation(store) {
  const KEY = 'party.host.rotation';
  let next = new Map();
  try { next = new Map(Object.entries(JSON.parse(store?.getItem(KEY) || '{}'))); } catch {}
  return cue => {
    const lines = hostLines[cue];
    const index = (Number(next.get(cue)) || 0) % lines.length;
    next.set(cue, (index + 1) % lines.length);
    try { store?.setItem(KEY, JSON.stringify(Object.fromEntries(next))); } catch {}
    return lines[index];
  };
}

export function announcement(s, previous) {
  if (s.phase === 'write' && s.round < 3) return 'pencils' + s.round;
  if (s.phase === 'intro') return 'intro' + s.round;
  if (s.phase === 'tally') return 'stand' + s.round;
  if (s.phase === 'reveal') {
    const outcome = verdict(s);
    // In small groups a sweep can happen every turn.
    if (outcome === 'sweep' && previous !== 'sweep') return s.total === 1 ? 'one' : 'sweep';
    if (outcome === 'win' && previous !== 'win') return 'win';
    if (outcome === 'tie' && previous !== 'tie') return 'tie';
  }
  if (s.phase === 'end') return s.winners.length === 1 ? 'end' : 'shared';
}

export function timed(s) {
  return s.phase === 'write' || s.phase === 'vote';
}
