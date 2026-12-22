"""
Renders the Quiplash host lines and prompt cards with the Kokoro am_puck voice.

    pip install sherpa-onnx soundfile
    curl -LO https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2
    tar xjf kokoro-multi-lang-v1_0.tar.bz2
    python3 scripts/quiplash-voice/build.py path/to/kokoro-multi-lang-v1_0 [host|cards]

Host lines come from host-lines.json; cards come from games/quiplash/prompts.json
and are named by the first 12 hex digits of the prompt's SHA-256. Needs ffmpeg.

Kokoro skips any word missing from its lexicon without an error, so the build
stops if one appears. Add it to extra-lexicon.txt or spell it out in norm().
"""
import hashlib, json, os, re, subprocess, sys, tempfile

import sherpa_onnx
import soundfile as sf

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
AUDIO = os.path.join(ROOT, 'hub', 'public', 'party', 'audio')
VOICE = 18  # am_puck
NUMBERS = {'206': 'two oh six', '100': 'a hundred', '4': 'four', '12': 'twelve'}
# Slowed to 85% after synthesis (pitch kept): the raw pace was too quick.
FX = ('rubberband=tempo=0.85:transients=smooth:formant=preserved,adelay=80,apad=pad_dur=0.3,highpass=f=90,equalizer=f=250:t=q:w=1:g=-2,'
      'equalizer=f=3500:t=q:w=1:g=3,acompressor=threshold=-20dB:ratio=4:attack=5:release=80:makeup=4,'
      'aecho=0.8:0.5:28|47:0.12|0.08,loudnorm=I=-15:TP=-1.5,aresample=24000')


def norm(text):
    text = re.sub(r'(\w) “', r'\1, “', text)  # pause before quoted speech
    text = re.sub(r'_{2,}', 'blank', text)
    text = re.sub('[“”"]', '', text).replace('’', "'")
    text = re.sub(r'\b(\d+)\b', lambda m: NUMBERS[m.group(1)], text)
    return text.replace('TV', 'T.V.').replace('GPS', 'G.P.S.').replace('p.m.', 'P.M.')


def main():
    model = sys.argv[1]
    only = sys.argv[2] if len(sys.argv) > 2 else None
    # US only. Listed after it, the UK lexicon overrides it with non-rhotic vowels.
    lexicons = [os.path.join(model, 'lexicon-us-en.txt'),
                os.path.join(HERE, 'extra-lexicon.txt')]
    known = set()
    for path in lexicons:
        with open(path, encoding='utf-8') as f:
            known.update(line.split(' ', 1)[0].lower() for line in f)

    jobs = []
    if only in (None, 'host'):
        with open(os.path.join(HERE, 'host-lines.json'), encoding='utf-8') as f:
            jobs += [(name + '.mp3', norm(text), 1.08) for name, text in json.load(f).items()]
    if only in (None, 'cards'):
        with open(os.path.join(ROOT, 'games', 'quiplash', 'prompts.json'), encoding='utf-8') as f:
            for cards in json.load(f).values():
                for card in cards:
                    digest = hashlib.sha256(card.encode()).hexdigest()[:12]
                    jobs.append(('cards/' + digest + '.mp3', norm(card), 1.04))

    missing = sorted({w for _, text, _ in jobs for w in re.findall(r"[a-zé]+(?:'[a-z]+)?", text.lower())} - known)
    if missing:
        sys.exit('Not in the lexicon: ' + ', '.join(missing))

    tts = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(
        kokoro=sherpa_onnx.OfflineTtsKokoroModelConfig(
            model=os.path.join(model, 'model.onnx'), voices=os.path.join(model, 'voices.bin'),
            tokens=os.path.join(model, 'tokens.txt'), data_dir=os.path.join(model, 'espeak-ng-data'),
            lexicon=','.join(lexicons), lang='en-us'),
        num_threads=os.cpu_count() or 4)))

    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, 'line.wav')
        for name, text, speed in jobs:
            audio = tts.generate(text, sid=VOICE, speed=speed)
            sf.write(wav, audio.samples, audio.sample_rate)
            subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', wav, '-af', FX, '-ac', '1',
                            '-b:a', '64k', os.path.join(AUDIO, name)], check=True)
            print(name, '|', text)


if __name__ == '__main__':
    main()
