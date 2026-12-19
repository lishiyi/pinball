---
name: iphone-pinball-qa
description: Run multi-viewport iPhone Standalone PWA visual QA (iPhone SE 375x667, iPhone 15 390x844, landscape pause overlay), debug-probe checks, and quiet build verification before committing UI, layout, or Canvas changes in lishiyi/pinball. Do not trigger for pure documentation edits or non-UI refactors.
---

# iPhone Standalone Pinball QA Gate

Execute these checks in order before committing UI, layout, or Canvas changes:

## 1. Quiet Full Verification & Bundle Check
- Run `npm run verify` (`tsc --noEmit` + `biome check src scripts` + `vitest run --reporter=dot` + quiet `vite build` + `generate-version.mjs`).
- Confirm exit code 0 and check `dist/version.json` exists with `buildId`, `entry`, `chunks`, and `assetHashes`.
- Keep the initial app entry chunk (excluding `vendor-react`) under `45 KB` gzip and each `React.lazy` modal under `15 KB` gzip.

## 2. Reuse Pre-Started Dev Server
- Check whether `http://127.0.0.1:5173/pinball/` is already serving (pre-started by `.agents/environment.json`).
- Only start `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` if port `5173` is not listening.

## 3. Multi-Viewport Browser Verification
Verify touched flows across all three required viewports (delegate bulk screenshot reviews to a read-only subagent returning text-only findings):
1. **iPhone SE (`375×667`, portrait)**:
   - Zero horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`).
   - Aspect-fit playfield Canvas and top/bottom HUD bars fit completely with zero clipping.
2. **iPhone 15 (`390×844`, portrait + standalone check)**:
   - Top/bottom safe-area spacing and `UpdateBanner` (outside combat) render cleanly without overlap.
   - `touch-action: none` is applied only on the Canvas/playfield layer; scrollable maps/modals allow `pan-y`.
3. **Landscape (`667×375`, `max-height: 520px`)**:
   - Landscape orientation overlay appears and gameplay pauses cleanly.
4. **Structured Debug Probe & Zero Errors**:
   - Open `?debug=1` (M1+) and read `window.__PINBALL_DEBUG__` (or HUD debug panel) to verify table height switching (`540/600/620`), physics state, and auto-flipper bot flow deterministically.
   - Confirm zero console errors, zero uncaught page errors, and zero failed asset requests (verify `?v=<hash>` query strings on M3+ sprites).

## 4. Cleanliness Gate
- Run `git status --short` and confirm no temporary screenshots, `.env*`, or `test-results/` files are untracked or staged.
