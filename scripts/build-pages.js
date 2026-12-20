// Build only files that the arcade serves to browsers. Source trees, room
// state, playlists and server configuration never enter the published tree.
const fs = require('node:fs');
const path = require('node:path');
const games = require('../games/registry');
const tizen = require('./build-tizen');
const { renderHub } = require('../lib/hub');
const { backend, site, landingPages } = require('../lib/pages');

const root = path.resolve(__dirname, '..');
const base = site.pathname;
const hitster = path.join(root, 'games/hitster/public');
const assets = new Set(fs.readdirSync(hitster));
const clients = new Set(['hub', 'socket.io', ...games.map(game => game.id)]);

// Translate only known, site-root URLs. Keep external URLs, Spotify endpoint
// fragments (/me/...), relative module imports and Socket.IO namespaces intact.
function publicPath(value, prefix = base) {
  if (/^\/(?:api\/|[a-z-]+\/api\/|karaoke-api\b|j\/)/.test(value)) return backend + value;
  // TV-specific code and styles use a separate directory. Share ordinary
  // media, the socket client and phone links with the original website.
  const [, first, second] = value.split('/');
  const tvAsset = /\.(js|css)$/.test(value) && first !== 'socket.io';
  const target = tvAsset || second === 'tv' ? prefix : base;
  if (second !== undefined && clients.has(first)) {
    const directory = /^(tv|play|resolve)$/.test(second);
    return target + value.slice(1) + (directory ? '/' : '');
  }
  if (assets.has(first)) return target + value.slice(1);
  return value;
}

function rewrite(text, file, prefix = base) {
  // The root is a common string in dependencies, so only replace it in links.
  text = text.replace(/(href\s*[=:]\s*(?:\w+\?[^:]+:)?|location\.(?:assign|replace)\()(["'`])\/(\2)/g,
    (_, before, quote) => before + quote + prefix + quote);
  // Registry cards and the Wavelength wordmark point to the game itself.
  for (const game of games) {
    text = text.replaceAll('href="' + game.basePath + '"', 'href="' + base + game.id + '/"')
      .replaceAll('href:"' + game.basePath + '"', 'href:"' + base + game.id + '/"');
  }
  text = text.replace(/(["'`]|url\()(\/[a-zA-Z0-9._-]+(?:\/[\w.-]*)*)/g,
    (_, before, value) => before + publicPath(value, prefix));
  if (file.endsWith('.html')) {
    text = text.replace('<html ', '<html data-base="' + base + '" data-backend="' + backend + '" ');
  }
  return text;
}

function build(output) {
  const entries = new Set([...landingPages].map(route => route === '/' ? 'index.html' : route.slice(1) + '/index.html'));
  function write(relative, body) {
    if (entries.has(relative)) {
      body = body.replace('</head>', '<script defer src="' + base + 'hub/link-notice.js"></script>\n</head>');
    }
    const file = path.join(output, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
  }
  function copy(directory, prefix, game) {
    const karaoke = game?.id === 'karaoke';
    const entry = karaoke && fs.readFileSync(path.join(directory, 'index.html'), 'utf8');
    for (const relative of fs.readdirSync(directory, { recursive: true })) {
      const source = path.join(directory, relative);
      if (!fs.lstatSync(source).isFile() || !/\.(html|js|css|json|svg|png|webp|jpe?g|gif|woff2?|ttf|mp3|wav|mp4|ico|txt)$/i.test(relative)) continue;
      if (karaoke && relative.startsWith('assets/index-') && !entry.includes(relative)) continue;
      let target = prefix + relative;
      if (game?.type === 'node' && relative.endsWith('.html')) {
        const page = path.basename(relative, '.html');
        const route = { start: '', controller: 'play/', callback: 'callback/' }[page] ?? page + '/';
        target = (page === 'callback' ? '' : game.id + '/') + route + 'index.html';
      }
      const body = fs.readFileSync(source);
      tizen.screenFile(write, target, body, rewrite);
      write(target, /\.(html|js|css)$/.test(relative) ? rewrite(body.toString(), relative) : body);
    }
  }
  copy(path.join(root, 'hub/public'), 'hub/');
  for (const game of games) {
    const folder = game.type === 'node' ? 'public' : 'static';
    copy(path.join(root, 'games', game.id, folder), game.id === 'hitster' ? '' : game.id + '/', game);
  }
  write('index.html', rewrite(renderHub(site.href.slice(0, -1)), 'index.html'));
  write('404.html', fs.readFileSync(path.join(output, 'hub/404.html')));
  write('.nojekyll', '');
  // Match Socket.IO's two call styles, io(options) and io(namespace, options).
  const client = fs.readFileSync(path.join(root, 'node_modules/socket.io/client-dist/socket.io.min.js'), 'utf8');
  write('socket.io/socket.io.js', client + `
(function (io) {
  const origin = ${JSON.stringify(backend)};
  window.io = function (namespace, options) {
    return typeof namespace === 'string' ? io(origin + namespace, options) : io(origin, namespace);
  };
})(window.io);
`);
  tizen.publish(write);
  require('node:child_process').execFileSync(process.execPath, [
    path.join(__dirname, 'build-apple-tv.js'), '--pages', output,
  ]);
}

if (require.main === module) {
  const output = path.join(root, '_site');
  fs.rmSync(output, { recursive: true, force: true });
  build(output);
  console.log('Built ' + site.href + ' in _site with backend ' + backend);
}
module.exports = { build, publicPath, rewrite };
