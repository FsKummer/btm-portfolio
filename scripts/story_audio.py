"""Mix the three languages of cutscene clips from the ElevenLabs takes with uv run scripts/story_audio.py."""

# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy", "scipy", "soundfile>=0.13"]
# ///
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

from sample_audio import AUDIO, mono

RATE = 32000
TAKES = Path(__file__).parent / "audio/elevenlabs/story"


def track(name, at=0, gain=1, speed=1):
    source = mono(TAKES / (name + ".mp3"), RATE)
    y = np.interp(np.arange(0, len(source), speed), np.arange(len(source)), source)
    y = sosfilt(butter(2, 65, fs=RATE, btype="highpass", output="sos"), y)
    y[:120] *= np.linspace(0, 1, 120)
    y[-480:] *= np.linspace(1, 0, 480)
    return round(at * RATE), y * gain


def mix(name, *layers):
    clip = np.zeros(max(offset + len(samples) for offset, samples in layers))
    for offset, samples in layers:
        clip[offset : offset + len(samples)] += samples
    clip = np.tanh(clip * 1.6)
    clip *= 0.89 / max(abs(clip))
    sf.write(AUDIO / "story" / (name + ".mp3"), clip, RATE, compression_level=0.38)
    print(name, round(len(clip) / RATE, 2))


if __name__ == "__main__":
    for language, meow_at in [("", 3.38), ("pt-BR", 3.57), ("es-MX", 2.51)]:
        (AUDIO / "story" / language).mkdir(parents=True, exist_ok=True)
        prefix = language + "/" if language else ""
        mix(prefix + "room", track("keyboard", gain=0.35), track(prefix + "room", 0.32), track("meow", meow_at, 0.56))
        mix(prefix + "door", track("crash", gain=0.74), track(prefix + "door", 0.52, speed=0.9))
        mix(prefix + "hostage", track(prefix + "hostage", 0.14, speed=0.9))
        mix(prefix + "police", track("radio", gain=0.4), track(prefix + "police", 0.39))
        mix(prefix + "rescue", track("chain", gain=0.65), track(prefix + "rescue", 0.49))
        mix(prefix + "gift", track("meow", gain=0.65, speed=1.09), track("paper", 0.55, 0.27), track(prefix + "gift", 0.95))
