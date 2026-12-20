// Exercise the published web and Samsung paths with only the announcer enabled.
// Require an actual user gesture, then measure decoded audio at the speakers.
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const { io: connect } = require('socket.io-client');
const { app, server, io } = require('../lib/host');

async function check(browser, origin, prefix) {
  const screen = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const clients = [];
  const errors = [];
  const requests = [];
  screen.on('pageerror', error => errors.push(error.message));
  screen.on('response', response => {
    if (response.url().includes('/party/audio/')) {
      if (!response.ok()) errors.push(response.url());
      requests.push(new URL(response.url()).pathname);
    }
  });
  screen.setDefaultTimeout(9000);
  await screen.addInitScript(() => {
    localStorage.setItem('quiplash.sound', JSON.stringify({ music: false, effects: false, voice: true }));
    window.peak = 0;
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (destination, ...args) {
      if (destination === this.context.destination) {
        const tap = this.context.createAnalyser();
        const samples = new Float32Array(tap.fftSize);
        connect.call(this, tap);
        setInterval(() => {
          tap.getFloatTimeDomainData(samples);
          for (const sample of samples) window.peak = Math.max(window.peak, Math.abs(sample));
        }, 20);
      }
      return connect.call(this, destination, ...args);
    };
  });
  try {
    await screen.goto(origin + '/Game-Night/' + prefix + 'quiplash/tv/');
    const code = await screen.locator('header .room').textContent();
    await screen.locator('.host-cue').click();
    const audible = async label => {
      await screen.waitForTimeout(450);
      await screen.evaluate(() => { window.peak = 0; });
      await screen.waitForFunction(() => window.peak > .03);
      console.log(prefix || 'web', label, await screen.evaluate(() => window.peak));
    };
    await audible('sound check');
    for (const name of ['Ellie', 'Arlo', 'Quinn']) {
      const client = connect(origin + '/quiplash', { auth: { device: crypto.randomUUID() }, forceNew: true });
      clients.push(client);
      client.on('state', state => { client.state = state; });
      await client.timeout(3000).emitWithAck('join_game', { code, name });
    }
    const host = clients[0];
    await host.timeout(3000).emitWithAck('start', {});
    await screen.waitForSelector('main.intro');
    await audible('opening rules');
    const act = (player, action) => player.timeout(3000).emitWithAck('act',
      { match: player.state.match, turn: player.state.turn, ...action });
    await act(host, { action: 'advance' });
    await screen.waitForSelector('main.write');
    await audible('writing');
    for (const player of clients) await act(player, { lines: ['Test A', 'Test B'] });
    await screen.waitForSelector('main.vote');
    await audible('question');
    assert.ok(requests.includes('/Game-Night/hub/party/audio/' + host.state.reading + '.mp3'));
    await screen.locator('.host-cue').click();
    await audible('repeat');
    await act(clients.find(p => p.state.canVote), { pick: 0 });
    await screen.waitForSelector('main.reveal');
    await audible('question continues after a fast vote');
    assert.deepEqual(errors, []);
  } finally {
    // Reset the match so its scheduled round timers finish with the test.
    if (clients[0]?.connected) await clients[0].timeout(2000).emitWithAck("lobby", {}).catch(() => {});
    for (const client of clients) client.disconnect();
    await screen.close();
  }
}

async function run() {
  const dir = fs.mkdtempSync(require('node:os').tmpdir() + '/host-voice-');
  let browser;
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    process.env.GAME_BACKEND_URL = origin;
    process.env.GAME_PAGES_URL = origin + '/Game-Night/';
    require('../games/quiplash/server');
    require('./build-pages').build(dir);
    app.use('/Game-Night', require('express').static(dir));
    browser = await chromium.launch({ executablePath: process.env.CHROME_BIN,
      args: ['--no-sandbox', '--autoplay-policy=document-user-activation-required'] });
    for (const prefix of ['', 'samsung/']) await check(browser, origin, prefix);
  } finally {
    await browser?.close();
    io.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
