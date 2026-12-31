#!/usr/bin/env python3
"""
Route B Playfield Under-Art Builder for Poko Pinball Dungeon.

Reads 8 raw 9:16 top-down panels from `/tmp/pinball-art/raw_t{1..4}_{upper|lower}.*`,
stitches each upper + lower pair seamlessly across DECK_SPLIT_Y (y = 640 / 1280),
applies center-playfield readability protection + Table 4 red-collision protection,
exports 540x1920 WebP boards to `public/tables/table{1..4}.webp` (150-260 KB target),
and renders an alignment inspection contact sheet to `/tmp/pinball-art/tables-contact-sheet.png`.
"""

from __future__ import annotations

import argparse
import colorsys
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = Path("/tmp/pinball-art")
OUT_DIR = ROOT / "public" / "tables"
CONTACT_SHEET_PATH = RAW_DIR / "tables-contact-sheet.png"
TABLE5_QA_PATH = RAW_DIR / "table5-qa.png"

# Exact logical playfield dimensions from src/engine/tableBuilder.ts & tablePresets.ts
TABLE_WIDTH = 360
TABLE_HEIGHT = 1280
DECK_SPLIT_Y = 640
PIXEL_SCALE = 2.0  # 720 x 2560 twin-deck (T1-T4), 720 x 1280 single-screen (T5)

OUT_W = int(round(TABLE_WIDTH * PIXEL_SCALE))  # 720
OUT_H = int(round(TABLE_HEIGHT * PIXEL_SCALE))  # 2560
HALF_H = int(round(DECK_SPLIT_Y * PIXEL_SCALE))  # 1280
FEATHER_HALF_PX = int(round(32 * PIXEL_SCALE))  # 64px half-band (128px total smooth seam across y=640u)

MIN_KB = 150.0
MAX_KB = 260.0
T5_MIN_KB = 95.0
T5_MAX_KB = 220.0

TABLE_NAMES = {
    1: "T1 Mushroom Mycelium",
    2: "T2 Crystal Prism",
    3: "T3 Starlight Rune",
    4: "T4 Magma Forge",
    5: "T5 Shadow Belfry",
}

# Subtle per-table tonal calibration so every table stays calm & dark in the play zone
TABLE_GRADE = {
    1: {"center_darken": 0.16, "highlight_cap": 182, "sat": 0.94, "seam_darken": 0.24},
    2: {"center_darken": 0.16, "highlight_cap": 176, "sat": 0.92, "seam_darken": 0.22},
    3: {"center_darken": 0.14, "highlight_cap": 178, "sat": 0.94, "seam_darken": 0.22},
    4: {"center_darken": 0.18, "highlight_cap": 166, "sat": 0.88, "seam_darken": 0.26},
    5: {"center_darken": 0.16, "highlight_cap": 164, "sat": 0.90, "seam_darken": 0.0},
}

# Micro-alignment shifts in logical table units (dx, dy) measured from landmark wireframe QA:
# positive dy moves painted features downward; positive dx moves painted features rightward.
PANEL_ALIGN: dict[int, dict[str, tuple[float, float]]] = {
    1: {"upper": (0.0, 0.0), "lower": (0.0, 24.0)},
    2: {"upper": (0.0, -16.0), "lower": (12.0, 6.0)},
    3: {"upper": (0.0, 0.0), "lower": (0.0, 42.0)},
    4: {"upper": (0.0, 0.0), "lower": (0.0, 62.0)},
    5: {"single": (-10.0, 10.0)},
}


def find_raw_image(table_num: int, half: str) -> Path:
    for ext in ("png", "jpg", "jpeg", "webp"):
        candidate = RAW_DIR / f"raw_t{table_num}_{half}.{ext}"
        if candidate.exists():
            return candidate
    raise FileNotFoundError(
        f"Missing raw image for table {table_num} ({half}) in {RAW_DIR}"
    )


def cover_resize_aligned(
    img: Image.Image, target_w: int, target_h: int, dx_u: float = 0.0, dy_u: float = 0.0
) -> Image.Image:
    """
    Center-crops and resizes img with Lanczos to exact (target_w, target_h), applying
    optional logical-unit alignment offsets (dx_u, dy_u) with smooth edge-clamped padding
    so no black bars ever appear.
    """
    dx_px = int(round(dx_u * PIXEL_SCALE))
    dy_px = int(round(dy_u * PIXEL_SCALE))

    # Slight extra zoom when horizontal shift is requested so outer edges stay covered
    extra_zoom = 1.0 + (abs(dx_px) * 2.2) / max(1, target_w)
    src_w, src_h = img.size
    scale = max(target_w / src_w, target_h / src_h) * extra_zoom
    resized_w = int(round(src_w * scale))
    resized_h = int(round(src_h * scale))
    resized = img.resize((resized_w, resized_h), Image.Resampling.LANCZOS)

    base_left = (resized_w - target_w) // 2 - dx_px
    base_top = (resized_h - target_h) // 2 - dy_px

    # Clamp crop box inside resized image, and if dy_px shifts past top/bottom, mirror-extend
    # cleanly using the smooth dark seam edge pixels.
    canvas = Image.new("RGB", (target_w, target_h))
    src_left = max(0, min(resized_w - target_w, base_left))

    if 0 <= base_top <= resized_h - target_h:
        return resized.crop((src_left, base_top, src_left + target_w, base_top + target_h))

    # Copy overlapping vertical slice and softly fill exposed dark edge via reflected strip
    src_y0 = max(0, base_top)
    src_y1 = min(resized_h, base_top + target_h)
    dst_y0 = max(0, -base_top)
    crop_slice = resized.crop((src_left, src_y0, src_left + target_w, src_y1))
    canvas.paste(crop_slice, (0, dst_y0))

    if dst_y0 > 0:
        # Fill top gap with vertically flipped top edge strip so texture stays natural
        avail = min(dst_y0, crop_slice.height)
        top_strip = crop_slice.crop((0, 0, target_w, avail)).transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        if avail < dst_y0:
            top_strip = top_strip.resize((target_w, dst_y0), Image.Resampling.LANCZOS)
        canvas.paste(top_strip, (0, 0))

    filled_bottom = dst_y0 + crop_slice.height
    if filled_bottom < target_h:
        gap = target_h - filled_bottom
        avail = min(gap, crop_slice.height)
        bot_strip = crop_slice.crop((0, crop_slice.height - avail, target_w, crop_slice.height)).transpose(
            Image.Transpose.FLIP_TOP_BOTTOM
        )
        if avail < gap:
            bot_strip = bot_strip.resize((target_w, gap), Image.Resampling.LANCZOS)
        canvas.paste(bot_strip, (0, filled_bottom))

    return canvas


def stitch_upper_lower(
    upper_raw: Image.Image, lower_raw: Image.Image, table_num: int, seam_darken: float
) -> Image.Image:
    """
    Stitches upper and lower 9:16 panels into a full twin-deck image with a smooth cosine
    cross-fade band centered at y = HALF_H (under the Canvas metallic bridge threshold).
    """
    pad = FEATHER_HALF_PX
    u_dx, u_dy = PANEL_ALIGN[table_num]["upper"]
    l_dx, l_dy = PANEL_ALIGN[table_num]["lower"]
    upper_ext = cover_resize_aligned(upper_raw, OUT_W, HALF_H + pad, u_dx, u_dy)
    lower_ext = cover_resize_aligned(lower_raw, OUT_W, HALF_H + pad, l_dx, l_dy)

    canvas = Image.new("RGB", (OUT_W, OUT_H))
    # Upper main body: [0 .. HALF_H - pad)
    canvas.paste(upper_ext.crop((0, 0, OUT_W, HALF_H - pad)), (0, 0))
    # Lower main body: [HALF_H + pad .. OUT_H)
    canvas.paste(
        lower_ext.crop((0, 2 * pad, OUT_W, HALF_H + pad)), (0, HALF_H + pad)
    )

    # Smooth cosine cross-fade in [HALF_H - pad .. HALF_H + pad)
    u_band = upper_ext.crop((0, HALF_H - pad, OUT_W, HALF_H + pad))
    l_band = lower_ext.crop((0, 0, OUT_W, 2 * pad))
    u_px = u_band.load()
    l_px = l_band.load()
    out_px = canvas.load()

    band_h = 2 * pad
    for dy in range(band_h):
        t = dy / max(1, band_h - 1)
        # Smoothstep/cosine interpolation weight for lower image
        w_lower = 0.5 - 0.5 * math.cos(math.pi * t)
        w_upper = 1.0 - w_lower
        # Gentle bridge shadow dip peaking at y = HALF_H (t = 0.5)
        bridge_dip = 1.0 - seam_darken * (math.sin(math.pi * t) ** 2)
        y_dst = HALF_H - pad + dy
        for x in range(OUT_W):
            ur, ug, ub = u_px[x, dy]
            lr, lg, lb = l_px[x, dy]
            r = int(max(0, min(255, (ur * w_upper + lr * w_lower) * bridge_dip)))
            g = int(max(0, min(255, (ug * w_upper + lg * w_lower) * bridge_dip)))
            b = int(max(0, min(255, (ub * w_upper + lb * w_lower) * bridge_dip)))
            out_px[x, y_dst] = (r, g, b)

    return canvas


def apply_readability_guard(img: Image.Image, table_num: int) -> tuple[Image.Image, dict]:
    """
    Applies gentle center-playfield luminance taming and highlight peak clamping
    so steel pinballs, creature stickers, enemy charge red bars, and curse tiles
    pop cleanly on 375x667 screens. Also enforces Table 4/5 red-hue collision safety.
    """
    cfg = TABLE_GRADE[table_num]
    work = ImageEnhance.Color(img).enhance(cfg["sat"])
    px = work.load()
    img_w, img_h = work.size
    is_single = table_num == 5

    cx = 166.0 * PIXEL_SCALE
    half_play_w = 135.0 * PIXEL_SCALE  # Keep rich border art on far left/right untouched
    center_darken = cfg["center_darken"]
    highlight_cap = float(cfg["highlight_cap"])

    red_clamped_pixels = 0
    max_red_sat_after = 0.0
    luma_sum = 0.0

    for y in range(img_h):
        # Logical y coordinate (single-screen T5 maps directly to y = 640..1280)
        ly = (y / PIXEL_SCALE) + (DECK_SPLIT_Y if is_single else 0.0)
        matrix_calm = 0.0
        if 1015.0 <= ly <= 1255.0:
            norm_my = (ly - 1135.0) / 120.0
            matrix_calm = (0.12 if is_single else 0.10) * max(0.0, 1.0 - norm_my * norm_my)

        # Avoid darkening the very top arch border so decorative arches read clearly
        top_ref = DECK_SPLIT_Y + 42.0 if is_single else 42.0
        top_fade = min(1.0, max(0.0, (ly - top_ref) / 90.0))

        for x in range(img_w):
            r, g, b = px[x, y]

            # Horizontal bell centered on playfieldCenterX (166u), fading to 0 at edges
            dx = (x - cx) / half_play_w
            horiz_weight = max(0.0, 1.0 - dx * dx)
            # Launch lane quiet strip (x > 316u) gets a slight calm darken too
            if x > 316 * PIXEL_SCALE:
                darken = 0.14
            else:
                darken = (center_darken * top_fade + matrix_calm) * (horiz_weight ** 1.25)

            scale = 1.0 - darken
            rf = r * scale
            gf = g * scale
            bf = b * scale

            # Soft-knee highlight peak tamer inside play zone
            luma = 0.2126 * rf + 0.7152 * gf + 0.0722 * bf
            if luma > highlight_cap and horiz_weight > 0.15:
                excess = luma - highlight_cap
                target_luma = highlight_cap + excess * 0.35
                knee = target_luma / max(1.0, luma)
                rf *= knee
                gf *= knee
                bf *= knee

            # Table 4/5 red-collision guard: suppress vivid crimson/red peaks so charge bars & P3 crimson pop
            if table_num in (4, 5):
                h, s, v = colorsys.rgb_to_hsv(rf / 255.0, gf / 255.0, bf / 255.0)
                deg = h * 360.0
                is_red_hue = deg < 22.0 or deg > 342.0
                if is_red_hue and s > 0.36 and v > 0.24:
                    red_clamped_pixels += 1
                    new_h = (26.0 if table_num == 4 else 245.0) / 360.0
                    new_s = min(s, 0.42 if table_num == 4 else 0.25)
                    new_v = min(v, 0.52)
                    nr, ng, nb = colorsys.hsv_to_rgb(new_h, new_s, new_v)
                    rf, gf, bf = nr * 255.0, ng * 255.0, nb * 255.0
                    h2, s2, v2 = colorsys.rgb_to_hsv(rf / 255.0, gf / 255.0, bf / 255.0)
                    if (h2 * 360.0 < 22.0 or h2 * 360.0 > 342.0) and v2 > 0.24:
                        max_red_sat_after = max(max_red_sat_after, s2)
                elif is_red_hue and v > 0.24:
                    max_red_sat_after = max(max_red_sat_after, s)

            ir = int(max(0, min(255, round(rf))))
            ig = int(max(0, min(255, round(gf))))
            ib = int(max(0, min(255, round(bf))))
            px[x, y] = (ir, ig, ib)
            luma_sum += 0.2126 * ir + 0.7152 * ig + 0.0722 * ib

    mean_luma = luma_sum / (img_w * img_h)
    stats = {
        "mean_luma": round(mean_luma, 1),
        "red_clamped_pixels": red_clamped_pixels,
        "max_red_sat_after": round(max_red_sat_after, 3),
    }
    return work, stats


def export_webp_with_budget(
    img: Image.Image, out_path: Path, min_kb: float = MIN_KB, max_kb: float = MAX_KB
) -> tuple[int, float]:
    """Exports WebP targeting [min_kb, max_kb], tuning quality cleanly."""
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    qualities = [82, 80, 78, 76, 74]
    chosen_q = qualities[0]
    chosen_kb = 0.0
    for q in qualities:
        img.save(out_path, format="WEBP", quality=q, method=6)
        size_kb = out_path.stat().st_size / 1024.0
        chosen_q = q
        chosen_kb = size_kb
        if size_kb <= max_kb:
            break
    if chosen_kb < min_kb:
        for q in (84, 86, 88):
            img.save(out_path, format="WEBP", quality=q, method=6)
            size_kb = out_path.stat().st_size / 1024.0
            if size_kb <= max_kb:
                chosen_q = q
                chosen_kb = size_kb
                if size_kb >= min_kb:
                    break
            else:
                img.save(out_path, format="WEBP", quality=chosen_q, method=6)
                chosen_kb = out_path.stat().st_size / 1024.0
                break
    return chosen_q, chosen_kb


def draw_landmark_overlay(img: Image.Image) -> Image.Image:
    """Draws exact logical playfield landmarks onto a copy for geometry QA."""
    rgba = img.convert("RGBA")
    overlay = Image.new("RGBA", rgba.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    s = PIXEL_SCALE

    def pt(x: float, y: float) -> tuple[float, float]:
        return (x * s, y * s)

    def circle(x: float, y: float, r: float, color: tuple[int, int, int, int], width: int = 2):
        draw.ellipse(
            [(x - r) * s, (y - r) * s, (x + r) * s, (y + r) * s],
            outline=color,
            width=width,
        )

    # Outer walls & launch lane divider
    draw.line([pt(14, 110), pt(14, 1172)], fill=(255, 255, 255, 130), width=2)
    draw.line([pt(318, 110), pt(318, 1266)], fill=(255, 220, 100, 170), width=2)
    draw.line([pt(348, 110), pt(348, 1266)], fill=(255, 255, 255, 130), width=2)
    # Top arch
    draw.arc(
        [(14) * s, (12) * s, (348) * s, (208) * s],
        start=180,
        end=360,
        fill=(255, 255, 255, 140),
        width=2,
    )
    # DECK_SPLIT_Y = 640 bridge line
    draw.line([pt(14, DECK_SPLIT_Y), pt(318, DECK_SPLIT_Y)], fill=(80, 230, 255, 200), width=3)

    # Top 3 rollover lanes
    for rx in (130, 166, 202):
        circle(rx, 68, 10, (255, 240, 120, 210), 2)

    # Upper capture ring / Boss sanctuary crest (166, 210)
    circle(166, 210, 22, (255, 120, 210, 220), 3)
    circle(166, 210, 44, (255, 120, 210, 120), 2)

    # Upper flippers
    draw.line([pt(91, 578), pt(137, 600)], fill=(120, 255, 180, 200), width=4)
    draw.line([pt(241, 578), pt(195, 600)], fill=(120, 255, 180, 200), width=4)

    # Lower left elevated ramp mouth (112, 828)
    circle(112, 828, 22, (110, 200, 255, 220), 3)

    # Lower right Lock Vault drop-target bank center (240, 792)
    circle(240, 792, 26, (255, 200, 90, 220), 3)

    # Central progress/charge ring (166, 945)
    circle(166, 945, 24, (100, 255, 170, 220), 3)
    circle(166, 945, 34, (100, 255, 170, 140), 2)

    # Camp hole (268, 956) & camp landmark (293, 938)
    circle(268, 956, 16, (255, 170, 80, 220), 3)
    circle(293, 938, 12, (255, 210, 120, 160), 2)

    # 5-slot Master Matrix (y = 1062..1073)
    for dx, sy in ((-46, 1062), (-23, 1070), (0, 1073), (23, 1070), (46, 1062)):
        circle(166 + dx, sy, 9.4, (220, 160, 255, 220), 2)

    # Lower flippers
    draw.line([pt(92, 1218), pt(142, 1243)], fill=(120, 255, 180, 220), width=5)
    draw.line([pt(240, 1218), pt(190, 1243)], fill=(120, 255, 180, 220), width=5)

    return Image.alpha_composite(rgba, overlay).convert("RGB")


def draw_table5_landmark_overlay(img: Image.Image) -> Image.Image:
    """Draws exact Table 5 Shadow Belfry single-screen landmarks (y = 640..1280) for alignment QA."""
    rgba = img.convert("RGBA")
    overlay = Image.new("RGBA", rgba.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    s = PIXEL_SCALE

    def pt(x: float, world_y: float) -> tuple[float, float]:
        return (x * s, (world_y - DECK_SPLIT_Y) * s)

    def circle(x: float, world_y: float, r: float, color: tuple[int, int, int, int], width: int = 2):
        ly = world_y - DECK_SPLIT_Y
        draw.ellipse(
            [(x - r) * s, (ly - r) * s, (x + r) * s, (ly + r) * s],
            outline=color,
            width=width,
        )

    # Top reserved Boss 3-bar HUD header strip (y = 640..676)
    draw.rectangle([0, 0, 360 * s, 36 * s], outline=(168, 121, 230, 180), width=2)
    # Outer walls & launch lane divider
    draw.line([pt(14, 758), pt(14, 1172)], fill=(255, 255, 255, 140), width=2)
    draw.line([pt(318, 758), pt(318, 1266)], fill=(255, 220, 100, 190), width=2)
    draw.line([pt(348, 758), pt(348, 1266)], fill=(255, 255, 255, 140), width=2)
    # Gothic top arch (cx=181, cy=758, rx=167, ry=82 -> top=676)
    draw.arc([14 * s, 36 * s, 348 * s, 200 * s], start=180, end=360, fill=(255, 255, 255, 160), width=2)
    # Top 3 rollovers (130/166/202, 721)
    for rx in (130, 166, 202):
        circle(rx, 721, 10, (255, 240, 120, 210), 2)
    # Boss sanctuary (166, 796 r=28) & P1 shield anchors (94/238, 852 r=17)
    circle(166, 796, 28, (255, 120, 210, 230), 3)
    circle(166, 796, 56, (255, 120, 210, 120), 2)
    circle(94, 852, 17, (130, 210, 255, 210), 2)
    circle(238, 852, 17, (130, 210, 255, 210), 2)
    # Left Ballista (32, 796) & Right Saucer (270, 790)
    circle(32, 796, 15, (255, 185, 95, 210), 2)
    circle(270, 790, 20, (255, 185, 95, 210), 2)
    # Center Clock Dial (166, 952 r=58) & P2 dual gears (116/216, 952 r=44)
    circle(166, 952, 58, (214, 178, 110, 230), 3)
    circle(116, 952, 44, (168, 121, 230, 160), 2)
    circle(216, 952, 44, (168, 121, 230, 160), 2)
    # 3 Midfield Clockwork Bumpers
    circle(108, 920, 14, (120, 255, 210, 220), 2)
    circle(224, 920, 14, (120, 255, 210, 220), 2)
    circle(166, 986, 13, (120, 255, 210, 220), 2)
    # Pressure Plate (166, 1048 r=13)
    circle(166, 1048, 13, (255, 220, 120, 220), 2)
    # Lower Flippers
    draw.line([pt(92, 1218), pt(142, 1243)], fill=(120, 255, 180, 220), width=5)
    draw.line([pt(240, 1218), pt(190, 1243)], fill=(120, 255, 180, 220), width=5)
    return Image.alpha_composite(rgba, overlay).convert("RGB")


def build_table5_qa_sheet(board: Image.Image) -> None:
    """Renders side-by-side Table 5 QA sheet: clean board vs landmark wireframe overlay."""
    thumb_w = 360
    thumb_h = 640
    pad = 16
    header_h = 30
    sheet = Image.new("RGB", (pad * 3 + thumb_w * 2, pad * 2 + header_h + thumb_h), (14, 15, 20))
    draw = ImageDraw.Draw(sheet)

    draw.text((pad + 6, pad + 6), "T5 Shadow Belfry (Clean 720x1280)", fill=(235, 240, 248))
    sheet.paste(board.resize((thumb_w, thumb_h), Image.Resampling.LANCZOS), (pad, pad + header_h))

    x1 = pad * 2 + thumb_w
    draw.text((x1 + 6, pad + 6), "T5 Shadow Belfry (Landmark Alignment)", fill=(160, 230, 255))
    sheet.paste(
        draw_table5_landmark_overlay(board).resize((thumb_w, thumb_h), Image.Resampling.LANCZOS),
        (x1, pad + header_h),
    )
    sheet.save(TABLE5_QA_PATH, format="PNG", optimize=True)


def build_contact_sheet(boards: dict[int, Image.Image]) -> None:
    """Renders 2-row contact sheet: top row clean boards, bottom row with landmark wireframes."""
    thumb_w = 270
    thumb_h = 960
    pad = 16
    header_h = 34
    cols = 4
    sheet_w = pad + cols * (thumb_w + pad)
    sheet_h = pad + 2 * (header_h + thumb_h + pad)

    sheet = Image.new("RGB", (sheet_w, sheet_h), (14, 15, 20))
    draw = ImageDraw.Draw(sheet)

    for idx, t in enumerate((1, 2, 3, 4)):
        x = pad + idx * (thumb_w + pad)
        # Row 0: clean stitched board
        y0 = pad
        draw.text((x + 6, y0 + 8), f"{TABLE_NAMES[t]} (Clean)", fill=(235, 240, 248))
        clean_thumb = boards[t].resize((thumb_w, thumb_h), Image.Resampling.LANCZOS)
        sheet.paste(clean_thumb, (x, y0 + header_h))

        # Row 1: landmark wireframe overlay
        y1 = pad + header_h + thumb_h + pad
        draw.text((x + 6, y1 + 8), f"{TABLE_NAMES[t]} (Landmarks)", fill=(160, 230, 255))
        overlay_thumb = draw_landmark_overlay(boards[t]).resize(
            (thumb_w, thumb_h), Image.Resampling.LANCZOS
        )
        sheet.paste(overlay_thumb, (x, y1 + header_h))

    sheet.save(CONTACT_SHEET_PATH, format="PNG", optimize=True)


def build_table5() -> None:
    dx_u, dy_u = PANEL_ALIGN[5]["single"]
    variants: list[tuple[str, str]] = [
        ("single", "table5.webp"),
        ("p2", "table5_p2.webp"),
        ("p3", "table5_p3.webp"),
    ]
    built_boards: list[tuple[str, Image.Image]] = []
    for suffix, out_name in variants:
        try:
            raw_path = find_raw_image(5, suffix)
        except FileNotFoundError:
            out_existing = OUT_DIR / out_name
            if out_existing.exists():
                built_boards.append((out_name, Image.open(out_existing).convert("RGB")))
                print(f"[{out_name}] kept existing (no raw_t5_{suffix}.* in {RAW_DIR})")
            continue
        raw_img = Image.open(raw_path).convert("RGB")
        aligned = cover_resize_aligned(raw_img, OUT_W, HALF_H, dx_u, dy_u)
        graded, stats = apply_readability_guard(aligned, 5)
        out_path = OUT_DIR / out_name
        quality, size_kb = export_webp_with_budget(
            graded, out_path, min_kb=T5_MIN_KB, max_kb=T5_MAX_KB
        )
        print(
            f"[{out_name}] {OUT_W}x{HALF_H} q={quality} size={size_kb:.1f}KB meanLuma={stats['mean_luma']} redClamped={stats['red_clamped_pixels']} -> {out_path.relative_to(ROOT)}"
        )
        built_boards.append((out_name, graded))
        if suffix == "single":
            build_table5_qa_sheet(graded)
            print(f"[table5-qa] saved {TABLE5_QA_PATH}")

    if built_boards:
        thumb_w, thumb_h = 360, 640
        pad, header_h = 16, 30
        cols = len(built_boards)
        sheet = Image.new(
            "RGB", (pad + cols * (thumb_w + pad), header_h + thumb_h * 2 + pad * 3), (12, 13, 20)
        )
        draw = ImageDraw.Draw(sheet)
        for idx, (label, board) in enumerate(built_boards):
            x = pad + idx * (thumb_w + pad)
            draw.text((x + 6, 8), label, fill=(235, 224, 248))
            sheet.paste(board.resize((thumb_w, thumb_h), Image.Resampling.LANCZOS), (x, header_h))
            sheet.paste(
                draw_table5_landmark_overlay(board).resize(
                    (thumb_w, thumb_h), Image.Resampling.LANCZOS
                ),
                (x, header_h + thumb_h + pad),
            )
        phases_qa = RAW_DIR / "table5-phases-qa.png"
        sheet.save(phases_qa, format="PNG", optimize=True)
        print(f"[table5-phases-qa] saved {phases_qa}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--only-table5",
        action="store_true",
        help="Build only Table 5 single-screen (720x1280) Shadow Belfry playfield under-art",
    )
    args = parser.parse_args()

    if args.only_table5:
        build_table5()
        return

    boards: dict[int, Image.Image] = {}
    for t in (1, 2, 3, 4):
        upper_path = find_raw_image(t, "upper")
        lower_path = find_raw_image(t, "lower")
        upper_img = Image.open(upper_path).convert("RGB")
        lower_img = Image.open(lower_path).convert("RGB")

        stitched = stitch_upper_lower(
            upper_img, lower_img, t, TABLE_GRADE[t]["seam_darken"]
        )
        graded, stats = apply_readability_guard(stitched, t)
        out_path = OUT_DIR / f"table{t}.webp"
        quality, size_kb = export_webp_with_budget(graded, out_path)
        boards[t] = graded

        extra = ""
        if t == 4:
            extra = f" redClamped={stats['red_clamped_pixels']} maxRedSat={stats['max_red_sat_after']}"
        print(
            f"[table{t}] {OUT_W}x{OUT_H} q={quality} size={size_kb:.1f}KB meanLuma={stats['mean_luma']}{extra} -> {out_path.relative_to(ROOT)}"
        )

    build_contact_sheet(boards)
    print(f"[contact-sheet] saved {CONTACT_SHEET_PATH}")

    try:
        find_raw_image(5, "single")
        build_table5()
    except FileNotFoundError:
        pass


if __name__ == "__main__":
    main()
