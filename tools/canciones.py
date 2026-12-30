"""Genera public/canciones/*.mp3: melodías de dominio público en sonido de cajita de música.
Uso: python3 tools/canciones.py [nombres]   (necesita numpy y ffmpeg)"""
import subprocess
import sys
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
    if sys.argv[1:] and name not in sys.argv[1:]:
        return
    x = x / np.abs(x).max() * peak
    OUT.mkdir(parents=True, exist_ok=True)
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1',
                    '-c:a', 'libmp3lame', '-b:a', '56k', str(OUT / f'{name}.mp3')], input=(x * 32767).astype('<i2').tobytes(), check=True)


SCORES = {}


def tune(name, beat, melody, chords, transpose=0):
    SCORES[name] = melody, chords, transpose
    export(name, song(beat, melody, chords, transpose), .5)


C, F, G, G7 = 'C4+G4+E4+G4', 'C4+A4+F4+A4', 'B3+G4+D4+G4', 'B3+G4+F4+G4'

a = 'C5:1 C5:1 G5:1 G5:1 A5:1 A5:1 G5:2 F5:1 F5:1 E5:1 E5:1 D5:1 D5:1 C5:2'
b = 'G5:1 G5:1 F5:1 F5:1 E5:1 E5:1 D5:2'
ca, cb = f'{C}:4 F3+C4+A3+C4:2 {C}:2 F3+C4+A3+C4:2 {C}:2 {G7}:2 {C}:2', f'{C}:2 F3+C4+A3+C4:2 {C}:2 {G7}:2'
tune('estrellita', .68, f'{a} {b} {b} {a}', f'{ca} {cb} {cb} {ca}')

c3, f3, g3 = 'C4+E4+G4', 'C4+F4+A4', 'B3+F4+G4'
tune('brahms', .72, '''E5:.5 E5:.5 | G5:1.5 E5:.5 E5:1 | G5:2 E5:.5 G5:.5 | C6:1 B5:1.5 A5:.5 | A5:1 G5:1 D5:.5 E5:.5
    | F5:1 D5:1 D5:.5 E5:.5 | F5:2 D5:.5 F5:.5 | B5:.5 A5:.5 G5:1 B5:1 | C6:2 C5:.5 C5:.5
    | C6:2 A5:.5 F5:.5 | G5:2 E5:.5 C5:.5 | F5:1 G5:1 A5:1 | G5:2 C5:.5 C5:.5
    | C6:2 A5:.5 F5:.5 | G5:2 E5:.5 C5:.5 | F5:1 E5:1 D5:1 | C5:3''',
    f'R:1 {c3}:3 {c3}:3 {c3}:3 {c3}:3 {g3}:3 {g3}:3 {g3}:3 {c3}:3 {f3}:3 {c3}:3 {g3}:3 {c3}:3 {f3}:3 {c3}:3 {g3}:3 {c3}:3')

m = '''C5:1 D5:1 E5:1 C5:1 C5:1 D5:1 E5:1 C5:1 E5:1 F5:1 G5:2 E5:1 F5:1 G5:2
    G5:.5 A5:.5 G5:.5 F5:.5 E5:1 C5:1 G5:.5 A5:.5 G5:.5 F5:.5 E5:1 C5:1 C5:1 G4:1 C5:2 C5:1 G4:1 C5:2'''
tune('martinillo', .72, f'{m} {m}', ' '.join(['C4+G3+E4+G3:4'] * 16))

canon = 'D4+F#4+A4+F#4:4 A3+E4+A4+E4:4 B3+D4+F#4+D4:4 F#3+C#4+F#4+C#4:4 G3+B3+D4+B3:4 D3+A3+D4+A3:4 G3+B3+D4+B3:4 A3+C#4+E4+C#4:4'
v1 = 'F#5:4 E5:4 D5:4 C#5:4 B4:4 A4:4 B4:4 C#5:4'
v2 = 'D5:2 F#5:2 C#5:2 E5:2 B4:2 D5:2 A4:2 C#5:2 G4:2 B4:2 F#4:2 A4:2 G4:2 B4:2 A4:2 C#5:2'
v3 = 'D5:1 F#5:1 A5:1 F#5:1 C#5:1 E5:1 A5:1 E5:1 B4:1 D5:1 F#5:1 D5:1 A4:1 C#5:1 F#5:1 C#5:1 G4:1 B4:1 D5:1 B4:1 F#4:1 A4:1 D5:1 A4:1 G4:1 B4:1 D5:1 B4:1 A4:1 C#5:1 E5:1 C#5:1'
tune('canon', .46, f'{v1} {v2} {v3} {v1} D5:4', f'{canon} {canon} {canon} {canon} D3+A3+D4+A3:4')

wave = lambda T, lo: lambda t: lo + (1 - lo) * (.5 - .5 * np.cos(2 * np.pi * t / T)) ** 1.6
export('olas', noise(60, wave(10, .1), 500, 1), .5)
export('ruido', noise(60, lambda t: np.sin(np.pi / 2 * np.minimum(1, np.minimum(t, 60 - t) / 1.5)), 900, 2), .4)

# Melodías tradicionales y clásicas
C2, G2 = 'C4+E4+G4+E4', 'B3+F4+G4+F4'
m = 'E5:1 D5:1 C5:1 D5:1 E5:1 E5:1 E5:2 D5:1 D5:1 D5:2 E5:1 G5:1 G5:2 E5:1 D5:1 C5:1 D5:1 E5:1 E5:1 E5:1 E5:1 D5:1 D5:1 E5:1 D5:1 C5:4'
tune('corderito', .68, f'{m} {m}', ' '.join([f'{C2}:8 {G2}:4 {C2}:4 {C2}:8 {G2}:4 {C2}:4'] * 2))

m = '''C5:3 C5:3 C5:2 D5:1 E5:3 E5:2 D5:1 E5:2 F5:1 G5:6
    C6:1 C6:1 C6:1 G5:1 G5:1 G5:1 E5:1 E5:1 E5:1 C5:1 C5:1 C5:1 G5:2 F5:1 E5:2 D5:1 C5:6'''
tune('rema', .36, f'{m} {m}', ' '.join([f'{c3}:36 {g3}:6 {c3}:6'] * 2))

m1 = 'E5:1 E5:1 F5:1 G5:1 G5:1 F5:1 E5:1 D5:1 C5:1 C5:1 D5:1 E5:1'
m2 = 'D5:1 D5:1 E5:1 C5:1 D5:1 E5:.5 F5:.5 E5:1 C5:1 D5:1 E5:.5 F5:.5 E5:1 D5:1 C5:1 D5:1 G4:2'
c1, c2 = f'{C2}:4 {G2}:4 {C2}:4', f'{G2}:2 {C2}:2'
tune('alegria', .66, f'{m1} E5:1.5 D5:.5 D5:2 {m1} D5:1.5 C5:.5 C5:2 {m2} {m1} D5:1.5 C5:.5 C5:2',
    f'{c1} {G2}:4 {c1} {c2} {c2} {c2} {G2}:8 {c1} {c2}')

am, gm, e7, cm = 'A3+C4+E4', 'G3+B3+D4', 'E3+G#3+B3', 'C4+E4+G4'
g1 = 'C5:2 D5:1 E5:1.5 F5:.5 E5:1 D5:2 B4:1 G4:1.5 A4:.5 B4:1'
g2, g3_ = 'C5:2 A4:1 A4:1.5 G#4:.5 A4:1 B4:2 G#4:1 E4:3', 'C5:1.5 B4:.5 A4:1 G#4:1.5 F#4:.5 G#4:1 A4:6'
g4 = 'G5:3 G5:1.5 F#5:.5 E5:1 D5:2 B4:1 G4:1.5 A4:.5 B4:1'
tune('greensleeves', .44, f'{g1} {g2} {g1} {g3_} {g4} {g2} {g4} {g3_}',
    ' '.join([f'{am}:6 {gm}:6 {am}:6 {e7}:6 {am}:6 {gm}:6 {am}:3 {e7}:3 {am}:6', f'{cm}:6 {gm}:6 {am}:6 {e7}:6 {cm}:6 {gm}:6 {am}:3 {e7}:3 {am}:6']))

gg, cc, dd = 'G3+B3+D4', 'C4+E4+G4', 'D3+A3+F#4'
p = 'D5:1 G4:.5 A4:.5 B4:.5 C5:.5 D5:1 G4:1 G4:1 E5:1 C5:.5 D5:.5 E5:.5 F#5:.5 G5:1 G4:1 G4:1 C5:1 D5:.5 C5:.5 B4:.5 A4:.5 B4:1 C5:.5 B4:.5 A4:.5 G4:.5'
pc = f'{gg}:6 {cc}:3 {gg}:3 {cc}:3 {gg}:3'
m = f'{p} F#4:1 G4:.5 A4:.5 B4:.5 G4:.5 A4:3 {p} A4:1 B4:.5 A4:.5 G4:.5 F#4:.5 G4:3'
tune('minue', .56, f'{m} {m}', ' '.join([f'{pc} {dd}:6 {pc} {dd}:3 {gg}:3'] * 2))

# Sonidos
flat = lambda t: np.sin(np.pi / 2 * np.minimum(1, np.minimum(t, 60 - t) / 1.5))
N = 60 * SR
T = np.arange(N) / SR
rng = np.random.default_rng(7)
rain = noise(60, flat, 2500, 3)
for at, f, v in zip(rng.uniform(1, 58.5, 2600), rng.uniform(900, 3800, 2600), rng.exponential(.8, 2600)):  # gotas
    i, t = int(at * SR), np.arange(int(.03 * SR)) / SR
    rain[i:i + len(t)] += min(v, 3) * np.sin(2 * np.pi * f * t) * np.exp(-t * 190)
export('lluvia', rain, .45)

# 66 latidos por minuto; con armónicos, porque el parlante del teléfono no da graves puros
heart = np.zeros(N)
for k in range(66):
    for off, f, v in ((.1, 62, 1), (.42, 78, .7)):
        i, t = int((k * 60 / 66 + off) * SR), np.arange(int(.22 * SR)) / SR
        w = sum(a * np.sin(2 * np.pi * f * r * t) for r, a in ((1, 1), (2, .8), (3, .45), (4, .2)))
        heart[i:i + len(t)] += v * w * np.exp(-t * 20) * np.minimum(1, t / .012)
export('latidos', heart + .05 * noise(60, flat, 200, 4), .7)

# "Shhh" cada 2,5 s
q = T % 2.5
hiss = noise(60, lambda t: 1, 9000, 5) - noise(60, lambda t: 1, 900, 5) * .5
export('shhh', hiss * np.clip(q / .25, 0, 1) * np.clip((1.9 - q) / .7, 0, 1) ** 1.5, .4)

hum = sum(a * np.sin(2 * np.pi * f * T) for f, a in ((200, .5), (400, .35), (610, .15)))
export('secador', (noise(60, lambda t: 1, 1800, 6) + .5 * hum) * flat(T), .4)

# Más melodías
m = 'C5:1 C5:1 C5:1 D5:1 E5:2 D5:2 C5:1 E5:1 D5:1 D5:1 C5:4'
n2 = 'D5:1 D5:1 D5:1 D5:1 A4:2 A4:2 D5:1 C5:1 B4:1 A4:1 G4:4'
ml = f'{C2}:4 {C2}:2 {G2}:2 {C2}:2 {G2}:2 {C2}:4'
tune('luna', .66, f'{m} {m} {n2} {m}', f'{ml} {ml} {G2}:4 F3+A3+D4+A3:4 {G2}:4 {G2}:4 {ml}')

m = 'G5:1.5 A5:.5 G5:1 F5:1 E5:1 F5:1 G5:2 D5:1 E5:1 F5:2 E5:1 F5:1 G5:2 G5:1.5 A5:.5 G5:1 F5:1 E5:1 F5:1 G5:2 D5:2 G5:2 E5:1 C5:3'
tune('puente', .62, f'{m} {m}', ' '.join([f'{C2}:8 {G2}:4 {C2}:4 {C2}:8 {G2}:4 {C2}:4'] * 2))

s1 = 'G5:1.5 A5:.5 G5:1 E5:3'
s2 = 'A5:2 A5:1 C6:1.5 B5:.5 A5:1'
f3b = 'F3+A3+C4'
tune('noche', .62, f'{s1} {s1} D6:2 D6:1 B5:3 C6:2 C6:1 G5:3 {s2} {s1} {s2} {s1} D6:2 D6:1 F6:1.5 D6:.5 B5:1 C6:3 E6:3 C6:1 G5:1 E5:1 G5:1.5 F5:.5 D5:1 C5:6',
    f'{c3}:12 {g3}:6 {c3}:6 {f3b}:6 {c3}:6 {f3b}:6 {c3}:6 {g3}:6 {c3}:6 {c3}:3 {g3}:3 {c3}:6', transpose=-3)

e0 = 'E5:1 D#5:1 E5:1 D#5:1 E5:1 B4:1 D5:1 C5:1 A4:3 C4:1 E4:1 A4:1 B4:3 E4:1'
e1, e2 = f'{e0} G#4:1 B4:1 C5:3 E4:1', f'{e0} C5:1 B4:1 A4:4'
ec = 'R:8 A3+E4+A4:6 E3+E4+G#4:6'
tune('elisa', .3, f'{e1} {e2} {e1} {e2}', ' '.join([f'{ec} A3+E4+A4:4', f'{ec} A3+E4+A4:4'] * 2))

l1 = 'E5:1.5 G5:.5 G5:2 E5:1.5 D5:.5 C5:2 D5:1 E5:1 G5:1 E5:1 D5:4'
l2 = 'E5:1.5 G5:.5 G5:2 E5:1.5 D5:.5 C5:2 D5:1 E5:1 D5:1 C5:1 C5:4'
l3 = 'A5:1.5 C6:.5 C6:2 B5:1 G5:1 A5:2 A5:1 C6:1 B5:1 G5:1 A5:4'
lc = f'{C2}:8 {G2}:4'
tune('largo', .78, f'{l1} {l2} {l3} {l1} {l2}', f'{lc} {G2}:4 {lc} {C2}:4 F3+A3+C4+A3:4 {C2}:4 F3+A3+C4+A3:8 {lc} {G2}:4 {lc} {C2}:4', transpose=-2)

g = 'G5:1 E5:1 D5:1 C5:1 D5:1 E5:1 G5:1 E5:1 D5:1 C5:1 D5:.5 E5:.5 D5:.5 E5:.5 G5:1 E5:1 G5:1 A5:1 E5:1 A5:1 G5:1 E5:1 D5:1 C5:3'
tune('manana', .46, f'{g} {g} {g} {g}', ' '.join([f'{c3}:12 {c3}:3 A3+C4+E4:3 {c3}:6', f'A3+C4+E4:6 {c3}:6 {c3}:3 A3+C4+E4:3 {c3}:6'] * 2))

j = '''R:1 G4:1 A4:1 B4:1 D5:1 C5:1 C5:1 E5:1 D5:1 D5:1 G5:1 F#5:1 G5:1 D5:1 B4:1 G4:1 A4:1 B4:1 C5:1 D5:1 E5:1 D5:1 C5:1 B4:1 A4:1 B4:1 G4:1 F#4:1 G4:1 A4:1 D4:1 F#4:1 A4:1 C5:1 B4:1 A4:1
    B4:1 G4:1 A4:1 B4:1 D5:1 C5:1 C5:1 E5:1 D5:1 D5:1 G5:1 F#5:1 G5:1 D5:1 B4:1 G4:1 A4:1 B4:1 E4:1 D5:1 C5:1 B4:1 A4:1 G4:1 D4:1 G4:1 F#4:1 G4:3'''
em = 'E3+G3+B3'
jc = f'{gg}:6 {cc}:3 {gg}:3 {em}:3 {gg}:3 {cc}:3 {gg}:3 {dd}:12 {gg}:6 {cc}:3 {gg}:3 {em}:3 {gg}:3 {cc}:3 {gg}:3 {dd}:3 {gg}:3'
tune('alegria-bach', .38, f'{j} {j}', f'{jc} {jc}')

# Más sonidos. `slow` da vaivenes suaves que empalman a los 60 s
def slow(seed, k=9):
    r = np.random.default_rng(seed)
    x = sum(r.normal() * np.sin(2 * np.pi * i * T / 60 + r.uniform(0, 6.28)) for i in range(1, k))
    return (x - x.min()) / (x.max() - x.min())

def grains(x, seed, count, dur, make):
    r = np.random.default_rng(seed)
    t = np.arange(int(dur * SR)) / SR
    for at in r.uniform(1, 58.8 - dur, count):
        i = int(at * SR)
        x[i:i + len(t)] += make(r, t)
    return x

one = lambda t: 1
brown = noise(60, one, 160, 11)
export('marron', brown * flat(T), .5)
export('ventilador', (noise(60, one, 700, 12) * (1 + .18 * np.sin(2 * np.pi * 7 * T)) + .3 * np.sin(2 * np.pi * 150 * T)) * flat(T), .4)
export('aspiradora', (noise(60, one, 3200, 13) + .6 * sum(a * np.sin(2 * np.pi * f * T) for f, a in ((240, .5), (480, .5), (960, .25), (1440, .15)))) * flat(T), .4)
export('auto', (noise(60, one, 260, 14) * (.8 + .2 * slow(15)) + .35 * sum(a * np.sin(2 * np.pi * f * T) for f, a in ((85, .6), (170, .6), (255, .3)))) * flat(T), .45)
export('viento', (noise(60, one, 350, 16) * (.15 + .85 * slow(17)) + .4 * noise(60, one, 1500, 18) * slow(19) ** 2) * flat(T), .45)
bubble = lambda r, t: min(r.exponential(.9), 3) * np.sin(2 * np.pi * r.uniform(350, 1300) * (t + r.uniform(2, 7) * t ** 2)) * np.exp(-t * 45) * np.minimum(1, t / .004)
export('arroyo', grains(.55 * noise(60, one, 1300, 20) * flat(T), 21, 1500, .1, bubble), .45)
fire = .35 * noise(60, one, 220, 22) * (.6 + .4 * slow(23)) * flat(T)
crack = lambda r, t: min(r.exponential(.8), 4) * r.normal(size=len(t)) * np.exp(-t * r.uniform(150, 500))
export('fogata', np.tanh(.7 * grains(fire, 24, 420, .04, crack)), .5)
# Grillos: trenes de tres pulsos, dos grillos a distinto ritmo
night = .12 * noise(60, one, 600, 25) * flat(T)
for f, period, phase, v in ((4200, 1.0, .0, .5), (3700, 1.5, .4, .3)):
    q = (T + phase) % period
    night += v * np.sin(2 * np.pi * f * T) * sum(np.exp(-((q - .1 - .055 * k) / .013) ** 2) for k in range(3)) * flat(T)
export('grillos', night, .3)
def bird(r, t):
    base, wob, sweep = r.uniform(2300, 3900), r.uniform(9, 22), r.uniform(-900, 900)
    ph = 2 * np.pi * (base * t + sweep * t ** 2 / 2 - 260 / (2 * np.pi * wob) * np.cos(2 * np.pi * wob * t))
    return r.uniform(.15, .8) * np.sin(ph) * np.sin(np.pi * t / t[-1]) ** 2 * (.6 + .4 * np.sin(2 * np.pi * wob * t))
export('pajaros', grains(.16 * noise(60, one, 700, 26) * flat(T), 27, 60, .42, bird), .32)

# Combinados: melodía lenta, latidos al compás (uno cada 0,9 s, unos 67 por minuto) y un fondo parejo
PULSE = .9

def beats(n):
    x = np.zeros(n)
    t = np.arange(int(.22 * SR)) / SR
    env = np.exp(-t * 20) * np.minimum(1, t / .012)
    for k in range(round(n / SR / PULSE) - 1):
        for off, f, v in ((.15, 62, 1), (.45, 78, .65)):
            i = int((k * PULSE + off) * SR)
            x[i:i + len(t)] += v * env * sum(a * np.sin(2 * np.pi * f * r * t) for r, a in ((1, 1), (2, .8), (3, .45), (4, .2)))
    return x / np.abs(x).max()

def bed(kind, secs, seed):
    if kind == 'olas':
        return noise(secs, wave(secs / round(secs / 10), .25), 500, seed)
    x = noise(secs, one, dict(blanco=1500, marron=180, lluvia=2500)[kind], seed)
    if kind == 'lluvia':
        r = np.random.default_rng(seed)
        t = np.arange(int(.03 * SR)) / SR
        for at in r.uniform(1, secs - 2, int(secs * 40)):
            i = int(at * SR)
            x[i:i + len(t)] += min(r.exponential(.8), 3) * np.sin(2 * np.pi * r.uniform(900, 3800) * t) * np.exp(-t * 190)
    return x / x.std()

def mix(name, score, beat, kind, seed, level):
    if score:
        melody, chords, transpose = SCORES[score]
        one_pass = song(beat, melody, chords, transpose - 3)
        step = int(np.ceil(len(one_pass) / SR / PULSE) + 1) * PULSE  # respiro entre vueltas
        times = max(2, round(170 / step))
        secs = times * step
    else:
        secs = 180
    n = round(secs * SR)
    x = np.zeros(n)
    if score:
        for k in range(times):
            i = round(k * step * SR)
            x[i:i + len(one_pass)] += one_pass[:n - i]
        x *= .5 / np.abs(x).max()
    b = beats(n)
    t = np.arange(n) / SR
    fade = np.sin(np.pi / 2 * np.minimum(1, np.minimum(t, secs - t) / 1.5))
    ground = bed(kind, secs, seed)
    if not score:  # el pulso también se oye en el fondo, como desde la panza
        q = (t - .15) % PULSE
        ground = ground * (.75 + .5 * np.exp(-((q - .2) / .13) ** 2))
    x += (.3 if score else .5) * b + level * ground * fade
    export(name, x, .55)

mix('mix-panza', None, 0, 'marron', 40, .07)
mix('mix-brahms', 'brahms', .9, 'blanco', 41, .04)
mix('mix-estrellita', 'estrellita', .9, 'blanco', 42, .04)
mix('mix-elisa', 'elisa', .3, 'blanco', 43, .04)
mix('mix-luna', 'luna', .9, 'marron', 44, .06)
mix('mix-largo', 'largo', .9, 'marron', 45, .06)
mix('mix-canon', 'canon', .45, 'lluvia', 46, .035)
mix('mix-noche', 'noche', .6, 'olas', 47, .06)
