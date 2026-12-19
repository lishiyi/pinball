---
name: pinball-art-direction
description: Storybook sticker WebP sprite guidelines and batch slicing/QA workflow for lishiyi/pinball (M3 27-sprite set: 21 creatures, 3 boss summons, 3 HD floor bosses). Mandatory reference whenever generating, slicing, or auditing creature/boss art assets.
---

# Poko Pinball Dungeon Art Direction (`lishiyi/pinball`)

Applies to all 27 M3 creature & boss sprites in `public/assets/creatures/`.

## 1. Visual Style ("Soft Storybook Sticker")
- Cozy chibi fantasy illustration: **thick warm-white sticker outline (`#FFFDF7`)** with soft dark-brown inner ink lines (`#3B2820`), crisp 2-tone cel shading, pastel-vibrant elemental palette (Fire, Bubble, Leaf, Starlight), and cute expressive eyes.
- Bold, readable silhouette at small mobile pinball table scale (`36–64px` logical size on a `360px`-wide playfield).
- **Zero text, zero watermarks, zero drop shadows baked onto the background, zero inner borders/frames.**

## 2. Production & Export Specifications
- **24 regular sprites** (21 collectible creatures + 3 boss summons):
  - Generate as **3 high-res `>= 1536×1536` 3×3 grid sheets** (`>= 512px` per cell) on a flat solid chroma background for clean matting.
  - Slice, trim, center, and export via `scripts/slice-sprites.py` to **`256×256` RGBA WebP (`quality=80`, target `10–18 KB` each)**.
- **3 floor Boss adult forms** (Giant Mushroom King, Gem Shell Turtle, Sleepy Star-Moon Dragon):
  - Generate each as a **standalone `>= 1024×1024` render** using the exact same style prompt.
  - Crop and export to **`320×320` RGBA WebP (`quality=82`)** so boss details remain crisp.
- **Vector-only UI/table elements (never bitmaps)**: 18 relic icons, 5 map node icons, 4 elemental badges, bumpers/flippers/plunger.
- **Total sprite budget**: All 27 WebP files combined must stay `< 450 KB`.

## 3. Token-Safe Workspace & QA Hygiene
- **Keep raw assets outside the repo**: Store uncropped grids and intermediate PNGs in `/tmp/pinball-art/` and delete them before committing.
- **No per-file image reads**: Never read 27 `.webp` files one by one. Use Python Pillow to stitch a labeled **contact sheet** (e.g., 6×5 grid with filenames on a dark checkerboard background) in `/tmp/pinball-art/contact-sheet.png` and inspect it once (prefer delegating to a read-only subagent returning text-only defect notes).
- **Manifest & `?v=hash` sync**: After updating any file in `public/assets/`, run `npm run verify` to regenerate `dist/version.json` `assetHashes` and confirm zero broken sprites with `?v=<8-char-hash>` URLs.
