// Only public tallies drive the reveal. A timeout with missing votes or a
// single submission must never earn the unanimous-vote celebration.
export function verdict(s) {
  if (s.phase !== 'reveal' || !s.options) return '';
  if (s.options.length < 2) return 'solo';
  const winner = s.options.find(option => option.won);
  if (!winner) return s.options.some(option => option.votes) ? 'tie' : 'empty';
  if (s.round === 1 && s.total > 0 && winner.votes === s.total) return 'sweep';
  return 'win';
}

export function stageKey(s) {
  return [s.code, s.match, s.turn, s.phase].join(':');
}

// The TV rotates takes independently for each moment, including across rematches.
export const hostLines = {
  write: ['write', 'write-b'], encore: ['encore', 'encore-b'], ten: ['ten', 'ten-b'],
  vote: ['vote', 'vote-d'], later: ['vote-c', 'vote-b'],
  'final-vote': ['final-vote', 'final-vote-b'],
  sweep: ['sweep', 'sweep-b', 'sweep-c'], one: ['one'], tie: ['tie', 'tie-b'],
  end: ['end', 'end-b'], shared: ['shared'], soundcheck: ['soundcheck'],
};

export function hostRotation() {
  const next = new Map();
  return cue => {
    const lines = hostLines[cue];
    const index = next.get(cue) || 0;
    next.set(cue, (index + 1) % lines.length);
    return lines[index];
  };
}

export function announcement(s, previous) {
  if (s.phase === 'write') return s.round === 2 ? 'encore' : 'write';
  if (s.phase === 'vote') {
    if (s.round === 2) return 'final-vote';
    if (s.index === 0) return 'vote';
    if (s.index % 5 === 0) return 'later';
  }
  if (s.phase === 'reveal') {
    const outcome = verdict(s);
    // In small groups a sweep can happen every turn.
    if (outcome === 'sweep' && previous !== 'sweep') return s.total === 1 ? 'one' : 'sweep';
    if (outcome === 'tie' && previous !== 'tie') return 'tie';
  }
  if (s.phase === 'end') return s.winners.length === 1 ? 'end' : 'shared';
}

export function timed(s) {
  return s.phase === 'write' || s.phase === 'vote';
}
