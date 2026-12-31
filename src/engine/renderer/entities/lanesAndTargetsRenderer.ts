import type { TableNumber } from '../../../data/biomes';
import type { ElementType } from '../../../data/creatures';
import type { MechanicVisualState } from '../../mechanics/types';
import type { ComboShotTargetState } from '../../tableSimulation';
import { drawGimmickTag } from '../dungeonGimmickRenderer';
import { computeBumperJellyScale } from '../jellyMotion';
import {
  drawAdditiveGlow,
  drawCachedGlow as drawGlow,
  drawCachedRingGlow as drawRingGlow,
  type OffscreenGlowCache,
} from '../offscreenCache';
import {
  drawBeveledMetalBase,
  drawContactShadowEllipse,
  drawMetalRivet,
  drawPlayfieldInsert,
  drawRecessedWell,
  drawSolidProgressArc,
  getTableArtTheme,
  getTableRivetColors,
  hexToRgba,
  SHADOW_COLOR,
  SHADOW_OFFSET_X,
  SHADOW_OFFSET_Y,
} from '../playfieldInserts';
import { drawElementCrest } from '../tableGuidesRenderer';
import { getTableThemeColors } from './mechanicEffectsRenderer';

export function renderKickback(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber = 1,
  elapsedSeconds = 0,
  sampleIncandescent?: (id: string, target: number) => number,
  leaderElement?: ElementType,
  leaderColor?: string,
): void {
  const theme = getTableArtTheme(tableNumber);
  const accent = theme.accent;
  const breathe = visual.lit ? 0.8 + 0.14 * Math.sin(elapsedSeconds * 3.6) : 0;
  const relightFlash = visual.relightFlash ?? 0;
  const pistonAnim = visual.pistonAnim ?? 0;
  const pistonBaseY = visual.pistonBaseY ?? visual.y + 24;
  const rawIntensity = visual.lit
    ? Math.min(1, breathe + relightFlash * 0.2)
    : Math.max(visual.pulse * 0.6, pistonAnim * 0.85);
  const lampIntensity = sampleIncandescent
    ? sampleIncandescent(`kickback-${Math.round(visual.x)}`, rawIntensity)
    : rawIntensity;

  // 1. Subtle breathing additive glow when armed or firing (zero shadowBlur)
  if (lampIntensity > 0.12 || relightFlash > 0.05) {
    drawAdditiveGlow(
      ctx,
      glowCache,
      visual.x,
      visual.y,
      pistonAnim > 0.2 && leaderColor ? leaderColor : accent,
      24,
      Math.min(0.68, lampIntensity * 0.36 + relightFlash * 0.3 + pistonAnim * 0.24),
    );
  }

  // 2. Embedded upward chevron playfield insert (replaces circle + text '▲', with ~100ms thermal afterglow)
  drawPlayfieldInsert(ctx, {
    x: visual.x,
    y: visual.y,
    radius: 10.2,
    color: pistonAnim > 0.25 && leaderColor ? leaderColor : accent,
    lit: visual.lit || lampIntensity > 0.35,
    intensity: lampIntensity,
    shape: 'chevron',
  });

  // 2b. Active leader elemental crest silhouette flash on Kickback save fire
  if (pistonAnim > 0.15 && leaderElement) {
    const crestAlpha = Math.min(1, (pistonAnim - 0.15) / 0.65);
    const crestColor = leaderColor ?? '#ffd166';
    drawAdditiveGlow(ctx, glowCache, visual.x, visual.y - 16, crestColor, 18, crestAlpha * 0.45);
    ctx.save();
    ctx.globalAlpha = crestAlpha * 0.92;
    drawElementCrest(
      ctx,
      visual.x,
      visual.y - 14 - (1 - crestAlpha) * 8,
      6.4 + crestAlpha * 2.2,
      leaderElement,
      crestColor,
    );
    ctx.restore();
  }

  // 3. Relight confirmation ring pulse (cache-free 2-pass direct shockwave ring)
  if (relightFlash > 0.04) {
    const ringR = 11 + (1 - relightFlash) * 14;
    ctx.save();
    ctx.beginPath();
    ctx.arc(visual.x, visual.y, ringR, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba(accent, relightFlash * 0.38);
    ctx.lineWidth = 4.0;
    ctx.stroke();
    ctx.strokeStyle = hexToRgba('#fff4d6', relightFlash * 0.88);
    ctx.lineWidth = 1.6;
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

  // Bottom-right contact shadow beneath domed striker cap (top-left 35 deg lighting)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.roundRect(cx - 6.8 + 1.5, headY - 3.2 + 2.2, 13.6, 5.8, 2.4);
  ctx.fill();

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
  const rivet = getTableRivetColors(theme);
  const litColor = theme.accent;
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

  // 1. Contact shadow behind standup target block (sunken targets cast minimal recess shadow)
  if (!visual.dropped) {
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
  }

  // 3. 3D Dual-Tone Target Block (or sunken floor slot when physically dropped)
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(angle);
  const halfLen = len * 0.5;
  const frontSign = -Math.sin(angle) * nx + Math.cos(angle) * ny >= 0 ? 1 : -1;

  if (visual.dropped) {
    // Sunken recessed drop-target floor slot with illuminated metallic trim
    ctx.fillStyle = '#0c0d14';
    ctx.beginPath();
    ctx.roundRect(-halfLen - 1, -2.8, len + 2, 5.6, 1.8);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(litColor, 0.72);
    ctx.lineWidth = 1.0;
    ctx.stroke();
    ctx.fillStyle = hexToRgba(theme.accentBright, 0.65);
    ctx.fillRect(-halfLen + 2, -0.8, len - 4, 1.6);
  } else {
    // Outer housing casing
    ctx.fillStyle = tableNumber === 4 ? '#14161b' : tableNumber === 5 ? '#121420' : '#181122';
    ctx.beginPath();
    ctx.roundRect(-halfLen - 1, -4.0, len + 2, 8.0, 2.2);
    ctx.fill();

    // Top bevel face (brighter lit face)
    const isT5 = tableNumber === 5;
    const faceColor = visual.lit
      ? litColor
      : guidePulse > 0.5
        ? '#fff2c2'
        : isT5
          ? visual.bank === 'left'
            ? '#9aa8c7'
            : '#c69df0'
          : '#ffbe55';
    const topColor = visual.lit ? theme.accentBright : isT5 ? '#e4eaf8' : '#fff4d1';
    ctx.fillStyle = topColor;
    ctx.fillRect(-halfLen + 0.5, frontSign > 0 ? -2.8 : 0.2, len - 1, 2.6);

    // Front strike face (saturated primary color)
    ctx.fillStyle = faceColor;
    ctx.fillRect(-halfLen + 0.5, frontSign > 0 ? -0.2 : -2.8, len - 1, 3.0);

    // Crisp metallic center clip rivet on top of target
    ctx.fillStyle = tableNumber === 4 || isT5 ? rivet.light : 'rgba(255, 255, 255, 0.72)';
    ctx.fillRect(-2, -1.0, 4, 2.0);
  }
  ctx.restore();

  // 4. Flush embedded LED indicator jewel on the playfield directly in front of the target
  const ledX = mx + nx * 10.5;
  const ledY = my + ny * 10.5;
  drawPlayfieldInsert(ctx, {
    x: ledX,
    y: ledY,
    radius: 3.4,
    color: visual.lit || ledIntensity > 0.35 ? litColor : tableNumber === 5 ? '#d6b26e' : '#ffbe55',
    lit: visual.lit || guidePulse > 0.45,
    intensity: ledIntensity,
    shape: 'diamond',
  });

  ctx.restore();
}

export type CampHoleVisualStatus = 'heal' | 'prep-ready' | 'prep-cooldown' | 'dimmed';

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
  campStatus?: CampHoleVisualStatus,
  prepRechargeFraction = 1,
): void {
  const theme = getTableArtTheme(tableNumber);
  const status: CampHoleVisualStatus = campStatus ?? (dimmed ? 'dimmed' : 'heal');
  const isPrepReady = status === 'prep-ready';
  const isPrepCooldown = status === 'prep-cooldown';
  const isHeal = status === 'heal';
  const isMuted = status === 'dimmed' || isPrepCooldown;

  const breathe = 0.5 + 0.5 * Math.sin(elapsedSeconds * (isPrepReady ? 5.2 : 4.4));
  const ringColor = isPrepReady
    ? '#ffd166'
    : isHeal
      ? '#5bd1a4'
      : isPrepCooldown
        ? '#8a99ad'
        : '#ff9234';
  const wellGlowColor = isPrepReady ? '#ffd166' : '#ff9234';
  const pulse = isMuted ? 0.14 : 0.32 + breathe * 0.18 + (holdingBall ? 0.34 : 0);

  // Dynamic warm lantern halo at the adjacent miniature camp landmark post (x + 15.4, y - 16.8)
  drawAdditiveGlow(
    ctx,
    glowCache,
    x + 15.4,
    y - 16.8,
    isPrepReady ? '#ffd166' : '#ffbe55',
    12,
    isMuted ? 0.16 : 0.28 + breathe * 0.16,
  );

  drawAdditiveGlow(
    ctx,
    glowCache,
    x,
    y,
    wellGlowColor,
    radius * (isMuted ? 1.45 : 2.25),
    Math.min(0.75, pulse),
  );

  // Outer beveled metallic well collar with 4 micro rivets
  drawBeveledMetalBase(ctx, x, y, radius + 1.8, theme, {
    rivetCount: 4,
    rivetRadius: 1.4,
    rivetOffset: radius + 1.2,
    lit: holdingBall || isPrepReady,
    outerLip: 2.0,
  });

  // Embedded status ring lamp around camp hole rim (solid arc, zero dashes)
  ctx.save();
  if (isPrepCooldown) {
    drawSolidProgressArc(
      ctx,
      x,
      y,
      radius + 4.0,
      Math.max(0, Math.min(1, prepRechargeFraction)),
      '#ffd166',
      2.0,
      'rgba(18, 14, 28, 0.55)',
    );
  } else {
    ctx.beginPath();
    ctx.arc(x, y, radius + 4.0, 0, Math.PI * 2);
    ctx.lineWidth = isMuted ? 1.2 : 1.9;
    ctx.strokeStyle = isMuted
      ? hexToRgba(ringColor, 0.24)
      : hexToRgba(ringColor, 0.42 + breathe * 0.44);
    ctx.stroke();
    if (isPrepReady) {
      // Crisp theme-accent counter-arc for clear full-HP Camp Prep distinction
      ctx.beginPath();
      ctx.arc(x, y, radius + 4.0, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = hexToRgba(theme.accent, 0.52 + breathe * 0.36);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Multi-layer deep recessed pit with overhanging top-left shadow crescent
  drawRecessedWell(ctx, {
    x,
    y,
    radius: radius - 0.6,
    rimLight: holdingBall ? '#fff3d4' : isPrepReady ? '#ffe8a8' : theme.metalLight,
    rimDark: theme.metalDark,
    glowColor: wellGlowColor,
    glowAlpha: isMuted ? 0.18 : holdingBall ? 0.92 : 0.64,
    swirlAngle: elapsedSeconds * (holdingBall ? 2.4 : 0.8),
    swirlArms: isMuted ? 0 : 3,
  });

  // Deep pit bottom breathing warm-orange / gold hearth ember core (replaces raw emoji)
  ctx.save();
  ctx.translate(x, y);
  const coreR = radius * (isMuted ? 0.34 : 0.44 + breathe * 0.08);
  const coreGrad = ctx.createRadialGradient(0, 0.5, 0.6, 0, 0.5, coreR);
  coreGrad.addColorStop(0, isMuted ? 'rgba(255, 224, 178, 0.55)' : '#fff9e0');
  coreGrad.addColorStop(
    0.42,
    isMuted ? 'rgba(255, 146, 52, 0.38)' : isPrepReady ? '#ffd166' : '#ff9f43',
  );
  coreGrad.addColorStop(0.82, isMuted ? 'rgba(120, 42, 16, 0.25)' : '#b83b14');
  coreGrad.addColorStop(1, 'rgba(20, 8, 6, 0)');
  ctx.beginPath();
  ctx.arc(0, 0.5, coreR, 0, Math.PI * 2);
  ctx.fillStyle = coreGrad;
  ctx.fill();

  if (!isMuted) {
    // Miniature layered campfire flame tongue rising from pit hearth
    const sway = Math.sin(elapsedSeconds * 9.5) * 1.35;
    ctx.beginPath();
    ctx.moveTo(0, 4.2);
    ctx.bezierCurveTo(4.2, 3.6, 3.8, -1.2, sway, -6.2 - breathe * 1.4);
    ctx.bezierCurveTo(-3.8, -1.2, -4.2, 3.6, 0, 4.2);
    ctx.closePath();
    ctx.fillStyle = isPrepReady ? '#ffd166' : '#ff9234';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, 3.2);
    ctx.bezierCurveTo(2.1, 2.5, 1.9, -0.4, sway * 0.5, -3.4);
    ctx.bezierCurveTo(-1.9, -0.4, -2.1, 2.5, 0, 3.2);
    ctx.closePath();
    ctx.fillStyle = '#fff5cc';
    ctx.fill();
  }
  ctx.restore();

  const tagLabel = isPrepReady ? '整备' : isPrepCooldown ? '蓄能' : isHeal ? '回血' : '上射';
  const tagTone = isPrepReady || isHeal ? 'loot' : 'muted';
  drawGimmickTag(
    ctx,
    x,
    y + radius + 9,
    tagLabel,
    tagTone,
    isPrepReady ? '#ffd166' : isHeal ? '#5bd1a4' : '#ff9f43',
  );
}

export function renderGuardPost(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber = 1,
  elapsedSeconds = 0,
  smoothedGlow?: number,
): void {
  const r = visual.radius;
  const remaining = visual.remainingFraction ?? 0;
  const theme = getTableArtTheme(tableNumber);
  const isForge = tableNumber === 4;
  const themeColor = isForge ? '#ff8c2e' : theme.accent;
  const glowLvl =
    smoothedGlow !== undefined ? Math.max(smoothedGlow, visual.pulse) : visual.lit ? 0.85 : 0;

  if (!visual.lit) {
    // Retracted flush embedded metallic mechanical manhole cover (4-table craft + rivets, zero dashes)
    if (glowLvl > 0.08) {
      drawAdditiveGlow(ctx, glowCache, visual.x, visual.y, themeColor, r * 2.2, glowLvl * 0.34);
    }
    ctx.save();
    ctx.translate(visual.x, visual.y);

    drawBeveledMetalBase(ctx, 0, 0, r + 0.6, theme, {
      rivetCount: 4,
      rivetRadius: 1.1,
      rivetOffset: r + 0.25,
      lit: glowLvl > 0.28,
      outerLip: 1.4,
    });

    // Recessed dark mechanical iris cavity matching lower apron finish
    const wellGrad = ctx.createRadialGradient(-r * 0.2, -r * 0.2, 0.5, 0, 0, r - 0.8);
    wellGrad.addColorStop(0, isForge ? '#2a2d35' : '#262133');
    wellGrad.addColorStop(0.7, isForge ? '#17191f' : '#15111f');
    wellGrad.addColorStop(1, '#09080e');
    ctx.beginPath();
    ctx.arc(0, 0, r - 0.9, 0, Math.PI * 2);
    ctx.fillStyle = wellGrad;
    ctx.fill();

    // Three-petal closed mechanical shutter seams
    ctx.strokeStyle = hexToRgba(isForge ? '#8a919e' : theme.metalLight, 0.44);
    ctx.lineWidth = 0.95;
    for (let i = 0; i < 3; i += 1) {
      const a = -Math.PI / 2 + (Math.PI * 2 * i) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * (r - 1.2), Math.sin(a) * (r - 1.2));
      ctx.stroke();
    }

    // Inner circular mechanical seam + dormant core indicator (with ~100ms thermal afterglow)
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.44, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.lineWidth = 0.85;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(themeColor, Math.min(0.95, 0.34 + glowLvl * 0.6));
    ctx.fill();

    ctx.restore();
    return;
  }

  const postJelly = computeBumperJellyScale(visual.pulse, 0.25);
  const pulseWave = 0.5 + 0.5 * Math.sin(elapsedSeconds * (isForge ? 9.5 : 5.5));
  drawAdditiveGlow(
    ctx,
    glowCache,
    visual.x,
    visual.y,
    themeColor,
    r * (isForge ? 3.1 : 2.7),
    Math.min(0.72, 0.32 + pulseWave * 0.14 + Math.max(visual.pulse, glowLvl * 0.25) * 0.35),
  );

  // Ground contact shadow beneath raised pillar
  drawContactShadowEllipse(ctx, visual.x, visual.y, r * 1.12, r * 0.98, 0.48);

  ctx.save();
  ctx.translate(visual.x, visual.y);

  // Recessed outer remaining-time solid arc around collar (high contrast on Table 4 lava forge)
  if (remaining > 0) {
    drawSolidProgressArc(
      ctx,
      0,
      0,
      r + 4.3,
      remaining,
      remaining < 0.25 ? '#ff5263' : isForge ? '#ffd166' : '#ffbe55',
      2.3,
      'rgba(10, 8, 12, 0.84)',
      3.6,
    );
  }

  // Impact shock-ring & iron spark burst when ball rebounds off the guard post (cache-free 2-pass ring)
  if (visual.pulse > 0.08) {
    const p = Math.min(1, visual.pulse);
    const ringR = r + 3.5 + (1 - p) * 14;
    const ringCol = isForge ? '#ffd166' : theme.accentBright;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba(ringCol, p * 0.36);
    ctx.lineWidth = 4.2;
    ctx.stroke();
    ctx.strokeStyle = hexToRgba(ringCol, p * 0.88);
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3 + elapsedSeconds * 2.4;
      const d0 = r + 2.5 + (1 - p) * 7;
      const d1 = d0 + 4.5 + p * 4.5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * d0, Math.sin(a) * d0);
      ctx.lineTo(Math.cos(a) * d1, Math.sin(a) * d1);
      ctx.strokeStyle = hexToRgba(i % 2 === 0 ? '#fff6d1' : themeColor, p * 0.9);
      ctx.lineWidth = i % 2 === 0 ? 1.8 : 1.25;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Table 4 orbiting ember-spark readiness halo around the molten-iron guard post
  if (isForge) {
    for (let i = 0; i < 3; i += 1) {
      const a = elapsedSeconds * 3.6 + (i * Math.PI * 2) / 3;
      const sr = r + 6.4 + Math.sin(elapsedSeconds * 7 + i) * 0.9;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * sr, Math.sin(a) * sr, 1.35, 0, Math.PI * 2);
      ctx.fillStyle = i === 0 ? '#fff6d1' : '#ff9c3b';
      ctx.fill();
    }
  }

  ctx.scale(postJelly.sx, postJelly.sy);

  if (isForge) {
    // Table 4 raised state: Red-hot forged-iron heavy pillar (molten-orange glowing shaft + dark iron crown cap)
    const shaftGrad = ctx.createRadialGradient(-r * 0.2, -r * 0.2, 0.8, 0, 0, r + 1.1);
    shaftGrad.addColorStop(0, '#ffd166');
    shaftGrad.addColorStop(0.55, '#ff7b24');
    shaftGrad.addColorStop(0.88, '#a62f0c');
    shaftGrad.addColorStop(1, '#261410');
    ctx.beginPath();
    ctx.arc(0, 0, r + 0.9, 0, Math.PI * 2);
    ctx.fillStyle = shaftGrad;
    ctx.fill();
    ctx.lineWidth = 1.15;
    ctx.strokeStyle = '#181012';
    ctx.stroke();

    // Heavy dark forged-iron crown cap with top-left metallic sheen & bronze rim
    const capR = Math.max(2.6, r - 2.1);
    const capGrad = ctx.createLinearGradient(-capR, -capR, capR, capR);
    capGrad.addColorStop(0, visual.pulse > 0.2 ? '#ffd166' : '#7b8291');
    capGrad.addColorStop(0.45, '#424650');
    capGrad.addColorStop(1, '#1a1c22');
    ctx.beginPath();
    ctx.arc(0, 0, capR, 0, Math.PI * 2);
    ctx.fillStyle = capGrad;
    ctx.fill();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = '#d97736';
    ctx.stroke();

    // Top-left forged steel specular crescent
    ctx.beginPath();
    ctx.arc(0, 0, capR - 0.9, Math.PI * 1.05, Math.PI * 1.58);
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255, 245, 224, 0.72)';
    ctx.stroke();
  } else {
    // Tables 1-3 raised 3D metallic glowing guard pillar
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
  }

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
    const pulse = isMax ? 0.28 + Math.sin(elapsedSeconds * 5) * 0.08 : 0.14 + rankLevel * 0.03;
    drawAdditiveGlow(ctx, glowCache, x, y, ringColor, r * 1.9, pulse);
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

  // 5 Rank star pips arranged in a gentle arc along top half (embedded jewel LEDs + specular pinpoints)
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
    if (lit) {
      ctx.beginPath();
      ctx.arc(px - 0.7, py - 0.7, 0.7, 0, Math.PI * 2);
      ctx.fillStyle = '#fffdf5';
      ctx.fill();
    }
  }

  // Center Rank label (>= 8px readability floor)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isMax ? '#fff4cc' : 'rgba(255, 248, 236, 0.72)';
  ctx.font = '900 10px sans-serif';
  ctx.fillText(isMax ? '★ MAX' : `★ Lv.${rankLevel}`, 0, 2);

  if (tableBondStacks > 0) {
    ctx.fillStyle = '#ff99c8';
    ctx.font = 'bold 8px sans-serif';
    ctx.fillText(`羁绊+${tableBondStacks * 8}%`, 0, 14);
  } else {
    ctx.fillStyle = 'rgba(255, 248, 236, 0.34)';
    ctx.font = 'bold 8px sans-serif';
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
  const rivet = getTableRivetColors(artTheme);
  const theme = getTableThemeColors(tableNumber);

  if (visual.lit || isOverdrive || visual.pulse > 0.05) {
    drawAdditiveGlow(
      ctx,
      glowCache,
      cx,
      cy,
      isOverdrive ? '#ffbe55' : theme.primary,
      19,
      Math.min(0.65, (isOverdrive ? 0.36 : 0.2) + visual.pulse * 0.35),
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

  // 4. Dual side metallic mounting bracket posts (antique bronze rivets on Table 4)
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
      isOverdrive ? '#ffbe55' : rivet.light,
      rivet.dark,
      rivet.highlight,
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
