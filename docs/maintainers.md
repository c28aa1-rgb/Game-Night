# Maintaining Game Night

[Back to Game Night](../README.md) · [Build and test](#build-and-test) · [Add a game](#add-a-game) · [Publish a release](#publish-a-release)

## Where to make a change

| Change | Start here |
| --- | --- |
| Names, group sizes, posters, badges and routes | [Game registry](../games/registry.js) |
| Library layout and filtering | [Hub template](../hub/template.html), [card renderer](../lib/hub.js) and [browser interactions](../hub/public/home.js) |
| TV setup walkthrough or game tutorials | [TV guide](../tv-guide/README.md) and [tutorials](../tutorials/) |
| HTTP routes, shared Socket.IO server and QR links | [Site entry point](../server.js), [host](../lib/host.js), [room directory](../lib/join.js) and [Pages redirects](../lib/pages.js) |
| Host transfer, seat removal and undo | [Server controls](../lib/room-controls.js) and [phone controls](../hub/public/room-controls.js) |
| Shared party rooms, views, music and sound effects | [Room server](../games/party/room.js), [React source](../games/party/src/), [styles](../hub/public/party/game.css) and [audio notes](../hub/public/party/audio/README.md) |
| Public site and Samsung TV | [Pages builder](../scripts/build-pages.js) and [Samsung launcher](../tizen/) |

## Build and test

Run commands from the repository root after [local setup](../README.md#run-locally). Use the build for the part you edited. Commit regenerated browser files with their sources. Render installs production dependencies only, and the Pages builder copies the existing client bundles.

| Area | Build | Test |
| --- | --- | --- |
| Quiplash, Secret Hitler, Dixit, Liar’s Dice, Farkle, Exploding Kittens | `npm run build:party` | `npm run test:party` |
| Hitster | `npm run build:hitster` | `npm run test:hitster` |
| Chameleon | `npm run build:chameleon` | `npm run test:chameleon` |
| Herd Mentality | `npm run build:herd-mentality` | `npm run test:herd-mentality` |
| Ticket to Ride | `npm run build:express-lines` | `npm run test:express-lines` |
| Wavelength | `npm run build:wavelength` | `npm run test:wavelength` |
| Mafia | Edit the files in [public](../games/mafia/public/) | `node --test games/mafia/*.test.js` |
| Draft Night | Edit the files in [static](../games/draft/static/) | `npm run test:draft` |
| Tutorials and TV guide | `npm run build:tutorial` and `npm run build:tv-guide` | Open each guide from a game page |
| Web distribution | `npm run build:pages` | `npm run test:pages` |

The party build writes each game's start, TV and phone HTML plus `hub/public/party/game.js`. Rebuild after changing bundled code or the registry text embedded in those pages. Edit the shared CSS directly.

### Test a room with several devices

With `npm start` running on port 3000, open the TV page in one window. Give each simulated player a separate browser profile or isolated browser context so they don't reclaim the same seat. Join, start a round, reconnect a phone and return to the lobby. Check what the TV and each phone receive as well as what they render.

- `npm run smoke:hosts` exercises room controls over Socket.IO. Set `ARCADE_URL` to use a different local port.
- `npm run smoke:herd` runs a Herd Mentality game. Pass a different server URL after `--` if needed.
- `npm run smoke:hitster` uses Playwright Chromium and simulated Spotify, microphone and lyrics input. Use the default game timings.
- `npm run smoke:tizen` checks launcher upgrades and offline startup after `npm run build:pages`. The Hitster and Tizen browser checks support `PLAYWRIGHT_PATH` and `CHROMIUM_PATH`.

## Rooms and privacy

The local server hosts both the library and the live games. In production, the browser loads from GitHub Pages and connects to Render. Keep one Node process for the in-memory room directory, clocks and sockets. A restart clears those rooms.

1. The shared screen creates a room. The game reserves a code through [lib/join.js](../lib/join.js).
2. A production QR code opens the phone page directly, for example `/Game-Night/mafia/play/?room=IRIS`. A typed code goes through `GET /api/join/:code`. Local and older invitations can use `/j/:code`. Karaoke uses its own directory and `?join=CODE`.
3. The server validates actions and sends a separate view to each device. Public views should exclude hidden cards, roles and unrevealed choices. The shared party server gives a disconnected host 12 seconds to return before transferring control. Removing a player during a match returns that room to the lobby.
4. Release the code when the room closes. Codenames stores its board in Firestore and registers a 24-hour code lease through [its server bridge](../games/codenames/server.js).

## Add a game

Design the phone as a controller. See [phone and TV responsibilities by game](phone-and-tv.md) for the exceptions and test cases. Put shared boards, vote breakdowns, scoreboards and winner ceremonies on the TV. Keep the current choice, private information, personal feedback and host controls on the phone. Once a choice is locked, acknowledge it and point players back to the TV. Keep controls available for actions they can still take, including undoing a vote or correcting an answer group.

1. Choose an ID and add a [registry entry](../games/registry.js). Keep Draft Night and Karaoke last. Use `status: 'draft'` for an **In progress** badge and omit the field when ready. The hub and Samsung library read the same flag.
2. For a static client, place the bundle under `games/<id>/static/` and use relative asset paths. The server redirects to a trailing slash. A sibling `server.js` can provide a small API bridge.
3. For a server game, register routes in `games/<id>/server.js` using the existing `app` and `io` from `../../lib/host`. Mount assets under the game's path, use a dedicated Socket.IO namespace and keep the HTTP listener in the site entry point. The Pages builder reads client files from `games/<id>/public/`.
4. Reserve the code with `claim(code, id, '/<id>/play')`, retry on collision and generate the QR destination with `joinUrl(req, code)`. Call `release(code)` when the room ends.
5. Prepare a 16∶9 poster with `node scripts/build-art.js my-game="/path/to/poster.png"`. Commit the WebP from `hub/public/art/`. For homepage share art, see [the design notes](../design/game-night-share.md). A new filename helps refresh cached link previews.
6. Check the new card, player filter, QR link and typed join code. Verify the entry in `/api/games`, run the relevant game tests and check the Pages build. Games using the shared party client also need registration in [the builder](../scripts/build-party.js) and [client](../games/party/src/main.jsx).

## Game-specific notes

### Exploding Kittens and Farkle

[Deck definitions](../games/exploding-kittens/cards.js) drive both the host's preview and the server's deal. Test changes across two to ten seats, with and without expansions. The [game engine](../games/exploding-kittens/engine.js) handles Nope as a card action. Host undo restores a room snapshot. They have different rules and tests.

Farkle shares [scoring rules](../games/farkle/rules.js) between the server and phones. The server keeps the next roll private so undoing a move preserves the dice. See [the visual design](../games/farkle/PHILOSOPHY.md) and [sound generator](../scripts/farkle-sfx.py).

### Hitster

Use `/hitster/tv?demo=1` to preview the TV without Spotify. For playback, set `SPOTIFY_CLIENT_ID` and register the exact callback URI in the Spotify app. For a local test, open the TV via `http://127.0.0.1:3000` and register `http://127.0.0.1:3000/callback`. The production callback is `https://game-night-qnpb.onrender.com/callback`. Render forwards it to Pages. The TV keeps the PKCE verifier and tokens during phone-assisted sign-in.

Hitster uses the root socket namespace, callback and several root asset paths. Keep new games under their own paths. The TV source includes [Voxel-Verse utilities and their license](../games/hitster/src/voxel/). Rebuild the checked-in stage bundle after editing these files.

- The default reveal lasts eight seconds. `STEAL_LOCK_MS`, `STEAL_QUESTION_MS` and `FINAL_PLACEMENT_MS` control takeover timing. See [the environment template](../.env.example) for all timing options.
- The TV's **Game menu** controls live and reveal lyrics separately. LRCLIB provides timed lyrics when available. During guessing, the TV masks title and artist matches and four-digit years. Adjust **Lyric timing** for speaker delay.
- **React to mic** uses local audio for the lighting effect. It needs permission and a secure browser context. Turning off moving lights or returning to the lobby stops the microphone.

### Herd Mentality

[Local matching](../games/herd-mentality/answer-matching.js) groups formatting variants, synonyms and clear typos. With `OPENAI_API_KEY`, [the server](../games/herd-mentality/review-suggestions.js) can submit representative answers and round-specific IDs for additional grouping. It omits player names, player IDs and vote counts. Numeric rounds skip this step. Host corrections recalculate the round from its previous score.

Configure `HERD_MODEL` and `HERD_FALLBACK_MODEL` for the Responses API. The two attempts share a seven-second deadline. Set both to the same ID to disable fallback. Local scoring still works if the request fails.

Use `npm run eval:herd-ai -- --local` for offline evaluation. `npm run eval:herd-ai` uses the configured API key, and `-- --deck` adds current deck cases. `npm run eval:herd-deployed` evaluates the deployed service. Set `HERD_BASE_URL` to target a different deployment.

### Mafia, Chameleon and Karaoke

- **Mafia** keeps roles and clocks in [the room server](../games/mafia/server.js). Keep living roles out of public state and preserve the narrator's caption fallback. [The House](../games/mafia/public/house/README.md) documents the recorded voice lines. The `MAFIA_*` variables control phase and narration timing.
- **Chameleon** separates the [engine](../games/chameleon/engine.js) from [word packs](../games/chameleon/decks.json). Check the TV grid, private word, runoff and final guess after editing a pack.
- **Karaoke** has a [separate source project](../games/karaoke/source/README.md) with its own dependencies. The hub serves [the static client](../games/karaoke/static/) and a [server bridge](../games/karaoke/server.js). Keep the YouTube API key on the server.

## Publish a release

1. Rebuild the clients you changed and run the relevant tests. Use `npm run build:pages` to inspect the public files in `_site/`.
2. Commit the source and regenerated bundles. Push to `main` between games. [Render](../render.yaml) follows that branch for the live server. Check [health](https://game-night-qnpb.onrender.com/healthz) and [the game registry](https://game-night-qnpb.onrender.com/api/games).
3. From a clean checkout matching `origin/main`, run `npm run publish:pages`. The [publisher](../scripts/publish-pages.js) tests the distribution and updates the root of `gh-pages` only when the output changes.
4. Verify the [public library](https://c28aa1-rgb.github.io/Game-Night/) after the Pages build completes. Try a TV and a phone together when a release changes their shared protocol.

For staging, set `GAME_PAGES_URL` including the project path and `GAME_BACKEND_URL` to the server origin in both environments. Use `PAGES_REDIRECT=false` to serve the web UI directly from Render. Leave it unset for local development. `SITE_URL` can pin the local server's canonical origin for share metadata. Keep secrets out of static builds.

The Game Night footer shows the first seven characters of the website and server source commits. Compare both with the intended `main` commit. The Pages publish commit has a different ID. **Check again** reads the published `version.json` and Render’s `/healthz` without reusing the browser cache. If the open page is older than the published site, choose **Reload site**. A match alone can still mean both services are on the previous release.

### Samsung TV releases

`npm run build:tizen` writes the unsigned kit to `_tizen/`. Pages publishes the kit and launcher library. Installed launchers check `samsung/launcher.json` for updates. Keep the format 1 message protocol compatible. Widget changes require signing and reinstalling with the same author certificate. See [installation steps](../tizen/Setup.txt).
