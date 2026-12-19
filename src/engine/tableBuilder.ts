import type { TableHeightOption } from '../game/debugProbe';
import type {
  BumperMechanicConfig,
  CaptureRingMechanicConfig,
  RolloverMechanicConfig,
  SlingshotMechanicConfig,
} from './mechanics/builtInMechanics';
import type { SegmentCollider } from './mechanics/types';
import type { Vec2 } from './vector';

export const TABLE_WIDTH = 360;
export const DEFAULT_TABLE_HEIGHT: TableHeightOption = 640;
export const TABLE_HEIGHT_OPTIONS: readonly TableHeightOption[] = [540, 600, 640, 660];

export interface FlipperGeometryConfig {
  readonly side: 'left' | 'right';
  readonly pivot: Vec2;
  readonly length: number;
  readonly radius: number;
  readonly restAngle: number;
  readonly activeAngle: number;
  readonly upAngularSpeed: number;
  readonly downAngularSpeed: number;
}

export interface LaunchLaneConfig {
  readonly dividerX: number;
  readonly rightX: number;
  readonly centerX: number;
  readonly gateTopY: number;
  readonly gateBottomY: number;
  readonly restY: number;
  readonly floorY: number;
}

export interface EnemyAnchorConfig {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly maxHp: number;
  readonly color: string;
  readonly accentColor: string;
  readonly shape: 'slime' | 'ember' | 'shroom';
}

export interface TableLayout {
  readonly width: number;
  readonly height: TableHeightOption;
  readonly playfieldCenterX: number;
  readonly bounds: {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
  };
  readonly launchLane: LaunchLaneConfig;
  readonly walls: readonly SegmentCollider[];
  readonly oneWayGate: SegmentCollider;
  readonly flippers: {
    readonly left: FlipperGeometryConfig;
    readonly right: FlipperGeometryConfig;
  };
  readonly bumpers: readonly BumperMechanicConfig[];
  readonly slingshots: readonly SlingshotMechanicConfig[];
  readonly rollovers: readonly RolloverMechanicConfig[];
  readonly captureRing: CaptureRingMechanicConfig;
  readonly enemyAnchors: readonly EnemyAnchorConfig[];
  readonly archPoints: readonly Vec2[];
}

/**
 * Builds a closed, wedge-free pinball table layout parameterized by configurable height (540 / 600 / 640 / 660).
 */
export function buildTableLayout(height: TableHeightOption): TableLayout {
  const left = 12;
  const right = 348;
  const top = 12;
  const dividerX = 320;
  const playfieldCenterX = (left + dividerX) / 2; // 166
  const floorY = height - 14;
  const flipperY = height - 62;

  // Smooth elliptical top arch guiding launched balls cleanly from the right launch lane into the playfield
  const archCx = (left + right) / 2; // 180
  const archRx = (right - left) / 2; // 168
  const archRy = 98;
  const archCy = top + archRy; // 110
  const archSegments = 24;

  const archPoints: Vec2[] = [];
  for (let i = 0; i <= archSegments; i += 1) {
    const theta = Math.PI + (Math.PI * i) / archSegments; // PI (left) -> 1.5*PI (top) -> 2*PI (right)
    archPoints.push({
      x: archCx + Math.cos(theta) * archRx,
      y: archCy + Math.sin(theta) * archRy,
    });
  }

  const walls: SegmentCollider[] = [];

  for (let i = 0; i < archPoints.length - 1; i += 1) {
    const a = archPoints[i]!;
    const b = archPoints[i + 1]!;
    walls.push({
      kind: 'segment',
      id: `arch-${i}`,
      tag: 'wall',
      ax: a.x,
      ay: a.y,
      bx: b.x,
      by: b.y,
      restitution: 0.45,
      active: true,
    });
  }

  // Divider top sits below the arch at x = 320 (arch y at x=320 is ~55.8, so 54..108 gives a wide 54u exit)
  const gateTopY = 54;
  const gateBottomY = 108;

  // Outer left wall down to inlane funnel
  const inlaneTopY = flipperY - 58;
  walls.push(
    {
      kind: 'segment',
      id: 'wall-left-upper',
      tag: 'wall',
      ax: left,
      ay: archCy,
      bx: left,
      by: inlaneTopY,
      restitution: 0.55,
      active: true,
    },
    // Left inlane guide rail smoothly feeding the left flipper pivot (creates cradle pocket)
    {
      kind: 'segment',
      id: 'wall-left-inlane',
      tag: 'wall',
      ax: left,
      ay: inlaneTopY,
      bx: 92,
      by: flipperY,
      restitution: 0.25,
      active: true,
    },
    // Right outer wall (launch lane outer edge)
    {
      kind: 'segment',
      id: 'wall-right-outer',
      tag: 'wall',
      ax: right,
      ay: archCy,
      bx: right,
      by: floorY,
      restitution: 0.4,
      active: true,
    },
    // Launch lane floor
    {
      kind: 'segment',
      id: 'wall-launch-floor',
      tag: 'wall',
      ax: dividerX,
      ay: floorY,
      bx: right,
      by: floorY,
      restitution: 0.2,
      active: true,
    },
    // Launch lane divider wall separating main playfield from plunger lane
    {
      kind: 'segment',
      id: 'wall-launch-divider',
      tag: 'wall',
      ax: dividerX,
      ay: gateBottomY,
      bx: dividerX,
      by: floorY,
      restitution: 0.55,
      active: true,
    },
    // Right inlane guide rail smoothly feeding the right flipper pivot
    {
      kind: 'segment',
      id: 'wall-right-inlane',
      tag: 'wall',
      ax: dividerX,
      ay: inlaneTopY,
      bx: 240,
      by: flipperY,
      restitution: 0.25,
      active: true,
    },
    // Lower side drain guards below the inlane guides so drained balls drop straight out
    {
      kind: 'segment',
      id: 'wall-left-drain-guard',
      tag: 'wall',
      ax: left,
      ay: inlaneTopY,
      bx: left,
      by: height + 40,
      restitution: 0.3,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-right-drain-guard',
      tag: 'wall',
      ax: dividerX,
      ay: inlaneTopY,
      bx: dividerX,
      by: height + 40,
      restitution: 0.3,
      active: true,
    },
    // Gentle upper-left shoulder bevel to keep shots lively
    {
      kind: 'segment',
      id: 'wall-left-bevel',
      tag: 'wall',
      ax: left,
      ay: archCy + 28,
      bx: left + 16,
      by: archCy + 54,
      restitution: 0.65,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-left-bevel-return',
      tag: 'wall',
      ax: left + 16,
      ay: archCy + 54,
      bx: left,
      by: archCy + 82,
      restitution: 0.65,
      active: true,
    },
  );

  // One-way gate across the launch lane exit: blocks balls moving rightward from playfield back into the lane
  const oneWayGate: SegmentCollider = {
    kind: 'segment',
    id: 'launch-oneway-gate',
    tag: 'oneway-gate',
    ax: dividerX,
    ay: gateTopY,
    bx: dividerX,
    by: gateBottomY,
    restitution: 0.5,
    oneWayNormalX: -1,
    oneWayNormalY: 0,
    active: true,
  };

  const flippers = {
    left: {
      side: 'left' as const,
      pivot: { x: 92, y: flipperY },
      length: 56,
      radius: 6.5,
      restAngle: 0.46,
      activeAngle: -0.5,
      upAngularSpeed: 19.5,
      downAngularSpeed: 14.5,
    },
    right: {
      side: 'right' as const,
      pivot: { x: 240, y: flipperY },
      length: 56,
      radius: 6.5,
      restAngle: Math.PI - 0.46,
      activeAngle: Math.PI + 0.5,
      upAngularSpeed: 19.5,
      downAngularSpeed: 14.5,
    },
  };

  const bumpers: BumperMechanicConfig[] = [
    {
      id: 'bumper-left',
      x: 98,
      y: Math.round(height * 0.35),
      radius: 18,
      kickSpeed: 590,
      label: '🍄',
    },
    {
      id: 'bumper-right',
      x: 234,
      y: Math.round(height * 0.35),
      radius: 18,
      kickSpeed: 590,
      label: '🍄',
    },
    {
      id: 'bumper-center',
      x: playfieldCenterX,
      y: Math.round(height * 0.44),
      radius: 17,
      kickSpeed: 560,
      label: '🍄',
    },
  ];

  const slingshots: SlingshotMechanicConfig[] = [
    {
      id: 'slingshot-left',
      p0: { x: 44, y: flipperY - 126 },
      p1: { x: 44, y: flipperY - 76 },
      p2: { x: 74, y: flipperY - 58 },
      kickSpeed: 640,
    },
    {
      id: 'slingshot-right',
      p0: { x: 288, y: flipperY - 126 },
      p1: { x: 288, y: flipperY - 76 },
      p2: { x: 258, y: flipperY - 58 },
      kickSpeed: 640,
    },
  ];

  const rollovers: RolloverMechanicConfig[] = [
    { id: 'rollover-1', x: 116, y: 62, radius: 11, label: '★' },
    { id: 'rollover-2', x: playfieldCenterX, y: 52, radius: 11, label: '★' },
    { id: 'rollover-3', x: 216, y: 62, radius: 11, label: '★' },
  ];

  const enemyAnchors: EnemyAnchorConfig[] = [
    {
      id: 'enemy-top',
      name: '小火团',
      x: playfieldCenterX,
      y: Math.round(height * 0.21),
      radius: 21,
      maxHp: 120,
      color: '#ff7b6b',
      accentColor: '#ffbe55',
      shape: 'ember',
    },
    {
      id: 'enemy-left',
      name: '泡泡团',
      x: 82,
      y: Math.round(height * 0.51),
      radius: 19,
      maxHp: 90,
      color: '#6ec8ff',
      accentColor: '#d9f4ff',
      shape: 'slime',
    },
    {
      id: 'enemy-right',
      name: '苔藓菇',
      x: 250,
      y: Math.round(height * 0.51),
      radius: 19,
      maxHp: 90,
      color: '#5bd1a4',
      accentColor: '#e2ffcf',
      shape: 'shroom',
    },
  ];

  const captureRing: CaptureRingMechanicConfig = {
    id: 'capture-ring',
    x: playfieldCenterX,
    y: Math.round(height * 0.33),
    radius: 22,
  };

  return {
    width: TABLE_WIDTH,
    height,
    playfieldCenterX,
    bounds: { left, right, top, bottom: height },
    launchLane: {
      dividerX,
      rightX: right,
      centerX: (dividerX + right) / 2, // 334
      gateTopY,
      gateBottomY,
      restY: floorY - 26,
      floorY,
    },
    walls,
    oneWayGate,
    flippers,
    bumpers,
    slingshots,
    rollovers,
    captureRing,
    enemyAnchors,
    archPoints,
  };
}
