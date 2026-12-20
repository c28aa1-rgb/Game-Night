// Run against a local Game Night server with the browser's autoplay gate on.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const { io } = require('socket.io-client');
const origin = 'http://127.0.0.1:' + (process.env.PORT || 3000);

async function check() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    args: ['--no-sandbox', '--autoplay-policy=document-user-activation-required'],
  });
  const players = [];
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    await page.route('https://**/*', route => route.abort());
    // Monitor actual samples reaching the speakers, excluding lobby music.
    await page.route('**/hub/lobby-music.js', route => route.fulfill({
      contentType: 'application/javascript',
      body: 'window.LobbyMusic = { start(){}, stop(){}, unlock(){}, setEnabled(){} };',
    }));
    await page.addInitScript(() => {
      window.peak = 0;
      window.loops = new Set();
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.loop) {
          window.loops.add(this);
          this.addEventListener('ended', () => window.loops.delete(this));
        }
        return start.apply(this, args);
      };
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (destination, ...args) {
        if (destination === this.context.destination) {
          const tap = this.context.createAnalyser();
          const data = new Float32Array(tap.fftSize);
          connect.call(this, tap);
          setInterval(() => {
            tap.getFloatTimeDomainData(data);
            for (const sample of data) window.peak = Math.max(window.peak, Math.abs(sample));
          }, 20);
        }
        return connect.call(this, destination, ...args);
      };
    });
    const clear = () => page.evaluate(() => { window.peak = 0; });
    const audible = () => page.waitForFunction(() => window.peak > .005);
    for (const game of ['herd-mentality', 'wavelength', 'chameleon', 'hues-cues', 'karaoke']) {
      const karaoke = game === 'karaoke';
      await page.goto(origin + '/' + game + (karaoke ? '/' : '/tv'));
      let session;
      if (karaoke) {
        const created = page.waitForResponse('**/karaoke-api/rooms');
        await page.getByText('Start a party').click();
        session = await (await created).json();
      }
      const button = page.locator('[data-screen-sound], #sound, .show-sounds');
      await button.waitFor();
      if (await button.getAttribute('aria-pressed') === 'true') await button.click();
      await clear();
      await button.click();
      await audible();
      assert.equal(await button.getAttribute('aria-pressed'), 'true');
      await page.waitForTimeout(750);
      await clear();
      if (game === 'herd-mentality') {
        const code = new URL(page.url()).searchParams.get('room');
        for (let i = 0; i < 4; i++) {
          const phone = io(origin + '/' + game, { transports: ['websocket'], forceNew: true });
          players.push(phone);
          const seat = await phone.timeout(3000).emitWithAck('join_game', { code, name: 'Guest ' + i });
          assert.ifError(seat.error);
        }
        await audible();
        await page.waitForTimeout(650);
        await clear();
        await players[0].timeout(3000).emitWithAck('start_game', {});
        await audible();
        await page.locator('.tv--answering').waitFor();
        await page.waitForFunction(() => window.loops.size === 1);
        await page.waitForTimeout(800);
        await clear();
        await audible();
        await button.click();
        await page.waitForFunction(() => window.loops.size === 0);
        await clear();
        await page.waitForTimeout(350);
        assert.ok(await page.evaluate(() => window.peak < .001));
        await button.click();
        await page.waitForFunction(() => window.loops.size === 1);
        await clear();
        for (const phone of players) await phone.timeout(3000).emitWithAck('submit_answer', { answer: 'Apple' });
        await page.locator('.tv--reveal').waitFor();
        await page.waitForFunction(() => window.loops.size === 0);
        await audible();
      }
      if (karaoke) {
        const result = await page.request.post(origin + '/karaoke-api/rooms/' + session.code + '/actions', {
          data: { action: 'add', hostToken: session.hostToken, singer: 'Sam', song: { title: 'Test', artist: 'Band' } },
        });
        assert.ok(result.ok());
        await audible();
      }
      await button.click();
      assert.equal(await button.getAttribute('aria-pressed'), 'false');
      console.log(game, 'passed');
    }
  } finally {
    for (const player of players) player.disconnect();
    await browser.close();
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
