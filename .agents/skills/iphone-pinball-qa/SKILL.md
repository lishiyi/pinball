---
name: iphone-pinball-qa
description: Run multi-viewport iPhone Standalone PWA visual QA (iPhone SE 375x667, iPhone 15 390x844, landscape pause overlay), debug-probe checks, and quiet build verification before committing UI, layout, or Canvas changes in lishiyi/pinball. Do not trigger for pure documentation edits or non-UI refactors.
---

# iPhone Standalone Pinball QA Gate

Execute these checks in order before committing UI, layout, or Canvas changes:

## 1. Parallel Full Verification & Bundle Check
- Run `npm run verify` (concurrent `tsc --noEmit` + `biome check src scripts e2e playwright.config.ts` + `check-invariants` + `vitest run --reporter=dot`, followed by quiet `vite build` + `generate-version.mjs`).
- Confirm exit code 0 and check `dist/version.json` exists with `buildId`, `entry`, `chunks`, and `assetHashes`.
- Keep the initial app entry chunk (excluding `vendor-react`) `<= 50 KB` gzip and each `React.lazy` modal `<= 15 KB` gzip (enforced automatically by `scripts/generate-version.mjs`).

## 2. Port Hygiene: Dev Visual QA vs Production E2E
- **Interactive / visual QA (`:5173`)**: Reuse `http://127.0.0.1:5173/pinball/` pre-started by `.agents/environment.json`. Only start `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` if port `5173` is not listening.
- **Automated Playwright E2E (`:4173`)**: Run `npx playwright test` (after `npm run verify` builds `dist/`); `playwright.config.ts` serves `dist/` via `vite preview` on port `4173` automatically.

## 3. Multi-Viewport Browser Verification
Verify touched flows across all three required viewports (delegate bulk screenshot reviews to a read-only subagent returning text-only findings):
1. **iPhone SE (`375×667`, portrait)**:
   - Zero horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`).
   - Aspect-fit playfield Canvas and top/bottom HUD bars fit completely with zero clipping.
2. **iPhone 15 (`390×844`, portrait + standalone check)**:
   - Top/bottom safe-area spacing and `UpdateBanner` (outside combat) render cleanly without overlap.
   - `touch-action: none` is applied only on the Canvas/playfield layer; scrollable maps/modals allow `pan-y`.
3. **Landscape (`667×375`, `max-height: 520px`)**:
   - Landscape orientation overlay (`data-testid="landscape-guard"`) appears and gameplay pauses cleanly.
4. **Structured Debug Probe & Zero Errors**:
   - Open `?debug=1` and read `window.__PINBALL_DEBUG__.getSnapshot()` to verify twin-deck camera switching (`TWIN_DECK_SPLIT_Y = 640`), 4-table presets (`Tables 1–4`), physics/ramp state, and auto-flipper bot flow deterministically.
   - Confirm zero console errors, zero uncaught page errors, and zero failed asset requests (verify `?v=<8-char-hash>` query strings on sprite assets).

## 4. Cleanliness Gate
- Run `git status --short` and confirm no temporary screenshots, `.env*`, `playwright-report/`, or `test-results/` files are untracked or staged.
