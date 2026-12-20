# Game Night for Apple TV

The native app includes all 12 games and requires tvOS 17 or later. [Download the Xcode project](https://c28aa1-rgb.github.io/Game-Night/apple-tv/GameNight-AppleTV.zip) on a Mac.

- **Play with phones** in Hitster Concert Classics, Quiplash, Dixit, Secret Hitler, Mafia, Hues & Cues, Wavelength, Chameleon and Herd Mentality. Scan the QR code on the TV. Wavelength uses four phones in two teams.
- **Codenames** uses the Siri Remote to reveal words and pass turns. Only the spymasters should scan the key. Anyone who scans can see it. Check the board number on both phones before showing the board.
- **Draft Night** accepts 2–24 names and splits them into two to four teams. Choose **Add names by phone** and scan the code to paste a list from any phone. Multiple people can contribute. Choose **Done** to close the link. The TV keyboard also works offline.
- **Karaoke** lets you queue four built-in singalongs with timed lyrics. Music plays directly through the TV. YouTube search and phone song requests remain web features.

## Try it on a Mac

1. Install Xcode 16 or newer with the tvOS simulator runtime in Xcode settings under Components. If you have the zip, extract it. If you have the repository, first run `npm ci` and `npm run build:apple-tv` from the repository root and open `_apple-tv/GameNightTV`.
2. Open **GameNight.xcodeproj** in the assembled folder. Select **GameNight** and an Apple TV simulator as the destination. Press **⌘R**.
3. Open Hitster and choose **Play with Siri Remote**. On Simulator use the arrow keys and Return or the simulated remote. The built-in music starts immediately. Use Play/Pause to replay from zero.
4. For a physical Apple TV, connect the Mac and TV to the same network. On the TV open **Settings → Remotes and Devices → Remote App and Devices**. Pair from Xcode’s **Window → Devices and Simulators**, entering the onscreen code. Enable Developer Mode on the TV if prompted.
5. In the app target’s **Signing & Capabilities**, choose your Apple development team and change the bundle identifier to one unique to you. Select the paired Apple TV in Xcode and run. Signing and installation require a Mac. The zip is source, not an App Store or TestFlight installation.

## Music and rooms

The 14 instrumental excerpts in Concert Classics are new arrangements of public-domain works rendered with FluidSynth and TimGM6mb. Years are conventional composition, publication or premiere dates for the pieces, not the dates of these recordings. The opening card is free. In remote mode you try to place the other 13 in order. The app plays the included audio through the Apple TV’s current audio output and needs no network or music account for that mode.

This app does not stream Spotify or access a Spotify library. Premium does not supply a native tvOS playback SDK. See the [Spotify developer policy](https://developer.spotify.com/policy) for restrictions on games.

Phone rooms use Game Night’s existing server and web controllers. The first player usually hosts. The TV displays a QR code pointing to GitHub Pages. Concert Classics rooms additionally require the Render server version with the `concert_tv` event. Deploy the latest main branch on Render before trying that room. Use the Game menu for the same lobby, a fresh room, or the library. The phone host can also assign another host or remove a player.

## Updates

The app checks GitHub Pages when you open or return to the library. Compatible artwork, word banks, recordings and song lists update automatically. If the download fails or tvOS clears its cache, the included content remains available. A game in progress keeps its current files.

For a new native build, the library shows an update notice. Download the latest project above, use the same signing team and bundle identifier, and run it again from Xcode. Apple requires signing for app changes. Free personal team signing can also expire.

When publishing changes, increment CURRENT_PROJECT_VERSION in both configurations for native changes and keep it unchanged for compatible content updates. Run `npm run publish:pages` from a clean checkout of the pushed main branch to publish the manifest, content and project together.

Quiplash host clips use the project's offline Supertonic 3 recordings. See the repository's `hub/public/party/audio/README.md`.

## Developer checks

From the repository root run `node --test games/hitster/concert.test.js`, then `bash apple-tv/Tests/check.sh` with a Swift 5.9+ toolchain. After assembling the project, check the Apple SDK build on a Mac with

```sh
xcodebuild -project _apple-tv/GameNightTV/GameNight.xcodeproj -scheme GameNight -destination 'generic/platform=tvOS Simulator' CODE_SIGNING_ALLOWED=NO build
```
