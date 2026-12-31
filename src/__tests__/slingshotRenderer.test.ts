import { describe, expect, it } from 'vitest';
import type { TableNumber } from '../data/biomes';
import type { MechanicVisualState } from '../engine/mechanics/types';
import { renderSlingshot } from '../engine/renderer/entities/slingshotRenderer';
import { OffscreenGlowCache } from '../engine/renderer/offscreenCache';
import { buildTwinDeckTableLayout } from '../engine/tableBuilder';

interface MockCanvasOps {
  arcCalls: number;
  quadraticCurveCalls: number;
  clipCalls: number;
  ellipseCalls: number;
  strokeCalls: number;
  fillCalls: number;
  usedForbiddenApi: boolean;
}

function createMockContext(): { ctx: CanvasRenderingContext2D; ops: MockCanvasOps } {
  const ops: MockCanvasOps = {
    arcCalls: 0,
    quadraticCurveCalls: 0,
    clipCalls: 0,
    ellipseCalls: 0,
    strokeCalls: 0,
    fillCalls: 0,
    usedForbiddenApi: false,
  };
  const noopGrad = { addColorStop: () => {} };

  const raw: Record<string, unknown> = {
    save: () => {},
    restore: () => {},
    translate: () => {},
    scale: () => {},
    rotate: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {
      ops.arcCalls += 1;
    },
    ellipse: () => {
      ops.ellipseCalls += 1;
    },
    quadraticCurveTo: () => {
      ops.quadraticCurveCalls += 1;
    },
    clip: () => {
      ops.clipCalls += 1;
    },
    fill: () => {
      ops.fillCalls += 1;
    },
    stroke: () => {
      ops.strokeCalls += 1;
    },
    drawImage: () => {},
    createLinearGradient: () => noopGrad,
    createRadialGradient: () => noopGrad,
    setLineDash: () => {
      ops.usedForbiddenApi = true;
    },
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
  };

  Object.defineProperties(raw, {
    shadowBlur: {
      get: () => 0,
      set: () => {
        ops.usedForbiddenApi = true;
      },
    },
    filter: {
      get: () => 'none',
      set: () => {
        ops.usedForbiddenApi = true;
      },
    },
  });

  return { ctx: raw as unknown as CanvasRenderingContext2D, ops };
}

describe('renderSlingshot (Tables 1–5 sculpted cushion art)', () => {
  const allTables: readonly TableNumber[] = [1, 2, 3, 4, 5];

  it('renders smooth rounded arcs and curved cushion contours for both left & right slingshots across Tables 1–5', () => {
    const glowCache = new OffscreenGlowCache();

    for (const tableNumber of allTables) {
      const layout = buildTwinDeckTableLayout(tableNumber);
      expect(layout.slingshots.length).toBeGreaterThanOrEqual(2);

      for (const sling of layout.slingshots) {
        const visual: MechanicVisualState = {
          id: sling.id,
          type: 'slingshot',
          x: (sling.p0.x + sling.p1.x + sling.p2.x) / 3,
          y: (sling.p0.y + sling.p1.y + sling.p2.y) / 3,
          radius: 16,
          pulse: 0,
          lit: false,
          points: [sling.p0, sling.p1, sling.p2],
        };

        const { ctx, ops } = createMockContext();
        renderSlingshot(ctx, visual, glowCache, tableNumber, 0);

        // Must use smooth corner arcs & bowed quadratic curves rather than raw sharp triangle line segments
        expect(ops.arcCalls).toBeGreaterThanOrEqual(18);
        expect(ops.quadraticCurveCalls).toBeGreaterThanOrEqual(12);
        expect(ops.clipCalls).toBe(1);
        expect(ops.usedForbiddenApi).toBe(false);
      }
    }
  });

  it('renders smoothly with active hit pulse and incandescent smoothedPulse without errors across Tables 1–5', () => {
    const glowCache = new OffscreenGlowCache();

    for (const tableNumber of allTables) {
      const layout = buildTwinDeckTableLayout(tableNumber);
      const sling = layout.slingshots[0]!;
      const visual: MechanicVisualState = {
        id: sling.id,
        type: 'slingshot',
        x: (sling.p0.x + sling.p1.x + sling.p2.x) / 3,
        y: (sling.p0.y + sling.p1.y + sling.p2.y) / 3,
        radius: 16,
        pulse: 0.85,
        lit: true,
        points: [sling.p0, sling.p1, sling.p2],
      };

      const { ctx, ops } = createMockContext();
      expect(() => renderSlingshot(ctx, visual, glowCache, tableNumber, 0.92)).not.toThrow();
      expect(ops.usedForbiddenApi).toBe(false);
      expect(ops.fillCalls).toBeGreaterThan(5);
      expect(ops.strokeCalls).toBeGreaterThan(5);
    }
  });

  it('exits gracefully when visual points are missing or fewer than 3', () => {
    const glowCache = new OffscreenGlowCache();
    const { ctx, ops } = createMockContext();
    const visual: MechanicVisualState = {
      id: 'slingshot-empty',
      type: 'slingshot',
      x: 100,
      y: 1100,
      radius: 16,
      pulse: 0,
      lit: false,
      points: [{ x: 78, y: 1096 }],
    };

    expect(() => renderSlingshot(ctx, visual, glowCache, 1)).not.toThrow();
    expect(ops.fillCalls).toBe(0);
    expect(ops.strokeCalls).toBe(0);
  });
});
