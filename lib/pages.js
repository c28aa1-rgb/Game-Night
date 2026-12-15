const games = require('../games/registry');

const backend = new URL(process.env.GAME_BACKEND_URL || 'https://game-night-qnpb.onrender.com').origin;
const site = new URL(process.env.GAME_PAGES_URL || 'https://c28aa1-rgb.github.io/Game-Night/');
if (!site.pathname.endsWith('/')) site.pathname += '/';

const pages = new Set(['/', '/callback', '/hitster/resolve']);
for (const game of games) {
  pages.add(game.basePath);
  if (game.type === 'node') {
    pages.add(game.basePath + '/tv');
    pages.add(game.basePath + '/play');
  }
}

function destination(pathname, query = '') {
  const route = pathname.replace(/\/$/, '') || '/';
  if (!pages.has(route)) return null;
  const legacy = games.find(game => game.type === 'node' && game.basePath === route);
  const play = legacy && new URLSearchParams(query).get('room');
  const path = route === '/' ? '' : route.slice(1) + (play ? '/play/' : '/');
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
  app.get('/healthz', (req, res) => res.json({ ok: true }));
  app.use((req, res, next) => {
    // Include /j so the hub can check codes with HEAD before navigating.
    if (/^\/(?:api|karaoke-api|j|[a-z-]+\/api)\//.test(req.path)) {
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
}

module.exports = { backend, site, destination, installPages, joinDestination };
