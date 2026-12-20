import { expect, test } from '@playwright/test';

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

      // Pick starter and upgrade Camp Tent Lv.1 (50 -> 10 coins) to create distinct state
      await page.getByTestId('starter-card-ember_fox').click();
      await page.getByTestId('starter-confirm-btn').click();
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

      // 5. Tampered save code must fail CRC32 check cleanly
      const lastChar = exportedCode.slice(-1);
      const tampered = `${exportedCode.slice(0, -1)}${lastChar === 'A' ? 'B' : 'A'}`;
      await page.getByTestId('settings-import-input').fill(tampered);
      await page.getByTestId('settings-validate-btn').click();
      await expect(page.getByTestId('settings-import-error')).toContainText('CRC32');

      // 6. Reset local save -> simulates fresh iPhone Standalone PWA install on Starter screen
      await page.getByTestId('settings-reset-btn').click();
      await page.getByTestId('settings-reset-confirm-btn').click();
      await expect(page.getByTestId('starter-picker-view')).toBeVisible();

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
});
