"""Trims the recordings in CLIPS and packs them into one file for the game.

    python audio/make_sounds.py <folder with the recordings, named <number>.wav>

Needs numpy, scipy, soundfile and ffmpeg. The recordings are CC0 clips from the FSD50K dataset, and each number is
also the clip's number on freesound.org. docs/LICENSES.md lists the authors. Get one from
https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/clips/dev/<number>.wav (or /clips/eval/).

Writes public/assets/sounds.mp3, and src/game/core/soundClips.json with the place of every clip.
"""
import json
import math
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

RATE = 44100
GAP = 0.15
ROOT = Path(__file__).resolve().parent.parent

# Loops: number, from, to, lowest frequency kept. The end fades into the start, so nobody hears a join.
LOOPS = {
    'rain': ('398741', 1.2, 9.8, 180),
    'carRain': ('369492', 1.0, 14.0, 150),
    'sea': ('376796', 0.4, 27.0, 110),
    'city': ('212146', 1.0, 15.0, 60),
    'idle': ('401550', 0.1, 3.0, 22),
    'revs': ('401547', 0.1, 2.7, 30),
    'motor': ('386793', 0.5, 8.5, 60),
    'skid': ('178889', 0.3, 6.9, 200),
    'torrent': ('395105', 2.0, 10.0, 100),
    'canal': ('184622', 2.0, 10.0, 50),
    'hinge': ('399453', 0.15, 3.1, 100),
}
# Single sounds, each with one or more takes: number, from, to, lowest frequency kept.
SHOTS = {
    'boot': [('405112', t - 0.03, t + 0.5, 70) for t in (0.14, 1.15, 2.2, 3.16, 4.39, 6.52, 7.35, 8.8)],
    'bootRun': [('392483', t - 0.015, t + 0.235, 70) for t in (0.27, 0.56, 0.8, 1.07, 1.31, 1.57, 1.83, 2.1, 2.34)],
    'concrete': [('431902', t - 0.03, t + 0.35, 90) for t in (1.16, 1.71, 2.23, 2.79, 3.33)],
    'wet': [('404472', t - 0.05, t + 0.3, 500) for t in (0.27, 0.87, 1.51, 1.98, 3.09, 3.62, 4.72, 5.26)],
    'doorOpen': [('387983', 0.28, 1.3, 50)],
    'doorClose': [('387983', 2.72, 3.3, 40), ('404300', 4.7, 5.3, 40)],
    'carStart': [('401554', 0.05, 2.5, 25)],
    'crash': [('346299', 3.55, 6.4, 35)],
    'knock': [('340494', t - 0.02, t + 0.32, 50) for t in (0.12, 0.5, 0.83, 1.18)],
    'glass': [('389804', 0.28, 0.98, 200)],
    'gun': [('427592', 0.1, 1.7, 35)],
    'fall': [('346692', 0.42, 1.2, 40), ('346694', 0.4, 1.2, 40)],
    'cloth': [('208689', 2.9, 3.5, 150), ('208689', 7.85, 8.5, 150)],
    'ratchet': [('193058', 0.06, 0.45, 300)],
    'chain': [('402298', 1.0, 1.6, 700)],
    'paper': [('332112', 0.5, 1.6, 200), ('398898', 0.1, 1.0, 200), ('332112', 2.88, 3.45, 200)],
    'shutter': [('403069', 0.03, 0.31, 200)],
    'tap': [('317851', t - 0.02, t + 0.14, 300) for t in (0.4, 1.72, 2.28, 6.25)],
    'drip': [('389693', t - 0.02, t + 0.25, 250) for t in (1.57, 4.42, 5.96, 7.42, 8.88)],
    'latch': [('399449', 0.2, 2.2, 45)],
    'pulley': [('386173', 0.02, 0.8, 200)],
    'horn': [('99630', 0.05, 7.9, 80)],
    'bell': [('353233', 0.1, 4.2, 300)],
    'thunder': [('414064', 0.4, 13.0, 30), ('434352', 16.8, 25.5, 30)],
    'slosh': [('350755', 0.1, 3.7, 90), ('350755', 3.8, 7.3, 90), ('350755', 9.1, 12.2, 90)],
    'boom': [('430977', 0.0, 4.5, 28)],
    'pizzicato': [('372715', 0.02, 2.6, 60)],
    # Middle C, D, E, G and A.
    'piano': [('392398', 0.45, 3.7, 80), ('392402', 0.08, 3.0, 80), ('392403', 0.19, 2.25, 80), ('95332', 0.0, 2.35, 80), ('392396', 0.09, 2.2, 80)],
}

# These were recorded close to the floor and are dull, so their higher part is raised by this much.
BRIGHTER = {'boot': 5, 'bootRun': 2.5, 'concrete': 1}

clips = Path(sys.argv[1])


def cut(number: str, start: float, end: float, low: float) -> np.ndarray:
    sound, rate = sf.read(clips / f'{number}.wav')
    if sound.ndim > 1:
        sound = sound.mean(1)
    if rate != RATE:
        k = math.gcd(rate, RATE)
        sound = signal.resample_poly(sound, RATE // k, rate // k)
    sound = signal.sosfilt(signal.butter(2, low, 'highpass', fs=RATE, output='sos'), sound)
    return sound[max(0, int(start * RATE)):int(end * RATE)].copy()


def loop(*clip) -> tuple[np.ndarray, float]:
    sound = cut(*clip)
    blend = int(min(1.0, len(sound) / RATE * 0.2) * RATE)
    up = np.sin(np.linspace(0, np.pi / 2, blend))
    body = sound[blend:].copy()
    body[-blend:] = body[-blend:] * up[::-1] + sound[:blend] * up
    body *= 0.1 / np.sqrt((body**2).mean())
    # Sharp peaks are rounded off, so nothing leaps out of a loop.
    body = np.tanh(body / 0.6) * 0.6
    pad = int(0.1 * RATE)
    return np.concatenate([body[-pad:], body, body[:pad]]), len(body) / RATE


def shot(clip, brighter: float) -> np.ndarray:
    sound = cut(*clip)
    sound += brighter * signal.sosfilt(signal.butter(1, 700, 'highpass', fs=RATE, output='sos'), sound)
    rise, fall = int(0.004 * RATE), int(min(0.8, len(sound) / RATE * 0.35) * RATE)
    sound[:rise] *= np.linspace(0, 1, rise)
    sound[-fall:] *= np.cos(np.linspace(0, np.pi / 2, fall)) ** 2
    return sound * 0.8 / np.abs(sound).max()


# The first thing in the file is a click. The game looks for it, because browsers add different amounts of silence.
MARK = 0.05
parts = [np.zeros(int(0.25 * RATE))]
parts[0][int(MARK * RATE):int(MARK * RATE) + 40] = 0.9
at = 0.25
places: dict = {'mark': MARK, 'loops': {}, 'shots': {}}
for name, clip in LOOPS.items():
    sound, seconds = loop(*clip)
    places['loops'][name] = [round(at + 0.1, 4), round(seconds, 4)]
    parts += [sound, np.zeros(int(GAP * RATE))]
    at = sum(map(len, parts)) / RATE
for name, takes in SHOTS.items():
    places['shots'][name] = []
    for take in takes:
        sound = shot(take, BRIGHTER.get(name, 0))
        places['shots'][name].append([round(at, 4), round(len(sound) / RATE, 4)])
        parts += [sound, np.zeros(int(GAP * RATE))]
        at = sum(map(len, parts)) / RATE
places['seconds'] = round(at, 2)

out = ROOT / 'public/assets/sounds.mp3'
with tempfile.TemporaryDirectory() as folder:
    wav = Path(folder) / 'all.wav'
    sf.write(wav, np.concatenate(parts), RATE, subtype='PCM_16')
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', wav, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '128k', out], check=True)
(ROOT / 'src/game/core/soundClips.json').write_text(json.dumps(places, indent=1) + '\n', encoding='utf8')
print(f'{at:.0f} seconds, {out.stat().st_size / 1e6:.2f} MB')
