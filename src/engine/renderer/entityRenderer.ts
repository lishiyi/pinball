import type { StageEnemySpawn, TableNumber } from '../../data/biomes';
import { ELEMENT_META } from '../../data/creatures';
import type { CaptureRingMechanic } from '../mechanics/builtInMechanics';
import type { MechanicVisualState } from '../mechanics/types';
import type { BallState, FlipperState, PlungerState } from '../physics';
import type { LaunchLaneConfig } from '../tableBuilder';
import type {
  ActiveArcProjectile,
  ActiveCaptureProjectile,
  ActiveFrostArc,
  ActiveResonanceWave,
  ComboShotTargetState,
  SimEchoBumper,
  SimEnemy,
  SimPickupMote,
} from '../tableSimulation';
import { drawGimmickTag } from './dungeonGimmickRenderer';
import {
  computeBallVelocityStretch,
  computeBumperJellyScale,
  computeJellyScale,
} from './jellyMotion';
import {
  drawCachedGlow as drawGlow,
  drawCachedRingGlow as drawRingGlow,
  drawCachedSparkle as drawSparkle,
  type OffscreenGlowCache,
} from './offscreenCache';
import {
  drawContactShadowEllipse,
  drawMetalRivet,
  drawPlayfieldInsert,
  drawRecessedWell,
  getTableArtTheme,
  hexToRgba,
  SHADOW_COLOR,
  SHADOW_OFFSET_X,
  SHADOW_OFFSET_Y,
} from './playfieldInserts';

const OUTLINE = '#2a1a32';

export function renderRollover(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  smoothedGlow?: number,
  highlightLit = false,
): void {
  const label = visual.label ?? '★';
  const accent = label === '💎' ? '#6ec8ff' : label === '✦' ? '#cfa3ff' : '#ffbe55';
  const effectiveLit = visual.lit || highlightLit;
  const effectiveIntensity =
    smoothedGlow !== undefined
      ? smoothedGlow
      : effectiveLit
        ? 0.92 + visual.pulse * 0.08
        : visual.pulse * 0.6;
  const effectivePulse = highlightLit ? Math.max(visual.pulse, 0.45) : visual.pulse;

  if (effectiveLit || effectiveIntensity > 0.05) {
    drawGlow(
      ctx,
      glowCache,
      visual.x,
      visual.y,
      accent,
      visual.radius * 2.2,
      Math.max(effectiveIntensity * 0.52, effectiveLit ? 0.48 : 0) + effectivePulse * 0.35,
    );
  }

  const pulseScale = 1 + Math.max(0, Math.min(1, effectivePulse)) * 0.08;
  drawPlayfieldInsert(ctx, {
    x: visual.x,
    y: visual.y,
    radius: visual.radius,
    color: accent,
    lit: effectiveLit,
    intensity: effectiveIntensity,
    shape: 'circle',
    label,
    labelColor: effectiveIntensity > 0.45 || effectiveLit ? '#24142c' : 'rgba(247, 238, 220, 0.58)',
    scaleX: pulseScale,
    scaleY: pulseScale,
  });
}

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
  const bob = ready ? 1 + Math.sin(elapsedSeconds * 7.5) * 0.05 : 1;
  const r = vis.radius * bob;

  drawGlow(
    ctx,
    glowCache,
    vis.x,
    vis.y,
    '#ff7eb6',
    r * 2.35,
    ready ? 0.54 + Math.sin(elapsedSeconds * 7.5) * 0.14 : 0.24,
  );

  // Recessed capture socket with soft rotating rose-pink light swirl
  drawRecessedWell(ctx, {
    x: vis.x,
    y: vis.y,
    radius: r,
    rimLight: ready ? '#ffc2de' : theme.metalLight,
    rimDark: ready ? '#9c3668' : theme.metalDark,
    glowColor: '#ff7eb6',
    glowAlpha: ready ? 0.85 : 0.35,
    swirlAngle: elapsedSeconds * (ready ? 1.8 : 0.6),
    swirlArms: 3,
  });

  ctx.save();
  ctx.translate(vis.x, vis.y);

  // Embedded translucent backlit lens overlay
  drawPlayfieldInsert(ctx, {
    x: 0,
    y: 0,
    radius: r * 0.72,
    color: '#ff7eb6',
    lit: ready,
    intensity: ready ? 0.88 : 0.22,
    shape: 'circle',
  });

  // Cooldown recovery arc (solid gleaming gold progress band)
  if (cdFrac > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, r + 4.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - cdFrac));
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#ffbe55';
    ctx.stroke();
  }

  // Heart emblem
  ctx.fillStyle = ready ? '#fff8ec' : 'rgba(255, 248, 236, 0.58)';
  ctx.font = 'bold 13px sans-serif';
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
  tableNumber: TableNumber = 1,
  smoothedPulse?: number,
): void {
  const r = visual.radius;
  const jelly = computeBumperJellyScale(visual.pulse, 0.28);
  const lampPulse =
    smoothedPulse !== undefined ? Math.max(visual.pulse, smoothedPulse) : visual.pulse;
  const isGolden = visual.golden === true;
  const isCrystal =
    visual.label === '💎' || (!isGolden && tableNumber === 2 && visual.label !== '✦');
  const isStar = visual.label === '✦' || (!isGolden && tableNumber === 3 && visual.label !== '💎');
  const theme = getTableArtTheme(tableNumber);

  const baseGlow = isGolden
    ? '#ffbe55'
    : isCrystal
      ? '#6ec8ff'
      : isStar
        ? '#c490ff'
        : lampPulse > 0.2
          ? '#ffbe55'
          : '#ff7b6b';

  drawGlow(
    ctx,
    glowCache,
    visual.x,
    visual.y,
    baseGlow,
    r * (isGolden ? 2.5 : 2.2),
    (isGolden ? 0.52 : 0.34) + lampPulse * 0.48,
  );
  if (lampPulse > 0.08 || isGolden) {
    drawRingGlow(
      ctx,
      glowCache,
      visual.x,
      visual.y,
      baseGlow,
      r + 2 + lampPulse * 9,
      isGolden ? 0.38 + lampPulse * 0.52 : lampPulse * 0.72,
      2.2,
    );
  }

  ctx.save();
  ctx.translate(visual.x, visual.y);

  // 1. Ground contact shadow (offset +2.5, +4)
  ctx.beginPath();
  ctx.ellipse(SHADOW_OFFSET_X, SHADOW_OFFSET_Y, r * 1.04, r * 0.96, 0, 0, Math.PI * 2);
  ctx.fillStyle = SHADOW_COLOR;
  ctx.fill();

  ctx.scale(jelly.sx, jelly.sy);

  // 2. Translucent backlit lower bumper skirt
  const skirtGrad = ctx.createRadialGradient(0, 0, r * 0.55, 0, 0, r + 1.8);
  skirtGrad.addColorStop(0, hexToRgba(baseGlow, 0.25));
  skirtGrad.addColorStop(0.7, hexToRgba(baseGlow, 0.55 + lampPulse * 0.35));
  skirtGrad.addColorStop(1, 'rgba(18, 10, 26, 0.85)');
  ctx.beginPath();
  ctx.arc(0, 0, r + 1.4, 0, Math.PI * 2);
  ctx.fillStyle = skirtGrad;
  ctx.fill();

  // 3. Brushed silver/bronze/brass metallic clamping ring
  const ringGrad = ctx.createLinearGradient(-r, -r, r, r);
  ringGrad.addColorStop(0, isGolden ? '#fff4c4' : theme.metalHighlight);
  ringGrad.addColorStop(0.45, isGolden ? '#e8b648' : theme.metalLight);
  ringGrad.addColorStop(1, isGolden ? '#7d520b' : theme.metalDark);
  ctx.beginPath();
  ctx.arc(0, 0, r - 0.6, 0, Math.PI * 2);
  ctx.fillStyle = ringGrad;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(12, 8, 18, 0.78)';
  ctx.stroke();

  // 4. 3D Domed Radial-Gradient Cap (lit from top-left 35°)
  const capR = r - 3.0;
  const capGrad = ctx.createRadialGradient(-capR * 0.32, -capR * 0.34, capR * 0.08, 0, 0, capR);
  if (isGolden) {
    capGrad.addColorStop(0, '#fffbe0');
    capGrad.addColorStop(0.38, visual.pulse > 0.2 ? '#ffe585' : '#ffbe55');
    capGrad.addColorStop(0.82, '#c77c16');
    capGrad.addColorStop(1, '#6b3b06');
  } else if (isCrystal) {
    capGrad.addColorStop(0, '#f2fdff');
    capGrad.addColorStop(0.36, visual.pulse > 0.2 ? '#9ee9ff' : '#4ec0ff');
    capGrad.addColorStop(0.8, '#1f64a8');
    capGrad.addColorStop(1, '#102f5c');
  } else if (isStar) {
    capGrad.addColorStop(0, '#fff3cf');
    capGrad.addColorStop(0.32, visual.pulse > 0.2 ? '#dfb8ff' : '#946cf2');
    capGrad.addColorStop(0.78, '#4a298a');
    capGrad.addColorStop(1, '#22114a');
  } else {
    capGrad.addColorStop(0, '#ffd8c2');
    capGrad.addColorStop(0.35, visual.pulse > 0.2 ? '#ffbe55' : '#f06757');
    capGrad.addColorStop(0.82, '#a32e2e');
    capGrad.addColorStop(1, '#4c141d');
  }

  ctx.beginPath();
  ctx.arc(0, 0, capR, 0, Math.PI * 2);
  ctx.fillStyle = capGrad;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(18, 10, 26, 0.55)';
  ctx.stroke();

  // 5. Table-specific cap surface craft details
  if (isGolden) {
    ctx.beginPath();
    ctx.arc(0, 0, capR * 0.68, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 252, 232, 0.65)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.fillStyle = '#fff9e6';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', 0, 0.5);
  } else if (isCrystal) {
    // Faceted 6-sided ice crystal bevel planes
    const fr = capR * 0.78;
    ctx.beginPath();
    ctx.moveTo(0, -fr);
    ctx.lineTo(fr * 0.86, -fr * 0.35);
    ctx.lineTo(0, 0);
    ctx.lineTo(-fr * 0.86, -fr * 0.35);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.44)';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(fr * 0.86, -fr * 0.35);
    ctx.lineTo(fr * 0.86, fr * 0.42);
    ctx.lineTo(0, fr);
    ctx.closePath();
    ctx.fillStyle = 'rgba(16, 48, 92, 0.34)';
    ctx.fill();

    // Crisp facet star ribs
    ctx.strokeStyle = 'rgba(235, 252, 255, 0.72)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(0, -fr);
    ctx.lineTo(0, fr);
    ctx.moveTo(-fr * 0.86, -fr * 0.35);
    ctx.lineTo(fr * 0.86, fr * 0.42);
    ctx.moveTo(fr * 0.86, -fr * 0.35);
    ctx.lineTo(-fr * 0.86, fr * 0.42);
    ctx.stroke();
  } else if (isStar) {
    // Gilded astrolabe star medallion
    ctx.beginPath();
    ctx.arc(0, 0, capR * 0.72, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(235, 200, 108, 0.75)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.fillStyle = '#fff0be';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✦', 0, 0.6);
  } else {
    // Glossy organic mushroom cap spots with warm highlight
    ctx.fillStyle = 'rgba(255, 246, 224, 0.9)';
    ctx.beginPath();
    ctx.ellipse(-capR * 0.36, -capR * 0.24, 2.9, 2.2, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(capR * 0.4, -capR * 0.16, 2.2, 1.8, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-capR * 0.06, capR * 0.42, 2.4, 1.8, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // 6. Top-left crescent specular gloss reflection
  ctx.beginPath();
  ctx.arc(0, 0, capR - 1.4, Math.PI * 1.08, Math.PI * 1.56);
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.56)';
  ctx.stroke();

  ctx.restore();
}

export function renderSlingshot(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber = 1,
): void {
  const pts = visual.points;
  if (!pts || pts.length < 3) return;

  const theme = getTableArtTheme(tableNumber);
  const p0 = pts[0]!;
  const p1 = pts[1]!;
  const p2 = pts[2]!;
  const cx = (p0.x + p1.x + p2.x) / 3;
  const cy = (p0.y + p1.y + p2.y) / 3;

  // Backlit theme pulse bursting beneath acrylic cover on hit
  if (visual.pulse > 0.04) {
    drawGlow(ctx, glowCache, cx, cy, theme.accent, 38, visual.pulse * 0.78);
  }

  ctx.save();

  // 1a. Ground contact shadow of lower rubber base (+2.5, +4)
  ctx.save();
  ctx.translate(SHADOW_OFFSET_X, SHADOW_OFFSET_Y);
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.closePath();
  ctx.fillStyle = SHADOW_COLOR;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = SHADOW_COLOR;
  ctx.stroke();
  ctx.restore();

  // 1b. Elevated suspended plastic cover shadow (+4.5, +6.5) showing standoff clearance above playfield
  ctx.save();
  ctx.translate(4.5, 6.5);
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
  ctx.fill();
  ctx.restore();

  // 2. Dark rubber base body + taut glossy rubber band wrapping all 3 posts
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.closePath();
  ctx.fillStyle = visual.pulse > 0.15 ? hexToRgba(theme.accent, 0.45) : 'rgba(24, 16, 32, 0.86)';
  ctx.fill();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5.4;
  ctx.strokeStyle = '#1b1224';
  ctx.stroke();

  // Translucent glossy rubber band rim
  ctx.lineWidth = 3.1;
  ctx.strokeStyle =
    visual.pulse > 0.15 ? theme.accentBright : hexToRgba(theme.metalHighlight, 0.72);
  ctx.stroke();

  // Active high-tension kicker face (p0 -> p2)
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.lineWidth = 3.8;
  ctx.lineCap = 'round';
  ctx.strokeStyle = visual.pulse > 0.12 ? '#fffdf4' : theme.secondary;
  ctx.stroke();

  // 3. Slightly inset decorative Acrylic Slingshot Plastic cover
  const inset = (p: { x: number; y: number }, factor = 0.2) => ({
    x: p.x + (cx - p.x) * factor,
    y: p.y + (cy - p.y) * factor,
  });
  const ip0 = inset(p0, 0.16);
  const ip1 = inset(p1, 0.16);
  const ip2 = inset(p2, 0.16);

  const coverGrad = ctx.createLinearGradient(ip0.x, ip0.y, ip2.x, ip2.y);
  if (visual.pulse > 0.18) {
    coverGrad.addColorStop(0, hexToRgba(theme.accentBright, 0.9));
    coverGrad.addColorStop(1, hexToRgba(theme.accent, 0.85));
  } else {
    coverGrad.addColorStop(0, theme.plasticFillTop);
    coverGrad.addColorStop(1, theme.plasticFillBottom);
  }

  ctx.beginPath();
  ctx.moveTo(ip0.x, ip0.y);
  ctx.lineTo(ip1.x, ip1.y);
  ctx.lineTo(ip2.x, ip2.y);
  ctx.closePath();
  ctx.fillStyle = coverGrad;
  ctx.fill();

  // Diagonal motif stripe clipped inside acrylic plastic
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = theme.plasticStripe;
  ctx.lineWidth = 3.2;
  for (let s = -24; s <= 24; s += 11) {
    ctx.beginPath();
    ctx.moveTo(cx - 32, cy + s - 16);
    ctx.lineTo(cx + 32, cy + s + 16);
    ctx.stroke();
  }
  ctx.restore();

  // Acrylic plastic beveled specular outline
  ctx.beginPath();
  ctx.moveTo(ip0.x, ip0.y);
  ctx.lineTo(ip1.x, ip1.y);
  ctx.lineTo(ip2.x, ip2.y);
  ctx.closePath();
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = hexToRgba(theme.metalHighlight, 0.72);
  ctx.stroke();

  // 4. Three dome-head corner metallic posts / mounting screws
  for (const pt of [p0, p1, p2]) {
    const sp = inset(pt, 0.12);
    drawMetalRivet(
      ctx,
      sp.x,
      sp.y,
      2.7,
      theme.metalLight,
      theme.metalDark,
      theme.metalHighlight,
      true,
    );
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

function traceTaperedFlipperPath(
  ctx: CanvasRenderingContext2D,
  length: number,
  baseR: number,
  tipR: number,
): void {
  ctx.beginPath();
  ctx.arc(0, 0, baseR, Math.PI * 0.5, Math.PI * 1.5);
  ctx.lineTo(length, -tipR);
  ctx.arc(length, 0, tipR, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.closePath();
}

export function renderFlipper(
  ctx: CanvasRenderingContext2D,
  flipper: FlipperState,
  tableNumber: TableNumber = 1,
): void {
  const theme = getTableArtTheme(tableNumber);
  const len = flipper.length;
  const r = flipper.radius;
  const baseR = r * 1.15;
  const tipR = r * 0.72;

  ctx.save();

  // Layer 1: Contact drop shadow offset (+2.5, +4)
  ctx.save();
  ctx.translate(flipper.pivot.x + SHADOW_OFFSET_X, flipper.pivot.y + SHADOW_OFFSET_Y);
  ctx.rotate(flipper.angle);
  traceTaperedFlipperPath(ctx, len, baseR + 1.8, tipR + 1.5);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
  ctx.fill();
  ctx.restore();

  // Transform into flipper local coordinates (+X toward tip)
  ctx.translate(flipper.pivot.x, flipper.pivot.y);
  ctx.rotate(flipper.angle);

  // Layer 2: Thick dark high-grip rubber outer sleeve (wider than bat skeleton)
  traceTaperedFlipperPath(ctx, len, baseR + 2.0, tipR + 1.7);
  ctx.fillStyle = '#1f1628';
  ctx.fill();
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
  ctx.stroke();

  // Subtle rubber bounce edge tint along upper contact lip
  ctx.beginPath();
  ctx.moveTo(0, -(baseR + 0.8));
  ctx.lineTo(len, -(tipR + 0.6));
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.strokeStyle = flipper.pressed ? theme.secondary : hexToRgba(theme.accent, 0.62);
  ctx.stroke();

  // Layer 3: Ivory-white / silver-gray gradient sculpted 3D bat body
  const bodyGrad = ctx.createLinearGradient(0, -baseR, 0, baseR);
  if (flipper.pressed) {
    bodyGrad.addColorStop(0, '#fffbe6');
    bodyGrad.addColorStop(0.42, '#ffe194');
    bodyGrad.addColorStop(0.85, '#d9a441');
    bodyGrad.addColorStop(1, '#8c5e18');
  } else {
    bodyGrad.addColorStop(0, '#ffffff');
    bodyGrad.addColorStop(0.38, '#f0eee8');
    bodyGrad.addColorStop(0.82, '#bcc4d4');
    bodyGrad.addColorStop(1, '#798399');
  }
  traceTaperedFlipperPath(ctx, len, baseR - 0.5, tipR - 0.3);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Soft center raised spine ridge highlight along bat centerline
  ctx.beginPath();
  ctx.moveTo(baseR * 0.55, 0);
  ctx.lineTo(len - tipR * 0.4, 0);
  ctx.lineWidth = Math.max(2.0, tipR * 0.75);
  ctx.lineCap = 'round';
  ctx.strokeStyle = flipper.pressed ? 'rgba(255, 252, 230, 0.65)' : 'rgba(255, 255, 255, 0.55)';
  ctx.stroke();

  // Accent tip cap band
  ctx.beginPath();
  ctx.moveTo(len * 0.74, 0);
  ctx.lineTo(len - 0.5, 0);
  ctx.lineWidth = tipR * 1.15;
  ctx.lineCap = 'round';
  ctx.strokeStyle = flipper.pressed ? '#ff7b6b' : theme.accent;
  ctx.stroke();

  // Layer 4: Thin crisp top-left specular bevel edge
  ctx.beginPath();
  ctx.moveTo(2, -(baseR - 1.5));
  ctx.lineTo(len - 2, -(tipR - 1.2));
  ctx.lineWidth = 1.05;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.stroke();

  // Layer 5: Circular brushed metallic pivot cap with cross-recess screw engraving
  ctx.beginPath();
  ctx.arc(0, 0, baseR * 0.66, 0, Math.PI * 2);
  ctx.fillStyle = '#181122';
  ctx.fill();

  drawMetalRivet(
    ctx,
    0,
    0,
    Math.max(3.6, baseR * 0.54),
    theme.metalLight,
    theme.metalDark,
    theme.metalHighlight,
    false,
  );
  // Crisp Phillips cross engraving on pivot cap
  ctx.strokeStyle = 'rgba(20, 14, 24, 0.65)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(-2.2, 0);
  ctx.lineTo(2.2, 0);
  ctx.moveTo(0, -2.2);
  ctx.lineTo(0, 2.2);
  ctx.stroke();

  ctx.restore();
}

export function renderPlunger(
  ctx: CanvasRenderingContext2D,
  launchLane: LaunchLaneConfig,
  plunger: PlungerState,
  inLaunchLane: boolean,
  tableNumber: TableNumber = 1,
): void {
  const theme = getTableArtTheme(tableNumber);
  const compression = plunger.charge * 18;
  const headY = launchLane.restY + 12 + compression;
  const baseY = launchLane.floorY;
  const cx = launchLane.centerX;
  const span = Math.max(5, baseY - headY);

  ctx.save();

  // 1. Central knurled metallic plunger shaft rod (runs behind coils)
  const shaftGrad = ctx.createLinearGradient(cx - 3.5, 0, cx + 3.5, 0);
  shaftGrad.addColorStop(0, theme.metalDark);
  shaftGrad.addColorStop(0.38, theme.metalHighlight);
  shaftGrad.addColorStop(0.7, theme.metalLight);
  shaftGrad.addColorStop(1, '#1a1420');
  ctx.fillStyle = shaftGrad;
  ctx.fillRect(cx - 3, headY + 2, 6, Math.max(2, span));

  // Fine knurling ticks along shaft
  ctx.strokeStyle = 'rgba(15, 10, 22, 0.35)';
  ctx.lineWidth = 0.8;
  for (let ky = headY + 4; ky < baseY - 2; ky += 3.5) {
    ctx.beginPath();
    ctx.moveTo(cx - 2.6, ky);
    ctx.lineTo(cx + 2.6, ky + 1.2);
    ctx.stroke();
  }

  // 2. Realistic compressible metallic helical spring coils (solid diagonal loops, zero dashes)
  const coils = 6;
  const coilHalfW = 7.2;
  const stepY = span / coils;

  // Back coil segments (darker shadow loops)
  ctx.lineCap = 'round';
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = '#1b1424';
  for (let i = 0; i < coils; i += 1) {
    const y0 = headY + 2 + i * stepY;
    const y1 = y0 + stepY * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx + coilHalfW, y0);
    ctx.lineTo(cx - coilHalfW, y1);
    ctx.stroke();
  }

  // Front coil segments (gleaming metallic helical wire + specular edge)
  for (let i = 0; i < coils; i += 1) {
    const y0 = headY + 2 + i * stepY;
    const y1 = y0 + stepY;
    const coilGrad = ctx.createLinearGradient(cx - coilHalfW, y0, cx + coilHalfW, y1);
    if (inLaunchLane) {
      coilGrad.addColorStop(0, theme.metalHighlight);
      coilGrad.addColorStop(0.45, plunger.charge > 0.65 ? '#ff9d76' : theme.metalLight);
      coilGrad.addColorStop(1, theme.metalDark);
    } else {
      coilGrad.addColorStop(0, '#9aa8ba');
      coilGrad.addColorStop(0.5, '#687487');
      coilGrad.addColorStop(1, '#313847');
    }

    ctx.lineWidth = 2.5;
    ctx.strokeStyle = coilGrad;
    ctx.beginPath();
    ctx.moveTo(cx - coilHalfW, y0 + stepY * 0.22);
    ctx.lineTo(cx + coilHalfW, y0 + stepY * 0.78);
    ctx.stroke();

    // Specular glint on top-left of each front coil
    ctx.lineWidth = 0.85;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    ctx.moveTo(cx - coilHalfW + 1, y0 + stepY * 0.16);
    ctx.lineTo(cx - 0.5, y0 + stepY * 0.44);
    ctx.stroke();
  }

  // 3. Domed metallic striker head cap with contact shadow & rubber strike pad
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.roundRect(cx - 9.5 + 1.8, headY - 4.5 + 2.5, 19, 8.5, 3.5);
  ctx.fill();

  const headGrad = ctx.createLinearGradient(cx - 10, headY - 5, cx + 10, headY + 4);
  headGrad.addColorStop(0, theme.metalHighlight);
  headGrad.addColorStop(0.45, plunger.charge > 0.65 ? '#ff7b6b' : theme.metalLight);
  headGrad.addColorStop(1, theme.metalDark);
  ctx.fillStyle = headGrad;
  ctx.strokeStyle = '#1a1122';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(cx - 10, headY - 5, 20, 8, 3.5);
  ctx.fill();
  ctx.stroke();

  // Black rubber cushion tip on top of striker head
  ctx.fillStyle = plunger.charge > 0.65 ? '#ff5454' : '#2a2233';
  ctx.beginPath();
  ctx.roundRect(cx - 7.5, headY - 7, 15, 3.2, 1.6);
  ctx.fill();

  // Crisp specular bar across striker face
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.fillRect(cx - 7, headY - 3.6, 8, 1.3);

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
  tableNumber: TableNumber = 1,
  enchantKind: 'venom-fire' | 'frost-prism' | 'starfall' | 'molten-hammer' | null = null,
  tempered = false,
  ambientLightColor: string | null = null,
  ambientLightStrength = 0,
  hasRampSurge = false,
): void {
  if (ball.respawnTimer > 0) return;

  const theme = getTableArtTheme(tableNumber);
  const isGhost = ball.isGhost;
  const isElevated = ball.elevation === 'elevated';
  const z = isElevated ? Math.max(0, Math.min(1, ball.rampZ)) : 0;
  const zScale = isElevated ? 1 + 0.18 * z : 1;
  const isPrismatic = rankLevel >= 5;
  const isUpgradedTrail = rankLevel >= 2;
  const enchantColor =
    enchantKind === 'venom-fire'
      ? '#4ee28a'
      : enchantKind === 'frost-prism'
        ? '#6ec8ff'
        : enchantKind === 'starfall'
          ? '#d6a4ff'
          : enchantKind === 'molten-hammer'
            ? '#ff8c2e'
            : tempered
              ? '#ffd166'
              : null;
  const ballCoreColor = isGhost
    ? theme.accent
    : (enchantColor ?? (isExtraBall ? '#6ec8ff' : leaderColor));

  ctx.save();
  if (isGhost) {
    ctx.globalAlpha = 0.72 + 0.08 * Math.sin(elapsedSeconds * 10);
  }

  // 1. Smooth tapered glowing light-ribbon trail (monotonically increasing width & alpha)
  if (trail.length >= 2) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < trail.length; i += 1) {
      const pA = trail[i]!;
      const pB = i + 1 < trail.length ? trail[i + 1]! : { x: ball.x, y: ball.y };
      const frac = (i + 1) / (trail.length + 1);
      const segLen = Math.hypot(pB.x - pA.x, pB.y - pA.y);
      if (segLen > 85) continue; // Guard against warp/respawn teleport jumps

      const trailColor =
        enchantColor !== null
          ? i % 2 === 1
            ? theme.accentBright
            : enchantColor
          : isElevated || hasRampSurge
            ? i % 2 === 1
              ? theme.accentBright
              : theme.accent
            : isPrismatic
              ? PRISMATIC_TRAIL_COLORS[
                  (i + Math.floor(elapsedSeconds * 12)) % PRISMATIC_TRAIL_COLORS.length
                ]!
              : isUpgradedTrail && i % 2 === 1
                ? '#ffe49e'
                : ballCoreColor;

      const widthBoost =
        enchantColor !== null
          ? 1.38
          : isElevated
            ? 1.24 * zScale
            : isPrismatic
              ? 1.35
              : isUpgradedTrail
                ? 1.18
                : 0.96;
      const alphaBoost =
        enchantColor !== null
          ? 0.56
          : isElevated
            ? 0.46
            : isPrismatic
              ? 0.5
              : isUpgradedTrail
                ? 0.38
                : 0.26;
      const width = ball.radius * (0.28 + frac * widthBoost);
      const alpha = frac * frac * alphaBoost;

      ctx.strokeStyle = hexToRgba(trailColor, alpha);
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.stroke();

      // Inner bright core ribbon on upper trail segment
      if (frac > 0.45) {
        ctx.strokeStyle = `rgba(255, 253, 245, ${(alpha * 0.55).toFixed(3)})`;
        ctx.lineWidth = width * 0.38;
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Soft outer aura
  drawGlow(
    ctx,
    glowCache,
    ball.x,
    ball.y,
    enchantColor ?? (hasRampSurge ? theme.accentBright : isPrismatic ? '#ffbe55' : ballCoreColor),
    ball.radius * zScale * (enchantColor ? 2.85 : isPrismatic || hasRampSurge ? 2.55 : 2.1),
    enchantColor ? 0.62 : isPrismatic ? 0.55 : hasRampSurge ? 0.48 : 0.36,
  );
  if (enchantColor || isPrismatic || isExtraBall || isGhost || hasRampSurge) {
    drawRingGlow(
      ctx,
      glowCache,
      ball.x,
      ball.y,
      enchantColor ??
        (hasRampSurge
          ? theme.accentBright
          : isGhost
            ? theme.accent
            : isPrismatic
              ? '#ffbe55'
              : '#6ec8ff'),
      ball.radius * zScale + (enchantColor ? 5 : 4),
      enchantColor
        ? 0.6 + Math.sin(elapsedSeconds * 12) * 0.16
        : hasRampSurge
          ? 0.46 + Math.sin(elapsedSeconds * 11) * 0.14
          : isPrismatic
            ? 0.5 + Math.sin(elapsedSeconds * 10) * 0.14
            : 0.42,
      enchantColor ? 2.2 : 1.8,
    );
  }
  if ((rankLevel >= 3 || enchantColor !== null) && trail.length >= 2) {
    const sparkPt = trail[trail.length - 2]!;
    drawSparkle(
      ctx,
      glowCache,
      sparkPt.x,
      sparkPt.y,
      enchantColor ?? (isPrismatic ? '#ffbe55' : ballCoreColor),
      enchantColor || isPrismatic ? 8.5 : 6,
      enchantColor || isPrismatic ? 0.82 : 0.55,
    );
  }

  // 2. Contact elliptical shadow (dynamically projected & softened when elevated on wireform ramp)
  ctx.save();
  ctx.beginPath();
  if (isElevated) {
    const shadowOffX = 4 + z * 10;
    const shadowOffY = 6 + z * 14;
    const shadowAlpha = (isGhost ? 0.18 : 0.34) * (1 - 0.52 * z);
    ctx.ellipse(
      ball.x + shadowOffX,
      ball.y + shadowOffY,
      ball.radius * (1.02 + 0.26 * z),
      ball.radius * (0.86 + 0.22 * z),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha.toFixed(3)})`;
  } else {
    ctx.ellipse(
      ball.x + 3,
      ball.y + 4.5,
      ball.radius * 0.98,
      ball.radius * 0.84,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = isGhost ? 'rgba(0, 0, 0, 0.22)' : 'rgba(0, 0, 0, 0.44)';
  }
  ctx.fill();
  ctx.restore();

  const stretch = computeBallVelocityStretch(ball.vx, ball.vy);
  const r = ball.radius;

  ctx.save();
  ctx.translate(ball.x, ball.y);
  if (isElevated) {
    ctx.scale(zScale, zScale);
  }

  if (hasRampSurge && !isElevated) {
    // Restrained flowing Ramp Surge outer ring (twin sweeping arcs, zero setLineDash)
    const surgeSpin = elapsedSeconds * 5.2;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = hexToRgba(theme.accentBright, 0.72);
    for (let i = 0; i < 2; i += 1) {
      const a0 = surgeSpin + i * Math.PI;
      ctx.beginPath();
      ctx.arc(0, 0, r + 3.8, a0, a0 + 1.45);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (ball.bubbleShieldTimer > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, r + 4.5, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(110, 200, 255, 0.85)';
    ctx.stroke();
  } else if (enchantColor) {
    // Rotating segmented elemental aura arcs + 3 orbiting elemental glints (zero setLineDash)
    const spin = elapsedSeconds * 4.6;
    const orbitR = r + 4.0;
    ctx.save();
    ctx.strokeStyle = hexToRgba(enchantColor, 0.82);
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i += 1) {
      const a0 = spin + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(0, 0, orbitR, a0, a0 + 1.15);
      ctx.stroke();

      const gx = Math.cos(a0 + 1.28) * orbitR;
      const gy = Math.sin(a0 + 1.28) * orbitR;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(a0 + 1.28);
      if (enchantKind === 'frost-prism') {
        // Faceted ice diamond glint
        ctx.fillStyle = '#e8fbff';
        ctx.beginPath();
        ctx.moveTo(0, -2.5);
        ctx.lineTo(1.8, 0);
        ctx.lineTo(0, 2.5);
        ctx.lineTo(-1.8, 0);
        ctx.closePath();
        ctx.fill();
      } else if (enchantKind === 'starfall') {
        // 4-point gilded star spark
        ctx.fillStyle = '#fff2be';
        ctx.beginPath();
        ctx.moveTo(0, -2.8);
        ctx.lineTo(0.85, -0.85);
        ctx.lineTo(2.8, 0);
        ctx.lineTo(0.85, 0.85);
        ctx.lineTo(0, 2.8);
        ctx.lineTo(-0.85, 0.85);
        ctx.lineTo(-2.8, 0);
        ctx.lineTo(-0.85, -0.85);
        ctx.closePath();
        ctx.fill();
      } else if (enchantKind === 'molten-hammer') {
        // Molten-gold forged ember spark
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.moveTo(0, -2.6);
        ctx.lineTo(1.7, 0);
        ctx.lineTo(0, 2.6);
        ctx.lineTo(-1.7, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        // Venom-fire glowing ember wisp
        ctx.fillStyle = '#d8ff9e';
        ctx.beginPath();
        ctx.arc(0, 0, 1.85, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  } else if (isPrismatic) {
    ctx.beginPath();
    ctx.arc(0, 0, r + 3, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 212, 71, 0.78)';
    ctx.stroke();
  }

  if (stretch.sx > 1.005) {
    ctx.rotate(stretch.angle);
    ctx.scale(stretch.sx, stretch.sy);
    ctx.rotate(-stretch.angle);
  }

  // 3. Chrome steel sphere with off-center radial gradient (-0.32r, -0.35r)
  const steelGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.35, r * 0.06, 0, 0, r);
  steelGrad.addColorStop(0, '#ffffff');
  steelGrad.addColorStop(0.24, isGhost ? theme.accentBright : isExtraBall ? '#e8f9ff' : '#eef3fa');
  steelGrad.addColorStop(0.56, isGhost ? theme.accent : isExtraBall ? '#7ab8dc' : '#96a5ba');
  steelGrad.addColorStop(0.84, isGhost ? theme.accentDeep : '#36445c');
  steelGrad.addColorStop(1, '#1a2334');

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = steelGrad;
  ctx.fill();

  // Subtle leader/enchant iridescent reflection band across chrome equator
  const tintGrad = ctx.createRadialGradient(-r * 0.12, -r * 0.12, r * 0.2, 0, 0, r);
  tintGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  tintGrad.addColorStop(
    0.58,
    hexToRgba(ballCoreColor, enchantColor ? 0.44 : isExtraBall ? 0.34 : 0.24),
  );
  tintGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = tintGrad;
  ctx.fill();

  // 4. High-contrast warm dark gunmetal + crisp thin bright metallic bevel ring so silver-blue chrome balls
  // stay unmistakable against Table 2 icy cyan/white crystal bumpers (zero shadowBlur)
  const dynamicBounceColor =
    ambientLightColor && ambientLightStrength > 0.08
      ? ambientLightColor
      : (enchantColor ?? (isGhost ? theme.ambientRim : '#ffd670'));
  const dynamicBounceIntensity = Math.min(
    1,
    (enchantColor ? 0.55 : 0.22) + ambientLightStrength * 0.72,
  );

  // Dynamic lower-right curved environmental light reflection cast across chrome steel belly
  if (dynamicBounceIntensity > 0.14) {
    const envGrad = ctx.createRadialGradient(
      r * 0.42,
      r * 0.44,
      r * 0.08,
      r * 0.22,
      r * 0.24,
      r * 0.92,
    );
    envGrad.addColorStop(0, hexToRgba(dynamicBounceColor, 0.52 * dynamicBounceIntensity));
    envGrad.addColorStop(0.55, hexToRgba(dynamicBounceColor, 0.2 * dynamicBounceIntensity));
    envGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.beginPath();
    ctx.arc(0, 0, r - 0.5, 0, Math.PI * 2);
    ctx.fillStyle = envGrad;
    ctx.fill();
  }

  if (!isGhost) {
    // Crisp thin inner warm-bright specular rim ring
    ctx.beginPath();
    ctx.arc(0, 0, r - 0.85, 0, Math.PI * 2);
    ctx.lineWidth = 1.45;
    ctx.strokeStyle = enchantColor
      ? hexToRgba(enchantColor, 0.9)
      : tableNumber === 2
        ? 'rgba(255, 214, 114, 0.92)'
        : 'rgba(255, 210, 108, 0.86)';
    ctx.stroke();
  }

  // Bottom-right dynamic environmental bounce rim accent (shifts color/intensity near lit lamps/braziers/bumpers)
  ctx.beginPath();
  ctx.arc(0, 0, r - 1.15, 0.06 * Math.PI, 0.58 * Math.PI);
  ctx.lineWidth = 1.7 + dynamicBounceIntensity * 0.65;
  ctx.lineCap = 'round';
  ctx.strokeStyle = hexToRgba(dynamicBounceColor, 0.72 + dynamicBounceIntensity * 0.26);
  ctx.stroke();

  // Crisp warm-dark machined outer metallic edge for unmistakable figure-ground separation
  ctx.beginPath();
  ctx.arc(0, 0, r + 0.3, 0, Math.PI * 2);
  ctx.lineWidth = 1.65;
  ctx.strokeStyle = isGhost ? hexToRgba(theme.accentBright, 0.72) : 'rgba(18, 12, 16, 0.92)';
  ctx.stroke();

  // 5. Sharp miniature studio softbox specular highlight at top-left
  ctx.save();
  ctx.translate(-r * 0.34, -r * 0.34);
  ctx.rotate(-0.65);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(-r * 0.24, -r * 0.13, r * 0.46, r * 0.24, r * 0.08);
  ctx.fill();
  ctx.restore();

  ctx.restore();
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
      visual.radius * 2.25,
      visual.lit ? 0.52 : visual.pulse * 0.6,
    );
  }
  drawPlayfieldInsert(ctx, {
    x: visual.x,
    y: visual.y,
    radius: visual.radius,
    color: '#6ec8ff',
    lit: visual.lit,
    intensity: visual.lit ? 0.92 : visual.pulse * 0.6,
    shape: 'circle',
    label: '▲',
    labelColor: visual.lit ? '#182438' : 'rgba(210, 232, 255, 0.38)',
  });
}

export function renderDropTarget(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  guided = false,
  elapsedSeconds = 0,
  tableNumber: TableNumber = 1,
  smoothedGlow?: number,
): void {
  const pts = visual.points;
  if (!pts || pts.length < 2) return;
  const p0 = pts[0]!;
  const p1 = pts[1]!;
  const theme = getTableArtTheme(tableNumber);
  const isUpper = visual.bank === 'upper-left' || visual.bank === 'upper-right';
  const litColor = isUpper ? theme.accent : '#5bd1a4';
  const guidePulse = guided && !visual.lit ? 0.5 + 0.5 * Math.sin(elapsedSeconds * 11) : 0;
  const ledIntensity =
    smoothedGlow !== undefined ? smoothedGlow : visual.lit ? 0.95 : guidePulse * 0.85;

  if (visual.lit || visual.pulse > 0.05 || guidePulse > 0.1 || ledIntensity > 0.06) {
    drawGlow(
      ctx,
      glowCache,
      visual.x,
      visual.y,
      visual.lit || ledIntensity > 0.35 ? litColor : '#ffbe55',
      22,
      visual.lit
        ? 0.44 + visual.pulse * 0.4
        : Math.max(ledIntensity * 0.42, 0.22 + guidePulse * 0.42) + visual.pulse * 0.4,
    );
  }

  // Determine inward playfield normal pointing from the side wall toward center (x = 166)
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.max(1, Math.hypot(dx, dy));
  let nx = -dy / len;
  let ny = dx / len;
  const toCenterX = 166 - visual.x;
  const toCenterY = 640 - visual.y;
  if (nx * toCenterX + ny * toCenterY < 0) {
    nx = -nx;
    ny = -ny;
  }
  const angle = Math.atan2(dy, dx);
  const mx = (p0.x + p1.x) * 0.5;
  const my = (p0.y + p1.y) * 0.5;

  ctx.save();

  // 1. Contact shadow behind standup target block
  ctx.strokeStyle = SHADOW_COLOR;
  ctx.lineWidth = 7.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p0.x + SHADOW_OFFSET_X * 0.8, p0.y + SHADOW_OFFSET_Y * 0.8);
  ctx.lineTo(p1.x + SHADOW_OFFSET_X * 0.8, p1.y + SHADOW_OFFSET_Y * 0.8);
  ctx.stroke();

  // 2. Rear metallic mounting bracket seated behind target
  ctx.strokeStyle = theme.metalDark;
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  ctx.moveTo(p0.x - nx * 2.8, p0.y - ny * 2.8);
  ctx.lineTo(p1.x - nx * 2.8, p1.y - ny * 2.8);
  ctx.stroke();

  // 3. 3D Dual-Tone Standup Target Block (dark bevel frame + bright top face + front strike face)
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(angle);
  const halfLen = len * 0.5;
  const frontSign = -Math.sin(angle) * nx + Math.cos(angle) * ny >= 0 ? 1 : -1;

  // Outer housing casing
  ctx.fillStyle = '#181122';
  ctx.beginPath();
  ctx.roundRect(-halfLen - 1, -4.0, len + 2, 8.0, 2.2);
  ctx.fill();

  // Top bevel face (brighter lit face)
  const faceColor = visual.lit ? litColor : guidePulse > 0.5 ? '#fff2c2' : '#ffbe55';
  const topColor = visual.lit ? theme.accentBright : '#fff4d1';
  ctx.fillStyle = topColor;
  ctx.fillRect(-halfLen + 0.5, frontSign > 0 ? -2.8 : 0.2, len - 1, 2.6);

  // Front strike face (saturated primary color)
  ctx.fillStyle = faceColor;
  ctx.fillRect(-halfLen + 0.5, frontSign > 0 ? -0.2 : -2.8, len - 1, 3.0);

  // Crisp metallic center clip rivet on top of target
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.fillRect(-2, -1.0, 4, 2.0);
  ctx.restore();

  // 4. Flush embedded LED indicator jewel on the playfield directly in front of the target
  const ledX = mx + nx * 10.5;
  const ledY = my + ny * 10.5;
  drawPlayfieldInsert(ctx, {
    x: ledX,
    y: ledY,
    radius: 3.4,
    color: visual.lit || ledIntensity > 0.35 ? litColor : '#ffbe55',
    lit: visual.lit || guidePulse > 0.45,
    intensity: ledIntensity,
    shape: 'diamond',
  });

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
  tableNumber: TableNumber = 1,
): void {
  const theme = getTableArtTheme(tableNumber);
  const pulse = dimmed
    ? 0.14
    : 0.42 + Math.sin(elapsedSeconds * 5) * 0.12 + (holdingBall ? 0.35 : 0);
  drawGlow(ctx, glowCache, x, y, '#ff9f43', radius * (dimmed ? 1.5 : 2.15), pulse);

  // Deep recessed campfire pit with beveled metallic rim & warm ember spiral
  drawRecessedWell(ctx, {
    x,
    y,
    radius,
    rimLight: holdingBall ? '#fff3d4' : theme.metalLight,
    rimDark: theme.metalDark,
    glowColor: '#ff9f43',
    glowAlpha: dimmed ? 0.22 : holdingBall ? 0.95 : 0.68,
    swirlAngle: elapsedSeconds * (holdingBall ? 2.4 : 0.85),
    swirlArms: 3,
  });

  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = dimmed ? 0.45 : 1;
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🔥', 0, 1);
  ctx.restore();

  drawGimmickTag(
    ctx,
    x,
    y + radius + 8.5,
    dimmed ? '上射' : '回血',
    dimmed ? 'muted' : 'loot',
    '#ff9f43',
  );
}

export function renderMyceliumRing(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber = 1,
): void {
  const charge = visual.charge ?? 0;
  const maxCharge = Math.max(1, visual.maxCharge ?? 3);
  const r = visual.radius;
  const theme = visual.theme ?? 'mycelium';
  const artTheme = getTableArtTheme(tableNumber);
  const primaryColor =
    theme === 'vortex'
      ? '#c490ff'
      : theme === 'crystal'
        ? '#6ec8ff'
        : theme === 'bellows'
          ? '#ff8c2e'
          : '#5bd1a4';
  const icon =
    theme === 'vortex' ? '🌀' : theme === 'crystal' ? '💎' : theme === 'bellows' ? '🔥' : '🍄';

  if (charge > 0 || visual.pulse > 0.05 || theme === 'vortex') {
    drawGlow(
      ctx,
      glowCache,
      visual.x,
      visual.y,
      primaryColor,
      r * 2.15,
      0.18 + (charge / maxCharge) * 0.34 + visual.pulse * 0.35,
    );
  }

  // Base: recessed cosmic vortex well for Table 3, or recessed circular acrylic playfield insert for Tables 1 & 2
  if (theme === 'vortex') {
    drawRecessedWell(ctx, {
      x: visual.x,
      y: visual.y,
      radius: r - 2.5,
      rimLight: artTheme.metalLight,
      rimDark: artTheme.metalDark,
      glowColor: charge > 0 ? '#ffbe55' : primaryColor,
      glowAlpha: 0.45 + (charge / maxCharge) * 0.45 + visual.pulse * 0.3,
      swirlAngle: elapsedSeconds * 1.9,
      swirlArms: 4,
    });
  } else {
    drawPlayfieldInsert(ctx, {
      x: visual.x,
      y: visual.y,
      radius: r - 2.5,
      color: primaryColor,
      lit: charge > 0 || visual.pulse > 0.15,
      intensity: Math.min(1, 0.18 + (charge / maxCharge) * 0.65 + visual.pulse * 0.35),
      shape: 'circle',
    });
  }

  ctx.save();
  ctx.translate(visual.x, visual.y);

  // Rotating solid inner rune-arc blades + orbital beads (zero setLineDash!)
  ctx.save();
  ctx.rotate(elapsedSeconds * (theme === 'vortex' ? 1.6 : 0.55));
  const arcCount = theme === 'vortex' ? 4 : 3;
  const innerR = r - 7.5;
  ctx.lineCap = 'round';
  ctx.lineWidth = theme === 'vortex' ? 1.8 : 1.4;
  ctx.strokeStyle = charge > 0 ? 'rgba(255, 224, 130, 0.78)' : hexToRgba(primaryColor, 0.52);
  for (let i = 0; i < arcCount; i += 1) {
    const a0 = (Math.PI * 2 * i) / arcCount;
    ctx.beginPath();
    ctx.arc(0, 0, innerR, a0 + 0.18, a0 + (Math.PI * 2) / arcCount - 0.55);
    ctx.stroke();

    // Orbiting energy node bead
    const bx = Math.cos(a0) * innerR;
    const by = Math.sin(a0) * innerR;
    ctx.beginPath();
    ctx.arc(bx, by, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = charge > 0 ? '#fff5cc' : hexToRgba(primaryColor, 0.78);
    ctx.fill();
  }
  ctx.restore();

  // Recessed outer segmented charge channel + solid backlit charge arcs
  const segSpan = (Math.PI * 2) / maxCharge;
  const gap = 0.24;
  for (let i = 0; i < maxCharge; i += 1) {
    const startA = -Math.PI / 2 + i * segSpan + gap * 0.5;
    const endA = -Math.PI / 2 + (i + 1) * segSpan - gap * 0.5;
    const isLit = i < charge;

    // Recessed dark track under each arc segment
    ctx.beginPath();
    ctx.arc(0, 0, r + 0.6, startA, endA);
    ctx.lineCap = 'round';
    ctx.lineWidth = 5.4;
    ctx.strokeStyle = 'rgba(10, 8, 18, 0.78)';
    ctx.stroke();

    // Segment insert lens (lit radiant or frosted unlit)
    ctx.beginPath();
    ctx.arc(0, 0, r + 0.6, startA, endA);
    ctx.lineWidth = isLit ? 3.4 : 2.2;
    ctx.strokeStyle = isLit
      ? charge >= maxCharge - 1
        ? '#ffbe55'
        : primaryColor
      : hexToRgba(artTheme.metalLight, 0.34);
    ctx.stroke();
  }

  // Center emblem + charge counter
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillStyle = charge > 0 ? '#fff8ec' : 'rgba(255, 248, 236, 0.75)';
  ctx.fillText(icon, 0, -4);
  ctx.font = 'bold 8px sans-serif';
  ctx.fillStyle = charge > 0 ? '#fff5d4' : 'rgba(255, 248, 236, 0.78)';
  ctx.fillText(
    theme === 'vortex' ? `传送 ${charge}/${maxCharge}` : `充能 ${charge}/${maxCharge}`,
    0,
    9,
  );

  ctx.restore();
}

export function renderPrismReflector(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
): void {
  const pts = visual.points;
  if (!pts || pts.length < 3) return;
  const p0 = pts[0]!;
  const p1 = pts[1]!;
  const p2 = pts[2]!;
  const midY = (p0.y + p2.y) * 0.5;

  drawGlow(ctx, glowCache, visual.x, visual.y, '#7fe2ff', 30, 0.24 + visual.pulse * 0.62);

  ctx.save();

  // Contact shadow
  ctx.save();
  ctx.translate(SHADOW_OFFSET_X, SHADOW_OFFSET_Y);
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.closePath();
  ctx.fillStyle = SHADOW_COLOR;
  ctx.fill();
  ctx.restore();

  // Top lit crystal facet
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineTo(p0.x, midY);
  ctx.closePath();
  ctx.fillStyle = visual.pulse > 0.2 ? '#f0fdff' : '#89dcff';
  ctx.fill();

  // Lower shaded crystal facet
  ctx.beginPath();
  ctx.moveTo(p0.x, midY);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.closePath();
  ctx.fillStyle = visual.pulse > 0.2 ? '#9ee9ff' : '#2a78bd';
  ctx.fill();

  // Beveled titanium frame stroke
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.closePath();
  ctx.lineWidth = 2.1;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#e5f8ff';
  ctx.stroke();

  // Luminous pink-white prism dispersion ridge
  ctx.beginPath();
  ctx.moveTo(p0.x, midY);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(255, 200, 238, 0.88)';
  ctx.stroke();

  // Metallic mounting rivets at base corners
  drawMetalRivet(ctx, p0.x, p0.y, 2.0, '#cfdceb', '#5a708a');
  drawMetalRivet(ctx, p2.x, p2.y, 2.0, '#cfdceb', '#5a708a');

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
    isGolden ? '#ffbe55' : '#c490ff',
    r * 2.35,
    (isGolden ? 0.5 : 0.36) + visual.pulse * 0.45,
  );

  ctx.save();
  ctx.translate(visual.x, visual.y);

  // Contact shadow
  ctx.beginPath();
  ctx.ellipse(SHADOW_OFFSET_X, SHADOW_OFFSET_Y, r * 1.05, r * 0.92, 0, 0, Math.PI * 2);
  ctx.fillStyle = SHADOW_COLOR;
  ctx.fill();

  const wheelJelly = computeBumperJellyScale(visual.pulse, 0.22);
  ctx.scale(wheelJelly.sx, wheelJelly.sy);

  // Rotating 6 sculpted brass/starlight turbine blades
  ctx.save();
  ctx.rotate(angle);
  for (let i = 0; i < 6; i += 1) {
    ctx.save();
    ctx.rotate((Math.PI * 2 * i) / 6);
    const bladeGrad = ctx.createLinearGradient(4, -2.5, r + 2, 2.5);
    bladeGrad.addColorStop(0, isGolden ? '#fff4c4' : '#f0e2ff');
    bladeGrad.addColorStop(0.55, isGolden ? '#e2c06b' : '#b58cff');
    bladeGrad.addColorStop(1, isGolden ? '#7d5d22' : '#4a2a82');

    ctx.beginPath();
    ctx.moveTo(4, -2.2);
    ctx.lineTo(r + 2, -0.9);
    ctx.lineTo(r + 2, 1.4);
    ctx.lineTo(4, 2.2);
    ctx.closePath();
    ctx.fillStyle = bladeGrad;
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = 'rgba(18, 10, 30, 0.72)';
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Metallic clamping collar
  const hubR = r - 3.6;
  const collarGrad = ctx.createLinearGradient(-hubR, -hubR, hubR, hubR);
  collarGrad.addColorStop(0, '#fff2c4');
  collarGrad.addColorStop(0.5, '#e2c06b');
  collarGrad.addColorStop(1, '#7d5d22');
  ctx.beginPath();
  ctx.arc(0, 0, hubR + 1.2, 0, Math.PI * 2);
  ctx.fillStyle = collarGrad;
  ctx.fill();

  // 3D domed star jewel center hub
  const hubGrad = ctx.createRadialGradient(-hubR * 0.3, -hubR * 0.3, 1, 0, 0, hubR);
  hubGrad.addColorStop(0, '#fff7dc');
  hubGrad.addColorStop(0.4, isGolden ? '#ffbe55' : visual.pulse > 0.25 ? '#ffe599' : '#9b74f7');
  hubGrad.addColorStop(1, isGolden ? '#8c5308' : '#351c6e');
  ctx.beginPath();
  ctx.arc(0, 0, hubR - 0.8, 0, Math.PI * 2);
  ctx.fillStyle = hubGrad;
  ctx.fill();

  ctx.fillStyle = '#fff8ec';
  ctx.font = 'bold 11px sans-serif';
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
  const color = visual.lit ? '#ffbe55' : '#c490ff';

  drawGlow(
    ctx,
    glowCache,
    visual.x,
    visual.y,
    color,
    r * 2.1,
    (visual.lit ? 0.5 : 0.22) + visual.pulse * 0.4,
  );

  const gateJelly = computeBumperJellyScale(visual.pulse, 0.22);

  // Recessed backlit circular rune playfield insert (zero setLineDash!)
  drawPlayfieldInsert(ctx, {
    x: visual.x,
    y: visual.y,
    radius: r - 1.5,
    color,
    lit: visual.lit,
    intensity: visual.lit ? 0.92 : 0.22 + visual.pulse * 0.5,
    shape: 'circle',
    scaleX: gateJelly.sx,
    scaleY: gateJelly.sy,
  });

  ctx.save();
  ctx.translate(visual.x, visual.y);
  ctx.scale(gateJelly.sx, gateJelly.sy);

  // 4 solid rotating brass/starlight rune arc blades around the bezel
  ctx.save();
  ctx.rotate(elapsedSeconds * (visual.lit ? 1.5 : 0.65));
  ctx.lineWidth = visual.lit ? 2.4 : 1.7;
  ctx.lineCap = 'round';
  ctx.strokeStyle = visual.lit ? '#ffe89e' : 'rgba(226, 192, 107, 0.72)';
  for (let i = 0; i < 4; i += 1) {
    const a0 = (Math.PI * i) / 2;
    ctx.beginPath();
    ctx.arc(0, 0, r + 0.8, a0 + 0.2, a0 + Math.PI / 2 - 0.35);
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = visual.lit ? '#241432' : '#efe0ff';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(visual.label ?? '◈', 0, 0.5);
  ctx.restore();
}

/**
 * Renders a themed curved Quadratic-Bezier magic projectile (spore orb / crystal shard /
 * star-meteor / curse-counter orb) with tapered glowing tail and arrival impact burst.
 * Zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderArcProjectile(
  ctx: CanvasRenderingContext2D,
  proj: ActiveArcProjectile,
  glowCache: OffscreenGlowCache,
): void {
  const t = Math.max(0, Math.min(1, proj.elapsed / proj.duration));
  const invT = 1 - t;
  const px = invT * invT * proj.startX + 2 * invT * t * proj.ctrlX + t * t * proj.endX;
  const py = invT * invT * proj.startY + 2 * invT * t * proj.ctrlY + t * t * proj.endY;

  // Tangent vector for directional crystal shard orientation
  const tx = 2 * invT * (proj.ctrlX - proj.startX) + 2 * t * (proj.endX - proj.ctrlX);
  const ty = 2 * invT * (proj.ctrlY - proj.startY) + 2 * t * (proj.endY - proj.ctrlY);
  const angle = Math.atan2(ty, tx);

  let mainColor = '#5bd1a4';
  let coreColor = '#e9fff4';
  let accentColor = '#ffbe55';
  if (proj.style === 'crystal-shard') {
    mainColor = '#6ec8ff';
    coreColor = '#f0fcff';
    accentColor = '#ff99c8';
  } else if (proj.style === 'star-meteor') {
    mainColor = '#c490ff';
    coreColor = '#fff7d6';
    accentColor = '#ffbe55';
  } else if (proj.style === 'curse-counter') {
    mainColor = '#ffd56b';
    coreColor = '#ffffff';
    accentColor = '#5bd1a4';
  } else if (proj.style === 'molten-slag') {
    mainColor = '#ff8c2e';
    coreColor = '#fff4d1';
    accentColor = '#ffd166';
  }

  const headAlpha = t < 0.88 ? 1 : Math.max(0, (1 - t) / 0.12);

  // Soft tapered Bezier trail (7 trailing samples, zero setLineDash)
  ctx.save();
  ctx.lineCap = 'round';
  const trailSteps = 7;
  const tailSpan = 0.34;
  let prevX = px;
  let prevY = py;
  for (let i = 1; i <= trailSteps; i += 1) {
    const frac = i / trailSteps;
    const st = Math.max(0, t - frac * tailSpan);
    const si = 1 - st;
    const sx = si * si * proj.startX + 2 * si * st * proj.ctrlX + st * st * proj.endX;
    const sy = si * si * proj.startY + 2 * si * st * proj.ctrlY + st * st * proj.endY;
    const segAlpha = (1 - frac) * 0.68 * headAlpha;
    if (segAlpha > 0.02) {
      ctx.beginPath();
      ctx.moveTo(prevX, prevY);
      ctx.lineTo(sx, sy);
      ctx.lineWidth = Math.max(1.2, (1 - frac) * 6.2);
      ctx.strokeStyle = hexToRgba(mainColor, segAlpha);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(prevX, prevY);
      ctx.lineTo(sx, sy);
      ctx.lineWidth = Math.max(0.7, (1 - frac) * 2.4);
      ctx.strokeStyle = hexToRgba(coreColor, segAlpha * 0.85);
      ctx.stroke();
    }
    prevX = sx;
    prevY = sy;
  }
  ctx.restore();

  // Solid glowing magic projectile head
  if (headAlpha > 0.04) {
    drawGlow(ctx, glowCache, px, py, mainColor, 18, headAlpha * 0.72);
    ctx.save();
    ctx.translate(px, py);
    ctx.globalAlpha = headAlpha;

    if (proj.style === 'crystal-shard') {
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(8.5, 0);
      ctx.lineTo(0, -4.2);
      ctx.lineTo(-6.5, 0);
      ctx.lineTo(0, 4.2);
      ctx.closePath();
      ctx.fillStyle = mainColor;
      ctx.fill();
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(4.2, 0);
      ctx.lineTo(-2.4, 0);
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else if (proj.style === 'star-meteor') {
      ctx.rotate(t * Math.PI * 3);
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const a = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? 7.2 : 3.2;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = accentColor;
      ctx.fill();
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    } else {
      // Glowing emerald spore orb / golden curse-counter orb
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
      ctx.fillStyle = mainColor;
      ctx.fill();
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 1.3;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(-1.4, -1.4, 2.0, 0, Math.PI * 2);
      ctx.fillStyle = coreColor;
      ctx.fill();
    }
    ctx.restore();
  }

  // Arrival impact ring & star sparkle burst in final 22% of flight
  if (t >= 0.78) {
    const bt = (t - 0.78) / 0.22;
    const ringR = 5 + bt * 19;
    const ringAlpha = (1 - bt) * 0.85;
    drawGlow(ctx, glowCache, proj.endX, proj.endY, accentColor, 24, ringAlpha * 0.65);
    drawSparkle(ctx, glowCache, proj.endX, proj.endY, coreColor, 10, ringAlpha);
    ctx.save();
    ctx.globalAlpha = ringAlpha;
    ctx.beginPath();
    ctx.arc(proj.endX, proj.endY, ringR, 0, Math.PI * 2);
    ctx.strokeStyle = mainColor;
    ctx.lineWidth = Math.max(1.2, 3.2 * (1 - bt));
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Renders an expanding concentric ground shockwave / crystal resonance ripple (zero shadowBlur, zero setLineDash).
 */
export function renderResonanceWave(
  ctx: CanvasRenderingContext2D,
  wave: ActiveResonanceWave,
  glowCache: OffscreenGlowCache,
): void {
  const t = Math.max(0, Math.min(1, wave.elapsed / wave.duration));
  const eased = 1 - (1 - t) * (1 - t);
  const alpha = (1 - t) * 0.86;
  if (alpha <= 0.02) return;

  const outerR = Math.max(6, wave.maxRadius * eased);
  const innerR = Math.max(4, wave.maxRadius * Math.max(0, eased - 0.22));

  drawGlow(ctx, glowCache, wave.x, wave.y, wave.color, Math.min(54, outerR * 0.65), alpha * 0.42);

  ctx.save();
  // Soft translucent fill pulse inside the ring
  ctx.beginPath();
  ctx.arc(wave.x, wave.y, outerR, 0, Math.PI * 2);
  ctx.fillStyle = hexToRgba(wave.color, alpha * 0.14);
  ctx.fill();

  // Primary expanding outer wave
  ctx.beginPath();
  ctx.arc(wave.x, wave.y, outerR, 0, Math.PI * 2);
  ctx.strokeStyle = hexToRgba(wave.color, alpha * 0.92);
  ctx.lineWidth = Math.max(1.4, 4.2 * (1 - t * 0.55));
  ctx.stroke();

  // Secondary concentric accent echo ring
  if (innerR > 6) {
    ctx.beginPath();
    ctx.arc(wave.x, wave.y, innerR, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba(wave.accentColor, alpha * 0.72);
    ctx.lineWidth = Math.max(1.0, 2.4 * (1 - t * 0.5));
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Renders a short-range jagged frost crackle arc between two nearby same-deck enemies (Table 2 Frost Enchant).
 * Zero shadowBlur, zero setLineDash.
 */
export function renderFrostArc(
  ctx: CanvasRenderingContext2D,
  arc: ActiveFrostArc,
  glowCache: OffscreenGlowCache,
): void {
  if (arc.points.length < 2) return;
  const t = Math.max(0, Math.min(1, arc.elapsed / arc.duration));
  const alpha = (1 - t) * 0.95;
  if (alpha <= 0.02) return;

  const first = arc.points[0]!;
  const last = arc.points[arc.points.length - 1]!;
  drawSparkle(ctx, glowCache, first.x, first.y, '#e5f9ff', 9, alpha * 0.8);
  drawSparkle(ctx, glowCache, last.x, last.y, '#e5f9ff', 10, alpha * 0.9);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Soft icy outer glow stroke
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < arc.points.length; i += 1) {
    const pt = arc.points[i]!;
    ctx.lineTo(pt.x, pt.y);
  }
  ctx.strokeStyle = hexToRgba('#6ec8ff', alpha * 0.58);
  ctx.lineWidth = 5.4 * (1 - t * 0.45);
  ctx.stroke();

  // Crisp bright white-ice frost crackle filament
  ctx.strokeStyle = hexToRgba('#eefcff', alpha);
  ctx.lineWidth = 2.0 * (1 - t * 0.35);
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders a soft pulsing ground summon warning halo at an upcoming wave enemy's spawn point
 * during the 1.8s wave transition buffer (pure fading concentric circles, zero shadowBlur, zero setLineDash).
 */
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
    ? '#ff7b6b'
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
  const convergingR = baseR * (1.75 - progress * 0.78);
  const alpha = Math.min(0.88, 0.3 + progress * 0.55);

  drawGlow(ctx, glowCache, spawn.x, spawn.y, color, baseR * 1.45, alpha * 0.32);

  ctx.save();
  // Soft ground fill
  ctx.beginPath();
  ctx.arc(spawn.x, spawn.y, baseR * 0.92, 0, Math.PI * 2);
  ctx.fillStyle = hexToRgba(color, alpha * 0.16);
  ctx.fill();

  // Inner steady halo
  ctx.beginPath();
  ctx.arc(spawn.x, spawn.y, baseR, 0, Math.PI * 2);
  ctx.strokeStyle = hexToRgba(color, alpha * (0.62 + pulse * 0.3));
  ctx.lineWidth = spawn.isBoss ? 2.8 : 2.0;
  ctx.stroke();

  // Converging summon telegraph ring
  ctx.beginPath();
  ctx.arc(spawn.x, spawn.y, convergingR, 0, Math.PI * 2);
  ctx.strokeStyle = hexToRgba('#fff8ec', alpha * 0.55);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

export function renderGuardPost(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber = 1,
): void {
  const r = visual.radius;
  const remaining = visual.remainingFraction ?? 0;
  const theme = getTableArtTheme(tableNumber);
  const themeColor = theme.accent;

  if (!visual.lit) {
    // Retracted flush metallic mechanical hatch / shutter manhole (ZERO dashed circle!)
    ctx.save();
    ctx.translate(visual.x, visual.y);

    // Outer recessed bevel ring flush in playfield
    const outerGrad = ctx.createLinearGradient(-r, -r, r, r);
    outerGrad.addColorStop(0, theme.metalLight);
    outerGrad.addColorStop(0.55, theme.metalDark);
    outerGrad.addColorStop(1, '#120d19');
    ctx.beginPath();
    ctx.arc(0, 0, r + 1.4, 0, Math.PI * 2);
    ctx.fillStyle = outerGrad;
    ctx.fill();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.stroke();

    // Recessed dark mechanical iris cavity
    const wellGrad = ctx.createRadialGradient(-r * 0.2, -r * 0.2, 0.5, 0, 0, r);
    wellGrad.addColorStop(0, '#2a2436');
    wellGrad.addColorStop(0.7, '#161220');
    wellGrad.addColorStop(1, '#0b0812');
    ctx.beginPath();
    ctx.arc(0, 0, r - 0.6, 0, Math.PI * 2);
    ctx.fillStyle = wellGrad;
    ctx.fill();

    // Three-petal closed metallic shutter seams
    ctx.strokeStyle = hexToRgba(theme.metalLight, 0.42);
    ctx.lineWidth = 1.0;
    for (let i = 0; i < 3; i += 1) {
      const a = -Math.PI / 2 + (Math.PI * 2 * i) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * (r - 1.0), Math.sin(a) * (r - 1.0));
      ctx.stroke();
    }

    // Inner recessed mechanical ring seam
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Dim central unlit indicator pinhole
    ctx.beginPath();
    ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(themeColor, 0.35);
    ctx.fill();

    ctx.restore();
    return;
  }

  const postJelly = computeBumperJellyScale(visual.pulse, 0.25);
  drawGlow(ctx, glowCache, visual.x, visual.y, themeColor, r * 2.8, 0.45 + visual.pulse * 0.4);

  // Ground contact shadow beneath raised pillar
  drawContactShadowEllipse(ctx, visual.x, visual.y, r * 1.06, r * 0.94, 0.42);

  ctx.save();
  ctx.translate(visual.x, visual.y);

  // Recessed outer time-progress bezel track + glowing remaining-time arc
  if (remaining > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, r + 4.4, 0, Math.PI * 2);
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = 'rgba(10, 8, 18, 0.68)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r + 4.4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * remaining);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.strokeStyle = remaining < 0.25 ? '#ff6464' : '#ffbe55';
    ctx.stroke();
  }

  ctx.scale(postJelly.sx, postJelly.sy);

  // Raised 3D metallic glowing guard pillar
  const collarGrad = ctx.createLinearGradient(-r, -r, r, r);
  collarGrad.addColorStop(0, theme.metalHighlight);
  collarGrad.addColorStop(0.5, theme.metalLight);
  collarGrad.addColorStop(1, theme.metalDark);
  ctx.beginPath();
  ctx.arc(0, 0, r + 0.6, 0, Math.PI * 2);
  ctx.fillStyle = collarGrad;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = '#160f20';
  ctx.stroke();

  const domeR = Math.max(2.4, r - 2.0);
  const domeGrad = ctx.createRadialGradient(-domeR * 0.35, -domeR * 0.35, 0.5, 0, 0, domeR);
  domeGrad.addColorStop(0, '#ffffff');
  domeGrad.addColorStop(0.35, visual.pulse > 0.25 ? '#ffe694' : theme.accentBright);
  domeGrad.addColorStop(0.8, visual.pulse > 0.25 ? '#ffbe55' : themeColor);
  domeGrad.addColorStop(1, theme.accentDeep);
  ctx.beginPath();
  ctx.arc(0, 0, domeR, 0, Math.PI * 2);
  ctx.fillStyle = domeGrad;
  ctx.fill();

  // Top-left specular highlight pinpoint
  ctx.beginPath();
  ctx.arc(-domeR * 0.35, -domeR * 0.35, 1.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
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
  tableNumber: TableNumber = 1,
): void {
  const r = 30;
  const theme = getTableArtTheme(tableNumber);
  const isMax = rankLevel >= 5;
  const ringColor = isMax ? '#ffbe55' : rankLevel >= 3 ? '#ffd447' : theme.accent;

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

  // Embedded backlit circular medallion playfield insert
  drawPlayfieldInsert(ctx, {
    x,
    y,
    radius: r,
    color: ringColor,
    lit: rankLevel >= 3,
    intensity: isMax ? 0.65 : rankLevel >= 3 ? 0.36 : 0.14,
    shape: 'circle',
  });

  ctx.save();
  ctx.translate(x, y);

  // Recessed metallic inlay trim ring
  ctx.beginPath();
  ctx.arc(0, 0, r - 0.5, 0, Math.PI * 2);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = hexToRgba(theme.metalLight, 0.55);
  ctx.stroke();

  // Recessed dark track for progress arc
  ctx.beginPath();
  ctx.arc(0, 0, r - 3.6, 0, Math.PI * 2);
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = 'rgba(8, 6, 14, 0.65)';
  ctx.stroke();

  // Progress arc toward next Rank level
  const frac = Math.max(0, Math.min(1, rankProgress));
  if (frac > 0.01) {
    ctx.beginPath();
    ctx.arc(0, 0, r - 3.6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = ringColor;
    ctx.stroke();
  }

  // 5 Rank star pips arranged in a gentle arc along top half (embedded jewel LEDs)
  for (let i = 0; i < 5; i += 1) {
    const angle = -Math.PI * 0.82 + (Math.PI * 0.64 * i) / 4;
    const px = Math.cos(angle) * (r - 10.5);
    const py = Math.sin(angle) * (r - 10.5) + 1;
    const lit = i < rankLevel;
    ctx.beginPath();
    ctx.arc(px, py, lit ? 3.2 : 2.3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8, 6, 14, 0.82)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, lit ? 2.4 : 1.5, 0, Math.PI * 2);
    ctx.fillStyle = lit ? '#ffbe55' : 'rgba(255, 248, 236, 0.24)';
    ctx.fill();
  }

  // Center Rank label
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isMax ? '#fff4cc' : '#fff8ec';
  ctx.font = '900 10px sans-serif';
  ctx.fillText(isMax ? '★ MAX' : `★ Lv.${rankLevel}`, 0, 2);

  if (tableBondStacks > 0) {
    ctx.fillStyle = '#ff99c8';
    ctx.font = 'bold 8px sans-serif';
    ctx.fillText(`💞+${tableBondStacks * 8}%`, 0, 14);
  } else {
    ctx.fillStyle = 'rgba(255, 248, 236, 0.52)';
    ctx.font = 'bold 7.5px sans-serif';
    ctx.fillText('RANK', 0, 13.5);
  }

  ctx.restore();
}

function getTableThemeColors(tableNumber: TableNumber): {
  readonly primary: string;
  readonly highlight: string;
  readonly deep: string;
} {
  const t = getTableArtTheme(tableNumber);
  return { primary: t.accent, highlight: t.accentBright, deep: t.accentDeep };
}

/**
 * Renders a defeated-monster Echo Bumper with 3D dome, metallic collar,
 * pulsing outer halo, remaining hit pips (3), and thin remaining TTL arc (zero shadowBlur).
 */
export function renderEchoBumper(
  ctx: CanvasRenderingContext2D,
  echo: SimEchoBumper,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber = 1,
): void {
  const artTheme = getTableArtTheme(tableNumber);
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
    r * 2.25,
    (0.28 + breathe * 0.16 + echo.pulse * 0.42) * Math.min(1, ttlFrac * 2.5 + 0.25),
  );

  // Ground contact shadow
  drawContactShadowEllipse(ctx, echo.x, echo.y, r * 1.02, r * 0.92, 0.36);

  ctx.save();
  ctx.translate(echo.x, echo.y);
  const jelly = computeBumperJellyScale(echo.pulse, 0.24);
  ctx.scale(jelly.sx, jelly.sy);

  // Pulsing outer echo halo ring
  ctx.beginPath();
  ctx.arc(0, 0, r + 3.4 + breathe * 1.5, 0, Math.PI * 2);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = theme.primary;
  ctx.globalAlpha = 0.45 + breathe * 0.35;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Metallic clamping collar
  const collarGrad = ctx.createLinearGradient(-r, -r, r, r);
  collarGrad.addColorStop(0, artTheme.metalHighlight);
  collarGrad.addColorStop(0.5, artTheme.metalLight);
  collarGrad.addColorStop(1, artTheme.metalDark);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = collarGrad;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = '#181022';
  ctx.stroke();

  // 3D radial-gradient luminous core dome
  const domeR = Math.max(3, r - 2.4);
  const domeGrad = ctx.createRadialGradient(-domeR * 0.3, -domeR * 0.32, 0.8, 0, 0, domeR);
  domeGrad.addColorStop(0, '#ffffff');
  domeGrad.addColorStop(0.35, echo.pulse > 0.25 ? theme.highlight : theme.primary);
  domeGrad.addColorStop(0.85, theme.deep);
  domeGrad.addColorStop(1, '#120a1c');
  ctx.beginPath();
  ctx.arc(0, 0, domeR, 0, Math.PI * 2);
  ctx.fillStyle = domeGrad;
  ctx.fill();

  // Top-left crescent specular highlight
  ctx.beginPath();
  ctx.arc(0, 0, domeR - 1.2, Math.PI * 1.1, Math.PI * 1.55);
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
  ctx.stroke();

  // Remaining TTL thin progress arc
  if (ttlFrac > 0.02) {
    ctx.beginPath();
    ctx.arc(0, 0, r + 1.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ttlFrac);
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    ctx.strokeStyle = ttlFrac < 0.25 ? '#ff6b6b' : theme.highlight;
    ctx.stroke();
  }

  // Remaining-hit indicator pips around inner perimeter (high contrast with dark seat)
  for (let i = 0; i < echo.maxHits; i += 1) {
    const a = -Math.PI / 2 + (Math.PI * 2 * i) / echo.maxHits;
    const px = Math.cos(a) * (r * 0.56);
    const py = Math.sin(a) * (r * 0.56);
    const activePip = i < remainHits;
    ctx.beginPath();
    ctx.arc(px, py, activePip ? 2.7 : 1.9, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(12, 8, 20, 0.72)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, activePip ? 2.0 : 1.2, 0, Math.PI * 2);
    ctx.fillStyle = activePip ? '#fffdf5' : 'rgba(255, 248, 236, 0.22)';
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
  tableNumber: TableNumber = 1,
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

  const orbGrad = ctx.createRadialGradient(-vr * 0.3, -vr * 0.3, 0.5, 0, 0, vr);
  orbGrad.addColorStop(0, '#ffffff');
  orbGrad.addColorStop(0.45, theme.highlight);
  orbGrad.addColorStop(1, theme.primary);

  ctx.beginPath();
  ctx.arc(0, 0, vr, 0, Math.PI * 2);
  ctx.fillStyle = orbGrad;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.stroke();

  ctx.restore();
}

/**
 * Renders a rail-entrance high-speed Spinner with side metallic mounting brackets,
 * cross-axle rod, cos(spinAngle) perspective foreshortening, and dynamic metallic sheen sweep.
 */
export function renderSpinner(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber = 1,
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
  const absCos = Math.abs(cosA);
  const isOverdrive = visual.overdrive === true;
  const artTheme = getTableArtTheme(tableNumber);
  const theme = getTableThemeColors(tableNumber);

  if (visual.lit || isOverdrive || visual.pulse > 0.05) {
    drawGlow(
      ctx,
      glowCache,
      cx,
      cy,
      isOverdrive ? '#ffbe55' : theme.primary,
      19,
      (isOverdrive ? 0.44 : 0.24) + visual.pulse * 0.35,
    );
  }

  ctx.save();

  // 1. Contact shadow beneath spinner blade & axle
  const bladeW = Math.max(10, span - 6);
  const bladeH = Math.max(2, absCos * 9.5);
  ctx.fillStyle = SHADOW_COLOR;
  ctx.beginPath();
  ctx.roundRect(cx - bladeW * 0.5 + 1.8, cy - bladeH * 0.5 + 3.2, bladeW, bladeH, 2);
  ctx.fill();

  // 2. Thin brushed-metal horizontal cross-axle rod
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = '#181020';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = artTheme.metalHighlight;
  ctx.stroke();

  // 3. Perspective-foreshortened double-sided reflective metallic blade
  const frontFace = cosA >= 0;
  const bladeGrad = ctx.createLinearGradient(
    cx - bladeW * 0.5,
    cy - bladeH * 0.5,
    cx + bladeW * 0.5,
    cy + bladeH * 0.5,
  );
  if (isOverdrive) {
    bladeGrad.addColorStop(0, frontFace ? '#fff8d4' : '#e5a238');
    bladeGrad.addColorStop(0.5, frontFace ? '#ffd261' : '#b86c16');
    bladeGrad.addColorStop(1, frontFace ? '#cc7c16' : '#633708');
  } else if (frontFace) {
    bladeGrad.addColorStop(0, '#ffffff');
    bladeGrad.addColorStop(0.45, artTheme.metalHighlight);
    bladeGrad.addColorStop(1, artTheme.metalMid);
  } else {
    bladeGrad.addColorStop(0, artTheme.metalLight);
    bladeGrad.addColorStop(0.55, artTheme.metalDark);
    bladeGrad.addColorStop(1, '#1d1828');
  }

  ctx.fillStyle = bladeGrad;
  ctx.strokeStyle = '#181122';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(cx - bladeW * 0.5, cy - bladeH * 0.5, bladeW, bladeH, 2);
  ctx.fill();
  ctx.stroke();

  // Center theme emblem stripe + specular sheen sweep when flipping near face-on
  if (bladeH >= 3.8) {
    ctx.fillStyle = isOverdrive ? '#ff9f43' : theme.primary;
    ctx.fillRect(cx - bladeW * 0.34, cy - bladeH * 0.22, bladeW * 0.68, bladeH * 0.44);

    // Bright specular flash sweep as blade crosses face-on (absCos -> 1)
    if (absCos > 0.62) {
      const flashAlpha = ((absCos - 0.62) / 0.38) * 0.65;
      ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha.toFixed(3)})`;
      ctx.fillRect(
        cx - bladeW * 0.44,
        cy - bladeH * 0.38,
        bladeW * 0.88,
        Math.max(1.2, bladeH * 0.25),
      );
    }
  }

  // 4. Dual side metallic mounting bracket posts
  for (const pt of [p0, p1]) {
    ctx.fillStyle = '#181020';
    ctx.beginPath();
    ctx.roundRect(pt.x - 2.6, pt.y - 4.2, 5.2, 8.4, 1.5);
    ctx.fill();
    drawMetalRivet(
      ctx,
      pt.x,
      pt.y,
      2.6,
      isOverdrive ? '#ffbe55' : artTheme.metalLight,
      artTheme.metalDark,
      artTheme.metalHighlight,
    );
  }
  ctx.restore();
}

/**
 * Renders floor double-chevron Cross-Shot Combo Inserts at left-orbit, right-orbit,
 * and center-pad using embedded backlit playfield chevron inserts (zero shadowBlur).
 */
export function renderComboShotInserts(
  ctx: CanvasRenderingContext2D,
  comboShot: ComboShotTargetState,
  elapsedSeconds: number,
  tableNumber: TableNumber = 1,
  sampleIntensity?: (id: string, target: number) => number,
  emitLight?: (x: number, y: number, color: string, radius: number, alpha: number) => void,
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

  for (const st of stations) {
    const isLit = comboShot.target === st.kind && comboShot.timer > 0;
    const pulse = isLit ? 0.55 + 0.45 * Math.sin(elapsedSeconds * 14) : 0;
    const cascade = isLit ? 0.55 + 0.45 * Math.sin(elapsedSeconds * 14 - 1.1) : 0;
    const rawUpper = isLit ? 0.65 + pulse * 0.35 : 0.08;
    const rawLower = isLit ? 0.5 + cascade * 0.45 : 0.06;
    const upperIntensity = sampleIntensity
      ? sampleIntensity(`combo-${st.kind}-u`, rawUpper)
      : rawUpper;
    const lowerIntensity = sampleIntensity
      ? sampleIntensity(`combo-${st.kind}-l`, rawLower)
      : rawLower;
    const timerFrac =
      isLit && comboShot.maxTimer > 0
        ? Math.max(0, Math.min(1, comboShot.timer / comboShot.maxTimer))
        : 0;

    if (emitLight && (isLit || upperIntensity > 0.2)) {
      emitLight(st.x, st.y, '#ffbe55', 42 * st.scale, 0.14 + upperIntensity * 0.1);
    }

    // Stacked upper & lower recessed acrylic chevron inserts
    drawPlayfieldInsert(ctx, {
      x: st.x,
      y: st.y - 5.2 * st.scale,
      radius: 8.6 * st.scale,
      color: isLit || upperIntensity > 0.25 ? '#ffbe55' : theme.primary,
      lit: isLit,
      intensity: upperIntensity,
      shape: 'chevron',
    });
    drawPlayfieldInsert(ctx, {
      x: st.x,
      y: st.y + 4.8 * st.scale,
      radius: 8.6 * st.scale,
      color: theme.primary,
      lit: isLit,
      intensity: lowerIntensity,
      shape: 'chevron',
    });

    if (isLit) {
      // Compact high-contrast remaining countdown bar below insert
      ctx.save();
      ctx.translate(st.x, st.y);
      const barW = 20 * st.scale;
      ctx.fillStyle = 'rgba(10, 6, 16, 0.88)';
      ctx.beginPath();
      ctx.roundRect(-barW * 0.5 - 1, 12.2 * st.scale, barW + 2, 4, 2);
      ctx.fill();
      ctx.fillStyle = '#ffbe55';
      ctx.fillRect(-barW * 0.5, 13 * st.scale, barW * timerFrac, 2.4);
      ctx.restore();
    }
  }
}
