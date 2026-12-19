import { expect, test } from '@playwright/test';

const PORTRAIT_VIEWPORTS = [
  { name: 'iPhone SE', width: 375, height: 667 },
  { name: 'iPhone 15', width: 390, height: 844 },
] as const;

test.describe('Mobile Viewport, Debug Probe & Landscape Guard Invariants', () => {
  for (const vp of PORTRAIT_VIEWPORTS) {
    test(`boots cleanly with zero overflow and valid debug snapshot on ${vp.name} (${vp.width}x${vp.height})`, async ({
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
      await page.goto('./');

      const snapshot = await page.evaluate(() => {
        const probe = window.__PINBALL_DEBUG__;
        const header = document.querySelector('header');
        const headerStyle = header ? getComputedStyle(header) : null;
        const sentinel = document.querySelector('[data-testid="ios-status-edge-sentinel"]');
        const sentinelStyle = sentinel ? getComputedStyle(sentinel) : null;
        const bodyStyle = getComputedStyle(document.body);
        const themeMeta = document.querySelector('meta[name="theme-color"]');
        const statusBarMeta = document.querySelector(
          'meta[name="apple-mobile-web-app-status-bar-style"]',
        );
        return {
          hasProbe: Boolean(probe),
          debugEnabled: probe?.debugEnabled ?? null,
          hasActions: Boolean(probe?.actions),
          snap: probe?.getSnapshot() ?? null,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          headerBg: headerStyle?.backgroundColor ?? null,
          headerBackdrop: headerStyle?.backdropFilter ?? null,
          headerPosition: headerStyle?.position ?? null,
          sentinelPosition: sentinelStyle?.position ?? null,
          sentinelBg: sentinelStyle?.backgroundColor ?? null,
          sentinelHeight: sentinelStyle ? parseFloat(sentinelStyle.height) : 0,
          bodyPosition: bodyStyle.position,
          bodyOverflow: bodyStyle.overflow,
          themeColor: themeMeta?.getAttribute('content') ?? null,
          statusBarStyle: statusBarMeta?.getAttribute('content') ?? null,
        };
      });

      expect(snapshot.hasProbe).toBe(true);
      expect(snapshot.debugEnabled).toBe(false);
      expect(snapshot.hasActions).toBe(false);
      expect(snapshot.scrollWidth).toBeLessThanOrEqual(snapshot.innerWidth);
      expect(snapshot.headerBg).toBe('rgb(36, 24, 44)');
      expect(snapshot.headerBackdrop).toBe('none');
      expect(snapshot.headerPosition).toBe('sticky');
      expect(snapshot.sentinelPosition).toBe('fixed');
      expect(snapshot.sentinelBg).toBe('rgb(36, 24, 44)');
      expect(snapshot.sentinelHeight).toBeGreaterThanOrEqual(11);
      expect(snapshot.bodyPosition).not.toBe('fixed');
      expect(snapshot.bodyOverflow).not.toBe('hidden');
      expect(snapshot.statusBarStyle).not.toBe('black-translucent');
      expect(snapshot.themeColor).toBe('#24182c');
      expect(snapshot.snap?.stage.tableWidth).toBe(360);
      expect(snapshot.snap?.stage.tableHeight).toBe(640);
      expect(snapshot.snap?.viewport.width).toBe(vp.width);
      expect(snapshot.snap?.viewport.height).toBe(vp.height);
      expect(snapshot.snap?.viewport.dpr).toBeLessThanOrEqual(2);
      expect(snapshot.snap?.viewport.isLandscapeBlocked).toBe(false);
      expect(snapshot.snap?.stage.fittedW).toBeLessThanOrEqual(
        snapshot.snap?.stage.availWidth ?? 0,
      );
      expect(snapshot.snap?.stage.fittedH).toBeLessThanOrEqual(
        snapshot.snap?.stage.availHeight ?? 0,
      );

      await expect(page.getByTestId('landscape-guard')).toBeHidden();
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
      expect(failedResponses).toEqual([]);
    });
  }

  test('enables gated debug actions only under ?debug=1 and enforces landscape pause guard', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?debug=1');

    const initial = await page.evaluate(() => ({
      debugEnabled: window.__PINBALL_DEBUG__?.debugEnabled ?? false,
      hasActions: Boolean(window.__PINBALL_DEBUG__?.actions),
      height: window.__PINBALL_DEBUG__?.getSnapshot().stage.tableHeight,
    }));

    expect(initial.debugEnabled).toBe(true);
    expect(initial.hasActions).toBe(true);
    expect(initial.height).toBe(640);

    await page.evaluate(() => {
      window.__PINBALL_DEBUG__?.actions?.setTableHeight?.(540);
    });
    await expect
      .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().stage.tableHeight))
      .toBe(540);

    // Rotate to short landscape (max-height: 520px): landscape guard must activate
    await page.setViewportSize({ width: 667, height: 375 });
    await expect(page.getByTestId('landscape-guard')).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().viewport.isLandscapeBlocked),
      )
      .toBe(true);

    // Rotate back to portrait: landscape guard must hide
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId('landscape-guard')).toBeHidden();
  });
});
