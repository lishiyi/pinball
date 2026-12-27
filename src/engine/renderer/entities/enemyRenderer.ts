import type { StageEnemySpawn, TableNumber } from '../../../data/biomes';
import { ELEMENT_META } from '../../../data/creatures';
import type { CaptureRingMechanic } from '../../mechanics/builtInMechanics';
import type { ActiveCaptureProjectile, SimEnemy } from '../../tableSimulation';
import { computeJellyScale } from '../jellyMotion';
import {
  drawAdditiveGlow,
  drawCachedGlow as drawGlow,
  drawCachedRingGlow as drawRingGlow,
  type OffscreenGlowCache,
} from '../offscreenCache';
import {
  drawBeveledMetalBase,
  drawPlayfieldInsert,
  drawRecessedWell,
  drawRotatingRuneSegments,
  drawSolidProgressArc,
  getTableArtTheme,
  hexToRgba,
  SHADOW_OFFSET_X,
  SHADOW_OFFSET_Y,
} from '../playfieldInserts';

const OUTLINE = '#2a1a32';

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

  // 1. Embedded metallic beveled collar socket with 4 countersunk rivets
  drawBeveledMetalBase(ctx, vis.x, vis.y, r + 1.8, theme, {
    rivetCount: 4,
    rivetRadius: 1.35,
    rivetOffset: r + 1.1,
    lit: ready,
    outerLip: 2.0,
  });

  // 2. Recessed capture well with soft rotating rose-pink light swirl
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

  // 3. Backlit circular acrylic capture lens
  drawPlayfieldInsert(ctx, {
    x: 0,
    y: 0,
    radius: r * 0.72,
    color: '#ff7eb6',
    lit: ready,
    intensity: ready ? 0.82 + pulse * 0.14 : 0.2,
    shape: 'circle',
  });

  // 4. Four inward beveled metallic capture-claw jaws gripping the lens perimeter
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

  // Cooldown recovery solid arc
  if (cdFrac > 0) {
    drawSolidProgressArc(ctx, 0, 0, r + 4.2, 1 - cdFrac, '#ffbe55', 2.4);
  }

  // 5. Sculpted vector faceted crystal heart emblem (replaces raw OS emoji)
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
    const progress = Math.max(0, Math.min(1, enemy.chargeProgress));
    const pulseWave = Math.sin(elapsedSeconds * 18);
    const pulseBoost = inDangerWindow ? pulseWave * 1.4 : 0;
    const ringR = r + 6.5 + pulseBoost * 0.45;
    const startAngle = -Math.PI / 2;
    const endAngle = startAngle + Math.PI * 2 * progress;

    // Dark translucent backing disc/track for stark contrast on dark purple T3 & bright T2 floors
    if (inDangerWindow) {
      ctx.beginPath();
      ctx.arc(0, 0, ringR + 2.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(14, 5, 22, 0.52)';
      ctx.fill();

      // Filled countdown warning wedge showing remaining time before attack fires
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, ringR - 1.5, startAngle, endAngle);
      ctx.closePath();
      ctx.fillStyle = `rgba(255, 64, 82, ${(0.24 + (pulseWave + 1) * 0.07).toFixed(3)})`;
      ctx.fill();
    }

    // Full dark ring groove behind progress arc
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.lineWidth = inDangerWindow ? 7.2 : 5.4;
    ctx.strokeStyle = 'rgba(10, 4, 18, 0.88)';
    ctx.stroke();

    // Thick primary progress arc (>= 3.5px)
    ctx.beginPath();
    ctx.arc(0, 0, ringR, startAngle, endAngle);
    ctx.lineWidth = inDangerWindow ? 4.8 : 3.4;
    ctx.lineCap = 'round';
    ctx.strokeStyle = inDangerWindow ? '#ff3b52' : '#ffca4b';
    ctx.stroke();

    // Dual-tone bright gold/cream inner highlight + pulsing outer alert ring during danger phase
    if (inDangerWindow) {
      ctx.beginPath();
      ctx.arc(0, 0, ringR, startAngle, endAngle);
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.strokeStyle = pulseWave >= 0 ? '#fff2a6' : '#ffd24d';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, ringR + 4.2 + pulseBoost * 0.35, 0, Math.PI * 2);
      ctx.lineWidth = 2.0;
      ctx.strokeStyle = pulseWave >= 0 ? 'rgba(255, 226, 102, 0.92)' : 'rgba(255, 72, 92, 0.85)';
      ctx.stroke();
    }
  }

  // Golden capture target reticle (4 solid curved corner brackets + diamond pips, zero dashes)
  if (isLockedCaptureTarget) {
    ctx.save();
    ctx.rotate(elapsedSeconds * 1.6);
    ctx.strokeStyle = '#ffbe55';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    const retR = r + 9;
    for (let i = 0; i < 4; i += 1) {
      const baseA = (Math.PI / 2) * i;
      ctx.beginPath();
      ctx.arc(0, 0, retR, baseA + 0.24, baseA + Math.PI / 2 - 0.24);
      ctx.stroke();

      // Tiny bright target notch at bracket midpoint
      const midA = baseA + Math.PI / 4;
      ctx.beginPath();
      ctx.arc(Math.cos(midA) * (retR + 2.2), Math.sin(midA) * (retR + 2.2), 1.6, 0, Math.PI * 2);
      ctx.fillStyle = '#fff5cc';
      ctx.fill();
    }
    ctx.restore();
  }

  // Grounded elliptical contact shadow anchored to playfield before jelly squash
  ctx.beginPath();
  ctx.ellipse(SHADOW_OFFSET_X, r * 0.56 + SHADOW_OFFSET_Y, r * 0.94, r * 0.52, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
  ctx.fill();

  ctx.scale(jelly.sx, jelly.sy);

  // Subtle soft base backing shadow directly under sprite contour
  ctx.beginPath();
  ctx.arc(SHADOW_OFFSET_X * 0.5, 3, r * 0.96, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(12, 6, 18, 0.34)';
  ctx.fill();

  if (sprite) {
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
    const pulse = Math.sin(elapsedSeconds * 18) >= 0;
    const labelY = enemy.y - r - (eligible ? 30 : 17);
    const pillW = 64;
    const pillH = 18;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(enemy.x - pillW / 2, labelY - pillH / 2, pillW, pillH, 9);
    ctx.fillStyle = 'rgba(20, 4, 16, 0.94)';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = pulse ? '#ffe066' : '#ff4d57';
    ctx.stroke();

    ctx.font = 'bold 11.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#140410';
    ctx.strokeText('⚡ 打断!', enemy.x, labelY + 0.5);
    ctx.fillStyle = pulse ? '#fff4b8' : '#ff8a8a';
    ctx.fillText('⚡ 打断!', enemy.x, labelY + 0.5);
    ctx.restore();
  }
  if (enemy.freezeTimer > 0) {
    const iceR = r + 5.2;
    ctx.save();
    ctx.translate(enemy.x, enemy.y);

    // Translucent frosted ice-crystal hexagon shell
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
    frostGrad.addColorStop(0, 'rgba(232, 252, 255, 0.34)');
    frostGrad.addColorStop(0.5, 'rgba(110, 200, 255, 0.16)');
    frostGrad.addColorStop(1, 'rgba(46, 128, 196, 0.28)');
    ctx.fillStyle = frostGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(208, 246, 255, 0.92)';
    ctx.lineWidth = 1.9;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Top-left bright specular ice bevel ridge
    ctx.beginPath();
    ctx.moveTo(Math.cos(-Math.PI * 0.83) * (iceR - 1.5), Math.sin(-Math.PI * 0.83) * (iceR - 1.5));
    ctx.lineTo(Math.cos(-Math.PI * 0.5) * (iceR - 1.5), Math.sin(-Math.PI * 0.5) * (iceR - 1.5));
    ctx.lineTo(Math.cos(-Math.PI * 0.17) * (iceR - 1.5), Math.sin(-Math.PI * 0.17) * (iceR - 1.5));
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.stroke();

    // 4 miniature outward frost crystal spikes at diagonal corners
    for (let i = 0; i < 4; i += 1) {
      const a = Math.PI * 0.25 + i * Math.PI * 0.5;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(iceR - 1.5, -2.4);
      ctx.lineTo(iceR + 4.2, 0);
      ctx.lineTo(iceR - 1.5, 2.4);
      ctx.closePath();
      ctx.fillStyle = '#d8f7ff';
      ctx.fill();
      ctx.strokeStyle = 'rgba(54, 140, 206, 0.85)';
      ctx.lineWidth = 0.85;
      ctx.stroke();
      ctx.restore();
    }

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
  } else if (enemy.freezeTimer > 0) {
    ctx.save();
    const badgeY = enemy.y - r - 12;
    ctx.beginPath();
    ctx.roundRect(enemy.x - 24, badgeY - 7.5, 48, 15, 7.5);
    ctx.fillStyle = 'rgba(18, 42, 72, 0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(180, 240, 255, 0.88)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.font = 'bold 9.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e8fbff';
    ctx.fillText('❄️ 冻结', enemy.x, badgeY + 0.5);
    ctx.restore();
  }

  // Compact high-contrast HP bar + element dot below monster (+ mini charge countdown bar if charging)
  const barW = Math.max(36, r * 1.9);
  const barH = 5.2;
  const barX = enemy.x - barW / 2;
  const barY = enemy.y + r + 5;
  const hpRatio = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp));

  ctx.fillStyle = 'rgba(10, 6, 16, 0.9)';
  ctx.beginPath();
  ctx.roundRect(barX - 1.5, barY - 1.5, barW + 3, barH + 3, 2.5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 248, 236, 0.28)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  ctx.fillStyle = hpRatio > 0.35 ? '#5bd1a4' : '#ff6b6b';
  ctx.fillRect(barX, barY, barW * hpRatio, barH);
  // Subtle top glossy strip on HP bar
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.fillRect(barX, barY, barW * hpRatio, 1.4);

  if (isActiveQueue && !enemy.broken) {
    const chargeY = barY + barH + 2.5;
    const chargeH = inDangerWindow ? 5.2 : 4;
    const chargeFillW = barW * Math.max(0, Math.min(1, enemy.chargeProgress));
    ctx.fillStyle = 'rgba(10, 4, 18, 0.94)';
    ctx.beginPath();
    ctx.roundRect(barX - 1.5, chargeY - 1, barW + 3, chargeH + 2, 2.5);
    ctx.fill();
    if (inDangerWindow) {
      ctx.strokeStyle = 'rgba(255, 224, 102, 0.78)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.fillStyle = inDangerWindow ? '#ff3b52' : '#ffca4b';
    ctx.fillRect(barX, chargeY, chargeFillW, chargeH);
    ctx.fillStyle = inDangerWindow ? 'rgba(255, 242, 166, 0.72)' : 'rgba(255, 255, 255, 0.32)';
    ctx.fillRect(barX, chargeY, chargeFillW, 1.6);
  }

  // Small element pip at left of HP bar with dark rim for crisp readability
  ctx.beginPath();
  ctx.arc(barX - 5.5, barY + barH / 2, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10, 6, 16, 0.85)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(barX - 5.5, barY + barH / 2, 2.7, 0, Math.PI * 2);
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
            : '#5bd1a4';

  const baseR = spawn.radius + 4;
  const convergingR = baseR * (1.72 - progress * 0.72);
  const alpha = Math.min(0.9, 0.32 + progress * 0.56);

  drawAdditiveGlow(ctx, glowCache, spawn.x, spawn.y, color, baseR * 1.45, alpha * 0.28);

  ctx.save();
  // Dark high-contrast backing disc so summon runes read cleanly on any table surface
  ctx.beginPath();
  ctx.arc(spawn.x, spawn.y, baseR + 1.5, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(10, 8, 16, ${(alpha * 0.45).toFixed(3)})`;
  ctx.fill();

  // Soft tinted summon pool
  ctx.beginPath();
  ctx.arc(spawn.x, spawn.y, baseR * 0.9, 0, Math.PI * 2);
  ctx.fillStyle = hexToRgba(color, alpha * 0.2);
  ctx.fill();

  // Inner rotating 4-segment solid rune ring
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

  // Outer counter-rotating converging solid rune-arc ring (zero setLineDash)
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

  // Center diamond spawn reticle crest
  ctx.translate(spawn.x, spawn.y);
  ctx.rotate(elapsedSeconds * 1.2);
  const cr = 4.2 + pulse * 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -cr);
  ctx.lineTo(cr, 0);
  ctx.lineTo(0, cr);
  ctx.lineTo(-cr, 0);
  ctx.closePath();
  ctx.fillStyle = hexToRgba('#fff8e6', alpha * 0.85);
  ctx.fill();
  ctx.restore();
}
