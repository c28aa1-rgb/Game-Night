#!/usr/bin/env python3
"""Generate Farkle's recorded sounds with ElevenLabs.

Existing files are kept, so a re-run only pays for what is missing. Name a
sound to make it again:

    python3 scripts/farkle-sfx.py
    python3 scripts/farkle-sfx.py farkle-bank
"""
import json
import os
import subprocess
import sys
import tempfile
import urllib.request

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'hub', 'public', 'party', 'audio')
KEY = os.environ.get('ELEVENLABS_API_KEY', 'set-by-network-secret')

# file: (description, seconds, loop, loudness)
SOUNDS = {
    'boogaloo': ('Retro 1960s boogaloo lounge background music loop: punchy Hammond organ riff, clean surf guitar, '
                 'bouncy electric bass, bongos and handclaps, playful bowling alley groove, instrumental, steady', 30, True, -19),
    'sfx/farkle-throw': ('A handful of six wooden dice thrown across a wooden table, tumbling, clattering and quickly settling, '
                         'close microphone, dry, no music', 1.6, False, -16),
    'sfx/farkle-lose': ('Comedic cartoon fail: muted trumpet wah-wah falling down, then a dull thud, short', 2.2, False, -17),
    'sfx/farkle-bank': ('Bright retro arcade cash register cha-ching with a quick rising vibraphone flourish', 1.5, False, -17),
    'sfx/farkle-hot': ('Quick fiery whoosh rising into a punchy brass stab and sparkling cymbal, retro game show', 1.8, False, -16),
    'sfx/farkle-last': ('Urgent retro game show final round sting, bongo roll into two punchy brass hits', 2.5, False, -16),
    'sfx/farkle-win': ('Triumphant 1960s big band boogaloo victory fanfare with handclaps and a cymbal crash ending', 5, False, -16),
}


def make(name, redo):
    text, seconds, loop, loudness = SOUNDS[name]
    target = os.path.join(OUT, name + '.mp3')
    if os.path.exists(target) and not redo:
        return
    body = {'text': text, 'duration_seconds': seconds, 'prompt_influence': .5, 'loop': loop, 'model_id': 'eleven_text_to_sound_v2'}
    request = urllib.request.Request('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128',
                                     data=json.dumps(body).encode(), headers={'xi-api-key': KEY, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(request, timeout=180) as response, tempfile.NamedTemporaryFile(suffix='.mp3') as raw:
        raw.write(response.read())
        raw.flush()
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', raw.name, '-af', 'loudnorm=I=%d:TP=-1,aresample=44100' % loudness,
                        '-b:a', '128k', target], check=True)
    print('generated', name)


for sound in SOUNDS:
    make(sound, sound.split('/')[-1] in sys.argv[1:])
