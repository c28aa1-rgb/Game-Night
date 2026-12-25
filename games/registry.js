/**
 * The list of games on the site. This is the only file you edit to add one.
 *
 * Each entry:
 *   id        folder name under games/, and the id the hub uses
 *   name      the game's name — the hub keeps it for screen readers, since the
 *             printed title lives inside the key art
 *   tagline   one line under the art
 *   players   free text, shown as the card's supporting line
 *   age       suggested minimum age, shown in the hover facts
 *   time      typical play length, shown in the hover facts
 *   accent    hex colour picked out of that game's key art
 *   art       poster shown on the hub, 16:9. Source images are optimised with
 *             scripts/build-art.js into hub/public/art/
 *   status    optional. 'draft' marks the card as unfinished on the hub
 *   tool      optional. Not a game: left off the hub's game cards. Draft Night
 *             is opened from the team games instead
 *   basePath  the URL the game lives at
 *   href      where the card links to (defaults to basePath)
 *   type      'static' — served straight from games/<id>/static/
 *             'node'   — games/<id>/server.js registers its own routes on the
 *                        shared host (see lib/host.js)
 *
 * To add a fourth game:
 *   static → drop the bundle in games/<id>/static/ and add an entry here
 *   node   → games/<id>/server.js, requiring lib/host.js for { app, server, io },
 *            add an entry with type: 'node'
 */

module.exports = [
  {
    id: 'hitster',
    name: 'Hitster',
    tagline: 'Hear a song, guess the year, build your timeline.',
    players: '2–10 players · TV + phones · Spotify Premium',
    age: '13+',
    time: '20-40 min',
    accent: '#FF2E92',
    art: '/hub/art/hitster.webp',
    basePath: '/hitster',
    type: 'node',
  },
  {
    id: 'codenames',
    name: 'Codenames',
    tagline: 'One word, many meanings. Get your team to the right cards.',
    players: '4+ players · board on a TV, spymasters on phones',
    age: '10+',
    time: '15–30 min',
    accent: '#E01B2E',
    art: '/hub/art/codenames.webp',
    basePath: '/codenames',
    type: 'static',
  },
  {
    id: 'mafia',
    name: 'Mafia',
    tagline: 'Trust some. Question all. Survive together.',
    players: '5–12 players · TV narrates, phones decide',
    age: '7+',
    time: '15-60 min',
    accent: '#FF3B1F',
    art: '/hub/art/mafia.webp',
    basePath: '/mafia',
    type: 'node',
  },
  {
    id: 'hues-cues',
    name: 'Hues & Cues',
    tagline: 'One word. Four hundred and eighty colours.',
    players: '2–10 players · TV + phones',
    age: '8+',
    time: '30-60 min',
    accent: '#F9680D',
    art: '/hub/art/hues-cues.webp',
    basePath: '/hues-cues',
    type: 'node',
  },
  {
    id: 'wavelength',
    name: 'Wavelength',
    tagline: 'Find the exact point where your minds meet.',
    players: '4+ players \u00b7 TV + 4 phones',
    age: '11+',
    time: '15-30 min',
    accent: '#F3B342',
    art: '/hub/art/wavelength.webp',
    basePath: '/wavelength',
    type: 'node',
  },
  {
    id: 'chameleon',
    name: 'Chameleon',
    tagline: 'Blend in. Figure it out. Don’t get caught.',
    players: '4–12 players · TV + phones',
    age: '10+',
    time: '15–30 min',
    accent: '#98C93C',
    art: '/hub/art/chameleon.webp',
    basePath: '/chameleon',
    type: 'node',
  },
  {
    id: 'herd-mentality',
    name: 'Herd Mentality',
    tagline: 'Match the crowd. Build your herd. Avoid the Pink Cow.',
    players: '4-12 players \u00b7 TV + phones',
    age: '10+',
    time: '20-30 min',
    accent: '#D21F25',
    art: '/hub/art/herd-mentality.webp',
    basePath: '/herd-mentality',
    type: 'node',
  },
  {
    id: 'quiplash',
    name: 'Quiplash',
    tagline: 'Three rounds. Five punchlines. One golden mic.',
    players: '3–12 players · TV + phones',
    age: '10+',
    time: '10–20 min',
    accent: '#FFBC33',
    art: '/hub/art/quiplash.webp',
    basePath: '/quiplash',
    type: 'node',
  },
  {
    id: 'secret-hitler',
    name: 'Secret Hitler',
    tagline: 'Elect your operator. Find the saboteurs. Keep the city lit.',
    players: '5–10 players · TV + phones',
    age: '12+',
    time: '15–30 min',
    accent: '#F04932',
    art: '/hub/art/secret-hitler.webp',
    basePath: '/secret-hitler',
    type: 'node',
    status: 'draft',
  },
  {
    id: 'dixit',
    name: 'Dixit',
    tagline: 'Leave a clue in a world of paintings. Which dream is yours?',
    players: '3–8 players · TV + phones',
    age: '8+',
    time: '15–25 min',
    accent: '#83D7FA',
    art: '/hub/art/dixit.webp',
    basePath: '/dixit',
    type: 'node',
  },
  {
    id: 'express-lines',
    name: 'Ticket to Ride',
    tagline: 'Lay track across New York, the US or Europe. Connect your tickets before the cars run out.',
    players: '2–5 players · TV + phones',
    age: '8+',
    time: '30–60 min',
    accent: '#C8412F',
    art: '/hub/art/express-lines.webp',
    basePath: '/express-lines',
    type: 'node',
  },
  {
    id: 'liars-dice',
    name: 'Liar’s Dice',
    tagline: 'Shake your cup. Raise the bid. Catch a bluff.',
    players: '2–10 players · TV + phones',
    age: '8+',
    time: '10–25 min',
    accent: '#FFB548',
    art: '/hub/art/liars-dice.webp',
    basePath: '/liars-dice',
    type: 'node',
  },
  {
    id: 'farkle',
    name: 'Farkle',
    tagline: 'Roll six dice, keep what scores, and bank before you bust.',
    players: '2–10 players · TV + phones',
    age: '8+',
    time: '20–40 min',
    accent: '#FFC803',
    art: '/hub/art/farkle.webp',
    status: 'draft',
    basePath: '/farkle',
    type: 'node',
  },
  {
    id: 'exploding-kittens',
    name: 'Exploding Kittens',
    tagline: 'Draw a card. Dodge the kittens. Be the last one standing.',
    players: '2–10 players · TV + phones',
    age: '7+',
    time: '15–25 min',
    accent: '#FF5A4E',
    art: '/hub/art/exploding-kittens.webp',
    status: 'draft',
    basePath: '/exploding-kittens',
    type: 'node',
  },
  // Draft Night (a team picker, opened from the team games) and Karaoke
  // always stay the last two entries. Add new games above this line.
  // scripts/pages.test.cjs checks the order.
  {
    id: 'draft',
    tool: true,
    name: 'Draft Night',
    tagline: 'Spin the wheel, split the room into two, three or four teams.',
    players: '2+ players · one screen',
    age: 'No limit',
    time: '5 min',
    accent: '#3AA0FF',
    art: '/hub/art/draft.webp',
    basePath: '/draft',
    type: 'static',
  },
  {
    id: 'karaoke',
    name: 'Karaoke',
    tagline: 'Pick a song, pass the mic, and own the room.',
    players: '2+ singers · TV + phones',
    age: 'All ages',
    time: 'Flexible',
    accent: '#F13A2F',
    art: '/hub/art/karaoke.webp',
    basePath: '/karaoke',
    type: 'static',
  },
];
