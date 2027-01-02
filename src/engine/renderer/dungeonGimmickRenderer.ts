import type { TableNumber } from '../../data/biomes';
import type { MechanicVisualState } from '../mechanics/types';
import type { SimCaptureWindow, SimCurseTile, SimDungeonChest } from '../tableSimulation';
import { computeBumperJellyScale } from './jellyMotion';
import {
  drawAdditiveGlow,
  drawCachedGlow,
  drawCachedSparkle,
  type OffscreenGlowCache,
} from './offscreenCache';
import {
  drawBeveledMetalBase,
  drawContactShadowEllipse,
  drawMetalRivet,
  drawPlayfieldInsert,
  drawRecessedWell,
  drawRotatingRuneSegments,
  drawSolidProgressArc,
  getTableArtTheme,
  getTableRivetColors,
  hexToRgba,
  LIGHT_DIR_X,
  LIGHT_DIR_Y,
  SHADOW_COLOR,
  SHADOW_OFFSET_X,
  SHADOW_OFFSET_Y,
  traceRegularPolygon,
} from './playfieldInserts';

const BRAZIER_COALS = [
  { cx: -3.2, cy: 2.2, rx: 2.4, ry: 1.55 },
  { cx: 2.9, cy: 2.4, rx: 2.2, ry: 1.45 },
  { cx: 0.1, cy: 3.5, rx: 2.5, ry: 1.35 },
] as const;

const SPORE_MOSS_SPOTS = [
  { a: -2.45, rx: 4.0, ry: 2.1 },
  { a: 0.65, rx: 3.6, ry: 2.0 },
] as const;

const HEX_UNIT_COS = [1, 0.5, -0.5, -1, -0.5, 0.5] as const;
const HEX_UNIT_SIN = [0, 0.8660254, 0.8660254, 0, -0.8660254, -0.8660254] as const;

function drawPulseShockRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha: number,
  lineWidth = 2.0,
): void {
  if (alpha <= 0.02 || radius <= 1) return;
  const a = Math.max(0, Math.min(1, alpha));
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.strokeStyle = hexToRgba(color, a * 0.4);
  ctx.lineWidth = lineWidth * 2.1;
  ctx.stroke();
  ctx.strokeStyle = hexToRgba(color, a * 0.92);
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  ctx.restore();
}

export type GimmickTagTone = 'buff' | 'loot' | 'trap' | 'trap-urgent' | 'muted';

/**
 * Draws a compact, high-contrast playfield micro-pill label beneath a table gimmick so players on
 * small screens (e.g. iPhone SE 375x667) can immediately distinguish buffs from traps.
 * Uses deterministic width estimation (no per-frame measureText), zero shadowBlur, zero setLineDash.
 */
export function drawGimmickTag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  tone: GimmickTagTone,
  accentColor?: string,
): void {
  const isTrap = tone === 'trap' || tone === 'trap-urgent';
  let estWidth = isTrap ? 26 : 10;
  for (let i = 0; i < label.length; i += 1) {
    estWidth += label.charCodeAt(i) > 255 ? 10.2 : 6.4;
  }
  const pillW = Math.max(isTrap ? 44 : 30, Math.ceil(estWidth));
  const pillH = isTrap ? 15.5 : 14.5;

  let bg = 'rgba(14, 9, 24, 0.92)';
  let border = accentColor ?? '#5bd1a4';
  let textColor = '#f8fffb';

  if (tone === 'trap-urgent') {
    bg = 'rgba(98, 12, 34, 0.96)';
    border = '#ff5478';
    textColor = '#fff0f4';
  } else if (tone === 'trap') {
    bg = 'rgba(54, 12, 68, 0.95)';
    border = '#f062b0';
    textColor = '#ffebf6';
  } else if (tone === 'loot') {
    bg = 'rgba(38, 20, 12, 0.94)';
    border = accentColor ?? '#ffbe55';
    textColor = '#fff6d8';
  } else if (tone === 'muted') {
    bg = 'rgba(16, 11, 26, 0.88)';
    border = 'rgba(235, 224, 245, 0.58)';
    textColor = '#f4ead8';
  }

  ctx.save();
  ctx.translate(x, y);

  if (isTrap) {
    // Contact shadow for lifted micro-badge feel
    ctx.beginPath();
    ctx.roundRect(-pillW * 0.5, -pillH * 0.5 + 1.4, pillW, pillH, 5.5);
    ctx.fillStyle = 'rgba(4, 2, 8, 0.72)';
    ctx.fill();
  }

  ctx.beginPath();
  ctx.roundRect(-pillW * 0.5, -pillH * 0.5, pillW, pillH, 5.5);
  ctx.fillStyle = bg;
  ctx.fill();

  if (isTrap) {
    // Subtle top specular bevel inside badge
    ctx.beginPath();
    ctx.roundRect(-pillW * 0.5 + 2, -pillH * 0.5 + 1.2, pillW - 4, pillH * 0.36, 3.5);
    ctx.fillStyle =
      tone === 'trap-urgent' ? 'rgba(255, 168, 188, 0.16)' : 'rgba(248, 184, 255, 0.12)';
    ctx.fill();
  }

  ctx.lineWidth = isTrap ? 1.35 : 1.05;
  ctx.strokeStyle = border;
  ctx.stroke();

  if (isTrap) {
    // Crisp diamond warning emblem on the left side of the badge
    const iconX = -pillW * 0.5 + 8.5;
    ctx.beginPath();
    ctx.moveTo(iconX, -4.0);
    ctx.lineTo(iconX + 3.8, 0);
    ctx.lineTo(iconX, 4.0);
    ctx.lineTo(iconX - 3.8, 0);
    ctx.closePath();
    ctx.fillStyle = tone === 'trap-urgent' ? '#ffd166' : '#ff7ab8';
    ctx.fill();
    ctx.lineWidth = 0.85;
    ctx.strokeStyle = 'rgba(20, 4, 14, 0.85)';
    ctx.stroke();

    // Inner exclamation vertical bar
    ctx.fillStyle = '#240412';
    ctx.fillRect(iconX - 0.65, -2.0, 1.3, 2.35);
    ctx.fillRect(iconX - 0.65, 1.05, 1.3, 1.05);
  }

  const textOffsetX = isTrap ? 5.8 : 0;
  ctx.font = '800 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = 'rgba(10, 6, 18, 0.85)';
  ctx.strokeText(label, textOffsetX, 0.5);
  ctx.fillStyle = textColor;
  ctx.fillText(label, textOffsetX, 0.5);
  ctx.restore();
}

/**
 * Renders an embedded 3D miniature dungeon stone pressure plate (r=14, zero-blocking floor insert).
 * Beveled metallic socket + 4 rivets + recessed seam backlight + sculpted dungeon stone slab
 * that physically depresses 1.5-2u when triggered + carved crossbow relief + solid cooldown arc.
 * Zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderPressurePlate(
  ctx: CanvasRenderingContext2D,
  vis: MechanicVisualState,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber,
  smoothedGlow?: number,
): void {
  const theme = getTableArtTheme(tableNumber);
  const { x, y, radius: r, lit, pulse } = vis;
  const cdFrac = vis.remainingFraction ?? 0;
  const breathe = 0.5 + 0.5 * Math.sin(elapsedSeconds * 3.4 + (vis.deck === 'upper' ? 0 : 1.7));
  const readyColor = theme.accent;
  const glowLevel =
    smoothedGlow !== undefined
      ? Math.max(smoothedGlow, pulse)
      : lit
        ? 0.55 + breathe * 0.35 + pulse * 0.4
        : pulse;

  // Ready seam light bleed or trigger flash via additive glow cache
  if (glowLevel > 0.05) {
    drawAdditiveGlow(
      ctx,
      glowCache,
      x,
      y,
      pulse > 0.15 ? theme.accentBright : readyColor,
      r * (2.05 + pulse * 0.55),
      Math.min(0.65, (lit ? 0.2 + breathe * 0.14 : 0) + pulse * 0.48),
    );
  }

  ctx.save();
  ctx.translate(x, y);

  // 1. Recessed beveled metallic octagonal housing + 4 countersunk rivets
  drawBeveledMetalBase(ctx, 0, 0, r, theme, {
    sides: 8,
    rotation: Math.PI / 8,
    rivetCount: 4,
    rivetRadius: 1.55,
    rivetOffset: r - 1.1,
    lit: lit || pulse > 0.15,
    outerLip: 2.5,
  });

  // 2. Dark recessed seam cavity under the stone slab
  const cavityR = r - 2.3;
  traceRegularPolygon(ctx, 8, cavityR, Math.PI / 8);
  ctx.fillStyle = '#0c0913';
  ctx.fill();

  // Seam breathing backlight when ready / crisp flash when triggered (~100ms incandescent decay)
  if (glowLevel > 0.08) {
    traceRegularPolygon(ctx, 8, cavityR - 0.3, Math.PI / 8);
    ctx.strokeStyle = hexToRgba(
      pulse > 0.18 ? theme.accentBright : readyColor,
      Math.min(0.95, glowLevel * 0.82 + pulse * 0.35),
    );
    ctx.lineWidth = 1.6 + glowLevel * 0.8 + pulse * 0.9;
    ctx.stroke();
  }

  // 3. Physical sculpted dungeon stone slab (depresses cleanly inside recessed cavity without clipping rim)
  const depressY = !lit
    ? Math.max(0.25, Math.min(1.25, cdFrac * 1.25))
    : pulse > 0.05
      ? Math.min(1.25, pulse * 1.4)
      : 0;
  const slabR = r - 3.7;
  const stoneTop =
    tableNumber === 2
      ? '#6e849c'
      : tableNumber === 3
        ? '#645480'
        : tableNumber === 4
          ? '#525660'
          : tableNumber === 5
            ? '#4c526b'
            : '#5a6b5e';
  const stoneMid =
    tableNumber === 2
      ? '#3e536b'
      : tableNumber === 3
        ? '#3c2e54'
        : tableNumber === 4
          ? '#32363f'
          : tableNumber === 5
            ? '#2c3044'
            : '#38463c';
  const stoneBot =
    tableNumber === 2
      ? '#213042'
      : tableNumber === 3
        ? '#201630'
        : tableNumber === 4
          ? '#1a1c22'
          : tableNumber === 5
            ? '#161826'
            : '#1e2721';

  ctx.save();
  ctx.translate(0, depressY);

  // Lower-right inner slab depth lip (visible while raised; collapses as slab depresses)
  if (depressY < 1.3) {
    ctx.save();
    ctx.translate(0.9, 1.3 - depressY * 0.65);
    traceRegularPolygon(ctx, 8, slabR, Math.PI / 8);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
    ctx.fill();
    ctx.restore();
  }

  // Stone slab bevel body
  const slabGrad = ctx.createLinearGradient(-slabR, -slabR, slabR, slabR);
  slabGrad.addColorStop(0, glowLevel > 0.28 ? stoneTop : stoneMid);
  slabGrad.addColorStop(0.55, stoneMid);
  slabGrad.addColorStop(1, stoneBot);
  traceRegularPolygon(ctx, 8, slabR, Math.PI / 8);
  ctx.fillStyle = slabGrad;
  ctx.fill();
  ctx.lineWidth = 0.95;
  ctx.strokeStyle = 'rgba(8, 6, 14, 0.8)';
  ctx.stroke();

  // Top-left 1px bright stone chamfer ridge & bottom-right recessed inner shadow
  ctx.beginPath();
  ctx.arc(0, 0, slabR - 1.0, Math.PI * 0.96, Math.PI * 1.56);
  ctx.strokeStyle = `rgba(255, 250, 238, ${(0.18 + Math.min(1, glowLevel) * 0.28).toFixed(3)})`;
  ctx.lineWidth = 1.1;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Engraved recessed crossbow-bolt relief on the stone face (smooth ~100ms thermal fade)
  ctx.save();
  const reliefGlow = Math.min(1, 0.24 + glowLevel * 0.72);
  const grooveCol = 'rgba(10, 7, 16, 0.78)';
  const runeCol =
    glowLevel > 0.14
      ? hexToRgba(pulse > 0.2 ? theme.accentBright : readyColor, reliefGlow)
      : 'rgba(198, 194, 210, 0.34)';

  // Carved shadow groove slightly offset up-left for recessed chisel depth
  ctx.lineCap = 'round';
  ctx.strokeStyle = grooveCol;
  ctx.lineWidth = 2.3;
  ctx.beginPath();
  ctx.moveTo(-4.8, 0.5);
  ctx.quadraticCurveTo(0, -3.2, 4.8, 0.5);
  ctx.moveTo(0, -4.4);
  ctx.lineTo(0, 4.5);
  ctx.stroke();

  // Luminous inlaid rune / bolt crest inside groove
  ctx.strokeStyle = runeCol;
  ctx.lineWidth = 1.35;
  ctx.beginPath();
  ctx.moveTo(-4.6, 0.7);
  ctx.quadraticCurveTo(0, -2.9, 4.6, 0.7);
  ctx.moveTo(0, -4.1);
  ctx.lineTo(0, 4.4);
  ctx.stroke();

  // Chiseled arrowhead point
  ctx.fillStyle = runeCol;
  ctx.beginPath();
  ctx.moveTo(0, -5.8);
  ctx.lineTo(2.6, -2.1);
  ctx.lineTo(0, -2.9);
  ctx.lineTo(-2.6, -2.1);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();

  // 4. Triggered radial crossbow-bolt spark volley feedback (zero shadowBlur, zero setLineDash)
  if (pulse > 0.08) {
    const p = Math.min(1, pulse);
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i += 1) {
      const a = -Math.PI * 0.75 + (i * Math.PI) / 2;
      const d0 = r - 1.5 + (1 - p) * 9;
      const d1 = d0 + 4.8 + p * 5.2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(c * d0, s * d0);
      ctx.lineTo(c * d1, s * d1);
      ctx.strokeStyle = hexToRgba(i % 2 === 0 ? theme.accentBright : readyColor, p * 0.92);
      ctx.lineWidth = 1.65;
      ctx.stroke();

      // Tiny arrow-bolt dart head at leading tip
      const px = -s * 2.1;
      const py = c * 2.1;
      ctx.beginPath();
      ctx.moveTo(c * (d1 + 2.4), s * (d1 + 2.4));
      ctx.lineTo(c * (d1 - 1.2) + px, s * (d1 - 1.2) + py);
      ctx.lineTo(c * (d1 - 1.2) - px, s * (d1 - 1.2) - py);
      ctx.closePath();
      ctx.fillStyle = hexToRgba('#fff7dc', p * 0.92);
      ctx.fill();
    }
    ctx.restore();
  }

  // 5. Cooldown solid sector/arc recharge ring around recessed seam (high-contrast charcoal track)
  if (!lit) {
    const progress = Math.max(0.02, 1 - cdFrac);
    drawSolidProgressArc(
      ctx,
      0,
      0,
      r - 2.2,
      progress,
      hexToRgba(tableNumber === 4 ? '#ffd166' : theme.secondary, 0.92),
      1.95,
      'rgba(10, 8, 14, 0.86)',
      3.3,
    );
  }

  ctx.restore();

  drawGimmickTag(ctx, x, y + r + 8.5, '压板', lit ? 'buff' : 'muted', readyColor);
}

function drawCurseSocketFrame(
  ctx: CanvasRenderingContext2D,
  r: number,
  tableNumber: TableNumber,
  urgent: boolean,
  pulse: number,
): void {
  const rivet = getTableRivetColors(getTableArtTheme(tableNumber));
  const rimOuter = r + 2.5;
  const rimInner = r - 2.2;

  if (tableNumber === 2) {
    // T2: Cold-silver hexagonal machined mining socket + 6 corner rivets
    const hexGrad = ctx.createLinearGradient(-rimOuter, -rimOuter, rimOuter, rimOuter);
    hexGrad.addColorStop(0, urgent ? '#f3b7c8' : '#d2e2f2');
    hexGrad.addColorStop(0.45, urgent ? '#7a455a' : '#6b7f9c');
    hexGrad.addColorStop(1, '#232c3d');
    traceRegularPolygon(ctx, 6, rimOuter + 1.1, Math.PI / 6);
    ctx.fillStyle = hexGrad;
    ctx.fill();
    ctx.lineWidth = 1.15;
    ctx.strokeStyle = urgent ? '#ff5478' : 'rgba(218, 236, 255, 0.72)';
    ctx.stroke();

    // Inner bevel chamfer
    traceRegularPolygon(ctx, 6, rimInner + 0.8, Math.PI / 6);
    ctx.strokeStyle = 'rgba(10, 14, 24, 0.78)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3 + Math.PI / 6;
      const rx = Math.cos(a) * (r + 0.3);
      const ry = Math.sin(a) * (r + 0.3);
      drawMetalRivet(ctx, rx, ry, 1.45, rivet.light, rivet.dark);
    }
  } else if (tableNumber === 3) {
    // T3: Antique bronze-gold astrolabe ring + 4 cardinal compass prongs + 12 zodiac ticks
    const bronzeGrad = ctx.createLinearGradient(-rimOuter, -rimOuter, rimOuter, rimOuter);
    bronzeGrad.addColorStop(0, urgent ? '#f7b49e' : '#e6ca8a');
    bronzeGrad.addColorStop(0.48, urgent ? '#8f3f48' : '#7a5d34');
    bronzeGrad.addColorStop(1, '#2a1d10');
    ctx.beginPath();
    ctx.arc(0, 0, rimOuter, 0, Math.PI * 2);
    ctx.fillStyle = bronzeGrad;
    ctx.fill();
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = urgent ? '#ff5478' : 'rgba(246, 222, 166, 0.72)';
    ctx.stroke();

    // 4 cardinal astrolabe compass prongs
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(rimOuter - 1.5, -2.2);
      ctx.lineTo(rimOuter + 2.8, 0);
      ctx.lineTo(rimOuter - 1.5, 2.2);
      ctx.closePath();
      ctx.fillStyle = urgent ? '#ff758f' : '#e8cb88';
      ctx.fill();
      ctx.strokeStyle = 'rgba(24, 14, 8, 0.8)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
    }

    // 12 engraved bezel zodiac ticks
    ctx.strokeStyle = urgent ? 'rgba(255, 198, 210, 0.75)' : 'rgba(255, 232, 178, 0.55)';
    ctx.lineWidth = 0.9;
    for (let i = 0; i < 12; i += 1) {
      const a = (i * Math.PI) / 6;
      const c = Math.cos(a);
      const s = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(c * (rimInner + 0.5), s * (rimInner + 0.5));
      ctx.lineTo(c * (rimOuter - 0.8), s * (rimOuter - 0.8));
      ctx.stroke();
    }
  } else if (tableNumber === 4) {
    // T4: Heavy octagonal forged-iron bezel + 8 steel rivets
    const ironGrad = ctx.createLinearGradient(-rimOuter, -rimOuter, rimOuter, rimOuter);
    ironGrad.addColorStop(0, urgent ? '#b86875' : '#8a93a3');
    ironGrad.addColorStop(0.5, urgent ? '#542a32' : '#404754');
    ironGrad.addColorStop(1, '#191d24');
    traceRegularPolygon(ctx, 8, rimOuter + 1.0, Math.PI / 8);
    ctx.fillStyle = ironGrad;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = urgent ? '#ff4d6d' : 'rgba(220, 204, 184, 0.58)';
    ctx.stroke();

    // Inner bevel ridge
    traceRegularPolygon(ctx, 8, rimInner + 0.6, Math.PI / 8);
    ctx.strokeStyle = 'rgba(12, 8, 10, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      drawMetalRivet(
        ctx,
        Math.cos(a) * (r + 0.35),
        Math.sin(a) * (r + 0.35),
        1.35,
        rivet.light,
        rivet.dark,
      );
    }
  } else if (tableNumber === 5) {
    // T5: Gothic brass 12-tooth chamfered clockwork gear rim + 4 clamp rivets
    const gearTeeth = 12;
    const gearGrad = ctx.createLinearGradient(-rimOuter, -rimOuter, rimOuter, rimOuter);
    gearGrad.addColorStop(0, urgent ? '#f2a49c' : '#dbb874');
    gearGrad.addColorStop(0.48, urgent ? '#7d343e' : '#6c5028');
    gearGrad.addColorStop(1, '#241a0d');
    ctx.beginPath();
    for (let i = 0; i < gearTeeth; i += 1) {
      const baseA = (i * Math.PI * 2) / gearTeeth;
      const step = (Math.PI * 2) / gearTeeth;
      const a0 = baseA;
      const a1 = baseA + step * 0.16;
      const a2 = baseA + step * 0.44;
      const a3 = baseA + step * 0.6;
      const rLow = rimOuter - 0.8;
      const rHigh = rimOuter + 2.3;
      const p0x = Math.cos(a0) * rLow;
      const p0y = Math.sin(a0) * rLow;
      if (i === 0) ctx.moveTo(p0x, p0y);
      else ctx.lineTo(p0x, p0y);
      ctx.lineTo(Math.cos(a1) * rHigh, Math.sin(a1) * rHigh);
      ctx.lineTo(Math.cos(a2) * rHigh, Math.sin(a2) * rHigh);
      ctx.lineTo(Math.cos(a3) * rLow, Math.sin(a3) * rLow);
    }
    ctx.closePath();
    ctx.fillStyle = gearGrad;
    ctx.fill();
    ctx.lineWidth = 1.05;
    ctx.strokeStyle = urgent ? '#ff4d6d' : 'rgba(242, 214, 152, 0.72)';
    ctx.stroke();

    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      drawMetalRivet(
        ctx,
        Math.cos(a) * (r + 0.1),
        Math.sin(a) * (r + 0.1),
        1.5,
        rivet.light,
        rivet.dark,
      );
    }
  } else {
    // T1: Mossy dark-bark stone circular socket + 4 lichen patches + 4 crimson thorn studs
    const barkGrad = ctx.createLinearGradient(-rimOuter, -rimOuter, rimOuter, rimOuter);
    barkGrad.addColorStop(0, urgent ? '#96475a' : '#634f44');
    barkGrad.addColorStop(0.5, urgent ? '#4a212e' : '#332620');
    barkGrad.addColorStop(1, '#18110e');
    ctx.beginPath();
    ctx.arc(0, 0, rimOuter, 0, Math.PI * 2);
    ctx.fillStyle = barkGrad;
    ctx.fill();
    ctx.lineWidth = 1.15;
    ctx.strokeStyle = urgent ? '#ff5478' : 'rgba(196, 152, 218, 0.56)';
    ctx.stroke();

    // Organic dark moss/lichen accents along bezel
    for (let i = 0; i < 4; i += 1) {
      const a = i * (Math.PI / 2) + 0.42;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(r + 0.3, 0, 2.2, 4.4, 0, 0, Math.PI * 2);
      ctx.fillStyle = urgent ? 'rgba(154, 34, 68, 0.72)' : 'rgba(62, 118, 84, 0.68)';
      ctx.fill();
      ctx.restore();
    }

    // 4 crimson-tipped thorn studs
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 - Math.PI / 4;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(r - 1.2, -1.9);
      ctx.lineTo(rimOuter + 2.3, 0);
      ctx.lineTo(r - 1.2, 1.9);
      ctx.closePath();
      ctx.fillStyle = urgent ? '#ff5c7c' : '#d966c8';
      ctx.fill();
      ctx.strokeStyle = 'rgba(22, 8, 28, 0.85)';
      ctx.lineWidth = 0.75;
      ctx.stroke();
      ctx.restore();
    }
  }

  // Unified recessed socket inner bevel highlight (top-left light source)
  ctx.beginPath();
  ctx.arc(0, 0, rimInner + 0.6, Math.PI * 0.82, Math.PI * 1.68);
  ctx.strokeStyle = urgent
    ? hexToRgba('#ff8da3', 0.45 + pulse * 0.35)
    : 'rgba(255, 240, 255, 0.24)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
}

function drawCurseLivingCore(
  ctx: CanvasRenderingContext2D,
  r: number,
  tableNumber: TableNumber,
  urgent: boolean,
  pulse: number,
  elapsedSeconds: number,
  runeColor: string,
  highlightCol: string,
): void {
  const innerR = r - 2.3;
  const rot = elapsedSeconds * (urgent ? 2.1 : 0.78);
  const coreScale = urgent ? 1.04 + pulse * 0.14 : 0.96 + pulse * 0.06;

  // Deep recessed cavity basin (table-tinted obsidian well)
  const basinGrad = ctx.createRadialGradient(-innerR * 0.22, -innerR * 0.22, 1.5, 0, 0, innerR);
  if (tableNumber === 2) {
    basinGrad.addColorStop(0, urgent ? 'rgba(128, 18, 52, 0.94)' : 'rgba(66, 22, 108, 0.92)');
    basinGrad.addColorStop(0.68, 'rgba(20, 12, 46, 0.94)');
    basinGrad.addColorStop(1, 'rgba(8, 6, 20, 0.96)');
  } else if (tableNumber === 3) {
    basinGrad.addColorStop(0, urgent ? 'rgba(122, 16, 48, 0.94)' : 'rgba(54, 18, 92, 0.92)');
    basinGrad.addColorStop(0.68, 'rgba(16, 8, 36, 0.94)');
    basinGrad.addColorStop(1, 'rgba(7, 4, 16, 0.96)');
  } else if (tableNumber === 4) {
    basinGrad.addColorStop(0, urgent ? 'rgba(164, 24, 38, 0.96)' : 'rgba(104, 18, 34, 0.92)');
    basinGrad.addColorStop(0.65, 'rgba(32, 10, 18, 0.95)');
    basinGrad.addColorStop(1, 'rgba(10, 5, 8, 0.97)');
  } else if (tableNumber === 5) {
    basinGrad.addColorStop(0, urgent ? 'rgba(132, 14, 38, 0.95)' : 'rgba(64, 14, 48, 0.92)');
    basinGrad.addColorStop(0.68, 'rgba(22, 7, 22, 0.95)');
    basinGrad.addColorStop(1, 'rgba(8, 4, 10, 0.97)');
  } else {
    basinGrad.addColorStop(0, urgent ? 'rgba(124, 16, 44, 0.94)' : 'rgba(68, 16, 78, 0.92)');
    basinGrad.addColorStop(0.68, 'rgba(22, 8, 32, 0.94)');
    basinGrad.addColorStop(1, 'rgba(9, 4, 14, 0.96)');
  }
  ctx.beginPath();
  ctx.arc(0, 0, innerR, 0, Math.PI * 2);
  ctx.fillStyle = basinGrad;
  ctx.fill();

  // Inner wall drop-shadow crescent (top-left shadow proves recessed depth)
  ctx.beginPath();
  ctx.arc(0, 0, innerR - 0.6, Math.PI * 0.75, Math.PI * 1.75);
  ctx.strokeStyle = 'rgba(4, 2, 8, 0.72)';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  if (tableNumber === 1) {
    // T1: Toxic Spore Cyst — mycelial veins + 4 glowing toxic mushroom fronds + breathing spore sac
    ctx.save();
    ctx.rotate(rot * 0.45);
    ctx.strokeStyle = hexToRgba(runeColor, 0.34 + pulse * 0.22);
    ctx.lineWidth = 1.05;
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(
        Math.cos(a + 0.25) * (innerR * 0.55),
        Math.sin(a + 0.25) * (innerR * 0.55),
        Math.cos(a) * (innerR - 1.5),
        Math.sin(a) * (innerR - 1.5),
      );
      ctx.stroke();
    }

    // 4 sculpted toxic mushroom caps/fronds pointing outward
    for (let i = 0; i < 4; i += 1) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 2);
      ctx.beginPath();
      ctx.moveTo(4.2, -2.5);
      ctx.quadraticCurveTo(innerR - 2.0, -5.2, innerR - 2.6, 0);
      ctx.quadraticCurveTo(innerR - 2.0, 5.2, 4.2, 2.5);
      ctx.closePath();
      ctx.fillStyle = urgent ? 'rgba(255, 62, 102, 0.78)' : 'rgba(196, 62, 212, 0.72)';
      ctx.fill();
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = highlightCol;
      ctx.stroke();

      // Tiny glowing cap spot
      ctx.beginPath();
      ctx.arc(innerR - 6.8, 0, 1.35, 0, Math.PI * 2);
      ctx.fillStyle = '#fff0fb';
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Central plump breathing spore cyst
    ctx.save();
    ctx.scale(coreScale, coreScale);
    const sacGrad = ctx.createRadialGradient(-2.2, -2.4, 1.0, 0, 0, 7.2);
    sacGrad.addColorStop(0, '#fff4fa');
    sacGrad.addColorStop(0.32, urgent ? '#ff4d79' : '#e46eff');
    sacGrad.addColorStop(0.8, urgent ? '#8f1030' : '#6e1682');
    sacGrad.addColorStop(1, '#260630');
    ctx.beginPath();
    ctx.arc(0, 0, 6.9, 0, Math.PI * 2);
    ctx.fillStyle = sacGrad;
    ctx.fill();
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = highlightCol;
    ctx.stroke();

    // Glossy specular highlight + 3 orbiting micro-spores
    ctx.beginPath();
    ctx.ellipse(-2.2, -2.4, 2.1, 1.25, -Math.PI / 4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fill();
    ctx.restore();

    for (let i = 0; i < 3; i += 1) {
      const a = -rot * 1.4 + (i * Math.PI * 2) / 3;
      const ox = Math.cos(a) * (innerR - 4.5);
      const oy = Math.sin(a) * (innerR - 4.5);
      ctx.beginPath();
      ctx.arc(ox, oy, urgent ? 1.7 : 1.35, 0, Math.PI * 2);
      ctx.fillStyle = urgent ? '#ffd166' : '#f7c6ff';
      ctx.fill();
    }
  } else if (tableNumber === 2) {
    // T2: Dark Crystal Shard — 6 dual-facet dark-magenta spikes + rotating diamond prism core
    ctx.save();
    ctx.rotate(rot * 0.52);
    for (let i = 0; i < 6; i += 1) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      const tipR = innerR - 1.5;
      // Upper lit crystal facet
      ctx.beginPath();
      ctx.moveTo(4.0, 0);
      ctx.lineTo(tipR, 0);
      ctx.lineTo(6.4, -3.5);
      ctx.closePath();
      ctx.fillStyle = urgent ? '#ff6388' : '#e684ff';
      ctx.fill();
      // Lower shadow crystal facet
      ctx.beginPath();
      ctx.moveTo(4.0, 0);
      ctx.lineTo(tipR, 0);
      ctx.lineTo(6.4, 3.5);
      ctx.closePath();
      ctx.fillStyle = urgent ? '#991638' : '#6c1e8c';
      ctx.fill();
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = 'rgba(255, 240, 255, 0.55)';
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // Central faceted diamond crystal prism
    ctx.save();
    ctx.scale(coreScale, coreScale);
    ctx.rotate(-rot * 0.85);
    const cr = 7.4;
    ctx.beginPath();
    ctx.moveTo(0, -cr);
    ctx.lineTo(cr * 0.74, 0);
    ctx.lineTo(0, cr);
    ctx.lineTo(-cr * 0.74, 0);
    ctx.closePath();
    const prismGrad = ctx.createLinearGradient(-cr * 0.6, -cr, cr * 0.6, cr);
    prismGrad.addColorStop(0, '#ffffff');
    prismGrad.addColorStop(0.32, urgent ? '#ff4d6d' : '#d66bff');
    prismGrad.addColorStop(1, '#3b094e');
    ctx.fillStyle = prismGrad;
    ctx.fill();
    ctx.lineWidth = 1.15;
    ctx.strokeStyle = highlightCol;
    ctx.stroke();

    // Inner prism facet ridge lines
    ctx.beginPath();
    ctx.moveTo(0, -cr);
    ctx.lineTo(0, cr);
    ctx.moveTo(-cr * 0.74, 0);
    ctx.lineTo(cr * 0.74, 0);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();
  } else if (tableNumber === 3) {
    // T3: Eclipse Eye Astrolabe — rotating eclipse crescent + slender star orbit + vertical-slit demon eye
    ctx.save();
    ctx.rotate(rot * 0.65);
    // Slender orbital track
    ctx.beginPath();
    ctx.arc(0, 0, innerR - 4.2, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba(runeColor, 0.48 + pulse * 0.24);
    ctx.lineWidth = 1.05;
    ctx.stroke();

    // Glowing eclipse crescent riding the orbit
    ctx.beginPath();
    ctx.arc(0, 0, innerR - 2.6, -0.75, 0.75);
    ctx.strokeStyle = urgent ? '#ff7092' : '#f4d28c';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Opposite tiny orbital star bead
    ctx.beginPath();
    ctx.arc(-(innerR - 4.2), 0, 2.0, 0, Math.PI * 2);
    ctx.fillStyle = highlightCol;
    ctx.fill();
    ctx.restore();

    // Central sculpted arcane demon eye (almond eyelid + iris + vertical slit)
    ctx.save();
    ctx.scale(coreScale, coreScale);
    const eyeW = 10.6;
    const eyeH = 6.2;
    ctx.beginPath();
    ctx.moveTo(-eyeW, 0);
    ctx.quadraticCurveTo(0, -eyeH * 1.45, eyeW, 0);
    ctx.quadraticCurveTo(0, eyeH * 1.45, -eyeW, 0);
    ctx.closePath();
    const scleraGrad = ctx.createRadialGradient(0, 0, 1.5, 0, 0, eyeW);
    scleraGrad.addColorStop(0, urgent ? '#ffe8ee' : '#f8e6ff');
    scleraGrad.addColorStop(0.55, urgent ? '#ff426b' : '#c95aff');
    scleraGrad.addColorStop(1, '#36084a');
    ctx.fillStyle = scleraGrad;
    ctx.fill();
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = urgent ? '#ffd166' : '#e6ca8a';
    ctx.stroke();

    // Vertical slit pupil
    const slitW = urgent ? 1.5 + pulse * 0.7 : 1.7;
    ctx.beginPath();
    ctx.moveTo(0, -eyeH * 0.78);
    ctx.lineTo(slitW, 0);
    ctx.lineTo(0, eyeH * 0.78);
    ctx.lineTo(-slitW, 0);
    ctx.closePath();
    ctx.fillStyle = '#18021c';
    ctx.fill();

    // Glossy corneal catchlight
    ctx.beginPath();
    ctx.arc(-2.4, -1.6, 1.35, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  } else if (tableNumber === 4) {
    // T4: Forged Iron Magma Core — glowing obsidian fissures + churning molten crucible + floating slag shards
    ctx.save();
    // 6 jagged glowing fissures radiating across the obsidian basin
    ctx.strokeStyle = urgent ? '#ff6b4a' : '#ff3b6b';
    ctx.lineWidth = urgent ? 1.65 : 1.3;
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3 + 0.2;
      const midR = innerR * 0.56;
      const jagA = a + (i % 2 === 0 ? 0.16 : -0.16);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 4.5, Math.sin(a) * 4.5);
      ctx.lineTo(Math.cos(jagA) * midR, Math.sin(jagA) * midR);
      ctx.lineTo(Math.cos(a) * (innerR - 1.2), Math.sin(a) * (innerR - 1.2));
      ctx.stroke();
    }
    ctx.restore();

    // Incandescent molten crucible core
    ctx.save();
    ctx.scale(coreScale, coreScale);
    const magmaGrad = ctx.createRadialGradient(-1.5, -1.5, 1.0, 0, 0, 8.2);
    magmaGrad.addColorStop(0, '#fff7d6');
    magmaGrad.addColorStop(0.35, urgent ? '#ff7b3a' : '#ff4d6d');
    magmaGrad.addColorStop(0.75, '#c9123a');
    magmaGrad.addColorStop(1, '#3a0614');
    ctx.beginPath();
    ctx.arc(0, 0, 8.0, 0, Math.PI * 2);
    ctx.fillStyle = magmaGrad;
    ctx.fill();

    // 3 dark obsidian slag crust plates drifting around the molten heart
    ctx.rotate(rot * 0.65);
    ctx.fillStyle = '#1b141a';
    ctx.strokeStyle = urgent ? '#ff9d5c' : '#ff5e84';
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 3; i += 1) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.moveTo(3.2, -2.1);
      ctx.lineTo(7.4, -1.2);
      ctx.lineTo(6.6, 2.3);
      ctx.lineTo(3.0, 1.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  } else {
    // T5: Crimson Clockwork — 12 etched dial ticks + counter-rotating crimson hands + cracked pendulum jewel
    ctx.strokeStyle = urgent ? 'rgba(255, 128, 148, 0.72)' : 'rgba(218, 184, 122, 0.56)';
    for (let i = 0; i < 12; i += 1) {
      const a = (i * Math.PI) / 6;
      const major = i % 3 === 0;
      const r0 = innerR - (major ? 4.6 : 2.9);
      const r1 = innerR - 1.1;
      ctx.lineWidth = major ? 1.4 : 0.85;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.stroke();
    }

    // Counter-rotating crimson clock hands sweeping backward
    ctx.save();
    const fastHand = -elapsedSeconds * (urgent ? 6.4 : 2.6);
    const slowHand = -elapsedSeconds * (urgent ? 2.1 : 0.8);
    ctx.lineCap = 'round';
    // Long minute hand
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(fastHand) * (innerR - 4.2), Math.sin(fastHand) * (innerR - 4.2));
    ctx.strokeStyle = urgent ? '#ff4d6d' : '#f25ca2';
    ctx.lineWidth = 2.0;
    ctx.stroke();
    // Short hour hand
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(slowHand) * (innerR - 7.8), Math.sin(slowHand) * (innerR - 7.8));
    ctx.strokeStyle = '#f2d394';
    ctx.lineWidth = 2.3;
    ctx.stroke();
    ctx.restore();

    // Central cracked gilded pendulum jewel core
    ctx.save();
    ctx.scale(coreScale, coreScale);
    drawPlayfieldInsert(ctx, {
      x: 0,
      y: 0,
      radius: 5.8,
      color: urgent ? '#ff3b5c' : '#d65aff',
      lit: true,
      intensity: 0.7 + pulse * 0.28,
      shape: 'diamond',
    });
    // Crisp dark crack hairline across the jewel
    ctx.beginPath();
    ctx.moveTo(-2.6, -2.2);
    ctx.lineTo(0.4, 0.2);
    ctx.lineTo(-0.8, 2.8);
    ctx.strokeStyle = 'rgba(24, 4, 16, 0.85)';
    ctx.lineWidth = 0.95;
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Renders an active enemy-cast Curse Tile (r=22 pure sensor) as a sculpted 3D recessed trap socket
 * tailored to each of the 5 tables while preserving a unified danger-crimson/magenta anchor,
 * 0.25s spawn unfurl animation, recessed solid countdown arc, and 2s urgent surge with micro-jitter.
 * Zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderCurseTile(
  ctx: CanvasRenderingContext2D,
  tile: SimCurseTile,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber = 1,
): void {
  if (tile.dispelled) return;
  const { x, y, radius: r } = tile;
  const frac = Math.max(0, Math.min(1, tile.ttl / Math.max(0.001, tile.maxTtl)));
  const age = Math.max(0, tile.maxTtl - tile.ttl);
  const spawnT = Math.min(1, age / 0.25);
  const emergeScale =
    spawnT < 1 ? 0.36 + 0.64 * (1 - (1 - spawnT) ** 3) + Math.sin(spawnT * Math.PI) * 0.1 : 1;
  const urgent = tile.ttl <= 2.0 || frac < 0.28;
  const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * (urgent ? 16.0 : 5.2));
  const dangerRed = '#ff3b5c';
  const runeColor = urgent ? '#ff4d6d' : '#d866ff';
  const highlightCol = urgent ? '#ffd9e2' : '#f4d9ff';

  // Deterministic high-frequency micro-jitter during final 2s urgent surge
  const jitterAmp = urgent ? 1.15 * (0.45 + 0.55 * pulse) : 0;
  const drawX = x + (urgent ? Math.sin(elapsedSeconds * 58) * jitterAmp : 0);
  const drawY = y + (urgent ? Math.cos(elapsedSeconds * 67) * jitterAmp : 0);

  // Restrained additive danger-red/magenta bloom (unified cross-table danger anchor)
  drawAdditiveGlow(
    ctx,
    glowCache,
    drawX,
    drawY,
    dangerRed,
    r * (urgent ? 1.92 : 1.58) * emergeScale,
    urgent ? 0.26 + pulse * 0.22 : 0.15 + pulse * 0.1,
  );

  // Inward-snapping convergence ring during 0.25s spawn unfurl
  if (spawnT < 1) {
    const convR = r * (1.82 - spawnT * 0.72);
    drawPulseShockRing(ctx, x, y, convR, '#e07dff', (1 - spawnT) * 0.82, 2.2);
  }

  ctx.save();
  ctx.translate(drawX, drawY);
  if (spawnT < 1) {
    ctx.scale(emergeScale, emergeScale);
  }

  // 1. Deep obsidian anti-collision outer shadow collar (ensures crisp contrast on T4 lava & T5 crimson)
  ctx.beginPath();
  ctx.arc(SHADOW_OFFSET_X * 0.65, SHADOW_OFFSET_Y * 0.65, r + 5.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(5, 3, 9, 0.76)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, r + 4.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(9, 6, 14, 0.9)';
  ctx.fill();

  // 2. Table-specific sculpted 3D recessed socket outer frame
  drawCurseSocketFrame(ctx, r, tableNumber, urgent, pulse);

  // 3. Table-specific recessed basin + living trap core
  drawCurseLivingCore(ctx, r, tableNumber, urgent, pulse, elapsedSeconds, runeColor, highlightCol);

  // 4. Unified subtle rotating danger rune ticks inside rim
  drawRotatingRuneSegments(
    ctx,
    0,
    0,
    r - 2.9,
    6,
    -elapsedSeconds * (urgent ? 1.85 : 0.62),
    0.42,
    hexToRgba(runeColor, urgent ? 0.82 + pulse * 0.18 : 0.54 + pulse * 0.2),
    1.35,
    highlightCol,
    urgent ? 1.55 : 1.1,
  );

  // 5. Recessed solid outer countdown arc (seated inside outer silhouettes so hex/gears/prongs pop)
  drawSolidProgressArc(
    ctx,
    0,
    0,
    r + 1.0,
    frac,
    urgent ? '#ff4268' : highlightCol,
    urgent ? 2.3 + pulse * 0.45 : 2.0,
    'rgba(10, 5, 16, 0.82)',
    3.1,
  );

  ctx.restore();

  // 6. Final-2s urgent warning sparks orbiting the rim
  if (urgent) {
    for (let i = 0; i < 3; i += 1) {
      const sa = elapsedSeconds * 5.8 + (i * Math.PI * 2) / 3;
      const sx = drawX + Math.cos(sa) * (r + 1.2);
      const sy = drawY + Math.sin(sa) * (r + 1.2);
      const sparkAlpha = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(elapsedSeconds * 14 + i * 2.1));
      drawCachedSparkle(ctx, glowCache, sx, sy, i === 0 ? '#ffd166' : '#ff7597', 6.8, sparkAlpha);
    }
  }

  // 7. Upgraded beveled danger micro-badge with diamond warning emblem
  ctx.save();
  if (urgent) {
    const tagScale = 1 + pulse * 0.055;
    ctx.translate(x, y + r + 11);
    ctx.scale(tagScale, tagScale);
    drawGimmickTag(ctx, 0, 0, '踩灭', 'trap-urgent');
  } else {
    drawGimmickTag(ctx, x, y + r + 11, '踩灭', 'trap');
  }
  ctx.restore();
}

/**
 * Renders an embedded 3D miniature dungeon brazier cauldron (r=12 sensor).
 * 4-table hollowed metal firebowl rim + 4 corner claw rivets + dark charcoal ember bed +
 * sculpted multi-layered swaying storybook flames & rising embers when lit.
 */
export function renderBrazier(
  ctx: CanvasRenderingContext2D,
  vis: MechanicVisualState,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber,
  smoothedGlow?: number,
): void {
  const theme = getTableArtTheme(tableNumber);
  const { x, y, radius: r, lit, pulse } = vis;
  const flameOuter =
    tableNumber === 2
      ? '#54c8ff'
      : tableNumber === 3
        ? '#c490ff'
        : tableNumber === 4
          ? '#ff8c2e'
          : tableNumber === 5
            ? '#b68cff'
            : '#4ee28a';
  const flameMid =
    tableNumber === 2
      ? '#b8f2ff'
      : tableNumber === 3
        ? '#ffbe6b'
        : tableNumber === 4
          ? '#ffd166'
          : tableNumber === 5
            ? '#e8d4ff'
            : '#b8ff7a';
  const flameInner = '#fffdf0';
  const glowLvl = smoothedGlow !== undefined ? Math.max(smoothedGlow, pulse) : lit ? 0.85 : pulse;

  if (lit || glowLvl > 0.06) {
    const flicker = 0.5 + 0.5 * Math.sin(elapsedSeconds * 10.5 + x * 0.13);
    drawAdditiveGlow(
      ctx,
      glowCache,
      x,
      y - 1.2,
      flameOuter,
      r * (2.45 + pulse * 0.6),
      Math.min(0.75, (0.28 + flicker * 0.16 + pulse * 0.32) * Math.max(0.25, glowLvl)),
    );
  }

  ctx.save();
  ctx.translate(x, y);

  // Bottom-right contact shadow under cauldron bowl
  ctx.beginPath();
  ctx.ellipse(1.6, 2.5, r + 2.5, r + 1.9, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.46)';
  ctx.fill();

  // 4-table hollowed wrought-metal outer firebowl cradle (leaf brackets / hex flange / astral crown / forged iron collar)
  const cradleSides = tableNumber === 2 ? 6 : tableNumber === 4 ? 8 : 0;
  if (cradleSides > 0) {
    traceRegularPolygon(ctx, cradleSides, r + 2.4, Math.PI / cradleSides);
    ctx.fillStyle = theme.metalDark;
    ctx.fill();
    ctx.strokeStyle = hexToRgba(theme.metalLight, 0.6);
    ctx.lineWidth = 1.0;
    ctx.stroke();
  } else if (tableNumber === 3) {
    // Table 3: Gilded brass scalloped sun-ring prongs around brazier rim
    ctx.strokeStyle = hexToRgba('#e2c06b', 0.68);
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (r - 0.2), Math.sin(a) * (r - 0.2));
      ctx.lineTo(Math.cos(a) * (r + 2.6), Math.sin(a) * (r + 2.6));
      ctx.stroke();
    }
  }

  // 4 forged corner claw rivets (antique bronze on Table 4)
  const rivet = getTableRivetColors(theme);
  const rLight = tableNumber === 4 ? rivet.light : lit ? theme.metalHighlight : rivet.light;
  for (let i = 0; i < 4; i += 1) {
    const a = Math.PI * 0.25 + i * Math.PI * 0.5;
    drawMetalRivet(
      ctx,
      Math.cos(a) * (r + 1.3),
      Math.sin(a) * (r + 1.3),
      2.1,
      rLight,
      rivet.dark,
      rivet.highlight,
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
    glowAlpha: lit ? 0.74 : 0.12 + glowLvl * 0.32,
    swirlAngle: elapsedSeconds * (lit ? 1.8 : 0.35),
    swirlArms: lit ? 3 : 0,
  });

  // 4 carved hollowed vent cutouts along cardinal rim (shining ember hue when lit)
  ctx.strokeStyle = lit ? hexToRgba(flameMid, 0.72) : 'rgba(8, 6, 12, 0.82)';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.arc(0, 0, r + 0.55, a - 0.24, a + 0.24);
    ctx.stroke();
  }

  // Dark charred charcoal chunks resting over glowing ember crevices (high contrast even when lit)
  if (lit) {
    ctx.beginPath();
    ctx.ellipse(0, 2.6, r * 0.58, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(flameOuter, 0.65);
    ctx.fill();
  }
  for (let i = 0; i < BRAZIER_COALS.length; i += 1) {
    const c = BRAZIER_COALS[i]!;
    ctx.beginPath();
    ctx.ellipse(c.cx, c.cy, c.rx, c.ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = lit ? '#221c24' : '#2e2b34';
    ctx.fill();
    if (lit) {
      ctx.strokeStyle = hexToRgba(flameMid, 0.78);
      ctx.lineWidth = 0.75;
      ctx.stroke();
    }
  }

  if (lit) {
    const sway = Math.sin(elapsedSeconds * 11.5 + x * 0.2) * 2.1;
    const sway2 = Math.cos(elapsedSeconds * 15.2 + y * 0.2) * 1.2;
    const stretch = 1 + Math.sin(elapsedSeconds * 14 + y * 0.1) * 0.12;
    const flameH = (r + 3.4) * stretch;

    // Layer 1: Outer swaying gradient flame
    ctx.beginPath();
    ctx.moveTo(0, 4.6);
    ctx.bezierCurveTo(r * 0.78, 4.0, r * 0.68, -2.5, sway * 0.85, -flameH);
    ctx.bezierCurveTo(-r * 0.68, -2.5, -r * 0.78, 4.0, 0, 4.6);
    ctx.closePath();
    const outerGrad = ctx.createLinearGradient(0, -flameH, 0, 4.6);
    outerGrad.addColorStop(0, flameMid);
    outerGrad.addColorStop(0.55, flameOuter);
    outerGrad.addColorStop(1, theme.accentDeep);
    ctx.fillStyle = outerGrad;
    ctx.fill();

    // Layer 2: Bright mid flame tongue
    ctx.beginPath();
    ctx.moveTo(0, 3.8);
    ctx.bezierCurveTo(r * 0.48, 3.0, r * 0.42, -1.6, sway * 0.55 + sway2 * 0.4, -flameH * 0.72);
    ctx.bezierCurveTo(-r * 0.42, -1.6, -r * 0.48, 3.0, 0, 3.8);
    ctx.closePath();
    ctx.fillStyle = flameMid;
    ctx.fill();

    // Layer 3: White-hot inner teardrop core
    ctx.beginPath();
    ctx.moveTo(0, 3.1);
    ctx.bezierCurveTo(r * 0.26, 2.5, r * 0.22, -0.5, sway * 0.3, -flameH * 0.42);
    ctx.bezierCurveTo(-r * 0.22, -0.5, -r * 0.26, 2.5, 0, 3.1);
    ctx.closePath();
    ctx.fillStyle = flameInner;
    ctx.fill();

    // Rising ember motes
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
    // Dormant brazier: dim recessed ember lens with smooth incandescent afterglow
    drawPlayfieldInsert(ctx, {
      x: 0,
      y: 0,
      radius: 4.8,
      color: flameOuter,
      lit: false,
      intensity: Math.max(0.18, glowLvl * 0.75),
      shape: 'diamond',
    });
  }

  // Brief ignition flash ring when lit or when 3-brazier enchant triggers (cache-free shock ring)
  if (pulse > 0.14) {
    drawPulseShockRing(ctx, 0, 0, r + 3 + pulse * 7, flameMid, pulse * 0.75, 1.8);
  }

  ctx.restore();

  const tagX = y > 640 && x < 90 ? x + 8 : x;
  drawGimmickTag(
    ctx,
    tagX,
    y + r + 9,
    tableNumber === 5 ? '时停' : '附魔',
    lit ? 'buff' : 'loot',
    lit ? flameOuter : tableNumber === 5 ? '#c6a2ff' : '#ffbe55',
  );
}

function drawChainSegment(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  linkColor: string,
  hiColor: string,
): void {
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const steps = Math.max(3, Math.floor(dist / 5.2));
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(angle);
  // Dark chain contact shadow
  ctx.strokeStyle = 'rgba(10, 6, 14, 0.72)';
  ctx.lineWidth = 3.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0.9);
  ctx.lineTo(dist, 0.9);
  ctx.stroke();

  // Interlocking solid oval chain links (zero setLineDash)
  for (let i = 0; i <= steps; i += 1) {
    const lx = (dist * i) / steps;
    ctx.beginPath();
    ctx.ellipse(lx, 0, 2.3, i % 2 === 0 ? 1.55 : 1.0, 0, 0, Math.PI * 2);
    ctx.strokeStyle = i % 2 === 0 ? hiColor : linkColor;
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Renders the breakable Sealed Dungeon Chest (r=15 solid) with arched 3D iron-bound chest body,
 * progressive golden seam light as locks break (3->2->1), and 3 visual crossed metallic chains +
 * clasps wrapping the chest body (disappearing one by one as locks decrease, no text number needed).
 * Zero shadowBlur, zero ctx.filter, zero setLineDash.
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
  const bob = Math.sin(elapsedSeconds * 3.8) * 1.3;
  const jelly = computeBumperJellyScale(pulse, 0.24);
  const brokenRatio = Math.max(0, Math.min(1, (maxLocks - locks) / Math.max(1, maxLocks)));
  const auraColor =
    tableNumber === 2
      ? '#6ec8ff'
      : tableNumber === 3
        ? '#e2c06b'
        : tableNumber === 4
          ? '#ff8c2e'
          : tableNumber === 5
            ? '#a879e6'
            : '#ffbe55';

  // Progressive golden seam aura intensifies as locks break 3 -> 2 -> 1
  drawAdditiveGlow(
    ctx,
    glowCache,
    x,
    y + bob,
    tableNumber === 5 ? '#d6b26e' : '#ffd166',
    r * (1.85 + brokenRatio * 0.7),
    0.2 + brokenRatio * 0.34 + pulse * 0.35,
  );
  drawCachedGlow(ctx, glowCache, x, y, auraColor, r * 2.25, 0.24 + pulse * 0.32);

  // Ground contact shadow beneath floating/bobbing chest
  drawContactShadowEllipse(ctx, x, y + 3.2, r * 1.08, r * 0.7, 0.44);

  ctx.save();
  ctx.translate(x, y + bob);

  ctx.save();
  ctx.scale(jelly.sx, jelly.sy);

  const w = r * 1.84;
  const h = r * 1.46;

  if (sprite) {
    const drawSize = r * 2.7;
    ctx.drawImage(sprite, -drawSize * 0.5, -drawSize * 0.52, drawSize, drawSize);
  } else {
    // 3D iron-bound arched-lid miniature chest
    const bodyTop =
      tableNumber === 2
        ? '#92d2ee'
        : tableNumber === 3
          ? '#7c6ea8'
          : tableNumber === 4
            ? '#686d7a'
            : tableNumber === 5
              ? '#7b789a'
              : '#d28945';
    const bodyMid =
      tableNumber === 2
        ? '#4888b0'
        : tableNumber === 3
          ? '#4c3e75'
          : tableNumber === 4
            ? '#3e424c'
            : tableNumber === 5
              ? '#3f3b5c'
              : '#8a4c21';
    const bodyBot =
      tableNumber === 2
        ? '#204464'
        : tableNumber === 3
          ? '#231a3d'
          : tableNumber === 4
            ? '#1d2026'
            : tableNumber === 5
              ? '#191728'
              : '#44210d';

    const bodyGrad = ctx.createLinearGradient(-w * 0.5, -h * 0.5, w * 0.5, h * 0.5);
    bodyGrad.addColorStop(0, bodyTop);
    bodyGrad.addColorStop(0.52, bodyMid);
    bodyGrad.addColorStop(1, bodyBot);

    // Arched top lid + sturdy lower box body
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, -h * 0.14);
    ctx.quadraticCurveTo(0, -h * 0.72, w * 0.5, -h * 0.14);
    ctx.lineTo(w * 0.5, h * 0.42);
    ctx.quadraticCurveTo(w * 0.5, h * 0.52, w * 0.36, h * 0.52);
    ctx.lineTo(-w * 0.36, h * 0.52);
    ctx.quadraticCurveTo(-w * 0.5, h * 0.52, -w * 0.5, h * 0.42);
    ctx.closePath();
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.strokeStyle = '#1b1218';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Metallic iron corner brackets & vertical straps
    const strapGrad = ctx.createLinearGradient(-w * 0.5, -h * 0.5, w * 0.5, h * 0.5);
    strapGrad.addColorStop(0, theme.metalHighlight);
    strapGrad.addColorStop(0.5, theme.metalMid);
    strapGrad.addColorStop(1, theme.metalDark);
    ctx.fillStyle = strapGrad;
    ctx.fillRect(-w * 0.36, -h * 0.38, 3.4, h * 0.88);
    ctx.fillRect(w * 0.36 - 3.4, -h * 0.38, 3.4, h * 0.88);

    // Top-left arched lid specular sheen
    ctx.beginPath();
    ctx.moveTo(-w * 0.4, -h * 0.22);
    ctx.quadraticCurveTo(-w * 0.08, -h * 0.54, w * 0.28, -h * 0.3);
    ctx.strokeStyle = 'rgba(255, 250, 236, 0.52)';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Recessed corner rivets (antique bronze on Table 4)
    const rivet = getTableRivetColors(theme);
    drawMetalRivet(ctx, -w * 0.36 + 1.7, h * 0.36, 1.35, rivet.light, rivet.dark, rivet.highlight);
    drawMetalRivet(ctx, w * 0.36 - 1.7, h * 0.36, 1.35, rivet.light, rivet.dark, rivet.highlight);
  }

  // Progressive glowing golden light seeping from lid seam (intensifies 3 -> 2 -> 1)
  const seamAlpha = 0.32 + brokenRatio * 0.62 + pulse * 0.25;
  ctx.beginPath();
  ctx.moveTo(-w * 0.46, -1.0);
  ctx.lineTo(w * 0.46, -1.0);
  ctx.strokeStyle = `rgba(255, 214, 102, ${Math.min(1, seamAlpha).toFixed(3)})`;
  ctx.lineWidth = 1.5 + brokenRatio * 1.4;
  ctx.lineCap = 'round';
  ctx.stroke();
  if (brokenRatio > 0.2) {
    ctx.beginPath();
    ctx.moveTo(-w * 0.34, -1.0);
    ctx.lineTo(w * 0.34, -1.0);
    ctx.strokeStyle = `rgba(255, 254, 240, ${(brokenRatio * 0.85).toFixed(3)})`;
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }

  // 3 physical crossed metallic chains + lock clasp (disappear one-by-one as locks drop 3 -> 2 -> 1)
  const chainCol = tableNumber === 4 ? '#8a92a0' : theme.metalMid;
  const chainHi = tableNumber === 4 ? '#e6d3b3' : theme.metalHighlight;
  if (locks >= 3) {
    // Diagonal chain #3 (top-right to bottom-left)
    drawChainSegment(ctx, w * 0.46, -h * 0.34, -w * 0.46, h * 0.44, chainCol, chainHi);
  }
  if (locks >= 2) {
    // Diagonal chain #2 (top-left to bottom-right)
    drawChainSegment(ctx, -w * 0.46, -h * 0.34, w * 0.46, h * 0.44, chainCol, chainHi);
  }
  if (locks >= 1) {
    // Central vertical binding chain #1 + golden lock clasp
    drawChainSegment(ctx, 0, -h * 0.44, 0, h * 0.48, chainCol, chainHi);
    const claspGrad = ctx.createLinearGradient(-4, -4, 4, 4);
    claspGrad.addColorStop(0, '#fff5c4');
    claspGrad.addColorStop(0.5, '#ffbe55');
    claspGrad.addColorStop(1, '#9c5812');
    ctx.beginPath();
    ctx.roundRect(-3.8, -3.6, 7.6, 6.8, 1.8);
    ctx.fillStyle = claspGrad;
    ctx.fill();
    ctx.strokeStyle = '#3b1e06';
    ctx.lineWidth = 1.0;
    ctx.stroke();
    // Keyhole slot
    ctx.beginPath();
    ctx.arc(0, -0.4, 1.15, 0, Math.PI * 2);
    ctx.fillStyle = '#241208';
    ctx.fill();
  }

  if (pulse > 0.12) {
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.16, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba('#fff4cc', pulse * 0.82);
    ctx.lineWidth = 2.2;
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
      (sparkPhase - 0.35) * 1.25,
    );
  }

  ctx.restore();

  drawGimmickTag(ctx, x, y + r + 10, '封印宝箱', 'loot', auraColor);
}

/**
 * Renders Table 1's Spore Geyser (r=22 pure upward force field: 4s charging / 3s erupting)
 * as an antique-bronze perforated metallic vent grate with scalloped mushroom-gill nozzle rim,
 * emerald breathing glow through grate pores while charging, and smooth rising spore airflow arcs.
 * Zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderSporeGeyser(
  ctx: CanvasRenderingContext2D,
  vis: MechanicVisualState,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  smoothedGlow?: number,
): void {
  const theme = getTableArtTheme(1);
  const { x, y, radius: r } = vis;
  const erupting = vis.phase === 'erupting' || vis.lit;
  const prog = Math.max(0, Math.min(1, vis.phaseProgress ?? 0));
  const breathe = 0.5 + 0.5 * Math.sin(elapsedSeconds * (erupting ? 10 : 3.8));
  const glowLvl =
    smoothedGlow !== undefined ? Math.max(smoothedGlow, erupting ? 0.9 : prog * 0.6) : prog;

  if (erupting || glowLvl > 0.12) {
    drawAdditiveGlow(
      ctx,
      glowCache,
      x,
      y,
      '#5bd1a4',
      r * (erupting ? 2.35 : 1.75),
      erupting ? 0.34 + breathe * 0.16 : 0.08 + glowLvl * 0.24,
    );
  }

  // Deep recessed antique-bronze vent shaft
  drawRecessedWell(ctx, {
    x,
    y,
    radius: r - 1.5,
    rimLight: erupting ? '#f5dfb2' : theme.metalLight,
    rimDark: theme.metalDark,
    glowColor: '#5bd1a4',
    glowAlpha: erupting ? 0.9 : 0.22 + prog * 0.38,
    swirlAngle: elapsedSeconds * (erupting ? 2.6 : 0.55),
    swirlArms: erupting ? 4 : 3,
  });

  ctx.save();
  ctx.translate(x, y);

  // Scalloped mushroom-gill nozzle ring & perforated antique-bronze vent grate bars
  const grateR = r - 5.2;
  ctx.save();
  // Dark inner recess shadow under gill nozzle
  ctx.beginPath();
  ctx.arc(1.1, 1.5, grateR + 1.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(6, 12, 9, 0.52)';
  ctx.fill();

  // Crossed bronze perforated grate bars + inner ring with top-left catch highlight
  ctx.strokeStyle = theme.metalDark;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 4;
    ctx.moveTo(-Math.cos(a) * grateR, -Math.sin(a) * grateR);
    ctx.lineTo(Math.cos(a) * grateR, Math.sin(a) * grateR);
  }
  ctx.stroke();

  ctx.strokeStyle = erupting ? theme.metalHighlight : theme.metalLight;
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.arc(0, 0, grateR * 0.68, 0, Math.PI * 2);
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 4;
    ctx.moveTo(-Math.cos(a) * (grateR - 1), -Math.sin(a) * (grateR - 1) - 0.35);
    ctx.lineTo(Math.cos(a) * (grateR - 1), Math.sin(a) * (grateR - 1) - 0.35);
  }
  ctx.stroke();

  // Scalloped umbrella mushroom-gill center nozzle cap with radial gill pleats
  const capGrad = ctx.createRadialGradient(-2.2, -2.4, 0.8, 0, 0, 7.2);
  capGrad.addColorStop(0, erupting ? '#e8fff6' : '#c9f5dc');
  capGrad.addColorStop(0.55, erupting ? '#5bd1a4' : '#3a8c68');
  capGrad.addColorStop(1, '#183d2e');
  ctx.beginPath();
  ctx.arc(0, 0, 6.4, 0, Math.PI * 2);
  ctx.fillStyle = capGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(18, 46, 34, 0.56)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  for (let g = 0; g < 8; g += 1) {
    const ga = (g * Math.PI) / 4;
    ctx.moveTo(Math.cos(ga) * 1.8, Math.sin(ga) * 1.8);
    ctx.lineTo(Math.cos(ga) * 6.0, Math.sin(ga) * 6.0);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 6.4, 0, Math.PI * 2);
  ctx.strokeStyle = theme.metalLight;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();

  // 6 recessed glowing bioluminescent grate pores around the nozzle (pulse gently during charge)
  const poreAlpha = erupting ? 0.92 : 0.25 + prog * 0.55 + breathe * 0.16;
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3 + Math.PI / 6;
    const px = Math.cos(a) * (r * 0.52);
    const py = Math.sin(a) * (r * 0.52);
    const pr = erupting ? 2.4 : 1.7 + prog * 0.85;
    ctx.beginPath();
    ctx.arc(px, py, pr + 0.8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(6, 12, 9, 0.82)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(erupting ? '#d8ffea' : '#5bd1a4', Math.min(1, poreAlpha));
    ctx.fill();
  }

  // Moss cushions & 4 bronze dome rivets on the outer collar
  for (let i = 0; i < SPORE_MOSS_SPOTS.length; i += 1) {
    const m = SPORE_MOSS_SPOTS[i]!;
    ctx.save();
    ctx.rotate(m.a);
    ctx.translate(r + 0.4, 0);
    ctx.beginPath();
    ctx.ellipse(0, 0, m.ry, m.rx, 0, 0, Math.PI * 2);
    ctx.fillStyle = erupting ? '#63c987' : '#3d7d57';
    ctx.fill();
    ctx.restore();
  }
  for (let i = 0; i < 4; i += 1) {
    const a = Math.PI * 0.25 + i * Math.PI * 0.5;
    drawMetalRivet(
      ctx,
      Math.cos(a) * (r + 0.8),
      Math.sin(a) * (r + 0.8),
      1.8,
      theme.metalLight,
      theme.metalDark,
      theme.metalHighlight,
    );
  }

  // Solid recessed phase-timer arc
  drawSolidProgressArc(
    ctx,
    0,
    0,
    r - 3.3,
    erupting ? 1 - prog : prog,
    erupting ? '#d8ffea' : prog > 0.7 ? '#ffbe55' : '#5bd1a4',
    2.1,
    'rgba(8, 12, 10, 0.74)',
  );

  // Rising translucent spore airflow arcs (full updraft during eruption, gentle wisps during late charge)
  if (erupting || prog > 0.45) {
    const wispScale = erupting ? 1 : (prog - 0.45) / 0.55;
    const streamCount = erupting ? 3 : 2;
    ctx.lineCap = 'round';
    for (let i = 0; i < streamCount; i += 1) {
      const cycle = (elapsedSeconds * (erupting ? 2.5 : 1.4) + i * (1 / streamCount)) % 1;
      const laneX = streamCount === 3 ? (i - 1) * 7.2 : i === 0 ? -5.0 : 5.0;
      const baseY = r * 0.48 - cycle * r * (erupting ? 1.45 : 0.95);
      const alpha = Math.sin(cycle * Math.PI) * (erupting ? 1 : 0.42 * wispScale);
      const sway = Math.sin(elapsedSeconds * 6 + i * 2.1) * 2.6;

      ctx.strokeStyle = hexToRgba('#c6ffe4', alpha * 0.78);
      ctx.lineWidth = erupting ? 1.75 : 1.25;
      ctx.beginPath();
      ctx.moveTo(laneX - 2.0, baseY + 7.5);
      ctx.quadraticCurveTo(laneX + sway, baseY + 1.5, laneX + 1.2, baseY - 6.5);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(laneX + sway * 0.7, baseY - 3.5, erupting ? 1.85 : 1.3, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba('#e8fff6', alpha * 0.9);
      ctx.fill();
    }
  }

  ctx.restore();

  drawGimmickTag(ctx, x, y + r + 8.5, '喷口↑', erupting ? 'buff' : 'muted', '#5bd1a4');
}

/**
 * Renders Table 2's Crystal Resonance Prism (r=13 solid faceted crystal pillar core + soft halo +
 * 3 orbiting prismatic glints). Zero aiming ray, zero shadowBlur, zero setLineDash.
 */
export function renderPrismTurret(
  ctx: CanvasRenderingContext2D,
  vis: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  elapsedSeconds = 0,
  smoothedGlow?: number,
): void {
  const theme = getTableArtTheme(2);
  const { x, y, radius: r, pulse } = vis;
  const angle = vis.angle ?? elapsedSeconds * 0.55;
  const jelly = computeBumperJellyScale(pulse, 0.22);
  const breath = 0.5 + 0.5 * Math.sin(elapsedSeconds * 3.1);
  const glowLvl = smoothedGlow !== undefined ? Math.max(smoothedGlow, pulse) : pulse;

  // Ice-blue & prismatic additive bloom (zero shadowBlur)
  drawAdditiveGlow(
    ctx,
    glowCache,
    x,
    y,
    '#6ec8ff',
    r * (2.45 + glowLvl * 0.45),
    0.22 + breath * 0.1 + glowLvl * 0.42,
  );
  if (pulse > 0.08) {
    drawPulseShockRing(ctx, x, y, r + 4 + pulse * 10, '#d8f9ff', pulse * 0.72, 1.9);
  }

  ctx.save();
  ctx.translate(x, y);

  // 1. Brushed titanium mechanical turntable pedestal + 8 fine gear teeth
  drawBeveledMetalBase(ctx, 0, 0, r + 1.1, theme, {
    rivetCount: 4,
    rivetRadius: 1.45,
    rivetOffset: r + 0.2,
    lit: glowLvl > 0.2,
    outerLip: 2.3,
  });

  // Subtle machined turntable degree notches around pedestal perimeter
  ctx.save();
  ctx.rotate(angle * 0.4);
  ctx.strokeStyle = 'rgba(229, 249, 255, 0.34)';
  ctx.lineWidth = 1.0;
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (r + 1.0), Math.sin(a) * (r + 1.0));
    ctx.lineTo(Math.cos(a) * (r + 3.0), Math.sin(a) * (r + 3.0));
    ctx.stroke();
  }
  ctx.restore();

  // 2. Bottom-right contact shadow beneath raised crystal pillar
  ctx.beginPath();
  ctx.ellipse(SHADOW_OFFSET_X, SHADOW_OFFSET_Y, r * 0.96, r * 0.88, 0, 0, Math.PI * 2);
  ctx.fillStyle = SHADOW_COLOR;
  ctx.fill();

  ctx.scale(jelly.sx, jelly.sy);

  // 3. Rotating 6-sided faceted crystal pillar with dynamic top-left 35° light reflection per facet (zero heap alloc)
  ctx.save();
  ctx.rotate(angle);

  const hexR = r - 0.5;
  for (let i = 0; i < 6; i += 1) {
    const next = (i + 1) % 6;
    const ax = HEX_UNIT_COS[i]! * hexR;
    const ay = HEX_UNIT_SIN[i]! * hexR;
    const bx = HEX_UNIT_COS[next]! * hexR;
    const by = HEX_UNIT_SIN[next]! * hexR;
    const worldFacetAngle = angle + ((i + 0.5) * Math.PI) / 3;
    const ndotl = Math.cos(worldFacetAngle) * LIGHT_DIR_X + Math.sin(worldFacetAngle) * LIGHT_DIR_Y;
    const shade = Math.max(0, Math.min(1, 0.5 + ndotl * 0.55 + glowLvl * 0.32));

    let facetColor = '#1c4d84';
    if (shade > 0.84) facetColor = '#e8fbff';
    else if (shade > 0.68) facetColor = '#a6ebff';
    else if (shade > 0.5) facetColor = '#58c0f5';
    else if (shade > 0.32) facetColor = '#2c7ec4';
    else facetColor = '#173f73';

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.closePath();
    ctx.fillStyle = facetColor;
    ctx.fill();
  }

  // Prismatic dispersion diagonal ridges
  ctx.strokeStyle = 'rgba(255, 190, 232, 0.68)';
  ctx.lineWidth = 1.0;
  for (let i = 0; i < 3; i += 1) {
    const opp = i + 3;
    ctx.beginPath();
    ctx.moveTo(HEX_UNIT_COS[i]! * hexR * 0.86, HEX_UNIT_SIN[i]! * hexR * 0.86);
    ctx.lineTo(HEX_UNIT_COS[opp]! * hexR * 0.86, HEX_UNIT_SIN[opp]! * hexR * 0.86);
    ctx.stroke();
  }

  // Frosted crystal bevel edge
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const px = HEX_UNIT_COS[i]! * hexR;
    const py = HEX_UNIT_SIN[i]! * hexR;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.strokeStyle = '#e8faff';
  ctx.lineWidth = 1.4;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 3 orbiting miniature crystal shard glints
  for (let i = 0; i < 3; i += 1) {
    const orbA = (i * Math.PI * 2) / 3 + elapsedSeconds * 1.1;
    const orbR = r + 5.2 + Math.sin(elapsedSeconds * 3.5 + i * 2) * 1.1;
    ctx.save();
    ctx.translate(Math.cos(orbA) * orbR, Math.sin(orbA) * orbR);
    ctx.rotate(orbA + Math.PI * 0.5);
    ctx.beginPath();
    ctx.moveTo(0, -2.6);
    ctx.lineTo(1.7, 0);
    ctx.lineTo(0, 2.6);
    ctx.lineTo(-1.7, 0);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? '#d6f7ff' : '#ffd1ea';
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Center luminous hexagonal crystal crown table facet (rotates with prism)
  ctx.save();
  ctx.rotate(angle);
  const gemGrad = ctx.createLinearGradient(-4.5, -4.5, 4.5, 4.5);
  gemGrad.addColorStop(0, '#ffffff');
  gemGrad.addColorStop(0.5, '#b6f0ff');
  gemGrad.addColorStop(1, '#2b78bd');
  traceRegularPolygon(ctx, 6, 5.2, 0);
  ctx.fillStyle = gemGrad;
  ctx.fill();
  ctx.strokeStyle = '#eefcff';
  ctx.lineWidth = 0.95;
  ctx.stroke();
  ctx.restore();

  ctx.restore();

  drawGimmickTag(ctx, x, y + r + 9, '棱柱', 'buff', '#6ec8ff');
}

/**
 * Renders Table 3's Astral Gravity Well (outer r=56 orbital field + inner r=12 elastic repulsion core)
 * with precessing brass astrolabe graduation ring, 4 cardinal diamond pointers, counter-rotating solid
 * star-arcs (zero setLineDash), deep violet-gold inner swirl, and reflective mithril star-jewel core.
 * Zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderGravityWell(
  ctx: CanvasRenderingContext2D,
  vis: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  smoothedGlow?: number,
): void {
  const theme = getTableArtTheme(3);
  const { x, y, radius: coreR, pulse } = vis;
  const outerR = vis.outerRadius ?? 56;
  const swirl = vis.angle ?? 0;
  const jelly = computeBumperJellyScale(pulse, 0.24);
  const glowLvl = smoothedGlow !== undefined ? Math.max(smoothedGlow, pulse) : pulse;

  drawAdditiveGlow(ctx, glowCache, x, y, '#c490ff', outerR * 0.96, 0.16 + glowLvl * 0.24);
  if (pulse > 0.08) {
    drawPulseShockRing(ctx, x, y, coreR + 6 + pulse * 18, '#ffe599', pulse * 0.72, 2.0);
  }

  ctx.save();
  ctx.translate(x, y);

  // Deep violet-gold astral warp disc
  const wellGrad = ctx.createRadialGradient(0, 0, coreR, 0, 0, outerR);
  wellGrad.addColorStop(0, 'rgba(196, 144, 255, 0.38)');
  wellGrad.addColorStop(0.42, 'rgba(98, 56, 168, 0.18)');
  wellGrad.addColorStop(0.82, 'rgba(54, 30, 96, 0.08)');
  wellGrad.addColorStop(1, 'rgba(30, 16, 56, 0)');
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.fillStyle = wellGrad;
  ctx.fill();

  // Gently precessing brass astrolabe fine degree rim + 24 graduated ticks + 4 cardinal diamond pointers
  ctx.save();
  ctx.rotate(swirl * 0.12);
  ctx.beginPath();
  ctx.arc(0, 0, outerR - 1.4, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(226, 192, 107, 0.3)';
  ctx.lineWidth = 1.0;
  ctx.stroke();

  for (let i = 0; i < 24; i += 1) {
    const a = (i * Math.PI * 2) / 24;
    const isCard = i % 6 === 0;
    const isMid = i % 2 === 0;
    const innerTick = isCard ? outerR - 7.0 : isMid ? outerR - 4.6 : outerR - 3.1;
    ctx.strokeStyle = isCard
      ? 'rgba(255, 242, 196, 0.58)'
      : isMid
        ? 'rgba(226, 192, 107, 0.36)'
        : 'rgba(226, 192, 107, 0.2)';
    ctx.lineWidth = isCard ? 1.35 : 0.9;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * innerTick, Math.sin(a) * innerTick);
    ctx.lineTo(Math.cos(a) * (outerR - 1.4), Math.sin(a) * (outerR - 1.4));
    ctx.stroke();

    if (isCard) {
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(outerR - 1.2, 0);
      ctx.lineTo(outerR - 4.2, -2.1);
      ctx.lineTo(outerR - 7.2, 0);
      ctx.lineTo(outerR - 4.2, 2.1);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 242, 196, 0.62)';
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();

  // Counter-rotating solid brass & starlight orbital star-arcs via shared primitive
  drawRotatingRuneSegments(
    ctx,
    0,
    0,
    outerR - 5.8,
    3,
    swirl * 0.85,
    0.48,
    'rgba(226, 192, 107, 0.58)',
    1.6,
    '#fff2c4',
    2.0,
  );
  drawRotatingRuneSegments(
    ctx,
    0,
    0,
    outerR * 0.62,
    3,
    -swirl * 1.4,
    0.44,
    'rgba(196, 144, 255, 0.66)',
    1.8,
    '#f0d8ff',
    1.65,
  );

  // Recessed deep violet-gold vortex socket
  drawRecessedWell(ctx, {
    x: 0,
    y: 0,
    radius: coreR + 4.8,
    rimLight: theme.metalLight,
    rimDark: theme.metalDark,
    glowColor: '#c490ff',
    glowAlpha: 0.58 + glowLvl * 0.35,
    swirlAngle: swirl * 1.9,
    swirlArms: 4,
  });

  // Contact shadow beneath raised mithril star core
  ctx.beginPath();
  ctx.ellipse(SHADOW_OFFSET_X, SHADOW_OFFSET_Y, coreR * 1.04, coreR * 0.9, 0, 0, Math.PI * 2);
  ctx.fillStyle = SHADOW_COLOR;
  ctx.fill();

  ctx.scale(jelly.sx, jelly.sy);

  // Gilded antique-brass clamping collar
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

  // Reflective 3D domed mithril star-core lit from top-left 35°
  const domeR = Math.max(4, coreR - 2.1);
  const coreGrad = ctx.createRadialGradient(-domeR * 0.32, -domeR * 0.34, 0.9, 0, 0, domeR);
  coreGrad.addColorStop(0, '#ffffff');
  coreGrad.addColorStop(0.32, glowLvl > 0.2 ? '#fff0bd' : '#e6d8ff');
  coreGrad.addColorStop(0.72, '#6a46ab');
  coreGrad.addColorStop(1, '#231044');
  ctx.beginPath();
  ctx.arc(0, 0, domeR, 0, Math.PI * 2);
  ctx.fillStyle = coreGrad;
  ctx.fill();

  // Top-left crescent specular gloss reflection
  ctx.beginPath();
  ctx.arc(0, 0, domeR - 1.1, Math.PI * 1.08, Math.PI * 1.56);
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.stroke();

  // Sculpted 4-point gilded starlight core crest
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

  drawGimmickTag(ctx, x, y + coreR + 10.5, '引力', 'buff', '#c490ff');
}

/**
 * Renders Table 4's Quenching Forge Anvil (r=14) as a sculpted 2.5D miniature cast-iron horned anvil:
 * - Faceted dark basalt octagonal plinth + bottom-right contact shadow
 * - Classic Left Pointed Horn (牛角尖) + Step + Broad Flat Working Table + Right Flat Heel + Pinched Waist
 * - Brushed carbon-steel (#22252b–#4a4e57) body, top-left silver specular ridge, chamfered dark lip, 2 bronze rivets
 * - 3 recessed quenching lamp slots in waist (0 cold matte / 1 warm ember + center face glow / 2 white-gold pulse + top heat shimmer)
 * - 70–90ms elastic micro-squash recoil, directional top-left white-gold strike flash, and 6 flying molten-gold sparks
 * Zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderForgeAnvil(
  ctx: CanvasRenderingContext2D,
  vis: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  elapsedSeconds = 0,
  smoothedGlow?: number,
  sampleIncandescent?: (id: string, target: number) => number,
): void {
  const theme = getTableArtTheme(4);
  const rivet = getTableRivetColors(theme);
  const { x, y, radius: r, pulse } = vis;
  const heat = Math.max(0, Math.min(3, vis.charge ?? 0));
  const jelly = computeBumperJellyScale(pulse, 0.22);
  // First ~90ms of 250ms pulse (pulse decays at 4/s -> pulse > 0.64) drives crisp elastic recoil & specular strike flash
  const impactSnap = pulse > 0.64 ? Math.min(1, (pulse - 0.64) / 0.36) : 0;
  const slamFlash = heat === 0 && pulse > 0.45 ? Math.min(1, (pulse - 0.45) / 0.55) : 0;
  const highFreq = 0.5 + 0.5 * Math.sin(elapsedSeconds * (heat >= 2 ? 15.5 : 4.2));
  const glowLvl =
    smoothedGlow !== undefined ? Math.max(smoothedGlow, pulse) : Math.min(1, heat / 2.5 + pulse);

  // 1. Heat-scaled additive molten bloom (Glow Sprite Cache 'lighter', zero shadowBlur)
  if (heat > 0 || pulse > 0.06 || glowLvl > 0.08) {
    drawAdditiveGlow(
      ctx,
      glowCache,
      x,
      y,
      heat >= 2 || slamFlash > 0.1 ? '#ff8c2e' : '#d9641e',
      r * (1.85 + heat * 0.32 + pulse * 0.45),
      Math.min(0.68, 0.08 + heat * 0.14 + (heat >= 2 ? highFreq * 0.16 : 0) + pulse * 0.38),
    );
  }
  // Stage 2 anvil-top rising heat shimmer glow (clear "next hit detonates!" telegraph)
  if (heat >= 2 || slamFlash > 0.2) {
    drawAdditiveGlow(
      ctx,
      glowCache,
      x,
      y - r * 0.34,
      '#ffd166',
      r * (1.35 + highFreq * 0.25 + slamFlash * 0.4),
      Math.min(0.66, 0.24 + highFreq * 0.22 + slamFlash * 0.36),
    );
  }
  if (pulse > 0.08 || heat >= 2) {
    drawPulseShockRing(
      ctx,
      x,
      y,
      r + 3.0 + (1 - pulse) * 8.5,
      heat >= 2 || slamFlash > 0.1 ? '#ffd166' : '#ff8c2e',
      Math.max(pulse * 0.72, heat >= 2 ? 0.2 + highFreq * 0.2 : 0),
      heat >= 2 || slamFlash > 0.1 ? 2.1 : 1.6,
    );
  }

  // Grounded bottom-right contact shadow under polygonal basalt plinth (unified top-left 35° light)
  drawContactShadowEllipse(ctx, x, y + 2.8, r * 1.12, r * 0.84, 0.56);

  ctx.save();
  ctx.translate(x, y);

  // 2. Deep volcanic basalt octagonal pedestal + extruded dark side rim
  ctx.save();
  ctx.translate(0.9, 1.35);
  traceRegularPolygon(ctx, 8, r + 0.6, Math.PI / 8);
  ctx.fillStyle = '#090a0d';
  ctx.fill();
  ctx.restore();

  traceRegularPolygon(ctx, 8, r + 0.5, Math.PI / 8);
  const plinthGrad = ctx.createLinearGradient(-r, -r, r, r);
  plinthGrad.addColorStop(0, '#5a606d');
  plinthGrad.addColorStop(0.42, '#313540');
  plinthGrad.addColorStop(1, '#14161c');
  ctx.fillStyle = plinthGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(217, 119, 54, 0.42)';
  ctx.lineWidth = 1.05;
  ctx.stroke();

  // Inner recessed faceted dark basalt slab
  traceRegularPolygon(ctx, 8, r - 1.5, Math.PI / 8);
  const basaltGrad = ctx.createRadialGradient(-r * 0.24, -r * 0.26, 1, 0, 0, r - 1.2);
  basaltGrad.addColorStop(0, '#3a3e48');
  basaltGrad.addColorStop(0.58, '#21242b');
  basaltGrad.addColorStop(1, '#111318');
  ctx.fillStyle = basaltGrad;
  ctx.fill();
  ctx.strokeStyle =
    heat >= 2 || pulse > 0.25 ? 'rgba(255, 168, 76, 0.52)' : 'rgba(156, 164, 180, 0.26)';
  ctx.lineWidth = 0.75;
  ctx.stroke();

  // Top-left crisp basalt plinth chamfer highlight
  ctx.beginPath();
  ctx.arc(0, 0, r + 0.1, Math.PI * 0.96, Math.PI * 1.58);
  ctx.strokeStyle = 'rgba(232, 240, 250, 0.48)';
  ctx.lineWidth = 1.05;
  ctx.lineCap = 'round';
  ctx.stroke();

  // 3. Sculpted 2.5D Cast-Iron Horned Anvil (strictly aligned inside collision radius r)
  ctx.save();
  ctx.translate(0, impactSnap * 1.25);
  ctx.scale(jelly.sx + impactSnap * 0.08, Math.max(0.76, jelly.sy - impactSnap * 0.09));

  // Anvil foot contact shadow cast down-right onto basalt plinth
  ctx.beginPath();
  ctx.ellipse(1.4, r * 0.56, r * 0.74, r * 0.24, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
  ctx.fill();

  // 3a. Extruded cast-iron pinched waist, flared base foot & dark under-table shadow face
  const waistGrad = ctx.createLinearGradient(-r * 0.68, -r * 0.2, r * 0.68, r * 0.64);
  waistGrad.addColorStop(0, '#4e535e');
  waistGrad.addColorStop(0.45, '#30343d');
  waistGrad.addColorStop(0.82, '#1d2026');
  waistGrad.addColorStop(1, '#111318');

  ctx.beginPath();
  ctx.moveTo(-r * 0.9, -r * 0.18); // Under-tip of left horn
  ctx.quadraticCurveTo(-r * 0.56, -r * 0.02, -r * 0.38, r * 0.12); // Horn-to-waist neck
  ctx.quadraticCurveTo(-r * 0.36, r * 0.36, -r * 0.66, r * 0.54); // Concave left waist to flared foot
  ctx.lineTo(-r * 0.68, r * 0.64); // Left foot vertical toe
  ctx.lineTo(r * 0.68, r * 0.64); // Broad base foot bottom
  ctx.lineTo(r * 0.66, r * 0.54); // Right foot vertical toe
  ctx.quadraticCurveTo(r * 0.36, r * 0.36, r * 0.4, r * 0.1); // Concave right waist
  ctx.quadraticCurveTo(r * 0.54, -r * 0.02, r * 0.8, -r * 0.08); // Under right flat heel
  ctx.lineTo(r * 0.84, -r * 0.26);
  ctx.lineTo(-r * 0.58, -r * 0.28);
  ctx.closePath();
  ctx.fillStyle = waistGrad;
  ctx.fill();
  ctx.strokeStyle = '#0c0d11';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Subtle recessed arch bevel at bottom center of anvil foot + dark overhang shadow beneath top platform
  ctx.beginPath();
  ctx.moveTo(-r * 0.26, r * 0.63);
  ctx.quadraticCurveTo(0, r * 0.52, r * 0.26, r * 0.63);
  ctx.strokeStyle = 'rgba(8, 9, 12, 0.85)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-r * 0.62, -r * 0.08);
  ctx.lineTo(r * 0.72, -r * 0.08);
  ctx.strokeStyle = 'rgba(7, 8, 11, 0.72)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // 2 micro antique-bronze rivets (#d97736) anchoring left & right anvil foot flanges
  drawMetalRivet(ctx, -r * 0.52, r * 0.52, 1.35, rivet.light, rivet.dark, rivet.highlight);
  drawMetalRivet(ctx, r * 0.52, r * 0.52, 1.35, rivet.light, rivet.dark, rivet.highlight);

  // 3b. Top Forged Steel Working Platform: tapered LEFT horn + step + flat table + RIGHT heel
  const traceAnvilFace = () => {
    ctx.beginPath();
    ctx.moveTo(-r * 0.96, -r * 0.24); // Sharp pointed left horn (bick) tip
    ctx.quadraticCurveTo(-r * 0.68, -r * 0.45, -r * 0.36, -r * 0.46); // Upper horn curve
    ctx.lineTo(-r * 0.26, -r * 0.52); // Classic anvil step up to working table
    ctx.lineTo(r * 0.78, -r * 0.52); // Broad flat hammering face & right heel
    ctx.lineTo(r * 0.86, -r * 0.24); // Right heel chamfered end
    ctx.lineTo(r * 0.74, -r * 0.14); // Front heel bottom chamfer
    ctx.lineTo(-r * 0.32, -r * 0.14); // Front table lip
    ctx.quadraticCurveTo(-r * 0.66, -r * 0.12, -r * 0.96, -r * 0.24); // Lower horn edge
    ctx.closePath();
  };

  // Brushed carbon-steel base gradient (stays carbon-steel dominant, heats cleanly by stage)
  const faceGrad = ctx.createLinearGradient(-r * 0.92, -r * 0.54, r * 0.82, -r * 0.1);
  if (heat >= 2) {
    faceGrad.addColorStop(0, '#c8ced8');
    faceGrad.addColorStop(0.32, '#8b6856');
    faceGrad.addColorStop(0.7, '#4a4042');
    faceGrad.addColorStop(1, '#22252b');
  } else if (heat === 1) {
    faceGrad.addColorStop(0, '#a6adb9');
    faceGrad.addColorStop(0.45, '#59555c');
    faceGrad.addColorStop(1, '#24272f');
  } else {
    faceGrad.addColorStop(0, '#969eab');
    faceGrad.addColorStop(0.46, '#4a4e57');
    faceGrad.addColorStop(1, '#22252b');
  }

  traceAnvilFace();
  ctx.fillStyle = faceGrad;
  ctx.fill();

  // Clipped surface craft inside anvil working table: brushed steel lines, localized quenching heat & impact flash
  ctx.save();
  traceAnvilFace();
  ctx.clip();

  // Fine brushed carbon-steel machining sheen lines
  ctx.strokeStyle = 'rgba(235, 242, 252, 0.16)';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.moveTo(-r * 0.26, -r * 0.4);
  ctx.lineTo(r * 0.72, -r * 0.4);
  ctx.moveTo(-r * 0.3, -r * 0.27);
  ctx.lineTo(r * 0.76, -r * 0.27);
  ctx.stroke();

  // Localized heat core on anvil center sweet-spot (heat 1: dull furnace ember; heat 2: incandescent molten gold)
  if (heat >= 1 || slamFlash > 0.1) {
    const coreR = heat >= 2 || slamFlash > 0.1 ? r * 0.62 : r * 0.44;
    const heatGrad = ctx.createRadialGradient(r * 0.08, -r * 0.33, 0.8, r * 0.08, -r * 0.33, coreR);
    if (heat >= 2 || slamFlash > 0.1) {
      const a = Math.min(0.95, 0.68 + highFreq * 0.24 + slamFlash * 0.3);
      heatGrad.addColorStop(0, `rgba(255, 252, 232, ${a.toFixed(3)})`);
      heatGrad.addColorStop(0.38, `rgba(255, 209, 102, ${(a * 0.92).toFixed(3)})`);
      heatGrad.addColorStop(0.76, `rgba(255, 140, 46, ${(a * 0.66).toFixed(3)})`);
      heatGrad.addColorStop(1, 'rgba(255, 140, 46, 0)');
    } else {
      // Stage 1: warm dull furnace-amber residual glow (explicitly orange-amber, never monster crimson)
      heatGrad.addColorStop(0, 'rgba(255, 162, 72, 0.74)');
      heatGrad.addColorStop(0.5, 'rgba(217, 94, 34, 0.48)');
      heatGrad.addColorStop(1, 'rgba(130, 42, 16, 0)');
    }
    ctx.fillStyle = heatGrad;
    ctx.fillRect(-r, -r * 0.6, r * 2, r * 0.6);
  }

  // 70–90ms directional top-left bright white-gold impact strike flash on ball hit
  if (impactSnap > 0.02) {
    const flashGrad = ctx.createLinearGradient(-r * 0.95, -r * 0.56, r * 0.45, -r * 0.1);
    flashGrad.addColorStop(0, `rgba(255, 254, 245, ${(impactSnap * 0.92).toFixed(3)})`);
    flashGrad.addColorStop(0.45, `rgba(255, 224, 142, ${(impactSnap * 0.62).toFixed(3)})`);
    flashGrad.addColorStop(1, 'rgba(255, 140, 46, 0)');
    ctx.fillStyle = flashGrad;
    ctx.fillRect(-r, -r * 0.6, r * 2, r * 0.6);
  }
  ctx.restore();

  // Outer forged table border + subtle dark chamfer bottom edge
  traceAnvilFace();
  ctx.strokeStyle =
    heat >= 2 || pulse > 0.25 ? 'rgba(255, 209, 102, 0.85)' : 'rgba(217, 119, 54, 0.65)';
  ctx.lineWidth = 1.05;
  ctx.stroke();

  // Bottom-right dark bevel chamfer along working face front lip
  ctx.beginPath();
  ctx.moveTo(-r * 0.32, -r * 0.15);
  ctx.lineTo(r * 0.74, -r * 0.15);
  ctx.lineTo(r * 0.85, -r * 0.25);
  ctx.strokeStyle = 'rgba(10, 11, 15, 0.82)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Crisp top-left bright silver highlight ridge along horn & working table (35° key light)
  ctx.beginPath();
  ctx.moveTo(-r * 0.86, -r * 0.27);
  ctx.quadraticCurveTo(-r * 0.62, -r * 0.41, -r * 0.35, -r * 0.42);
  ctx.lineTo(-r * 0.25, -r * 0.47);
  ctx.lineTo(r * 0.72, -r * 0.47);
  ctx.strokeStyle =
    heat >= 2 || impactSnap > 0.1 ? 'rgba(255, 253, 238, 0.94)' : 'rgba(238, 244, 252, 0.82)';
  ctx.lineWidth = 1.25;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Hardy-hole square recess & micro round pritchel hole on right flat heel
  ctx.fillStyle = '#111318';
  ctx.fillRect(r * 0.42, -r * 0.39, 2.5, 2.1);
  ctx.beginPath();
  ctx.arc(r * 0.66, -r * 0.31, 0.85, 0, Math.PI * 2);
  ctx.fill();

  // 4. Three recessed quenching lamp slots embedded in anvil waist (0 cold matte / 1 warm orange-red / 2 incandescent gold)
  for (let i = 0; i < 3; i += 1) {
    const sx = (i - 1) * 5.0;
    const sy = r * 0.23;
    const isLit = i < heat;
    const rawSlot =
      slamFlash > 0.1 ? 0.95 : isLit ? (heat >= 2 ? 0.76 + highFreq * 0.24 : 0.88) : 0;
    const slotLvl = sampleIncandescent ? sampleIncandescent(`anvil-slot-${i}`, rawSlot) : rawSlot;

    // Dark recessed steel housing frame
    ctx.beginPath();
    ctx.roundRect(sx - 2.15, sy - 1.85, 4.3, 3.7, 1.0);
    ctx.fillStyle = '#0c0d12';
    ctx.fill();

    // Inner frosted dark matte carbon-steel lens (cold state)
    ctx.beginPath();
    ctx.roundRect(sx - 1.6, sy - 1.3, 3.2, 2.6, 0.75);
    ctx.fillStyle = '#252932';
    ctx.fill();

    // Lit incandescent quench lens fill
    if (slotLvl > 0.06) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, slotLvl);
      const qGrad = ctx.createRadialGradient(sx - 0.3, sy - 0.3, 0.2, sx, sy, 2.0);
      if (heat >= 2 || slamFlash > 0.1) {
        qGrad.addColorStop(0, '#fffef2');
        qGrad.addColorStop(0.5, '#ffd166');
        qGrad.addColorStop(1, '#ff8c2e');
      } else {
        qGrad.addColorStop(0, '#ffd494');
        qGrad.addColorStop(0.48, '#f06a24');
        qGrad.addColorStop(1, '#85280d');
      }
      ctx.fillStyle = qGrad;
      ctx.fill();
      ctx.restore();
    }

    // Crisp recessed lens bezel border & diagonal top-left acrylic glass sheen
    ctx.strokeStyle =
      slotLvl > 0.25
        ? hexToRgba(heat >= 2 || slamFlash > 0.1 ? '#fff7d4' : '#ff9842', 0.4 + slotLvl * 0.55)
        : 'rgba(217, 119, 54, 0.42)';
    ctx.lineWidth = 0.65;
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 252, 240, ${(0.12 + slotLvl * 0.38).toFixed(3)})`;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(sx - 1.15, sy - 0.7);
    ctx.lineTo(sx + 0.35, sy - 0.7);
    ctx.stroke();
  }

  // 5. Impact burst: 6 crisp molten-gold flying iron sparks on ball hit
  if (pulse > 0.08) {
    const sp = Math.min(1, pulse);
    ctx.lineCap = 'round';
    for (let s = 0; s < 6; s += 1) {
      const a = -Math.PI * 0.92 + (s * Math.PI * 0.84) / 5;
      const d0 = r * 0.44 + (1 - sp) * 8.5 + (s % 2) * 1.6;
      const d1 = d0 + 4.4 + sp * 5.6;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * d0, -r * 0.32 + Math.sin(a) * d0);
      ctx.lineTo(Math.cos(a) * d1, -r * 0.32 + Math.sin(a) * d1);
      ctx.strokeStyle = hexToRgba(
        s % 3 === 0 ? '#fff9dc' : s % 2 === 0 ? '#ffd166' : '#ff8c2e',
        sp * 0.95,
      );
      ctx.lineWidth = s % 2 === 0 ? 1.65 : 1.15;
      ctx.stroke();
    }
  }

  // 6. Stage 2 incandescent rising sparks along working face ("next hit detonates!")
  if (heat >= 2 || pulse > 0.25) {
    for (let s = 0; s < 3; s += 1) {
      const cyc = (elapsedSeconds * 2.7 + s * 0.333) % 1;
      const sx = (s - 1) * 7.8 + Math.sin(cyc * Math.PI * 2 + s) * 2.2;
      const sy = -r * 0.42 - cyc * 11.5;
      const sa = Math.sin(cyc * Math.PI);
      ctx.beginPath();
      ctx.arc(sx, sy, 1.45 * (1 - cyc * 0.35), 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(s === 1 ? '#fff8da' : '#ffd166', sa * 0.95);
      ctx.fill();
    }
  }

  ctx.restore();
  ctx.restore();

  drawGimmickTag(
    ctx,
    x,
    y + r + 10.5,
    heat >= 2 ? '铁砧 满热!' : heat === 1 ? '铁砧 1/3' : '铁砧',
    heat >= 2 ? 'loot' : heat > 0 ? 'buff' : 'muted',
    heat >= 2 ? '#ffd166' : '#ff8c2e',
  );
}

/**
 * Renders the zero-collider timed Capture Window rune circle (active 9.0s countdown + capture shockwave).
 * Uses dark charcoal backing + solid rotating rune arcs + shrinking countdown arc + inward corner markers
 * + pre-baked additive Glow Sprite (`lighter`). Strictly zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function renderCaptureWindow(
  ctx: CanvasRenderingContext2D,
  captureWindow: SimCaptureWindow,
  elapsedSeconds: number,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber = 1,
): void {
  // 1. Lightweight concentric capture shockwave ring immediately after a successful zone capture
  if (captureWindow.justCapturedAnim > 0) {
    const progress = 1 - Math.max(0, Math.min(1, captureWindow.justCapturedAnim / 0.8));
    const waveR = captureWindow.radius + progress * 44;
    const waveAlpha = (1 - progress) * 0.92;
    const { x: cx, y: cy } = captureWindow.lastCapturedPos;
    drawAdditiveGlow(ctx, glowCache, cx, cy, '#ffd166', waveR * 1.4, waveAlpha * 0.36);
    drawPulseShockRing(ctx, cx, cy, waveR, '#ffd166', waveAlpha, 3.0);
    drawPulseShockRing(ctx, cx, cy, Math.max(6, waveR * 0.72), '#ff7eb6', waveAlpha * 0.8, 1.8);
  }

  if (!captureWindow.active) return;

  const { x, y } = captureWindow.pos;
  const r = captureWindow.radius;
  const ratio =
    captureWindow.maxDuration > 0
      ? Math.max(0, Math.min(1, captureWindow.timer / captureWindow.maxDuration))
      : 0;
  const urgent = captureWindow.timer <= 2.5;
  const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * (urgent ? 11 : 5.4));

  const glowColor = tableNumber === 4 ? '#5ef2c8' : '#ff7eb6';
  const outerRuneColor = urgent ? '#ff7b6b' : '#ffd166';
  const innerRuneColor = tableNumber === 4 ? '#6ef7d2' : '#ff99c8';
  const countdownColor = urgent ? '#ff6b6b' : tableNumber === 4 ? '#5ef2c8' : '#ffd166';

  ctx.save();

  // 2. Soft pre-baked additive Glow Sprite breathing (`lighter`)
  drawAdditiveGlow(ctx, glowCache, x, y, glowColor, r * 2.15, 0.22 + pulse * 0.14);

  // 3. Deep charcoal contrast backing ring so the capture rune pops even over Table 4 molten accents
  ctx.beginPath();
  ctx.arc(x, y, r + 1.5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(16, 12, 20, 0.82)';
  ctx.lineWidth = 8.5;
  ctx.stroke();

  // Subtle dark center disc veil for high contrast
  ctx.beginPath();
  ctx.arc(x, y, r - 3, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(18, 14, 24, ${(0.22 + pulse * 0.08).toFixed(3)})`;
  ctx.fill();

  // 4. Dual solid counter-rotating capture rune rings (solid arc segments, zero setLineDash)
  drawRotatingRuneSegments(
    ctx,
    x,
    y,
    r + 1.5,
    6,
    0.58,
    -elapsedSeconds * 1.45,
    hexToRgba(outerRuneColor, 0.94),
    2.4,
  );
  drawRotatingRuneSegments(
    ctx,
    x,
    y,
    r - 5.5,
    4,
    0.66,
    elapsedSeconds * 2.1,
    hexToRgba(innerRuneColor, 0.86),
    1.8,
  );

  // 5. Solid shrinking countdown progress arc
  drawSolidProgressArc(ctx, x, y, r + 6.2, ratio, countdownColor, 3.2);

  // 6. 4 inward-pulsing targeting corner chevrons at diagonals (45° / 135° / 225° / 315°)
  const chevronOffset = r + 11.5 - pulse * 4.5;
  ctx.strokeStyle = hexToRgba(outerRuneColor, 0.95);
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 4; i += 1) {
    const a = Math.PI * 0.25 + (i * Math.PI) / 2;
    const tipX = x + Math.cos(a) * (chevronOffset - 4.2);
    const tipY = y + Math.sin(a) * (chevronOffset - 4.2);
    const baseX = x + Math.cos(a) * (chevronOffset + 1.4);
    const baseY = y + Math.sin(a) * (chevronOffset + 1.4);
    const perpX = -Math.sin(a) * 4.4;
    const perpY = Math.cos(a) * 4.4;
    ctx.beginPath();
    ctx.moveTo(baseX + perpX, baseY + perpY);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(baseX - perpX, baseY - perpY);
    ctx.stroke();
  }

  ctx.restore();

  const secLabel = Math.max(1, Math.ceil(captureWindow.timer));
  drawGimmickTag(
    ctx,
    x,
    y + r + 14.5,
    `捕获阵 ${secLabel}s`,
    urgent ? 'trap-urgent' : 'loot',
    countdownColor,
  );
}
