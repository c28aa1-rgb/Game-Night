const games = require('../games/registry');
const { revision } = require('./release');

const backend = new URL(process.env.GAME_BACKEND_URL || 'https://game-night-qnpb.onrender.com').origin;
const site = new URL(process.env.GAME_PAGES_URL || 'https://c28aa1-rgb.github.io/Game-Night/');
if (!site.pathname.endsWith('/')) site.pathname += '/';

const landingPages = new Set(['/', ...games.map(game => game.basePath)]);
const pages = new Set([...landingPages, '/callback', '/hitster/resolve']);
for (const game of games) {
  if (game.type === 'node') {
    pages.add(game.basePath + '/tv');
    pages.add(game.basePath + '/play');
  }
}

function destination(pathname, query = '') {
  const route = pathname.replace(/\/$/, '') || '/';
  if (!pages.has(route)) return null;
  const legacy = games.find(game => game.type === 'node' && game.basePath === route);
  const params = new URLSearchParams(query);
  const play = legacy && params.get('room');
  const path = route === '/' ? '' : route.slice(1) + (play ? '/play/' : '/');
  // A server redirect doesn't reliably supply a referrer. Mark old bookmarks
  // explicitly, leaving room invitations and sign-in flows alone.
  if (landingPages.has(route) && !params.has('room') && !params.has('join') && !params.has('gn_from')) {
    query += (query ? '&' : '?') + 'gn_from=render';
  }
  return site.href + path + query;
}

function joinDestination(path, code) {
  const query = '?room=' + encodeURIComponent(code);
  return (enabled && destination(path, query)) || path + query;
}

// Keep local development and forks standalone. An explicit switch is useful
// for staging, and lets the Render service revert to serving its own UI.
const enabled = process.env.PAGES_REDIRECT === 'true' ||
  (process.env.PAGES_REDIRECT !== 'false' && process.env.RENDER_EXTERNAL_HOSTNAME === new URL(backend).hostname);

function installPages(app) {
  app.use((req, res, next) => {
    // Older hub builds still check /j with HEAD.
    if (req.path === '/healthz' || /^\/(?:api|karaoke-api|j|[a-z-]+\/api)\//.test(req.path)) {
      res.vary('Origin');
      if (req.get('Origin') === site.origin) {
        res.set('Access-Control-Allow-Origin', site.origin);
        if (req.method === 'OPTIONS') {
          res.set('Access-Control-Allow-Methods', 'GET, HEAD, POST, DELETE, OPTIONS');
          res.set('Access-Control-Allow-Headers', 'Content-Type');
          return res.sendStatus(204);
        }
      }
      return next();
    }
    if (enabled && ['GET', 'HEAD'].includes(req.method)) {
      const url = destination(req.path, req.originalUrl.slice(req.path.length));
      if (url) return res.set('Cache-Control', 'no-store').redirect(302, url);
    }
    next();
  });
  app.get('/healthz', (req, res) => {
    res.set('Cache-Control', 'no-store').json({ ok: true, revision });
  });
}

module.exports = { backend, site, enabled, landingPages, destination, installPages, joinDestination };
