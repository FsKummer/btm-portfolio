"""Cut a small mono, 8-bit arcade percussion kit from CC0 VCSL recordings."""

import numpy as np
from arcade_chip import RATE
from sample_audio import mono, recording
from scipy.signal import butter, resample_poly, sosfilt

DRUMS = "Membranophones/Struck Membranophones/"
METAL = "Idiophones/Struck Idiophones/"
# Source, playback duration, release, high-pass cutoff. The short tails leave space for contact Foley.
CUTS = {
    "kick": (DRUMS + "Bass Drum 1/BDrumNew_hit_v5_rr1_Sum.wav", 0.27, 0.09, 38),
    "snare": (DRUMS + "Snare Drum, Modern 1/Snare2_HitSN_v5_rr1_Mid.wav", 0.24, 0.09, 125),
    "hat": (METAL + "Hi-Hat Cymbal/HiHat_HitC_v3_rr1_Mid.wav", 0.095, 0.038, 2000),
    "open": (METAL + "Hi-Hat Cymbal/HiHat_HitO_rr1_Mid.wav", 0.25, 0.095, 1600),
    "clap": (METAL + "Claps/Clap_rr2.wav", 0.18, 0.07, 240),
    "tom": (DRUMS + "Tom 1/Stick/TomH_HitS_v4_rr1_Mid.wav", 0.35, 0.14, 55),
    "conga": (DRUMS + "Conga/Tumba_HitN_v4_rr1_Sum.wav", 0.21, 0.08, 120),
    "bell": (METAL + "Cowbells/Cowbell1_Muted_v3_rr1_Mid.wav", 0.17, 0.065, 240),
    "crash": (METAL + "Clash Cymbals 1/cymbal_crash1_short1.wav", 0.74, 0.25, 1100),
}


def kit():
    sounds = {}
    sr = RATE // 2
    for name, (path, length, fade, cutoff) in CUTS.items():
        sound = mono(recording("vcsl", path), sr)[: round(length * sr)]
        sound = sosfilt(butter(2, cutoff, btype="highpass", fs=sr, output="sos"), sound)
        t = np.arange(len(sound)) / sr
        if name == "kick":
            sound = 0.70 * sound + 0.65 * np.sin(2 * np.pi * (53 * t + 2.1 * (1 - np.exp(-55 * t)))) * np.exp(
                -16 * t
            )
        if name == "snare":
            sound += 0.18 * np.sin(2 * np.pi * 183 * t) * np.exp(-24 * t)
        tail = min(len(sound), round(fade * sr))
        sound[-tail:] *= np.linspace(1, 0, tail) ** 1.5
        sound = np.tanh(1.55 * sound / max(0.01, abs(sound).max()))
        # The quantization is in the individual samples, leaving the stereo master clean.
        sounds[name] = resample_poly(np.round(sound * 124) / 127, 2, 1).astype(np.float32)
    return sounds
