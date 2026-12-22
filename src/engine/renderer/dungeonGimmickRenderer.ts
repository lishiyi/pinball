import type { TableNumber } from '../../data/biomes';
import type { MechanicVisualState } from '../mechanics/types';
import type { ActivePrismLaser, SimCurseTile, SimDungeonChest } from '../tableSimulation';
import type { OffscreenGlowCache } from './offscreenCache';
import {
  drawPlayfieldInsert,
  getTableArtTheme,
  hexToRgba,
  SHADOW_COLOR,
  SHADOW_OFFSET_X,
  SHADOW_OFFSET_Y,
} from './playfieldInserts';

function drawCachedGlow(
  ctx: CanvasRenderingContext2D,
  glowCache: OffscreenGlowCache,
  x: number,
  y: number,
  color: string,
  radius: number,
  alpha: number,
): void {
  const sprite = glowCache.getGlowSprite(color, Math.round(radius), 0.72);
  if (!sprite || alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.drawImage(sprite as CanvasImageSource, x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

/**
 * Renders an embedded dungeon stone pressure plate (r=14, zero-blocking insert).
 * Strictly zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderPressurePlate(
  ctx: CanvasRenderingContext2D,
  vis: MechanicVisualState,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber,
): void {
  const theme = getTableArtTheme(tableNumber);
  const { x, y, radius: r, lit, pulse } = vis;
  const cdFrac = vis.remainingFraction ?? 0;
  const breathe = 0.5 + 0.5 * Math.sin(elapsedSeconds * 3.4 + (vis.deck === 'upper' ? 0 : 1.7));

  if (lit || pulse > 0.05) {
    drawCachedGlow(
      ctx,
      glowCache,
      x,
      y,
      theme.accent,
      r * 2.1,
      lit ? 0.24 + breathe * 0.14 + pulse * 0.32 : pulse * 0.4,
    );
  }

  ctx.save();
  ctx.translate(x, y);

  // Recessed dark metallic socket
  ctx.beginPath();
  ctx.arc(0, 0, r + 2.2, 0, Math.PI * 2);
  ctx.fillStyle = theme.metalShadow;
  ctx.fill();

  // Beveled stone/metal plate with top-left 35° gradient
  const plateGrad = ctx.createLinearGradient(-r * 0.8, -r * 0.8, r * 0.8, r * 0.8);
  plateGrad.addColorStop(0, lit ? theme.metalLight : '#5a5f6b');
  plateGrad.addColorStop(0.55, lit ? theme.metalMid : '#3d414c');
  plateGrad.addColorStop(1, theme.metalDark);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = plateGrad;
  ctx.fill();

  // Inner carved plate face
  ctx.beginPath();
  ctx.arc(0, 0, r - 3.2, 0, Math.PI * 2);
  ctx.fillStyle = lit ? hexToRgba(theme.accentDeep, 0.92) : 'rgba(26, 29, 38, 0.92)';
  ctx.fill();

  // Cooldown recharge arc when cooling down, or full luminous rim when ready
  ctx.beginPath();
  if (lit) {
    ctx.arc(0, 0, r - 1.8, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba(theme.accentBright, 0.72 + breathe * 0.22);
  } else {
    const progress = Math.max(0.02, 1 - cdFrac);
    ctx.arc(0, 0, r - 1.8, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * progress);
    ctx.strokeStyle = hexToRgba(theme.secondary, 0.65);
  }
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Recessed crossbow/spike chevron emblem inside plate
  const emblemAlpha = lit ? 0.95 : 0.32;
  ctx.strokeStyle = lit ? theme.accentBright : '#9ca6b8';
  ctx.globalAlpha = emblemAlpha;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-4.5, 2.5);
  ctx.lineTo(0, -4.5);
  ctx.lineTo(4.5, 2.5);
  ctx.moveTo(0, -4.2);
  ctx.lineTo(0, 5.2);
  ctx.stroke();

  ctx.restore();
}

/**
 * Renders an active enemy-cast Curse Tile (r=22 pure sensor) with countdown arc & warning sigil.
 * Zero shadowBlur, zero setLineDash.
 */
export function renderCurseTile(
  ctx: CanvasRenderingContext2D,
  tile: SimCurseTile,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  if (tile.dispelled) return;
  const { x, y, radius: r } = tile;
  const frac = Math.max(0, Math.min(1, tile.ttl / tile.maxTtl));
  const urgent = frac < 0.35;
  const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * (urgent ? 12 : 6));
  const ringColor = urgent ? '#ff4d6d' : '#c066ff';
  const coreColor = urgent ? '#ff8fa3' : '#e0aaff';

  drawCachedGlow(ctx, glowCache, x, y, ringColor, r * 1.85, 0.28 + pulse * 0.22);

  ctx.save();
  ctx.translate(x, y);

  // Dark arcane recessed fill
  const fillGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
  fillGrad.addColorStop(0, 'rgba(62, 16, 84, 0.72)');
  fillGrad.addColorStop(0.7, 'rgba(42, 12, 58, 0.54)');
  fillGrad.addColorStop(1, 'rgba(28, 8, 42, 0.16)');
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = fillGrad;
  ctx.fill();

  // Rotating 4-segment arcane ring (solid arcs, zero setLineDash)
  const rot = elapsedSeconds * (urgent ? 2.4 : 1.1);
  ctx.strokeStyle = hexToRgba(ringColor, 0.75 + pulse * 0.2);
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i += 1) {
    const a0 = rot + i * (Math.PI * 0.5) + 0.14;
    const a1 = a0 + Math.PI * 0.32;
    ctx.beginPath();
    ctx.arc(0, 0, r - 3.5, a0, a1);
    ctx.stroke();
  }

  // Outer countdown progress arc
  ctx.beginPath();
  ctx.arc(0, 0, r, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * frac);
  ctx.strokeStyle = coreColor;
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Center diamond rune
  ctx.save();
  ctx.rotate(-rot * 0.6);
  ctx.beginPath();
  ctx.moveTo(0, -7.5);
  ctx.lineTo(6.5, 0);
  ctx.lineTo(0, 7.5);
  ctx.lineTo(-6.5, 0);
  ctx.closePath();
  ctx.fillStyle = hexToRgba(coreColor, 0.75 + pulse * 0.22);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

/**
 * Renders an embedded dungeon brazier (r=12 sensor) with metallic bowl and flickering flame polygons.
 */
export function renderBrazier(
  ctx: CanvasRenderingContext2D,
  vis: MechanicVisualState,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber,
): void {
  const theme = getTableArtTheme(tableNumber);
  const { x, y, radius: r, lit, pulse } = vis;
  const flameOuter = tableNumber === 2 ? '#4dc8ff' : tableNumber === 3 ? '#c490ff' : '#4ee28a';
  const flameInner = tableNumber === 2 ? '#e6fbff' : tableNumber === 3 ? '#fff0b3' : '#fff2a6';

  if (lit) {
    const flicker = 0.5 + 0.5 * Math.sin(elapsedSeconds * 11 + x * 0.1);
    drawCachedGlow(ctx, glowCache, x, y, flameOuter, r * 2.4, 0.36 + flicker * 0.18 + pulse * 0.25);
  }

  ctx.save();
  ctx.translate(x, y);

  // Embedded metal rim with top-left 35° bevel
  const rimGrad = ctx.createLinearGradient(-r, -r, r, r);
  rimGrad.addColorStop(0, theme.metalLight);
  rimGrad.addColorStop(0.55, theme.metalMid);
  rimGrad.addColorStop(1, theme.metalShadow);
  ctx.beginPath();
  ctx.arc(0, 0, r + 1.5, 0, Math.PI * 2);
  ctx.fillStyle = rimGrad;
  ctx.fill();

  // Inner charcoal basin
  ctx.beginPath();
  ctx.arc(0, 0, r - 2.4, 0, Math.PI * 2);
  ctx.fillStyle = lit ? '#2b1e2e' : '#1b1a22';
  ctx.fill();

  if (lit) {
    const sway = Math.sin(elapsedSeconds * 13 + x) * 1.8;
    const stretch = 1 + Math.sin(elapsedSeconds * 17 + y) * 0.14;
    // Outer flame polygon
    ctx.beginPath();
    ctx.moveTo(0, -(r - 1.2) * stretch);
    ctx.lineTo(r * 0.62, 1.5);
    ctx.lineTo(0, r * 0.58);
    ctx.lineTo(-r * 0.62, 1.5);
    ctx.closePath();
    ctx.fillStyle = flameOuter;
    ctx.fill();

    // Inner bright flame tongue
    ctx.beginPath();
    ctx.moveTo(sway * 0.6, -(r * 0.65) * stretch);
    ctx.lineTo(r * 0.34, 1.8);
    ctx.lineTo(0, r * 0.42);
    ctx.lineTo(-r * 0.34, 1.8);
    ctx.closePath();
    ctx.fillStyle = flameInner;
    ctx.fill();
  } else {
    // Unlit dormant ember indicator insert
    drawPlayfieldInsert(ctx, {
      x: 0,
      y: 0,
      radius: 4.2,
      color: flameOuter,
      lit: false,
      intensity: 0.25,
      shape: 'diamond',
    });
  }

  ctx.restore();
}

/**
 * Renders the breakable Sealed Dungeon Chest (r=15 solid) with padlock pips showing remaining locks.
 */
export function renderDungeonChest(
  ctx: CanvasRenderingContext2D,
  chest: SimDungeonChest | null,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber,
): void {
  if (!chest || chest.locks <= 0) return;
  const theme = getTableArtTheme(tableNumber);
  const { x, y, radius: r, locks, maxLocks, pulse } = chest;
  const bob = Math.sin(elapsedSeconds * 4.2) * 1.1;
  const scale = 1 + pulse * 0.14;

  drawCachedGlow(ctx, glowCache, x, y, '#ffbe55', r * 2.15, 0.28 + pulse * 0.34);

  ctx.save();
  ctx.translate(x, y + bob);

  // Drop shadow (top-left 35° light)
  ctx.beginPath();
  ctx.ellipse(SHADOW_OFFSET_X, SHADOW_OFFSET_Y + 2, r * 0.96, r * 0.72, 0, 0, Math.PI * 2);
  ctx.fillStyle = SHADOW_COLOR;
  ctx.fill();

  ctx.scale(scale, scale);

  // Wooden/iron chest body (compact rounded box inside r=15 silhouette)
  const w = r * 1.62;
  const h = r * 1.32;
  const bodyGrad = ctx.createLinearGradient(-w * 0.5, -h * 0.5, w * 0.5, h * 0.5);
  bodyGrad.addColorStop(0, '#c77d3b');
  bodyGrad.addColorStop(0.55, '#8a4c21');
  bodyGrad.addColorStop(1, '#4c2610');
  ctx.beginPath();
  ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 4.5);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Metallic iron straps + top-left specular bevel
  ctx.strokeStyle = theme.metalLight;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Lid seam
  ctx.beginPath();
  ctx.moveTo(-w * 0.48, -1.2);
  ctx.lineTo(w * 0.48, -1.2);
  ctx.strokeStyle = '#33190a';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Golden clasp
  ctx.fillStyle = '#ffd56b';
  ctx.beginPath();
  ctx.roundRect(-3.4, -4.4, 6.8, 7.6, 2);
  ctx.fill();
  ctx.strokeStyle = '#633d0c';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Remaining iron lock pips along top rim (1..3)
  const pipSpacing = 7.4;
  const startX = -((maxLocks - 1) * pipSpacing) * 0.5;
  for (let i = 0; i < maxLocks; i += 1) {
    const px = startX + i * pipSpacing;
    const py = -h * 0.5 - 4.2;
    const locked = i < locks;
    ctx.beginPath();
    ctx.arc(px, py, 2.7, 0, Math.PI * 2);
    ctx.fillStyle = locked ? '#ffbe55' : 'rgba(40, 34, 48, 0.72)';
    ctx.fill();
    ctx.strokeStyle = locked ? '#fff6d6' : 'rgba(140, 140, 160, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Renders Table 1's Spore Geyser (r=22 pure force field: 4s charging / 3s erupting).
 */
export function renderSporeGeyser(
  ctx: CanvasRenderingContext2D,
  vis: MechanicVisualState,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const { x, y, radius: r } = vis;
  const erupting = vis.phase === 'erupting' || vis.lit;
  const prog = vis.phaseProgress ?? 0;

  if (erupting) {
    drawCachedGlow(
      ctx,
      glowCache,
      x,
      y,
      '#5bd1a4',
      r * 2.1,
      0.34 + 0.14 * Math.sin(elapsedSeconds * 12),
    );
  }

  ctx.save();
  ctx.translate(x, y);

  // Embedded forest-bronze vent ring
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = erupting ? 'rgba(32, 92, 68, 0.46)' : 'rgba(22, 46, 36, 0.38)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.strokeStyle = erupting ? '#9effcc' : 'rgba(154, 113, 60, 0.65)';
  ctx.lineWidth = erupting ? 2.4 : 1.6;
  ctx.stroke();

  // Phase progress arc
  ctx.beginPath();
  ctx.arc(
    0,
    0,
    r - 3.5,
    -Math.PI * 0.5,
    -Math.PI * 0.5 + Math.PI * 2 * (erupting ? 1 - prog : prog),
  );
  ctx.strokeStyle = erupting ? '#e0fff2' : '#5bd1a4';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Upward airflow chevrons when erupting, or dormant spore pores when charging
  if (erupting) {
    for (let i = 0; i < 3; i += 1) {
      const cycle = (elapsedSeconds * 2.8 + i * 0.33) % 1;
      const cy = r * 0.45 - cycle * r * 1.1;
      const alpha = Math.sin(cycle * Math.PI);
      ctx.strokeStyle = hexToRgba('#d8ffea', alpha * 0.9);
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-7, cy + 4);
      ctx.lineTo(-1, cy - 3);
      ctx.lineTo(5, cy + 4);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = 'rgba(91, 209, 164, 0.55)';
    const dots = [
      { dx: -6, dy: -2 },
      { dx: 5, dy: -4 },
      { dx: 0, dy: 6 },
    ];
    for (const d of dots) {
      ctx.beginPath();
      ctx.arc(d.dx, d.dy, 2.4 + prog * 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Renders Table 2's Rotating Prism Laser Turret (r=13 solid + soft aiming ray).
 */
export function renderPrismTurret(
  ctx: CanvasRenderingContext2D,
  vis: MechanicVisualState,
  glowCache: OffscreenGlowCache,
): void {
  const { x, y, radius: r, pulse } = vis;
  const angle = vis.angle ?? -Math.PI * 0.5;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);

  drawCachedGlow(ctx, glowCache, x, y, '#6ec8ff', r * 2.3, 0.3 + pulse * 0.42);

  // Soft aiming guide ray (solid tapered gradient stroke, zero setLineDash)
  const guideLen = 110;
  ctx.save();
  const guideGrad = ctx.createLinearGradient(x, y, x + dx * guideLen, y + dy * guideLen);
  guideGrad.addColorStop(0, 'rgba(180, 240, 255, 0.62)');
  guideGrad.addColorStop(0.55, 'rgba(110, 200, 255, 0.28)');
  guideGrad.addColorStop(1, 'rgba(110, 200, 255, 0)');
  ctx.strokeStyle = guideGrad;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + dx * (r + 1), y + dy * (r + 1));
  ctx.lineTo(x + dx * guideLen, y + dy * guideLen);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);

  // Contact shadow
  ctx.beginPath();
  ctx.ellipse(SHADOW_OFFSET_X, SHADOW_OFFSET_Y, r, r * 0.88, 0, 0, Math.PI * 2);
  ctx.fillStyle = SHADOW_COLOR;
  ctx.fill();

  const scale = 1 + pulse * 0.14;
  ctx.scale(scale, scale);

  // Rotating faceted crystal hexagon
  ctx.save();
  ctx.rotate(angle);
  const bodyGrad = ctx.createLinearGradient(-r, -r, r, r);
  bodyGrad.addColorStop(0, '#eefaff');
  bodyGrad.addColorStop(0.45, '#6ec8ff');
  bodyGrad.addColorStop(1, '#1d4d7c');
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = '#dff7ff';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Emitter barrel pointing along angle (+x in rotated space)
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(r + 3, 0);
  ctx.lineTo(r - 4, -3.5);
  ctx.lineTo(r - 4, 3.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Inner specular core gem
  ctx.beginPath();
  ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  ctx.restore();
}

/**
 * Renders Table 2's fired piercing crystal laser beam flash.
 */
export function renderPrismLaserBeam(
  ctx: CanvasRenderingContext2D,
  laser: ActivePrismLaser,
  glowCache: OffscreenGlowCache,
): void {
  const progress = Math.max(0, Math.min(1, laser.elapsed / laser.duration));
  const alpha = 1 - progress;
  if (alpha <= 0.01) return;

  drawCachedGlow(ctx, glowCache, laser.startX, laser.startY, '#6ec8ff', 28, alpha * 0.7);
  drawCachedGlow(ctx, glowCache, laser.endX, laser.endY, '#e5f9ff', 22, alpha * 0.65);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = hexToRgba('#6ec8ff', alpha * 0.45);
  ctx.lineWidth = 11 * (1 - progress * 0.45);
  ctx.beginPath();
  ctx.moveTo(laser.startX, laser.startY);
  ctx.lineTo(laser.endX, laser.endY);
  ctx.stroke();

  ctx.strokeStyle = hexToRgba('#b8eeff', alpha * 0.85);
  ctx.lineWidth = 5 * (1 - progress * 0.4);
  ctx.beginPath();
  ctx.moveTo(laser.startX, laser.startY);
  ctx.lineTo(laser.endX, laser.endY);
  ctx.stroke();

  ctx.strokeStyle = hexToRgba('#ffffff', alpha);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(laser.startX, laser.startY);
  ctx.lineTo(laser.endX, laser.endY);
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders Table 3's Astral Gravity Well (outer r=56 orbital field + inner r=12 elastic repulsion core).
 * Zero shadowBlur, zero setLineDash.
 */
export function renderGravityWell(
  ctx: CanvasRenderingContext2D,
  vis: MechanicVisualState,
  glowCache: OffscreenGlowCache,
): void {
  const { x, y, radius: coreR, pulse } = vis;
  const outerR = vis.outerRadius ?? 56;
  const swirl = vis.angle ?? 0;

  drawCachedGlow(ctx, glowCache, x, y, '#c490ff', outerR * 0.95, 0.2 + pulse * 0.16);

  ctx.save();
  ctx.translate(x, y);

  // Subtle radial astral gravity field disc
  const wellGrad = ctx.createRadialGradient(0, 0, coreR, 0, 0, outerR);
  wellGrad.addColorStop(0, 'rgba(196, 144, 255, 0.34)');
  wellGrad.addColorStop(0.5, 'rgba(108, 66, 178, 0.16)');
  wellGrad.addColorStop(1, 'rgba(69, 40, 112, 0)');
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.fillStyle = wellGrad;
  ctx.fill();

  // Rotating orbital arcs (solid curved segments, zero setLineDash)
  ctx.lineCap = 'round';
  for (let ring = 0; ring < 2; ring += 1) {
    const rr = ring === 0 ? outerR - 4 : outerR * 0.62;
    const dir = ring === 0 ? 1 : -1.45;
    ctx.strokeStyle = ring === 0 ? 'rgba(226, 192, 107, 0.42)' : 'rgba(196, 144, 255, 0.54)';
    ctx.lineWidth = ring === 0 ? 1.5 : 1.8;
    for (let i = 0; i < 3; i += 1) {
      const a0 = swirl * dir + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(0, 0, rr, a0, a0 + 0.95);
      ctx.stroke();
    }
  }

  // Inner solid elastic repulsion core (r=12) with 35° top-left metallic lighting
  ctx.beginPath();
  ctx.ellipse(SHADOW_OFFSET_X, SHADOW_OFFSET_Y, coreR, coreR * 0.88, 0, 0, Math.PI * 2);
  ctx.fillStyle = SHADOW_COLOR;
  ctx.fill();

  const scale = 1 + pulse * 0.16;
  ctx.scale(scale, scale);

  const coreGrad = ctx.createRadialGradient(-coreR * 0.3, -coreR * 0.3, 1.5, 0, 0, coreR);
  coreGrad.addColorStop(0, '#fff5d1');
  coreGrad.addColorStop(0.42, '#c490ff');
  coreGrad.addColorStop(0.82, '#5a3299');
  coreGrad.addColorStop(1, '#2a164c');
  ctx.beginPath();
  ctx.arc(0, 0, coreR, 0, Math.PI * 2);
  ctx.fillStyle = coreGrad;
  ctx.fill();
  ctx.strokeStyle = '#e2c06b';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // 4-point astral star highlight inside core
  ctx.fillStyle = '#fff5d1';
  ctx.beginPath();
  ctx.moveTo(0, -5.5);
  ctx.lineTo(1.7, -1.7);
  ctx.lineTo(5.5, 0);
  ctx.lineTo(1.7, 1.7);
  ctx.lineTo(0, 5.5);
  ctx.lineTo(-1.7, 1.7);
  ctx.lineTo(-5.5, 0);
  ctx.lineTo(-1.7, -1.7);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}
