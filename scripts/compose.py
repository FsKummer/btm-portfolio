"""Render the original Bitrot Brawl score. Run with: uv run scripts/compose.py"""
# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy", "lameenc"]
# ///
from pathlib import Path
import numpy as np
import lameenc

RATE = 32000
TAU = 2 * np.pi
DEST = Path(__file__).resolve().parents[1] / "public/assets/audio"

# Sixteenth-note tracker patterns. Pitch is relative to the active bass note.
SCORES = {
    "insert-coin": (110, [45, 41, 48, 43, 45, 41, 43, 40],
                    [(0, 12, 3), (4, 19, 2), (7, 17, 1), (8, 15, 3), (12, 10, 2), (15, 12, 1)]),
    "voltage-run": (128, [40, 40, 43, 38, 40, 48, 43, 38],
                    [(0, 19, 2), (3, 15, 1), (5, 17, 2), (8, 12, 2), (11, 19, 1), (12, 22, 2), (15, 17, 1)]),
    "rustwater": (121, [42, 38, 45, 40, 42, 38, 40, 37],
                  [(1, 12, 2), (4, 15, 2), (7, 17, 1), (9, 19, 3), (13, 15, 1), (15, 10, 1)]),
    "switchyard": (116, [39, 46, 41, 37, 39, 44, 42, 34],
                   [(0, 19, 2), (3, 15, 1), (6, 10, 2), (9, 14, 1), (11, 17, 3), (15, 12, 1)]),
    "kernel-panic": (148, [38, 39, 38, 36, 38, 44, 41, 37],
                     [(0, 12, 2), (2, 13, 1), (5, 19, 2), (8, 18, 1), (10, 13, 1), (12, 12, 2), (15, 7, 1)]),
    "city-restored": (112, [48, 43, 45, 41],
                      [(0, 16, 3), (4, 19, 3), (8, 24, 4), (13, 19, 2)]),
}


def instrument(note, length, voice):
    t = np.arange(max(1, round(length * RATE))) / RATE
    f = 440 * 2 ** ((note - 69) / 12)
    phase = TAU * f * t
    if voice == "lead":
        vibrato = .1 * np.sin(TAU * 5.3 * t) * np.minimum(1, t * 6)
        sample = np.sin(phase + vibrato + 1.6 * np.exp(-8*t) * np.sin(phase * 2))
        sample += .26 * np.sin(phase * 2.003 + vibrato)
        decay = .55 + .45 * np.exp(-4*t)
    elif voice == "bass":
        sample = np.sin(phase + 2.7 * np.exp(-17*t) * np.sin(phase))
        sample += .32 * np.sin(phase * .5)
        decay = .48 + .52 * np.exp(-9*t)
    elif voice == "chord":
        sample = np.sin(phase + 1.8 * np.sin(phase * 2) * np.exp(-11*t))
        sample += .35 * np.sin(phase * 1.005)
        decay = np.exp(-4*t)
    else:
        sample = np.sin(phase + 2.2 * np.sin(phase * 3) * np.exp(-15*t))
        decay = np.exp(-13*t)
    edge = np.minimum(1, t / .005) * np.minimum(1, np.maximum(0, length-t) / .035)
    return sample * decay * edge


def drum(kind, rng):
    length = {"kick": .27, "snare": .17, "hat": .065, "open": .19, "tom": .21}[kind]
    t = np.arange(int(RATE * length)) / RATE
    noise = rng.normal(0, .58, len(t))
    high = np.diff(noise, prepend=noise[0])
    if kind == "kick":
        return np.sin(TAU * (50*t + 4.4*(1-np.exp(-42*t)))) * np.exp(-17*t) + high*.08*np.exp(-160*t)
    if kind == "snare":
        return (.7*high + .48*np.sin(TAU*178*t)) * np.exp(-24*t)
    if kind == "tom":
        return np.sin(TAU * (90*t + 1.2*(1-np.exp(-32*t)))) * np.exp(-18*t)
    return high * np.exp(-t * (75 if kind == "hat" else 25))


def render(title, bpm, roots, melody):
    step = 60 / bpm / 4
    frames = round(len(roots) * 16 * step * RATE)
    mix = np.zeros((frames, 2))
    rng = np.random.default_rng(sum(map(ord, title)))

    def put(at, sample, gain, pan=0):
        # Wrap the release tails into the opening downbeat for seamless looping.
        start = round(at * step * RATE) % frames
        stereo = sample[:, None] * np.array([1-pan, 1+pan]) * gain
        first = min(len(stereo), frames-start)
        mix[start:start+first] += stereo[:first]
        if first < len(stereo):
            mix[:len(stereo)-first] += stereo[first:]

    for bar, root in enumerate(roots):
        at = bar * 16
        chord = (0, 4 if title == "city-restored" or bar in (1, 2, 5) else 3, 7)
        for tick in range(0, 16, 2):
            put(at+tick, drum("open" if tick == 14 else "hat", rng), .085 if tick % 4 else .13, .22)
        for tick in ([0, 3, 8, 10, 14] if title == "kernel-panic" else [0, 6, 8, 14]):
            put(at+tick, drum("kick", rng), .85)
        for tick in (4, 12):
            put(at+tick, drum("snare", rng), .45, -.10)
            put(at+tick+.7, drum("snare", rng), .07, .35)
        for tick, interval, duration in [(0, 0, 2.4), (3, 0, .8), (6, 7, 1.6), (8, 0, 2.6), (11, 12, 1), (14, 7, 1.5)]:
            put(at+tick, instrument(root+interval, step*duration, "bass"), .48)
        for tick in (2, 7, 10, 14):
            for j, interval in enumerate(chord):
                put(at+tick, instrument(root+12+interval, step*1.7, "chord"), .09, (j-1)*.32)
        for i, (tick, interval, duration) in enumerate(melody):
            pitch = root + 12 + interval + (12 if bar == len(roots)-1 and i >= 4 else 0)
            lead = instrument(pitch, step*duration*.94, "lead")
            put(at+tick, lead, .26, -.14)
            put(at+tick+2.8, lead, .075, .55)
        if bar % 2 == 1:
            for tick, interval in zip([9, 11, 13, 15], [7, 12, 15, 19]):
                put(at+tick, instrument(root+24+interval, step*1.3, "bell"), .11, .47)
        if bar % 4 == 3:
            for tick in (13, 14.5, 15.3):
                put(at+tick, drum("tom", rng), .24, (tick-14)*.24)
    master = np.tanh(mix * 1.12)
    pcm = np.asarray(master / max(1, np.max(np.abs(master))) * 28500, dtype="<i2")
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(144)
    encoder.set_in_sample_rate(RATE)
    encoder.set_channels(2)
    encoder.set_quality(2)
    (DEST / (title + ".mp3")).write_bytes(encoder.encode(pcm.tobytes()) + encoder.flush())


if __name__ == "__main__":
    DEST.mkdir(parents=True, exist_ok=True)
    for name, score in SCORES.items():
        render(name, *score)
