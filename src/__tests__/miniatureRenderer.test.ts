import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CreatureBadge } from '../components/CreatureBadge';
import {
  CREATURE_PORTRAIT_TRAITS,
  resolveCreaturePortrait,
} from '../components/creaturePortraitTraits';
import type { TableNumber } from '../data/biomes';
import { ALL_SPRITE_CREATURE_IDS, COLLECTIBLE_CREATURE_IDS, CREATURES } from '../data/creatures';
import { buildTableStageEncounter } from '../data/encounters';
import { renderPinballFrame } from '../engine/renderer/canvasRenderer';
import { renderEnemy } from '../engine/renderer/entityRenderer';
import { HudEffectsRenderer } from '../engine/renderer/hudEffectsRenderer';
import {
  drawContrastArcGauge,
  drawExpressiveEyes,
  drawMiniaturePedestal,
  drawSculptedBody,
  getChargeGaugeColor,
} from '../engine/renderer/miniaturePrimitives';
import { type OffscreenCanvasLike, OffscreenGlowCache } from '../engine/renderer/offscreenCache';
import { getTableArtTheme } from '../engine/renderer/playfieldInserts';
import { buildEnemyFromStageSpawn } from '../engine/simulation/createRoomSimulation';
import { createRoomSimulation, stepRoomFrame, triggerSkillPulse } from '../engine/tableSimulation';

function createMock2dContext(): {
  ctx: CanvasRenderingContext2D;
  calls: Record<string, number>;
} {
  const calls: Record<string, number> = {};
  const count = (name: string) => {
    calls[name] = (calls[name] ?? 0) + 1;
  };
  const noopGrad = { addColorStop: () => {} };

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
    globalCompositeOperation: 'source-over',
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

describe('Parameterized Creature Enamel Portrait Registry', () => {
  it('defines explicit valid portrait traits for all 32 CREATURES and preserves evolution flags', () => {
    expect(ALL_SPRITE_CREATURE_IDS.length).toBeGreaterThanOrEqual(COLLECTIBLE_CREATURE_IDS.length);

    for (const id of ALL_SPRITE_CREATURE_IDS) {
      const cfg = CREATURES[id]!;
      expect(CREATURE_PORTRAIT_TRAITS[id], `missing portrait trait for ${id}`).toBeDefined();
      const resolved = resolveCreaturePortrait(id);
      expect(resolved.creature.id).toBe(id);
      expect(resolved.palette.rimLight).toMatch(/^#/);
      expect(resolved.isEvolved).toBe(Boolean(cfg.evolvedFrom));
      expect(resolved.isBoss).toBe(cfg.rarity === 'boss');
    }
  });
});

describe('Miniature Figurine, Boss 3-Stage Evolution & Status Renderer', () => {
  it('renders shared miniature primitives cleanly with zero setLineDash calls', () => {
    const { ctx, calls } = createMock2dContext();
    for (const table of [1, 2, 3, 4] as const) {
      const theme = getTableArtTheme(table);
      drawMiniaturePedestal(ctx, 180, 200, 24, theme, { tier: 'normal' });
      drawMiniaturePedestal(ctx, 180, 200, 28, theme, { tier: 'elite' });
      drawMiniaturePedestal(ctx, 180, 200, 34, theme, { tier: 'boss' });
      drawSculptedBody(ctx, {
        x: 180,
        y: 200,
        radius: 22,
        color: theme.accent,
        theme,
        shape: 'sphere',
      });
      drawSculptedBody(ctx, {
        x: 180,
        y: 200,
        radius: 22,
        color: theme.accent,
        theme,
        shape: 'gem',
      });
      drawSculptedBody(ctx, {
        x: 180,
        y: 200,
        radius: 22,
        color: theme.accent,
        theme,
        shape: 'octagon',
      });
      drawSculptedBody(ctx, {
        x: 180,
        y: 200,
        radius: 22,
        color: theme.accent,
        theme,
        shape: 'capsule',
      });
      for (const state of ['idle', 'charging', 'hit', 'frozen', 'broken'] as const) {
        drawExpressiveEyes(ctx, {
          x: 180,
          y: 200,
          spacing: 12,
          radius: 3,
          state,
          elapsedSeconds: 4.02,
          phaseOffset: 0,
        });
      }
      drawContrastArcGauge(ctx, {
        x: 180,
        y: 200,
        radius: 30,
        progress: 0.78,
        cutFromProgress: 0.95,
        cutAlpha: 0.8,
        frozen: true,
        dangerPulse: 1,
      });
      drawContrastArcGauge(ctx, {
        x: 180,
        y: 200,
        radius: 30,
        progress: 0.45,
        inactiveDeck: true,
      });
    }
    expect(getChargeGaugeColor(0)).toMatch(/^rgb\(/);
    expect(getChargeGaugeColor(0.85)).toBe('#ff3b4e');
    expect(calls.setLineDash ?? 0).toBe(0);
  });

  it('renders all 4 tables (normal, elite, mimic, summon, boss) across idle/charge/off-deck/hit/break/freeze/burn/3-stage HP with zero errors and no DOM', () => {
    const { ctx, calls } = createMock2dContext();
    // Simulate headless/no-DOM environment where offscreen canvas creation returns null
    const noDomGlowCache = new OffscreenGlowCache(() => null);

    for (const table of [1, 2, 3, 4] as readonly TableNumber[]) {
      for (const stage of [1, 2, 3] as const) {
        const spawns = buildTableStageEncounter(table, stage, 0);
        for (let i = 0; i < spawns.length; i += 1) {
          const enemy = buildEnemyFromStageSpawn(spawns[i]!, i);

          // 1. Idle
          renderEnemy(ctx, enemy, false, false, 1.2, noDomGlowCache, null, table, false);

          // 2. Active charging + danger window + directional 80ms hit squash + crescent flash
          enemy.chargeProgress = 0.82;
          enemy.hitFlash = 0.9;
          enemy.hitSquashTimer = 0.04;
          enemy.hitDirX = 0.8;
          enemy.hitDirY = -0.6;
          renderEnemy(ctx, enemy, true, true, 2.4, noDomGlowCache, null, table, false);

          // 3. Off-deck paused cool grey-blue locked state
          renderEnemy(ctx, enemy, false, false, 2.8, noDomGlowCache, null, table, true);

          // 4. Frozen + venom/burn status overlays + break stun stars
          enemy.freezeTimer = 1.6;
          enemy.burnFlashTimer = 0.3;
          enemy.burnFlashKind = table === 4 ? 2 : 1;
          enemy.breakStunTimer = 0.35;
          renderEnemy(ctx, enemy, true, false, 3.1, noDomGlowCache, null, table, false);

          // 5. Boss 3-stage HP evolution (>66%, 33..66%, <=33%) + Boss charge-cut residual arc
          if (enemy.isBoss) {
            enemy.freezeTimer = 0;
            enemy.chargeCutFrom = 0.88;
            enemy.chargeCutTimer = 0.28;
            enemy.chargeProgress = 0.33;
            for (const ratio of [0.9, 0.5, 0.2]) {
              enemy.hp = Math.max(1, Math.round(enemy.maxHp * ratio));
              renderEnemy(ctx, enemy, true, false, 4.5, noDomGlowCache, null, table, false);
            }
          }
        }
      }
    }

    expect(calls.save).toBeGreaterThan(200);
    expect(calls.save).toBe(calls.restore);
    expect(calls.setLineDash ?? 0).toBe(0);
  });

  it('records pure-visual Boss charge-cut residual timer on Leader Ultimate and renders all 4 elemental crests safely', () => {
    const { ctx, calls } = createMock2dContext();
    const allocated: OffscreenCanvasLike[] = [];
    const glowCache = new OffscreenGlowCache((w, h) => {
      const mock = createMock2dContext();
      const canvas: OffscreenCanvasLike = { width: w, height: h, getContext: () => mock.ctx };
      allocated.push(canvas);
      return canvas;
    });
    const effects = new HudEffectsRenderer();

    for (const [table, leaderId] of [
      [1, 'ember_fox'],
      [2, 'bubble_otter'],
      [3, 'leaf_hedgehog'],
      [4, 'stardust_hamster'],
    ] as const) {
      const sim = createRoomSimulation(640, 2026 + table, {
        mode: 'dungeon',
        tableNumber: table,
        stage: 3,
        squadIds: [leaderId, 'bubble_otter', 'leaf_hedgehog'],
      });
      const boss = sim.enemies.find((e) => e.isBoss)!;
      expect(boss).toBeDefined();
      sim.camera.activeDeck = boss.deck;
      boss.chargeProgress = 0.85;
      sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
      sim.ultCooldownTimer = 0;

      const unsub = sim.eventBus.subscribe((ev) => effects.onCombatEvent(ev, table));
      const fired = triggerSkillPulse(sim);
      expect(fired).toBe(true);
      expect(boss.chargeCutFrom).toBeCloseTo(0.85, 3);
      expect(boss.chargeCutTimer).toBeCloseTo(0.35, 3);

      // Flush events into HudEffectsRenderer and render a full playfield frame
      expect(sim.eventBus.flush()).toBeGreaterThan(0);
      unsub();
      effects.update(0.05);
      renderPinballFrame(ctx, sim, glowCache, effects, 360, 640, 2);

      // Verify visual timers decay cleanly across frames (past 0.09s hitstop + 0.35s cut arc)
      for (let f = 0; f < 20; f += 1) {
        stepRoomFrame(sim, 1 / 30, { leftPressed: false, rightPressed: false, plungerHeld: false });
      }
      expect(boss.chargeCutTimer).toBe(0);
    }

    // Verify cache clear zeroes offscreen canvas dimensions to release iOS GPU backing stores
    expect(allocated.length).toBeGreaterThan(0);
    glowCache.clear();
    for (const c of allocated) {
      expect(c.width).toBe(0);
      expect(c.height).toBe(0);
    }
    expect(calls.setLineDash ?? 0).toBe(0);
  });

  it('draws WebP sprites via ctx.drawImage when sprite is provided and falls back to vector figurines when absent', () => {
    const noDomGlowCache = new OffscreenGlowCache(() => null);
    const mockSprite = { width: 256, height: 256 } as unknown as CanvasImageSource;
    const spawns = buildTableStageEncounter(4, 3, 0);
    const boss = buildEnemyFromStageSpawn(spawns.find((s) => s.isBoss)!, 0);

    const withSprite = createMock2dContext();
    boss.broken = true;
    boss.hitFlash = 0.8;
    renderEnemy(withSprite.ctx, boss, true, false, 1.5, noDomGlowCache, mockSprite, 4, false);
    expect(withSprite.calls.drawImage ?? 0).toBeGreaterThanOrEqual(1);
    expect(withSprite.calls.save).toBe(withSprite.calls.restore);

    const withoutSprite = createMock2dContext();
    renderEnemy(withoutSprite.ctx, boss, true, false, 1.5, noDomGlowCache, null, 4, false);
    expect(withoutSprite.calls.drawImage ?? 0).toBe(0);
    expect(withoutSprite.calls.save).toBe(withoutSprite.calls.restore);
  });

  it('renders CreatureBadge with a visible WebP <img> by default (including Table 4 boss & summon)', () => {
    for (const [id, expectedFile] of [
      ['ember_fox', 'assets/creatures/ember_fox.webp'],
      ['boss_magma_smith', 'assets/creatures/boss_magma_smith.webp'],
      ['summon_ember_golem', 'assets/creatures/summon_ember_golem.webp'],
    ] as const) {
      const html = renderToStaticMarkup(createElement(CreatureBadge, { creatureId: id, size: 48 }));
      expect(html).toContain('<img ');
      expect(html).toContain(expectedFile);
      expect(html).toContain('width="48"');
      expect(html).toContain('height="48"');
      expect(html).not.toContain('opacity-0');
      expect(html).not.toContain('h-px w-px');
    }

    const silhouetteHtml = renderToStaticMarkup(
      createElement(CreatureBadge, { creatureId: 'ember_fox', size: 42, silhouette: true }),
    );
    expect(silhouetteHtml).toContain('<img ');
    expect(silhouetteHtml).toContain('alt="未收录萌宠"');
    expect(silhouetteHtml).toContain('brightness-0 opacity-45');
  });
});
