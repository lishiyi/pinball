#!/usr/bin/env python3
"""
Slice 3x3 storybook sticker sprite sheets and standalone HD Boss images
into centered transparent RGBA WebP assets in public/assets/creatures/,
and generate a QA contact sheet in /tmp/pinball-art/contact-sheet.png.

Usage:
  python3 scripts/slice-sprites.py --src /path/to/raw/images [--out public/assets/creatures]
"""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw

GRID_SPECS: list[tuple[str, list[tuple[int, int, str]]]] = [
    (
        "m3_grid1_fire_water",
        [
            (0, 0, "ember_fox"),
            (0, 1, "flame_tail_fox"),
            (0, 2, "coal_dragon"),
            (1, 0, "lava_mochi_dragon"),
            (1, 1, "lantern_wisp"),
            (1, 2, "bubble_otter"),
            (2, 0, "wave_otter"),
            (2, 1, "slime_drop"),
            (2, 2, "pearl_spirit"),
        ],
    ),
    (
        "m3_grid2_water_leaf",
        [
            (0, 0, "snowball_penguin"),
            (0, 1, "gem_turtle_baby"),
            (0, 2, "leaf_hedgehog"),
            (1, 0, "crown_hedgehog"),
            (1, 1, "shroom_calf"),
            (1, 2, "umbrella_elephant"),
            (2, 0, "clover_cat"),
            (2, 1, "shroom_baby"),
            (2, 2, "stardust_hamster"),
        ],
    ),
    (
        "m3_grid3_star_summons",
        [
            (0, 0, "galaxy_hamster"),
            (0, 1, "cotton_sheep"),
            (0, 2, "sleepy_dragon_baby"),
            (1, 0, "summon_sporeling"),
            (1, 1, "summon_crystal_mite"),
            (1, 2, "summon_star_wisp"),
        ],
    ),
]

BOSS_SPECS: list[tuple[str, str]] = [
    ("m3_boss_shroom_king", "boss_shroom_king"),
    ("m3_boss_gem_tortoise", "boss_gem_tortoise"),
    ("m3_boss_star_dragon", "boss_star_dragon"),
]

CHEST_SPECS: list[tuple[str, str]] = [
    ("m3_chest_stardust", "chest_stardust"),
    ("m3_chest_crystal", "chest_crystal"),
    ("m3_chest_starlight", "chest_starlight"),
]

# (source_prefix, category, output_stem, target_size, webp_quality)
TABLE4_SPECS: list[tuple[str, str, str, int, int]] = [
    ("m4_boss_magma_smith", "creatures", "boss_magma_smith", 320, 82),
    ("m4_summon_ember_golem", "creatures", "summon_ember_golem", 256, 80),
    ("m4_sealed_chest_t4", "props", "sealed_chest_t4", 256, 80),
    ("m4_cinder_ferret", "creatures", "cinder_ferret", 256, 80),
    ("m4_magma_beetle", "creatures", "magma_beetle", 256, 80),
]

TABLE5_SPECS: list[tuple[str, str, str, int, int]] = [
    ("m5_boss_clockwork_lord", "creatures", "boss_clockwork_lord", 320, 82),
    ("m5_boss_clockwork_lord_p2", "creatures", "boss_clockwork_lord_p2", 320, 68),
    ("m5_boss_clockwork_lord_p3", "creatures", "boss_clockwork_lord_p3", 320, 68),
    ("m5_summon_belfry_anchor", "creatures", "summon_belfry_anchor", 256, 80),
    ("m5_summon_belfry_guard", "creatures", "summon_belfry_guard", 256, 80),
    ("m5_summon_clockwork_doll", "creatures", "summon_clockwork_doll", 256, 80),
    ("m5_summon_shadow_shard", "creatures", "summon_shadow_shard", 256, 80),
    ("m5_sealed_chest_t5", "props", "sealed_chest_t5", 256, 80),
]


def find_source_file(src_dir: Path, prefix: str) -> Path:
    matches = sorted(
        p
        for p in src_dir.iterdir()
        if p.is_file()
        and (
            p.stem == prefix
            or (
                p.stem.startswith(f"{prefix}_")
                and p.stem[len(prefix) + 1 : len(prefix) + 2].isdigit()
            )
        )
        and p.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"}
    )
    if not matches:
        raise FileNotFoundError(f"No source image matching '{prefix}*' in {src_dir}")
    return matches[-1]


def is_chroma_bg(r: int, g: int, b: int) -> bool:
    """Detect flat #FF00FF magenta chroma background including mild JPEG artifacts."""
    return r >= 165 and b >= 165 and g <= 115 and (min(r, b) - g) >= 85


def is_strict_interior_chroma(r: int, g: int, b: int) -> bool:
    """Detect enclosed pure #FF00FF chroma pockets without affecting pastel pink details."""
    return r >= 185 and b >= 185 and g <= 85 and (min(r, b) - g) >= 120 and abs(r - b) <= 45


def chroma_alpha_and_despill(img: Image.Image) -> Image.Image:
    """
    Flood-fill chroma key seeded from cell borders AND enclosed pure-magenta pockets,
    followed by 2-ring anti-aliased fringe feathering and magenta despill.
    """
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    bg = bytearray(w * h)
    q: deque[tuple[int, int]] = deque()

    def try_seed(x: int, y: int) -> None:
        idx = y * w + x
        if bg[idx]:
            return
        r, g, b, _ = px[x, y]
        if is_chroma_bg(r, g, b):
            bg[idx] = 1
            q.append((x, y))

    for x in range(w):
        try_seed(x, 0)
        try_seed(x, h - 1)
    for y in range(h):
        try_seed(0, y)
        try_seed(w - 1, y)

    # Also seed any interior enclosed pure-magenta pockets (e.g., gaps between tail and body)
    for y in range(1, h - 1):
        row = y * w
        for x in range(1, w - 1):
            if bg[row + x]:
                continue
            r, g, b, _ = px[x, y]
            if is_strict_interior_chroma(r, g, b):
                bg[row + x] = 1
                q.append((x, y))

    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not bg[idx]:
                    r, g, b, _ = px[nx, ny]
                    if is_chroma_bg(r, g, b):
                        bg[idx] = 1
                        q.append((nx, ny))

    # Zero out background pixels
    for y in range(h):
        row = y * w
        for x in range(w):
            if bg[row + x]:
                px[x, y] = (0, 0, 0, 0)

    # Identify 2px border fringe adjacent to transparent background and clean magenta spill
    fringe_ring = bytearray(w * h)
    for y in range(h):
        row = y * w
        for x in range(w):
            if bg[row + x]:
                continue
            near_bg = False
            for dy in (-2, -1, 0, 1, 2):
                ny = y + dy
                if ny < 0 or ny >= h:
                    continue
                nrow = ny * w
                for dx in (-2, -1, 0, 1, 2):
                    nx = x + dx
                    if 0 <= nx < w and bg[nrow + nx]:
                        near_bg = True
                        break
                if near_bg:
                    break
            if near_bg:
                fringe_ring[row + x] = 1

    for y in range(h):
        row = y * w
        for x in range(w):
            if not fringe_ring[row + x]:
                continue
            r, g, b, a = px[x, y]
            # How strongly magenta is this fringe pixel?
            magenta_excess = min(r, b) - g
            if magenta_excess > 12:
                # Blend away magenta tint toward warm white (#FFFDF7) sticker edge
                # If pixel is mostly magenta, feather alpha down cleanly
                if magenta_excess > 90:
                    px[x, y] = (255, 253, 247, 0)
                elif magenta_excess > 45:
                    new_a = max(0, min(255, int(255 * (1.0 - (magenta_excess - 45) / 50.0))))
                    px[x, y] = (255, 253, 247, new_a)
                else:
                    # Mild spill on white sticker outline -> neutralize green up to warm white
                    new_g = min(253, g + int(magenta_excess * 0.9))
                    px[x, y] = (min(255, r), new_g, min(247, b), a)

    return rgba


def trim_and_center(rgba: Image.Image, target_size: int, pad_ratio: float = 0.05) -> Image.Image:
    """Trim transparent margins and fit centered into target_size x target_size canvas."""
    bbox = rgba.getbbox()
    if not bbox:
        return Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    cropped = rgba.crop(bbox)
    cw, ch = cropped.size
    inner_max = int(round(target_size * (1.0 - pad_ratio * 2)))
    scale = min(inner_max / cw, inner_max / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    ox = (target_size - nw) // 2
    oy = (target_size - nh) // 2
    canvas.paste(resized, (ox, oy), resized)
    return canvas


def build_contact_sheet(sprites: list[tuple[str, Path]], out_path: Path) -> None:
    cols = 6
    rows = (len(sprites) + cols - 1) // cols
    cell_w = 180
    cell_h = 200
    sheet = Image.new("RGBA", (cols * cell_w, rows * cell_h), (28, 22, 36, 255))
    draw = ImageDraw.Draw(sheet)

    # Dark checkerboard background per cell to reveal any fringe defects
    sq = 16
    for y in range(0, sheet.height, sq):
        for x in range(0, sheet.width, sq):
            if ((x // sq) + (y // sq)) % 2 == 0:
                draw.rectangle([x, y, x + sq - 1, y + sq - 1], fill=(42, 34, 52, 255))

    for idx, (name, path) in enumerate(sprites):
        r = idx // cols
        c = idx % cols
        x0 = c * cell_w
        y0 = r * cell_h
        im = Image.open(path).convert("RGBA")
        thumb = im.resize((156, 156), Image.Resampling.LANCZOS)
        sheet.paste(thumb, (x0 + 12, y0 + 8), thumb)
        size_kb = path.stat().st_size / 1024.0
        draw.rectangle([x0 + 2, y0 + 170, x0 + cell_w - 3, y0 + cell_h - 3], fill=(20, 14, 28, 220))
        draw.text((x0 + 8, y0 + 176), f"{name} ({size_kb:.1f}K)", fill=(255, 248, 236, 255))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(out_path, "PNG")


def remove_small_islands(rgba: Image.Image, min_ratio: float = 0.004) -> Image.Image:
    """Drop tiny detached sparkle/fringe islands outside the main sticker silhouette."""
    w, h = rgba.size
    px = rgba.load()
    visited = bytearray(w * h)
    components: list[list[tuple[int, int]]] = []

    for y in range(h):
        row = y * w
        for x in range(w):
            if visited[row + x] or px[x, y][3] == 0:
                continue
            comp: list[tuple[int, int]] = []
            q: deque[tuple[int, int]] = deque([(x, y)])
            visited[row + x] = 1
            while q:
                cx, cy = q.popleft()
                comp.append((cx, cy))
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < w and 0 <= ny < h:
                        idx = ny * w + nx
                        if not visited[idx] and px[nx, ny][3] > 0:
                            visited[idx] = 1
                            q.append((nx, ny))
            components.append(comp)

    if len(components) <= 1:
        return rgba

    largest = max(len(c) for c in components)
    min_pixels = max(24, int(largest * min_ratio))
    for comp in components:
        if len(comp) < min_pixels:
            for x, y in comp:
                px[x, y] = (0, 0, 0, 0)
    return rgba


def clean_outer_magenta_glow(rgba: Image.Image) -> Image.Image:
    """Strip soft pink/magenta glow pixels outside the white sticker border."""
    w, h = rgba.size
    px = rgba.load()
    q: deque[tuple[int, int]] = deque()
    visited = bytearray(w * h)
    for y in range(h):
        row = y * w
        for x in range(w):
            if px[x, y][3] == 0:
                q.append((x, y))
                visited[row + x] = 1

    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if visited[idx]:
                    continue
                r, g, b, a = px[nx, ny]
                if a > 0 and (min(r, b) - g) >= 24 and b >= 110 and r >= 150:
                    px[nx, ny] = (0, 0, 0, 0)
                    visited[idx] = 1
                    q.append((nx, ny))
    return rgba


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", required=True, type=Path, help="Directory with raw sprite images")
    parser.add_argument(
        "--out",
        default=Path("public/assets/creatures"),
        type=Path,
        help="Output directory for creature WebP sprites",
    )
    parser.add_argument(
        "--props-out",
        default=Path("public/assets/props"),
        type=Path,
        help="Output directory for prop WebP sprites (e.g. sealed_chest_t4)",
    )
    parser.add_argument(
        "--contact-sheet",
        default=Path("/tmp/pinball-art/contact-sheet.png"),
        type=Path,
        help="Output path for QA contact sheet PNG",
    )
    parser.add_argument(
        "--only-chests",
        action="store_true",
        help="Export only the 3 Stage-2 chest mimic sprites and stitch all existing WebPs in --out",
    )
    parser.add_argument(
        "--only-table4",
        action="store_true",
        help="Export available Table-4 sprites (boss, summon, sealed chest, wild pets) and stitch contact sheet",
    )
    parser.add_argument(
        "--only-table5",
        action="store_true",
        help="Export available Table-5 Shadow Belfry sprites (boss, 4 summons, sealed chest) and stitch contact sheet",
    )
    args = parser.parse_args()

    args.out.mkdir(parents=True, exist_ok=True)
    args.props_out.mkdir(parents=True, exist_ok=True)
    exported: list[tuple[str, Path]] = []

    if not args.only_chests and not args.only_table4 and not args.only_table5:
        for prefix, cells in GRID_SPECS:
            src_path = find_source_file(args.src, prefix)
            sheet = Image.open(src_path).convert("RGB")
            sw, sh = sheet.size
            cell_w = sw / 3.0
            cell_h = sh / 3.0
            for row, col, sprite_id in cells:
                x0 = int(round(col * cell_w))
                y0 = int(round(row * cell_h))
                x1 = int(round((col + 1) * cell_w))
                y1 = int(round((row + 1) * cell_h))
                cell_img = sheet.crop((x0, y0, x1, y1))
                keyed = chroma_alpha_and_despill(cell_img)
                final_img = trim_and_center(keyed, target_size=256, pad_ratio=0.04)
                out_file = args.out / f"{sprite_id}.webp"
                final_img.save(out_file, "WEBP", quality=80, method=6)
                exported.append((sprite_id, out_file))

        for prefix, boss_id in BOSS_SPECS:
            src_path = find_source_file(args.src, prefix)
            boss_img = Image.open(src_path).convert("RGB")
            keyed = chroma_alpha_and_despill(boss_img)
            final_img = trim_and_center(keyed, target_size=320, pad_ratio=0.04)
            out_file = args.out / f"{boss_id}.webp"
            final_img.save(out_file, "WEBP", quality=82, method=6)
            exported.append((boss_id, out_file))

    if not args.only_table4 and not args.only_table5:
        for prefix, chest_id in CHEST_SPECS:
            src_path = find_source_file(args.src, prefix)
            chest_img = Image.open(src_path).convert("RGB")
            keyed = remove_small_islands(
                clean_outer_magenta_glow(chroma_alpha_and_despill(chest_img)),
                min_ratio=0.008,
            )
            final_img = trim_and_center(keyed, target_size=256, pad_ratio=0.04)
            out_file = args.out / f"{chest_id}.webp"
            final_img.save(out_file, "WEBP", quality=80, method=6)
            exported.append((chest_id, out_file))

    if args.only_table4 or (not args.only_chests and not args.only_table5):
        for prefix, category, sprite_id, target_size, quality in TABLE4_SPECS:
            target_dir = args.props_out if category == "props" else args.out
            out_file = target_dir / f"{sprite_id}.webp"
            try:
                src_path = find_source_file(args.src, prefix)
            except FileNotFoundError:
                if args.only_table4 and out_file.is_file():
                    print(f"Skipping {sprite_id}.webp (already present, no raw source in {args.src})")
                    continue
                raise
            raw_img = Image.open(src_path).convert("RGB")
            keyed = remove_small_islands(
                clean_outer_magenta_glow(chroma_alpha_and_despill(raw_img)),
                min_ratio=0.008,
            )
            final_img = trim_and_center(keyed, target_size=target_size, pad_ratio=0.04)
            final_img.save(out_file, "WEBP", quality=quality, method=6)
            exported.append((sprite_id, out_file))

    if args.only_table5 or (not args.only_chests and not args.only_table4):
        for prefix, category, sprite_id, target_size, quality in TABLE5_SPECS:
            target_dir = args.props_out if category == "props" else args.out
            out_file = target_dir / f"{sprite_id}.webp"
            try:
                src_path = find_source_file(args.src, prefix)
            except FileNotFoundError:
                if out_file.is_file():
                    print(f"Skipping {sprite_id}.webp (already present, no raw source in {args.src})")
                    continue
                raise
            raw_img = Image.open(src_path).convert("RGB")
            keyed = remove_small_islands(
                clean_outer_magenta_glow(chroma_alpha_and_despill(raw_img)),
                min_ratio=0.008,
            )
            final_img = trim_and_center(keyed, target_size=target_size, pad_ratio=0.04)
            final_img.save(out_file, "WEBP", quality=quality, method=6)
            exported.append((sprite_id, out_file))

    all_creature_webps = sorted((p.stem, p) for p in args.out.glob("*.webp"))
    all_prop_webps = sorted((p.stem, p) for p in args.props_out.glob("sealed_chest_t*.webp"))
    creature_bytes = sum(p.stat().st_size for _, p in all_creature_webps)
    prop_bytes = sum(p.stat().st_size for _, p in all_prop_webps)
    build_contact_sheet(all_creature_webps + all_prop_webps, args.contact_sheet)
    if all_prop_webps:
        props_sheet = args.contact_sheet.parent / "props-contact-sheet.png"
        build_contact_sheet(all_prop_webps, props_sheet)
    print(
        f"Exported {len(exported)} WebP sprites ({len(all_creature_webps)} creatures, {len(all_prop_webps)} props)"
    )
    print(f"Total creature bundle size: {creature_bytes / 1024:.1f} KB (budget < 580 KB)")
    print(f"Total sealed-chest props size: {prop_bytes / 1024:.1f} KB (budget < 105 KB)")
    for name, path in exported:
        print(f"  - {name}.webp: {path.stat().st_size / 1024:.1f} KB")
    print(f"Contact sheet written to {args.contact_sheet}")


if __name__ == "__main__":
    main()

