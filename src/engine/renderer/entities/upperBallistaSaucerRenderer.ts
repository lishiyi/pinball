import type { TableNumber } from '../../../data/biomes';
import {
  BALLISTA_GLOBAL_COOLDOWN_SECONDS,
  BALLISTA_LOAD_SECONDS,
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
  readonly bowHighlight: string;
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
      bowHighlight: '#c6e8ff',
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
      bowHighlight: '#f5d8ff',
      stringColor: '#ffe79e',
      wellFloor: '#1c1530',
    };
  }
  if (tableNumber === 4) {
    // Table 4: Forged carbon steel (#22252b–#4a4e57) + antique bronze rivets (#d97736) + molten orange/gold
    return {
      dark: '#22252b',
      mid: '#4a4e57',
      light: '#767d8c',
      rim: '#111318',
      accent: '#ff8c2e',
      accentBright: '#ffd166',
      bowWood: '#3a3e48',
      bowHighlight: '#d97736',
      stringColor: '#ffd166',
      wellFloor: '#161213',
    };
  }
  if (tableNumber === 5) {
    // Table 5 (Shadow Belfry): Dark-moon obsidian silver + antique purple-gold
    return {
      dark: '#1d202e',
      mid: '#626c84',
      light: '#cfd6e6',
      rim: '#0e1018',
      accent: '#a879e6',
      accentBright: '#d6b26e',
      bowWood: '#34294a',
      bowHighlight: '#d6b26e',
      stringColor: '#e8eeff',
      wellFloor: '#10121e',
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
    bowHighlight: '#e8c48b',
    stringColor: '#f7e5b7',
    wellFloor: '#18241d',
  };
}

/**
 * Offscreen-baked static wall mounting flange, recessed circular turntable with 4 rivets,
 * and restrained embedded metallic azimuth scale slot (solid groove + graduation notches).
 * Zero shadowBlur / ctx.filter / setLineDash.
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
  const railR = 18.2;

  ctx.save();
  ctx.lineCap = 'round';

  // 1. Restrained embedded metallic azimuth scale groove (solid recessed channel, ZERO setLineDash)
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, railR, sweepMinAngle, sweepMaxAngle);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.lineWidth = 5.4;
  ctx.stroke();

  // Lower-right catch-light rim along milled azimuth slot
  ctx.beginPath();
  ctx.arc(pos.x + 0.65, pos.y + 0.85, railR, sweepMinAngle, sweepMaxAngle);
  ctx.strokeStyle = 'rgba(255, 248, 232, 0.22)';
  ctx.lineWidth = 1.05;
  ctx.stroke();

  // Recessed metallic guide track core
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, railR, sweepMinAngle, sweepMaxAngle);
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Solid engraved graduation micro-ticks along azimuth arc (end stops + midpoint + intermediate ticks)
  const tickCount = 7;
  for (let i = 0; i < tickCount; i += 1) {
    const frac = i / (tickCount - 1);
    const a = sweepMinAngle + (sweepMaxAngle - sweepMinAngle) * frac;
    const isMajor = i === 0 || i === tickCount - 1 || i === 3;
    const r0 = railR - (isMajor ? 2.6 : 1.7);
    const r1 = railR + (isMajor ? 2.6 : 1.7);
    ctx.beginPath();
    ctx.moveTo(pos.x + Math.cos(a) * r0, pos.y + Math.sin(a) * r0);
    ctx.lineTo(pos.x + Math.cos(a) * r1, pos.y + Math.sin(a) * r1);
    ctx.strokeStyle = isMajor ? hexToRgba(pal.light, 0.62) : hexToRgba(pal.light, 0.34);
    ctx.lineWidth = isMajor ? 1.15 : 0.8;
    ctx.stroke();
  }

  // 2. Wall-embedded beveled mounting flange flush against outer cabinet wall
  const flangeX = side === 'right' ? pos.x + 3.5 : wallX;
  const flangeW = Math.abs(wallX - (side === 'right' ? pos.x + 3.5 : pos.x - 3.5));
  const flangeH = 38;
  const flangeY = pos.y - flangeH * 0.5;

  // Grounded bottom-right contact shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.46)';
  ctx.beginPath();
  ctx.roundRect(flangeX + 1.6, flangeY + 2.4, flangeW, flangeH, 4);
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
  ctx.lineWidth = 1.15;
  ctx.stroke();

  // Top-left bevel catch-light along wall flange
  ctx.beginPath();
  ctx.moveTo(flangeX + 2, flangeY + 1.3);
  ctx.lineTo(flangeX + flangeW - 2, flangeY + 1.3);
  ctx.strokeStyle = 'rgba(255, 250, 238, 0.38)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // 3. Recessed circular metallic turntable base under breech pivot + bottom-right contact shadow
  ctx.beginPath();
  ctx.arc(pos.x + 1.5, pos.y + 2.2, 13.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
  ctx.fill();

  const sockGrad = ctx.createLinearGradient(pos.x - 13, pos.y - 13, pos.x + 13, pos.y + 13);
  sockGrad.addColorStop(0, pal.light);
  sockGrad.addColorStop(0.42, pal.mid);
  sockGrad.addColorStop(0.82, pal.dark);
  sockGrad.addColorStop(1, pal.rim);
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, 12.8, 0, Math.PI * 2);
  ctx.fillStyle = sockGrad;
  ctx.fill();
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Crisp top-left 35° specular crescent on turntable rim
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, 11.7, Math.PI * 0.94, Math.PI * 1.58);
  ctx.strokeStyle = 'rgba(255, 252, 240, 0.56)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Inner dark recessed breech seat where pinball nests
  const wellGrad = ctx.createRadialGradient(pos.x + 1.4, pos.y + 1.6, 1, pos.x, pos.y, 8.2);
  wellGrad.addColorStop(0, '#08090d');
  wellGrad.addColorStop(0.75, pal.wellFloor);
  wellGrad.addColorStop(1, pal.dark);
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, 8.0, 0, Math.PI * 2);
  ctx.fillStyle = wellGrad;
  ctx.fill();
  ctx.strokeStyle = hexToRgba(pal.light, 0.28);
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // 4 domed metallic mounting rivets around turntable & flange (antique bronze on Table 4)
  const rivetOuterX = side === 'right' ? pos.x + 13.4 : pos.x - 13.4;
  const rivetTurretX = side === 'right' ? pos.x - 6.8 : pos.x + 6.8;
  drawMetalRivet(ctx, rivetOuterX, pos.y - 13.2, 1.7, rivet.light, rivet.dark, rivet.highlight);
  drawMetalRivet(ctx, rivetOuterX, pos.y + 13.2, 1.7, rivet.light, rivet.dark, rivet.highlight);
  drawMetalRivet(ctx, rivetTurretX, pos.y - 8.4, 1.35, rivet.light, rivet.dark, rivet.highlight);
  drawMetalRivet(ctx, rivetTurretX, pos.y + 8.4, 1.35, rivet.light, rivet.dark, rivet.highlight);

  ctx.restore();
}

/**
 * Dynamic 2.5D rotating mechanical Sweeping Ballista:
 * - Twin-rail beveled crossbow stock + front anti-slip stirrup yoke + rear trigger latch
 * - Deformable recurve bow limbs with metallic tip nocks bending smoothly with load/aim draw progress
 * - Taut V-shaped bowstring pulling behind captured pinball + translucent glowing Energy Bolt Head ahead of ball
 * - Short recoil kickback, limb snap, vibrating bowstring & crisp muzzle flash on release
 * - 4 tapering glowing aiming chevrons (ZERO setLineDash) + deep-charcoal backed solid auto-fire countdown arc
 * Zero shadowBlur / ctx.filter / setLineDash.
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
  const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 7.8);
  const readyPulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 3.4);

  // Smooth visual draw kinematics (purely cosmetic, zero physics/timing changes)
  const loadFrac = loaded
    ? 1 - Math.max(0, Math.min(1, state.loadTimer / Math.max(1e-4, BALLISTA_LOAD_SECONDS)))
    : 0;
  const aimRemaining = loaded
    ? Math.max(0, Math.min(1, 1 - state.aimTimer / Math.max(1e-4, BALLISTA_MAX_AIM_SECONDS)))
    : 0;
  const easeDraw = 1 - (1 - loadFrac) * (1 - loadFrac);
  const tensionTremor =
    loaded && aimRemaining < 0.35 ? Math.sin(elapsedSeconds * 48) * 0.045 * (1 - aimRemaining) : 0;
  const drawT = loaded ? Math.min(1.06, 0.28 + 0.72 * easeDraw + tensionTremor) : 0;

  const recoilSnap = Math.max(0, Math.min(1, state.recoilAnim));
  const recoilPx = recoilSnap * 5.2;
  const stringVib =
    !loaded && recoilSnap > 0.04 ? Math.sin(elapsedSeconds * 115) * recoilSnap * 3.2 : 0;

  const targetGlow = loaded
    ? 0.82 + pulse * 0.18
    : recoilSnap > 0.05
      ? recoilSnap
      : ready
        ? 0.32 + readyPulse * 0.16
        : 0;
  const breechGlow = sampleIncandescent
    ? sampleIncandescent('upper-ballista-breech', targetGlow)
    : targetGlow;

  const cosA = Math.cos(state.angle);
  const sinA = Math.sin(state.angle);

  // 1. Restrained additive Glow Sprite Cache bloom (breech + loaded bolt tip / firing muzzle flash)
  if (breechGlow > 0.06) {
    drawAdditiveGlow(
      ctx,
      glowCache,
      loaded ? pos.x + cosA * 14 : pos.x + cosA * (recoilSnap > 0.1 ? 16 : 5),
      loaded ? pos.y + sinA * 14 : pos.y + sinA * (recoilSnap > 0.1 ? 16 : 5),
      loaded || recoilSnap > 0.1 ? pal.accentBright : pal.accent,
      loaded ? 34 : recoilSnap > 0.1 ? 42 : 26,
      Math.min(0.56, breechGlow * (loaded ? 0.44 : recoilSnap > 0.1 ? 0.56 : 0.32)),
    );
  }

  ctx.save();
  ctx.translate(pos.x, pos.y);

  // 2. High-contrast deep-charcoal backed solid auto-fire countdown arc on turntable outer rim
  if (loaded) {
    const arcColor =
      aimRemaining < 0.28 ? (tableNumber === 4 ? '#ff8c2e' : '#ffbe55') : pal.accentBright;
    drawSolidProgressArc(
      ctx,
      0,
      0,
      15.2,
      aimRemaining,
      arcColor,
      2.6,
      'rgba(10, 8, 12, 0.88)',
      4.2,
    );
  } else if (coolingDown) {
    const recharge = Math.max(
      0,
      Math.min(1, 1 - state.globalCooldown / BALLISTA_GLOBAL_COOLDOWN_SECONDS),
    );
    drawSolidProgressArc(
      ctx,
      0,
      0,
      14.8,
      recharge,
      hexToRgba(pal.accent, 0.48),
      1.7,
      'rgba(10, 8, 12, 0.68)',
      3.0,
    );
  }

  // 2b. Flange status jewel lamp: lit bright when ready/loaded, dark frosted when cooling/sleeping
  const lampX = side === 'right' ? 11.4 : -11.4;
  ctx.beginPath();
  ctx.arc(lampX, 0, 3.4, 0, Math.PI * 2);
  ctx.fillStyle = '#0e0f14';
  ctx.fill();
  ctx.strokeStyle =
    ready || loaded ? hexToRgba(pal.accentBright, 0.84) : 'rgba(120, 124, 138, 0.34)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(lampX, 0, 2.25, 0, Math.PI * 2);
  ctx.fillStyle = loaded ? pal.accentBright : ready ? pal.accent : 'rgba(42, 42, 52, 0.72)';
  ctx.fill();

  // Dynamic limb geometry shared by shadow pass and foreground render
  const limbFlex = loaded ? -drawT * 5.2 : recoilSnap * 2.8;
  const tipX = 2.4 + limbFlex - recoilPx;
  const tipY = 17.0 - drawT * 1.3;
  const yokeX = 8.4 - recoilPx;

  // 3. World-space bottom-right contact shadow for stock + recurve limbs (projected BEFORE rotate)
  ctx.save();
  ctx.translate(2.0, 2.9);
  ctx.rotate(state.angle);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.roundRect(-12.5 - recoilPx, -4.8, 28.5, 9.6, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.lineWidth = 4.4;
  ctx.lineCap = 'round';
  for (const sign of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(yokeX, sign * 3.8);
    ctx.bezierCurveTo(yokeX + 4.4, sign * 9.5, tipX + 4.8, sign * (tipY - 2.6), tipX, sign * tipY);
    ctx.stroke();
  }
  ctx.restore();

  ctx.rotate(state.angle);

  // 4. High-readability aiming guidance when loaded: 4 tapering fading glowing Chevron arrowheads (ZERO setLineDash!)
  if (loaded) {
    const glide = (elapsedSeconds * 2.15) % 1;
    ctx.lineJoin = 'round';
    for (let i = 0; i < 4; i += 1) {
      const dist = 32 + i * 20 + glide * 10;
      const fade = Math.max(0.18, 0.94 - i * 0.2 - glide * 0.1);
      const halfW = 5.0 - i * 0.72;
      const len = 7.4 - i * 0.95;
      const waist = 3.8 - i * 0.48;

      // Crisp tapering glowing chevron arrowhead (>>>) that never blocks enemy crimson charge bars
      ctx.beginPath();
      ctx.moveTo(dist + len * 0.65, 0);
      ctx.lineTo(dist - len * 0.35, -halfW);
      ctx.lineTo(dist - len * 0.35 - waist, -halfW * 0.86);
      ctx.lineTo(dist + len * 0.65 - waist - 0.9, 0);
      ctx.lineTo(dist - len * 0.35 - waist, halfW * 0.86);
      ctx.lineTo(dist - len * 0.35, halfW);
      ctx.closePath();
      ctx.fillStyle = hexToRgba(i === 0 ? '#fff9dc' : pal.accentBright, fade);
      ctx.fill();
      ctx.strokeStyle = `rgba(10, 9, 13, ${(fade * 0.76).toFixed(3)})`;
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }
  }

  // 5. Front anti-slip metallic crossbow stirrup loop (前端防滑弩镫) ahead of bow yoke
  ctx.save();
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(12.2 - recoilPx, -4.4);
  ctx.quadraticCurveTo(18.6 - recoilPx, -5.2, 18.4 - recoilPx, 0);
  ctx.quadraticCurveTo(18.6 - recoilPx, 5.2, 12.2 - recoilPx, 4.4);
  ctx.stroke();

  ctx.strokeStyle = pal.mid;
  ctx.lineWidth = 1.65;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(12.4 - recoilPx, -4.0);
  ctx.quadraticCurveTo(17.8 - recoilPx, -4.6, 17.8 - recoilPx, -0.4);
  ctx.strokeStyle = 'rgba(240, 245, 255, 0.58)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.restore();

  // 6. Deformable Twin Recurve Bow Limbs (反曲双弓臂) + metallic string nock clasps
  ctx.lineCap = 'round';
  for (const sign of [-1, 1] as const) {
    // Dark outline casing
    ctx.beginPath();
    ctx.moveTo(yokeX, sign * 3.5);
    ctx.bezierCurveTo(yokeX + 4.4, sign * 9.5, tipX + 4.8, sign * (tipY - 2.6), tipX, sign * tipY);
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = 4.6;
    ctx.stroke();

    // Sculpted laminated steel/hardwood limb body
    ctx.beginPath();
    ctx.moveTo(yokeX, sign * 3.5);
    ctx.bezierCurveTo(yokeX + 4.4, sign * 9.5, tipX + 4.8, sign * (tipY - 2.6), tipX, sign * tipY);
    ctx.strokeStyle = pal.bowWood;
    ctx.lineWidth = 2.8;
    ctx.stroke();

    // Upper-left brushed metallic highlight ridge along recurve spine
    ctx.beginPath();
    ctx.moveTo(yokeX + 0.4, sign * 4.0);
    ctx.bezierCurveTo(
      yokeX + 4.1,
      sign * 9.2,
      tipX + 4.5,
      sign * (tipY - 3.0),
      tipX + 0.6,
      sign * (tipY - 0.8),
    );
    ctx.strokeStyle = hexToRgba(loaded ? pal.accentBright : pal.bowHighlight, loaded ? 0.84 : 0.68);
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // Mid-limb reinforcing bronze/metal binding band
    const bandX = yokeX + (tipX - yokeX) * 0.42 + 2.4;
    const bandY = sign * (tipY * 0.52);
    ctx.beginPath();
    ctx.arc(bandX, bandY, 1.55, 0, Math.PI * 2);
    ctx.fillStyle = rivet.light;
    ctx.fill();
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = 0.65;
    ctx.stroke();

    // Tip metallic string-nock clasp (末梢金属挂弦扣)
    drawMetalRivet(ctx, tipX, sign * tipY, 1.85, rivet.light, rivet.dark, rivet.highlight);
  }

  // 7. Taut V-shaped Metallic Bowstring (pulled behind ball when loaded, damped twang on recoil)
  const stringMidX = loaded ? 2.6 * (1 - drawT) - 11.4 * drawT - recoilPx : tipX + 1.2 + stringVib;
  ctx.beginPath();
  ctx.moveTo(tipX, -tipY + 0.5);
  if (loaded) {
    ctx.lineTo(stringMidX, 0);
    ctx.lineTo(tipX, tipY - 0.5);
  } else {
    ctx.quadraticCurveTo(stringMidX, 0, tipX, tipY - 0.5);
  }
  ctx.strokeStyle = loaded
    ? pal.accentBright
    : recoilSnap > 0.1
      ? hexToRgba(pal.accentBright, 0.85)
      : hexToRgba(pal.stringColor, 0.54);
  ctx.lineWidth = loaded ? 1.75 : 1.1;
  ctx.stroke();

  // Bright nock-cradle clasp at string apex behind ball when drawn
  if (loaded) {
    ctx.beginPath();
    ctx.arc(stringMidX, 0, 2.0, 0, Math.PI * 2);
    ctx.fillStyle = '#fff9dc';
    ctx.fill();
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  // 8. 2.5D Double-Bevel Crossbow Stock & Twin Parallel Arrow-Slide Rails
  const stockX = -12.6 - recoilPx;
  const stockW = 26.8;
  const stockGrad = ctx.createLinearGradient(0, -4.8, 0, 4.8);
  stockGrad.addColorStop(0, pal.light);
  stockGrad.addColorStop(0.42, pal.mid);
  stockGrad.addColorStop(0.84, pal.dark);
  stockGrad.addColorStop(1, pal.rim);

  ctx.beginPath();
  ctx.roundRect(stockX, -4.6, stockW, 9.2, 2.8);
  ctx.fillStyle = stockGrad;
  ctx.fill();
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 1.15;
  ctx.stroke();

  // Deep recessed central arrow launch channel between twin beveled rails
  ctx.beginPath();
  ctx.roundRect(-8.8 - recoilPx, -2.0, 21.6, 4.0, 1.5);
  ctx.fillStyle = '#0d0e13';
  ctx.fill();

  // Illuminated inner rail energy conduit when loaded or ready
  ctx.beginPath();
  ctx.roundRect(-7.8 - recoilPx, -1.2, 19.8, 2.4, 1.0);
  ctx.fillStyle = loaded
    ? hexToRgba(pal.accent, 0.78)
    : ready
      ? hexToRgba(pal.accent, 0.34)
      : pal.wellFloor;
  ctx.fill();

  // Crisp top-left specular highlight ridge along upper crossbow rail bevel
  ctx.beginPath();
  ctx.moveTo(stockX + 2.2, -3.5);
  ctx.lineTo(stockX + stockW - 2.0, -3.5);
  ctx.strokeStyle = 'rgba(244, 248, 255, 0.72)';
  ctx.lineWidth = 1.05;
  ctx.stroke();

  // Heavy front prod-yoke clamping bridge + bronze bolts
  ctx.fillStyle = pal.dark;
  ctx.beginPath();
  ctx.roundRect(yokeX - 2.4, -5.2, 4.8, 10.4, 1.6);
  ctx.fill();
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  drawMetalRivet(ctx, yokeX, -3.4, 1.05, rivet.light, rivet.dark, rivet.highlight);
  drawMetalRivet(ctx, yokeX, 3.4, 1.05, rivet.light, rivet.dark, rivet.highlight);

  // Central pivot cap rivet (antique bronze on Table 4)
  drawMetalRivet(ctx, -1.8 - recoilPx * 0.45, 0, 2.5, rivet.light, rivet.dark, rivet.highlight);

  // 9. Translucent Glowing Energy Bolt Head ahead of captured pinball ("pinball = charged bolt"!)
  if (loaded) {
    const tipBase = 11.2 - recoilPx * 0.5;
    const tipNose = 25.8 + pulse * 1.4 - recoilPx * 0.5;
    const boltAlpha = 0.62 + drawT * 0.32;

    // Swept translucent energy collar hugging front flanks of the seated steel ball
    ctx.beginPath();
    ctx.arc(0, 0, 12.1, -0.68, 0.68);
    ctx.strokeStyle = hexToRgba(pal.accentBright, boltAlpha * 0.85);
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // Faceted barbed Energy Bolt Head extending cleanly past the stirrup
    const headGrad = ctx.createLinearGradient(tipBase, 0, tipNose, 0);
    headGrad.addColorStop(0, hexToRgba(pal.accent, boltAlpha * 0.72));
    headGrad.addColorStop(0.55, hexToRgba(pal.accentBright, boltAlpha * 0.92));
    headGrad.addColorStop(1, `rgba(255, 253, 240, ${boltAlpha.toFixed(3)})`);

    ctx.beginPath();
    ctx.moveTo(tipNose, 0);
    ctx.lineTo(tipBase + 1.4, -6.2);
    ctx.lineTo(tipBase + 4.4, 0);
    ctx.lineTo(tipBase + 1.4, 6.2);
    ctx.closePath();
    ctx.fillStyle = headGrad;
    ctx.fill();
    ctx.strokeStyle = hexToRgba('#fff9dc', boltAlpha * 0.85);
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Incandescent core spine inside Energy Bolt Head
    ctx.beginPath();
    ctx.moveTo(tipBase + 4.6, 0);
    ctx.lineTo(tipNose - 2.2, 0);
    ctx.strokeStyle = `rgba(255, 254, 242, ${(boltAlpha * 0.95).toFixed(3)})`;
    ctx.lineWidth = 1.65;
    ctx.stroke();
  }

  // 10. Crisp muzzle flash & directional iron sparks on shot release (zero shadowBlur)
  if (recoilSnap > 0.2) {
    const f = Math.min(1, (recoilSnap - 0.2) / 0.8);
    const mx = 17.5 - recoilPx * 0.4;
    ctx.beginPath();
    ctx.moveTo(mx + 12 * f, 0);
    ctx.lineTo(mx + 2, -2.6 * f);
    ctx.lineTo(mx, -7.8 * f);
    ctx.lineTo(mx - 2, -2.2 * f);
    ctx.lineTo(mx - 5 * f, 0);
    ctx.lineTo(mx - 2, 2.2 * f);
    ctx.lineTo(mx, 7.8 * f);
    ctx.lineTo(mx + 2, 2.6 * f);
    ctx.closePath();
    ctx.fillStyle = hexToRgba('#fff9dc', f * 0.92);
    ctx.fill();

    // Forward flying muzzle sparks
    for (let s = -1; s <= 1; s += 1) {
      const a = s * 0.34;
      const d0 = 18 + (1 - f) * 8;
      const d1 = d0 + 6 + f * 6;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * d0, Math.sin(a) * d0);
      ctx.lineTo(Math.cos(a) * d1, Math.sin(a) * d1);
      ctx.strokeStyle = hexToRgba(s === 0 ? '#fff9dc' : pal.accentBright, f * 0.9);
      ctx.lineWidth = s === 0 ? 1.8 : 1.25;
      ctx.stroke();
    }
  }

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
  overchargedCrimson = false,
): void {
  const basePal = getUpperGimmickPalette(tableNumber);
  const pal: UpperGimmickPalette = overchargedCrimson
    ? {
        ...basePal,
        dark: '#2e101c',
        mid: '#8c3c52',
        light: '#f5ccd2',
        rim: '#120810',
        accent: '#ff4d63',
        accentBright: '#ffd87a',
      }
    : basePal;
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

  // 3. 4 beveled mechanical claws converging smoothly during 0.40s capture hold
  const clampTravel = capturing ? holdProgress * 5.8 : state.kickAnim * -2.0;
  for (let i = 0; i < 4; i += 1) {
    ctx.save();
    ctx.rotate(Math.PI * 0.25 + i * Math.PI * 0.5);
    const tipX = scoopRadius - 1.2 - clampTravel;
    const baseX = outerRadius - 0.8 - clampTravel * 0.35;
    const clawGrad = ctx.createLinearGradient(baseX, -2.5, tipX, 2.5);
    if (capturing) {
      clawGrad.addColorStop(0, pal.mid);
      clawGrad.addColorStop(0.55, pal.accentBright);
      clawGrad.addColorStop(1, '#fff9dc');
    } else {
      clawGrad.addColorStop(0, pal.light);
      clawGrad.addColorStop(0.55, pal.mid);
      clawGrad.addColorStop(1, pal.dark);
    }
    ctx.beginPath();
    ctx.moveTo(baseX, -2.5);
    ctx.lineTo(tipX, -1.1);
    ctx.lineTo(tipX, 1.1);
    ctx.lineTo(baseX, 2.5);
    ctx.closePath();
    ctx.fillStyle = clawGrad;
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
