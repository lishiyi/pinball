import { DECK_SPLIT_Y } from '../cameraController';
import { getRankProgressFraction } from '../rankSystem';
import {
  CAMP_PREP_COOLDOWN_SECONDS,
  getActiveBallDecks,
  type RoomSimulation,
} from '../tableSimulation';
import { renderBelfryPhaseFixturesAndCraters } from './belfryArenaVisuals';
import {
  renderBelfryCutsceneOverlay,
  renderBelfryPressureAtmosphere,
  renderBelfryShatterBackdropTransition,
  renderBelfryStasisBallHalos,
} from './belfryCutsceneRenderer';
import {
  renderBelfryArenaMorph,
  renderBelfryTopBossBar,
  renderBelfryWeakpointBreach,
} from './belfryRenderer';
import {
  renderBrazier,
  renderCaptureWindow,
  renderCurseTile,
  renderDungeonChest,
  renderForgeAnvil,
  renderGravityWell,
  renderPressurePlate,
  renderPrismTurret,
  renderSporeGeyser,
} from './dungeonGimmickRenderer';
import {
  renderElevatedRampOverLayer,
  renderElevatedRampUnderLayer,
  renderRampEntranceInserts,
  renderRampGantryLights,
} from './elevatedRampRenderer';
import {
  renderArcProjectile,
  renderBall,
  renderCampHole,
  renderCaptureProjectile,
  renderCaptureRing,
  renderComboShotInserts,
  renderDropTarget,
  renderEchoBumper,
  renderEnemy,
  renderFlipper,
  renderFrostArc,
  renderGuardPost,
  renderKickback,
  renderLowerLaunchDiverterDynamic,
  renderMasterMatrixDynamic,
  renderMushroomBumper,
  renderMyceliumRing,
  renderPickupMote,
  renderPlunger,
  renderPrismReflector,
  renderRankFloorEmblem,
  renderResonanceWave,
  renderRollover,
  renderRuneGate,
  renderSlingshot,
  renderSpinner,
  renderStarWheel,
  renderUpperBallistaDynamic,
  renderUpperDiverterDynamic,
  renderUpperSaucerDynamic,
  renderWaveSummonIndicator,
} from './entityRenderer';
import type { HudEffectsRenderer } from './hudEffectsRenderer';
import { renderLockVaultDynamic, renderVaultBallSaverBadge } from './lockVaultRenderer';
import type { OffscreenGlowCache } from './offscreenCache';
import { drawPlayfieldInsert, getTableArtTheme } from './playfieldInserts';
import { renderOverpassLayer, renderPlayfieldGlassGlare } from './realismEffects';
import type { TableBackdropArtLookup } from './tableArtManifest';
import { renderStaticTableBackdrop, type TableBackdropCache } from './tableBackdropCache';
import {
  renderCenterDungeonProgressRing,
  renderDynamicShotLaneHighlights,
  renderPetBallSaveInsert,
} from './tableGuidesRenderer';

const AMBIENT_SPOTS = [
  { x: 64, y: 170, r: 44, phase: 0.2 },
  { x: 266, y: 215, r: 42, phase: 1.5 },
  { x: 164, y: 420, r: 48, phase: 2.7 },
  { x: 76, y: 800, r: 42, phase: 3.9 },
  { x: 256, y: 840, r: 44, phase: 5.1 },
  { x: 164, y: 1030, r: 46, phase: 0.9 },
] as const;

/**
 * Renders the screen-space side mini deck bar (with top Skill Shot ★ pips,
 * viewport frame highlight, and live ball dots) without per-frame shadowBlur.
 */
function renderMiniDeckBar(ctx: CanvasRenderingContext2D, sim: RoomSimulation): void {
  const { camera, world, rollovers, skillShot } = sim;
  const barX = 2.5;
  const barW = 9;
  const barY = 48;
  const barH = 104;
  const worldH = camera.worldHeight;

  ctx.save();

  // Top 3 Skill Shot ★ lane pips directly above the mini bar (always visible even at bottom plunger)
  for (let i = 0; i < Math.min(3, rollovers.length); i += 1) {
    const pipX = barX + 1.5 + i * 3;
    const pipY = barY - 7;
    const isTarget = skillShot.active && i === skillShot.targetLaneIndex;
    const isLit = rollovers[i]!.isLit();
    ctx.beginPath();
    ctx.arc(pipX, pipY, isTarget ? 2.1 : 1.5, 0, Math.PI * 2);
    ctx.fillStyle = isTarget ? '#ffbe55' : isLit ? '#5bd1a4' : 'rgba(255, 248, 236, 0.35)';
    ctx.fill();
  }

  // Mini bar shell (upper emerald tint / lower amber tint)
  ctx.fillStyle = 'rgba(20, 11, 28, 0.78)';
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 4);
  ctx.fill();

  const splitY = barY + (DECK_SPLIT_Y / worldH) * barH;
  ctx.fillStyle = 'rgba(91, 209, 164, 0.14)';
  ctx.fillRect(barX + 1, barY + 1, barW - 2, splitY - barY - 1);
  ctx.fillStyle = 'rgba(255, 190, 85, 0.12)';
  ctx.fillRect(barX + 1, splitY, barW - 2, barY + barH - splitY - 1);

  // Deck midline divider tick
  ctx.strokeStyle = 'rgba(255, 248, 236, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(barX + 1, splitY);
  ctx.lineTo(barX + barW - 1, splitY);
  ctx.stroke();

  // Active camera viewport highlight bracket
  const vpTop = barY + (camera.cameraY / worldH) * barH;
  const vpHeight = (camera.viewportHeight / worldH) * barH;
  ctx.strokeStyle = camera.activeDeck === 'upper' ? '#5bd1a4' : '#ffbe55';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(barX + 0.8, vpTop + 0.8, barW - 1.6, Math.max(4, vpHeight - 1.6));

  // Outer frame
  ctx.strokeStyle = 'rgba(255, 248, 236, 0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 4);
  ctx.stroke();

  // Active charging enemy indicator dot on the mini deck bar (only when same deck as a live ball)
  const activeBallDecks = getActiveBallDecks(sim);
  const activeEnemy = sim.enemies[sim.activeEnemyIndex];
  if (
    activeEnemy?.alive &&
    !activeEnemy.broken &&
    activeBallDecks.has(activeEnemy.deck) &&
    activeEnemy.chargeProgress > 0.05
  ) {
    const enemyDotY = barY + Math.max(0.03, Math.min(0.97, activeEnemy.y / worldH)) * barH;
    const isDanger = activeEnemy.chargeProgress >= 0.7;
    const pulseR = isDanger ? 2.8 + Math.sin(sim.elapsedSeconds * 16) * 0.8 : 2.1;
    ctx.beginPath();
    ctx.arc(barX + barW * 0.5, enemyDotY, pulseR, 0, Math.PI * 2);
    ctx.fillStyle = isDanger ? '#ff5454' : '#ffbe55';
    ctx.fill();
  }

  // Live ball dot(s)
  for (let i = 0; i < world.balls.length; i += 1) {
    const b = world.balls[i]!;
    if (b.respawnTimer > 0) continue;
    const dotY = barY + Math.max(0.02, Math.min(0.98, b.y / worldH)) * barH;
    ctx.beginPath();
    ctx.arc(barX + barW * 0.5, dotY, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = '#fff8ec';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(barX + barW * 0.5, dotY, 1.7, 0, Math.PI * 2);
    ctx.fillStyle = '#ffbe55';
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Renders a gentle directional objective guidance pill when the active camera deck
 * has no remaining alive enemies while the opposite deck still has targets.
 * Same-deck charging enemies are visible directly on screen, so no cross-deck red alert is needed.
 */
function renderCrossDeckWarnings(
  ctx: CanvasRenderingContext2D,
  sim: RoomSimulation,
  externalSuppressTopCue = false,
): void {
  const { camera, enemies, elapsedSeconds } = sim;
  let hasUpperAlive = false;
  let hasLowerAlive = false;
  for (let i = 0; i < enemies.length; i += 1) {
    const e = enemies[i]!;
    if (!e.alive) continue;
    if (e.deck === 'upper') hasUpperAlive = true;
    else hasLowerAlive = true;
  }

  let hasUpperBall = false;
  let hasLowerBall = false;
  for (let i = 0; i < sim.world.balls.length; i += 1) {
    const b = sim.world.balls[i]!;
    if (b.respawnTimer > 0) continue;
    if (b.y < DECK_SPLIT_Y) hasUpperBall = true;
    else hasLowerBall = true;
  }

  const suppressTopCue =
    externalSuppressTopCue ||
    sim.world.ball.atPlungerRest ||
    sim.waveTransitionTimer > 0 ||
    (hasUpperBall && hasLowerBall) ||
    (sim.lockedCaptureTargetId !== null && !sim.world.ball.inLaunchLane);

  const guideUpper =
    camera.activeDeck === 'lower' && !hasLowerAlive && hasUpperAlive && !suppressTopCue;
  const guideLower = camera.activeDeck === 'upper' && !hasUpperAlive && hasLowerAlive;

  if (!guideUpper && !guideLower) {
    if (camera.mode === 'continuous') {
      const vpTop = camera.cameraY;
      const vpBottom = camera.cameraY + camera.viewportHeight;
      let hasAliveAbove = false;
      let hasAliveBelow = false;
      for (let i = 0; i < enemies.length; i += 1) {
        const e = enemies[i]!;
        if (!e.alive) continue;
        if (e.y + e.radius < vpTop + 12) hasAliveAbove = true;
        if (e.y - e.radius > vpBottom - 12) hasAliveBelow = true;
      }
      if ((!hasAliveAbove || suppressTopCue) && !hasAliveBelow) return;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 10px sans-serif';
      if (hasAliveAbove && !suppressTopCue) {
        ctx.fillStyle = 'rgba(35, 21, 42, 0.82)';
        ctx.beginPath();
        ctx.roundRect(128, 8, 104, 18, 9);
        ctx.fill();
        ctx.fillStyle = '#5bd1a4';
        ctx.fillText('▲ 上层目标', 180, 17);
      }
      if (hasAliveBelow) {
        ctx.fillStyle = 'rgba(35, 21, 42, 0.82)';
        ctx.beginPath();
        ctx.roundRect(128, camera.viewportHeight - 26, 104, 18, 9);
        ctx.fill();
        ctx.fillStyle = '#ffbe55';
        ctx.fillText('▼ 下层目标', 180, camera.viewportHeight - 17);
      }
      ctx.restore();
    }
    return;
  }

  const pulse = 0.86 + Math.sin(elapsedSeconds * 4.5) * 0.1;
  const bannerW = guideUpper ? 216 : 196;
  const bannerH = 22;
  const bannerX = (sim.layout.width - bannerW) / 2;
  const bannerY = guideUpper ? 8 : camera.viewportHeight - 30;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.globalAlpha = pulse;

  ctx.fillStyle = guideUpper ? 'rgba(24, 52, 42, 0.88)' : 'rgba(54, 38, 22, 0.88)';
  ctx.beginPath();
  ctx.roundRect(bannerX, bannerY, bannerW, bannerH, 11);
  ctx.fill();

  ctx.lineWidth = 1.4;
  ctx.strokeStyle = guideUpper ? 'rgba(91, 209, 164, 0.85)' : 'rgba(255, 190, 85, 0.85)';
  ctx.stroke();

  ctx.fillStyle = guideUpper ? '#d8fff0' : '#fff3cf';
  ctx.font = 'bold 10px sans-serif';
  ctx.fillText(
    guideUpper ? '▲ 目标在上层 · 射左右轨道冲锋' : '▼ 目标在下层 · 落回下层清怪',
    sim.layout.width / 2,
    bannerY + bannerH / 2 + 0.5,
  );
  ctx.restore();
}

/**
 * Renders one frame of the 360x1280 twin-deck pinball playfield through the active camera viewport
 * with zero per-frame shadowBlur or ctx.filter.
 */
export type CreatureSpriteLookup = (creatureId: string) => CanvasImageSource | null;

export function renderPinballFrame(
  ctx: CanvasRenderingContext2D,
  sim: RoomSimulation,
  glowCache: OffscreenGlowCache,
  effects: HudEffectsRenderer,
  cssWidth: number,
  cssHeight: number,
  dpr: number,
  spriteLookup?: CreatureSpriteLookup,
  backdropCache?: TableBackdropCache,
  backdropArtLookup?: TableBackdropArtLookup,
  suppressTopCue = false,
): void {
  const { layout, world, camera } = sim;
  const clampedDpr = Math.min(2, Math.max(1, dpr));
  const viewportH = camera.viewportHeight;
  const scaleX = (cssWidth * clampedDpr) / layout.width;
  const scaleY = (cssHeight * clampedDpr) / viewportH;
  const artTheme = getTableArtTheme(sim.tableNumber);
  const realism = effects.realism;
  realism.beginFrame(sim, glowCache);

  ctx.save();
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

  // --- WORLD-SPACE PASS (translated by -camera.cameraY + damped table-nudge shake) ---
  ctx.save();
  const shake = effects.getShakeOffset();
  ctx.translate(shake.x, -camera.cameraY + shake.y);

  // 1. Static baked offscreen backdrop (Route B hand-painted under-art + readability scrim or procedural fallback,
  //    clearcoat wear, cabinet frame + 2.5D inner side blades, sculpted divider eaves, wireform rails,
  //    beveled apron, launch lane, and 4-layer 3D walls)
  const belfryPhase = sim.tableNumber === 5 ? (sim.belfryBoss?.phase ?? 1) : 0;
  const resolvePhaseArt = (phase: number): CanvasImageSource | null => {
    if (sim.tableNumber === 5) {
      const p: 1 | 2 | 3 = phase === 2 ? 2 : phase === 3 ? 3 : 1;
      return backdropArtLookup?.(5, p) ?? null;
    }
    return backdropArtLookup?.(layout.tableNumber) ?? null;
  };
  const backdropArtImage = resolvePhaseArt(belfryPhase);

  // Pre-warm the upcoming phase's offscreen backdrop when Boss HP drops <= 25% so bar-break never hitches
  if (
    backdropCache &&
    sim.tableNumber === 5 &&
    sim.belfryBoss &&
    sim.belfryBoss.phaseCutsceneTimer <= 0 &&
    sim.belfryBoss.phase < 3 &&
    sim.belfryBoss.phaseMaxHp > 0 &&
    sim.belfryBoss.phaseHp / sim.belfryBoss.phaseMaxHp <= 0.25
  ) {
    const upcomingPhase = (sim.belfryBoss.phase + 1) as 2 | 3;
    backdropCache.getBackdrop(layout, clampedDpr, resolvePhaseArt(upcomingPhase), upcomingPhase);
  }

  if (backdropCache) {
    backdropCache.drawBackdrop(ctx, layout, clampedDpr, backdropArtImage, belfryPhase);
  } else {
    renderStaticTableBackdrop(ctx, layout, undefined, backdropArtImage, belfryPhase);
  }

  // Table 5 Beats 1 & 2 (0.00..1.08s): crack & shatter previous phase backdrop into 8 bounding-box slabs over new backdrop
  if (sim.tableNumber === 5 && sim.belfryBoss && sim.belfryBoss.phaseCutsceneTimer > 0) {
    const fromPhase = sim.belfryBoss.phaseCutsceneFromPhase;
    const oldBackdrop =
      backdropCache?.getBackdrop(layout, clampedDpr, resolvePhaseArt(fromPhase), fromPhase) ?? null;
    renderBelfryShatterBackdropTransition(ctx, layout, sim.belfryBoss, oldBackdrop, glowCache);
  }

  // Subtle ambient themed offscreen glows & twinkles (fixed 6 sprites, restrained alpha for high combat contrast)
  const ambientColor = artTheme.accent;
  const ambientAccent = artTheme.secondary;
  for (let i = 0; i < AMBIENT_SPOTS.length; i += 1) {
    const spot = AMBIENT_SPOTS[i]!;
    const pulse = 0.5 + 0.5 * Math.sin(sim.elapsedSeconds * 1.9 + spot.phase);
    const glowSprite = glowCache.getGlowSprite(
      i % 2 === 0 ? ambientColor : ambientAccent,
      spot.r,
      0.48,
    );
    if (glowSprite) {
      ctx.save();
      ctx.globalAlpha = 0.07 + pulse * 0.07;
      ctx.drawImage(
        glowSprite as CanvasImageSource,
        spot.x - spot.r,
        spot.y - spot.r,
        spot.r * 2,
        spot.r * 2,
      );
      ctx.restore();
    }
    const sparkle = glowCache.getSparkleSprite(i % 2 === 0 ? ambientAccent : ambientColor, 8);
    if (sparkle && pulse > 0.42) {
      const sr = 4.5 + pulse * 3.5;
      ctx.save();
      ctx.globalAlpha = (pulse - 0.42) * 0.58;
      ctx.drawImage(
        sparkle as CanvasImageSource,
        spot.x + Math.sin(sim.elapsedSeconds + spot.phase) * 8 - sr,
        spot.y + Math.cos(sim.elapsedSeconds * 0.8 + spot.phase) * 6 - sr,
        sr * 2,
        sr * 2,
      );
      ctx.restore();
    }
  }

  const sampleLamp = (id: string, target: number) => realism.sampleIncandescent(id, target);
  const emitGi = (x: number, y: number, color: string, radius: number, alpha: number) =>
    realism.emitGiLightBleed(ctx, glowCache, x, y, color, radius, alpha);

  // Lower-deck embedded Shot-Lane Dynamic Highlights, Center Dungeon Progress Ring,
  // Rank Star Medallion, Pet Ball-Save Insert & Cross-Shot Combo Chevron Inserts
  if (layout.isTwinDeck) {
    if (!layout.singleScreen) {
      renderDynamicShotLaneHighlights(ctx, sim, glowCache, sampleLamp);
      renderCenterDungeonProgressRing(ctx, sim, glowCache, sampleLamp, emitGi);
      renderMasterMatrixDynamic(ctx, sim, glowCache, sampleLamp, emitGi);
    }

    renderRankFloorEmblem(
      ctx,
      layout.playfieldCenterX,
      1130,
      sim.rankLevel,
      getRankProgressFraction(sim.rankLevel, sim.rankEnergy),
      sim.tableBondStacks,
      sim.elapsedSeconds,
      glowCache,
      sim.tableNumber,
    );

    renderPetBallSaveInsert(ctx, sim, glowCache, sampleLamp, emitGi);

    if (!layout.singleScreen) {
      renderComboShotInserts(
        ctx,
        sim.comboShotTarget,
        sim.elapsedSeconds,
        sim.tableNumber,
        sampleLamp,
        emitGi,
      );

      renderRampEntranceInserts(ctx, layout, sim, glowCache, sampleLamp);
    }
  }

  // Animated launch-lane chevron inserts when ball is staged for launch
  if (world.ball.inLaunchLane && world.ball.respawnTimer <= 0) {
    const startCy = layout.singleScreen
      ? layout.launchLane.gateBottomY + 46
      : sim.lowerLaunchDiverter.active && layout.lowerLaunchExit
        ? layout.lowerLaunchExit.triggerY + 56
        : 260;
    let idx = 0;
    for (let cy = startCy; cy < layout.launchLane.restY - 60; cy += 150) {
      const wave = 0.45 + 0.55 * Math.sin(sim.elapsedSeconds * 7 - idx * 1.1);
      drawPlayfieldInsert(ctx, {
        x: layout.launchLane.centerX,
        y: cy,
        radius: 6.2,
        color: '#ffbe55',
        lit: true,
        intensity: 0.45 + wave * 0.5,
        shape: 'chevron',
      });
      idx += 1;
    }
  }

  // Bottom bubble shield energy barrier when active on any ball
  if (world.balls.some((b) => b.bubbleShieldTimer > 0)) {
    const leftX = layout.flippers.left.pivot.x + 12;
    const rightX = layout.flippers.right.pivot.x - 12;
    const barY = layout.worldHeight - 10;
    ctx.save();
    ctx.lineCap = 'round';
    // Outer soft plasma halo
    ctx.strokeStyle = 'rgba(110, 200, 255, 0.28)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(leftX, barY);
    ctx.lineTo(rightX, barY);
    ctx.stroke();
    // Main luminous shield beam
    ctx.strokeStyle = 'rgba(110, 200, 255, 0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(leftX, barY);
    ctx.lineTo(rightX, barY);
    ctx.stroke();
    // Bright specular core
    ctx.strokeStyle = '#eefaff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(leftX + 2, barY);
    ctx.lineTo(rightX - 2, barY);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Built-in mechanics with additive GI light bleed & ~100ms incandescent filament decay
  for (let i = 0; i < sim.rollovers.length; i += 1) {
    const vis = sim.rollovers[i]!.getVisualState();
    const highlightSkillShot = sim.skillShot.active && i === sim.skillShot.targetLaneIndex;
    const skillShotFlash =
      i === sim.skillShot.targetLaneIndex ? Math.min(1, sim.skillShot.flashTimer / 1.2) : 0;
    const targetGlow =
      vis.lit || highlightSkillShot || skillShotFlash > 0
        ? 0.92 + vis.pulse * 0.08
        : vis.pulse * 0.6;
    const smoothedGlow = realism.sampleIncandescent(vis.id, targetGlow);
    if (smoothedGlow > 0.12) {
      const accent =
        highlightSkillShot || skillShotFlash > 0
          ? '#ffd166'
          : vis.label === 'gem'
            ? '#6ec8ff'
            : vis.label === '✦'
              ? '#cfa3ff'
              : vis.label === 'flame'
                ? '#ff8c2e'
                : vis.label === 'clock'
                  ? '#a879e6'
                  : '#ffbe55';
      realism.emitGiLightBleed(
        ctx,
        glowCache,
        vis.x,
        vis.y,
        accent,
        vis.radius * 3.1,
        0.12 + smoothedGlow * 0.12,
      );
    }
    renderRollover(
      ctx,
      vis,
      glowCache,
      smoothedGlow,
      highlightSkillShot,
      sim.elapsedSeconds,
      skillShotFlash,
    );
  }
  for (const mech of sim.mechanics) {
    const vis = mech.getVisualState();
    if (vis.type === 'bumper') {
      if (vis.active === false) continue;
      const smoothedPulse = realism.sampleIncandescent(vis.id, vis.pulse);
      const belfryPhase = sim.belfryBoss?.phase ?? 1;
      if (smoothedPulse > 0.06 || vis.golden) {
        const bleedColor = vis.golden
          ? '#ffbe55'
          : sim.tableNumber === 2
            ? '#6ec8ff'
            : sim.tableNumber === 3
              ? '#c490ff'
              : sim.tableNumber === 4
                ? '#ff8c2e'
                : sim.tableNumber === 5
                  ? belfryPhase === 3
                    ? '#ff4d63'
                    : belfryPhase === 2
                      ? '#a879e6'
                      : '#7cc7ff'
                  : '#ffbe55';
        realism.emitGiLightBleed(
          ctx,
          glowCache,
          vis.x,
          vis.y,
          bleedColor,
          vis.radius * 3.1,
          (vis.golden ? 0.14 : 0.12) + smoothedPulse * 0.14,
        );
      }
      renderMushroomBumper(
        ctx,
        vis,
        glowCache,
        sim.tableNumber,
        smoothedPulse,
        sim.belfryBoss
          ? {
              hits: sim.belfryBoss.bumperResonanceHits,
              maxHits: sim.belfryBoss.phase === 3 ? 4 : 5,
              phase: sim.belfryBoss.phase,
            }
          : undefined,
      );
    } else if (vis.type === 'slingshot') {
      const smoothedPulse = realism.sampleIncandescent(vis.id, vis.pulse);
      if (smoothedPulse > 0.06 && vis.points && vis.points.length >= 3) {
        const sx = (vis.points[0]!.x + vis.points[1]!.x + vis.points[2]!.x) / 3;
        const sy = (vis.points[0]!.y + vis.points[1]!.y + vis.points[2]!.y) / 3;
        realism.emitGiLightBleed(
          ctx,
          glowCache,
          sx,
          sy,
          artTheme.accent,
          50,
          0.12 + smoothedPulse * 0.14,
        );
      }
      renderSlingshot(ctx, vis, glowCache, sim.tableNumber, smoothedPulse);
    } else if (vis.type === 'kickback') {
      renderKickback(
        ctx,
        vis,
        glowCache,
        sim.tableNumber,
        sim.elapsedSeconds,
        sampleLamp,
        sim.leaderElement,
        sim.leaderColor,
      );
    } else if (vis.type === 'target') {
      const guided = sim.upperTargetGuideSide !== null && vis.bank === sim.upperTargetGuideSide;
      const guidePulse = guided && !vis.lit ? 0.5 + 0.5 * Math.sin(sim.elapsedSeconds * 11) : 0;
      const smoothedGlow = realism.sampleIncandescent(
        vis.id,
        vis.lit ? 0.95 : Math.max(guidePulse * 0.85, vis.pulse),
      );
      if (smoothedGlow > 0.18) {
        realism.emitGiLightBleed(
          ctx,
          glowCache,
          vis.x,
          vis.y,
          vis.lit ? artTheme.accent : '#ffbe55',
          34,
          0.12 + smoothedGlow * 0.1,
        );
      }
      renderDropTarget(
        ctx,
        vis,
        glowCache,
        guided,
        sim.elapsedSeconds,
        sim.tableNumber,
        smoothedGlow,
      );
    } else if (vis.type === 'spinner') {
      renderSpinner(ctx, vis, glowCache, sim.tableNumber);
    } else if (vis.type === 'mycelium-ring') {
      const charge = vis.charge ?? 0;
      const maxCharge = Math.max(1, vis.maxCharge ?? 3);
      const ringTarget = Math.min(1, charge / maxCharge + vis.pulse * 0.55);
      const smoothedRing = realism.sampleIncandescent(vis.id, ringTarget);
      if (smoothedRing > 0.08) {
        const ringColor =
          vis.theme === 'vortex'
            ? '#c490ff'
            : vis.theme === 'crystal'
              ? '#6ec8ff'
              : vis.theme === 'bellows'
                ? '#ff8c2e'
                : '#5bd1a4';
        realism.emitGiLightBleed(
          ctx,
          glowCache,
          vis.x,
          vis.y,
          ringColor,
          vis.radius * 3.1,
          0.13 + smoothedRing * 0.14,
        );
      }
      renderMyceliumRing(
        ctx,
        vis,
        sim.elapsedSeconds,
        glowCache,
        sim.tableNumber,
        sim.bellowsBoostTimer,
        sampleLamp,
      );
    } else if (vis.type === 'guard-post') {
      const smoothedGuard = realism.sampleIncandescent(
        vis.id,
        vis.lit ? 0.85 + vis.pulse * 0.15 : vis.pulse,
      );
      renderGuardPost(ctx, vis, glowCache, sim.tableNumber, sim.elapsedSeconds, smoothedGuard);
    } else if (vis.type === 'prism-reflector') {
      renderPrismReflector(ctx, vis, glowCache);
    } else if (vis.type === 'star-wheel') {
      renderStarWheel(ctx, vis, glowCache);
    } else if (vis.type === 'rune-gate') {
      renderRuneGate(ctx, vis, sim.elapsedSeconds, glowCache);
    } else if (vis.type === 'pressure-plate') {
      const smoothedPlate = realism.sampleIncandescent(
        vis.id,
        vis.lit ? 0.65 + vis.pulse * 0.35 : vis.pulse,
      );
      renderPressurePlate(ctx, vis, sim.elapsedSeconds, glowCache, sim.tableNumber, smoothedPlate);
    } else if (vis.type === 'brazier') {
      const smoothedBrazier = realism.sampleIncandescent(
        vis.id,
        vis.lit ? 0.85 + vis.pulse * 0.15 : vis.pulse,
      );
      if (smoothedBrazier > 0.1) {
        const flameCol =
          sim.tableNumber === 2
            ? '#54c8ff'
            : sim.tableNumber === 3
              ? '#c490ff'
              : sim.tableNumber === 4
                ? '#ff8c2e'
                : sim.tableNumber === 5
                  ? '#b68cff'
                  : '#4ee28a';
        realism.emitGiLightBleed(
          ctx,
          glowCache,
          vis.x,
          vis.y,
          flameCol,
          vis.radius * 3.6,
          0.14 + smoothedBrazier * 0.13,
        );
      }
      renderBrazier(ctx, vis, sim.elapsedSeconds, glowCache, sim.tableNumber, smoothedBrazier);
    } else if (vis.type === 'spore-geyser') {
      const smoothedGeyser = realism.sampleIncandescent(
        vis.id,
        vis.lit || vis.phase === 'erupting' ? 0.92 : (vis.phaseProgress ?? 0) * 0.65,
      );
      renderSporeGeyser(ctx, vis, sim.elapsedSeconds, glowCache, smoothedGeyser);
    } else if (vis.type === 'prism-turret') {
      const smoothedPrism = realism.sampleIncandescent(vis.id, vis.pulse);
      renderPrismTurret(ctx, vis, glowCache, sim.elapsedSeconds, smoothedPrism);
    } else if (vis.type === 'gravity-well') {
      const smoothedWell = realism.sampleIncandescent(vis.id, vis.pulse);
      renderGravityWell(ctx, vis, glowCache, smoothedWell);
    } else if (vis.type === 'forge-anvil') {
      const heat = Math.max(0, Math.min(3, vis.charge ?? 0));
      const smoothedAnvil = realism.sampleIncandescent(
        vis.id,
        Math.min(1, heat / 3 + vis.pulse * 0.6),
      );
      if (smoothedAnvil > 0.08) {
        realism.emitGiLightBleed(
          ctx,
          glowCache,
          vis.x,
          vis.y,
          '#ff8c2e',
          vis.radius * 3.5,
          0.14 + smoothedAnvil * 0.14,
        );
      }
      renderForgeAnvil(ctx, vis, glowCache, sim.elapsedSeconds, smoothedAnvil, sampleLamp);
    }
  }
  if (layout.phantomPendulum) {
    renderBelfryArenaMorph(ctx, layout, sim.belfryBoss, sim.enemies, sim.elapsedSeconds, glowCache);
  }
  if (sim.belfryBoss && sim.tableNumber === 5) {
    renderBelfryPhaseFixturesAndCraters(ctx, sim.belfryBoss, sim.elapsedSeconds, glowCache);
  }
  if (sim.belfryBoss && sim.belfryBoss.weakpointTimer > 0) {
    renderBelfryWeakpointBreach(ctx, sim.belfryBoss, sim.elapsedSeconds, glowCache);
  }
  if (layout.campHole) {
    const campStatus =
      sim.hp < sim.maxHp
        ? sim.campHoleHealedThisStage
          ? 'dimmed'
          : 'heal'
        : sim.campPrepCooldown <= 0
          ? 'prep-ready'
          : 'prep-cooldown';
    const prepRechargeFraction =
      sim.campPrepCooldown <= 0
        ? 1
        : Math.max(0, Math.min(1, 1 - sim.campPrepCooldown / CAMP_PREP_COOLDOWN_SECONDS));
    renderCampHole(
      ctx,
      layout.campHole.x,
      layout.campHole.y,
      layout.campHole.radius,
      world.balls.some((b) => b.campHoldTimer > 0),
      sim.campHoleHealedThisStage,
      sim.elapsedSeconds,
      glowCache,
      sim.tableNumber,
      campStatus,
      prepRechargeFraction,
    );
  }
  if (layout.upperSaucer && sim.upperSaucer) {
    renderUpperSaucerDynamic(
      ctx,
      layout.upperSaucer,
      sim.upperSaucer,
      sim.elapsedSeconds,
      sim.tableNumber,
      glowCache,
      Boolean(sim.belfryBoss?.p3AltarOvercharged),
    );
  }
  if (sim.captureRing) {
    renderCaptureRing(
      ctx,
      sim.captureRing,
      sim.lockedCaptureTargetId !== null,
      sim.elapsedSeconds,
      glowCache,
      sim.tableNumber,
    );
  }
  renderCaptureWindow(ctx, sim.captureWindow, sim.elapsedSeconds, glowCache, sim.tableNumber);

  // 3b. Dynamic dungeon Curse Tiles, Sealed Chest, Pickup Motes & Echo Bumpers
  for (let i = 0; i < sim.curseTiles.length; i += 1) {
    renderCurseTile(ctx, sim.curseTiles[i]!, sim.elapsedSeconds, glowCache, sim.tableNumber);
  }
  if (sim.dungeonChest) {
    renderDungeonChest(
      ctx,
      sim.dungeonChest,
      sim.elapsedSeconds,
      glowCache,
      sim.tableNumber,
      spriteLookup?.(`sealed_chest_t${sim.tableNumber}`),
    );
  }
  for (let i = 0; i < sim.pickupMotes.length; i += 1) {
    renderPickupMote(ctx, sim.pickupMotes[i]!, sim.elapsedSeconds, glowCache, sim.tableNumber);
  }
  for (let i = 0; i < sim.echoBumpers.length; i += 1) {
    const echo = sim.echoBumpers[i]!;
    const smoothedEcho = realism.sampleIncandescent(`echo-${echo.id}`, echo.pulse);
    renderEchoBumper(ctx, echo, sim.elapsedSeconds, glowCache, sim.tableNumber, smoothedEcho);
  }

  // 3c. Upcoming wave summon warning halos during the 1.8s wave transition buffer
  if (sim.waveTransitionTimer > 0 && sim.pendingWaveSpawns.length > 0) {
    const remainingRatio = Math.max(0, Math.min(1, sim.waveTransitionTimer / 1.8));
    for (let i = 0; i < sim.pendingWaveSpawns.length; i += 1) {
      renderWaveSummonIndicator(
        ctx,
        sim.pendingWaveSpawns[i]!,
        remainingRatio,
        sim.elapsedSeconds,
        glowCache,
        sim.tableNumber,
      );
    }
  }

  // 3d. Concentric ground resonance waves & shockwaves (zero shadowBlur, zero setLineDash)
  for (let i = 0; i < sim.resonanceWaves.length; i += 1) {
    renderResonanceWave(ctx, sim.resonanceWaves[i]!, glowCache);
  }

  // 4. Dungeon enemies
  const activeBallDecks = getActiveBallDecks(sim);
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const enemy = sim.enemies[i]!;
    const isQueued = i === sim.activeEnemyIndex;
    const onCameraDeck = enemy.deck === sim.camera.activeDeck;
    const isActiveQueue = isQueued && onCameraDeck && activeBallDecks.has(enemy.deck);
    const isQueuedOffDeck =
      !sim.singleScreen &&
      !isActiveQueue &&
      !onCameraDeck &&
      (isQueued || enemy.chargeProgress > 0.01);
    const enemySprite =
      enemy.creatureId === 'boss_clockwork_lord' && sim.belfryBoss?.phase === 2
        ? (spriteLookup?.('boss_clockwork_lord_p2') ?? spriteLookup?.(enemy.creatureId))
        : enemy.creatureId === 'boss_clockwork_lord' && sim.belfryBoss?.phase === 3
          ? (spriteLookup?.('boss_clockwork_lord_p3') ?? spriteLookup?.(enemy.creatureId))
          : spriteLookup?.(enemy.creatureId);
    renderEnemy(
      ctx,
      enemy,
      isActiveQueue,
      enemy.id === sim.lockedCaptureTargetId,
      sim.elapsedSeconds,
      glowCache,
      enemySprite,
      sim.tableNumber,
      isQueuedOffDeck,
      sim.belfryBoss?.phase,
    );
  }

  // 4b. Flying heart capture ball, curved Bezier magic projectiles & short-range frost crackle arcs
  renderCaptureProjectile(ctx, sim.captureProjectile, glowCache);
  for (let i = 0; i < sim.arcProjectiles.length; i += 1) {
    renderArcProjectile(ctx, sim.arcProjectiles[i]!, glowCache);
  }
  for (let i = 0; i < sim.frostArcs.length; i += 1) {
    renderFrostArc(ctx, sim.frostArcs[i]!, glowCache);
  }

  // 5. Plunger & Lower + Upper Flippers
  renderPlunger(
    ctx,
    layout.launchLane,
    world.plunger,
    world.ball.atPlungerRest,
    sim.tableNumber,
    glowCache,
    sampleLamp,
  );
  renderFlipper(ctx, world.flippers.left, sim.tableNumber);
  renderFlipper(ctx, world.flippers.right, sim.tableNumber);
  if (world.flippers.upperLeft) renderFlipper(ctx, world.flippers.upperLeft, sim.tableNumber);
  if (world.flippers.upperRight) renderFlipper(ctx, world.flippers.upperRight, sim.tableNumber);

  // 6a. Lock Vault dynamic 3D drop targets, sliding iron gate, scoop glow & stored chrome balls
  if (layout.lockVault && sim.vaultState) {
    renderLockVaultDynamic(
      ctx,
      layout.lockVault,
      sim.vaultState,
      sim.elapsedSeconds,
      sim.tableNumber,
      glowCache,
      sampleLamp,
    );
  }

  // 6a2. Upper Arch Mechanical Diverter dynamic 3D blade & dual-route arrow inserts
  if (layout.diverter && sim.diverter) {
    renderUpperDiverterDynamic(
      ctx,
      layout.diverter,
      sim.diverter,
      sim.elapsedSeconds,
      sim.tableNumber,
      glowCache,
      sampleLamp,
    );
  }
  if (layout.lowerLaunchExit) {
    renderLowerLaunchDiverterDynamic(
      ctx,
      layout.launchLane,
      layout.lowerLaunchExit,
      sim.lowerLaunchDiverter,
      sim.elapsedSeconds,
      sim.tableNumber,
      glowCache,
      sampleLamp,
    );
  }

  // 6a3. Upper Wall-Mounted Sweeping Ballista dynamic bow, aiming chevrons & countdown arc
  if (layout.upperBallista && sim.upperBallista) {
    renderUpperBallistaDynamic(
      ctx,
      layout.upperBallista,
      sim.upperBallista,
      sim.elapsedSeconds,
      sim.tableNumber,
      glowCache,
      sampleLamp,
    );
  }

  // 6b. Playfield-level pinball(s) (BELOW elevated wireform ramp structure)
  const activeEnchantKind = sim.ballEnchantTimer > 0 ? sim.ballEnchantKind : null;
  const isBallTempered = sim.temperedBallTimer > 0;
  const hasRampSurge = sim.rampSurgeTimer > 0 || sim.vaultSurgeTimer > 0;
  const hasDivertedStrike = sim.divertedStrikeTimer > 0;
  const hasCampPrepBuff = sim.campPrepBuffTimer > 0;
  let hasElevatedBall = false;
  for (let i = 0; i < world.balls.length; i += 1) {
    const b = world.balls[i]!;
    if (b.elevation === 'elevated') {
      hasElevatedBall = true;
      continue;
    }
    const trail = sim.ballTrails.get(b.id) ?? (i === 0 ? sim.ballTrail : []);
    const ambient = realism.sampleBallAmbientLight(b.x, b.y);
    const cap = sim.vaultState?.capturingBall;
    const isCapturingThis = Boolean(b.vaultCaptured && cap && cap.ballId === b.id);
    if (isCapturingThis && cap) {
      const progress = Math.max(0, Math.min(1, 1 - cap.timer / Math.max(1e-4, cap.duration)));
      const shrink = 1 - progress * (cap.mode === 'lock1' ? 0.45 : 0.25);
      ctx.save();
      ctx.globalAlpha = cap.mode === 'lock1' ? Math.max(0.2, 1 - progress * 0.7) : 1;
      ctx.translate(b.x, b.y);
      ctx.scale(shrink, shrink);
      ctx.translate(-b.x, -b.y);
      renderBall(
        ctx,
        b,
        [],
        glowCache,
        sim.leaderColor,
        sim.rankLevel,
        sim.elapsedSeconds,
        i > 0,
        sim.tableNumber,
        activeEnchantKind,
        isBallTempered,
        ambient.color,
        ambient.strength,
        hasRampSurge,
        hasDivertedStrike,
        hasCampPrepBuff,
      );
      ctx.restore();
      continue;
    }
    renderBall(
      ctx,
      b,
      trail,
      glowCache,
      sim.leaderColor,
      sim.rankLevel,
      sim.elapsedSeconds,
      i > 0,
      sim.tableNumber,
      activeEnchantKind,
      isBallTempered,
      ambient.color,
      ambient.strength,
      hasRampSurge,
      hasDivertedStrike,
      hasCampPrepBuff,
    );
  }

  // 6c. Elevated wireform ramp under-layer (drop shadow, pillars, entrance arch, lower rails & clamps)
  if (layout.elevatedRamps && layout.elevatedRamps.length > 0) {
    if (backdropCache) {
      backdropCache.drawRampUnderLayer(ctx, layout, clampedDpr);
    } else {
      renderElevatedRampUnderLayer(ctx, layout);
    }
  }

  // 6d. Elevated pinball(s) riding the wireform ramp (Z-scaled with dynamic ground-projected shadow)
  if (hasElevatedBall) {
    for (let i = 0; i < world.balls.length; i += 1) {
      const b = world.balls[i]!;
      if (b.elevation !== 'elevated') continue;
      const trail = sim.ballTrails.get(b.id) ?? (i === 0 ? sim.ballTrail : []);
      const ambient = realism.sampleBallAmbientLight(b.x, b.y);
      renderBall(
        ctx,
        b,
        trail,
        glowCache,
        sim.leaderColor,
        sim.rankLevel,
        sim.elapsedSeconds,
        i > 0,
        sim.tableNumber,
        activeEnchantKind,
        isBallTempered,
        ambient.color,
        ambient.strength,
        hasRampSurge,
        hasDivertedStrike,
        hasCampPrepBuff,
      );
    }
  }

  // 6e. Elevated wireform ramp over-layer (upper specular guard wires, 3D entrance gantry & exit hood)
  if (layout.elevatedRamps && layout.elevatedRamps.length > 0) {
    if (backdropCache) {
      backdropCache.drawRampOverLayer(ctx, layout, clampedDpr);
    } else {
      renderElevatedRampOverLayer(ctx, layout);
    }
    renderRampGantryLights(ctx, layout, sim, glowCache, sampleLamp);
  }

  // 7. World-space playfield particles, shockwaves & ultimate ceremony flash
  effects.renderPlayfieldEffects(ctx, sim, glowCache);
  if (sim.tableNumber === 5 && sim.belfryBoss && sim.belfryBoss.phaseCutsceneTimer > 0) {
    renderBelfryStasisBallHalos(ctx, sim, glowCache);
  }

  // 8. Foreground Overpass Occlusion Layer (waist bridge cornice cap, animated spring wire gates,
  //    overhead return rail clamps) rendered AFTER balls/particles and BEFORE HUD floating text
  renderOverpassLayer(ctx, sim, realism);

  ctx.restore(); // End world-space playfield pass

  // 9. Restrained Parallax Playfield Glass Glare Layer (ABOVE overpass, BELOW all HUD/floating text)
  renderPlayfieldGlassGlare(ctx, sim);

  // 10. World-space floating damage numbers & optional ?debug=1 wireframe (crisp above glass glare)
  ctx.save();
  ctx.translate(shake.x, -camera.cameraY + shake.y);
  effects.renderWorldHud(ctx, sim);
  ctx.restore();

  // --- SCREEN-SPACE OVERLAY PASS ---
  if (sim.tableNumber === 5 && sim.belfryBoss) {
    renderBelfryPressureAtmosphere(ctx, sim);
  }
  if (layout.isTwinDeck && !layout.singleScreen) {
    renderMiniDeckBar(ctx, sim);
    renderCrossDeckWarnings(ctx, sim, suppressTopCue);
    renderVaultBallSaverBadge(ctx, sim.vaultState, layout.width, sim.elapsedSeconds);
  }
  if (sim.belfryBoss && sim.tableNumber === 5) {
    const cutsceneSpriteId =
      sim.belfryBoss.phaseCutsceneToPhase === 3
        ? 'boss_clockwork_lord_p3'
        : 'boss_clockwork_lord_p2';
    const cutsceneBossSprite =
      spriteLookup?.(cutsceneSpriteId) ?? spriteLookup?.('boss_clockwork_lord') ?? null;
    renderBelfryCutsceneOverlay(ctx, sim, cutsceneBossSprite, glowCache);
    renderBelfryTopBossBar(ctx, sim, glowCache);
  }
  effects.renderScreenOverlay(ctx, sim, suppressTopCue);

  ctx.restore();
}
