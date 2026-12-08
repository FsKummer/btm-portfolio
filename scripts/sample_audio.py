"""Read the pinned source recordings used by the offline score and Foley renderers."""

from io import BytesIO
from math import gcd
from pathlib import Path
from urllib.parse import quote
from urllib.request import urlopen

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

AUDIO = Path(__file__).resolve().parents[1] / "public/assets/audio"
LIBRARIES = {
    "vcsl": "sgossner/VCSL/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/",
    "kenney": "Boyquotes/kenney-rpg-audio-for-godot/22eb79bb843bbcadcaa6ed119353a33265ffad11/",
}


def recording(library, path):
    source = LIBRARIES[library]
    cache = Path.home() / ".cache/bitrot-brawl" / source / path
    if not cache.exists():
        url = "https://raw.githubusercontent.com/" + source + quote(path)
        with urlopen(url, timeout=35) as response:
            data = response.read()
        sf.info(BytesIO(data))
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_bytes(data)
    return cache


def mono(file, rate):
    sound, sr = sf.read(file, dtype="float32", always_2d=True)
    sound = sound.mean(axis=1)
    factor = gcd(rate, sr)
    sound = resample_poly(sound, rate // factor, sr // factor)
    peak = np.max(np.abs(sound))
    start = np.flatnonzero(np.abs(sound) > peak * 0.012)[0]
    return sound[max(0, start - round(rate * 0.0015)) :] / peak
