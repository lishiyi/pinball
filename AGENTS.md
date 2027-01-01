# AGENTS.md — Poko Pinball Dungeon (`lishiyi/pinball`)

## 1. Token & Scope Guardrails (Mandatory)
- **Skip paths (enforced by `.agents/hooks.json`)**: Never scan/read `package-lock.json`, `dist/`, `coverage/`, `node_modules/`, or `public/assets/`.
- **Large files (> 30 KB — never whole-file read; grep/outline + ±60 line ranges)**:
  - `src/engine/physics.ts` (55 KB), `src/engine/renderer/hudEffectsRenderer.ts` (60 KB), `src/components/PinballCanvas.tsx` (52 KB), `src/engine/renderer/tableBackdropCache.ts` (51 KB), `src/engine/mechanics/builtInMechanics.ts` (48 KB), `src/App.tsx` (47 KB), `src/data/creatures.ts` (46 KB), `src/engine/renderer/dungeonGimmickRenderer.ts` (44 KB), `src/platform/audio.ts` (42 KB), `src/__tests__/tableBuilder.test.ts` (40 KB), `src/engine/tablePresets.ts` (37 KB), `src/engine/simulation/belfryBoss.ts` (37 KB), `src/__tests__/tableSimulation.table5.test.ts` (36 KB), `src/game/progression.ts` (34 KB), `src/engine/renderer/entities/mechanicEffectsRenderer.ts` (34 KB), `src/__tests__/progression.test.ts` (33 KB), `src/__tests__/tableBackdropCache.test.ts` (33 KB), `src/__tests__/audio.test.ts` (32 KB), `src/components/lazy/SettingsModal.tsx` (32 KB), `src/engine/simulation/stepRoomFrame.ts` (32 KB), `src/engine/renderer/tableGuidesRenderer.ts` (32 KB), `src/platform/bgmTracks.ts` (31 KB), `src/engine/renderer/canvasRenderer.ts` (30 KB), `src/engine/renderer/entities/lanesAndTargetsRenderer.ts` (30 KB), `src/engine/simulation/waveLifecycle.ts` (30 KB), `src/engine/renderer/belfryRenderer.ts` (30 KB).
- **Surgical edits & concise replies**: Touch only files in scope; summarize changes in `<= 8` bullets without pasting raw logs.
- **Sandbox & QA hygiene**: Reuse pre-started `http://127.0.0.1:5173/pinball/` (`.agents/environment.json`); skip `npm ci` unless `package.json` changed; delegate multi-viewport screenshot or sprite contact-sheet reviews to a read-only subagent returning text-only notes.

## 2. Architecture Map & On-Demand Skills
- `docs/M2.5-spec.md` — Twin-deck numeric targets and balance spec.
- `index.html`, `src/main.tsx`, `src/App.tsx`, `src/index.css` — iOS 16.4+ Standalone PWA shell, safe-area layout, `React.lazy` routes/modals (`<= 15 KB` gzip each).
- `src/engine/` — Pure 480Hz deterministic physics (`MAX_BALL_SPEED = 1300`), modular simulation (`simulation/*`, barrel `tableSimulation.ts`), pluggable mechanics (`mechanics/*`), and offscreen-cached Canvas renderer (`renderer/entities/*`, barrel `entityRenderer.ts`).
- `src/platform/` & `src/game/` — Web Audio / lazy 5-table synth BGM (`audio.ts`, `bgmManifest.ts`, `bgmSynth.ts`, `bgmTracks.ts`), split PRNG, `PKP1.` save codec/migrations, SW delta manager, `?debug=1` probe (`window.__PINBALL_DEBUG__`).
- `src/data/` & `src/locales/zh-CN.ts` — Tunable data tables & Simplified Chinese UI copy.
- `public/sw.js`, `scripts/generate-version.mjs`, `e2e/` — 3-tier delta SW (`pokopinball-` prefix), SHA-256 `version.json` + 50 KB entry cap, headless Playwright mobile/PWA E2E (`:4173`).
- **Project skills (load on demand)**:
  - `.agents/skills/iphone-pinball-qa/SKILL.md` — Multi-viewport iPhone/standalone visual & debug-probe QA.
  - `.agents/skills/pinball-art-direction/SKILL.md` — 39-creature + 5-chest storybook sticker WebP pipeline (`< 580 KB` + `< 105 KB`).
  - `.agents/skills/pinball-table-and-balance/SKILL.md` — Table/mechanic edits, combat invariants, `npm run sim:balance`.
  - `.agents/skills/pinball-release-and-ci/SKILL.md` — Rebase, verify, push, CI watch, live Pages confirmation.

## 3. Core Invariants (Checked by `npm run check:invariants` & `.agents/hooks.json`)
- **Pure engine**: Zero `window`/`document`/`localStorage`/`Math.random()` in `src/engine/`; use seeded PRNG.
- **60fps iOS Canvas & bundle caps**: Zero `shadowBlur`, `ctx.filter`, or `setLineDash` in `src/engine/renderer/`; DPR `<= 2`; 10Hz HUD sync; main entry `<= 50 KB` gzip (excl. `vendor-react`).
- **Combat & PWA**: 5-HP atomic (`roundToHalfHeart`); manual-only Leader Ultimate; strict same-deck targeting; `touch-action: none` on Canvas only (`pan-y` on maps/modals); `data-testid="landscape-guard"` (`max-height: 520px`); `resolveMediaUrl(?v=hash)` + `version.json` `no-store`.
- **Tests & language**: Import constants from `src/data/*` (never hardcode tunable numbers in tests); code/identifiers/comments/commits in English, user copy in `src/locales/zh-CN.ts`.

## 4. Verification & Delivery Ladder
1. **Sync**: `git pull --rebase origin main` before edits and before pushing.
2. **Verify**: Use `npm run verify:fast` (parallel `tsc` + `biome` + `check:invariants` + `vitest`) during inner loops, and `npm run verify` (+ `vite build` + `generate-version.mjs`) before committing.
3. **UI / Canvas / E2E**: Run `npx playwright test` and follow `iphone-pinball-qa` skill.
4. **Ship**: Commit/push to `origin/main` by default unless told otherwise; watch CI (`gh run watch`) and verify live `version.json` `buildId` prefix (see `pinball-release-and-ci` skill).

## 5. Self-Maintenance
- Keep `AGENTS.md <= 100` lines (`npm run check:invariants` enforces line/byte limits and `> 30 KB` file sync).
