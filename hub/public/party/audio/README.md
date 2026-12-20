# Quiplash stage audio

**Late Set** is an original 32-bar swing loop at 120 BPM. It was rendered with FluidSynth and TimGM6mb. The encore enters at the bridge, 32 seconds in.

The other MP3s are original host lines synthesized offline with [Supertonic 3](https://github.com/supertone-inc/supertonic) (M1) through sherpa-onnx, with timing, pitch and dynamics edited for each cue. The app plays these fixed recordings. It never sends player answers to a voice service or downloads a model.

All three games synthesize their short sound effects on the shared screen using Web Audio in `games/party/src/band.js`.
