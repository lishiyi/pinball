import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { name: 'iPhone SE', width: 375, height: 667 },
  { name: 'iPhone 15', width: 390, height: 844 },
] as const;

test.describe('M2 Core Gameplay Loop (Starter -> Map -> Battle -> Bonfire -> Boss -> Checkpoint)', () => {
  for (const vp of VIEWPORTS) {
    test(`completes Floor 1 loop with capture, relic pick, bonfire, boss clear, and reload checkpoint on ${vp.name}`, async ({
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

      // 3. Floor 1 Branching Map -> Enter Step 1 Normal Room
      await expect(page.getByTestId('dungeon-map-view')).toBeVisible();
      const step1Selectable = page.locator('[data-selectable="true"]').first();
      await expect(step1Selectable).toBeVisible();
      await step1Selectable.click();

      // 4. Active Battle (360x640 aspect-fit canvas, squad skill footer visible)
      await expect(page.getByTestId('pinball-canvas')).toBeVisible();
      await expect(page.getByTestId('squad-skill-slot-0')).toBeVisible();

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
      expect(battleMeta.snap?.physics?.viewportHeight).toBe(640);
      expect(battleMeta.scrollWidth).toBeLessThanOrEqual(battleMeta.innerWidth);

      // Run auto-flipper bot briefly to confirm live physics, then resolve room with a captured creature
      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.setAutoFlipperBot?.(true);
      });
      await expect
        .poll(() =>
          page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics?.totalHits ?? 0),
        )
        .toBeGreaterThan(0);

      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.completeRoomForDebug?.(['slime_drop']);
      });

      // 5. Reward Modal -> Pick 1 of 3 Relics
      await expect(page.getByTestId('reward-modal')).toBeVisible();
      await expect(page.getByTestId('reward-modal')).toContainText('水滴史莱姆');
      await page.locator('[data-testid^="relic-choice-"]').first().click();

      // 6. Reload page -> verify room-level checkpoint recovery!
      await expect(page.getByTestId('dungeon-map-view')).toBeVisible();
      await page.reload();
      await expect(page.getByTestId('home-view')).toBeVisible();
      await expect(page.getByTestId('home-continue-btn')).toBeVisible();
      await expect(page.getByTestId('home-continue-btn')).toContainText('已通 1 房');
      await page.getByTestId('home-continue-btn').click();
      await expect(page.getByTestId('dungeon-map-view')).toBeVisible();

      // 7. Complete remaining steps (Steps 2, 3, 4 Bonfire, 5 Boss)
      for (let stepIdx = 2; stepIdx <= 5; stepIdx += 1) {
        const bonfireOption = page.locator('[data-selectable="true"][data-node-type="bonfire"]');
        const hasBonfire = (await bonfireOption.count()) > 0;
        if (hasBonfire) {
          await bonfireOption.first().click();
          await expect(page.getByTestId('bonfire-view')).toBeVisible();
          await page.getByTestId('bonfire-heal-btn').click();
          await expect(page.getByTestId('dungeon-map-view')).toBeVisible();
          continue;
        }

        const nextNode = page.locator('[data-selectable="true"]').first();
        await expect(nextNode).toBeVisible();
        await nextNode.click();
        await expect(page.getByTestId('pinball-canvas')).toBeVisible();

        await page.evaluate(() => {
          window.__PINBALL_DEBUG__?.actions?.completeRoomForDebug?.([]);
        });
        await expect(page.getByTestId('reward-modal')).toBeVisible();

        if (stepIdx < 5) {
          await page.getByTestId('reward-continue-btn').click();
          await expect(page.getByTestId('dungeon-map-view')).toBeVisible();
        } else {
          // Boss first clear awards Boss baby 小菇宝!
          await expect(page.getByTestId('reward-modal')).toContainText('小菇宝');
          await page.getByTestId('reward-continue-btn').click();
        }
      }

      // 8. Run Result Victory -> Return Home showing First Clear Badge
      await expect(page.getByTestId('run-result-view')).toBeVisible();
      await expect(page.getByTestId('run-result-view')).toContainText('第 1 层探险胜利');
      await page.getByTestId('result-return-home-btn').click();
      await expect(page.getByTestId('home-view')).toBeVisible();
      await expect(page.getByTestId('home-view')).toContainText('已首通第 1 层');

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
      expect(failedResponses).toEqual([]);
    });
  }
});
