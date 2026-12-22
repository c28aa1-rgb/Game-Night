# Quiplash stage audio

**Late Set** is an original 32-bar swing loop at 120 BPM. It was rendered with FluidSynth and TimGM6mb. It plays continuously across turns and ducks under the host.

The active host lines and all prompt readings were synthesized offline with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) using the `am_puck` voice, slowed to 85% speed with the pitch kept, with light EQ, compression and room reverb, normalized to -15 LUFS. `scripts/quiplash-voice/build.py` renders them from `scripts/quiplash-voice/host-lines.json` and the prompt deck. The game plays local MP3s and never sends player answers to a voice service. Older, unused takes outside the cue list are from Supertonic 3.

Prompt recordings live under `cards/` and use the first 12 hex digits of the SHA-256 digest of the exact UTF-8 prompt. When editing a prompt, replace its recording too and run `npm run build:party`. Read underscores as “blank”. The TV plays only public questions. Players can choose to play a private prompt on their own phone.

After replacing recordings, change the `?host=` tag in `games/party/src/recordings.js` so browsers fetch the new files.

Run `node scripts/smoke-host-voice.cjs` with Playwright to check the web and Samsung builds. The test silences music and effects and measures audio samples during each host cue.

All three games synthesize their short sound effects on the shared screen using Web Audio in `games/party/src/band.js`.
