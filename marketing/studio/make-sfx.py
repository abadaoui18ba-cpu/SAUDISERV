"""Synthesises the small UI sounds used under the reels (taps, typing, transitions, success).
Run once: python3 make-sfx.py  ->  assets/sfx/*.wav"""
import wave
import numpy as np

SR = 44100
rng = np.random.default_rng(7)


def save(name, x):
    x = np.clip(x, -1, 1)
    with wave.open(f'assets/sfx/{name}.wav', 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())


def t(d):
    return np.arange(int(SR * d)) / SR


# tap: a soft glassy click
tt = t(0.09)
tap = (0.6 * np.sin(2 * np.pi * 1500 * tt) + 0.25 * np.sin(2 * np.pi * 3100 * tt)) * np.exp(-tt / 0.011)
tap[:90] += rng.normal(0, 0.25, 90) * np.linspace(1, 0, 90)
save('tap', tap * 0.55)

# type: a tiny tick for each digit
tt = t(0.05)
typ = np.sin(2 * np.pi * 2600 * tt) * np.exp(-tt / 0.006)
typ[:40] += rng.normal(0, 0.2, 40) * np.linspace(1, 0, 40)
save('type', typ * 0.35)

# whoosh: band-limited noise that swells and fades
n = int(SR * 0.6)
F = np.fft.rfft(rng.normal(0, 1, n)); f = np.fft.rfftfreq(n, 1 / SR)
F *= np.exp(-((np.log(f + 1) - np.log(900)) ** 2) / (2 * 0.8 ** 2))
w = np.fft.irfft(F, n); w /= np.abs(w).max()
save('whoosh', w * np.sin(np.pi * np.linspace(0, 1, n)) ** 2 * 0.35)

# chime: two soft bell notes, for approvals and "ready"
tt = t(0.9)
bell = lambda fr, d: (np.sin(2 * np.pi * fr * tt) + 0.3 * np.sin(4 * np.pi * fr * tt)) * np.exp(-tt / d)
off = int(SR * 0.085)
c = bell(1318.5, 0.22); c2 = np.zeros_like(tt); c2[off:] = bell(1760, 0.3)[:len(tt) - off]
c = (c + c2) / 2.6; c[:200] *= np.linspace(0, 1, 200)
save('chime', c * 0.5)
