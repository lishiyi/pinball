# Playfield Under-Art Assets (`public/tables/table1.webp` ~ `table4.webp`)

Route B hand-painted storybook playfield under-art boards rendered beneath Canvas mechanical hardware, glowing inserts, shot-guide ribbons, creatures, and chrome pinballs.

## Dimensions & Aspect Ratio
- **Logical twin-deck playfield**: `360 × 1280` (`TABLE_WIDTH = 360`, `TWIN_DECK_WORLD_HEIGHT = 1280`, `DECK_SPLIT_Y = 640`).
- **Exported WebP resolution**: `720 × 2560` (`2.0×` logical Retina scale, exact `9:32` ratio; upper half `720 × 1280` + lower half `720 × 1280`, each `9:16`).
- **Per-file budget**: `120–260 KB` (`WebP quality 76–86, method 6`; current build `124–177 KB`).

## Exact Landmark Alignment Anchors (Logical `360 × 1280`)
- Outer walls: left `x = 14`, launch-lane divider `x = 318`, right `x = 348` (rightmost ~9% strip = quiet launch lane margin).
- Playfield center: `playfieldCenterX = 166` (`46.1%` width).
- **Upper deck (`y = 0..640`)**:
  - Top 3 rollover lanes: `(130, 68)`, `(166, 68)`, `(202, 68)`
  - Capture Ring / Boss Sanctuary Crest: `(166, 210)`, `r = 22`
  - Upper flippers: left `(91, 578)`, right `(241, 578)`
  - Deck divider bridge threshold: `y = 640` (seamless seam blend zone `±32u`)
- **Lower deck (`y = 640..1280`)**:
  - Left Elevated Wireform Ramp mouth: `(112, 828)`
  - Right Lock Vault 3-drop-target bank center: `(240, 792)`
  - Central Charge / Progress Ring: `(166, 945)`, `r = 24` (outer track `r = 33.2`)
  - Camp Hole & Landmark: `(268, 956)` (`r = 16`) & `(293, 938)`
  - 5-Slot Master Matrix: `x = 120..212`, `y = 1062..1073` (keep calm dark pocket directly under central ring)
  - Lower flippers: left `(92, 1218)`, right `(240, 1218)`

## Art & Caching Rules
- Strictly 90° flat orthographic top-down printed board art: **zero** flippers, metal rails, walls, slingshots, bumpers, balls, glass glare, perspective tilt, or text.
- Table 4 (Magma Forge) must avoid bright red/crimson patches so enemy red charge bars and curse tiles stay distinct.
- Cached lazily at runtime via SW Tier 3 (`pokopinball-media-v1`, Cache-First with `?v=<sha256>` hash); **never** added to SW install blocking precache.
- Rebuild from `/tmp/pinball-art/raw_t{1..4}_{upper|lower}.*` via `python3 scripts/build-table-art.py`.
