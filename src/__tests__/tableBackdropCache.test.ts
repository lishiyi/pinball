import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { TableNumber } from '../data/biomes';
import { buildTableStageEncounter } from '../data/encounters';
import { spawnExtraBall } from '../engine/physics';
import { renderPinballFrame } from '../engine/renderer/canvasRenderer';
import { getMasterMatrixSlots, renderRollover } from '../engine/renderer/entityRenderer';
import { HudEffectsRenderer } from '../engine/renderer/hudEffectsRenderer';
import {
  drawAdditiveGlow,
  type OffscreenCanvasLike,
  OffscreenGlowCache,
} from '../engine/renderer/offscreenCache';
import {
  renderOverpassLayer,
  renderPlayfieldGlassGlare,
  TableRealismState,
} from '../engine/renderer/realismEffects';
import { getTableArtConfig, TABLE_ART_MANIFEST } from '../engine/renderer/tableArtManifest';
import {
  MAX_BACKDROP_ENTRIES,
  renderStaticTableBackdrop,
  TableBackdropCache,
} from '../engine/renderer/tableBackdropCache';
import { MicroTextureCache } from '../engine/renderer/tableRealismBackdrop';
import { buildTwinDeckTableLayout } from '../engine/tableBuilder';
import { createRoomSimulation, markMasterBadge } from '../engine/tableSimulation';

function createMock2dContext(): {
  ctx: CanvasRenderingContext2D;
  calls: Record<string, number>;
} {
  const calls: Record<string, number> = {};
  const count = (name: string) => {
    calls[name] = (calls[name] ?? 0) + 1;
  };
  const noopGrad = {
    addColorStop: () => {},
  };

  const ctx = {
    save: () => count('save'),
    restore: () => count('restore'),
    translate: () => count('translate'),
    rotate: () => count('rotate'),
    scale: () => count('scale'),
    setTransform: () => count('setTransform'),
    beginPath: () => count('beginPath'),
    closePath: () => count('closePath'),
    moveTo: () => count('moveTo'),
    lineTo: () => count('lineTo'),
    quadraticCurveTo: () => count('quadraticCurveTo'),
    bezierCurveTo: () => count('bezierCurveTo'),
    arc: () => count('arc'),
    ellipse: () => count('ellipse'),
    rect: () => count('rect'),
    roundRect: () => count('roundRect'),
    clip: () => count('clip'),
    fill: () => count('fill'),
    stroke: () => count('stroke'),
    fillRect: () => count('fillRect'),
    strokeRect: () => count('strokeRect'),
    clearRect: () => count('clearRect'),
    fillText: () => count('fillText'),
    strokeText: () => count('strokeText'),
    drawImage: () => count('drawImage'),
    setLineDash: () => count('setLineDash'),
    createLinearGradient: () => {
      count('createLinearGradient');
      return noopGrad;
    },
    createRadialGradient: () => {
      count('createRadialGradient');
      return noopGrad;
    },
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
  } as unknown as CanvasRenderingContext2D;

  return { ctx, calls };
}

describe('TableBackdropCache & 3-table canvas renderer', () => {
  it('caches static backdrops by (tableNumber, dpr), clamps DPR at 2, and rebuilds on change', () => {
    const allocated: { width: number; height: number }[] = [];
    const factory = vi.fn((width: number, height: number): OffscreenCanvasLike => {
      allocated.push({ width, height });
      const { ctx } = createMock2dContext();
      return {
        width,
        height,
        getContext: () => ctx,
      };
    });

    const cache = new TableBackdropCache(factory);
    const layout1 = buildTwinDeckTableLayout(1);
    const layout2 = buildTwinDeckTableLayout(2);
    const layout3 = buildTwinDeckTableLayout(3);

    // First bake for Table 1 @ DPR 1
    const first = cache.getBackdrop(layout1, 1);
    expect(first).not.toBeNull();
    expect(allocated).toHaveLength(1);
    expect(allocated[0]).toEqual({ width: layout1.width, height: layout1.worldHeight });
    expect(cache.getMissCount()).toBe(1);
    expect(cache.getHitCount()).toBe(0);

    // Repeat call hits cache with zero extra allocation
    const second = cache.getBackdrop(layout1, 1);
    expect(second).toBe(first);
    expect(allocated).toHaveLength(1);
    expect(cache.getHitCount()).toBe(1);

    // Switching DPR from 1 -> 2 rebuilds at 2x resolution
    const hiDpr = cache.getBackdrop(layout1, 2);
    expect(hiDpr).not.toBe(first);
    expect(allocated).toHaveLength(2);
    expect(allocated[1]).toEqual({ width: layout1.width * 2, height: layout1.worldHeight * 2 });

    // DPR > 2 clamps cleanly to 2 and reuses cached DPR=2 backdrop
    const clampedDpr = cache.getBackdrop(layout1, 3);
    expect(clampedDpr).toBe(hiDpr);
    expect(allocated).toHaveLength(2);

    // Switching tableNumber 1 -> 2 -> 3 rebuilds distinct entries and evicts oldest at cap=2
    expect(MAX_BACKDROP_ENTRIES).toBe(2);
    const t2 = cache.getBackdrop(layout2, 2);
    expect(t2).not.toBe(hiDpr);
    expect(cache.getEntryCount()).toBe(2);
    // Oldest entry (first, Table 1 @ DPR 1) was evicted and its bitmap dimensions zeroed
    expect(first?.width).toBe(0);
    expect(first?.height).toBe(0);
    expect(hiDpr?.width).toBe(layout1.width * 2);

    const t3 = cache.getBackdrop(layout3, 2);
    expect(t3).not.toBe(t2);
    expect(cache.getEntryCount()).toBe(2);
    expect(allocated).toHaveLength(4);
    // Second oldest entry (hiDpr, Table 1 @ DPR 2) was evicted and zeroed
    expect(hiDpr?.width).toBe(0);
    expect(hiDpr?.height).toBe(0);

    // clear() zeroes all remaining cached canvases and resets entry count
    cache.clear();
    expect(cache.getEntryCount()).toBe(0);
    expect(t2?.width).toBe(0);
    expect(t2?.height).toBe(0);
    expect(t3?.width).toBe(0);
    expect(t3?.height).toBe(0);
  });

  it('gracefully degrades in headless/no-DOM environments when canvas factory returns null', () => {
    const cache = new TableBackdropCache(() => null);
    for (const tableNumber of [1, 2, 3] as const) {
      const layout = buildTwinDeckTableLayout(tableNumber);
      const { ctx, calls } = createMock2dContext();
      const usedCache = cache.drawBackdrop(ctx, layout, 2);
      expect(usedCache).toBe(false);
      expect(calls.fillRect).toBeGreaterThan(0);
      expect(calls.stroke).toBeGreaterThan(0);
      expect(calls.setLineDash ?? 0).toBe(0);
    }
  });

  it('renders full frames for Tables 1, 2, and 3 without errors or setLineDash calls', () => {
    const createMockCanvas = (width: number, height: number): OffscreenCanvasLike => {
      const { ctx } = createMock2dContext();
      return { width, height, getContext: () => ctx };
    };
    const glowCache = new OffscreenGlowCache(createMockCanvas);
    const backdropCache = new TableBackdropCache(createMockCanvas);

    for (const tableNumber of [1, 2, 3, 4] as readonly TableNumber[]) {
      const sim = createRoomSimulation(640, 12345 + tableNumber, {
        tableNumber,
        wireframe: true,
      });
      // Populate dynamic visual states (ball trail, plunger charge, combo shot, bubble shield,
      // plus dungeon gimmicks: curse tiles, sealed chest, enchant, frozen enemy, prism/anvil)
      sim.ballTrail.push({ x: 160, y: 920 }, { x: 164, y: 900 }, { x: 168, y: 880 });
      sim.world.plunger.charge = 0.72;
      sim.world.ball.bubbleShieldTimer = 4;
      sim.ballEnchantTimer = 6.5;
      sim.ballEnchantKind =
        tableNumber === 2
          ? 'frost-prism'
          : tableNumber === 3
            ? 'starfall'
            : tableNumber === 4
              ? 'molten-hammer'
              : 'venom-fire';
      if (tableNumber === 4) {
        sim.temperedBallTimer = 2.0;
        sim.forgeAnvilHeat = 2;
        sim.forgeAnvil?.setHeat(2);
      }
      sim.curseTiles.push({
        id: 'test-curse',
        deck: 'lower',
        x: 166,
        y: 856,
        radius: 22,
        ttl: 2.2,
        maxTtl: 8,
        casterId: sim.enemies[0]?.id ?? 'enemy-0',
        dispelled: false,
        collider: {
          kind: 'circle',
          id: 'test-curse',
          tag: 'curse-tile',
          x: 166,
          y: 856,
          radius: 22,
          restitution: 0,
          isSensor: true,
        },
      });
      sim.dungeonChest = {
        id: 'test-chest',
        x: 166,
        y: 412,
        radius: 15,
        locks: 2,
        maxLocks: 3,
        hitCooldown: 0,
        pulse: 0.4,
        collider: {
          kind: 'circle',
          id: 'test-chest',
          tag: 'dungeon-chest',
          x: 166,
          y: 412,
          radius: 15,
          restitution: 0.9,
        },
      };
      sim.arcProjectiles.push({
        startX: 166,
        startY: 412,
        ctrlX: 240,
        ctrlY: 310,
        endX: 300,
        endY: 260,
        elapsed: 0.08,
        duration: 0.24,
        style:
          tableNumber === 2
            ? 'crystal-shard'
            : tableNumber === 3
              ? 'star-meteor'
              : tableNumber === 4
                ? 'molten-slag'
                : 'spore',
      });
      sim.resonanceWaves.push({
        x: 166,
        y: 412,
        maxRadius: 125,
        elapsed: 0.1,
        duration: 0.36,
        color: '#38bdf8',
        accentColor: '#e0f2fe',
      });
      if (tableNumber === 2) {
        sim.frostArcs.push({
          points: [
            { x: 166, y: 412 },
            { x: 190, y: 398 },
            { x: 215, y: 390 },
            { x: 238, y: 372 },
            { x: 260, y: 360 },
          ],
          elapsed: 0.06,
          duration: 0.22,
        });
      }
      sim.pendingWaveSpawns = buildTableStageEncounter(tableNumber, 2, 0);
      sim.waveTransitionTimer = 0.9;
      sim.waveBannerText = '✨ 第 1 波清除 · 精英来袭！';
      if (sim.enemies[0]) {
        sim.enemies[0].freezeTimer = 1.5;
      }
      sim.lockedCaptureTargetId = sim.enemies[0]?.id ?? null;
      sim.comboShotTarget = {
        target: 'center-pad',
        timer: 4,
        maxTimer: 8,
        chainCount: 2,
      };

      const effects = new HudEffectsRenderer();
      const { ctx, calls } = createMock2dContext();
      const fakeSprite = {} as unknown as CanvasImageSource;

      // Render once with sprite lookup (exercises WebP sticker sealed chest path)
      expect(() =>
        renderPinballFrame(
          ctx,
          sim,
          glowCache,
          effects,
          360,
          640,
          2,
          () => fakeSprite,
          backdropCache,
        ),
      ).not.toThrow();

      // Render again without sprite lookup (exercises Canvas 2D miniature fallback path)
      expect(() =>
        renderPinballFrame(ctx, sim, glowCache, effects, 360, 640, 2, undefined, backdropCache),
      ).not.toThrow();

      expect(calls.drawImage).toBeGreaterThan(0);
      expect(calls.setLineDash ?? 0).toBe(0);

      // Also verify direct renderStaticTableBackdrop for each table
      const direct = createMock2dContext();
      expect(() => renderStaticTableBackdrop(direct.ctx, sim.layout)).not.toThrow();
      expect(direct.calls.setLineDash ?? 0).toBe(0);
    }
  });

  it('ships 5 table-themed sealed dungeon chest WebP sticker sprites under 105 KB combined', () => {
    let totalBytes = 0;
    for (const tableNumber of [1, 2, 3, 4, 5] as readonly TableNumber[]) {
      const spritePath = join(
        resolve(process.cwd()),
        'public',
        'assets',
        'props',
        `sealed_chest_t${tableNumber}.webp`,
      );
      expect(existsSync(spritePath), `Missing prop sprite ${spritePath}`).toBe(true);
      const size = statSync(spritePath).size;
      expect(size).toBeGreaterThan(1024);
      expect(size).toBeLessThan(25 * 1024);
      totalBytes += size;
    }
    expect(totalBytes).toBeLessThan(105 * 1024);
  });

  it('keeps src/engine/renderer/ completely free of shadowBlur, ctx.filter, and setLineDash calls', () => {
    const rendererDir = join(resolve(process.cwd()), 'src', 'engine', 'renderer');
    const files = readdirSync(rendererDir).filter((f) => /\.(ts|tsx)$/.test(f));
    const violations: string[] = [];

    for (const file of files) {
      const source = readFileSync(join(rendererDir, file), 'utf8');
      const codeOnly = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      if (/\bshadowBlur\b/.test(codeOnly)) {
        violations.push(`${file} contains shadowBlur`);
      }
      if (/\bctx\.filter\b/.test(codeOnly)) {
        violations.push(`${file} contains ctx.filter`);
      }
      if (/\bsetLineDash\b/.test(codeOnly)) {
        violations.push(`${file} contains setLineDash`);
      }
    }

    expect(violations).toEqual([]);
  });

  it('keeps top-lane star rollovers strictly circular across lit and pulse states', () => {
    const glowCache = new OffscreenGlowCache(
      (width: number, height: number): OffscreenCanvasLike => {
        const { ctx } = createMock2dContext();
        return { width, height, getContext: () => ctx };
      },
    );
    for (const state of [
      { lit: false, pulse: 0 },
      { lit: true, pulse: 0.45 },
      { lit: true, pulse: 0.72 },
      { lit: true, pulse: 1 },
    ]) {
      const { ctx, calls } = createMock2dContext();
      const scales: Array<[number, number]> = [];
      ctx.scale = (sx: number, sy: number) => {
        scales.push([sx, sy]);
      };

      renderRollover(
        ctx,
        {
          id: 'rollover-top-0',
          type: 'rollover',
          x: 112,
          y: 120,
          radius: 13,
          lit: state.lit,
          pulse: state.pulse,
          label: '★',
        },
        glowCache,
      );

      expect(calls.ellipse ?? 0).toBe(0);
      for (const [sx, sy] of scales) {
        expect(sx).toBeCloseTo(sy, 6);
      }
    }
  });

  it('suppresses top upper-deck guide when capture hint is active and offsets enchant plaque below it', () => {
    const glowCache = new OffscreenGlowCache(
      (width: number, height: number): OffscreenCanvasLike => {
        const { ctx } = createMock2dContext();
        return { width, height, getContext: () => ctx };
      },
    );
    const backdropCache = new TableBackdropCache(
      (width: number, height: number): OffscreenCanvasLike => {
        const { ctx } = createMock2dContext();
        return { width, height, getContext: () => ctx };
      },
    );
    const effects = new HudEffectsRenderer();

    const sim = createRoomSimulation(600, 1337, {
      roomType: 'normal',
      tableNumber: 1,
      stage: 1,
      floor: 1,
    });
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.camera.activeDeck = 'lower';
    for (const enemy of sim.enemies) {
      enemy.alive = enemy.deck === 'upper';
    }
    sim.ballEnchantKind = 'venom-fire';
    sim.ballEnchantTimer = 5;
    sim.ballEnchantMaxDuration = 10;

    const captureDrawnText = (): Array<{ text: string; x: number; y: number }> => {
      const drawn: Array<{ text: string; x: number; y: number }> = [];
      const { ctx } = createMock2dContext();
      ctx.fillText = (text: string, x: number, y: number) => {
        drawn.push({ text, x, y });
      };
      renderPinballFrame(ctx, sim, glowCache, effects, 360, 640, 2, undefined, backdropCache);
      return drawn;
    };

    // 1. With capture ring active: top upper-deck guide must be suppressed so DOM capture hint owns slot 1,
    //    while enchant plaque stays pushed down below slot 1 (y >= 34).
    const upperTarget = sim.enemies.find((e) => e.deck === 'upper' && e.alive);
    expect(upperTarget).toBeDefined();
    sim.lockedCaptureTargetId = upperTarget!.id;
    const withCapture = captureDrawnText();
    expect(withCapture.some((t) => t.text.includes('目标在上层'))).toBe(false);
    const enchantWithCapture = withCapture.find((t) => t.text.includes('毒火附魔'));
    expect(enchantWithCapture).toBeDefined();
    expect(enchantWithCapture!.y).toBeGreaterThanOrEqual(34);

    // 2. Even on upper deck with capture ring active, enchant plaque must stay offset below DOM capture hint.
    sim.camera.activeDeck = 'upper';
    const upperDeckWithCapture = captureDrawnText();
    const enchantUpperCapture = upperDeckWithCapture.find((t) => t.text.includes('毒火附魔'));
    expect(enchantUpperCapture).toBeDefined();
    expect(enchantUpperCapture!.y).toBeGreaterThanOrEqual(34);

    // 3. Without capture ring (back on lower deck, only upper enemies alive): upper-deck guide renders cleanly.
    sim.camera.activeDeck = 'lower';
    sim.lockedCaptureTargetId = null;
    const withoutCapture = captureDrawnText();
    expect(withoutCapture.some((t) => t.text.includes('目标在上层'))).toBe(true);
    const enchantWithGuide = withoutCapture.find((t) => t.text.includes('毒火附魔'));
    expect(enchantWithGuide).toBeDefined();
    expect(enchantWithGuide!.y).toBeGreaterThanOrEqual(34);
  });

  it('bakes deterministic 64x64 micro-textures across all 4 tables and gracefully degrades without DOM ImageData/Pattern', () => {
    let putImageDataCalls = 0;
    let createPatternCalls = 0;

    const createPatternCapableCanvas = (width: number, height: number): OffscreenCanvasLike => {
      const { ctx } = createMock2dContext();
      const extended = ctx as unknown as Record<string, unknown>;
      extended.createImageData = (w: number, h: number) => ({
        width: w,
        height: h,
        data: new Uint8ClampedArray(w * h * 4),
      });
      extended.putImageData = () => {
        putImageDataCalls += 1;
      };
      extended.createPattern = () => {
        createPatternCalls += 1;
        return {} as CanvasPattern;
      };
      return { width, height, getContext: () => ctx };
    };

    const textureCache = new MicroTextureCache(createPatternCapableCanvas);
    const backdropCache = new TableBackdropCache(
      createPatternCapableCanvas,
      createPatternCapableCanvas,
    );

    for (const tableNumber of [1, 2, 3, 4] as readonly TableNumber[]) {
      const layout = buildTwinDeckTableLayout(tableNumber);
      const tile = textureCache.getTile(tableNumber);
      expect(tile).not.toBeNull();
      expect(tile?.width).toBe(64);
      expect(tile?.height).toBe(64);
      // Repeated lookup hits cache without re-running putImageData
      expect(textureCache.getTile(tableNumber)).toBe(tile);

      const { ctx } = createMock2dContext();
      (ctx as unknown as Record<string, unknown>).createPattern = () => {
        createPatternCalls += 1;
        return {} as CanvasPattern;
      };
      expect(() => renderStaticTableBackdrop(ctx, layout, textureCache)).not.toThrow();
      expect(backdropCache.getBackdrop(layout, 1)).not.toBeNull();
    }

    expect(textureCache.getEntryCount()).toBe(4);
    expect(putImageDataCalls).toBe(8); // 4 from standalone textureCache + 4 from backdropCache
    expect(createPatternCalls).toBeGreaterThanOrEqual(8);

    textureCache.clear();
    expect(textureCache.getEntryCount()).toBe(0);
    backdropCache.clear();

    // Headless/no-DOM graceful degradation (null factory + no createPattern)
    const nullTextureCache = new MicroTextureCache(() => null);
    for (const tableNumber of [1, 2, 3, 4] as readonly TableNumber[]) {
      const layout = buildTwinDeckTableLayout(tableNumber);
      const { ctx } = createMock2dContext();
      expect(nullTextureCache.getTile(tableNumber)).toBeNull();
      expect(() => renderStaticTableBackdrop(ctx, layout, nullTextureCache)).not.toThrow();
    }
  });

  it('supports pre-baked 64x64 additive glow sprites, incandescent decay, GI ball reflections, overpass & parallax glass across all 4 tables', () => {
    const createMockCanvas = (width: number, height: number): OffscreenCanvasLike => {
      const { ctx } = createMock2dContext();
      return { width, height, getContext: () => ctx };
    };
    const glowCache = new OffscreenGlowCache(createMockCanvas);
    const soft = glowCache.getSoftGlowSprite('#5bd1a4');
    expect(soft).not.toBeNull();
    expect(soft?.width).toBe(64);
    expect(soft?.height).toBe(64);
    expect(glowCache.getSoftGlowSprite('#5bd1a4')).toBe(soft);

    const { ctx: additiveCtx, calls: additiveCalls } = createMock2dContext();
    const compositeOps: string[] = [];
    Object.defineProperty(additiveCtx, 'globalCompositeOperation', {
      set(val: string) {
        compositeOps.push(val);
      },
      get() {
        return compositeOps[compositeOps.length - 1] ?? 'source-over';
      },
    });
    drawAdditiveGlow(additiveCtx, glowCache, 120, 240, '#ffbe55', 42, 0.22);
    expect(compositeOps).toContain('lighter');
    expect(additiveCalls.drawImage).toBe(1);

    // Incandescent decay (~100ms), GI ball reflections, and launch one-way gate spring swing
    const realism = new TableRealismState();
    const sim = createRoomSimulation(640, 2026, { tableNumber: 2 });
    sim.elapsedSeconds = 1.0;
    realism.beginFrame(sim, glowCache);
    expect(realism.sampleIncandescent('lamp-1', 1)).toBeCloseTo(1, 5);

    // 50ms after turning off: should still hold warm incandescent afterglow
    sim.elapsedSeconds = 1.05;
    realism.beginFrame(sim, glowCache);
    const after50ms = realism.sampleIncandescent('lamp-1', 0);
    expect(after50ms).toBeGreaterThan(0.45);
    expect(after50ms).toBeLessThan(0.8);

    // 600ms later: smoothly settled near 0
    for (let step = 0; step < 12; step += 1) {
      sim.elapsedSeconds += 0.05;
      realism.beginFrame(sim, glowCache);
      realism.sampleIncandescent('lamp-1', 0);
    }
    expect(realism.sampleIncandescent('lamp-1', 0)).toBeLessThan(0.02);

    // GI light registration -> ball ambient reflection sampling
    realism.registerLight(160, 820, '#ff8c2e', 90, 0.9);
    const nearSample = realism.sampleBallAmbientLight(170, 825);
    expect(nearSample.color).toBe('#ff8c2e');
    expect(nearSample.strength).toBeGreaterThan(0.5);
    const farSample = realism.sampleBallAmbientLight(20, 120);
    expect(farSample.strength).toBe(0);

    // Visual launch one-way gate deflection when ball exits launch lane (zero physics mutation)
    const gateBefore = { ...sim.layout.oneWayGate };
    sim.world.ball.x = sim.layout.oneWayGate.ax - 4;
    sim.world.ball.y = (sim.layout.oneWayGate.ay + sim.layout.oneWayGate.by) * 0.5;
    sim.world.ball.vx = -220;
    sim.world.ball.vy = -140;
    sim.world.ball.respawnTimer = 0;
    sim.elapsedSeconds += 0.016;
    realism.beginFrame(sim, glowCache);
    expect(realism.getLaunchGateAngle()).toBeLessThan(0);
    expect(sim.layout.oneWayGate).toEqual(gateBefore);

    // Render overpass & parallax glass glare cleanly across all 5 tables and camera positions
    for (const tableNumber of [1, 2, 3, 4, 5] as readonly TableNumber[]) {
      const tSim = createRoomSimulation(640, 999 + tableNumber, { tableNumber });
      const { ctx, calls } = createMock2dContext();
      tSim.camera.cameraY = 0;
      expect(() => renderOverpassLayer(ctx, tSim, realism)).not.toThrow();
      expect(() => renderPlayfieldGlassGlare(ctx, tSim)).not.toThrow();
      tSim.camera.cameraY = 640;
      expect(() => renderPlayfieldGlassGlare(ctx, tSim)).not.toThrow();
      expect(calls.setLineDash ?? 0).toBe(0);
    }
  });

  it('caches 4-table rampUnderLayer & rampOverLayer pairs, reuses hits, zeroes VRAM on eviction/clear, and renders elevated balls cleanly', () => {
    const created: { width: number; height: number }[] = [];
    const factory = vi.fn((width: number, height: number): OffscreenCanvasLike => {
      created.push({ width, height });
      const { ctx } = createMock2dContext();
      return { width, height, getContext: () => ctx };
    });

    const cache = new TableBackdropCache(factory);
    const layouts = ([1, 2, 3, 4] as const).map((t) => buildTwinDeckTableLayout(t));

    // Bake Table 1 ramp layers @ DPR 2 (2 canvases: under + over)
    const p1 = cache.getRampLayers(layouts[0]!, 2);
    expect(p1).not.toBeNull();
    expect(cache.getRampEntryCount()).toBe(1);
    expect(cache.getRampMissCount()).toBe(1);
    expect(cache.getRampHitCount()).toBe(0);
    expect(created).toHaveLength(2);
    expect(p1!.under.width).toBe(layouts[0]!.width * 2);
    expect(p1!.under.height).toBe(640 * 2);
    expect(p1!.over.width).toBe(layouts[0]!.width * 2);

    // Repeat access reuses cached pair with zero new allocations
    const p1Again = cache.getRampLayers(layouts[0]!, 2);
    expect(p1Again).toBe(p1);
    expect(cache.getRampHitCount()).toBe(1);
    expect(created).toHaveLength(2);

    // Bake Table 2 (fits within MAX_BACKDROP_ENTRIES = 2)
    const p2 = cache.getRampLayers(layouts[1]!, 2);
    expect(p2).not.toBeNull();
    expect(cache.getRampEntryCount()).toBe(MAX_BACKDROP_ENTRIES);
    expect(p1!.under.width).toBeGreaterThan(0);

    // Bake Table 3 -> evicts Table 1 and zeroes both under & over dimensions
    const p3 = cache.getRampLayers(layouts[2]!, 2);
    expect(p3).not.toBeNull();
    expect(cache.getRampEntryCount()).toBe(MAX_BACKDROP_ENTRIES);
    expect(p1!.under.width).toBe(0);
    expect(p1!.under.height).toBe(0);
    expect(p1!.over.width).toBe(0);
    expect(p1!.over.height).toBe(0);

    // Bake Table 4 -> evicts Table 2 and zeroes its dimensions
    const p4 = cache.getRampLayers(layouts[3]!, 2);
    expect(p4).not.toBeNull();
    expect(p2!.under.width).toBe(0);
    expect(p2!.over.height).toBe(0);

    // Render full pinball frames with an elevated ball + Ramp Surge across all 4 tables
    const glowCache = new OffscreenGlowCache(factory);
    for (const tbl of [1, 2, 3, 4] as readonly TableNumber[]) {
      const sim = createRoomSimulation(640, 8800 + tbl, { tableNumber: tbl });
      const ramp = sim.layout.elevatedRamps![0]!;
      const mid = ramp.lut[Math.floor(ramp.lut.length / 2)]!;
      sim.world.ball.inLaunchLane = false;
      sim.world.ball.atPlungerRest = false;
      sim.world.ball.elevation = 'elevated';
      sim.world.ball.rampZ = mid.z;
      sim.world.ball.x = mid.x;
      sim.world.ball.y = mid.y;
      sim.world.ball.rampRide = { rampId: ramp.id, distance: mid.s, speed: 620 };
      sim.rampComboCount = 2;
      sim.rampSurgeTimer = 3.2;
      sim.rampSurgeBonus = 0.3;
      sim.rampEntryFlashTimer = 0.18;

      const { ctx, calls } = createMock2dContext();
      const effects = new HudEffectsRenderer();
      expect(() =>
        renderPinballFrame(ctx, sim, glowCache, effects, 360, 640, 2, undefined, cache),
      ).not.toThrow();
      expect(calls.setLineDash ?? 0).toBe(0);

      // DOM-less direct-render fallback (no offscreen canvas factory available)
      const domlessCache = new TableBackdropCache(() => null);
      const { ctx: domlessCtx, calls: domlessCalls } = createMock2dContext();
      expect(() =>
        renderPinballFrame(
          domlessCtx,
          sim,
          glowCache,
          effects,
          360,
          640,
          2,
          undefined,
          domlessCache,
        ),
      ).not.toThrow();
      expect(domlessCalls.setLineDash ?? 0).toBe(0);
    }

    // clear() zeroes all remaining ramp canvases and resets counters
    cache.clear();
    expect(cache.getRampEntryCount()).toBe(0);
    expect(p3!.under.width).toBe(0);
    expect(p3!.over.height).toBe(0);
    expect(p4!.under.width).toBe(0);
    expect(p4!.over.height).toBe(0);
  });

  it('renders upgraded traps, Table 4 Forge gimmicks, dungeon objects, and stacked ball buffs across all 4 tables (DOM & DOM-less)', () => {
    const factory = (width: number, height: number): OffscreenCanvasLike => {
      const { ctx } = createMock2dContext();
      return { width, height, getContext: () => ctx };
    };
    const dummyCollider = <
      T extends 'curse-tile' | 'dungeon-chest' | 'echo-bumper' | 'pickup-mote',
    >(
      id: string,
      x: number,
      y: number,
      radius: number,
      tag: T,
    ) => ({
      kind: 'circle' as const,
      id,
      tag,
      x,
      y,
      radius,
      restitution: 0.8,
      active: true,
    });

    const backdropCache = new TableBackdropCache(factory);
    const glowCache = new OffscreenGlowCache(factory);

    for (const tbl of [1, 2, 3, 4] as readonly TableNumber[]) {
      const sim = createRoomSimulation(640, 9100 + tbl, { tableNumber: tbl });
      sim.elapsedSeconds = 4.25;
      sim.waveTransitionTimer = 0.9;
      sim.pendingWaveSpawns = [
        {
          creatureId: 'slime_green',
          x: 166,
          y: 260,
          deck: 'upper',
          radius: 16,
          maxHp: 30,
          attackDamage: 5,
          chargeDuration: 8,
          capturable: true,
          isBoss: tbl === 4,
          isElite: tbl === 2,
        },
      ];

      // Active Curse Tiles (normal & <=2s critical)
      sim.curseTiles.push(
        {
          id: `curse-normal-${tbl}`,
          casterId: 'e1',
          x: 120,
          y: 340,
          radius: 22,
          deck: 'upper',
          ttl: 5.5,
          maxTtl: 8,
          dispelled: false,
          collider: dummyCollider(`curse-normal-${tbl}`, 120, 340, 22, 'curse-tile'),
        },
        {
          id: `curse-urgent-${tbl}`,
          casterId: 'e2',
          x: 215,
          y: 340,
          radius: 22,
          deck: 'upper',
          ttl: 1.4,
          maxTtl: 8,
          dispelled: false,
          collider: dummyCollider(`curse-urgent-${tbl}`, 215, 340, 22, 'curse-tile'),
        },
      );

      // Sealed Dungeon Chest, Echo Bumper & Pickup Mote
      sim.dungeonChest = {
        id: `chest-${tbl}`,
        x: 166,
        y: 410,
        radius: 15,
        locks: tbl === 4 ? 1 : ((4 - tbl) as 1 | 2 | 3),
        maxLocks: 3,
        hitCooldown: 0,
        pulse: 0.4,
        collider: dummyCollider(`chest-${tbl}`, 166, 410, 15, 'dungeon-chest'),
      };
      sim.echoBumpers.push({
        id: `echo-${tbl}`,
        x: 145,
        y: 300,
        radius: 12,
        hits: 1,
        maxHits: 3,
        ttl: 5.2,
        maxTtl: 10,
        hitCooldown: 0,
        pulse: 0.35,
        collider: dummyCollider(`echo-${tbl}`, 145, 300, 12, 'echo-bumper'),
      });
      sim.pickupMotes.push({
        id: `mote-${tbl}`,
        x: 188,
        y: 305,
        radius: 15,
        visualRadius: 6,
        ttl: 4.5,
        maxTtl: 8,
        phase: 0.8,
        collected: false,
        collider: dummyCollider(`mote-${tbl}`, 188, 305, 15, 'pickup-mote'),
      });

      // Stacked ball status buffs + Table 4 Forge Anvil heat 2 + active bellows boost
      sim.world.ball.inLaunchLane = false;
      sim.world.ball.atPlungerRest = false;
      sim.world.ball.x = 166;
      sim.world.ball.y = 920;
      sim.world.ball.bubbleShieldTimer = 4.0;
      sim.ballEnchantTimer = 6.0;
      sim.ballEnchantKind =
        tbl === 2
          ? 'frost-prism'
          : tbl === 3
            ? 'starfall'
            : tbl === 4
              ? 'molten-hammer'
              : 'venom-fire';
      sim.temperedBallTimer = 2.0;
      sim.rampSurgeTimer = 3.0;
      sim.divertedStrikeTimer = 3.0;
      sim.bellowsBoostTimer = tbl === 4 ? 4.5 : 0;
      if (sim.forgeAnvil) {
        sim.forgeAnvilHeat = 2;
        sim.forgeAnvil.setHeat(2);
      }

      const effects = new HudEffectsRenderer();
      effects.onCombatEvent(
        {
          kind: 'pressure-plate-trigger',
          x: 166,
          y: 360,
          value: 12,
          secondaryValue: 2,
          targetId: 'pressure-plate-upper',
        },
        tbl,
      );
      effects.onCombatEvent(
        {
          kind: 'curse-tile-dispel',
          x: 120,
          y: 340,
          value: 18,
          secondaryValue: 1,
          targetId: 'e1',
        },
        tbl,
      );
      effects.onCombatEvent(
        {
          kind: 'forge-anvil-slam',
          x: 166,
          y: 390,
          value: 24,
          secondaryValue: 2,
          targetId: 'forge-anvil',
        },
        tbl,
      );
      effects.onCombatEvent(
        {
          kind: 'prism-laser-fire',
          x: 166,
          y: 380,
          value: 2,
          secondaryValue: 1,
          targetId: 'prism-turret',
        },
        tbl,
      );
      // Exercise high-value lane highlights, Boss progress ring, Camp Prep states, Skill Shot arrow, and Pet Ball Save insert
      sim.waveIndex = 2;
      sim.rampComboCount = 2;
      sim.rampComboTimer = 4;
      sim.comboShotTarget.target = 'left-orbit';
      sim.comboShotTarget.timer = 4;
      sim.ballEnchantTimer = 5;
      sim.campPrepBuffTimer = 5;
      sim.skillShot.active = true;
      sim.skillShot.flashTimer = 0.6;
      if (sim.vaultState) {
        sim.vaultState.gateOpen = true;
        sim.vaultState.lockedCount = 1;
        sim.vaultState.ballSaverTimer = 3.5;
      }

      // Exercise Camp Prep cooldown ring state + full-HP ready state + pet rescue events
      sim.hp = sim.maxHp;
      sim.campPrepCooldown = 8;
      effects.onCombatEvent(
        {
          kind: 'skill-shot',
          x: 166,
          y: 68,
          value: 1,
          secondaryValue: sim.skillShot.targetLaneIndex,
          targetId: 'rollover-1',
        },
        tbl,
        sim.leaderColor,
      );
      effects.onCombatEvent(
        {
          kind: 'camp-hole-prep',
          x: 268,
          y: 956,
          value: 2,
          secondaryValue: 5,
          targetId: 'camp-hole',
        },
        tbl,
        sim.leaderColor,
      );
      effects.onCombatEvent(
        {
          kind: 'kickback-fired',
          x: 30,
          y: 1148,
          value: 1000,
          secondaryValue: 0,
          targetId: 'kickback-left',
        },
        tbl,
        sim.leaderColor,
      );
      effects.onCombatEvent(
        {
          kind: 'vault-ball-saved',
          x: 333,
          y: 1200,
          value: 1,
          secondaryValue: 0,
          targetId: 'lock-vault',
        },
        tbl,
        sim.leaderColor,
      );
      effects.update(0.08);

      // Cached/DOM render pass (retracted guard post + raised guard post + Camp Prep cooldown)
      const { ctx, calls } = createMock2dContext();
      expect(() =>
        renderPinballFrame(ctx, sim, glowCache, effects, 360, 640, 2, undefined, backdropCache),
      ).not.toThrow();
      expect(calls.setLineDash ?? 0).toBe(0);

      sim.campPrepCooldown = 0;
      sim.guardPost?.activate();
      const { ctx: raisedCtx, calls: raisedCalls } = createMock2dContext();
      expect(() =>
        renderPinballFrame(
          raisedCtx,
          sim,
          glowCache,
          effects,
          360,
          640,
          2,
          undefined,
          backdropCache,
        ),
      ).not.toThrow();
      expect(raisedCalls.setLineDash ?? 0).toBe(0);

      // DOM-less direct-render fallback (null canvas factories)
      const domlessBackdrop = new TableBackdropCache(() => null);
      const domlessGlow = new OffscreenGlowCache(() => null);
      const { ctx: domlessCtx, calls: domlessCalls } = createMock2dContext();
      expect(() =>
        renderPinballFrame(
          domlessCtx,
          sim,
          domlessGlow,
          effects,
          360,
          640,
          2,
          undefined,
          domlessBackdrop,
        ),
      ).not.toThrow();
      expect(domlessCalls.setLineDash ?? 0).toBe(0);
    }

    // OffscreenGlowCache zeroes canvas dimensions on eviction and clear() for iOS VRAM hygiene
    const evictionGlow = new OffscreenGlowCache(factory);
    const firstSprite = evictionGlow.getGlowSprite('#112233', 16, 0.5);
    expect(firstSprite).not.toBeNull();
    expect(firstSprite!.width).toBeGreaterThan(0);
    for (let i = 0; i < 100; i += 1) {
      evictionGlow.getGlowSprite(`#${(0x100000 + i).toString(16)}`, 16, 0.5);
    }
    expect(firstSprite!.width).toBe(0);
    expect(firstSprite!.height).toBe(0);

    const lastSprite = evictionGlow.getSoftGlowSprite('#ff8c2e');
    expect(lastSprite!.width).toBe(64);
    evictionGlow.clear();
    expect(lastSprite!.width).toBe(0);
    expect(lastSprite!.height).toBe(0);
    expect(evictionGlow.getEntryCount()).toBe(0);

    backdropCache.clear();
    glowCache.clear();
  });

  it('renders 5-slot Master Matrix (0/5, 4/5 breathing, 5/5 Wizard Mode) and Wizard Spirit Balls across all 4 tables with zero overlap and zero setLineDash in DOM & no-DOM modes', () => {
    const factory = (width: number, height: number): OffscreenCanvasLike => {
      const { ctx } = createMock2dContext();
      return { width, height, getContext: () => ctx };
    };
    const backdropCache = new TableBackdropCache(factory);
    const glowCache = new OffscreenGlowCache(factory);
    const domlessBackdrop = new TableBackdropCache(() => null);
    const domlessGlow = new OffscreenGlowCache(() => null);

    for (const tbl of [1, 2, 3, 4] as const) {
      const sim = createRoomSimulation(640, 8800 + tbl, {
        mode: 'dungeon',
        tableNumber: tbl,
        stage: 1,
      });
      const slots = getMasterMatrixSlots(sim.layout.playfieldCenterX);
      expect(slots).toHaveLength(5);

      // Verify zero visual overlap against center progress ring, comboShotInsert, sporeGeyser, Rank Emblem, campHole, and slingshots
      for (const slot of slots) {
        if (sim.layout.myceliumRing) {
          const distRing = Math.hypot(
            slot.x - sim.layout.myceliumRing.x,
            slot.y - sim.layout.myceliumRing.y,
          );
          expect(distRing).toBeGreaterThan(sim.layout.myceliumRing.radius + 14 + slot.outerR);
        }
        const distCombo = Math.hypot(slot.x - 166, slot.y - 988);
        expect(distCombo).toBeGreaterThan(8 + slot.outerR);
        if (sim.layout.sporeGeyser) {
          const distGeyser = Math.hypot(
            slot.x - sim.layout.sporeGeyser.x,
            slot.y - sim.layout.sporeGeyser.y,
          );
          expect(distGeyser).toBeGreaterThan(sim.layout.sporeGeyser.radius + slot.outerR);
        }
        const distRank = Math.hypot(slot.x - sim.layout.playfieldCenterX, slot.y - 1130);
        expect(distRank).toBeGreaterThan(30 + slot.outerR);
        if (sim.layout.campHole) {
          const distCamp = Math.hypot(
            slot.x - sim.layout.campHole.x,
            slot.y - sim.layout.campHole.y,
          );
          expect(distCamp).toBeGreaterThan(sim.layout.campHole.radius + 6 + slot.outerR);
        }
      }

      const effects = new HudEffectsRenderer();
      sim.world.ball.inLaunchLane = false;
      sim.world.ball.atPlungerRest = false;
      sim.world.ball.x = 166;
      sim.world.ball.y = 900;

      // State 1: 0/5 unlit
      const { ctx: c0, calls: calls0 } = createMock2dContext();
      expect(() =>
        renderPinballFrame(c0, sim, glowCache, effects, 360, 640, 2, undefined, backdropCache),
      ).not.toThrow();
      expect(calls0.setLineDash ?? 0).toBe(0);

      // State 2: 4/5 breathing final-slot cue
      markMasterBadge(sim, 'ramp', 120, 1062);
      markMasterBadge(sim, 'vault', 143, 1070);
      markMasterBadge(sim, 'enchant', 166, 1073);
      markMasterBadge(sim, 'chest', 189, 1070);
      const { ctx: c4, calls: calls4 } = createMock2dContext();
      expect(() =>
        renderPinballFrame(c4, sim, glowCache, effects, 360, 640, 2, undefined, backdropCache),
      ).not.toThrow();
      expect(calls4.setLineDash ?? 0).toBe(0);

      // State 3: 5/5 Wizard Mode active + Wizard Spirit Ball + countdown plaque + combat events
      markMasterBadge(sim, 'counter', 212, 1062);
      if (!sim.world.balls.some((b) => b.isWizardBall)) {
        spawnExtraBall(sim.world, 150, 880, 90, -240, 0, { isWizardBall: true, maxBalls: 3 });
      }
      sim.eventBus.subscribe((ev) => effects.onCombatEvent(ev, tbl, sim.leaderColor));
      sim.eventBus.push('master-badge-lit', 212, 1062, 5, 4, 'counter');
      sim.eventBus.push('wizard-mode-start', 166, 945, 18, 0, 'wizard-mode');
      sim.eventBus.push('wizard-ball-saved', 333, 1200, 1, 0, 'wizard-saver');
      sim.eventBus.push('wizard-ball-dissipate', 150, 880, 0, 0, 'wizard-ball');
      sim.eventBus.flush();
      effects.update(0.08);

      const { ctx: c5, calls: calls5 } = createMock2dContext();
      expect(() =>
        renderPinballFrame(c5, sim, glowCache, effects, 360, 640, 2, undefined, backdropCache),
      ).not.toThrow();
      expect(calls5.setLineDash ?? 0).toBe(0);

      // DOM-less fallback pass during Wizard Mode
      const { ctx: cDomless, calls: callsDomless } = createMock2dContext();
      expect(() =>
        renderPinballFrame(
          cDomless,
          sim,
          domlessGlow,
          effects,
          360,
          640,
          2,
          undefined,
          domlessBackdrop,
        ),
      ).not.toThrow();
      expect(callsDomless.setLineDash ?? 0).toBe(0);
    }

    backdropCache.clear();
    glowCache.clear();
  });

  it('validates Route B tableArtManifest, exported public/tables/*.webp budgets, and procedural->art cache transitions', () => {
    const publicDir = resolve(process.cwd(), 'public');
    for (const tbl of [1, 2, 3, 4, 5] as const) {
      const cfg = getTableArtConfig(tbl);
      expect(cfg).toBe(TABLE_ART_MANIFEST[tbl]);
      expect(cfg.artPath).toBe(`tables/table${tbl}.webp`);
      const expectedRatio = tbl === 5 ? 360 / 640 : 360 / 1280;
      expect(cfg.naturalWidth / cfg.naturalHeight).toBeCloseTo(expectedRatio, 4);
      expect(cfg.artOpacity).toBeGreaterThan(0.5);
      expect(cfg.artOpacity).toBeLessThanOrEqual(1);
      expect(cfg.readabilityScrim).toBeGreaterThanOrEqual(0);
      expect(cfg.readabilityScrim).toBeLessThanOrEqual(0.5);

      const webpPath = join(publicDir, cfg.artPath);
      expect(existsSync(webpPath)).toBe(true);
      const sizeKb = statSync(webpPath).size / 1024;
      expect(sizeKb).toBeGreaterThan(80);
      expect(sizeKb).toBeLessThanOrEqual(tbl === 5 ? 220 : 260);
    }

    const drawCallsByKey = new Map<string, number>();
    const factory = (width: number, height: number): OffscreenCanvasLike => {
      const { ctx, calls } = createMock2dContext();
      return {
        width,
        height,
        getContext: () => {
          drawCallsByKey.set(`${width}x${height}-${drawCallsByKey.size}`, calls.drawImage ?? 0);
          return ctx;
        },
      };
    };
    const cache = new TableBackdropCache(factory);
    const layout = buildTwinDeckTableLayout(1);
    const { ctx: mainCtx } = createMock2dContext();

    // Before WebP finishes decoding -> procedural fallback
    cache.drawBackdrop(mainCtx, layout, 2, null);
    expect(cache.getActiveBackdropArtStatus()).toBe('procedural');
    expect(cache.getLastKey()).toContain('|art0');

    // Once WebP image resolves -> rebakes once into |art1 cache entry and reports 'art'
    const fakeArt = {} as CanvasImageSource;
    cache.drawBackdrop(mainCtx, layout, 2, fakeArt);
    expect(cache.getActiveBackdropArtStatus()).toBe('art');
    expect(cache.getLastKey()).toContain('|art1');
    const missesAfterArt = cache.getMissCount();

    // Subsequent frames with the same art hit cache with zero rebake
    cache.drawBackdrop(mainCtx, layout, 2, fakeArt);
    expect(cache.getMissCount()).toBe(missesAfterArt);
    expect(cache.getHitCount()).toBeGreaterThanOrEqual(1);

    cache.clear();
    expect(cache.getActiveBackdropArtStatus()).toBe('procedural');
  });

  it('bakes Table 5 Shadow Belfry backdrop (procedural fallback & Route B), caches both ramps, and renders full frame with zero setLineDash', () => {
    const createdCanvases: OffscreenCanvasLike[] = [];
    const ctxRecords: Array<ReturnType<typeof createMock2dContext>> = [];
    const factory = (width: number, height: number): OffscreenCanvasLike => {
      const rec = createMock2dContext();
      ctxRecords.push(rec);
      const canvas: OffscreenCanvasLike = {
        width,
        height,
        getContext: () => rec.ctx,
      };
      createdCanvases.push(canvas);
      return canvas;
    };

    const cache = new TableBackdropCache(factory);
    const glowCache = new OffscreenGlowCache(factory);
    const effects = new HudEffectsRenderer();
    const layout = buildTwinDeckTableLayout(5);
    expect(layout.singleScreen).toBe(true);
    expect(layout.elevatedRamps?.length ?? 0).toBe(0);
    expect(layout.lockVault).toBeUndefined();
    expect(layout.campHole).toBeUndefined();
    expect(layout.phantomPendulum).toBeDefined();
    expect(layout.belfryGears?.length).toBe(2);

    const mainRec = createMock2dContext();
    // Missing table5.webp -> automatic Route A procedural fallback
    cache.drawBackdrop(mainRec.ctx, layout, 2, null);
    expect(cache.getActiveBackdropArtStatus()).toBe('procedural');
    expect(cache.getLastKey()).toContain('|t5|');
    expect(cache.getLastKey()).toContain('|ss1|');
    expect(cache.getLastKey()).toContain('|art0');

    // Route B art provided -> maps onto single-screen region y = 640..1280
    const mockArt = { width: 360, height: 640 } as unknown as CanvasImageSource;
    cache.drawBackdrop(mainRec.ctx, layout, 2, mockArt);
    expect(cache.getActiveBackdropArtStatus()).toBe('art');
    expect(cache.getLastKey()).toContain('|art1');

    // Full-frame render of Table 5 simulation across all 3 phases (P1 shield tethers, P2 dual gears, P3 crimson pendulum & breach)
    const sim = createRoomSimulation(640, 505, {
      mode: 'dungeon',
      tableNumber: 5,
      stage: 3,
      squadIds: ['ember_fox', 'bubble_otter', 'shroom_calf'],
    });
    expect(sim.singleScreen).toBe(true);
    expect(sim.camera.cameraY).toBe(640);
    sim.ballEnchantKind = 'chrono-stasis';
    sim.ballEnchantTimer = 8;

    for (const phase of [1, 2, 3] as const) {
      if (sim.belfryBoss) {
        sim.belfryBoss.phase = phase;
        sim.belfryBoss.phaseRefillProgress = phase === 2 ? 0.65 : 1;
        sim.belfryBoss.weakpointTimer = phase === 3 ? 4.5 : 0;
        sim.belfryBoss.pendulumDeflectActive = phase === 3;
      }
      expect(() =>
        renderPinballFrame(mainRec.ctx, sim, glowCache, effects, 360, 640, 2, undefined, cache),
      ).not.toThrow();
    }

    // Verify phase variant keying, per-phase art manifest paths, & that P3 static backdrop skips the 2 destroyed top dividers + 4 post caps
    expect(getTableArtConfig(5, 1).artPath).toBe('tables/table5.webp');
    expect(getTableArtConfig(5, 2).artPath).toBe('tables/table5_p2.webp');
    expect(getTableArtConfig(5, 3).artPath).toBe('tables/table5_p3.webp');
    const p1Key = TableBackdropCache.buildKey(layout, 2, false, 1);
    const p3Key = TableBackdropCache.buildKey(layout, 2, false, 3);
    expect(p1Key).toContain('|v1');
    expect(p3Key).toContain('|v3');
    expect(p1Key).not.toBe(p3Key);

    const p1WallsRec = createMock2dContext();
    const p3WallsRec = createMock2dContext();
    renderStaticTableBackdrop(p1WallsRec.ctx, layout, undefined, null, 1);
    renderStaticTableBackdrop(p3WallsRec.ctx, layout, undefined, null, 3);
    expect(p3WallsRec.calls.arc ?? 0).toBeLessThan(p1WallsRec.calls.arc ?? 0);

    // Verify 25%-HP pre-warm caches upcoming P2 backdrop before bar-break, and Beat 1/2/3 cutscene frames render cleanly
    if (sim.belfryBoss) {
      sim.belfryBoss.phase = 1;
      sim.belfryBoss.phaseCutsceneTimer = 0;
      sim.belfryBoss.phaseHp = Math.round(sim.belfryBoss.phaseMaxHp * 0.2);
      renderPinballFrame(mainRec.ctx, sim, glowCache, effects, 360, 640, 2, undefined, cache);
      expect(cache.getEntryCount()).toBe(2);

      // Render Beat 1 (crack), Beat 2 (8-slab shatter), Beat 3 (cut-in banner)
      sim.belfryBoss.phase = 2;
      sim.belfryBoss.phaseCutsceneFromPhase = 1;
      sim.belfryBoss.phaseCutsceneToPhase = 2;
      sim.belfryBoss.phaseCutsceneDuration = 2.0;
      for (const remaining of [1.8, 1.3, 0.8]) {
        sim.belfryBoss.phaseCutsceneTimer = remaining;
        expect(() =>
          renderPinballFrame(mainRec.ctx, sim, glowCache, effects, 360, 640, 2, undefined, cache),
        ).not.toThrow();
      }
      sim.belfryBoss.phaseCutsceneTimer = 0;
    }

    // Evict and verify VRAM zeroing on cached offscreen canvases
    cache.clear();
    glowCache.clear();
    expect(createdCanvases.length).toBeGreaterThan(0);
    for (const c of createdCanvases) {
      expect(c.width).toBe(0);
      expect(c.height).toBe(0);
    }

    // Zero setLineDash across all baked & runtime 2D contexts
    for (const rec of [mainRec, p1WallsRec, p3WallsRec, ...ctxRecords]) {
      expect(rec.calls.setLineDash ?? 0).toBe(0);
    }
  });
});
