<h1 align="center">
  <a href="https://c28aa1-rgb.github.io/Game-Night/">
    <img src="hub/public/art/game-night-title.svg" width="440" alt="Game Night">
  </a>
</h1>

<p align="center">
  <strong>One shared screen. Everyone plays from their phone.</strong><br>
  Pick from 15 browser games and activities, or use Draft Night to split the room into teams.
</p>

<p align="center">
  <a href="https://c28aa1-rgb.github.io/Game-Night/"><strong>Open Game Night</strong></a> ·
  <a href="#pick-a-game">Game list</a> ·
  <a href="#run-locally">Local setup</a> ·
  <a href="docs/maintainers.md">Developer guide</a>
</p>

## Host a game

1. **Open [Game Night](https://c28aa1-rgb.github.io/Game-Night/) on the shared screen.** A laptop works too. Use **TV setup** for connection instructions and **Test sound** to check the speakers.
2. **Choose your group size.** The library filters out games that won't fit. Pick a poster or press **Pick for me**, then open the TV screen when prompted.
3. **Join from phones.** Scan the QR code on the TV. To type the code instead, open the same site on your phone and tap **Join a room**.
4. **Start from the host's phone.** In most room games, the first person to join hosts. Leave the TV on the shared board so hands, roles and votes stay private.

**Try it with two people.** Open [Farkle](https://c28aa1-rgb.github.io/Game-Night/farkle/), join with two phones and roll six dice. Keep scoring dice and roll again or bank your points. Your first bank needs at least 500 points. Reaching 10,000 gives everyone else one last turn.

## Pick a game

The links open each game's start page. Times are estimates for one game.

| Game | Players | Minutes | What happens at the table |
| --- | ---: | ---: | --- |
| [Farkle](https://c28aa1-rgb.github.io/Game-Night/farkle/) | 2–10 | 20–40 | Keep scoring dice and decide when to stop rolling. |
| [Liar’s Dice](https://c28aa1-rgb.github.io/Game-Night/liars-dice/) | 2–10 | 10–25 | Look at your dice, then raise the bid or call a bluff. |
| [Exploding Kittens](https://c28aa1-rgb.github.io/Game-Night/exploding-kittens/) † | 2–10 | 15–25 | Play tricks from a private hand and survive the draw pile. |
| [Ticket to Ride](https://c28aa1-rgb.github.io/Game-Night/express-lines/) | 2–5 | 30–60 | Connect destinations across New York, the US or Europe. |
| [Hues & Cues](https://c28aa1-rgb.github.io/Game-Night/hues-cues/) | 2–10 | 30–60 | Describe one of 480 colours and see where everyone points. |
| [Hitster](https://c28aa1-rgb.github.io/Game-Night/hitster/) | 2–10 | 20–40 | Place songs in time. The host needs Spotify Premium for playback. |
| [Quiplash](https://c28aa1-rgb.github.io/Game-Night/quiplash/) | 3–12 | 10–20 | Write punchlines on your phone and vote for the funniest. |
| [Dixit](https://c28aa1-rgb.github.io/Game-Night/dixit/) | 3–8 | 15–25 | Give a clue that leads some players to your painting. |
| [Codenames](https://c28aa1-rgb.github.io/Game-Night/codenames/) | 4+ | 15–30 | Link your team's words with a clue. Only spymasters should see the key. |
| [Wavelength](https://c28aa1-rgb.github.io/Game-Night/wavelength/) | 4+ | 15–30 | Use four phones across two teams to find a hidden spot on a spectrum. |
| [Chameleon](https://c28aa1-rgb.github.io/Game-Night/chameleon/) | 4–12 | 15–30 | Give clues and spot the player who never saw the secret word. |
| [Herd Mentality](https://c28aa1-rgb.github.io/Game-Night/herd-mentality/) | 4–12 | 20–30 | Match the most popular answer and avoid the Pink Cow. |
| [Mafia](https://c28aa1-rgb.github.io/Game-Night/mafia/) | 5–12 | 15–60 | The TV narrates. The town debates and votes to uncover the Mafia. |
| [Secret Hitler](https://c28aa1-rgb.github.io/Game-Night/secret-hitler/) † | 5–10 | 15–30 | Elect an operator and expose the saboteurs before the city goes dark. |
| [Karaoke](https://c28aa1-rgb.github.io/Game-Night/karaoke/) | 2+ | Flexible | Queue songs from phones and sing along on the TV. |

† The library marks these games **In progress**. Some games use digital house rules. Check **How to play** in the game for the rules used here.

**Need teams?** [Draft Night](https://c28aa1-rgb.github.io/Game-Night/draft/) splits a list of names into two, three or four teams on one screen.

**Choosing an Exploding Kittens deck?** The host previews eight editions and three house mixes on the TV, adds optional expansions and opens **View cards** for descriptions. The deck adjusts as players join. Tap **Deal cards** when everyone is ready.

## TV options

The browser version runs without installing a TV app. For a dedicated launcher, choose your platform.

| Platform | What you need | Setup |
| --- | --- | --- |
| Samsung TV | Tizen 6.5+, Tizen Studio and your Samsung signing certificate | [Download the TV kit](https://c28aa1-rgb.github.io/Game-Night/samsung/GameNightTV.zip) · [Installation guide](tizen/Setup.txt) |
| Apple TV | tvOS 17+, a Mac and Xcode 16+ | [Download the Xcode project](https://c28aa1-rgb.github.io/Game-Night/apple-tv/GameNight-AppleTV.zip) · [Build and install](apple-tv/README.md) |

The native Apple TV app has its own game selection and music options. The table above describes the web library.

## Run locally

Use **Node.js 22.23.4 or a later 22.x release** and npm. The browser bundles are checked in, so you can play most games without a build step or API keys.

```sh
git clone https://github.com/c28aa1-rgb/Game-Night.git
cd Game-Night
npm ci
npm start
```

Open [http://localhost:3000](http://localhost:3000) on the computer running the server. For a phone test, connect both devices to the same network and scan the TV code. You can also enter the computer's local network address on the phone, such as `http://192.168.1.42:3000`. On a phone, `localhost` points to the phone itself.

For development, `npm run dev` restarts the Node server when watched files change. A restart clears rooms held in memory. Rebuild edited browser bundles separately using the [build and test commands](docs/maintainers.md#build-and-test).

### Optional configuration

Copy [`.env.example`](.env.example) to `.env` in the repository root for local overrides. Restart the server after editing it. Keep API keys on the server and out of Git.

| Setting | When to use it |
| --- | --- |
| `PORT` | Change the local port from `3000`. |
| `SPOTIFY_CLIENT_ID` | Enable Hitster sign-in. Register the [callback for your environment](docs/maintainers.md#hitster). The [TV demo](https://c28aa1-rgb.github.io/Game-Night/hitster/tv/?demo=1) works without an account. |
| `YOUTUBE_API_KEY` | Enable Karaoke video search with the YouTube Data API v3. |
| `OPENAI_API_KEY` | Enable additional answer matching in Herd Mentality. The game can group answers locally without a key. |

### When something goes wrong

| Symptom | First check |
| --- | --- |
| The library opens but a room won't start | The site and room server run separately in production. Give the server a moment to wake up and check [server health](https://game-night-qnpb.onrender.com/healthz). |
| The phone can't find a code | Use the current TV code. Restarting the room server or opening a fresh room invalidates old invitations. |
| The local QR code won't connect | Check that the phone can reach the computer's LAN address and port. Guest Wi-Fi may isolate devices. |
| The TV is silent | Interact with the TV page once to allow browser audio, then check the game's sound controls. |

## Working on Game Night

[The registry](games/registry.js) supplies the library cards. [Express and Socket.IO](lib/host.js) share one server, and [the room directory](lib/join.js) routes players to the right game. The [developer guide](docs/maintainers.md) covers the source tree, builds, tests, private player views, game-specific integrations and publishing.

**Deployment has two parts.** Render follows `main` for live rooms and APIs. GitHub Pages serves browser files from `gh-pages`. For a web release, [publish the matching frontend](docs/maintainers.md#publish-a-release) after pushing the source.
