// Build a local Tizen launcher and a separate, remote-aware edition of the TV
// screens. Phones and regular browsers keep the canonical Pages routes.
const fs = require('node:fs');
const path = require('node:path');
const { zipSync, strToU8 } = require('fflate');
const { transformSync } = require('esbuild');
const games = require('../games/registry');
const { site, backend } = require('../lib/pages');
const src = path.resolve(__dirname, '../tizen');
const assets = path.resolve(__dirname, '../hub/public');
const tvRoot = new URL('samsung/', site);
const screen = game => game.id + (game.type === 'node' ? '/tv/' : '/');
const hints = {
  hitster: 'Scan to connect Spotify Premium. Playback depends on your TV.',
  karaoke: 'Video playback depends on your TV and the song.',
  draft: 'Scan the QR code to add names from your phone.',
};

// A single self-contained document makes an update atomic, including covers.
// Keep the launcher sandbox independent of the installed shell's local files.
function library() {
  const source = file => fs.readFileSync(path.join(src, 'library', file), 'utf8');
  const data = (file, mime) => 'data:' + mime + ';base64,' + fs.readFileSync(path.join(assets, file)).toString('base64');
  const catalog = { games: games.map(game => ({
    id: game.id, name: game.name, tagline: game.tagline,
    art: data(game.art.slice('/hub/'.length), 'image/webp'),
    players: game.players.split(' · ')[0], time: game.time.replace('-', '–'),
    draft: game.status === 'draft', hint: hints[game.id], path: screen(game),
  })) };
  const css = source('tv.css').replace(/url\(([\w-]+\.woff2)\)/g,
    (_, font) => 'url(' + data('fonts/' + font, 'font/woff2') + ')');
  const json = JSON.stringify(catalog).replaceAll('<', '\\u003c');
  const html = source('index.html')
    .replace('<link rel="stylesheet" href="tv.css">', () => '<style>' + css + '</style>')
    .replace('src="title.svg"', 'src="' + data('art/game-night-title.svg', 'image/svg+xml') + '"')
    .replace('<script src="catalog.js"></script>', () => '<script>const catalog = ' + json + ';</script>')
    .replace('<script src="tv.js"></script>', () => '<script>' + source('tv.js') + '</script>');
  const version = require('node:crypto').createHash('sha256').update(html).digest('hex');
  return { html, version };
}

function installer({ html, version } = library()) {
  const files = {};
  const add = (file, data) => { files[file] = [data, { mtime: new Date(2024, 0, 1) }]; };
  const app = (file, data) => add('GameNightTV/' + file, data);
  for (const file of ['index.html', 'config.xml', 'shell.js', 'icon.png']) {
    app(file, fs.readFileSync(path.join(src, 'widget', file)));
  }
  for (const font of ['dm-sans', 'bowlby']) {
    const notice = font + '-OFL.txt';
    app(notice, fs.readFileSync(path.join(assets, 'fonts', notice)));
  }
  const settings = { root: tvRoot.href, backend, bundled: version };
  app('settings.js', strToU8('const settings = ' + JSON.stringify(settings) + ';\n'));
  app('library.html', strToU8(html));
  for (const file of ['Install.cmd', 'Setup.txt']) {
    add(file, strToU8(fs.readFileSync(path.join(src, file), 'utf8').replace(/\r?\n/g, '\r\n')));
  }
  return zipSync(files);
}

const entries = new Set(games.map(game => screen(game) + 'index.html'));

function screenFile(write, relative, source, rewrite) {
  const name = 'samsung/' + relative;
  if (relative.endsWith('.html') && !entries.has(relative)) return;
  if (!/\.(html|css|js)$/.test(relative)) {
    // Static bundles use relative URLs for images, fonts and sounds.
    if (/^(codenames|draft|karaoke)\//.test(relative)) write(name, source);
    return;
  }
  let body = rewrite(source.toString(), relative, tvRoot.pathname);
  if (relative.endsWith('.html')) {
    body = body.replace('<head>', '<head><script src="' + tvRoot.pathname + 'remote.js"></script>');
  }
  // Karaoke builds phone invitations from its current path, which on the
  // TV has an extra prefix. Send phones to the standard player experience.
  if (relative.startsWith('karaoke/assets/index-') && relative.endsWith('.js')) {
    body = body.replaceAll('location.pathname', JSON.stringify(site.pathname + 'karaoke/'));
  }
  // The 2022 TV engine is Chromium 85. Fullscreen TV has no browser chrome.
  body = body.replace(/(\d)[ds]v([hw])\b/g, '$1v$2');
  if (relative.endsWith('.css')) {
    body = body.replace(/\binset:\s*([^;}]+)/g, (_, values) => {
      const [top, right = top, bottom = top, left = right] = values.trim().split(/\s+/);
      return 'top:' + top + ';right:' + right + ';bottom:' + bottom + ';left:' + left;
    });
  }
  if (relative.endsWith('.js') && /\?\?=|&&=|\|\|=/.test(body)) {
    body = transformSync(body, { target: 'chrome85', minify: true }).code;
  }
  write(name, body);
}

function publish(write) {
  write('samsung/remote.js', fs.readFileSync(path.join(src, 'remote.js')));
  write('samsung/index.html', '<!doctype html><title>Game Night</title><script>parent.postMessage("gn:home","*")</script>');
  const release = library();
  write('samsung/launcher.json', JSON.stringify({ format: 1, version: release.version }));
  write('samsung/library-' + release.version + '.html', release.html);
  write('samsung/GameNightTV.zip', installer(release));
  write('samsung/Setup.txt', fs.readFileSync(path.join(src, 'Setup.txt')));
}

if (require.main === module) {
  const out = path.resolve(__dirname, '../_tizen');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'GameNightTV.zip'), installer());
  console.log('Built _tizen/GameNightTV.zip for ' + tvRoot.href);
}
module.exports = { screenFile, publish };
