import { getExpeditionTable, type TableNumber } from '../../data/biomes';

/**
 * Shared lighting and material constants for unified top-left 35-degree illumination.
 * Zero shadowBlur, zero ctx.filter, zero setLineDash, zero browser globals.
 */
export const SHADOW_OFFSET_X = 2.5;
export const SHADOW_OFFSET_Y = 4;
export const SHADOW_COLOR = 'rgba(0, 0, 0, 0.38)';

/** Normalized top-left 35-degree light vector pointing toward the light source. */
export const LIGHT_DIR_X = -0.819;
export const LIGHT_DIR_Y = -0.574;

export interface TableArtTheme {
  readonly tableNumber: TableNumber;
  readonly bgTop: string;
  readonly bgUpperMid: string;
  readonly bgLowerMid: string;
  readonly bgBottom: string;
  readonly metalLight: string;
  readonly metalMid: string;
  readonly metalDark: string;
  readonly metalHighlight: string;
  readonly metalShadow: string;
  readonly accent: string;
  readonly accentBright: string;
  readonly accentDeep: string;
  readonly secondary: string;
  readonly plasticFillTop: string;
  readonly plasticFillBottom: string;
  readonly plasticStripe: string;
  readonly railAcrylicTop: string;
  readonly railAcrylicBottom: string;
  readonly ambientRim: string;
}

export function getTableArtTheme(tableNumber: TableNumber): TableArtTheme {
  const palette = getExpeditionTable(tableNumber).palette;
  if (tableNumber === 2) {
    return {
      tableNumber: 2,
      bgTop: palette.bgTop,
      bgUpperMid: palette.bgUpperMid,
      bgLowerMid: palette.bgLowerMid,
      bgBottom: palette.bgBottom,
      metalLight: '#cfdceb',
      metalMid: '#8fa4bc',
      metalDark: '#5a708a',
      metalHighlight: '#f4faff',
      metalShadow: '#263447',
      accent: '#6ec8ff',
      accentBright: '#e5f9ff',
      accentDeep: '#1d4d7c',
      secondary: '#ff99c8',
      plasticFillTop: 'rgba(110, 200, 255, 0.34)',
      plasticFillBottom: 'rgba(30, 62, 108, 0.72)',
      plasticStripe: 'rgba(229, 249, 255, 0.28)',
      railAcrylicTop: 'rgba(110, 200, 255, 0.16)',
      railAcrylicBottom: 'rgba(28, 60, 104, 0.24)',
      ambientRim: '#6ec8ff',
    };
  }
  if (tableNumber === 3) {
    return {
      tableNumber: 3,
      bgTop: palette.bgTop,
      bgUpperMid: palette.bgUpperMid,
      bgLowerMid: palette.bgLowerMid,
      bgBottom: palette.bgBottom,
      metalLight: '#e2c06b',
      metalMid: '#b5913e',
      metalDark: '#7d5d22',
      metalHighlight: '#fff2c4',
      metalShadow: '#33230c',
      accent: '#c490ff',
      accentBright: '#fff1c9',
      accentDeep: '#452870',
      secondary: '#e2c06b',
      plasticFillTop: 'rgba(181, 140, 255, 0.34)',
      plasticFillBottom: 'rgba(42, 24, 78, 0.76)',
      plasticStripe: 'rgba(255, 224, 138, 0.26)',
      railAcrylicTop: 'rgba(181, 140, 255, 0.16)',
      railAcrylicBottom: 'rgba(44, 24, 82, 0.25)',
      ambientRim: '#d9b8ff',
    };
  }
  if (tableNumber === 4) {
    return {
      tableNumber: 4,
      bgTop: palette.bgTop,
      bgUpperMid: palette.bgUpperMid,
      bgLowerMid: palette.bgLowerMid,
      bgBottom: palette.bgBottom,
      metalLight: '#6b707c',
      metalMid: '#4a4e57',
      metalDark: '#22252b',
      metalHighlight: '#d97736',
      metalShadow: '#121317',
      accent: '#ff8c2e',
      accentBright: '#ffd166',
      accentDeep: '#5c2614',
      secondary: '#d97736',
      plasticFillTop: 'rgba(255, 140, 46, 0.34)',
      plasticFillBottom: 'rgba(56, 26, 18, 0.78)',
      plasticStripe: 'rgba(255, 209, 102, 0.28)',
      railAcrylicTop: 'rgba(255, 140, 46, 0.16)',
      railAcrylicBottom: 'rgba(46, 22, 16, 0.28)',
      ambientRim: '#ff8c2e',
    };
  }
  if (tableNumber === 5) {
    return {
      tableNumber: 5,
      bgTop: palette.bgTop,
      bgUpperMid: palette.bgUpperMid,
      bgLowerMid: palette.bgLowerMid,
      bgBottom: palette.bgBottom,
      metalLight: '#8c96b2',
      metalMid: '#5d6680',
      metalDark: '#2f3445',
      metalHighlight: '#d6b26e',
      metalShadow: '#0c0d14',
      accent: '#a879e6',
      accentBright: '#f0d8a8',
      accentDeep: '#31204f',
      secondary: '#d6b26e',
      plasticFillTop: 'rgba(168, 121, 230, 0.32)',
      plasticFillBottom: 'rgba(24, 22, 42, 0.82)',
      plasticStripe: 'rgba(214, 178, 110, 0.26)',
      railAcrylicTop: 'rgba(140, 150, 178, 0.16)',
      railAcrylicBottom: 'rgba(22, 24, 40, 0.3)',
      ambientRim: '#a879e6',
    };
  }
  return {
    tableNumber: 1,
    bgTop: palette.bgTop,
    bgUpperMid: palette.bgUpperMid,
    bgLowerMid: palette.bgLowerMid,
    bgBottom: palette.bgBottom,
    metalLight: '#c79a5b',
    metalMid: '#9a713c',
    metalDark: '#6f4e28',
    metalHighlight: '#f5dfb2',
    metalShadow: '#2f1f0e',
    accent: '#5bd1a4',
    accentBright: '#e0fff2',
    accentDeep: '#1d533f',
    secondary: '#ffbe55',
    plasticFillTop: 'rgba(91, 209, 164, 0.32)',
    plasticFillBottom: 'rgba(27, 56, 44, 0.75)',
    plasticStripe: 'rgba(245, 223, 178, 0.24)',
    railAcrylicTop: 'rgba(91, 209, 164, 0.14)',
    railAcrylicBottom: 'rgba(24, 52, 40, 0.24)',
    ambientRim: '#5bd1a4',
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  if (!hex.startsWith('#') || (hex.length !== 7 && hex.length !== 4)) {
    return hex;
  }
  let r = 255;
  let g = 255;
  let b = 255;
  if (hex.length === 7) {
    r = Number.parseInt(hex.slice(1, 3), 16);
    g = Number.parseInt(hex.slice(3, 5), 16);
    b = Number.parseInt(hex.slice(5, 7), 16);
  } else {
    r = Number.parseInt(hex[1]! + hex[1]!, 16);
    g = Number.parseInt(hex[2]! + hex[2]!, 16);
    b = Number.parseInt(hex[3]! + hex[3]!, 16);
  }
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

export function drawContactShadowEllipse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  alpha = 0.38,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x + SHADOW_OFFSET_X, y + SHADOW_OFFSET_Y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
  ctx.fill();
  ctx.restore();
}

/**
 * Draws a miniature metallic dome-head rivet or slotted screw cap with top-left specular.
 */
export function drawMetalRivet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  metalLight: string,
  metalDark: string,
  metalHighlight = '#fff9ec',
  slotted = false,
): void {
  ctx.save();
  ctx.translate(x, y);

  // Subtle recessed contact seat
  ctx.beginPath();
  ctx.arc(0.7, 1.1, radius + 0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.fill();

  const grad = ctx.createRadialGradient(-radius * 0.35, -radius * 0.35, radius * 0.1, 0, 0, radius);
  grad.addColorStop(0, metalHighlight);
  grad.addColorStop(0.45, metalLight);
  grad.addColorStop(1, metalDark);

  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = 'rgba(12, 10, 18, 0.65)';
  ctx.stroke();

  if (slotted && radius >= 2.2) {
    ctx.beginPath();
    ctx.moveTo(-radius * 0.55, -radius * 0.2);
    ctx.lineTo(radius * 0.55, radius * 0.2);
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = 'rgba(18, 12, 10, 0.55)';
    ctx.stroke();
  } else {
    // Crisp specular pinpoint
    ctx.beginPath();
    ctx.arc(-radius * 0.32, -radius * 0.32, Math.max(0.6, radius * 0.24), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fill();
  }

  ctx.restore();
}

export type PlayfieldInsertShape = 'circle' | 'chevron' | 'diamond';

export interface PlayfieldInsertOptions {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly color: string;
  readonly lit: boolean;
  readonly intensity?: number;
  readonly shape?: PlayfieldInsertShape;
  readonly label?: string;
  readonly labelColor?: string;
  readonly bevelColor?: string;
  readonly scaleX?: number;
  readonly scaleY?: number;
}

function traceInsertPath(
  ctx: CanvasRenderingContext2D,
  shape: PlayfieldInsertShape,
  r: number,
): void {
  ctx.beginPath();
  if (shape === 'chevron') {
    ctx.moveTo(0, -r * 1.05);
    ctx.lineTo(r * 0.96, r * 0.35);
    ctx.lineTo(r * 0.56, r * 0.72);
    ctx.lineTo(0, -r * 0.18);
    ctx.lineTo(-r * 0.56, r * 0.72);
    ctx.lineTo(-r * 0.96, r * 0.35);
    ctx.closePath();
  } else if (shape === 'diamond') {
    ctx.moveTo(0, -r * 1.08);
    ctx.lineTo(r * 0.92, 0);
    ctx.lineTo(0, r * 1.08);
    ctx.lineTo(-r * 0.92, 0);
    ctx.closePath();
  } else {
    ctx.arc(0, 0, r, 0, Math.PI * 2);
  }
}

export interface TableRivetColors {
  readonly light: string;
  readonly dark: string;
  readonly highlight: string;
}

/**
 * Shared 4-table rivet palette: Table 4 uses antique bronze (#d97736) rivets on dark carbon steel;
 * Tables 1-3 harmonize with their brushed bronze / titanium / brass housings.
 */
export function getTableRivetColors(theme: TableArtTheme): TableRivetColors {
  if (theme.tableNumber === 4) {
    return { light: '#d97736', dark: '#5c2a12', highlight: '#ffd166' };
  }
  return {
    light: theme.metalLight,
    dark: theme.metalDark,
    highlight: theme.metalHighlight,
  };
}

/**
 * Draws molded acrylic radial prism diffraction ribs, incandescent bulb core, and diagonal glass sheen.
 * Caller must already have translated to insert center and clipped to the lens interior.
 */
export function drawPrismLensTexture(
  ctx: CanvasRenderingContext2D,
  radius: number,
  color: string,
  glowLevel: number,
  ribCount = 8,
): void {
  const ribAlpha = 0.065 + glowLevel * 0.145;
  ctx.strokeStyle = `rgba(255, 252, 240, ${ribAlpha.toFixed(3)})`;
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  for (let i = 0; i < ribCount; i += 1) {
    const a = (Math.PI * 2 * i) / ribCount + 0.18;
    const c = Math.cos(a);
    const s = Math.sin(a);
    ctx.moveTo(c * radius * 0.18, s * radius * 0.18);
    ctx.lineTo(c * radius * 0.98, s * radius * 0.98);
  }
  ctx.stroke();

  if (glowLevel > 0.06) {
    const coreR = Math.max(1.4, radius * (0.22 + glowLevel * 0.14));
    const coreGrad = ctx.createRadialGradient(0, 0, 0.2, 0, 0, coreR);
    coreGrad.addColorStop(0, `rgba(255, 254, 245, ${(0.82 * glowLevel).toFixed(3)})`);
    coreGrad.addColorStop(0.55, hexToRgba(color, 0.45 * glowLevel));
    coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, coreR, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.beginPath();
  ctx.moveTo(-radius * 0.85, -radius * 0.15);
  ctx.lineTo(-radius * 0.12, -radius * 0.88);
  ctx.lineTo(radius * 0.24, -radius * 0.88);
  ctx.lineTo(-radius * 0.85, radius * 0.22);
  ctx.closePath();
  ctx.fillStyle =
    glowLevel > 0.35
      ? `rgba(255, 255, 255, ${(0.14 + glowLevel * 0.2).toFixed(3)})`
      : 'rgba(255, 255, 255, 0.14)';
  ctx.fill();
}

/**
 * Draws an embedded backlit pinball playfield acrylic insert (Playfield Insert).
 * - Recessed dark bezel + lower-right inner lip highlight so it looks set into the board.
 * - Unlit: dark frosted acrylic lens + crisp top-left diagonal glass reflection (never dashed).
 * - Lit: multi-stop radial backlight (near-white core -> saturated hue -> soft outer bleed).
 */
export function drawPlayfieldInsert(
  ctx: CanvasRenderingContext2D,
  options: PlayfieldInsertOptions,
): void {
  const {
    x,
    y,
    radius,
    color,
    lit,
    intensity = lit ? 1 : 0,
    shape = 'circle',
    label,
    labelColor,
    bevelColor = 'rgba(10, 10, 18, 0.85)',
    scaleX = 1,
    scaleY = 1,
  } = options;

  const clamped = Math.max(0, Math.min(1, intensity));

  ctx.save();
  ctx.translate(x, y);
  if (scaleX !== 1 || scaleY !== 1) {
    ctx.scale(scaleX, scaleY);
  }

  // Soft outer light bleed onto wood/stone surface when lit
  if (lit || clamped > 0.08) {
    const haloR = radius * (1.7 + clamped * 0.45);
    const halo = ctx.createRadialGradient(0, 0, radius * 0.4, 0, 0, haloR);
    halo.addColorStop(0, hexToRgba(color, 0.38 * Math.max(0.35, clamped)));
    halo.addColorStop(0.65, hexToRgba(color, 0.14 * Math.max(0.35, clamped)));
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, haloR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Lower-right inner bevel catch-light (gives recessed depth into the board)
  ctx.save();
  ctx.translate(0.7, 1.0);
  traceInsertPath(ctx, shape, radius + 1.4);
  ctx.strokeStyle = 'rgba(255, 250, 238, 0.18)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();

  // Outer recessed dark socket rim
  traceInsertPath(ctx, shape, radius + 1.2);
  ctx.fillStyle = bevelColor;
  ctx.fill();

  // Acrylic lens interior (always draw dark frosted base first so incandescent decay smoothly blends)
  traceInsertPath(ctx, shape, Math.max(2, radius - 0.6));
  const unlitGrad = ctx.createRadialGradient(
    -radius * 0.25,
    -radius * 0.25,
    radius * 0.1,
    0,
    0,
    radius,
  );
  unlitGrad.addColorStop(0, hexToRgba(color, 0.24));
  unlitGrad.addColorStop(0.55, hexToRgba(color, 0.12));
  unlitGrad.addColorStop(1, 'rgba(12, 10, 20, 0.72)');
  ctx.fillStyle = unlitGrad;
  ctx.fill();

  const glowLevel = lit ? Math.max(0.55, clamped) : clamped;
  if (glowLevel > 0.04) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, glowLevel);
    const litGrad = ctx.createRadialGradient(
      -radius * 0.14,
      -radius * 0.18,
      radius * 0.06,
      0,
      0,
      radius * 1.05,
    );
    litGrad.addColorStop(0, '#fffdf5');
    litGrad.addColorStop(0.28, hexToRgba(color, 0.96));
    litGrad.addColorStop(0.76, hexToRgba(color, 0.78));
    litGrad.addColorStop(1, hexToRgba(color, 0.44));
    ctx.fillStyle = litGrad;
    ctx.fill();
    ctx.restore();
  }

  // Inner dark plastic bezel stroke
  traceInsertPath(ctx, shape, Math.max(2, radius - 0.5));
  ctx.lineWidth = 1.6;
  ctx.strokeStyle =
    glowLevel > 0.35
      ? `rgba(255, 250, 238, ${(0.25 + glowLevel * 0.4).toFixed(3)})`
      : 'rgba(8, 8, 16, 0.78)';
  ctx.stroke();

  // Subtle radial acrylic prism diffraction ribs + incandescent bulb filament core + diagonal glass sheen
  ctx.save();
  traceInsertPath(ctx, shape, Math.max(1.8, radius - 1.2));
  ctx.clip();
  drawPrismLensTexture(ctx, radius, color, glowLevel, 8);
  ctx.restore();

  if (label) {
    const col = labelColor ?? (glowLevel > 0.45 ? '#23152a' : 'rgba(247, 238, 220, 0.36)');
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    const s = Math.max(3.5, radius * 0.46);
    if (label === 'gem') {
      ctx.beginPath();
      ctx.moveTo(0, -s * 1.15);
      ctx.lineTo(s * 0.9, 0);
      ctx.lineTo(0, s * 1.15);
      ctx.lineTo(-s * 0.9, 0);
      ctx.closePath();
      ctx.fill();
    } else if (label === 'flame') {
      ctx.beginPath();
      ctx.moveTo(0, -s * 1.15);
      ctx.quadraticCurveTo(s * 1.05, 0, 0, s * 1.05);
      ctx.quadraticCurveTo(-s * 1.05, 0, 0, -s * 1.15);
      ctx.closePath();
      ctx.fill();
    } else if (label === 'clock') {
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.52);
      ctx.lineTo(0, 0);
      ctx.lineTo(s * 0.45, s * 0.25);
      ctx.stroke();
    } else if (label === 'mushroom') {
      ctx.beginPath();
      ctx.arc(0, 0.5, s * 0.88, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(-s * 0.28, 0.5, s * 0.56, s * 0.72);
    } else if (label === 'anvil') {
      ctx.beginPath();
      ctx.moveTo(-s, -s * 0.35);
      ctx.lineTo(s, -s * 0.35);
      ctx.lineTo(s * 0.65, s * 0.22);
      ctx.lineTo(s * 0.75, s * 0.8);
      ctx.lineTo(-s * 0.75, s * 0.8);
      ctx.lineTo(-s * 0.65, s * 0.22);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.font = `bold ${Math.max(8, Math.round(radius * 0.92))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 0.6);
    }
  }

  ctx.restore();
}

export interface RecessedWellOptions {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly rimLight: string;
  readonly rimDark: string;
  readonly glowColor: string;
  readonly glowAlpha: number;
  readonly swirlAngle?: number;
  readonly swirlArms?: number;
}

/**
 * Draws a physically recessed circular pit/well (Camp Hole, Warp Vortex, Capture Socket)
 * with concentric dark shaft shading, beveled metallic collar, and rotating inner energy swirl.
 */
export function drawRecessedWell(
  ctx: CanvasRenderingContext2D,
  options: RecessedWellOptions,
): void {
  const {
    x,
    y,
    radius,
    rimLight,
    rimDark,
    glowColor,
    glowAlpha,
    swirlAngle = 0,
    swirlArms = 3,
  } = options;

  ctx.save();
  ctx.translate(x, y);

  // Outer metallic collar with top-left 35° bevel
  const collarGrad = ctx.createLinearGradient(-radius, -radius, radius, radius);
  collarGrad.addColorStop(0, rimLight);
  collarGrad.addColorStop(0.52, rimDark);
  collarGrad.addColorStop(1, '#120d1a');

  ctx.beginPath();
  ctx.arc(0, 0, radius + 2.6, 0, Math.PI * 2);
  ctx.fillStyle = collarGrad;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.stroke();

  // Deep recessed shaft gradient (offset slightly down-right to suggest overhanging top-left lip)
  const wellGrad = ctx.createRadialGradient(
    radius * 0.18,
    radius * 0.22,
    radius * 0.12,
    0,
    0,
    radius,
  );
  wellGrad.addColorStop(0, hexToRgba(glowColor, Math.min(0.42, glowAlpha * 0.55)));
  wellGrad.addColorStop(0.55, '#120a1a');
  wellGrad.addColorStop(1, '#06030a');

  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = wellGrad;
  ctx.fill();

  // Inner top-left shadow crescent cast by the rim into the pit
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.clip();

  ctx.beginPath();
  ctx.arc(2.4, 3.2, radius, 0, Math.PI * 2);
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.62)';
  ctx.stroke();

  // Rotating interior spiral energy bands
  if (glowAlpha > 0.04 && swirlArms > 0) {
    ctx.rotate(swirlAngle);
    for (let i = 0; i < swirlArms; i += 1) {
      const a0 = (Math.PI * 2 * i) / swirlArms;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.66, a0, a0 + 0.95);
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.strokeStyle = hexToRgba(glowColor, Math.min(0.85, glowAlpha * 0.9));
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.38, a0 + 0.35, a0 + 1.15);
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = hexToRgba(glowColor, Math.min(0.65, glowAlpha * 0.65));
      ctx.stroke();
    }
  }
  ctx.restore();

  // Crisp inner bottom-right rim catch-light
  ctx.beginPath();
  ctx.arc(0, 0, radius + 0.2, 0.12 * Math.PI, 0.62 * Math.PI);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(255, 250, 238, 0.36)';
  ctx.stroke();

  ctx.restore();
}

export function traceRegularPolygon(
  ctx: CanvasRenderingContext2D,
  sides: number,
  radius: number,
  rotationOffset = 0,
): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i += 1) {
    const a = rotationOffset + (i * Math.PI * 2) / sides;
    const px = Math.cos(a) * radius;
    const py = Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export interface BeveledMetalBaseOptions {
  readonly sides?: number;
  readonly rotation?: number;
  readonly rivetCount?: number;
  readonly rivetRadius?: number;
  readonly rivetOffset?: number;
  readonly lit?: boolean;
  readonly outerLip?: number;
}

/**
 * Draws a recessed dark socket + top-left 35° brushed metallic beveled housing
 * with crisp 1px specular rim and evenly distributed countersunk rivets.
 * Zero shadowBlur, zero ctx.filter, zero setLineDash.
 */
export function drawBeveledMetalBase(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  theme: TableArtTheme,
  options?: BeveledMetalBaseOptions,
): void {
  const sides = options?.sides ?? 0;
  const rotation = options?.rotation ?? 0;
  const rivetCount = options?.rivetCount ?? 4;
  const rivetRadius = options?.rivetRadius ?? 1.55;
  const rivetOffset = options?.rivetOffset ?? radius - 0.8;
  const lit = options?.lit ?? false;
  const outerLip = options?.outerLip ?? 2.4;

  const trace = (r: number) => {
    if (sides >= 3) {
      traceRegularPolygon(ctx, sides, r, rotation);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
    }
  };

  ctx.save();
  ctx.translate(x, y);

  // Subtle lower-right catch-light so housing looks milled into the board
  ctx.save();
  ctx.translate(0.75, 1.05);
  trace(radius + outerLip + 0.3);
  ctx.strokeStyle = 'rgba(255, 250, 236, 0.16)';
  ctx.lineWidth = 1.05;
  ctx.stroke();
  ctx.restore();

  // Deep recessed outer dark socket collar
  trace(radius + outerLip);
  ctx.fillStyle = 'rgba(10, 9, 16, 0.88)';
  ctx.fill();

  // Brushed metallic beveled body (unified top-left 35° light)
  const metalGrad = ctx.createLinearGradient(-radius, -radius, radius, radius);
  metalGrad.addColorStop(0, lit ? theme.metalHighlight : theme.metalLight);
  metalGrad.addColorStop(0.45, lit ? theme.metalLight : theme.metalMid);
  metalGrad.addColorStop(0.84, theme.metalDark);
  metalGrad.addColorStop(1, theme.metalShadow);
  trace(radius + 1.0);
  ctx.fillStyle = metalGrad;
  ctx.fill();
  ctx.lineWidth = 1.0;
  ctx.strokeStyle = 'rgba(10, 8, 16, 0.78)';
  ctx.stroke();

  // Crisp 1px top-left bright bevel highlight edge
  ctx.beginPath();
  ctx.arc(0, 0, radius + 0.45, Math.PI * 0.92, Math.PI * 1.62);
  ctx.lineWidth = 1.05;
  ctx.lineCap = 'round';
  ctx.strokeStyle =
    theme.tableNumber === 4 ? 'rgba(217, 152, 98, 0.48)' : 'rgba(255, 252, 240, 0.48)';
  ctx.stroke();

  // Evenly distributed countersunk rivets (antique bronze on Table 4)
  if (rivetCount > 0) {
    const rivet = getTableRivetColors(theme);
    for (let i = 0; i < rivetCount; i += 1) {
      const a = Math.PI * 0.25 + (i * Math.PI * 2) / rivetCount;
      drawMetalRivet(
        ctx,
        Math.cos(a) * rivetOffset,
        Math.sin(a) * rivetOffset,
        rivetRadius,
        rivet.light,
        rivet.dark,
        rivet.highlight,
      );
    }
  }

  ctx.restore();
}

/**
 * Draws a recessed dark ring track with a smooth solid progress arc (zero setLineDash).
 */
export function drawSolidProgressArc(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  fraction: number,
  activeColor: string,
  lineWidth: number,
  trackColor = 'rgba(8, 6, 16, 0.72)',
  trackWidth = lineWidth + 1.0,
): void {
  const clamped = Math.max(0, Math.min(1, fraction));
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.strokeStyle = trackColor;
  ctx.lineWidth = trackWidth;
  ctx.stroke();

  if (clamped > 0.015) {
    ctx.beginPath();
    ctx.arc(0, 0, radius, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * clamped);
    ctx.strokeStyle = activeColor;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws solid rotating geometric rune arc segments + optional orbiting beads (zero setLineDash).
 */
export function drawRotatingRuneSegments(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  segments: number,
  rotation: number,
  arcSpanRatio: number,
  strokeColor: string,
  lineWidth: number,
  beadColor?: string,
  beadRadius = 1.6,
): void {
  const step = (Math.PI * 2) / Math.max(1, segments);
  const arcLen = step * Math.max(0.15, Math.min(0.85, arcSpanRatio));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  for (let i = 0; i < segments; i += 1) {
    const a0 = i * step;
    ctx.beginPath();
    ctx.arc(0, 0, radius, a0, a0 + arcLen);
    ctx.stroke();
    if (beadColor) {
      const ba = a0 + arcLen + (step - arcLen) * 0.5;
      ctx.beginPath();
      ctx.arc(Math.cos(ba) * radius, Math.sin(ba) * radius, beadRadius, 0, Math.PI * 2);
      ctx.fillStyle = beadColor;
      ctx.fill();
    }
  }
  ctx.restore();
}
