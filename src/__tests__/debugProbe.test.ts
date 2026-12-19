import { describe, expect, it, vi } from 'vitest';
import {
  installPinballDebugProbe,
  isDebugQueryEnabled,
  type PinballDebugHandle,
  type PinballDebugSnapshot,
} from '../game/debugProbe';

function makeSnapshot(): PinballDebugSnapshot {
  return {
    milestone: 'M0',
    phase: 'm0-checklist',
    debugEnabled: false,
    viewport: {
      width: 375,
      height: 667,
      dpr: 2,
      standalone: false,
      isLandscapeBlocked: false,
      safeTop: 0,
      safeBottom: 0,
      safeLeft: 0,
      safeRight: 0,
    },
    stage: {
      tableWidth: 360,
      tableHeight: 600,
      availWidth: 360,
      availHeight: 520,
      scale: 0.866,
      fittedW: 312,
      fittedH: 520,
      leftPressed: false,
      rightPressed: false,
    },
    audio: {
      state: 'suspended',
      unlocked: false,
      bgmPlaying: false,
      audioSessionType: null,
    },
    pwa: {
      currentBuildId: null,
      remoteBuildId: null,
      updatePath: null,
      bannerVisible: false,
    },
    physics: null,
  };
}

describe('debugProbe', () => {
  it('parses ?debug=1 and ?debug=true accurately', () => {
    expect(isDebugQueryEnabled('')).toBe(false);
    expect(isDebugQueryEnabled('?debug=0')).toBe(false);
    expect(isDebugQueryEnabled('?foo=bar')).toBe(false);
    expect(isDebugQueryEnabled('?debug=1')).toBe(true);
    expect(isDebugQueryEnabled('?foo=bar&debug=true')).toBe(true);
  });

  it('exposes read-only snapshot without actions when ?debug=1 is absent', () => {
    const target: { __PINBALL_DEBUG__?: PinballDebugHandle } = {};
    const setTableHeight = vi.fn();
    const dispose = installPinballDebugProbe(makeSnapshot, { setTableHeight }, target, '');

    expect(target.__PINBALL_DEBUG__).toBeDefined();
    expect(target.__PINBALL_DEBUG__?.debugEnabled).toBe(false);
    expect(target.__PINBALL_DEBUG__?.actions).toBeUndefined();

    const snap = target.__PINBALL_DEBUG__!.getSnapshot();
    expect(snap.milestone).toBe('M0');
    expect(snap.viewport.width).toBe(375);
    expect(snap.physics).toBeNull();

    // Mutating returned snapshot must not leak back
    snap.stage.tableHeight = 540;
    expect(target.__PINBALL_DEBUG__!.getSnapshot().stage.tableHeight).toBe(600);

    dispose();
    expect(target.__PINBALL_DEBUG__).toBeUndefined();
  });

  it('exposes gated actions when ?debug=1 is present', () => {
    const target: { __PINBALL_DEBUG__?: PinballDebugHandle } = {};
    const setTableHeight = vi.fn();
    const dispose = installPinballDebugProbe(makeSnapshot, { setTableHeight }, target, '?debug=1');

    expect(target.__PINBALL_DEBUG__?.debugEnabled).toBe(true);
    expect(target.__PINBALL_DEBUG__?.getSnapshot().debugEnabled).toBe(true);
    target.__PINBALL_DEBUG__?.actions?.setTableHeight?.(540);
    expect(setTableHeight).toHaveBeenCalledWith(540);

    dispose();
  });
});
