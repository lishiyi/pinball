---
name: pinball-table-and-balance
description: End-to-end checklist for adding or tuning pinball tables, dungeon mechanics, enemies, squad passives, relics, and balance curves in lishiyi/pinball. Load whenever modifying src/engine/simulation/*, src/engine/tablePresets.ts, src/engine/mechanics/*, src/data/*, or running scripts/simulate-balance.ts.
---

# Table Mechanics & Balance Runbook (`lishiyi/pinball`)

## 1. Mandatory Engine & Combat Invariants
- **Pure deterministic engine**: Zero `window`, `document`, `localStorage`, or `Math.random()` inside `src/engine/`. Always use seeded PRNG streams (`deriveSeed` / `sim.combatRng`).
- **5-HP atomic HP math**: All HP damage and heals must pass through `roundToHalfHeart` (multiples of 5 HP).
- **Strict same-deck targeting**: Upper-deck and lower-deck effects (`TWIN_DECK_SPLIT_Y = 640`) must never deal cross-deck damage. Empty-deck hits grant fallback energy/boosts instead.
- **Manual-only Leader Ultimate**: Energy concentrates into slot 0 (`180–220` cost, `14s` hard CD, `3s` charge lock, Boss `55%` stagger cap); slots 1–2 contribute passives only; never auto-cast ultimates.
- **60fps Canvas rendering**: Zero per-frame `shadowBlur`, `ctx.filter`, or `setLineDash` in `src/engine/renderer/` — use `offscreenCache.ts` and `tableBackdropCache.ts`.

## 2. File Ownership Map (Read Targeted Ranges Only)
- **Table geometry & presets**: `src/engine/tablePresets.ts`, `src/engine/tableBuilder.ts`
- **Pluggable mechanics**: `src/engine/mechanics/builtInMechanics.ts`, `src/engine/mechanics/types.ts`
- **Simulation modules** (re-exported via `src/engine/tableSimulation.ts`):
  - `src/engine/simulation/types.ts` — interfaces, constants, scaling helpers
  - `src/engine/simulation/createRoomSimulation.ts` — room/stage initialization
  - `src/engine/simulation/coreHelpers.ts` — squad stats, passives, combo, energy, rank, multiball
  - `src/engine/simulation/dungeonObjects.ts` — curse tiles, sealed chests, upper bank, prism resonance
  - `src/engine/simulation/echoAndShots.ts` — echo bumpers, pickup motes, cross shots
  - `src/engine/simulation/combatSkills.ts` — damage pipeline integration, stagger, boss summons, skills
  - `src/engine/simulation/waveLifecycle.ts` — continuous 3-wave progression, ramp completion, room controls
  - `src/engine/simulation/tableColliderHandlers.ts` & `gimmickColliderHandlers.ts` — 480Hz collision dispatch
  - `src/engine/simulation/stepRoomFrame.ts` & `hudSnapshot.ts` — main frame step & 10Hz HUD snapshot
- **Renderers**: `src/engine/renderer/entities/*` (barrel: `entityRenderer.ts`), `dungeonGimmickRenderer.ts`, `tableBackdropCache.ts`, `hudEffectsRenderer.ts`
- **Tunable data & copy**: `src/data/biomes.ts`, `creatures.ts`, `encounters.ts`, `relics.ts`, `campUpgrades.ts`, `src/locales/zh-CN.ts`

## 3. Structural Tests vs Headless Balance Simulation
- **Never hardcode tunable constants in unit tests**: import from `src/data/*` or `src/engine/*`.
- Run `npm run verify:fast` during rapid iteration (parallel typecheck + lint + invariants + vitest).
- For numeric tuning (HP curves, clear times, DPS share, drain rates across Tables 1–4), run:
  ```bash
  npm run sim:balance
  ```
- Compare outputs against `docs/M2.5-spec.md` targets; keep balance tuning decoupled from CI unit test pass/fail gates.
