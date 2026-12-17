import numpy as np
from scipy.signal import fftconvolve
from scipy.io import wavfile

SR = 44100
DUR = 64.0
rng = np.random.default_rng(7)

def env(n, attack, decay, sustain_level, release):
    a = int(attack * SR); d = int(decay * SR); r = int(release * SR)
    s = max(0, n - a - d - r)
    e = np.concatenate([
        np.linspace(0, 1, a, endpoint=False) if a else np.array([]),
        np.linspace(1, sustain_level, d, endpoint=False) if d else np.array([]),
        np.full(s, sustain_level),
        np.linspace(sustain_level, 0, r) if r else np.array([]),
    ])
    if len(e) < n: e = np.pad(e, (0, n - len(e)))
    return e[:n]

def piano(freq, dur, vel=1.0):
    n = int(dur * SR); t = np.arange(n) / SR
    out = np.zeros(n)
    partials = [(1, 1.0, 1.5), (2, 0.42, 2.4), (3, 0.22, 3.4), (4, 0.12, 4.6), (5, 0.07, 6.0), (6, 0.04, 7.6)]
    for k, amp, dec in partials:
        f = freq * k * (1 + 0.0004 * k * k)
        if f > SR / 2: continue
        out += amp * np.sin(2 * np.pi * f * t) * np.exp(-t * dec)
    out *= np.exp(-t * 1.1)
    hammer = rng.normal(0, 1, n) * np.exp(-t * 90) * 0.25
    out = out + hammer
    return out * vel * 0.28

def pad(freqs, dur, vel=1.0, att=2.2, rel=2.6):
    n = int(dur * SR); t = np.arange(n) / SR
    out = np.zeros(n)
    for i, f in enumerate(freqs):
        for det in (-0.12, 0.0, 0.13):
            ff = f * (1 + det / 100)
            for k, amp in [(1, 0.6), (2, 0.28), (3, 0.14), (4, 0.07)]:
                out += amp * np.sin(2 * np.pi * ff * k * t + rng.uniform(0, 6.28))
    out /= max(1, len(freqs) * 3)
    e = env(n, att, 0.0, 1.0, rel)
    lfo = 0.92 + 0.08 * np.sin(2 * np.pi * 0.07 * t)
    return out * e * lfo * vel * 0.9

def bell(freq, dur, vel=1.0):
    n = int(dur * SR); t = np.arange(n) / SR
    mod = 2.4 * np.exp(-t * 2.6) * np.sin(2 * np.pi * freq * 3.51 * t)
    out = np.sin(2 * np.pi * freq * t + mod) * np.exp(-t * 1.7)
    out += 0.3 * np.sin(2 * np.pi * freq * 2.02 * t) * np.exp(-t * 3.2)
    return out * vel * 0.22

def reverb(x, wet=0.34, length=2.4):
    n = int(length * SR)
    t = np.arange(n) / SR
    ir = rng.normal(0, 1, n) * np.exp(-t * 2.6)
    ir[:200] = 0
    ir /= np.sqrt(np.sum(ir ** 2))
    w = fftconvolve(x, ir)[:len(x)]
    return (1 - wet) * x + wet * w * 1.6

NOTE = {'F2': 87.31, 'Bb2': 116.54, 'C3': 130.81, 'D3': 146.83, 'F3': 174.61, 'G3': 196.0,
        'A3': 220.0, 'Bb3': 233.08, 'C4': 261.63, 'D4': 293.66, 'F4': 349.23, 'G4': 392.0,
        'A4': 440.0, 'C5': 523.25, 'D5': 587.33, 'F5': 698.46}

PROG = [
    (['F2'], ['F3', 'A3', 'C4', 'F4']),
    (['C3'], ['C4', 'F4', 'A3', 'C4']),
    (['D3'], ['D4', 'F4', 'A3', 'D4']),
    (['Bb2'], ['Bb3', 'D4', 'F4', 'Bb3']),
]
CHORD_LEN = 8.0
N = int(DUR * SR)

def track(name):
    return np.zeros(N)

def place(buf, sig, at):
    i = int(at * SR)
    end = min(len(buf), i + len(sig))
    if end > i: buf[i:end] += sig[:end - i]

# ---- A: whisper (piano arpeggio) ----
a = track('a')
eighth = 60 / 72 / 2
t = 0.0; ci = 0
while t < DUR - 1:
    bass, tones = PROG[ci % 4]
    place(a, piano(NOTE[bass[0]] / 2, 3.2, 0.55), t)
    for k in range(8):
        tone = tones[k % len(tones)]
        f = NOTE[tone] * (2 if k in (3, 7) else 1)
        vel = 0.85 if k % 4 == 0 else 0.6
        place(a, piano(f, 2.6, vel), t + k * eighth)
    t += CHORD_LEN; ci += 1
pad_a = track('a')
t = 0.0; ci = 0
while t < DUR:
    bass, tones = PROG[ci % 4]
    place(pad_a, pad([NOTE[x] for x in tones[:3]], min(CHORD_LEN + 3, DUR - t), 0.16), t)
    t += CHORD_LEN; ci += 1
a = a + pad_a

# ---- B: tide (pads + sparse piano) ----
b = track('b')
t = 0.0; ci = 0
while t < DUR:
    bass, tones = PROG[ci % 4]
    place(b, pad([NOTE[x] for x in tones] + [NOTE[bass[0]]], min(CHORD_LEN + 4, DUR - t), 0.42), t)
    t += CHORD_LEN; ci += 1
for k, at in enumerate(np.arange(2.0, DUR - 3, 4.0)):
    _, tones = PROG[int(at // CHORD_LEN) % 4]
    place(b, piano(NOTE[tones[k % 4]] * 2, 3.4, 0.5), at)
    place(b, piano(NOTE[tones[(k + 2) % 4]], 3.0, 0.34), at + 1.5)

# ---- C: dawn (bells + pad) ----
c = track('c')
melody = ['F5', 'A4', 'C5', 'D5', 'C5', 'A4', 'G4', 'A4']
t = 1.0; k = 0
while t < DUR - 2:
    place(c, bell(NOTE[melody[k % len(melody)]], 3.4, 0.9 if k % 4 == 0 else 0.65), t)
    if k % 2 == 0:
        place(c, bell(NOTE[melody[(k + 3) % len(melody)]] / 2, 4.0, 0.4), t + 0.5)
    t += 1.85; k += 1
t = 0.0; ci = 0
while t < DUR:
    bass, tones = PROG[ci % 4]
    place(c, pad([NOTE[x] for x in tones[:3]], min(CHORD_LEN + 3, DUR - t), 0.2), t)
    t += CHORD_LEN; ci += 1

def master(x, fade_in=2.0, fade_out=4.0):
    x = reverb(x, 0.3, 2.2)
    n = len(x)
    fi = int(fade_in * SR); fo = int(fade_out * SR)
    x[:fi] *= np.linspace(0, 1, fi)
    x[-fo:] *= np.linspace(1, 0, fo)
    x = np.tanh(x * 1.2) * 0.85
    peak = np.max(np.abs(x))
    if peak > 0: x = x / peak * 0.89
    return x



# ==========================================================================
# المقاطع الخمسة الأخرى: آلات أخرى ومقام آخر، حتى يجد كل مظهر ما يناسبه.
# كلها تُركَّب من الصفر هنا: لا عيّنة ولا تسجيل ولا أغنية لأحد.
# ==========================================================================

MAQAM = {'D3': 146.83, 'Eb3': 155.56, 'F#3': 185.0, 'G3': 196.0, 'A3': 220.0,
         'Bb3': 233.08, 'C4': 261.63, 'D4': 293.66, 'Eb4': 311.13, 'F#4': 369.99,
         'G4': 392.0, 'A4': 440.0, 'Bb4': 466.16, 'C5': 523.25, 'D5': 587.33}

def pluck(freq, dur, vel=1.0, bright=0.55):
    """وتر مقتلع: توافقيات تذوب بسرعة، مع نقرة قصيرة عند البداية."""
    n = int(dur * SR); t = np.arange(n) / SR
    out = np.zeros(n)
    for k in range(1, 13):
        f = freq * k * (1 + 0.0006 * k * k)
        if f > SR / 2: continue
        amp = (bright ** (k - 1)) / k
        out += amp * np.sin(2 * np.pi * f * t + rng.uniform(0, 0.6)) * np.exp(-t * (3.0 + 2.2 * k))
    out += rng.normal(0, 1, n) * np.exp(-t * 140) * 0.18
    out *= np.exp(-t * 1.5)
    return out * vel * 0.34

def flute(freq, dur, vel=1.0):
    """ناي: نغمة رقيقة مع نفَس، وفبراتو بطيء."""
    n = int(dur * SR); t = np.arange(n) / SR
    vib = 1 + 0.006 * np.sin(2 * np.pi * 4.6 * t + 0.4) * np.minimum(1, t / 0.8)
    tone = np.sin(2 * np.pi * freq * vib * t)
    tone += 0.34 * np.sin(2 * np.pi * freq * 2 * vib * t) * 0.6
    tone += 0.14 * np.sin(2 * np.pi * freq * 3 * vib * t) * 0.4
    breath = rng.normal(0, 1, n)
    kernel = np.hanning(9) / np.hanning(9).sum()
    breath = np.convolve(breath, kernel, mode='same')
    breath = np.convolve(breath, kernel, mode='same')
    e = env(n, min(0.5, dur * 0.3), 0.2, 0.85, min(0.9, dur * 0.35))
    return (tone * 0.8 + breath * 0.5) * e * vel * 0.26

def drum(low=72.0, dur=0.9, vel=1.0):
    """إيقاع يد: ضربة منخفضة مع طقطقة جلد."""
    n = int(dur * SR); t = np.arange(n) / SR
    body = np.sin(2 * np.pi * low * (1 - 0.25 * np.minimum(1, t / 0.25)) * t) * np.exp(-t * 9)
    skin = rng.normal(0, 1, n) * np.exp(-t * 34) * 0.5
    return (body * 0.9 + skin) * vel * 0.4

def track_oud():
    b = track('oud')
    pattern = ['D4', 'A3', 'F#4', 'D4', 'G3', 'Bb3', 'A3', 'D3']
    step = 60 / 84 / 2
    t = 0.0; k = 0
    while t < DUR - 1.5:
        note = pattern[k % len(pattern)]
        place(b, pluck(MAQAM[note], 3.0, 0.9 if k % 4 == 0 else 0.62), t)
        if k % 8 == 0:
            place(b, pluck(MAQAM[note] / 2, 4.0, 0.7, 0.4), t)
        t += step; k += 1
    t = 0.0; ci = 0
    while t < DUR:
        bass, tones = PROG[ci % 4]
        place(b, pad([NOTE[x] for x in tones[:2]], min(CHORD_LEN + 3, DUR - t), 0.1), t)
        t += CHORD_LEN; ci += 1
    return b

def track_ney():
    b = track('ney')
    melody = [('D4', 2.6), ('Eb4', 1.4), ('F#4', 3.2), ('G4', 1.8), ('A4', 2.8),
              ('Bb4', 1.6), ('A4', 2.2), ('G4', 1.4), ('F#4', 3.0), ('D4', 3.4)]
    t = 0.8; k = 0
    while t < DUR - 4:
        note, length = melody[k % len(melody)]
        place(b, flute(MAQAM[note], min(length + 1.2, 5.0), 0.95 if k % 5 == 0 else 0.72), t)
        t += length * 0.92; k += 1
    t = 0.0; ci = 0
    while t < DUR:
        bass, tones = PROG[ci % 4]
        place(b, pad([NOTE[x] for x in tones[:2]], min(CHORD_LEN + 4, DUR - t), 0.16), t)
        t += CHORD_LEN; ci += 1
    return b

def track_nile():
    b = track('nile')
    t = 0.0
    while t < DUR:
        place(b, pad([NOTE['F2'], NOTE['C3']], min(16.5, DUR - t), 0.5, att=4.0, rel=4.0), t)
        t += 16.0
    beat = 60 / 76
    t = 0.0; k = 0
    while t < DUR - 1:
        if k % 8 == 0:
            place(b, drum(70.0, 1.1, 1.0), t)
        elif k % 8 == 4:
            place(b, drum(96.0, 0.7, 0.7), t)
        elif k % 2 == 1:
            place(b, drum(150.0, 0.3, 0.28), t + 0.02)
        t += beat; k += 1
    for k, at in enumerate(np.arange(3.0, DUR - 5, 7.5)):
        place(b, flute(MAQAM[['A3', 'C4', 'D4', 'G3'][k % 4]], 3.0, 0.32), at)
    return b

def track_cinema():
    b = track('cinema')
    t = 0.0; ci = 0
    while t < DUR:
        bass, tones = PROG[ci % 4]
        place(b, pad([NOTE[x] for x in tones], min(CHORD_LEN + 6, DUR - t), 0.4, att=3.4, rel=4.2), t)
        t += CHORD_LEN; ci += 1
    for k, at in enumerate(np.arange(1.5, DUR - 2, 4.0)):
        place(b, pluck(NOTE[['F3', 'C4', 'D4', 'A3'][k % 4]], 4.2, 0.4, 0.35), at)
    t = 0.0
    while t < DUR:
        place(b, drum(48.0, 2.2, 0.42), t)
        t += 8.0
    return b

def track_lace():
    b = track('lace')
    scale = ['C5', 'D5', 'F5', 'A4', 'C5', 'F5', 'A4', 'D5']
    step = 60 / 96 / 2
    t = 1.2; k = 0
    while t < DUR - 2:
        place(b, bell(NOTE[scale[k % len(scale)]] * 2, 2.4, 0.55), t)
        place(b, bell(NOTE[scale[(k + 2) % len(scale)]], 3.0, 0.3), t + step / 2)
        t += step; k += 1
    t = 0.0; ci = 0
    while t < DUR:
        bass, tones = PROG[ci % 4]
        place(b, pad([NOTE[x] for x in tones[:3]], min(CHORD_LEN + 2, DUR - t), 0.12, att=1.6), t)
        t += CHORD_LEN; ci += 1
    return b

for name, buf in [('oud', track_oud()), ('ney', track_ney()), ('nile', track_nile()),
                  ('cinema', track_cinema()), ('lace', track_lace())]:
    mono = master(buf)
    d = int(0.009 * SR)
    left = mono.copy()
    right = np.concatenate([np.zeros(d), mono[:-d]]) * 0.85 + mono * 0.15
    st = np.clip(np.stack([left, right], axis=1), -1, 1)
    wavfile.write(f'/tmp/{name}.wav', SR, (st * 32767).astype(np.int16))
    print(name, 'peak', round(float(np.max(np.abs(mono))), 3), 'rms', round(float(np.sqrt(np.mean(mono ** 2))), 4))

for name, buf in [('whisper', a), ('tide', b), ('dawn', c)]:
    mono = master(buf)
    # width: slight haas on the pad side for stereo
    d = int(0.011 * SR)
    left = mono.copy()
    right = np.concatenate([np.zeros(d), mono[:-d]]) * 0.85 + mono * 0.15
    st = np.stack([left, right], axis=1)
    st = np.clip(st, -1, 1)
    wavfile.write(f'/tmp/{name}.wav', SR, (st * 32767).astype(np.int16))
    rms = float(np.sqrt(np.mean(mono ** 2)))
    print(name, 'peak', round(float(np.max(np.abs(mono))), 3), 'rms', round(rms, 4), 'len_s', round(len(mono) / SR, 1))
