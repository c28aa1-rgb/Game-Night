// Run after build:pages. Simulate successive Pages releases against the same
// installed widget. No Samsung credentials, network access or real TVs needed.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const { unzipSync } = require('fflate');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { site } = require('../lib/pages');
const kit = unzipSync(fs.readFileSync('_site/samsung/GameNightTV.zip'));
const installed = file => Buffer.from(kit['GameNightTV/' + file]);
const original = installed('library.html').toString();
const digest = html => createHash('sha256').update(html).digest('hex');

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.error(error); });
  const local = 'https://widget.example/';
  const root = site.href + 'samsung/';
  let latest = original, body, checks = 0, downloads = 0;
  await page.route('**/*', route => {
    const url = route.request().url();
    const headers = { 'access-control-allow-origin': '*' };
    if (url.startsWith(local)) {
      const file = url.slice(local.length);
      return route.fulfill({ body: installed(file), contentType: file.endsWith('.js') ? 'application/javascript' : 'text/html; charset=utf-8' });
    }
    if (url.startsWith(root + 'launcher.json')) {
      checks++;
      if (!latest) return route.abort();
      return route.fulfill({ headers, json: { version: digest(latest), format: 1 } });
    }
    if (url.startsWith(root + 'library-')) {
      downloads++;
      return route.fulfill({ headers, body: body || latest, contentType: 'text/html' });
    }
    if (url === root + 'bonus/tv/') {
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><script src="../../remote.js"></script><button>Test game</button>' });
    }
    if (url === root + 'remote.js') return route.fulfill({ path: '_site/samsung/remote.js' });
    return route.abort();
  });
  const ui = page.frameLocator('iframe[title="Game Night library"]:visible');
  const focus = name => ui.locator('button:focus img[alt="' + name + '"]').waitFor();
  const key = k => page.keyboard.press(k);
  const refresh = () => page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.goto(local + 'index.html');
  await focus('Hitster');
  assert.equal(await ui.locator('.keys svg').count(), 2);
  await key('ArrowRight');
  await focus('Codenames');
  assert.equal(checks, 1);
  assert.equal(downloads, 0);

  // Add a game without changing any installed files.
  const catalog = JSON.parse(original.match(/const catalog = (.*);<\/script>/)[1]);
  catalog.games.push({ ...catalog.games[1], name: 'Bonus', id: 'bonus', path: 'bonus/tv/' });
  latest = original.replace(/const catalog = (.*);<\/script>/, () => 'const catalog = ' + JSON.stringify(catalog) + ';</script>');
  await refresh();
  await ui.locator('img[alt="Bonus"]').waitFor({ state: 'attached' });
  const bonus = catalog.games.length - 1;
  await ui.locator('#page').getByText('1 / ' + Math.ceil(catalog.games.length / 12)).waitFor();
  await focus('Codenames');
  // Codenames is in column two. Start at the first column before paging down.
  await key('ArrowLeft');
  for (let i = 0; i < bonus % 4; i++) await key('ArrowRight');
  for (let i = 0; i < Math.floor(bonus / 4); i++) await key('ArrowDown');
  await focus('Bonus');
  await key('Enter');
  await page.locator('#game:visible').waitFor();

  // Check that no update replaces the active game, including on resume.
  latest = latest.replace('"name":"Bonus"', '"name":"Updated"');
  await refresh();
  await page.waitForFunction(() => document.querySelectorAll('iframe[srcdoc]').length === 2);
  await page.waitForTimeout(350);
  assert.equal(await page.locator('#game:visible').count(), 1);
  await key('Escape');
  await ui.locator('#choices').waitFor();
  await key('ArrowRight');
  await key('Enter');
  await focus('Updated');
  await page.waitForTimeout(200);

  // A bad payload and a network outage must both leave the cached UI intact.
  latest = original + ' ';
  body = 'incomplete';
  await refresh();
  await page.waitForTimeout(350);
  assert.equal(downloads, 3);
  assert.equal(await page.locator('iframe').count(), 1);
  latest = null;
  await page.reload();
  await focus('Updated');
  assert.deepEqual(errors, []);
  console.log('Passed unchanged launch, new game, focus, paging, deferred update, invalid download and offline restart.');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
