import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { name: 'iPhone SE', width: 375, height: 667 },
  { name: 'iPhone 15', width: 390, height: 844 },
] as const;

test.describe('M2.5b 3-Stage Table 1 Loop (Guide -> Expedition -> Stages 1-3 -> Unified Rest -> Checkpoint)', () => {
  for (const vp of VIEWPORTS) {
    test(`completes Table 1 3-stage loop with guide, capture, unified rest, reload checkpoint, and Boss baby on ${vp.name}`, async ({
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

      // 1. Starter Picker (first boot)
      await expect(page.getByTestId('starter-picker-view')).toBeVisible();
      await page.getByTestId('starter-card-leaf_hedgehog').click();
      await page.getByTestId('starter-confirm-btn').click();

      // 2. Camp Home (+50 star coins) -> Start New Run
      await expect(page.getByTestId('home-view')).toBeVisible();
      await expect(page.getByTestId('home-view')).toContainText('50 星币');
      await page.getByTestId('home-new-run-btn').click();

      // 3. 3-Table Expedition View: Table 1 active, Tables 2 & 3 locked for M3
      await expect(page.getByTestId('expedition-view')).toBeVisible();
      await expect(page.getByTestId('table-2-locked-badge')).toContainText('M3');
      await expect(page.getByTestId('table-3-locked-badge')).toContainText('M3');
      await page.getByTestId('enter-table-1-btn').click();

      // 4. First-battle Tier 1 BattleGuideModal auto-opens and pauses physics until dismissed
      await expect(page.getByTestId('battle-guide-modal')).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics?.paused))
        .toBe(true);
      await page.getByTestId('battle-guide-close-btn').click();
      await expect(page.getByTestId('battle-guide-modal')).toBeHidden();

      // Verify zero-collision battle top bar (🛡️ HP, 🎯 Stage 1/3 objective, ? guide button)
      await expect(page.getByTestId('pinball-canvas')).toBeVisible();
      await expect(page.getByTestId('battle-hp-badge')).toContainText('🛡️');
      await expect(page.getByTestId('battle-objective-pill')).toContainText('阶段1/3');
      await expect(page.getByTestId('squad-skill-slot-0')).toBeVisible();

      // Verify Tier 3 ? guide button re-opens guide and pauses physics
      await page.getByTestId('battle-guide-btn').click();
      await expect(page.getByTestId('battle-guide-modal')).toBeVisible();
      await page.getByTestId('battle-guide-close-btn').click();
      await expect(page.getByTestId('battle-guide-modal')).toBeHidden();

      const battleMeta = await page.evaluate(() => ({
        snap: window.__PINBALL_DEBUG__?.getSnapshot() ?? null,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(battleMeta.snap?.milestone).toBe('M2.5');
      expect(battleMeta.snap?.phase).toBe('battle');
      expect(battleMeta.snap?.stage.tableWidth).toBe(360);
      expect(battleMeta.snap?.stage.tableHeight).toBe(640);
      expect(battleMeta.snap?.physics?.worldHeight).toBe(1280);
      expect(battleMeta.snap?.physics?.stage).toBe(1);
      expect(battleMeta.scrollWidth).toBeLessThanOrEqual(battleMeta.innerWidth);

      // Run auto-flipper bot briefly to confirm live physics, then test Rank Lv.1 -> Lv.3 progression
      await expect(page.getByTestId('battle-rank-pill')).toContainText('★Lv.1');
      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.setAutoFlipperBot?.(true);
      });
      await expect
        .poll(() =>
          page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics?.totalHits ?? 0),
        )
        .toBeGreaterThan(0);

      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.grantRankEnergyForDebug?.(210);
      });
      await expect(page.getByTestId('battle-rank-pill')).toContainText('★Lv.3');

      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.completeRoomForDebug?.(['slime_drop']);
      });

      // 5. Stage 1 Unified Rest Modal (Relic 3-choice + Camp Supply 3-choice + Rank coin bonus)
      await expect(page.getByTestId('reward-modal')).toBeVisible();
      await expect(page.getByTestId('reward-modal')).toContainText('水滴史莱姆');
      await expect(page.getByTestId('reward-modal')).toContainText('★Lv.3');
      await page.locator('[data-testid^="relic-choice-"]').first().click();
      await page.getByTestId('rest-camp-skill').click();
      await page.getByTestId('reward-continue-btn').click();

      // Immediately advances into Stage 2 with Rank Lv.3 persisted!
      await expect(page.getByTestId('pinball-canvas')).toBeVisible();
      await expect(page.getByTestId('battle-objective-pill')).toContainText('阶段2/3');
      await expect(page.getByTestId('battle-rank-pill')).toContainText('★Lv.3');

      // 6. Reload page -> verify Stage 2 checkpoint & Rank Lv.3 recovery (and BattleGuideModal does NOT re-open!)
      await page.reload();
      await expect(page.getByTestId('home-view')).toBeVisible();
      await expect(page.getByTestId('home-continue-btn')).toBeVisible();
      await expect(page.getByTestId('home-continue-btn')).toContainText('阶段 2/3');
      await page.getByTestId('home-continue-btn').click();
      await expect(page.getByTestId('expedition-view')).toBeVisible();
      await page.getByTestId('enter-table-1-btn').click();
      await expect(page.getByTestId('pinball-canvas')).toBeVisible();
      await expect(page.getByTestId('battle-guide-modal')).toBeHidden();
      await expect(page.getByTestId('battle-objective-pill')).toContainText('阶段2/3');
      await expect(page.getByTestId('battle-rank-pill')).toContainText('★Lv.3');

      // 7. Push Rank to Lv.5 MAX -> Starlight Multiball (2-ball hard cap) & Stage 2->3 carryover
      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.grantRankEnergyForDebug?.(400);
        // Second trigger must respect global 2-ball hard cap
        window.__PINBALL_DEBUG__?.actions?.triggerMultiballForDebug?.();
      });
      await expect(page.getByTestId('battle-rank-pill')).toContainText('★MAX');
      await expect(page.getByTestId('battle-rank-pill')).toContainText('×2');
      const multiSnap = await page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics);
      expect(multiSnap?.rankLevel).toBe(5);
      expect(multiSnap?.ballCount).toBe(2);

      // Clear Stage 2 while 2-ball Multiball is active -> Unified Rest Modal carries Multiball into Stage 3 Boss
      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.completeRoomForDebug?.([]);
      });
      await expect(page.getByTestId('reward-modal')).toBeVisible();
      await expect(page.getByTestId('reward-modal')).toContainText('双球将带入下一阶段');
      await page.getByTestId('rest-camp-heal').click();
      await page.getByTestId('reward-continue-btn').click();

      await expect(page.getByTestId('pinball-canvas')).toBeVisible();
      await expect(page.getByTestId('battle-objective-pill')).toContainText('阶段3/3');
      await expect(page.getByTestId('battle-objective-pill')).toContainText('👑');
      await expect(page.getByTestId('battle-rank-pill')).toContainText('★MAX');
      const s3Snap = await page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics);
      expect(s3Snap?.ballCount).toBe(2);

      // 8. Clear Stage 3 Boss -> Boss First Clear Baby 小菇宝 -> Run Result -> Home
      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.completeRoomForDebug?.([]);
      });
      await expect(page.getByTestId('reward-modal')).toBeVisible();
      await expect(page.getByTestId('reward-modal')).toContainText('小菇宝');
      await page.getByTestId('reward-continue-btn').click();

      await expect(page.getByTestId('run-result-view')).toBeVisible();
      await expect(page.getByTestId('run-result-view')).toContainText('第 1 台探险胜利');
      await page.getByTestId('result-return-home-btn').click();
      await expect(page.getByTestId('home-view')).toBeVisible();
      await expect(page.getByTestId('home-view')).toContainText('已首通第 1 台');

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
      expect(failedResponses).toEqual([]);
    });
  }
});
