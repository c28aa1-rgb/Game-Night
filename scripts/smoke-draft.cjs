// Test the built Samsung frame and phone page against a local Game Night server.
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtempSync, rmSync } = require('node:fs');
const express = require('express');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const { server, app, io } = require('../lib/host');

async function check() {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  process.env.GAME_BACKEND_URL = origin;
  process.env.GAME_PAGES_URL = origin + '/Game-Night/';
  process.env.PAGES_REDIRECT = 'true';
  require('../games/draft/server');
  const path = mkdtempSync(require('node:os').tmpdir() + '/draft-test-');
  let browser;
  try {
    require('./build-pages').build(path);
    app.use('/Game-Night', express.static(path));
    app.get('/', (_, res) => res.send('<iframe width="1280" height="720" src="/Game-Night/samsung/draft/"></iframe>'));
    browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
    const screen = await browser.newPage({ viewport: { width: 1320, height: 760 }, reducedMotion: 'reduce' });
    const errors = [];
    screen.on('pageerror', error => errors.push(error.message));
    const tv = screen.frameLocator('iframe');
    screen.setDefaultTimeout(6000);
    await screen.route('https://**/*', route => route.abort());
    const pair = new Promise(resolve => screen.on('websocket', ws => ws.on('framereceived', ({ payload }) => {
      if (payload.startsWith('42/draft,["pair"')) resolve(JSON.parse(payload.slice('42/draft,'.length))[1].link);
    })));
    await screen.goto(origin);
    assert.ok(await tv.locator('#phoneBtn').evaluate(el => el === el.ownerDocument.activeElement));
    await screen.keyboard.press('Enter');
    await tv.locator('#phoneQR:not([hidden])').waitFor();
    const link = await pair;
    assert.ok(link.startsWith(origin + '/Game-Night/draft/phone.html#'));
    const phone = await browser.newPage({ viewport: { width: 375, height: 700 } });
    phone.setDefaultTimeout(6000);
    phone.on('pageerror', error => errors.push(error.message));
    await phone.goto(link);
    await phone.fill('#names', 'Erin, Taylor\nSam; Taylor\nJules');
    await phone.click('button');
    await phone.getByText('4 names added', { exact: false }).waitFor();
    await tv.getByText('4 names on the roster').waitFor();
    await screen.keyboard.press('Escape');
    await tv.locator('#phoneDialog').waitFor({ state: 'hidden' });
    assert.equal(await tv.locator('.row-name').count(), 4);
    await phone.fill('#names', 'No late additions');
    await phone.click('button');
    await phone.getByText('This link closed', { exact: false }).waitFor();
    await tv.locator('#startBtn').click();
    await tv.locator('#page-floor.is-active').waitFor();
    assert.deepEqual(errors, []);
    console.log('Samsung focus and Back, mobile entry and receipt, duplicates, expiry and draft start passed.');
  } finally {
    if (browser) await browser.close();
    rmSync(path, { recursive: true, force: true });
    io.close();
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
