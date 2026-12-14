export const STOPPED = { title: '', artist: '', album: '', duration: 0, position: 0, status: 'Stopped', available: false };
export function validPlayback(value) {
  return value && ['Playing', 'Paused', 'Stopped'].includes(value.status) &&
    ['title', 'artist', 'album'].every(key => typeof value[key] === 'string') &&
    ['position', 'duration'].every(key => Number.isFinite(value[key]) && value[key] >= 0);
}
export function estimatedPosition(sample, now) {
  const elapsed = sample.status === 'Playing' ? Math.max(0, Math.min(1.5, (now - sample.receivedAt) / 1000)) : 0;
  const position = sample.position + elapsed * (sample.rate ?? 1);
  return sample.duration > 0 ? Math.min(sample.duration, position) : position;
}

export class PlaybackClock {
  constructor() { this.reset(); }
  reset() { this.sample = null; this.key = ''; }
  positionAt(now) { return this.sample ? estimatedPosition(this.sample, now) : 0; }
  update(value, now) {
    if (!validPlayback(value)) return false;
    const key = JSON.stringify([value.title, value.artist, value.album]);
    const old = this.sample;
    const predicted = this.positionAt(now);
    const error = value.position - predicted;
    const continuous = old && key === this.key && old.status === 'Playing' && value.status === 'Playing' && now - old.receivedAt < 1500 && Math.abs(error) < 0.65;
    // Slew small corrections instead of jumping backwards at every WebSocket
    // packet. Seeks, track changes, pause and resume take effect immediately.
    this.sample = {
      ...value, receivedAt: now,
      position: continuous ? predicted : value.position,
      rate: continuous ? Math.max(0.9, Math.min(1.1, 1 + error / 0.75)) : 1,
    };
    this.key = key;
    return true;
  }
}
