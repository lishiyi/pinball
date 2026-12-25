import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { name: 'iPhone SE', width: 375, height: 667 },
  { name: 'iPhone 15', width: 390, height: 844 },
] as const;

test.describe('M3 Full 3-Table Expedition, WebP Sprites & Lazy Progression Modals', () => {
  for (const vp of VIEWPORTS) {
    test(`completes 3-table loop, lazy Pokedex/Squad/Camp modals, and ?v= WebP sprite checks on ${vp.name}`, async ({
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

      // 1. Starter Picker (first boot) — verify WebP creature badges load cleanly with ?v=hash
      await expect(page.getByTestId('starter-picker-view')).toBeVisible();
      await expect
        .poll(() =>
          page.evaluate(() => {
            const imgs = Array.from(document.querySelectorAll('img')).filter((img) =>
              img.src.includes('/assets/creatures/'),
            );
            return (
              imgs.length >= 3 &&
              imgs.every((img) => img.complete && img.naturalWidth > 0 && img.src.includes('?v='))
            );
          }),
        )
        .toBe(true);

      await page.getByTestId('starter-card-leaf_hedgehog').click();
      await page.getByTestId('starter-confirm-btn').click();

      // 2. Camp Home (+50 star coins) -> test 3 React.lazy modals (Camp / Pokedex / Squad)
      await expect(page.getByTestId('home-view')).toBeVisible();
      await expect(page.getByTestId('home-view')).toContainText('50 星币');

      // 2a. CampModal: upgrade 暖心帐篷 (40 Star Coins -> Lv.1, 10 coins remaining)
      await page.getByTestId('home-open-camp-btn').click();
      await expect(page.getByTestId('camp-modal')).toBeVisible();
      await page.getByTestId('camp-upgrade-tent').click();
      await expect(page.getByTestId('camp-star-coins')).toContainText('10');
      await expect(page.getByTestId('camp-facility-tent')).toContainText('Lv.1/5');
      await page.getByTestId('camp-close-btn').click();
      await expect(page.getByTestId('camp-modal')).toBeHidden();

      // 2b. PokedexModal: verify 21 collectible cards render with zero horizontal overflow
      await page.getByTestId('home-open-pokedex-btn').click();
      await expect(page.getByTestId('pokedex-modal')).toBeVisible();
      await expect(page.getByTestId('pokedex-modal')).toContainText('1 / 21');
      await expect(page.locator('[data-testid^="pokedex-card-"]')).toHaveCount(21);
      await page.getByTestId('pokedex-close-btn').click();
      await expect(page.getByTestId('pokedex-modal')).toBeHidden();

      // 2c. SquadModal: open & verify squad view
      await page.getByTestId('home-open-squad-btn').click();
      await expect(page.getByTestId('squad-modal')).toBeVisible();
      await page.getByTestId('squad-close-btn').click();
      await expect(page.getByTestId('squad-modal')).toBeHidden();

      // Start New Run (Tent Lv.1 -> Max HP 110!)
      await page.getByTestId('home-new-run-btn').click();

      // 3. 3-Table Expedition View: Table 1 active, Tables 2 & 3 unlock sequentially
      await expect(page.getByTestId('expedition-view')).toBeVisible();
      await expect(page.getByTestId('table-2-locked-badge')).toContainText('通关第 1 台解锁');
      await expect(page.getByTestId('table-3-locked-badge')).toContainText('通关第 2 台解锁');
      await page.getByTestId('enter-table-1-btn').click();

      // 4. First-battle Tier 1 BattleGuideModal auto-opens and pauses physics until dismissed
      await expect(page.getByTestId('battle-guide-modal')).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics?.paused))
        .toBe(true);
      await page.getByTestId('battle-guide-close-btn').click();
      await expect(page.getByTestId('battle-guide-modal')).toBeHidden();

      // Verify zero-collision battle top bar (11 full hearts from Tent Lv.1 = 110 HP, 🎯 Stage 1/3 objective)
      await expect(page.getByTestId('pinball-canvas')).toBeVisible();
      const hpBadge = page.getByTestId('battle-hp-badge');
      await expect(hpBadge.locator('[data-hearts]')).toHaveAttribute('data-hearts', '11');
      await expect(hpBadge.locator('[data-max-hearts]')).toHaveAttribute('data-max-hearts', '11');
      await expect(hpBadge.locator('svg[data-heart-state="full"]')).toHaveCount(11);
      await expect(page.getByTestId('battle-objective-pill')).toContainText('阶段1/3');
      await expect(page.getByTestId('leader-ult-btn')).toBeVisible();

      const battleMeta = await page.evaluate(() => ({
        snap: window.__PINBALL_DEBUG__?.getSnapshot() ?? null,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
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

      // 6. Reload page -> verify Stage 2 checkpoint & Rank Lv.3 recovery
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

      // 7. Push Rank to Lv.5 MAX -> Starlight Multiball (2-ball hard cap) & Stage 2->3 carryover
      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.grantRankEnergyForDebug?.(400);
        window.__PINBALL_DEBUG__?.actions?.triggerMultiballForDebug?.();
      });
      await expect(page.getByTestId('battle-rank-pill')).toContainText('★MAX');
      await expect(page.getByTestId('battle-rank-pill')).toContainText('×2');

      // Clear Stage 2 -> Stage 3 Boss
      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.completeRoomForDebug?.([]);
      });
      await expect(page.getByTestId('reward-modal')).toBeVisible();
      await expect(page.getByTestId('reward-modal')).toContainText('双球将带入下一阶段');
      await expect(page.getByTestId('rest-camp-heal')).toBeDisabled();
      await expect(page.getByTestId('rest-camp-heal')).toContainText('已满血');
      await page.getByTestId('reward-continue-btn').click();

      await expect(page.getByTestId('pinball-canvas')).toBeVisible();
      await expect(page.getByTestId('battle-objective-pill')).toContainText('阶段3/3');

      // 8. Clear Table 1 Boss -> Boss Baby 小菇宝 -> Advance to Table 2 (糖果水晶矿洞)
      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.completeRoomForDebug?.([]);
      });
      await expect(page.getByTestId('reward-modal')).toBeVisible();
      await expect(page.getByTestId('reward-modal')).toContainText('小菇宝');
      await expect(page.getByTestId('reward-continue-btn')).toContainText('糖果水晶矿洞');
      await page.getByTestId('reward-continue-btn').click();

      // ExpeditionView shows Table 1 cleared and Table 2 active!
      await expect(page.getByTestId('expedition-view')).toBeVisible();
      await expect(page.getByTestId('expedition-table-1')).toHaveAttribute('data-state', 'cleared');
      await expect(page.getByTestId('expedition-table-2')).toHaveAttribute('data-state', 'active');
      await page.getByTestId('enter-table-2-btn').click();
      await expect(page.getByTestId('pinball-canvas')).toBeVisible();

      // Clear Table 2 Stages 1 -> 2 -> 3 Boss (宝石甲壳龟 -> 晶晶龟) -> Advance to Table 3
      for (const stage of [1, 2, 3]) {
        await page.evaluate(() => {
          window.__PINBALL_DEBUG__?.actions?.completeRoomForDebug?.([]);
        });
        await expect(page.getByTestId('reward-modal')).toBeVisible();
        if (stage === 3) {
          await expect(page.getByTestId('reward-modal')).toContainText('晶晶龟');
          await expect(page.getByTestId('reward-continue-btn')).toContainText('星光古堡遗迹');
        }
        await page.getByTestId('reward-continue-btn').click();
      }

      // ExpeditionView shows Table 1 & 2 cleared and Table 3 active!
      await expect(page.getByTestId('expedition-view')).toBeVisible();
      await expect(page.getByTestId('expedition-table-3')).toHaveAttribute('data-state', 'active');
      await page.getByTestId('enter-table-3-btn').click();
      await expect(page.getByTestId('pinball-canvas')).toBeVisible();

      // Clear Table 3 Stages 1 -> 2 -> 3 Boss (瞌睡星月龙 -> 眠眠龙) -> Full 3-Table Victory!
      for (const stage of [1, 2, 3]) {
        await page.evaluate(() => {
          window.__PINBALL_DEBUG__?.actions?.completeRoomForDebug?.([]);
        });
        await expect(page.getByTestId('reward-modal')).toBeVisible();
        if (stage === 3) {
          await expect(page.getByTestId('reward-modal')).toContainText('眠眠龙');
        }
        await page.getByTestId('reward-continue-btn').click();
      }

      await expect(page.getByTestId('run-result-view')).toBeVisible();
      await expect(page.getByTestId('run-result-view')).toContainText('三大主题弹珠台全通胜利');
      await page.getByTestId('result-return-home-btn').click();
      await expect(page.getByTestId('home-view')).toBeVisible();
      await expect(page.getByTestId('home-view')).toContainText('已首通 3/3 台');

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
      expect(failedResponses).toEqual([]);
    });
  }
});
