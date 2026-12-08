"""Render the original score with uv run scripts/compose.py [cue ...]."""

# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy", "scipy", "soundfile>=0.13"]
# ///
import argparse
import re
from functools import cache

import numpy as np
import soundfile as sf
from arcade_chip import RATE, Chip
from drum_kit import kit
from sample_audio import AUDIO
from score import SONGS

SEMITONES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
CHORDS = {"m": (3, 7, 12), "m7": (3, 7, 10), "maj7": (4, 7, 11), "7": (4, 7, 10), "5": (7, 12, 19)}

# A bass player and a drummer share a pattern per district. Bass entries are
# tick:interval:gate. Kicks, backbeats and chord stabs each have their own grid.
GROOVES = {
    "voltage-run": (
        "0:0:2.1 3:12:.8 5:0:1.3 7:7:.8 8:0:2.6 11:10:.7 14:7:1",
        (0, 6, 8, 13),
        (4, 12),
        (2, 6.5, 10, 14.5),
        0.09,
    ),
    "rustwater": ("0:0:3.3 5:7:1.4 8:0:1.8 10:12:1.1 13:7:1.7", (0, 7.5, 10), (4, 12), (3, 7, 11, 14), 0.24),
    "switchyard": (
        "0:0:1 2:0:1.2 5:12:.8 7:7:.7 9:0:2 12:7:1 14:12:1",
        (0, 3, 8, 10.5, 14),
        (4, 11, 13),
        (1.5, 6, 9, 14),
        0.04,
    ),
    "kernel-panic": (
        "0:0:1.6 3:0:.8 4:12:.9 6:0:1.5 8:0:1.5 11:7:1 13:0:.9 15:7:.7",
        (0, 4, 8, 12),
        (4, 12),
        (0, 3, 8, 11),
        0.0,
    ),
    "dock-enforcer": (
        "0:0:2.5 3:0:.9 6:7:1.4 8:0:2.8 12:12:.9 14:7:1.4",
        (0, 5.5, 10, 14),
        (8,),
        (0, 3, 6, 12),
        0.08,
    ),
    "black-flag": (
        "0:0:1.5 3:7:.7 4:0:1.3 6:12:1 8:0:1.4 11:7:.7 12:0:1 14:7:.9",
        (0, 3.33, 6, 8, 11.33, 14),
        (4, 12),
        (0, 4, 7, 12),
        0.0,
    ),
    "insert-coin": (
        "0:0:2.6 4:7:.9 6:12:.9 8:0:2.5 11:7:1 14:12:1",
        (0, 6, 8, 14),
        (4, 12),
        (2, 7, 10, 14),
        0.10,
    ),
    "city-restored": ("0:0:3 4:7:1.4 7:12:.8 8:0:3.5 13:7:1.8", (0, 6, 8), (4, 12), (0, 6, 10), 0.06),
}


def pitch_class(name):
    return SEMITONES[name[0]] + name.count("#") - name.count("b")


def entries(phrase):
    for entry in phrase.split():
        tick, note, gate = entry.split(":")
        yield float(tick), note, float(gate)


def midi(note):
    return pitch_class(note[:-1]) + 12 * (int(note[-1]) + 1)


def chord(symbol):
    root, quality = re.fullmatch(r"([A-G][#b]?)(.*)", symbol).groups()
    note = pitch_class(root) + 36
    return note, CHORDS[quality]


def arrange(title, tune):
    chip = Chip(60 / tune.bpm / 4)
    bass, lead, comp, answer = tune.voices
    for channel, (patch, pan) in enumerate(
        ((bass, 0xC0), (lead, 0xC0), (comp, 0x80), (comp, 0x40), (answer, 0x40))
    ):
        chip.patch(channel, patch, pan)
    groove, kicks, backbeat, stabs, swing = GROOVES[title]
    drums = []
    for bar, index in enumerate(map(int, tune.form)):
        start = bar * 16
        root, (third, fifth, seventh) = chord(tune.chords.split()[index])
        bridge = index in (4, 5, 6)
        turnaround = bar % 4 == 3

        def time(tick, bar_start=start):
            return bar_start + tick + (swing if int(tick) % 2 else 0)

        def drum(tick, name, velocity, speed=1):
            drums.append((time(tick), name, velocity, speed))

        for tick, offset, gate in entries(groove):
            note = root + int(offset)
            if offset == "10" and seventh != 10:
                note = root + fifth
            if turnaround and tick >= 14:
                next_index = int(tune.form[(bar + 1) % len(tune.form)])
                next_root, _ = chord(tune.chords.split()[next_index])
                note = next_root - 1
            chip.note(time(tick), 0, note, gate, 3 if tick in (0, 8) else 6)
        for tick in stabs:
            if bridge and tick == stabs[-1]:
                continue
            gate = 1.55 if bridge else 0.88
            if title in ("city-restored", "dock-enforcer"):
                gate = 2.45 if tick % 4 == 0 else 1.1
            # Spread the guide tones across the chip's hardware pan positions.
            chip.note(time(tick), 2, root + 12 + third, gate, 15)
            chip.note(time(tick) + 0.04, 3, root + (seventh if tick >= 8 else fifth) + 12, gate * 0.92, 16)

        melody = list(entries(tune.melody[index]))
        for n, (tick, note, gate) in enumerate(melody):
            scoop = -0.85 if gate >= 2.5 and (n == 0 or bridge) else 0
            chip.note(time(tick), 1, midi(note), gate, 1 if gate >= 2.5 else 4, scoop)
        # Short answers in the gaps of the melody, then a harmony voice on the return.
        answers = (
            ((6.4, fifth, 1.0), (13.8, third, 1.25))
            if index % 2 == 0
            else ((9.5, seventh, 1), (14.2, fifth, 1.2))
        )
        if bar % 4 != 0:
            for tick, interval, gate in answers:
                chip.note(time(tick), 4, root + 24 + interval, gate, 14 if bridge else 11)
        if bar >= len(tune.form) - 4 and index % 2 == 0:
            for tick, note, gate in melody[:2]:
                chip.pulse(time(tick) + 0.06, midi(note) - 12, min(2, gate), 11)
        elif bridge and index % 2:
            for tick, interval in ((12, third), (13, fifth), (14, seventh), (15, 12)):
                chip.pulse(time(tick), root + 24 + interval, 0.66, 12)

        for tick in kicks:
            drum(tick, "kick", 0.88 if tick in (0, 8) else 0.68, 0.93 if title == "dock-enforcer" else 1)
        for tick in backbeat:
            drum(tick, "snare", 0.96 if tick in (4, 8, 12) else 0.50, 0.85 if title == "dock-enforcer" else 1.05)
            if title in ("voltage-run", "insert-coin", "city-restored") or (bridge and tick == 12):
                drum(tick + 0.10, "clap", 0.49)
        for tick in range(0, 16, 2):
            opened = tick == (6 if title == "switchyard" else 14) and (bar % 2 == 1 or bridge)
            drum(
                tick + (0.08 if tick % 4 else 0),
                "open" if opened else "hat",
                0.40 if opened else 0.31 if tick % 4 == 0 else 0.20,
            )
        if title in ("rustwater", "switchyard") or bridge:
            for tick in (3, 10.5, 15) if title == "rustwater" else (5.5, 9, 15):
                drum(
                    tick,
                    "conga" if title == "rustwater" else "bell",
                    0.29 if tick == 9 else 0.2,
                    1.16 if tick == 15 else 0.95,
                )
        if bar % 2:
            drum(3, "snare", 0.22, 1.16)
            if title == "switchyard":
                drum(15.5, "hat", 0.21)
        if turnaround:
            fill = (
                ((12.8, 1.18), (14, 0.97), (15, 0.78))
                if title != "black-flag"
                else ((13.33, 1.15), (14, 1.02), (14.67, 0.90), (15.33, 0.76))
            )
            for tick, speed in fill:
                drum(tick, "tom", 0.53 if tick >= 15 else 0.39, speed)
        if bar in (0, len(tune.form) // 2):
            drum(0, "crash", 0.43)
    return chip, drums


def render(title, tune, samples):
    chip, events = arrange(title, tune)
    fm = chip.render(len(tune.form) * 16)
    # Narrow the chip's hard L/R switches for headphones and small stereo speakers.
    fm = 0.72 * fm + 0.28 * fm[:, ::-1]
    fm *= 0.151 / np.sqrt(np.mean(fm**2))
    step = RATE * chip.tick
    drum_bus = np.zeros(len(fm), dtype=np.float32)

    @cache
    def sample(name, speed):
        sound = samples[name]
        return np.interp(np.arange(0, len(sound), speed), np.arange(len(sound)), sound).astype(np.float32)

    levels = {
        "kick": 0.67,
        "snare": 0.59,
        "clap": 0.43,
        "hat": 0.40,
        "open": 0.42,
        "conga": 0.52,
        "tom": 0.55,
        "crash": 0.39,
        "bell": 0.43,
    }
    for tick, name, velocity, speed in events:
        sound = sample(name, speed) * levels[name] * velocity
        at = round(tick * step) % len(fm)
        n = min(len(sound), len(fm) - at)
        drum_bus[at : at + n] += sound[:n]
        if n < len(sound):
            drum_bus[: len(sound) - n] += sound[n:]
    mix = fm + (0.91 * np.tanh(1.24 * drum_bus))[:, None]
    mix = np.tanh(mix * 1.18)
    mix *= min(0.90 / np.max(abs(mix)), 0.197 / np.sqrt(np.mean(mix**2)))
    # Remove sub-cycle discontinuities at the loop point while preserving the downbeat.
    for edge, duration in ((mix, 0.0015), (mix[::-1], 0.004)):
        n = round(duration * RATE)
        edge[:n] *= (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, n)))[:, None]
    path = AUDIO / (title + ".mp3")
    # libsndfile writes LAME gapless metadata. The decoded buffer is one exact loop.
    sf.write(path, mix, RATE, format="MP3", bitrate_mode="VARIABLE", compression_level=0.44)
    print(f"{title:14s} {len(fm) / RATE:5.2f}s  {path.stat().st_size // 1024:4d} KiB", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cues", nargs="*", metavar="cue")
    args = parser.parse_args()
    if set(args.cues) - SONGS.keys():
        parser.error("choose from " + ", ".join(SONGS))
    AUDIO.mkdir(parents=True, exist_ok=True)
    sounds = kit()
    for title in args.cues or SONGS:
        render(title, SONGS[title], sounds)
