"""Offline YM2612 and SN76489 sequencer. The browser only plays the finished score."""

import ctypes as ct
import math
import struct
from ctypes.util import find_library

import numpy as np

RATE = 44100
OPN_CLOCK = 7670454
PSG_CLOCK = 3579545

# Four operators, in signal order. Each tuple is multiplier, level, attack, first
# decay, second decay, sustain level, release, detune. Levels are in chip units.
PATCHES = {
    "slap": (
        4,
        5,
        [
            (3, 21, 31, 22, 8, 9, 9, 0),
            (1, 5, 31, 12, 5, 4, 8, 0),
            (7, 23, 31, 23, 13, 11, 9, 0),
            (1, 13, 30, 15, 6, 5, 9, 3),
        ],
    ),
    "rubber": (
        2,
        4,
        [
            (1, 23, 31, 17, 5, 5, 8, 0),
            (2, 26, 31, 19, 5, 6, 9, 0),
            (1, 25, 31, 14, 4, 3, 8, 0),
            (1, 4, 31, 11, 3, 3, 8, 0),
        ],
    ),
    "pick": (
        3,
        6,
        [
            (2, 23, 31, 19, 7, 6, 9, 0),
            (1, 24, 31, 18, 6, 5, 8, 3),
            (4, 31, 31, 22, 10, 7, 10, 0),
            (1, 6, 31, 13, 5, 4, 8, 0),
        ],
    ),
    "brass": (
        4,
        5,
        [
            (1, 25, 23, 13, 3, 4, 8, 0),
            (1, 9, 25, 9, 2, 2, 8, 0),
            (2, 32, 27, 16, 4, 5, 8, 0),
            (1, 13, 24, 10, 2, 2, 8, 3),
        ],
    ),
    "reed": (
        1,
        4,
        [
            (1, 29, 26, 15, 3, 4, 7, 0),
            (2, 32, 23, 12, 3, 5, 8, 0),
            (2, 27, 22, 12, 2, 3, 8, 1),
            (1, 5, 24, 8, 2, 2, 8, 0),
        ],
    ),
    "guitar": (
        3,
        6,
        [
            (1, 19, 31, 15, 4, 3, 9, 0),
            (2, 27, 31, 16, 3, 5, 8, 3),
            (1, 26, 31, 15, 3, 3, 8, 0),
            (1, 7, 30, 11, 3, 3, 9, 0),
        ],
    ),
    "organ": (
        7,
        5,
        [
            (1, 15, 29, 8, 2, 2, 8, 0),
            (2, 21, 28, 7, 2, 2, 8, 1),
            (3, 24, 29, 8, 2, 2, 8, 0),
            (1, 17, 29, 6, 2, 2, 8, 3),
        ],
    ),
    "clav": (
        4,
        4,
        [
            (4, 24, 31, 22, 8, 8, 9, 0),
            (1, 9, 31, 16, 7, 5, 9, 0),
            (3, 27, 31, 21, 6, 7, 9, 0),
            (2, 17, 31, 17, 6, 6, 9, 3),
        ],
    ),
    "steel": (
        4,
        2,
        [
            (7, 23, 31, 22, 8, 8, 8, 0),
            (1, 12, 31, 14, 5, 6, 7, 0),
            (3, 24, 31, 20, 7, 7, 8, 1),
            (2, 21, 31, 15, 6, 6, 7, 3),
        ],
    ),
}
CARRIERS = {1: (3,), 2: (3,), 3: (3,), 4: (1, 3), 7: (0, 1, 2, 3)}


class Chip:
    def __init__(self, seconds_per_tick):
        self.tick = seconds_per_tick
        self.events = []
        self.patches = {}

    def write(self, tick, data):
        self.events.append((round(tick * self.tick * RATE), data))

    def register(self, tick, channel, address, value):
        self.write(tick, bytes((0x52 + channel // 3, address + channel % 3, value)))

    def patch(self, channel, name, pan=0xC0):
        algorithm, feedback, operators = PATCHES[name]
        self.patches[channel] = name
        self.register(0, channel, 0xB0, feedback << 3 | algorithm)
        self.register(0, channel, 0xB4, pan)
        for slot, op in zip((0, 8, 4, 12), operators):
            mult, level, attack, decay, sustain_rate, sustain_level, release, detune = op
            for addr, value in (
                (0x30, detune << 4 | mult),
                (0x40, level),
                (0x50, attack),
                (0x60, decay),
                (0x70, sustain_rate),
                (0x80, sustain_level << 4 | release),
            ):
                self.register(0, channel, addr + slot, value)

    def pitch(self, tick, channel, note):
        frequency = 440 * 2 ** ((note - 69) / 12)
        block = max(0, min(7, int(math.log2(frequency / 16.35))))
        number = min(2047, round(frequency * 144 * 2 ** (21 - block) / OPN_CLOCK))
        self.register(tick, channel, 0xA4, block << 3 | number >> 8)
        self.register(tick, channel, 0xA0, number & 255)

    def note(self, tick, channel, pitch, length, attenuation=0, bend=0):
        algorithm, _, ops = PATCHES[self.patches[channel]]
        for op in CARRIERS[algorithm]:
            self.register(tick, channel, 0x40 + (0, 8, 4, 12)[op], min(127, ops[op][1] + attenuation))
        key = (0, 1, 2, 4, 5, 6)[channel]
        self.pitch(tick, channel, pitch + bend)
        self.write(tick, bytes((0x52, 0x28, 0xF0 | key)))
        # Pitch scoops and delayed finger vibrato are real register writes on the lead.
        if bend or (channel == 1 and length >= 2.5):
            duration = length * self.tick
            for sec in np.arange(0.014, duration - 0.006, 0.014):
                slide = bend * max(0, 1 - sec / 0.083)
                vibrato = 0.16 * min(1, max(0, (sec - 0.15) * 7)) * math.sin(sec * 2 * math.pi * 5.4)
                self.pitch(tick + sec / self.tick, channel, pitch + slide + vibrato)
        self.write(tick + length, bytes((0x52, 0x28, key)))

    def pulse(self, tick, note, length, volume=11):
        divider = max(1, min(1023, round(PSG_CLOCK / (32 * 440 * 2 ** ((note - 69) / 12)))))
        self.write(tick, bytes((0x50, 0x80 | (divider & 15), 0x50, divider >> 4, 0x50, 0x90 | volume)))
        self.write(tick + length, bytes((0x50, 0x9F)))

    def render(self, ticks):
        frames = round(ticks * self.tick * RATE)
        commands = bytearray()
        cursor = 0

        def wait(end):
            nonlocal cursor
            while cursor < end:
                count = min(65535, end - cursor)
                commands.extend(b"\x61" + struct.pack("<H", count))
                cursor += count

        # Run twice and keep the second pass, including envelopes that cross the seam.
        ordered = sorted(self.events, key=lambda event: event[0])
        for lap in (0, 1):
            for pos, event in ordered:
                wait(lap * frames + pos)
                commands.extend(event)
            wait((lap + 1) * frames)
        commands.append(0x66)
        header = bytearray(64)
        header[:4] = b"Vgm "
        for address, value in (
            (4, len(header) + len(commands) - 4),
            (8, 0x150),
            (0x0C, PSG_CLOCK),
            (0x18, 2 * frames),
            (0x2C, OPN_CLOCK),
            (0x34, 12),
        ):
            struct.pack_into("<I", header, address, value)
        return emulate(bytes(header + commands), frames * 2)[frames:]


def emulate(data, frames):
    library = find_library("gme")
    if not library:
        raise RuntimeError("Install Game Music Emu (libgme) to render the score.")
    gme = ct.CDLL(library)
    ptr, emulator = ct.c_void_p, ct.c_void_p()
    gme.gme_open_data.argtypes = [ct.c_char_p, ct.c_long, ct.POINTER(ptr), ct.c_int]
    gme.gme_start_track.argtypes = [ptr, ct.c_int]
    gme.gme_play.argtypes = [ptr, ct.c_int, ct.c_void_p]
    gme.gme_ignore_silence.argtypes = [ptr, ct.c_int]
    gme.gme_ignore_silence.restype = None
    gme.gme_delete.argtypes = [ptr]
    gme.gme_delete.restype = None
    for fn in (gme.gme_open_data, gme.gme_start_track, gme.gme_play):
        fn.restype = ct.c_char_p

    def check(error):
        if error:
            raise ValueError(error.decode())

    check(gme.gme_open_data(data, len(data), ct.byref(emulator), RATE))
    try:
        gme.gme_ignore_silence(emulator, 1)
        check(gme.gme_start_track(emulator, 0))
        pcm = np.empty((frames, 2), dtype=np.int16)
        check(gme.gme_play(emulator, pcm.size, pcm.ctypes.data))
        return pcm.astype(np.float32) / 32768
    finally:
        gme.gme_delete(emulator)
