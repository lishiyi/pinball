import type { TableNumber } from '../../data/biomes';
import {
  getTableArtTheme,
  hexToRgba,
  SHADOW_OFFSET_X,
  SHADOW_OFFSET_Y,
  type TableArtTheme,
} from './playfieldInserts';

export type MiniatureTier = 'normal' | 'elite' | 'boss';
export type SculptedBodyShape = 'sphere' | 'gem' | 'octagon' | 'capsule';
export type EyeExpressionState = 'idle' | 'charging' | 'hit' | 'frozen' | 'broken';

export interface MiniaturePedestalOptions {
  readonly tier?: MiniatureTier;
  readonly accentColor?: string;
  readonly ringPulse?: number;
}

export interface SculptedBodyOptions {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly color: string;
  readonly accentColor?: string;
  readonly theme: TableArtTheme;
  readonly shape?: SculptedBodyShape;
  readonly scaleX?: number;
  readonly scaleY?: number;
  readonly outlineColor?: string;
  readonly glossAlpha?: number;
}

export interface ExpressiveEyesOptions {
  readonly x: number;
  readonly y: number;
  readonly spacing: number;
  readonly radius: number;
  readonly state: EyeExpressionState;
  readonly elapsedSeconds: number;
  readonly phaseOffset?: number;
  readonly chargeGlowColor?: string;
  readonly fierce?: boolean;
}

export interface ContrastArcGaugeOptions {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly progress: number;
  readonly lineWidth?: number;
  readonly activeColor?: string;
  readonly cutFromProgress?: number;
  readonly cutAlpha?: number;
  readonly inactiveDeck?: boolean;
  readonly frozen?: boolean;
  readonly dangerPulse?: number;
}

function parseHexRgb(hex: string): [number, number, number] {
  if (!hex.startsWith('#') || (hex.length !== 7 && hex.length !== 4)) {
    return [255, 255, 255];
  }
  if (hex.length === 7) {
    return [
      Number.parseInt(hex.slice(1, 3), 16),
      Number.parseInt(hex.slice(3, 5), 16),
      Number.parseInt(hex.slice(5, 7), 16),
    ];
  }
  return [
    Number.parseInt(hex[1]! + hex[1]!, 16),
    Number.parseInt(hex[2]! + hex[2]!, 16),
    Number.parseInt(hex[3]! + hex[3]!, 16),
  ];
}

export function mixHexColors(hexA: string, hexB: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const [ar, ag, ab] = parseHexRgb(hexA);
  const [br, bg, bb] = parseHexRgb(hexB);
  const r = Math.round(ar + (br - ar) * clamped);
  const g = Math.round(ag + (bg - ag) * clamped);
  const b = Math.round(ab + (bb - ab) * clamped);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Smoothly maps charge progress [0..1] from amber (#ffd166) -> alert orange (#ff8c2e) -> danger red (#ff3b4e).
 */
export function getChargeGaugeColor(progress: number): string {
  const p = Math.max(0, Math.min(1, progress));
  if (p < 0.5) {
    return mixHexColors('#ffd166', '#ff8c2e', p / 0.5);
  }
  if (p < 0.72) {
    return mixHexColors('#ff8c2e', '#ff3b4e', (p - 0.5) / 0.22);
  }
  return '#ff3b4e';
}

/**
 * Draws a grounded miniature figurine plinth with deep charcoal base lip, bottom-right contact shadow,
 * and a 4-table themed metallic rim so every unit separates cleanly from both Route A & Route B playfields.
 */
export function drawMiniaturePedestal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  themeOrTable: TableArtTheme | TableNumber,
  options?: MiniaturePedestalOptions,
): void {
  const theme = typeof themeOrTable === 'number' ? getTableArtTheme(themeOrTable) : themeOrTable;
  const tier = options?.tier ?? 'normal';
  const accentColor = options?.accentColor ?? theme.accent;
  const ringPulse = options?.ringPulse ?? 0;

  const baseR = radius * (tier === 'boss' ? 1.04 : tier === 'elite' ? 1.03 : 0.96);
  const rimThickness = tier === 'boss' ? 4.2 : tier === 'elite' ? 3.4 : 2.2;

  ctx.save();
  ctx.translate(x, y);

  // 1. Grounded bottom-right contact shadow (unified top-left 35° light)
  ctx.beginPath();
  ctx.ellipse(
    SHADOW_OFFSET_X * (tier === 'boss' ? 1.2 : 0.95),
    baseR * 0.42 + SHADOW_OFFSET_Y * 0.9,
    baseR * 1.04,
    baseR * 0.62,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = tier === 'boss' ? 'rgba(6, 5, 10, 0.54)' : 'rgba(6, 5, 10, 0.46)';
  ctx.fill();

  // 2. Deep charcoal anti-blend rim collar so miniature never melts into dark or painted backdrops
  ctx.beginPath();
  ctx.arc(0, 1.4, baseR + rimThickness * 0.58, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10, 10, 14, 0.9)';
  ctx.fill();

  // 3. Outer themed beveled metallic pedestal ring
  const metalGrad = ctx.createLinearGradient(-baseR, -baseR, baseR, baseR);
  metalGrad.addColorStop(0, theme.metalHighlight);
  metalGrad.addColorStop(0.38, theme.metalLight);
  metalGrad.addColorStop(0.75, theme.metalDark);
  metalGrad.addColorStop(1, theme.metalShadow);

  ctx.beginPath();
  ctx.arc(0, 0.8, baseR + rimThickness * 0.25, 0, Math.PI * 2);
  ctx.fillStyle = metalGrad;
  ctx.fill();
  ctx.lineWidth = 1.0;
  ctx.strokeStyle = 'rgba(10, 8, 16, 0.84)';
  ctx.stroke();

  // 4. Inner recessed dark velvet/slate figurine seat
  const innerR = Math.max(4, baseR - rimThickness * 0.68);
  const seatGrad = ctx.createRadialGradient(-innerR * 0.25, -innerR * 0.25, 1, 0, 0.6, innerR);
  seatGrad.addColorStop(0, 'rgba(34, 28, 44, 0.95)');
  seatGrad.addColorStop(1, 'rgba(10, 9, 16, 0.96)');
  ctx.beginPath();
  ctx.arc(0, 0.8, innerR, 0, Math.PI * 2);
  ctx.fillStyle = seatGrad;
  ctx.fill();

  // 5. Tier-specific engraved ring ornamentation (Elite double-ring / Boss showcase plinth)
  if (tier === 'elite' || tier === 'boss') {
    const notchCount = tier === 'boss' ? 12 : 8;
    const notchR = baseR - rimThickness * 0.2;
    ctx.strokeStyle = hexToRgba(accentColor, 0.58 + ringPulse * 0.3);
    ctx.lineWidth = tier === 'boss' ? 1.4 : 1.15;
    ctx.beginPath();
    ctx.arc(0, 0.8, innerR + 0.8, 0, Math.PI * 2);
    ctx.stroke();

    // Engraved metallic radial notches / rivets around the bezel
    const rivetCount = tier === 'boss' ? 6 : 4;
    for (let i = 0; i < notchCount; i += 1) {
      const a = (i * Math.PI * 2) / notchCount;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (innerR + 0.5), 0.8 + Math.sin(a) * (innerR + 0.5));
      ctx.lineTo(Math.cos(a) * (notchR + 1.4), 0.8 + Math.sin(a) * (notchR + 1.4));
      ctx.strokeStyle = 'rgba(12, 10, 18, 0.65)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
    for (let i = 0; i < rivetCount; i += 1) {
      const a = Math.PI / 4 + (i * Math.PI * 2) / rivetCount;
      const rx = Math.cos(a) * (baseR - 0.3);
      const ry = 0.8 + Math.sin(a) * (baseR - 0.3);
      ctx.beginPath();
      ctx.arc(rx, ry, tier === 'boss' ? 1.85 : 1.45, 0, Math.PI * 2);
      ctx.fillStyle = theme.tableNumber === 4 ? '#ffd166' : theme.metalHighlight;
      ctx.fill();
      ctx.lineWidth = 0.65;
      ctx.strokeStyle = 'rgba(10, 8, 16, 0.8)';
      ctx.stroke();
    }
  }

  // 6. Crisp top-left 35° specular catch-light on metallic pedestal lip
  ctx.beginPath();
  ctx.arc(0, 0.8, baseR + rimThickness * 0.12, Math.PI * 0.95, Math.PI * 1.6);
  ctx.lineWidth = 1.1;
  ctx.lineCap = 'round';
  ctx.strokeStyle =
    theme.tableNumber === 4 ? 'rgba(255, 209, 102, 0.58)' : 'rgba(255, 252, 242, 0.62)';
  ctx.stroke();

  ctx.restore();
}

function traceSculptedPath(
  ctx: CanvasRenderingContext2D,
  shape: SculptedBodyShape,
  r: number,
): void {
  ctx.beginPath();
  if (shape === 'gem') {
    for (let i = 0; i < 6; i += 1) {
      const a = -Math.PI / 2 + (i * Math.PI) / 3;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else if (shape === 'octagon') {
    for (let i = 0; i < 8; i += 1) {
      const a = Math.PI / 8 + (i * Math.PI) / 4;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else if (shape === 'capsule') {
    ctx.roundRect(-r * 0.92, -r * 0.82, r * 1.84, r * 1.64, r * 0.55);
  } else {
    ctx.arc(0, 0, r, 0, Math.PI * 2);
  }
}

/**
 * Draws a sculpted miniature figurine body with off-center 35° top-left volume gradient,
 * glazed enamel pane highlight, and bottom-right table-theme ambient bounce rim.
 */
export function drawSculptedBody(
  ctx: CanvasRenderingContext2D,
  options: SculptedBodyOptions,
): void {
  const {
    x,
    y,
    radius,
    color,
    theme,
    shape = 'sphere',
    scaleX = 1,
    scaleY = 1,
    outlineColor = '#1c1226',
    glossAlpha = 0.56,
  } = options;

  ctx.save();
  ctx.translate(x, y);
  if (scaleX !== 1 || scaleY !== 1) {
    ctx.scale(scaleX, scaleY);
  }

  // Off-center radial ceramic/resin volume gradient (light from top-left 35°)
  const litCol = mixHexColors(color, '#ffffff', 0.42);
  const deepCol = mixHexColors(color, '#120b1c', 0.44);
  const grad = ctx.createRadialGradient(
    -radius * 0.34,
    -radius * 0.36,
    radius * 0.08,
    radius * 0.08,
    radius * 0.12,
    radius * 1.08,
  );
  grad.addColorStop(0, litCol);
  grad.addColorStop(0.45, color);
  grad.addColorStop(1, deepCol);

  traceSculptedPath(ctx, shape, radius);
  ctx.fillStyle = grad;
  ctx.fill();

  // Bottom-right table-theme ambient bounce rim light (clipped inside silhouette)
  ctx.save();
  traceSculptedPath(ctx, shape, Math.max(2, radius - 0.6));
  ctx.clip();

  ctx.beginPath();
  ctx.arc(0, 0, radius - 1.1, 0.06 * Math.PI, 0.56 * Math.PI);
  ctx.lineWidth = Math.max(1.6, radius * 0.13);
  ctx.lineCap = 'round';
  ctx.strokeStyle = hexToRgba(theme.ambientRim, 0.48);
  ctx.stroke();

  // Top-left glazed pane specular reflection
  if (glossAlpha > 0.02) {
    ctx.beginPath();
    ctx.ellipse(
      -radius * 0.34,
      -radius * 0.38,
      radius * 0.28,
      radius * 0.14,
      -0.68,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = `rgba(255, 253, 246, ${glossAlpha.toFixed(3)})`;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(-radius * 0.54, -radius * 0.15, Math.max(0.9, radius * 0.065), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 253, 246, ${(glossAlpha * 0.72).toFixed(3)})`;
    ctx.fill();
  }
  ctx.restore();

  // Crisp figurine ink contour
  traceSculptedPath(ctx, shape, radius);
  ctx.lineWidth = Math.max(1.5, radius * 0.1);
  ctx.strokeStyle = outlineColor;
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws compact expressive dual pupils supporting:
 * - 'idle': periodic organic blink + dual specular catch-lights
 * - 'charging': fierce narrowed brow + glowing crimson vertical slit
 * - 'hit': pinched > < impact wince
 * - 'frozen': frosted icy-white glazed eyes
 * - 'broken': dizzy X X eyes
 */
export function drawExpressiveEyes(
  ctx: CanvasRenderingContext2D,
  options: ExpressiveEyesOptions,
): void {
  const {
    x,
    y,
    spacing,
    radius,
    state,
    elapsedSeconds,
    phaseOffset = 0,
    chargeGlowColor = '#ff4257',
    fierce = false,
  } = options;

  const half = spacing * 0.5;
  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (state === 'broken') {
    ctx.strokeStyle = '#1b1124';
    ctx.lineWidth = Math.max(1.5, radius * 0.65);
    for (const dir of [-1, 1]) {
      const ex = dir * half;
      const d = radius * 0.9;
      ctx.beginPath();
      ctx.moveTo(ex - d, -d);
      ctx.lineTo(ex + d, d);
      ctx.moveTo(ex + d, -d);
      ctx.lineTo(ex - d, d);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (state === 'hit') {
    ctx.strokeStyle = '#1b1124';
    ctx.lineWidth = Math.max(1.6, radius * 0.68);
    // Left eye '>' and right eye '<'
    ctx.beginPath();
    ctx.moveTo(-half - radius * 0.8, -radius * 0.8);
    ctx.lineTo(-half + radius * 0.65, 0);
    ctx.lineTo(-half - radius * 0.8, radius * 0.8);
    ctx.moveTo(half + radius * 0.8, -radius * 0.8);
    ctx.lineTo(half - radius * 0.65, 0);
    ctx.lineTo(half + radius * 0.8, radius * 0.8);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (state === 'frozen') {
    for (const dir of [-1, 1]) {
      const ex = dir * half;
      ctx.beginPath();
      ctx.arc(ex, 0, radius, 0, Math.PI * 2);
      ctx.fillStyle = '#dff8ff';
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = '#3b82b5';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ex - radius * 0.28, -radius * 0.28, radius * 0.34, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (state === 'charging') {
    for (const dir of [-1, 1]) {
      const ex = dir * half;
      // Dark socket + crimson glowing iris
      ctx.beginPath();
      ctx.ellipse(ex, 0, radius * 1.05, radius * 0.92, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#1a0a14';
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(ex, 0, radius * 0.78, radius * 0.72, 0, 0, Math.PI * 2);
      ctx.fillStyle = chargeGlowColor;
      ctx.fill();

      // Vertical slit pupil
      ctx.beginPath();
      ctx.ellipse(ex, 0, Math.max(0.7, radius * 0.24), radius * 0.68, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#fff3b8';
      ctx.fill();

      // Slanted angry brow
      ctx.beginPath();
      ctx.moveTo(ex - dir * radius * 0.95, -radius * 0.6);
      ctx.lineTo(ex + dir * radius * 0.85, -radius * 1.15);
      ctx.lineWidth = Math.max(1.25, radius * 0.45);
      ctx.strokeStyle = '#1b1124';
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Idle state: deterministic periodic blink every ~4.1s
  const blinkCycle = (elapsedSeconds + phaseOffset * 0.73) % 4.1;
  const isBlinking = blinkCycle > 3.97;

  if (isBlinking) {
    ctx.strokeStyle = '#1b1124';
    ctx.lineWidth = Math.max(1.4, radius * 0.58);
    for (const dir of [-1, 1]) {
      const ex = dir * half;
      ctx.beginPath();
      ctx.arc(ex, 0.5, radius * 0.82, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  for (const dir of [-1, 1]) {
    const ex = dir * half;
    ctx.beginPath();
    ctx.arc(ex, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#1c1226';
    ctx.fill();

    // Primary top-left gloss catch-light
    ctx.beginPath();
    ctx.arc(ex - radius * 0.32, -radius * 0.32, Math.max(0.7, radius * 0.36), 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Tiny bottom-right secondary sparkle
    ctx.beginPath();
    ctx.arc(ex + radius * 0.32, radius * 0.32, Math.max(0.45, radius * 0.18), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 248, 224, 0.82)';
    ctx.fill();

    if (fierce) {
      ctx.beginPath();
      ctx.moveTo(ex - dir * radius * 0.8, -radius * 0.7);
      ctx.lineTo(ex + dir * radius * 0.85, -radius * 1.12);
      ctx.lineWidth = Math.max(1.1, radius * 0.38);
      ctx.strokeStyle = '#1c1226';
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * High-contrast circular charge/cooldown gauge:
 * - Deep charcoal recessed groove (rgba(10,10,14,0.82))
 * - Solid progress arc (>= 3.5px, zero setLineDash)
 * - Optional fading residual arc when Boss ultimate cuts charge bar
 * - Cool grey-blue locked state for off-deck paused enemies & icy-white rim when frozen
 */
export function drawContrastArcGauge(
  ctx: CanvasRenderingContext2D,
  options: ContrastArcGaugeOptions,
): void {
  const {
    x,
    y,
    radius,
    progress,
    lineWidth = 3.8,
    activeColor,
    cutFromProgress = 0,
    cutAlpha = 0,
    inactiveDeck = false,
    frozen = false,
    dangerPulse = 0,
  } = options;

  const p = Math.max(0, Math.min(1, progress));
  const strokeW = Math.max(3.5, lineWidth);
  const startAngle = -Math.PI * 0.5;
  const endAngle = startAngle + Math.PI * 2 * p;

  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = 'round';

  // 1. Deep charcoal anti-blend backing groove + outer contrast rim (protects against Table 4 molten glow)
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(10, 8, 12, 0.84)';
  ctx.lineWidth = strokeW + 3.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, radius + (strokeW + 3.2) * 0.5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(10, 8, 12, 0.78)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Subtle inner metallic rim separator
  ctx.beginPath();
  ctx.arc(0, 0, radius - (strokeW + 2.2) * 0.5, 0, Math.PI * 2);
  ctx.strokeStyle = inactiveDeck ? 'rgba(128, 150, 178, 0.25)' : 'rgba(255, 248, 232, 0.16)';
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // 2. Boss ultimate charge-cut residual fading arc (from new progress -> old progress)
  const cutTo = Math.max(p, Math.min(1, cutFromProgress));
  if (cutTo > p + 0.015 && cutAlpha > 0.02) {
    const cutStart = startAngle + Math.PI * 2 * p;
    const cutEnd = startAngle + Math.PI * 2 * cutTo;
    ctx.beginPath();
    ctx.arc(0, 0, radius, cutStart, cutEnd);
    ctx.strokeStyle = `rgba(255, 160, 168, ${(cutAlpha * 0.72).toFixed(3)})`;
    ctx.lineWidth = strokeW + 0.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, radius, cutStart, cutEnd);
    ctx.strokeStyle = `rgba(255, 250, 240, ${(cutAlpha * 0.92).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.6, strokeW * 0.45);
    ctx.stroke();
  }

  // 3. Solid primary progress arc
  if (p > 0.012) {
    const resolvedColor = inactiveDeck
      ? '#6e839e'
      : frozen
        ? '#8cd8ff'
        : (activeColor ?? getChargeGaugeColor(p));

    ctx.beginPath();
    ctx.arc(0, 0, radius, startAngle, endAngle);
    ctx.strokeStyle = resolvedColor;
    ctx.lineWidth = strokeW;
    ctx.stroke();

    // Inner bright highlight filament (suppressed when inactive deck)
    if (!inactiveDeck) {
      ctx.beginPath();
      ctx.arc(0, 0, radius, startAngle, endAngle);
      ctx.strokeStyle = frozen
        ? 'rgba(240, 252, 255, 0.88)'
        : p >= 0.7
          ? dangerPulse >= 0
            ? 'rgba(255, 244, 178, 0.92)'
            : 'rgba(255, 210, 120, 0.65)'
          : 'rgba(255, 252, 236, 0.42)';
      ctx.lineWidth = Math.max(1.2, strokeW * 0.34);
      ctx.stroke();
    }
  }

  // 4. Frozen lock border overlay around the gauge
  if (frozen) {
    ctx.beginPath();
    ctx.arc(0, 0, radius + strokeW * 0.52, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(224, 249, 255, 0.88)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  ctx.restore();
}
