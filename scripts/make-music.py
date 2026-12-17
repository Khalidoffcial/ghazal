# ==========================================================================
# موسيقى غزل: ثمانية مقاطع تُركَّب من الصفر في هذا الملف.
#
# لا عيّنة، ولا تسجيل، ولا أغنية لأحد: كل نغمة موجة تُحسب هنا، فحقّ استعمالها
# للمشروع ولعميله بلا سؤال ترخيص. تعديل المقطع يعني تعديل هذا الملف وإعادة
# تشغيله، لا استيراد ملف صوت من مكان آخر.
#
# التشغيل:
#   python3 scripts/make-music.py
#   ffmpeg -y -i /tmp/<name>.wav -codec:a libmp3lame -b:a 96k music/<name>.mp3
# ==========================================================================

import numpy as np
from scipy.signal import fftconvolve, butter, sosfilt
from scipy.io import wavfile

SR = 44100
DUR = 96.0
N = int(DUR * SR)
rng = np.random.default_rng(11)

# ---------------------------------------------------------------- النغمات

def freq(midi):
    return 440.0 * 2 ** ((midi - 69) / 12.0)

MAQAM = {
    "rast": [0, 2, 4, 5, 7, 9, 11],
    "bayati": [0, 1, 4, 5, 7, 8, 10],
    "hijaz": [0, 1, 4, 5, 7, 8, 11],
    "nahawand": [0, 2, 3, 5, 7, 8, 10],
    "ajam": [0, 2, 4, 5, 7, 9, 11],
    "kurd": [0, 1, 3, 5, 7, 8, 10],
    "saba": [0, 1, 3, 4, 6, 8, 10],
}

def scale(root, name, octaves=2):
    steps = MAQAM[name]
    out = []
    for octave in range(octaves):
        for step in steps:
            out.append(root + step + 12 * octave)
    out.append(root + 12 * octaves)
    return out

# ---------------------------------------------------------------- الآلات

def env(n, attack, decay, sustain, release):
    a = max(1, int(attack * SR))
    d = max(0, int(decay * SR))
    r = max(1, int(release * SR))
    s = max(0, n - a - d - r)
    parts = [
        np.linspace(0, 1, a, endpoint=False),
        np.linspace(1, sustain, d, endpoint=False) if d else np.array([]),
        np.full(s, sustain),
        np.linspace(sustain, 0, r),
    ]
    e = np.concatenate(parts)
    if len(e) < n:
        e = np.pad(e, (0, n - len(e)))
    return e[:n]

def piano(f, dur, vel=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    bright = 0.5 + 0.5 * min(1.0, vel)
    for k in range(1, 9):
        fk = f * k * (1 + 0.00035 * k * k)
        if fk > SR / 2.2:
            break
        amp = (bright ** (k - 1)) / (k ** 1.35)
        out += amp * np.sin(2 * np.pi * fk * t) * np.exp(-t * (1.6 + 1.5 * k))
    out *= np.exp(-t * 0.9)
    out += rng.normal(0, 1, n) * np.exp(-t * 120) * 0.18 * vel
    out += 0.05 * np.sin(2 * np.pi * f * 2.001 * t) * np.exp(-t * 3.2)
    return out * vel * 0.26

def strings(fs, dur, vel=1.0, attack=1.6, release=2.4, vibrato=4.8):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    vib = 1 + 0.0055 * np.sin(2 * np.pi * vibrato * t + rng.uniform(0, 6.28)) * np.minimum(1, t / 1.2)
    for f in fs:
        for detune in (-0.09, 0.0, 0.09):
            ff = f * (1 + detune / 100)
            for k in range(1, 10):
                if ff * k > SR / 2.2:
                    break
                amp = 1.0 / (k ** 1.15)
                if k % 2 == 0:
                    amp *= 0.55
                out += amp * np.sin(2 * np.pi * ff * k * vib * t + rng.uniform(0, 6.28))
    out /= max(1, len(fs) * 3 * 2.6)
    bow = rng.normal(0, 1, n)
    kernel = np.hanning(7) / np.hanning(7).sum()
    bow = np.convolve(bow, kernel, mode="same")
    out += bow * 0.02
    e = env(n, attack, 0.0, 1.0, release)
    swell = 0.86 + 0.14 * np.sin(2 * np.pi * 0.045 * t + rng.uniform(0, 6.28))
    return out * e * swell * vel * 0.95

def pluck(f, dur, vel=1.0, bright=0.6):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for k in range(1, 14):
        fk = f * k * (1 + 0.0006 * k * k)
        if fk > SR / 2.2:
            break
        amp = (bright ** (k - 1)) / (k ** 1.1)
        out += amp * np.sin(2 * np.pi * fk * t + rng.uniform(0, 0.5)) * np.exp(-t * (2.4 + 2.0 * k))
    out += rng.normal(0, 1, n) * np.exp(-t * 150) * 0.2
    out *= np.exp(-t * 1.4)
    return out * vel * 0.3

def ney(f, dur, vel=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    vib = 1 + 0.007 * np.sin(2 * np.pi * 4.4 * t + 0.3) * np.minimum(1, t / 1.1)
    tone = np.sin(2 * np.pi * f * vib * t)
    tone += 0.3 * np.sin(2 * np.pi * f * 2 * vib * t) * 0.6
    tone += 0.12 * np.sin(2 * np.pi * f * 3 * vib * t) * 0.4
    breath = rng.normal(0, 1, n)
    kernel = np.hanning(9) / np.hanning(9).sum()
    breath = np.convolve(np.convolve(breath, kernel, mode="same"), kernel, mode="same")
    e = env(n, min(0.45, dur * 0.25), 0.15, 0.88, min(0.8, dur * 0.3))
    return (tone * 0.85 + breath * 0.45) * e * vel * 0.27

def bell(f, dur, vel=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    mod = 2.2 * np.exp(-t * 3.0) * np.sin(2 * np.pi * f * 3.47 * t)
    out = np.sin(2 * np.pi * f * t + mod) * np.exp(-t * 1.9)
    out += 0.32 * np.sin(2 * np.pi * f * 2.01 * t) * np.exp(-t * 3.6)
    out += 0.14 * np.sin(2 * np.pi * f * 3.99 * t) * np.exp(-t * 5.4)
    return out * vel * 0.2

def bass(f, dur, vel=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.sin(2 * np.pi * f * t) * np.exp(-t * 1.6)
    out += 0.28 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t * 3.4)
    e = env(n, 0.012, 0.2, 0.72, min(0.6, dur * 0.3))
    return out * e * vel * 0.34

def drum(kind="dum", vel=1.0):
    if kind == "dum":
        n = int(1.1 * SR)
        t = np.arange(n) / SR
        pitch = 68 * (1 - 0.22 * np.minimum(1, t / 0.18))
        body = np.sin(2 * np.pi * pitch * t) * np.exp(-t * 8.5)
        skin = rng.normal(0, 1, n) * np.exp(-t * 40) * 0.35
        return (body * 0.95 + skin) * vel * 0.42
    n = int(0.32 * SR)
    t = np.arange(n) / SR
    body = np.sin(2 * np.pi * 210 * t) * np.exp(-t * 26)
    skin = rng.normal(0, 1, n) * np.exp(-t * 70) * 0.55
    return (body * 0.5 + skin) * vel * 0.26

# ---------------------------------------------------------------- المزج

def pan_gains(pan):
    pan = max(-1.0, min(1.0, pan))
    angle = (pan + 1) * np.pi / 4
    return np.cos(angle), np.sin(angle)

class Mix:
    def __init__(self):
        self.left = np.zeros(N + SR * 8)
        self.right = np.zeros(N + SR * 8)

    def add(self, sig, at, gain=1.0, pan=0.0):
        i = int(at * SR)
        if i >= len(self.left):
            return
        end = min(len(self.left), i + len(sig))
        gl, gr = pan_gains(pan)
        chunk = sig[: end - i] * gain
        self.left[i:end] += chunk * gl
        self.right[i:end] += chunk * gr

    def stereo(self):
        return self.left[:N], self.right[:N]

def reverb_stereo(left, right, wet=0.32, length=2.8):
    n = int(length * SR)
    t = np.arange(n) / SR
    outs = []
    for channel in (left, right):
        ir = rng.normal(0, 1, n) * np.exp(-t * 2.2)
        ir[: int(0.012 * SR)] = 0
        ir[: int(0.06 * SR)] += rng.normal(0, 0.5, int(0.06 * SR)) * 2.2
        ir /= np.sqrt(np.sum(ir ** 2))
        outs.append(fftconvolve(channel, ir)[: len(channel)])
    return (1 - wet) * left + wet * outs[0] * 1.5, (1 - wet) * right + wet * outs[1] * 1.5

def master(left, right, fade_in=1.6, fade_out=4.5):
    sos = butter(2, 34, btype="highpass", fs=SR, output="sos")
    left = sosfilt(sos, left)
    right = sosfilt(sos, right)
    left, right = reverb_stereo(left, right)
    fi = int(fade_in * SR)
    fo = int(fade_out * SR)
    left[:fi] *= np.linspace(0, 1, fi) ** 1.4
    right[:fi] *= np.linspace(0, 1, fi) ** 1.4
    left[-fo:] *= np.linspace(1, 0, fo) ** 1.2
    right[-fo:] *= np.linspace(1, 0, fo) ** 1.2
    peak = max(np.max(np.abs(left)), np.max(np.abs(right)), 1e-9)
    left = np.tanh(left / peak * 1.6) * 0.72
    right = np.tanh(right / peak * 1.6) * 0.72
    peak = max(np.max(np.abs(left)), np.max(np.abs(right)), 1e-9)
    return left / peak * 0.86, right / peak * 0.86

def export(name, left, right):
    left, right = master(left, right)
    stereo = np.clip(np.stack([left, right], axis=1), -1, 1)
    wavfile.write(f"/tmp/{name}.wav", SR, (stereo * 32767).astype(np.int16))
    mono = (left + right) / 2
    print(f"{name:8s} peak {np.max(np.abs(mono)):.3f} rms {np.sqrt(np.mean(mono ** 2)):.4f}")

# ---------------------------------------------------------------- المقاطع

def track_whisper():
    m = Mix()
    sc = scale(53, "rast", 2)
    chords = [(0, 2, 4), (3, 5, 0), (5, 0, 2), (1, 3, 5)]
    t = 0.0
    i = 0
    while t < DUR:
        chord = chords[i % len(chords)]
        fs = [freq(sc[chord[0]] - 12), freq(sc[chord[1]] - 12), freq(sc[chord[2]])]
        m.add(strings(fs, min(9.0, DUR - t), 0.16, attack=2.6, release=3.2), t, 0.9, -0.15)
        t += 8.0
        i += 1
    t = 0.0
    i = 0
    while t < DUR - 1.5:
        chord = chords[i % len(chords)]
        section = "intro" if t < 12 else "body" if t < 36 else "climb" if t < 60 else "body" if t < 84 else "outro"
        m.add(bass(freq(sc[chord[0]] - 24), 3.0, 0.5), t, 0.85, 0.0)
        steps = 4 if section == "intro" else 6 if section == "outro" else 8
        for k in range(steps):
            note = freq(sc[chord[k % 3]]) * (2 if (k >= 3 and section == "climb") else 1)
            vel = 0.85 if k % steps == 0 else 0.55 + 0.12 * (k % 3)
            m.add(piano(note, 2.8, vel), t + k * (8.0 / steps), 0.95, -0.28)
        if section == "climb" and i % 2 == 1:
            m.add(piano(freq(sc[chord[1]] + 12), 3.4, 0.5), t + 4.0, 0.8, 0.32)
        t += 8.0
        i += 1
    return m

def track_tide():
    m = Mix()
    sc = scale(50, "nahawand", 2)
    chords = [(0, 2, 4), (5, 0, 2), (3, 5, 0), (4, 6, 1)]
    t = 0.0
    i = 0
    while t < DUR:
        chord = chords[i % len(chords)]
        fs = [freq(sc[chord[0]] - 12), freq(sc[chord[1]]), freq(sc[chord[2]]), freq(sc[chord[2]] + 12)]
        m.add(strings(fs, min(13.0, DUR - t), 0.42, attack=3.6, release=4.4, vibrato=3.6), t, 1.0, 0.0)
        m.add(bass(freq(sc[chord[0]] - 24), 9.0, 0.5), t, 0.9, 0.0)
        t += 12.0
        i += 1
    for k, at in enumerate(np.arange(6.0, DUR - 6, 9.0)):
        chord = chords[int(at // 12) % len(chords)]
        m.add(piano(freq(sc[chord[2]] + 12), 4.0, 0.42), at, 0.8, 0.34 if k % 2 else -0.34)
    return m

def track_dawn():
    m = Mix()
    sc = scale(57, "ajam", 2)
    melody = [4, 6, 9, 7, 6, 4, 2, 4]
    chords = [(0, 2, 4), (3, 5, 0), (4, 6, 1), (2, 4, 6)]
    t = 0.0
    i = 0
    while t < DUR:
        chord = chords[i % len(chords)]
        m.add(strings([freq(sc[chord[0]] - 12), freq(sc[chord[1]]), freq(sc[chord[2]])], min(9.5, DUR - t), 0.18, attack=2.0, release=3.0), t, 0.85, 0.2)
        t += 8.0
        i += 1
    t = 2.0
    k = 0
    while t < DUR - 3:
        note = sc[melody[k % len(melody)]]
        m.add(bell(freq(note + 12), 3.6, 0.85 if k % 4 == 0 else 0.6), t, 0.85, 0.3 if k % 2 else -0.3)
        if k % 4 == 2:
            m.add(bell(freq(note), 4.2, 0.34), t + 0.42, 0.7, -0.2)
        t += 1.55
        k += 1
    return m

def track_oud():
    m = Mix()
    sc = scale(50, "hijaz", 2)
    pattern = [0, 4, 3, 4, 2, 4, 1, 0]
    step = 60 / 84 / 2
    t = 0.6
    k = 0
    while t < DUR - 2:
        note = sc[pattern[k % len(pattern)]]
        vel = 0.9 if k % 4 == 0 else 0.6
        m.add(pluck(freq(note), 3.0, vel, 0.62), t, 0.95, -0.2)
        if k % 8 == 0:
            m.add(pluck(freq(note - 12), 4.2, 0.66, 0.45), t, 0.85, 0.15)
        t += step
        k += 1
    t = 0.0
    i = 0
    chords = [(0, 2, 4), (3, 5, 0), (1, 3, 5), (4, 6, 1)]
    while t < DUR:
        chord = chords[i % len(chords)]
        m.add(strings([freq(sc[chord[0]] - 12), freq(sc[chord[1]])], min(9.0, DUR - t), 0.13, attack=2.4), t, 0.8, 0.25)
        t += 8.0
        i += 1
    beat = 60 / 84
    t = 36.0
    k = 0
    while t < DUR - 4:
        if k % 8 == 0:
            m.add(drum("dum", 0.9), t, 0.85, 0.0)
        elif k % 8 == 4:
            m.add(drum("tak", 0.8), t, 0.9, 0.25)
        elif k % 2 == 1:
            m.add(drum("tak", 0.3), t + 0.02, 0.55, -0.3)
        t += beat
        k += 1
    return m

def track_ney():
    m = Mix()
    sc = scale(50, "bayati", 2)
    melody = [(4, 3.2), (3, 1.6), (2, 2.4), (4, 3.0), (5, 1.8), (6, 2.6), (5, 2.0), (4, 3.4), (2, 2.8), (0, 3.6)]
    chords = [(0, 2, 4), (2, 4, 6), (1, 3, 5), (0, 2, 4)]
    t = 1.0
    k = 0
    while t < DUR - 6:
        note, length = melody[k % len(melody)]
        gain = 0.72 if t < 14 else 0.95 if t < 74 else 0.6
        m.add(ney(freq(sc[note] + 12), min(length + 1.4, 5.2), gain), t, 0.95, 0.15)
        t += length * 0.94
        k += 1
    t = 0.0
    i = 0
    while t < DUR:
        chord = chords[i % len(chords)]
        m.add(strings([freq(sc[chord[0]] - 12), freq(sc[chord[1]]), freq(sc[chord[2]])], min(11.0, DUR - t), 0.2, attack=3.0, release=4.0), t, 0.85, -0.2)
        m.add(bass(freq(sc[chord[0]] - 24), 8.0, 0.34), t, 0.8, 0.0)
        t += 10.0
        i += 1
    return m

def track_nile():
    m = Mix()
    sc = scale(53, "kurd", 2)
    beat = 60 / 76
    t = 0.0
    k = 0
    while t < DUR - 2:
        bar = k % 8
        if bar == 0:
            m.add(drum("dum", 1.0), t, 0.95, 0.0)
        elif bar == 3:
            m.add(drum("tak", 0.7), t, 0.8, 0.3)
        elif bar == 4:
            m.add(drum("dum", 0.75), t, 0.7, -0.1)
        elif bar in (2, 6):
            m.add(drum("tak", 0.35), t, 0.5, -0.35)
        t += beat
        k += 1
    t = 0.0
    i = 0
    chords = [(0, 2, 4), (0, 3, 5), (4, 6, 1), (2, 4, 0)]
    while t < DUR:
        chord = chords[i % len(chords)]
        m.add(strings([freq(sc[chord[0]] - 12), freq(sc[chord[1]])], min(10.0, DUR - t), 0.24, attack=1.8, release=3.0), t, 0.85, 0.2)
        m.add(bass(freq(sc[chord[0]] - 24), 4.0, 0.5), t, 0.9, 0.0)
        t += 8.0
        i += 1
    t = 4.0
    k = 0
    line = [2, 4, 6, 4, 2, 1, 2, 0]
    while t < DUR - 6:
        m.add(ney(freq(sc[line[k % len(line)]] + 12), 3.2, 0.55 if t < 30 else 0.72), t, 0.8, -0.25)
        t += 4.0
        k += 1
    return m

def track_cinema():
    m = Mix()
    sc = scale(48, "nahawand", 2)
    chords = [(0, 2, 4, 6), (3, 5, 0, 2), (5, 0, 2, 4), (4, 6, 1, 3)]
    t = 0.0
    i = 0
    while t < DUR:
        chord = chords[i % len(chords)]
        fs = [freq(sc[chord[0]] - 12), freq(sc[chord[1]]), freq(sc[chord[2]]), freq(sc[chord[3]])]
        swell = 0.3 + 0.16 * (1 if 24 < t < 72 else 0)
        m.add(strings(fs, min(14.0, DUR - t), swell, attack=4.0, release=5.0, vibrato=3.2), t, 1.0, 0.0)
        m.add(bass(freq(sc[chord[0]] - 24), 7.5, 0.45), t, 0.85, 0.0)
        t += 12.0
        i += 1
    motif = [4, 6, 5, 4]
    for k, at in enumerate(np.arange(3.0, DUR - 8, 6.0)):
        m.add(piano(freq(sc[motif[k % len(motif)]] + 12), 4.4, 0.55), at, 0.9, -0.25)
        if k % 2 == 0:
            m.add(pluck(freq(sc[motif[k % len(motif)]] + 24), 3.0, 0.24, 0.4), at + 2.0, 0.7, 0.3)
    t = 0.0
    while t < DUR:
        m.add(drum("dum", 0.35), t, 0.6, 0.0)
        t += 6.0
    return m

def track_lace():
    m = Mix()
    sc = scale(60, "ajam", 2)
    step = 60 / 96 / 2
    pattern = [0, 2, 4, 7, 4, 2, 5, 4]
    t = 0.8
    k = 0
    while t < DUR - 2:
        note = sc[pattern[k % len(pattern)]]
        m.add(bell(freq(note + 12), 2.4, 0.5), t, 0.85, -0.25)
        m.add(bell(freq(sc[pattern[(k + 3) % len(pattern)]]), 2.8, 0.26), t + step / 2, 0.7, 0.28)
        t += step
        k += 1
    t = 0.0
    i = 0
    chords = [(0, 2, 4), (4, 6, 1), (3, 5, 0), (5, 0, 2)]
    while t < DUR:
        chord = chords[i % len(chords)]
        m.add(strings([freq(sc[chord[0]] - 12), freq(sc[chord[1]]), freq(sc[chord[2]])], min(6.0, DUR - t), 0.12, attack=1.2, release=2.0), t, 0.8, 0.2)
        m.add(bass(freq(sc[chord[0]] - 24), 2.0, 0.3), t, 0.8, 0.0)
        t += 6.0
        i += 1
    return m


# ==========================================================================
# آلات مصرية وإيقاعاتها.
#
# القانون: أوتار معدنية كثيرة التوافقيات، تُضرب بريشة فتنقر ثم ترنّ.
# الأكورديون: آلة الأفراح المصرية؛ زفير مستمر مع فبراتو سريع.
# الطبلة: دمّ في الصدر، وتكّة على الحافة، وصفعة (كفّ) بينهما. مش درم ماشين:
# كل ضربة لها نغمة تنزل بسرعة، والفرق بين الدمّ والتكّة هو ما يجعل الإيقاع مصريًا.
# ==========================================================================

def qanun(f, dur, vel=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for k in range(1, 16):
        fk = f * k * (1 + 0.0009 * k * k)
        if fk > SR / 2.2:
            break
        amp = (0.72 ** (k - 1)) / (k ** 0.85)
        out += amp * np.sin(2 * np.pi * fk * t + rng.uniform(0, 0.4)) * np.exp(-t * (2.0 + 1.7 * k))
    # رنّة الوتر بعد النقرة
    out += 0.18 * np.sin(2 * np.pi * f * 2.002 * t) * np.exp(-t * 2.2)
    out += rng.normal(0, 1, n) * np.exp(-t * 180) * 0.16
    return out * vel * 0.26

def accordion(fs, dur, vel=1.0, attack=0.12, release=0.5):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for f in fs:
        for detune in (-0.07, 0.07):
            ff = f * (1 + detune / 100)
            for k in range(1, 9):
                if ff * k > SR / 2.2:
                    break
                amp = 1.0 / (k ** 1.25)
                out += amp * np.sin(2 * np.pi * ff * k * t + rng.uniform(0, 6.28))
    out /= max(1, len(fs) * 2 * 2.2)
    vib = 1 + 0.0035 * np.sin(2 * np.pi * 5.6 * t)
    out *= vib
    e = env(n, attack, 0.05, 0.9, release)
    return out * e * vel * 0.5

def tabla(kind="dum", vel=1.0):
    if kind == "dum":
        n = int(0.55 * SR)
        t = np.arange(n) / SR
        pitch = 62 * (1 - 0.28 * np.minimum(1, t / 0.12))
        body = np.sin(2 * np.pi * pitch * t) * np.exp(-t * 11)
        skin = rng.normal(0, 1, n) * np.exp(-t * 55) * 0.3
        return (body + skin) * vel * 0.42
    if kind == "slap":
        n = int(0.2 * SR)
        t = np.arange(n) / SR
        body = np.sin(2 * np.pi * 320 * t) * np.exp(-t * 30)
        skin = rng.normal(0, 1, n) * np.exp(-t * 60) * 0.6
        return (body * 0.6 + skin) * vel * 0.26
    n = int(0.14 * SR)
    t = np.arange(n) / SR
    body = np.sin(2 * np.pi * 520 * t) * np.exp(-t * 55)
    skin = rng.normal(0, 1, n) * np.exp(-t * 95) * 0.7
    return (body * 0.45 + skin) * vel * 0.24

# إيقاعات مصرية: D دمّ، T تكّة، S صفعة، . سكتة
RHYTHMS = {
    "maqsum": "D.T.TD.T.",
    "baladi": "DD.TD.T.",
    "saidi": "D.T..D.T",
    "malfuf": "DTT.DTT.",
}

def play_rhythm(mix, pattern, start, end, beat, gain=1.0, fill_every=8):
    """يضرب الإيقاع على الشبكة، ويعمل «تسديدة» كل عدة دورات."""
    steps = len(pattern)
    t = start
    index = 0
    bar = 0
    while t < end:
        symbol = pattern[index % steps]
        if symbol != ".":
            kind = {"D": "dum", "T": "tak", "S": "slap"}[symbol]
            vel = 0.95 if symbol == "D" else 0.7 if symbol == "T" else 0.85
            if bar % fill_every == fill_every - 1 and index % steps >= steps - 2:
                vel *= 1.1
            mix.add(tabla(kind, min(1.2, vel)), t, gain, 0.0 if symbol == "D" else 0.12)
        t += beat
        index += 1
        if index % steps == 0:
            bar += 1

# ==========================================================================
# خمسة مقاطع أخرى: الشوق، والفرح، والحزن الخفيف، والدفء، والتهنئة.
# كلها من نفس المواد: موجات تُحسب هنا، ولا عيّنة ولا تسجيل لأحد.
# ==========================================================================

def track_longing():
    """شوق: ناي متقطّع بمسافات، ووتر منخفض ينتظر."""
    m = Mix()
    sc = scale(50, "kurd", 2)
    chords = [(0, 2, 4), (1, 3, 5), (0, 2, 4), (2, 4, 6)]
    t = 0.0
    i = 0
    while t < DUR:
        chord = chords[i % len(chords)]
        m.add(strings([freq(sc[chord[0]] - 12), freq(sc[chord[1]]), freq(sc[chord[2]])], min(14.0, DUR - t), 0.22, attack=4.2, release=5.0, vibrato=3.4), t, 0.9, -0.1)
        m.add(bass(freq(sc[chord[0]] - 24), 10.0, 0.3), t, 0.8, 0.0)
        t += 12.0
        i += 1
    phrases = [(4, 4.0, 2.0), (3, 2.4, 3.0), (2, 5.0, 1.5), (4, 3.0, 2.5), (5, 4.5, 2.0), (3, 3.0, 3.5), (2, 5.5, 1.0)]
    t = 3.0
    k = 0
    while t < DUR - 8:
        note, length, rest = phrases[k % len(phrases)]
        m.add(ney(freq(sc[note] + 12), min(length + 1.0, 6.0), 0.72 if k % 3 else 0.9), t, 0.9, 0.18)
        t += length + rest
        k += 1
    for k, at in enumerate(np.arange(10.0, DUR - 10, 11.0)):
        m.add(piano(freq(sc[[2, 4, 3][k % 3]]), 5.0, 0.34), at, 0.7, -0.3)
    return m

def track_zaffa():
    """زفّة: إيقاع بلدي، وأكورديون الفرح، وعود يردّ عليه، وقانون يزخرف."""
    m = Mix()
    sc = scale(50, "hijaz", 2)
    beat = 60 / 100
    play_rhythm(m, RHYTHMS["baladi"], 0.0, DUR - 2, beat, 0.95)
    # أكورديون: لحن الفرح، جملة قصيرة تتكرّر وترتفع في النصف الثاني
    phrase = [(4, 1.0), (5, 0.5), (6, 1.0), (5, 0.5), (4, 1.0), (3, 1.0), (4, 1.5), (2, 0.5)]
    t = 2.0
    k = 0
    while t < DUR - 6:
        note, length = phrase[k % len(phrase)]
        lift = 12 if 36 < t < 72 and k % 4 >= 2 else 0
        m.add(accordion([freq(sc[note] + lift), freq(sc[note] + lift) * 2], length * beat * 2.1, 0.62), t, 0.95, 0.18)
        t += length * beat * 2.0
        k += 1
    # عود يردّ بين الجمل
    for k, at in enumerate(np.arange(1.0, DUR - 3, 2.0)):
        note = sc[[0, 2, 4, 3][k % 4]]
        m.add(pluck(freq(note), 1.6, 0.55 if k % 2 else 0.7, 0.62), at, 0.85, -0.25)
    # قانون يزخرف في الذروة
    for k, at in enumerate(np.arange(36.0, min(DUR - 6, 78.0), 0.5)):
        m.add(qanun(freq(sc[[6, 5, 4, 6, 7, 6][k % 6]] + 12), 1.2, 0.32), at, 0.55, 0.32)
    # وتريات تثبّت المقام
    t = 0.0
    i = 0
    chords = [(0, 2, 4), (3, 5, 0), (4, 6, 1), (0, 2, 4)]
    while t < DUR:
        chord = chords[i % len(chords)]
        m.add(strings([freq(sc[chord[0]] - 12), freq(sc[chord[1]])], min(6.0, DUR - t), 0.14, attack=0.8, release=1.4), t, 0.75, 0.2)
        t += 6.0
        i += 1
    return m

def track_huzn():
    """حنين: أكورديون بطيء على النهاوند، وقانون ينقر بين الجمل. للذكرى والحزن الخفيف."""
    m = Mix()
    sc = scale(48, "nahawand", 2)
    chords = [(0, 2, 4), (5, 0, 2), (3, 5, 0), (4, 6, 1)]
    t = 0.0
    i = 0
    while t < DUR:
        chord = chords[i % len(chords)]
        m.add(strings([freq(sc[chord[0]] - 12), freq(sc[chord[1]])], min(12.0, DUR - t), 0.18, attack=3.6, release=4.6, vibrato=3.0), t, 0.85, 0.15)
        m.add(bass(freq(sc[chord[0]] - 24), 8.0, 0.28), t, 0.8, 0.0)
        t += 10.0
        i += 1
    melody = [(6, 2.6), (5, 1.4), (4, 2.8), (2, 1.6), (4, 2.2), (3, 3.0), (2, 2.0), (0, 3.4)]
    t = 2.0
    k = 0
    while t < DUR - 8:
        note, length = melody[k % len(melody)]
        m.add(accordion([freq(sc[note]), freq(sc[note]) * 2], min(length + 0.8, 4.2), 0.5), t, 0.9, -0.18)
        t += length * 1.05
        k += 1
    for k, at in enumerate(np.arange(5.0, DUR - 6, 4.5)):
        m.add(qanun(freq(sc[[2, 4, 3, 0][k % 4]] + 12), 2.4, 0.26), at, 0.6, 0.3 if k % 2 else -0.3)
    return m

def track_liqaa():
    """لقاء: راست دافئ، قانون يعزف أربيجيو، وأكورديون يمدّ تحته. للرومانسي الهادئ."""
    m = Mix()
    sc = scale(53, "rast", 2)
    chords = [(0, 2, 4), (4, 6, 1), (3, 5, 0), (5, 0, 2)]
    beat = 60 / 76
    t = 0.0
    i = 0
    while t < DUR:
        chord = chords[i % len(chords)]
        m.add(accordion([freq(sc[chord[0]] - 12), freq(sc[chord[1]])], min(7.5, DUR - t), 0.2), t, 0.85, 0.1)
        m.add(bass(freq(sc[chord[0]] - 24), 4.0, 0.4), t, 0.8, 0.0)
        t += 8.0
        i += 1
    # قانون: أربيجيو صاعد، ويهدأ في المقدمة والخاتمة
    t = 0.5
    i = 0
    step = beat / 2
    while t < DUR - 2:
        chord = chords[i % len(chords)]
        note = sc[chord[i % 3]] * (2 if i % 4 >= 2 else 1)
        gain = 0.34 if t < 10 or t > DUR - 12 else 0.5
        m.add(qanun(freq(note), 2.0, gain), t, 0.9, -0.2)
        t += step
        i += 1
    # إيقاع خفيف في وسط المقطع فقط
    play_rhythm(m, RHYTHMS["maqsum"], 24.0, DUR - 18, beat, 0.42)
    return m

def track_tahnia():
    """تهنئة: أجراس سعيدة ووتريات خفيفة، لإعلان خبر حلو."""
    m = Mix()
    sc = scale(60, "ajam", 2)
    chords = [(0, 2, 4), (3, 5, 0), (4, 6, 1), (5, 0, 2)]
    beat = 60 / 88
    t = 0.0
    i = 0
    while t < DUR:
        chord = chords[i % len(chords)]
        m.add(strings([freq(sc[chord[0]] - 12), freq(sc[chord[1]]), freq(sc[chord[2]])], min(6.0, DUR - t), 0.14, attack=0.9, release=1.6), t, 0.8, 0.18)
        m.add(bass(freq(sc[chord[0]] - 24), 2.4, 0.32), t, 0.8, 0.0)
        t += 6.0
        i += 1
    melody = [4, 6, 7, 6, 4, 2, 4, 7]
    t = 0.8
    k = 0
    while t < DUR - 4:
        m.add(bell(freq(sc[melody[k % len(melody)]] + 12), 2.2, 0.5 if k % 4 == 0 else 0.34), t, 0.85, 0.25 if k % 2 else -0.25)
        t += beat * 1.5
        k += 1
    for k, at in enumerate(np.arange(4.0, DUR - 4, 2.0)):
        if k % 4 == 0:
            m.add(drum("tak", 0.3), at, 0.4, -0.25)
    return m

def track_sakina():
    """سكينة: صبا هادئة جدًا، قانون متفرّق ووتر خفيف بلا إيقاع. للعزاء أو رسالة صامتة."""
    m = Mix()
    sc = scale(50, "saba", 2)
    chords = [(0, 2, 4), (2, 4, 6), (1, 3, 5), (0, 2, 4)]
    t = 0.0
    i = 0
    while t < DUR:
        chord = chords[i % len(chords)]
        m.add(strings([freq(sc[chord[0]] - 12), freq(sc[chord[1]])], min(14.0, DUR - t), 0.16, attack=4.6, release=5.2, vibrato=2.6), t, 0.85, 0.0)
        t += 12.0
        i += 1
    notes = [4, 3, 2, 1, 2, 0]
    t = 4.0
    k = 0
    while t < DUR - 8:
        m.add(qanun(freq(sc[notes[k % len(notes)]] + 12), 3.6, 0.3), t, 0.7, 0.25 if k % 2 else -0.25)
        t += 5.5
        k += 1
    for k, at in enumerate(np.arange(12.0, DUR - 12, 14.0)):
        m.add(bass(freq(sc[[0, 2][k % 2]] - 24), 10.0, 0.22), at, 0.7, 0.0)
    return m

TRACKS = {
    "whisper": track_whisper,
    "tide": track_tide,
    "dawn": track_dawn,
    "oud": track_oud,
    "ney": track_ney,
    "nile": track_nile,
    "cinema": track_cinema,
    "lace": track_lace,
    "longing": track_longing,
    "zaffa": track_zaffa,
    "huzn": track_huzn,
    "liqaa": track_liqaa,
    "tahnia": track_tahnia,
    "sakina": track_sakina,
}

if __name__ == "__main__":
    for name, build in TRACKS.items():
        left, right = build().stereo()
        export(name, left, right)
