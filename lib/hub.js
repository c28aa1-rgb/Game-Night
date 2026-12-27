const fs = require('fs');
const path = require('path');
const games = require('../games/registry');
const { revision } = require('./release');
const hubTemplate = fs.readFileSync(path.join(__dirname, '../hub/template.html'), 'utf8');

/** Escape anything from the registry before it lands in the hub's markup. */
function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]);
}

// Tools such as Draft Night are not games, so they get no card.
const cardGames = games.filter((game) => !game.tool);

function renderCards() {
  return cardGames
    .map((game) => {
      const href = game.href || game.basePath;
      const [range, ...setup] = (game.players || 'Any number').split(' · ');
      const players = range.replace('-', '–');
      const [min, max] = players.match(/\d+/g) || [];
      const badge = game.status === 'draft' ? '<span class="badge">In progress</span>' : '';
      return `
      <a class="card" href="${esc(href)}" data-min="${min || 0}" data-max="${max || ''}"
         data-tagline="${esc(game.tagline || '')}" data-setup="${esc(setup.join(' · '))}">
        <div class="frame">
          <img src="${esc(game.art)}" alt="${esc(game.name)}" width="1200" height="675" decoding="async" />
          ${badge}
        </div>
        <div class="facts">
          <span><svg aria-hidden="true"><use href="#people"/></svg>${esc(players)}</span>
          <span><svg aria-hidden="true"><use href="#clock"/></svg>${esc((game.time || 'Flexible').replace('-', '–'))}</span>
          <span class="age">${/^\d/.test(game.age) ? 'Ages ' : ''}${esc(game.age || 'All ages')}</span>
        </div>
      </a>`;
    })
    .join('\n');
}

function renderHub(origin) {
  const count = `${cardGames.length} game${cardGames.length === 1 ? '' : 's'}`;
  return hubTemplate
    .replace('<!--TILES-->', renderCards())
    .replace('<!--COUNT-->', count)
    .replace('<!--REVISION-->', revision || '')
    .replaceAll('<!--BUILD-->', revision?.slice(0, 7) || 'Unknown')
    .replaceAll('<!--SITE_ORIGIN-->', esc(origin));
}

module.exports = { renderHub, esc };
