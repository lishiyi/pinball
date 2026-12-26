---
name: pinball-release-and-ci
description: Standard git sync, local verification, commit/push, GitHub Actions CI monitoring, and live GitHub Pages version.json confirmation workflow for lishiyi/pinball. Load before committing, pushing, or debugging CI/deploy failures.
---

# Release, CI Watch & Live Pages Verification (`lishiyi/pinball`)

## 1. Pre-Edit & Pre-Push Git Sync
- Always run `git pull --rebase origin main` before starting edits and again right before pushing.
- Keep commit messages in concise English (`feat(...)`, `fix(...)`, `refactor(...)`, `chore(...)`).

## 2. Local Verification Gate
1. Run full local gate:
   ```bash
   npm run verify
   ```
   (Runs `tsc --noEmit`, `biome check`, `check-invariants`, and `vitest run --reporter=dot` in parallel, then `vite build --logLevel warn` and `generate-version.mjs` with the 50 KB entry / 15 KB modal gzip caps.)
2. If UI, layout, Canvas, PWA, or `e2e/` changed, also run:
   ```bash
   npx playwright test
   ```
3. Confirm `git status --short` has no untracked `test-results/`, `playwright-report/`, or stray screenshots.

## 3. Commit, Push & CI Watch
```bash
git add -A
git commit -m "<type>(<scope>): <concise English summary>"
git push origin main
gh run list -L 3
gh run watch <run-id> --exit-status
```
- On CI failure: inspect `gh run view <run-id> --log-failed`, fix root cause, re-run `npm run verify` (and Playwright if relevant), commit, push, and re-watch until green.

## 4. Live GitHub Pages Confirmation
After the `deploy` job succeeds, confirm live `version.json` serves the pushed 7-char SHA:
```bash
SHA=$(git rev-parse --short=7 HEAD)
curl -fsS -w "\nHTTP %{http_code}\n" "https://lishiyi.github.io/pinball/version.json?t=$(date +%s)"
```
Verify HTTP `200` and `"buildId"` starts with `$SHA`.
