#!/usr/bin/env python3
"""Generate Quiplash's recorded sound effects with ElevenLabs.

Each sound is described in plain words below. Big moments get two takes
(a and b); `pick` chooses which one ships. Raw takes are kept in
scripts/quiplash-voice/.takes/sfx (git-ignored), so a re-run only pays
for sounds whose description changed.

    python3 scripts/quiplash-voice/sfx.py            # generate missing takes, then export
    python3 scripts/quiplash-voice/sfx.py tie empty  # regenerate these
"""
import hashlib
import json
import os
import subprocess
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TAKES = os.path.join(ROOT, 'scripts', 'quiplash-voice', '.takes', 'sfx')
OUT = os.path.join(ROOT, 'hub', 'public', 'party', 'audio', 'sfx')
KEY = os.environ.get('ELEVENLABS_API_KEY', 'set-by-network-secret')

# name: (description, seconds, takes)
SOUNDS = {
    'sweep-crash': ('Massive explosive cymbal crash and thunderous orchestral hit with a huge studio audience roaring and cheering, comedy game show big winner moment', 3.5, 2),
    'intro-1': ('Short upbeat jazzy big band brass sting with a snappy drum fill, late night comedy game show round intro', 3, 2),
    'intro-2': ('Energetic big band brass sting with a fast snare fill and cymbal hit, game show round two intro, bigger and brighter', 3, 2),
    'intro-3': ('Dramatic final round sting, timpani roll building into a huge brass hit and cymbal crash, game show', 4, 2),
    'vs-slam': ('Heavy cinematic punch impact with a fast whoosh, game show versus slam', 1.5, 2),
    'card': ('Quick paper card swoosh landing with a slap on a table', 0.7, 1),
    'win': ('Studio audience bursting into laughter and applause, short and warm', 3, 2),
    'win-sting': ('Short triumphant game show brass ta-da with a rubber stamp thud', 1.6, 2),
    'tie': ('Comedic cartoon spring boing followed by a slide whistle going down', 2, 2),
    'empty': ('Sad trombone, wah wah wah wahhh, comedy fail', 3, 2),
    'crickets': ('Crickets chirping in an awkward silence', 2.5, 1),
    'drumroll': ('Snare drum roll building up in intensity and ending in a cymbal crash', 3, 2),
    'buzzer': ('Loud game show time is up buzzer', 1.2, 1),
    'ding': ('Bright cheerful game show answer locked in ding', 0.8, 1),
    'write': ('Pencils scribbling quickly on paper, then a bright bell ding', 1.6, 1),
    'hurry': ('Tense fast ticking clock with quick alarm beeps, hurry up, game show', 1.6, 1),
    'ooh': ('Studio audience going oooh in surprise', 2, 1),
    'scoreboard': ('Bright game show scoreboard reveal, whoosh into a sparkly chime', 2, 1),
    # Liar's Dice, played on the TV and on each phone as the dice roll.
    'dice-roll': ('Several dice rattled hard inside a leather dice cup for a second, then the cup slammed down and the dice tumbling out and clattering across a wooden table, close up, realistic', 2.6, 2),
    'finale': ('Big band game show finale fanfare with a huge crowd cheering and applauding', 6, 2),
}
# The take that ships, where a sound has two.
PICK = {'dice-roll': 'b'}


def generate(text, seconds, path):
    body = json.dumps({'text': text, 'duration_seconds': seconds, 'prompt_influence': 0.6}).encode()
    request = urllib.request.Request(
        'https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128',
        data=body, headers={'xi-api-key': KEY, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(request, timeout=180) as response:
        data = response.read()
    with open(path, 'wb') as f:
        f.write(data)


def take_path(name, take):
    text, seconds, _ = SOUNDS[name]
    tag = hashlib.sha1((text + str(seconds)).encode()).hexdigest()[:8]
    return os.path.join(TAKES, name + '-' + take + '.' + tag + '.mp3')


def main(args):
    redo = set(args)
    os.makedirs(TAKES, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    for name, (text, seconds, takes) in SOUNDS.items():
        for take in 'ab'[:takes]:
            path = take_path(name, take)
            if name in redo or not os.path.exists(path):
                generate(text, seconds, path)
                print('generated', name, take)
        chosen = take_path(name, PICK.get(name, 'a'))
        # Even loudness across the set; the game sets each sound's level.
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', chosen, '-af',
                        'loudnorm=I=-16:TP=-1,aresample=44100', '-b:a', '128k',
                        os.path.join(OUT, name + '.mp3')], check=True)


if __name__ == '__main__':
    main(sys.argv[1:])
