---
name: pinball-art-direction
description: Storybook sticker WebP sprite guidelines and batch slicing/QA workflow for lishiyi/pinball (39 creature WebPs + 5 sealed-chest prop WebPs: 23 creatures, 8 boss summons, 5 HD floor bosses, 3 chest mimics, 5 table-themed sealed chests). Mandatory reference whenever generating, slicing, or auditing creature/boss/prop art assets.
---

# Poko Pinball Dungeon Art Direction (`lishiyi/pinball`)

Applies to all 39 creature/mimic/boss sprites in `public/assets/creatures/` and 5 sealed-chest prop sprites in `public/assets/props/`.

## 1. Visual Style ("Soft Storybook Sticker")
- Cozy chibi fantasy illustration: **thick warm-white sticker outline (`#FFFDF7`)** with soft dark-brown inner ink lines (`#3B2820`), crisp 2-tone cel shading, pastel-vibrant elemental palette (Fire, Bubble, Leaf, Starlight), and cute expressive eyes.
- Bold, readable silhouette at small mobile pinball table scale (`36–64px` logical size on a `360px`-wide playfield).
- **Zero text, zero watermarks, zero drop shadows baked onto the background, zero inner borders/frames.**

## 2. Production & Export Specifications
- **31 regular sprites** (23 collectible creatures incl. Table 4 `cinder_ferret` & `magma_beetle` + 8 boss summons incl. Table 4 `summon_ember_golem` and Table 5 `summon_belfry_anchor`, `summon_belfry_guard`, `summon_clockwork_doll`, `summon_shadow_shard`):
  - Batch sheets (`>= 1536×1536` 3×3) or standalone (`>= 1024×1024`) on flat `#FF00FF` chroma background.
  - Slice, trim, center, and export via `scripts/slice-sprites.py` (`--only-table4` / `--only-table5`) to **`256×256` RGBA WebP (`quality=80`, target `10–18 KB` each)**.
- **5 floor Boss adult forms** (Giant Mushroom King, Gem Shell Turtle, Sleepy Star-Moon Dragon, Magma Forge King, Clockwork Belfry Lord):
  - Generate each as a **standalone `>= 1024×1024` render** using the exact same style prompt.
  - Crop and export to **`320×320` RGBA WebP (`quality=82`)** so boss details remain crisp.
- **3 chest mimic sprites** (`public/assets/creatures/chest_*.webp`) + **5 inanimate sealed chest props** (`public/assets/props/sealed_chest_t1..t5.webp`, `256×256`, `quality=80`, strictly no eyes/teeth).
- **Vector-only UI/table elements (never bitmaps)**: 18 relic icons, 5 map node icons, 4 elemental badges, bumpers/flippers/plunger.
- **Total sprite budgets**: All 39 creature WebP files combined `< 580 KB`; all 5 sealed-chest prop WebP files `< 25 KB` each and `< 105 KB` combined.

## 3. Token-Safe Workspace & QA Hygiene
- **Keep raw assets outside the repo**: Store uncropped grids and intermediate PNGs in `/tmp/pinball-art/` and delete them before committing.
- **No per-file image reads**: Never read `.webp` files one by one. Use Python Pillow to stitch a labeled **contact sheet** on a dark checkerboard background in `/tmp/pinball-art/contact-sheet.png` (and `props-contact-sheet.png`) and inspect it once (prefer delegating to a read-only subagent returning text-only defect notes).
- **Manifest & `?v=hash` sync**: After updating any file in `public/assets/`, run `npm run verify` to regenerate `dist/version.json` `assetHashes` and confirm zero broken sprites with `?v=<8-char-hash>` URLs.
