# Game Night for Apple TV

This first native build targets tvOS 17 or later. It includes Hitster Concert Classics, Quiplash, Dixit and Secret Hitler. Your existing website and Samsung launcher stay separate.

## Try it on a Mac

1. Install Xcode 16 or newer with the tvOS simulator runtime in Xcode settings under Components. If you have the zip, extract it. If you have the repository, first run `npm ci` and `npm run build:apple-tv` from the repository root and open `_apple-tv/GameNightTV`.
2. Open **GameNight.xcodeproj** in the assembled folder. Select **GameNight** and an Apple TV simulator as the destination. Press **⌘R**.
3. Open Hitster and choose **Play with Siri Remote**. On Simulator use the arrow keys and Return or the simulated remote. The built-in music starts immediately. Use Play/Pause to replay from zero.
4. For a physical Apple TV, connect the Mac and TV to the same network. On the TV open **Settings → Remotes and Devices → Remote App and Devices**. Pair from Xcode’s **Window → Devices and Simulators**, entering the onscreen code. Enable Developer Mode on the TV if prompted.
5. In the app target’s **Signing & Capabilities**, choose your Apple development team and change the bundle identifier to one unique to you. Select the paired Apple TV in Xcode and run. Signing and installation require a Mac. The zip is source, not an App Store or TestFlight installation.

## Music and rooms

The 14 instrumental excerpts in Concert Classics are new arrangements of public-domain works rendered with FluidSynth and TimGM6mb. Years are conventional composition, publication or premiere dates for the pieces, not the dates of these recordings. The opening card is free. In remote mode you try to place the other 13 in order. The app plays the included audio through the Apple TV’s current audio output and needs no network or music account for that mode.

This app does not stream Spotify or access a Spotify library. Premium does not supply a native tvOS playback SDK. See the [Spotify developer policy](https://developer.spotify.com/policy) for restrictions on games.

Phone rooms use Game Night’s existing server and web controllers. The first phone hosts. The TV displays a QR code pointing to GitHub Pages. Concert Classics rooms additionally require the Render server version with the `concert_tv` event. The other three games use the existing server. Use the Game menu for the same lobby, a fresh room, or the library. The phone host can also assign another host or remove a player.

The Apple TV project bundles the covers, paintings, host clips and music. Changes to Swift or packaged media require a new build. Quiplash host clips use the project's offline Supertonic 3 recordings. See the repository's `hub/public/party/audio/README.md`.

## Developer checks

From the repository root run `node --test games/hitster/concert.test.js`, then `bash apple-tv/Tests/check.sh` with a Swift 5.9+ toolchain. After assembling the project, check the Apple SDK build on a Mac with

```sh
xcodebuild -project _apple-tv/GameNightTV/GameNight.xcodeproj -scheme GameNight -destination 'generic/platform=tvOS Simulator' CODE_SIGNING_ALLOWED=NO build
```
