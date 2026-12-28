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
    "boot": "kick_light_01",
    "air": "whoosh_light_01",
    "guard": "block_guard_01",
}
SHOES = ("footstep_1", "footstep_3", "footstep_6")
CLOTH = ("cloth_1", "cloth_3")
FLOOR_TOUCH = "drop_leather"
ELEVEN = Path(__file__).parent / "audio/elevenlabs"
HERO_SPEED = {"fuse": 1.06, "volt": 1.07, "brick": 0.915, "roxy": 1.02}
STUDIO_CUES = ("kick", "jump", "land", "slam", "select", "confirm")
FIGHT_TAKES = ("fist-swish", "jab", "snap", "cross", "uppercut", "uppercut-body", "knockout", "recoil", "tumble")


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

    for take in FIGHT_TAKES:
        sounds[take] = mono(ELEVEN / (take + ".mp3"), RATE)

    # A disarmed weapon rattles on the street just after the hit.
    for kind in ("bat", "pipe"):
        name = kind + "-drop"
        sounds[name] = mono(ELEVEN / (name + ".mp3"), RATE)
        cue(kind + "Drop", layer(name, 0.83, at=0.105, speed=0.92, hp=180, lp=5500, length=0.39), room=0.03)

    # Line up each ElevenLabs transient with first contact. The three strikes
    # get progressively deeper and longer, with small variations across combos.
    for pitch in (1, 0.955, 1.045):
        cue(
            "punch",
            layer("jab", 1.1, skip=0.010, speed=1.14 * pitch, hp=62, length=0.135),
            layer("snap", 0.47, skip=0.036, speed=1.08 * pitch, hp=360, length=0.09),
            room=0.025,
        )
        cue(
            "cross",
            layer("cross", 0.92, skip=0.013, speed=pitch, hp=74, length=0.16),
            layer("jab", 0.56, skip=0.010, speed=0.91 * pitch, lp=2300, length=0.17),
            room=0.035,
        )
        cue(
            "heavy",
            layer("uppercut", 1, skip=0.005, speed=0.93 * pitch, hp=135, length=0.22),
            layer("uppercut-body", 0.92, skip=0.030, speed=0.92 * pitch, length=0.27),
            layer("snap", 0.46, skip=0.036, speed=0.83 * pitch, hp=540, length=0.12),
            room=0.065,
        )
        cue("swing", layer("fist-swish", 0.95, skip=0.094, speed=2.06 * pitch, hp=520, length=0.10), room=0.02)
        cue("fall", layer("tumble", 0.87, skip=0.165, speed=0.87 * pitch, lp=5600, length=0.36), room=0.11)

    for i, sole in enumerate(SHOES):
        cloth = CLOTH[i % 2]
        pitch = (1.07, 0.94, 1.00)[i]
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
            layer("recoil", 0.79, skip=0.022, speed=0.86 + i * 0.06, lp=5700, length=0.14),
            layer("jab", 0.6, skip=0.01, speed=0.82 + i * 0.06, lp=1900, length=0.2),
        )
        # The knockout adds a short bass accent under the connecting strike.
        cue("ko", layer("knockout", 0.78, speed=1 + i * 0.07, lp=3200, length=0.31), room=0.035)
        cue(
            "slam",
            layer("boot", 0.86, speed=0.70, lp=4500),
            layer(FLOOR_TOUCH, 0.66, 0.018, 0.65, 3700),
            layer("guard", 0.31, 0.005, 0.78, 5700, 550, 0.15),
            weight(57 + i * 3, 0.65, 0.078),
            layer(sole, 0.28, 0.115, 0.83, 3500, 220, 0.15),
            room=0.19,
        )

    # Bake each shout into the effect. Leave the first transient intact, then
    # pull the effect back under the voice so the syllables stay intelligible.
    dubs = []

    def special(hero, *effects, skip, length, voice_gain, consonant=1, room=0.07):
        name = hero + "-shout"
        sounds[name] = mono(ELEVEN / (name + ".mp3"), RATE)
        shout = layer(name, voice_gain, at=0.06, speed=HERO_SPEED[hero], skip=skip, length=length, hp=90)
        # Carry the softer initial S in Short Circuit and Sonic Boom through the blast.
        if consonant > 1:
            voice = shout[1]
            voice *= np.interp(np.arange(len(voice)) / RATE, [0.09, 0.15], [consonant, 1])
        for start, sound in effects:
            time = (start + np.arange(len(sound))) / RATE
            sound *= np.interp(time, [0.04, 0.09, length - 0.1, length], [1, 0.55, 0.55, 0.88])
        cue(hero, *effects, shout, room=room)

        # Preserve the original sound design and hero pitch, but let each dub finish its last syllable.
        for language in ("pt-BR", "es-MX"):
            key = language + "/" + hero
            take = mono(ELEVEN / (key + "-shout.mp3"), RATE)
            offset = {"pt-BR/roxy": 0.22, "pt-BR/brick": 0.12}.get(key, 0)
            end_voice = np.flatnonzero(np.abs(take) > 0.018)[-1] / RATE
            duration = (end_voice + 0.095 - offset) / HERO_SPEED[hero]
            sounds[key] = take
            dub = layer(key, voice_gain, at=0.06, speed=HERO_SPEED[hero], skip=offset, length=duration, hp=90)
            dubs.append((key, effects, dub, room))

    for take in ("fuse", "volt", "brick", "rubble", "roxy", "feedback"):
        sounds[take] = mono(ELEVEN / (take + ".mp3"), RATE)
    special(
        "fuse",
        layer("fuse", 1, skip=0.046, speed=0.91, length=0.86),
        layer("fuse", 1.05, skip=0.05, speed=1.23, hp=680, length=0.63),
        weight(72, 0.32, 0.067),
        skip=0, length=1.11, voice_gain=1.04,
    )
    special(
        "volt",
        layer("volt", 1, skip=0.009, hp=75, lp=10400, length=0.94),
        layer("volt", 0.37, at=0.13, speed=1.34, hp=960, length=0.58),
        weight(61, 0.44, 0.085),
        skip=0.018, length=1.1, voice_gain=1.5, consonant=1.75,
    )
    special(
        "brick",
        layer("brick", 0.94, skip=0.014, speed=1.08, length=1.22),
        layer("rubble", 0.83, skip=0.008, hp=240, length=0.8),
        weight(57, 0.42, 0.12),
        skip=0, length=1.28, voice_gain=1.31,
        room=0.12,
    )
    special(
        "roxy",
        layer("roxy", 0.92, length=1.12),
        layer("feedback", 0.82, hp=120, speed=1.45, length=0.32),
        layer("feedback", 0.55, at=0.19, hp=155, speed=1.12, length=0.37),
        layer("feedback", 0.34, at=0.38, hp=185, speed=0.9, length=0.74),
        weight(65, 0.31, 0.105),
        skip=0.115, length=1.46, voice_gain=1.5, consonant=3.5,
    )
    cue("select", room=0)
    cue("confirm", room=0)
    for action in ("snarl", "zap", "crate", "barrel", "pickup"):
        sounds[action] = mono(Path(__file__).parent / "audio/sound" / (action + ".wav"), RATE)
    cue("snarl", layer("snarl", 0.8, speed=0.82, hp=100), layer("guard", 0.24, 0.02, 1.4, hp=900, length=0.12))
    cue("zap", layer("zap", 0.86, hp=145), room=0.04)
    cue("crate", layer("crate", 0.91, speed=0.94, hp=85), weight(90, 0.28, 0.035))
    cue("barrel", layer("barrel", 0.91, speed=0.88, hp=70), weight(72, 0.32, 0.05))
    cue("pickup", layer("pickup", 0.74, hp=210, length=0.38), room=0.02)
    cue("bat", layer("crate", 0.62, speed=1.25, length=0.16), layer("boot", 0.77, speed=0.88, length=0.22))
    cue("pipe", layer("barrel", 0.68, speed=1.42, length=0.22), layer("boot", 0.75, length=0.21))

    def voice(take, start_ms, duration_ms, speed=1):
        # Start points are measured from the trimmed onset of the ElevenLabs take.
        if take not in sounds:
            sounds[take] = mono(ELEVEN / "reactions" / (take + ".mp3"), RATE)
        _, sample = layer(take, 1, skip=start_ms / 1000, length=duration_ms / 1000, speed=speed, hp=85)
        sample[:72] *= np.linspace(0, 1, 72)
        # Let a clipped exertion die away before the next punch in a fast chain.
        tail = min(len(sample) // 3, round(0.085 * RATE))
        sample[-tail:] *= np.linspace(1, 0, tail)
        return 0, sample / np.max(abs(sample))

    # Rotate three short efforts across the two light strikes, then give the
    # uppercut its own stronger bark. Pain takes are separate from exertions.
    for hero, punches, finishers, hits, down in (
        ("fuse", [(0, 155), (707, 185), (2575, 175)], [(1700, 250), (3430, 240)],
         [(0, 260), (635, 245)], (1650, 580)),
        ("volt", [(5, 140), (382, 160), (1650, 165)], [(2280, 210), (965, 200)],
         [(1370, 245), (530, 265)], (2235, 515)),
        ("brick", [(0, 205), (640, 215), (2945, 220)], [(4180, 285), (3210, 315)],
         [(10, 295), (645, 300)], (1440, 530)),
        ("roxy", [(0, 185), (1635, 185), (3100, 180)], [(3670, 230), (2410, 230)],
         [(10, 240), (605, 270)], (1450, 525)),
    ):
        # Keep the same vocal character as the special shouts.
        speed = HERO_SPEED[hero]
        for start, length in punches:
            cue(hero + "Punch", voice(hero + "-punch", start, length, speed), room=0.025)
        for start, length in finishers:
            take = "brick-heavy" if hero == "brick" else hero + "-punch"
            cue(hero + "Uppercut", voice(take, start, length, speed), room=0.04)
        for start, length in hits:
            cue(hero + "Hurt", voice(hero + "-hurt", start, length, speed), room=0.04)
        cue(hero + "Down", voice(hero + "-hurt", *down, speed), room=0.08)

    # Regular hits stay short enough to answer a jab. Only a knockout gets
    # the long closing cry, including a second, insect-like layer for the captain.
    sounds["carapace"] = mono(ELEVEN / "reactions" / "carapace.mp3", RATE)
    for foe, speed, hits, knockout in (
        ("punk", 1.14, [(0, 168), (1100, 172)], (2500, 530)),
        ("rex", 0.99, [(24, 186), (825, 196)], (2675, 650)),
        ("bruiser", 0.85, [(20, 224), (1135, 233)], (2100, 785)),
        ("rebel", 1.05, [(30, 175), (1035, 185)], (2535, 590)),
        ("switch", 1.19, [(0, 161), (610, 165)], (1325, 545)),
        ("marcos", 0.93, [(15, 230), (1995, 225)], (2895, 990)),
        ("captain", 0.88, [(0, 242), (1900, 225)], (2765, 1140)),
    ):
        for start, length in hits:
            hit = voice(foe, start, length, speed)
            if foe == "captain":
                cue(foe + "Hit", hit, layer("carapace", 0.5, speed=1.33, length=0.2))
            else:
                cue(foe + "Hit", hit, room=0.04)
        cry = voice("rebel-ko" if foe == "rebel" else foe, *knockout, speed)
        if foe == "captain":
            cue("captainKO", cry, layer("carapace", 0.52, at=0.105, speed=0.93, length=1.1), room=0.16)
        else:
            cue(foe + "KO", cry, room=0.11)

    for foe, hits, knockout in (
        ("mite", [(0, 145, 1), (185, 155, 1.13)], (0, 530, 1.16)),
        ("hound", [(65, 215, 1.12), (95, 225, 0.93)], (0, 690, 0.92)),
        ("wasp", [(5, 158, 1.12), (35, 160, 1.3)], (0, 580, 0.95)),
    ):
        for cut in hits:
            cue(foe + "Hit", voice(foe + "-hit", *cut), room=0.035)
        cry = voice(foe + "-ko", *knockout)
        if foe == "wasp":
            cue("waspKO", cry, layer("wasp-hit", 0.92, speed=0.8, length=0.55), room=0.08)
        else:
            cue(foe + "KO", cry, room=0.08)

    # Append alternate voices so every other cue keeps its original offset.
    for key, effects, dub, room in dubs:
        cue(key, *effects, dub, room=room)

    sf.write(AUDIO / "arcade-foley.wav", np.concatenate(pieces), RATE, subtype="PCM_16")
    dest = Path(__file__).resolve().parents[1] / "src/game/data/foley.json"
    entries = ",\n".join(f'    "{name}": {json.dumps(cuts)}' for name, cuts in cues.items())
    dest.write_text('{\n  "rate": ' + str(RATE) + ',\n  "cues": {\n' + entries + "\n  }\n}\n")
    print(f"{len(cues)} actions, {sum(map(len, cues.values()))} cuts, {end / RATE:.2f} seconds")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pack", type=Path)
    build(parser.parse_args().pack)
