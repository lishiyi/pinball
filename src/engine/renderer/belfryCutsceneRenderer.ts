import { BELFRY_PHASE_CUTSCENE_SKIP_LOCK } from '../simulation/belfryBoss';
import { BELFRY_P2_GEAR_OVERLOAD_CHARGE_THRESHOLD } from '../simulation/belfryPhaseArena';
import type { BelfryBossState, RoomSimulation } from '../simulation/types';
import type { TableLayout } from '../tableBuilder';
import { renderBelfryBossRearGearHalo } from './belfryRenderer';
import {
  drawAdditiveGlow,
  type OffscreenCanvasLike,
  type OffscreenGlowCache,
} from './offscreenCache';
import { hexToRgba } from './playfieldInserts';

interface ShatterSlab {
  readonly points: readonly (readonly [number, number])[];
  readonly minX: number;
  readonly minY: number;
  readonly w: number;
  readonly h: number;
  readonly cx: number;
  readonly cy: number;
  readonly dirX: number;
  readonly fallBoost: number;
  readonly rotSpeed: number;
  readonly delay: number;
}

function makeSlab(
  points: readonly (readonly [number, number])[],
  dirX: number,
  fallBoost: number,
  rotSpeed: number,
  delay: number,
): ShatterSlab {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < points.length; i += 1) {
    const [x, y] = points[i]!;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    sumX += x;
    sumY += y;
  }
  return {
    points,
    minX,
    minY,
    w: Math.max(1, maxX - minX),
    h: Math.max(1, maxY - minY),
    cx: sumX / points.length,
    cy: sumY / points.length,
    dirX,
    fallBoost,
    rotSpeed,
    delay,
  };
}

// 8 deterministic polygonal stone slabs partitioning the single-screen Table 5 playfield (x=14..318, y=676..1266)
const SHATTER_SLABS: readonly ShatterSlab[] = [
  makeSlab(
    [
      [14, 676],
      [166, 676],
      [166, 816],
      [14, 838],
    ],
    -1.05,
    0.85,
    -0.55,
    0.0,
  ),
  makeSlab(
    [
      [166, 676],
      [318, 676],
      [318, 838],
      [166, 816],
    ],
    1.05,
    0.88,
    0.58,
    0.02,
  ),
  makeSlab(
    [
      [14, 838],
      [166, 816],
      [148, 962],
      [14, 984],
    ],
    -1.25,
    1.02,
    -0.72,
    0.04,
  ),
  makeSlab(
    [
      [166, 816],
      [318, 838],
      [318, 984],
      [148, 962],
    ],
    1.25,
    1.06,
    0.7,
    0.06,
  ),
  makeSlab(
    [
      [14, 984],
      [148, 962],
      [178, 1112],
      [14, 1126],
    ],
    -1.15,
    1.18,
    -0.64,
    0.08,
  ),
  makeSlab(
    [
      [148, 962],
      [318, 984],
      [318, 1126],
      [178, 1112],
    ],
    1.15,
    1.22,
    0.66,
    0.1,
  ),
  makeSlab(
    [
      [14, 1126],
      [178, 1112],
      [166, 1266],
      [14, 1266],
    ],
    -0.95,
    1.34,
    -0.48,
    0.12,
  ),
  makeSlab(
    [
      [178, 1112],
      [318, 1126],
      [318, 1266],
      [166, 1266],
    ],
    0.95,
    1.38,
    0.5,
    0.14,
  ),
];

const FRACTURE_PATHS: readonly (readonly (readonly [number, number])[])[] = [
  [
    [166, 796],
    [130, 845],
    [82, 878],
    [22, 842],
  ],
  [
    [166, 796],
    [210, 840],
    [264, 882],
    [314, 838],
  ],
  [
    [166, 796],
    [154, 886],
    [148, 962],
    [178, 1112],
    [166, 1258],
  ],
  [
    [148, 962],
    [92, 998],
    [20, 984],
  ],
  [
    [148, 962],
    [226, 996],
    [314, 984],
  ],
  [
    [178, 1112],
    [96, 1138],
    [20, 1126],
  ],
  [
    [178, 1112],
    [252, 1142],
    [314, 1126],
  ],
];

function drawFractureNetwork(
  ctx: CanvasRenderingContext2D,
  progress: number,
  isPhase3: boolean,
): void {
  const glowColor = isPhase3 ? '#ff4d63' : '#a879e6';
  const coreColor = isPhase3 ? '#fff2c4' : '#ffd87a';
  const alpha = Math.max(0, Math.min(1, progress));
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let p = 0; p < FRACTURE_PATHS.length; p += 1) {
    const pts = FRACTURE_PATHS[p]!;
    const segCount = pts.length - 1;
    const drawLimit = alpha * segCount;
    if (drawLimit <= 0.01) continue;
    ctx.beginPath();
    ctx.moveTo(pts[0]![0], pts[0]![1]);
    for (let s = 0; s < segCount; s += 1) {
      const segFrac = Math.max(0, Math.min(1, drawLimit - s));
      if (segFrac <= 0) break;
      const a = pts[s]!;
      const b = pts[s + 1]!;
      ctx.lineTo(a[0] + (b[0] - a[0]) * segFrac, a[1] + (b[1] - a[1]) * segFrac);
    }
    ctx.strokeStyle = hexToRgba(glowColor, 0.78 * alpha);
    ctx.lineWidth = 5.5;
    ctx.stroke();
    ctx.strokeStyle = hexToRgba(coreColor, 0.92 * alpha);
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Renders Beats 1 & 2 (0.00s..1.08s) in world space directly over the newly revealed target backdrop:
 * - Beat 1 (0.00..0.42s): Old arena stays visible while luminous cracks spiderweb out from the Boss.
 * - Beat 2 (0.42..1.08s): 8 polygonal slabs clipped to their exact bounding boxes plummet into the
 *   P2 abyss or rip outward along a blazing P3 crimson rift.
 * Strictly zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderBelfryShatterBackdropTransition(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  belfry: BelfryBossState,
  oldBackdropCanvas: OffscreenCanvasLike | null,
  glowCache: OffscreenGlowCache,
): void {
  if (belfry.phaseCutsceneTimer <= 0 || belfry.phaseCutsceneDuration <= 0) return;

  const elapsed = Math.max(0, belfry.phaseCutsceneDuration - belfry.phaseCutsceneTimer);
  if (elapsed >= 1.12) return;

  const isPhase3 = belfry.phaseCutsceneToPhase === 3;
  const srcW = oldBackdropCanvas?.width ?? 0;
  const srcH = oldBackdropCanvas?.height ?? 0;
  const hasOld = Boolean(oldBackdropCanvas && srcW > 0 && srcH > 0);
  const srcScaleX = hasOld ? srcW / layout.width : 1;
  const srcScaleY = hasOld ? srcH / layout.worldHeight : 1;

  // Beat 1 (0.00..0.42s): intact old arena cracking violently
  if (elapsed < 0.42) {
    const crackProg = Math.min(1, elapsed / 0.36);
    if (hasOld && oldBackdropCanvas) {
      ctx.drawImage(oldBackdropCanvas as CanvasImageSource, 0, 0, layout.width, layout.worldHeight);
    }
    drawFractureNetwork(ctx, crackProg, isPhase3);
    drawAdditiveGlow(
      ctx,
      glowCache,
      166,
      796,
      isPhase3 ? '#ff4d63' : '#c58aff',
      64 + crackProg * 90,
      0.32 + crackProg * 0.25,
    );
    return;
  }

  // Beat 2 (0.42..1.08s): 8 slabs collapse/tear away revealing the new backdrop already drawn below
  const shatterT = Math.min(1, (elapsed - 0.42) / 0.64);
  if (isPhase3 && shatterT < 0.85) {
    // Blazing crimson-gold dimensional rift down the center
    const riftAlpha = Math.sin(Math.min(1, shatterT / 0.85) * Math.PI) * 0.62;
    drawAdditiveGlow(ctx, glowCache, 166, 952, '#ff4d63', 165, riftAlpha);
    drawAdditiveGlow(ctx, glowCache, 166, 796, '#ffd87a', 120, riftAlpha * 0.85);
  }

  const edgeColor = isPhase3 ? '#ff6b80' : '#c58aff';
  const rimCore = '#ffd87a';

  for (let i = 0; i < SHATTER_SLABS.length; i += 1) {
    const slab = SHATTER_SLABS[i]!;
    const localT = Math.max(0, Math.min(1, (shatterT - slab.delay) / (1 - slab.delay)));
    if (localT >= 1) continue;
    const easeIn = localT * localT;
    const alpha = Math.max(0, 1 - localT * localT * 1.15);
    if (alpha <= 0.02) continue;

    let tx = 0;
    let ty = 0;
    let rot = 0;
    let scale = 1;
    if (isPhase3) {
      // P2 -> P3: dimensional tear ripping slabs outward & expanding past screen edges
      tx = slab.dirX * easeIn * 175;
      ty = (slab.cy - 952) * easeIn * 0.48;
      rot = slab.rotSpeed * easeIn * 0.9;
      scale = 1 + easeIn * 0.14;
    } else {
      // P1 -> P2: floor collapses downward into the abyssal clockwork pit
      tx = slab.dirX * easeIn * 44;
      ty = easeIn * 145 * slab.fallBoost;
      rot = slab.rotSpeed * easeIn * 0.72;
      scale = Math.max(0.42, 1 - easeIn * 0.44);
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(slab.cx + tx, slab.cy + ty);
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    ctx.translate(-slab.cx, -slab.cy);

    ctx.beginPath();
    ctx.moveTo(slab.points[0]![0], slab.points[0]![1]);
    for (let k = 1; k < slab.points.length; k += 1) {
      ctx.lineTo(slab.points[k]![0], slab.points[k]![1]);
    }
    ctx.closePath();

    ctx.save();
    ctx.clip();
    if (hasOld && oldBackdropCanvas) {
      // Copy ONLY this slab's tight bounding-box sub-region for minimal pixel overdraw
      ctx.drawImage(
        oldBackdropCanvas as CanvasImageSource,
        slab.minX * srcScaleX,
        slab.minY * srcScaleY,
        slab.w * srcScaleX,
        slab.h * srcScaleY,
        slab.minX,
        slab.minY,
        slab.w,
        slab.h,
      );
    } else {
      ctx.fillStyle = isPhase3 ? '#181028' : '#121524';
      ctx.fillRect(slab.minX, slab.minY, slab.w, slab.h);
    }
    ctx.restore();

    // Glowing fracture bevel rim
    ctx.strokeStyle = hexToRgba(edgeColor, 0.85);
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.strokeStyle = hexToRgba(rimCore, 0.75);
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Renders subtle stasis energy halos around live playfield balls while time is frozen
 * during the Table 5 phase cutscene (visual reassurance that balls are safely suspended).
 */
export function renderBelfryStasisBallHalos(
  ctx: CanvasRenderingContext2D,
  sim: RoomSimulation,
  glowCache: OffscreenGlowCache,
): void {
  const belfry = sim.belfryBoss;
  if (!belfry || belfry.phaseCutsceneTimer <= 0) return;
  const isPhase3 = belfry.phaseCutsceneToPhase === 3;
  const color = isPhase3 ? '#ffd87a' : '#8fd3ff';
  const pulse = 0.5 + 0.5 * Math.sin(sim.elapsedSeconds * 12);
  for (let i = 0; i < sim.world.balls.length; i += 1) {
    const b = sim.world.balls[i]!;
    if (b.respawnTimer > 0 || b.inLaunchLane) continue;
    drawAdditiveGlow(ctx, glowCache, b.x, b.y, color, b.radius * 2.6, 0.24 + pulse * 0.14);
    ctx.save();
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius + 4 + pulse * 2, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba(color, 0.75);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Renders screen-space oppressive atmosphere vignettes for Table 5:
 * - P2 when Boss charge >= 65%: pulsing amethyst-gold overload edge pressure
 * - P3 when p3EclipseSqueezeIntensity > 0.05: crimson blood-moon heartbeat edge vignette
 * Strictly zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderBelfryPressureAtmosphere(
  ctx: CanvasRenderingContext2D,
  sim: RoomSimulation,
): void {
  const belfry = sim.belfryBoss;
  if (!belfry || sim.tableNumber !== 5 || belfry.phaseCutsceneTimer > 0) return;
  const w = sim.layout.width;
  const h = sim.camera.viewportHeight;

  if (belfry.phase === 2) {
    const boss = sim.enemies.find((e) => e.isBoss && e.alive);
    if (!boss || boss.broken || boss.chargeProgress < BELFRY_P2_GEAR_OVERLOAD_CHARGE_THRESHOLD) {
      return;
    }
    const pulse = 0.5 + 0.5 * Math.sin(sim.elapsedSeconds * 8.5);
    const alpha = 0.1 + pulse * 0.09;
    const g = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.34, w * 0.5, h * 0.45, h * 0.68);
    g.addColorStop(0, 'rgba(168, 121, 230, 0)');
    g.addColorStop(1, `rgba(116, 56, 184, ${alpha.toFixed(3)})`);
    ctx.save();
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    return;
  }

  if (belfry.phase === 3 && belfry.p3EclipseSqueezeIntensity > 0.05) {
    const inten = belfry.p3EclipseSqueezeIntensity;
    const heartbeat = 0.5 + 0.5 * Math.sin(sim.elapsedSeconds * 11.0);
    const alpha = (0.14 + heartbeat * 0.14) * inten;
    const g = ctx.createRadialGradient(w * 0.5, h * 0.42, w * 0.3, w * 0.5, h * 0.42, h * 0.66);
    g.addColorStop(0, 'rgba(216, 30, 70, 0)');
    g.addColorStop(1, `rgba(176, 18, 52, ${alpha.toFixed(3)})`);
    ctx.save();
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

/**
 * Renders the Beat 3 (0.82s..1.72s) anime/arcade Boss Awakening Cut-In Portrait Banner
 * and the skip hint capsule in screen space.
 * Strictly zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderBelfryCutsceneOverlay(
  ctx: CanvasRenderingContext2D,
  sim: RoomSimulation,
  bossSprite: CanvasImageSource | null | undefined,
  glowCache: OffscreenGlowCache,
): void {
  const belfry = sim.belfryBoss;
  if (!belfry || sim.tableNumber !== 5 || belfry.phaseCutsceneTimer <= 0) return;

  const w = sim.layout.width;
  const h = sim.camera.viewportHeight;
  const elapsed = Math.max(0, belfry.phaseCutsceneDuration - belfry.phaseCutsceneTimer);
  const isPhase3 = belfry.phaseCutsceneToPhase === 3;

  // Beat 1 initial shatter flash (0.00..0.20s)
  if (elapsed < 0.2) {
    const flashAlpha = (1 - elapsed / 0.2) * (isPhase3 ? 0.55 : 0.42);
    ctx.save();
    ctx.fillStyle = isPhase3
      ? `rgba(255, 224, 198, ${flashAlpha.toFixed(3)})`
      : `rgba(232, 224, 255, ${flashAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // Beat 3 (0.80s..1.78s): Awakening Portrait Cut-In Banner
  if (elapsed >= 0.78 && elapsed <= 1.82) {
    const enterT = Math.max(0, Math.min(1, (elapsed - 0.78) / 0.16));
    const exitT = Math.max(0, Math.min(1, (1.82 - elapsed) / 0.18));
    const bannerEase = Math.min(1 - (1 - enterT) * (1 - enterT), exitT);
    const slideOffset = (1 - bannerEase) * w * 0.55;

    ctx.save();
    // Dramatic dark letterbox & backdrop dim
    ctx.fillStyle = `rgba(6, 5, 14, ${(bannerEase * 0.52).toFixed(3)})`;
    ctx.fillRect(0, 38, w, h - 38);

    const bandTop = 190;
    const bandH = 236;
    const skew = 12;

    // Slanted full-width gothic banner polygon
    ctx.save();
    ctx.translate(slideOffset * (isPhase3 ? -1 : 1), 0);
    ctx.beginPath();
    ctx.moveTo(-12, bandTop + skew);
    ctx.lineTo(w + 12, bandTop - skew);
    ctx.lineTo(w + 12, bandTop + bandH - skew);
    ctx.lineTo(-12, bandTop + bandH + skew);
    ctx.closePath();

    const bandGrad = ctx.createLinearGradient(0, bandTop, w, bandTop + bandH);
    if (isPhase3) {
      bandGrad.addColorStop(0, 'rgba(34, 8, 22, 0.96)');
      bandGrad.addColorStop(0.5, 'rgba(72, 14, 34, 0.96)');
      bandGrad.addColorStop(1, 'rgba(28, 6, 18, 0.96)');
    } else {
      bandGrad.addColorStop(0, 'rgba(18, 12, 36, 0.96)');
      bandGrad.addColorStop(0.5, 'rgba(44, 24, 72, 0.96)');
      bandGrad.addColorStop(1, 'rgba(20, 14, 38, 0.96)');
    }
    ctx.fillStyle = bandGrad;
    ctx.fill();

    // Solid polygon speed-lines clipped inside the banner (zero setLineDash)
    ctx.save();
    ctx.clip();
    const stripeColor = isPhase3 ? 'rgba(255, 100, 124, 0.16)' : 'rgba(204, 156, 255, 0.15)';
    ctx.fillStyle = stripeColor;
    for (let i = 0; i < 6; i += 1) {
      const sy = bandTop + 18 + i * 36;
      const sx = ((sim.elapsedSeconds * 420 + i * 73) % (w + 160)) - 120;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 110, sy - 6);
      ctx.lineTo(sx + 92, sy + 2);
      ctx.lineTo(sx - 18, sy + 8);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Top & bottom metallic gothic borders
    ctx.strokeStyle = isPhase3 ? '#ff6b80' : '#d6b26e';
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.strokeStyle = '#fff1c2';
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // Centered Boss Awakening Portrait (cleanly spaced above title block, zoom-settle 1.22 -> 1.0)
    const portraitX = w * 0.5;
    const portraitY = bandTop + 76;
    const zoom = 1.0 + (1 - enterT) * 0.22;
    drawAdditiveGlow(
      ctx,
      glowCache,
      portraitX,
      portraitY,
      isPhase3 ? '#ff4d63' : '#c58aff',
      84,
      0.52 * bannerEase,
    );
    drawAdditiveGlow(ctx, glowCache, portraitX, portraitY, '#ffd87a', 58, 0.38 * bannerEase);

    ctx.save();
    ctx.translate(portraitX, portraitY);
    ctx.scale(zoom, zoom);
    renderBelfryBossRearGearHalo(ctx, 42, sim.elapsedSeconds * 1.4, belfry.phaseCutsceneToPhase);
    if (bossSprite) {
      const size = 110;
      ctx.drawImage(bossSprite, -size * 0.5, -size * 0.5, size, size);
    } else {
      // Crisp fallback emblem crest when WebP sprite is absent (Node/headless tests)
      ctx.beginPath();
      ctx.arc(0, 0, 38, 0, Math.PI * 2);
      ctx.fillStyle = isPhase3 ? '#5c142a' : '#2e1e4c';
      ctx.fill();
      ctx.strokeStyle = '#ffd87a';
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
    ctx.restore();

    // Phase Awakening Title & Lore Subtitle (well clear of both portrait bottom y~321 and slanted border y~414)
    const titleY = bandTop + 162;
    const subY = bandTop + 186;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const titleText = isPhase3 ? 'PHASE III · 午夜破晓' : 'PHASE II · 齿轮暴走';
    const subText = isPhase3 ? '苍穹碎裂 · 血月终焉降临' : '钟楼崩塌 · 坠入时骸深渊';

    ctx.font = '900 18px sans-serif';
    ctx.fillStyle = 'rgba(12, 6, 18, 0.88)';
    ctx.fillText(titleText, w * 0.5 + 1.5, titleY + 1.5);
    ctx.fillStyle = isPhase3 ? '#ffe08a' : '#fff0c4';
    ctx.fillText(titleText, w * 0.5, titleY);

    ctx.font = '700 12px sans-serif';
    ctx.fillStyle = 'rgba(12, 6, 18, 0.82)';
    ctx.fillText(subText, w * 0.5 + 1, subY + 1);
    ctx.fillStyle = isPhase3 ? '#ff9eb0' : '#dcc0ff';
    ctx.fillText(subText, w * 0.5, subY);

    ctx.restore();
    ctx.restore();
  }

  // Subtle bottom tap-to-fast-forward pill once 0.35s skip lock has passed
  if (elapsed >= BELFRY_PHASE_CUTSCENE_SKIP_LOCK && belfry.phaseCutsceneTimer > 0.2) {
    const pillW = 148;
    const pillH = 24;
    const px = (w - pillW) * 0.5;
    const py = h - 46;
    ctx.save();
    ctx.globalAlpha = belfry.phaseCutsceneFastForwarded ? 0.95 : 0.78;
    ctx.beginPath();
    ctx.roundRect(px, py, pillW, pillH, 12);
    ctx.fillStyle = 'rgba(14, 10, 24, 0.82)';
    ctx.fill();
    ctx.strokeStyle = belfry.phaseCutsceneFastForwarded ? '#ffd87a' : 'rgba(214, 178, 110, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.font = '700 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = belfry.phaseCutsceneFastForwarded ? '#ffe8a8' : '#e4dcf8';
    ctx.fillText(
      belfry.phaseCutsceneFastForwarded ? '快进中 ▸▸' : '点击任意处快进 ▸▸',
      w * 0.5,
      py + pillH * 0.5 + 0.5,
    );
    ctx.restore();
  }
}
