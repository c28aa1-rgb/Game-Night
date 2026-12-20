import { estimateWordTimings } from './wordTiming.js';

const cache = new Map();
const normalize = (text) => String(text || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function stampSeconds(stamp) {
  return Number(stamp[1]) * 60 + Number(stamp[2]) + Number(`0.${stamp[3] || '0'}`);
}

export function parseLrc(lrc, duration = 0) {
  const offset = Number(lrc.match(/\[offset:([+-]?\d+)\]/i)?.[1] || 0) / 1000;
  const entries = [];
  for (const row of lrc.split(/\r?\n/)) {
    const stamps = [...row.matchAll(/\[(\d+):(\d{2})(?:[.:](\d{1,3}))?\]/g)].filter(stamp => Number(stamp[2]) < 60);
    const content = row.replace(/\[[^\]]*\]/g, '').trim();
    const markers = [...content.matchAll(/<(\d+):(\d{2})(?:[.:](\d{1,3}))?>/g)].filter(stamp => Number(stamp[2]) < 60);
    const text = content.replace(/<\d+:\d+(?:[.:]\d+)?>/g, ' ').replace(/\s+/g, ' ').trim();
    for (const stamp of stamps) {
      const rawTime = stampSeconds(stamp);
      const time = Math.max(0, rawTime + offset);
      const repeatOffset = rawTime - stampSeconds(stamps[0]);
      let anchors;
      if (markers.length) {
        anchors = [];
        const prefix = content.slice(0, markers[0].index).trim().match(/\S+/gu) || [];
        if (prefix.length) anchors.push({ time, tokens: prefix });
        markers.forEach((marker, index) => {
          const chunk = content.slice(marker.index + marker[0].length, markers[index + 1]?.index).trim();
          anchors.push({ time: Math.max(0, stampSeconds(marker) + offset + repeatOffset), tokens: chunk.match(/\S+/gu) || [] });
        });
      }
      entries.push({ time, text, anchors });
    }
  }
  entries.sort((a, b) => a.time - b.time);
  const grouped = [];
  for (const line of entries) {
    const previous = grouped.at(-1);
    if (previous?.time === line.time) {
      if (!line.text) continue;
      if (!previous.text || previous.text === line.text) {
        if (!previous.text || (line.anchors?.length || 0) > (previous.anchors?.length || 0)) Object.assign(previous, line);
        continue;
      }
      previous.text += ' / ' + line.text;
      previous.anchors = undefined;
    } else grouped.push({ ...line });
  }
  return estimateWordTimings(grouped.map((line, index) => ({
    ...line,
    tokens: line.text.match(/\S+/gu) || [],
    endTime: grouped[index + 1]?.time ?? Math.max(line.time + 1, duration || line.time + 6),
    endsAtRest: grouped[index + 1]?.text === '',
  })));
}

export function activeLineIndex(lines, position) {
  let low = 0, high = lines.length - 1, result = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (lines[middle].time <= position) { result = middle; low = middle + 1; }
    else high = middle - 1;
  }
  return result;
}

async function request(query, search, signal) {
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  let result;
  if (window.voxel) result = await window.voxel.fetchLyrics(query, search);
  else {
    const url = new URL(`https://lrclib.net/api/${search ? 'search' : 'get'}`);
    Object.entries(query).forEach(([key, value]) => url.searchParams.set(key, value));
    // Older TV browsers lack AbortSignal.any and AbortSignal.timeout.
    const request = new AbortController();
    const abort = () => request.abort();
    signal?.addEventListener('abort', abort);
    const timer = setTimeout(abort, 10000);
    try {
      const response = await fetch(url, { signal: request.signal });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`LRCLIB returned ${response.status}`);
      result = await response.json();
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  return result;
}

// Match common catalogue suffixes without conflating live, remix or acoustic
// recordings. Their timing can drift even if the running time is similar.
const baseTitle = text => String(text || '').replace(
  /\s+(?:[-–—]\s*|\()(?:(?:\d{4}\s+)?remaster(?:ed)?(?:\s+\d{4})?|feat\.?\s+[^)]+)\)?$/i, ''
).trim();

function matchesArtist(credit, artist) {
  const target = normalize(artist);
  if (!target) return false;
  return normalize(credit) === target ||
    String(credit).split(/\s*(?:[,;&]|\bfeat\.?\s|\bft\.?\s)\s*/i).some(part => normalize(part) === target);
}

function candidate(item, track, exact = false) {
  if (!item) return null;
  const delta = track.duration && item.duration ? Math.abs(item.duration - track.duration) : 0;
  if (delta >= 12 || !Number.isFinite(delta)) return null;
  if ((!exact || item.trackName) && normalize(baseTitle(item.trackName)) !== normalize(baseTitle(track.title))) return null;
  if ((!exact || item.artistName) && !matchesArtist(item.artistName, track.artist)) return null;
  const lines = typeof item.syncedLyrics === 'string' ? parseLrc(item.syncedLyrics, track.duration) : [];
  const sung = lines.filter(line => line.words.length);
  const usable = sung.length && (!track.duration || sung[0].time < track.duration);
  const enhanced = sung.some(line => line.timing === 'word' && line.words.length > 1);
  const sameAlbum = track.album && normalize(item.albumName) === normalize(track.album);
  // A close duration is more useful for syncing than a compilation's name.
  const score = (usable ? 100 : item.instrumental ? 20 : item.plainLyrics ? 10 : 0)
    + (enhanced ? 3 : 0) + (sameAlbum ? 2 : 0) - delta;
  return { item, score, delta, lines: usable ? lines : [] };
}

export async function fetchLyrics(track, signal) {
  const query = { track_name: track.title, artist_name: track.artist, album_name: track.album, duration: Math.round(track.duration) };
  const key = JSON.stringify(query);
  if (cache.has(key)) return cache.get(key);
  let best = candidate(await request(query, false, signal), track, true);
  // Some exact catalogue matches lead to a longer cut of the song. Seek
  // a closer recording while retaining usable lyrics if search is offline.
  if (!best?.item.instrumental && (!best?.lines.length || best.delta > 2)) {
    const records = await request({ track_name: baseTitle(track.title), artist_name: track.artist }, true, signal)
      .catch(error => {
        if (signal?.aborted || !best?.lines.length) throw error;
        return [];
      });
    for (const item of Array.isArray(records) ? records : []) {
      const match = candidate(item, track);
      if (match && (!best || match.score > best.score)) best = match;
    }
  }
  const record = best?.item;
  const result = {
    lines: best?.lines || [],
    plain: record?.plainLyrics || '',
    instrumental: Boolean(record?.instrumental),
  };
  if (cache.size >= 50) cache.delete(cache.keys().next().value);
  cache.set(key, result);
  return result;
}
