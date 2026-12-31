import { expect, test } from '@playwright/test';
import { getCampUpgradeCost } from '../src/data/campUpgrades';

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

      // Seed enough coins for Lv.1 Tent (+10 remaining) so CampModal upgrade flow can be verified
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

      // 2a. CampModal: upgrade 暖心帐篷 (tentLv1Cost Star Coins -> Lv.1, 10 coins remaining)
      await page.getByTestId('home-open-camp-btn').click();
      await expect(page.getByTestId('camp-modal')).toBeVisible();
      await page.getByTestId('camp-upgrade-tent').click();
      await expect(page.getByTestId('camp-star-coins')).toContainText('10');
      await expect(page.getByTestId('camp-facility-tent')).toContainText('Lv.1/5');
      await page.getByTestId('camp-close-btn').click();
      await expect(page.getByTestId('camp-modal')).toBeHidden();

      // 2b. PokedexModal: verify 23 collectible cards render with zero horizontal overflow
      await page.getByTestId('home-open-pokedex-btn').click();
      await expect(page.getByTestId('pokedex-modal')).toBeVisible();
      await expect(page.getByTestId('pokedex-modal')).toContainText('1 / 23');
      await expect(page.locator('[data-testid^="pokedex-card-"]')).toHaveCount(23);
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

      // Verify zero-collision battle top bar (11 full hearts from Tent Lv.1 = 110 HP, Table 1 Wave 1/3 objective)
      await expect(page.getByTestId('pinball-canvas')).toBeVisible();
      const hpBadge = page.getByTestId('battle-hp-badge');
      await expect(hpBadge.locator('[data-hearts]')).toHaveAttribute('data-hearts', '11');
      await expect(hpBadge.locator('[data-max-hearts]')).toHaveAttribute('data-max-hearts', '11');
      await expect(hpBadge.locator('svg[data-heart-state="full"]')).toHaveCount(11);
      await expect(page.getByTestId('battle-objective-pill')).toContainText('台1 · 第1/3波');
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

      // Clear Table 1 (3 continuous waves) -> Cross-Table Rest Modal (Relic 3-choice + Camp Supply 3-choice + 小菇宝)
      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.completeRoomForDebug?.(['slime_drop']);
      });

      // 5. Cross-Table Rest Modal after Table 1 clear
      await expect(page.getByTestId('reward-modal')).toBeVisible();
      await expect(page.getByTestId('reward-modal')).toContainText('水滴史莱姆');
      await expect(page.getByTestId('reward-modal')).toContainText('★Lv.3');
      await expect(page.getByTestId('reward-modal')).toContainText('小菇宝');
      await expect(page.getByTestId('rest-camp-heal')).toBeDisabled();
      await expect(page.getByTestId('rest-camp-heal')).toContainText('已满血');
      await expect(page.getByTestId('reward-continue-btn')).toContainText('糖果水晶矿洞');
      const relicCards = page.locator('[data-testid^="relic-choice-"]');
      await expect(relicCards).toHaveCount(3);
      await expect(page.getByTestId('relic-detail-panel')).toBeVisible();
      const relicBox0 = await relicCards.nth(0).boundingBox();
      const relicBox1 = await relicCards.nth(1).boundingBox();
      const relicBox2 = await relicCards.nth(2).boundingBox();
      expect(relicBox0 && relicBox1 && relicBox2).toBeTruthy();
      if (relicBox0 && relicBox1 && relicBox2) {
        expect(Math.abs(relicBox0.y - relicBox1.y)).toBeLessThanOrEqual(2);
        expect(Math.abs(relicBox1.y - relicBox2.y)).toBeLessThanOrEqual(2);
      }
      const firstRelicDetail = await page.getByTestId('relic-detail-panel').innerText();
      await relicCards.nth(1).click();
      await expect(page.getByTestId('relic-detail-panel')).not.toHaveText(firstRelicDetail);
      await relicCards.first().click();
      await page.getByTestId('rest-camp-skill').click();
      await expect(page.getByTestId('rest-skill-picker')).toBeVisible();
      await expect(page.getByTestId('rest-skill-preview')).toBeVisible();
      const skillTargets = page.locator('[data-testid^="rest-skill-target-"]');
      const targetCount = await skillTargets.count();
      expect(targetCount).toBeGreaterThanOrEqual(1);
      if (targetCount >= 2) {
        const firstBox = await skillTargets.nth(0).boundingBox();
        const secondBox = await skillTargets.nth(1).boundingBox();
        expect(firstBox).not.toBeNull();
        expect(secondBox).not.toBeNull();
        if (firstBox && secondBox) {
          expect(Math.abs(firstBox.y - secondBox.y)).toBeLessThanOrEqual(2);
        }
      }
      await page.getByTestId('reward-continue-btn').click();

      // ExpeditionView shows Table 1 cleared and Table 2 active!
      await expect(page.getByTestId('expedition-view')).toBeVisible();
      await expect(page.getByTestId('expedition-table-1')).toHaveAttribute('data-state', 'cleared');
      await expect(page.getByTestId('expedition-table-2')).toHaveAttribute('data-state', 'active');

      // 6. Reload page -> verify Table 2 expedition checkpoint recovery
      await page.reload();
      await expect(page.getByTestId('home-view')).toBeVisible();
      await expect(page.getByTestId('home-continue-btn')).toBeVisible();
      await page.getByTestId('home-continue-btn').click();
      await expect(page.getByTestId('expedition-view')).toBeVisible();
      await expect(page.getByTestId('expedition-table-1')).toHaveAttribute('data-state', 'cleared');
      await expect(page.getByTestId('expedition-table-2')).toHaveAttribute('data-state', 'active');
      await page.getByTestId('enter-table-2-btn').click();
      await expect(page.getByTestId('pinball-canvas')).toBeVisible();
      await expect(page.getByTestId('battle-guide-modal')).toBeHidden();
      await expect(page.getByTestId('battle-objective-pill')).toContainText('台2 · 第1/3波');

      // 7. Push Rank to Lv.5 MAX -> Starlight Multiball (2-ball hard cap) on Table 2
      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.grantRankEnergyForDebug?.(600);
        window.__PINBALL_DEBUG__?.actions?.triggerMultiballForDebug?.();
      });
      await expect(page.getByTestId('battle-rank-pill')).toContainText('★MAX');
      await expect(page.getByTestId('battle-rank-pill')).toContainText('×2');

      // 8. Clear Table 2 (宝石甲壳龟 -> 晶晶龟) -> Cross-Table Rest Modal -> Advance to Table 3
      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.completeRoomForDebug?.([]);
      });
      await expect(page.getByTestId('reward-modal')).toBeVisible();
      await expect(page.getByTestId('reward-modal')).toContainText('晶晶龟');
      await expect(page.getByTestId('reward-continue-btn')).toContainText('星光古堡遗迹');
      await page.locator('[data-testid^="relic-choice-"]').first().click();
      await page.getByTestId('reward-continue-btn').click();

      // ExpeditionView shows Table 1 & 2 cleared and Table 3 active!
      await expect(page.getByTestId('expedition-view')).toBeVisible();
      await expect(page.getByTestId('expedition-table-3')).toHaveAttribute('data-state', 'active');
      await page.getByTestId('enter-table-3-btn').click();
      await expect(page.getByTestId('pinball-canvas')).toBeVisible();
      await expect(page.getByTestId('battle-objective-pill')).toContainText('台3 · 第1/3波');

      // 9. Clear Table 3 (瞌睡星月龙 -> 眠眠龙) -> Cross-Table Rest Modal -> Advance to Table 4 (熔岩锻炉)
      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.completeRoomForDebug?.([]);
      });
      await expect(page.getByTestId('reward-modal')).toBeVisible();
      await expect(page.getByTestId('reward-modal')).toContainText('眠眠龙');
      await expect(page.getByTestId('reward-continue-btn')).toContainText('熔岩锻炉');
      await page.locator('[data-testid^="relic-choice-"]').first().click();
      await page.getByTestId('reward-continue-btn').click();

      // ExpeditionView shows Tables 1-3 cleared and Table 4 active!
      await expect(page.getByTestId('expedition-view')).toBeVisible();
      await expect(page.getByTestId('expedition-table-4')).toHaveAttribute('data-state', 'active');
      await page.getByTestId('enter-table-4-btn').click();
      await expect(page.getByTestId('pinball-canvas')).toBeVisible();
      await expect(page.getByTestId('battle-objective-pill')).toContainText('台4 · 第1/3波');

      // 10. Clear Final Table 4 (熔核铁匠王 -> 熔岩糯米龙) -> Directly opens RunResultView (no rest modal on final table!)
      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.completeRoomForDebug?.([]);
      });

      await expect(page.getByTestId('run-result-view')).toBeVisible();
      await expect(page.getByTestId('run-result-view')).toContainText('四大主题弹珠台全通胜利');
      await expect(page.getByTestId('run-result-view')).toContainText('熔岩糯米龙');
      await page.getByTestId('result-return-home-btn').click();
      await expect(page.getByTestId('home-view')).toBeVisible();
      await expect(page.getByTestId('home-view')).toContainText('已首通 4/4 台');

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
      expect(failedResponses).toEqual([]);
    });
  }
});
