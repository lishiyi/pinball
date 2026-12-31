import type { StageEnemySpawn, TableNumber } from '../../../data/biomes';
import { ELEMENT_META } from '../../../data/creatures';
import type { CaptureRingMechanic } from '../../mechanics/builtInMechanics';
import type { ActiveCaptureProjectile, SimEnemy } from '../../tableSimulation';
import { renderBelfryBossFrontPhaseOverlay, renderBelfryBossRearGearHalo } from '../belfryRenderer';
import {
  drawContrastArcGauge,
  drawMiniaturePedestal,
  getChargeGaugeColor,
} from '../miniaturePrimitives';
import { drawAdditiveGlow, type OffscreenGlowCache } from '../offscreenCache';
import {
  drawBeveledMetalBase,
  drawPlayfieldInsert,
  drawRecessedWell,
  drawRotatingRuneSegments,
  drawSolidProgressArc,
  getTableArtTheme,
  hexToRgba,
} from '../playfieldInserts';
import { renderBossDamageCracks, renderBossFigurine } from './bossSculptures';
import {
  renderDirectionalHitFlash,
  renderEliteFigurine,
  renderMimicFigurine,
  renderNormalOrSummonFigurine,
} from './enemySculptures';

export function renderCaptureRing(
  ctx: CanvasRenderingContext2D,
  ring: CaptureRingMechanic,
  hasTarget: boolean,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber = 1,
): void {
  const vis = ring.getVisualState();
  if (!hasTarget && vis.pulse <= 0.02) return;

  const theme = getTableArtTheme(tableNumber);
  const ready = ring.isReady();
  const cdFrac = ring.getCooldownFraction();
  const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 7.2);
  const bob = ready ? 1 + (pulse - 0.5) * 0.08 : 1;
  const r = vis.radius * bob;

  drawAdditiveGlow(
    ctx,
    glowCache,
    vis.x,
    vis.y,
    '#ff7eb6',
    r * 2.3,
    ready ? 0.34 + pulse * 0.16 : 0.16,
  );

  drawBeveledMetalBase(ctx, vis.x, vis.y, r + 1.8, theme, {
    rivetCount: 4,
    rivetRadius: 1.35,
    rivetOffset: r + 1.1,
    lit: ready,
    outerLip: 2.0,
  });

  drawRecessedWell(ctx, {
    x: vis.x,
    y: vis.y,
    radius: r - 0.5,
    rimLight: ready ? '#ffc2de' : theme.metalLight,
    rimDark: ready ? '#9c3668' : theme.metalDark,
    glowColor: '#ff7eb6',
    glowAlpha: ready ? 0.86 : 0.32,
    swirlAngle: elapsedSeconds * (ready ? 1.8 : 0.6),
    swirlArms: 3,
  });

  ctx.save();
  ctx.translate(vis.x, vis.y);

  drawPlayfieldInsert(ctx, {
    x: 0,
    y: 0,
    radius: r * 0.72,
    color: '#ff7eb6',
    lit: ready,
    intensity: ready ? 0.82 + pulse * 0.14 : 0.2,
    shape: 'circle',
  });

  for (let i = 0; i < 4; i += 1) {
    ctx.save();
    ctx.rotate(Math.PI * 0.25 + i * Math.PI * 0.5);
    ctx.beginPath();
    ctx.moveTo(r + 0.6, -2.6);
    ctx.lineTo(r * 0.64, -1.2);
    ctx.lineTo(r * 0.64, 1.2);
    ctx.lineTo(r + 0.6, 2.6);
    ctx.closePath();
    ctx.fillStyle = ready ? theme.metalHighlight : theme.metalMid;
    ctx.fill();
    ctx.strokeStyle = 'rgba(12, 8, 18, 0.78)';
    ctx.lineWidth = 0.75;
    ctx.stroke();
    ctx.restore();
  }

  if (cdFrac > 0) {
    drawSolidProgressArc(ctx, 0, 0, r + 4.2, 1 - cdFrac, '#ffbe55', 2.4);
  }

  ctx.save();
  const hs = ready ? 1.0 : 0.86;
  ctx.scale(hs, hs);
  ctx.beginPath();
  ctx.moveTo(0, 4.8);
  ctx.bezierCurveTo(-5.8, 1.2, -6.2, -4.4, -2.7, -4.6);
  ctx.bezierCurveTo(-0.8, -4.7, 0, -2.8, 0, -2.2);
  ctx.bezierCurveTo(0, -2.8, 0.8, -4.7, 2.7, -4.6);
  ctx.bezierCurveTo(6.2, -4.4, 5.8, 1.2, 0, 4.8);
  ctx.closePath();
  const heartGrad = ctx.createRadialGradient(-1.5, -2.2, 0.5, 0, 0, 6);
  heartGrad.addColorStop(0, '#fff9fb');
  heartGrad.addColorStop(0.45, ready ? '#ff85ba' : '#a86485');
  heartGrad.addColorStop(1, ready ? '#b82564' : '#4a2038');
  ctx.fillStyle = heartGrad;
  ctx.fill();
  ctx.strokeStyle = ready ? '#ffe4f0' : 'rgba(255, 224, 240, 0.45)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

export function renderCaptureProjectile(
  ctx: CanvasRenderingContext2D,
  proj: ActiveCaptureProjectile | null,
  glowCache: OffscreenGlowCache,
): void {
  if (!proj) return;
  const t = Math.max(0, Math.min(1, proj.elapsed / proj.duration));
  const x = proj.startX + (proj.endX - proj.startX) * t;
  const y = proj.startY + (proj.endY - proj.startY) * t - Math.sin(t * Math.PI) * 18;

  drawAdditiveGlow(ctx, glowCache, x, y, '#ff7eb6', 22, 0.56);
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, Math.PI * 2);
  ctx.fillStyle = '#ff7eb6';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#fff8ec';
  ctx.stroke();
  // Sculpted vector heart pip
  ctx.beginPath();
  ctx.moveTo(0, 3.6);
  ctx.bezierCurveTo(-4.4, 0.8, -4.6, -3.2, -2, -3.4);
  ctx.bezierCurveTo(-0.6, -3.5, 0, -2, 0, -1.6);
  ctx.bezierCurveTo(0, -2, 0.6, -3.5, 2, -3.4);
  ctx.bezierCurveTo(4.6, -3.2, 4.4, 0.8, 0, 3.6);
  ctx.closePath();
  ctx.fillStyle = '#fff8ec';
  ctx.fill();
  ctx.restore();
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  innerR: number,
  fill: string,
): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4;
    const d = i % 2 === 0 ? outerR : innerR;
    const px = x + Math.cos(a) * d;
    const py = y + Math.sin(a) * d;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = 'rgba(20, 10, 24, 0.82)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
}

function drawDangerDiamondBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  pulse: number,
): void {
  const s = 9.2 + pulse * 1.1;
  ctx.save();
  ctx.translate(x, y);

  // Dark charcoal backing diamond for absolute contrast on T3 purple & T4 lava
  ctx.beginPath();
  ctx.moveTo(0, -s - 1.8);
  ctx.lineTo(s + 1.8, 0);
  ctx.lineTo(0, s + 1.8);
  ctx.lineTo(-s - 1.8, 0);
  ctx.closePath();
  ctx.fillStyle = 'rgba(10, 8, 14, 0.94)';
  ctx.fill();

  // Crimson danger diamond with flashing amber/cream rim
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.lineTo(s, 0);
  ctx.lineTo(0, s);
  ctx.lineTo(-s, 0);
  ctx.closePath();
  ctx.fillStyle = pulse > 0 ? '#ff3b4e' : '#d92238';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = pulse > 0 ? '#fff2a6' : '#ffd166';
  ctx.stroke();

  // Crisp bold white vector exclamation mark ('!')
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(-1.45, -5.2, 2.9, 6.4, 1.2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 3.6, 1.55, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawFrozenCrystalShell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
): void {
  const iceR = r + 5.2;
  ctx.save();
  ctx.translate(x, y);

  // Translucent faceted hexagonal ice-crystal shell
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = -Math.PI / 6 + (i * Math.PI) / 3;
    const px = Math.cos(a) * iceR;
    const py = Math.sin(a) * iceR;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  const frostGrad = ctx.createLinearGradient(-iceR, -iceR, iceR, iceR);
  frostGrad.addColorStop(0, 'rgba(232, 252, 255, 0.36)');
  frostGrad.addColorStop(0.5, 'rgba(110, 200, 255, 0.18)');
  frostGrad.addColorStop(1, 'rgba(46, 128, 196, 0.32)');
  ctx.fillStyle = frostGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(214, 248, 255, 0.94)';
  ctx.lineWidth = 2.0;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Top-left cold-white refraction ridge
  ctx.beginPath();
  ctx.moveTo(Math.cos(-Math.PI * 0.83) * (iceR - 1.5), Math.sin(-Math.PI * 0.83) * (iceR - 1.5));
  ctx.lineTo(Math.cos(-Math.PI * 0.5) * (iceR - 1.5), Math.sin(-Math.PI * 0.5) * (iceR - 1.5));
  ctx.lineTo(Math.cos(-Math.PI * 0.17) * (iceR - 1.5), Math.sin(-Math.PI * 0.17) * (iceR - 1.5));
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.84)';
  ctx.lineWidth = 1.7;
  ctx.lineCap = 'round';
  ctx.stroke();

  // 4 miniature outward frost crystal spikes
  for (let i = 0; i < 4; i += 1) {
    const a = Math.PI * 0.25 + i * Math.PI * 0.5;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(iceR - 1.5, -2.5);
    ctx.lineTo(iceR + 4.4, 0);
    ctx.lineTo(iceR - 1.5, 2.5);
    ctx.closePath();
    ctx.fillStyle = '#e0f9ff';
    ctx.fill();
    ctx.strokeStyle = 'rgba(54, 140, 206, 0.88)';
    ctx.lineWidth = 0.85;
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function drawVenomOrBurnRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  timer: number,
  kind: 1 | 2,
): void {
  const progress = 1 - Math.max(0, Math.min(1, timer / 0.42));
  const eased = 1 - (1 - progress) * (1 - progress);
  const alpha = (1 - progress) * 0.88;
  const ringR = r * (0.95 + eased * 0.72);
  const primary = kind === 1 ? '#4ee28a' : '#ff8c2e';
  const sparkCol = kind === 1 ? '#c8ffdc' : '#ffd166';

  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(0, 0, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = primary;
  ctx.lineWidth = Math.max(1.2, 3.0 * (1 - progress * 0.5));
  ctx.stroke();

  for (let i = 0; i < 5; i += 1) {
    const a = (i * Math.PI * 2) / 5 + progress * 1.4;
    const dist = r * (0.75 + eased * 0.82);
    ctx.beginPath();
    ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, 2.2 * (1 - progress * 0.55), 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? sparkCol : primary;
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Table 4 Molten Armor-Break ("熔甲易伤") indicator:
 * Segmented orange-gold jagged crack ring outside the enemy pedestal rim, strictly distinct
 * in geometry and hue (#ffd166 / #ff8c2e) from the #ff3b4e solid enemy charge arc.
 */
function drawMoltenArmorBreakRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  remainingSeconds: number,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const pulse = 0.65 + 0.35 * Math.sin(elapsedSeconds * 11);
  const fade = Math.min(1, remainingSeconds / 0.8);
  const ringR = radius + 2.8;

  drawAdditiveGlow(ctx, glowCache, x, y + 1, '#ff8c2e', radius * 1.48, 0.16 * fade * pulse);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(elapsedSeconds * 0.55);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Dark charcoal backing behind 6 jagged armor-break crack segments
  for (let i = 0; i < 6; i += 1) {
    const a0 = (i * Math.PI) / 3 + 0.1;
    const aMid = a0 + 0.19;
    const a1 = a0 + 0.38;
    const drawCrackSeg = (stroke: string, width: number) => {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a0) * ringR, Math.sin(a0) * ringR);
      ctx.lineTo(Math.cos(aMid) * (ringR + 2.8), Math.sin(aMid) * (ringR + 2.8));
      ctx.lineTo(Math.cos(a1) * ringR, Math.sin(a1) * ringR);
      ctx.stroke();
    };
    drawCrackSeg(`rgba(10, 8, 12, ${(0.82 * fade).toFixed(3)})`, 3.4);
    drawCrackSeg(hexToRgba('#ff8c2e', 0.88 * fade), 2.1);
    drawCrackSeg(hexToRgba('#ffd166', (0.72 + 0.28 * pulse) * fade), 1.0);
  }
  ctx.restore();
}

export function renderEnemy(
  ctx: CanvasRenderingContext2D,
  enemy: SimEnemy,
  isActiveQueue: boolean,
  isLockedCaptureTarget: boolean,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  sprite?: CanvasImageSource | null,
  tableNumber: TableNumber = 1,
  isQueuedOffDeck = false,
  belfryPhase?: 1 | 2 | 3,
): void {
  if (!enemy.alive) return;

  const r = enemy.radius;
  const theme = getTableArtTheme(tableNumber);
  const hpRatio = enemy.maxHp > 0 ? Math.max(0, Math.min(1, enemy.hp / enemy.maxHp)) : 1;
  const phaseOffset = enemy.x * 0.05 + enemy.y * 0.03;
  const inDangerWindow = isActiveQueue && !enemy.broken && enemy.chargeProgress >= 0.7;
  const dangerWave = Math.sin(elapsedSeconds * 18);

  // 1. Restrained additive base auras (zero shadowBlur)
  if (isLockedCaptureTarget) {
    drawAdditiveGlow(ctx, glowCache, enemy.x, enemy.y, '#ff7eb6', r * 2.25, 0.42);
    const lockR = r + 6 + Math.sin(elapsedSeconds * 6) * 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(enemy.x, enemy.y, lockR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 126, 182, 0.28)';
    ctx.lineWidth = 4.2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 186, 218, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }
  if (enemy.isBoss) {
    const rage = tableNumber === 5 ? belfryPhase === 3 : hpRatio <= 0.33;
    const ragePulse = rage ? 0.24 + 0.16 * (0.5 + 0.5 * Math.sin(elapsedSeconds * 14)) : 0.22;
    const auraCol =
      tableNumber === 5
        ? belfryPhase === 3
          ? '#ff4d63'
          : belfryPhase === 2
            ? '#a879e6'
            : '#7cc7ff'
        : rage
          ? '#ff4b3e'
          : theme.accent;
    drawAdditiveGlow(
      ctx,
      glowCache,
      enemy.x,
      enemy.y + 1,
      auraCol,
      r * (rage ? 2.15 : 1.85),
      ragePulse,
    );
  } else if (enemy.isElite) {
    drawAdditiveGlow(ctx, glowCache, enemy.x, enemy.y + 1, theme.accent, r * 1.75, 0.22);
  }
  if (inDangerWindow) {
    drawAdditiveGlow(
      ctx,
      glowCache,
      enemy.x,
      enemy.y,
      '#ff3b4e',
      r * 2.05,
      0.24 + (dangerWave * 0.5 + 0.5) * 0.2,
    );
  }

  // 2. Grounded miniature figurine pedestal anchored strictly to world (enemy.x, enemy.y)
  const tier = enemy.isBoss ? 'boss' : enemy.isElite ? 'elite' : 'normal';
  drawMiniaturePedestal(ctx, enemy.x, enemy.y, r, theme, {
    tier,
    accentColor: inDangerWindow ? '#ff3b4e' : theme.accent,
    ringPulse: inDangerWindow ? 0.5 + 0.5 * dangerWave : 0.5 + 0.5 * Math.sin(elapsedSeconds * 3.5),
  });

  // 2b. Table 4 Molten Armor-Break crack ring around outer pedestal edge (distinct from red charge gauge)
  if (enemy.moltenVulnerableTimer > 0) {
    drawMoltenArmorBreakRing(
      ctx,
      enemy.x,
      enemy.y,
      r,
      enemy.moltenVulnerableTimer,
      elapsedSeconds,
      glowCache,
    );
  }

  // 3. High-contrast outer charge arc gauge (active charging, off-deck paused grey-blue, or Boss charge-cut residual)
  const showChargeGauge =
    !enemy.broken && (isActiveQueue || isQueuedOffDeck || enemy.chargeCutTimer > 0);
  if (showChargeGauge) {
    const gaugeR = r + (enemy.isBoss ? 7.4 : enemy.isElite ? 6.8 : 6.2);
    const gaugeW = enemy.isBoss ? 4.4 : 3.8;
    drawContrastArcGauge(ctx, {
      x: enemy.x,
      y: enemy.y,
      radius: gaugeR,
      progress: enemy.chargeProgress,
      lineWidth: gaugeW,
      activeColor: getChargeGaugeColor(enemy.chargeProgress),
      cutFromProgress: enemy.chargeCutFrom,
      cutAlpha: enemy.chargeCutTimer > 0 ? Math.min(1, enemy.chargeCutTimer / 0.35) : 0,
      inactiveDeck: isQueuedOffDeck && !isActiveQueue,
      frozen: enemy.freezeTimer > 0,
      dangerPulse: inDangerWindow ? dangerWave : 0,
    });
  }

  // 4. Golden capture target reticle (4 solid curved corner brackets, zero setLineDash)
  if (isLockedCaptureTarget) {
    ctx.save();
    ctx.translate(enemy.x, enemy.y);
    ctx.rotate(elapsedSeconds * 1.6);
    ctx.strokeStyle = '#ffbe55';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    const retR = r + 9.2;
    for (let i = 0; i < 4; i += 1) {
      const baseA = (Math.PI / 2) * i;
      ctx.beginPath();
      ctx.arc(0, 0, retR, baseA + 0.24, baseA + Math.PI / 2 - 0.24);
      ctx.stroke();
      const midA = baseA + Math.PI / 4;
      ctx.beginPath();
      ctx.arc(Math.cos(midA) * (retR + 2.1), Math.sin(midA) * (retR + 2.1), 1.55, 0, Math.PI * 2);
      ctx.fillStyle = '#fff5cc';
      ctx.fill();
    }
    ctx.restore();
  }

  // 5. Pure-visual body offsets & directional 80ms squash-and-rebound (never modifies real coords)
  const idleBobY =
    enemy.broken || enemy.freezeTimer > 0 ? 0 : Math.sin(elapsedSeconds * 3.6 + phaseOffset) * 1.0;
  const captureWobbleX =
    enemy.captureShakeTimer > 0 ? Math.sin(enemy.captureShakeTimer * Math.PI * 5) * 4.5 : 0;
  const dangerTremorX =
    inDangerWindow && enemy.freezeTimer <= 0
      ? Math.sin(elapsedSeconds * 54 + phaseOffset) * 1.5
      : 0;
  const dangerTremorY =
    inDangerWindow && enemy.freezeTimer <= 0
      ? Math.cos(elapsedSeconds * 48 + phaseOffset) * 1.1
      : 0;

  let recoilX = 0;
  let recoilY = 0;
  let recoilRot = 0;
  if (enemy.breakStunTimer > 0) {
    const bt = enemy.breakStunTimer / 0.45;
    const kick = Math.sin(bt * Math.PI) * 2.8;
    recoilX = enemy.hitDirX * kick + Math.sin(bt * Math.PI * 5) * 1.6 * bt;
    recoilY = enemy.hitDirY * kick * 0.7;
    recoilRot = Math.sin(bt * Math.PI * 4) * 0.14 * bt;
  }

  ctx.save();
  ctx.translate(
    enemy.x + captureWobbleX + dangerTremorX + recoilX,
    enemy.y + idleBobY + dangerTremorY + recoilY,
  );
  if (recoilRot !== 0) {
    ctx.rotate(recoilRot);
  }

  // 80ms directional squash along incoming impact axis (0.88x along, 1.10x perpendicular -> elastic snap-back)
  if (enemy.hitSquashTimer > 0) {
    const t = 1 - Math.min(1, enemy.hitSquashTimer / 0.08);
    // Peak compression early, crisp elastic snap-back to 1.0
    const env = Math.sin(t * Math.PI) * (1 - t * 0.35);
    const alongScale = 1 - 0.12 * env;
    const perpScale = 1 + 0.1 * env;
    const hitAngle = Math.atan2(enemy.hitDirY, enemy.hitDirX);
    ctx.rotate(hitAngle);
    ctx.scale(alongScale, perpScale);
    ctx.rotate(-hitAngle);
  } else if (enemy.squash > 0.02) {
    const s = Math.sin(enemy.squash * Math.PI) * 0.06;
    ctx.scale(1 + s, 1 - s * 0.85);
  }

  // 6. Storybook sticker WebP sprite (primary) with sculpted miniature figurine fallback
  // Table 5 True Boss wraps its HD WebP sticker with live 3-phase clockwork gear halo & phase emblems
  const isBelfryBoss = enemy.creatureId === 'boss_clockwork_lord';
  const useSprite = Boolean(sprite);
  if (useSprite && sprite) {
    if (isBelfryBoss) {
      renderBelfryBossRearGearHalo(ctx, r, elapsedSeconds, belfryPhase);
    }
    const drawSize = r * (enemy.isBoss ? (isBelfryBoss ? 2.75 : 2.7) : 2.55);
    ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
    if (enemy.broken) {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.96, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(110, 200, 255, 0.24)';
      ctx.fill();
    }
    if (isBelfryBoss) {
      renderBelfryBossFrontPhaseOverlay(ctx, r, elapsedSeconds, belfryPhase);
      if (belfryPhase === 2) {
        renderBossDamageCracks(ctx, r * 0.88, Math.min(hpRatio, 0.55), '#c58aff', elapsedSeconds);
      } else if (belfryPhase === 3) {
        renderBossDamageCracks(ctx, r * 0.92, Math.min(hpRatio, 0.28), '#ff5c72', elapsedSeconds);
      }
    } else if (enemy.isBoss && hpRatio <= 0.66) {
      // 3-stage low-HP micro-cracks overlaid cleanly on WebP Boss & low-HP Elite sprites
      const crackCore =
        tableNumber === 2
          ? '#82e6ff'
          : tableNumber === 3
            ? '#ffe082'
            : tableNumber === 4
              ? '#ff6b2e'
              : '#7df7c8';
      renderBossDamageCracks(ctx, r * 0.92, hpRatio, crackCore, elapsedSeconds);
    } else if (enemy.isElite && hpRatio <= 0.35) {
      renderBossDamageCracks(ctx, r * 0.72, hpRatio, theme.accent, elapsedSeconds);
    }
  } else if (enemy.isChest || enemy.shape === 'chest') {
    renderMimicFigurine(ctx, enemy, theme, tableNumber, isActiveQueue, elapsedSeconds, phaseOffset);
  } else if (enemy.isBoss) {
    renderBossFigurine(
      ctx,
      enemy,
      theme,
      tableNumber,
      isActiveQueue,
      elapsedSeconds,
      phaseOffset,
      belfryPhase,
    );
  } else if (enemy.isElite) {
    renderEliteFigurine(ctx, enemy, theme, tableNumber, isActiveQueue, elapsedSeconds, phaseOffset);
  } else {
    renderNormalOrSummonFigurine(
      ctx,
      enemy,
      theme,
      tableNumber,
      isActiveQueue,
      elapsedSeconds,
      phaseOffset,
    );
  }

  // 7. Directional crescent impact flash (preserves 3D shading)
  if (enemy.hitFlash > 0.08) {
    renderDirectionalHitFlash(ctx, r, enemy.hitFlash, enemy.hitDirX, enemy.hitDirY);
  }

  ctx.restore();

  // 8. Status effect physical overlays (Ice-crystal freeze shell & venom/burn burst ring)
  if (enemy.freezeTimer > 0) {
    drawFrozenCrystalShell(ctx, enemy.x, enemy.y, r);
  }
  if (enemy.burnFlashTimer > 0 && (enemy.burnFlashKind === 1 || enemy.burnFlashKind === 2)) {
    drawVenomOrBurnRing(ctx, enemy.x, enemy.y, r, enemy.burnFlashTimer, enemy.burnFlashKind);
  }

  // 9. Overhead clear badges: danger diamond '!', break orbiting stun stars, or capture heart
  const eligible =
    enemy.capturable && enemy.captureCooldown <= 0 && (hpRatio <= 0.35 || enemy.broken);

  if (inDangerWindow) {
    const badgeY = enemy.y - r - (eligible ? 24 : 15);
    drawDangerDiamondBadge(ctx, enemy.x, badgeY, dangerWave);
  }

  if (enemy.broken || enemy.breakStunTimer > 0) {
    const orbitY = enemy.y - r - 9;
    for (let i = 0; i < 2; i += 1) {
      const a = elapsedSeconds * 5.2 + i * Math.PI;
      const sx = enemy.x + Math.cos(a) * (r * 0.56);
      const sy = orbitY + Math.sin(a) * 3.2;
      drawFourPointStar(ctx, sx, sy, 4.4, 1.7, i === 0 ? '#ffe58f' : '#ffffff');
    }
  } else if (eligible) {
    const heartBounce = Math.abs(Math.sin(elapsedSeconds * 6)) * 3.5;
    const hy = enemy.y - r - 10 - heartBounce;
    ctx.save();
    ctx.translate(enemy.x, hy);
    ctx.beginPath();
    ctx.moveTo(0, 4.2);
    ctx.bezierCurveTo(-5.2, 1, -5.4, -3.8, -2.4, -4);
    ctx.bezierCurveTo(-0.7, -4.1, 0, -2.4, 0, -1.9);
    ctx.bezierCurveTo(0, -2.4, 0.7, -4.1, 2.4, -4);
    ctx.bezierCurveTo(5.4, -3.8, 5.2, 1, 0, 4.2);
    ctx.closePath();
    ctx.fillStyle = '#ff7eb6';
    ctx.fill();
    ctx.strokeStyle = '#fff8ec';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();
  }

  // Table 5 True Boss uses the dedicated wide 3-bar top HUD (keeps clear charge ring & stun icons on body)
  if (enemy.isBoss && tableNumber === 5) {
    return;
  }

  // 10. High-contrast rounded HP bar with top-left gloss & Boss 66%/33% milestone notches
  const barW = Math.max(enemy.isBoss ? 58 : 36, r * (enemy.isBoss ? 2.1 : 1.9));
  const barH = enemy.isBoss ? 6.2 : 5.2;
  const barX = enemy.x - barW / 2;
  const barY = enemy.y + r + (showChargeGauge ? 9.5 : 6.0);

  ctx.fillStyle = 'rgba(10, 10, 14, 0.92)';
  ctx.beginPath();
  ctx.roundRect(barX - 1.6, barY - 1.6, barW + 3.2, barH + 3.2, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 248, 236, 0.3)';
  ctx.lineWidth = 0.85;
  ctx.stroke();

  const hpFillW = barW * hpRatio;
  if (hpFillW > 0.5) {
    const hpColor = enemy.isBoss
      ? hpRatio <= 0.33
        ? '#ff4558'
        : hpRatio <= 0.66
          ? '#ff9f43'
          : theme.accent
      : hpRatio > 0.35
        ? '#5bd1a4'
        : '#ff5263';
    ctx.fillStyle = hpColor;
    ctx.beginPath();
    ctx.roundRect(barX, barY, hpFillW, barH, 1.8);
    ctx.fill();

    // Top-left glossy highlight strip on HP bar
    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.fillRect(barX + 0.5, barY + 0.4, Math.max(0, hpFillW - 1), 1.5);
  }

  // Boss 66% & 33% milestone micro-notches echoing Boss Echo-Bumper summon thresholds
  if (enemy.isBoss) {
    ctx.fillStyle = 'rgba(10, 8, 16, 0.9)';
    const n1 = barX + barW * (1 / 3);
    const n2 = barX + barW * (2 / 3);
    ctx.fillRect(n1 - 0.8, barY - 0.8, 1.6, barH + 1.6);
    ctx.fillRect(n2 - 0.8, barY - 0.8, 1.6, barH + 1.6);
    ctx.fillStyle = 'rgba(255, 248, 232, 0.65)';
    ctx.fillRect(n1 - 0.4, barY - 1.2, 0.8, 1.4);
    ctx.fillRect(n2 - 0.4, barY - 1.2, 0.8, 1.4);
  }

  // Element pip on left of HP bar with crisp dark rim
  ctx.beginPath();
  ctx.arc(barX - 5.6, barY + barH / 2, 3.7, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10, 10, 14, 0.92)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(barX - 5.6, barY + barH / 2, 2.7, 0, Math.PI * 2);
  ctx.fillStyle = ELEMENT_META[enemy.element].color;
  ctx.fill();
}

export function renderWaveSummonIndicator(
  ctx: CanvasRenderingContext2D,
  spawn: StageEnemySpawn,
  remainingRatio: number,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber = 1,
): void {
  const progress = 1 - Math.max(0, Math.min(1, remainingRatio));
  const pulse = 0.55 + 0.45 * Math.sin(elapsedSeconds * 10);
  const color = spawn.isBoss
    ? '#ff5c6c'
    : spawn.isElite
      ? '#ffbe55'
      : tableNumber === 2
        ? '#6ec8ff'
        : tableNumber === 3
          ? '#c490ff'
          : tableNumber === 4
            ? '#ff8c2e'
            : tableNumber === 5
              ? '#a879e6'
              : '#5bd1a4';

  const baseR = spawn.radius + 4;
  const convergingR = baseR * (1.72 - progress * 0.72);
  const alpha = Math.min(0.9, 0.32 + progress * 0.56);

  drawAdditiveGlow(ctx, glowCache, spawn.x, spawn.y, color, baseR * 1.45, alpha * 0.28);

  ctx.save();
  ctx.beginPath();
  ctx.arc(spawn.x, spawn.y, baseR + 1.5, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(10, 8, 16, ${(alpha * 0.45).toFixed(3)})`;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(spawn.x, spawn.y, baseR * 0.9, 0, Math.PI * 2);
  ctx.fillStyle = hexToRgba(color, alpha * 0.2);
  ctx.fill();

  drawRotatingRuneSegments(
    ctx,
    spawn.x,
    spawn.y,
    baseR,
    4,
    elapsedSeconds * 1.9,
    0.58,
    hexToRgba(color, alpha * (0.68 + pulse * 0.28)),
    spawn.isBoss ? 2.6 : 1.9,
    '#fff6dc',
    spawn.isBoss ? 1.9 : 1.4,
  );

  drawRotatingRuneSegments(
    ctx,
    spawn.x,
    spawn.y,
    convergingR,
    6,
    -elapsedSeconds * 2.6,
    0.46,
    hexToRgba('#fff5dc', alpha * 0.72),
    1.55,
  );

  // Sharp 4-point center cross glint
  ctx.translate(spawn.x, spawn.y);
  ctx.rotate(elapsedSeconds * 0.9);
  const outerR = 5.4 + pulse * 1.8;
  const innerR = 1.4 + pulse * 0.3;
  drawFourPointStar(ctx, 0, 0, outerR, innerR, hexToRgba('#fff8e6', alpha * 0.92));
  ctx.restore();
}
