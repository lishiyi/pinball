import type { TableNumber } from '../../../data/biomes';
import type { MechanicVisualState } from '../../mechanics/types';
import {
  drawAdditiveGlow,
  drawCachedGlow as drawGlow,
  type OffscreenGlowCache,
} from '../offscreenCache';
import {
  drawMetalRivet,
  getTableArtTheme,
  getTableRivetColors,
  hexToRgba,
  SHADOW_COLOR,
  SHADOW_OFFSET_X,
  SHADOW_OFFSET_Y,
  type TableArtTheme,
} from '../playfieldInserts';

interface Vec2 {
  readonly x: number;
  readonly y: number;
}

interface CircleNode {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

interface SlingshotGeometry {
  /** Top post center (near p0) */
  readonly c0: Vec2;
  /** Outer-lower generously rounded heel center (near p1) */
  readonly c1: Vec2;
  /** Inner-lower post center (near p2) */
  readonly c2: Vec2;
  /** Visual heart / emblem anchor inside the wide sculpted pad */
  readonly heart: Vec2;
  /** Midpoint of active kicker face c0 -> c2 */
  readonly kickerMid: Vec2;
  /** Unit vector along active kicker face from c0 toward c2 */
  readonly kickerTangent: Vec2;
  /** Unit outward normal of active kicker face (pointing toward playfield center) */
  readonly kickerNormal: Vec2;
  /** Length of kicker face c0 -> c2 */
  readonly kickerLen: number;
  /** +1 for left slingshot (faces right), -1 for right slingshot (faces left) */
  readonly sideSign: 1 | -1;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function normalize(x: number, y: number): Vec2 {
  const len = Math.hypot(x, y);
  if (len <= 1e-6) return { x: 1, y: 0 };
  return { x: x / len, y: y / len };
}

function lerpPoint(a: Vec2, b: Vec2, t: number): Vec2 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

/**
 * Computes an inward angle-bisector unit vector at vertex `v` given its two neighbors `a` and `b`.
 */
function inwardBisector(v: Vec2, a: Vec2, b: Vec2): Vec2 {
  const ua = normalize(a.x - v.x, a.y - v.y);
  const ub = normalize(b.x - v.x, b.y - v.y);
  return normalize(ua.x + ub.x, ua.y + ub.y);
}

/**
 * Derives smooth circular post centers and local orthonormal frame from raw physics vertices (p0, p1, p2).
 * Keeps the outer cushioned rubber envelope faithful to the physics segment colliders while completely
 * replacing sharp triangular corners with a plush, organically curved wing-cushion silhouette.
 */
function buildSlingshotGeometry(p0: Vec2, p1: Vec2, p2: Vec2): SlingshotGeometry {
  const kdx = p2.x - p0.x;
  const kdy = p2.y - p0.y;
  const kickerLen = Math.max(1, Math.hypot(kdx, kdy));
  const kickerTangent = { x: kdx / kickerLen, y: kdy / kickerLen };

  // Outward normal of active kicker face (points away from p1, toward center playfield)
  let nx = kickerTangent.y;
  let ny = -kickerTangent.x;
  if (nx * (p1.x - p0.x) + ny * (p1.y - p0.y) > 0) {
    nx = -nx;
    ny = -ny;
  }
  const kickerNormal = { x: nx, y: ny };
  const sideSign: 1 | -1 = kickerNormal.x >= 0 ? 1 : -1;

  // Inset post centers inward along each corner bisector so the rounded rubber lobes
  // sit flush against the physics boundaries without encroaching into the inlane channel.
  const b0 = inwardBisector(p0, p1, p2);
  const b1 = inwardBisector(p1, p0, p2);
  const b2 = inwardBisector(p2, p0, p1);

  const c0 = { x: p0.x + b0.x * 4.7, y: p0.y + b0.y * 4.7 };
  const c1 = { x: p1.x + b1.x * 7.6, y: p1.y + b1.y * 7.6 };
  const c2 = { x: p2.x + b2.x * 4.5, y: p2.y + b2.y * 4.5 };

  const kickerMid = { x: (c0.x + c2.x) * 0.5, y: (c0.y + c2.y) * 0.5 };
  // Visual heart sits comfortably in the plush belly between c1 and the kicker face
  const heart = {
    x: c0.x * 0.25 + c1.x * 0.43 + c2.x * 0.32,
    y: c0.y * 0.25 + c1.y * 0.43 + c2.y * 0.32,
  };

  return {
    c0,
    c1,
    c2,
    heart,
    kickerMid,
    kickerTangent,
    kickerNormal,
    kickerLen,
    sideSign,
  };
}

/**
 * Traces a smooth tangent-wrapped hull around 3 circular lobes with per-edge organic bowing.
 * Automatically normalizes to clockwise screen winding so both left and right slingshots trace identically.
 */
function traceCushionedHull(
  ctx: CanvasRenderingContext2D,
  nodes: readonly [CircleNode, CircleNode, CircleNode],
  edgeBows: readonly [number, number, number],
): void {
  const [n0, n1, n2] = nodes;
  // Cross product in Canvas Y-down coordinates: > 0 means clockwise
  const cross = (n1.x - n0.x) * (n2.y - n0.y) - (n1.y - n0.y) * (n2.x - n0.x);
  const ordered: readonly [CircleNode, CircleNode, CircleNode] =
    cross >= 0 ? [n0, n1, n2] : [n0, n2, n1];
  // Match edge bows to the ordered edge pairs:
  // Original edges: 0=(n0->n1), 1=(n1->n2), 2=(n2->n0)
  // Reversed edges: 0=(n0->n2)=orig2, 1=(n2->n1)=orig1, 2=(n1->n0)=orig0
  const bows: readonly [number, number, number] =
    cross >= 0 ? edgeBows : [edgeBows[2], edgeBows[1], edgeBows[0]];

  const segs: {
    angle: number;
    ax: number;
    ay: number;
    bx: number;
    by: number;
    nx: number;
    ny: number;
    bow: number;
  }[] = [];

  for (let i = 0; i < 3; i += 1) {
    const a = ordered[i]!;
    const b = ordered[(i + 1) % 3]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.max(1e-4, Math.hypot(dx, dy));
    const baseAngle = Math.atan2(dy, dx);
    const alpha = Math.acos(clamp((a.r - b.r) / dist, -1, 1));
    // For CW polygon in Y-down screen coords, outward normal is baseAngle - alpha
    const outAngle = baseAngle - alpha;
    const nx = Math.cos(outAngle);
    const ny = Math.sin(outAngle);
    segs.push({
      angle: outAngle,
      ax: a.x + nx * a.r,
      ay: a.y + ny * a.r,
      bx: b.x + nx * b.r,
      by: b.y + ny * b.r,
      nx,
      ny,
      bow: bows[i]!,
    });
  }

  ctx.beginPath();
  for (let i = 0; i < 3; i += 1) {
    const curr = ordered[i]!;
    const prevSeg = segs[(i + 2) % 3]!;
    const nextSeg = segs[i]!;

    if (i === 0) {
      ctx.moveTo(prevSeg.bx, prevSeg.by);
    }
    // Smooth clockwise corner arc around lobe `curr`
    ctx.arc(curr.x, curr.y, curr.r, prevSeg.angle, nextSeg.angle, false);

    // Connect to next lobe via gently bowed quadratic curve (softens straight lines)
    if (Math.abs(nextSeg.bow) > 0.05) {
      const mx = (nextSeg.ax + nextSeg.bx) * 0.5 + nextSeg.nx * nextSeg.bow;
      const my = (nextSeg.ay + nextSeg.by) * 0.5 + nextSeg.ny * nextSeg.bow;
      ctx.quadraticCurveTo(mx, my, nextSeg.bx, nextSeg.by);
    } else {
      ctx.lineTo(nextSeg.bx, nextSeg.by);
    }
  }
  ctx.closePath();
}

/**
 * Traces a crisp 4-point vector star centered at (x, y).
 */
function traceFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  innerR: number,
): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = -Math.PI * 0.5 + (i * Math.PI) / 4;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/**
 * Draws the table-specific sculpted artwork inside the already-clipped top shield plate.
 */
function renderBiomeShieldArt(
  ctx: CanvasRenderingContext2D,
  geo: SlingshotGeometry,
  theme: TableArtTheme,
  tableNumber: TableNumber,
  lampPulse: number,
): void {
  const { c0, c1, c2, heart, kickerMid, kickerTangent, kickerNormal, sideSign } = geo;

  if (tableNumber === 1) {
    // Table 1 (Mushroom Grotto): Forest emerald enamel + curved golden vine + organic mushroom spots + spore jewel
    const plateGrad = ctx.createLinearGradient(c0.x, c0.y, c2.x, c2.y);
    plateGrad.addColorStop(0, lampPulse > 0.12 ? '#6ee8b9' : '#2e725b');
    plateGrad.addColorStop(0.52, lampPulse > 0.12 ? '#349975' : '#1b473a');
    plateGrad.addColorStop(1, '#0e2620');
    ctx.fillStyle = plateGrad;
    ctx.fill();

    // Organic botanical vine tendril sweeping gracefully from top lobe to lower inner lobe
    const ctrlX = c1.x + kickerNormal.x * 11;
    const ctrlY = c1.y + kickerNormal.y * 11;
    ctx.beginPath();
    ctx.moveTo(c0.x + kickerTangent.x * 6, c0.y + kickerTangent.y * 6);
    ctx.quadraticCurveTo(ctrlX, ctrlY, c2.x - kickerTangent.x * 6, c2.y - kickerTangent.y * 6);
    ctx.strokeStyle = hexToRgba('#f5dfb2', 0.42 + lampPulse * 0.4);
    ctx.lineWidth = 1.45;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Spaced cream-ivory mushroom cap spots (echoing Table 1 mushroom bumpers, clear of center gem)
    const spots: readonly [number, number, number, number][] = [
      [
        heart.x - kickerNormal.x * 1.4 - kickerTangent.x * 12.5,
        heart.y - kickerNormal.y * 1.4 - kickerTangent.y * 12.5,
        2.6,
        1.9,
      ],
      [
        heart.x - kickerNormal.x * 5.2 + kickerTangent.x * 1.2,
        heart.y - kickerNormal.y * 5.2 + kickerTangent.y * 1.2,
        2.1,
        1.6,
      ],
      [
        heart.x - kickerNormal.x * 2.4 + kickerTangent.x * 10.5,
        heart.y - kickerNormal.y * 2.4 + kickerTangent.y * 10.5,
        2.2,
        1.65,
      ],
    ];
    ctx.fillStyle = hexToRgba('#fff5dc', 0.78 + lampPulse * 0.2);
    for (const [sx, sy, rx, ry] of spots) {
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx, ry, sideSign * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bioluminescent spore gem nestled at the heart
    const gemR = 4.3;
    const gemGrad = ctx.createRadialGradient(
      heart.x - 1.2,
      heart.y - 1.2,
      0.5,
      heart.x,
      heart.y,
      gemR,
    );
    gemGrad.addColorStop(0, '#ffffff');
    gemGrad.addColorStop(0.45, lampPulse > 0.1 ? '#ffdf85' : '#6ef2be');
    gemGrad.addColorStop(1, '#1a664b');
    ctx.beginPath();
    ctx.arc(heart.x, heart.y, gemR, 0, Math.PI * 2);
    ctx.fillStyle = gemGrad;
    ctx.fill();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = hexToRgba('#f5dfb2', 0.82);
    ctx.stroke();
  } else if (tableNumber === 2) {
    // Table 2 (Candy Crystal Mine): Faceted glacier-crystal planes + iridescent candy-pink diamond core
    const plateGrad = ctx.createLinearGradient(c0.x, c0.y, c2.x, c2.y);
    plateGrad.addColorStop(0, lampPulse > 0.12 ? '#b8f2ff' : '#3d8fd6');
    plateGrad.addColorStop(0.5, lampPulse > 0.12 ? '#59c4ff' : '#1c4d87');
    plateGrad.addColorStop(1, '#0e254d');
    ctx.fillStyle = plateGrad;
    ctx.fill();

    // Upper sunlit glacier crystal facet plane
    ctx.beginPath();
    ctx.moveTo(c0.x, c0.y);
    ctx.lineTo(kickerMid.x + kickerNormal.x * 6, kickerMid.y + kickerNormal.y * 6);
    ctx.lineTo(heart.x, heart.y);
    ctx.lineTo(c1.x - kickerNormal.x * 6, c1.y - kickerNormal.y * 6);
    ctx.closePath();
    ctx.fillStyle = hexToRgba('#e8fbff', 0.32 + lampPulse * 0.25);
    ctx.fill();

    // Lower deep sapphire crystal facet plane
    ctx.beginPath();
    ctx.moveTo(heart.x, heart.y);
    ctx.lineTo(c2.x, c2.y);
    ctx.lineTo(c1.x, c1.y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(10, 26, 58, 0.38)';
    ctx.fill();

    // Crisp white prism crease lines radiating from crystal heart
    ctx.strokeStyle = hexToRgba('#e8fbff', 0.68 + lampPulse * 0.28);
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.moveTo(heart.x, heart.y);
    ctx.lineTo(c0.x, c0.y);
    ctx.moveTo(heart.x, heart.y);
    ctx.lineTo(c1.x, c1.y);
    ctx.moveTo(heart.x, heart.y);
    ctx.lineTo(c2.x, c2.y);
    ctx.moveTo(heart.x, heart.y);
    ctx.lineTo(kickerMid.x + kickerNormal.x * 4, kickerMid.y + kickerNormal.y * 4);
    ctx.stroke();

    // Cut candy-pink crystal diamond core
    const dr = 4.6;
    const gemGrad = ctx.createRadialGradient(heart.x - 1, heart.y - 1.2, 0.4, heart.x, heart.y, dr);
    gemGrad.addColorStop(0, '#fff7fc');
    gemGrad.addColorStop(0.45, lampPulse > 0.12 ? '#ffd6ec' : '#ff99c8');
    gemGrad.addColorStop(1, '#9e386c');
    ctx.beginPath();
    ctx.moveTo(heart.x, heart.y - dr);
    ctx.lineTo(heart.x + dr * 0.82, heart.y);
    ctx.lineTo(heart.x, heart.y + dr);
    ctx.lineTo(heart.x - dr * 0.82, heart.y);
    ctx.closePath();
    ctx.fillStyle = gemGrad;
    ctx.fill();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = '#f4faff';
    ctx.stroke();
  } else if (tableNumber === 3) {
    // Table 3 (Starlight Ruins): Deep royal amethyst enamel + curved gilded astrolabe ring + 4-pt star
    const plateGrad = ctx.createLinearGradient(c0.x, c0.y, c2.x, c2.y);
    plateGrad.addColorStop(0, lampPulse > 0.12 ? '#b78cff' : '#4a2b87');
    plateGrad.addColorStop(0.55, lampPulse > 0.12 ? '#7548c9' : '#261452');
    plateGrad.addColorStop(1, '#13092d');
    ctx.fillStyle = plateGrad;
    ctx.fill();

    // Curved golden astrolabe ring around the celestial star heart
    ctx.beginPath();
    ctx.arc(heart.x, heart.y, 9.2, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba('#e2c06b', 0.4 + lampPulse * 0.4);
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Sweeping celestial ribbon curve
    ctx.beginPath();
    ctx.moveTo(c0.x + kickerTangent.x * 7, c0.y + kickerTangent.y * 7);
    ctx.quadraticCurveTo(
      heart.x - kickerNormal.x * 3,
      heart.y - kickerNormal.y * 3,
      c2.x - kickerTangent.x * 7,
      c2.y - kickerTangent.y * 7,
    );
    ctx.strokeStyle = hexToRgba('#fff1c9', 0.46 + lampPulse * 0.36);
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Crisp gilded 4-point star emblem at the heart
    traceFourPointStar(ctx, heart.x, heart.y, 5.5, 2.05);
    ctx.fillStyle = lampPulse > 0.15 ? '#ffffff' : '#ffe9a8';
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = '#7d5d22';
    ctx.stroke();

    // Two tiny constellation stardust pips
    ctx.fillStyle = hexToRgba('#fff2c4', 0.82);
    ctx.beginPath();
    ctx.arc(
      heart.x - kickerTangent.x * 12.2,
      heart.y - kickerTangent.y * 12.2,
      1.25,
      0,
      Math.PI * 2,
    );
    ctx.arc(
      heart.x + kickerTangent.x * 10.2,
      heart.y + kickerTangent.y * 10.2,
      1.15,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  } else if (tableNumber === 4) {
    // Table 4 (Magma Forge): Hammered carbon-steel furnace armor + flanking molten vents + bronze-rimmed ember core
    const plateGrad = ctx.createLinearGradient(c0.x, c0.y, c2.x, c2.y);
    plateGrad.addColorStop(0, lampPulse > 0.12 ? '#8c644e' : '#555b68');
    plateGrad.addColorStop(0.5, lampPulse > 0.12 ? '#4d3228' : '#2e313a');
    plateGrad.addColorStop(1, '#14161b');
    ctx.fillStyle = plateGrad;
    ctx.fill();

    // Subtle forged bronze inner chamfer bevel running along the kicker shoulder
    ctx.beginPath();
    ctx.moveTo(c0.x + kickerTangent.x * 4, c0.y + kickerTangent.y * 4);
    ctx.quadraticCurveTo(
      kickerMid.x + kickerNormal.x * 2.5,
      kickerMid.y + kickerNormal.y * 2.5,
      c2.x - kickerTangent.x * 4,
      c2.y - kickerTangent.y * 4,
    );
    ctx.strokeStyle = hexToRgba('#d97736', 0.42 + lampPulse * 0.4);
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Two sleek flanking molten-lava vent grooves (above and below the hearth ember core)
    for (const off of [-10.5, 9.6]) {
      const vx = heart.x + kickerTangent.x * off;
      const vy = heart.y + kickerTangent.y * off;
      const halfSpan = 4.2;
      const ax = vx - kickerNormal.x * halfSpan;
      const ay = vy - kickerNormal.y * halfSpan;
      const bx = vx + kickerNormal.x * (halfSpan * 0.8);
      const by = vy + kickerNormal.y * (halfSpan * 0.8);

      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(10, 8, 10, 0.88)';
      ctx.lineWidth = 2.8;
      ctx.stroke();

      ctx.strokeStyle = hexToRgba(lampPulse > 0.15 ? '#ffd166' : '#ff8c2e', 0.58 + lampPulse * 0.4);
      ctx.lineWidth = 1.35;
      ctx.stroke();
    }

    // Forged bronze retaining bezel ring around the glowing hearth ember core
    const coreR = 4.3;
    ctx.beginPath();
    ctx.arc(heart.x, heart.y, coreR + 1.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(14, 11, 12, 0.85)';
    ctx.fill();
    ctx.lineWidth = 1.05;
    ctx.strokeStyle = hexToRgba('#d97736', 0.72 + lampPulse * 0.25);
    ctx.stroke();

    const coreGrad = ctx.createRadialGradient(
      heart.x - 1,
      heart.y - 1,
      0.4,
      heart.x,
      heart.y,
      coreR,
    );
    coreGrad.addColorStop(0, '#fff7dc');
    coreGrad.addColorStop(0.45, lampPulse > 0.12 ? '#ffd166' : '#ff8c2e');
    coreGrad.addColorStop(1, '#6e210b');
    ctx.beginPath();
    ctx.arc(heart.x, heart.y, coreR, 0, Math.PI * 2);
    ctx.fillStyle = coreGrad;
    ctx.fill();
  } else {
    // Table 5 (Shadow Belfry): Moonlit obsidian-indigo velvet + crisp antique-gold clockwork gear + amethyst jewel
    const plateGrad = ctx.createLinearGradient(c0.x, c0.y, c2.x, c2.y);
    plateGrad.addColorStop(0, lampPulse > 0.12 ? '#6c52a8' : '#353752');
    plateGrad.addColorStop(0.55, lampPulse > 0.12 ? '#3e2d6e' : '#1b1d30');
    plateGrad.addColorStop(1, '#0d0e1a');
    ctx.fillStyle = plateGrad;
    ctx.fill();

    // Engraved antique-gold clockwork gear ring around the heart
    const gearR = 8.4;
    ctx.beginPath();
    ctx.arc(heart.x, heart.y, gearR, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba('#d6b26e', 0.58 + lampPulse * 0.34);
    ctx.lineWidth = 1.15;
    ctx.stroke();

    // 8 crisp radial clockwork ticks around the gear ring
    ctx.strokeStyle = hexToRgba('#e6c687', 0.64 + lampPulse * 0.3);
    ctx.lineWidth = 1.05;
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(heart.x + Math.cos(a) * (gearR - 1.4), heart.y + Math.sin(a) * (gearR - 1.4));
      ctx.lineTo(heart.x + Math.cos(a) * (gearR + 2.0), heart.y + Math.sin(a) * (gearR + 2.0));
      ctx.stroke();
    }

    // Gothic filigree flourish curving along the inner spine
    ctx.beginPath();
    ctx.moveTo(c0.x + kickerTangent.x * 7, c0.y + kickerTangent.y * 7);
    ctx.quadraticCurveTo(
      heart.x - kickerNormal.x * 4,
      heart.y - kickerNormal.y * 4,
      c2.x - kickerTangent.x * 7,
      c2.y - kickerTangent.y * 7,
    );
    ctx.strokeStyle = hexToRgba('#cfd6e6', 0.4 + lampPulse * 0.34);
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Luminous amethyst-gold belfry diamond jewel
    const jr = 4.6;
    const gemGrad = ctx.createRadialGradient(heart.x - 1, heart.y - 1, 0.4, heart.x, heart.y, jr);
    gemGrad.addColorStop(0, '#fff7e0');
    gemGrad.addColorStop(0.45, lampPulse > 0.12 ? '#e4c7ff' : '#a879e6');
    gemGrad.addColorStop(1, '#2b184a');
    ctx.beginPath();
    ctx.moveTo(heart.x, heart.y - jr);
    ctx.lineTo(heart.x + jr * 0.78, heart.y);
    ctx.lineTo(heart.x, heart.y + jr);
    ctx.lineTo(heart.x - jr * 0.78, heart.y);
    ctx.closePath();
    ctx.fillStyle = gemGrad;
    ctx.fill();
    ctx.lineWidth = 0.95;
    ctx.strokeStyle = '#e6c687';
    ctx.stroke();
  }

  // Unified top-left 35° enamel/glass gloss sheen across the upper curved half of the shield
  const sheenGrad = ctx.createLinearGradient(c0.x - 8, c0.y - 4, heart.x + 10, heart.y + 12);
  sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
  sheenGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.08)');
  sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheenGrad;
  ctx.fill();

  // Subtle inner rim highlight from theme accent on impact
  if (lampPulse > 0.06) {
    ctx.fillStyle = hexToRgba(theme.accentBright, lampPulse * 0.24);
    ctx.fill();
  }
}

/**
 * Renders a sculpted, rounded-cushion pinball slingshot rebound pad tailored to Tables 1–5.
 * Zero shadowBlur, zero ctx.filter, zero setLineDash, zero browser globals.
 */
export function renderSlingshot(
  ctx: CanvasRenderingContext2D,
  visual: MechanicVisualState,
  glowCache: OffscreenGlowCache,
  tableNumber: TableNumber = 1,
  smoothedPulse?: number,
): void {
  const pts = visual.points;
  if (!pts || pts.length < 3) return;

  const theme = getTableArtTheme(tableNumber);
  const rivet = getTableRivetColors(theme);
  const p0 = pts[0]!;
  const p1 = pts[1]!;
  const p2 = pts[2]!;
  const geo = buildSlingshotGeometry(p0, p1, p2);
  const { c0, c1, c2, heart, kickerMid, kickerTangent, kickerNormal } = geo;

  const rawPulse = clamp(visual.pulse, 0, 1);
  const lampPulse = clamp(
    smoothedPulse !== undefined ? Math.max(rawPulse, smoothedPulse) : rawPulse,
    0,
    1,
  );
  // Elastic kicker bounce flex along outward normal when the ball hits the rebound face
  const kickFlex = Math.sin(rawPulse * Math.PI) * 2.2 + rawPulse * 1.1;

  // 0. Backlit theme GI burst beneath the elevated shield cover on hit
  if (lampPulse > 0.04) {
    drawGlow(ctx, glowCache, heart.x, heart.y, theme.accent, 42, lampPulse * 0.74);
    drawAdditiveGlow(
      ctx,
      glowCache,
      kickerMid.x + kickerNormal.x * 3,
      kickerMid.y + kickerNormal.y * 3,
      theme.secondary,
      28,
      lampPulse * 0.48,
    );
  }

  // Smooth circular-lobe radii (generous rounded outer heel at c1 abolishes the rigid 90° corner)
  const rubberNodes: readonly [CircleNode, CircleNode, CircleNode] = [
    { x: c0.x, y: c0.y, r: 5.5 },
    { x: c1.x, y: c1.y, r: 9.4 },
    { x: c2.x, y: c2.y, r: 5.7 },
  ];
  // Edge bows: (c0->c1 outer back), (c1->c2 bottom bevel), (c2->c0 active kicker face)
  const rubberBows: readonly [number, number, number] = [2.4, 2.0, 1.5 + kickFlex * 0.75];

  const coverNodes: readonly [CircleNode, CircleNode, CircleNode] = [
    { x: c0.x, y: c0.y, r: 3.8 },
    { x: c1.x, y: c1.y, r: 7.5 },
    { x: c2.x, y: c2.y, r: 4.0 },
  ];
  // Plush convex back/bottom curves + graceful crescent concave waist hugging the active kicker cushion
  const coverBows: readonly [number, number, number] = [2.1, 1.7, -1.35 + kickFlex * 0.2];

  ctx.save();

  // 1a. Ground contact shadow of lower rubber cushion base (+2.5, +4)
  ctx.save();
  ctx.translate(SHADOW_OFFSET_X, SHADOW_OFFSET_Y);
  traceCushionedHull(ctx, rubberNodes, rubberBows);
  ctx.fillStyle = SHADOW_COLOR;
  ctx.fill();
  ctx.restore();

  // 1b. Soft elevated standoff shadow cast by the decorative shield plate (+4.2, +6.0)
  ctx.save();
  ctx.translate(4.2, 6.0);
  traceCushionedHull(ctx, coverNodes, coverBows);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
  ctx.fill();
  ctx.restore();

  // 2. Cushioned dark vulcanized rubber bumper body wrapping all 3 rounded corner posts
  traceCushionedHull(ctx, rubberNodes, rubberBows);
  const baseRubberGrad = ctx.createLinearGradient(c0.x - 6, c0.y - 6, c2.x + 8, c2.y + 8);
  baseRubberGrad.addColorStop(0, '#2a2036');
  baseRubberGrad.addColorStop(0.55, '#191324');
  baseRubberGrad.addColorStop(1, '#0e0a15');
  ctx.fillStyle = baseRubberGrad;
  ctx.fill();

  // Outer dark rubber bevel contour
  ctx.lineWidth = 2.0;
  ctx.strokeStyle = 'rgba(8, 6, 14, 0.9)';
  ctx.stroke();

  // Taut glossy colored elastic rubber band rim wrapping around all 3 curved lobes
  const bandNodes: readonly [CircleNode, CircleNode, CircleNode] = [
    { x: c0.x, y: c0.y, r: 4.95 },
    { x: c1.x, y: c1.y, r: 8.85 },
    { x: c2.x, y: c2.y, r: 5.15 },
  ];
  traceCushionedHull(ctx, bandNodes, rubberBows);
  ctx.lineWidth = 1.65;
  ctx.strokeStyle =
    lampPulse > 0.14
      ? hexToRgba(theme.accentBright, 0.72 + lampPulse * 0.28)
      : hexToRgba(theme.metalLight, 0.54);
  ctx.stroke();

  // 3. Dedicated Spring-Loaded Active Rebound Bumper Cushion along the kicker face (c0 -> c2)
  // Visually bows outward on impact and glows with biome energy
  const kStart = {
    x: c0.x + kickerTangent.x * 4.8 + kickerNormal.x * 4.2,
    y: c0.y + kickerTangent.y * 4.8 + kickerNormal.y * 4.2,
  };
  const kEnd = {
    x: c2.x - kickerTangent.x * 4.8 + kickerNormal.x * 4.4,
    y: c2.y - kickerTangent.y * 4.8 + kickerNormal.y * 4.4,
  };
  const kCtrl = {
    x: (kStart.x + kEnd.x) * 0.5 + kickerNormal.x * (2.6 + kickFlex * 1.15),
    y: (kStart.y + kEnd.y) * 0.5 + kickerNormal.y * (2.6 + kickFlex * 1.15),
  };

  // Dark rubber cushion casing around the active rebound bar
  ctx.beginPath();
  ctx.moveTo(kStart.x, kStart.y);
  ctx.quadraticCurveTo(kCtrl.x, kCtrl.y, kEnd.x, kEnd.y);
  ctx.lineCap = 'round';
  ctx.lineWidth = 5.4;
  ctx.strokeStyle = '#120d1b';
  ctx.stroke();

  // Glowing elastic rebound energy cushion
  const kickerColor =
    tableNumber === 2
      ? '#ff99c8'
      : tableNumber === 4
        ? '#ff8c2e'
        : tableNumber === 5
          ? '#a879e6'
          : theme.secondary;
  ctx.beginPath();
  ctx.moveTo(kStart.x, kStart.y);
  ctx.quadraticCurveTo(kCtrl.x, kCtrl.y, kEnd.x, kEnd.y);
  ctx.lineWidth = 3.1;
  ctx.strokeStyle = lampPulse > 0.18 ? '#fffdf4' : kickerColor;
  ctx.stroke();

  // Crisp glossy specular filament along the rebound cushion crest
  ctx.beginPath();
  ctx.moveTo(kStart.x - kickerNormal.x * 0.5, kStart.y - kickerNormal.y * 0.5);
  ctx.quadraticCurveTo(
    kCtrl.x - kickerNormal.x * 0.4,
    kCtrl.y - kickerNormal.y * 0.4,
    kEnd.x - kickerNormal.x * 0.5,
    kEnd.y - kickerNormal.y * 0.5,
  );
  ctx.lineWidth = 1.05;
  ctx.strokeStyle = hexToRgba('#ffffff', 0.48 + lampPulse * 0.46);
  ctx.stroke();

  // Twin metallic anchor clamps seating the ends of the rebound cushion
  for (const endPt of [kStart, kEnd]) {
    ctx.beginPath();
    ctx.arc(endPt.x, endPt.y, 1.9, 0, Math.PI * 2);
    ctx.fillStyle = theme.metalDark;
    ctx.fill();
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = theme.metalHighlight;
    ctx.stroke();
  }

  // 4. Backlit GI under-glow halo peeking right beneath the elevated decorative shield
  traceCushionedHull(ctx, coverNodes, coverBows);
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = hexToRgba(theme.accent, 0.24 + lampPulse * 0.58);
  ctx.stroke();

  // 5. Elevated Sculpted Biome Shield Cover (clipped artwork + beveled metallic frame)
  ctx.save();
  traceCushionedHull(ctx, coverNodes, coverBows);
  ctx.clip();
  renderBiomeShieldArt(ctx, geo, theme, tableNumber, lampPulse);
  ctx.restore();

  // Metallic beveled perimeter frame around the curved shield plate
  const trimGrad = ctx.createLinearGradient(c0.x - 4, c0.y - 4, c2.x + 4, c2.y + 4);
  trimGrad.addColorStop(0, theme.metalHighlight);
  trimGrad.addColorStop(0.48, theme.metalLight);
  trimGrad.addColorStop(1, theme.metalDark);
  traceCushionedHull(ctx, coverNodes, coverBows);
  ctx.lineWidth = 1.65;
  ctx.strokeStyle = trimGrad;
  ctx.stroke();

  // Subtle crisp dark outer hairline separating metallic trim from lower rubber cushion
  traceCushionedHull(
    ctx,
    [
      { x: c0.x, y: c0.y, r: 4.4 },
      { x: c1.x, y: c1.y, r: 8.1 },
      { x: c2.x, y: c2.y, r: 4.6 },
    ],
    coverBows,
  );
  ctx.lineWidth = 0.75;
  ctx.strokeStyle = 'rgba(10, 8, 16, 0.72)';
  ctx.stroke();

  // 6. Three concentric dome-head corner mounting posts (slightly inset at tips for clean bevel clearance)
  const posts: readonly { pt: Vec2; r: number; slotted: boolean }[] = [
    { pt: lerpPoint(c0, heart, 0.08), r: 2.15, slotted: false },
    { pt: c1, r: 3.1, slotted: true },
    { pt: lerpPoint(c2, heart, 0.07), r: 2.25, slotted: false },
  ];
  for (const post of posts) {
    // Recessed dark rubber washer collar
    ctx.beginPath();
    ctx.arc(post.pt.x, post.pt.y, post.r + 0.85, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(12, 10, 18, 0.78)';
    ctx.fill();

    drawMetalRivet(
      ctx,
      post.pt.x,
      post.pt.y,
      post.r,
      rivet.light,
      rivet.dark,
      rivet.highlight,
      post.slotted,
    );
  }

  ctx.restore();
}
