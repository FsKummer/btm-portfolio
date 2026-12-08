"""Bitrot Brawl songbook. Each melody entry is onset:pitch:gate in sixteenths."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Tune:
    bpm: int
    voices: tuple
    chords: str
    melody: tuple
    # Each form digit selects one harmonic and melodic bar below.
    form: str = "0123012345670167"


SONGS = {
    # A call on the offbeat, answered by a wide descending minor-seventh figure.
    "voltage-run": Tune(
        125,
        ("slap", "brass", "clav", "organ"),
        "Em7 Em7 Cmaj7 B7 Am7 Cmaj7 Em7 B7",
        (
            "0:E5:1.4 3:G5:1 5:B5:2.6 9:A5:1.4 12:G5:1.2",
            "1:F#5:1 3:G5:2.4 7:E5:3.4 13:B4:1 15:D5:.7",
            "0:E5:2.7 4:G5:1 6:E5:1 8:D5:2.2 12:B4:2",
            "0:D#5:2.4 4:F#5:1 7:A5:2.6 11:F#5:1 14:D#5:1.6",
            "0:C6:3.8 5:B5:1.4 8:A5:4.3 14:E5:1",
            "1:G5:2 4:A5:1 6:B5:1.7 9:G5:2.5 13:E5:1.4",
            "0:B5:2.8 4:G5:1.4 7:E5:2.7 11:D5:1.5 14:B4:1",
            "0:F#5:2.5 4:D#5:1.4 8:A4:1.2 10:B4:3 15:D#5:.7",
        ),
    ),
    # Dorian dockside shuffle. Space at the end of each call belongs to the percussion.
    "rustwater": Tune(
        101,
        ("rubber", "reed", "organ", "steel"),
        "Dm7 G7 Dm7 A7 Gm7 C7 Fmaj7 A7",
        (
            "1:D5:3 5:F5:1.5 8:A5:3.7 13:G5:1",
            "0:F5:2 3:D5:1.5 6:B4:3.6 12:D5:1.4",
            "0:A4:1.6 3:C5:1 5:D5:3.5 10:F5:2.5 14:E5:1",
            "1:C#5:2.2 5:E5:1.1 8:G5:4.2",
            "0:Bb5:4.7 6:A5:1.4 9:G5:3.3 14:F5:1",
            "0:E5:2 3:G5:2 7:Bb5:3 12:G5:1.8",
            "1:A5:2.4 5:C6:1.3 8:A5:2.8 12:F5:1.7",
            "0:E5:3 4:C#5:1.6 8:Bb4:2 12:A4:2.6",
        ),
    ),
    # Short gated notes cut across a broken kick and snare pattern on the railway.
    "switchyard": Tune(
        142,
        ("pick", "steel", "clav", "brass"),
        "F#m7 Amaj7 E7 C#7 Bm7 Dmaj7 F#m7 C#7",
        (
            "0:F#5:1 2:C#6:1 5:A5:1.7 8:F#5:1 11:E5:1 13:F#5:2",
            "0:A5:2.5 4:C#6:1 7:B5:1.6 10:A5:1 13:E5:1.7",
            "1:E5:1.7 4:G#5:1.4 7:B5:2.4 12:G#5:2",
            "0:G#5:1.7 3:F5:1.1 6:C#5:2 10:B4:1 12:C#5:1.8",
            "0:D6:3.6 5:B5:1 7:A5:2.5 11:F#5:2.7",
            "0:A5:2 3:D6:2.7 7:C#6:1 9:A5:2.6 13:F#5:1.6",
            "0:C#6:2.7 4:A5:1 6:F#5:2.7 10:E5:1 13:A5:1.6",
            "0:G#5:2 3:F5:1.4 6:C#5:2 10:G#4:1.4 13:C#5:1.8",
        ),
    ),
    # The mainframe's repeated semitone opens out into a long, bending guitar answer.
    "kernel-panic": Tune(
        132,
        ("pick", "guitar", "organ", "steel"),
        "Cm7 Dbmaj7 Cm7 G7 Abmaj7 Fm7 Cm7 G7",
        (
            "0:C5:1.5 3:Db5:.8 4:C5:1.4 7:G4:2 11:Bb4:2.7",
            "0:Ab4:2.5 4:Db5:1.4 7:F5:2.6 12:Eb5:2",
            "0:C5:.8 2:C5:.8 4:G5:2.7 8:Eb5:1.4 11:C5:2.8",
            "0:B4:2.8 4:D5:1 7:F5:2.4 12:D5:1 14:B4:1",
            "0:Eb5:4.2 6:Ab5:2 9:G5:3.7 14:Eb5:1",
            "0:F5:2.6 4:Ab5:1.5 7:C6:3.5 12:Ab5:2",
            "0:G5:3 4:Bb5:1.4 7:G5:2.2 10:Eb5:1.5 13:C5:1.5",
            "0:D5:3.2 5:B4:1.6 8:Ab4:2 12:G4:2.8",
        ),
    ),
    # A slow, stomping unison riff for Marcos, with an open half-time backbeat.
    "dock-enforcer": Tune(
        108,
        ("pick", "guitar", "brass", "clav"),
        "E5 E5 G5 F5 C5 A5 E5 B7",
        (
            "0:E4:1.5 3:E4:1 6:B4:2.8 10:Bb4:1.2 13:G4:2",
            "0:E4:2.4 4:G4:1.4 7:A4:1.7 11:E4:3.3",
            "0:G4:1.4 3:G4:1.1 6:D5:3 10:C5:1 12:B4:2",
            "0:A4:2.8 4:F4:1.2 8:C5:3.8 14:F4:1",
            "0:G5:3.5 5:E5:1.8 8:C5:4.2",
            "0:A4:2 3:C5:1.4 6:E5:2.7 10:G5:1.5 13:E5:2",
            "0:B4:1.4 3:B4:1.2 6:E5:3.6 11:D5:2.8",
            "0:D#5:1.5 3:B4:1.4 6:A4:2.4 10:F#4:1.2 12:B3:3",
        ),
    ),
    # A dotted, answering sea-march for Crashtooth above a fast minor-key bass.
    "black-flag": Tune(
        147,
        ("pick", "brass", "guitar", "organ"),
        "Dm Dm Bbmaj7 A7 Gm7 Dm Bbmaj7 A7",
        (
            "0:D5:2.6 3:A4:.8 4:D5:2.6 7:F5:.8 8:A5:4 14:G5:1",
            "0:F5:2.5 3:E5:.8 4:D5:2.6 8:A4:1.7 11:C#5:2.6",
            "0:D5:2.6 3:F5:.8 4:Bb5:3.4 8:A5:2.2 12:F5:2.2",
            "0:E5:2.6 3:C#5:.8 4:A4:2.6 8:C#5:2.8 12:E5:2.4",
            "0:G5:3.4 4:Bb5:2.7 7:A5:.8 8:G5:2.6 12:D5:2.4",
            "0:F5:3 4:A5:2.5 7:C6:.8 8:D6:4.2",
            "0:Bb5:2.6 3:A5:.8 4:F5:2.6 8:D5:2.6 12:Bb4:2.5",
            "0:C#5:2 3:E5:1.6 6:G5:2.6 10:E5:1.2 12:A4:3",
        ),
    ),
    "insert-coin": Tune(
        114,
        ("slap", "brass", "clav", "steel"),
        "Am7 Fmaj7 Dm7 E7 Am7 G7 Fmaj7 E7",
        (
            "0:A4:1.3 2:C5:1.4 5:E5:3.2 10:G5:2.5",
            "0:A5:3.5 5:G5:1.4 8:E5:3.2 13:C5:1.6",
            "0:F5:2 3:D5:2.2 7:A4:3.1 13:C5:1.4",
            "0:B4:2.4 4:E5:1.4 7:G#5:3.5 13:B4:1.4",
            "0:A5:4.5 6:C6:1.7 9:B5:2.7 14:G5:1",
            "0:B5:2.5 4:A5:1 7:G5:2.3 11:D5:3",
            "0:A5:2.5 4:E5:1.5 7:C5:3.2 13:A4:1.6",
            "0:B4:2 3:D5:1.6 6:B4:2.5 10:G#4:1.7 13:E4:2",
        ),
        "01234567",
    ),
    "city-restored": Tune(
        111,
        ("rubber", "brass", "organ", "steel"),
        "Cmaj7 Am7 Fmaj7 G7 Em7 Am7 Fmaj7 G7",
        (
            "0:C5:1.6 2:E5:1.6 4:G5:2.6 8:C6:5.8",
            "0:B5:2.5 4:A5:2.5 8:E5:3.6 14:G5:1",
            "0:A5:3.5 5:G5:1.4 8:F5:3.3 13:E5:1.5",
            "0:D5:2 3:F5:1.5 6:G5:3.5 12:B5:2.3",
            "0:G5:3.5 4:B5:1.6 7:D6:4.4",
            "0:C6:3.7 5:B5:1.4 8:A5:4.5",
            "0:A5:2 3:G5:1 5:F5:3.3 10:C5:3",
            "0:D5:2 3:G5:1.5 6:B5:3.2 12:G5:2.5",
        ),
        "01234567",
    ),
}
