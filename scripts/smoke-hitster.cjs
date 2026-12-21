'use strict';

// With the local game server running, exercise the real TV and ten isolated
// controllers. Only the external music services are simulated.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert = require('node:assert/strict');
const origin = 'http://127.0.0.1:' + (process.env.PORT || 3000);
const names = ['Alexandria Jones','Marcel','Montgomery Smith','Jordan','Sam','Riley','WWWWWWWWWWWWWWWW','Jules','Kris','Phoenix'];
const errors = [];
const shot = (page, name) => process.env.SHOTS && page.screenshot({path: process.env.SHOTS + '/' + name + '.png'});

async function open(browser, width, height) {
  const page = await browser.newPage({viewport:{width,height},deviceScaleFactor:.7});
  page.setDefaultTimeout(12000);
  page.on('pageerror', error => { errors.push(error.message); console.error(error); });
  await page.route('https://**', route => route.abort());
  return page;
}

async function run(browser) {
  const tv = await open(browser, 1280, 720);
  const script = body => ({body,contentType:'application/javascript'});
  await tv.route('**/spotify-auth.js', r => r.fulfill(script('window.SpotifyAuth={getToken:async()=>"test"}')));
  await tv.route('https://sdk.scdn.co/**', r => r.fulfill(script(
    'window.Spotify={Player:class {' +
    ' addListener(name, fn){this[name]=fn} connect(){this.ready({device_id:"fake"})}' +
    ' disconnect(){window.disconnects++} ' +
    ' async setVolume(){} async activateElement(){} async pause(){}' +
    ' async seek(ms){window.seekLog.push([window.uri,ms]);window.started=performance.now()}' +
    ' async getCurrentState(){return window.uri && !window.lost ? {' +
    ' position:window.pos ?? Math.min(1250,performance.now()-window.started),duration:60000,paused:false,track_window:{current_track:{' +
    ' uri:window.uri,name:"Secret",artists:[{name:"Singer"}],album:{name:"Test"}}}}:null}' +
    '}};window.onSpotifyWebPlaybackSDKReady();'
  )));
  const headers = {'access-control-allow-origin':'*','access-control-allow-methods':'GET,PUT,POST','access-control-allow-headers':'*'};
  // First command fails, then an old recording lingers and the new one
  // appears at a cached offset. Only seek once the SDK has switched URIs.
  let plays = 0, rejectSong = false;
  await tv.addInitScript(() => { window.seekLog = []; window.disconnects = 0; delete AbortSignal.prototype.throwIfAborted; });
  await tv.route('https://api.spotify.com/**', async r => {
    const req = r.request();
    if (req.method() === 'PUT' && req.url().includes('/me/player/play?')) {
      const data = req.postDataJSON();
      if (data.uris?.length === 1) {
        assert.equal(data.position_ms, 0);
        if (rejectSong) return r.fulfill({headers, status:503, json:{}});
        if (++plays === 1) return r.fulfill({headers, status:503, json:{}});
        await tv.evaluate(uri => {
          window.uri = 'outgoing';
          window.started = performance.now() - 30000;
          window.pos = null;
          setTimeout(() => {
            window.uri = uri;
            window.started = performance.now() - (window.seekLog.length ? 0 : 25000);
          }, 180);
        }, data.uris[0]);
      }
    }
    return r.fulfill({headers,json:{id:'test'}});
  });
  await tv.route('https://lrclib.net/**', r => r.fulfill({headers,json:{
    syncedLyrics:'[00:00]<00:00>First <00:01>Secret <00:03>Last<00:05>\n[00:06]'
  }}));
  await tv.goto(origin + '/hitster/tv');
  await tv.waitForFunction(() => state?.spotifyReady && !document.querySelector('#lobby').hidden);
  const code = await tv.textContent('#lobby-code');
  async function join(name, i) {
    const phone = await open(browser, i % 2 ? 360 : 390, i % 2 ? 740 : 844);
    await phone.goto(origin + '/hitster/play');
    await phone.fill('#name-input',name);
    await phone.fill('#code-input',code);
    if (i === 9) await phone.getByRole('button', {name: 'Violet'}).click();
    await phone.click('#join-btn');
    if (i < 10) await phone.waitForSelector('#screen-lobby');
    return phone;
  }
  const host = await join(names[0],0);
  const phones = [host,...await Promise.all(names.slice(1).map((name,i) => join(name,i+1)))];
  const extra = await join('Overflow',10);
  await extra.waitForSelector('#join-error:text("full")');
  await tv.waitForSelector('.lobby__player:nth-child(10)');
  await shot(tv,'full-lobby');
  await shot(host,'host');
  console.log('Ten players joined, eleventh correctly refused');
  await host.click('#start-btn');
  const phase = value => tv.waitForFunction(v => state.phase === v, value);
  const placer = async () => phones[names.indexOf(await tv.evaluate(() => state.players.find(p=>p.id===state.placerId).name))];
  await phase('playing');
  const dimensions = () => tv.evaluate(() => ['#disc', '.progress', '#wave'].map(selector => {
    const el = document.querySelector(selector);
    return [el.offsetWidth, el.offsetHeight, el.offsetLeft, el.offsetTop];
  }));
  const startingSize = await dimensions();
  await tv.waitForFunction(() => state.stealClockStarted);
  assert.equal(plays, 2);
  assert.deepEqual(await tv.evaluate(() => window.seekLog), [[await tv.evaluate(() => expectedTrackUri), 0]]);
  assert.ok(await tv.evaluate(() => state.stealOpensInMs > 7900 && state.stealOpensInMs <= 8000));
  await tv.waitForTimeout(600);
  await tv.waitForSelector('#live-lyrics .singing:text("•••")');
  await tv.waitForSelector('#live-lyrics .sung:text("First")');
  const firstWord = tv.locator('#live-lyrics .caption span').first();
  const initialBox = await firstWord.boundingBox();
  assert.equal(await tv.locator('#live-lyrics').innerText().then(text => text.includes('Secret')), false);
  assert.deepEqual(await dimensions(), startingSize);
  await shot(tv,'full');
  assert.ok(await tv.locator('.pplayer').evaluateAll(items => items.every(item => {
    const box = item.getBoundingClientRect();
    return box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight;
  })));
  await tv.click('#game-menu-btn');
  await tv.locator('#lyrics-offset').fill('-1');
  await tv.waitForSelector('#live-lyrics .singing:text("First")');
  assert.deepEqual(await firstWord.boundingBox(), initialBox, 'highlighting should not shift the lyrics');
  await tv.waitForSelector('#live-lyrics .upcoming', {state:'attached'});
  assert.equal(await tv.locator('#live-lyrics .upcoming').first().isVisible(), false);
  await tv.locator('#lyrics-offset').fill('0');
  await tv.waitForSelector('#live-lyrics .singing:text("•••")');
  await tv.click('#live-switch');
  await tv.waitForSelector('#live-lyrics .caption', {state:'detached'});
  await tv.click('#live-switch');
  await tv.waitForSelector('#live-lyrics .singing:text("•••")');
  await tv.click('#mic-switch');
  await tv.waitForSelector('#mic-switch[aria-pressed=true]');
  await tv.click('#light-switch');
  assert.equal(await tv.getAttribute('#mic-switch','aria-pressed'), 'false');
  await tv.click('#light-switch');
  await tv.click('#game-menu-btn');
  await shot(await placer(),'place');
  assert.equal(await tv.locator('.pplayer').count(),10);
  assert.equal(await tv.locator('body').textContent().then(s=>s.includes('Secret')),false);
  const started = Date.now();
  await (await placer()).click('#place-btn');
  await tv.waitForSelector('.verse .singing:text("Secret")');
  assert.equal(await tv.textContent('#live-lyrics'), '');
  await Promise.all(phones.map(p => p.waitForSelector('#screen-reveal')));
  await shot(tv,'full-reveal');
  await shot(host,'phone-reveal');
  await tv.evaluate(() => window.pos=3250);
  await tv.waitForSelector('.singing:text("Last")');
  await tv.evaluate(() => window.pos=100);
  await tv.waitForSelector('.singing:text("First")');
  await tv.evaluate(() => window.lost=true);
  await tv.waitForSelector('.singing',{state:'detached'});
  await tv.evaluate(() => window.lost=false);
  await tv.waitForSelector('.singing:text("First")');
  await phones[9].reload();
  await phones[9].waitForSelector('#screen-reveal');
  assert.equal(await phones[9].evaluate(() => document.documentElement.style.getPropertyValue('--hue')), '269');
  assert.equal(await tv.evaluate(() => state.players.find(p => p.name === 'Phoenix').hue), 269);
  assert.ok(await phones[9].locator('.nextbar i').evaluate(el => parseFloat(el.style.animationDelay) < 0));
  await phase('turn_intro');
  const elapsed = Date.now()-started;
  console.log('All ten saw reveal, seek and recovery passed, auto advance in',elapsed,'ms');
  assert.ok(elapsed>=7900 && elapsed<9500);
  await phase('playing');
  await tv.click('#game-menu-btn');
  await tv.click('#lyrics-switch');
  await tv.click('#game-menu-btn');
  await (await placer()).click('#place-btn');
  await tv.waitForSelector('.result');
  assert.equal(await tv.textContent('.verse'), '');
  await host.click('#next-btn');
  await phase('turn_intro');
  await Promise.all(phones.map(p=>p.waitForSelector('#screen-reveal',{state:'hidden'})));
  await phase('playing');
  const current = await placer();
  const [first, second, third] = phones.filter(p => p !== current);
  async function startSteal(phone) {
    await phone.click('#steal-btn', {timeout: 18000});
    await phone.waitForSelector('#quiz-choices button');
    await tv.waitForSelector('#answer-value:text("4")');
    assert.equal(await phone.textContent('#quiz-clock'), '4');
    assert.equal(await tv.evaluate(() => state.stealClaim.question), 'title');
  }
  await startSteal(first);
  const timer = Date.now();
  await phase('steal_verdict');
  assert.ok(Date.now()-timer > 3400 && Date.now()-timer < 4700);
  assert.equal(await tv.evaluate(() => state.stealOutcome.success), false);

  await phase('playing');
  await startSteal(second);
  await second.waitForSelector('#quiz-clock:text("1")');
  await second.locator('#quiz-choices button').first().click();
  await second.waitForSelector('#quiz-step:text("2 of 2")');
  const artistStart = Date.now();
  assert.equal(await second.textContent('#quiz-clock'), '4');
  await tv.waitForSelector('#answer-value:text("4")');
  assert.equal(await tv.evaluate(() => state.stealClaim.question), 'artist');
  await tv.waitForSelector('#steal-step:text("Name the artist")');
  const stepBox = await tv.locator('#steal-step').boundingBox();
  assert.ok(stepBox.y + stepBox.height <= tv.viewportSize().height);
  await shot(tv, 'artist-tv');
  await shot(second, 'artist-phone');
  await phase('steal_verdict');
  assert.ok(Date.now()-artistStart > 3400 && Date.now()-artistStart < 4700);
  assert.equal(await tv.evaluate(() => state.stealOutcome.success), false);

  await phase('playing');
  await startSteal(third);
  const uri = await tv.evaluate(() => expectedTrackUri);
  const card = require('../games/hitster/songs.json').find(s => s.id === uri);
  await third.getByRole('button', {name:card.title, exact:true}).click();
  await third.waitForSelector('#quiz-step:text("2 of 2")');
  const artists = await third.locator('#quiz-choices button').allTextContents();
  const artist = artists.find(a => card.artist === a) || artists.find(a => card.artist.startsWith(a + ' '));
  assert.ok(artist);
  await third.getByRole('button', {name:artist, exact:true}).click();
  await phase('steal_placing');
  assert.equal(await placer(), third);
  assert.ok(await tv.evaluate(() => state.stealOpensInMs > 7900 && state.stealOpensInMs <= 8000));
  assert.equal(await tv.textContent('#steal-clock-value'), '8');
  assert.match(await current.textContent('#steal-btn'), /Steal in 8/);
  const blocked = await current.evaluate(() => socket.emitWithAck('attempt_steal', {}));
  assert.match(blocked.error, /until stealing opens/);
  await startSteal(current);
  await current.getByRole('button', {name:card.title, exact:true}).click();
  await current.waitForSelector('#quiz-step:text("2 of 2")');
  const answers = await current.locator('#quiz-choices button').allTextContents();
  const correct = answers.find(a => card.artist === a) || answers.find(a => card.artist.startsWith(a + ' '));
  await current.getByRole('button', {name:correct, exact:true}).click();
  await phase('steal_placing');
  assert.equal(await placer(), current);
  assert.equal(await third.isDisabled('#steal-btn'), true);
  assert.equal(plays, 4, 'steals keep the same track playing');
  console.log('Separate four-second timeouts and successful steal passed');
  rejectSong = true;
  await tv.evaluate(() => playTrack(expectedTrackUri));
  await tv.waitForFunction(() => state.playbackFailed);
  const retry = host.locator('[id^=retry-btn]:visible');
  await retry.click();
  await tv.waitForFunction(() => !state.playbackFailed);
  await tv.waitForFunction(() => state.playbackFailed);
  assert.equal(await tv.evaluate(() => window.disconnects), 1);
  rejectSong = false;
  await retry.click();
  await tv.waitForFunction(() => reportedPlaybackUri && !state.playbackFailed);
  assert.equal(await tv.evaluate(() => reportedPlaybackUri), uri);
  assert.equal(await placer(), current);
  rejectSong = true;
  await tv.evaluate(() => playTrack(expectedTrackUri));
  await tv.waitForFunction(() => state.playbackFailed);
  rejectSong = false;
  await host.locator('[id^=skip-btn]:visible').click();
  await phase('turn_intro');
  await tv.waitForFunction(() => state.stealClockStarted && reportedPlaybackUri);
  assert.notEqual(await tv.evaluate(() => reportedPlaybackUri), uri);
  assert.deepEqual(errors,[]);
  console.log('Host skip passed, all ten phones advanced');
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  try { await run(browser); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
