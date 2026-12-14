// Run with node --test games/mafia/narration.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
  const audio = { play() { return Promise.resolve(); }, pause() {} };
  const storage = new Map();
  const timeouts = new Set();
  const speech = {
    getVoices: () => [{ name: 'Device', lang: 'en-US' }],
    speak(utterance) { this.last = utterance; },
    cancel() {},
  };
  const window = { speechSynthesis: speech };
  const context = vm.createContext({
    window,
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    Audio: function () { return audio; },
    SpeechSynthesisUtterance: function (text) { this.text = text; },
    setInterval() {},
    setTimeout(fn) { timeouts.add(fn); return fn; },
    clearTimeout(fn) { timeouts.delete(fn); },
  });
  for (const filename of ['house/lines.js', 'narration.js']) {
    vm.runInContext(readFileSync(path.join(__dirname, 'public', filename), 'utf8'), context);
  }
  return { audio, narrator: window.MafiaNarrator, lines: window.HouseLines, timeouts, speech };
}

test('every caption has a local recording, with complete colour sets', () => {
  const { lines, audio, narrator } = setup();
  const files = readdirSync(path.join(__dirname, 'public/house')).filter(f => f.endsWith('.mp3'));
  assert.deepEqual(files.sort(), Object.keys(lines).map(key => key + '.mp3').sort());
  for (const colour of 'Red Blue Green Pink Orange Yellow Cyan Purple Lime Rose Bone Void'.split(' ')) {
    for (const kind of ['morning_hit', 'vote_out', 'spotlight']) {
      const text = narrator.say(kind, { name: 'River', colour });
      const id = kind + '-' + colour;
      assert.equal(text, 'River · ' + lines[id]);
      assert.equal(audio.src, '/mafia/house/' + id + '.mp3');
      audio.onended();
    }
  }
});

test('opening cancels a preview and ignores stale playback events without releasing the phase', () => {
  const { narrator, audio, timeouts } = setup();
  narrator.say('sound_check');
  const stale = audio.onended;
  narrator.sayIntro();
  stale();
  for (let i = 0; i < 3; i++) {
    assert.ok(narrator.speaking);
    assert.equal(audio.src, '/mafia/house/intro-' + i + '.mp3');
    audio.onended();
  }
  assert.equal(narrator.speaking, false);
  assert.equal(timeouts.size, 0);
});

test('blocked autoplay keeps captions, permits a retry, and cancels cleanly on mute', async () => {
  const { narrator, audio, timeouts } = setup();
  audio.play = () => Promise.reject({ name: 'NotAllowedError' });
  narrator.say('turn_doctor');
  await Promise.resolve();
  assert.ok(narrator.speaking && narrator.blocked);
  audio.play = () => Promise.resolve();
  narrator.resume();
  assert.ok(!narrator.blocked && narrator.speaking);
  narrator.setEnabled(false);
  assert.equal(timeouts.size, 0);
  narrator.say('vote_none');
  assert.ok(narrator.speaking);
  assert.equal(timeouts.size, 1);
  [...timeouts][0]();
  assert.equal(narrator.speaking, false);
});

test('device voice speaks names and a failed engine still gives time to read', () => {
  const { narrator, speech, timeouts } = setup();
  assert.ok(narrator.setVoice('Device'));
  narrator.say('vote_out', { name: 'Valentina', colour: 'Purple' });
  assert.match(speech.last.text, /Valentina/);
  assert.equal(speech.last.voice.name, 'Device');
  speech.last.onerror();
  assert.ok(narrator.speaking);
  assert.equal(timeouts.size, 1);
  narrator.cancel();
  speech.last.onend();
  assert.equal(narrator.speaking, false);
  assert.equal(timeouts.size, 0);
});
