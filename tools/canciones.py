"""Genera public/canciones/*.mp3: melodías de dominio público en sonido de cajita de música.
Uso: python3 tools/canciones.py   (necesita numpy y ffmpeg)"""
import subprocess
from pathlib import Path
import numpy as np

SR = 32000
OUT = Path(__file__).resolve().parent.parent / 'public' / 'canciones'
STEP = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)


def midi(n):
    return 12 * (int(n[-1]) + 1) + STEP[n[0]] + n.count('#') - n.count('b')


def song(beat, melody, chords, transpose=0, tail=3.0):
    """melody: 'nota:tiempos'; chords: 'notas+notas:tiempos', arpegiadas en corcheas suaves."""
    def parse(s):
        t, out = 0.0, []
        for tok in s.replace('|', ' ').split():
            n, d = tok.split(':')
            out.append((t, n, float(d)))
            t += float(d)
        return out, t
    mel, total = parse(melody)
    cho, total2 = parse(chords)
    assert abs(total - total2) < 1e-6, (total, total2)
    x = np.zeros(int((total * beat + tail + 0.3) * SR))

    def pluck(at, note, vol, length):
        f = 440 * 2 ** ((midi(note) + transpose - 69) / 12)
        t = np.arange(int(length * SR)) / SR
        w = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * k) for r, a, k in ((1, 1, 1.7), (2, .28, 3), (3, .07, 6), (5.4, .03, 14)))
        w *= np.minimum(1, t / .006) * np.minimum(1, (length - t) / .2)
        i = int(at * SR)
        n = min(len(w), len(x) - i)
        x[i:i + n] += vol * w[:n]
    for t, n, d in mel:
        if n != 'R':
            pluck(.15 + t * beat, n, 1, 3)
    for t, n, d in cho:
        if n != 'R':
            ns = n.split('+')
            for k in range(int(d)):
                pluck(.15 + (t + k) * beat, ns[k % len(ns)], .33, 2.6)
    # Un poco de sala
    for ms, g in ((97, .22), (173, .15), (263, .1)):
        k = int(ms * SR / 1000)
        x[k:] += g * x[:-k]
    return x


def noise(seconds, level, cut, seed):
    """Ruido filtrado con una envolvente periódica: el final empalma con el principio."""
    n = int(seconds * SR)
    spec = np.fft.rfft(np.random.default_rng(seed).normal(size=n))
    f = np.fft.rfftfreq(n, 1 / SR)
    x = np.fft.irfft(spec / (1 + (f / cut) ** 2) ** .75 * (f > 60), n)
    return x / x.std() * level(np.arange(n) / SR)


def export(name, x, peak):
    x = x / np.abs(x).max() * peak
    OUT.mkdir(parents=True, exist_ok=True)
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1',
                    '-c:a', 'libmp3lame', '-b:a', '56k', str(OUT / f'{name}.mp3')], input=(x * 32767).astype('<i2').tobytes(), check=True)


C, F, G, G7 = 'C4+G4+E4+G4', 'C4+A4+F4+A4', 'B3+G4+D4+G4', 'B3+G4+F4+G4'

a = 'C5:1 C5:1 G5:1 G5:1 A5:1 A5:1 G5:2 F5:1 F5:1 E5:1 E5:1 D5:1 D5:1 C5:2'
b = 'G5:1 G5:1 F5:1 F5:1 E5:1 E5:1 D5:2'
ca, cb = f'{C}:4 F3+C4+A3+C4:2 {C}:2 F3+C4+A3+C4:2 {C}:2 {G7}:2 {C}:2', f'{C}:2 F3+C4+A3+C4:2 {C}:2 {G7}:2'
export('estrellita', song(.68, f'{a} {b} {b} {a}', f'{ca} {cb} {cb} {ca}'), .5)

c3, f3, g3 = 'C4+E4+G4', 'C4+F4+A4', 'B3+F4+G4'
export('brahms', song(.72, '''E5:.5 E5:.5 | G5:1.5 E5:.5 E5:1 | G5:2 E5:.5 G5:.5 | C6:1 B5:1.5 A5:.5 | A5:1 G5:1 D5:.5 E5:.5
    | F5:1 D5:1 D5:.5 E5:.5 | F5:2 D5:.5 F5:.5 | B5:.5 A5:.5 G5:1 B5:1 | C6:2 C5:.5 C5:.5
    | C6:2 A5:.5 F5:.5 | G5:2 E5:.5 C5:.5 | F5:1 G5:1 A5:1 | G5:2 C5:.5 C5:.5
    | C6:2 A5:.5 F5:.5 | G5:2 E5:.5 C5:.5 | F5:1 E5:1 D5:1 | C5:3''',
    f'R:1 {c3}:3 {c3}:3 {c3}:3 {c3}:3 {g3}:3 {g3}:3 {g3}:3 {c3}:3 {f3}:3 {c3}:3 {g3}:3 {c3}:3 {f3}:3 {c3}:3 {g3}:3 {c3}:3'), .5)

m = '''C5:1 D5:1 E5:1 C5:1 C5:1 D5:1 E5:1 C5:1 E5:1 F5:1 G5:2 E5:1 F5:1 G5:2
    G5:.5 A5:.5 G5:.5 F5:.5 E5:1 C5:1 G5:.5 A5:.5 G5:.5 F5:.5 E5:1 C5:1 C5:1 G4:1 C5:2 C5:1 G4:1 C5:2'''
export('martinillo', song(.72, f'{m} {m}', ' '.join(['C4+G3+E4+G3:4'] * 16)), .5)

canon = 'D4+F#4+A4+F#4:4 A3+E4+A4+E4:4 B3+D4+F#4+D4:4 F#3+C#4+F#4+C#4:4 G3+B3+D4+B3:4 D3+A3+D4+A3:4 G3+B3+D4+B3:4 A3+C#4+E4+C#4:4'
v1 = 'F#5:4 E5:4 D5:4 C#5:4 B4:4 A4:4 B4:4 C#5:4'
v2 = 'D5:2 F#5:2 C#5:2 E5:2 B4:2 D5:2 A4:2 C#5:2 G4:2 B4:2 F#4:2 A4:2 G4:2 B4:2 A4:2 C#5:2'
v3 = 'D5:1 F#5:1 A5:1 F#5:1 C#5:1 E5:1 A5:1 E5:1 B4:1 D5:1 F#5:1 D5:1 A4:1 C#5:1 F#5:1 C#5:1 G4:1 B4:1 D5:1 B4:1 F#4:1 A4:1 D5:1 A4:1 G4:1 B4:1 D5:1 B4:1 A4:1 C#5:1 E5:1 C#5:1'
export('canon', song(.46, f'{v1} {v2} {v3} {v1} D5:4', f'{canon} {canon} {canon} {canon} D3+A3+D4+A3:4'), .5)

wave = lambda T, lo: lambda t: lo + (1 - lo) * (.5 - .5 * np.cos(2 * np.pi * t / T)) ** 1.6
export('olas', noise(60, wave(10, .1), 500, 1), .5)
export('ruido', noise(60, lambda t: np.sin(np.pi / 2 * np.minimum(1, np.minimum(t, 60 - t) / 1.5)), 900, 2), .4)
