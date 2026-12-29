import type { MasterBadgeKey, RoomSimulation } from '../../simulation/types';
import { MASTER_BADGE_KEYS } from '../../simulation/types';
import type { TableLayout } from '../../tableBuilder';
import type { OffscreenGlowCache } from '../offscreenCache';
import { getTableArtTheme, hexToRgba, traceRegularPolygon } from '../playfieldInserts';

export interface MasterMatrixSlotLayout {
  readonly key: MasterBadgeKey;
  readonly x: number;
  readonly y: number;
  readonly outerR: number;
  readonly innerR: number;
}

const SLOT_OFFSETS: readonly {
  readonly key: MasterBadgeKey;
  readonly dx: number;
  readonly y: number;
  readonly color: string;
}[] = [
  { key: 'ramp', dx: -46, y: 1062, color: '#6ec8ff' },
  { key: 'vault', dx: -23, y: 1070, color: '#ffd166' },
  { key: 'enchant', dx: 0, y: 1073, color: '#5bd1a4' },
  { key: 'chest', dx: 23, y: 1070, color: '#ff9f43' },
  { key: 'counter', dx: 46, y: 1062, color: '#d6a4ff' },
];

const MASTER_HEX_OUTER_R = 9.4;
const MASTER_HEX_INNER_R = 7.2;

/**
 * Computes the 5 symmetrically arced Master Matrix hexagonal socket coordinates in the lower-deck
 * golden sightline corridor (y = 1062..1073, x = 120..212 for playfieldCenterX = 166).
 * Verified zero visual overlap across all 4 tables with myceliumRing/progressRing (y <= 983),
 * comboShotInsert (y = 988), Table 1 sporeGeyser ((106, 1024), r=22 -> clearance >= 9.1u),
 * Rank Floor Emblem ((166, 1130), r=30 -> clearance >= 17.6u), campHole, and lower slingshots.
 */
export function getMasterMatrixSlots(playfieldCenterX: number): readonly MasterMatrixSlotLayout[] {
  return SLOT_OFFSETS.map((slot) => ({
    key: slot.key,
    x: playfieldCenterX + slot.dx,
    y: slot.y,
    outerR: MASTER_HEX_OUTER_R,
    innerR: MASTER_HEX_INNER_R,
  }));
}

/**
 * Draws the 5 crisp vector silhouette glyphs inside each hexagonal insert (zero blurry micro-text):
 * bridge (ramp), padlock/gate (vault), flame (enchant), chest (chest), heraldic shield (counter).
 */
function drawBadgeGlyph(
  ctx: CanvasRenderingContext2D,
  key: MasterBadgeKey,
  cx: number,
  cy: number,
  strokeColor: string,
  fillColor: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = fillColor;

  if (key === 'ramp') {
    // Arched bridge rail + upward arrow tip
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.moveTo(-3.6, 2.2);
    ctx.quadraticCurveTo(0, -3.4, 3.6, 2.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -3.8);
    ctx.lineTo(2.1, -1.3);
    ctx.lineTo(-2.1, -1.3);
    ctx.closePath();
    ctx.fill();
  } else if (key === 'vault') {
    // Metallic padlock shackle + body
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, -1.2, 2.0, Math.PI, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(-2.7, -1.1, 5.4, 4.1, 1.0);
    ctx.fill();
  } else if (key === 'enchant') {
    // Crisp elemental flame droplet
    ctx.beginPath();
    ctx.moveTo(0, -4.1);
    ctx.quadraticCurveTo(3.4, -0.4, 2.4, 2.2);
    ctx.quadraticCurveTo(0, 4.1, -2.4, 2.2);
    ctx.quadraticCurveTo(-3.4, -0.4, 0, -4.1);
    ctx.closePath();
    ctx.fill();
  } else if (key === 'chest') {
    // Sealed treasure chest silhouette + clasp notch
    ctx.beginPath();
    ctx.roundRect(-3.4, -2.5, 6.8, 5.2, 1.2);
    ctx.fill();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(-3.3, -0.3);
    ctx.lineTo(3.3, -0.3);
    ctx.stroke();
  } else {
    // Heraldic counter shield silhouette
    ctx.beginPath();
    ctx.moveTo(0, -3.9);
    ctx.lineTo(3.2, -2.4);
    ctx.lineTo(2.7, 1.1);
    ctx.lineTo(0, 3.8);
    ctx.lineTo(-2.7, 1.1);
    ctx.lineTo(-3.2, -2.4);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Bakes the static recessed 5-slot hexagonal Master Matrix housing and connecting metal inlay
 * tracks into the offscreen static table backdrop (zero shadowBlur, zero ctx.filter, zero setLineDash).
 */
export function renderMasterMatrixStatic(ctx: CanvasRenderingContext2D, layout: TableLayout): void {
  if (!layout.isTwinDeck) return;
  const theme = getTableArtTheme(layout.tableNumber);
  const cx = layout.playfieldCenterX;

  ctx.save();

  // 1. Subtle recessed metal connecting groove arcing across all 5 sockets
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < SLOT_OFFSETS.length; i += 1) {
    const s = SLOT_OFFSETS[i]!;
    if (i === 0) ctx.moveTo(cx + s.dx, s.y);
    else ctx.lineTo(cx + s.dx, s.y);
  }
  ctx.strokeStyle = 'rgba(8, 6, 14, 0.62)';
  ctx.lineWidth = 4.2;
  ctx.stroke();

  ctx.strokeStyle = hexToRgba(theme.metalLight, 0.3);
  ctx.lineWidth = 1.05;
  ctx.stroke();

  // 2. Five recessed beveled hexagonal metallic sockets
  for (let i = 0; i < SLOT_OFFSETS.length; i += 1) {
    const s = SLOT_OFFSETS[i]!;
    const sx = cx + s.dx;
    const sy = s.y;

    // Outer recessed contact rim
    ctx.save();
    ctx.translate(sx + 0.7, sy + 1.1);
    traceRegularPolygon(ctx, 6, MASTER_HEX_OUTER_R + 0.6, -Math.PI / 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
    ctx.fill();
    ctx.restore();

    // Table-themed metallic beveled bezel (antique bronze / titanium / brass / forged steel)
    ctx.save();
    ctx.translate(sx, sy);
    const bezelGrad = ctx.createLinearGradient(
      -MASTER_HEX_OUTER_R,
      -MASTER_HEX_OUTER_R,
      MASTER_HEX_OUTER_R,
      MASTER_HEX_OUTER_R,
    );
    bezelGrad.addColorStop(0, theme.metalHighlight);
    bezelGrad.addColorStop(0.48, theme.metalLight);
    bezelGrad.addColorStop(1, theme.metalDark);
    traceRegularPolygon(ctx, 6, MASTER_HEX_OUTER_R, -Math.PI / 2);
    ctx.fillStyle = bezelGrad;
    ctx.fill();

    // Inner dark recessed bed waiting for dynamic backlit acrylic lens
    traceRegularPolygon(ctx, 6, MASTER_HEX_INNER_R + 0.55, -Math.PI / 2);
    ctx.fillStyle = '#110c1a';
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Renders the dynamic 5-slot central Master Matrix hexagonal lenses:
 * - Unlit: frosted dark acrylic + subtle geometric glyph silhouette
 * - 4/5 Almost-Ready: gentle breathing golden cue on the single remaining unlit socket
 * - Lit: saturated prism core + Glow Sprite Cache `lighter` halo + crisp glyph
 * - Wizard Mode (18s): synchronized chasing gold/theme wave (plus 0.40s prelude lightshow burst)
 * Strictly zero shadowBlur, zero ctx.filter, zero setLineDash, zero per-frame array allocations.
 */
export function renderMasterMatrixDynamic(
  ctx: CanvasRenderingContext2D,
  sim: RoomSimulation,
  glowCache: OffscreenGlowCache,
  sampleIncandescent?: (id: string, target: number) => number,
  emitLight?: (x: number, y: number, color: string, radius: number, alpha: number) => void,
): void {
  if (!sim.layout.isTwinDeck) return;
  const cx = sim.layout.playfieldCenterX;
  const theme = getTableArtTheme(sim.tableNumber);
  const matrix = sim.masterMatrix;
  const t = sim.elapsedSeconds;

  let litCount = 0;
  for (let i = 0; i < MASTER_BADGE_KEYS.length; i += 1) {
    if (matrix.badges[MASTER_BADGE_KEYS[i]!]) litCount += 1;
  }

  const wizardActive = matrix.wizardActive;
  const preludeFrac =
    matrix.wizardPreludeTimer > 0 ? Math.min(1, matrix.wizardPreludeTimer / 0.4) : 0;
  const almostReady = !wizardActive && litCount === 4;
  const breathe = 0.5 + 0.5 * Math.sin(t * 7.5);

  for (let i = 0; i < SLOT_OFFSETS.length; i += 1) {
    const slot = SLOT_OFFSETS[i]!;
    const sx = cx + slot.dx;
    const sy = slot.y;
    const isLit = wizardActive || matrix.badges[slot.key];
    const isFinalHint = almostReady && !matrix.badges[slot.key];
    const flash = matrix.badgeFlashTimers[i] ?? 0;
    const flashBoost = flash > 0 ? Math.min(1, flash / 0.65) : 0;

    let slotColor = slot.key === 'enchant' ? theme.accentBright : slot.color;
    let targetIntensity = 0.06;

    if (wizardActive) {
      const wave = 0.5 + 0.5 * Math.sin(t * 12.5 - i * 0.95);
      const useGold = Math.sin(t * 6.2 - i * 1.1) >= 0;
      slotColor = useGold ? '#ffd166' : theme.accentBright;
      targetIntensity = Math.min(1, 0.72 + wave * 0.28 + preludeFrac * 0.35);
    } else if (isLit) {
      targetIntensity = Math.min(1, 0.88 + flashBoost * 0.22);
    } else if (isFinalHint) {
      slotColor = '#ffd166';
      targetIntensity = 0.22 + breathe * 0.46;
    }

    const intensity = sampleIncandescent
      ? sampleIncandescent(`master-matrix-${slot.key}`, targetIntensity)
      : targetIntensity;

    // Additive Glow Sprite Cache bloom (zero shadowBlur)
    if (intensity > 0.22) {
      const glowR = wizardActive ? 20 : isLit ? 16 + flashBoost * 6 : 15;
      const sprite = glowCache.getGlowSprite(slotColor, glowR, 0.64);
      if (sprite) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = wizardActive
          ? 0.24 + intensity * 0.3
          : isLit
            ? 0.16 + intensity * 0.24
            : 0.12 + intensity * 0.2;
        ctx.drawImage(sprite as CanvasImageSource, sx - glowR, sy - glowR, glowR * 2, glowR * 2);
        ctx.restore();
      }
      if (emitLight && (wizardActive || isLit)) {
        emitLight(sx, sy, slotColor, 26, 0.07 + intensity * 0.09);
      }
    }

    // Hexagonal frosted acrylic lens
    ctx.save();
    ctx.translate(sx, sy);
    traceRegularPolygon(ctx, 6, MASTER_HEX_INNER_R, -Math.PI / 2);
    if (isLit) {
      const lensGrad = ctx.createRadialGradient(-1.5, -1.8, 0.6, 0, 0, MASTER_HEX_INNER_R * 1.12);
      lensGrad.addColorStop(0, '#fffdf5');
      lensGrad.addColorStop(0.38, hexToRgba(slotColor, 0.78 + intensity * 0.2));
      lensGrad.addColorStop(1, hexToRgba(slotColor, 0.3 + intensity * 0.35));
      ctx.fillStyle = lensGrad;
    } else if (isFinalHint) {
      ctx.fillStyle = hexToRgba('#ffd166', 0.12 + breathe * 0.24);
    } else {
      ctx.fillStyle = 'rgba(22, 17, 34, 0.86)';
    }
    ctx.fill();

    // Rim highlight (bright golden pulse on 4/5 final unlit slot)
    ctx.lineWidth = isFinalHint ? 1.35 : wizardActive ? 1.3 : 0.95;
    ctx.strokeStyle = isLit
      ? hexToRgba(slotColor, 0.82)
      : isFinalHint
        ? hexToRgba('#ffd166', 0.45 + breathe * 0.5)
        : hexToRgba(theme.metalLight, 0.26);
    ctx.stroke();
    ctx.restore();

    // Crisp vector icon inside the lens
    const glyphFill = isLit
      ? '#1b1024'
      : isFinalHint
        ? hexToRgba('#ffe699', 0.48 + breathe * 0.42)
        : 'rgba(205, 198, 224, 0.26)';
    const glyphStroke = isLit ? '#1b1024' : glyphFill;
    drawBadgeGlyph(ctx, slot.key, sx, sy, glyphStroke, glyphFill);
  }
}
