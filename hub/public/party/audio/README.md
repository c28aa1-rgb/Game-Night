# Quiplash stage audio

**Late Set** is an original 32-bar swing loop at 120 BPM. It was rendered with FluidSynth and TimGM6mb. It plays continuously across turns and ducks under the host.

The active host lines and all prompt readings are voiced by "Ed - Sarcastic Funny Narrator" from the ElevenLabs voice library, using the `eleven_v3` model so the [bracketed] stage directions in `scripts/quiplash-voice/host-lines.json` are performed. `scripts/quiplash-voice/eleven.py` records them (it needs an ElevenLabs key on a paid plan) and only re-records lines whose text changed. The game plays local MP3s and never sends player answers to a voice service. Older, unused takes outside the cue list are from earlier voices.

Prompt recordings live under `cards/` and use the first 12 hex digits of the SHA-256 digest of the exact UTF-8 prompt. When editing a prompt, replace its recording too and run `npm run build:party`. Read underscores as “blank”. The TV plays only public questions. Players can choose to play a private prompt on their own phone.

After replacing recordings, change the `?host=` tag in `games/party/src/recordings.js` so browsers fetch the new files.

Run `node scripts/smoke-host-voice.cjs` with Playwright to check the web and Samsung builds. The test silences music and effects and measures audio samples during each host cue.

All three games synthesize their short sound effects on the shared screen using Web Audio in `games/party/src/band.js`.

`sfx/dice-roll.mp3` (Liar's Dice) is not made by `sfx.py`: it is two rolls cut
from Pixabay's "Dice roll" (pixabay.com/sound-effects/film-special-effects-dice-roll-201898,
Pixabay Content License), joined and loudness-matched with ffmpeg.

`saloon.mp3` (Liar's Dice background music) is a 30-second seamless loop made
with ElevenLabs' sound-effects model (loop on): "Spaghetti western saloon
background music loop: sneaky twangy guitar plucking a minor melody, soft
whistling, walking upright bass, brushed snare and a shaker, slow
mischievous groove, instrumental, low and steady". Loudness-normalised
to -19 LUFS with ffmpeg.

`boogaloo.mp3` (Farkle lobby music) and `sfx/farkle-*.mp3` are made with
ElevenLabs' sound-effects model by `scripts/farkle-sfx.py`, which holds the
descriptions and loudness of each.

Codenames' board music (`games/codenames/static/music/`) is tracks the
site owner downloaded from Pixabay: "Jazz Spy Music" by Tunetank
(`jazz-spy.mp3`), "Secret Double Agent (Spy)" by Alana Jordan
(`double-agent.mp3`) and "Far Nights (Spy)" by Leberch (`far-nights.mp3`), all
loudness-normalised to -18 LUFS.

Mafia's lobby music (`games/mafia/public/music/`) is also tracks the site
owner downloaded from Pixabay: "Noir Alley" by WelbornWorks
(`noir-alley.mp3`), "Film Noir 60 Seconds (Big Band)" by Sonican
(`big-band.mp3`) and "Noir Jazz Detective: Midnight Mystery" by Alex Morgan
(`midnight-mystery.mp3`), all loudness-normalised to -18 LUFS. They play on
the TV's lobby only, in turn, and fade out when the game starts.
