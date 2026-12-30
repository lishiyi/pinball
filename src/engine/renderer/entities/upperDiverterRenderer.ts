import type { TableNumber } from '../../../data/biomes';
import type { LowerLaunchDiverterState } from '../../simulation/types';
import type { LaunchLaneConfig } from '../../tableBuilder';
import type { LowerLaunchExitDef } from '../../tablePresets';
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

/**
 * Static offscreen-baked mounting housing & recessed one-way lower exit chute
 * for the Lower Launch Diverter (Tables 1–4 themed metal palettes).
 * Zero shadowBlur / ctx.filter / setLineDash.
 */
export function renderLowerLaunchDiverterStatic(
  ctx: CanvasRenderingContext2D,
  launchLane: LaunchLaneConfig,
  exitDef: LowerLaunchExitDef,
  tableNumber: TableNumber,
): void {
  const pal = getDiverterPalette(tableNumber);
  const rivet = getTableRivetColors(getTableArtTheme(tableNumber));
  const ty = exitDef.triggerY;
  const divX = launchLane.dividerX;
  const rightX = launchLane.rightX;
  const pivotX = rightX - 3.5;
  const pivotY = ty - 14;

  ctx.save();

  // 1. Recessed one-way exit chute notch on the playfield side of dividerX (visual only; wall remains solid)
  const slotGrad = ctx.createLinearGradient(divX - 11, ty, divX, ty);
  slotGrad.addColorStop(0, 'rgba(6, 8, 12, 0.08)');
  slotGrad.addColorStop(0.55, 'rgba(6, 8, 12, 0.56)');
  slotGrad.addColorStop(1, 'rgba(0, 0, 0, 0.72)');
  ctx.fillStyle = slotGrad;
  ctx.beginPath();
  ctx.roundRect(divX - 10, ty - 12, 10, 24, [4, 0, 0, 4]);
  ctx.fill();

  // Metallic frame trim around exit chute lips
  ctx.strokeStyle = pal.mid;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(divX - 1, ty - 12.5);
  ctx.lineTo(divX - 9, ty - 11.5);
  ctx.moveTo(divX - 1, ty + 12.5);
  ctx.lineTo(divX - 9, ty + 11.5);
  ctx.stroke();

  // 2. Curved swing groove inside the launch lane from right wall to dividerX
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, 22, Math.PI * 0.52, Math.PI * 0.86);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = hexToRgba(pal.light, 0.2);
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // 3. Pivot hinge pedestal anchored on right outer launch wall
  ctx.beginPath();
  ctx.arc(pivotX + 0.8, pivotY + 1.2, 5.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fill();
  const pedGrad = ctx.createLinearGradient(pivotX - 5, pivotY - 5, pivotX + 5, pivotY + 5);
  pedGrad.addColorStop(0, pal.light);
  pedGrad.addColorStop(0.5, pal.mid);
  pedGrad.addColorStop(1, pal.dark);
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, 5.0, 0, Math.PI * 2);
  ctx.fillStyle = pedGrad;
  ctx.fill();
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Twin micro-rivets on top/bottom lips of exit chute
  for (const ry of [ty - 14.5, ty + 14.5]) {
    ctx.beginPath();
    ctx.arc(divX - 3.5, ry, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = rivet.light;
    ctx.fill();
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Dynamic Lower Launch Diverter renderer:
 * - Oblique metallic flap animated by flapAnim (0=flush along right wall, 1=blocking launch lane diagonally)
 * - Embedded left-pointing arrow insert + Glow Sprite Cache halo when active
 * - Elastic one-way spring wire gate on playfield side oscillating via gateKickAnim
 * Zero shadowBlur / ctx.filter / setLineDash.
 */
export function renderLowerLaunchDiverterDynamic(
  ctx: CanvasRenderingContext2D,
  launchLane: LaunchLaneConfig,
  exitDef: LowerLaunchExitDef,
  state: LowerLaunchDiverterState,
  elapsedSeconds: number,
  tableNumber: TableNumber,
  glowCache: OffscreenGlowCache,
  sampleIncandescent?: (id: string, target: number) => number,
): void {
  const pal = getDiverterPalette(tableNumber);
  const theme = getTableArtTheme(tableNumber);
  const rivet = getTableRivetColors(theme);
  const ty = exitDef.triggerY;
  const divX = launchLane.dividerX;
  const rightX = launchLane.rightX;
  const pivotX = rightX - 3.5;
  const pivotY = ty - 14;
  const sample = (id: string, target: number) =>
    sampleIncandescent ? sampleIncandescent(id, target) : target;

  // 1. Embedded left-pointing directional arrow inserts beside the lower exit slot
  const arrowPoints = [
    { x: exitDef.exitPos.x + 1, y: exitDef.exitPos.y, r: 5.4 },
    { x: exitDef.exitPos.x - 15, y: exitDef.exitPos.y + 2, r: 4.5 },
  ] as const;
  for (let i = 0; i < arrowPoints.length; i += 1) {
    const pt = arrowPoints[i]!;
    const rawLevel = state.active
      ? 0.45 + 0.55 * Math.max(0, Math.sin(elapsedSeconds * 10 - i * 1.15))
      : 0.08;
    const level = sample(`lower-launch-arrow-${i}`, rawLevel);
    if (level > 0.35) {
      drawAdditiveGlow(
        ctx,
        glowCache,
        pt.x,
        pt.y,
        pal.divertColor,
        i === 0 ? 17 : 13,
        0.14 + level * 0.24,
      );
    }
    ctx.save();
    ctx.translate(pt.x, pt.y);
    // drawPlayfieldInsert 'chevron' points UP (-PI/2); rotate to match exitAngle (~left / slight down-left)
    ctx.rotate(exitDef.exitAngle + Math.PI * 0.5);
    drawPlayfieldInsert(ctx, {
      x: 0,
      y: 0,
      radius: pt.r,
      color: pal.divertColor,
      lit: state.active || level > 0.4,
      intensity: level,
      shape: 'chevron',
    });
    ctx.restore();
  }

  // 2. Elastic one-way spring wire gate on the playfield side of dividerX
  const kickWave =
    state.gateKickAnim > 0
      ? Math.sin(state.gateKickAnim * Math.PI * 2.5) * state.gateKickAnim * 0.55 +
        state.gateKickAnim * 0.45
      : 0;
  const wireAngle = Math.PI * 0.5 + kickWave * 0.72; // hangs downward along dividerX, kicks leftward on exit
  const wireAnchorX = divX - 2.2;
  const wireAnchorY = ty - 10;
  const wireLen = 20;
  const wireTipX = wireAnchorX + Math.cos(wireAngle) * wireLen;
  const wireTipY = wireAnchorY + Math.sin(wireAngle) * wireLen;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(wireAnchorX, wireAnchorY);
  ctx.lineTo(wireTipX, wireTipY);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.lineWidth = 3.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(wireAnchorX, wireAnchorY);
  ctx.lineTo(wireTipX, wireTipY);
  ctx.strokeStyle = state.active || state.gateKickAnim > 0.05 ? pal.light : pal.mid;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Wire hinge pin
  ctx.beginPath();
  ctx.arc(wireAnchorX, wireAnchorY, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = rivet.highlight;
  ctx.fill();
  ctx.restore();

  // 3. Oblique metallic diverter flap inside the launch lane
  // flapAnim = 0 -> flush down along right wall (angle = PI/2); flapAnim = 1 -> diagonal across lane (angle = 2.32 rad)
  const ease = state.flapAnim * state.flapAnim * (3 - 2 * state.flapAnim);
  const flapAngle = Math.PI * 0.5 + ease * 0.78;
  const flapLen = 28;
  const tipX = pivotX + Math.cos(flapAngle) * flapLen;
  const tipY = pivotY + Math.sin(flapAngle) * flapLen;

  ctx.save();
  ctx.lineCap = 'round';
  // Drop shadow offset
  ctx.beginPath();
  ctx.moveTo(pivotX + 1.2, pivotY + 1.8);
  ctx.lineTo(tipX + 1.2, tipY + 1.8);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.48)';
  ctx.lineWidth = 6.0;
  ctx.stroke();

  // Metallic beveled blade
  const bladeGrad = ctx.createLinearGradient(pivotX, pivotY, tipX, tipY);
  bladeGrad.addColorStop(0, pal.light);
  bladeGrad.addColorStop(0.5, pal.mid);
  bladeGrad.addColorStop(1, pal.dark);
  ctx.beginPath();
  ctx.moveTo(pivotX, pivotY);
  ctx.lineTo(tipX, tipY);
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 5.4;
  ctx.stroke();
  ctx.strokeStyle = bladeGrad;
  ctx.lineWidth = 3.6;
  ctx.stroke();

  // Specular highlight ridge
  ctx.beginPath();
  ctx.moveTo(pivotX - 0.5, pivotY - 0.5);
  ctx.lineTo(tipX - 0.5, tipY - 0.5);
  ctx.strokeStyle = hexToRgba(pal.light, 0.62);
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Pivot dome cap & status LED
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, 4.2, 0, Math.PI * 2);
  ctx.fillStyle = rivet.light;
  ctx.fill();
  ctx.strokeStyle = pal.rim;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(pivotX, pivotY, 1.8, 0, Math.PI * 2);
  ctx.fillStyle = state.active ? pal.ledOn : pal.ledOff;
  ctx.fill();
  ctx.restore();

  if (state.active) {
    drawAdditiveGlow(
      ctx,
      glowCache,
      pivotX,
      pivotY,
      pal.ledOn,
      10,
      0.28 + 0.16 * Math.sin(elapsedSeconds * 9),
    );
  }
}
