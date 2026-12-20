# Quiplash stage audio

**Late Set** is an original 32-bar swing loop at 120 BPM. It was rendered with FluidSynth and TimGM6mb. It plays continuously across turns and ducks under the host.

The other MP3s are original host lines synthesized offline with [Supertonic 3](https://github.com/supertone-inc/supertonic) (M1) through sherpa-onnx, with timing, pitch and dynamics edited for each cue. The app plays these fixed recordings. It never sends player answers to a voice service or downloads a model.

Prompt recordings live under `cards/` and use the first 12 hex digits of the SHA-256 digest of the exact UTF-8 prompt. When editing a prompt, replace its recording too. Read underscores as “blank”. The shared display gets the filename only once the question is public.

All three games synthesize their short sound effects on the shared screen using Web Audio in `games/party/src/band.js`.
