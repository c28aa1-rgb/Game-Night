import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLrc, activeLineIndex } from './lrclib.js';
import { estimatedPosition, validPlayback, STOPPED } from './playback.js';

test('parses fractional and multiple timestamps, sorts lines and retains rests', () => {
  const lines = parseLrc('[ar:Artist]\n[00:10.50][00:20.005]Hello world\n[00:05.0]\n[00:30.00]End', 40);
  assert.deepEqual(lines.map(line => line.time), [5, 10.5, 20.005, 30]);
  assert.equal(lines[0].text, '');
  assert.equal(lines[1].endTime, 20.005);
  assert.equal(lines[3].endTime, 40);
});
test('handles offset, duplicate stamps, malformed rows and enhanced tags', () => {
  const lines = parseLrc('[offset:-500]\n[00:02.00]One\n[00:02.00]Two\n[00:99.00]Bad\ntext\n[00:04.00]<00:04.00>Three', 10);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].time, 1.5);
  assert.equal(lines[0].text, 'One / Two');
  assert.equal(lines[1].text, 'Three');
});
test('word interpolation covers the full line and is monotonic', () => {
  const [line] = parseLrc('[00:00]I remember you\n[00:10]Next', 20);
  assert.equal(line.words[0].time, 0);
  assert.ok(Math.abs(line.words.at(-1).endTime - 10) < 1e-9);
  assert.ok(line.words[1].endTime - line.words[1].time > line.words[0].endTime - line.words[0].time);
  assert.equal(line.words[1].time, line.words[0].endTime);
});
test('active line follows seeks and starts before first line', () => {
  const lines = parseLrc('[00:05]First\n[00:10]Second', 20);
  assert.equal(activeLineIndex(lines, 0), -1);
  assert.equal(activeLineIndex(lines, 10), 1);
  assert.equal(activeLineIndex(lines, 6), 0);
  assert.equal(activeLineIndex([], 20), -1);
});
test('playback interpolation freezes paused sessions and bounds stale samples', () => {
  const sample = { ...STOPPED, duration: 30, position: 10, status: 'Playing', receivedAt: 1000 };
  assert.equal(estimatedPosition(sample, 1500), 10.5);
  assert.equal(estimatedPosition(sample, 9000), 11.5);
  assert.equal(estimatedPosition({ ...sample, status: 'Paused' }, 9000), 10);
  assert.equal(estimatedPosition({ ...sample, position: 29.9 }, 2000), 30);
  assert.ok(validPlayback(sample));
  assert.ok(!validPlayback({ ...sample, position: NaN }));
});
test('lookup falls back from 404 to search and rejects wrong tracks', async () => {
  const calls = [];
  global.window = { voxel: { fetchLyrics: async (query, search) => {
    calls.push({ query, search });
    return search ? [
      { trackName: 'Other song', artistName: 'Artist', duration: 60, syncedLyrics: '[00:00]Wrong' },
      { trackName: 'Song', artistName: 'Artist', albumName: 'Album', duration: 60, syncedLyrics: '[00:00]Right' },
    ] : null;
  } } };
  const { fetchLyrics } = await import('./lrclib.js');
  const track = { title: 'Song', artist: 'Artist', album: 'Album', duration: 60 };
  const lyrics = await fetchLyrics(track);
  assert.equal(lyrics.lines[0].text, 'Right');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].query.album_name, 'Album');
  await fetchLyrics(track);
  assert.equal(calls.length, 2);
});

test('unusable exact lyrics trigger a version-aware search favoring close word timing', async () => {
  const { fetchLyrics } = await import('./lrclib.js');
  const song = { trackName: 'Signals', artistName: 'Art', albumName: 'Lights', duration: 180 };
  global.window = { voxel: { fetchLyrics: async (query, search) => {
    if (!search) return { ...song, syncedLyrics: '[00:00]\nuntimed' };
    assert.equal(query.track_name, 'Signals');
    return [
      { ...song, artistName: 'Cart', syncedLyrics: '[00:01]<00:01>Wrong <00:02>artist' },
      { ...song, trackName: 'Signals - Live', syncedLyrics: '[00:01]<00:01>Wrong <00:02>version' },
      { ...song, duration: 189, syncedLyrics: '[00:01]<00:01>Wrong <00:02>duration' },
      { ...song, syncedLyrics: '[00:01]Line only' },
      { ...song, albumName: 'Collection', syncedLyrics: '[00:01]<00:01>Right <00:02.5>one' },
    ];
  } } };
  const lyrics = await fetchLyrics({title:'Signals - 2020 Remaster', artist:'Art', album:'Lights', duration:180});
  assert.equal(lyrics.lines[0].text, 'Right one');
  assert.equal(lyrics.lines[0].words[1].time, 2.5);
});

test('an exact instrumental stays instrumental without a second request', async () => {
  const { fetchLyrics } = await import('./lrclib.js');
  global.window = { voxel: { fetchLyrics: async (_, search) => {
    assert.equal(search, false);
    return { instrumental: true };
  } } };
  const result = await fetchLyrics({title:'Instrumental', artist:'Artist', album:'Album', duration:90});
  assert.deepEqual(result, {instrumental:true, plain:'', lines:[]});
});

test('a closer recording replaces an overlong exact match, with fallback if search fails', async () => {
  const { fetchLyrics } = await import('./lrclib.js');
  const track = { title:'Short version', artist:'Another Artist', album:'Album', duration:170 };
  const exact = { trackName:track.title, artistName:track.artist, albumName:track.album,
    duration:179, syncedLyrics:'[00:08]Long' };
  global.window = { voxel: { fetchLyrics: async (_, search) => search
    ? [{ ...exact, albumName:'Single', duration:170, syncedLyrics:'[00:01]Short' }] : exact } };
  assert.equal((await fetchLyrics(track)).lines[0].time, 1);
  global.window.voxel.fetchLyrics = async (_, search) => {
    if (search) throw new Error('Offline');
    return exact;
  };
  assert.equal((await fetchLyrics({...track, duration:171})).lines[0].time, 8);
});
