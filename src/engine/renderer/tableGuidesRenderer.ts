import type { TableNumber } from '../../data/biomes';
import type { ElementType } from '../../data/creatures';
import type { RoomSimulation } from '../simulation/types';
import type { TableLayout } from '../tableBuilder';
import { drawAdditiveGlow, type OffscreenGlowCache } from './offscreenCache';
import {
  drawContactShadowEllipse,
  drawMetalRivet,
  drawPrismLensTexture,
  getTableArtTheme,
  getTableRivetColors,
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
      staticAlpha: isForge ? 0.105 : 0.135,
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
 * Renders restrained additive ('lighter') traveling chase chevrons and entrance mouth halos
 * along active high-value lower-deck shot lanes (ramp combo, Cross-Shot orbit, diverter, or Vault).
 */
export function renderDynamicShotLaneHighlights(
  ctx: CanvasRenderingContext2D,
  sim: RoomSimulation,
  glowCache: OffscreenGlowCache,
  sampleIncandescent?: (id: string, target: number) => number,
): void {
  if (!sim.layout.isTwinDeck) return;
  const specs = getLowerShotLaneSpecs(sim.layout, sim.tableNumber);
  const tSec = sim.elapsedSeconds;
  const pulse = 0.5 + 0.5 * Math.sin(tSec * 5.8);
  const diverterOpen = sim.diverter?.activeState === 'divert';
  const comboTarget = sim.comboShotTarget.timer > 0 ? sim.comboShotTarget.target : null;
  const rampHot = (sim.rampComboTimer > 0 && sim.rampComboCount > 0) || sim.rampEntryFlashTimer > 0;
  const vaultHot = Boolean(
    sim.vaultState && (sim.vaultState.gateOpen || sim.vaultState.multiballActive),
  );
  let hasUpperAlive = false;
  let hasLowerAlive = false;
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const e = sim.enemies[i]!;
    if (!e.alive) continue;
    if (e.deck === 'upper') hasUpperAlive = true;
    else hasLowerAlive = true;
  }
  const lowerEmptyUpperAlive = sim.waveTransitionTimer <= 0 && !hasLowerAlive && hasUpperAlive;
  const chaseTs = [0.46, 0.68, 0.88] as const;

  for (let i = 0; i < specs.length; i += 1) {
    const lane = specs[i]!;
    let isHot = false;
    if (lane.id === 'ramp') {
      isHot = rampHot;
    } else if (lane.id === 'left-rail') {
      isHot = comboTarget === 'left-orbit' || diverterOpen || lowerEmptyUpperAlive;
    } else if (lane.id === 'right-rail') {
      isHot = comboTarget === 'right-orbit' || diverterOpen || lowerEmptyUpperAlive;
    } else if (lane.id === 'vault') {
      isHot = vaultHot;
    }
    const laneLevel = sampleIncandescent
      ? sampleIncandescent(`shot-lane-${lane.id}`, isHot ? 1 : 0)
      : isHot
        ? 1
        : 0;
    if (laneLevel <= 0.03) continue;

    // Restrained additive bloom at the lane entrance mouth
    drawAdditiveGlow(
      ctx,
      glowCache,
      lane.endX,
      lane.endY,
      lane.color,
      lane.endHalfW * 2.4,
      (0.14 + pulse * 0.14) * laneLevel,
    );

    // 3-step sequential traveling chase chevrons along the ribbon (matches baked grooves)
    for (let c = 0; c < chaseTs.length; c += 1) {
      const u = chaseTs[c]!;
      const wave = (0.28 + 0.72 * Math.max(0, Math.sin(tSec * 7.8 - c * 1.15))) * laneLevel;
      const pt = evalQuadPoint(
        lane.startX,
        lane.startY,
        lane.ctrlX,
        lane.ctrlY,
        lane.endX,
        lane.endY,
        u,
      );
      const angle = Math.atan2(pt.ty, pt.tx);
      const w = (lane.startHalfW + (lane.endHalfW - lane.startHalfW) * u) * 0.58;

      if (wave > 0.42) {
        drawAdditiveGlow(ctx, glowCache, pt.x, pt.y, lane.color, w * 1.7, (wave - 0.3) * 0.26);
      }

      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(angle);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-w * 0.62, -w);
      ctx.lineTo(w * 0.54, 0);
      ctx.lineTo(-w * 0.62, w);
      ctx.strokeStyle = hexToRgba(lane.color, (0.24 + wave * 0.58) * laneLevel);
      ctx.lineWidth = c === 2 ? 2.1 : 1.7;
      ctx.stroke();
      ctx.restore();
    }
  }
}

/**
 * Draws the embedded lower-deck Center Dungeon Progress Ring flush around the center
 * charge ring (myceliumRing) outer bezel:
 * - Top 3 curved backlit segments: Wave progress (W1 / W2 / W3; warm red-gold pulse on Boss)
 * - Lower-left 3 micro-flame jewel LEDs: Brazier enchantment (0/3; unified pulse when enchanted)
 * - Lower-right 2 metallic keyhole LEDs: Physical Ball Lock count (0/2; blink when gate open)
 * Smoothly blends ~100ms incandescent afterglow intensity with molded prism ribs.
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

    // Always paint frosted dark lens base first so thermal afterglow smoothly fades out
    ctx.fillStyle = 'rgba(22, 17, 32, 0.78)';
    ctx.fill();

    if (intensity > 0.08) {
      const mx = Math.cos(aMid) * ((segInnerR + segOuterR) * 0.5);
      const my = Math.sin(aMid) * ((segInnerR + segOuterR) * 0.5);
      ctx.save();
      ctx.globalAlpha = Math.min(1, intensity);
      const g = ctx.createRadialGradient(mx, my, 0.5, mx, my, 7.5);
      g.addColorStop(0, '#fff9e6');
      g.addColorStop(0.42, hexToRgba(segColor, 0.94));
      g.addColorStop(1, hexToRgba(segColor, 0.5));
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();
      if (emitLight && intensity > 0.35) {
        emitLight(cx + mx, cy + my, segColor, 14, 0.05 + intensity * 0.07);
      }
    }

    // Crisp recessed bezel outline driven smoothly by intensity
    ctx.strokeStyle =
      intensity > 0.14
        ? hexToRgba(segColor, 0.25 + intensity * 0.58)
        : hexToRgba(theme.metalLight, 0.24);
    ctx.lineWidth = 0.85;
    ctx.stroke();

    // 3 fine molded acrylic prism scatter ribs across each curved lens segment
    const ribAlpha = 0.08 + intensity * 0.34;
    ctx.strokeStyle = `rgba(255, 252, 240, ${ribAlpha.toFixed(3)})`;
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    for (let r = 0; r < 3; r += 1) {
      const ra = a0 + segSpan * (0.24 + r * 0.26);
      ctx.moveTo(Math.cos(ra) * (segInnerR + 0.7), Math.sin(ra) * (segInnerR + 0.7));
      ctx.lineTo(Math.cos(ra) * (segOuterR - 0.7), Math.sin(ra) * (segOuterR - 0.7));
    }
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

    if (intensity > 0.16) {
      drawAdditiveGlow(ctx, glowCache, bx, by, enchantColor, 10, 0.12 + intensity * 0.24);
    }

    // Recessed circular bezel housing
    ctx.beginPath();
    ctx.arc(bx, by, 4.1, 0, Math.PI * 2);
    ctx.fillStyle = '#120c1a';
    ctx.fill();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle =
      intensity > 0.16
        ? hexToRgba(enchantColor, 0.26 + intensity * 0.6)
        : hexToRgba(theme.metalLight, 0.28);
    ctx.stroke();

    // Inner lens fill (radial incandescent gradient + prism sheen over dark frosted base)
    ctx.beginPath();
    ctx.arc(bx, by, 3.1, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(22, 16, 34, 0.84)';
    ctx.fill();
    if (intensity > 0.08) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, intensity);
      const lensGrad = ctx.createRadialGradient(bx - 0.8, by - 0.9, 0.25, bx, by, 3.2);
      lensGrad.addColorStop(0, '#fffdf5');
      lensGrad.addColorStop(0.42, hexToRgba(enchantColor, 0.95));
      lensGrad.addColorStop(1, hexToRgba(enchantColor, 0.52));
      ctx.fillStyle = lensGrad;
      ctx.fill();
      ctx.restore();
    }
    // Crisp prism scatter cross & diagonal glass glint
    ctx.strokeStyle = `rgba(255, 252, 240, ${(0.12 + intensity * 0.26).toFixed(3)})`;
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(bx - 2.3, by - 0.4);
    ctx.lineTo(bx - 0.4, by - 2.3);
    ctx.stroke();

    // Micro flame droplet symbol inside each bead
    ctx.beginPath();
    ctx.moveTo(bx, by + 1.8);
    ctx.quadraticCurveTo(bx + 1.7, by + 0.8, bx, by - 2.1);
    ctx.quadraticCurveTo(bx - 1.7, by + 0.8, bx, by + 1.8);
    ctx.closePath();
    ctx.fillStyle =
      intensity > 0.35
        ? `rgba(255, 249, 230, ${(0.35 + intensity * 0.65).toFixed(3)})`
        : 'rgba(200, 190, 215, 0.22)';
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

    if (intensity > 0.16) {
      drawAdditiveGlow(ctx, glowCache, lx, ly, lockColor, 11, 0.12 + intensity * 0.25);
    }

    // Metallic octagonal/circular lock housing
    ctx.beginPath();
    ctx.arc(lx, ly, 4.4, 0, Math.PI * 2);
    ctx.fillStyle = '#140f1c';
    ctx.fill();
    ctx.lineWidth = 1.05;
    ctx.strokeStyle =
      intensity > 0.16
        ? hexToRgba(lockColor, 0.28 + intensity * 0.62)
        : hexToRgba(theme.metalLight, 0.32);
    ctx.stroke();

    // Inner backlit plate (radial incandescent lens + diagonal glass prism sheen)
    ctx.beginPath();
    ctx.arc(lx, ly, 3.25, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(24, 18, 36, 0.84)';
    ctx.fill();
    if (intensity > 0.08) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, intensity);
      const lockGrad = ctx.createRadialGradient(lx - 0.8, ly - 0.9, 0.25, lx, ly, 3.4);
      lockGrad.addColorStop(0, '#fffdf5');
      lockGrad.addColorStop(0.42, hexToRgba(lockColor, 0.95));
      lockGrad.addColorStop(1, hexToRgba(lockColor, 0.52));
      ctx.fillStyle = lockGrad;
      ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = `rgba(255, 252, 240, ${(0.12 + intensity * 0.28).toFixed(3)})`;
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(lx - 2.4, ly - 0.5);
    ctx.lineTo(lx - 0.5, ly - 2.4);
    ctx.stroke();

    // Crisp keyhole glyph (circle + vertical slot)
    ctx.fillStyle = intensity > 0.38 ? '#1e1226' : 'rgba(190, 182, 204, 0.3)';
    ctx.beginPath();
    ctx.arc(lx, ly - 0.7, 1.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(lx - 0.55, ly - 0.3, 1.1, 2.2);
  }

  ctx.restore();
}

/**
 * Draws a 4-table themed baked static 2.5D miniature Camp Landmark outside `layout.campHole`
 * on the safe upper-right flank (zero collision, zero playfield occlusion):
 * - Table 1: Forest campfire canopy tent + warm camp lantern
 * - Table 2: Faceted titanium crystal beacon shrine + ice-prism lamp
 * - Table 3: Gilded brass astrolabe waypost + starlight orb
 * - Table 4: Forged carbon-steel & bronze-riveted hearth plaque + warm forge lantern
 * Keeps the lantern beacon anchored at local (-9.6, 1.2) -> world (campHole.x + 15.4, campHole.y - 16.8).
 */
export function drawCampLandmarkStatic(
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  theme: TableArtTheme,
): void {
  if (!layout.isTwinDeck || !layout.campHole) return;
  const cx = layout.campHole.x + 25;
  const cy = layout.campHole.y - 18;
  const rivet = getTableRivetColors(theme);

  ctx.save();
  ctx.translate(cx, cy);

  // Southeast contact shadow under the miniature landmark (top-left 35deg light)
  drawContactShadowEllipse(ctx, 0, 1, 13.5, 9.5, 0.34);

  // Base platform pad
  ctx.fillStyle = '#181120';
  ctx.beginPath();
  ctx.roundRect(-12, -8, 24, 17, 4);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(theme.metalLight, 0.45);
  ctx.lineWidth = 0.9;
  ctx.stroke();

  if (layout.tableNumber === 2) {
    // Table 2: Faceted titanium crystal camp beacon shrine
    const spireGrad = ctx.createLinearGradient(-8, -11, 8, 6);
    spireGrad.addColorStop(0, '#eef9ff');
    spireGrad.addColorStop(0.45, '#6ec8ff');
    spireGrad.addColorStop(1, '#204e7c');
    ctx.beginPath();
    ctx.moveTo(0, -11.5);
    ctx.lineTo(7.5, -1.5);
    ctx.lineTo(5.2, 6.4);
    ctx.lineTo(-5.2, 6.4);
    ctx.lineTo(-7.5, -1.5);
    ctx.closePath();
    ctx.fillStyle = spireGrad;
    ctx.fill();
    ctx.strokeStyle = '#16273d';
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // Central crystal facet ridge + icy top-left specular face
    ctx.beginPath();
    ctx.moveTo(0, -11.2);
    ctx.lineTo(-7.2, -1.5);
    ctx.lineTo(0, 6.2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(235, 250, 255, 0.35)';
    ctx.fill();

    // Side crystal shards
    ctx.fillStyle = '#8fd8ff';
    ctx.beginPath();
    ctx.moveTo(9.8, 5.8);
    ctx.lineTo(6.2, 5.8);
    ctx.lineTo(8.4, -4.5);
    ctx.closePath();
    ctx.fill();
    drawMetalRivet(ctx, 0, 5.4, 1.45, rivet.light, rivet.dark, rivet.highlight);
  } else if (layout.tableNumber === 3) {
    // Table 3: Gilded brass astrolabe waypost
    ctx.strokeStyle = theme.metalMid;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(0, -1.2, 8.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = theme.metalHighlight;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(0, -1.2, 8.2, Math.PI * 0.9, Math.PI * 1.65);
    ctx.stroke();

    // Tilted equatorial brass band
    ctx.save();
    ctx.translate(0, -1.2);
    ctx.rotate(-0.42);
    ctx.strokeStyle = '#e2c06b';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(0, 0, 9.2, 3.2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Glowing violet-gold center star core
    ctx.beginPath();
    ctx.arc(0, -1.2, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#fff1c9';
    ctx.fill();
    ctx.strokeStyle = '#c490ff';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    drawMetalRivet(ctx, 0, -9.6, 1.45, rivet.light, rivet.dark, rivet.highlight);
  } else if (layout.tableNumber === 4) {
    // Table 4: Forged carbon-steel & antique-bronze riveted hearth plaque
    const plateGrad = ctx.createLinearGradient(-10, -8, 10, 7);
    plateGrad.addColorStop(0, '#6a707d');
    plateGrad.addColorStop(0.5, '#3b3f48');
    plateGrad.addColorStop(1, '#1a1c22');
    ctx.beginPath();
    ctx.roundRect(-9.8, -7.2, 19.6, 14.4, 2.8);
    ctx.fillStyle = plateGrad;
    ctx.fill();
    ctx.strokeStyle = '#121318';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Recessed warm forge hearth louver slots glowing molten amber
    ctx.fillStyle = '#140b09';
    ctx.beginPath();
    ctx.roundRect(-6.2, -3.4, 12.4, 7.6, 1.8);
    ctx.fill();
    ctx.strokeStyle = '#ff8c2e';
    ctx.lineWidth = 1.1;
    for (const ly of [-1.4, 0.5, 2.4] as const) {
      ctx.beginPath();
      ctx.moveTo(-4.8, ly);
      ctx.lineTo(4.8, ly);
      ctx.stroke();
    }

    // 4 antique bronze corner rivets
    for (const [rx, ry] of [
      [-7.6, -5.0],
      [7.6, -5.0],
      [-7.6, 5.0],
      [7.6, 5.0],
    ] as const) {
      drawMetalRivet(ctx, rx, ry, 1.35, rivet.light, rivet.dark, rivet.highlight);
    }
  } else {
    // Table 1: Forest campfire canopy tent
    ctx.beginPath();
    ctx.moveTo(0, -10.5);
    ctx.lineTo(-11.5, 5.5);
    ctx.lineTo(0, 7.2);
    ctx.closePath();
    const leftSlopeGrad = ctx.createLinearGradient(-11, -10, 0, 7);
    leftSlopeGrad.addColorStop(0, '#d6a469');
    leftSlopeGrad.addColorStop(1, theme.metalMid);
    ctx.fillStyle = leftSlopeGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, -10.5);
    ctx.lineTo(11.5, 5.5);
    ctx.lineTo(0, 7.2);
    ctx.closePath();
    const rightSlopeGrad = ctx.createLinearGradient(0, -10, 11.5, 6);
    rightSlopeGrad.addColorStop(0, '#6b4726');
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

    // Emerald pennant trim along tent eaves & ridge specular
    ctx.strokeStyle = hexToRgba('#5bd1a4', 0.72);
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

    drawMetalRivet(ctx, 0, -10.2, 1.5, rivet.light, rivet.dark, rivet.highlight, false);
  }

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

  if (intensity > 0.14) {
    drawAdditiveGlow(ctx, glowCache, x, y, leaderColor, 26, 0.14 + intensity * 0.28);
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

  // Inner frosted acrylic capsule (always paint dark base first for smooth ~100ms incandescent decay)
  ctx.beginPath();
  ctx.roundRect(-w * 0.5, -h * 0.5, w, h, r);
  ctx.fillStyle = 'rgba(20, 15, 30, 0.86)';
  ctx.fill();

  if (intensity > 0.06) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, intensity);
    const lensGrad = ctx.createRadialGradient(0, -1, 1, 0, 0, w * 0.62);
    lensGrad.addColorStop(0, '#fffdf5');
    lensGrad.addColorStop(0.38, hexToRgba(leaderColor, 0.94));
    lensGrad.addColorStop(1, hexToRgba(leaderColor, 0.48));
    ctx.fillStyle = lensGrad;
    ctx.fill();
    ctx.restore();
  }

  // Molded acrylic prism diffraction ribs + diagonal glass sheen clipped inside capsule
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(-w * 0.5 + 0.6, -h * 0.5 + 0.6, w - 1.2, h - 1.2, Math.max(2, r - 0.6));
  ctx.clip();
  drawPrismLensTexture(ctx, w * 0.48, leaderColor, intensity, 8);
  ctx.restore();

  // Flanking miniature shield chevrons + central Leader element crest (smooth contrast transition)
  const litContrast = intensity > 0.4;
  ctx.strokeStyle = litContrast ? '#1e1226' : hexToRgba(leaderColor, 0.24 + intensity * 0.52);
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
    litContrast ? '#1d1226' : hexToRgba(leaderColor, 0.32 + intensity * 0.5),
  );

  ctx.restore();
}
