"""Pack the painted masters described in scripts/art-prompts.json into Phaser sprites.

Run with: uv run scripts/pack-street-cast.py /path/to/painted-masters
Or pass the 4x4 creatures PNG directly to pack Byte Hound and Arc Wasp.
Use --hero-combat with a directory containing hero-punches.png and hero-falls.png.
Use --items with the prop, grip, carry, jump and pickup sheets in art-prompts.json.
"""

# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy", "pillow", "scipy"]
# ///
import argparse
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

SPRITES = Path(__file__).resolve().parents[1] / "public/assets/sprites"
TILE = (192, 144)
ROOT_X, FLOOR = 92, 142
HEIGHT = {
    "roxy": 114,
    "rex": 114,
    "bruiser": 117,
    "rebel": 112,
    "switch": 114,
    "marcos": 121,
}
HEROES = ("fuse", "volt", "brick", "roxy")


def drawings(source, rows):
    """Isolate whole silhouettes, including boots or fists crossing a nominal cell boundary."""
    image = Image.open(source).convert("RGBA")
    alpha = np.asarray(image.getchannel("A"))
    labels, count = ndimage.label(alpha > 125, structure=np.ones((3, 3)))
    areas = np.bincount(labels.ravel())
    boxes = ndimage.find_objects(labels, count)
    figures = []
    for i, box in enumerate(boxes, start=1):
        if box is None or areas[i] < 650:
            continue
        y, x = box
        # Discard near-transparent generation matte, keeping antialiasing at the silhouette.
        y = slice(max(0, y.start - 3), min(image.height, y.stop + 3))
        x = slice(max(0, x.start - 3), min(image.width, x.stop + 3))
        keep = ndimage.binary_dilation(labels[y, x] == i, iterations=2)
        tile = image.crop((x.start, y.start, x.stop, y.stop))
        opacity = np.clip((alpha[y, x].astype(float) - 75) * 255 / 155, 0, 255)
        tile.putalpha(Image.fromarray((opacity * keep).astype("uint8")))
        figures.append(
            ((y.start + y.stop) / 2, (x.start + x.stop) / 2, tile.crop(tile.getbbox()))
        )
    if len(figures) != rows * 4:
        raise ValueError(
            f"{source.name}: expected {rows * 4} separate figures, found {len(figures)}"
        )
    figures.sort(key=lambda f: f[0])
    return [
        f[2]
        for start in range(0, len(figures), 4)
        for f in sorted(figures[start : start + 4], key=lambda f: f[1])
    ]


def head_x(pose):
    ink = np.asarray(pose.getchannel("A")) > 128
    strip = ink[round(pose.height * 0.08) : max(2, round(pose.height * 0.18))]
    return float(np.median(np.where(strip)[1]))


def foot_x(pose):
    ink = np.asarray(pose.getchannel("A")) > 128
    soles = np.where(ink[round(pose.height * 0.94) :])[1]
    return (soles.min() + soles.max()) / 2


def register(pose, height, pivot, floor=FLOOR):
    scale = min(height / pose.height, (TILE[0] - 4) / pose.width)
    w, h = max(1, round(pose.width * scale)), max(1, round(pose.height * scale))
    x = int(np.clip(round(ROOT_X - pivot * scale), 1, TILE[0] - w - 1))
    y = int(np.clip(round(floor - h), 0, TILE[1] - h))
    tile = Image.new("RGBA", TILE)
    tile.alpha_composite(pose.resize((w, h), Image.Resampling.BOX), (x, y))
    return tile


def sheet(frames, name):
    atlas = Image.new("RGBA", (TILE[0] * 4, TILE[1] * ((len(frames) + 3) // 4)))
    for i, frame in enumerate(frames):
        atlas.paste(frame, (i % 4 * TILE[0], i // 4 * TILE[1]))
    # Keep the fine ink and full alpha. Drop only the low RGB bits left by downsampling.
    pixels = np.array(atlas)
    pixels[:, :, :3] = np.minimum(
        255, ((pixels[:, :, :3].astype("uint16") + 4) // 8) * 8
    )
    Image.fromarray(pixels).save(SPRITES / (name + ".webp"), lossless=True, method=6)


def pack_cast(masters, name):
    base = HEIGHT[name]
    poses = drawings(masters / (name + "-actions.png"), 4)
    scale = base / poses[0].height
    head_offset = (head_x(poses[0]) - foot_x(poses[0])) * scale
    frames = []
    for i, pose in enumerate(poses):
        height = min(137, pose.height * scale)
        if i in (9, 10, 11):
            pivot = pose.width / 2
        elif i in (1, 2, 4, 6, 8):
            pivot = head_x(pose) - head_offset / scale
        else:
            pivot = foot_x(pose)
        frames.append(register(pose, height, pivot))
    walks = drawings(masters / (name + "-walk.png"), 3)
    for i, pose in enumerate(walks):
        height = base + (0, 0, -1, -1, 1, 1)[i % 6]
        frames.append(
            register(pose, height, head_x(pose) - head_offset * pose.height / height)
        )
    if name == "roxy":
        strikes = drawings(masters / "roxy-strikes.png", 4)
        scale = base / strikes[0].height
        for pose in strikes:
            frames.append(register(pose, min(137, pose.height * scale), foot_x(pose)))
    if name == "marcos":
        specials = drawings(masters / "marcos-specials.png", 1)
        scale = 136 / specials[2].height
        for pose in specials:
            frames.append(register(pose, pose.height * scale, foot_x(pose)))
    sheet(frames, name)


def pack_moves(masters):
    punches = drawings(masters / "original-strikes.png", 3)
    for row, name in enumerate(HEROES):
        poses = drawings(masters / (name + "-air.png"), 2)
        # The second drawing is almost upright. Preserve the artist's head size as the legs tuck.
        scale = 116 / poses[1].height
        frames = []
        for i, pose in enumerate(poses):
            height = min(123, round(pose.height * scale))
            floor = FLOOR if i in (0, 1, 4) else FLOOR - max(0, 114 - height) * 0.77
            # Keep the hips over the ground point. The fully extended boot reaches in front of it.
            pivot = (
                foot_x(pose)
                if i in (0, 4)
                else head_x(pose) - (4 if i == 6 else 0) / scale
            )
            frames.append(register(pose, height, pivot, floor))
        if name != "roxy":
            row_poses = punches[4 * row : 4 * row + 4]
            scale = 114 / row_poses[0].height
            frames.extend(
                register(p, min(132, p.height * scale), foot_x(p)) for p in row_poses
            )
        sheet(frames, name + "-moves")


def pack_falls(masters):
    poses = drawings(masters / "knockdowns.png", 3)
    frames = []
    for row, height in enumerate((114, 72, 135)):
        row_poses = poses[4 * row : 4 * row + 4]
        scale = height / row_poses[0].height
        for pose in row_poses:
            frames.append(register(pose, min(139, pose.height * scale), pose.width / 2))
    sheet(frames, "knockdowns")


def pack_creatures(source):
    poses = drawings(source, 4)
    # Register on the torso so extended jaws, wings and muzzle flash don't
    # shift the animation. The game applies the flight and pounce heights.
    for name, row, height, pivots in (
        ("hound", 0, 71, (0.5, 0.5, 0.5, 0.5, 0.5, 0.46, 0.56, 0.5)),
        ("wasp", 8, 82, (0.5, 0.5, 0.5, 0.5, 0.5, 0.43, 0.5, 0.5)),
    ):
        scale = height / poses[row].height
        sheet([
            register(pose, pose.height * scale, pose.width * pivot)
            for pose, pivot in zip(poses[row:row + 8], pivots)
        ], name)


def pack_hero_combat(masters):
    punches = drawings(masters / "hero-punches.png", 3)
    falls = drawings(masters / "hero-falls.png", 3)
    for row, name in enumerate(HEROES[:3]):
        start = 4 * row
        frames = []
        for poses in (punches, falls):
            scale = 114 / poses[start].height
            for i, pose in enumerate(poses[start : start + 4]):
                # Anchor the feet through each punch, then the torso in flight.
                pivot = foot_x(pose) if poses is punches or i == 0 else pose.width / 2
                frames.append(register(pose, pose.height * scale, pivot))
        sheet(frames, name + "-combat")


def pack_items(masters):
    props = drawings(masters / "street-items.png", 3)
    # Align the prop bases to the same street anchor used by the actors.
    widths = (55, 55, 46, 49, 24, 32, 34, 32, 76, 86, 62, 61)
    sheet([
        register(p, p.height * width / p.width, p.width / 2)
        for p, width in zip(props, widths)
    ], "street-items")
    for source, names, prefix in (
        ("weapon-grips", HEROES, "hero"),
        ("rival-grips", ("punk", "rex", "bruiser", "rebel"), "rival"),
    ):
        grips = drawings(masters / (source + ".png"), 4)
        carry = drawings(masters / (prefix + "-carry.png"), 4)
        hero = names == HEROES
        reaching = drawings(masters / ("crouch.png" if hero else "rival-loot.png"), 4)
        if hero:
            vault = drawings(masters / "hero-vault.png", 4)
            actions = drawings(masters / "hero-action.png", 4)
        for row, name in enumerate(names):
            indices = slice(4 * row, 4 * row + 4)
            poses = grips[indices]
            base = HEIGHT.get(name, 114)
            scale = base / poses[0].height
            frames = [register(p, p.height * scale, foot_x(p)) for p in poses]
            reach = reaching[indices]
            walks = []
            # Account for the bandanna and ponytail extending behind the face.
            lead = {"roxy": -4, "brick": 3}.get(name, 9)
            for i, p in enumerate(carry[indices]):
                # Track the upper body through the feet crossing and the heel strike.
                height = base - (2 if i % 2 == 0 else 0)
                pivot = head_x(p) - lead * p.height / height
                walks.append(register(p, height, pivot))
            if hero:
                scale = 100 / reach[0].height
                frames.extend(register(p, p.height * scale, foot_x(p)) for p in reach)
                frames.extend(walks)
                stand, bend, tuck, kick = vault[indices]
                scale = base / stand.height
                frames[0] = register(stand, base, foot_x(stand))
                frames.append(register(bend, bend.height * scale, foot_x(bend)))
                # Keep the head and hips stable during the tuck and leg extension.
                for p in (tuck, kick):
                    height = p.height * scale
                    frames.append(register(p, height, head_x(p) - 4 / scale, FLOOR - base + height))
                push, step, launch, flinch = actions[indices]
                frames.append(register(flinch, base, foot_x(flinch)))
                for p, height in ((launch, base + 3), (push, base - 3), (step, base - 1)):
                    pivot = head_x(p) - lead * p.height / height
                    frames.append(register(p, height, pivot))
            else:
                frames.extend(walks)
                scale = base / reach[3].height
                frames[0] = register(reach[3], base, foot_x(reach[3]))
                frames.extend(register(p, p.height * scale, foot_x(p)) for p in reach[:3])
            sheet(frames, name + "-weapon")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("masters", type=Path)
    parser.add_argument("--hero-combat", action="store_true")
    parser.add_argument("--items", action="store_true")
    args = parser.parse_args()
    masters = args.masters
    if args.items:
        pack_items(masters)
        raise SystemExit
    if args.hero_combat:
        pack_hero_combat(masters)
        raise SystemExit
    if masters.is_file():
        pack_creatures(masters)
        raise SystemExit
    for actor in HEIGHT:
        pack_cast(masters, actor)
    pack_moves(masters)
    pack_falls(masters)
