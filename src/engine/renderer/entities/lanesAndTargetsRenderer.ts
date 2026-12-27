import type { TableNumber } from '../../../data/biomes';
import type { MechanicVisualState } from '../../mechanics/types';
import type { ComboShotTargetState } from '../../tableSimulation';
import { drawGimmickTag } from '../dungeonGimmickRenderer';
import { computeBumperJellyScale } from '../jellyMotion';
import {
  drawCachedGlow as drawGlow,
  drawCachedRingGlow as drawRingGlow,
  type OffscreenGlowCache,
} from '../offscreenCache';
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
} from '../playfieldInserts';
import { getTableThemeColors } from './mechanicEffectsRenderer';

export function renderKickback(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber = 1,
  elapsedSeconds = 0,
): void {
  const theme = getTableArtTheme(tableNumber);
  const accent = theme.accent;
  const breathe = visual.lit ? 0.8 + 0.14 * Math.sin(elapsedSeconds * 3.6) : 0;
  const relightFlash = visual.relightFlash ?? 0;
  const pistonAnim = visual.pistonAnim ?? 0;
  const pistonBaseY = visual.pistonBaseY ?? visual.y + 24;

  // 1. Subtle breathing glow when armed (cached sprite, zero shadowBlur)
  if (visual.lit || visual.pulse > 0.05 || relightFlash > 0.05) {
    drawGlow(
      ctx,
      glowCache,
      visual.x,
      visual.y,
      accent,
      24,
      visual.lit
        ? 0.34 + 0.14 * Math.sin(elapsedSeconds * 3.6) + relightFlash * 0.35
        : Math.max(visual.pulse * 0.55, relightFlash * 0.45),
    );
  }

  // 2. Embedded upward arrow playfield insert (▲)
  drawPlayfieldInsert(ctx, {
    x: visual.x,
    y: visual.y,
    radius: 10.5,
    color: accent,
    lit: visual.lit,
    intensity: visual.lit ? Math.min(1, breathe + relightFlash * 0.2) : visual.pulse * 0.5,
    shape: 'circle',
    label: '▲',
    labelColor: visual.lit ? '#151020' : 'rgba(210, 224, 240, 0.3)',
  });

  // 3. Relight confirmation ring pulse
  if (relightFlash > 0.04) {
    const ringR = 11 + (1 - relightFlash) * 14;
    drawRingGlow(ctx, glowCache, visual.x, visual.y, accent, ringR, relightFlash * 0.72);
    ctx.save();
    ctx.strokeStyle = hexToRgba('#fff4d6', relightFlash * 0.85);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(visual.x, visual.y, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 4. Mechanical striker piston & dashless helical spring (pops up on fire)
  const lift = pistonAnim > 0.01 ? Math.sin(pistonAnim * Math.PI * 0.5) * 28 : 0;
  const headY = pistonBaseY - 4 - lift;
  const cx = visual.x;
  const span = Math.max(4, pistonBaseY + 6 - headY);

  ctx.save();
  if (pistonAnim > 0.01) {
    // Central metallic piston rod
    const shaftGrad = ctx.createLinearGradient(cx - 2.5, 0, cx + 2.5, 0);
    shaftGrad.addColorStop(0, theme.metalDark);
    shaftGrad.addColorStop(0.45, theme.metalHighlight);
    shaftGrad.addColorStop(1, '#191322');
    ctx.fillStyle = shaftGrad;
    ctx.fillRect(cx - 2.2, headY + 2, 4.4, span);

    // Solid diagonal helical spring coils (zero setLineDash)
    const coils = 4;
    const coilHalfW = 5.2;
    const stepY = span / coils;
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#1b1424';
    for (let i = 0; i < coils; i += 1) {
      const y0 = headY + 2 + i * stepY;
      ctx.beginPath();
      ctx.moveTo(cx + coilHalfW, y0);
      ctx.lineTo(cx - coilHalfW, y0 + stepY * 0.5);
      ctx.stroke();
    }
    ctx.lineWidth = 1.9;
    ctx.strokeStyle = theme.metalLight;
    for (let i = 0; i < coils; i += 1) {
      const y0 = headY + 2 + i * stepY;
      ctx.beginPath();
      ctx.moveTo(cx - coilHalfW, y0 + stepY * 0.22);
      ctx.lineTo(cx + coilHalfW, y0 + stepY * 0.78);
      ctx.stroke();
    }

    // Short upward kinetic spark streaks during initial ejection
    if (pistonAnim > 0.35) {
      const sparkAlpha = Math.min(1, (pistonAnim - 0.35) / 0.65);
      ctx.strokeStyle = hexToRgba('#fff3c4', sparkAlpha * 0.9);
      ctx.lineWidth = 1.5;
      for (const dx of [-5, 0, 5]) {
        ctx.beginPath();
        ctx.moveTo(cx + dx, headY - 6);
        ctx.lineTo(cx + dx * 1.35, headY - 14 - sparkAlpha * 8);
        ctx.stroke();
      }
    }
  }

  // Domed metallic striker head cap (always seated at slot top, pops upward when firing)
  const capGrad = ctx.createLinearGradient(cx - 7, headY - 3, cx + 7, headY + 3);
  capGrad.addColorStop(0, theme.metalHighlight);
  capGrad.addColorStop(0.5, visual.lit || pistonAnim > 0.05 ? accent : theme.metalLight);
  capGrad.addColorStop(1, theme.metalDark);
  ctx.fillStyle = capGrad;
  ctx.strokeStyle = '#191122';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(cx - 6.8, headY - 3.2, 13.6, 5.8, 2.4);
  ctx.fill();
  ctx.stroke();

  // Rubber strike cushion on cap crown
  ctx.fillStyle = visual.lit ? '#fff2d0' : '#2c2336';
  ctx.beginPath();
  ctx.roundRect(cx - 4.8, headY - 4.8, 9.6, 2.2, 1.1);
  ctx.fill();
  ctx.restore();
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
