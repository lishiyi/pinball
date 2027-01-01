import { describe, expect, it } from 'vitest';
import {
  FLOATING_TEXT_MERGE_WINDOW_SECONDS,
  HudEffectsRenderer,
} from '../engine/renderer/hudEffectsRenderer';
import { TopBannerQueue } from '../game/topBannerQueue';

describe('Floating text merge & vertical staggering + TopBannerQueue single-slot queue', () => {
  it('merges repeated 尖端抽射! floating texts within 0.45s into 1 instance and staggers distinct simultaneous callouts', () => {
    const hud = new HudEffectsRenderer();

    // Trigger 3 rapid flipper tip shots within 0.45s window
    hud.onCombatEvent({
      kind: 'flipper-hit',
      x: 150,
      y: 1180,
      value: 920,
      secondaryValue: 2,
      targetId: 'left',
    });
    hud.update(0.12);
    hud.onCombatEvent({
      kind: 'flipper-hit',
      x: 156,
      y: 1180,
      value: 940,
      secondaryValue: 2,
      targetId: 'right',
    });
    hud.update(0.15);
    hud.onCombatEvent({
      kind: 'flipper-hit',
      x: 152,
      y: 1180,
      value: 960,
      secondaryValue: 2,
      targetId: 'left',
    });

    const merged = hud.getActiveFloatingTexts();
    expect(merged).toHaveLength(1);
    expect(merged[0]!.baseText).toBe('尖端抽射!');
    expect(merged[0]!.count).toBe(3);
    expect(merged[0]!.text).toBe('尖端抽射! ×3');

    // Different callout spawned near the same coordinates staggers vertically instead of overlapping
    hud.onCombatEvent({
      kind: 'breeze-nudge',
      x: 152,
      y: merged[0]!.y + 14,
      value: 0,
      secondaryValue: 0,
      targetId: 'breeze',
    });
    const pair = hud.getActiveFloatingTexts();
    expect(pair).toHaveLength(2);
    expect(Math.abs(pair[0]!.y - pair[1]!.y)).toBeGreaterThanOrEqual(18);

    // After merge window expires (> 0.45s), a fresh 尖端抽射! spawns cleanly without inflating old count
    hud.update(FLOATING_TEXT_MERGE_WINDOW_SECONDS + 0.05);
    hud.onCombatEvent({
      kind: 'flipper-hit',
      x: 150,
      y: 1180,
      value: 900,
      secondaryValue: 2,
      targetId: 'left',
    });
    const afterWindow = hud.getActiveFloatingTexts().filter((t) => t.baseText === '尖端抽射!');
    expect(afterWindow.some((t) => t.count === 1 && t.text === '尖端抽射!')).toBe(true);
  });

  it('queues top banners strictly one-at-a-time, deduplicates identical text, preempts with high priority, and dequeues FIFO', () => {
    const queue = new TopBannerQueue();

    queue.enqueue('tip-1', '触发连弩压力板！', { durationMs: 2000 });
    queue.enqueue('tip-2', '封印宝箱出现！', { durationMs: 2000 });
    // Duplicate text must not enqueue a second copy
    queue.enqueue('tip-2-dup', '封印宝箱出现！', { durationMs: 2000 });

    expect(queue.getActive()?.text).toBe('触发连弩压力板！');
    expect(queue.getPendingCount()).toBe(1);

    // Advance 1000ms: still showing first banner only
    queue.advance(1000);
    expect(queue.getActive()?.text).toBe('触发连弩压力板！');
    expect(queue.getPendingCount()).toBe(1);

    // Advance another 1100ms: first expires and second dequeues automatically
    queue.advance(1100);
    expect(queue.getActive()?.text).toBe('封印宝箱出现！');
    expect(queue.getPendingCount()).toBe(0);

    // High-priority alert preempts normal active banner immediately
    queue.enqueue('urgent', '⚡ 队长必杀蓄满！', { priority: 'high', durationMs: 1800 });
    expect(queue.getActive()?.id).toBe('urgent');

    // After duration elapses, queue empties cleanly
    queue.advance(1900);
    expect(queue.getActive()).toBeNull();
    expect(queue.getPendingCount()).toBe(0);
  });

  it('does not spawn world-space floating texts for diverter-open or dungeon-chest-spawn (routed via single-slot top banner queue)', () => {
    const hud = new HudEffectsRenderer();
    hud.onCombatEvent({
      kind: 'diverter-open',
      x: 112,
      y: 42,
      value: 1,
      secondaryValue: 2,
      targetId: 'diverter',
    });
    hud.onCombatEvent({
      kind: 'dungeon-chest-spawn',
      x: 166,
      y: 896,
      value: 3,
      secondaryValue: 0,
      targetId: 'chest',
    });
    expect(hud.getActiveFloatingTexts()).toHaveLength(0);
  });
});
