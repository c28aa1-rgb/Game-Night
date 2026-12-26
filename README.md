# Arcade

Party games with a shared hub. GitHub Pages serves the public site and Render runs the live game server. Locally, Express serves both.

```
/                 hub landing page
/hitster          Hitster — pick a screen
/hitster/tv       Hitster — TV screen
/hitster/play     Hitster — phone controller
/hitster/resolve  Hitster — match songs to Spotify
/mafia           Mafia — pick a screen
/mafia/tv        Mafia — TV screen, and the ship's AI
/mafia/play      Mafia — phone
/chameleon       Chameleon - pick a screen
/chameleon/tv    Chameleon - shared screen
/chameleon/play  Chameleon - phone controller
/codenames        Codenames
/draft            Draft Night
```

`/hitster?room=CODE` redirects to `/hitster/play?room=CODE`, and `/mafia`
does the same, so a QR code or a shared link still drops a player straight into
the game rather than asking them which screen they are.

## Run it

```bash
npm install
npm start
```

Needs `.env` with `SPOTIFY_CLIENT_ID` (copy `.env.example`). Default port 3000.

## Layout

```
server.js            the site host: hub at /, mounts every game, forwards /j/CODE
lib/host.js          the one Express app + HTTP server + Socket.io instance
lib/join.js          the site-wide room-code directory and the short join URL
games/registry.js    the list of games — the only file you edit to add one
games/hitster/       server.js registers its own routes; public/ is its frontend
games/mafia/        the same shape, but everything under /mafia — including
                     its socket namespace and its assets
games/chameleon/    TV-and-phone social deduction, with its engine, curated
                     decks, React source and built browser assets
games/codenames/     static/ is the bundle, served as-is
games/draft/         static/ is the bundle; theme/ is its design notes
                     (sfx.js synthesises its sound — no audio files)
hub/template.html    the landing page, with the cards rendered into it
hub/public/          the only hub files served — favicon and art/
scripts/build-art.js turns source key art into web-sized WebP
```

## The hub

The cards are the games' key art, so the hub's own type stays out of the way:
the poster carries each game's printed title and the hub supplies only the
service text around it. Pointing at one card steps the others back, which is
what keeps three loud posters from fighting on one wall.

Art is optimised before it is committed — the sources are around 1.9 MB each
and the served WebP are 40–70 KB:

```bash
node scripts/build-art.js draft="C:/path/to/source.png"
```

Output lands in `hub/public/art/<id>.webp`, which is what the registry's `art`
field points at. Sources are not kept in the repo.

## Link previews

The homepage includes server-rendered Open Graph and large-image card metadata.
Its primary share image is `hub/public/art/game-night-share-square-v2.jpg`
(1200 × 1200 JPEG), composed for iPhone Messages with centered artwork and
no embedded text. The title is supplied separately by the metadata. The wide
`game-night-share-v1.jpg` (1200 × 630) remains assigned to Twitter cards.
Both images are served under `/hub/art/`; a 180 × 180 PNG Apple touch icon
provides a fallback. No client JavaScript is needed
for a link-preview crawler to read the tags or fetch the image.

URLs use the incoming domain and proxy-aware protocol by default. Optionally
set `SITE_URL=https://your-domain.example` to pin the canonical domain. The
generated image prompt is recorded in `design/game-night-share.md`. Use a new
image filename and update the template when replacing the artwork; services
may cache previews for links they have already seen.

## Adding another game

**Static game** — drop the bundle in `games/<id>/static/` and add an entry to
`games/registry.js` with `type: 'static'`. Keep its asset paths relative, the
way Codenames does; the host redirects `/<id>` to `/<id>/` so they resolve.

**Game with a server** — put it at `games/<id>/server.js`, have it get
`{ app, server, io }` from `require('../../lib/host')` instead of creating its
own, register its routes, and optionally export `onListen()` for startup
logging. Add a registry entry with `type: 'node'`. Never call `server.listen`
in a game; the host owns the port.

Registry fields are documented at the top of `games/registry.js`. The hub reads
them directly, and `/api/games` returns the same data as JSON.

## Joining a room

Production QR codes open the game’s GitHub Pages controller directly, for
example `https://c28aa1-rgb.github.io/Game-Night/mafia/play/?room=IRIS`.
The hub looks up typed codes using `/api/join/:code` and opens the same
destination. Karaoke keeps its own directory and uses `?join=CODE`.
Local QR codes and old Render links still work through `/j/CODE`.

A game with a server does three things to take part, all in `lib/join.js`:

```js
const joinCodes = require('../../lib/join');

// while inventing a code, ask the site as well as your own room map
const free = CODE_WORDS.filter((w) => !rooms.has(w) && joinCodes.isFree(w));

joinCodes.claim(code, '<game id>', '<basePath>/play');  // on createRoom
joinCodes.release(code);                                // on every path that ends a room
```

`joinCodes.joinUrl(req, code)` uses the configured Pages base in production.
For local development, it substitutes the computer’s LAN address for loopback
so phones on the same network can scan the code.

Player names are remembered site-wide under the `arcade.name` localStorage key,
so you type your name once per evening rather than once per game.

## House rules games

The in-progress entries at `/quiplash`, `/secret-hitler` and `/dixit` have original
art, prompts and house rules. Each has a TV at `/tv` under its own route and
a phone controller at `/play`. The first phone hosts. Open How to play from
the start screen or during a round for the scoring and win conditions.

- Quiplash supports 3–12 comics. A timed head-to-head set leads into a
  movie-title encore based on a popular line.
- Secret Hitler supports 5–10 agents. Elect an operator, route a private signal
  and debate a witness report. Three lit districts or three outages decide it.
- Dixit supports 3–8 players. Each player contributes one painting. Everyone
  except the storyteller votes for the painting that inspired the clue.

Farkle (`/farkle`) runs in the same rooms. 2–10 players race to 10,000 with
six dice. Scoring lives in `games/farkle/rules.js`, shared by the server and
the phones. The next roll is drawn in advance and kept on the server, so the
host's Undo returns the same dice. Its sounds come from
`scripts/farkle-sfx.py`, and `games/farkle/PHILOSOPHY.md` covers its look.

Shook Up (`/shook-up`) is an original draw-or-bust card game for 2–10 players in
the same rooms. `deck()` in `games/shook-up/cards.js`
sizes the deck for the group, for both the deal and the lobby's deck list. Colors
and drawings are in `look.jsx`. Cards take
effect at once, and the server keeps the table as it was before the last one so
a Cap It can put it back.

The game folders contain server rules in `engine.js` and round views in
`game.jsx`. Shared room code and React components live under `games/party/`.
The TV and each phone receive separate views. A disconnected host gets 12
seconds to return before another phone takes over. Kicking during a match
returns the room to the lobby to avoid reassigning secret roles or hands.

Run `npm run build:party` after changing the JSX or registry data. Include the
generated HTML and `hub/public/party/game.js` with the source. Edit shared
styles directly in `hub/public/party/game.css`. Run `npm run test:party` and
`npm run test:pages` before publishing.

## Herd Mentality answer grouping

Herd Mentality first groups formatting variants, common synonyms and
question-specific equivalents locally. A typo can match a submitted dictionary
word when there is a single clear candidate. The server keeps the original
answers for the reveal and host corrections.

For unresolved groups the server sends GPT-6 Luna one example per group with
a round-specific ID. The request omits player IDs, names and vote counts.
All-numeric rounds skip the model. The server rejects conflicting merges,
unknown IDs and combinations of distinct numbers before scoring.
The request uses low reasoning and a
shared 7-second deadline. If the primary model is retired or returns a server
error, the server tries GPT-5.6 Luna. Change `HERD_MODEL` and
`HERD_FALLBACK_MODEL` in Render to switch models without editing code. Both
must support the Responses API, structured outputs and low reasoning effort.
The server replaces old GPT-5 nano and GPT-5.4 nano settings with the new
defaults. Use the same ID for both to disable the second attempt. Without a key or
a usable response, the game scores the local groups. The API key stays on the server.

The host can merge or split groups after the reveal; either correction restores
the pre-round score and recalculates cows, the Pink Cow, and any winner. A
winning round therefore keeps its reveal window before the final result appears.

Set `OPENAI_API_KEY` in Render. To run the labeled model evaluation corpus on a
machine that has the key, use `npm run eval:herd-ai`. Add `-- --deck` to include
the current deck cases. To measure local grouping on both sets without an API
call, run `npm run eval:herd-ai -- --local`. To test the exact deployed
game without copying its key locally, use `npm run eval:herd-deployed`; set
`HERD_BASE_URL` only when testing a deployment other than the default Render
service. Both evaluators report exact cases plus pair precision and recall.

## Chameleon

Social deduction for 4-12 players. The TV shows a 5x5 word grid while every
town player privately receives the target word on their phone; the single
Chameleon sees only the category and has to blend into one to three spoken clue
rounds. Secret phone ballots support a runoff, and a caught Chameleon gets one
final guess before the round scores. The first side to the configured target
wins, with equal scores continuing into sudden death.

The authoritative rules live in `games/chameleon/engine.js`, with curated
25-word packs in `decks.json`. `server.js` owns rooms, clocks and secret state;
`src/` contains the TV and phone interfaces compiled by
`scripts/build-chameleon.js`. Runtime music and cues are synthesized in the
browser, so there are no audio files to preload.

## Mafia

Social deduction for 5–12 players. The ship's AI runs the whole thing — it
narrates every beat, keeps every clock and counts every vote — so nobody has to
sit out as moderator.

It is mounted the way the note at the end of the Hitster section recommends,
rather than the way Hitster itself was: everything lives under `/mafia`. Its
pages, its assets (`/mafia/theme.css`, `/mafia/tv.js`), its API
(`/mafia/api/join-info`) and its **Socket.io namespace** (`/mafia`) are all
namespaced. The namespace is the important one: the site has a single Socket.io
instance, so two games listening for `join_game` on the root namespace would
both answer the same phone.

```
games/mafia/server.js       the referee. Owns roles, clocks, votes and what
                             each screen is allowed to know
games/mafia/public/
  tv.html / tv.js / tv.css   the shared screen: HUD, phases, roster, captions
  play.html / play.js        the phone: role, night actions, votes
  avatar.js                  the crew — one suit, twelve colours, drawn in SVG
  narration.js               the AI's voice lines, and speechSynthesis
  cutscene.js / .css         deaths composed as method × role: three ways to be
                             vented, three to be ejected, one sidearm, one false
                             alarm, six role flourishes — picked at random,
                             never the same one twice running. Also the drawn
                             opening, which is now the fallback
  film.js / .css             the opening cinematic: footage cut to recorded crew
                             dialogue
  film/                      nine graded clips, ~8.7 MB, built by
                             scripts/build-film.js
  vox/                       fourteen lines of crew dialogue and a manifest,
                             ~520 KB, built by scripts/build-voices.js
  sfx.js                     synthesised alarms — no audio files
  theme.css                  the emergency-lighting palette and type
```

**The opening is filmed; everything else is drawn.** The rest of the game
composes its cutscenes out of SVG and CSS, because they report events. The
opening has to establish a world instead, so it is cut from stock footage and
carried by three crew — Comms, Engineering and the Captain — who do not survive
it. The dialogue is pre-rendered to audio at build time with neural voices,
because the only speech engine available at runtime is the Web Speech API, and
on a typical machine that means three formant voices from the 1990s; three of
those talking to each other is worse than one.

The ship's AI deliberately keeps that synthesised voice. It arrives after three
seconds of silence, once the last crew member has been cut off mid-word, and
counts the survivors over the roll call. Nothing degrades at the seam into
gameplay, and the machine sounding like a machine reads as a choice rather than
as a limitation.

None of it is required. The clips and the dialogue are fetched during the lobby,
while people are still typing their names, and if anything is missing — still
downloading, no codec, a decode that failed — the drawn opening plays instead
and tells the whole story itself, on a longer script written for exactly that.
A cinematic that might not play is not allowed to be the only opening.

Rebuilding either needs the sources, which live outside the repo for the same
reason the key art does:

```
node scripts/build-voices.js                 # dialogue; no sources needed
node scripts/build-film.js <dir-of-masters>  # footage; optionally name shots
```

**The host is a player, not the TV.** Whoever joins first gets the setup
switches, the start button, pause, skip and reset on their own phone; if they
drop out the next connected player inherits them. The TV holds no game controls
at all — it only reports, and it may step in only when no host is connected, so
a room whose host walked off with their phone can still be unstuck.

**Phases wait for the narrator.** A phase clock says how long a phase should
*feel*; how long a line takes is decided by the device's voice, its rate and the
length of the sentence, and the server cannot know any of that. So the TV
reports whether it is mid-sentence and transitions hold until it stops. Without
this, a long line got cut off by the next phase and took the following phase's
line down with it — the room would hear about an ejection while the saboteurs
were already choosing, and never hear the night begin at all. The hold is capped
(`MAFIA_NARRATION_HOLD_MS`), reset by every line the TV starts, and released
early if the screen disconnects, so a dead TV can slow a game but never freeze
one. Which screens are talking is tracked per socket, because a second TV — or
one that reloads — must not clear the state of the screen that is actually
speaking.

**Clocks end early when there is nothing left to wait for.** Every saboteur has
picked, the Medic has sealed a door, the last ballot is in — the phase jumps to
`MAFIA_SETTLE_MS` rather than running out. Ballots can be cast from the moment
the floor opens: the voting phase is not when voting becomes possible, it is the
time set aside for people who have not decided yet, and it collapses the moment
they have.

**Sound is five layers.** A bed (the ship, per phase, ducking under the
narrator rather than stopping), one-shots (doors, gunshots, ballots,
decompression), the klaxon — killed outright the instant the narrator speaks —
the opening's score, and the opening's crew dialogue. The first four are
synthesised, with no files to load. The dialogue is the one exception, and it
still runs through the same Web Audio graph rather than a loose `<audio>`
element, so one mixer decides what is audible and the whole cinematic stops on a
single disconnect.

The score is a single continuous piece in D minor that follows the story rather
than looping under it: a sub drone that never leaves, a distress-beacon motif,
a string pad that opens its filter as the situation gets worse, a dissonant
semitone held back until it is earned, a heartbeat pulse that quickens, and a
riser into the title hit. Reverb is a convolver fed a synthesised impulse
response — noise with an exponential decay, which is what a large metal room
does to a sound — and it is the single biggest reason this reads as scored
rather than as beeping.

**The TV keeps one game control: the way out.** A menu in its status bar, in
every phase, with three doors — back to the lobby (drops the game, keeps the
crew and their suits), close the room (everybody out, fresh code, phones return
to the join screen), and leave Mafia. Abandoning is the one thing that should
not require finding whichever phone is the host, so it is the one exception to
control living there. It takes two taps: the second one confirms.

**The TV asks for one click before it can make a sound.** Browsers block audio
until a page has been interacted with, and every game control now lives on the
host's phone, so the TV opens on a sound gate. Captions carry the narration
whether or not anybody presses it.

**Narration picks the best voice the device has.** Voices are ranked rather than
named: "Natural" and "Online" voices, and anything with `localService` false,
are the free cloud-backed ones that actually sound like a person; the old
built-in formant voices are down-ranked. The TV has a picker in its status bar.
Lines are queued, never cancelled mid-sentence — a new beat clears what is
*pending* and lets the sentence in progress finish, which is what stops two
beats landing together from cutting each other off.

Speech engines lie in both directions and both are caught. Some accept an
utterance and never report it finished, which would make every line take its
full guard timeout now that phases wait for the narrator. Others report it
finished immediately, which is what a browser with no usable voice does, and
believing that blows the whole queue in one frame — three lines on the same
millisecond, captions flickering past unread. Either way the narrator stops
trusting the engine after two offences and paces the captions on a reading
clock instead.

Two rules hold the game together and are worth keeping if it is ever changed:

- **`publicState()` never contains a living player's role.** A role appears in
  it exactly once, at the moment that player dies and it becomes public to
  everybody at the same time. Everything private — your role, your teammates,
  what your scan found — goes to one socket at a time through `privateState()`.
- **One pausable clock per room.** Phases chain by handing the next one to
  `startClock`, so the host's pause is a single operation and nothing can keep
  ticking behind it.

Captions under the narration are not optional. Synthesised voices vary wildly
by device, rooms are loud, and some players cannot hear the TV at all — the
caption is the line, and the voice is texture on top of it.

Every phase length is an env var (see `.env.example`), and the TV's setup screen
switches the Sensor, Medic, Security Officer, Mimic and per-player spotlight on
and off before a game starts.

## How the two games are mounted

**Codenames** is served byte-identical to its Firebase Hosting copy in
`../codenames-online`. Its asset references are all relative, so the only thing
needed was the trailing-slash redirect. Firestore is called straight from the
browser and is untouched, so the Firebase deploy still works too. If you edit
Codenames, the change has to be copied into `games/codenames/static/`.

**Hitster** keeps its API, Socket.io and OAuth callback at the site root
(`/api/*`, `/socket.io`, `/callback`) and only its pages moved under `/hitster`.
That was deliberate: `spotify-auth.js` builds its `redirect_uri` from
`location.origin`, so leaving `/callback` at the root means the redirect URI
registered with Spotify does not change. Its `public/` folder is also mounted at
the root, because every page asks for `/theme.css`, `/tv.js` and so on — so
those names are taken at the root, and a later game should keep its assets
inside its own folder.

The paths that did have to change are the in-app links that pointed at the old
root routes: `controller.js` and `tv.js` (`room_closed` redirects), `tv.js`
(`SpotifyAuth.login` return path), `tv.html` and `resolve.js` (links to
`/hitster/resolve` and `/hitster/tv`), `callback.html` (the error link), and
`joinUrlFor` in `games/hitster/server.js`, which is what the join QR code
encodes.

`start.html` / `start.css` are new — the screen picker at `/hitster`, which is
why the controller now lives at `/hitster/play`. It is the game's own page, so
it is built from `theme.css` and looks like Hitster rather than like the hub.

### Hitster TV and lyrics

Open `/hitster/tv?demo=1` to try the guessing screen and eight-second reveal
with an original instrumental and sample words. The demo uses no Spotify
account or room. In a game, `REVEAL_MS` defaults to 8000. The host or the
player who placed the card can skip ahead.

Stealing unlocks eight seconds after verified playback and eight seconds after
each successful takeover (`STEAL_LOCK_MS`). Each player has one attempt per song.
When no other connected player can challenge after a steal attempt, the placer
has ten seconds (`FINAL_PLACEMENT_MS`). A timeout counts as a miss.
The winning song plays through the reveal and fades as the standings appear.

The player who steals has four seconds to pick a title. Tapping an answer
immediately starts a fresh four seconds for the artist. The server enforces
each deadline and a timeout on either question loses the steal. Set
`STEAL_QUESTION_MS` to change the time per question.

The TV's **Game menu** has separate controls for **Live lyrics** during
guessing and **Reveal lyrics** after placement. The TV requests timed lyrics
from LRCLIB using title, artist, album and duration when either is on.
During guessing, words matching Spotify title and artist metadata and
four-digit years are replaced with dots. Lyrics may still give clues.
Phones receive no lyrics. Adjust **Lyric timing** for speaker delay.
If timed lyrics are missing, play continues without captions.

The corner lights react to word entrances and an estimated pulse when line
timestamps have a consistent rhythm. Spotify supplies playback position
only. The optional **React to mic** switch follows room sound locally for
bass pulses. It requires microphone permission over HTTPS or localhost.
Audio is never stored or uploaded. Returning to the lobby or turning off
moving lights stops the mic. The TV respects reduced motion.

The checked-in `games/hitster/public/hitster-stage.js` runs without a build step. The MIT-licensed
timing, playback and kinetic text utilities from Voxel-Verse and their tests
are included in `games/hitster/src/voxel/` so Game-Night builds independently.
Run `npm run test:hitster` and `npm run build:hitster` with development
dependencies installed after editing the TV source. Commit the regenerated
bundle with the source changes.

Run `npm run smoke:hitster` with the server running locally on its default
timings and Playwright Chromium installed. The script supports
`PLAYWRIGHT_PATH` and `CHROMIUM_PATH` for external installations. It exercises
one TV and ten phones with simulated Spotify, microphone and LRCLIB input.

## Deploying

[Game Night](https://c28aa1-rgb.github.io/Game-Night/) is published from the root of the
`gh-pages` branch. The server at `https://game-night-qnpb.onrender.com` follows
`main`. Keep it running for Socket.IO, QR lookups, Karaoke streams and the other
game APIs. The server keeps rooms in memory, so deploy between games.

1. Rebuild any changed game bundles with their usual build commands and commit
   them with the source. Run `npm run build:pages` to inspect the generated
   `_site` directory locally. It contains only public browser files.
2. Push the source commit to `main`. This updates the Render service.
3. From that same clean checkout, run `npm run publish:pages` for frontend changes.
   This tests the static build and pushes a new commit to `gh-pages` only if the
   files changed. A push to `main` alone leaves the Pages site unchanged.

Render responds to browser page requests with a temporary HTTP redirect.
Old QR codes still use `/j/CODE` on the server, then redirect to the matching
phone page. Render may need to wake up on the first request. Use `/healthz`
for the service health check and set `PAGES_REDIRECT=false` on Render to
serve the UI there again. Leave the redirect setting unset during local play.

The registered Spotify redirect URI stays
`https://game-night-qnpb.onrender.com/callback`. Render forwards the code to
the Pages callback. For phone sign-in, the QR opens that page with a short-lived
pairing ID in the fragment. After PIN confirmation and Spotify consent, the
phone relays the single-use authorization code through Render to the requesting
TV socket. Only the TV has the PKCE verifier. Tokens stay on the TV. Deploy
both the server and Pages for this feature, using the existing Spotify client ID.

For a separate staging deployment, set `GAME_PAGES_URL` (including the project
path) and `GAME_BACKEND_URL` (an origin) for both the server and the static
build. Keep these settings public and never add API secrets to the site build.

### Samsung TV app

[Download the TV kit](https://c28aa1-rgb.github.io/Game-Night/samsung/GameNightTV.zip)
and follow the [two-TV setup guide](tizen/Setup.txt). The signed widget is
built on the owner's computer with their own Samsung TV certificate.

Run `npm run build:tizen` to create the unsigned installation kit in
`_tizen/`. The Pages build also publishes the kit and the remote-aware
screens under `samsung/`. Version 1.0 users need to sign and install the
1.1 kit once. Use the same author certificate for upgrades.

Changes to `tizen/library/`, registry entries and cover art ship with the
Pages build. The installed shell checks `samsung/launcher.json` on startup,
resume and reconnection. It verifies the versioned HTML download, waits
for the sandboxed library to load, and saves it in IndexedDB after activation.
Keep the format 1 message protocol compatible with installed TVs. Changes
to `tizen/widget/` require a new signed installation. Room logic deploys
to Render. After adding a game, verify that Render's `/api/games` lists it.

With Playwright available, run `npm run build:pages` and `npm run smoke:tizen`
to simulate launcher upgrades, an interrupted download and an offline start.
Set `PLAYWRIGHT_PATH` or `CHROMIUM_PATH` to use a custom installation.
