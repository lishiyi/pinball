import { expect, test } from '@playwright/test';

const MOBILE_VIEWPORTS = [
  { name: 'iPhone SE', width: 375, height: 667 },
  { name: 'iPhone 15', width: 390, height: 844 },
] as const;

test.describe('M1 Physics Vertical Slice & Multi-Viewport QA', () => {
  for (const vp of MOBILE_VIEWPORTS) {
    test(`renders aspect-fit canvas with zero clipping and runs auto-flipper bot on ${vp.name} (${vp.width}x${vp.height})`, async ({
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
      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.startQuickBattle?.();
      });

      const canvas = page.getByTestId('pinball-canvas');
      await expect(canvas).toBeVisible();
      await expect(page.getByTestId('m1-debug-panel')).toBeVisible();
      const nudgeBtn = page.getByTestId('nudge-table-btn');
      await expect(nudgeBtn).toBeVisible();
      await expect(nudgeBtn).toBeDisabled();

      // Verify fine-grained touch-action: none on Canvas only, not on document body
      const touchActions = await page.evaluate(() => {
        const c = document.querySelector('[data-testid="pinball-canvas"]');
        const nb = document.querySelector('[data-testid="nudge-table-btn"]');
        return {
          canvasTouchAction: c ? getComputedStyle(c).touchAction : null,
          bodyTouchAction: getComputedStyle(document.body).touchAction,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          nudgeRight: nb ? nb.getBoundingClientRect().right : 0,
        };
      });
      expect(touchActions.canvasTouchAction).toBe('none');
      expect(touchActions.bodyTouchAction).not.toBe('none');
      expect(touchActions.scrollWidth).toBeLessThanOrEqual(touchActions.innerWidth);
      expect(touchActions.nudgeRight).toBeLessThanOrEqual(vp.width + 1);

      // Verify aspect-fit zero clipping across all configurable heights: 540 / 600 / 640 / 660
      for (const h of [540, 600, 640, 660] as const) {
        await page.evaluate((height) => {
          window.__PINBALL_DEBUG__?.actions?.setTableHeight?.(height);
        }, h);

        await expect
          .poll(() =>
            page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics?.tableHeight),
          )
          .toBe(h);

        const geometry = await page.evaluate(() => {
          const snap = window.__PINBALL_DEBUG__?.getSnapshot();
          const c = document.querySelector('[data-testid="pinball-canvas"]');
          const rect = c?.getBoundingClientRect();
          return {
            stage: snap?.stage ?? null,
            rect: rect
              ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
              : null,
          };
        });

        expect(geometry.stage).not.toBeNull();
        expect(geometry.rect).not.toBeNull();
        expect(geometry.stage!.fittedW).toBeLessThanOrEqual(geometry.stage!.availWidth);
        expect(geometry.stage!.fittedH).toBeLessThanOrEqual(geometry.stage!.availHeight);
        expect(geometry.rect!.left).toBeGreaterThanOrEqual(0);
        expect(geometry.rect!.right).toBeLessThanOrEqual(vp.width + 1);
        expect(geometry.rect!.bottom).toBeLessThanOrEqual(vp.height + 1);
      }

      // Enable wireframe and auto-flipper bot: ball must launch, move, and score hits
      await page.evaluate(() => {
        window.__PINBALL_DEBUG__?.actions?.setWireframe?.(true);
        window.__PINBALL_DEBUG__?.actions?.setAutoFlipperBot?.(true);
      });

      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const p = window.__PINBALL_DEBUG__?.getSnapshot().physics;
              return {
                inLaunchLane: p?.inLaunchLane ?? true,
                totalHits: p?.totalHits ?? 0,
                validBall: p?.ball ? Number.isFinite(p.ball.x) && Number.isFinite(p.ball.y) : true,
              };
            }),
          { timeout: 8000 },
        )
        .toMatchObject({
          inLaunchLane: false,
          validBall: true,
        });

      // Verify table nudge button activates once ball is in play and triggers shake + cooldown
      await expect(nudgeBtn).toBeEnabled({ timeout: 4000 });
      await nudgeBtn.click();
      await expect
        .poll(() =>
          page.evaluate(() => ({
            nudgeCount: window.__PINBALL_DEBUG__?.getSnapshot().physics?.nudgeCount ?? 0,
            cooldown: window.__PINBALL_DEBUG__?.getSnapshot().physics?.nudgeCooldown ?? 0,
          })),
        )
        .toMatchObject({ nudgeCount: 1 });

      await expect
        .poll(
          () =>
            page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics?.totalHits ?? 0),
          { timeout: 8000 },
        )
        .toBeGreaterThan(0);

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
      expect(failedResponses).toEqual([]);
    });
  }

  test('pauses physics simulation on landscape guard and resumes on portrait return', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?debug=1');

    await page.evaluate(() => {
      window.__PINBALL_DEBUG__?.actions?.startQuickBattle?.();
      window.__PINBALL_DEBUG__?.actions?.setAutoFlipperBot?.(true);
    });

    // Wait until ball exits launch lane and is actively moving
    await expect
      .poll(() =>
        page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics?.inLaunchLane ?? true),
      )
      .toBe(false);

    // Rotate to short landscape -> guard shows & physics pauses
    await page.setViewportSize({ width: 667, height: 375 });
    await expect(page.getByTestId('landscape-guard')).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics?.paused))
      .toBe(true);

    const frozenPos = await page.evaluate(
      () => window.__PINBALL_DEBUG__?.getSnapshot().physics?.ball ?? null,
    );
    await page.waitForTimeout(250);
    const frozenPosLater = await page.evaluate(
      () => window.__PINBALL_DEBUG__?.getSnapshot().physics?.ball ?? null,
    );
    expect(frozenPosLater).toEqual(frozenPos);

    // Rotate back to portrait -> physics resumes
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId('landscape-guard')).toBeHidden();
    await expect
      .poll(() => page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics?.paused))
      .toBe(false);
  });

  test('prevents text selection during long-press plunger launch', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./?debug=1');

    await page.evaluate(() => {
      window.__PINBALL_DEBUG__?.actions?.startQuickBattle?.();
    });

    const canvas = page.getByTestId('pinball-canvas');
    await expect(canvas).toBeVisible();

    const styleCheck = await page.evaluate(() => {
      const bodyStyle = getComputedStyle(document.body);
      const topBar = document.querySelector('.top-bar-solid');
      const topBarStyle = topBar ? getComputedStyle(topBar) : null;
      const canvasEl = document.querySelector('[data-testid="pinball-canvas"]');
      const touchEvent = new Event('touchstart', { bubbles: true, cancelable: true });
      canvasEl?.dispatchEvent(touchEvent);
      return {
        bodyUserSelect: bodyStyle.userSelect || bodyStyle.webkitUserSelect,
        topBarUserSelect: topBarStyle
          ? topBarStyle.userSelect || topBarStyle.webkitUserSelect
          : 'none',
        touchDefaultPrevented: touchEvent.defaultPrevented,
      };
    });

    expect(styleCheck.bodyUserSelect).toBe('none');
    expect(styleCheck.topBarUserSelect).toBe('none');
    expect(styleCheck.touchDefaultPrevented).toBe(true);

    // Long-press right side of canvas to charge plunger and release
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;

    const pressX = box.x + box.width * 0.78;
    const pressY = box.y + box.height * 0.78;
    await page.mouse.move(pressX, pressY);
    await page.mouse.down();
    await page.waitForTimeout(450);
    await page.mouse.up();

    const selectedText = await page.evaluate(() => window.getSelection()?.toString() ?? '');
    expect(selectedText).toBe('');

    await expect
      .poll(
        () =>
          page.evaluate(
            () => window.__PINBALL_DEBUG__?.getSnapshot().physics?.inLaunchLane ?? true,
          ),
        { timeout: 5000 },
      )
      .toBe(false);
  });

  test('switches M2.5a camera modes and toggles read-only perf overlay from PauseModal', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('./?debug=1');
    await page.evaluate(() => {
      window.__PINBALL_DEBUG__?.actions?.startQuickBattle?.();
    });

    await expect(page.getByTestId('pinball-canvas')).toBeVisible();

    // Open PauseModal -> verify default 640 discrete mode, switch to 580 follow & enable perf overlay
    await page.getByTestId('battle-pause-btn').click();
    await expect(page.getByTestId('pause-modal')).toBeVisible();

    await page.getByTestId('camera-mode-follow-580').click();
    await page.getByTestId('toggle-perf-overlay-btn').click();
    await page.getByTestId('pause-resume-btn').click();

    await expect(page.getByTestId('perf-overlay')).toBeVisible();

    const snap580 = await page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics);
    expect(snap580?.worldHeight).toBe(1280);
    expect(snap580?.viewportHeight).toBe(580);
    expect(snap580?.cameraMode).toBe('follow-580');
    expect(snap580?.ballCount).toBe(1);
    expect(Array.isArray(snap580?.balls)).toBe(true);

    // Switch to Plan B continuous follow
    await page.getByTestId('battle-pause-btn').click();
    await page.getByTestId('camera-mode-continuous').click();
    await page.getByTestId('pause-resume-btn').click();

    const snapCont = await page.evaluate(() => window.__PINBALL_DEBUG__?.getSnapshot().physics);
    expect(snapCont?.cameraMode).toBe('continuous');
    expect(snapCont?.viewportHeight).toBe(580); // iPhone SE short screen (<560px avail) uses 580
  });
});
