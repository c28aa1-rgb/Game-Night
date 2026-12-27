const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const express = require('express');
const games = require('../games/registry');

process.env.RENDER_EXTERNAL_HOSTNAME = 'backend.example';
process.env.GAME_BACKEND_URL = 'https://backend.example';
process.env.GAME_PAGES_URL = 'https://owner.github.io/Game-Night/';
delete process.env.PAGES_REDIRECT;
const { installPages, destination, joinDestination, site, backend } = require('../lib/pages');
const { build, rewrite } = require('./build-pages');
const joins = require('../lib/join');

test('all game routes, metadata and local assets are present under the Pages prefix', t => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'pages-'));
  t.after(() => fs.rmSync(output, { recursive: true, force: true }));
  build(output);
  const files = fs.readdirSync(output, { recursive: true });
  const read = file => fs.readFileSync(path.join(output, file), 'utf8');
  const hub = read('index.html');
  const { revision } = JSON.parse(read('version.json'));
  assert.equal(revision, require('../lib/release').revision);
  assert.ok(hub.includes('data-revision="' + (revision || '') + '"'));
  assert.ok(hub.includes('Site <code>' + (revision?.slice(0, 7) || 'Unknown') + '</code>'));
  assert.ok(hub.includes(site.pathname + 'hub/release.js?v='));
  const cards = Array.from(hub.matchAll(/<a class="card" href="([^"]+)"/g), match => match[1]);
  // Draft Night is a tool, opened from the team games, not a card. Karaoke stays last.
  assert.equal(cards.at(-1), '/Game-Night/karaoke/');
  assert.ok(!cards.includes('/Game-Night/draft/'));
  assert.ok(read('codenames/index.html').includes('href="/Game-Night/draft/"'));
  assert.ok(files.includes('herd-mentality/pasture.mp3'));
  for (const prefix of ['', 'samsung/']) {
    assert.ok(read(prefix + 'herd-mentality/sfx.js').includes('/Game-Night/herd-mentality/pasture.mp3'));
  }
  assert.ok(read('draft/phone.html').includes('/Game-Night/socket.io/socket.io.js'));
  assert.ok(read('samsung/draft/index.html').includes('id="phoneBtn"'));
  assert.ok(read('samsung/draft/app.js').includes("io('/draft'"));
  assert.equal(files.includes('samsung/draft/phone.html'), false);
  for (const prompt of Object.values(require('../games/quiplash/prompts.json')).flat()) {
    const id = require('node:crypto').createHash('sha256').update(prompt).digest('hex').slice(0, 12);
    assert.ok(files.includes('hub/party/audio/cards/' + id + '.mp3'), 'Missing reading for ' + prompt);
  }
  const { hostLines } = require('../games/party/src/cues.mjs');
  for (const clip of ['late-set', ...Object.values(hostLines).flat()]) {
    assert.ok(files.includes('hub/party/audio/' + clip + '.mp3'), 'Missing audio for ' + clip);
  }
  const notice = 'src="/Game-Night/hub/link-notice.js"';
  assert.ok(hub.includes(notice));
  const home = read('hub/home.js');
  assert.ok(home.includes(backend + '/api/join/'));
  assert.ok(home.includes(site.pathname + 'karaoke/?join='));
  assert.ok(!home.includes(backend + '/j/'));
  assert.ok(hub.includes('pattern="[A-Za-z0-9]{2,8}"'));
  assert.ok(!read('callback/index.html').includes(notice));
  assert.ok(hub.includes('href="' + site.href + '"'));
  // Resolve relative icons on static pages as well as site-prefixed game icons.
  function favicon(file) {
    const href = read(file).match(/<link rel="icon"[^>]*href="([^"]+)"/)?.[1];
    assert.ok(href, 'Missing favicon link in ' + file);
    const url = new URL(href, new URL(file, site));
    assert.ok(url.href.startsWith(site.href), 'Invalid favicon path in ' + file);
    return read(url.pathname.slice(site.pathname.length));
  }
  const icons = new Set([favicon('index.html')]);
  for (const game of games) {
    const icon = favicon(game.id + '/index.html');
    assert.match(icon, /<svg\b/, game.id);
    assert.ok(!icons.has(icon), 'Duplicate favicon for ' + game.id);
    icons.add(icon);
    const tv = game.id + (game.type === 'node' ? '/tv/index.html' : '/index.html');
    assert.equal(favicon('samsung/' + tv), icon, tv);
    if (game.id === 'draft') assert.equal(favicon('draft/phone.html'), icon);
    if (!game.tool) assert.ok(hub.includes('href="/Game-Night/' + game.id + '/"'));
    assert.ok(files.includes(game.id + '/index.html'));
    assert.ok(read(game.id + '/index.html').includes(notice));
    if (game.type === 'node') {
      for (const page of ['play', 'tv']) {
        const pageFile = game.id + '/' + page + '/index.html';
        assert.equal(favicon(pageFile), icon, pageFile);
        assert.ok(!read(pageFile).includes(notice));
        assert.ok(read(pageFile).includes('/Game-Night/socket.io/socket.io.js'), pageFile);
      }
    }
  }
  assert.ok(!files.some(file => /(^|[/\\])(?:\.env|node_modules|server\.js|package\.json|songs\.json)$/.test(file)));
  for (const file of files.filter(name => /\.(html|css)$/.test(name))) {
    const content = read(file);
    for (const [, ref] of content.matchAll(/(?:href=|src=|url\()\s*["']?(\/[^/"'?#)\s][^"'?#)\s]*)/g)) {
      assert.ok(ref.startsWith(site.pathname), file + ' references ' + ref);
      const relative = ref.slice(site.pathname.length);
      assert.ok(fs.existsSync(path.join(output, relative)), 'Missing ' + ref + ' in ' + file);
    }
  }
  assert.ok(read('socket.io/socket.io.js').includes(backend));
  assert.ok(read('chameleon/assets/tv.js').includes(backend + '/chameleon/api/join-info'));
  assert.ok(read('callback/index.html').includes('data-backend="' + backend + '"'));
  assert.ok(read('hub/game-menu.js').includes("location.assign('/Game-Night/')"));
});

test('API calls go to Render and Spotify paths and Socket.IO namespaces stay intact', () => {
  assert.equal(rewrite("io('/mafia'); fetch('/mafia/api/lobby');", 'tv.js'),
    "io('/mafia'); fetch('https://backend.example/mafia/api/lobby');");
  assert.equal(rewrite("spotifyFetch('/me/player')", 'tv.js'), "spotifyFetch('/me/player')");
  assert.equal(destination('/hitster/?invalid'), null);
  assert.equal(destination('//untrusted.example'), null);
  assert.equal(joinDestination('/codenames/', 'H7CI'), site.href + 'codenames/?room=H7CI');
});

test('production invites open the Pages controller with the original room code', t => {
  const req = { get: () => 'backend.example', protocol: 'https' };
  const samples = { 'herd-mentality': 'PASTURE', chameleon: 'INK', codenames: 'H7CI' };
  for (const game of games.filter(g => g.type === 'node' || g.id === 'codenames')) {
    const code = samples[game.id] || 'NOTE';
    const route = game.basePath + (game.id === 'codenames' ? '/' : '/play');
    assert.ok(joins.claim(code, game.id, route));
    t.after(() => joins.release(code));
    const link = joins.joinUrl(req, code.toLowerCase());
    const path = game.id === 'codenames' ? 'codenames/' : game.id + '/play/';
    assert.equal(link, site.href + path + '?room=' + code);
    assert.equal(link, joinDestination(route, code));
    joins.release(code);
  }
  assert.equal(joins.joinUrl(req, 'gone'), site.href + '?room=GONE');
});

test('Render redirects only page routes and retains room and Spotify parameters', async t => {
  const app = express();
  installPages(app);
  app.use((req, res) => res.sendStatus(200));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const get = (route, options) => fetch('http://127.0.0.1:' + server.address().port + route,
    { redirect: 'manual', ...options });
  for (const [from, to] of [
    ['/', '?gn_from=render'],
    ['/?x=a%2Bb', '?x=a%2Bb&gn_from=render'],
    ['/mafia', 'mafia/?gn_from=render'],
    ['/codenames/', 'codenames/?gn_from=render'],
    ['/?room=LEAF', '?room=LEAF'],
    ['/mafia/tv?room=MIST', 'mafia/tv/?room=MIST'],
    ['/chameleon/?room=LEAF', 'chameleon/play/?room=LEAF'],
    ['/karaoke/?join=MUSE', 'karaoke/?join=MUSE'],
    ['/callback?code=a%2Bb&state=x', 'callback/?code=a%2Bb&state=x'],
  ]) {
    const res = await get(from);
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), site.href + to);
  }
  for (const route of ['/healthz', '/api/config', '/j/LEAF', '/socket.io/', '/karaoke-api/rooms/TEST/events']) {
    assert.equal((await get(route)).status, 200);
  }
  const health = await get('/healthz', { headers: { Origin: site.origin } });
  assert.equal(health.headers.get('access-control-allow-origin'), site.origin);
  assert.equal(health.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await health.json(), { ok: true, revision: require('../lib/release').revision });
  const preflight = await get('/codenames/api/join-code', { method: 'OPTIONS', headers: { Origin: site.origin } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), site.origin);
  assert.match(preflight.headers.get('access-control-allow-methods'), /DELETE/);
  const other = await get('/api/sets', { headers: { Origin: 'https://other.example' } });
  assert.equal(other.headers.get('access-control-allow-origin'), null);
});

test('Samsung kit opens all TV editions and keeps phone links on the standard site', t => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'tizen-'));
  t.after(() => fs.rmSync(output, { recursive: true, force: true }));
  build(output);
  const read = file => fs.readFileSync(path.join(output, file), 'utf8');
  const files = require('fflate').unzipSync(fs.readFileSync(path.join(output, 'samsung/GameNightTV.zip')));
  const app = file => Buffer.from(files['GameNightTV/' + file]).toString();
  const settings = JSON.parse(app('settings.js').slice('const settings = '.length, -2));
  const { version, format } = JSON.parse(read('samsung/launcher.json'));
  assert.equal(format, 1);
  assert.equal(settings.root, site.href + 'samsung/');
  assert.equal(settings.backend, backend);
  assert.equal(settings.bundled, version);
  const html = read('samsung/library-' + version + '.html');
  assert.equal(app('library.html'), html);
  assert.equal(require('node:crypto').createHash('sha256').update(html).digest('hex'), version);
  const catalog = JSON.parse(html.match(/const catalog = (.*);<\/script>/)[1]);
  assert.equal(catalog.games.length, games.length);
  assert.deepEqual(catalog.games.slice(-2).map(game => game.id), ['draft', 'karaoke']);
  assert.ok(files['Install.cmd'] && files['Setup.txt']);
  assert.match(app('config.xml'), /required_version="6.5"/);
  assert.ok(!Object.keys(files).some(name => /\.p12|\.pem|\.env|node_modules|signature/i.test(name)));
  for (const item of catalog.games) {
    const game = games.find(g => g.id === item.id);
    const relative = game.id + (game.type === 'node' ? '/tv/' : '/');
    assert.equal(item.path, relative);
    assert.ok(item.art.startsWith('data:image/webp;base64,'));
    const page = read('samsung/' + relative + 'index.html');
    assert.ok(page.includes(site.pathname + 'samsung/remote.js'));
    assert.ok(page.includes('data-base="' + site.pathname + '"'));
    assert.ok(!read(relative + 'index.html').includes('samsung/remote.js'));
  }
  assert.ok(read('hub/release.js').includes("roomServer + '/healthz'"));
  assert.ok(read('callback/index.html').includes(site.pathname + 'spotify-auth.js'));
  for (const prefix of ['', 'samsung/']) {
    const auth = read(prefix + 'spotify-auth.js');
    assert.ok(auth.includes(backend + '/api/spotify/pair'));
    assert.ok(auth.includes(backend + '/api/spotify/complete'));
  }
  for (const prefix of ['', 'samsung/']) {
    // A relative QR suffix used to gain a second backend origin during the Pages rewrite.
    assert.ok(!read(prefix + 'hub/party/game.js').includes(backend + '/api/qr/'));
  }
});
