import type { TableNumber } from '../data/biomes';
import type { TableHeightOption } from '../game/debugProbe';
import type { ElevatedRampDef } from './elevatedRamp';
import type { LockVaultDef } from './lockVault';
import type {
  BrazierMechanicConfig,
  BumperMechanicConfig,
  CaptureRingMechanicConfig,
  DropTargetMechanicConfig,
  ForgeAnvilMechanicConfig,
  GravityWellMechanicConfig,
  GuardPostMechanicConfig,
  KickbackMechanicConfig,
  MyceliumRingMechanicConfig,
  PressurePlateMechanicConfig,
  PrismReflectorMechanicConfig,
  PrismTurretMechanicConfig,
  RolloverMechanicConfig,
  RuneGateMechanicConfig,
  SlingshotMechanicConfig,
  SpinnerMechanicConfig,
  SporeGeyserMechanicConfig,
  StarWheelMechanicConfig,
} from './mechanics/builtInMechanics';
import type { CircleCollider, SegmentCollider } from './mechanics/types';
import {
  type BelfryGearFieldDef,
  type BoostZone,
  buildTwinDeckPresetForTable,
  type CampHoleConfig,
  type LowerLaunchExitDef,
  type PhantomPendulumDef,
  type StaticPostCap,
  TWIN_DECK_WORLD_HEIGHT,
  type TwinDeckGeometryMetrics,
} from './tablePresets';
import type { UpperBallistaDef } from './upperBallista';
import type { DiverterDef } from './upperDiverter';
import type { UpperSaucerDef } from './upperSaucer';
import type { Vec2 } from './vector';

export const TABLE_WIDTH = 360;
export const DEFAULT_TABLE_HEIGHT: TableHeightOption = 640;
export const TABLE_HEIGHT_OPTIONS: readonly TableHeightOption[] = [540, 600, 640, 660];
export const WORLD_HEIGHT = TWIN_DECK_WORLD_HEIGHT;

export interface FlipperGeometryConfig {
  readonly side: 'left' | 'right';
  readonly deck?: 'upper' | 'lower';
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
  readonly height: number;
  readonly worldHeight: number;
  readonly isTwinDeck: boolean;
  readonly singleScreen?: boolean;
  readonly tableNumber: TableNumber;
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
  readonly returnRailGates: readonly SegmentCollider[];
  readonly postCaps: readonly CircleCollider[];
  readonly boostZones: readonly BoostZone[];
  readonly flippers: {
    readonly left: FlipperGeometryConfig;
    readonly right: FlipperGeometryConfig;
    readonly upperLeft?: FlipperGeometryConfig;
    readonly upperRight?: FlipperGeometryConfig;
  };
  readonly bumpers: readonly BumperMechanicConfig[];
  readonly slingshots: readonly SlingshotMechanicConfig[];
  readonly rollovers: readonly RolloverMechanicConfig[];
  readonly captureRing?: CaptureRingMechanicConfig;
  readonly kickbacks: readonly KickbackMechanicConfig[];
  readonly dropTargets: readonly DropTargetMechanicConfig[];
  readonly spinners?: readonly SpinnerMechanicConfig[];
  readonly pressurePlates?: readonly PressurePlateMechanicConfig[];
  readonly braziers?: readonly BrazierMechanicConfig[];
  readonly sporeGeyser?: SporeGeyserMechanicConfig;
  readonly prismTurret?: PrismTurretMechanicConfig;
  readonly gravityWell?: GravityWellMechanicConfig;
  readonly forgeAnvil?: ForgeAnvilMechanicConfig;
  readonly phantomPendulum?: PhantomPendulumDef;
  readonly belfryGears?: readonly BelfryGearFieldDef[];
  readonly chestSafeSlots?: readonly Vec2[];
  readonly curseSafeSlots?: {
    readonly upper: readonly Vec2[];
    readonly lower: readonly Vec2[];
  };
  readonly campHole?: CampHoleConfig;
  readonly myceliumRing?: MyceliumRingMechanicConfig;
  readonly guardPost?: GuardPostMechanicConfig;
  readonly prismReflectors?: readonly PrismReflectorMechanicConfig[];
  readonly starWheel?: StarWheelMechanicConfig;
  readonly runeGates?: readonly RuneGateMechanicConfig[];
  readonly elevatedRamps?: readonly ElevatedRampDef[];
  readonly lockVault?: LockVaultDef;
  readonly diverter?: DiverterDef;
  readonly upperBallista?: UpperBallistaDef;
  readonly upperSaucer?: UpperSaucerDef;
  readonly lowerLaunchExit?: LowerLaunchExitDef;
  readonly enemyAnchors: readonly EnemyAnchorConfig[];
  readonly archPoints: readonly Vec2[];
  readonly metrics?: TwinDeckGeometryMetrics;
}

function makePostCapColliders(caps: readonly StaticPostCap[]): CircleCollider[] {
  return caps.map((c) => ({
    kind: 'circle',
    id: c.id,
    tag: 'wall',
    x: c.x,
    y: c.y,
    radius: c.radius,
    restitution: 0.78,
    kickSpeed: c.kickSpeed,
    active: true,
  }));
}

/**
 * Builds the 360x1280 continuous twin-deck pinball layout for Tables 1-4,
 * or the dedicated single-screen arena (y=640..1280) for Table 5.
 */
export function buildTwinDeckTableLayout(tableNumber: TableNumber = 1): TableLayout {
  const preset = buildTwinDeckPresetForTable(tableNumber);

  const flippers: TableLayout['flippers'] = {
    left: {
      side: 'left' as const,
      deck: 'lower' as const,
      pivot: preset.lowerFlippers.leftPivot,
      length: preset.lowerFlippers.length,
      radius: preset.lowerFlippers.radius,
      restAngle: 0.46,
      activeAngle: -0.5,
      upAngularSpeed: 16,
      downAngularSpeed: 14.5,
    },
    right: {
      side: 'right' as const,
      deck: 'lower' as const,
      pivot: preset.lowerFlippers.rightPivot,
      length: preset.lowerFlippers.length,
      radius: preset.lowerFlippers.radius,
      restAngle: Math.PI - 0.46,
      activeAngle: Math.PI + 0.5,
      upAngularSpeed: 16,
      downAngularSpeed: 14.5,
    },
    ...(preset.upperFlippers
      ? {
          upperLeft: {
            side: 'left' as const,
            deck: 'upper' as const,
            pivot: preset.upperFlippers.leftPivot,
            length: preset.upperFlippers.length,
            radius: preset.upperFlippers.radius,
            restAngle: 0.46,
            activeAngle: -0.5,
            upAngularSpeed: 16,
            downAngularSpeed: 14.5,
          },
          upperRight: {
            side: 'right' as const,
            deck: 'upper' as const,
            pivot: preset.upperFlippers.rightPivot,
            length: preset.upperFlippers.length,
            radius: preset.upperFlippers.radius,
            restAngle: Math.PI - 0.46,
            activeAngle: Math.PI + 0.5,
            upAngularSpeed: 16,
            downAngularSpeed: 14.5,
          },
        }
      : {}),
  };

  // Safe non-overlapping enemy anchor slots
  const enemyAnchors: EnemyAnchorConfig[] = preset.singleScreen
    ? [
        {
          id: 'enemy-top',
          name: '小火团',
          x: preset.playfieldCenterX,
          y: 796,
          radius: 22,
          maxHp: 120,
          color: '#ff7b6b',
          accentColor: '#ffbe55',
          shape: 'ember',
        },
        {
          id: 'enemy-left',
          name: '泡泡团',
          x: 94,
          y: 852,
          radius: 17,
          maxHp: 90,
          color: '#6ec8ff',
          accentColor: '#d9f4ff',
          shape: 'slime',
        },
        {
          id: 'enemy-lower',
          name: '苔藓菇',
          x: 238,
          y: 852,
          radius: 17,
          maxHp: 90,
          color: '#5bd1a4',
          accentColor: '#e2ffcf',
          shape: 'shroom',
        },
      ]
    : [
        {
          id: 'enemy-top',
          name: '小火团',
          x: preset.playfieldCenterX,
          y: 150,
          radius: 21,
          maxHp: 120,
          color: '#ff7b6b',
          accentColor: '#ffbe55',
          shape: 'ember',
        },
        {
          id: 'enemy-left',
          name: '泡泡团',
          x: 78,
          y: 396,
          radius: 19,
          maxHp: 90,
          color: '#6ec8ff',
          accentColor: '#d9f4ff',
          shape: 'slime',
        },
        {
          id: 'enemy-lower',
          name: '苔藓菇',
          x: preset.playfieldCenterX,
          y: 866,
          radius: 19,
          maxHp: 90,
          color: '#5bd1a4',
          accentColor: '#e2ffcf',
          shape: 'shroom',
        },
      ];

  return {
    width: TABLE_WIDTH,
    height: TWIN_DECK_WORLD_HEIGHT,
    worldHeight: TWIN_DECK_WORLD_HEIGHT,
    isTwinDeck: true,
    ...(preset.singleScreen ? { singleScreen: true } : {}),
    tableNumber,
    playfieldCenterX: preset.playfieldCenterX,
    bounds: {
      left: preset.left,
      right: preset.right,
      top: preset.top,
      bottom: TWIN_DECK_WORLD_HEIGHT,
    },
    launchLane: {
      dividerX: preset.dividerX,
      rightX: preset.right,
      centerX: (preset.dividerX + preset.right) / 2, // 333
      gateTopY: preset.gateTopY,
      gateBottomY: preset.gateBottomY,
      restY: preset.restY,
      floorY: preset.floorY,
    },
    walls: preset.walls,
    oneWayGate: preset.oneWayGate,
    returnRailGates: preset.returnRailGates,
    postCaps: makePostCapColliders(preset.postCaps),
    boostZones: preset.boostZones,
    flippers,
    bumpers: preset.bumpers,
    slingshots: preset.slingshots,
    rollovers: preset.rollovers,
    captureRing: preset.captureRing,
    kickbacks: preset.kickbacks,
    dropTargets: preset.dropTargets,
    spinners: preset.spinners,
    pressurePlates: preset.pressurePlates,
    braziers: preset.braziers,
    sporeGeyser: preset.sporeGeyser,
    prismTurret: preset.prismTurret,
    gravityWell: preset.gravityWell,
    forgeAnvil: preset.forgeAnvil,
    phantomPendulum: preset.phantomPendulum,
    belfryGears: preset.belfryGears,
    chestSafeSlots: preset.chestSafeSlots,
    curseSafeSlots: preset.curseSafeSlots,
    campHole: preset.campHole,
    myceliumRing: preset.myceliumRing,
    guardPost: preset.guardPost,
    prismReflectors: preset.prismReflectors,
    starWheel: preset.starWheel,
    runeGates: preset.runeGates,
    elevatedRamps: preset.elevatedRamps,
    lockVault: preset.lockVault,
    diverter: preset.diverter,
    upperBallista: preset.upperBallista,
    upperSaucer: preset.upperSaucer,
    lowerLaunchExit: preset.lowerLaunchExit,
    enemyAnchors,
    archPoints: preset.archPoints,
    metrics: preset.metrics,
  };
}

/**
 * Builds a closed, wedge-free single-deck table layout (540 / 600 / 640 / 660)
 * or delegates to the 360x1280 twin-deck layout when height === 1280.
 */
export function buildTableLayout(
  height: TableHeightOption | 1280,
  tableNumber: TableNumber = 1,
): TableLayout {
  if (height === 1280) {
    return buildTwinDeckTableLayout(tableNumber);
  }

  const left = 12;
  const right = 348;
  const top = 12;
  const dividerX = 320;
  const playfieldCenterX = (left + dividerX) / 2; // 166
  const floorY = height - 14;
  const flipperY = height - 62;

  const archCx = (left + right) / 2; // 180
  const archRx = (right - left) / 2; // 168
  const archRy = 98;
  const archCy = top + archRy; // 110
  const archSegments = 24;

  const archPoints: Vec2[] = [];
  for (let i = 0; i <= archSegments; i += 1) {
    const theta = Math.PI + (Math.PI * i) / archSegments;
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

  const gateTopY = 54;
  const gateBottomY = 108;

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
      deck: 'lower' as const,
      pivot: { x: 92, y: flipperY },
      length: 56,
      radius: 6.5,
      restAngle: 0.46,
      activeAngle: -0.5,
      upAngularSpeed: 16,
      downAngularSpeed: 14.5,
    },
    right: {
      side: 'right' as const,
      deck: 'lower' as const,
      pivot: { x: 240, y: flipperY },
      length: 56,
      radius: 6.5,
      restAngle: Math.PI - 0.46,
      activeAngle: Math.PI + 0.5,
      upAngularSpeed: 16,
      downAngularSpeed: 14.5,
    },
  };

  const bumpers: BumperMechanicConfig[] = [
    {
      id: 'bumper-left',
      x: 98,
      y: Math.round(height * 0.35),
      radius: 18,
      kickSpeed: 500,
      label: 'mushroom',
    },
    {
      id: 'bumper-right',
      x: 234,
      y: Math.round(height * 0.35),
      radius: 18,
      kickSpeed: 500,
      label: 'mushroom',
    },
    {
      id: 'bumper-center',
      x: playfieldCenterX,
      y: Math.round(height * 0.44),
      radius: 17,
      kickSpeed: 480,
      label: 'mushroom',
    },
  ];

  const slingshots: SlingshotMechanicConfig[] = [
    {
      id: 'slingshot-left',
      p0: { x: 44, y: flipperY - 126 },
      p1: { x: 44, y: flipperY - 76 },
      p2: { x: 74, y: flipperY - 58 },
      kickSpeed: 545,
    },
    {
      id: 'slingshot-right',
      p0: { x: 288, y: flipperY - 126 },
      p1: { x: 288, y: flipperY - 76 },
      p2: { x: 258, y: flipperY - 58 },
      kickSpeed: 545,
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
    worldHeight: height,
    isTwinDeck: false,
    tableNumber,
    playfieldCenterX,
    bounds: { left, right, top, bottom: height },
    launchLane: {
      dividerX,
      rightX: right,
      centerX: (dividerX + right) / 2,
      gateTopY,
      gateBottomY,
      restY: floorY - 26,
      floorY,
    },
    walls,
    oneWayGate,
    returnRailGates: [],
    postCaps: [],
    boostZones: [],
    flippers,
    bumpers,
    slingshots,
    rollovers,
    captureRing,
    kickbacks: [],
    dropTargets: [],
    spinners: [],
    enemyAnchors,
    archPoints,
  };
}
