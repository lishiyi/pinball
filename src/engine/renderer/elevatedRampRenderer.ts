import type { TableNumber } from '../../data/biomes';
import {
  type ElevatedRampDef,
  type ElevatedRampLutSample,
  RAMP_SHADOW_OFFSET_X,
  RAMP_SHADOW_OFFSET_Y,
  RAMP_WIREFORM_HALF_WIDTH,
} from '../elevatedRamp';
import type { TableLayout } from '../tableBuilder';
import type { RoomSimulation } from '../tableSimulation';
import { drawCachedGlow, type OffscreenGlowCache } from './offscreenCache';

export interface RampMaterialPalette {
  readonly railDark: string;
  readonly railMid: string;
  readonly railHighlight: string;
  readonly clampBody: string;
  readonly clampRim: string;
  readonly accent: string;
  readonly accentBright: string;
  readonly archFill: string;
  readonly pillarBase: string;
}

export function getRampMaterialPalette(tableNumber: TableNumber): RampMaterialPalette {
  if (tableNumber === 2) {
    // Table 2: Titanium silver / Ice blue
    return {
      railDark: '#2e4152',
      railMid: '#9eb6cc',
      railHighlight: '#edf7ff',
      clampBody: '#5d7a94',
      clampRim: '#c8e8ff',
      accent: '#6ec8ff',
      accentBright: '#d6f5ff',
      archFill: '#3b566e',
      pillarBase: '#243546',
    };
  }
  if (tableNumber === 3) {
    // Table 3: Brass gold / Astral violet-gold
    return {
      railDark: '#473314',
      railMid: '#c9a04a',
      railHighlight: '#fff2c2',
      clampBody: '#6d4c85',
      clampRim: '#f4d98c',
      accent: '#c59bff',
      accentBright: '#ffeaa7',
      archFill: '#49315e',
      pillarBase: '#2b1d3d',
    };
  }
  if (tableNumber === 4) {
    // Table 4: Carbon steel dark iron / Molten orange
    return {
      railDark: '#1c1f26',
      railMid: '#687180',
      railHighlight: '#d2dae6',
      clampBody: '#383d47',
      clampRim: '#ff9c54',
      accent: '#ff823a',
      accentBright: '#ffd166',
      archFill: '#2c2f38',
      pillarBase: '#181a20',
    };
  }
  // Table 1: Antique bronze / Emerald green
  return {
    railDark: '#3f2e1b',
    railMid: '#b58d58',
    railHighlight: '#f7e4bc',
    clampBody: '#6b5333',
    clampRim: '#78ebb4',
    accent: '#5bd1a4',
    accentBright: '#c9ffe4',
    archFill: '#4a3722',
    pillarBase: '#291f13',
  };
}

function traceOffsetPolyline(
  ctx: CanvasRenderingContext2D,
  lut: readonly ElevatedRampLutSample[],
  normalOffset: number,
  shiftX = 0,
  shiftY = 0,
): void {
  if (lut.length < 2) return;
  ctx.beginPath();
  for (let i = 0; i < lut.length; i += 1) {
    const s = lut[i]!;
    const nx = -s.ty;
    const ny = s.tx;
    const px = s.x + nx * normalOffset + shiftX;
    const py = s.y + ny * normalOffset + shiftY;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
}

function drawSupportPillar(
  ctx: CanvasRenderingContext2D,
  sample: ElevatedRampLutSample,
  palette: RampMaterialPalette,
): void {
  const shadowOffX = 6 + sample.z * 3;
  const shadowOffY = 10 + sample.z * 4;
  const baseX = sample.x + shadowOffX;
  const baseY = sample.y + shadowOffY;

  // Ground flange shadow
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.ellipse(baseX + 1.5, baseY + 2, 7.5, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Riveted floor mounting base
  ctx.fillStyle = palette.pillarBase;
  ctx.beginPath();
  ctx.ellipse(baseX, baseY, 6.2, 4.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = palette.railMid;
  ctx.stroke();

  // Diagonal metallic strut rising from floor mount up to the elevated track spine
  ctx.lineCap = 'round';
  ctx.lineWidth = 3.8;
  ctx.strokeStyle = palette.railDark;
  ctx.beginPath();
  ctx.moveTo(baseX, baseY);
  ctx.lineTo(sample.x, sample.y);
  ctx.stroke();

  ctx.lineWidth = 2.0;
  ctx.strokeStyle = palette.railMid;
  ctx.beginPath();
  ctx.moveTo(baseX, baseY);
  ctx.lineTo(sample.x, sample.y);
  ctx.stroke();

  ctx.lineWidth = 0.75;
  ctx.strokeStyle = palette.railHighlight;
  ctx.beginPath();
  ctx.moveTo(baseX - 0.5, baseY - 0.5);
  ctx.lineTo(sample.x - 0.5, sample.y - 0.5);
  ctx.stroke();
  ctx.restore();
}

function drawTransverseClamp(
  ctx: CanvasRenderingContext2D,
  sample: ElevatedRampLutSample,
  halfSpan: number,
  palette: RampMaterialPalette,
): void {
  const angle = Math.atan2(sample.ty, sample.tx);
  ctx.save();
  ctx.translate(sample.x, sample.y);
  ctx.rotate(angle);

  // Curved U-shaped wireform yoke cradling the rolling ball underneath
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-2.5, -halfSpan - 1.5);
  ctx.quadraticCurveTo(3.2, 0, -2.5, halfSpan + 1.5);
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = palette.railDark;
  ctx.stroke();

  ctx.lineWidth = 2.4;
  ctx.strokeStyle = palette.clampBody;
  ctx.stroke();

  ctx.lineWidth = 0.9;
  ctx.strokeStyle = palette.railHighlight;
  ctx.stroke();

  // Side fastener rivets on outer rail junctions
  ctx.fillStyle = palette.clampRim;
  ctx.beginPath();
  ctx.arc(-2.2, -halfSpan, 1.5, 0, Math.PI * 2);
  ctx.arc(-2.2, halfSpan, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawEntranceArch(
  ctx: CanvasRenderingContext2D,
  ramp: ElevatedRampDef,
  palette: RampMaterialPalette,
): void {
  const angle = Math.atan2(ramp.entryDirY, ramp.entryDirX);
  const halfW = ramp.entryWidth * 0.5;

  ctx.save();
  ctx.translate(ramp.entryX, ramp.entryY);
  ctx.rotate(angle);

  // Beveled floor apron lip guiding the ball smoothly onto the ramp incline
  const lipGrad = ctx.createLinearGradient(-12, 0, 10, 0);
  lipGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  lipGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.14)');
  lipGrad.addColorStop(1, palette.archFill);
  ctx.fillStyle = lipGrad;
  ctx.beginPath();
  ctx.moveTo(-12, -halfW + 1);
  ctx.lineTo(8, -halfW + 4);
  ctx.lineTo(8, halfW - 4);
  ctx.lineTo(-12, halfW - 1);
  ctx.closePath();
  ctx.fill();

  // Left & right beveled metallic entrance side plates
  for (const side of [-1, 1] as const) {
    const yOuter = side * (halfW - 1);
    const yInner = side * (halfW - 6);
    ctx.fillStyle = palette.railDark;
    ctx.beginPath();
    ctx.moveTo(-10, yOuter);
    ctx.lineTo(12, side * 12);
    ctx.lineTo(12, side * 8.5);
    ctx.lineTo(-10, yInner);
    ctx.closePath();
    ctx.fill();

    ctx.lineWidth = 1.1;
    ctx.strokeStyle = palette.railHighlight;
    ctx.stroke();
  }

  // Entry arch crossbar cap with theme accent trim
  ctx.lineCap = 'round';
  ctx.lineWidth = 5.2;
  ctx.strokeStyle = palette.railDark;
  ctx.beginPath();
  ctx.moveTo(4, -halfW + 3);
  ctx.quadraticCurveTo(10, 0, 4, halfW - 3);
  ctx.stroke();

  ctx.lineWidth = 2.8;
  ctx.strokeStyle = palette.railMid;
  ctx.stroke();

  ctx.lineWidth = 1.1;
  ctx.strokeStyle = palette.accentBright;
  ctx.beginPath();
  ctx.moveTo(4.5, -halfW + 6);
  ctx.quadraticCurveTo(9.4, 0, 4.5, halfW - 6);
  ctx.stroke();

  ctx.restore();
}

function drawExitChuteCap(
  ctx: CanvasRenderingContext2D,
  ramp: ElevatedRampDef,
  palette: RampMaterialPalette,
): void {
  const angle = Math.atan2(ramp.exitDirY, ramp.exitDirX);
  ctx.save();
  ctx.translate(ramp.exitX, ramp.exitY);
  ctx.rotate(angle);

  // Sculpted metallic exit guide hood hovering cleanly above the right inlane
  ctx.fillStyle = palette.archFill;
  ctx.beginPath();
  ctx.moveTo(-14, -12.5);
  ctx.lineTo(4, -10.5);
  ctx.quadraticCurveTo(9, 0, 4, 10.5);
  ctx.lineTo(-14, 12.5);
  ctx.quadraticCurveTo(-8, 0, -14, -12.5);
  ctx.closePath();
  ctx.fill();

  ctx.lineWidth = 1.6;
  ctx.strokeStyle = palette.railDark;
  ctx.stroke();

  // Bright metallic rim & accent exit indicator stripe
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = palette.railHighlight;
  ctx.beginPath();
  ctx.moveTo(-12, -11);
  ctx.lineTo(3, -9.4);
  ctx.moveTo(-12, 11);
  ctx.lineTo(3, 9.4);
  ctx.stroke();

  ctx.lineWidth = 1.6;
  ctx.strokeStyle = palette.accent;
  ctx.beginPath();
  ctx.moveTo(-4, -6);
  ctx.lineTo(2, 0);
  ctx.lineTo(-4, 6);
  ctx.stroke();

  ctx.restore();
}

/**
 * Renders the static offscreen `rampUnderLayer` (playfield drop shadow, riveted support pillars,
 * beveled entrance archway, dual lower metallic wire rails, and U-shaped transverse support yokes).
 * Drawn ABOVE playfield entities & ground balls, and BELOW elevated ramp balls.
 * Strictly zero `shadowBlur`, zero `ctx.filter`, zero `setLineDash`.
 */
export function renderElevatedRampUnderLayer(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
): void {
  const ramps = layout.elevatedRamps;
  if (!ramps || ramps.length === 0) return;

  const palette = getRampMaterialPalette(layout.tableNumber);

  for (let r = 0; r < ramps.length; r += 1) {
    const ramp = ramps[r]!;
    const lut = ramp.lut;
    if (lut.length < 2) continue;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Soft offset drop shadow cast onto playfield (+6, +10), zero shadowBlur
    traceOffsetPolyline(ctx, lut, 0, RAMP_SHADOW_OFFSET_X, RAMP_SHADOW_OFFSET_Y);
    ctx.lineWidth = 27;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.14)';
    ctx.stroke();

    traceOffsetPolyline(ctx, lut, 0, RAMP_SHADOW_OFFSET_X, RAMP_SHADOW_OFFSET_Y);
    ctx.lineWidth = 19;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.stroke();

    // 2. Riveted metallic support pillars scaled to ramp arc length (3 stations for compact ramps)
    const pillarFractions =
      ramp.totalLength < 450 ? ([0.22, 0.5, 0.78] as const) : ([0.18, 0.36, 0.56, 0.76] as const);
    for (let p = 0; p < pillarFractions.length; p += 1) {
      const idx = Math.min(lut.length - 1, Math.round(pillarFractions[p]! * (lut.length - 1)));
      const sample = lut[idx]!;
      if (sample.z >= 0.2) {
        drawSupportPillar(ctx, sample, palette);
      }
    }

    // 3. Translucent dark trough tint between lower wire rails for depth readability
    traceOffsetPolyline(ctx, lut, 0);
    ctx.lineWidth = 18;
    ctx.strokeStyle = 'rgba(10, 14, 22, 0.20)';
    ctx.stroke();

    // 4. Equidistant curved U-shaped transverse wireform brackets scaled to arc length
    const clampInterval = ramp.totalLength < 450 ? 48 : 54;
    let nextClampS = ramp.totalLength < 450 ? 30 : 34;
    for (let i = 1; i < lut.length - 1; i += 1) {
      const sample = lut[i]!;
      if (sample.s >= nextClampS && sample.s <= ramp.totalLength - 26) {
        drawTransverseClamp(ctx, sample, RAMP_WIREFORM_HALF_WIDTH, palette);
        nextClampS += clampInterval;
      }
    }

    // 5. Dual lower metallic guide rails (±RAMP_WIREFORM_HALF_WIDTH) with 3-pass metallic sheen
    for (const offset of [-RAMP_WIREFORM_HALF_WIDTH, RAMP_WIREFORM_HALF_WIDTH] as const) {
      traceOffsetPolyline(ctx, lut, offset);
      ctx.lineWidth = 4.6;
      ctx.strokeStyle = palette.railDark;
      ctx.stroke();

      traceOffsetPolyline(ctx, lut, offset);
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = palette.railMid;
      ctx.stroke();

      traceOffsetPolyline(ctx, lut, offset, -0.5, -0.6);
      ctx.lineWidth = 0.95;
      ctx.strokeStyle = palette.railHighlight;
      ctx.stroke();
    }

    // 6. Subtle center theme-tinted runner wire along the bottom spine
    traceOffsetPolyline(ctx, lut, 0);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = palette.accent;
    ctx.globalAlpha = 0.42;
    ctx.stroke();
    ctx.globalAlpha = 1;

    // 7. Entrance beveled archway & metallic ramp lip
    drawEntranceArch(ctx, ramp, palette);

    ctx.restore();
  }
}

/**
 * Renders the static offscreen `rampOverLayer` (dual ultra-fine specular upper guard wires
 * and exit chute trim cap). Drawn ABOVE elevated ramp balls and BELOW parallax glass glare
 * so balls visually travel inside the 3D wireform cage.
 * Strictly zero `shadowBlur`, zero `ctx.filter`, zero `setLineDash`.
 */
export function renderElevatedRampOverLayer(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
): void {
  const ramps = layout.elevatedRamps;
  if (!ramps || ramps.length === 0) return;

  const palette = getRampMaterialPalette(layout.tableNumber);

  for (let r = 0; r < ramps.length; r += 1) {
    const ramp = ramps[r]!;
    const lut = ramp.lut;
    if (lut.length < 2) continue;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Dual upper outer specular guard wires (±8.4u) cradling the top flanks of the elevated ball
    for (const offset of [-8.4, 8.4] as const) {
      traceOffsetPolyline(ctx, lut, offset, 0, -1.2);
      ctx.lineWidth = 2.0;
      ctx.strokeStyle = palette.railDark;
      ctx.globalAlpha = 0.72;
      ctx.stroke();

      traceOffsetPolyline(ctx, lut, offset, -0.35, -1.55);
      ctx.lineWidth = 1.05;
      ctx.strokeStyle = palette.railHighlight;
      ctx.globalAlpha = 0.88;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Sculpted exit guide hood hovering cleanly above the right inlane drop point
    drawExitChuteCap(ctx, ramp, palette);

    ctx.restore();
  }
}

/**
 * Draws the 2 embedded playfield chevron inserts ahead of each elevated ramp entrance.
 * Sequentially pulses brighter when Ramp Chain or Ramp Surge is active.
 */
export function renderRampEntranceInserts(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  sim: RoomSimulation,
  glowCache: OffscreenGlowCache,
): void {
  const ramps = layout.elevatedRamps;
  if (!ramps || ramps.length === 0) return;

  const palette = getRampMaterialPalette(layout.tableNumber);
  const chainActive = sim.rampComboCount > 0 || sim.rampSurgeTimer > 0;
  const flowPhase = sim.elapsedSeconds * (chainActive ? 5.2 : 2.2);

  for (let r = 0; r < ramps.length; r += 1) {
    const ramp = ramps[r]!;
    for (let i = 0; i < ramp.guideArrows.length; i += 1) {
      const arrow = ramp.guideArrows[i]!;
      const wave = 0.5 + 0.5 * Math.sin(flowPhase - i * 1.45);
      const intensity = chainActive ? 0.55 + wave * 0.45 : 0.28 + wave * 0.26;

      if (chainActive || wave > 0.5) {
        drawCachedGlow(
          ctx,
          glowCache,
          arrow.x,
          arrow.y,
          chainActive ? palette.accentBright : palette.accent,
          chainActive ? 17 : 12,
          intensity * (chainActive ? 0.55 : 0.3),
        );
      }

      ctx.save();
      ctx.translate(arrow.x, arrow.y);
      ctx.rotate(arrow.angle);

      // Recessed dark bezel around translucent playfield insert chevron
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-5, -9);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-5, 9);
      ctx.closePath();
      ctx.fillStyle = 'rgba(12, 16, 24, 0.72)';
      ctx.fill();

      // Translucent lit lens
      ctx.beginPath();
      ctx.moveTo(6.2, 0);
      ctx.lineTo(-3.4, -6.8);
      ctx.lineTo(-1.1, 0);
      ctx.lineTo(-3.4, 6.8);
      ctx.closePath();
      ctx.fillStyle = chainActive ? palette.accentBright : palette.accent;
      ctx.globalAlpha = intensity;
      ctx.fill();

      ctx.lineWidth = 1.0;
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = intensity * 0.75;
      ctx.stroke();

      ctx.restore();
    }
  }
}
