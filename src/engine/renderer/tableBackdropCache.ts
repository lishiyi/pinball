import { DECK_SPLIT_Y } from '../cameraController';
import type { SegmentCollider } from '../mechanics/types';
import type { TableLayout } from '../tableBuilder';
import { drawTable5Surface } from './belfryRenderer';
import { renderElevatedRampOverLayer, renderElevatedRampUnderLayer } from './elevatedRampRenderer';
import { renderMasterMatrixStatic } from './entities/masterMatrixRenderer';
import {
  renderUpperBallistaStatic,
  renderUpperSaucerStatic,
} from './entities/upperBallistaSaucerRenderer';
import {
  renderLowerLaunchDiverterStatic,
  renderUpperDiverterStatic,
} from './entities/upperDiverterRenderer';
import { renderLockVaultStatic } from './lockVaultRenderer';
import type { CanvasFactory, OffscreenCanvasLike } from './offscreenCache';
import {
  drawMetalRivet,
  drawPlayfieldInsert,
  getTableArtTheme,
  getTableRivetColors,
  hexToRgba,
  SHADOW_COLOR,
  SHADOW_OFFSET_X,
  SHADOW_OFFSET_Y,
  type TableArtTheme,
} from './playfieldInserts';
import { getTableArtConfig, type TableBackdropArtStatus } from './tableArtManifest';
import { drawCampLandmarkStatic, drawPlayfieldShotGuideRibbons } from './tableGuidesRenderer';
import {
  applyProceduralMicroTexture,
  drawInnerCabinetSideBlades,
  drawPlayfieldClearcoatWear,
  MicroTextureCache,
} from './tableRealismBackdrop';

export const MAX_BACKDROP_ENTRIES = 2;

function releaseCanvasMemory(canvas: OffscreenCanvasLike): void {
  canvas.width = 0;
  canvas.height = 0;
}

function clampBackdropDpr(dpr: number): number {
  const safe = Number.isFinite(dpr) ? dpr : 1;
  return Math.round(Math.min(2, Math.max(1, safe)) * 4) / 4;
}

/**
 * Deterministic [0, 1) hash for static procedural grain and starfield generation.
 */
function deterministicUnit(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Draws Table 1 (Mushroom Grotto): deep forest woodgrain, moss gradient,
 * smooth organic Bezier mycelium dark veins, and subtle botanical crest watermarks.
 */
function drawTable1Surface(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  theme: TableArtTheme,
): void {
  const w = layout.width;
  const h = layout.worldHeight;
  const cx = layout.playfieldCenterX;

  // Base wood/moss diagonal-vertical gradient (top-left 35° illuminated)
  const baseGrad = ctx.createLinearGradient(0, 0, w * 0.65, h);
  baseGrad.addColorStop(0, '#2a3d31');
  baseGrad.addColorStop(0.28, theme.bgTop);
  baseGrad.addColorStop(0.55, theme.bgUpperMid);
  baseGrad.addColorStop(0.78, theme.bgLowerMid);
  baseGrad.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Warm recessed forest-wood grain fibers (very subtle vertical wavy bands)
  ctx.save();
  for (let i = 0; i < 18; i += 1) {
    const x0 = 18 + i * 17.5;
    const isWarm = i % 3 === 0;
    ctx.strokeStyle = isWarm ? 'rgba(199, 154, 91, 0.042)' : 'rgba(8, 16, 12, 0.09)';
    ctx.lineWidth = isWarm ? 1.4 : 2.2;
    ctx.beginPath();
    ctx.moveTo(x0, 20);
    for (let y = 120; y <= h; y += 160) {
      const sway = Math.sin(y * 0.008 + i * 1.15) * 4.5;
      ctx.quadraticCurveTo(x0 + sway * 1.4, y - 80, x0 + sway, y);
    }
    ctx.stroke();
  }

  // Soft mossy radial pools (low luminance so enemies & ball pop cleanly)
  const mossPools = [
    { x: 90, y: 260, r: 95, color: '#3b6b50', alpha: 0.14 },
    { x: 255, y: 420, r: 88, color: '#2e5945', alpha: 0.12 },
    { x: 166, y: 820, r: 120, color: '#37664c', alpha: 0.13 },
    { x: 92, y: 1080, r: 82, color: '#4c3e26', alpha: 0.11 },
  ];
  for (const pool of mossPools) {
    const g = ctx.createRadialGradient(pool.x, pool.y, 4, pool.x, pool.y, pool.r);
    g.addColorStop(0, hexToRgba(pool.color, pool.alpha));
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(pool.x, pool.y, pool.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Organic curved Bezier mycelium tendrils along left/right margins (continuous, never dashed)
  ctx.lineCap = 'round';
  const veinSeeds = [
    { sy: 150, dir: 1, span: 96 },
    { sy: 340, dir: -1, span: 104 },
    { sy: 470, dir: 1, span: 84 },
    { sy: 740, dir: 1, span: 92 },
    { sy: 900, dir: -1, span: 98 },
    { sy: 1050, dir: 1, span: 86 },
  ];
  for (let i = 0; i < veinSeeds.length; i += 1) {
    const v = veinSeeds[i]!;
    const startX = v.dir > 0 ? layout.bounds.left + 4 : layout.launchLane.dividerX - 4;
    const endX = startX + v.dir * v.span;
    const ctrl1X = startX + v.dir * (v.span * 0.42);
    const ctrl2X = startX + v.dir * (v.span * 0.72);
    ctx.strokeStyle = 'rgba(130, 218, 174, 0.085)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(startX, v.sy);
    ctx.bezierCurveTo(ctrl1X, v.sy - 26, ctrl2X, v.sy + 34, endX, v.sy + 14);
    ctx.stroke();

    // Secondary fine tendril branch
    ctx.strokeStyle = 'rgba(199, 154, 91, 0.065)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(ctrl1X, v.sy - 8);
    ctx.quadraticCurveTo(ctrl2X, v.sy - 32, endX - v.dir * 14, v.sy - 24);
    ctx.stroke();

    // Tiny spore node at tip
    ctx.fillStyle = 'rgba(130, 218, 174, 0.11)';
    ctx.beginPath();
    ctx.arc(endX, v.sy + 14, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle central botanical forest crest watermarks (upper & lower deck center axis)
  for (const cy of [332, 956]) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = 'rgba(199, 154, 91, 0.09)';
    ctx.lineWidth = 1.2;

    // Outer filigree ring
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(91, 209, 164, 0.075)';
    ctx.stroke();

    // 4-way symmetrical leaf-crest petals
    for (let k = 0; k < 4; k += 1) {
      ctx.save();
      ctx.rotate((Math.PI * k) / 2);
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.quadraticCurveTo(14, -30, 0, -48);
      ctx.quadraticCurveTo(-14, -30, 0, -14);
      ctx.strokeStyle = 'rgba(199, 154, 91, 0.08)';
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws Table 2 (Candy Crystal Mine): deep cavern geode low-poly faceted surface,
 * faint cool refraction crease lines, and prism crest watermarks.
 */
function drawTable2Surface(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  theme: TableArtTheme,
): void {
  const w = layout.width;
  const h = layout.worldHeight;
  const cx = layout.playfieldCenterX;

  const baseGrad = ctx.createLinearGradient(0, 0, w * 0.7, h);
  baseGrad.addColorStop(0, '#1e3459');
  baseGrad.addColorStop(0.32, theme.bgTop);
  baseGrad.addColorStop(0.62, theme.bgLowerMid);
  baseGrad.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Deterministic triangulated low-poly geode facets
  ctx.save();
  const cols = 6;
  const rows = 20;
  const cellW = (layout.launchLane.dividerX - layout.bounds.left) / cols;
  const cellH = h / rows;

  const pts: { x: number; y: number }[][] = [];
  for (let r = 0; r <= rows; r += 1) {
    const rowPts: { x: number; y: number }[] = [];
    for (let c = 0; c <= cols; c += 1) {
      const jitterX =
        c === 0 || c === cols ? 0 : (deterministicUnit(r * 31 + c * 17 + 5) - 0.5) * cellW * 0.52;
      const jitterY =
        r === 0 || r === rows ? 0 : (deterministicUnit(r * 43 + c * 23 + 9) - 0.5) * cellH * 0.48;
      rowPts.push({
        x: layout.bounds.left + c * cellW + jitterX,
        y: r * cellH + jitterY,
      });
    }
    pts.push(rowPts);
  }

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const p00 = pts[r]![c]!;
      const p10 = pts[r]![c + 1]!;
      const p01 = pts[r + 1]![c]!;
      const p11 = pts[r + 1]![c + 1]!;

      const shadeA = deterministicUnit(r * 19 + c * 37 + 1);
      const shadeB = deterministicUnit(r * 29 + c * 13 + 7);

      // Triangle A
      ctx.beginPath();
      ctx.moveTo(p00.x, p00.y);
      ctx.lineTo(p10.x, p10.y);
      ctx.lineTo(p11.x, p11.y);
      ctx.closePath();
      ctx.fillStyle =
        shadeA > 0.52
          ? `rgba(140, 212, 255, ${(0.018 + (shadeA - 0.5) * 0.055).toFixed(3)})`
          : `rgba(5, 11, 24, ${(0.05 + (0.52 - shadeA) * 0.14).toFixed(3)})`;
      ctx.fill();

      // Triangle B
      ctx.beginPath();
      ctx.moveTo(p00.x, p00.y);
      ctx.lineTo(p11.x, p11.y);
      ctx.lineTo(p01.x, p01.y);
      ctx.closePath();
      ctx.fillStyle =
        shadeB > 0.56
          ? `rgba(195, 232, 255, ${(0.015 + (shadeB - 0.55) * 0.045).toFixed(3)})`
          : `rgba(6, 12, 26, ${(0.04 + (0.56 - shadeB) * 0.12).toFixed(3)})`;
      ctx.fill();

      // Subtle cool crystal facet seam lines
      ctx.strokeStyle = 'rgba(155, 220, 255, 0.045)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(p00.x, p00.y);
      ctx.lineTo(p11.x, p11.y);
      ctx.stroke();
    }
  }

  // Faint diagonal refraction shards
  ctx.strokeStyle = 'rgba(180, 236, 255, 0.075)';
  ctx.lineWidth = 1.1;
  const rays = [
    { x1: 30, y1: 190, x2: 120, y2: 280 },
    { x1: 298, y1: 220, x2: 210, y2: 318 },
    { x1: 42, y1: 770, x2: 144, y2: 862 },
    { x1: 290, y1: 815, x2: 196, y2: 912 },
  ];
  for (const ray of rays) {
    ctx.beginPath();
    ctx.moveTo(ray.x1, ray.y1);
    ctx.lineTo(ray.x2, ray.y2);
    ctx.stroke();
  }

  // Central diamond prism crest watermarks (upper & lower decks)
  for (const cy of [332, 956]) {
    ctx.save();
    ctx.translate(cx, cy);

    // Outer nested octagonal prism
    for (const rad of [54, 38]) {
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const a = -Math.PI / 2 + (Math.PI * 2 * i) / 6;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = rad > 45 ? 'rgba(207, 220, 235, 0.09)' : 'rgba(110, 200, 255, 0.08)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Internal prism facet lines
    ctx.strokeStyle = 'rgba(145, 224, 255, 0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -54);
    ctx.lineTo(0, 54);
    ctx.moveTo(-46, -27);
    ctx.lineTo(46, 27);
    ctx.moveTo(46, -27);
    ctx.lineTo(-46, 27);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws Table 3 (Starlight Ruins): deep cosmic nebula backdrop, fine gold astrolabe
 * concentric graduated rings, zodiac geometric watermarks, and deterministic star dust.
 */
function drawTable3Surface(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  theme: TableArtTheme,
): void {
  const w = layout.width;
  const h = layout.worldHeight;
  const cx = layout.playfieldCenterX;

  const baseGrad = ctx.createLinearGradient(0, 0, w * 0.55, h);
  baseGrad.addColorStop(0, '#2a1c54');
  baseGrad.addColorStop(0.35, theme.bgTop);
  baseGrad.addColorStop(0.68, theme.bgLowerMid);
  baseGrad.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  // Soft nebula radial clouds
  const nebulae = [
    { x: 112, y: 240, r: 120, color: '#6b3fa8', alpha: 0.14 },
    { x: 240, y: 450, r: 105, color: '#3b4ca8', alpha: 0.12 },
    { x: 166, y: 840, r: 135, color: '#5c3696', alpha: 0.14 },
    { x: 120, y: 1090, r: 95, color: '#7d5d22', alpha: 0.08 },
  ];
  for (const n of nebulae) {
    const g = ctx.createRadialGradient(n.x, n.y, 4, n.x, n.y, n.r);
    g.addColorStop(0, hexToRgba(n.color, n.alpha));
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine gold astrolabe concentric graduated circles & zodiac geometry (upper & lower decks)
  for (const cy of [332, 956]) {
    ctx.save();
    ctx.translate(cx, cy);

    // Concentric fine brass rings
    for (const [rad, alpha] of [
      [78, 0.075],
      [62, 0.095],
      [42, 0.075],
    ] as const) {
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(226, 192, 107, ${alpha})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 24 graduated astrolabe degree ticks around outer band
    ctx.strokeStyle = 'rgba(226, 192, 107, 0.085)';
    ctx.lineWidth = 0.9;
    for (let i = 0; i < 24; i += 1) {
      const a = (Math.PI * 2 * i) / 24;
      const inner = i % 2 === 0 ? 62 : 68;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
      ctx.lineTo(Math.cos(a) * 78, Math.sin(a) * 78);
      ctx.stroke();
    }

    // Interlocking celestial octagram (two rotated squares)
    ctx.strokeStyle = 'rgba(207, 163, 255, 0.075)';
    ctx.lineWidth = 1;
    for (const rot of [0, Math.PI / 4]) {
      ctx.save();
      ctx.rotate(rot);
      ctx.strokeRect(-42, -42, 84, 84);
      ctx.restore();
    }
    ctx.restore();
  }

  // Deterministic quiet starfield specks
  for (let i = 0; i < 72; i += 1) {
    const sx =
      layout.bounds.left +
      8 +
      deterministicUnit(i * 17 + 3) * (layout.launchLane.dividerX - layout.bounds.left - 16);
    const sy = 44 + deterministicUnit(i * 29 + 11) * (h - 90);
    const sr = 0.7 + deterministicUnit(i * 41 + 7) * 1.1;
    const isGold = i % 3 === 0;
    ctx.fillStyle = isGold ? 'rgba(255, 232, 164, 0.24)' : 'rgba(224, 210, 255, 0.2)';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Adds soft perimeter vignette and subtle upper-left under-glass focus lighting.
 */
/**
 * Table 4 (熔岩锻炉): Deep basalt charcoal playfield (#171315 -> #241b1c) with low-luminance
 * charred volcanic cracks (preserving high contrast for red enemy charge arcs & purple curse tiles),
 * central forged anvil watermark, and subtle molten-amber recessed accent lines.
 */
function drawTable4Surface(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  theme: TableArtTheme,
): void {
  const { width: w, worldHeight: h } = layout;
  const cx = layout.playfieldCenterX;

  // Deep charcoal basalt gradient (kept low-luminance so red enemy charge telegraphs pop cleanly)
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, theme.bgTop);
  bg.addColorStop(0.35, theme.bgUpperMid);
  bg.addColorStop(0.68, theme.bgLowerMid);
  bg.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle forged-stone horizontal strata slabs
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 215, 175, 0.035)';
  ctx.lineWidth = 1;
  for (let y = 76; y < h - 40; y += 64) {
    ctx.beginPath();
    ctx.moveTo(layout.bounds.left + 8, y);
    ctx.lineTo(layout.launchLane.dividerX - 8, y);
    ctx.stroke();
  }

  // Low-luminance charred crimson/ochre volcanic fissure veins (never bright enough to clash with red danger rings)
  const fissures: readonly (readonly [number, number][])[] = [
    [
      [48, 170],
      [88, 224],
      [74, 290],
      [112, 344],
    ],
    [
      [278, 184],
      [246, 240],
      [262, 304],
      [226, 358],
    ],
    [
      [56, 730],
      [96, 792],
      [78, 868],
      [118, 932],
    ],
    [
      [274, 742],
      [238, 804],
      [252, 876],
      [216, 944],
    ],
  ];
  for (const fissure of fissures) {
    ctx.beginPath();
    for (let i = 0; i < fissure.length; i += 1) {
      const pt = fissure[i]!;
      if (i === 0) ctx.moveTo(pt[0], pt[1]);
      else ctx.lineTo(pt[0], pt[1]);
    }
    ctx.strokeStyle = 'rgba(92, 32, 22, 0.42)';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.strokeStyle = 'rgba(172, 68, 28, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Central Forge Anvil Emblem Watermark (upper deck center & lower deck center)
  for (const emblemY of [392, 945]) {
    ctx.save();
    ctx.translate(cx, emblemY);
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(217, 119, 54, 0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 140, 46, 0.1)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Stylized polygonal anvil silhouette watermark
    ctx.fillStyle = 'rgba(217, 119, 54, 0.08)';
    ctx.beginPath();
    ctx.moveTo(-24, -10);
    ctx.lineTo(22, -10);
    ctx.lineTo(30, -3);
    ctx.lineTo(14, 3);
    ctx.lineTo(16, 14);
    ctx.lineTo(22, 18);
    ctx.lineTo(-22, 18);
    ctx.lineTo(-16, 14);
    ctx.lineTo(-14, 3);
    ctx.lineTo(-28, -3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Subtle recessed molten-amber channel inlays along upper/lower side trims
  for (const xPos of [layout.bounds.left + 14, layout.launchLane.dividerX - 14]) {
    ctx.fillStyle = 'rgba(255, 140, 46, 0.09)';
    ctx.fillRect(xPos - 2, 150, 4, 410);
    ctx.fillRect(xPos - 2, 700, 4, 360);
  }
  ctx.restore();
}

function drawUnderGlassVignette(ctx: CanvasRenderingContext2D, layout: TableLayout): void {
  const w = layout.width;
  const h = layout.worldHeight;
  const playW = layout.launchLane.dividerX - layout.bounds.left;

  ctx.save();
  // Subtle top-left glass reflection sheen
  const sheen = ctx.createRadialGradient(
    layout.playfieldCenterX - 36,
    h * 0.24,
    18,
    layout.playfieldCenterX,
    h * 0.34,
    240,
  );
  sheen.addColorStop(0, 'rgba(255, 252, 245, 0.055)');
  sheen.addColorStop(1, 'rgba(255, 252, 245, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(layout.bounds.left, 0, playW, h);

  // Left inner cabinet wall shadow
  const leftShadow = ctx.createLinearGradient(layout.bounds.left, 0, layout.bounds.left + 26, 0);
  leftShadow.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
  leftShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = leftShadow;
  ctx.fillRect(layout.bounds.left, 0, 26, h);

  // Right playfield divider wall shadow
  const rightShadow = ctx.createLinearGradient(
    layout.launchLane.dividerX - 24,
    0,
    layout.launchLane.dividerX,
    0,
  );
  rightShadow.addColorStop(0, 'rgba(0, 0, 0, 0)');
  rightShadow.addColorStop(1, 'rgba(0, 0, 0, 0.38)');
  ctx.fillStyle = rightShadow;
  ctx.fillRect(layout.launchLane.dividerX - 24, 0, 24, h);

  // Top & bottom cabinet depth vignette
  const topVig = ctx.createLinearGradient(0, 0, 0, 96);
  topVig.addColorStop(0, 'rgba(0, 0, 0, 0.44)');
  topVig.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = topVig;
  ctx.fillRect(0, 0, w, 96);

  const botVig = ctx.createLinearGradient(0, h - 120, 0, h);
  botVig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  botVig.addColorStop(1, 'rgba(0, 0, 0, 0.48)');
  ctx.fillStyle = botVig;
  ctx.fillRect(0, h - 120, w, 120);
  ctx.restore();
}

/**
 * Draws the solid cabinet outer frame (left/right brushed metal rails, elliptical top arch surround,
 * and evenly spaced dome-head rivets).
 */
function drawCabinetOuterFrame(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  theme: TableArtTheme,
): void {
  const w = layout.width;
  const h = layout.worldHeight;
  const left = layout.bounds.left;
  const right = layout.bounds.right;
  const frameTopY = layout.singleScreen ? DECK_SPLIT_Y : 0;
  const sideStartY = layout.archPoints.length >= 2 ? layout.archPoints[0]!.y - 2 : frameTopY + 108;

  ctx.save();

  // Fill cabinet corner spandrels outside the top elliptical arch
  if (layout.archPoints.length >= 2) {
    ctx.beginPath();
    ctx.moveTo(0, frameTopY);
    ctx.lineTo(w, frameTopY);
    ctx.lineTo(w, layout.archPoints[layout.archPoints.length - 1]!.y);
    for (let i = layout.archPoints.length - 1; i >= 0; i -= 1) {
      const pt = layout.archPoints[i]!;
      ctx.lineTo(pt.x, pt.y);
    }
    ctx.lineTo(0, layout.archPoints[0]!.y);
    ctx.closePath();

    const frameGrad = ctx.createLinearGradient(0, frameTopY, w, sideStartY);
    frameGrad.addColorStop(0, theme.metalDark);
    frameGrad.addColorStop(0.25, '#191420');
    frameGrad.addColorStop(0.75, '#120e18');
    frameGrad.addColorStop(1, theme.metalShadow);
    ctx.fillStyle = frameGrad;
    ctx.fill();
  }

  // Left outer metal cabinet side rail (x = 0 .. left)
  const leftRailGrad = ctx.createLinearGradient(0, 0, left, 0);
  leftRailGrad.addColorStop(0, '#100c15');
  leftRailGrad.addColorStop(0.32, theme.metalDark);
  leftRailGrad.addColorStop(0.68, theme.metalLight);
  leftRailGrad.addColorStop(1, theme.metalShadow);
  ctx.fillStyle = leftRailGrad;
  ctx.fillRect(0, sideStartY, left, h - sideStartY);

  // Subtle brushed highlight line on left outer rail
  ctx.strokeStyle = hexToRgba(theme.metalHighlight, 0.45);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left - 4.5, sideStartY + 4);
  ctx.lineTo(left - 4.5, h - 12);
  ctx.stroke();

  // Right outer metal cabinet side rail (x = right .. w)
  const rightRailGrad = ctx.createLinearGradient(right, 0, w, 0);
  rightRailGrad.addColorStop(0, theme.metalShadow);
  rightRailGrad.addColorStop(0.35, theme.metalLight);
  rightRailGrad.addColorStop(0.72, theme.metalDark);
  rightRailGrad.addColorStop(1, '#0e0a12');
  ctx.fillStyle = rightRailGrad;
  ctx.fillRect(right, sideStartY, w - right, h - sideStartY);

  ctx.strokeStyle = hexToRgba(theme.metalHighlight, 0.36);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(right + 3.5, sideStartY + 4);
  ctx.lineTo(right + 3.5, h - 12);
  ctx.stroke();

  // Evenly spaced dome-head rivets along left & right outer cabinet rails (antique bronze on Table 4)
  const rivet = getTableRivetColors(theme);
  const rivetStartY = layout.singleScreen ? sideStartY + 36 : 148;
  for (let y = rivetStartY; y < h - 40; y += 92) {
    drawMetalRivet(ctx, left * 0.5, y, 2.3, rivet.light, rivet.dark, rivet.highlight);
    drawMetalRivet(
      ctx,
      right + (w - right) * 0.5,
      y,
      2.3,
      rivet.light,
      rivet.dark,
      rivet.highlight,
    );
  }

  // Top arch decorative rivets inset in the upper cabinet corners
  const archRivets = layout.singleScreen
    ? [
        { x: 24, y: frameTopY + 58 },
        { x: 336, y: frameTopY + 58 },
      ]
    : [
        { x: 26, y: 30 },
        { x: 64, y: 16 },
        { x: 298, y: 16 },
        { x: 334, y: 30 },
      ];
  for (const rv of archRivets) {
    drawMetalRivet(ctx, rv.x, rv.y, 2.6, rivet.light, rivet.dark, rivet.highlight, true);
  }

  ctx.restore();
}

/**
 * Draws solid sculpted deck-divider eaves (y ≈ 524..666) and the recessed inlaid
 * bridge threshold at y = 640 (eliminating the old dashed line).
 */
function drawTwinDeckBridgeAndEaves(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  theme: TableArtTheme,
): void {
  if (!layout.isTwinDeck) return;

  ctx.save();

  // Left & Right sculpted solid divider blocks matching exact wall coordinates:
  // Left: (45, 524) -> (91, 578) -> (91, 610) -> (45, 666)
  // Right: (287, 524) -> (241, 578) -> (241, 610) -> (287, 666)
  const blocks: readonly (readonly { x: number; y: number }[])[] = [
    [
      { x: 45, y: 524 },
      { x: 91, y: 578 },
      { x: 91, y: 610 },
      { x: 45, y: 666 },
    ],
    [
      { x: 287, y: 524 },
      { x: 241, y: 578 },
      { x: 241, y: 610 },
      { x: 287, y: 666 },
    ],
  ];

  for (let b = 0; b < blocks.length; b += 1) {
    const poly = blocks[b]!;
    // Drop shadow
    ctx.save();
    ctx.translate(SHADOW_OFFSET_X, SHADOW_OFFSET_Y);
    ctx.beginPath();
    ctx.moveTo(poly[0]!.x, poly[0]!.y);
    for (let i = 1; i < poly.length; i += 1) ctx.lineTo(poly[i]!.x, poly[i]!.y);
    ctx.closePath();
    ctx.fillStyle = SHADOW_COLOR;
    ctx.fill();
    ctx.restore();

    // Sculpted beveled cabinet eave fill
    const minX = Math.min(...poly.map((p) => p.x));
    const maxX = Math.max(...poly.map((p) => p.x));
    const blockGrad = ctx.createLinearGradient(minX, 524, maxX, 666);
    blockGrad.addColorStop(0, hexToRgba(theme.metalLight, 0.34));
    blockGrad.addColorStop(0.45, '#1e1928');
    blockGrad.addColorStop(1, '#100c17');

    ctx.beginPath();
    ctx.moveTo(poly[0]!.x, poly[0]!.y);
    for (let i = 1; i < poly.length; i += 1) ctx.lineTo(poly[i]!.x, poly[i]!.y);
    ctx.closePath();
    ctx.fillStyle = blockGrad;
    ctx.fill();

    // Inner decorative beveled inset panel
    const insetX = b === 0 ? 52 : 280;
    const tipX = b === 0 ? 82 : 250;
    ctx.beginPath();
    ctx.moveTo(insetX, 544);
    ctx.lineTo(tipX, 582);
    ctx.lineTo(tipX, 606);
    ctx.lineTo(insetX, 646);
    ctx.closePath();
    ctx.fillStyle = theme.plasticFillBottom;
    ctx.fill();
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = hexToRgba(theme.metalLight, 0.55);
    ctx.stroke();

    // Accent strip inside eave
    ctx.beginPath();
    ctx.moveTo(b === 0 ? 58 : 274, 566);
    ctx.lineTo(b === 0 ? 74 : 258, 594);
    ctx.lineTo(b === 0 ? 58 : 274, 622);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = hexToRgba(theme.accent, 0.48);
    ctx.stroke();

    // Corner mounting rivets (antique bronze on Table 4)
    const rivet = getTableRivetColors(theme);
    drawMetalRivet(ctx, b === 0 ? 54 : 278, 554, 2.0, rivet.light, rivet.dark, rivet.highlight);
    drawMetalRivet(ctx, b === 0 ? 54 : 278, 636, 2.0, rivet.light, rivet.dark, rivet.highlight);
    drawMetalRivet(ctx, b === 0 ? 81 : 251, 594, 2.0, rivet.light, rivet.dark, rivet.highlight);
  }

  // Central flush inlaid metallic bridge threshold at y = DECK_SPLIT_Y (640) — zero dashes!
  const y = DECK_SPLIT_Y;
  const cx = layout.playfieldCenterX;
  const xStart = 76;
  const xEnd = 256;

  // Recessed groove shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  ctx.fillRect(xStart, y - 2, xEnd - xStart, 4);

  // Tapered brushed-metal flush inlay bar
  const barGrad = ctx.createLinearGradient(xStart, y, xEnd, y);
  barGrad.addColorStop(0, hexToRgba(theme.metalDark, 0.25));
  barGrad.addColorStop(0.22, hexToRgba(theme.metalLight, 0.58));
  barGrad.addColorStop(0.5, hexToRgba(theme.metalHighlight, 0.72));
  barGrad.addColorStop(0.78, hexToRgba(theme.metalLight, 0.58));
  barGrad.addColorStop(1, hexToRgba(theme.metalDark, 0.25));

  ctx.strokeStyle = barGrad;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(xStart, y - 0.6);
  ctx.lineTo(xEnd, y - 0.6);
  ctx.stroke();

  // Subtle lower specular groove edge
  ctx.strokeStyle = 'rgba(255, 250, 238, 0.14)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(xStart + 12, y + 1.6);
  ctx.lineTo(xEnd - 12, y + 1.6);
  ctx.stroke();

  // Small inlaid center diamond medallion
  ctx.fillStyle = theme.metalDark;
  ctx.beginPath();
  ctx.moveTo(cx, y - 4.5);
  ctx.lineTo(cx + 6, y);
  ctx.lineTo(cx, y + 4.5);
  ctx.lineTo(cx - 6, y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = hexToRgba(theme.metalHighlight, 0.7);
  ctx.lineWidth = 1;
  ctx.stroke();

  // High-legibility deck divider caption above the inlay
  const captionW = 196;
  const captionH = 16;
  const captionY = y - 13;
  ctx.beginPath();
  ctx.roundRect(cx - captionW * 0.5, captionY - captionH * 0.5, captionW, captionH, 8);
  ctx.fillStyle = 'rgba(16, 10, 24, 0.78)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = hexToRgba(theme.metalLight, 0.52);
  ctx.stroke();

  ctx.font = '800 10.5px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(14, 8, 22, 0.9)';
  ctx.strokeText('▲ 上层秘境 · 漏球安全跌回下层 ▼', cx, captionY + 0.5);
  ctx.fillStyle = 'rgba(255, 248, 236, 0.94)';
  ctx.fillText('▲ 上层秘境 · 漏球安全跌回下层 ▼', cx, captionY + 0.5);

  ctx.restore();
}

/**
 * Draws the classic translucent acrylic + dual metallic wireform upward return rails
 * (left x=14..45, right x=287..318, y=510..836) with mounting clamps & embedded chevron inserts.
 */
function drawReturnWireformRails(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  theme: TableArtTheme,
): void {
  if (!layout.isTwinDeck) return;

  const railTop = 512;
  const railBottom = 836;
  const railH = railBottom - railTop;
  const rivet = getTableRivetColors(theme);
  const rails = [
    { leftX: layout.bounds.left, rightX: 45, centerX: 29.5 },
    { leftX: 287, rightX: layout.launchLane.dividerX, centerX: 302.5 },
  ];

  ctx.save();
  for (const rail of rails) {
    const rw = rail.rightX - rail.leftX;

    // 1. Translucent acrylic trough bed
    const bedGrad = ctx.createLinearGradient(rail.leftX, railTop, rail.rightX, railTop);
    bedGrad.addColorStop(0, 'rgba(0, 0, 0, 0.32)');
    bedGrad.addColorStop(0.22, theme.railAcrylicTop);
    bedGrad.addColorStop(0.5, theme.railAcrylicBottom);
    bedGrad.addColorStop(0.78, theme.railAcrylicTop);
    bedGrad.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
    ctx.fillStyle = bedGrad;
    ctx.fillRect(rail.leftX, railTop, rw, railH);

    // Subtle glass sheen diagonal streak along trough
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.fillRect(rail.leftX + 5, railTop + 4, 4, railH - 8);

    // 2. Embedded directional chevron playfield inserts along the rail bed
    for (const cy of [578, 656, 734, 804]) {
      drawPlayfieldInsert(ctx, {
        x: rail.centerX,
        y: cy,
        radius: 6.8,
        color: theme.accent,
        lit: true,
        intensity: 0.42,
        shape: 'chevron',
      });
    }

    // 3. Transverse metallic wireform clamps/brackets at regular spacing
    for (const by of [542, 616, 694, 770, 828]) {
      // Clamp shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.fillRect(rail.leftX + 2, by + 2, rw - 4, 3.2);

      // Brushed metal bracket bar
      const clampGrad = ctx.createLinearGradient(0, by - 1.5, 0, by + 2.5);
      clampGrad.addColorStop(0, theme.metalHighlight);
      clampGrad.addColorStop(0.5, theme.metalLight);
      clampGrad.addColorStop(1, theme.metalDark);
      ctx.fillStyle = clampGrad;
      ctx.fillRect(rail.leftX + 2, by - 1.5, rw - 4, 3.2);

      drawMetalRivet(ctx, rail.leftX + 4.5, by, 1.5, rivet.light, rivet.dark, rivet.highlight);
      drawMetalRivet(ctx, rail.rightX - 4.5, by, 1.5, rivet.light, rivet.dark, rivet.highlight);
    }

    // 4. Dual parallel chrome wireform guide rods running along both edges of the trough
    for (const wx of [rail.leftX + 5.2, rail.rightX - 5.2]) {
      // Wireform drop shadow
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(wx + 1.8, railTop + 6);
      ctx.lineTo(wx + 1.8, railBottom - 4);
      ctx.stroke();

      // Wireform metallic rod
      ctx.strokeStyle = theme.metalMid;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(wx, railTop + 4);
      ctx.lineTo(wx, railBottom - 4);
      ctx.stroke();

      // Crisp specular highlight line along left edge of wireform
      ctx.strokeStyle = hexToRgba(theme.metalHighlight, 0.72);
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(wx - 0.55, railTop + 4);
      ctx.lineTo(wx - 0.55, railBottom - 4);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Draws the solid beveled metallic bottom Apron plates outside the lower outlanes
 * and the recessed grooved Launch Lane with graduated metallic ruler ticks.
 */
function drawApronAndLaunchLane(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  theme: TableArtTheme,
): void {
  const h = layout.worldHeight;
  const ll = layout.launchLane;
  const laneW = ll.rightX - ll.dividerX;

  ctx.save();
  const rivet = getTableRivetColors(theme);
  const apronPal =
    layout.tableNumber === 1
      ? { laneMid: '#18241d', laneEdge: '#0b120e', top: '#253328', mid: '#17211a', bot: '#0c120e' }
      : layout.tableNumber === 2
        ? {
            laneMid: '#122030',
            laneEdge: '#08101a',
            top: '#203145',
            mid: '#142030',
            bot: '#0a111a',
          }
        : layout.tableNumber === 3
          ? {
              laneMid: '#1d152e',
              laneEdge: '#0b0814',
              top: '#2d2142',
              mid: '#1b1429',
              bot: '#0e0a17',
            }
          : layout.tableNumber === 5
            ? {
                laneMid: '#181a2c',
                laneEdge: '#0a0b14',
                top: '#262940',
                mid: '#161828',
                bot: '#0a0b14',
              }
            : {
                laneMid: '#201918',
                laneEdge: '#0e0a0a',
                top: '#30282a',
                mid: '#1e191b',
                bot: '#100d0e',
              };

  // --- Launch Lane recessed grooved track ---
  const laneGrad = ctx.createLinearGradient(ll.dividerX, 0, ll.rightX, 0);
  laneGrad.addColorStop(0, apronPal.laneEdge);
  laneGrad.addColorStop(0.22, apronPal.mid);
  laneGrad.addColorStop(0.5, apronPal.laneMid);
  laneGrad.addColorStop(0.82, apronPal.mid);
  laneGrad.addColorStop(1, apronPal.laneEdge);
  ctx.fillStyle = laneGrad;
  ctx.fillRect(ll.dividerX, ll.gateTopY, laneW, ll.floorY - ll.gateTopY);

  // Recessed metallic guide rail groove down launch lane center
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.fillRect(ll.centerX - 3, ll.gateBottomY + 6, 6, ll.floorY - ll.gateBottomY - 12);
  ctx.strokeStyle = hexToRgba(theme.metalLight, 0.24);
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(ll.centerX - 3.5, ll.gateBottomY + 6);
  ctx.lineTo(ll.centerX - 3.5, ll.floorY - 6);
  ctx.moveTo(ll.centerX + 3.5, ll.gateBottomY + 6);
  ctx.lineTo(ll.centerX + 3.5, ll.floorY - 6);
  ctx.stroke();

  // Solid graduated metallic power-gauge tick ladder along plunger zone & shooter lane
  const tickStartY = layout.singleScreen ? ll.gateBottomY + 22 : 160;
  for (let y = tickStartY; y < ll.floorY - 12; y += 22) {
    const isMajor = y >= ll.restY - 90 || y % 66 === 0;
    const tickW = isMajor ? 7.5 : 4.2;
    ctx.strokeStyle =
      y >= ll.restY - 20
        ? hexToRgba(theme.secondary, 0.52)
        : hexToRgba(theme.metalLight, isMajor ? 0.36 : 0.2);
    ctx.lineWidth = isMajor ? 1.4 : 1.0;
    ctx.beginPath();
    ctx.moveTo(ll.dividerX + 2.5, y);
    ctx.lineTo(ll.dividerX + 2.5 + tickW, y);
    ctx.moveTo(ll.rightX - 2.5 - tickW, y);
    ctx.lineTo(ll.rightX - 2.5, y);
    ctx.stroke();
  }

  // Skill Shot sweet-spot warm-gold gauge bracket (65%-85% plunger pull zone)
  const sweetTopY = ll.restY + 12 + 0.65 * 18;
  const sweetBotY = ll.restY + 12 + 0.85 * 18;
  ctx.fillStyle = 'rgba(255, 209, 102, 0.24)';
  ctx.fillRect(ll.dividerX + 1.5, sweetTopY, 5.5, sweetBotY - sweetTopY);
  ctx.fillRect(ll.rightX - 7, sweetTopY, 5.5, sweetBotY - sweetTopY);
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.82)';
  ctx.lineWidth = 1.35;
  ctx.beginPath();
  ctx.moveTo(ll.dividerX + 2, sweetTopY);
  ctx.lineTo(ll.dividerX + 8.5, sweetTopY);
  ctx.moveTo(ll.dividerX + 2, sweetBotY);
  ctx.lineTo(ll.dividerX + 8.5, sweetBotY);
  ctx.moveTo(ll.rightX - 8.5, sweetTopY);
  ctx.lineTo(ll.rightX - 2, sweetTopY);
  ctx.moveTo(ll.rightX - 8.5, sweetBotY);
  ctx.lineTo(ll.rightX - 2, sweetBotY);
  ctx.stroke();

  // Floor end-stop metallic plate inside launch lane
  const floorGrad = ctx.createLinearGradient(ll.dividerX, ll.floorY, ll.rightX, h);
  floorGrad.addColorStop(0, theme.metalLight);
  floorGrad.addColorStop(0.5, theme.metalDark);
  floorGrad.addColorStop(1, '#120d18');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(ll.dividerX, ll.floorY, laneW, h - ll.floorY);

  // --- Bottom Cabinet Apron (4-table skinned solid beveled plates flanking the drain) ---
  if (layout.isTwinDeck) {
    // Left Apron polygon: strictly outside wall-lower-left-outlane (14,1172) -> (66,1254)
    const leftApron = [
      { x: 0, y: 1172 },
      { x: 14, y: 1172 },
      { x: 66, y: 1254 },
      { x: 66, y: h },
      { x: 0, y: h },
    ];
    // Right Apron polygon: strictly outside wall-lower-right-outlane (318,1172) -> (266,1254)
    const rightApron = [
      { x: ll.dividerX, y: 1172 },
      { x: 266, y: 1254 },
      { x: 266, y: h },
      { x: ll.dividerX, y: h },
    ];

    for (const [idx, poly] of [leftApron, rightApron].entries()) {
      const grad =
        idx === 0
          ? ctx.createLinearGradient(0, 1172, 66, h)
          : ctx.createLinearGradient(266, 1172, ll.dividerX, h);
      grad.addColorStop(0, theme.metalLight);
      grad.addColorStop(0.18, apronPal.top);
      grad.addColorStop(0.55, apronPal.mid);
      grad.addColorStop(1, apronPal.bot);

      ctx.beginPath();
      ctx.moveTo(poly[0]!.x, poly[0]!.y);
      for (let i = 1; i < poly.length; i += 1) ctx.lineTo(poly[i]!.x, poly[i]!.y);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // Beveled metallic rim highlight along the sloped top apron edge
      ctx.beginPath();
      if (idx === 0) {
        ctx.moveTo(14, 1173);
        ctx.lineTo(65, 1254);
      } else {
        ctx.moveTo(ll.dividerX, 1173);
        ctx.lineTo(267, 1254);
      }
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = hexToRgba(theme.metalHighlight, 0.65);
      ctx.stroke();

      // Accent pinstripe inset on apron face
      ctx.beginPath();
      if (idx === 0) {
        ctx.moveTo(10, 1194);
        ctx.lineTo(54, 1264);
      } else {
        ctx.moveTo(ll.dividerX - 6, 1194);
        ctx.lineTo(276, 1264);
      }
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = hexToRgba(theme.accent, 0.48);
      ctx.stroke();
    }

    // Slotted corner mounting screws on both apron plates (antique bronze on Table 4)
    drawMetalRivet(ctx, 18, 1222, 2.5, rivet.light, rivet.dark, rivet.highlight, true);
    drawMetalRivet(ctx, 44, 1264, 2.5, rivet.light, rivet.dark, rivet.highlight, true);
    drawMetalRivet(ctx, 304, 1222, 2.5, rivet.light, rivet.dark, rivet.highlight, true);
    drawMetalRivet(ctx, 282, 1264, 2.5, rivet.light, rivet.dark, rivet.highlight, true);

    // Subtle recessed drain trough shadow between left and right apron lips
    const drainGrad = ctx.createLinearGradient(0, h - 22, 0, h);
    drainGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    drainGrad.addColorStop(1, 'rgba(0, 0, 0, 0.65)');
    ctx.fillStyle = drainGrad;
    ctx.fillRect(66, h - 22, 200, 22);

    // Recessed metallic outlane kickback piston housings (4-table material skinned, zero dashes/shadowBlur)
    for (const kb of layout.kickbacks) {
      const slotX = kb.x;
      const baseY = kb.pistonBaseY;
      const slotW = 14;
      const slotTop = baseY - 12;
      const slotH = 22;

      // Outer metallic housing bezel
      const bezelGrad = ctx.createLinearGradient(slotX - 9, slotTop, slotX + 9, slotTop + slotH);
      bezelGrad.addColorStop(0, theme.metalLight);
      bezelGrad.addColorStop(0.5, theme.metalDark);
      bezelGrad.addColorStop(1, '#130e1c');
      ctx.fillStyle = bezelGrad;
      ctx.beginPath();
      ctx.roundRect(slotX - slotW * 0.5 - 2, slotTop - 2, slotW + 4, slotH + 4, 4);
      ctx.fill();

      // Dark recessed slide trough for the piston & spring
      ctx.fillStyle = '#0d0914';
      ctx.beginPath();
      ctx.roundRect(slotX - slotW * 0.5, slotTop, slotW, slotH, 3);
      ctx.fill();

      // Subtle inner rail highlight along trough edges
      ctx.strokeStyle = hexToRgba(theme.metalHighlight, 0.42);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(slotX - slotW * 0.5, slotTop, slotW, slotH, 3);
      ctx.stroke();

      // Base mounting rivets flanking the solenoid collar (antique bronze on Table 4)
      drawMetalRivet(
        ctx,
        slotX - 7.5,
        baseY + 7,
        1.7,
        rivet.light,
        rivet.dark,
        rivet.highlight,
        false,
      );
      drawMetalRivet(
        ctx,
        slotX + 7.5,
        baseY + 7,
        1.7,
        rivet.light,
        rivet.dark,
        rivet.highlight,
        false,
      );
    }
  }

  ctx.restore();
}

/**
 * Fills small closed perimeter bevel pockets (shoulder deflectors & standup target mounts)
 * so they read as solid sculpted metal housings instead of hollow wire triangles.
 */
function drawSculptedBevelHousings(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  theme: TableArtTheme,
): void {
  if (!layout.isTwinDeck) return;
  const left = layout.bounds.left;
  const divX = layout.launchLane.dividerX;

  const housings: readonly (readonly { x: number; y: number }[])[] = [
    // Upper-left & upper-right shoulder bevels
    [
      { x: left, y: 176 },
      { x: left + 14, y: 206 },
      { x: left, y: 236 },
    ],
    [
      { x: divX, y: 176 },
      { x: divX - 14, y: 206 },
      { x: divX, y: 236 },
    ],
    // Upper standup target bank backing mounts
    [
      { x: left, y: 376 },
      { x: 20, y: 394 },
      { x: 20, y: 448 },
      { x: left, y: 464 },
    ],
    [
      { x: divX, y: 376 },
      { x: 312, y: 394 },
      { x: 312, y: 448 },
      { x: divX, y: 464 },
    ],
    // Lower left & right standup target bank backing mounts
    [
      { x: left, y: 892 },
      { x: 22, y: 906 },
      { x: 28, y: 1014 },
      { x: left, y: 1028 },
    ],
    [
      { x: divX, y: 986 },
      { x: 310, y: 998 },
      { x: 304, y: 1068 },
      { x: divX, y: 1080 },
    ],
  ];

  ctx.save();
  for (const poly of housings) {
    ctx.beginPath();
    ctx.moveTo(poly[0]!.x, poly[0]!.y);
    for (let i = 1; i < poly.length; i += 1) ctx.lineTo(poly[i]!.x, poly[i]!.y);
    ctx.closePath();
    ctx.fillStyle = hexToRgba(theme.metalShadow, 0.85);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draws all static non-drain-guard walls with a 4-layer 3D beveled tubular/metal treatment:
 * 1) Offset contact shadow (+2.5, +4) rgba(0,0,0,0.38)
 * 2) Dark metallic/rubber outer base
 * 3) Normal-aligned metallic linear-gradient core
 * 4) Top-left 1px specular highlight + 3D dome-head metallic post caps
 */
function isBelfryDividerHidden(layout: TableLayout, variant: number, id: string): boolean {
  return (
    layout.tableNumber === 5 &&
    variant === 3 &&
    (id.startsWith('top-lane-divider-') || id.startsWith('top-lane-cap-'))
  );
}

function drawFourLayerStaticWalls(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  theme: TableArtTheme,
  variant = 0,
): void {
  const visibleWalls: SegmentCollider[] = [];
  for (const w of layout.walls) {
    if (w.id.includes('drain-guard')) continue;
    if (isBelfryDividerHidden(layout, variant, w.id)) continue;
    visibleWalls.push(w);
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Layer 1: Contact drop shadow offset (+2.5, +4)
  ctx.strokeStyle = SHADOW_COLOR;
  ctx.lineWidth = 7.0;
  for (const wall of visibleWalls) {
    ctx.beginPath();
    ctx.moveTo(wall.ax + SHADOW_OFFSET_X, wall.ay + SHADOW_OFFSET_Y);
    ctx.lineTo(wall.bx + SHADOW_OFFSET_X, wall.by + SHADOW_OFFSET_Y);
    ctx.stroke();
  }

  // Layer 2: Dark outer metal/rubber seat base
  ctx.strokeStyle = theme.metalShadow;
  ctx.lineWidth = 6.2;
  for (const wall of visibleWalls) {
    ctx.beginPath();
    ctx.moveTo(wall.ax, wall.ay);
    ctx.lineTo(wall.bx, wall.by);
    ctx.stroke();
  }

  // Layer 3: Normal-direction metallic linear gradient core (tubular/beveled thickness)
  ctx.lineWidth = 3.8;
  for (const wall of visibleWalls) {
    const dx = wall.bx - wall.ax;
    const dy = wall.by - wall.ay;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) continue;
    // Perpendicular unit normal chosen so positive side faces toward bottom-right
    let nx = -dy / len;
    let ny = dx / len;
    if (nx * 0.819 + ny * 0.574 < 0) {
      nx = -nx;
      ny = -ny;
    }
    const mx = (wall.ax + wall.bx) * 0.5;
    const my = (wall.ay + wall.by) * 0.5;
    const grad = ctx.createLinearGradient(
      mx - nx * 2.4,
      my - ny * 2.4,
      mx + nx * 2.4,
      my + ny * 2.4,
    );
    grad.addColorStop(0, theme.metalHighlight);
    grad.addColorStop(0.45, theme.metalLight);
    grad.addColorStop(1, theme.metalDark);
    ctx.strokeStyle = grad;
    ctx.beginPath();
    ctx.moveTo(wall.ax, wall.ay);
    ctx.lineTo(wall.bx, wall.by);
    ctx.stroke();
  }

  // Layer 4a: Top-left 1px specular highlight line
  ctx.strokeStyle = 'rgba(255, 252, 242, 0.56)';
  ctx.lineWidth = 1.05;
  for (const wall of visibleWalls) {
    ctx.beginPath();
    ctx.moveTo(wall.ax - 0.85, wall.ay - 0.85);
    ctx.lineTo(wall.bx - 0.85, wall.by - 0.85);
    ctx.stroke();
  }

  // Layer 4b: 3D rubber-ringed metallic post caps & screw domes
  const rivet = getTableRivetColors(theme);
  for (const cap of layout.postCaps) {
    if (isBelfryDividerHidden(layout, variant, cap.id)) continue;
    const r = cap.radius;
    // Contact shadow
    ctx.beginPath();
    ctx.arc(cap.x + 1.8, cap.y + 2.8, r + 0.6, 0, Math.PI * 2);
    ctx.fillStyle = SHADOW_COLOR;
    ctx.fill();

    // Rubber cushion collar
    ctx.beginPath();
    ctx.arc(cap.x, cap.y, r + 0.4, 0, Math.PI * 2);
    ctx.fillStyle = '#251a2e';
    ctx.fill();

    // Metallic dome cap (antique bronze with bright brass highlight rim on Table 4)
    drawMetalRivet(
      ctx,
      cap.x,
      cap.y,
      Math.max(1.8, r - 0.5),
      r >= 5 ? theme.secondary : rivet.light,
      rivet.dark,
      rivet.highlight,
      r >= 5.5,
    );
    if (layout.tableNumber === 4) {
      ctx.beginPath();
      ctx.arc(cap.x, cap.y, r + 0.3, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 214, 130, 0.72)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * Renders the complete static playfield backdrop (surface material, cabinet frame,
 * divider eaves, wireform return rails, apron, launch lane, and 4-layer 3D static walls)
 * onto the provided 2D canvas context. Used both for offscreen baking and direct fallback.
 */
export function renderStaticTableBackdrop(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  microTextures?: MicroTextureCache,
  backdropArtImage?: CanvasImageSource | null,
  variant = 0,
): void {
  const theme = getTableArtTheme(layout.tableNumber);

  // 1. Table-specific baseplate material (instant fallback + edge bleed under Route B art)
  if (layout.tableNumber === 2) {
    drawTable2Surface(ctx, layout, theme);
  } else if (layout.tableNumber === 3) {
    drawTable3Surface(ctx, layout, theme);
  } else if (layout.tableNumber === 4) {
    drawTable4Surface(ctx, layout, theme);
  } else if (layout.tableNumber === 5) {
    const belfryPhase: 1 | 2 | 3 = variant === 2 ? 2 : variant === 3 ? 3 : 1;
    drawTable5Surface(ctx, layout, theme, belfryPhase);
  } else {
    drawTable1Surface(ctx, layout, theme);
  }

  // 1a/1b. Route B hand-painted playfield under-art with readability scrim, or procedural micro-texture fallback
  if (backdropArtImage) {
    const artPhase: 1 | 2 | 3 | undefined =
      layout.tableNumber === 5 ? (variant === 2 ? 2 : variant === 3 ? 3 : 1) : undefined;
    const artCfg = getTableArtConfig(layout.tableNumber, artPhase);
    const artY = layout.singleScreen ? DECK_SPLIT_Y : 0;
    const artH = layout.worldHeight - artY;
    ctx.save();
    ctx.globalAlpha = artCfg.artOpacity;
    ctx.drawImage(backdropArtImage, 0, artY, layout.width, artH);
    ctx.globalAlpha = 1;
    if (artCfg.readabilityScrim > 0) {
      ctx.fillStyle = hexToRgba(artCfg.scrimColor, artCfg.readabilityScrim);
      ctx.fillRect(0, artY, layout.width, artH);
    }
    if (layout.isTwinDeck && !layout.singleScreen && artCfg.lowerDeckExtraScrim > 0) {
      // Extra neutral-dark wash over lower deck art to mute floor saturation/contrast without ctx.filter
      const splitStartY = 600;
      const splitEndY = 668;
      const extraA = artCfg.lowerDeckExtraScrim;
      const fadeGrad = ctx.createLinearGradient(0, splitStartY, 0, splitEndY);
      fadeGrad.addColorStop(0, 'rgba(11, 14, 18, 0)');
      fadeGrad.addColorStop(1, `rgba(11, 14, 18, ${extraA.toFixed(3)})`);
      ctx.fillStyle = fadeGrad;
      ctx.fillRect(0, splitStartY, layout.width, splitEndY - splitStartY);
      ctx.fillStyle = `rgba(11, 14, 18, ${extraA.toFixed(3)})`;
      ctx.fillRect(0, splitEndY, layout.width, layout.worldHeight - splitEndY);
    }
    ctx.restore();
  } else {
    applyProceduralMicroTexture(ctx, layout, microTextures);
  }

  // 1c. Baked playfield clearcoat wear (flipper arcs, launch trough, rail entrances, bumper rings)
  drawPlayfieldClearcoatWear(ctx, layout);

  // 2. Under-glass perimeter vignette & center focus depth
  drawUnderGlassVignette(ctx, layout);

  // 2b. Embedded low-saturation floor shot-guide ribbons (twin-deck T1-T4 only)
  if (!layout.singleScreen) {
    drawPlayfieldShotGuideRibbons(ctx, layout, theme);
  }

  // 3. Solid cabinet outer frame, arch surround, rivets & 2.5D inner cabinet side blades
  drawCabinetOuterFrame(ctx, layout, theme);
  drawInnerCabinetSideBlades(ctx, layout, theme);

  // 4-6. Twin-deck bevel housings, wireform return rails & deck divider eaves (T1-T4 only)
  if (!layout.singleScreen) {
    drawSculptedBevelHousings(ctx, layout, theme);
    drawReturnWireformRails(ctx, layout, theme);
    drawTwinDeckBridgeAndEaves(ctx, layout, theme);
  }

  // 7. Bottom beveled cabinet apron & grooved launch lane ruler
  drawApronAndLaunchLane(ctx, layout, theme);

  // 7b. Drop-Target Gate & Ball Lock Vault static cellar, slide tracks, portal & 2-slot tube
  if (layout.lockVault) {
    renderLockVaultStatic(ctx, layout.lockVault, layout.tableNumber);
  }

  // 7c. Upper Arch Mechanical Diverter static recessed swing track, stop pins & hinge pedestal
  if (layout.diverter) {
    renderUpperDiverterStatic(ctx, layout.diverter, layout.tableNumber);
  }
  if (layout.lowerLaunchExit) {
    renderLowerLaunchDiverterStatic(
      ctx,
      layout.launchLane,
      layout.lowerLaunchExit,
      layout.tableNumber,
    );
  }
  if (layout.upperBallista) {
    renderUpperBallistaStatic(ctx, layout.upperBallista, layout.tableNumber);
  }
  if (layout.upperSaucer) {
    renderUpperSaucerStatic(ctx, layout.upperSaucer, layout.tableNumber);
  }

  // 7d. Miniature 2.5D Camp Landmark outside campHole safe outer flank (zero collision)
  if (layout.campHole) {
    drawCampLandmarkStatic(ctx, layout, theme);
  }

  // 7e. Embedded 5-slot central Master Matrix hexagonal sockets & recessed inlay tracks (T1-T4 only)
  if (!layout.singleScreen) {
    renderMasterMatrixStatic(ctx, layout);
  }

  // 8. Four-layer 3D static walls & dome-head metallic post caps
  drawFourLayerStaticWalls(ctx, layout, theme, variant);
}

/**
 * Offscreen static table backdrop cache keyed by (tableNumber, width, worldHeight, dpr, isTwinDeck, singleScreen, hasArt, variant).
 * Accepts an injected CanvasFactory (browser: HTML canvas factory; engine default:
 * OffscreenCanvas if available, otherwise gracefully degrades to direct rendering).
 */
export interface RampLayerPair {
  readonly under: OffscreenCanvasLike;
  readonly over: OffscreenCanvasLike;
  readonly offsetY: number;
  readonly height: number;
}

export class TableBackdropCache {
  private readonly cache = new Map<string, OffscreenCanvasLike>();
  private readonly rampCache = new Map<string, RampLayerPair>();
  private readonly createCanvas: CanvasFactory;
  private readonly microTextures: MicroTextureCache;
  private hits = 0;
  private misses = 0;
  private rampHits = 0;
  private rampMisses = 0;
  private lastKey = '';
  private activeBackdropArtStatus: TableBackdropArtStatus = 'procedural';

  constructor(createCanvas?: CanvasFactory, createPatternCanvas?: CanvasFactory) {
    this.createCanvas =
      createCanvas ??
      ((width: number, height: number) => {
        if (typeof OffscreenCanvas !== 'undefined') {
          return new OffscreenCanvas(width, height);
        }
        return null;
      });
    this.microTextures = new MicroTextureCache(createPatternCanvas);
  }

  static buildKey(layout: TableLayout, dpr: number, hasArt = false, variant = 0): string {
    const qDpr = clampBackdropDpr(dpr);
    const variantSuffix = variant > 0 ? `|v${variant}` : '';
    return `backdrop|t${layout.tableNumber}|${layout.width}x${layout.worldHeight}|d${qDpr.toFixed(2)}|td${layout.isTwinDeck ? 1 : 0}|ss${layout.singleScreen ? 1 : 0}|art${hasArt ? 1 : 0}${variantSuffix}`;
  }

  static buildRampKey(layout: TableLayout, dpr: number): string {
    const qDpr = clampBackdropDpr(dpr);
    const rampCount = layout.elevatedRamps?.length ?? 0;
    return `ramp|t${layout.tableNumber}|${layout.width}x${layout.worldHeight}|d${qDpr.toFixed(2)}|td${layout.isTwinDeck ? 1 : 0}|r${rampCount}`;
  }

  getBackdrop(
    layout: TableLayout,
    dpr: number,
    backdropArtImage?: CanvasImageSource | null,
    variant = 0,
  ): OffscreenCanvasLike | null {
    const qDpr = clampBackdropDpr(dpr);
    const hasArt = Boolean(backdropArtImage);
    const key = TableBackdropCache.buildKey(layout, qDpr, hasArt, variant);
    this.lastKey = key;
    this.activeBackdropArtStatus = hasArt ? 'art' : 'procedural';

    const existing = this.cache.get(key);
    if (existing) {
      this.hits += 1;
      return existing;
    }

    this.misses += 1;
    const pixelW = Math.max(1, Math.round(layout.width * qDpr));
    const pixelH = Math.max(1, Math.round(layout.worldHeight * qDpr));
    const canvas = this.createCanvas(pixelW, pixelH);
    if (!canvas) return null;

    const offCtx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
    if (!offCtx) {
      releaseCanvasMemory(canvas);
      return null;
    }

    offCtx.save();
    offCtx.setTransform(qDpr, 0, 0, qDpr, 0, 0);
    renderStaticTableBackdrop(offCtx, layout, this.microTextures, backdropArtImage, variant);
    offCtx.restore();

    if (this.cache.size >= MAX_BACKDROP_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        const evicted = this.cache.get(oldestKey);
        this.cache.delete(oldestKey);
        if (evicted) releaseCanvasMemory(evicted);
      }
    }
    this.cache.set(key, canvas);
    return canvas;
  }

  /**
   * Returns (or bakes) the cached transparent `rampUnderLayer` and `rampOverLayer` pair
   * for the table's elevated wireform ramps, strictly bounded by MAX_BACKDROP_ENTRIES
   * with zero-dimension VRAM cleanup on eviction.
   */
  getRampLayers(layout: TableLayout, dpr: number): RampLayerPair | null {
    if (!layout.elevatedRamps || layout.elevatedRamps.length === 0) return null;

    const qDpr = clampBackdropDpr(dpr);
    const key = TableBackdropCache.buildRampKey(layout, qDpr);
    const existing = this.rampCache.get(key);
    if (existing) {
      this.rampHits += 1;
      return existing;
    }

    this.rampMisses += 1;
    const offsetY = layout.isTwinDeck ? DECK_SPLIT_Y : 0;
    const regionH = Math.max(1, layout.worldHeight - offsetY);
    const pixelW = Math.max(1, Math.round(layout.width * qDpr));
    const pixelH = Math.max(1, Math.round(regionH * qDpr));

    const under = this.createCanvas(pixelW, pixelH);
    const over = this.createCanvas(pixelW, pixelH);
    if (!under || !over) {
      if (under) releaseCanvasMemory(under);
      if (over) releaseCanvasMemory(over);
      return null;
    }

    const underCtx = under.getContext('2d') as CanvasRenderingContext2D | null;
    const overCtx = over.getContext('2d') as CanvasRenderingContext2D | null;
    if (!underCtx || !overCtx) {
      releaseCanvasMemory(under);
      releaseCanvasMemory(over);
      return null;
    }

    underCtx.save();
    underCtx.setTransform(qDpr, 0, 0, qDpr, 0, -offsetY * qDpr);
    renderElevatedRampUnderLayer(underCtx, layout);
    underCtx.restore();

    overCtx.save();
    overCtx.setTransform(qDpr, 0, 0, qDpr, 0, -offsetY * qDpr);
    renderElevatedRampOverLayer(overCtx, layout);
    overCtx.restore();

    if (this.rampCache.size >= MAX_BACKDROP_ENTRIES) {
      const oldestKey = this.rampCache.keys().next().value;
      if (oldestKey !== undefined) {
        const evicted = this.rampCache.get(oldestKey);
        this.rampCache.delete(oldestKey);
        if (evicted) {
          releaseCanvasMemory(evicted.under);
          releaseCanvasMemory(evicted.over);
        }
      }
    }

    const pair: RampLayerPair = { under, over, offsetY, height: regionH };
    this.rampCache.set(key, pair);
    return pair;
  }

  /**
   * Draws the cached static backdrop into the world-space target context,
   * or falls back to direct rendering if offscreen canvas allocation is unavailable.
   */
  drawBackdrop(
    ctx: CanvasRenderingContext2D,
    layout: TableLayout,
    dpr: number,
    backdropArtImage?: CanvasImageSource | null,
    variant = 0,
  ): boolean {
    const cached = this.getBackdrop(layout, dpr, backdropArtImage, variant);
    if (cached) {
      ctx.drawImage(cached as CanvasImageSource, 0, 0, layout.width, layout.worldHeight);
      return true;
    }
    this.activeBackdropArtStatus = backdropArtImage ? 'art' : 'procedural';
    renderStaticTableBackdrop(ctx, layout, this.microTextures, backdropArtImage, variant);
    return false;
  }

  drawRampUnderLayer(ctx: CanvasRenderingContext2D, layout: TableLayout, dpr: number): boolean {
    if (!layout.elevatedRamps || layout.elevatedRamps.length === 0) return false;
    const pair = this.getRampLayers(layout, dpr);
    if (pair) {
      ctx.drawImage(pair.under as CanvasImageSource, 0, pair.offsetY, layout.width, pair.height);
      return true;
    }
    renderElevatedRampUnderLayer(ctx, layout);
    return false;
  }

  drawRampOverLayer(ctx: CanvasRenderingContext2D, layout: TableLayout, dpr: number): boolean {
    if (!layout.elevatedRamps || layout.elevatedRamps.length === 0) return false;
    const pair = this.getRampLayers(layout, dpr);
    if (pair) {
      ctx.drawImage(pair.over as CanvasImageSource, 0, pair.offsetY, layout.width, pair.height);
      return true;
    }
    renderElevatedRampOverLayer(ctx, layout);
    return false;
  }

  getActiveBackdropArtStatus(): TableBackdropArtStatus {
    return this.activeBackdropArtStatus;
  }

  getEntryCount(): number {
    return this.cache.size;
  }

  getHitCount(): number {
    return this.hits;
  }

  getMissCount(): number {
    return this.misses;
  }

  getRampEntryCount(): number {
    return this.rampCache.size;
  }

  getRampHitCount(): number {
    return this.rampHits;
  }

  getRampMissCount(): number {
    return this.rampMisses;
  }

  getLastKey(): string {
    return this.lastKey;
  }

  clear(): void {
    for (const canvas of this.cache.values()) {
      releaseCanvasMemory(canvas);
    }
    this.cache.clear();
    for (const pair of this.rampCache.values()) {
      releaseCanvasMemory(pair.under);
      releaseCanvasMemory(pair.over);
    }
    this.rampCache.clear();
    this.microTextures.clear();
    this.hits = 0;
    this.misses = 0;
    this.rampHits = 0;
    this.rampMisses = 0;
    this.lastKey = '';
    this.activeBackdropArtStatus = 'procedural';
  }
}
