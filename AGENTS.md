# AGENTS.md — Poko Pinball Dungeon (`lishiyi/pinball`)

## 1. Token & Scope Guardrails (Mandatory)
- **Never scan or read**: `package-lock.json`, `dist/`, `coverage/`, `public/assets/`.
- **Large-file rule (> 30 KB)**: Never whole-file read; use `rg`/`grep` + targeted line ranges (±60 lines):
  - `src/engine/tableSimulation.ts` (~176 KB), `src/__tests__/tableSimulation.test.ts` (~113 KB), `src/engine/renderer/entityRenderer.ts` (~89 KB), `src/components/PinballCanvas.tsx` (~51 KB), `src/engine/renderer/hudEffectsRenderer.ts` (~51 KB), `src/engine/mechanics/builtInMechanics.ts` (~48 KB), `src/engine/physics.ts` (~48 KB), `src/App.tsx` (~47 KB), `src/data/creatures.ts` (~46 KB), `src/engine/renderer/tableBackdropCache.ts` (~45 KB), `src/engine/renderer/dungeonGimmickRenderer.ts` (~41 KB), `src/platform/audio.ts` (~41 KB), `src/__tests__/tableBuilder.test.ts` (~38 KB), `src/engine/tablePresets.ts` (~37 KB), `src/game/progression.ts` (~34 KB), `src/__tests__/progression.test.ts` (~33 KB), and `src/platform/bgmTracks.ts` (~31 KB) — grep function/section names before targeted line reads.
  - Keep `src/engine/rankSystem.ts` and `PLAN.md` modular; add any file crossing 30 KB here.
- **Surgical edits & concise output**: Touch only files in task scope; never reformat untouched files; summarize changes in <= 8 bullets without pasting long raw logs.
- **Sandbox reuse**: Reuse the pre-started `http://127.0.0.1:5173/pinball/` dev server from `.agents/environment.json`; skip `npm ci` unless `package.json` changed.
- **Media & QA hygiene**: Never inspect dozens of `.webp` sprites individually; delegate multi-viewport screenshots or Pillow contact-sheet reviews to a read-only subagent returning text-only findings.

## 2. Architecture Map & On-Demand Skills
- `PLAN.md` & `docs/M2.5-spec.md` — Master roadmap/invariants (`PLAN.md`, M0–M4 + Table 4 shipped) and twin-deck numeric baseline, fallback plans, and verification gates (`docs/M2.5-spec.md`).
- `index.html`, `src/main.tsx`, `src/App.tsx`, `src/index.css` — iOS 16.4+ Standalone PWA shell, state machine, safe-area layout, lazy modal/view/battle routes.
- `src/engine/` — Pure 480Hz deterministic physics (`MAX_BALL_SPEED = 1300`), combat pipeline/events, pluggable mechanics, offscreen-cached Canvas 2D renderer (no browser globals).
- `src/platform/` — Browser/iOS platform adapters (`audio.ts`, `bgmManifest.ts` + lazy `bgmSynth.ts`/`bgmTracks.ts` 4-voice lookahead Web Audio synthesizer, adaptive 4-table BGMs & lifecycle unlock).
- `src/game/` — Split PRNG, expedition planner (`expeditionPlan.ts`), async `storageAdapter.ts`, `saveMigrations.ts`, `saveCodec.ts` (`PKP1.`), `swDelta.ts`, `updateManager.ts`, `debugProbe.ts` (`window.__PINBALL_DEBUG__`).
- `src/data/` & `src/locales/zh-CN.ts` — Tunable balance tables (`creatures.ts`, `relics.ts`, `biomes.ts`, battle-only `encounters.ts`, `campUpgrades.ts`) and Simplified Chinese UI copy.
- `src/components/`, `src/components/lazy/`, `src/hooks/` — Lazy battle chunk (`BattleStageView.tsx` + `PinballCanvas.tsx`), lazy views (`HomeView`, `HeartBar`, `CreatureBadge`, etc.), `LandscapeGuard.tsx`, `UpdateBanner.tsx`, viewport hooks, and `React.lazy` modals (`< 15 KB` gzip each).
- `public/sw.js`, `public/manifest.webmanifest`, `scripts/generate-version.mjs` — Isolated 3-tier delta SW & SHA-256 `version.json` builder.
- `e2e/` & `playwright.config.ts` — Headless Chromium mobile viewport, debug-probe, and PWA contract E2E specs (auto-uses local system Chrome).
- **Project skills (load only when needed)**:
  - `.agents/skills/iphone-pinball-qa/SKILL.md` — Multi-viewport iPhone/standalone visual & debug-probe QA.
  - `.agents/skills/pinball-art-direction/SKILL.md` — M3 30-sprite storybook sticker WebP pipeline.

## 3. Critical Invariants & Test Hygiene (Mandatory)
- **Pure deterministic engine**: `src/engine/` must never access `window`, `localStorage`, or unseeded `Math.random()`. Use `deriveSeed` streams or mock RNG/clocks in tests.
- **60fps iOS Canvas & bundle rules**: Never use per-frame `shadowBlur`, `ctx.filter`, or static `setLineDash` (use offscreen glow cache); cap DPR at `2`; keep physics/render in `useRef` and throttle HUD sync to 10Hz; keep main entry chunk `< 45 KB` gzip hard cap (recommended `≤ 42–43.5 KB` headroom, excl. `vendor-react`).
- **Combat & HP invariants**: Keep all HP changes 5-HP atomic (`roundToHalfHeart`); preserve manual-only Leader Ultimate (`180–220` energy, `14s` hard CD, `3s` charge lock, Boss `55%` stagger cap), 2 support passives, and strict same-deck targeting (no cross-deck attacks).
- **iPhone PWA & touch**: Apply `touch-action: none` ONLY on the pinball Canvas/playfield layer (`pan-y` on maps/modals); aspect-fit scaling must not clip on iPhone SE (`375×667`); preserve landscape pause overlay (`max-height: 520px`, `data-testid="landscape-guard"`).
- **Dual-path incremental SW**: Preserve `pokopinball-` cache prefix, `self.registration.scope`, `version.json` `no-store`, `resolveMediaUrl(?v=hash)`, and deferred post-boot `PRUNE_CACHE`.
- **Debug probe contract**: Keep `window.__PINBALL_DEBUG__.getSnapshot()` read-only and gate `actions` behind `?debug=1`; populate `physics` from M1 onward so E2E/QA assert structured state instead of pixel guessing.
- **Structural guardrails vs balance tuning**: Never hardcode tunable numbers in tests (import from `src/data/*`). Keep `npm run test` focused on structural/physics invariants (30/60/120fps parity, anti-tunneling, map rules, anti-NaN); run headless balance simulations (`sim:balance`) separately without failing CI on tuning targets.
- **Language**: Write code, identifiers, comments, and commit messages in English; keep user-facing Simplified Chinese copy in `src/locales/zh-CN.ts`.

## 4. Verification & Auto-Delivery Ladder
1. **Sync**: Run `git pull --rebase origin main` before starting edits and again before pushing.
2. **Local gate**: Run `npm run verify` (`tsc --noEmit` + Biome lint + `vitest run --reporter=dot` + quiet `vite build` + `generate-version.mjs`). Always run the full unit suite before committing.
3. **UI / Canvas / E2E changes**: Run `npx playwright test` (or `npm run test:e2e`) and follow `.agents/skills/iphone-pinball-qa/SKILL.md`; keep `e2e/` selectors synced with UI changes.
4. **Auto-commit, push & CI watch**: Commit and push verified changes to `origin/main` by default unless asked not to; monitor CI (`gh run list -L 3` / `gh run watch <run-id> --exit-status`). On failure, inspect `--log-failed`, fix, re-verify, and re-push.
5. **Live Pages confirmation**: Verify `https://lishiyi.github.io/pinball/version.json?t=$(date +%s)` returns HTTP 200 and `buildId` starts with the pushed 7-char commit SHA.

## 5. Self-Maintenance
- Update `AGENTS.md` only when adding/splitting files > 30 KB, changing core directories, or changing verification commands; keep strictly <= 100 lines.
