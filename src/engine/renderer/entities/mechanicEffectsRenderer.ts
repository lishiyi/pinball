import type { TableNumber } from '../../../data/biomes';
import type { MechanicVisualState } from '../../mechanics/types';
import type {
  ActiveArcProjectile,
  ActiveFrostArc,
  ActiveResonanceWave,
  SimEchoBumper,
  SimPickupMote,
} from '../../tableSimulation';
import { computeBumperJellyScale } from '../jellyMotion';
import {
  drawCachedGlow as drawGlow,
  drawCachedSparkle as drawSparkle,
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

export function getTableThemeColors(tableNumber: TableNumber): {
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
