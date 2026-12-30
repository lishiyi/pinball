import type { TableNumber } from '../../../data/biomes';
import {
  BALLISTA_GLOBAL_COOLDOWN_SECONDS,
  BALLISTA_MAX_AIM_SECONDS,
  isUpperBallistaReady,
  type UpperBallistaDef,
  type UpperBallistaState,
} from '../../upperBallista';
import type { UpperSaucerDef, UpperSaucerState } from '../../upperSaucer';
import { drawAdditiveGlow, type OffscreenGlowCache } from '../offscreenCache';
import {
  drawMetalRivet,
  drawPrismLensTexture,
  drawSolidProgressArc,
  getTableArtTheme,
  getTableRivetColors,
  hexToRgba,
} from '../playfieldInserts';

interface UpperGimmickPalette {
  readonly dark: string;
  readonly mid: string;
  readonly light: string;
  readonly rim: string;
  readonly accent: string;
  readonly accentBright: string;
  readonly bowWood: string;
  readonly stringColor: string;
  readonly wellFloor: string;
}

function getUpperGimmickPalette(tableNumber: TableNumber): UpperGimmickPalette {
  if (tableNumber === 2) {
    // Table 2: Titanium silver + crystal cyan/pink
    return {
      dark: '#384a60',
      mid: '#8ea4be',
      light: '#e4f0fc',
      rim: '#1a2433',
      accent: '#6ec8ff',
      accentBright: '#d6f4ff',
      bowWood: '#4f7ea8',
      stringColor: '#d9f6ff',
      wellFloor: '#142033',
    };
  }
  if (tableNumber === 3) {
    // Table 3: Gilded astrolabe brass + starlight violet
    return {
      dark: '#574018',
      mid: '#c69d46',
      light: '#fff0b8',
      rim: '#2b1e0a',
      accent: '#d6a4ff',
      accentBright: '#fff2be',
      bowWood: '#7a52a8',
      stringColor: '#ffe79e',
      wellFloor: '#1c1530',
    };
  }
  if (tableNumber === 4) {
    // Table 4: Forged carbon steel (#4a4e57) + antique bronze rivets (#d97736) + molten orange
    return {
      dark: '#22252b',
      mid: '#4a4e57',
      light: '#6b707c',
      rim: '#111318',
      accent: '#ff8c2e',
      accentBright: '#ffd166',
      bowWood: '#6e3418',
      stringColor: '#ffd166',
      wellFloor: '#1a1110',
    };
  }
  // Table 1: Antique bronze + forest vine wood
  return {
    dark: '#4a3119',
    mid: '#9e7242',
    light: '#f3d29b',
    rim: '#241509',
    accent: '#5bd1a4',
    accentBright: '#ffbe55',
    bowWood: '#6b4623',
    stringColor: '#f7e5b7',
    wellFloor: '#18241d',
  };
}

/**
 * Offscreen-baked static wall mounting plate, curved azimuth rail slot, and rivets
 * for the Upper Sweeping Ballista. Zero shadowBlur / ctx.filter / setLineDash.
 */
export function renderUpperBallistaStatic(
  ctx: CanvasRenderingContext2D,
  def: UpperBallistaDef,
  tableNumber: TableNumber,
): void {
  const pal = getUpperGimmickPalette(tableNumber);
  const rivet = getTableRivetColors(getTableArtTheme(tableNumber));
  const { pos, sweepMinAngle, sweepMaxAngle, side } = def;
  const wallX = side === 'right' ? pos.x + 17.5 : pos.x - 17.5;
  const railR = 17.5;

  ctx.save();
  ctx.lineCap = 'round';

  // 1. Recessed azimuth swing rail trough (top-left 35 deg light -> lower-right highlight lip)
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, railR, sweepMinAngle, sweepMaxAngle);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.56)';
  ctx.lineWidth = 5.4;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(pos.x + 0.6, pos.y + 0.8, railR, sweepMinAngle, sweepMaxAngle);
  ctx.strokeStyle = 'rgba(255, 248, 232, 0.22)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(pos.x, pos.y, railR, sweepMinAngle, sweepMaxAngle);
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // 2. Wall-embedded beveled mounting flange flush against outer cabinet wall
  const flangeX = side === 'right' ? pos.x + 4 : wallX;
  const flangeW = Math.abs(wallX - (side === 'right' ? pos.x + 4 : pos.x - 4));
  const flangeH = 38;
  const flangeY = pos.y - flangeH * 0.5;

  // Drop contact shadow (bottom-right)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.roundRect(flangeX + 1.5, flangeY + 2.2, flangeW, flangeH, 4);
  ctx.fill();

  const plateGrad = ctx.createLinearGradient(
    flangeX,
    flangeY,
    flangeX + flangeW,
    flangeY + flangeH,
  );
  plateGrad.addColorStop(0, pal.light);
  plateGrad.addColorStop(0.45, pal.mid);
  plateGrad.addColorStop(1, pal.dark);
  ctx.fillStyle = plateGrad;
  ctx.beginPath();
  ctx.roundRect(flangeX, flangeY, flangeW, flangeH, 4);
  ctx.fill();
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // 4 metallic mounting rivets (antique bronze on Table 4)
  const rivetOuterX = side === 'right' ? pos.x + 13.8 : pos.x - 13.8;
  const rivetInnerX = side === 'right' ? pos.x + 8.4 : pos.x - 8.4;
  drawMetalRivet(ctx, rivetOuterX, pos.y - 13.5, 1.75, rivet.light, rivet.dark, rivet.highlight);
  drawMetalRivet(ctx, rivetOuterX, pos.y + 13.5, 1.75, rivet.light, rivet.dark, rivet.highlight);
  drawMetalRivet(ctx, rivetInnerX, pos.y - 11.5, 1.45, rivet.light, rivet.dark, rivet.highlight);
  drawMetalRivet(ctx, rivetInnerX, pos.y + 11.5, 1.45, rivet.light, rivet.dark, rivet.highlight);

  // 3. Recessed circular turret socket under breech pivot
  ctx.beginPath();
  ctx.arc(pos.x + 1.2, pos.y + 1.8, 12.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.fill();

  const sockGrad = ctx.createRadialGradient(pos.x - 3, pos.y - 3, 2, pos.x, pos.y, 12);
  sockGrad.addColorStop(0, pal.mid);
  sockGrad.addColorStop(0.65, pal.dark);
  sockGrad.addColorStop(1, pal.rim);
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, 12, 0, Math.PI * 2);
  ctx.fillStyle = sockGrad;
  ctx.fill();
  ctx.strokeStyle = hexToRgba(pal.light, 0.45);
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Inner dark pocket where pinball seats
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, 7.2, 0, Math.PI * 2);
  ctx.fillStyle = pal.wellFloor;
  ctx.fill();

  ctx.restore();
}

/**
 * Dynamic 2.5D rotating Sweeping Ballista: bow arms, drawn string with recoil snap,
 * non-dashed solid micro-triangle aiming guide, solid countdown arc, and restrained additive glow.
 */
export function renderUpperBallistaDynamic(
  ctx: CanvasRenderingContext2D,
  def: UpperBallistaDef,
  state: UpperBallistaState,
  elapsedSeconds: number,
  tableNumber: TableNumber,
  glowCache: OffscreenGlowCache,
  sampleIncandescent?: (id: string, target: number) => number,
): void {
  const pal = getUpperGimmickPalette(tableNumber);
  const rivet = getTableRivetColors(getTableArtTheme(tableNumber));
  const { pos, side } = def;
  const loaded = state.capturedBallId !== null;
  const ready = isUpperBallistaReady(state);
  const coolingDown = !loaded && !state.sleeping && state.globalCooldown > 0;
  const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 7.5);
  const readyPulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 3.4);
  const recoilPx = state.recoilAnim * 4.5;
  const targetGlow = loaded
    ? 0.8 + pulse * 0.2
    : state.recoilAnim > 0.05
      ? state.recoilAnim
      : ready
        ? 0.34 + readyPulse * 0.16
        : 0;
  const breechGlow = sampleIncandescent
    ? sampleIncandescent('upper-ballista-breech', targetGlow)
    : targetGlow;

  // 1. Subtle additive glow under loaded or ready breech (Glow Sprite Cache, zero shadowBlur)
  if (breechGlow > 0.06) {
    drawAdditiveGlow(
      ctx,
      glowCache,
      loaded ? pos.x : pos.x + Math.cos(state.angle) * (ready ? 6 : 14),
      loaded ? pos.y : pos.y + Math.sin(state.angle) * (ready ? 6 : 14),
      loaded || ready ? pal.accent : pal.accentBright,
      loaded ? 44 : ready ? 30 : 40,
      Math.min(0.58, breechGlow * (loaded ? 0.48 : ready ? 0.36 : 0.55)),
    );
  }

  ctx.save();
  ctx.translate(pos.x, pos.y);

  // 2. Solid countdown ring when aiming, ready jewel ring when armed, or dim recharge arc on global CD
  if (loaded) {
    const remaining = Math.max(0, Math.min(1, 1 - state.aimTimer / BALLISTA_MAX_AIM_SECONDS));
    const arcColor = remaining < 0.28 ? '#ffbe55' : pal.accentBright;
    drawSolidProgressArc(ctx, 0, 0, 14.8, remaining, arcColor, 2.4, 'rgba(10, 8, 12, 0.84)', 3.8);
  } else if (coolingDown) {
    const recharge = Math.max(
      0,
      Math.min(1, 1 - state.globalCooldown / BALLISTA_GLOBAL_COOLDOWN_SECONDS),
    );
    drawSolidProgressArc(
      ctx,
      0,
      0,
      14.4,
      recharge,
      hexToRgba(pal.accent, 0.42),
      1.7,
      'rgba(10, 8, 12, 0.62)',
      2.8,
    );
  }

  // 2b. Mount status lamp on flange: bright lit jewel when ready/loaded, dark frosted when cooling/sleeping
  const lampX = side === 'right' ? 11.2 : -11.2;
  ctx.beginPath();
  ctx.arc(lampX, 0, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = '#120d18';
  ctx.fill();
  ctx.strokeStyle =
    ready || loaded ? hexToRgba(pal.accentBright, 0.85) : 'rgba(120, 120, 138, 0.35)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(lampX, 0, 2.4, 0, Math.PI * 2);
  if (loaded || ready) {
    ctx.fillStyle = loaded ? pal.accentBright : pal.accent;
  } else {
    ctx.fillStyle = 'rgba(42, 38, 52, 0.72)';
  }
  ctx.fill();

  // 3. Bottom-right world-space contact shadow for rotating turret body (projected BEFORE rotate for unified 35 deg light)
  ctx.save();
  ctx.translate(1.8, 2.6);
  ctx.rotate(state.angle);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.beginPath();
  ctx.roundRect(-10 - recoilPx, -4.4, 24, 8.8, 3);
  ctx.fill();
  ctx.restore();

  ctx.rotate(state.angle);

  // 4. Aiming guidance while loaded: translucent cone + 3 solid tapering micro-triangles (ZERO setLineDash!)
  if (loaded) {
    const coneGrad = ctx.createLinearGradient(14, 0, 118, 0);
    coneGrad.addColorStop(0, hexToRgba(pal.accentBright, 0.26));
    coneGrad.addColorStop(0.65, hexToRgba(pal.accent, 0.11));
    coneGrad.addColorStop(1, hexToRgba(pal.accent, 0));
    ctx.beginPath();
    ctx.moveTo(14, -3.5);
    ctx.lineTo(116, -15);
    ctx.lineTo(116, 15);
    ctx.lineTo(14, 3.5);
    ctx.closePath();
    ctx.fillStyle = coneGrad;
    ctx.fill();

    // 3 solid gliding micro-triangles fading cleanly with distance
    const glide = (elapsedSeconds * 1.9) % 1;
    for (let i = 0; i < 3; i += 1) {
      const dist = 26 + i * 26 + glide * 10;
      const alpha = Math.max(0.16, 0.88 - i * 0.24 - glide * 0.12);
      const halfW = 4.6 - i * 0.75;
      const triLen = 7.4 - i * 1.0;
      ctx.beginPath();
      ctx.moveTo(dist + triLen * 0.65, 0);
      ctx.lineTo(dist - triLen * 0.45, -halfW);
      ctx.lineTo(dist - triLen * 0.45, halfW);
      ctx.closePath();
      ctx.fillStyle = hexToRgba(pal.accentBright, alpha);
      ctx.fill();
      ctx.strokeStyle = `rgba(10, 8, 12, ${(alpha * 0.55).toFixed(3)})`;
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
  }

  // 5. Twin bowed ballista prod arms
  const armFlex = loaded ? -2.2 : recoilPx * 0.9;
  ctx.lineCap = 'round';
  for (const sign of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(5 - recoilPx, sign * 3.2);
    ctx.quadraticCurveTo(8 - recoilPx, sign * 11.5, 1.5 + armFlex - recoilPx, sign * 16.2);
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = 4.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(5 - recoilPx, sign * 3.2);
    ctx.quadraticCurveTo(8 - recoilPx, sign * 11.5, 1.5 + armFlex - recoilPx, sign * 16.2);
    ctx.strokeStyle = pal.bowWood;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(4.6 - recoilPx, sign * 3.8);
    ctx.quadraticCurveTo(7.4 - recoilPx, sign * 11.2, 1.8 + armFlex - recoilPx, sign * 15.6);
    ctx.strokeStyle = hexToRgba(pal.light, 0.65);
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }

  // 6. Taut bowstring (pulled back behind breech when loaded, snapping forward on recoil)
  const stringMidX = loaded ? -8.2 : 2.2 - recoilPx * 0.6;
  ctx.beginPath();
  ctx.moveTo(1.5 + armFlex - recoilPx, -15.8);
  ctx.lineTo(stringMidX, 0);
  ctx.lineTo(1.5 + armFlex - recoilPx, 15.8);
  ctx.strokeStyle = loaded ? pal.accentBright : pal.stringColor;
  ctx.lineWidth = loaded ? 1.55 : 1.15;
  ctx.stroke();

  // 7. Central metallic stock / barrel rail with 3D bevel highlight
  const stockGrad = ctx.createLinearGradient(0, -4.5, 0, 4.5);
  stockGrad.addColorStop(0, pal.light);
  stockGrad.addColorStop(0.5, pal.mid);
  stockGrad.addColorStop(1, pal.dark);
  ctx.beginPath();
  ctx.roundRect(-10.5 - recoilPx, -4.2, 24.5, 8.4, 3);
  ctx.fillStyle = stockGrad;
  ctx.fill();
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Recessed launch groove along barrel top
  ctx.beginPath();
  ctx.roundRect(-7 - recoilPx, -1.6, 19, 3.2, 1.4);
  ctx.fillStyle = loaded
    ? hexToRgba(pal.accent, 0.72)
    : ready
      ? hexToRgba(pal.accent, 0.34)
      : pal.wellFloor;
  ctx.fill();

  // Pivot cap rivet (antique bronze on Table 4)
  drawMetalRivet(ctx, -1 - recoilPx * 0.4, 0, 2.6, rivet.light, rivet.dark, rivet.highlight);

  ctx.restore();
}

/**
 * Offscreen-baked static recessed crater, chamfered metallic lip, and 4 mechanical claw
 * housings for the upgraded Upper Kickout Saucer at (166, 210).
 * Zero shadowBlur / ctx.filter / setLineDash.
 */
export function renderUpperSaucerStatic(
  ctx: CanvasRenderingContext2D,
  def: UpperSaucerDef,
  tableNumber: TableNumber,
): void {
  const pal = getUpperGimmickPalette(tableNumber);
  const rivet = getTableRivetColors(getTableArtTheme(tableNumber));
  const { pos, outerRadius, scoopRadius, ejectAngles } = def;

  ctx.save();
  ctx.translate(pos.x, pos.y);

  // 1. Subtle outer directional exit lane ticks pointing toward the two safe eject angles
  for (let i = 0; i < ejectAngles.length; i += 1) {
    const a = ejectAngles[i]!;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(outerRadius + 6.5, 0);
    ctx.lineTo(outerRadius + 2.0, -3.2);
    ctx.lineTo(outerRadius + 2.0, 3.2);
    ctx.closePath();
    ctx.fillStyle = hexToRgba(pal.accent, 0.42);
    ctx.fill();
    ctx.restore();
  }

  // 2. Outer beveled metallic rim with top-left catch-light & bottom-right contact shadow
  ctx.beginPath();
  ctx.arc(1.2, 1.8, outerRadius + 1.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.fill();

  const rimGrad = ctx.createLinearGradient(-outerRadius, -outerRadius, outerRadius, outerRadius);
  rimGrad.addColorStop(0, pal.light);
  rimGrad.addColorStop(0.5, pal.mid);
  rimGrad.addColorStop(1, pal.dark);
  ctx.beginPath();
  ctx.arc(0, 0, outerRadius + 1.0, 0, Math.PI * 2);
  ctx.fillStyle = rimGrad;
  ctx.fill();
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // 3. Recessed chamfered inner saucer pit
  const wellGrad = ctx.createRadialGradient(2.5, 3.0, 2, 0, 0, outerRadius - 2.2);
  wellGrad.addColorStop(0, pal.wellFloor);
  wellGrad.addColorStop(0.7, '#090b10');
  wellGrad.addColorStop(1, pal.dark);
  ctx.beginPath();
  ctx.arc(0, 0, outerRadius - 2.2, 0, Math.PI * 2);
  ctx.fillStyle = wellGrad;
  ctx.fill();

  // Inner scoop threshold ring (scoopRadius ~ 14.5)
  ctx.beginPath();
  ctx.arc(0, 0, scoopRadius, 0, Math.PI * 2);
  ctx.strokeStyle = hexToRgba(pal.accent, 0.34);
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // 4 embedded mechanical claw pocket slots at 45/135/225/315 deg
  for (let i = 0; i < 4; i += 1) {
    ctx.save();
    ctx.rotate(Math.PI * 0.25 + i * Math.PI * 0.5);
    ctx.beginPath();
    ctx.roundRect(scoopRadius - 1.5, -3.2, outerRadius - scoopRadius + 2.5, 6.4, 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fill();
    ctx.strokeStyle = hexToRgba(pal.light, 0.22);
    ctx.lineWidth = 0.7;
    ctx.stroke();
    drawMetalRivet(ctx, outerRadius - 0.5, 0, 1.35, rivet.light, rivet.dark, rivet.highlight);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Dynamic Upper Kickout Saucer layer:
 * - Idle subtle energy core pulse
 * - 0.40s capture hold: converging 4-claw clamp animation, solid charge ring, additive bright core
 * - Eject burst: dual concentric theme-colored ripples & sharp directional exit sparks
 * Zero shadowBlur / ctx.filter / setLineDash.
 */
export function renderUpperSaucerDynamic(
  ctx: CanvasRenderingContext2D,
  def: UpperSaucerDef,
  state: UpperSaucerState,
  elapsedSeconds: number,
  tableNumber: TableNumber,
  glowCache: OffscreenGlowCache,
): void {
  const pal = getUpperGimmickPalette(tableNumber);
  const { pos, outerRadius, scoopRadius, holdSeconds } = def;
  const capturing = state.capturedBallId !== null;
  const holdProgress = capturing
    ? Math.max(0, Math.min(1, 1 - state.holdTimer / Math.max(1e-4, holdSeconds)))
    : 0;
  const idlePulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 3.8);

  // 1. Additive Glow Sprite core (brighter while charging or kicking)
  const glowRadius = capturing ? 44 + holdProgress * 18 : state.kickAnim > 0 ? 54 : 30;
  const glowAlpha = capturing
    ? 0.36 + holdProgress * 0.34
    : state.kickAnim > 0
      ? state.kickAnim * 0.55
      : 0.14 + idlePulse * 0.08;
  drawAdditiveGlow(
    ctx,
    glowCache,
    pos.x,
    pos.y,
    capturing || state.kickAnim > 0 ? pal.accentBright : pal.accent,
    glowRadius,
    glowAlpha,
  );

  ctx.save();
  ctx.translate(pos.x, pos.y);

  // 2. Center embedded backlit energy lens with prism ribs inside recessed scoop
  const coreR = capturing ? 6.8 + holdProgress * 4.2 : 5.8 + idlePulse * 1.1;
  const lensLevel = capturing ? 0.58 + holdProgress * 0.42 : 0.24 + idlePulse * 0.16;
  const lensColor = capturing ? pal.accentBright : pal.accent;
  ctx.beginPath();
  ctx.arc(0, 0, coreR + 0.8, 0, Math.PI * 2);
  ctx.fillStyle = '#090b10';
  ctx.fill();

  const coreGrad = ctx.createRadialGradient(-coreR * 0.2, -coreR * 0.22, 0.5, 0, 0, coreR);
  coreGrad.addColorStop(0, '#fffdf5');
  coreGrad.addColorStop(0.38, hexToRgba(lensColor, Math.min(1, lensLevel + 0.25)));
  coreGrad.addColorStop(1, hexToRgba(pal.accent, lensLevel * 0.55));
  ctx.beginPath();
  ctx.arc(0, 0, coreR, 0, Math.PI * 2);
  ctx.fillStyle = coreGrad;
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(1.5, coreR - 0.5), 0, Math.PI * 2);
  ctx.clip();
  drawPrismLensTexture(ctx, coreR, lensColor, lensLevel, 6);
  ctx.restore();

  // 3. 4 mechanical claws converging smoothly during 0.40s capture hold
  const clampTravel = capturing ? holdProgress * 5.8 : state.kickAnim * -2.0;
  for (let i = 0; i < 4; i += 1) {
    ctx.save();
    ctx.rotate(Math.PI * 0.25 + i * Math.PI * 0.5);
    const tipX = scoopRadius - 1.2 - clampTravel;
    const baseX = outerRadius - 0.8 - clampTravel * 0.35;
    ctx.beginPath();
    ctx.moveTo(baseX, -2.5);
    ctx.lineTo(tipX, -1.1);
    ctx.lineTo(tipX, 1.1);
    ctx.lineTo(baseX, 2.5);
    ctx.closePath();
    ctx.fillStyle = capturing ? pal.accentBright : pal.light;
    ctx.fill();
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = 0.85;
    ctx.stroke();

    // Top-left 1px metallic specular ridge along claw spine
    ctx.beginPath();
    ctx.moveTo(baseX - 0.8, -1.2);
    ctx.lineTo(tipX + 0.8, -0.5);
    ctx.strokeStyle = 'rgba(255, 252, 240, 0.72)';
    ctx.lineWidth = 0.75;
    ctx.stroke();
    ctx.restore();
  }

  // 4. Solid charging progress ring around saucer rim during 0.40s hold
  if (capturing) {
    drawSolidProgressArc(
      ctx,
      0,
      0,
      outerRadius + 3.4,
      holdProgress,
      pal.accentBright,
      2.6,
      'rgba(10, 8, 12, 0.84)',
      4.0,
    );
  }

  // 5. Eject shockwave dual concentric ripples + sharp directional spark streaks on kickAnim
  if (state.kickAnim > 0.02) {
    const t = 1 - state.kickAnim;
    const waveR1 = scoopRadius + t * 34;
    const waveR2 = scoopRadius + Math.max(0, t - 0.14) * 24;
    ctx.beginPath();
    ctx.arc(0, 0, waveR1, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba(pal.accentBright, state.kickAnim * 0.84);
    ctx.lineWidth = 1.6 + state.kickAnim * 2.0;
    ctx.stroke();

    if (t > 0.14) {
      ctx.beginPath();
      ctx.arc(0, 0, waveR2, 0, Math.PI * 2);
      ctx.strokeStyle = hexToRgba(pal.accent, state.kickAnim * 0.62);
      ctx.lineWidth = 1.2 + state.kickAnim * 1.1;
      ctx.stroke();
    }

    // Sharp directional exit spark streaks along lastEjectAngle
    ctx.lineCap = 'round';
    for (let s = -2; s <= 2; s += 1) {
      const a = state.lastEjectAngle + s * 0.17;
      const dist = scoopRadius + 6 + t * (28 + (s % 2 === 0 ? 6 : 0));
      const len = 5.5 + state.kickAnim * 5.0;
      const c = Math.cos(a);
      const sn = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(c * dist, sn * dist);
      ctx.lineTo(c * (dist + len), sn * (dist + len));
      ctx.strokeStyle = hexToRgba(s === 0 ? '#fff9e6' : pal.accentBright, state.kickAnim * 0.92);
      ctx.lineWidth = s === 0 ? 2.1 : 1.45;
      ctx.stroke();
    }
  }

  ctx.restore();
}
