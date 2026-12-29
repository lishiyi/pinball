import type { TableNumber } from '../../data/biomes';
import type { ElementType } from '../../data/creatures';
import type { RoomSimulation } from '../simulation/types';
import type { TableLayout } from '../tableBuilder';
import type { OffscreenGlowCache } from './offscreenCache';
import {
  drawContactShadowEllipse,
  drawMetalRivet,
  getTableArtTheme,
  hexToRgba,
  SHADOW_COLOR,
  SHADOW_OFFSET_X,
  SHADOW_OFFSET_Y,
  type TableArtTheme,
} from './playfieldInserts';

export type LowerShotLaneId = 'ramp' | 'left-rail' | 'right-rail' | 'vault';

export interface LowerShotLaneRibbonSpec {
  readonly id: LowerShotLaneId;
  readonly startX: number;
  readonly startY: number;
  readonly ctrlX: number;
  readonly ctrlY: number;
  readonly endX: number;
  readonly endY: number;
  readonly startHalfW: number;
  readonly endHalfW: number;
  readonly color: string;
  readonly staticAlpha: number;
}

/**
 * Computes the 4 embedded lower-deck shot guide ribbons strictly aligned with
 * the current layout's flippers, elevated wireform ramp mouth, left/right upward
 * return rails, and right drop-target Lock Vault entrance (zero physics geometry change).
 */
export function getLowerShotLaneSpecs(
  layout: TableLayout,
  tableNumber: TableNumber,
): readonly LowerShotLaneRibbonSpec[] {
  const isForge = tableNumber === 4;
  const theme = getTableArtTheme(tableNumber);
  const leftFlip = layout.flippers.left.pivot;
  const rightFlip = layout.flippers.right.pivot;
  const ramp = layout.elevatedRamps?.[0];
  const vault = layout.lockVault;

  const rampEndX = ramp ? ramp.entryX + 2 : 114;
  const rampEndY = ramp ? ramp.entryY + 18 : 846;
  const vaultEndX = vault ? vault.center.x - 7 : 234;
  const vaultEndY = vault ? vault.center.y + 22 : 814;

  // Table 4 lowers saturation and alpha slightly to prevent warm-orange glare against magma surfaces
  const baseAlpha = isForge ? 0.1 : 0.135;

  return [
    {
      id: 'ramp',
      startX: rightFlip.x - 42,
      startY: rightFlip.y - 54,
      ctrlX: 152,
      ctrlY: 1018,
      endX: rampEndX,
      endY: rampEndY,
      startHalfW: 7,
      endHalfW: 13.5,
      color: isForge ? '#c8a66a' : tableNumber === 1 ? '#5bd1a4' : theme.secondary,
      staticAlpha: baseAlpha,
    },
    {
      id: 'left-rail',
      startX: rightFlip.x - 52,
      startY: rightFlip.y - 44,
      ctrlX: 98,
      ctrlY: 1032,
      endX: 30.5,
      endY: 860,
      startHalfW: 6.5,
      endHalfW: 11.5,
      color: isForge ? '#8fb6c8' : '#6ec8ff',
      staticAlpha: isForge ? 0.105 : 0.13,
    },
    {
      id: 'right-rail',
      startX: leftFlip.x + 52,
      startY: leftFlip.y - 44,
      ctrlX: 234,
      ctrlY: 1032,
      endX: 301.5,
      endY: 860,
      startHalfW: 6.5,
      endHalfW: 11.5,
      color: isForge ? '#c99b62' : '#ffbe55',
      staticAlpha: isForge ? 0.1 : 0.13,
    },
    {
      id: 'vault',
      startX: leftFlip.x + 42,
      startY: leftFlip.y - 54,
      ctrlX: 184,
      ctrlY: 1004,
      endX: vaultEndX,
      endY: vaultEndY,
      startHalfW: 7,
      endHalfW: 14,
      color: isForge ? '#b88360' : tableNumber === 3 ? '#c490ff' : '#ff9234',
      staticAlpha: isForge ? 0.095 : 0.135,
    },
  ];
}

function evalQuadPoint(
  p0x: number,
  p0y: number,
  p1x: number,
  p1y: number,
  p2x: number,
  p2y: number,
  t: number,
): { x: number; y: number; tx: number; ty: number } {
  const mt = 1 - t;
  const x = mt * mt * p0x + 2 * mt * t * p1x + t * t * p2x;
  const y = mt * mt * p0y + 2 * mt * t * p1y + t * t * p2y;
  const dtx = 2 * mt * (p1x - p0x) + 2 * t * (p2x - p1x);
  const dty = 2 * mt * (p1y - p0y) + 2 * t * (p2y - p1y);
  const len = Math.hypot(dtx, dty) || 1;
  return { x, y, tx: dtx / len, ty: dty / len };
}

/**
 * Draws the 4 recessed low-saturation floor shot-guide ribbons into the static table backdrop.
 * Layered above the baseplate material / wear / readability scrim and below all walls and entities.
 * Zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function drawPlayfieldShotGuideRibbons(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  _theme: TableArtTheme,
): void {
  if (!layout.isTwinDeck) return;
  const specs = getLowerShotLaneSpecs(layout, layout.tableNumber);
  const steps = 14;

  ctx.save();
  for (let sIdx = 0; sIdx < specs.length; sIdx += 1) {
    const lane = specs[sIdx]!;
    const leftPtsX: number[] = [];
    const leftPtsY: number[] = [];
    const rightPtsX: number[] = [];
    const rightPtsY: number[] = [];

    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const pt = evalQuadPoint(
        lane.startX,
        lane.startY,
        lane.ctrlX,
        lane.ctrlY,
        lane.endX,
        lane.endY,
        t,
      );
      const halfW = lane.startHalfW + (lane.endHalfW - lane.startHalfW) * t;
      const nx = -pt.ty;
      const ny = pt.tx;
      leftPtsX.push(pt.x + nx * halfW);
      leftPtsY.push(pt.y + ny * halfW);
      rightPtsX.push(pt.x - nx * halfW);
      rightPtsY.push(pt.y - ny * halfW);
    }

    // Build closed tapered ribbon path
    ctx.beginPath();
    ctx.moveTo(leftPtsX[0]!, leftPtsY[0]!);
    for (let i = 1; i <= steps; i += 1) {
      ctx.lineTo(leftPtsX[i]!, leftPtsY[i]!);
    }
    for (let i = steps; i >= 0; i -= 1) {
      ctx.lineTo(rightPtsX[i]!, rightPtsY[i]!);
    }
    ctx.closePath();

    // Soft longitudinal fade: transparent near flipper root -> peak along lane -> crisp entry cap
    const grad = ctx.createLinearGradient(lane.startX, lane.startY, lane.endX, lane.endY);
    grad.addColorStop(0, hexToRgba(lane.color, 0));
    grad.addColorStop(0.24, hexToRgba(lane.color, lane.staticAlpha * 0.72));
    grad.addColorStop(0.74, hexToRgba(lane.color, lane.staticAlpha));
    grad.addColorStop(1, hexToRgba(lane.color, lane.staticAlpha * 1.12));
    ctx.fillStyle = grad;
    ctx.fill();

    // Recessed solid inner-groove edge bevels along left & right ribbon flanks (zero setLineDash)
    const edgeGrad = ctx.createLinearGradient(lane.startX, lane.startY, lane.endX, lane.endY);
    edgeGrad.addColorStop(0, 'rgba(6, 4, 12, 0)');
    edgeGrad.addColorStop(0.3, 'rgba(6, 4, 12, 0.24)');
    edgeGrad.addColorStop(1, 'rgba(6, 4, 12, 0.34)');
    ctx.strokeStyle = edgeGrad;
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(leftPtsX[0]!, leftPtsY[0]!);
    for (let i = 1; i <= steps; i += 1) ctx.lineTo(leftPtsX[i]!, leftPtsY[i]!);
    ctx.moveTo(rightPtsX[0]!, rightPtsY[0]!);
    for (let i = 1; i <= steps; i += 1) ctx.lineTo(rightPtsX[i]!, rightPtsY[i]!);
    ctx.stroke();

    const tintEdgeGrad = ctx.createLinearGradient(lane.startX, lane.startY, lane.endX, lane.endY);
    tintEdgeGrad.addColorStop(0, hexToRgba(lane.color, 0));
    tintEdgeGrad.addColorStop(0.35, hexToRgba(lane.color, lane.staticAlpha * 0.85));
    tintEdgeGrad.addColorStop(1, hexToRgba(lane.color, lane.staticAlpha * 1.25));
    ctx.strokeStyle = tintEdgeGrad;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(leftPtsX[2]!, leftPtsY[2]!);
    for (let i = 3; i <= steps; i += 1) ctx.lineTo(leftPtsX[i]!, leftPtsY[i]!);
    ctx.moveTo(rightPtsX[2]!, rightPtsY[2]!);
    for (let i = 3; i <= steps; i += 1) ctx.lineTo(rightPtsX[i]!, rightPtsY[i]!);
    ctx.stroke();

    // Subtle recessed directional chevrons embedded along the upper portion of each lane
    const chevronTs = [0.46, 0.68, 0.88];
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let c = 0; c < chevronTs.length; c += 1) {
      const t = chevronTs[c]!;
      const pt = evalQuadPoint(
        lane.startX,
        lane.startY,
        lane.ctrlX,
        lane.ctrlY,
        lane.endX,
        lane.endY,
        t,
      );
      const halfW = (lane.startHalfW + (lane.endHalfW - lane.startHalfW) * t) * 0.56;
      const angle = Math.atan2(pt.ty, pt.tx);
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(-halfW * 0.65, -halfW);
      ctx.lineTo(halfW * 0.52, 0);
      ctx.lineTo(-halfW * 0.65, halfW);
      ctx.strokeStyle = 'rgba(6, 4, 12, 0.22)';
      ctx.lineWidth = 2.0;
      ctx.stroke();
      ctx.strokeStyle = hexToRgba(lane.color, lane.staticAlpha * 1.15);
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}

/**
 * Renders restrained additive ('lighter') breathing halos at the entrance mouth of
 * high-value lower-deck shot lanes (active ramp combo chain, Cross-Shot target orbit,
 * open diverter up-rail phase, or open Lock Vault / multiball jackpot).
 */
export function renderDynamicShotLaneHighlights(
  ctx: CanvasRenderingContext2D,
  sim: RoomSimulation,
  glowCache: OffscreenGlowCache,
): void {
  if (!sim.layout.isTwinDeck) return;
  const specs = getLowerShotLaneSpecs(sim.layout, sim.tableNumber);
  const pulse = 0.5 + 0.5 * Math.sin(sim.elapsedSeconds * 5.8);
  const diverterOpen = sim.diverter?.activeState === 'divert';
  const comboTarget = sim.comboShotTarget.timer > 0 ? sim.comboShotTarget.target : null;
  const rampHot = (sim.rampComboTimer > 0 && sim.rampComboCount > 0) || sim.rampEntryFlashTimer > 0;
  const vaultHot = Boolean(
    sim.vaultState && (sim.vaultState.gateOpen || sim.vaultState.multiballActive),
  );

  for (let i = 0; i < specs.length; i += 1) {
    const lane = specs[i]!;
    let isHot = false;
    if (lane.id === 'ramp') {
      isHot = rampHot;
    } else if (lane.id === 'left-rail') {
      isHot = comboTarget === 'left-orbit' || diverterOpen;
    } else if (lane.id === 'right-rail') {
      isHot = comboTarget === 'right-orbit' || diverterOpen;
    } else if (lane.id === 'vault') {
      isHot = vaultHot;
    }
    if (!isHot) continue;

    const haloR = lane.endHalfW * 2.55;
    const sprite = glowCache.getGlowSprite(lane.color, haloR, 0.58);
    if (sprite) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.14 + pulse * 0.16;
      ctx.drawImage(
        sprite as CanvasImageSource,
        lane.endX - haloR,
        lane.endY - haloR,
        haloR * 2,
        haloR * 2,
      );
      ctx.restore();
    }

    // Pulsing directional entry chevron right at the lane mouth
    const pt = evalQuadPoint(
      lane.startX,
      lane.startY,
      lane.ctrlX,
      lane.ctrlY,
      lane.endX,
      lane.endY,
      0.92,
    );
    const angle = Math.atan2(pt.ty, pt.tx);
    const w = lane.endHalfW * 0.62;
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(angle);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-w * 0.6, -w);
    ctx.lineTo(w * 0.55, 0);
    ctx.lineTo(-w * 0.6, w);
    ctx.strokeStyle = hexToRgba(lane.color, 0.42 + pulse * 0.36);
    ctx.lineWidth = 2.0;
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draws the embedded lower-deck Center Dungeon Progress Ring flush around the center
 * charge ring (myceliumRing) outer bezel:
 * - Top 3 curved backlit segments: Wave progress (W1 / W2 / W3; warm red-gold pulse on Boss)
 * - Lower-left 3 micro-flame jewel LEDs: Brazier enchantment (0/3; unified pulse when enchanted)
 * - Lower-right 2 metallic keyhole LEDs: Physical Ball Lock count (0/2; blink when gate open)
 * Zero <8px text, zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderCenterDungeonProgressRing(
  ctx: CanvasRenderingContext2D,
  sim: RoomSimulation,
  glowCache: OffscreenGlowCache,
  sampleIncandescent?: (id: string, target: number) => number,
  emitLight?: (x: number, y: number, color: string, radius: number, alpha: number) => void,
): void {
  if (!sim.layout.isTwinDeck || !sim.layout.myceliumRing) return;
  const cx = sim.layout.myceliumRing.x;
  const cy = sim.layout.myceliumRing.y;
  const baseR = sim.layout.myceliumRing.radius; // 24
  const theme = getTableArtTheme(sim.tableNumber);
  const t = sim.elapsedSeconds;

  const waveIdx = Math.max(0, Math.min(2, sim.waveIndex));
  const isBossWave = waveIdx >= 2;
  const bossPulse = 0.5 + 0.5 * Math.sin(t * 6.2);

  const litBraziers = sim.braziers.reduce((acc, b) => acc + (b.isLit() ? 1 : 0), 0);
  const isEnchanted = sim.ballEnchantTimer > 0;
  const enchantColor =
    sim.tableNumber === 2
      ? '#54c8ff'
      : sim.tableNumber === 3
        ? '#c490ff'
        : sim.tableNumber === 4
          ? '#ff8c2e'
          : '#4ee28a';
  const enchantPulse = 0.5 + 0.5 * Math.sin(t * 8.4);

  const vault = sim.vaultState;
  const lockedCount = vault?.lockedCount ?? 0;
  const vaultGateOpen = Boolean(vault?.gateOpen);
  const vaultMultiball = Boolean(vault?.multiballActive);
  const vaultPulse = 0.5 + 0.5 * Math.sin(t * 7.2);

  const sample = (id: string, target: number) =>
    sampleIncandescent ? sampleIncandescent(id, target) : target;

  ctx.save();
  ctx.translate(cx, cy);

  // Subtle recessed dark bezel collar anchoring the 3 gauge clusters around myceliumRing
  const outerTrackR = baseR + 9.2; // 33.2 (clear of combo insert at y=988 and campHole at x=268)
  ctx.beginPath();
  ctx.arc(0, 0, outerTrackR, -Math.PI * 0.78, -Math.PI * 0.22);
  ctx.strokeStyle = 'rgba(8, 6, 14, 0.55)';
  ctx.lineWidth = 7.4;
  ctx.lineCap = 'round';
  ctx.stroke();

  // 1. Top 3 curved backlit wave segments (W1 / W2 / W3) spanning -134deg .. -46deg
  const arcStart = -Math.PI * 0.75;
  const arcSpan = Math.PI * 0.5;
  const segGap = 0.09;
  const segSpan = (arcSpan - segGap * 2) / 3;
  const segInnerR = baseR + 6.4;
  const segOuterR = baseR + 11.4;

  for (let i = 0; i < 3; i += 1) {
    const a0 = arcStart + i * (segSpan + segGap);
    const a1 = a0 + segSpan;
    const aMid = (a0 + a1) * 0.5;
    const isLit = i <= waveIdx;
    const rawTarget = isLit ? (isBossWave ? 0.72 + bossPulse * 0.28 : 0.9) : 0.08;
    const intensity = sample(`hud-ring-w${i}`, rawTarget);
    const segColor = isBossWave ? (i === 2 ? '#ff6b57' : '#ffbe55') : theme.accent;

    ctx.beginPath();
    ctx.arc(0, 0, segOuterR, a0, a1);
    ctx.arc(0, 0, segInnerR, a1, a0, true);
    ctx.closePath();

    if (intensity > 0.2) {
      const mx = Math.cos(aMid) * ((segInnerR + segOuterR) * 0.5);
      const my = Math.sin(aMid) * ((segInnerR + segOuterR) * 0.5);
      const g = ctx.createRadialGradient(mx, my, 0.5, mx, my, 7);
      g.addColorStop(0, '#fff9e6');
      g.addColorStop(0.42, hexToRgba(segColor, 0.78 + intensity * 0.2));
      g.addColorStop(1, hexToRgba(segColor, 0.32 + intensity * 0.35));
      ctx.fillStyle = g;
      ctx.fill();
      if (emitLight && intensity > 0.5) {
        emitLight(cx + mx, cy + my, segColor, 14, 0.06 + intensity * 0.07);
      }
    } else {
      ctx.fillStyle = 'rgba(26, 20, 36, 0.74)';
      ctx.fill();
    }

    // Crisp recessed bezel outline + inner prism rib
    ctx.strokeStyle = isLit ? hexToRgba(segColor, 0.7) : hexToRgba(theme.metalLight, 0.24);
    ctx.lineWidth = 0.85;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(Math.cos(aMid) * (segInnerR + 0.8), Math.sin(aMid) * (segInnerR + 0.8));
    ctx.lineTo(Math.cos(aMid) * (segOuterR - 0.8), Math.sin(aMid) * (segOuterR - 0.8));
    ctx.strokeStyle = isLit ? 'rgba(255, 255, 255, 0.45)' : 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  // 2. Lower-left 3 micro-flame jewel LEDs (Braziers 0/3)
  const brazierAngles = [Math.PI * 0.76, Math.PI * 0.89, Math.PI * 1.02];
  const beadOrbitR = baseR + 9.4;
  for (let i = 0; i < 3; i += 1) {
    const a = brazierAngles[i]!;
    const bx = Math.cos(a) * beadOrbitR;
    const by = Math.sin(a) * beadOrbitR;
    const isLit = isEnchanted || i < litBraziers;
    const rawTarget = isEnchanted ? 0.7 + enchantPulse * 0.3 : isLit ? 0.92 : 0.08;
    const intensity = sample(`hud-ring-b${i}`, rawTarget);

    if (intensity > 0.32) {
      const sp = glowCache.getGlowSprite(enchantColor, 10, 0.6);
      if (sp) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.16 + intensity * 0.22;
        ctx.drawImage(sp as CanvasImageSource, bx - 10, by - 10, 20, 20);
        ctx.restore();
      }
    }

    // Recessed circular bezel housing
    ctx.beginPath();
    ctx.arc(bx, by, 4.1, 0, Math.PI * 2);
    ctx.fillStyle = '#120c1a';
    ctx.fill();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = isLit ? hexToRgba(enchantColor, 0.76) : hexToRgba(theme.metalLight, 0.28);
    ctx.stroke();

    // Inner lens fill
    ctx.beginPath();
    ctx.arc(bx, by, 3.1, 0, Math.PI * 2);
    ctx.fillStyle = isLit
      ? hexToRgba(enchantColor, 0.45 + intensity * 0.5)
      : 'rgba(32, 26, 44, 0.72)';
    ctx.fill();

    // Micro flame droplet symbol inside each bead
    ctx.beginPath();
    ctx.moveTo(bx, by + 1.8);
    ctx.quadraticCurveTo(bx + 1.7, by + 0.8, bx, by - 2.1);
    ctx.quadraticCurveTo(bx - 1.7, by + 0.8, bx, by + 1.8);
    ctx.closePath();
    ctx.fillStyle = isLit ? '#fff9e6' : 'rgba(200, 190, 215, 0.22)';
    ctx.fill();
  }

  // 3. Lower-right 2 metallic keyhole LEDs (Vault Locks 0/2)
  const lockAngles = [-Math.PI * 0.02, Math.PI * 0.14];
  for (let i = 0; i < 2; i += 1) {
    const a = lockAngles[i]!;
    const lx = Math.cos(a) * beadOrbitR;
    const ly = Math.sin(a) * beadOrbitR;
    const isSolidLit = vaultMultiball || i < lockedCount;
    const isBlinkingReady = !isSolidLit && vaultGateOpen && i === lockedCount;
    const rawTarget = vaultMultiball
      ? 0.82 + vaultPulse * 0.18
      : isSolidLit
        ? 0.95
        : isBlinkingReady
          ? 0.26 + vaultPulse * 0.62
          : 0.07;
    const intensity = sample(`hud-ring-v${i}`, rawTarget);
    const lockColor = vaultMultiball ? '#6ec8ff' : '#ffd166';

    if (intensity > 0.3) {
      const sp = glowCache.getGlowSprite(lockColor, 11, 0.6);
      if (sp) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.15 + intensity * 0.24;
        ctx.drawImage(sp as CanvasImageSource, lx - 11, ly - 11, 22, 22);
        ctx.restore();
      }
    }

    // Metallic octagonal/circular lock housing
    ctx.beginPath();
    ctx.arc(lx, ly, 4.4, 0, Math.PI * 2);
    ctx.fillStyle = '#140f1c';
    ctx.fill();
    ctx.lineWidth = 1.05;
    ctx.strokeStyle =
      isSolidLit || isBlinkingReady
        ? hexToRgba(lockColor, 0.5 + intensity * 0.45)
        : hexToRgba(theme.metalLight, 0.32);
    ctx.stroke();

    // Inner backlit plate
    ctx.beginPath();
    ctx.arc(lx, ly, 3.25, 0, Math.PI * 2);
    ctx.fillStyle =
      intensity > 0.2 ? hexToRgba(lockColor, 0.32 + intensity * 0.62) : 'rgba(34, 28, 46, 0.72)';
    ctx.fill();

    // Crisp keyhole glyph (circle + vertical slot)
    ctx.fillStyle = intensity > 0.35 ? '#1e1226' : 'rgba(190, 182, 204, 0.28)';
    ctx.beginPath();
    ctx.arc(lx, ly - 0.7, 1.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(lx - 0.55, ly - 0.3, 1.1, 2.2);
  }

  ctx.restore();
}

/**
 * Draws the baked static 2.5D miniature Camp Landmark (pitched canopy tent + lantern sign post)
 * outside `layout.campHole` on the safe upper-right flank (zero collision, zero playfield occlusion).
 * Styled per table (Bronze Forest / Titanium Ice / Brass Starlight / Carbon-Steel Forge).
 */
export function drawCampLandmarkStatic(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  theme: TableArtTheme,
): void {
  if (!layout.isTwinDeck || !layout.campHole) return;
  const cx = layout.campHole.x + 25; // 293 (safely inside x=318 wall & clear of r=16 hole edge at 284)
  const cy = layout.campHole.y - 18; // 938 (102u below right rail y=836, 60u above right targets y=998)

  const roofLight =
    layout.tableNumber === 2
      ? '#d8ecfa'
      : layout.tableNumber === 3
        ? '#f2d98d'
        : layout.tableNumber === 4
          ? '#737987'
          : '#d6a469';
  const roofDark =
    layout.tableNumber === 2
      ? '#496482'
      : layout.tableNumber === 3
        ? '#5b3f82'
        : layout.tableNumber === 4
          ? '#2a2e38'
          : '#6b4726';
  const trimColor =
    layout.tableNumber === 2
      ? '#6ec8ff'
      : layout.tableNumber === 3
        ? '#c490ff'
        : layout.tableNumber === 4
          ? '#ff8c2e'
          : '#5bd1a4';

  ctx.save();
  ctx.translate(cx, cy);

  // Southeast contact shadow under the miniature tent & lantern post (top-left 35deg light)
  drawContactShadowEllipse(ctx, 0, 1, 13.5, 9.5, 0.34);

  // Wooden/metallic base platform pad
  ctx.fillStyle = '#181120';
  ctx.beginPath();
  ctx.roundRect(-12, -8, 24, 17, 4);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(theme.metalLight, 0.45);
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Left roof slope (lit by top-left 35deg directional light)
  ctx.beginPath();
  ctx.moveTo(0, -10.5);
  ctx.lineTo(-11.5, 5.5);
  ctx.lineTo(0, 7.2);
  ctx.closePath();
  const leftSlopeGrad = ctx.createLinearGradient(-11, -10, 0, 7);
  leftSlopeGrad.addColorStop(0, roofLight);
  leftSlopeGrad.addColorStop(1, theme.metalMid);
  ctx.fillStyle = leftSlopeGrad;
  ctx.fill();

  // Right roof slope (shaded side)
  ctx.beginPath();
  ctx.moveTo(0, -10.5);
  ctx.lineTo(11.5, 5.5);
  ctx.lineTo(0, 7.2);
  ctx.closePath();
  const rightSlopeGrad = ctx.createLinearGradient(0, -10, 11.5, 6);
  rightSlopeGrad.addColorStop(0, roofDark);
  rightSlopeGrad.addColorStop(1, '#1a1322');
  ctx.fillStyle = rightSlopeGrad;
  ctx.fill();

  // Tent entrance doorway triangle facing toward campHole (lower-left)
  ctx.beginPath();
  ctx.moveTo(-2.5, 6.8);
  ctx.lineTo(-6.2, 6.1);
  ctx.lineTo(-4.2, 0.4);
  ctx.closePath();
  ctx.fillStyle = '#2d150c';
  ctx.fill();

  // Theme accent pennant trim along tent eaves & crisp ridge specular
  ctx.strokeStyle = hexToRgba(trimColor, 0.72);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-11, 5.1);
  ctx.lineTo(0, 6.9);
  ctx.lineTo(11, 5.1);
  ctx.stroke();

  ctx.strokeStyle = hexToRgba(theme.metalHighlight, 0.72);
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(0, -10.2);
  ctx.lineTo(0, 6.8);
  ctx.stroke();

  // Miniature warm camp lantern post anchored at lower-left corner near the hole rim
  ctx.fillStyle = theme.metalDark;
  ctx.fillRect(-13.2, -1.5, 2.2, 8.2);
  ctx.fillStyle = theme.metalLight;
  ctx.fillRect(-13.2, -1.5, 4.4, 1.4);
  ctx.beginPath();
  ctx.arc(-9.6, 1.2, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = '#ffbe55';
  ctx.fill();
  ctx.strokeStyle = '#2a1810';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // Tiny metallic ridge finial rivet
  drawMetalRivet(
    ctx,
    0,
    -10.2,
    1.5,
    theme.metalLight,
    theme.metalDark,
    theme.metalHighlight,
    false,
  );

  ctx.restore();
}

/**
 * Draws a crisp, minimal geometric leader-element crest (fire / water / leaf / star)
 * using shared vector paths (zero shadowBlur, zero text).
 */
export function drawElementCrest(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  element: ElementType,
  color: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  if (element === 'fire') {
    ctx.moveTo(0, radius * 0.95);
    ctx.bezierCurveTo(radius * 0.9, radius * 0.7, radius * 0.82, -radius * 0.25, 0, -radius * 1.05);
    ctx.bezierCurveTo(
      -radius * 0.82,
      -radius * 0.25,
      -radius * 0.9,
      radius * 0.7,
      0,
      radius * 0.95,
    );
  } else if (element === 'water') {
    ctx.moveTo(0, -radius * 1.0);
    ctx.bezierCurveTo(radius * 0.75, -radius * 0.1, radius * 0.82, radius * 0.85, 0, radius * 0.95);
    ctx.bezierCurveTo(
      -radius * 0.82,
      radius * 0.85,
      -radius * 0.75,
      -radius * 0.1,
      0,
      -radius * 1.0,
    );
  } else if (element === 'leaf') {
    ctx.moveTo(-radius * 0.85, radius * 0.65);
    ctx.quadraticCurveTo(-radius * 0.45, -radius * 0.9, radius * 0.92, -radius * 0.72);
    ctx.quadraticCurveTo(radius * 0.55, radius * 0.85, -radius * 0.85, radius * 0.65);
  } else {
    // 4-point star crest
    const inner = radius * 0.34;
    for (let i = 0; i < 8; i += 1) {
      const a = -Math.PI / 2 + (i * Math.PI) / 4;
      const rr = i % 2 === 0 ? radius : inner;
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
  }
  ctx.closePath();
  ctx.fill();

  // Inner bright specular core dot for crisp readability at 375x667
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.beginPath();
  ctx.arc(-radius * 0.12, -radius * 0.12, Math.max(0.9, radius * 0.26), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Renders the embedded rounded BALL SAVE playfield insert in the lower flipper center gap
 * directly above the center guard post. Lights up in the active Leader's (`squad[0]`)
 * element color with a crisp element crest when either the Lock Vault 5s ball saver or
 * the center guard post is active (pure visual, zero physics change, zero shadowBlur).
 */
export function renderPetBallSaveInsert(
  ctx: CanvasRenderingContext2D,
  sim: RoomSimulation,
  glowCache: OffscreenGlowCache,
  sampleIncandescent?: (id: string, target: number) => number,
  emitLight?: (x: number, y: number, color: string, radius: number, alpha: number) => void,
): void {
  if (!sim.layout.isTwinDeck) return;
  const x = sim.layout.playfieldCenterX;
  const y = 1200; // Cleanly centered in lower flipper gap (above guardPost y=1246, below rank emblem y=1160)
  const w = 28;
  const h = 14;
  const r = 6;
  const theme = getTableArtTheme(sim.tableNumber);

  const vaultSaverTimer = sim.vaultState?.ballSaverTimer ?? 0;
  const wizardSaverTimer = sim.masterMatrix.wizardActive ? sim.masterMatrix.wizardSaverTimer : 0;
  const saverTimer = Math.max(vaultSaverTimer, wizardSaverTimer);
  const guardActive = sim.guardPost?.isActive() ?? false;
  const active = saverTimer > 0 || guardActive;

  // Fast warning blink during final 1.5s of multiball / wizard ball saver, steady warm pulse otherwise
  const blinkFreq = saverTimer > 0 && saverTimer < 1.5 ? 16 : 6.8;
  const pulse = 0.5 + 0.5 * Math.sin(sim.elapsedSeconds * blinkFreq);
  const rawTarget = active ? 0.66 + pulse * 0.34 : 0.06;
  const intensity = sampleIncandescent
    ? sampleIncandescent('pet-ball-save-insert', rawTarget)
    : rawTarget;

  const leaderColor = sim.leaderColor || theme.accent;

  if (intensity > 0.18) {
    const sprite = glowCache.getGlowSprite(leaderColor, 26, 0.62);
    if (sprite) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.16 + intensity * 0.28;
      ctx.drawImage(sprite as CanvasImageSource, x - 26, y - 26, 52, 52);
      ctx.restore();
    }
    if (emitLight) {
      emitLight(x, y, leaderColor, 34, 0.1 + intensity * 0.12);
    }
  }

  ctx.save();
  ctx.translate(x, y);

  // Subtle recessed contact rim
  ctx.fillStyle = SHADOW_COLOR;
  ctx.beginPath();
  ctx.roundRect(
    -w * 0.5 - 1.2 + SHADOW_OFFSET_X * 0.35,
    -h * 0.5 - 1.2 + SHADOW_OFFSET_Y * 0.35,
    w + 2.4,
    h + 2.4,
    r + 1,
  );
  ctx.fill();

  // Outer metallic bezel frame
  const bezelGrad = ctx.createLinearGradient(-w * 0.5, -h * 0.5, w * 0.5, h * 0.5);
  bezelGrad.addColorStop(0, theme.metalLight);
  bezelGrad.addColorStop(0.5, theme.metalDark);
  bezelGrad.addColorStop(1, '#120d1b');
  ctx.fillStyle = bezelGrad;
  ctx.beginPath();
  ctx.roundRect(-w * 0.5 - 1.4, -h * 0.5 - 1.4, w + 2.8, h + 2.8, r + 1.2);
  ctx.fill();

  // Inner frosted acrylic capsule
  ctx.beginPath();
  ctx.roundRect(-w * 0.5, -h * 0.5, w, h, r);
  if (intensity > 0.15) {
    const lensGrad = ctx.createRadialGradient(0, -1, 1, 0, 0, w * 0.62);
    lensGrad.addColorStop(0, '#fffdf5');
    lensGrad.addColorStop(0.38, hexToRgba(leaderColor, 0.72 + intensity * 0.26));
    lensGrad.addColorStop(1, hexToRgba(leaderColor, 0.22 + intensity * 0.42));
    ctx.fillStyle = lensGrad;
  } else {
    ctx.fillStyle = 'rgba(20, 15, 30, 0.84)';
  }
  ctx.fill();

  // Diagonal frosted glass glint
  ctx.strokeStyle =
    intensity > 0.25 ? 'rgba(255, 255, 255, 0.52)' : hexToRgba(theme.metalLight, 0.18);
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(-w * 0.34, -h * 0.5 + 1.5);
  ctx.lineTo(w * 0.24, -h * 0.5 + 1.5);
  ctx.stroke();

  // Flanking miniature shield chevrons + central Leader element crest
  const wingAlpha = active ? 0.86 : 0.22;
  ctx.strokeStyle = active ? '#1e1226' : hexToRgba(leaderColor, wingAlpha);
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Left micro chevron pointing inward
  ctx.beginPath();
  ctx.moveTo(-9.5, -2.5);
  ctx.lineTo(-7.2, 0);
  ctx.lineTo(-9.5, 2.5);
  // Right micro chevron pointing inward
  ctx.moveTo(9.5, -2.5);
  ctx.lineTo(7.2, 0);
  ctx.lineTo(9.5, 2.5);
  ctx.stroke();

  // Leader element geometric crest centered in the capsule
  drawElementCrest(
    ctx,
    0,
    0,
    4.3,
    sim.leaderElement,
    active ? '#1d1226' : hexToRgba(leaderColor, 0.34),
  );

  ctx.restore();
}
