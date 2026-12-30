import { expect, test } from '@playwright/test';
import { getExpeditionTable } from '../src/data/biomes';
import { getCampUpgradeCost } from '../src/data/campUpgrades';

const VIEWPORTS = [
  { name: 'iPhone SE', width: 375, height: 667 },
  { name: 'iPhone 15', width: 390, height: 844 },
] as const;

test.describe('M4 Visual Polish, 3 Dungeon BGMs, Lazy SettingsModal & PKP1. Save Migration', () => {
  for (const vp of VIEWPORTS) {
    test(`exports/validates/imports PKP1. save code across fresh reset and switches 3 BGM tracks on ${vp.name}`, async ({
      page,
    }) => {
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      const failedResponses: string[] = [];

      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('response', (res) => {
        if (res.status() >= 400) failedResponses.push(`${res.status()} ${res.url()}`);
      });

      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('./?debug=1');

      // 1. Verify M4 milestone in debug probe
      await expect(page.getByTestId('starter-picker-view')).toBeVisible();
      const milestone = await page.evaluate(
        () => window.__PINBALL_DEBUG__?.getSnapshot().milestone,
      );
      expect(milestone).toBe('M4');

      // Pick starter, seed coins, and upgrade Camp Tent Lv.1 (leaving 10 coins) to create distinct state
      await page.getByTestId('starter-card-ember_fox').click();
      await page.getByTestId('starter-confirm-btn').click();
      await expect(page.getByTestId('home-view')).toBeVisible();

      const tentLv1Cost = getCampUpgradeCost('tent', 0) ?? 360;
      await page.evaluate((targetCoins) => {
        const raw = window.localStorage.getItem('pokopinball:save_v1');
        if (!raw) return;
        const parsed = JSON.parse(raw);
        parsed.meta.starCoins = targetCoins;
        window.localStorage.setItem('pokopinball:save_v1', JSON.stringify(parsed));
      }, tentLv1Cost + 10);
      await page.reload();
      await expect(page.getByTestId('home-view')).toBeVisible();

      await page.getByTestId('home-open-camp-btn').click();
      await expect(page.getByTestId('camp-modal')).toBeVisible();
      await page.getByTestId('camp-upgrade-tent').click();
      await expect(page.getByTestId('camp-star-coins')).toContainText('10');
      await page.getByTestId('camp-close-btn').click();

      // 2. Open React.lazy SettingsModal from Home and verify zero horizontal overflow
      await page.getByTestId('home-open-settings-btn').click();
      await expect(page.getByTestId('settings-modal')).toBeVisible();
      const overflowCheck = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflowCheck.scrollWidth).toBeLessThanOrEqual(overflowCheck.innerWidth);

      // 3. Preview all 3 procedural dungeon BGM tracks and verify theme updates cleanly
      await page.getByTestId('settings-bgm-table2').click();
      await expect
        .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().audio.bgmTheme))
        .toBe('table2');
      await page.getByTestId('settings-bgm-table3').click();
      await expect
        .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().audio.bgmTheme))
        .toBe('table3');
      // Toggle off BGM preview
      await page.getByTestId('settings-bgm-table3').click();

      // 4. Export PKP1. save code (deflate-raw + CRC32 + base64url)
      await page.getByTestId('settings-export-btn').click();
      const exportOutput = page.getByTestId('settings-export-output');
      await expect(exportOutput).toBeVisible();
      const exportedCode = await exportOutput.inputValue();
      expect(exportedCode.startsWith('PKP1.')).toBe(true);
      expect(exportedCode.length).toBeGreaterThan(20);

      // 5. Tampered save code must fail CRC32 check cleanly (flip CRC32 header char after PKP1., never trailing padding bits)
      const headerChar = exportedCode.charAt(5);
      const tampered = `${exportedCode.slice(0, 5)}${headerChar === 'A' ? 'B' : 'A'}${exportedCode.slice(6)}`;
      await page.getByTestId('settings-import-input').fill(tampered);
      await page.getByTestId('settings-validate-btn').click();
      await expect(page.getByTestId('settings-import-error')).toContainText('CRC32');

      // 6. Reset local save -> verifies Cancel-left / Confirm-right order, 400ms anti-double-tap guard, and pre-clear auto-backup
      await page.getByTestId('settings-reset-btn').click();
      const resetCancelBtn = page.getByTestId('settings-reset-cancel-btn');
      const resetConfirmBtn = page.getByTestId('settings-reset-confirm-btn');
      await expect(resetCancelBtn).toBeVisible();
      await expect(resetConfirmBtn).toBeDisabled();
      const [cancelBox, confirmBox] = await Promise.all([
        resetCancelBtn.boundingBox(),
        resetConfirmBtn.boundingBox(),
      ]);
      expect(cancelBox).not.toBeNull();
      expect(confirmBox).not.toBeNull();
      expect(cancelBox!.x).toBeLessThan(confirmBox!.x);
      await expect(resetConfirmBtn).toBeEnabled({ timeout: 2000 });
      await resetConfirmBtn.click();
      await expect(page.getByTestId('starter-picker-view')).toBeVisible();
      const hasAutoBackup = await page.evaluate(() =>
        Object.keys(window.localStorage).some((k) => k.startsWith('pokopinball:save_backup_')),
      );
      expect(hasAutoBackup).toBe(true);

      // 7. Open SettingsModal directly from header on Starter screen & import wrapped PKP1. code
      await page.getByTestId('header-settings-btn').click();
      await expect(page.getByTestId('settings-modal')).toBeVisible();
      const wrappedCode = `${exportedCode.slice(0, 18)}\n  ${exportedCode.slice(18)}`;
      await page.getByTestId('settings-import-input').fill(wrappedCode);
      await page.getByTestId('settings-validate-btn').click();
      await expect(page.getByTestId('settings-import-preview')).toContainText('10 星币');
      await page.getByTestId('settings-confirm-import-btn').click();

      // Restores directly to Home with upgraded Camp Tent Lv.1 & 10 coins intact!
      await expect(page.getByTestId('home-view')).toBeVisible();
      await expect(page.getByTestId('home-view')).toContainText('10 星币');
      await expect(page.getByTestId('home-view')).toContainText('总等级 1/25');

      // 8. Enter Table 1 battle and verify automatic Table 1 BGM theme & zero errors
      await page.getByTestId('home-new-run-btn').click();
      await expect(page.getByTestId('expedition-view')).toBeVisible();
      await page.getByTestId('enter-table-1-btn').click();
      await expect(page.getByTestId('battle-guide-modal')).toBeVisible();
      await page.getByTestId('battle-guide-close-btn').click();
      await expect(page.getByTestId('pinball-canvas')).toBeVisible();

      await expect
        .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().audio.bgmTheme))
        .toBe('table1');

      // Verify landscape guard pauses cleanly during battle
      await page.setViewportSize({ width: 667, height: 375 });
      await expect(page.getByTestId('landscape-guard')).toBeVisible();
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await expect(page.getByTestId('landscape-guard')).toBeHidden();

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
      expect(failedResponses).toEqual([]);
    });
  }

  test('backs up corrupt saves with recovery banner and enforces background pause, abandon confirm, extended bottom-bar flippers, and single opening hint on 375x667', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    const corruptPayload = '{"saveVersion":2,"meta":{corrupt_e2e';
    await page.addInitScript((raw: string) => {
      window.localStorage.setItem('pokopinball:save_v1', raw);
    }, corruptPayload);

    await page.clock.install();
    await page.goto('./?debug=1');

    // 1. Corrupt save banner appears on starter screen & raw string is preserved in backup key
    await expect(page.getByTestId('save-recovery-banner')).toBeVisible();
    const backedUp = await page.evaluate(() =>
      window.localStorage.getItem('pokopinball:pinball_save_corrupt_backup'),
    );
    expect(backedUp).toBe(corruptPayload);
    await page.getByTestId('dismiss-save-issue-btn').click();
    await expect(page.getByTestId('save-recovery-banner')).toBeHidden();

    // Remove init-script side effect by adopting starter and entering Table 1 Stage 1 battle
    await page.getByTestId('starter-confirm-btn').click();
    await expect(page.getByTestId('home-view')).toBeVisible();
    await page.getByTestId('home-new-run-btn').click();
    await page.getByTestId('enter-table-1-btn').click();
    await expect(page.getByTestId('battle-guide-modal')).toBeVisible();
    // First-visit guide must stay concise (2 quickstart cards: launch + flippers, no desktop shortcuts)
    await expect(page.getByTestId('battle-guide-modal')).not.toContainText('空格/E');
    await page.getByTestId('battle-guide-close-btn').click();
    await expect(page.getByTestId('pinball-canvas')).toBeVisible();

    // 2. Single merged opening launch hint pill (no overlapping battle-tip-toast, clear of lower-center mushroom bumper)
    const openingHint = page.getByTestId('opening-launch-hint');
    await expect(openingHint).toBeVisible();
    await expect(page.getByTestId('battle-tip-toast')).toHaveCount(0);
    const canvasBox = await page.getByTestId('pinball-canvas').boundingBox();
    const hintBox = await openingHint.boundingBox();
    expect(canvasBox).not.toBeNull();
    expect(hintBox).not.toBeNull();
    if (canvasBox && hintBox) {
      // Opening launch hint sits in the lower-center safe zone completely clear of top star lanes & bumpers
      expect(hintBox.y).toBeGreaterThan(canvasBox.y + canvasBox.height * 0.55);
      expect(hintBox.y + hintBox.height).toBeLessThan(canvasBox.y + canvasBox.height * 0.94);
    }

    // Launch ball and confirm opening hint fades away immediately
    await page.evaluate(() => {
      window.__PINBALL_DEBUG__?.actions?.launchBall?.();
    });
    await expect(openingHint).toBeHidden();
    await expect
      .poll(() =>
        page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics?.atPlungerRest ?? true),
      )
      .toBe(false);

    // 3. Slim bottom-bar touch drives left/right flippers without firing on centered leader ultimate button
    const bottomBarBox = await page.getByTestId('battle-bottom-bar').boundingBox();
    const leaderUltBox = await page.getByTestId('leader-ult-btn').boundingBox();
    expect(bottomBarBox).not.toBeNull();
    expect(leaderUltBox).not.toBeNull();
    // Old 3-slot manual skill buttons must not exist
    await expect(page.getByTestId('squad-skill-slot-1')).toHaveCount(0);
    await expect(page.getByTestId('squad-skill-slot-2')).toHaveCount(0);

    if (bottomBarBox && leaderUltBox) {
      // Bottom-left blank area beside centered leader ult button -> left flipper
      await page.mouse.move(
        bottomBarBox.x + Math.max(8, (leaderUltBox.x - bottomBarBox.x) * 0.5),
        bottomBarBox.y + bottomBarBox.height * 0.5,
      );
      await page.mouse.down();
      await expect
        .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().stage.leftPressed))
        .toBe(true);
      await page.mouse.up();
      await expect
        .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().stage.leftPressed))
        .toBe(false);

      // Bottom-right blank area between leader ult button and right utility column -> right flipper
      await page.mouse.move(
        leaderUltBox.x + leaderUltBox.width + 14,
        bottomBarBox.y + bottomBarBox.height * 0.5,
      );
      await page.mouse.down();
      await expect
        .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().stage.rightPressed))
        .toBe(true);
      await page.mouse.up();
      await expect
        .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().stage.rightPressed))
        .toBe(false);

      // Pressing centered Leader Ultimate button (even while disabled/charging) must NOT trigger flippers
      await page.mouse.move(
        leaderUltBox.x + leaderUltBox.width * 0.5,
        leaderUltBox.y + leaderUltBox.height * 0.5,
      );
      await page.mouse.down();
      await page.waitForTimeout(80);
      const pressedOnSkill = await page.evaluate(() => {
        const snap = window.__PINBALL_DEBUG__?.getSnapshot();
        return {
          left: snap?.stage.leftPressed ?? false,
          right: snap?.stage.rightPressed ?? false,
        };
      });
      await page.mouse.up();
      expect(pressedOnSkill).toEqual({ left: false, right: false });
    }

    // 4. Background visibility hidden -> visible keeps game manually paused until user resumes
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'hidden',
      });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(page.getByTestId('pause-modal')).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics?.paused))
      .toBe(true);

    // Return to foreground: must STAY paused (ball must NOT auto-resume!)
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'visible',
      });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(120);
    await expect(page.getByTestId('pause-modal')).toBeVisible();
    const pausedAfterReturn = await page.evaluate(
      () => window.__PINBALL_DEBUG__?.getSnapshot().physics?.paused,
    );
    expect(pausedAfterReturn).toBe(true);

    // 5. PauseModal two-step inline abandon confirmation (Cancel left, Confirm right, 400ms guard via deterministic clock) & auto-reset on cancel/close
    let lastPausedAt = 0;
    const pauseNow = async () => {
      const browserNow = await page.evaluate(() => Date.now());
      const targetTime = Math.max(browserNow, lastPausedAt) + 2000;
      lastPausedAt = targetTime;
      await page.clock.pauseAt(targetTime);
    };
    await pauseNow();
    await page.getByTestId('pause-abandon-btn').click();
    await expect(page.getByTestId('pause-abandon-confirm')).toBeVisible();
    await expect(page.getByTestId('pause-modal')).toBeVisible();
    const abandonCancelBtn = page.getByTestId('pause-cancel-abandon-btn');
    const abandonConfirmBtn = page.getByTestId('pause-confirm-abandon-btn');
    await expect(abandonConfirmBtn).toBeDisabled();
    const [abandonCancelBox, abandonConfirmBox] = await Promise.all([
      abandonCancelBtn.boundingBox(),
      abandonConfirmBtn.boundingBox(),
    ]);
    expect(abandonCancelBox).not.toBeNull();
    expect(abandonConfirmBox).not.toBeNull();
    expect(abandonCancelBox!.x).toBeLessThan(abandonConfirmBox!.x);

    // Cancel returns to single abandon button
    await abandonCancelBtn.click();
    await expect(page.getByTestId('pause-abandon-confirm')).toBeHidden();
    await expect(page.getByTestId('pause-abandon-btn')).toBeVisible();

    // Opening confirm, resuming, and re-pausing must auto-reset confirm state
    await page.getByTestId('pause-abandon-btn').click();
    await expect(page.getByTestId('pause-abandon-confirm')).toBeVisible();
    await page.clock.resume();
    await page.getByTestId('pause-resume-btn').click();
    await expect(page.getByTestId('pause-modal')).toBeHidden();
    await expect
      .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics?.paused))
      .toBe(false);

    await page.getByTestId('battle-pause-btn').click();
    await expect(page.getByTestId('pause-abandon-confirm')).toBeHidden();
    await pauseNow();
    await page.getByTestId('pause-abandon-btn').click();
    await expect(abandonConfirmBtn).toBeDisabled();
    await page.clock.fastForward(450);
    await expect(abandonConfirmBtn).toBeEnabled();
    await page.clock.resume();
    await abandonConfirmBtn.click();
    await expect(page.getByTestId('run-result-view')).toBeVisible();
  });

  test('renders 1 Leader Ultimate + 2 pointer-events-none Support Badges and supports HomeView leader swap', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    // Seed a clean 3-pet meta save so HomeView & battle display full 1 Leader + 2 Support layout
    const seededSave = {
      saveVersion: 2,
      updatedAt: Date.now(),
      meta: {
        starterPicked: true,
        starCoins: 50,
        unlockedCreatures: ['ember_fox', 'bubble_otter', 'leaf_hedgehog'],
        candies: {},
        squad: ['ember_fox', 'bubble_otter', 'leaf_hedgehog'],
        firstClearFloors: [],
        bestFloor: 0,
        totalRuns: 1,
        tutorialSeen: true,
        campLevels: { tent: 0, wax: 0, cookie: 0, pocket: 0, nest: 0 },
        creatureStars: {},
        settings: { controlMode: 'dual' },
      },
      activeRun: null,
    };
    await page.addInitScript((raw) => {
      if (!window.sessionStorage.getItem('m4_3pet_seeded')) {
        window.sessionStorage.setItem('m4_3pet_seeded', '1');
        window.localStorage.setItem('pokopinball:save_v1', raw);
      }
    }, JSON.stringify(seededSave));

    await page.goto('./?debug=1');
    await expect(page.getByTestId('home-view')).toBeVisible();

    // 1. Clicking support slot 1 swaps bubble_otter into Leader slot 0
    await expect(page.getByTestId('home-squad-slot-0')).toContainText('小火狐');
    await expect(page.getByTestId('home-squad-slot-1')).toContainText('泡泡獭');
    await page.getByTestId('home-squad-slot-1').click();
    await expect(page.getByTestId('home-squad-slot-0')).toContainText('泡泡獭');
    await expect(page.getByTestId('home-squad-slot-1')).toContainText('小火狐');

    // 2. Enter battle and verify plunger-drag pause guard + centered leader-ult-btn + left/right support badges
    await page.getByTestId('home-new-run-btn').click();
    await page.getByTestId('enter-table-1-btn').click();
    await expect(page.getByTestId('pinball-canvas')).toBeVisible();

    // While actively dragging right-side plunger at plunger rest, clicking bottom-right pause must be ignored
    const canvasBox = await page.getByTestId('pinball-canvas').boundingBox();
    expect(canvasBox).not.toBeNull();
    if (canvasBox) {
      await page.mouse.move(
        canvasBox.x + canvasBox.width * 0.85,
        canvasBox.y + canvasBox.height * 0.75,
      );
      await page.mouse.down();
      await page.waitForTimeout(80);
      await page
        .getByTestId('battle-pause-btn')
        .evaluate((el) => (el as HTMLButtonElement).click());
      await expect(page.getByTestId('pause-modal')).toBeHidden();
      await page.mouse.up();
    }

    await page.evaluate(() => {
      window.__PINBALL_DEBUG__?.actions?.launchBall?.();
    });
    await expect
      .poll(() =>
        page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics?.atPlungerRest ?? true),
      )
      .toBe(false);

    const leaderUlt = page.getByTestId('leader-ult-btn');
    const support1 = page.getByTestId('support-badge-1');
    const support2 = page.getByTestId('support-badge-2');
    const nudgeBtn = page.getByTestId('nudge-table-btn');
    const pauseBtn = page.getByTestId('battle-pause-btn');
    const bottomBar = page.getByTestId('battle-bottom-bar');
    await expect(leaderUlt).toBeVisible();
    await expect(support1).toBeVisible();
    await expect(support2).toBeVisible();
    await expect(nudgeBtn).toBeVisible();
    await expect(pauseBtn).toBeVisible();

    // Bottom bar removes the old hand-mode toggle button
    await expect(bottomBar.getByRole('button', { name: /切换为(单手|双手)模式/ })).toHaveCount(0);

    // Top HUD is pure-display with zero buttons during active battle
    await expect(page.locator('header button')).toHaveCount(0);
    await expect(page.getByTestId('battle-coin-combo-pill')).toBeVisible();

    // 375x667 geometry audit: 38-40px mirror-symmetric corner nudge & pause, tier sizing, zero overlap
    const [barBox, nudgeBox, pauseBox, ultBox, s1Box, s2Box] = await Promise.all([
      bottomBar.boundingBox(),
      nudgeBtn.boundingBox(),
      pauseBtn.boundingBox(),
      leaderUlt.boundingBox(),
      support1.boundingBox(),
      support2.boundingBox(),
    ]);
    expect(barBox).not.toBeNull();
    expect(nudgeBox).not.toBeNull();
    expect(pauseBox).not.toBeNull();
    expect(ultBox).not.toBeNull();
    expect(s1Box).not.toBeNull();
    expect(s2Box).not.toBeNull();

    if (barBox && nudgeBox && pauseBox && ultBox && s1Box && s2Box) {
      // Corner Nudge & Pause: 38-40px square, flush to outer left/right 8px corners, top/bottom mirror-aligned
      for (const corner of [nudgeBox, pauseBox]) {
        expect(corner.width).toBeGreaterThanOrEqual(38);
        expect(corner.width).toBeLessThanOrEqual(40);
        expect(corner.height).toBeGreaterThanOrEqual(38);
        expect(corner.height).toBeLessThanOrEqual(40);
      }
      expect(nudgeBox.x).toBeGreaterThanOrEqual(7);
      expect(nudgeBox.x).toBeLessThanOrEqual(9);
      expect(375 - (pauseBox.x + pauseBox.width)).toBeGreaterThanOrEqual(7);
      expect(375 - (pauseBox.x + pauseBox.width)).toBeLessThanOrEqual(9);
      expect(Math.abs(nudgeBox.y - pauseBox.y)).toBeLessThanOrEqual(1);
      expect(
        Math.abs(nudgeBox.y + nudgeBox.height - (pauseBox.y + pauseBox.height)),
      ).toBeLessThanOrEqual(1);
      // Both stay strictly inside bottom bar (never jutting into canvas)
      expect(nudgeBox.y).toBeGreaterThanOrEqual(barBox.y);
      expect(pauseBox.y).toBeGreaterThanOrEqual(barBox.y);

      // Tier-1 Leader Ult & Tier-2 Support Medallions sizing + strict left-to-right non-overlap
      expect(ultBox.width).toBeGreaterThanOrEqual(108);
      expect(ultBox.width).toBeLessThanOrEqual(120);
      expect(ultBox.height).toBeGreaterThanOrEqual(52);
      expect(ultBox.height).toBeLessThanOrEqual(56);
      for (const sup of [s1Box, s2Box]) {
        expect(sup.width).toBeGreaterThanOrEqual(52);
        expect(sup.width).toBeLessThanOrEqual(56);
        expect(sup.height).toBeGreaterThanOrEqual(44);
        expect(sup.height).toBeLessThanOrEqual(48);
      }
      expect(nudgeBox.x + nudgeBox.width).toBeLessThan(s1Box.x);
      expect(s1Box.x + s1Box.width).toBeLessThan(ultBox.x);
      expect(ultBox.x + ultBox.width).toBeLessThan(s2Box.x);
      expect(s2Box.x + s2Box.width).toBeLessThan(pauseBox.x);
    }

    // Support passive short labels must never be truncated on 375x667
    for (const badge of [support1, support2]) {
      const noTrunc = await badge.evaluate((el) => {
        const span = el.querySelector('span');
        return span ? span.scrollWidth <= span.clientWidth + 1 : true;
      });
      expect(noTrunc).toBe(true);
    }

    // Verify no horizontal overflow on iPhone SE 375x667 and all top HUD pills fit inside 375px
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(overflow).toBe(true);

    // Verify top objective pill stays untruncated even during Multiball on 375x667
    await page.evaluate(() => {
      window.__PINBALL_DEBUG__?.actions?.grantRankEnergyForDebug?.(400);
      window.__PINBALL_DEBUG__?.actions?.triggerMultiballForDebug?.();
    });
    await expect(page.getByTestId('battle-rank-pill')).toContainText('×2');
    const objNoTrunc = await page.getByTestId('battle-objective-pill').evaluate((el) => {
      return el.scrollWidth <= el.clientWidth + 1;
    });
    expect(objNoTrunc).toBe(true);

    for (const testId of [
      'battle-hp-badge',
      'battle-objective-pill',
      'battle-coin-combo-pill',
      'battle-rank-pill',
    ]) {
      const box = await page.getByTestId(testId).boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(375.5);
      }
    }

    // 3. Touching directly over support-badge-1 (pointer-events: none) drives LEFT flipper
    if (s1Box && s2Box) {
      await page.mouse.move(s1Box.x + s1Box.width * 0.5, s1Box.y + s1Box.height * 0.5);
      await page.mouse.down();
      await expect
        .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().stage.leftPressed))
        .toBe(true);
      await page.mouse.up();
      await expect
        .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().stage.leftPressed))
        .toBe(false);

      // 4. Touching directly over support-badge-2 (pointer-events: none) drives RIGHT flipper
      await page.mouse.move(s2Box.x + s2Box.width * 0.5, s2Box.y + s2Box.height * 0.5);
      await page.mouse.down();
      await expect
        .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().stage.rightPressed))
        .toBe(true);
      await page.mouse.up();
      await expect
        .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().stage.rightPressed))
        .toBe(false);
    }

    // 5. Clicking bottom-right Pause opens PauseModal cleanly WITHOUT firing the right flipper
    if (pauseBox) {
      await page.mouse.move(pauseBox.x + pauseBox.width * 0.5, pauseBox.y + pauseBox.height * 0.5);
      await page.mouse.down();
      const rightPressedOnPause = await page.evaluate(
        () => window.__PINBALL_DEBUG__?.getSnapshot().stage.rightPressed ?? false,
      );
      await page.mouse.up();
      expect(rightPressedOnPause).toBe(false);
      await expect(page.getByTestId('pause-modal')).toBeVisible();
    } else {
      await pauseBtn.click();
    }

    // 6. Control mode toggle lives cleanly in PauseModal with clear ON/OFF toggle states
    const modeToggle = page.getByTestId('pause-control-mode-toggle');
    await expect(modeToggle).toBeVisible();
    await expect(modeToggle).toHaveAttribute('aria-pressed', 'false');
    await modeToggle.click();
    await expect(modeToggle).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('pause-resume-btn').click();
  });

  test('persists mid-battle captures and wave checkpoints across reload and abandon', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('./?debug=1');
    await page.getByTestId('starter-confirm-btn').click();
    await expect(page.getByTestId('home-view')).toBeVisible();

    const startCoins = await page.evaluate(() => {
      const raw = window.localStorage.getItem('pokopinball:save_v1');
      return raw ? (JSON.parse(raw).meta.starCoins as number) : 0;
    });

    await page.getByTestId('home-new-run-btn').click();
    await page.getByTestId('enter-table-1-btn').click();
    await expect(page.getByTestId('battle-guide-modal')).toBeVisible();
    await page.getByTestId('battle-guide-close-btn').click();
    await expect(page.getByTestId('pinball-canvas')).toBeVisible();

    // Capture a creature mid-wave and verify immediate localStorage Pokedex persistence
    const capturedId = await page.evaluate(() =>
      window.__PINBALL_DEBUG__?.actions?.captureCreatureForDebug?.('slime_drop'),
    );
    expect(capturedId).toBe('slime_drop');

    await expect
      .poll(() =>
        page.evaluate(() => {
          const raw = window.localStorage.getItem('pokopinball:save_v1');
          const parsed = raw ? JSON.parse(raw) : null;
          return Boolean(parsed?.meta?.unlockedCreatures?.includes('slime_drop'));
        }),
      )
      .toBe(true);

    // Clear Wave 1 and verify wave checkpoint persists stage=2 and banks Wave 1 coins
    const clearedWave = await page.evaluate(() =>
      window.__PINBALL_DEBUG__?.actions?.clearCurrentWaveForDebug?.(),
    );
    expect(clearedWave).toBe(true);

    await expect
      .poll(() =>
        page.evaluate(() => {
          const raw = window.localStorage.getItem('pokopinball:save_v1');
          const parsed = raw ? JSON.parse(raw) : null;
          return {
            stage: parsed?.activeRun?.stage ?? 0,
            coins: parsed?.meta?.starCoins ?? 0,
          };
        }),
      )
      .toEqual({ stage: 2, coins: startCoins + getExpeditionTable(1).stageCoins[1] });

    // Simulate iOS background kill / full page reload: must resume at Wave 2 checkpoint
    await page.reload();
    await expect(page.getByTestId('home-view')).toBeVisible();
    await page.getByTestId('home-continue-btn').click();
    await expect(page.getByTestId('expedition-view')).toBeVisible();
    await expect(page.getByTestId('enter-table-1-btn')).toContainText('第 2/3 波');
    await page.getByTestId('enter-table-1-btn').click();
    await expect(page.getByTestId('pinball-canvas')).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics?.stage))
      .toBe(2);

    // Abandoning mid-table still preserves captured creature in Pokedex and banked wave coins
    const FIXED_ABANDON_CLOCK_MS = 1_760_000_000_000;
    await page.getByTestId('battle-pause-btn').click();
    await page.clock.install({ time: FIXED_ABANDON_CLOCK_MS });
    await page.clock.pauseAt(FIXED_ABANDON_CLOCK_MS + 1500);
    await page.getByTestId('pause-abandon-btn').click();
    await expect(page.getByTestId('pause-confirm-abandon-btn')).toBeDisabled();
    await page.clock.fastForward(450);
    await expect(page.getByTestId('pause-confirm-abandon-btn')).toBeEnabled();
    await page.clock.resume();
    await page.getByTestId('pause-confirm-abandon-btn').click();
    await expect(page.getByTestId('run-result-view')).toBeVisible();
    await page.getByTestId('result-return-home-btn').click();
    await expect(page.getByTestId('home-view')).toBeVisible();

    const finalMeta = await page.evaluate(() => {
      const raw = window.localStorage.getItem('pokopinball:save_v1');
      const parsed = raw ? JSON.parse(raw) : null;
      return {
        unlocked: parsed?.meta?.unlockedCreatures ?? [],
        coins: parsed?.meta?.starCoins ?? 0,
        activeRun: parsed?.activeRun ?? null,
      };
    });
    expect(finalMeta.activeRun).toBeNull();
    expect(finalMeta.unlocked).toContain('slime_drop');
    expect(finalMeta.coins).toBe(startCoins + getExpeditionTable(1).stageCoins[1]);
  });

  test('Hidden Settings 5-tap debug toggle unlocks stage-jump panel and Table 5 phase controls without ?debug=1', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('./');
    await expect(page.getByTestId('starter-picker-view')).toBeVisible();

    // Without ?debug=1 and without localStorage flag, debug probe must stay strictly read-only
    const initialProbe = await page.evaluate(() => ({
      debugEnabled: window.__PINBALL_DEBUG__?.debugEnabled ?? null,
      hasActions: Boolean(window.__PINBALL_DEBUG__?.actions),
    }));
    expect(initialProbe).toEqual({ debugEnabled: false, hasActions: false });

    // Open Settings and reveal hidden debug section via 5 rapid taps on bottom footnote
    await page.getByTestId('header-settings-btn').click();
    await expect(page.getByTestId('settings-modal')).toBeVisible();
    await expect(page.getByTestId('settings-debug-section')).toHaveCount(0);

    const secretTrigger = page.getByTestId('settings-debug-secret-trigger');
    await secretTrigger.scrollIntoViewIfNeeded();
    for (let i = 0; i < 5; i += 1) {
      await secretTrigger.click();
    }
    await expect(page.getByTestId('settings-debug-section')).toBeVisible();
    await expect(page.getByTestId('settings-debug-jump-panel')).toHaveCount(0);

    // Toggle debug mode ON -> immediately activates probe actions & jump panel without reload
    await page.getByTestId('settings-debug-toggle').click();
    await expect(page.getByTestId('settings-debug-jump-panel')).toBeVisible();
    const enabledProbe = await page.evaluate(() => ({
      debugEnabled: window.__PINBALL_DEBUG__?.debugEnabled ?? null,
      hasActions: Boolean(window.__PINBALL_DEBUG__?.actions),
      persisted: window.localStorage.getItem('pokopinball:debug_mode'),
    }));
    expect(enabledProbe).toEqual({ debugEnabled: true, hasActions: true, persisted: '1' });

    // Jump to Table 4 Secret Choice -> verify leader swap, half-HP floor note, and enter Table 5
    await page.getByTestId('settings-debug-jump-secret-choice').click();
    await expect(page.getByTestId('settings-modal')).toHaveCount(0);
    await expect(page.getByTestId('secret-boss-choice-panel')).toBeVisible();
    await expect(page.getByTestId('secret-prep-hp-note')).toContainText('战前保底');
    await page.getByTestId('secret-prep-slot-1').click();
    await page.getByTestId('enter-secret-boss').click();

    await expect(page.getByTestId('pinball-canvas')).toBeVisible();
    await expect(page.getByTestId('m1-debug-panel')).toBeVisible();
    await expect(page.getByTestId('debug-belfry-p2-btn')).toBeVisible();
    await expect(page.getByTestId('debug-belfry-p3-btn')).toBeVisible();
    await expect(page.getByTestId('debug-belfry-special-btn')).toBeVisible();

    // Switch Belfry phases and verify zero horizontal overflow on iPhone SE
    await page.getByTestId('debug-belfry-p2-btn').click();
    await page.getByTestId('debug-belfry-p3-btn').click();
    await page.getByTestId('debug-belfry-special-btn').click();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(overflow).toBe(true);

    // Clear Table 5 via combat debug strip -> True Victory result screen, then toggle debug OFF in Settings
    await page.getByTestId('debug-clear-table-btn').click();
    await expect(page.getByTestId('run-result-view')).toBeVisible();
    await page.getByTestId('header-settings-btn').click();
    await expect(page.getByTestId('settings-debug-section')).toBeVisible();
    await page.getByTestId('settings-debug-toggle').click();
    await page.getByTestId('settings-close-btn').click();
    const disabledProbe = await page.evaluate(() => ({
      debugEnabled: window.__PINBALL_DEBUG__?.debugEnabled ?? null,
      hasActions: Boolean(window.__PINBALL_DEBUG__?.actions),
      persisted: window.localStorage.getItem('pokopinball:debug_mode'),
    }));
    expect(disabledProbe).toEqual({ debugEnabled: false, hasActions: false, persisted: null });
  });
});
