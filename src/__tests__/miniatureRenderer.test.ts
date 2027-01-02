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
import {
  renderBrazier,
  renderCurseTile,
  renderForgeAnvil,
  renderPressurePlate,
} from '../engine/renderer/dungeonGimmickRenderer';
import {
  renderBall,
  renderEchoBumper,
  renderEnemy,
  renderKickback,
  renderPickupMote,
  renderUpperBallistaDynamic,
  renderUpperBallistaStatic,
} from '../engine/renderer/entityRenderer';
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
import { renderStaticTableBackdrop } from '../engine/renderer/tableBackdropCache';
import { buildEnemyFromStageSpawn } from '../engine/simulation/createRoomSimulation';
import { createRoomSimulation, stepRoomFrame, triggerSkillPulse } from '../engine/tableSimulation';
import {
  BALLISTA_LOAD_SECONDS,
  BALLISTA_MAX_AIM_SECONDS,
  buildUpperBallista,
  createUpperBallistaState,
} from '../engine/upperBallista';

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

    const t5Spawns = buildTableStageEncounter(5, 3, 0);
    const t5Boss = buildEnemyFromStageSpawn(t5Spawns.find((s) => s.isBoss)!, 0);
    for (const phase of [1, 2, 3] as const) {
      const t5Ctx = createMock2dContext();
      renderEnemy(t5Ctx.ctx, t5Boss, true, false, 2.2, noDomGlowCache, mockSprite, 5, false, phase);
      expect(t5Ctx.calls.drawImage ?? 0).toBeGreaterThanOrEqual(1);
      expect(t5Ctx.calls.save).toBe(t5Ctx.calls.restore);
      expect(t5Ctx.calls.setLineDash ?? 0).toBe(0);
    }
  });

  it('renders CreatureBadge with a visible WebP <img> by default (including Table 4 & Table 5 bosses & summons)', () => {
    for (const [id, expectedFile] of [
      ['ember_fox', 'assets/creatures/ember_fox.webp'],
      ['boss_magma_smith', 'assets/creatures/boss_magma_smith.webp'],
      ['summon_ember_golem', 'assets/creatures/summon_ember_golem.webp'],
      ['boss_clockwork_lord', 'assets/creatures/boss_clockwork_lord.webp'],
      ['summon_belfry_anchor', 'assets/creatures/summon_belfry_anchor.webp'],
      ['summon_belfry_guard', 'assets/creatures/summon_belfry_guard.webp'],
      ['summon_clockwork_doll', 'assets/creatures/summon_clockwork_doll.webp'],
      ['summon_shadow_shard', 'assets/creatures/summon_shadow_shard.webp'],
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

  it('safely renders all 4 tables static/dynamic mechanics (Ballista, Saucer, Diverter, Master Matrix Wizard, Camp Landmark, Ramp, Vault, Kickback, ForgeAnvil 0/1/2, Braziers, Echo, Mote, Curse, MoltenVulnerable & stacked Ball states) without DOM', () => {
    const { ctx, calls } = createMock2dContext();
    const noDomGlowCache = new OffscreenGlowCache(() => null);
    const effects = new HudEffectsRenderer();
    const mockSprite = { width: 256, height: 256 } as unknown as CanvasImageSource;

    for (const table of [1, 2, 3, 4] as readonly TableNumber[]) {
      const sim = createRoomSimulation(640, 900 + table, {
        mode: 'dungeon',
        tableNumber: table,
        stage: 3,
      });

      // 1. Static backdrop bake (4-table Apron, Side Blades, Camp Landmarks, Vault skins, Ballista/Saucer/Diverter bases)
      renderStaticTableBackdrop(ctx, sim.layout);

      // 2. Activate all dynamic upper/lower states
      if (sim.upperBallista) {
        sim.upperBallista.capturedBallId = sim.world.ball.id;
        sim.upperBallista.aimTimer = 0.9;
        sim.upperBallista.recoilAnim = 0.5;
      }
      if (sim.upperSaucer) {
        sim.upperSaucer.capturedBallId = sim.world.ball.id;
        sim.upperSaucer.holdTimer = 0.18;
        sim.upperSaucer.kickAnim = 0.6;
      }
      if (sim.diverter) {
        sim.diverter.activeState = 'divert';
        sim.diverter.bladeAnim = 0.8;
        sim.diverter.flutterTimer = 0.08;
      }
      if (sim.vaultState) {
        sim.vaultState.gateOpen = true;
        sim.vaultState.lockedCount = 2;
        sim.vaultState.targetsUp = [false, true, false];
        sim.vaultState.targetDropAnim = [0.05, 1, 0.2];
      }
      sim.masterMatrix.wizardActive = true;
      sim.masterMatrix.wizardTimer = 14;
      sim.campPrepBuffTimer = 5;
      sim.rampComboCount = 2;
      sim.rampComboTimer = 4;
      sim.bellowsBoostTimer = table === 4 ? 5 : 0;

      // Mark boss with low HP + moltenVulnerableTimer to verify sprite cracks & armor-break crack ring
      const boss = sim.enemies.find((e) => e.isBoss);
      if (boss) {
        boss.hp = Math.max(1, Math.round(boss.maxHp * 0.25));
        boss.moltenVulnerableTimer = 3.2;
        renderEnemy(ctx, boss, true, false, 2.2, noDomGlowCache, mockSprite, table, false);
      }

      // Render full playfield frame (upper & lower decks)
      sim.camera.activeDeck = 'upper';
      renderPinballFrame(ctx, sim, noDomGlowCache, effects, 360, 640, 2);
      sim.camera.activeDeck = 'lower';
      renderPinballFrame(ctx, sim, noDomGlowCache, effects, 360, 640, 2);

      // Direct coverage of Kickback firing with leader crest, Braziers, EchoBumper, PickupMote, CurseTile
      renderKickback(
        ctx,
        {
          id: 'kb-test',
          type: 'kickback',
          x: 26,
          y: 1120,
          radius: 10,
          lit: true,
          pulse: 0.7,
          pistonAnim: 0.75,
          pistonBaseY: 1144,
        },
        noDomGlowCache,
        table,
        1.4,
        undefined,
        sim.leaderElement,
        sim.leaderColor,
      );
      renderBrazier(
        ctx,
        { id: 'br-test', type: 'brazier', x: 96, y: 920, radius: 12, lit: true, pulse: 0.6 },
        1.4,
        noDomGlowCache,
        table,
        0.85,
      );
      renderEchoBumper(
        ctx,
        {
          id: 'echo-1',
          x: 140,
          y: 880,
          radius: 15,
          hits: 1,
          maxHits: 3,
          ttl: 6,
          maxTtl: 10,
          hitCooldown: 0,
          pulse: 0.5,
          collider: {
            kind: 'circle',
            id: 'echo-1',
            tag: 'echo-bumper',
            x: 140,
            y: 880,
            radius: 15,
            restitution: 1,
          },
        },
        1.4,
        noDomGlowCache,
        table,
      );
      renderPickupMote(
        ctx,
        {
          id: 'mote-1',
          x: 190,
          y: 880,
          radius: 12,
          visualRadius: 6,
          ttl: 4,
          maxTtl: 8,
          phase: 0.4,
          collected: false,
          collider: {
            kind: 'circle',
            id: 'mote-1',
            tag: 'pickup-mote',
            x: 190,
            y: 880,
            radius: 12,
            restitution: 0,
            isSensor: true,
          },
        },
        1.4,
        noDomGlowCache,
        table,
      );
      for (const ttl of [5.9, 4.2, 1.4]) {
        renderCurseTile(
          ctx,
          {
            id: 'curse-1',
            x: 166,
            y: 960,
            radius: 22,
            deck: 'lower',
            casterId: 'e1',
            ttl,
            maxTtl: 6,
            dispelled: false,
            collider: {
              kind: 'circle',
              id: 'curse-1',
              tag: 'curse-tile',
              x: 166,
              y: 960,
              radius: 22,
              restitution: 0,
              isSensor: true,
            },
          },
          1.4,
          noDomGlowCache,
          table,
        );
      }

      // Stacked multi-buff ball rendering (Ballista piercing + Wizard + Enchant + CampPrep + BubbleShield)
      sim.world.ball.ballistaShotTimer = 2.0;
      sim.world.ball.bubbleShieldTimer = 4.0;
      sim.world.ball.isWizardBall = true;
      renderBall(
        ctx,
        sim.world.ball,
        [
          { x: sim.world.ball.x - 10, y: sim.world.ball.y + 12 },
          { x: sim.world.ball.x - 4, y: sim.world.ball.y + 5 },
        ],
        noDomGlowCache,
        sim.leaderColor,
        5,
        2.1,
        false,
        table,
        table === 4 ? 'molten-hammer' : 'frost-prism',
        true,
        '#ff8c2e',
        0.6,
        true,
        true,
        true,
      );
    }

    // Table 4 Forge Anvil heat stages 0, 1, 2 + impact sparks + ~100ms incandescent quench-slot fade
    const lampState = new Map<string, number>();
    const sampleLamp = (id: string, target: number) => {
      const prev = lampState.get(id) ?? 0;
      const next = target >= prev ? target : prev * 0.65 + target * 0.35;
      lampState.set(id, next);
      return next;
    };
    for (const heat of [0, 1, 2, 0] as const) {
      renderForgeAnvil(
        ctx,
        {
          id: `anvil-${heat}`,
          type: 'forge-anvil',
          x: 166,
          y: 420,
          radius: 18,
          lit: heat > 0,
          pulse: 0.65,
          charge: heat,
        },
        noDomGlowCache,
        2.5,
        heat * 0.4,
        sampleLamp,
      );
    }
    expect(lampState.get('anvil-slot-0') ?? 0).toBeGreaterThan(0.1);

    expect(calls.drawImage ?? 0).toBeGreaterThanOrEqual(4);
    expect(calls.save).toBe(calls.restore);
    expect(calls.setLineDash ?? 0).toBe(0);
  });

  it('keeps OffscreenGlowCache compact without ring-sprite cache thrashing across 30 pulsed frames on all 4 tables', () => {
    const { ctx, calls } = createMock2dContext();
    const allocated: OffscreenCanvasLike[] = [];
    const glowCache = new OffscreenGlowCache((w, h) => {
      const mock = createMock2dContext();
      const canvas: OffscreenCanvasLike = { width: w, height: h, getContext: () => mock.ctx };
      allocated.push(canvas);
      return canvas;
    });
    const effects = new HudEffectsRenderer();

    for (const table of [1, 2, 3, 4] as readonly TableNumber[]) {
      const sim = createRoomSimulation(640, 1400 + table, {
        mode: 'dungeon',
        tableNumber: table,
        stage: 3,
      });
      sim.bellowsBoostTimer = table === 4 ? 4 : 0;
      sim.world.ball.atPlungerRest = true;
      sim.world.plunger.charge = 0.75;
      for (let f = 0; f < 30; f += 1) {
        sim.elapsedSeconds += 1 / 60;
        sim.rampEntryFlashTimer = Math.max(0, 0.22 - f * 0.01);
        renderPinballFrame(ctx, sim, glowCache, effects, 360, 640, 2);
      }
    }

    // Reusing pre-warmed soft64 additive sprites + direct 2-pass shockwave rings keeps cache compact
    expect(glowCache.getEntryCount()).toBeLessThan(64);
    expect(calls.save).toBe(calls.restore);
    expect(calls.setLineDash ?? 0).toBe(0);
    glowCache.clear();
    for (const c of allocated) {
      expect(c.width).toBe(0);
      expect(c.height).toBe(0);
    }
  });

  it('renders Table 4 Forge Anvil (0/1/2/impact/slam), Sweeping Ballista (idle/load/aim/recoil/CD), and Pressure Plate cleanly with and without DOM', () => {
    const caches = [
      new OffscreenGlowCache(() => null),
      new OffscreenGlowCache((w, h) => {
        const mock = createMock2dContext();
        return { width: w, height: h, getContext: () => mock.ctx };
      }),
    ];

    for (const glowCache of caches) {
      const { ctx, calls } = createMock2dContext();

      // 1. Forge Anvil across heat 0, 1, 2, crisp 70-90ms strike (pulse=0.9), and 3rd-hit slam (heat=0, pulse=0.85)
      const anvilCases: readonly { heat: number; pulse: number }[] = [
        { heat: 0, pulse: 0 },
        { heat: 1, pulse: 0.9 },
        { heat: 2, pulse: 0.12 },
        { heat: 0, pulse: 0.85 },
      ];
      for (let i = 0; i < anvilCases.length; i += 1) {
        const c = anvilCases[i]!;
        renderForgeAnvil(
          ctx,
          {
            id: `anvil-case-${i}`,
            type: 'forge-anvil',
            x: 166,
            y: 392,
            radius: 14,
            lit: c.heat > 0 || c.pulse > 0.1,
            pulse: c.pulse,
            charge: c.heat,
            maxCharge: 3,
          },
          glowCache,
          1.2 + i * 0.35,
          Math.min(1, c.heat / 2.5 + c.pulse),
        );
      }

      // 2. Sweeping Ballista across all 4 tables in static + ready / loading / aiming / recoil / cooldown / sleeping
      for (const table of [1, 2, 3, 4] as readonly TableNumber[]) {
        const def = buildUpperBallista(table);
        renderUpperBallistaStatic(ctx, def, table);

        const state = createUpperBallistaState(def);
        // Idle ready
        renderUpperBallistaDynamic(ctx, def, state, 1.0, table, glowCache);

        // Mid-load draw (50% through BALLISTA_LOAD_SECONDS)
        state.capturedBallId = 1;
        state.loadTimer = BALLISTA_LOAD_SECONDS * 0.5;
        state.aimTimer = 0.08;
        renderUpperBallistaDynamic(ctx, def, state, 1.15, table, glowCache);

        // Full aim near auto-fire timeout (taut limbs, Energy Bolt Head, 4 chevrons, urgent countdown arc)
        state.loadTimer = 0;
        state.aimTimer = BALLISTA_MAX_AIM_SECONDS * 0.82;
        renderUpperBallistaDynamic(ctx, def, state, 2.4, table, glowCache);

        // Firing recoil + muzzle flash + string vibration
        state.capturedBallId = null;
        state.recoilAnim = 0.88;
        state.globalCooldown = 9.5;
        renderUpperBallistaDynamic(ctx, def, state, 2.55, table, glowCache);

        // Sleeping cooldown
        state.recoilAnim = 0;
        state.sleeping = true;
        renderUpperBallistaDynamic(ctx, def, state, 3.0, table, glowCache);
      }

      // 3. Table 4 Pressure Plate: ready, triggered spark volley, and solid-arc cooldown
      renderPressurePlate(
        ctx,
        {
          id: 'plate-ready',
          type: 'pressure-plate',
          deck: 'upper',
          x: 118,
          y: 488,
          radius: 14,
          lit: true,
          pulse: 0,
        },
        1.2,
        glowCache,
        4,
      );
      renderPressurePlate(
        ctx,
        {
          id: 'plate-hit',
          type: 'pressure-plate',
          deck: 'upper',
          x: 118,
          y: 488,
          radius: 14,
          lit: false,
          pulse: 0.9,
          remainingFraction: 0.95,
        },
        1.3,
        glowCache,
        4,
      );
      renderPressurePlate(
        ctx,
        {
          id: 'plate-cd',
          type: 'pressure-plate',
          deck: 'upper',
          x: 118,
          y: 488,
          radius: 14,
          lit: false,
          pulse: 0,
          remainingFraction: 0.45,
        },
        2.6,
        glowCache,
        4,
      );

      expect(calls.save).toBe(calls.restore);
      expect(calls.setLineDash ?? 0).toBe(0);
      expect(calls.bezierCurveTo ?? 0).toBeGreaterThan(0);
      glowCache.clear();
    }
  });
});
