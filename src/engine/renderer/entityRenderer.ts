import { ELEMENT_META } from '../../data/creatures';
import type { CaptureRingMechanic } from '../mechanics/builtInMechanics';
import type { MechanicVisualState } from '../mechanics/types';
import type { BallState, FlipperState, PlungerState } from '../physics';
import type { LaunchLaneConfig } from '../tableBuilder';
import type {
  ActiveCaptureProjectile,
  ActiveMyceliumBeam,
  ComboShotTargetState,
  SimEchoBumper,
  SimEnemy,
  SimPickupMote,
} from '../tableSimulation';
import {
  computeBallVelocityStretch,
  computeBumperJellyScale,
  computeJellyScale,
} from './jellyMotion';
import type { OffscreenGlowCache } from './offscreenCache';

const OUTLINE = '#462c49';

function drawGlow(
  ctx: CanvasRenderingContext2D,
  glowCache: OffscreenGlowCache,
  x: number,
  y: number,
  color: string,
  radius: number,
  alpha: number,
): void {
  const sprite = glowCache.getGlowSprite(color, radius, 0.8);
  if (!sprite) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(sprite as CanvasImageSource, x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

function drawRingGlow(
  ctx: CanvasRenderingContext2D,
  glowCache: OffscreenGlowCache,
  x: number,
  y: number,
  color: string,
  radius: number,
  alpha: number,
  thickness = 2.5,
): void {
  const sprite = glowCache.getRingSprite(color, radius, thickness);
  if (!sprite) return;
  const half = sprite.width / 2;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(sprite as CanvasImageSource, x - half, y - half, sprite.width, sprite.height);
  ctx.restore();
}

function drawSparkle(
  ctx: CanvasRenderingContext2D,
  glowCache: OffscreenGlowCache,
  x: number,
  y: number,
  color: string,
  radius: number,
  alpha: number,
): void {
  const sprite = glowCache.getSparkleSprite(color, radius);
  if (!sprite) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(sprite as CanvasImageSource, x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

export function renderRollover(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
): void {
  const label = visual.label ?? '★';
  const accent = label === '💎' ? '#6ec8ff' : label === '✦' ? '#cfa3ff' : '#ffbe55';
  if (visual.lit || visual.pulse > 0.05) {
    drawGlow(
      ctx,
      glowCache,
      visual.x,
      visual.y,
      accent,
      visual.radius * 2.1,
      0.55 + visual.pulse * 0.35,
    );
  }

  ctx.save();
  ctx.translate(visual.x, visual.y);
  const jelly = computeBumperJellyScale(visual.pulse, 0.24);
  ctx.scale(jelly.sx, jelly.sy);

  ctx.beginPath();
  ctx.arc(0, 0, visual.radius, 0, Math.PI * 2);
  ctx.fillStyle = visual.lit ? accent : 'rgba(255, 248, 236, 0.14)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = visual.lit ? '#fff8ec' : 'rgba(255, 248, 236, 0.35)';
  ctx.stroke();

  ctx.fillStyle = visual.lit ? OUTLINE : '#f7ebd4';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 0.5);
  ctx.restore();
}

export function renderCaptureRing(
  ctx: CanvasRenderingContext2D,
  ring: CaptureRingMechanic,
  hasTarget: boolean,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const vis = ring.getVisualState();
  if (!hasTarget && vis.pulse <= 0.02) return;

  const ready = ring.isReady();
  const cdFrac = ring.getCooldownFraction();
  const bob = ready ? 1 + Math.sin(elapsedSeconds * 7.5) * 0.08 : 1;
  const r = vis.radius * bob;

  drawGlow(
    ctx,
    glowCache,
    vis.x,
    vis.y,
    '#ff7eb6',
    r * 2.4,
    ready ? 0.58 + Math.sin(elapsedSeconds * 7.5) * 0.14 : 0.25,
  );

  ctx.save();
  ctx.translate(vis.x, vis.y);

  // Soft translucent interior
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = ready ? 'rgba(255, 126, 182, 0.26)' : 'rgba(255, 126, 182, 0.1)';
  ctx.fill();

  // Outer dashed/glowing ring
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.lineWidth = ready ? 3 : 2;
  ctx.strokeStyle = ready ? '#ff99c8' : 'rgba(255, 153, 200, 0.45)';
  ctx.stroke();

  // Cooldown recovery arc
  if (cdFrac > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, r + 3.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - cdFrac));
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#ffbe55';
    ctx.stroke();
  }

  // Heart emblem
  ctx.fillStyle = ready ? '#fff8ec' : 'rgba(255, 248, 236, 0.5)';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('💖', 0, 1);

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

  drawGlow(ctx, glowCache, x, y, '#ff7eb6', 22, 0.7);
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, Math.PI * 2);
  ctx.fillStyle = '#ff7eb6';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#fff8ec';
  ctx.stroke();
  ctx.fillStyle = '#fff8ec';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('💖', 0, 0.5);
  ctx.restore();
}

export function renderMushroomBumper(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
): void {
  const r = visual.radius;
  const jelly = computeBumperJellyScale(visual.pulse, 0.28);
  const isGolden = visual.golden === true;
  const isCrystal = visual.label === '💎';
  const isStar = visual.label === '✦';
  const baseGlow = isGolden
    ? '#ffbe55'
    : isCrystal
      ? '#6ec8ff'
      : isStar
        ? '#b58cff'
        : visual.pulse > 0.2
          ? '#ffbe55'
          : '#ff7b6b';

  drawGlow(
    ctx,
    glowCache,
    visual.x,
    visual.y,
    baseGlow,
    r * (isGolden ? 2.45 : 2.15),
    (isGolden ? 0.52 : 0.34) + visual.pulse * 0.48,
  );
  if (visual.pulse > 0.12 || isGolden) {
    drawRingGlow(
      ctx,
      glowCache,
      visual.x,
      visual.y,
      baseGlow,
      r + 2 + visual.pulse * 8,
      isGolden ? 0.36 + visual.pulse * 0.5 : visual.pulse * 0.65,
      2,
    );
  }

  ctx.save();
  ctx.translate(visual.x, visual.y);
  ctx.scale(jelly.sx, jelly.sy);

  ctx.beginPath();
  ctx.arc(0, 3, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(25, 13, 33, 0.45)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = isGolden ? '#fff3c4' : '#fff8ec';
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = isGolden ? '#7a4b00' : OUTLINE;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, r - 3.2, 0, Math.PI * 2);
  ctx.fillStyle = isGolden
    ? visual.pulse > 0.25
      ? '#fff2a6'
      : '#ffbe55'
    : isCrystal
      ? visual.pulse > 0.25
        ? '#d8f6ff'
        : '#59c2ff'
      : isStar
        ? visual.pulse > 0.25
          ? '#ffe599'
          : '#9b7aff'
        : visual.pulse > 0.25
          ? '#ffbe55'
          : '#ff7b6b';
  ctx.fill();

  if (isGolden) {
    ctx.beginPath();
    ctx.arc(0, 0, r - 6.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#fff8ec';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', 0, 0.5);
  } else if (isCrystal) {
    // Faceted crystal diamond highlight
    ctx.beginPath();
    ctx.moveTo(0, -(r - 6));
    ctx.lineTo(r - 6.5, 0);
    ctx.lineTo(0, r - 6);
    ctx.lineTo(-(r - 6.5), 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
    ctx.fill();
  } else if (isStar) {
    ctx.fillStyle = '#fff8ec';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✦', 0, 0.5);
  } else {
    ctx.fillStyle = '#fff8ec';
    ctx.beginPath();
    ctx.arc(-5, -4, 3.2, 0, Math.PI * 2);
    ctx.arc(5.5, -2.5, 2.4, 0, Math.PI * 2);
    ctx.arc(-1, 5, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function renderSlingshot(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
): void {
  const pts = visual.points;
  if (!pts || pts.length < 3) return;

  if (visual.pulse > 0.05) {
    drawGlow(ctx, glowCache, visual.x, visual.y, '#5bd1a4', 34, visual.pulse * 0.65);
  }

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0]!.x, pts[0]!.y);
  ctx.lineTo(pts[1]!.x, pts[1]!.y);
  ctx.lineTo(pts[2]!.x, pts[2]!.y);
  ctx.closePath();

  ctx.fillStyle = visual.pulse > 0.2 ? '#5bd1a4' : '#503460';
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(pts[0]!.x, pts[0]!.y);
  ctx.lineTo(pts[2]!.x, pts[2]!.y);
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.strokeStyle = visual.pulse > 0.15 ? '#fff8ec' : '#ffbe55';
  ctx.stroke();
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
): void {
  if (!enemy.alive) return;

  const r = enemy.radius;
  const phaseOffset = enemy.x * 0.05 + enemy.y * 0.03;
  const jelly = computeJellyScale(
    enemy.squash,
    elapsedSeconds,
    phaseOffset,
    enemy.isBoss ? 0.042 : 0.03,
    enemy.isBoss ? 0.22 : 0.26,
  );
  const idleBobY = enemy.broken ? 0 : Math.sin(elapsedSeconds * 3.8 + phaseOffset) * 1.4;
  const wobbleX =
    enemy.captureShakeTimer > 0 ? Math.sin(enemy.captureShakeTimer * Math.PI * 5) * 4.5 : 0;

  if (isLockedCaptureTarget) {
    drawGlow(ctx, glowCache, enemy.x, enemy.y, '#ff7eb6', r * 2.35, 0.56);
    drawRingGlow(
      ctx,
      glowCache,
      enemy.x,
      enemy.y,
      '#ff7eb6',
      r + 6 + Math.sin(elapsedSeconds * 6) * 2,
      0.55,
      2.2,
    );
  } else if (enemy.isBoss) {
    drawGlow(
      ctx,
      glowCache,
      enemy.x,
      enemy.y,
      enemy.hitFlash > 0.1 ? '#fff8ec' : '#ffbe55',
      r * 2.3,
      enemy.hitFlash > 0.1 ? 0.65 : 0.42,
    );
    drawRingGlow(
      ctx,
      glowCache,
      enemy.x,
      enemy.y,
      enemy.broken ? '#6ec8ff' : '#ffbe55',
      r + 5,
      0.42 + Math.sin(elapsedSeconds * 4) * 0.12,
      2.4,
    );
  } else if (isActiveQueue || enemy.hitFlash > 0.1 || enemy.broken) {
    drawGlow(
      ctx,
      glowCache,
      enemy.x,
      enemy.y,
      enemy.hitFlash > 0.1 ? '#fff8ec' : enemy.broken ? '#6ec8ff' : '#ffbe55',
      r * 2.15,
      enemy.hitFlash > 0.1 ? 0.62 : 0.4,
    );
  }

  ctx.save();
  ctx.translate(enemy.x + wobbleX, enemy.y + idleBobY);

  // Active shared-queue charge ring around currently charging monster
  const inDangerWindow = isActiveQueue && !enemy.broken && enemy.chargeProgress >= 0.7;
  if (isActiveQueue && !enemy.broken) {
    const pulseBoost = inDangerWindow ? Math.sin(elapsedSeconds * 18) * 1.4 : 0;
    ctx.beginPath();
    ctx.arc(
      0,
      0,
      r + 6 + pulseBoost * 0.5,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * enemy.chargeProgress,
    );
    ctx.lineWidth = inDangerWindow ? 4 : 3;
    ctx.lineCap = 'round';
    ctx.strokeStyle = inDangerWindow ? '#ff4d57' : '#ffbe55';
    ctx.stroke();
  }

  // Golden capture target reticle when locked by Capture Ring
  if (isLockedCaptureTarget) {
    ctx.save();
    ctx.rotate(elapsedSeconds * 1.6);
    ctx.strokeStyle = '#ffbe55';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, r + 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  ctx.scale(jelly.sx, jelly.sy);

  // Sticker drop shadow
  ctx.beginPath();
  ctx.arc(0, 3.5, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20, 10, 28, 0.45)';
  ctx.fill();

  if (sprite && enemy.shape !== 'chest') {
    // Crisp pre-matted storybook sticker WebP sprite
    const drawSize = r * (enemy.isBoss ? 2.7 : 2.55);
    ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);

    if (enemy.hitFlash > 0.25) {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 248, 236, ${Math.min(0.65, enemy.hitFlash * 0.65)})`;
      ctx.fill();
    }
    if (enemy.broken) {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(110, 200, 255, 0.24)';
      ctx.fill();
    }
    ctx.restore();
  } else {
    // Cream sticker border
    ctx.beginPath();
    ctx.arc(0, 0, r + 2, 0, Math.PI * 2);
    ctx.fillStyle = enemy.isBoss ? '#ffbe55' : '#fff8ec';
    ctx.fill();

    // Monster body
    ctx.beginPath();
    ctx.arc(0, 0, r - 1.2, 0, Math.PI * 2);
    ctx.fillStyle = enemy.hitFlash > 0.35 ? '#fff8ec' : enemy.color;
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();

    // Cute silhouette accents by shape
    ctx.fillStyle = enemy.hitFlash > 0.35 ? '#ffbe55' : enemy.accentColor;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.8;

    if (enemy.shape === 'boss_shroom' || enemy.shape === 'shroom' || enemy.shape === 'sporeling') {
      // Mushroom cap dome on top
      ctx.beginPath();
      ctx.arc(0, -r * 0.28, r * 0.85, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = enemy.isBoss ? '#ff7b6b' : enemy.accentColor;
      ctx.fill();
      ctx.stroke();
      // Cap spots
      ctx.fillStyle = '#fff8ec';
      ctx.beginPath();
      ctx.arc(-r * 0.32, -r * 0.56, r * 0.14, 0, Math.PI * 2);
      ctx.arc(r * 0.28, -r * 0.5, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
      if (enemy.isBoss) {
        // Tiny golden Boss crown
        ctx.fillStyle = '#ffbe55';
        ctx.beginPath();
        ctx.moveTo(-8, -r - 1);
        ctx.lineTo(-5, -r - 9);
        ctx.lineTo(0, -r - 4);
        ctx.lineTo(5, -r - 9);
        ctx.lineTo(8, -r - 1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (enemy.shape === 'dragon' || enemy.shape === 'fox' || enemy.shape === 'boss_dragon') {
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, -r * 0.45);
      ctx.lineTo(-r * 0.25, -r - 5);
      ctx.lineTo(0, -r * 0.65);
      ctx.lineTo(r * 0.25, -r - 5);
      ctx.lineTo(r * 0.55, -r * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (enemy.shape === 'cat' || enemy.shape === 'hamster') {
      ctx.beginPath();
      ctx.arc(-r * 0.52, -r * 0.66, r * 0.26, 0, Math.PI * 2);
      ctx.arc(r * 0.52, -r * 0.66, r * 0.26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (enemy.shape === 'chest') {
      ctx.fillStyle = '#fff8ec';
      ctx.fillRect(-r * 0.55, -3, r * 1.1, 6);
      ctx.strokeRect(-r * 0.55, -3, r * 1.1, 6);
    } else {
      ctx.beginPath();
      ctx.arc(-5, -5, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Expressive eyes (X_X when broken/dazed)
    ctx.fillStyle = OUTLINE;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.8;
    if (enemy.broken) {
      for (const ex of [-5.5, 5.5]) {
        ctx.beginPath();
        ctx.moveTo(ex - 2.4, -1.2);
        ctx.lineTo(ex + 2.4, 3.2);
        ctx.moveTo(ex + 2.4, -1.2);
        ctx.lineTo(ex - 2.4, 3.2);
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.arc(-5.5, 1.5, 2.4, 0, Math.PI * 2);
      ctx.arc(5.5, 1.5, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cheek blush
    ctx.fillStyle = 'rgba(255, 123, 107, 0.45)';
    ctx.beginPath();
    ctx.arc(-9.5, 5, 2.3, 0, Math.PI * 2);
    ctx.arc(9.5, 5, 2.3, 0, Math.PI * 2);
    ctx.fill();

    // Tiny cute mouth
    ctx.beginPath();
    ctx.arc(0, 5, 2.8, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();

    ctx.restore();
  }

  // Capture-eligible bouncing pink 💖, danger interrupt badge, or Break stun stars above head
  const eligible =
    enemy.capturable &&
    enemy.captureCooldown <= 0 &&
    (enemy.hp / enemy.maxHp <= 0.35 || enemy.broken);
  if (inDangerWindow) {
    ctx.save();
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = '#23152a';
    const labelY = enemy.y - r - (eligible ? 22 : 11);
    ctx.strokeText('撞击打断!', enemy.x, labelY);
    ctx.fillStyle = '#ff6464';
    ctx.fillText('撞击打断!', enemy.x, labelY);
    ctx.restore();
  }
  if (eligible) {
    const heartBounce = Math.abs(Math.sin(elapsedSeconds * 6)) * 4;
    ctx.save();
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff7eb6';
    ctx.fillText('💖', enemy.x, enemy.y - r - 8 - heartBounce);
    ctx.restore();
  } else if (enemy.broken) {
    ctx.save();
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffbe55';
    ctx.fillText('★ 破防 ★', enemy.x, enemy.y - r - 8);
    ctx.restore();
  }

  // Compact HP bar + element dot below monster (+ mini charge countdown bar if charging)
  const barW = Math.max(36, r * 1.9);
  const barH = 5;
  const barX = enemy.x - barW / 2;
  const barY = enemy.y + r + 5;
  const hpRatio = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp));

  ctx.fillStyle = 'rgba(20, 10, 28, 0.78)';
  ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
  ctx.fillStyle = hpRatio > 0.35 ? '#5bd1a4' : '#ff7b6b';
  ctx.fillRect(barX, barY, barW * hpRatio, barH);

  if (isActiveQueue && !enemy.broken) {
    const chargeY = barY + barH + 2;
    ctx.fillStyle = 'rgba(20, 10, 28, 0.78)';
    ctx.fillRect(barX, chargeY, barW, 3);
    ctx.fillStyle = inDangerWindow ? '#ff4d57' : '#ffbe55';
    ctx.fillRect(barX, chargeY, barW * Math.min(1, enemy.chargeProgress), 3);
  }

  // Small element pip at left of HP bar
  ctx.beginPath();
  ctx.arc(barX - 5, barY + barH / 2, 3, 0, Math.PI * 2);
  ctx.fillStyle = ELEMENT_META[enemy.element].color;
  ctx.fill();
}

export function renderFlipper(ctx: CanvasRenderingContext2D, flipper: FlipperState): void {
  const tipX = flipper.pivot.x + Math.cos(flipper.angle) * flipper.length;
  const tipY = flipper.pivot.y + Math.sin(flipper.angle) * flipper.length;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(flipper.pivot.x, flipper.pivot.y + 3);
  ctx.lineTo(tipX, tipY + 3);
  ctx.lineWidth = flipper.radius * 2 + 2;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(18, 8, 26, 0.45)';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(flipper.pivot.x, flipper.pivot.y);
  ctx.lineTo(tipX, tipY);
  ctx.lineWidth = flipper.radius * 2 + 3.5;
  ctx.lineCap = 'round';
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(flipper.pivot.x, flipper.pivot.y);
  ctx.lineTo(tipX, tipY);
  ctx.lineWidth = flipper.radius * 2 - 1;
  ctx.lineCap = 'round';
  ctx.strokeStyle = flipper.pressed ? '#ffbe55' : '#fff8ec';
  ctx.stroke();

  const tipStartX = flipper.pivot.x + Math.cos(flipper.angle) * (flipper.length * 0.74);
  const tipStartY = flipper.pivot.y + Math.sin(flipper.angle) * (flipper.length * 0.74);
  ctx.beginPath();
  ctx.moveTo(tipStartX, tipStartY);
  ctx.lineTo(tipX, tipY);
  ctx.lineWidth = flipper.radius * 1.1;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#ff7b6b';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(flipper.pivot.x, flipper.pivot.y, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = OUTLINE;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(flipper.pivot.x, flipper.pivot.y, 2, 0, Math.PI * 2);
  ctx.fillStyle = '#ffbe55';
  ctx.fill();
  ctx.restore();
}

export function renderPlunger(
  ctx: CanvasRenderingContext2D,
  launchLane: LaunchLaneConfig,
  plunger: PlungerState,
  inLaunchLane: boolean,
): void {
  const compression = plunger.charge * 18;
  const headY = launchLane.restY + 12 + compression;
  const baseY = launchLane.floorY;

  ctx.save();
  ctx.beginPath();
  const coils = 5;
  const span = Math.max(4, baseY - headY);
  for (let i = 0; i <= coils; i += 1) {
    const y = headY + (span * i) / coils;
    const x = launchLane.centerX + (i % 2 === 0 ? -6 : 6);
    if (i === 0) ctx.moveTo(launchLane.centerX, y);
    else ctx.lineTo(x, y);
  }
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = inLaunchLane ? '#ffbe55' : 'rgba(255, 248, 236, 0.38)';
  ctx.stroke();

  ctx.fillStyle = plunger.charge > 0.65 ? '#ff7b6b' : '#ffbe55';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(launchLane.centerX - 10, headY - 4, 20, 7, 3);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

const PRISMATIC_TRAIL_COLORS = ['#ff7eb6', '#ffbe55', '#5bd1a4', '#6ec8ff', '#c084fc'] as const;

export function renderBall(
  ctx: CanvasRenderingContext2D,
  ball: BallState,
  trail: readonly { x: number; y: number }[],
  glowCache: OffscreenGlowCache,
  leaderColor = '#ffbe55',
  rankLevel = 1,
  elapsedSeconds = 0,
  isExtraBall = false,
): void {
  if (ball.respawnTimer > 0) return;

  const isPrismatic = rankLevel >= 5;
  const isUpgradedTrail = rankLevel >= 2;
  const ballCoreColor = isExtraBall ? '#6ec8ff' : leaderColor;

  for (let i = 0; i < trail.length; i += 1) {
    const pt = trail[i]!;
    const frac = (i + 1) / (trail.length + 1);
    const trailColor = isPrismatic
      ? PRISMATIC_TRAIL_COLORS[
          (i + Math.floor(elapsedSeconds * 12)) % PRISMATIC_TRAIL_COLORS.length
        ]!
      : isUpgradedTrail && i % 2 === 1
        ? '#ffbe55'
        : ballCoreColor;
    ctx.save();
    ctx.globalAlpha = frac * (isPrismatic ? 0.44 : isUpgradedTrail ? 0.36 : 0.25);
    ctx.beginPath();
    ctx.arc(
      pt.x,
      pt.y,
      ball.radius * frac * (isPrismatic ? 0.86 : isUpgradedTrail ? 0.78 : 0.68),
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = trailColor;
    ctx.fill();
    ctx.restore();
  }

  drawGlow(
    ctx,
    glowCache,
    ball.x,
    ball.y,
    isPrismatic ? '#ffbe55' : ballCoreColor,
    ball.radius * (isPrismatic ? 2.7 : 2.25),
    isPrismatic ? 0.65 : 0.48,
  );
  if (isPrismatic || isExtraBall) {
    drawRingGlow(
      ctx,
      glowCache,
      ball.x,
      ball.y,
      isPrismatic ? '#ffbe55' : '#6ec8ff',
      ball.radius + 4,
      isPrismatic ? 0.52 + Math.sin(elapsedSeconds * 10) * 0.14 : 0.42,
      1.8,
    );
  }
  if (rankLevel >= 3 && trail.length >= 2) {
    const sparkPt = trail[trail.length - 2]!;
    drawSparkle(
      ctx,
      glowCache,
      sparkPt.x,
      sparkPt.y,
      isPrismatic ? '#ffbe55' : ballCoreColor,
      isPrismatic ? 8 : 6,
      isPrismatic ? 0.78 : 0.55,
    );
  }

  const stretch = computeBallVelocityStretch(ball.vx, ball.vy);

  ctx.save();
  ctx.translate(ball.x, ball.y);

  if (ball.bubbleShieldTimer > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, ball.radius + 4.5, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(110, 200, 255, 0.85)';
    ctx.stroke();
  } else if (isPrismatic) {
    ctx.beginPath();
    ctx.arc(0, 0, ball.radius + 3, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 212, 71, 0.78)';
    ctx.stroke();
  }

  if (stretch.sx > 1.005) {
    ctx.rotate(stretch.angle);
    ctx.scale(stretch.sx, stretch.sy);
    ctx.rotate(-stretch.angle);
  }

  ctx.beginPath();
  ctx.arc(0, 0, ball.radius, 0, Math.PI * 2);
  ctx.fillStyle = isExtraBall ? '#e8f9ff' : '#fff8ec';
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, ball.radius - 2.6, 0, Math.PI * 2);
  ctx.fillStyle = ballCoreColor;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(-3.5, -3.5, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  ctx.restore();
}

export function renderKickback(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
): void {
  if (visual.lit || visual.pulse > 0.05) {
    drawGlow(
      ctx,
      glowCache,
      visual.x,
      visual.y,
      '#6ec8ff',
      visual.radius * 2.2,
      visual.lit ? 0.55 : visual.pulse * 0.6,
    );
  }
  ctx.save();
  ctx.translate(visual.x, visual.y);
  ctx.beginPath();
  ctx.arc(0, 0, visual.radius, 0, Math.PI * 2);
  ctx.fillStyle = visual.lit ? '#6ec8ff' : 'rgba(255, 248, 236, 0.1)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = visual.lit ? '#fff8ec' : 'rgba(255, 248, 236, 0.28)';
  ctx.stroke();

  ctx.fillStyle = visual.lit ? OUTLINE : 'rgba(255, 248, 236, 0.35)';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('▲', 0, 0.5);
  ctx.restore();
}

export function renderDropTarget(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  guided = false,
  elapsedSeconds = 0,
  tableNumber: 1 | 2 | 3 = 1,
): void {
  const pts = visual.points;
  if (!pts || pts.length < 2) return;
  const isUpper = visual.bank === 'upper-left' || visual.bank === 'upper-right';
  const litColor = isUpper
    ? tableNumber === 2
      ? '#6ec8ff'
      : tableNumber === 3
        ? '#c490ff'
        : '#5bd1a4'
    : '#5bd1a4';
  const guidePulse = guided && !visual.lit ? 0.5 + 0.5 * Math.sin(elapsedSeconds * 11) : 0;

  if (visual.lit || visual.pulse > 0.05 || guidePulse > 0.1) {
    drawGlow(
      ctx,
      glowCache,
      visual.x,
      visual.y,
      visual.lit ? litColor : '#ffbe55',
      22,
      visual.lit ? 0.45 + visual.pulse * 0.4 : 0.22 + guidePulse * 0.42 + visual.pulse * 0.4,
    );
  }
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0]!.x, pts[0]!.y);
  ctx.lineTo(pts[1]!.x, pts[1]!.y);
  ctx.lineWidth = 6.5;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(pts[0]!.x, pts[0]!.y);
  ctx.lineTo(pts[1]!.x, pts[1]!.y);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = visual.lit ? litColor : guidePulse > 0.5 ? '#fff2c2' : '#ffbe55';
  ctx.stroke();
  ctx.restore();
}

export function renderCampHole(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  holdingBall: boolean,
  dimmed: boolean,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const pulse = dimmed
    ? 0.14
    : 0.45 + Math.sin(elapsedSeconds * 5) * 0.12 + (holdingBall ? 0.35 : 0);
  drawGlow(ctx, glowCache, x, y, '#ff9f43', radius * (dimmed ? 1.5 : 2.1), pulse);

  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#1b0f24';
  ctx.fill();
  ctx.lineWidth = dimmed ? 2 : 2.8;
  ctx.strokeStyle = holdingBall ? '#fff8ec' : dimmed ? 'rgba(255, 159, 67, 0.38)' : '#ff9f43';
  ctx.stroke();

  ctx.globalAlpha = dimmed ? 0.42 : 1;
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🔥', 0, 1);
  ctx.restore();
}

export function renderMyceliumRing(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const charge = visual.charge ?? 0;
  const maxCharge = Math.max(1, visual.maxCharge ?? 3);
  const r = visual.radius;
  const theme = visual.theme ?? 'mycelium';
  const primaryColor = theme === 'vortex' ? '#b58cff' : theme === 'crystal' ? '#6ec8ff' : '#5bd1a4';
  const softFill =
    theme === 'vortex'
      ? 'rgba(181, 140, 255, 0.22)'
      : theme === 'crystal'
        ? 'rgba(110, 200, 255, 0.2)'
        : 'rgba(91, 209, 164, 0.14)';
  const idleFill =
    theme === 'vortex'
      ? 'rgba(181, 140, 255, 0.1)'
      : theme === 'crystal'
        ? 'rgba(110, 200, 255, 0.08)'
        : 'rgba(91, 209, 164, 0.06)';
  const icon = theme === 'vortex' ? '🌀' : theme === 'crystal' ? '💎' : '🍄';

  if (charge > 0 || visual.pulse > 0.05 || theme === 'vortex') {
    drawGlow(
      ctx,
      glowCache,
      visual.x,
      visual.y,
      primaryColor,
      r * 2.15,
      0.2 + (charge / maxCharge) * 0.35 + visual.pulse * 0.35,
    );
  }

  ctx.save();
  ctx.translate(visual.x, visual.y);

  // Inner rune disc
  ctx.beginPath();
  ctx.arc(0, 0, r - 3, 0, Math.PI * 2);
  ctx.fillStyle =
    visual.pulse > 0.2 ? 'rgba(255, 224, 130, 0.3)' : charge > 0 ? softFill : idleFill;
  ctx.fill();

  // Rotating inner dashed guide (faster spin for Starlight Warp Vortex)
  ctx.save();
  ctx.rotate(elapsedSeconds * (theme === 'vortex' ? 1.6 : 0.45));
  ctx.beginPath();
  ctx.arc(0, 0, r - 7, 0, Math.PI * 2);
  ctx.setLineDash([4, 5]);
  ctx.lineWidth = theme === 'vortex' ? 1.8 : 1.2;
  ctx.strokeStyle = charge > 0 ? 'rgba(255, 190, 85, 0.7)' : primaryColor;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Segmented charge ring
  const segSpan = (Math.PI * 2) / maxCharge;
  const gap = 0.22;
  for (let i = 0; i < maxCharge; i += 1) {
    const startA = -Math.PI / 2 + i * segSpan + gap * 0.5;
    const endA = -Math.PI / 2 + (i + 1) * segSpan - gap * 0.5;
    const isLit = i < charge;
    ctx.beginPath();
    ctx.arc(0, 0, r, startA, endA);
    ctx.lineCap = 'round';
    ctx.lineWidth = isLit ? 4 : 2.5;
    ctx.strokeStyle = isLit
      ? charge >= maxCharge - 1
        ? '#ffbe55'
        : primaryColor
      : 'rgba(255, 248, 236, 0.24)';
    ctx.stroke();
  }

  // Center emblem + charge counter
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillStyle = charge > 0 ? '#fff8ec' : 'rgba(255, 248, 236, 0.65)';
  ctx.fillText(icon, 0, -4);
  ctx.font = 'bold 8px sans-serif';
  ctx.fillStyle = charge > 0 ? primaryColor : 'rgba(255, 248, 236, 0.58)';
  ctx.fillText(theme === 'vortex' ? `传送 ${charge}/${maxCharge}` : `${charge}/${maxCharge}`, 0, 9);

  ctx.restore();
}

export function renderPrismReflector(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
): void {
  const pts = visual.points;
  if (!pts || pts.length < 3) return;

  drawGlow(ctx, glowCache, visual.x, visual.y, '#7fe2ff', 30, 0.26 + visual.pulse * 0.62);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0]!.x, pts[0]!.y);
  ctx.lineTo(pts[1]!.x, pts[1]!.y);
  ctx.lineTo(pts[2]!.x, pts[2]!.y);
  ctx.closePath();

  ctx.fillStyle = visual.pulse > 0.2 ? '#e3fbff' : '#4fbdf5';
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#fff8ec';
  ctx.stroke();

  // Inner prism sheen line
  ctx.beginPath();
  ctx.moveTo(pts[0]!.x, (pts[0]!.y + pts[2]!.y) * 0.5);
  ctx.lineTo(pts[1]!.x, pts[1]!.y);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(255, 190, 235, 0.85)';
  ctx.stroke();
  ctx.restore();
}

export function renderStarWheel(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
): void {
  const r = visual.radius;
  const isGolden = visual.golden === true;
  const angle = visual.angle ?? 0;

  drawGlow(
    ctx,
    glowCache,
    visual.x,
    visual.y,
    isGolden ? '#ffbe55' : '#b58cff',
    r * 2.35,
    (isGolden ? 0.5 : 0.36) + visual.pulse * 0.45,
  );

  ctx.save();
  ctx.translate(visual.x, visual.y);
  const wheelJelly = computeBumperJellyScale(visual.pulse, 0.22);
  ctx.scale(wheelJelly.sx, wheelJelly.sy);

  // Rotating 6-blade star diverter spokes
  ctx.save();
  ctx.rotate(angle);
  ctx.strokeStyle = isGolden ? '#ffe599' : '#e0c7ff';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i += 1) {
    const a = (Math.PI * 2 * i) / 6;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 5, Math.sin(a) * 5);
    ctx.lineTo(Math.cos(a) * (r + 1.5), Math.sin(a) * (r + 1.5));
    ctx.stroke();
  }
  ctx.restore();

  // Core star hub
  ctx.beginPath();
  ctx.arc(0, 0, r - 4, 0, Math.PI * 2);
  ctx.fillStyle = isGolden ? '#ffbe55' : visual.pulse > 0.25 ? '#ffe599' : '#7f5af0';
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = '#fff8ec';
  ctx.stroke();

  ctx.fillStyle = '#fff8ec';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('✦', 0, 0.5);
  ctx.restore();
}

export function renderRuneGate(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const r = visual.radius;
  const color = visual.lit ? '#ffbe55' : '#b58cff';

  drawGlow(
    ctx,
    glowCache,
    visual.x,
    visual.y,
    color,
    r * 2.1,
    (visual.lit ? 0.5 : 0.22) + visual.pulse * 0.4,
  );

  ctx.save();
  ctx.translate(visual.x, visual.y);
  const gateJelly = computeBumperJellyScale(visual.pulse, 0.22);
  ctx.scale(gateJelly.sx, gateJelly.sy);

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = visual.lit ? 'rgba(255, 190, 85, 0.26)' : 'rgba(181, 140, 255, 0.12)';
  ctx.fill();

  ctx.save();
  ctx.rotate(elapsedSeconds * (visual.lit ? 1.5 : 0.6));
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = visual.lit ? 2.8 : 2;
  ctx.strokeStyle = visual.lit ? '#ffbe55' : 'rgba(207, 163, 255, 0.72)';
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  ctx.fillStyle = visual.lit ? '#fff8ec' : '#e0c7ff';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(visual.label ?? '◈', 0, 0.5);
  ctx.restore();
}

export function renderMyceliumBeam(
  ctx: CanvasRenderingContext2D,
  beam: ActiveMyceliumBeam | null,
  glowCache: OffscreenGlowCache,
  tableNumber: 1 | 2 | 3 = 1,
): void {
  if (!beam) return;
  const t = Math.max(0, Math.min(1, beam.elapsed / beam.duration));
  const alpha = 1 - t;
  const outerW = 8 * (1 - t * 0.55);
  const innerW = 3.2 * (1 - t * 0.5);
  const beamColor = tableNumber === 2 ? '#6ec8ff' : tableNumber === 3 ? '#c490ff' : '#5bd1a4';

  drawGlow(ctx, glowCache, beam.startX, beam.startY, beamColor, 34, alpha * 0.65);
  drawGlow(ctx, glowCache, beam.endX, beam.endY, '#ffbe55', 42, alpha * 0.8);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(beam.startX, beam.startY);
  ctx.lineTo(beam.endX, beam.endY);
  ctx.lineWidth = outerW;
  ctx.strokeStyle = beamColor;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(beam.startX, beam.startY);
  ctx.lineTo(beam.endX, beam.endY);
  ctx.lineWidth = innerW;
  ctx.strokeStyle = '#fff8ec';
  ctx.stroke();

  ctx.restore();
}

export function renderGuardPost(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  tableNumber: 1 | 2 | 3 = 1,
): void {
  const r = visual.radius;
  const remaining = visual.remainingFraction ?? 0;
  const themeColor = tableNumber === 2 ? '#6ec8ff' : tableNumber === 3 ? '#c490ff' : '#5bd1a4';

  if (!visual.lit) {
    // Retracted dashed base socket
    ctx.save();
    ctx.translate(visual.x, visual.y);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 190, 85, 0.06)';
    ctx.fill();
    ctx.setLineDash([2.5, 2.5]);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(255, 190, 85, 0.34)';
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(0, 0, 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 190, 85, 0.32)';
    ctx.fill();
    ctx.restore();
    return;
  }

  const postJelly = computeBumperJellyScale(visual.pulse, 0.25);
  drawGlow(ctx, glowCache, visual.x, visual.y, themeColor, r * 2.8, 0.45 + visual.pulse * 0.4);

  ctx.save();
  ctx.translate(visual.x, visual.y);

  // Remaining-time progress ring
  if (remaining > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * remaining);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = remaining < 0.25 ? '#ff7b6b' : '#ffbe55';
    ctx.stroke();
  }

  ctx.scale(postJelly.sx, postJelly.sy);

  // Raised glowing guard post
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = '#fff8ec';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2, r - 2.2), 0, Math.PI * 2);
  ctx.fillStyle = visual.pulse > 0.25 ? '#ffbe55' : themeColor;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(-1.8, -1.8, 1.5, 0, Math.PI * 2);
  ctx.fillStyle = '#fff8ec';
  ctx.fill();

  ctx.restore();
}

/**
 * Renders the Space-Cadet-style lower-deck floor center Rank Star Emblem (Lv.1-5),
 * progress ring to next Rank, and active in-table bond badge (zero shadowBlur).
 */
export function renderRankFloorEmblem(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rankLevel: number,
  rankProgress: number,
  tableBondStacks: number,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const r = 30;
  const isMax = rankLevel >= 5;
  const ringColor = isMax ? '#ffbe55' : rankLevel >= 3 ? '#ffd447' : '#5bd1a4';

  if (rankLevel >= 2) {
    const pulse = isMax ? 0.3 + Math.sin(elapsedSeconds * 5) * 0.08 : 0.16 + rankLevel * 0.03;
    drawGlow(ctx, glowCache, x, y, ringColor, r * 1.9, pulse);
  }
  if (rankLevel >= 3) {
    drawRingGlow(
      ctx,
      glowCache,
      x,
      y,
      ringColor,
      r + 2,
      isMax ? 0.42 + Math.sin(elapsedSeconds * 5) * 0.14 : 0.26,
      2,
    );
  }

  ctx.save();
  ctx.translate(x, y);

  // Medallion base painted onto floor
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20, 11, 28, 0.42)';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(255, 190, 85, 0.25)';
  ctx.stroke();

  // Progress arc toward next Rank level
  const frac = Math.max(0, Math.min(1, rankProgress));
  if (frac > 0.01) {
    ctx.beginPath();
    ctx.arc(0, 0, r - 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = ringColor;
    ctx.stroke();
  }

  // 5 Rank star pips arranged in a gentle arc along top half
  for (let i = 0; i < 5; i += 1) {
    const angle = -Math.PI * 0.82 + (Math.PI * 0.64 * i) / 4;
    const px = Math.cos(angle) * (r - 10);
    const py = Math.sin(angle) * (r - 10) + 1;
    const lit = i < rankLevel;
    ctx.beginPath();
    ctx.arc(px, py, lit ? 3.0 : 2.1, 0, Math.PI * 2);
    ctx.fillStyle = lit ? '#ffbe55' : 'rgba(255, 248, 236, 0.22)';
    ctx.fill();
  }

  // Center Rank label
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isMax ? '#ffbe55' : '#fff8ec';
  ctx.font = '900 10px sans-serif';
  ctx.fillText(isMax ? '★ MAX' : `★ Lv.${rankLevel}`, 0, 2);

  if (tableBondStacks > 0) {
    ctx.fillStyle = '#ff99c8';
    ctx.font = 'bold 8px sans-serif';
    ctx.fillText(`💞+${tableBondStacks * 8}%`, 0, 14);
  } else {
    ctx.fillStyle = 'rgba(255, 248, 236, 0.45)';
    ctx.font = 'bold 7.5px sans-serif';
    ctx.fillText('RANK', 0, 13.5);
  }

  ctx.restore();
}

function getTableThemeColors(tableNumber: 1 | 2 | 3): {
  readonly primary: string;
  readonly highlight: string;
  readonly deep: string;
} {
  if (tableNumber === 2) {
    return { primary: '#6ec8ff', highlight: '#e3fbff', deep: '#24588c' };
  }
  if (tableNumber === 3) {
    return { primary: '#c490ff', highlight: '#ffe89e', deep: '#4c2c7a' };
  }
  return { primary: '#5bd1a4', highlight: '#dcffef', deep: '#215c46' };
}

/**
 * Renders a defeated-monster Echo Bumper with pulsing outer halo, remaining hit pips (3),
 * and thin remaining TTL arc (zero shadowBlur).
 */
export function renderEchoBumper(
  ctx: CanvasRenderingContext2D,
  echo: SimEchoBumper,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  tableNumber: 1 | 2 | 3 = 1,
): void {
  const theme = getTableThemeColors(tableNumber);
  const ttlFrac = Math.max(0, Math.min(1, echo.ttl / echo.maxTtl));
  const remainHits = Math.max(0, echo.maxHits - echo.hits);
  const breathe = 0.5 + 0.5 * Math.sin(elapsedSeconds * 7.5 + echo.x * 0.1);
  const r = echo.radius;

  drawGlow(
    ctx,
    glowCache,
    echo.x,
    echo.y,
    theme.primary,
    r * 2.2,
    (0.28 + breathe * 0.16 + echo.pulse * 0.42) * Math.min(1, ttlFrac * 2.5 + 0.25),
  );

  ctx.save();
  ctx.translate(echo.x, echo.y);
  const jelly = computeBumperJellyScale(echo.pulse, 0.22);
  ctx.scale(jelly.sx, jelly.sy);

  // Pulsing outer echo ring
  ctx.beginPath();
  ctx.arc(0, 0, r + 3.2 + breathe * 1.6, 0, Math.PI * 2);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = theme.primary;
  ctx.globalAlpha = 0.45 + breathe * 0.35;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Core bumper body
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = echo.pulse > 0.25 ? theme.highlight : theme.deep;
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();

  // Inner luminous core disc
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
  ctx.fillStyle = theme.primary;
  ctx.fill();

  // Remaining TTL thin progress arc
  if (ttlFrac > 0.02) {
    ctx.beginPath();
    ctx.arc(0, 0, r + 1.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ttlFrac);
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.strokeStyle = ttlFrac < 0.25 ? '#ff7b6b' : theme.highlight;
    ctx.stroke();
  }

  // 3 remaining-hit indicator pips around inner perimeter
  for (let i = 0; i < echo.maxHits; i += 1) {
    const a = -Math.PI / 2 + (Math.PI * 2 * i) / echo.maxHits;
    const px = Math.cos(a) * (r * 0.68);
    const py = Math.sin(a) * (r * 0.68);
    const activePip = i < remainHits;
    ctx.beginPath();
    ctx.arc(px, py, activePip ? 2.2 : 1.5, 0, Math.PI * 2);
    ctx.fillStyle = activePip ? '#fff8ec' : 'rgba(255, 248, 236, 0.2)';
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Renders a floating pass-through Pickup Mote with gentle bobbing/breathing animation (zero shadowBlur).
 */
export function renderPickupMote(
  ctx: CanvasRenderingContext2D,
  mote: SimPickupMote,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  tableNumber: 1 | 2 | 3 = 1,
): void {
  if (mote.collected) return;
  const theme = getTableThemeColors(tableNumber);
  const ttlFrac = Math.max(0, Math.min(1, mote.ttl / mote.maxTtl));
  const bobY = Math.sin(elapsedSeconds * 4.6 + mote.phase) * 2.2;
  const breathe = 0.9 + 0.14 * Math.sin(elapsedSeconds * 6.2 + mote.phase);
  const blink = ttlFrac < 0.25 ? 0.45 + 0.55 * Math.abs(Math.sin(elapsedSeconds * 16)) : 1;
  const vr = mote.visualRadius * breathe;

  drawGlow(ctx, glowCache, mote.x, mote.y + bobY, theme.primary, vr * 2.4, 0.34 * blink);

  ctx.save();
  ctx.translate(mote.x, mote.y + bobY);
  ctx.globalAlpha = blink;

  ctx.beginPath();
  ctx.arc(0, 0, vr, 0, Math.PI * 2);
  ctx.fillStyle = theme.primary;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#fff8ec';
  ctx.stroke();

  // Inner bright star core
  ctx.beginPath();
  ctx.arc(0, 0, vr * 0.44, 0, Math.PI * 2);
  ctx.fillStyle = theme.highlight;
  ctx.fill();

  ctx.restore();
}

/**
 * Renders a rail-entrance high-speed Spinner with cos(spinAngle) dynamic foreshortening
 * and front/back brightness inversion (zero shadowBlur).
 */
export function renderSpinner(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  tableNumber: 1 | 2 | 3 = 1,
): void {
  const pts = visual.points;
  if (!pts || pts.length < 2) return;
  const p0 = pts[0]!;
  const p1 = pts[1]!;
  const cx = (p0.x + p1.x) * 0.5;
  const cy = (p0.y + p1.y) * 0.5;
  const span = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  const angle = visual.angle ?? 0;
  const cosA = Math.cos(angle);
  const isOverdrive = visual.overdrive === true;
  const theme = getTableThemeColors(tableNumber);

  if (visual.lit || isOverdrive || visual.pulse > 0.05) {
    drawGlow(
      ctx,
      glowCache,
      cx,
      cy,
      isOverdrive ? '#ffbe55' : theme.primary,
      18,
      (isOverdrive ? 0.42 : 0.24) + visual.pulse * 0.35,
    );
  }

  ctx.save();
  // Axle rod spanning across the rail entrance
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 248, 236, 0.65)';
  ctx.stroke();

  // Foreshortened spinning blade height (2px edge-on .. 9px face-on)
  const bladeW = Math.max(10, span - 6);
  const bladeH = Math.max(2, Math.abs(cosA) * 9);
  const frontFace = cosA >= 0;
  ctx.fillStyle = isOverdrive
    ? frontFace
      ? '#ffe484'
      : '#d48a28'
    : frontFace
      ? theme.highlight
      : theme.deep;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(cx - bladeW * 0.5, cy - bladeH * 0.5, bladeW, bladeH, 2);
  ctx.fill();
  ctx.stroke();

  // Center chevron stripe on blade face when visible
  if (bladeH >= 4.2) {
    ctx.fillStyle = isOverdrive ? '#ff9f43' : theme.primary;
    ctx.fillRect(cx - bladeW * 0.32, cy - bladeH * 0.22, bladeW * 0.64, bladeH * 0.44);
  }

  // Left and right axle pivot posts
  for (const pt of [p0, p1]) {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = isOverdrive ? '#ffbe55' : '#fff8ec';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Renders floor double-chevron Cross-Shot Combo Inserts at left-orbit, right-orbit,
 * and center-pad using pure polygon fills + alpha pulsing (zero shadowBlur).
 */
export function renderComboShotInserts(
  ctx: CanvasRenderingContext2D,
  comboShot: ComboShotTargetState,
  elapsedSeconds: number,
  tableNumber: 1 | 2 | 3 = 1,
): void {
  const theme = getTableThemeColors(tableNumber);
  const stations: readonly {
    readonly kind: 'left-orbit' | 'right-orbit' | 'center-pad';
    readonly x: number;
    readonly y: number;
    readonly scale: number;
  }[] = [
    { kind: 'left-orbit', x: 29.5, y: 862, scale: 0.92 },
    { kind: 'right-orbit', x: 302.5, y: 862, scale: 0.92 },
    { kind: 'center-pad', x: 166, y: 988, scale: 1.04 },
  ];

  const drawChevron = (yOffset: number, s: number, fillStyle: string, alpha: number) => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fillStyle;
    ctx.beginPath();
    ctx.moveTo(0, yOffset - 6.5 * s);
    ctx.lineTo(9.5 * s, yOffset + 2.5 * s);
    ctx.lineTo(5.8 * s, yOffset + 4.8 * s);
    ctx.lineTo(0, yOffset - 1.2 * s);
    ctx.lineTo(-5.8 * s, yOffset + 4.8 * s);
    ctx.lineTo(-9.5 * s, yOffset + 2.5 * s);
    ctx.closePath();
    ctx.fill();
  };

  for (const st of stations) {
    const isLit = comboShot.target === st.kind && comboShot.timer > 0;
    const pulse = isLit ? 0.55 + 0.45 * Math.sin(elapsedSeconds * 14) : 0;
    const cascade = isLit ? 0.55 + 0.45 * Math.sin(elapsedSeconds * 14 - 1.1) : 0;
    const timerFrac =
      isLit && comboShot.maxTimer > 0
        ? Math.max(0, Math.min(1, comboShot.timer / comboShot.maxTimer))
        : 0;

    ctx.save();
    ctx.translate(st.x, st.y);

    if (isLit) {
      // Backplate diamond sheen
      ctx.globalAlpha = 0.24 + pulse * 0.2;
      ctx.fillStyle = theme.primary;
      ctx.beginPath();
      ctx.arc(0, 0, 13.5 * st.scale, 0, Math.PI * 2);
      ctx.fill();

      // Dual high-frequency pulsing upward chevrons
      drawChevron(-4.5 * st.scale, st.scale, theme.highlight, 0.65 + pulse * 0.35);
      drawChevron(5 * st.scale, st.scale, theme.primary, 0.5 + cascade * 0.45);

      // Compact remaining countdown bar below insert
      const barW = 18 * st.scale;
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = 'rgba(20, 11, 28, 0.72)';
      ctx.fillRect(-barW * 0.5, 11.5 * st.scale, barW, 2.5);
      ctx.fillStyle = '#ffbe55';
      ctx.fillRect(-barW * 0.5, 11.5 * st.scale, barW * timerFrac, 2.5);
    } else {
      // Dormant low-alpha floor engraving
      drawChevron(-4 * st.scale, st.scale, theme.primary, 0.16);
      drawChevron(4.5 * st.scale, st.scale, theme.primary, 0.12);
    }

    ctx.restore();
  }
}
