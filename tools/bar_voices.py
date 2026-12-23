#!/usr/bin/env python3
"""The voices of the drunk friends outside the taverns (public/streetmoments.js, scenes marked bar).

New lines are spoken by flite, the speech engine inside ffmpeg, so nothing leaves this machine; they are slurred
and slowed here. The laughter is cut from the "Haha!" of two recorded lines of the game and layered into a group.
Afrikaans is respelled for flite's English voices. Better: record a line elsewhere, save it over the same
public/assets/voice-bar-*.ogg, and set its "seconds" in soundstage.json. Lines are not made again unless --all.

    python3 tools/bar_voices.py [--all]
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np

ASSETS = Path(__file__).resolve().parent.parent / 'public/assets'
RATE = 44100
# id: text, meaning, language, rating, [(flite voice, respelling, pitch, tempo, seconds late)]
LINES = {
    'bar-bliksem-1': ('Kom ons bliksem mekaar!', "Let's beat each other up!", 'Afrikaans', 'mild', [('awb', 'Kawm awns blixum, muh car!', 0.86, 0.86, 0)]),
    'bar-bliksem-2': ('Kom ons bliksem mekaar!', "Let's beat each other up!", 'Afrikaans', 'mild', [('rms', 'Kawm awns blixum muh car!', 0.95, 0.84, 0)]),
    'bar-bliksem-all': ('KOM ONS BLIKSEM MEKAAR!', "LET'S BEAT EACH OTHER UP!", 'Afrikaans', 'mild', [('awb', 'Kawm awns blixum muh car!', 0.84, 0.85, 0), ('rms', 'Kawm awns blixum muh car!', 0.98, 0.83, 0.06), ('awb', 'Kawm awns blixum muh car!', 1.04, 0.82, 0.11)]),
    'bar-which': ('Stand still! Which one of you must I hit?', '', 'SA English', 'clean', [('rms', 'Stand still! Which one of you, must I hit?', 0.94, 0.86, 0)]),
    'bar-hold': ('Hold my beer. No, wait. Hold ME.', '', 'SA English', 'clean', [('awb', 'Hold my beer. No, wait. Hold, me.', 0.86, 0.85, 0)]),
    'bar-love': ('I love you, my bra. I really love you.', '', 'SA English', 'clean', [('rms', 'I love you, my brah. I really, love you.', 0.9, 0.8, 0)]),
    'bar-wife': ("My wife said ten o'clock. She did not say which day.", '', 'SA English', 'clean', [('awb', "My wife said ten o'clock. She did not say, which day.", 0.88, 0.88, 0)]),
    'bar-last': ('Last one! Last one! Just one more last one!', '', 'SA English', 'clean', [('rms', 'Last one! Last one! Just one more, last one!', 0.95, 0.9, 0)]),
}
# Single laughs in recorded clips: (file, from, to) in seconds.
HA = [('voice-civ-pol-06.ogg', 0.07, 0.25), ('voice-civ-pol-06.ogg', 0.25, 0.72), ('voice-sbu-through-2.ogg', 0.03, 0.18), ('voice-sbu-through-2.ogg', 0.23, 0.62), ('voice-grab-held-1.ogg', 0.08, 0.27), ('voice-civ-pol-06.ogg', 0.25, 0.6)]


def ffmpeg(*args, data=None):
    return subprocess.run(['ffmpeg', '-v', 'error', '-y', *args], input=data, stdout=subprocess.PIPE, check=True).stdout


def read(*source):
    return np.frombuffer(ffmpeg(*source, '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'), np.float32).copy()


def filtered(x, chain):
    return np.frombuffer(ffmpeg('-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-af', chain, '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-', data=x.astype(np.float32).tobytes()), np.float32).copy()


def mix(parts):
    out = np.zeros(max(int(at * RATE) + len(x) for at, x in parts), np.float32)
    for at, x in parts:
        i = int(at * RATE)
        out[i:i + len(x)] += x
    return out


def trim(x):
    loud = np.flatnonzero(np.abs(x) > 0.012 * np.abs(x).max())
    return x[max(0, loud[0] - 600):loud[-1] + 3000]


def spoken(takes):
    parts = []
    for voice, text, pitch, tempo, late in takes:
        path = ASSETS / '.bar-line.txt'
        path.write_text(text)
        try:
            x = read('-f', 'lavfi', '-i', f"flite=voice={voice}:textfile='{path}'")
        finally:
            path.unlink()
        # A slow sway in the pitch, slurred edges, and the thin top taken off the synthetic voice.
        x = filtered(x, f'rubberband=pitch={pitch}:tempo={tempo}:formant=preserved,vibrato=f=0.9:d=0.35,vibrato=f=5.2:d=0.12')
        parts.append((late, x / (np.abs(x).max() + 1e-6)))
    x = filtered(mix(parts), 'highpass=f=110,lowpass=f=4300,equalizer=f=900:t=q:w=1:g=3,acompressor=threshold=0.15:ratio=4:makeup=2,aecho=0.8:0.5:23|41:0.14|0.08')
    return trim(x)


def laugh(seed, people):
    random = np.random.default_rng(seed)
    cuts = []
    for name, a, b in HA:
        x = read('-i', str(ASSETS / name))[int(a * RATE):int(b * RATE)]
        n = int(0.012 * RATE)
        x[:n] *= np.linspace(0, 1, n); x[-3 * n:] *= np.linspace(1, 0, 3 * n)
        cuts.append(x / np.abs(x).max())
    parts = []
    for p in range(people):
        t, base, own = random.uniform(0, 0.45), random.uniform(0.74, 1.08), 2 * (p % 3)
        count = int(random.integers(5, 9))
        for i in range(count):
            # Short ones and a long one to end, each dying away, running down in pitch and breath.
            x = cuts[own + (1 if i == count - 1 else 0)]
            speed = base * (1.08 - 0.03 * i) * random.uniform(0.97, 1.03)
            y = np.interp(np.arange(0, len(x) - 1, speed), np.arange(len(x)), x)
            y = y * np.exp(-np.arange(len(y)) / RATE / (0.3 if i == count - 1 else 0.075))
            parts.append((t, y * (1 - 0.07 * i) * random.uniform(0.5, 0.8)))
            t += (0.17 + 0.012 * i) / base ** 0.5 + random.uniform(0, 0.03)
    return trim(filtered(mix(parts), 'highpass=f=90,acompressor=threshold=0.2:ratio=3:makeup=1.5,aecho=0.8:0.5:31|53:0.16|0.1'))


def save(name, x):
    x = 0.82 * x / np.abs(x).max()
    ffmpeg('-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', '4', str(ASSETS / name), data=x.astype(np.float32).tobytes())
    return round(len(x) / RATE, 2)


def main():
    path = ASSETS / 'soundstage.json'
    manifest = json.loads(path.read_text())
    have = {l['id']: l for l in manifest['lines']}
    def put(id, text, english, language, rating, cue, make):
        file = f'voice-{id}.ogg'
        if id in have and (ASSETS / file).exists() and '--all' not in sys.argv:
            return
        line = dict(id=id, speaker='drunk friend', language=language, rating=rating, cues=[cue], text=text, english=english, audio=True, file=file, seconds=save(file, make()))
        if id in have:
            have[id].update(line)
        else:
            manifest['lines'].append(line)
        print(id, line['seconds'], 's')
    for id, (text, english, language, rating, takes) in LINES.items():
        put(id, text, english, language, rating, 'bar-talk', lambda: spoken(takes))
    for i, people in enumerate((2, 5, 3), 1):
        put(f'bar-laugh-{i}', 'Hahaha!', '', 'laughter', 'clean', 'bar-laugh', lambda: laugh(40 + i, people))
    path.write_text(json.dumps(manifest, ensure_ascii=False, separators=(',', ':')))


main()
