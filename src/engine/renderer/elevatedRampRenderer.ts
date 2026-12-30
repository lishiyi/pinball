import type { TableNumber } from '../../data/biomes';
import {
  type ElevatedRampDef,
  type ElevatedRampLutSample,
  type ElevatedRampSampleOut,
  RAMP_GANTRY_ARC_DISTANCE,
  RAMP_SHADOW_OFFSET_X,
  RAMP_SHADOW_OFFSET_Y,
  RAMP_WIREFORM_HALF_WIDTH,
  sampleElevatedRamp,
} from '../elevatedRamp';
import type { TableLayout } from '../tableBuilder';
import type { RoomSimulation } from '../tableSimulation';
import { drawAdditiveGlow, type OffscreenGlowCache } from './offscreenCache';
import { drawPlayfieldInsert } from './playfieldInserts';

const GANTRY_SAMPLE_SCRATCH: ElevatedRampSampleOut = {
  x: 0,
  y: 0,
  tx: 0,
  ty: -1,
  z: 0,
  dzDs: 0,
};

const GANTRY_HALF_SPAN = RAMP_WIREFORM_HALF_WIDTH + 5.2;
const GANTRY_LED_LOCAL_X = -1.2;
const GANTRY_LED_LOCAL_Y = GANTRY_HALF_SPAN - 0.5;
const RAMP_ENTRY_FLASH_DURATION = 0.22;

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
    // Table 4: Carbon steel dark iron / Antique bronze rivets / Molten orange
    return {
      railDark: '#1c1f26',
      railMid: '#4a4e57',
      railHighlight: '#cfd6e2',
      clampBody: '#323640',
      clampRim: '#d97736',
      accent: '#ff8c2e',
      accentBright: '#ffd166',
      archFill: '#22252b',
      pillarBase: '#14161b',
    };
  }
  if (tableNumber === 5) {
    // Table 5 (Shadow Belfry): Moonlit dark silver wireform rails + antique purple-gold clamps
    return {
      railDark: '#232736',
      railMid: '#8c96b2',
      railHighlight: '#e3e8f8',
      clampBody: '#362a52',
      clampRim: '#d6b26e',
      accent: '#a879e6',
      accentBright: '#f0d8a8',
      archFill: '#1f1d30',
      pillarBase: '#11121c',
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

/**
 * Traces the ramp centerline shifted progressively from ground-hugging (1, 1.5) at z = 0
 * to peak floating offset (RAMP_SHADOW_OFFSET_X, RAMP_SHADOW_OFFSET_Y) at z = 1,
 * matching the top-left 35° lighting convention with zero `shadowBlur`.
 */
function traceProgressiveShadowPolyline(
  ctx: CanvasRenderingContext2D,
  lut: readonly ElevatedRampLutSample[],
  minZ = 0,
  maxZ = 1,
): void {
  if (lut.length < 2) return;
  ctx.beginPath();
  let started = false;
  for (let i = 0; i < lut.length; i += 1) {
    const s = lut[i]!;
    if (s.z < minZ || s.z > maxZ) {
      started = false;
      continue;
    }
    const shiftX = 1.0 + (RAMP_SHADOW_OFFSET_X - 1.0) * s.z;
    const shiftY = 1.5 + (RAMP_SHADOW_OFFSET_Y - 1.5) * s.z;
    const px = s.x + shiftX;
    const py = s.y + shiftY;
    if (!started) {
      ctx.moveTo(px, py);
      started = true;
    } else {
      ctx.lineTo(px, py);
    }
  }
}

function drawSupportPillar(
  ctx: CanvasRenderingContext2D,
  sample: ElevatedRampLutSample,
  palette: RampMaterialPalette,
  tableNumber: TableNumber,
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

  // Countersunk mounting flange rivets (antique bronze on Table 4)
  drawCountersunkRivet(ctx, baseX - 3.6, baseY + 0.4, palette, tableNumber);
  drawCountersunkRivet(ctx, baseX + 3.6, baseY + 0.4, palette, tableNumber);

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

  // Side fastener rivets on outer rail junctions with crisp top-left specular glints
  for (const ry of [-halfSpan, halfSpan] as const) {
    ctx.fillStyle = palette.clampRim;
    ctx.beginPath();
    ctx.arc(-2.2, ry, 1.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.railHighlight;
    ctx.beginPath();
    ctx.arc(-2.6, ry - 0.4, 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawCountersunkRivet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  palette: RampMaterialPalette,
  tableNumber: TableNumber,
): void {
  // Dark recessed socket
  ctx.fillStyle = 'rgba(8, 10, 14, 0.78)';
  ctx.beginPath();
  ctx.arc(x, y, 2.0, 0, Math.PI * 2);
  ctx.fill();
  // Domed metallic cap (antique bronze on Table 4)
  ctx.fillStyle = tableNumber === 4 ? palette.clampRim : palette.railMid;
  ctx.beginPath();
  ctx.arc(x, y, 1.35, 0, Math.PI * 2);
  ctx.fill();
  // Top-left 35° specular pinpoint
  ctx.fillStyle = tableNumber === 4 ? palette.accentBright : palette.railHighlight;
  ctx.beginPath();
  ctx.arc(x - 0.45, y - 0.45, 0.55, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Renders the 3D beveled metal entry flap, flared 4-layer metallic funnel side wings,
 * and front decorative post caps into `rampUnderLayer` (below rolling balls).
 */
function drawEntranceBaseAndFlap(
  ctx: CanvasRenderingContext2D,
  ramp: ElevatedRampDef,
  palette: RampMaterialPalette,
  tableNumber: TableNumber,
): void {
  const angle = Math.atan2(ramp.entryDirY, ramp.entryDirX);
  const halfW = ramp.entryWidth * 0.5;
  const throatHalfW = RAMP_WIREFORM_HALF_WIDTH + 1.4;
  const flapFrontX = -12;
  const flapBackX = 24;

  ctx.save();
  ctx.translate(ramp.entryX, ramp.entryY);
  ctx.rotate(angle);

  // 1. Ground-hugging drop shadow beneath the flared metal entry apron
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.moveTo(flapFrontX + 1.2, -halfW + 1.5);
  ctx.lineTo(flapBackX + 2.5, -throatHalfW - 0.5);
  ctx.lineTo(flapBackX + 2.5, throatHalfW + 3.2);
  ctx.lineTo(flapFrontX + 1.2, halfW + 1.0);
  ctx.closePath();
  ctx.fill();

  // 2. Solid beveled metal entry flap (dark near wood seam -> brighter top-lit incline)
  const flapGrad = ctx.createLinearGradient(flapFrontX, 0, flapBackX, 0);
  flapGrad.addColorStop(0, palette.pillarBase);
  flapGrad.addColorStop(0.28, palette.archFill);
  flapGrad.addColorStop(0.75, palette.railMid);
  flapGrad.addColorStop(1, palette.clampBody);
  ctx.fillStyle = flapGrad;
  ctx.beginPath();
  ctx.moveTo(flapFrontX, -halfW + 2.2);
  ctx.lineTo(flapBackX, -throatHalfW);
  ctx.lineTo(flapBackX, throatHalfW);
  ctx.lineTo(flapFrontX, halfW - 2.2);
  ctx.closePath();
  ctx.fill();

  // Subtle brushed-metal incline sheen bands (solid strokes, zero setLineDash)
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.0;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  for (const frac of [-0.52, -0.18, 0.18, 0.52] as const) {
    ctx.beginPath();
    ctx.moveTo(flapFrontX + 3, frac * (halfW - 5));
    ctx.lineTo(flapBackX - 2, frac * (throatHalfW - 2));
    ctx.stroke();
  }

  // Front 1.8px dark ground-hugging bevel lip + crisp catch-light behind seam
  ctx.lineWidth = 1.9;
  ctx.strokeStyle = 'rgba(6, 8, 12, 0.84)';
  ctx.beginPath();
  ctx.moveTo(flapFrontX, -halfW + 2.4);
  ctx.lineTo(flapFrontX, halfW - 2.4);
  ctx.stroke();

  ctx.lineWidth = 0.9;
  ctx.strokeStyle = palette.railHighlight;
  ctx.globalAlpha = 0.65;
  ctx.beginPath();
  ctx.moveTo(flapFrontX + 1.6, -halfW + 4.2);
  ctx.lineTo(flapFrontX + 1.6, halfW - 4.2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Countersunk fastener rivets along left & right edges of the metal entry plate
  drawCountersunkRivet(ctx, -5.2, -(halfW - 6.5), palette, tableNumber);
  drawCountersunkRivet(ctx, -5.2, halfW - 6.5, palette, tableNumber);
  drawCountersunkRivet(ctx, 7.5, -(throatHalfW + 3.2), palette, tableNumber);
  drawCountersunkRivet(ctx, 7.5, throatHalfW + 3.2, palette, tableNumber);

  // 3. Flared 4-layer 3D metallic funnel side wing plates guiding off-center shots inward
  for (const side of [-1, 1] as const) {
    const frontOuterY = side * (halfW + 0.8);
    const frontInnerY = side * (halfW - 3.6);
    const backOuterY = side * (throatHalfW + 3.6);
    const backInnerY = side * (throatHalfW - 0.6);

    // Layer 1: Wing drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
    ctx.beginPath();
    ctx.moveTo(flapFrontX + 2.2, frontOuterY + 1.6);
    ctx.lineTo(flapBackX + 2.4, backOuterY + 2.2);
    ctx.lineTo(flapBackX + 2.4, backInnerY + 2.2);
    ctx.lineTo(flapFrontX + 2.2, frontInnerY + 1.6);
    ctx.closePath();
    ctx.fill();

    // Layer 2: Dark extruded outer wall bevel
    ctx.fillStyle = palette.railDark;
    ctx.beginPath();
    ctx.moveTo(flapFrontX + 1.2, frontOuterY);
    ctx.lineTo(flapBackX + 1, backOuterY);
    ctx.lineTo(flapBackX + 1, backInnerY);
    ctx.lineTo(flapFrontX + 1.2, frontInnerY);
    ctx.closePath();
    ctx.fill();

    // Layer 3: Metallic gradient top face
    const wingGrad = ctx.createLinearGradient(flapFrontX, frontOuterY, flapBackX, backInnerY);
    wingGrad.addColorStop(0, palette.railMid);
    wingGrad.addColorStop(0.55, palette.clampBody);
    wingGrad.addColorStop(1, palette.railMid);
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(flapFrontX + 1.8, frontOuterY - side * 0.7);
    ctx.lineTo(flapBackX + 0.4, backOuterY - side * 0.7);
    ctx.lineTo(flapBackX + 0.4, backInnerY + side * 0.6);
    ctx.lineTo(flapFrontX + 1.8, frontInnerY + side * 0.6);
    ctx.closePath();
    ctx.fill();

    // Layer 4: Crisp top-left 35° specular highlight edge
    ctx.lineWidth = 1.05;
    ctx.strokeStyle = palette.railHighlight;
    ctx.beginPath();
    ctx.moveTo(flapFrontX + 2.0, frontInnerY + side * 0.7);
    ctx.lineTo(flapBackX + 0.4, backInnerY + side * 0.7);
    ctx.stroke();

    // Decorative machined front post cap (visual architectural anchor, zero physics collider)
    const capX = flapFrontX + 2.2;
    const capY = side * (halfW - 1.5);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.arc(capX + 1.2, capY + 1.4, 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = palette.railDark;
    ctx.beginPath();
    ctx.arc(capX, capY, 3.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = palette.railMid;
    ctx.beginPath();
    ctx.arc(capX, capY, 2.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = palette.railHighlight;
    ctx.beginPath();
    ctx.arc(capX - 0.7, capY - 0.7, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Renders the 3D extruded Entrance Overpass Gantry Arch into `rampOverLayer` (ABOVE
 * elevated balls), so pinballs physically pass underneath the overhead metallic lintel.
 */
function drawEntranceOverpassGantry(
  ctx: CanvasRenderingContext2D,
  ramp: ElevatedRampDef,
  palette: RampMaterialPalette,
  tableNumber: TableNumber,
): void {
  sampleElevatedRamp(ramp, RAMP_GANTRY_ARC_DISTANCE, GANTRY_SAMPLE_SCRATCH);
  const angle = Math.atan2(GANTRY_SAMPLE_SCRATCH.ty, GANTRY_SAMPLE_SCRATCH.tx);
  const halfSpan = GANTRY_HALF_SPAN;

  ctx.save();
  ctx.translate(GANTRY_SAMPLE_SCRATCH.x, GANTRY_SAMPLE_SCRATCH.y);
  ctx.rotate(angle);

  // 1. Overpass lintel contact shadow cast onto the metal ramp flap below
  ctx.fillStyle = 'rgba(6, 8, 14, 0.40)';
  ctx.beginPath();
  ctx.rect(-1.2, -halfSpan + 1.5, 6.2, (halfSpan - 1.5) * 2);
  ctx.fill();

  // 2. Left & right 3D extruded metallic pillar housings
  for (const side of [-1, 1] as const) {
    const py = side * halfSpan;
    // Pillar dark side wall / shadow extrusion
    ctx.fillStyle = palette.pillarBase;
    ctx.beginPath();
    ctx.rect(-5.0, py - 3.2, 10.2, 6.4);
    ctx.fill();

    // Pillar metallic upper face
    ctx.fillStyle = palette.clampBody;
    ctx.beginPath();
    ctx.rect(-4.6, py - 2.6, 8.6, 5.2);
    ctx.fill();

    ctx.lineWidth = 1.0;
    ctx.strokeStyle = palette.railHighlight;
    ctx.beginPath();
    ctx.moveTo(-4.4, py - 2.4);
    ctx.lineTo(3.8, py - 2.4);
    ctx.stroke();
  }

  // 3. 3D beveled overhead metallic lintel crossbar spanning above the ball path
  // Dark underside overhang thickness
  ctx.fillStyle = palette.railDark;
  ctx.beginPath();
  ctx.moveTo(-3.4, -halfSpan - 1.6);
  ctx.lineTo(4.6, -halfSpan - 1.0);
  ctx.lineTo(5.6, 0);
  ctx.lineTo(4.6, halfSpan + 1.0);
  ctx.lineTo(-3.4, halfSpan + 1.6);
  ctx.closePath();
  ctx.fill();

  // Main top-lit beveled lintel face (top-left 35° metallic gradient)
  const lintelGrad = ctx.createLinearGradient(-4.5, -halfSpan, 4.2, halfSpan);
  lintelGrad.addColorStop(0, palette.railHighlight);
  lintelGrad.addColorStop(0.28, palette.railMid);
  lintelGrad.addColorStop(0.75, palette.archFill);
  lintelGrad.addColorStop(1, palette.railDark);
  ctx.fillStyle = lintelGrad;
  ctx.beginPath();
  ctx.moveTo(-4.4, -halfSpan - 1.2);
  ctx.lineTo(3.2, -halfSpan - 0.6);
  ctx.lineTo(4.2, 0);
  ctx.lineTo(3.2, halfSpan + 0.6);
  ctx.lineTo(-4.4, halfSpan + 1.2);
  ctx.closePath();
  ctx.fill();

  // Crisp upper specular ridge along leading top-left bevel
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = palette.railHighlight;
  ctx.beginPath();
  ctx.moveTo(-3.9, -halfSpan - 0.6);
  ctx.lineTo(-3.9, halfSpan + 0.6);
  ctx.stroke();

  // Accent inlay stripe along the lintel center
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = palette.accent;
  ctx.beginPath();
  ctx.moveTo(-0.4, -halfSpan + 4.5);
  ctx.lineTo(0.4, 0);
  ctx.lineTo(-0.4, halfSpan - 4.5);
  ctx.stroke();

  // Table-specific central miniature crest / chamfered ornament
  ctx.fillStyle = palette.pillarBase;
  ctx.beginPath();
  ctx.moveTo(-3.6, -5.2);
  ctx.lineTo(3.4, -4.0);
  ctx.lineTo(5.0, 0);
  ctx.lineTo(3.4, 4.0);
  ctx.lineTo(-3.6, 5.2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = palette.accentBright;
  ctx.beginPath();
  if (tableNumber === 2) {
    // Table 2: Ice crystal diamond crest
    ctx.moveTo(3.4, 0);
    ctx.lineTo(0, -3.1);
    ctx.lineTo(-2.6, 0);
    ctx.lineTo(0, 3.1);
  } else if (tableNumber === 3) {
    // Table 3: 4-point astral star crest
    for (let i = 0; i < 8; i += 1) {
      const a = (Math.PI * i) / 4;
      const rr = i % 2 === 0 ? 3.5 : 1.3;
      const px = Math.cos(a) * rr + 0.3;
      const py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  } else if (tableNumber === 4) {
    // Table 4: Forged anvil/ingot crest bar + bronze trim dots
    ctx.moveTo(3.2, -2.0);
    ctx.lineTo(3.2, 2.0);
    ctx.lineTo(-1.2, 2.8);
    ctx.lineTo(-2.4, 0);
    ctx.lineTo(-1.2, -2.8);
  } else {
    // Table 1: Antique bronze emerald chevron leaf crest
    ctx.moveTo(3.4, 0);
    ctx.lineTo(-1.8, -3.2);
    ctx.lineTo(-0.5, 0);
    ctx.lineTo(-1.8, 3.2);
  }
  ctx.closePath();
  ctx.fill();

  // 4. Recessed dark LED bezel sockets at both gantry pillar corners
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = 'rgba(6, 8, 12, 0.88)';
    ctx.beginPath();
    ctx.arc(GANTRY_LED_LOCAL_X, side * GANTRY_LED_LOCAL_Y, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }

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

  // Sculpted metallic exit guide hood hovering cleanly above the left inlane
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
 * Renders the static offscreen `rampUnderLayer` (progressive height-scaled drop shadow,
 * riveted support pillars, beveled metal entry flap + 4-layer flared funnel wings + front
 * post caps, dual lower metallic wire rails, and U-shaped transverse support yokes).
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

    // 1. Progressive Z-scaled drop shadow: grows from ground-hugging (1, 1.5) to floating (6, 10)
    traceProgressiveShadowPolyline(ctx, lut, 0, 1);
    ctx.lineWidth = 26;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.13)';
    ctx.stroke();

    traceProgressiveShadowPolyline(ctx, lut, 0, 1);
    ctx.lineWidth = 18;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.21)';
    ctx.stroke();

    // Tighter contact shadow along low incline/exit sections (z <= 0.35)
    traceProgressiveShadowPolyline(ctx, lut, 0, 0.35);
    ctx.lineWidth = 14;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.14)';
    ctx.stroke();

    // 2. Riveted metallic support pillars scaled to ramp arc length
    const pillarFractions =
      ramp.totalLength < 450 ? ([0.22, 0.5, 0.78] as const) : ([0.18, 0.36, 0.56, 0.76] as const);
    for (let p = 0; p < pillarFractions.length; p += 1) {
      const idx = Math.min(lut.length - 1, Math.round(pillarFractions[p]! * (lut.length - 1)));
      const sample = lut[idx]!;
      if (sample.z >= 0.2) {
        drawSupportPillar(ctx, sample, palette, layout.tableNumber);
      }
    }

    // 3. Beveled metal entry flap, flared 3D side wing plates & decorative front post caps
    drawEntranceBaseAndFlap(ctx, ramp, palette, layout.tableNumber);

    // 4. Translucent dark trough tint between lower wire rails for depth readability
    traceOffsetPolyline(ctx, lut, 0);
    ctx.lineWidth = 18;
    ctx.strokeStyle = 'rgba(10, 14, 22, 0.20)';
    ctx.stroke();

    // 5. Equidistant curved U-shaped transverse wireform brackets scaled to arc length
    const clampInterval = ramp.totalLength < 450 ? 48 : 54;
    let nextClampS = ramp.totalLength < 450 ? 34 : 38;
    for (let i = 1; i < lut.length - 1; i += 1) {
      const sample = lut[i]!;
      if (sample.s >= nextClampS && sample.s <= ramp.totalLength - 26) {
        drawTransverseClamp(ctx, sample, RAMP_WIREFORM_HALF_WIDTH, palette);
        nextClampS += clampInterval;
      }
    }

    // 6. Dual lower metallic guide rails (±RAMP_WIREFORM_HALF_WIDTH) with 3-pass metallic sheen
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

    // 7. Subtle center theme-tinted runner wire along the bottom spine
    traceOffsetPolyline(ctx, lut, 0);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = palette.accent;
    ctx.globalAlpha = 0.42;
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.restore();
  }
}

/**
 * Renders the static offscreen `rampOverLayer` (dual ultra-fine specular upper guard wires,
 * 3D extruded entrance overpass gantry arch, and exit chute trim cap). Drawn ABOVE elevated
 * ramp balls and BELOW parallax glass glare so balls pass physically under the gantry and
 * inside the 3D wireform cage.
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

    // 3D extruded entrance overpass gantry arch hovering cleanly over the entry ramp tongue
    drawEntranceOverpassGantry(ctx, ramp, palette, layout.tableNumber);

    // Sculpted exit guide hood hovering cleanly above the left inlane drop point
    drawExitChuteCap(ctx, ramp, palette);

    ctx.restore();
  }
}

/**
 * Draws the 3 playfield-embedded acrylic chasing runway chevrons ahead of each elevated
 * ramp entrance using `drawPlayfieldInsert` recessed bezel & frosted lens aesthetics.
 * Sequentially pulses brighter & faster when Ramp Chain or Ramp Surge is active.
 */
export function renderRampEntranceInserts(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  sim: RoomSimulation,
  glowCache: OffscreenGlowCache,
  sampleIncandescent?: (id: string, target: number) => number,
): void {
  const ramps = layout.elevatedRamps;
  if (!ramps || ramps.length === 0) return;

  const palette = getRampMaterialPalette(layout.tableNumber);
  const chainActive = sim.rampComboCount > 0 || sim.rampSurgeTimer > 0;
  const flowPhase = sim.elapsedSeconds * (chainActive ? 6.2 : 2.9);

  for (let r = 0; r < ramps.length; r += 1) {
    const ramp = ramps[r]!;
    for (let i = 0; i < ramp.guideArrows.length; i += 1) {
      const arrow = ramp.guideArrows[i]!;
      const wave = 0.5 + 0.5 * Math.sin(flowPhase - i * 1.15);
      const rawIntensity = chainActive ? 0.52 + wave * 0.48 : 0.24 + wave * 0.42;
      const intensity = sampleIncandescent
        ? sampleIncandescent(`ramp-arrow-${r}-${i}`, rawIntensity)
        : rawIntensity;
      const color = chainActive ? palette.accentBright : palette.accent;

      if (chainActive || intensity > 0.45) {
        drawAdditiveGlow(
          ctx,
          glowCache,
          arrow.x,
          arrow.y,
          color,
          chainActive ? 15 : 11,
          intensity * (chainActive ? 0.36 : 0.2),
        );
      }

      ctx.save();
      ctx.translate(arrow.x, arrow.y);
      ctx.rotate(arrow.angle + Math.PI * 0.5);
      drawPlayfieldInsert(ctx, {
        x: 0,
        y: 0,
        radius: 6.4,
        shape: 'chevron',
        color,
        lit: intensity > 0.42,
        intensity,
      });
      ctx.restore();
    }
  }
}

/**
 * Draws the twin high-contrast LED status bulbs mounted on the entrance overpass gantry
 * pillars (ABOVE `rampOverLayer`). Flashes brightly for ~220ms when a ball dives onto the ramp.
 */
export function renderRampGantryLights(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  sim: RoomSimulation,
  glowCache: OffscreenGlowCache,
  sampleIncandescent?: (id: string, target: number) => number,
): void {
  const ramps = layout.elevatedRamps;
  if (!ramps || ramps.length === 0) return;

  const palette = getRampMaterialPalette(layout.tableNumber);
  const chainActive = sim.rampComboCount > 0 || sim.rampSurgeTimer > 0;
  const flash = Math.min(1, Math.max(0, sim.rampEntryFlashTimer / RAMP_ENTRY_FLASH_DURATION));
  const idlePulse = 0.55 + 0.25 * Math.sin(sim.elapsedSeconds * (chainActive ? 7.5 : 3.2));
  const rawBulb = Math.min(1, (chainActive ? 0.82 : idlePulse) + flash * 0.5);
  const bulbAlpha = sampleIncandescent ? sampleIncandescent('ramp-gantry-leds', rawBulb) : rawBulb;

  for (let r = 0; r < ramps.length; r += 1) {
    const ramp = ramps[r]!;
    sampleElevatedRamp(ramp, RAMP_GANTRY_ARC_DISTANCE, GANTRY_SAMPLE_SCRATCH);
    const cosA = GANTRY_SAMPLE_SCRATCH.tx;
    const sinA = GANTRY_SAMPLE_SCRATCH.ty;

    for (const side of [-1, 1] as const) {
      const ly = side * GANTRY_LED_LOCAL_Y;
      const wx = GANTRY_SAMPLE_SCRATCH.x + GANTRY_LED_LOCAL_X * cosA - ly * sinA;
      const wy = GANTRY_SAMPLE_SCRATCH.y + GANTRY_LED_LOCAL_X * sinA + ly * cosA;

      if (flash > 0.04 || chainActive || bulbAlpha > 0.65) {
        drawAdditiveGlow(
          ctx,
          glowCache,
          wx,
          wy,
          flash > 0.15 ? '#ffffff' : palette.accentBright,
          10 + flash * 8,
          flash > 0.04 ? 0.42 + flash * 0.44 : bulbAlpha * 0.34,
        );
      }

      ctx.save();
      ctx.globalAlpha = bulbAlpha;
      ctx.fillStyle = flash > 0.2 ? '#ffffff' : chainActive ? palette.accentBright : palette.accent;
      ctx.beginPath();
      ctx.arc(wx, wy, 1.65 + flash * 0.45, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = Math.min(1, 0.55 + flash * 0.45);
      ctx.beginPath();
      ctx.arc(wx - 0.35, wy - 0.35, 0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
