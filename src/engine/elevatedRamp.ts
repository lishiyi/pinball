import type { TableNumber } from '../data/biomes';
import { clamp } from './vector';

export interface ElevatedRampControlPoint {
  readonly x: number;
  readonly y: number;
  /** Normalized elevation above the playfield (0 = playfield surface, 1 = peak bridge height). */
  readonly z: number;
}

export interface ElevatedRampLutSample {
  readonly x: number;
  readonly y: number;
  readonly tx: number;
  readonly ty: number;
  readonly z: number;
  /** Cumulative arc length from entrance in table units. */
  readonly s: number;
}

export interface ElevatedRampGuideArrow {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
}

export interface ElevatedRampDef {
  readonly id: string;
  readonly deck: 'lower';
  readonly entryX: number;
  readonly entryY: number;
  readonly entryDirX: number;
  readonly entryDirY: number;
  readonly entryWidth: number;
  readonly entryDepth: number;
  readonly exitX: number;
  readonly exitY: number;
  readonly exitDirX: number;
  readonly exitDirY: number;
  readonly exitSpeed: number;
  readonly minEntrySpeed: number;
  readonly rejectMinSpeed: number;
  readonly controlPoints: readonly ElevatedRampControlPoint[];
  readonly lut: readonly ElevatedRampLutSample[];
  readonly totalLength: number;
  readonly guideArrows: readonly ElevatedRampGuideArrow[];
}

export interface ElevatedRampSampleOut {
  x: number;
  y: number;
  tx: number;
  ty: number;
  z: number;
  dzDs: number;
}

export interface BuildElevatedRampOptions {
  readonly id: string;
  readonly controlPoints: readonly ElevatedRampControlPoint[];
  readonly entryDirX?: number;
  readonly entryDirY?: number;
  readonly entryWidth?: number;
  readonly entryDepth?: number;
  readonly exitDirX?: number;
  readonly exitDirY?: number;
  readonly exitSpeed?: number;
  readonly minEntrySpeed?: number;
  readonly rejectMinSpeed?: number;
  readonly lutSegments?: number;
}

function evalCatmullRomSegment(
  p0: ElevatedRampControlPoint,
  p1: ElevatedRampControlPoint,
  p2: ElevatedRampControlPoint,
  p3: ElevatedRampControlPoint,
  u: number,
): ElevatedRampControlPoint {
  // Centripetal Catmull-Rom (alpha = 0.5) avoids cusps and overshoots on sharp turns.
  const d01 = Math.max(1e-3, Math.hypot(p1.x - p0.x, p1.y - p0.y));
  const d12 = Math.max(1e-3, Math.hypot(p2.x - p1.x, p2.y - p1.y));
  const d23 = Math.max(1e-3, Math.hypot(p3.x - p2.x, p3.y - p2.y));

  const t0 = 0;
  const t1 = t0 + Math.sqrt(d01);
  const t2 = t1 + Math.sqrt(d12);
  const t3 = t2 + Math.sqrt(d23);
  const t = t1 + u * (t2 - t1);

  const lerpPt = (
    a: ElevatedRampControlPoint,
    b: ElevatedRampControlPoint,
    ta: number,
    tb: number,
  ): ElevatedRampControlPoint => {
    const denom = tb - ta;
    const w = denom > 1e-6 ? (t - ta) / denom : 0;
    return {
      x: a.x + (b.x - a.x) * w,
      y: a.y + (b.y - a.y) * w,
      z: a.z + (b.z - a.z) * w,
    };
  };

  const a1 = lerpPt(p0, p1, t0, t1);
  const a2 = lerpPt(p1, p2, t1, t2);
  const a3 = lerpPt(p2, p3, t2, t3);
  const b1 = lerpPt(a1, a2, t0, t2);
  const b2 = lerpPt(a2, a3, t1, t3);
  const c = lerpPt(b1, b2, t1, t2);
  return {
    x: c.x,
    y: c.y,
    z: clamp(c.z, 0, 1),
  };
}

/**
 * Builds an elevated wireform ramp definition with a uniform arc-length lookup table
 * (default 40 segments / 41 samples) for O(1) zero-allocation runtime sampling.
 */
export function buildElevatedRampDef(options: BuildElevatedRampOptions): ElevatedRampDef {
  const pts = options.controlPoints;
  if (pts.length < 2) {
    throw new Error(`ElevatedRamp "${options.id}" requires at least 2 control points`);
  }

  const denseStepsPerSeg = 24;
  const dense: { x: number; y: number; z: number; s: number }[] = [];
  let accumS = 0;

  for (let seg = 0; seg < pts.length - 1; seg += 1) {
    const p0 = pts[Math.max(0, seg - 1)]!;
    const p1 = pts[seg]!;
    const p2 = pts[seg + 1]!;
    const p3 = pts[Math.min(pts.length - 1, seg + 2)]!;

    const startStep = seg === 0 ? 0 : 1;
    for (let k = startStep; k <= denseStepsPerSeg; k += 1) {
      const u = k / denseStepsPerSeg;
      const sample = evalCatmullRomSegment(p0, p1, p2, p3, u);
      if (dense.length > 0) {
        const prev = dense[dense.length - 1]!;
        accumS += Math.hypot(sample.x - prev.x, sample.y - prev.y);
      }
      dense.push({ x: sample.x, y: sample.y, z: sample.z, s: accumS });
    }
  }

  const totalLength = Math.max(1, accumS);
  const lutSegments = Math.max(32, Math.min(48, Math.round(options.lutSegments ?? 40)));
  const rawLut: { x: number; y: number; z: number; s: number }[] = [];

  let denseIdx = 0;
  for (let i = 0; i <= lutSegments; i += 1) {
    const targetS = (totalLength * i) / lutSegments;
    while (denseIdx < dense.length - 2 && dense[denseIdx + 1]!.s < targetS) {
      denseIdx += 1;
    }
    const a = dense[denseIdx]!;
    const b = dense[Math.min(dense.length - 1, denseIdx + 1)]!;
    const span = b.s - a.s;
    const t = span > 1e-6 ? clamp((targetS - a.s) / span, 0, 1) : 0;
    rawLut.push({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: i === 0 || i === lutSegments ? 0 : clamp(a.z + (b.z - a.z) * t, 0, 1),
      s: targetS,
    });
  }

  // Ensure exact endpoints matching control points
  const firstPt = pts[0]!;
  const lastPt = pts[pts.length - 1]!;
  rawLut[0]!.x = firstPt.x;
  rawLut[0]!.y = firstPt.y;
  rawLut[0]!.z = 0;
  rawLut[lutSegments]!.x = lastPt.x;
  rawLut[lutSegments]!.y = lastPt.y;
  rawLut[lutSegments]!.z = 0;

  const lut: ElevatedRampLutSample[] = [];
  for (let i = 0; i <= lutSegments; i += 1) {
    const prev = rawLut[Math.max(0, i - 1)]!;
    const next = rawLut[Math.min(lutSegments, i + 1)]!;
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy);
    const tx = len > 1e-6 ? dx / len : 0;
    const ty = len > 1e-6 ? dy / len : -1;
    const cur = rawLut[i]!;
    lut.push({
      x: cur.x,
      y: cur.y,
      tx,
      ty,
      z: cur.z,
      s: cur.s,
    });
  }

  const rawEntryDx = options.entryDirX ?? lut[0]!.tx;
  const rawEntryDy = options.entryDirY ?? lut[0]!.ty;
  const entryLen = Math.hypot(rawEntryDx, rawEntryDy) || 1;
  const entryDirX = rawEntryDx / entryLen;
  const entryDirY = rawEntryDy / entryLen;

  const rawExitDx = options.exitDirX ?? lut[lutSegments]!.tx;
  const rawExitDy = options.exitDirY ?? lut[lutSegments]!.ty;
  const exitLen = Math.hypot(rawExitDx, rawExitDy) || 1;
  const exitDirX = rawExitDx / exitLen;
  const exitDirY = rawExitDy / exitLen;

  const arrowAngle = Math.atan2(entryDirY, entryDirX);
  const guideArrows: ElevatedRampGuideArrow[] = [
    {
      x: firstPt.x - entryDirX * 48,
      y: firstPt.y - entryDirY * 48,
      angle: arrowAngle,
    },
    {
      x: firstPt.x - entryDirX * 33,
      y: firstPt.y - entryDirY * 33,
      angle: arrowAngle,
    },
    {
      x: firstPt.x - entryDirX * 18,
      y: firstPt.y - entryDirY * 18,
      angle: arrowAngle,
    },
  ];

  return {
    id: options.id,
    deck: 'lower',
    entryX: firstPt.x,
    entryY: firstPt.y,
    entryDirX,
    entryDirY,
    entryWidth: options.entryWidth ?? 46,
    entryDepth: options.entryDepth ?? 24,
    exitX: lastPt.x,
    exitY: lastPt.y,
    exitDirX,
    exitDirY,
    exitSpeed: options.exitSpeed ?? 325,
    minEntrySpeed: options.minEntrySpeed ?? 400,
    rejectMinSpeed: options.rejectMinSpeed ?? 185,
    controlPoints: pts,
    lut,
    totalLength,
    guideArrows,
  };
}

/**
 * O(1) zero-allocation linear interpolation along a uniform arc-length ramp LUT.
 */
export function sampleElevatedRamp(
  ramp: ElevatedRampDef,
  distance: number,
  out: ElevatedRampSampleOut,
): void {
  const lut = ramp.lut;
  const maxIdx = lut.length - 1;
  const clampedDist = clamp(distance, 0, ramp.totalLength);
  const f = (clampedDist / ramp.totalLength) * maxIdx;
  const i0 = Math.min(maxIdx - 1, Math.max(0, Math.floor(f)));
  const i1 = i0 + 1;
  const t = f - i0;

  const a = lut[i0]!;
  const b = lut[i1]!;
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;

  const tx = a.tx + (b.tx - a.tx) * t;
  const ty = a.ty + (b.ty - a.ty) * t;
  const tLen = Math.hypot(tx, ty);
  out.tx = tLen > 1e-6 ? tx / tLen : a.tx;
  out.ty = tLen > 1e-6 ? ty / tLen : a.ty;

  out.z = a.z + (b.z - a.z) * t;
  const ds = b.s - a.s;
  out.dzDs = ds > 1e-6 ? (b.z - a.z) / ds : 0;
}

/** Half-width of the lower metallic wireform rails in table units. */
export const RAMP_WIREFORM_HALF_WIDTH = 10.5;
/** Playfield drop shadow offset cast by the elevated wireform ramp at peak height. */
export const RAMP_SHADOW_OFFSET_X = 6;
export const RAMP_SHADOW_OFFSET_Y = 10;
/** Arc-length distance from entrance mouth where the overhead 3D gantry arch sits. */
export const RAMP_GANTRY_ARC_DISTANCE = 20;

/**
 * Builds the compact single-side lower-deck Elevated Wireform Ramp for Tables 1–4.
 * - Tucked strictly inside the left lower vertical band (x ≈ 37..74, y ≈ 758..1094),
 *   so it NEVER crosses the center axis (x = 166) or approaches the lower-right campHole
 *   (268, 956), leaving the center-right lower playfield open for dungeon gimmicks.
 * - Entrance sits at (74, 784) aligned with mid-upper right-flipper cross-shots
 *   (entryDir (-0.33, -0.944), width 46u on Tables 1–3 and 48u on Table 4, maintaining
 *   >= 29u clearance from left return rail, all lower bumpers, and deflector posts).
 * - Lifts smoothly to peak z = 1.0 over the left flank, then drops cleanly into the
 *   left inlane center (62, 1094) feeding straight onto the left flipper without clipping
 *   the left slingshot tip.
 */
export function buildLowerDeckWireformRamp(tableNumber: TableNumber): ElevatedRampDef {
  // Subtle per-table mid-arc & entrance-width tuning while preserving >= 28u clearances
  const midLeftX = tableNumber === 4 ? 39 : 37;
  const midCurveX = tableNumber === 4 ? 44 : 42;
  const entryWidth = tableNumber === 4 ? 48 : 46;
  return buildElevatedRampDef({
    id: 'lower-wireform-ramp',
    controlPoints: [
      { x: 74, y: 784, z: 0.0 },
      { x: 62, y: 760, z: 0.54 },
      { x: 43, y: 774, z: 1.0 },
      { x: midLeftX, y: 848, z: 1.0 },
      { x: midCurveX, y: 946, z: 0.74 },
      { x: 55, y: 1034, z: 0.28 },
      { x: 62, y: 1094, z: 0.0 },
    ],
    entryDirX: -0.33,
    entryDirY: -0.944,
    entryWidth,
    entryDepth: 24,
    exitDirX: 0,
    exitDirY: 1,
    exitSpeed: 325,
    minEntrySpeed: 400,
    rejectMinSpeed: 185,
    lutSegments: 40,
  });
}
