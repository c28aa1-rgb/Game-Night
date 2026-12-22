#!/usr/bin/env python3
"""Record Quiplash's host lines and prompt readings with ElevenLabs.

Voice: "Ed - Sarcastic Funny Narrator" from the ElevenLabs voice library,
with the eleven_v3 model so [bracketed] stage directions are performed.

The API key is never stored here. In a Claude Code cloud session it is a
network secret added to requests to api.elevenlabs.io; elsewhere, set
ELEVENLABS_API_KEY.

    python3 scripts/quiplash-voice/eleven.py               # host lines missing a take
    python3 scripts/quiplash-voice/eleven.py win1 ten-b    # redo these lines
    python3 scripts/quiplash-voice/eleven.py --prompts     # prompt readings too
    python3 scripts/quiplash-voice/eleven.py --force       # redo everything

Raw takes are kept in scripts/quiplash-voice/.takes (git-ignored) so a
re-run only pays for lines that changed.
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
HERE = os.path.join(ROOT, 'scripts', 'quiplash-voice')
AUDIO = os.path.join(ROOT, 'hub', 'public', 'party', 'audio')
TAKES = os.path.join(HERE, '.takes')
VOICE = '3IwIPyXc0WRkgKBE8KXP'
MODEL = 'eleven_v3'
KEY = os.environ.get('ELEVENLABS_API_KEY', 'set-by-network-secret')
# Light clean-up only: the voice is already studio quality.
FX = 'highpass=f=70,loudnorm=I=-15:TP=-1.5,aresample=44100'


def prompt_text(card):
    text = re.sub(r'_{2,}', 'blank', card)
    return re.sub('[“”"]', '', text).replace('’', "'")


def speak(text, raw):
    body = json.dumps({'text': text, 'model_id': MODEL}).encode()
    request = urllib.request.Request(
        'https://api.elevenlabs.io/v1/text-to-speech/' + VOICE + '?output_format=mp3_44100_128',
        data=body, headers={'xi-api-key': KEY, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(request, timeout=120) as response:
        data = response.read()
    with open(raw, 'wb') as f:
        f.write(data)


def main(args):
    force = '--force' in args
    names = [a for a in args if not a.startswith('--')]
    with open(os.path.join(HERE, 'host-lines.json')) as f:
        jobs = [(name + '.mp3', text) for name, text in json.load(f).items()]
    if '--prompts' in args:
        with open(os.path.join(ROOT, 'games', 'quiplash', 'prompts.json')) as f:
            for cards in json.load(f).values():
                for card in cards:
                    digest = hashlib.sha256(card.encode()).hexdigest()[:12]
                    jobs.append(('cards/' + digest + '.mp3', prompt_text(card)))
    if names:
        jobs = [job for job in jobs if job[0][:-4] in names]
    os.makedirs(os.path.join(TAKES, 'cards'), exist_ok=True)
    spent = 0
    for name, text in jobs:
        # Re-record when the text changes: the take's file name carries a hash of it.
        tag = hashlib.sha1((VOICE + MODEL + text).encode()).hexdigest()[:8]
        raw = os.path.join(TAKES, name[:-4] + '.' + tag + '.mp3')
        if force or names or not os.path.exists(raw):
            speak(text, raw)
            spent += len(text)
            print('recorded', name, '|', text)
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', raw, '-af', FX, '-ac', '1',
                        '-b:a', '96k', os.path.join(AUDIO, name)], check=True)
    print('about', spent, 'characters used')


if __name__ == '__main__':
    main(sys.argv[1:])
