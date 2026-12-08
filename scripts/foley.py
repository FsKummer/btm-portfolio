"""Build the in-game combat bank with uv run scripts/foley.py /path/to/Hitstop-Punch-Hit-SFX-FREE-Lite.zip."""

# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy", "scipy", "soundfile>=0.13"]
# ///
import argparse
import json
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import soundfile as sf
from sample_audio import AUDIO, mono, recording
from scipy.signal import butter, sosfilt

RATE = 24000
PACK = {
    "glove": "punch_medium_01",
    "boot": "kick_light_01",
    "air": "whoosh_light_01",
    "guard": "block_guard_01",
    "freeze": "hitstop_freeze_01",
}
SHOES = ("footstep_1", "footstep_3", "footstep_6")
CLOTH = ("cloth_1", "cloth_3")
FLOOR_TOUCH = "drop_leather"
ELEVEN = Path(__file__).parent / "audio/elevenlabs"
STUDIO_CUES = ("kick", "jump", "land", "slam", "special", "select", "confirm")
# Contact offsets in seconds after mono() removes leading silence from each performance.
PUNCH_TAKES = {
    "punch": (("jab-a", 0.020), ("jab-b", 0.015), ("jab-c", 0.099)),
    "heavy": (("hook-a", 0.175), ("hook-b", 0.071), ("hook-c", 0.171)),
}


def build(zip_path):
    with ZipFile(zip_path) as archive:
        waves = {Path(p).stem: p for p in archive.namelist() if p.endswith(".wav")}
        sounds = {key: mono(BytesIO(archive.read(waves[name])), RATE) for key, name in PACK.items()}
    for name in (*SHOES, *CLOTH, FLOOR_TOUCH):
        sounds[name] = mono(recording("kenney", "addons/kenney rpg audio/" + name + ".ogg"), RATE)
    # This take has a long leading shuffle. Align its heel transient with the foot plant.
    sounds["footstep_3"] = sounds["footstep_3"][round(0.068 * RATE) :]
    for name in STUDIO_CUES:
        take = mono(ELEVEN / (name + ".mp3"), RATE)
        # Keep the transient on the animation frame and remove trailing studio silence.
        audible = np.flatnonzero(abs(take) > 0.035)
        attack = np.flatnonzero(abs(take) > 0.1)[0] if name in ("select", "confirm") else audible[0]
        sounds[name] = take[max(0, attack - round(0.002 * RATE)) : audible[-1] + round(0.07 * RATE)]

    def layer(name, gain, at=0, speed=1, lp=9000, hp=38, length=0.5, skip=0):
        original = sounds[name]
        index = np.arange(round(RATE * length)) * speed + round(skip * RATE)
        cut = np.interp(index[index < len(original) - 1], np.arange(len(original)), original)
        filtered = sosfilt(butter(2, [hp, lp], fs=RATE, btype="bandpass", output="sos"), cut)
        tail = min(len(filtered), round(RATE * 0.025))
        filtered[-tail:] *= np.linspace(1, 0, tail)
        return round(at * RATE), gain * filtered

    def weight(hz, gain, decay, at=0):
        # Short, damped resonances add weight to a sole or a body striking a hard surface.
        t = np.arange(round(RATE * decay * 6)) / RATE
        hit = np.sin(2 * np.pi * (hz * t + 0.38 * (1 - np.exp(-45 * t)))) + 0.24 * np.sin(
            2 * np.pi * hz * 1.58 * t
        )
        return round(RATE * at), hit * np.exp(-t / decay) * np.minimum(1, t / 0.003) * gain

    pieces, cues = [], {}
    end = 0

    def cue(name, *layers, room=0.07):
        nonlocal end
        if name in STUDIO_CUES:
            speed = (1.0, 0.96, 1.045)[len(cues.get(name, []))]
            layers = [(start, 0.28 * sound) for start, sound in layers]
            layers.append(layer(name, 0.98, speed=speed, length=0.85))
        dry = np.zeros(max(start + len(a) for start, a in layers))
        for start, a in layers:
            dry[start : start + len(a)] += a
        # Two unobtrusive early reflections, baked into the mono cues for phone speakers.
        a, b = round(0.027 * RATE), round(0.053 * RATE)
        clip = np.pad(dry, (0, b))
        clip[a : a + len(dry)] += dry * room
        clip[b:] += dry * room * 0.43
        clip = np.tanh(clip * 1.35)
        clip *= 0.88 / max(0.001, abs(clip).max())
        clip[:18] *= np.linspace(0, 1, 18)
        clip[-100:] *= np.linspace(1, 0, 100)
        cues.setdefault(name, []).append([end, len(clip)])
        pieces.extend((clip, np.zeros(180)))
        end += len(clip) + 180

    for name, takes in PUNCH_TAKES.items():
        heavy = name == "heavy"
        for take, contact in takes:
            sounds[take] = mono(ELEVEN / (take + ".mp3"), RATE)
            # Parallel midrange keeps the contact audible on a phone without clipping the low thud.
            cut = {"skip": contact, "length": 0.24 if heavy else 0.14}
            cue(
                name,
                layer(take, 0.80, hp=62, lp=7600, **cut),
                layer(take, 0.85 if heavy else 0.38, hp=215, lp=3600, **cut),
                room=0.055 if heavy else 0.025,
            )

    for i, sole in enumerate(SHOES):
        cloth = CLOTH[i % 2]
        pitch = (1.07, 0.94, 1.00)[i]
        cue(
            "swing",
            layer("air", 0.64, speed=1.33 - i * 0.09, hp=460, length=0.18),
            layer(cloth, 0.22, 0.004, 1.35 + i * 0.07, 4700, 550, 0.115),
            room=0.02,
        )
        cue(
            "step",
            layer(sole, 0.72, speed=pitch, lp=4200, length=0.15),
            layer(cloth, 0.14, 0.018, 1.4, 3400, 520, 0.075),
            room=0.025,
        )
        cue(
            "land",
            layer(sole, 0.79, speed=0.88 + i * 0.04, lp=5200, length=0.19),
            layer(SHOES[(i + 1) % 3], 0.38, 0.032 + i * 0.008, 1.03, 3600, 110, 0.14),
            layer(cloth, 0.23, 0.048, 1.15, 4400, 270, 0.17),
            weight(86 + i * 4, 0.29, 0.033),
        )
        cue(
            "fall",
            layer(FLOOR_TOUCH, 0.71, speed=0.73 + i * 0.04, lp=3400, skip=0.105),
            layer("boot", 0.34, 0.013, 0.73, 1900, 55, 0.18),
            layer(cloth, 0.38, 0.057, 0.86, 4300, 240, 0.23),
            layer(sole, 0.21, 0.116, 1.15, 3000, 130, 0.14),
            weight(66 + i * 3, 0.40, 0.055),
            room=0.12,
        )
    for i in range(2):
        cloth, sole = CLOTH[i], SHOES[i]
        cue(
            "kick",
            layer("boot", 0.92, speed=0.85 + i * 0.06, lp=7100),
            layer(sole, 0.47, 0.009, 0.83, 3300, 110, 0.15),
            layer(cloth, 0.2, 0.026, 1.17, 4700, 400, 0.13),
            weight(89 + i * 6, 0.3, 0.036),
            room=0.09,
        )
        cue(
            "jump",
            layer(sole, 0.64, speed=1.19 + i * 0.07, lp=3600, length=0.10),
            layer(cloth, 0.70, 0.022, 1.25, 6500, 290, 0.15),
            layer("air", 0.23, 0.044, 1.26, 5800, 690, 0.14),
            room=0.025,
        )
        cue(
            "hurt",
            layer("glove", 0.68, speed=0.9 + i * 0.06, lp=5200),
            layer("guard", 0.41, 0.004, 0.93, 6400, 500, 0.105),
            layer(cloth, 0.37, 0.027, 0.89, 3900, 290, 0.2),
            weight(108, 0.21, 0.034),
        )
        cue(
            "ko",
            layer("freeze", 0.47, speed=0.93 + i * 0.08, lp=6000, hp=480, length=0.22),
            layer(FLOOR_TOUCH, 0.26, 0.022, 0.79, 2200),
            room=0.035,
        )
        cue(
            "special",
            layer("air", 0.67, speed=0.72 + i * 0.05, hp=180),
            layer(cloth, 0.42, 0.01, 1.35, 4800, 350, 0.12),
            layer("freeze", 0.24, 0.067, 1.18, 5700, 700, 0.22),
            layer("air", 0.37, 0.108, 1.42, 6600, 430, 0.15),
            room=0.10,
        )
        cue(
            "slam",
            layer("boot", 0.86, speed=0.70, lp=4500),
            layer(FLOOR_TOUCH, 0.66, 0.018, 0.65, 3700),
            layer("guard", 0.31, 0.005, 0.78, 5700, 550, 0.15),
            weight(57 + i * 3, 0.65, 0.078),
            layer(sole, 0.28, 0.115, 0.83, 3500, 220, 0.15),
            room=0.19,
        )

    cue("select", room=0)
    cue("confirm", room=0)
    sf.write(AUDIO / "arcade-foley.wav", np.concatenate(pieces), RATE, subtype="PCM_16")
    dest = Path(__file__).resolve().parents[1] / "src/game/data/foley.json"
    entries = ",\n".join(f'    "{name}": {json.dumps(cuts)}' for name, cuts in cues.items())
    dest.write_text('{\n  "rate": ' + str(RATE) + ',\n  "cues": {\n' + entries + "\n  }\n}\n")
    print(f"{len(cues)} actions, {sum(map(len, cues.values()))} cuts, {end / RATE:.2f} seconds")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pack", type=Path)
    build(parser.parse_args().pack)
