import type { TableNumber } from '../../data/biomes';
import type { FlipperGeometryConfig, TableLayout } from '../tableBuilder';
import type { CanvasFactory, OffscreenCanvasLike } from './offscreenCache';
import { hexToRgba, type TableArtTheme } from './playfieldInserts';

const MICRO_TILE_SIZE = 64;

/**
 * Deterministic integer hash -> [0, 1) for zero-Math.random procedural micro-textures.
 */
function tileHash(x: number, y: number, salt: number): number {
  let n = Math.imul(x + 37, 374761393) + Math.imul(y + 17, 668265263) + Math.imul(salt, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : value | 0;
}

/**
 * One-time offscreen 64x64 procedural micro-texture tile cache per tableNumber.
 * Generates deterministic low-contrast ImageData tiles once at backdrop bake time
 * (never called per frame) and degrades gracefully in headless/no-DOM environments.
 */
export class MicroTextureCache {
  private readonly tiles = new Map<TableNumber, OffscreenCanvasLike>();
  private readonly createCanvas: CanvasFactory;

  constructor(createCanvas?: CanvasFactory) {
    this.createCanvas =
      createCanvas ??
      ((width: number, height: number) => {
        if (typeof OffscreenCanvas !== 'undefined') {
          return new OffscreenCanvas(width, height);
        }
        return null;
      });
  }

  getTile(tableNumber: TableNumber): OffscreenCanvasLike | null {
    const cached = this.tiles.get(tableNumber);
    if (cached) return cached;

    const canvas = this.createCanvas(MICRO_TILE_SIZE, MICRO_TILE_SIZE);
    if (!canvas) return null;

    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
    if (
      !ctx ||
      typeof ctx.createImageData !== 'function' ||
      typeof ctx.putImageData !== 'function'
    ) {
      canvas.width = 0;
      canvas.height = 0;
      return null;
    }

    const img = ctx.createImageData(MICRO_TILE_SIZE, MICRO_TILE_SIZE);
    const data = img.data;
    const size = MICRO_TILE_SIZE;

    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const idx = (y * size + x) * 4;
        const n1 = tileHash(x, y, tableNumber * 13 + 1);
        const n2 = tileHash(x >> 1, y >> 1, tableNumber * 29 + 7);

        let r = 128;
        let g = 128;
        let b = 128;
        const a = 255;

        if (tableNumber === 1) {
          // Table 1 (Mushroom Grotto): vertical fine woodgrain fibers + faint mossy micro-specks
          const fiberWave = Math.sin(
            ((x + Math.sin((y / size) * Math.PI * 2) * 1.4) / size) * Math.PI * 10,
          );
          const verticalStreak = tileHash(x, y >> 2, 101);
          const lum = 112 + fiberWave * 28 + (verticalStreak - 0.5) * 40 + (n1 - 0.5) * 26;
          const isMoss = n2 > 0.78 && n1 > 0.58;
          r = isMoss ? lum * 0.72 : lum * 1.06;
          g = isMoss ? lum * 1.28 : lum * 0.96;
          b = isMoss ? lum * 0.86 : lum * 0.74;
        } else if (tableNumber === 2) {
          // Table 2 (Crystal Mine): fine obsidian crystal-sand grain + diagonal cool micro-refraction facets
          const diag = ((x + y) % 16) / 16;
          const facet = diag < 0.22 ? 26 : diag > 0.78 ? -20 : 0;
          const glint = n1 > 0.955 ? 70 : 0;
          const base = 118 + (n1 - 0.5) * 56 + (n2 - 0.5) * 24 + facet + glint;
          r = base * 0.82;
          g = base * 1.04;
          b = base * 1.24;
        } else if (tableNumber === 3) {
          // Table 3 (Starlight Ruins): frosted slate stone grain + sparse stardust gold-leaf flecks
          const stone = 110 + (n1 - 0.5) * 52 + (n2 - 0.5) * 34;
          const isGoldFleck = n1 > 0.972 && n2 > 0.45;
          if (isGoldFleck) {
            r = 248;
            g = 218;
            b = 132;
          } else {
            r = stone * 0.92;
            g = stone * 0.88;
            b = stone * 1.12;
          }
        } else if (tableNumber === 4) {
          // Table 4 (Molten Forge): coarse cast-iron / basalt micro-pores + dark brushed iron streaks
          // Luminance strictly suppressed to preserve high contrast for red charge bars & purple curses
          const brushed = tileHash(x >> 2, y, 409);
          const pore = n1 < 0.14 ? -44 : 0;
          const base = 88 + (brushed - 0.5) * 44 + (n1 - 0.5) * 42 + pore;
          r = base * 0.96;
          g = base * 0.92;
          b = base * 0.9;
        } else {
          // Table 5 (Shadow Belfry): dark obsidian slate grain + restrained moonlit silver flecks
          const slate = 82 + (n1 - 0.5) * 38 + (n2 - 0.5) * 24;
          const silverFleck = n1 > 0.978 && n2 > 0.5;
          if (silverFleck) {
            r = 168;
            g = 176;
            b = 204;
          } else {
            r = slate * 0.88;
            g = slate * 0.9;
            b = slate * 1.08;
          }
        }

        data[idx] = clampByte(r);
        data[idx + 1] = clampByte(g);
        data[idx + 2] = clampByte(b);
        data[idx + 3] = a;
      }
    }

    ctx.putImageData(img, 0, 0);
    this.tiles.set(tableNumber, canvas);
    return canvas;
  }

  getEntryCount(): number {
    return this.tiles.size;
  }

  clear(): void {
    for (const tile of this.tiles.values()) {
      tile.width = 0;
      tile.height = 0;
    }
    this.tiles.clear();
  }
}

/**
 * Overlays the pre-baked procedural micro-texture pattern onto the playfield surface
 * with strictly restrained alpha (0.042 - 0.055) so surface realism never adds visual noise.
 */
export function applyProceduralMicroTexture(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  textureCache?: MicroTextureCache,
): boolean {
  if (!textureCache || typeof ctx.createPattern !== 'function') return false;
  const tile = textureCache.getTile(layout.tableNumber);
  if (!tile) return false;

  const pattern = ctx.createPattern(tile as CanvasImageSource, 'repeat');
  if (!pattern) return false;

  const alphaByTable: Record<TableNumber, number> = {
    1: 0.056,
    2: 0.048,
    3: 0.048,
    4: 0.044,
    5: 0.044,
  };

  ctx.save();
  ctx.globalAlpha = alphaByTable[layout.tableNumber];
  ctx.fillStyle = pattern;
  ctx.fillRect(
    layout.bounds.left,
    0,
    layout.launchLane.dividerX - layout.bounds.left,
    layout.worldHeight,
  );
  ctx.restore();
  return true;
}

function drawFlipperSweepWear(ctx: CanvasRenderingContext2D, flipper: FlipperGeometryConfig): void {
  const startA = Math.min(flipper.restAngle, flipper.activeAngle);
  const endA = Math.max(flipper.restAngle, flipper.activeAngle);
  const radii = [flipper.length * 0.56, flipper.length * 0.76, flipper.length * 0.92];

  for (let i = 0; i < radii.length; i += 1) {
    ctx.beginPath();
    ctx.arc(flipper.pivot.x, flipper.pivot.y, radii[i]!, startA, endA);
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.036 + i * 0.008).toFixed(3)})`;
    ctx.lineWidth = i === 1 ? 2.4 : 1.35;
    ctx.stroke();
  }
}

/**
 * Bakes subtle real-pinball clearcoat ball-track micro-wear (alpha 0.035 - 0.055)
 * across flipper sweep arcs, launch lane center groove, upward rail entrances, and bumper zones.
 */
export function drawPlayfieldClearcoatWear(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
): void {
  ctx.save();
  ctx.lineCap = 'round';

  // 1. Flipper sweep sector concentric wear arcs (lower + upper flippers)
  drawFlipperSweepWear(ctx, layout.flippers.left);
  drawFlipperSweepWear(ctx, layout.flippers.right);
  if (layout.flippers.upperLeft) {
    drawFlipperSweepWear(ctx, layout.flippers.upperLeft);
  }
  if (layout.flippers.upperRight) {
    drawFlipperSweepWear(ctx, layout.flippers.upperRight);
  }

  // 2. Launch lane steel ball vertical clearcoat scuff tracks
  const ll = layout.launchLane;
  for (const [offsetX, width, alpha] of [
    [0, 2.6, 0.048],
    [-3.2, 1.1, 0.035],
    [3.2, 1.1, 0.035],
  ] as const) {
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(ll.centerX + offsetX, ll.gateTopY + 12);
    ctx.lineTo(ll.centerX + offsetX, ll.restY + 14);
    ctx.stroke();
  }

  // 3. Left & right upward return rail entrance & upper exit curve wear arcs
  if (layout.isTwinDeck) {
    // Left return rail entrance flare (around x = 29.5, y = 836)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.044)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(64, 886);
    ctx.quadraticCurveTo(32, 868, 29.5, 826);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.036)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(74, 896);
    ctx.quadraticCurveTo(38, 874, 34, 830);
    ctx.stroke();

    // Right return rail entrance flare (around x = 302.5, y = 836)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.044)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(268, 886);
    ctx.quadraticCurveTo(300, 868, 302.5, 826);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.036)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(258, 896);
    ctx.quadraticCurveTo(294, 874, 298, 830);
    ctx.stroke();

    // Upper exit curves where balls spill out of the return rails into the upper deck
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.038)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(29.5, 514);
    ctx.quadraticCurveTo(34, 480, 58, 456);
    ctx.moveTo(302.5, 514);
    ctx.quadraticCurveTo(298, 480, 274, 456);
    ctx.stroke();
  }

  // 4. Concentric high-traffic bumper surround scuff halos (especially lower-deck bumpers)
  for (let i = 0; i < layout.bumpers.length; i += 1) {
    const b = layout.bumpers[i]!;
    const isLower = b.y > layout.worldHeight * 0.5;
    const baseAlpha = isLower ? 0.048 : 0.036;

    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius + 7.5, 0.25, Math.PI * 1.82);
    ctx.strokeStyle = `rgba(255, 255, 255, ${baseAlpha.toFixed(3)})`;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius + 14.5, 1.1, Math.PI * 2.45);
    ctx.strokeStyle = `rgba(255, 255, 255, ${(baseAlpha * 0.78).toFixed(3)})`;
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws 2.5D inner cabinet side blades (3.5-4.5u dark beveled walls inside left/right outer rails
 * with vertical depth darkening) plus a slightly suspended (+4, +6) overhang shadow beneath the top arch.
 */
export function drawInnerCabinetSideBlades(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  theme: TableArtTheme,
): void {
  const h = layout.worldHeight;
  const left = layout.bounds.left;
  const right = layout.bounds.right;
  const divX = layout.launchLane.dividerX;
  const bladeW = 4.2;

  ctx.save();

  const bladeTint =
    theme.tableNumber === 1
      ? { top: 'rgba(22, 26, 18, 0.56)', mid: 'rgba(13, 18, 12, 0.68)', bot: 'rgba(6, 9, 6, 0.84)' }
      : theme.tableNumber === 2
        ? {
            top: 'rgba(14, 24, 38, 0.56)',
            mid: 'rgba(9, 16, 28, 0.68)',
            bot: 'rgba(4, 8, 16, 0.84)',
          }
        : theme.tableNumber === 3
          ? {
              top: 'rgba(20, 14, 34, 0.56)',
              mid: 'rgba(12, 8, 22, 0.68)',
              bot: 'rgba(5, 3, 12, 0.84)',
            }
          : theme.tableNumber === 5
            ? {
                top: 'rgba(18, 20, 34, 0.62)',
                mid: 'rgba(11, 13, 24, 0.74)',
                bot: 'rgba(5, 6, 12, 0.88)',
              }
            : {
                top: 'rgba(24, 18, 18, 0.62)',
                mid: 'rgba(14, 10, 11, 0.74)',
                bot: 'rgba(6, 4, 5, 0.88)',
              };

  const bladeTopY = layout.singleScreen ? layout.bounds.top + 32 : 108;
  const rimHighlightBoost = theme.tableNumber === 4 || theme.tableNumber === 5;

  // Left inner cabinet side blade (angled inward recessed box wall)
  const leftBladeGrad = ctx.createLinearGradient(left, bladeTopY, left + bladeW, h);
  leftBladeGrad.addColorStop(0, bladeTint.top);
  leftBladeGrad.addColorStop(0.5, bladeTint.mid);
  leftBladeGrad.addColorStop(1, bladeTint.bot);
  ctx.fillStyle = leftBladeGrad;
  ctx.beginPath();
  ctx.moveTo(left, bladeTopY);
  ctx.lineTo(left + bladeW, bladeTopY + 6);
  ctx.lineTo(left + bladeW, h - 4);
  ctx.lineTo(left, h);
  ctx.closePath();
  ctx.fill();

  // Fine inner cabinet top-rim catch-light along left side blade
  ctx.strokeStyle = hexToRgba(theme.metalHighlight, rimHighlightBoost ? 0.34 : 0.24);
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(left + 0.5, bladeTopY + 2);
  ctx.lineTo(left + 0.5, h - 8);
  ctx.stroke();

  // Right outer cabinet inner side blade (inside right launch lane wall)
  const rightBladeGrad = ctx.createLinearGradient(right - bladeW, bladeTopY, right, h);
  rightBladeGrad.addColorStop(0, bladeTint.top);
  rightBladeGrad.addColorStop(0.55, bladeTint.mid);
  rightBladeGrad.addColorStop(1, bladeTint.bot);
  ctx.fillStyle = rightBladeGrad;
  ctx.beginPath();
  ctx.moveTo(right, bladeTopY);
  ctx.lineTo(right - bladeW, bladeTopY + 6);
  ctx.lineTo(right - bladeW, h - 4);
  ctx.lineTo(right, h);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = hexToRgba(theme.metalHighlight, rimHighlightBoost ? 0.28 : 0.2);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(right - 0.5, bladeTopY + 2);
  ctx.lineTo(right - 0.5, h - 8);
  ctx.stroke();

  // Launch divider inner cheek blade (gives box depth on right side of main playfield)
  const divBladeGrad = ctx.createLinearGradient(divX - 3.6, layout.launchLane.gateBottomY, divX, h);
  divBladeGrad.addColorStop(0, bladeTint.top);
  divBladeGrad.addColorStop(1, bladeTint.bot);
  ctx.fillStyle = divBladeGrad;
  ctx.fillRect(divX - 3.6, layout.launchLane.gateBottomY, 3.6, h - layout.launchLane.gateBottomY);

  ctx.strokeStyle = hexToRgba(theme.metalHighlight, rimHighlightBoost ? 0.24 : 0.16);
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(divX - 3.5, layout.launchLane.gateBottomY + 2);
  ctx.lineTo(divX - 3.5, h - 8);
  ctx.stroke();

  // Suspended overhang shadow beneath top cabinet arch edge (+4, +6 offset)
  if (layout.archPoints.length >= 2) {
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.lineWidth = 7.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const first = layout.archPoints[0]!;
    ctx.moveTo(first.x + 4, first.y + 6);
    for (let i = 1; i < layout.archPoints.length; i += 1) {
      const pt = layout.archPoints[i]!;
      ctx.lineTo(pt.x + 4, pt.y + 6);
    }
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}
