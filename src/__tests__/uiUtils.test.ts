import { describe, expect, it } from 'vitest';
import { PLUNGER_PAUSE_GUARD_MS, shouldIgnorePauseDuringPlunger } from '../components/uiUtils';

describe('shouldIgnorePauseDuringPlunger', () => {
  it('ignores pause clicks while plunger dragging is active', () => {
    expect(shouldIgnorePauseDuringPlunger(true, null, 1000)).toBe(true);
    expect(shouldIgnorePauseDuringPlunger(true, 500, 1000)).toBe(true);
  });

  it('ignores pause clicks during the brief post-release guard window', () => {
    const releaseAt = 2000;
    expect(shouldIgnorePauseDuringPlunger(false, releaseAt, releaseAt)).toBe(true);
    expect(
      shouldIgnorePauseDuringPlunger(false, releaseAt, releaseAt + PLUNGER_PAUSE_GUARD_MS - 1),
    ).toBe(true);
  });

  it('allows immediate single-tap pause outside plunger drag and after guard window expires', () => {
    const releaseAt = 2000;
    expect(shouldIgnorePauseDuringPlunger(false, null, 2000)).toBe(false);
    expect(
      shouldIgnorePauseDuringPlunger(false, releaseAt, releaseAt + PLUNGER_PAUSE_GUARD_MS),
    ).toBe(false);
    expect(shouldIgnorePauseDuringPlunger(false, releaseAt, releaseAt + 500)).toBe(false);
  });
});
