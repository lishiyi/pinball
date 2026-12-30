import type { TableNumber } from '../../../data/biomes';
import {
  DIVERTER_FLUTTER_SECONDS,
  type DiverterDef,
  type DiverterState,
} from '../../upperDiverter';
import { drawAdditiveGlow, type OffscreenGlowCache } from '../offscreenCache';
import {
  drawPlayfieldInsert,
  getTableArtTheme,
  getTableRivetColors,
  hexToRgba,
} from '../playfieldInserts';

interface DiverterMetalPalette {
  readonly dark: string;
  readonly mid: string;
  readonly light: string;
  readonly rim: string;
  readonly ledOn: string;
  readonly ledOff: string;
  readonly orbitColor: string;
  readonly divertColor: string;
}

function getDiverterPalette(tableNumber: TableNumber): DiverterMetalPalette {
  if (tableNumber === 2) {
    // Table 2: Titanium silver
    return {
      dark: '#3b4a5e',
      mid: '#8ea3bc',
      light: '#e2eefb',
      rim: '#1d2736',
      ledOn: '#6ec8ff',
      ledOff: '#27384d',
      orbitColor: '#7fd8ff',
      divertColor: '#ff7eb6',
    };
  }
  if (tableNumber === 3) {
    // Table 3: Gilded brass
    return {
      dark: '#574018',
      mid: '#c69d46',
      light: '#fff0b8',
      rim: '#2d1f0a',
      ledOn: '#d6a4ff',
      ledOff: '#3b2b4a',
      orbitColor: '#c9a6ff',
      divertColor: '#ffd166',
    };
  }
  if (tableNumber === 4) {
    // Table 4: Deep forged carbon steel (#4a4e57) + antique bronze + molten gold (zero danger-red collision)
    return {
      dark: '#22252b',
      mid: '#4a4e57',
      light: '#6b707c',
      rim: '#121317',
      ledOn: '#ff8c2e',
      ledOff: '#362016',
      orbitColor: '#ff9c42',
      divertColor: '#ffd166',
    };
  }
  // Table 1: Antique bronze
  return {
    dark: '#4a3119',
    mid: '#9e7242',
    light: '#f3d29b',
    rim: '#26170b',
    ledOn: '#5bd1a4',
    ledOff: '#233b30',
    orbitColor: '#5bd1a4',
    divertColor: '#ffbe55',
  };
}

/**
 * Static offscreen-baked mounting slot, curved metal swing track, hinge pedestal,
 * and end-stop pins for the Upper Arch Mechanical Diverter.
 * Zero shadowBlur / ctx.filter / setLineDash.
 */
export function renderUpperDiverterStatic(
  ctx: CanvasRenderingContext2D,
  def: DiverterDef,
  tableNumber: TableNumber,
): void {
  const pal = getDiverterPalette(tableNumber);
  const rivet = getTableRivetColors(getTableArtTheme(tableNumber));
  const { pivot, length, orbitAngle, divertAngle } = def;
  const trackR = length * 0.78;
  const startA = Math.min(orbitAngle, divertAngle);
  const endA = Math.max(orbitAngle, divertAngle);

  ctx.save();
  ctx.lineCap = 'round';

  // 1. Curved recessed metallic swing groove (dark trough + lower-right catch-light rim)
  ctx.beginPath();
  ctx.arc(pivot.x, pivot.y, trackR, startA, endA);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.56)';
  ctx.lineWidth = 6.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(pivot.x + 0.6, pivot.y + 0.8, trackR, startA, endA);
  ctx.strokeStyle = 'rgba(255, 248, 232, 0.22)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(pivot.x, pivot.y, trackR, startA, endA);
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // 2. Twin metallic stop pins at orbit & divert swing limits (antique bronze on Table 4)
  const stopAngles = [orbitAngle - 0.14, divertAngle + 0.16];
  for (let i = 0; i < stopAngles.length; i += 1) {
    const a = stopAngles[i]!;
    const px = pivot.x + Math.cos(a) * (trackR + 1.5);
    const py = pivot.y + Math.sin(a) * (trackR + 1.5);
    ctx.beginPath();
    ctx.arc(px + 1, py + 1.4, 2.7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fill();

    const pinGrad = ctx.createRadialGradient(px - 0.9, py - 0.9, 0.3, px, py, 2.6);
    pinGrad.addColorStop(0, rivet.highlight);
    pinGrad.addColorStop(0.55, rivet.light);
    pinGrad.addColorStop(1, rivet.dark);
    ctx.beginPath();
    ctx.arc(px, py, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = pinGrad;
    ctx.fill();
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // 3. Recessed circular hinge mounting base at pivot
  ctx.beginPath();
  ctx.arc(pivot.x + 1.2, pivot.y + 1.8, 7.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
  ctx.fill();

  const baseGrad = ctx.createLinearGradient(pivot.x - 6, pivot.y - 6, pivot.x + 6, pivot.y + 6);
  baseGrad.addColorStop(0, pal.light);
  baseGrad.addColorStop(0.45, pal.mid);
  baseGrad.addColorStop(1, pal.dark);
  ctx.beginPath();
  ctx.arc(pivot.x, pivot.y, 7.2, 0, Math.PI * 2);
  ctx.fillStyle = baseGrad;
  ctx.fill();
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.restore();
}

/**
 * Dynamic Upper Arch Mechanical Diverter renderer:
 * - Embedded dual-route playfield arrow inserts (outer orbit + 3-chevron inner dive chase glow)
 * - 3D beveled metallic blade animated via bladeAnim + backside flutterTimer
 * - Pivot dome cap & status LED
 * Zero shadowBlur / ctx.filter / setLineDash.
 */
export function renderUpperDiverterDynamic(
  ctx: CanvasRenderingContext2D,
  def: DiverterDef,
  state: DiverterState,
  elapsedSeconds: number,
  tableNumber: TableNumber,
  glowCache: OffscreenGlowCache,
  sampleIncandescent?: (id: string, target: number) => number,
): void {
  const pal = getDiverterPalette(tableNumber);
  const theme = getTableArtTheme(tableNumber);
  const rivet = getTableRivetColors(theme);
  const { pivot, length, orbitAngle, divertAngle, orbitSensor, divertExitDir } = def;
  const isDivert = state.activeState === 'divert';
  const isDivertArmed = isDivert || state.desiredState === 'divert';
  const sample = (id: string, target: number) =>
    sampleIncandescent ? sampleIncandescent(id, target) : target;

  // 1. Dual-route recessed arrow inserts on the playfield surface
  // 1a. Outer orbit arrow insert (near orbitSensor, aligned along upper arch)
  const orbitArrowX = orbitSensor.x + 11;
  const orbitArrowY = orbitSensor.y - 4;
  const orbitLit = !isDivert;
  const orbitIntensity = sample(
    'diverter-orbit-arrow',
    orbitLit ? 0.78 + 0.16 * Math.sin(elapsedSeconds * 4.5) : 0.12,
  );
  ctx.save();
  ctx.translate(orbitArrowX, orbitArrowY);
  // drawPlayfieldInsert 'chevron' points UP (-PI/2), rotate so it points along arch (-28 deg)
  ctx.rotate(Math.PI * 0.5 - 0.49);
  drawPlayfieldInsert(ctx, {
    x: 0,
    y: 0,
    radius: 5.4,
    color: pal.orbitColor,
    lit: orbitLit || orbitIntensity > 0.4,
    intensity: orbitIntensity,
    shape: 'chevron',
  });
  ctx.restore();

  // Two micro charge pips next to outer orbit arrow (0/2 -> 1/2 -> 2/2)
  for (let i = 0; i < 2; i += 1) {
    const pipLit = state.charge > i || isDivertArmed;
    const pipIntensity = sample(`diverter-pip-${i}`, pipLit ? 0.92 : 0.1);
    const px = orbitSensor.x - 10 + i * 7.5;
    const py = orbitSensor.y + 8 - i * 4.2;
    drawPlayfieldInsert(ctx, {
      x: px,
      y: py,
      radius: 2.6,
      color: isDivertArmed ? pal.divertColor : pal.orbitColor,
      lit: pipLit || pipIntensity > 0.4,
      intensity: pipIntensity,
      shape: 'circle',
    });
  }

  // 1b. 3 staggered inner dive chase chevrons along divertExitDir when DIVERT active/armed
  const diveAngle = Math.atan2(divertExitDir.y, divertExitDir.x);
  const diveDists = [30, 44, 58] as const;
  const diveRadii = [4.6, 5.8, 4.9] as const;
  for (let i = 0; i < diveDists.length; i += 1) {
    const dist = diveDists[i]!;
    const ax = pivot.x + divertExitDir.x * dist;
    const ay = pivot.y + divertExitDir.y * dist;
    const rawWave = isDivertArmed
      ? 0.36 + 0.64 * Math.max(0, Math.sin(elapsedSeconds * 11 - i * 1.15))
      : i === 1
        ? 0.1
        : 0.05;
    const chaseWave = sample(`diverter-dive-${i}`, rawWave);

    if (chaseWave > 0.38) {
      drawAdditiveGlow(
        ctx,
        glowCache,
        ax,
        ay,
        pal.divertColor,
        i === 1 ? 18 : 13,
        0.1 + chaseWave * 0.22,
      );
    }

    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(diveAngle + Math.PI * 0.5);
    drawPlayfieldInsert(ctx, {
      x: 0,
      y: 0,
      radius: diveRadii[i]!,
      color: pal.divertColor,
      lit: chaseWave > 0.42,
      intensity: chaseWave,
      shape: 'chevron',
    });
    ctx.restore();
  }

  // 2. 3D beveled metallic diverter blade
  const animT = Math.max(0, Math.min(1, state.bladeAnim));
  const eased = 1 - (1 - animT) * (1 - animT);
  const flutterFrac =
    state.flutterTimer > 0 ? Math.min(1, state.flutterTimer / DIVERTER_FLUTTER_SECONDS) : 0;
  const flutterOffset =
    flutterFrac > 0 ? Math.sin(state.flutterTimer * 185) * 0.13 * flutterFrac : 0;
  const angle = orbitAngle + (divertAngle - orbitAngle) * eased + flutterOffset;

  const baseHalfW = 4.2;
  const tipHalfW = 2.4;

  ctx.save();
  ctx.translate(pivot.x, pivot.y);

  // 2a. Bottom-right contact drop shadow (unified 35 deg top-left lighting)
  ctx.save();
  ctx.translate(2.2, 3.2);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, -baseHalfW);
  ctx.lineTo(length, -tipHalfW);
  ctx.arc(length, 0, tipHalfW, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.lineTo(0, baseHalfW);
  ctx.arc(0, 0, baseHalfW, Math.PI * 0.5, -Math.PI * 0.5);
  ctx.closePath();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.fill();
  ctx.restore();

  // 2b. Blade body with dark metallic rim & brushed directional bevel
  ctx.save();
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, -baseHalfW);
  ctx.lineTo(length, -tipHalfW);
  ctx.arc(length, 0, tipHalfW, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.lineTo(0, baseHalfW);
  ctx.arc(0, 0, baseHalfW, Math.PI * 0.5, -Math.PI * 0.5);
  ctx.closePath();

  const bladeGrad = ctx.createLinearGradient(0, -baseHalfW, 0, baseHalfW);
  bladeGrad.addColorStop(0, pal.light);
  bladeGrad.addColorStop(0.38, pal.mid);
  bladeGrad.addColorStop(0.78, pal.dark);
  bladeGrad.addColorStop(1, pal.rim);
  ctx.fillStyle = bladeGrad;
  ctx.fill();

  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // 1px top-left bright specular bevel edge along the blade spine
  ctx.beginPath();
  ctx.moveTo(3, -baseHalfW + 1.2);
  ctx.lineTo(length - 1.5, -tipHalfW + 0.9);
  ctx.strokeStyle = 'rgba(255, 252, 242, 0.78)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Active energy accent strip along blade face when extended in divert mode
  if (isDivert) {
    ctx.beginPath();
    ctx.moveTo(7, baseHalfW - 1.3);
    ctx.lineTo(length - 2, tipHalfW - 0.9);
    ctx.strokeStyle = hexToRgba(pal.ledOn, 0.82);
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }
  ctx.restore();

  // 2c. Domed hinge bolt cap & micro status LED at pivot (antique bronze cap on Table 4)
  const capGrad = ctx.createRadialGradient(-1.6, -1.6, 0.5, 0, 0, 5.2);
  capGrad.addColorStop(0, rivet.highlight);
  capGrad.addColorStop(0.55, rivet.light);
  capGrad.addColorStop(1, rivet.dark);
  ctx.beginPath();
  ctx.arc(0, 0, 5.1, 0, Math.PI * 2);
  ctx.fillStyle = capGrad;
  ctx.fill();
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Micro LED dot centered in bolt cap
  ctx.beginPath();
  ctx.arc(0, 0, 2.1, 0, Math.PI * 2);
  ctx.fillStyle = isDivertArmed ? pal.ledOn : pal.ledOff;
  ctx.fill();
  ctx.restore();

  if (isDivertArmed) {
    drawAdditiveGlow(
      ctx,
      glowCache,
      pivot.x,
      pivot.y,
      theme.accentBright,
      11,
      0.34 + 0.2 * Math.sin(elapsedSeconds * 10),
    );
  }
}
