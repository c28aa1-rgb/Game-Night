const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const prompts = Object.values(require('../games/quiplash/prompts.json')).flat();
const recordings = Object.fromEntries(prompts.map(prompt =>
  [prompt, 'cards/' + require('node:crypto').createHash('sha256').update(prompt).digest('hex').slice(0, 12)]));
require('esbuild').buildSync({
  define: { QUIP_RECORDINGS: JSON.stringify(recordings) },
  entryPoints: [path.join(root, 'games/party/src/main.jsx')],
  outfile: path.join(root, 'hub/public/party/game.js'),
  bundle: true, minify: true, target: 'es2020', jsx: 'automatic',
});
for (const id of ['quiplash', 'secret-hitler', 'dixit', 'liars-dice', 'farkle', 'exploding-kittens']) {
  const game = require('../games/registry').find(game => game.id === id);
  for (const page of ['start', 'tv', 'play']) {
    const title = game.name + ({ start: '', tv: ' · TV', play: ' · Phone' })[page];
    fs.writeFileSync(path.join(root, 'games', id, 'public', page + '.html'), `<!doctype html>
<html lang="en" data-game="${id}" data-page="${page}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="theme-color" content="#100f19">
  <title>${title}</title>
  <link rel="icon" href="/${id}/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/hub/party/game.css">
  ${page === 'start' ? '<script defer src="/hub/tv-guide/launcher.js"></script>' : `<script src="/socket.io/socket.io.js"></script>
  <script src="/hub/${page === 'tv' ? 'game-menu' : 'room-controls'}.js"></script>`}
</head>
<body>
  <div id="root" data-title="${game.name}" data-tagline="${game.tagline}" data-range="${game.players.split(' · ')[0]}" data-length="${game.time}"></div>
  <script src="/hub/party/game.js"></script>
</body>
</html>
`);
  }
}
