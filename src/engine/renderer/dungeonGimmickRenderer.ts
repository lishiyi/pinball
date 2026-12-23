import type { TableNumber } from '../../data/biomes';
import type { MechanicVisualState } from '../mechanics/types';
import type { ActivePrismLaser, SimCurseTile, SimDungeonChest } from '../tableSimulation';
import { computeBumperJellyScale } from './jellyMotion';
import type { OffscreenGlowCache } from './offscreenCache';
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

function drawCachedSparkle(
  ctx: CanvasRenderingContext2D,
  glowCache: OffscreenGlowCache,
  x: number,
  y: number,
  color: string,
  radius: number,
  alpha: number,
): void {
  const sprite = glowCache.getSparkleSprite(color, Math.max(6, Math.round(radius)));
  if (!sprite || alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.drawImage(sprite as CanvasImageSource, x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

function traceRegularPolygon(
  ctx: CanvasRenderingContext2D,
  sides: number,
  radius: number,
  rotationOffset = 0,
): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i += 1) {
    const a = rotationOffset + (i * Math.PI * 2) / sides;
    const px = Math.cos(a) * radius;
    const py = Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/**
 * Renders an embedded 3D miniature dungeon pressure plate (r=14, zero-blocking floor insert).
 * Sculpted octagonal metallic bezel + 4 dome-head rivets + recessed backlit acrylic lens +
 * carved crossbow-bolt trap crest + dark recharge track. Zero shadowBlur, zero setLineDash.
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
  const readyColor = theme.accent;

  if (lit || pulse > 0.05) {
    drawCachedGlow(
      ctx,
      glowCache,
      x,
      y,
      readyColor,
      r * 2.15,
      lit ? 0.22 + breathe * 0.14 + pulse * 0.34 : pulse * 0.42,
    );
  }

  ctx.save();
  ctx.translate(x, y);

  // Lower-right subtle catch-light so octagonal socket feels milled into the wood/stone board
  ctx.save();
  ctx.translate(0.8, 1.1);
  traceRegularPolygon(ctx, 8, r + 2.8, Math.PI / 8);
  ctx.strokeStyle = 'rgba(255, 250, 236, 0.16)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();

  // Deep recessed octagonal socket
  traceRegularPolygon(ctx, 8, r + 2.5, Math.PI / 8);
  ctx.fillStyle = 'rgba(10, 8, 18, 0.86)';
  ctx.fill();

  // Beveled table-themed metallic frame (antique bronze / titanium / gilded brass)
  const depressScale = lit ? 1 + pulse * 0.06 : 0.96;
  ctx.save();
  ctx.scale(depressScale, depressScale);

  const frameGrad = ctx.createLinearGradient(-r, -r, r, r);
  frameGrad.addColorStop(0, lit ? theme.metalHighlight : theme.metalLight);
  frameGrad.addColorStop(0.45, lit ? theme.metalLight : theme.metalMid);
  frameGrad.addColorStop(0.85, theme.metalDark);
  frameGrad.addColorStop(1, theme.metalShadow);
  traceRegularPolygon(ctx, 8, r + 1.1, Math.PI / 8);
  ctx.fillStyle = frameGrad;
  ctx.fill();
  ctx.lineWidth = 1.0;
  ctx.strokeStyle = 'rgba(12, 8, 18, 0.72)';
  ctx.stroke();

  // 4 miniature dome-head rivets at diagonal corners
  const rivetDist = r - 1.3;
  for (let i = 0; i < 4; i += 1) {
    const a = Math.PI * 0.25 + i * Math.PI * 0.5;
    drawMetalRivet(
      ctx,
      Math.cos(a) * rivetDist,
      Math.sin(a) * rivetDist,
      1.65,
      theme.metalLight,
      theme.metalDark,
      theme.metalHighlight,
    );
  }

  ctx.restore();

  // Recessed backlit circular acrylic lens inside the metallic frame
  const lensR = r - 3.6;
  drawPlayfieldInsert(ctx, {
    x: 0,
    y: 0,
    radius: lensR,
    color: readyColor,
    lit,
    intensity: lit ? 0.62 + breathe * 0.24 + pulse * 0.25 : 0.08,
    shape: 'circle',
  });

  // Recessed dark recharge ring track + active glowing rim / cooldown progress arc
  const trackR = r - 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, trackR, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(8, 6, 16, 0.68)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.lineWidth = 1.65;
  ctx.lineCap = 'round';
  if (lit) {
    ctx.arc(0, 0, trackR, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba(theme.accentBright, 0.66 + breathe * 0.24);
  } else {
    const progress = Math.max(0.02, 1 - cdFrac);
    ctx.arc(0, 0, trackR, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * progress);
    ctx.strokeStyle = hexToRgba(theme.secondary, 0.82);
  }
  ctx.stroke();

  // Sculpted dungeon crossbow-trap emblem (replaces generic arrow icon)
  ctx.save();
  ctx.globalAlpha = lit ? 0.94 : 0.36;
  const inkDark = 'rgba(18, 12, 26, 0.72)';
  const emblemFill = lit ? '#221428' : 'rgba(235, 228, 215, 0.62)';

  // Crossbow prod (curved bow arms)
  ctx.strokeStyle = emblemFill;
  ctx.lineWidth = 1.75;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-5.2, 0.6);
  ctx.quadraticCurveTo(0, -3.6, 5.2, 0.6);
  ctx.stroke();

  // Bowstring drawn back to notch
  ctx.lineWidth = 1.05;
  ctx.strokeStyle = lit ? inkDark : 'rgba(220, 214, 200, 0.42)';
  ctx.beginPath();
  ctx.moveTo(-4.8, 0.8);
  ctx.lineTo(0, 3.3);
  ctx.lineTo(4.8, 0.8);
  ctx.stroke();

  // Bolt shaft + broadhead arrowhead
  ctx.strokeStyle = emblemFill;
  ctx.lineWidth = 1.65;
  ctx.beginPath();
  ctx.moveTo(0, -4.6);
  ctx.lineTo(0, 4.9);
  ctx.stroke();

  ctx.fillStyle = emblemFill;
  ctx.beginPath();
  ctx.moveTo(0, -6.2);
  ctx.lineTo(2.9, -2.2);
  ctx.lineTo(0, -3.1);
  ctx.lineTo(-2.9, -2.2);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

/**
 * Renders an active enemy-cast Curse Tile (r=22 pure sensor) as a recessed obsidian arcane magic seal
 * with engraved counter-rotating hexagram runes, orbiting crystal beads, countdown ring, and glowing core sigil.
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
  const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * (urgent ? 13 : 5.5));
  const ringColor = urgent ? '#ff4d6d' : '#c066ff';
  const coreColor = urgent ? '#ffd166' : '#f0c8ff';
  const deepTint = urgent ? 'rgba(92, 14, 38, 0.78)' : 'rgba(54, 16, 82, 0.76)';

  drawCachedGlow(ctx, glowCache, x, y, ringColor, r * 1.95, 0.28 + pulse * 0.26);

  ctx.save();
  ctx.translate(x, y);

  // Recessed outer dark stone-seal bezel lip
  ctx.beginPath();
  ctx.arc(0, 0, r + 2.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10, 6, 18, 0.78)';
  ctx.fill();

  // Deep obsidian arcane pool fill
  const fillGrad = ctx.createRadialGradient(-r * 0.2, -r * 0.2, 2, 0, 0, r);
  fillGrad.addColorStop(0, deepTint);
  fillGrad.addColorStop(0.65, 'rgba(30, 10, 48, 0.68)');
  fillGrad.addColorStop(1, 'rgba(14, 6, 26, 0.36)');
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = fillGrad;
  ctx.fill();

  // Engraved subtle inner hexagram (two counter-rotating sacred rune triangles)
  const rot = elapsedSeconds * (urgent ? 2.1 : 0.85);
  ctx.save();
  ctx.rotate(rot);
  ctx.strokeStyle = hexToRgba(ringColor, 0.42 + pulse * 0.22);
  ctx.lineWidth = 1.25;
  traceRegularPolygon(ctx, 3, r - 5.2, -Math.PI / 2);
  ctx.stroke();
  traceRegularPolygon(ctx, 3, r - 5.2, Math.PI / 2);
  ctx.stroke();
  ctx.restore();

  // Counter-rotating 6-segment arcane glyph rim + orbiting rune beads (solid arcs, zero setLineDash)
  ctx.save();
  ctx.rotate(-rot * 0.75);
  ctx.strokeStyle = hexToRgba(ringColor, 0.72 + pulse * 0.24);
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  const glyphR = r - 4.2;
  for (let i = 0; i < 6; i += 1) {
    const a0 = (i * Math.PI) / 3 + 0.14;
    ctx.beginPath();
    ctx.arc(0, 0, glyphR, a0, a0 + Math.PI / 3 - 0.34);
    ctx.stroke();

    const bx = Math.cos(a0 - 0.08) * glyphR;
    const by = Math.sin(a0 - 0.08) * glyphR;
    ctx.beginPath();
    ctx.arc(bx, by, urgent ? 1.9 : 1.5, 0, Math.PI * 2);
    ctx.fillStyle = coreColor;
    ctx.fill();
  }
  ctx.restore();

  // Recessed dark countdown track + crisp outer countdown sweep arc
  ctx.beginPath();
  ctx.arc(0, 0, r + 0.4, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(8, 4, 14, 0.72)';
  ctx.lineWidth = 3.4;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, r + 0.4, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * frac);
  ctx.strokeStyle = urgent ? '#ff6b81' : coreColor;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Central backlit arcane curse-eye medallion
  drawPlayfieldInsert(ctx, {
    x: 0,
    y: 0,
    radius: 7.4,
    color: ringColor,
    lit: true,
    intensity: 0.58 + pulse * 0.36,
    shape: 'diamond',
  });

  // Glowing arcane iris slit inside core diamond
  ctx.fillStyle = urgent ? '#3a0616' : '#24083b';
  ctx.beginPath();
  ctx.ellipse(0, 0, urgent ? 2.4 : 1.7, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fff9f0';
  ctx.beginPath();
  ctx.arc(-0.9, -1.4, 1.05, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Urgent warning sparkle bursts on outer rim
  if (urgent && pulse > 0.55) {
    const sx = x + Math.cos(elapsedSeconds * 5) * (r - 2);
    const sy = y + Math.sin(elapsedSeconds * 5) * (r - 2);
    drawCachedSparkle(ctx, glowCache, sx, sy, '#ffd166', 7, (pulse - 0.55) * 2.0);
  }
}

/**
 * Renders an embedded 3D miniature dungeon brazier cauldron (r=12 sensor).
 * Beveled wrought-metal basin rim + 4 corner claw rivets + dark charcoal pit +
 * sculpted multi-layered swaying storybook flames & rising embers when lit.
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
  const flameOuter = tableNumber === 2 ? '#54c8ff' : tableNumber === 3 ? '#c490ff' : '#4ee28a';
  const flameMid = tableNumber === 2 ? '#b8f2ff' : tableNumber === 3 ? '#ffbe6b' : '#b8ff7a';
  const flameInner = '#fffdf0';

  if (lit) {
    const flicker = 0.5 + 0.5 * Math.sin(elapsedSeconds * 10.5 + x * 0.13);
    drawCachedGlow(
      ctx,
      glowCache,
      x,
      y - 1.5,
      flameOuter,
      r * 2.65,
      0.38 + flicker * 0.2 + pulse * 0.26,
    );
  }

  ctx.save();
  ctx.translate(x, y);

  // Subtle recessed seat shadow into playfield
  ctx.beginPath();
  ctx.ellipse(1.2, 2.0, r + 2.4, r + 1.8, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
  ctx.fill();

  // 4 forged corner claw prongs around the brazier bowl
  for (let i = 0; i < 4; i += 1) {
    const a = Math.PI * 0.25 + i * Math.PI * 0.5;
    const cx = Math.cos(a) * (r + 1.2);
    const cy = Math.sin(a) * (r + 1.2);
    drawMetalRivet(
      ctx,
      cx,
      cy,
      2.3,
      lit ? theme.metalHighlight : theme.metalLight,
      theme.metalDark,
      theme.metalHighlight,
    );
  }

  // Deep recessed cauldron basin using shared RecessedWell lighting
  drawRecessedWell(ctx, {
    x: 0,
    y: 0,
    radius: r - 0.8,
    rimLight: lit ? theme.metalHighlight : theme.metalLight,
    rimDark: theme.metalDark,
    glowColor: flameOuter,
    glowAlpha: lit ? 0.72 : 0.14,
    swirlAngle: elapsedSeconds * (lit ? 1.8 : 0.35),
    swirlArms: lit ? 3 : 0,
  });

  // Glowing charcoal cinder stones inside pit
  const coals = [
    { cx: -3.2, cy: 2.2, rx: 2.4, ry: 1.7 },
    { cx: 2.8, cy: 2.5, rx: 2.2, ry: 1.6 },
    { cx: 0.2, cy: 3.6, rx: 2.6, ry: 1.5 },
  ];
  for (let i = 0; i < coals.length; i += 1) {
    const c = coals[i]!;
    ctx.beginPath();
    ctx.ellipse(c.cx, c.cy, c.rx, c.ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = lit ? hexToRgba(flameOuter, 0.65) : '#2a2230';
    ctx.fill();
  }

  if (lit) {
    const sway = Math.sin(elapsedSeconds * 11.5 + x * 0.2) * 2.1;
    const sway2 = Math.cos(elapsedSeconds * 15.2 + y * 0.2) * 1.2;
    const stretch = 1 + Math.sin(elapsedSeconds * 14 + y * 0.1) * 0.12;
    const flameH = (r + 3.2) * stretch;

    // Outer organic curved storybook flame silhouette
    ctx.beginPath();
    ctx.moveTo(0, 4.6);
    ctx.bezierCurveTo(r * 0.76, 4.0, r * 0.68, -2.5, sway * 0.85, -flameH);
    ctx.bezierCurveTo(-r * 0.68, -2.5, -r * 0.76, 4.0, 0, 4.6);
    ctx.closePath();
    const outerGrad = ctx.createLinearGradient(0, -flameH, 0, 4.6);
    outerGrad.addColorStop(0, flameMid);
    outerGrad.addColorStop(0.55, flameOuter);
    outerGrad.addColorStop(1, theme.accentDeep);
    ctx.fillStyle = outerGrad;
    ctx.fill();

    // Mid luminous flame tongue
    ctx.beginPath();
    ctx.moveTo(0, 3.8);
    ctx.bezierCurveTo(r * 0.48, 3.0, r * 0.42, -1.6, sway * 0.55 + sway2 * 0.4, -flameH * 0.72);
    ctx.bezierCurveTo(-r * 0.42, -1.6, -r * 0.48, 3.0, 0, 3.8);
    ctx.closePath();
    ctx.fillStyle = flameMid;
    ctx.fill();

    // Hot cream-white inner teardrop core
    ctx.beginPath();
    ctx.moveTo(0, 3.1);
    ctx.bezierCurveTo(r * 0.26, 2.5, r * 0.22, -0.5, sway * 0.3, -flameH * 0.42);
    ctx.bezierCurveTo(-r * 0.22, -0.5, -r * 0.26, 2.5, 0, 3.1);
    ctx.closePath();
    ctx.fillStyle = flameInner;
    ctx.fill();

    // Two gentle rising ember motes above the flame
    for (let i = 0; i < 2; i += 1) {
      const cycle = (elapsedSeconds * 1.65 + i * 0.52 + x * 0.01) % 1;
      const ex = Math.sin(cycle * Math.PI * 2 + i * 2.1) * 3.8;
      const ey = -4 - cycle * 14;
      const ea = Math.sin(cycle * Math.PI) * 0.9;
      ctx.beginPath();
      ctx.arc(ex, ey, 1.35 * (1 - cycle * 0.4), 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(flameMid, ea);
      ctx.fill();
    }
  } else {
    // Unlit dormant brazier: crisp recessed diamond ember lens ready to be kindled
    drawPlayfieldInsert(ctx, {
      x: 0,
      y: 0,
      radius: 4.8,
      color: flameOuter,
      lit: false,
      intensity: 0.22,
      shape: 'diamond',
    });
  }

  ctx.restore();
}

function drawMiniaturePadlockBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  locked: boolean,
  accentColor: string,
): void {
  ctx.save();
  ctx.translate(x, y);

  // Dark contrast halo backing so tiny padlocks pop crisply over any table backdrop
  ctx.beginPath();
  ctx.arc(0, 0.5, 4.9, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(14, 10, 22, 0.84)';
  ctx.fill();

  if (locked) {
    // Metallic U-shackle arch
    ctx.beginPath();
    ctx.arc(0, -1.6, 2.1, Math.PI, 0);
    ctx.strokeStyle = '#fff5d4';
    ctx.lineWidth = 1.45;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Beveled golden lock body
    const lockGrad = ctx.createLinearGradient(-3, -1, 3, 4);
    lockGrad.addColorStop(0, '#fff3b8');
    lockGrad.addColorStop(0.5, '#ffbe55');
    lockGrad.addColorStop(1, '#a86214');
    ctx.beginPath();
    ctx.roundRect(-3.2, -1.2, 6.4, 5.1, 1.5);
    ctx.fillStyle = lockGrad;
    ctx.fill();
    ctx.strokeStyle = '#4a2808';
    ctx.lineWidth = 0.85;
    ctx.stroke();

    // Glowing keyhole dot
    ctx.beginPath();
    ctx.arc(0, 1.3, 1.05, 0, Math.PI * 2);
    ctx.fillStyle = accentColor;
    ctx.fill();
  } else {
    // Broken/unlocked dim socket ring
    ctx.beginPath();
    ctx.arc(0, 0.5, 2.7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(56, 48, 72, 0.55)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(180, 175, 200, 0.35)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Renders the breakable Sealed Dungeon Chest (r=15 solid) using table-themed Soft Storybook Sticker
 * WebP sprites (sealed_chest_t1/t2/t3.webp) with bouncy jelly hit deformation, golden sparkle aura,
 * and 3 sculpted miniature padlock seal badges above the lid. Includes a 3D miniature Canvas fallback.
 */
export function renderDungeonChest(
  ctx: CanvasRenderingContext2D,
  chest: SimDungeonChest | null,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber,
  sprite?: CanvasImageSource | null,
): void {
  if (!chest || chest.locks <= 0) return;
  const theme = getTableArtTheme(tableNumber);
  const { x, y, radius: r, locks, maxLocks, pulse } = chest;
  const bob = Math.sin(elapsedSeconds * 3.8) * 1.4;
  const jelly = computeBumperJellyScale(pulse, 0.24);
  const auraColor = tableNumber === 2 ? '#6ec8ff' : tableNumber === 3 ? '#e2c06b' : '#ffbe55';

  drawCachedGlow(ctx, glowCache, x, y, auraColor, r * 2.45, 0.34 + pulse * 0.38);

  // Ground contact shadow beneath floating/bobbing chest
  drawContactShadowEllipse(ctx, x, y + 3, r * 1.05, r * 0.68, 0.42);

  ctx.save();
  ctx.translate(x, y + bob);

  ctx.save();
  ctx.scale(jelly.sx, jelly.sy);

  if (sprite) {
    // Crisp Soft Storybook Sticker chest sprite (matches creature & Stage-2 mimic aesthetic)
    const drawSize = r * 2.7;
    ctx.drawImage(sprite, -drawSize * 0.5, -drawSize * 0.52, drawSize, drawSize);

    // Brief warm golden hit sheen ring when struck
    if (pulse > 0.12) {
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2);
      ctx.strokeStyle = hexToRgba('#fff4cc', pulse * 0.82);
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
  } else {
    // High-craft 3D miniature Canvas fallback (before WebP decode or in headless tests)
    const w = r * 1.78;
    const h = r * 1.42;
    const bodyGrad = ctx.createLinearGradient(-w * 0.5, -h * 0.5, w * 0.5, h * 0.5);
    bodyGrad.addColorStop(
      0,
      tableNumber === 2 ? '#98d6ee' : tableNumber === 3 ? '#7c6ea8' : '#d28945',
    );
    bodyGrad.addColorStop(
      0.55,
      tableNumber === 2 ? '#4d8fb5' : tableNumber === 3 ? '#4c3e75' : '#8a4c21',
    );
    bodyGrad.addColorStop(
      1,
      tableNumber === 2 ? '#234a6b' : tableNumber === 3 ? '#271e42' : '#4a2410',
    );

    ctx.beginPath();
    ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 5.5);
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.strokeStyle = '#fffdf7';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.strokeStyle = '#3b2820';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Metallic vertical straps
    ctx.fillStyle = theme.metalLight;
    ctx.fillRect(-w * 0.34, -h * 0.48, 3.2, h * 0.96);
    ctx.fillRect(w * 0.34 - 3.2, -h * 0.48, 3.2, h * 0.96);

    // Lid seam
    ctx.beginPath();
    ctx.moveTo(-w * 0.48, -1.2);
    ctx.lineTo(w * 0.48, -1.2);
    ctx.strokeStyle = '#3b2820';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Front golden clasp
    ctx.fillStyle = '#ffd56b';
    ctx.beginPath();
    ctx.roundRect(-3.6, -4.4, 7.2, 8.0, 2);
    ctx.fill();
    ctx.strokeStyle = '#5c340b';
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }

  ctx.restore();

  // Subtle orbiting magic sparkle glint beside the sealed chest
  const sparkPhase = 0.5 + 0.5 * Math.sin(elapsedSeconds * 4.8);
  if (sparkPhase > 0.35) {
    drawCachedSparkle(
      ctx,
      glowCache,
      r * 0.95,
      -r * 0.65,
      '#fff4c4',
      6.5,
      (sparkPhase - 0.35) * 1.2,
    );
  }

  // Sculpted miniature padlock seal badges arched cleanly above the chest lid
  const pipSpacing = 10.2;
  const startX = -((maxLocks - 1) * pipSpacing) * 0.5;
  for (let i = 0; i < maxLocks; i += 1) {
    const px = startX + i * pipSpacing;
    const archOffset = maxLocks === 3 && i === 1 ? -2.0 : 0;
    const py = -r * 1.46 + archOffset;
    drawMiniaturePadlockBadge(ctx, px, py, i < locks, theme.accent);
  }

  ctx.restore();
}

/**
 * Renders Table 1's Spore Geyser (r=22 pure upward force field: 4s charging / 3s erupting)
 * as a recessed Mushroom Grotto antique-bronze vent well with moss tufts, rivets,
 * swelling bioluminescent spore pores, and layered emerald updraft wind ribbons when erupting.
 */
export function renderSporeGeyser(
  ctx: CanvasRenderingContext2D,
  vis: MechanicVisualState,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
): void {
  const theme = getTableArtTheme(1);
  const { x, y, radius: r } = vis;
  const erupting = vis.phase === 'erupting' || vis.lit;
  const prog = Math.max(0, Math.min(1, vis.phaseProgress ?? 0));

  if (erupting) {
    drawCachedGlow(
      ctx,
      glowCache,
      x,
      y,
      '#5bd1a4',
      r * 2.35,
      0.38 + 0.16 * Math.sin(elapsedSeconds * 11),
    );
  } else if (prog > 0.55) {
    drawCachedGlow(ctx, glowCache, x, y, '#5bd1a4', r * 1.8, (prog - 0.55) * 0.45);
  }

  // Deep recessed antique-bronze grotto vent shaft
  drawRecessedWell(ctx, {
    x,
    y,
    radius: r - 1.5,
    rimLight: erupting ? '#f5dfb2' : theme.metalLight,
    rimDark: theme.metalDark,
    glowColor: '#5bd1a4',
    glowAlpha: erupting ? 0.92 : 0.24 + prog * 0.34,
    swirlAngle: elapsedSeconds * (erupting ? 2.8 : 0.6),
    swirlArms: erupting ? 4 : 3,
  });

  ctx.save();
  ctx.translate(x, y);

  // Small sculpted moss cushions clinging to the antique bronze collar (top-left & bottom-right)
  const mossSpots = [
    { a: -2.45, rx: 4.2, ry: 2.3 },
    { a: -2.05, rx: 3.0, ry: 1.9 },
    { a: 0.65, rx: 3.8, ry: 2.1 },
  ];
  for (let i = 0; i < mossSpots.length; i += 1) {
    const m = mossSpots[i]!;
    ctx.save();
    ctx.rotate(m.a);
    ctx.translate(r + 0.5, 0);
    ctx.beginPath();
    ctx.ellipse(0, 0, m.ry, m.rx, 0, 0, Math.PI * 2);
    ctx.fillStyle = erupting ? '#63c987' : '#3d7d57';
    ctx.fill();
    ctx.strokeStyle = 'rgba(18, 36, 24, 0.72)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();
  }

  // 4 antique bronze dome-head rivets around the vent flange
  for (let i = 0; i < 4; i += 1) {
    const a = Math.PI * 0.25 + i * Math.PI * 0.5;
    drawMetalRivet(
      ctx,
      Math.cos(a) * (r + 0.8),
      Math.sin(a) * (r + 0.8),
      1.85,
      theme.metalLight,
      theme.metalDark,
      theme.metalHighlight,
    );
  }

  // Recessed phase-timer ring groove + luminous progress arc
  const trackR = r - 3.6;
  ctx.beginPath();
  ctx.arc(0, 0, trackR, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(8, 12, 10, 0.72)';
  ctx.lineWidth = 3.0;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(
    0,
    0,
    trackR,
    -Math.PI * 0.5,
    -Math.PI * 0.5 + Math.PI * 2 * (erupting ? 1 - prog : prog),
  );
  ctx.strokeStyle = erupting ? '#d8ffea' : prog > 0.7 ? '#ffbe55' : '#5bd1a4';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.stroke();

  if (erupting) {
    // Layered rising airflow chevron ribbons + glowing spore puffs
    for (let i = 0; i < 3; i += 1) {
      const cycle = (elapsedSeconds * 2.9 + i * 0.333) % 1;
      const cy = r * 0.55 - cycle * r * 1.25;
      const alpha = Math.sin(cycle * Math.PI);

      ctx.strokeStyle = hexToRgba('#e0fff2', alpha * 0.92);
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-7.2, cy + 4.2);
      ctx.quadraticCurveTo(-0.5, cy - 3.2, 6.2, cy + 4.2);
      ctx.stroke();

      // Bioluminescent spore puff drifting up beside the wind ribbon
      const sx = (i - 1) * 7.5 + Math.sin(elapsedSeconds * 7 + i * 2) * 2.2;
      const sy = r * 0.45 - ((elapsedSeconds * 2.1 + i * 0.37) % 1) * r * 1.45;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.1, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba('#b8ffd9', alpha * 0.85);
      ctx.fill();
    }
  } else {
    // Swelling bioluminescent mushroom spore-pores inside the recessed vent
    const pores = [
      { dx: -6.2, dy: -2.2, baseR: 2.3 },
      { dx: 5.8, dy: -3.2, baseR: 2.1 },
      { dx: 0.4, dy: 5.8, baseR: 2.5 },
    ];
    for (let i = 0; i < pores.length; i += 1) {
      const p = pores[i]!;
      const pr = p.baseR + prog * 1.65;
      ctx.beginPath();
      ctx.arc(p.dx, p.dy, pr + 1.1, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(6, 16, 12, 0.78)';
      ctx.fill();

      const domeGrad = ctx.createRadialGradient(
        p.dx - pr * 0.3,
        p.dy - pr * 0.3,
        0.4,
        p.dx,
        p.dy,
        pr,
      );
      domeGrad.addColorStop(0, '#e6fff5');
      domeGrad.addColorStop(0.55, '#5bd1a4');
      domeGrad.addColorStop(1, '#1a5c44');
      ctx.beginPath();
      ctx.arc(p.dx, p.dy, pr, 0, Math.PI * 2);
      ctx.fillStyle = domeGrad;
      ctx.fill();
    }

    // Subtle upward airflow cue chevron insert at center
    drawPlayfieldInsert(ctx, {
      x: 0,
      y: -0.5,
      radius: 4.5,
      color: '#5bd1a4',
      lit: prog > 0.72,
      intensity: 0.25 + prog * 0.55,
      shape: 'chevron',
    });
  }

  ctx.restore();
}

/**
 * Renders Table 2's Rotating Prism Laser Turret (r=13 solid + prismatic aiming ray).
 * Matches Table 2's Candy Crystal Mine brushed-titanium + faceted ice-crystal + pink-dispersion craft.
 */
export function renderPrismTurret(
  ctx: CanvasRenderingContext2D,
  vis: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  elapsedSeconds = 0,
): void {
  const theme = getTableArtTheme(2);
  const { x, y, radius: r, pulse } = vis;
  const angle = vis.angle ?? -Math.PI * 0.5;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const jelly = computeBumperJellyScale(pulse, 0.22);

  drawCachedGlow(ctx, glowCache, x, y, '#6ec8ff', r * 2.5, 0.32 + pulse * 0.46);

  // Soft prismatic aiming guide beam + gliding focus chevrons (solid shapes, zero setLineDash)
  const guideLen = 116;
  ctx.save();
  const guideGrad = ctx.createLinearGradient(x, y, x + dx * guideLen, y + dy * guideLen);
  guideGrad.addColorStop(0, 'rgba(229, 249, 255, 0.68)');
  guideGrad.addColorStop(0.45, 'rgba(110, 200, 255, 0.34)');
  guideGrad.addColorStop(0.75, 'rgba(255, 153, 200, 0.16)');
  guideGrad.addColorStop(1, 'rgba(110, 200, 255, 0)');
  ctx.strokeStyle = guideGrad;
  ctx.lineWidth = 3.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + dx * (r + 3), y + dy * (r + 3));
  ctx.lineTo(x + dx * guideLen, y + dy * guideLen);
  ctx.stroke();

  // Animated light chevrons gliding outward along aiming line
  for (let i = 0; i < 3; i += 1) {
    const t = (elapsedSeconds * 0.85 + i / 3) % 1;
    const dist = r + 14 + t * (guideLen - r - 24);
    const alpha = Math.sin(t * Math.PI) * 0.62;
    ctx.save();
    ctx.translate(x + dx * dist, y + dy * dist);
    ctx.rotate(angle);
    ctx.strokeStyle = hexToRgba('#e5f9ff', alpha);
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-2.5, -3.2);
    ctx.lineTo(2.0, 0);
    ctx.lineTo(-2.5, 3.2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);

  // Fixed recessed brushed-titanium turntable pedestal embedded in the crystal board
  ctx.beginPath();
  ctx.arc(0, 0, r + 3.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(14, 24, 42, 0.82)';
  ctx.fill();

  const pedGrad = ctx.createLinearGradient(-r, -r, r, r);
  pedGrad.addColorStop(0, theme.metalHighlight);
  pedGrad.addColorStop(0.5, theme.metalMid);
  pedGrad.addColorStop(1, theme.metalShadow);
  ctx.beginPath();
  ctx.arc(0, 0, r + 2.0, 0, Math.PI * 2);
  ctx.fillStyle = pedGrad;
  ctx.fill();

  for (let i = 0; i < 4; i += 1) {
    const a = Math.PI * 0.25 + i * Math.PI * 0.5;
    drawMetalRivet(
      ctx,
      Math.cos(a) * (r + 0.5),
      Math.sin(a) * (r + 0.5),
      1.55,
      theme.metalLight,
      theme.metalDark,
      theme.metalHighlight,
    );
  }

  // Ground contact shadow beneath raised crystal turret body
  ctx.beginPath();
  ctx.ellipse(SHADOW_OFFSET_X, SHADOW_OFFSET_Y, r * 0.96, r * 0.88, 0, 0, Math.PI * 2);
  ctx.fillStyle = SHADOW_COLOR;
  ctx.fill();

  ctx.scale(jelly.sx, jelly.sy);

  // Rotating faceted ice-crystal prism head + twin machined silver emitter prongs
  ctx.save();
  ctx.rotate(angle);

  // Twin brushed-titanium emitter rails flanking the forward focus crystal
  const prongGrad = ctx.createLinearGradient(0, -6, r + 4, 6);
  prongGrad.addColorStop(0, '#f4faff');
  prongGrad.addColorStop(0.55, '#8fa4bc');
  prongGrad.addColorStop(1, '#3b506b');
  ctx.fillStyle = prongGrad;
  ctx.strokeStyle = 'rgba(18, 30, 48, 0.78)';
  ctx.lineWidth = 0.9;

  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(2, side * 5.2);
    ctx.lineTo(r + 3.8, side * 3.4);
    ctx.lineTo(r + 1.8, side * 1.4);
    ctx.lineTo(2, side * 2.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Cut 6-sided faceted crystal body (lit top-left + shaded bottom-right + candy-pink dispersion ridge)
  const hexR = r - 0.6;
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3;
    pts.push({ x: Math.cos(a) * hexR, y: Math.sin(a) * hexR });
  }

  // Base deep crystal silhouette
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const p = pts[i]!;
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fillStyle = '#256bb0';
  ctx.fill();

  // Individual cut facets converging at center (0,0) for realistic gem shading
  const facetColors = [
    pulse > 0.2 ? '#ffffff' : '#d6f7ff',
    pulse > 0.2 ? '#c4f0ff' : '#7ad6ff',
    '#3483c9',
    '#1b4c82',
    '#2f73b8',
    pulse > 0.2 ? '#ffe3f2' : '#9ee5ff',
  ];
  for (let i = 0; i < 6; i += 1) {
    const pA = pts[i]!;
    const pB = pts[(i + 1) % 6]!;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(pA.x, pA.y);
    ctx.lineTo(pB.x, pB.y);
    ctx.closePath();
    ctx.fillStyle = facetColors[i]!;
    ctx.fill();
  }

  // Candy-pink prismatic dispersion highlight ridge along forward axis (echoing renderPrismReflector)
  ctx.beginPath();
  ctx.moveTo(-hexR * 0.85, 0);
  ctx.lineTo(hexR, 0);
  ctx.strokeStyle = 'rgba(255, 178, 224, 0.92)';
  ctx.lineWidth = 1.65;
  ctx.stroke();

  // Crisp frosted-white facet bevel outline
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const p = pts[i]!;
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.strokeStyle = '#e8faff';
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Glowing forward diamond focus crystal at emitter muzzle
  ctx.beginPath();
  ctx.moveTo(r + 5.2, 0);
  ctx.lineTo(r + 0.8, -2.5);
  ctx.lineTo(r - 2.2, 0);
  ctx.lineTo(r + 0.8, 2.5);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#6ec8ff';
  ctx.lineWidth = 1.0;
  ctx.stroke();

  ctx.restore();

  // Center domed crystal focus gem with top-left specular pinpoint
  const gemGrad = ctx.createRadialGradient(-1.5, -1.5, 0.5, 0, 0, 4.8);
  gemGrad.addColorStop(0, '#ffffff');
  gemGrad.addColorStop(0.5, '#b6f0ff');
  gemGrad.addColorStop(1, '#3184cc');
  ctx.beginPath();
  ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
  ctx.fillStyle = gemGrad;
  ctx.fill();
  ctx.strokeStyle = '#eefcff';
  ctx.lineWidth = 1.0;
  ctx.stroke();

  ctx.restore();
}

/**
 * Renders Table 2's fired piercing prismatic crystal laser beam with sapphire aura,
 * candy-pink dispersion shimmer, ice-cyan body, white core, and starburst endpoints.
 */
export function renderPrismLaserBeam(
  ctx: CanvasRenderingContext2D,
  laser: ActivePrismLaser,
  glowCache: OffscreenGlowCache,
): void {
  const progress = Math.max(0, Math.min(1, laser.elapsed / laser.duration));
  const alpha = 1 - progress;
  if (alpha <= 0.01) return;

  drawCachedGlow(ctx, glowCache, laser.startX, laser.startY, '#6ec8ff', 30, alpha * 0.78);
  drawCachedGlow(ctx, glowCache, laser.endX, laser.endY, '#ff99c8', 26, alpha * 0.72);
  drawCachedSparkle(ctx, glowCache, laser.startX, laser.startY, '#e5f9ff', 12, alpha * 0.9);
  drawCachedSparkle(ctx, glowCache, laser.endX, laser.endY, '#fff0f8', 11, alpha * 0.9);

  ctx.save();
  ctx.lineCap = 'round';

  // Outer sapphire refraction halo
  ctx.strokeStyle = hexToRgba('#6ec8ff', alpha * 0.42);
  ctx.lineWidth = 13 * (1 - progress * 0.45);
  ctx.beginPath();
  ctx.moveTo(laser.startX, laser.startY);
  ctx.lineTo(laser.endX, laser.endY);
  ctx.stroke();

  // Candy-pink chromatic prism dispersion fringe
  ctx.strokeStyle = hexToRgba('#ff99c8', alpha * 0.52);
  ctx.lineWidth = 7.5 * (1 - progress * 0.42);
  ctx.beginPath();
  ctx.moveTo(laser.startX, laser.startY);
  ctx.lineTo(laser.endX, laser.endY);
  ctx.stroke();

  // Luminous ice-cyan core
  ctx.strokeStyle = hexToRgba('#b8eeff', alpha * 0.9);
  ctx.lineWidth = 4.4 * (1 - progress * 0.35);
  ctx.beginPath();
  ctx.moveTo(laser.startX, laser.startY);
  ctx.lineTo(laser.endX, laser.endY);
  ctx.stroke();

  // Pure white incandescent laser filament
  ctx.strokeStyle = hexToRgba('#ffffff', alpha);
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(laser.startX, laser.startY);
  ctx.lineTo(laser.endX, laser.endY);
  ctx.stroke();

  ctx.restore();
}

/**
 * Renders Table 3's Astral Gravity Well (outer r=56 orbital field + inner r=12 elastic repulsion core)
 * matching Table 3's gilded antique-brass astrolabe, recessed cosmic vortex well, and domed star-jewel craft.
 * Zero shadowBlur, zero setLineDash.
 */
export function renderGravityWell(
  ctx: CanvasRenderingContext2D,
  vis: MechanicVisualState,
  glowCache: OffscreenGlowCache,
): void {
  const theme = getTableArtTheme(3);
  const { x, y, radius: coreR, pulse } = vis;
  const outerR = vis.outerRadius ?? 56;
  const swirl = vis.angle ?? 0;
  const jelly = computeBumperJellyScale(pulse, 0.24);

  drawCachedGlow(ctx, glowCache, x, y, '#c490ff', outerR * 1.0, 0.24 + pulse * 0.2);

  ctx.save();
  ctx.translate(x, y);

  // Subtle radial astral gravity warp nebula disc
  const wellGrad = ctx.createRadialGradient(0, 0, coreR, 0, 0, outerR);
  wellGrad.addColorStop(0, 'rgba(196, 144, 255, 0.36)');
  wellGrad.addColorStop(0.42, 'rgba(98, 56, 168, 0.18)');
  wellGrad.addColorStop(0.82, 'rgba(54, 30, 96, 0.08)');
  wellGrad.addColorStop(1, 'rgba(30, 16, 56, 0)');
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.fillStyle = wellGrad;
  ctx.fill();

  // Faint engraved gilded-brass astrolabe degree ring + 12 celestial tick marks
  ctx.beginPath();
  ctx.arc(0, 0, outerR - 1.5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(226, 192, 107, 0.22)';
  ctx.lineWidth = 1.0;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(226, 192, 107, 0.34)';
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 12; i += 1) {
    const a = (i * Math.PI * 2) / 12;
    const innerTick = i % 3 === 0 ? outerR - 6.5 : outerR - 4.2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * innerTick, Math.sin(a) * innerTick);
    ctx.lineTo(Math.cos(a) * (outerR - 1.5), Math.sin(a) * (outerR - 1.5));
    ctx.stroke();
  }

  // Counter-rotating gilded antique-brass & starlight armillary rings with orbiting star beads
  ctx.lineCap = 'round';
  const rings = [
    {
      rr: outerR - 5.5,
      dir: 0.9,
      arcLen: 1.02,
      color: 'rgba(226, 192, 107, 0.56)',
      bead: '#fff2c4',
      lw: 1.65,
    },
    {
      rr: outerR * 0.62,
      dir: -1.45,
      arcLen: 0.92,
      color: 'rgba(196, 144, 255, 0.64)',
      bead: '#f0d8ff',
      lw: 1.85,
    },
  ];
  for (let rIdx = 0; rIdx < rings.length; rIdx += 1) {
    const ring = rings[rIdx]!;
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = ring.lw;
    for (let i = 0; i < 3; i += 1) {
      const a0 = swirl * ring.dir + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(0, 0, ring.rr, a0, a0 + ring.arcLen);
      ctx.stroke();

      // Leading starlight orbital bead
      const leadA = a0 + ring.arcLen;
      ctx.beginPath();
      ctx.arc(
        Math.cos(leadA) * ring.rr,
        Math.sin(leadA) * ring.rr,
        rIdx === 0 ? 2.1 : 1.7,
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = ring.bead;
      ctx.fill();
    }
  }

  // Recessed cosmic vortex socket anchoring the central elastic repulsion orb
  drawRecessedWell(ctx, {
    x: 0,
    y: 0,
    radius: coreR + 4.8,
    rimLight: theme.metalLight,
    rimDark: theme.metalDark,
    glowColor: '#c490ff',
    glowAlpha: 0.55 + pulse * 0.35,
    swirlAngle: swirl * 1.9,
    swirlArms: 4,
  });

  // Ground contact shadow beneath the raised domed astral core
  ctx.beginPath();
  ctx.ellipse(SHADOW_OFFSET_X, SHADOW_OFFSET_Y, coreR * 1.04, coreR * 0.9, 0, 0, Math.PI * 2);
  ctx.fillStyle = SHADOW_COLOR;
  ctx.fill();

  ctx.scale(jelly.sx, jelly.sy);

  // Gilded antique-brass clamping collar (matching renderStarWheel & renderMushroomBumper)
  const collarGrad = ctx.createLinearGradient(-coreR, -coreR, coreR, coreR);
  collarGrad.addColorStop(0, theme.metalHighlight);
  collarGrad.addColorStop(0.5, theme.metalLight);
  collarGrad.addColorStop(1, theme.metalDark);
  ctx.beginPath();
  ctx.arc(0, 0, coreR + 0.6, 0, Math.PI * 2);
  ctx.fillStyle = collarGrad;
  ctx.fill();
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = 'rgba(18, 10, 32, 0.8)';
  ctx.stroke();

  // 3D domed astral star-jewel core lit from top-left 35°
  const domeR = Math.max(4, coreR - 2.2);
  const coreGrad = ctx.createRadialGradient(-domeR * 0.32, -domeR * 0.34, 1.0, 0, 0, domeR);
  coreGrad.addColorStop(0, '#fff9df');
  coreGrad.addColorStop(0.36, pulse > 0.2 ? '#ffe599' : '#d2a3ff');
  coreGrad.addColorStop(0.78, '#5a3299');
  coreGrad.addColorStop(1, '#241046');
  ctx.beginPath();
  ctx.arc(0, 0, domeR, 0, Math.PI * 2);
  ctx.fillStyle = coreGrad;
  ctx.fill();

  // Top-left crescent specular gloss reflection
  ctx.beginPath();
  ctx.arc(0, 0, domeR - 1.1, Math.PI * 1.08, Math.PI * 1.56);
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.stroke();

  // Sculpted 4-point gilded starlight emblem inside the jewel dome
  ctx.save();
  ctx.rotate(swirl * 0.4);
  ctx.fillStyle = '#fff6d1';
  ctx.beginPath();
  ctx.moveTo(0, -5.8);
  ctx.lineTo(1.65, -1.65);
  ctx.lineTo(5.8, 0);
  ctx.lineTo(1.65, 1.65);
  ctx.lineTo(0, 5.8);
  ctx.lineTo(-1.65, 1.65);
  ctx.lineTo(-5.8, 0);
  ctx.lineTo(-1.65, -1.65);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
}
