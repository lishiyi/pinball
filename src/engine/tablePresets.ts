import type { TableNumber } from '../data/biomes';
import { buildLowerDeckWireformRamp, type ElevatedRampDef } from './elevatedRamp';
import { buildLowerDeckLockVault, type LockVaultDef } from './lockVault';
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
import type { SegmentCollider } from './mechanics/types';
import { buildUpperBallista, type UpperBallistaDef } from './upperBallista';
import { buildUpperArchDiverter, type DiverterDef } from './upperDiverter';
import { buildUpperSaucer, type UpperSaucerDef } from './upperSaucer';
import type { Vec2 } from './vector';

export type { DiverterDef, UpperBallistaDef, UpperSaucerDef };

export const TWIN_DECK_WIDTH = 360;
export const TWIN_DECK_WORLD_HEIGHT = 1280;
export const TWIN_DECK_SPLIT_Y = 640;

export interface BoostZone {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly accelX: number;
  readonly accelY: number;
  readonly maxUpwardSpeed?: number;
  readonly requireVyBelow?: number;
  readonly gravityScale?: number;
  readonly onlyInLaunchLane?: boolean;
}

export interface CampHoleConfig {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly holdSeconds: number;
  readonly ejectVx: number;
  readonly ejectVy: number;
  readonly cooldownSeconds: number;
}

export interface StaticPostCap {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly kickSpeed: number;
}

export interface TwinDeckGeometryMetrics {
  readonly launchLaneWidth: number;
  readonly topChannelWidths: readonly [number, number, number];
  readonly leftReturnRailWidth: number;
  readonly rightReturnRailWidth: number;
  readonly leftOutlaneWidth: number;
  readonly leftInlaneWidth: number;
  readonly rightInlaneWidth: number;
  readonly rightOutlaneWidth: number;
  readonly upperCenterDrainGap: number;
  readonly lowerCenterDrainGap: number;
}

export interface LowerLaunchExitDef {
  /** Launch lane Y coordinate where an ascending ball triggers one-way diversion into the lower deck. */
  readonly triggerY: number;
  /** Safe lower-deck playfield entry position just inside dividerX (zero static overlap). */
  readonly exitPos: Vec2;
  /** Exit launch angle in radians (pointing left / slightly down-left into lower-deck combat zone). */
  readonly exitAngle: number;
  /** Minimum normalized exit speed (u/s). */
  readonly minExitSpeed: number;
  /** Maximum normalized exit speed (u/s). */
  readonly maxExitSpeed: number;
}

export interface PhantomPendulumDef {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  /** Gentle P1 stabilizing speed multiplier per tick frame (~0.94 target rate). */
  readonly dampFactor: number;
  /** Controlled P2/P3 tangential deflection acceleration (u/s^2) while Boss charges >= 50%. */
  readonly deflectAccel: number;
}

export interface BelfryGearFieldDef {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  /** +1 = clockwise tangential swirl, -1 = counter-clockwise tangential swirl. */
  readonly dir: 1 | -1;
  /** Restrained tangential acceleration (u/s^2) applied to balls inside the gear field. */
  readonly accel: number;
}

export interface TwinDeckPresetData {
  readonly id: string;
  readonly name: string;
  readonly tableNumber: TableNumber;
  readonly singleScreen?: boolean;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly dividerX: number;
  readonly playfieldCenterX: number;
  readonly gateTopY: number;
  readonly gateBottomY: number;
  readonly floorY: number;
  readonly restY: number;
  readonly archPoints: readonly Vec2[];
  readonly walls: readonly SegmentCollider[];
  readonly oneWayGate: SegmentCollider;
  readonly returnRailGates: readonly SegmentCollider[];
  readonly postCaps: readonly StaticPostCap[];
  readonly boostZones: readonly BoostZone[];
  readonly upperFlipperY: number;
  readonly lowerFlipperY: number;
  readonly upperFlippers?: {
    readonly leftPivot: Vec2;
    readonly rightPivot: Vec2;
    readonly length: number;
    readonly radius: number;
  };
  readonly lowerFlippers: {
    readonly leftPivot: Vec2;
    readonly rightPivot: Vec2;
    readonly length: number;
    readonly radius: number;
  };
  readonly bumpers: readonly BumperMechanicConfig[];
  readonly slingshots: readonly SlingshotMechanicConfig[];
  readonly rollovers: readonly RolloverMechanicConfig[];
  readonly captureRing?: CaptureRingMechanicConfig;
  readonly kickbacks: readonly KickbackMechanicConfig[];
  readonly dropTargets: readonly DropTargetMechanicConfig[];
  readonly spinners: readonly SpinnerMechanicConfig[];
  readonly pressurePlates: readonly PressurePlateMechanicConfig[];
  readonly braziers: readonly BrazierMechanicConfig[];
  readonly sporeGeyser?: SporeGeyserMechanicConfig;
  readonly prismTurret?: PrismTurretMechanicConfig;
  readonly gravityWell?: GravityWellMechanicConfig;
  readonly forgeAnvil?: ForgeAnvilMechanicConfig;
  readonly phantomPendulum?: PhantomPendulumDef;
  readonly belfryGears?: readonly BelfryGearFieldDef[];
  readonly chestSafeSlots: readonly Vec2[];
  readonly curseSafeSlots: {
    readonly upper: readonly Vec2[];
    readonly lower: readonly Vec2[];
  };
  readonly campHole?: CampHoleConfig;
  readonly myceliumRing?: MyceliumRingMechanicConfig;
  readonly guardPost: GuardPostMechanicConfig;
  readonly prismReflectors: readonly PrismReflectorMechanicConfig[];
  readonly starWheel?: StarWheelMechanicConfig;
  readonly runeGates: readonly RuneGateMechanicConfig[];
  readonly elevatedRamps: readonly ElevatedRampDef[];
  readonly lockVault?: LockVaultDef;
  readonly diverter?: DiverterDef;
  readonly upperBallista?: UpperBallistaDef;
  readonly upperSaucer?: UpperSaucerDef;
  readonly lowerLaunchExit?: LowerLaunchExitDef;
  readonly metrics: TwinDeckGeometryMetrics;
}

/**
 * Builds the M2.5a Mushroom Grotto 360x1280 twin-deck preset.
 * Every narrow channel/rail/outlane maintains >= 28u clear width (design 29-31u),
 * and the upper center safe drain maintains 45.6u clear opening (spec 40-52u).
 */
export function buildMushroomGrottoTwinDeckPreset(): TwinDeckPresetData {
  const left = 14;
  const right = 348;
  const top = 12;
  const dividerX = 318; // Launch lane width = 348 - 318 = 30u
  const playfieldCenterX = (left + dividerX) / 2; // 166
  const floorY = TWIN_DECK_WORLD_HEIGHT - 14; // 1266
  const restY = floorY - 26; // 1240

  // Smooth elliptical arch guiding launched balls from right launch lane into the top 3 ★ channels
  const archCx = (left + right) / 2; // 181
  const archRx = (right - left) / 2; // 167
  const archRy = 98;
  const archCy = top + archRy; // 110
  const archSegments = 26;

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
      restitution: 0.42,
      active: true,
    });
  }

  const gateTopY = 54;
  const gateBottomY = 108;

  // Top 3 ★ channel dividers (centers 112, 148, 184, 220; post cap r=3 -> clear width = 30u each)
  // y=54..82 preserves >= 28.8u clearance under the elliptical arch at x=112 while opening 33u above Boss head
  const postCapR = 3;
  const dividerXs = [112, 148, 184, 220] as const;
  const topLaneTopY = 54;
  const topLaneBottomY = 82;
  const postCaps: StaticPostCap[] = [];

  for (let i = 0; i < dividerXs.length; i += 1) {
    const dx = dividerXs[i]!;
    walls.push({
      kind: 'segment',
      id: `top-lane-divider-${i}`,
      tag: 'wall',
      ax: dx,
      ay: topLaneTopY,
      bx: dx,
      by: topLaneBottomY,
      restitution: 0.55,
      active: true,
    });
    postCaps.push(
      { id: `top-lane-cap-top-${i}`, x: dx, y: topLaneTopY, radius: postCapR, kickSpeed: 0 },
      { id: `top-lane-cap-bot-${i}`, x: dx, y: topLaneBottomY, radius: postCapR, kickSpeed: 0 },
    );
  }

  // Return rail coordinates (left x=14..45, right x=287..318 -> 31u wall-to-wall, 29u at r=2 end post)
  const leftRailInnerX = 45;
  const rightRailInnerX = 287;
  const railBottomY = 836;
  const upperInlaneTopY = 524;
  const upperFlipperY = 578;
  const upperChuteBottomY = 610;
  const dividerRoofBottomY = 666;
  const lowerFlipperY = TWIN_DECK_WORLD_HEIGHT - 62; // 1218
  const lowerLaneDivTopY = 1104;
  const lowerLaneDivKneeY = 1168;
  const leftLaneDivX = 46;
  const rightLaneDivX = 286;

  walls.push(
    // Continuous outer left wall (top arch -> lower outlane knee)
    {
      kind: 'segment',
      id: 'wall-left-outer',
      tag: 'wall',
      ax: left,
      ay: archCy,
      bx: left,
      by: 1172,
      restitution: 0.52,
      active: true,
    },
    // Continuous outer right wall (launch lane outer edge)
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
    // Continuous launch lane divider wall separating main twin-deck playfield from plunger lane
    {
      kind: 'segment',
      id: 'wall-launch-divider',
      tag: 'wall',
      ax: dividerX,
      ay: gateBottomY,
      bx: dividerX,
      by: floorY,
      restitution: 0.52,
      active: true,
    },
    // Upper-left & upper-right shoulder bevels to deflect perimeter orbit shots into the mushroom nest
    {
      kind: 'segment',
      id: 'wall-upper-left-bevel-a',
      tag: 'wall',
      ax: left,
      ay: 176,
      bx: left + 14,
      by: 206,
      restitution: 0.65,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-upper-left-bevel-b',
      tag: 'wall',
      ax: left + 14,
      by: 236,
      ay: 206,
      bx: left,
      restitution: 0.65,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-upper-right-bevel-a',
      tag: 'wall',
      ax: dividerX,
      ay: 176,
      bx: dividerX - 14,
      by: 206,
      restitution: 0.65,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-upper-right-bevel-b',
      tag: 'wall',
      ax: dividerX - 14,
      ay: 206,
      bx: dividerX,
      by: 236,
      restitution: 0.65,
      active: true,
    },

    // --- Upper Deck Left 2-Target Standup Bank Bevels & Spacer (flush with left=14, face x=20) ---
    {
      kind: 'segment',
      id: 'wall-target-upper-left-bevel-top',
      tag: 'wall',
      ax: left,
      ay: 376,
      bx: 20,
      by: 394,
      restitution: 0.55,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-target-upper-left-spacer-1',
      tag: 'wall',
      ax: 20,
      ay: 418,
      bx: 20,
      by: 424,
      restitution: 0.55,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-target-upper-left-bevel-bot',
      tag: 'wall',
      ax: 20,
      ay: 448,
      bx: left,
      by: 464,
      restitution: 0.55,
      active: true,
    },

    // --- Upper Deck Right 2-Target Standup Bank Bevels & Spacer (flush with dividerX=318, face x=312) ---
    {
      kind: 'segment',
      id: 'wall-target-upper-right-bevel-top',
      tag: 'wall',
      ax: dividerX,
      ay: 376,
      bx: 312,
      by: 394,
      restitution: 0.55,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-target-upper-right-spacer-1',
      tag: 'wall',
      ax: 312,
      ay: 418,
      bx: 312,
      by: 424,
      restitution: 0.55,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-target-upper-right-bevel-bot',
      tag: 'wall',
      ax: 312,
      ay: 448,
      bx: dividerX,
      by: 464,
      restitution: 0.55,
      active: true,
    },

    // --- Upper-to-Lower Left Divider Block + Left Upward Return Rail (x=14..45) ---
    {
      kind: 'segment',
      id: 'wall-left-return-inner',
      tag: 'wall',
      ax: leftRailInnerX,
      ay: upperInlaneTopY,
      bx: leftRailInnerX,
      by: railBottomY,
      restitution: 0.5,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-upper-left-inlane',
      tag: 'wall',
      ax: leftRailInnerX,
      ay: upperInlaneTopY,
      bx: 91,
      by: upperFlipperY,
      restitution: 0.24,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-upper-left-chute',
      tag: 'wall',
      ax: 91,
      ay: upperFlipperY,
      bx: 91,
      by: upperChuteBottomY,
      restitution: 0.45,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-upper-left-roof',
      tag: 'wall',
      ax: 91,
      ay: upperChuteBottomY,
      bx: leftRailInnerX,
      by: dividerRoofBottomY,
      restitution: 0.55,
      active: true,
    },

    // --- Upper-to-Lower Right Divider Block + Right Upward Return Rail (x=287..318) ---
    {
      kind: 'segment',
      id: 'wall-right-return-inner',
      tag: 'wall',
      ax: rightRailInnerX,
      ay: upperInlaneTopY,
      bx: rightRailInnerX,
      by: railBottomY,
      restitution: 0.5,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-upper-right-inlane',
      tag: 'wall',
      ax: rightRailInnerX,
      ay: upperInlaneTopY,
      bx: 241,
      by: upperFlipperY,
      restitution: 0.24,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-upper-right-chute',
      tag: 'wall',
      ax: 241,
      ay: upperFlipperY,
      bx: 241,
      by: upperChuteBottomY,
      restitution: 0.45,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-upper-right-roof',
      tag: 'wall',
      ax: 241,
      ay: upperChuteBottomY,
      bx: rightRailInnerX,
      by: dividerRoofBottomY,
      restitution: 0.55,
      active: true,
    },

    // --- Lower Deck Left 3-Target Bank Bevels & Spacers (slight upward slant breaks horizontal loops) ---
    {
      kind: 'segment',
      id: 'wall-target-bevel-top',
      tag: 'wall',
      ax: left,
      ay: 892,
      bx: 22,
      by: 906,
      restitution: 0.55,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-target-spacer-1',
      tag: 'wall',
      ax: 24,
      ay: 938,
      bx: 24,
      by: 944,
      restitution: 0.55,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-target-spacer-2',
      tag: 'wall',
      ax: 26,
      ay: 976,
      bx: 26,
      by: 982,
      restitution: 0.55,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-target-bevel-bot',
      tag: 'wall',
      ax: 28,
      ay: 1014,
      bx: left,
      by: 1028,
      restitution: 0.55,
      active: true,
    },

    // --- Lower Deck Right 2-Target Bank Bevels & Spacer (staggered upward & slanted to break loops) ---
    {
      kind: 'segment',
      id: 'wall-target-right-bevel-top',
      tag: 'wall',
      ax: dividerX,
      ay: 986,
      bx: 310,
      by: 998,
      restitution: 0.55,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-target-right-spacer-1',
      tag: 'wall',
      ax: 307,
      ay: 1030,
      bx: 307,
      by: 1036,
      restitution: 0.55,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-target-right-bevel-bot',
      tag: 'wall',
      ax: 304,
      ay: 1068,
      bx: dividerX,
      by: 1080,
      restitution: 0.55,
      active: true,
    },

    // --- Lower Deck Left Inlane & Outlane ---
    {
      kind: 'segment',
      id: 'wall-lower-left-divider',
      tag: 'wall',
      ax: leftLaneDivX,
      ay: lowerLaneDivTopY,
      bx: leftLaneDivX,
      by: lowerLaneDivKneeY,
      restitution: 0.45,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-lower-left-inlane',
      tag: 'wall',
      ax: leftLaneDivX,
      ay: lowerLaneDivKneeY,
      bx: 92,
      by: lowerFlipperY,
      restitution: 0.24,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-lower-left-outlane',
      tag: 'wall',
      ax: left,
      ay: 1172,
      bx: 66,
      by: 1254,
      restitution: 0.3,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-left-drain-guard',
      tag: 'wall',
      ax: 66,
      ay: 1254,
      bx: 66,
      by: TWIN_DECK_WORLD_HEIGHT + 40,
      restitution: 0.3,
      active: true,
    },

    // --- Lower Deck Right Inlane & Outlane ---
    {
      kind: 'segment',
      id: 'wall-lower-right-divider',
      tag: 'wall',
      ax: rightLaneDivX,
      ay: lowerLaneDivTopY,
      bx: rightLaneDivX,
      by: lowerLaneDivKneeY,
      restitution: 0.45,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-lower-right-inlane',
      tag: 'wall',
      ax: rightLaneDivX,
      ay: lowerLaneDivKneeY,
      bx: 240,
      by: lowerFlipperY,
      restitution: 0.24,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-lower-right-outlane',
      tag: 'wall',
      ax: dividerX,
      ay: 1172,
      bx: 266,
      by: 1254,
      restitution: 0.3,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-right-drain-guard',
      tag: 'wall',
      ax: 266,
      ay: 1254,
      bx: 266,
      by: TWIN_DECK_WORLD_HEIGHT + 40,
      restitution: 0.3,
      active: true,
    },
  );

  // Rounded rubber posts on divider tips & rail mouths
  // (left & right lower deflectors removed to open symmetrical golden corridors to the elevated ramp and lock vault)
  postCaps.push(
    { id: 'post-left-rail-mouth', x: leftRailInnerX, y: railBottomY, radius: 2, kickSpeed: 0 },
    { id: 'post-right-rail-mouth', x: rightRailInnerX, y: railBottomY, radius: 2, kickSpeed: 0 },
    { id: 'post-left-lane-div', x: leftLaneDivX, y: lowerLaneDivTopY, radius: 3, kickSpeed: 0 },
    { id: 'post-right-lane-div', x: rightLaneDivX, y: lowerLaneDivTopY, radius: 3, kickSpeed: 0 },
  );

  // Launch lane exit one-way gate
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

  // Slanted one-way exit gates at top of left/right upward return rails:
  // Blocks balls falling down from upper deck (slides them cleanly onto upper inlanes),
  // while letting ascending lower-deck shots pass smoothly up into the upper deck!
  const returnRailGates: SegmentCollider[] = [
    {
      kind: 'segment',
      id: 'return-rail-gate-left',
      tag: 'oneway-gate',
      ax: left,
      ay: 494,
      bx: leftRailInnerX,
      by: upperInlaneTopY,
      restitution: 0.3,
      oneWayNormalX: 0.695,
      oneWayNormalY: -0.719,
      active: true,
    },
    {
      kind: 'segment',
      id: 'return-rail-gate-right',
      tag: 'oneway-gate',
      ax: dividerX,
      ay: 494,
      bx: rightRailInnerX,
      by: upperInlaneTopY,
      restitution: 0.3,
      oneWayNormalX: -0.695,
      oneWayNormalY: -0.719,
      active: true,
    },
  ];

  // Low-gravity + gentle upward boost zones for launch lane and return rails
  const boostZones: BoostZone[] = [
    {
      id: 'boost-launch-lane',
      minX: dividerX,
      maxX: right,
      minY: 96,
      maxY: restY - 4,
      accelX: 0,
      accelY: 0,
      requireVyBelow: -50,
      gravityScale: 0.36,
      onlyInLaunchLane: true,
    },
    {
      id: 'boost-return-rail-left',
      minX: left,
      maxX: leftRailInnerX,
      minY: 488,
      maxY: railBottomY,
      accelX: 0,
      accelY: -1050,
      maxUpwardSpeed: 840,
      requireVyBelow: -95,
      gravityScale: 0.35,
      onlyInLaunchLane: false,
    },
    {
      id: 'boost-return-rail-right',
      minX: rightRailInnerX,
      maxX: dividerX,
      minY: 488,
      maxY: railBottomY,
      accelX: 0,
      accelY: -1050,
      maxUpwardSpeed: 840,
      requireVyBelow: -95,
      gravityScale: 0.35,
      onlyInLaunchLane: false,
    },
  ];

  const bumpers: BumperMechanicConfig[] = [
    { id: 'bumper-upper-left', x: 92, y: 274, radius: 17, kickSpeed: 500, label: 'mushroom' },
    { id: 'bumper-upper-right', x: 240, y: 274, radius: 17, kickSpeed: 500, label: 'mushroom' },
    {
      id: 'bumper-upper-center',
      x: playfieldCenterX,
      y: 336,
      radius: 17,
      kickSpeed: 480,
      label: 'mushroom',
    },
    {
      id: 'bumper-lower-center',
      x: 138,
      y: 720,
      radius: 14,
      kickSpeed: 465,
      label: 'mushroom',
    },
    { id: 'bumper-lower-right', x: 196, y: 684, radius: 14, kickSpeed: 455, label: 'mushroom' },
  ];

  const slingshots: SlingshotMechanicConfig[] = [
    {
      id: 'slingshot-lower-left',
      p0: { x: 78, y: 1096 },
      p1: { x: 78, y: 1146 },
      p2: { x: 111, y: 1162 },
      kickSpeed: 530,
    },
    {
      id: 'slingshot-lower-right',
      p0: { x: 254, y: 1099 },
      p1: { x: 254, y: 1148 },
      p2: { x: 221, y: 1162 },
      kickSpeed: 530,
    },
  ];

  const rollovers: RolloverMechanicConfig[] = [
    { id: 'rollover-1', x: 130, y: 68, radius: 10, label: '★' },
    { id: 'rollover-2', x: playfieldCenterX, y: 68, radius: 10, label: '★' },
    { id: 'rollover-3', x: 202, y: 68, radius: 10, label: '★' },
  ];

  // Unique pink capture ring fixed at (166, 210) on the upper deck
  const captureRing: CaptureRingMechanicConfig = {
    id: 'capture-ring',
    x: 166,
    y: 210,
    radius: 22,
  };

  const kickbacks: KickbackMechanicConfig[] = [
    {
      id: 'kickback-left',
      side: 'left',
      x: (left + leftLaneDivX) * 0.5, // 30 (centerline of 32u left outlane x=14..46)
      y: 1148,
      radius: 14,
      kickSpeed: 1000,
      launchDir: { x: 0, y: -1 },
      pistonBaseY: 1172,
      initiallyArmed: true,
    },
    {
      id: 'kickback-right',
      side: 'right',
      x: (rightLaneDivX + dividerX) * 0.5, // 302 (centerline of 32u right outlane x=286..318, inside launch lane wall)
      y: 1148,
      radius: 14,
      kickSpeed: 1000,
      launchDir: { x: 0, y: -1 },
      pistonBaseY: 1172,
      initiallyArmed: false,
    },
  ];

  const dropTargets: DropTargetMechanicConfig[] = [
    { id: 'target-left-1', bank: 'left', ax: 22, ay: 906, bx: 24, by: 938, kickSpeed: 370 },
    { id: 'target-left-2', bank: 'left', ax: 24, ay: 944, bx: 26, by: 976, kickSpeed: 370 },
    { id: 'target-left-3', bank: 'left', ax: 26, ay: 982, bx: 28, by: 1014, kickSpeed: 370 },
    { id: 'target-right-1', bank: 'right', ax: 310, ay: 998, bx: 307, by: 1030, kickSpeed: 370 },
    { id: 'target-right-2', bank: 'right', ax: 307, ay: 1036, bx: 304, by: 1068, kickSpeed: 370 },
    // Upper-deck flush standup targets (left x=20, right x=312; clearing all 4 activates 8s Overdrive)
    {
      id: 'target-upper-left-1',
      bank: 'upper-left',
      ax: 20,
      ay: 394,
      bx: 20,
      by: 418,
      kickSpeed: 380,
    },
    {
      id: 'target-upper-left-2',
      bank: 'upper-left',
      ax: 20,
      ay: 424,
      bx: 20,
      by: 448,
      kickSpeed: 380,
    },
    {
      id: 'target-upper-right-1',
      bank: 'upper-right',
      ax: 312,
      ay: 394,
      bx: 312,
      by: 418,
      kickSpeed: 380,
    },
    {
      id: 'target-upper-right-2',
      bank: 'upper-right',
      ax: 312,
      ay: 424,
      bx: 312,
      by: 448,
      kickSpeed: 380,
    },
  ];

  // Zero-blocking high-speed spinners mounted across left & right upward return rail entrances
  const spinners: SpinnerMechanicConfig[] = [
    {
      id: 'spinner-left',
      side: 'left',
      ax: left + 2,
      ay: 790,
      bx: leftRailInnerX - 2,
      by: 790,
      cooldownSeconds: 0.25,
    },
    {
      id: 'spinner-right',
      side: 'right',
      ax: rightRailInnerX + 2,
      ay: 790,
      bx: dividerX - 2,
      by: 790,
      cooldownSeconds: 0.25,
    },
  ];

  // Zero-blocking embedded dungeon stone pressure plate (upper deck only; lower deck replaced by Elevated Wireform Ramp)
  const pressurePlates: PressurePlateMechanicConfig[] = [
    {
      id: 'pressure-plate-upper',
      deck: 'upper',
      x: 118,
      y: 488,
      radius: 14,
      cooldownSeconds: 6,
    },
  ];

  // Zero-blocking dungeon braziers (lighting all 3 activates 10s table-themed Enchanted Ball)
  const braziers: BrazierMechanicConfig[] = [
    { id: 'brazier-upper-outer', x: 62, y: 154, radius: 12, cooldownSeconds: 0.25 },
    { id: 'brazier-mid-right', x: 268, y: 214, radius: 12, cooldownSeconds: 0.25 },
    { id: 'brazier-mid-left', x: 72, y: 962, radius: 12, cooldownSeconds: 0.25 },
  ];

  // Table 1 unique pure force-field gimmick: periodic Spore Geyser (4s charge / 3s eruption)
  const sporeGeyser: SporeGeyserMechanicConfig = {
    id: 'spore-geyser',
    x: 106,
    y: 1024,
    radius: 22,
    chargeSeconds: 4,
    eruptSeconds: 3,
    forceX: -120,
    forceY: -1280,
    maxUpwardVy: -740,
  };

  // Verified zero-overlap, >=28u clearance safe slots for dynamic Sealed Dungeon Chest (r=15) & Curse Tile (r=22)
  const chestSafeSlots: Vec2[] = [
    { x: playfieldCenterX, y: 856 },
    { x: playfieldCenterX, y: 412 },
    { x: playfieldCenterX, y: 1068 },
  ];

  const curseSafeSlots = {
    upper: [
      { x: playfieldCenterX, y: 412 },
      { x: 214, y: 488 },
      { x: playfieldCenterX, y: 272 },
    ],
    lower: [
      { x: playfieldCenterX, y: 856 },
      { x: playfieldCenterX, y: 1068 },
      { x: playfieldCenterX, y: 1008 },
    ],
  };

  const campHole: CampHoleConfig = {
    id: 'camp-hole',
    x: 268,
    y: 956,
    radius: 16,
    holdSeconds: 0.4,
    ejectVx: -355,
    ejectVy: -650,
    cooldownSeconds: 1.6,
  };

  // Lower-deck center mycelium charge ring (3 passes fire a remote spore beam cannon)
  const myceliumRing: MyceliumRingMechanicConfig = {
    id: 'mycelium-ring',
    x: playfieldCenterX,
    y: 945,
    radius: 24,
    requiredCharges: 3,
    cooldownSeconds: 0.6,
  };

  // Timed center guard mushroom post raised for 8s when either target bank is cleared.
  // Anchored in the lower flipper drain gap center (x=166, y=1246, ~3.1u below resting tips y=1242.86)
  // so it clears the full flipper sweep (>=9.6u) while intercepting SDTM drains without obstructing shots.
  const guardPost: GuardPostMechanicConfig = {
    id: 'center-guard-post',
    x: playfieldCenterX,
    y: 1246,
    radius: 7,
    kickSpeed: 395,
    durationSeconds: 8,
  };

  const upperFlippers = {
    leftPivot: { x: 91, y: upperFlipperY },
    rightPivot: { x: 241, y: upperFlipperY },
    length: 51,
    radius: 6.5,
  };

  const lowerFlippers = {
    leftPivot: { x: 92, y: lowerFlipperY },
    rightPivot: { x: 240, y: lowerFlipperY },
    length: 56,
    radius: 6.5,
  };

  const restCos = Math.cos(0.46);
  const upperCenterDrainGap =
    upperFlippers.rightPivot.x -
    upperFlippers.leftPivot.x -
    2 * (upperFlippers.length * restCos + upperFlippers.radius);
  const lowerCenterDrainGap =
    lowerFlippers.rightPivot.x -
    lowerFlippers.leftPivot.x -
    2 * (lowerFlippers.length * restCos + lowerFlippers.radius);

  const metrics: TwinDeckGeometryMetrics = {
    launchLaneWidth: right - dividerX, // 30
    topChannelWidths: [
      dividerXs[1] - dividerXs[0] - 2 * postCapR, // 30
      dividerXs[2] - dividerXs[1] - 2 * postCapR, // 30
      dividerXs[3] - dividerXs[2] - 2 * postCapR, // 30
    ],
    leftReturnRailWidth: leftRailInnerX - left - 2, // 29 (31 wall-to-wall, 29 at end post)
    rightReturnRailWidth: dividerX - rightRailInnerX - 2, // 29
    leftOutlaneWidth: leftLaneDivX - 3 - left, // 29
    leftInlaneWidth: 78 - (leftLaneDivX + 3), // 29
    rightInlaneWidth: rightLaneDivX - 3 - 254, // 29
    rightOutlaneWidth: dividerX - (rightLaneDivX + 3), // 29
    upperCenterDrainGap, // ~45.6
    lowerCenterDrainGap, // ~34.6
  };

  return {
    id: 'mushroom_grotto',
    name: '荧光蘑菇林窟',
    tableNumber: 1,
    left,
    right,
    top,
    dividerX,
    playfieldCenterX,
    gateTopY,
    gateBottomY,
    floorY,
    restY,
    archPoints,
    walls,
    oneWayGate,
    returnRailGates,
    postCaps,
    boostZones,
    upperFlipperY,
    lowerFlipperY,
    upperFlippers,
    lowerFlippers,
    bumpers,
    slingshots,
    rollovers,
    captureRing,
    kickbacks,
    dropTargets,
    spinners,
    pressurePlates,
    braziers,
    sporeGeyser,
    chestSafeSlots,
    curseSafeSlots,
    campHole,
    myceliumRing,
    guardPost,
    prismReflectors: [],
    runeGates: [],
    elevatedRamps: [buildLowerDeckWireformRamp(1)],
    lockVault: buildLowerDeckLockVault(1),
    diverter: buildUpperArchDiverter(1),
    upperBallista: buildUpperBallista(1),
    upperSaucer: buildUpperSaucer(1),
    lowerLaunchExit: buildLowerLaunchExit(1, dividerX),
    metrics,
  };
}

/**
 * Builds the verified lower-deck launch-lane one-way diverter exit for Tables 1–4.
 * Placed directly below the right upward return rail mouth (railBottomY = 836, post at 287,836 r=2)
 * and well above campHole (268,956 r=16) & right drop targets (y=986), so the ball exits straight
 * through dividerX=318 into open lower playfield (x=302) with >= 29u clearance and feeds left/slightly
 * down-left across the lower combat zone without ever entering the right upward return rail.
 */
function buildLowerLaunchExit(tableNumber: TableNumber, dividerX: number): LowerLaunchExitDef {
  const exitX = dividerX - 16; // 302 (BALL_RADIUS + safe wall clearance)
  if (tableNumber === 2) {
    return {
      triggerY: 876,
      exitPos: { x: exitX, y: 876 },
      exitAngle: Math.PI - 0.1,
      minExitSpeed: 590,
      maxExitSpeed: 700,
    };
  }
  if (tableNumber === 3) {
    return {
      triggerY: 880,
      exitPos: { x: exitX, y: 880 },
      exitAngle: Math.PI - 0.14,
      minExitSpeed: 570,
      maxExitSpeed: 680,
    };
  }
  if (tableNumber === 4) {
    return {
      triggerY: 882,
      exitPos: { x: exitX, y: 882 },
      exitAngle: Math.PI - 0.11,
      minExitSpeed: 585,
      maxExitSpeed: 695,
    };
  }
  return {
    triggerY: 878,
    exitPos: { x: exitX, y: 878 },
    exitAngle: Math.PI - 0.12,
    minExitSpeed: 575,
    maxExitSpeed: 685,
  };
}

/**
 * Builds the M3 Table 2 (糖果水晶矿洞) 360x1280 twin-deck preset:
 * - Top 3 prism rollover channels (💎)
 * - Upper faceted Crystal Prism Reflector walls (left & right flanks) that refract shots & fire prism bolts
 * - Rotating Prism Laser Turret at upper-center axis (166, 412) firing piercing crystal lasers
 * - High-speed one-way crystal acceleration return rails & 10s crystal guard post
 */
export function buildCandyCrystalMineTwinDeckPreset(): TwinDeckPresetData {
  const base = buildMushroomGrottoTwinDeckPreset();
  const cx = base.playfieldCenterX;

  return {
    ...base,
    id: 'candy_crystal_mine',
    name: '糖果水晶矿洞',
    tableNumber: 2,
    elevatedRamps: [buildLowerDeckWireformRamp(2)],
    lockVault: buildLowerDeckLockVault(2),
    diverter: buildUpperArchDiverter(2),
    upperBallista: buildUpperBallista(2),
    upperSaucer: buildUpperSaucer(2),
    lowerLaunchExit: buildLowerLaunchExit(2, base.dividerX),
    boostZones: base.boostZones.map((zone) =>
      zone.id.startsWith('boost-return-rail-')
        ? {
            ...zone,
            accelY: -1280,
            maxUpwardSpeed: 950,
            gravityScale: 0.28,
          }
        : zone,
    ),
    rollovers: [
      { id: 'rollover-1', x: 130, y: 68, radius: 10, label: 'gem' },
      { id: 'rollover-2', x: cx, y: 68, radius: 10, label: 'gem' },
      { id: 'rollover-3', x: 202, y: 68, radius: 10, label: 'gem' },
    ],
    bumpers: [
      { id: 'bumper-upper-left', x: 96, y: 270, radius: 16, kickSpeed: 540, label: 'gem' },
      { id: 'bumper-upper-right', x: 236, y: 270, radius: 16, kickSpeed: 540, label: 'gem' },
      { id: 'bumper-upper-center', x: cx, y: 342, radius: 16, kickSpeed: 530, label: 'gem' },
      { id: 'bumper-lower-center', x: 138, y: 718, radius: 14, kickSpeed: 490, label: 'gem' },
      { id: 'bumper-lower-right', x: 196, y: 682, radius: 14, kickSpeed: 480, label: 'gem' },
    ],
    braziers: [
      { id: 'brazier-upper-outer', x: 270, y: 154, radius: 12, cooldownSeconds: 0.25 },
      { id: 'brazier-mid-left', x: 64, y: 214, radius: 12, cooldownSeconds: 0.25 },
      { id: 'brazier-lower-left', x: 72, y: 962, radius: 12, cooldownSeconds: 0.25 },
    ],
    sporeGeyser: undefined,
    prismTurret: {
      id: 'prism-turret',
      x: cx,
      y: 412,
      radius: 13,
      kickSpeed: 460,
      angularVelocity: 1.15,
      cooldownSeconds: 0.35,
      initialAngle: -Math.PI * 0.5,
    },
    chestSafeSlots: [
      { x: cx, y: 856 },
      { x: 114, y: 1022 },
      { x: cx, y: 1068 },
    ],
    curseSafeSlots: {
      upper: [
        { x: 214, y: 488 },
        { x: cx, y: 488 },
        { x: cx, y: 272 },
      ],
      lower: [
        { x: 114, y: 1022 },
        { x: cx, y: 856 },
        { x: cx, y: 1068 },
      ],
    },
    prismReflectors: [
      {
        id: 'prism-reflector-left',
        p0: { x: base.left, y: 286 },
        p1: { x: base.left + 14, y: 316 },
        p2: { x: base.left, y: 346 },
        kickSpeed: 560,
      },
      {
        id: 'prism-reflector-right',
        p0: { x: base.dividerX, y: 286 },
        p1: { x: base.dividerX - 14, y: 316 },
        p2: { x: base.dividerX, y: 346 },
        kickSpeed: 560,
      },
    ],
    myceliumRing: {
      ...base.myceliumRing!,
      theme: 'crystal',
      requiredCharges: 3,
      cooldownSeconds: 0.58,
    },
    slingshots: base.slingshots.map((s) => ({
      ...s,
      kickSpeed: 555,
    })),
    dropTargets: base.dropTargets.map((t) => ({
      ...t,
      kickSpeed: 405,
    })),
    guardPost: {
      ...base.guardPost,
      durationSeconds: 10,
      kickSpeed: 410,
    },
  };
}

/**
 * Builds the M3 Table 3 (星光古堡遗迹) 360x1280 twin-deck preset:
 * - Top 3 starlight rune channels (✦)
 * - Upper Rotating Star-Wheel diverter (replaces upper center bumper) with tangential spin deflection
 * - Astral Gravity Well at upper-center axis (166, 412) curving flyby shots with inner repulsion core
 * - Dual Rune Switch Gates (left & right upper orbits) triggering Twin Rune Resonance
 * - Lower 2-charge Starlight Warp Vortex (fires cosmic beam & warps ball directly to upper deck)
 */
export function buildStarlightRuinsTwinDeckPreset(): TwinDeckPresetData {
  const base = buildMushroomGrottoTwinDeckPreset();
  const cx = base.playfieldCenterX;

  return {
    ...base,
    id: 'starlight_ruins',
    name: '星光古堡遗迹',
    tableNumber: 3,
    elevatedRamps: [buildLowerDeckWireformRamp(3)],
    lockVault: buildLowerDeckLockVault(3),
    diverter: buildUpperArchDiverter(3),
    upperBallista: buildUpperBallista(3),
    upperSaucer: buildUpperSaucer(3),
    lowerLaunchExit: buildLowerLaunchExit(3, base.dividerX),
    boostZones: base.boostZones.map((zone) =>
      zone.id.startsWith('boost-return-rail-')
        ? {
            ...zone,
            accelY: -1180,
            maxUpwardSpeed: 900,
            gravityScale: 0.3,
          }
        : zone,
    ),
    rollovers: [
      { id: 'rollover-1', x: 130, y: 68, radius: 10, label: '✦' },
      { id: 'rollover-2', x: cx, y: 68, radius: 10, label: '✦' },
      { id: 'rollover-3', x: 202, y: 68, radius: 10, label: '✦' },
    ],
    bumpers: [
      { id: 'bumper-upper-left', x: 92, y: 274, radius: 16, kickSpeed: 530, label: '✦' },
      { id: 'bumper-upper-right', x: 240, y: 274, radius: 16, kickSpeed: 530, label: '✦' },
      { id: 'bumper-lower-center', x: 138, y: 722, radius: 14, kickSpeed: 480, label: '✦' },
      { id: 'bumper-lower-right', x: 196, y: 686, radius: 14, kickSpeed: 465, label: '✦' },
    ],
    sporeGeyser: undefined,
    gravityWell: {
      id: 'gravity-well',
      x: cx,
      y: 412,
      outerRadius: 56,
      coreRadius: 12,
      kickSpeed: 520,
      pullAccel: 420,
      tangentAccel: 210,
    },
    chestSafeSlots: [
      { x: cx, y: 856 },
      { x: 114, y: 1022 },
      { x: cx, y: 1068 },
    ],
    curseSafeSlots: {
      upper: [
        { x: 118, y: 488 },
        { x: 214, y: 488 },
        { x: cx, y: 272 },
      ],
      lower: [
        { x: 114, y: 1022 },
        { x: cx, y: 856 },
        { x: cx, y: 1068 },
      ],
    },
    starWheel: {
      id: 'star-wheel-upper-center',
      x: cx,
      y: 332,
      radius: 18,
      kickSpeed: 510,
      spinImpulse: 185,
      angularVelocity: 2.4,
    },
    runeGates: [
      { id: 'rune-gate-left', side: 'left', x: 64, y: 332, radius: 15, cooldownSeconds: 0.45 },
      { id: 'rune-gate-right', side: 'right', x: 268, y: 332, radius: 15, cooldownSeconds: 0.45 },
    ],
    myceliumRing: {
      ...base.myceliumRing!,
      theme: 'vortex',
      requiredCharges: 2,
      cooldownSeconds: 0.55,
      warpToUpper: true,
    },
    slingshots: base.slingshots.map((s) => ({
      ...s,
      kickSpeed: 545,
    })),
    dropTargets: base.dropTargets.map((t) => ({
      ...t,
      kickSpeed: 390,
    })),
  };
}

/**
 * Builds Table 4 (熔岩锻炉 / Magma Forge) 360x1280 twin-deck preset:
 * - Top 3 flame rollover channels (🔥)
 * - Upper Quenching Forge Anvil at open center axis (166, 392, r=14, 0.25s cooldown)
 * - Staggered center-right lower forged-iron bumper pair ((184,728 r=14), (228,788 r=14)) keeping the left-center ramp corridor wide open
 * - Lower 3-charge Furnace Bellows center pad (166, 945) + 9s counter-firing scorching Guard Post
 * - Verified zero-overlap, >=28u clearance safe slots for dynamic Sealed Dungeon Chest & Curse Tiles
 */
export function buildMagmaForgeTwinDeckPreset(): TwinDeckPresetData {
  const base = buildMushroomGrottoTwinDeckPreset();
  const cx = base.playfieldCenterX;

  return {
    ...base,
    id: 'magma_forge',
    name: '熔岩锻炉',
    tableNumber: 4,
    elevatedRamps: [buildLowerDeckWireformRamp(4)],
    lockVault: buildLowerDeckLockVault(4),
    diverter: buildUpperArchDiverter(4),
    upperBallista: buildUpperBallista(4),
    upperSaucer: buildUpperSaucer(4),
    lowerLaunchExit: buildLowerLaunchExit(4, base.dividerX),
    boostZones: base.boostZones.map((zone) =>
      zone.id.startsWith('boost-return-rail-')
        ? {
            ...zone,
            accelY: -1200,
            maxUpwardSpeed: 910,
            gravityScale: 0.3,
          }
        : zone,
    ),
    rollovers: [
      { id: 'rollover-1', x: 130, y: 68, radius: 10, label: 'flame' },
      { id: 'rollover-2', x: cx, y: 68, radius: 10, label: 'flame' },
      { id: 'rollover-3', x: 202, y: 68, radius: 10, label: 'flame' },
    ],
    bumpers: [
      { id: 'bumper-upper-left', x: 92, y: 274, radius: 16, kickSpeed: 530, label: 'flame' },
      { id: 'bumper-upper-right', x: 240, y: 274, radius: 16, kickSpeed: 530, label: 'flame' },
      { id: 'bumper-upper-center', x: cx, y: 326, radius: 15, kickSpeed: 500, label: 'flame' },
      { id: 'bumper-lower-center', x: 138, y: 724, radius: 14, kickSpeed: 480, label: 'anvil' },
      { id: 'bumper-lower-right', x: 196, y: 688, radius: 14, kickSpeed: 480, label: 'anvil' },
    ],
    sporeGeyser: undefined,
    forgeAnvil: {
      id: 'forge-anvil',
      x: cx,
      y: 392,
      radius: 14,
      kickSpeed: 485,
      cooldownSeconds: 0.25,
    },
    chestSafeSlots: [
      { x: cx, y: 896 },
      { x: 114, y: 1022 },
      { x: cx, y: 1068 },
    ],
    curseSafeSlots: {
      upper: [
        { x: 118, y: 488 },
        { x: 214, y: 488 },
        { x: cx, y: 272 },
      ],
      lower: [
        { x: 114, y: 1022 },
        { x: cx, y: 896 },
        { x: cx, y: 1068 },
      ],
    },
    myceliumRing: {
      ...base.myceliumRing!,
      theme: 'bellows',
      requiredCharges: 3,
      cooldownSeconds: 0.56,
    },
    guardPost: {
      ...base.guardPost,
      durationSeconds: 9,
      kickSpeed: 420,
    },
    slingshots: base.slingshots.map((s) => ({
      ...s,
      kickSpeed: 550,
    })),
    dropTargets: base.dropTargets.map((t) => ({
      ...t,
      kickSpeed: 395,
    })),
  };
}

/**
 * Builds Table 5 (幽影钟楼 / Shadow Belfry) dedicated single-screen 360x640 arena
 * mapped cleanly into virtual coordinates y = 640..1280 (`singleScreen: true`):
 * - Dedicated top Boss 3-bar HUD header reserve: y = 640..676 (zero arch overlap)
 * - Zone 1 (y = 676..748): Top 3 Clock-Inscription Rollovers (`🕰️`, 2 short dividers at x=148/184)
 *   with full Skill Shot & flipper lane-cycling, Dual Wing High-Speed Spinners, and rear Weakpoint Breach
 * - Zone 2 (y = 750..865): Giant True Boss (166, 796 r=28), Left-Wall Execution Sweeping Ballista (32, 796)
 *   active across all 3 phases, and Right Upper-Mid Clockwork Kickout Saucer (270, 790)
 * - Zone 3 (y = 875..1075): Midfield 3-Clockwork Pop-Bumper Cluster (5-hit / P3 4-hit Resonance Wave),
 *   Left 3 Physical Drop Targets (9s Guard Post + Kickback + 10s Ghost Ball),
 *   Right 3 Chrono Standup Targets (8s Chrono-Stasis Enchant), Lower-Mid Clockwork Pressure Plate (166, 1048),
 *   plus dynamic Clockwork Chest & Echo Bumper safe slots
 * - Zone 4 (y = 1094..1266): Verified safe bottom flippers, slingshots, dual kickbacks & 9s Guard Post
 */
export function buildShadowBelfryTwinDeckPreset(): TwinDeckPresetData {
  const left = 14;
  const right = 348;
  const top = 676; // Leaves y = 640..676 dedicated to the wide top 3-bar Boss HUD
  const dividerX = 318; // Launch lane width = 30u (>= 28u)
  const playfieldCenterX = (left + dividerX) / 2; // 166
  const floorY = TWIN_DECK_WORLD_HEIGHT - 14; // 1266
  const restY = floorY - 26; // 1240
  const lowerFlipperY = 1218;

  // Smooth gothic elliptical arch guiding launched balls from right launch lane behind the Boss
  const archCx = (left + right) / 2; // 181
  const archRx = (right - left) / 2; // 167
  const archRy = 82;
  const archCy = top + archRy; // 758
  const archSegments = 26;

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
      restitution: 0.42,
      active: true,
    });
  }

  // Zone 1: 2 short top rollover dividers (x = 148, 184; y = 710..732; cap r = 2.5 -> 31u center lane, >= 29.6u to arch, >= 35.9u to Boss)
  const topDividerXs = [148, 184] as const;
  const topLaneTopY = 710;
  const topLaneBottomY = 732;
  const topPostCapR = 2.5;
  const postCaps: StaticPostCap[] = [];
  for (let i = 0; i < topDividerXs.length; i += 1) {
    const dx = topDividerXs[i]!;
    walls.push({
      kind: 'segment',
      id: `top-lane-divider-${i}`,
      tag: 'wall',
      ax: dx,
      ay: topLaneTopY,
      bx: dx,
      by: topLaneBottomY,
      restitution: 0.55,
      active: true,
    });
    postCaps.push(
      { id: `top-lane-cap-top-${i}`, x: dx, y: topLaneTopY, radius: topPostCapR, kickSpeed: 0 },
      { id: `top-lane-cap-bot-${i}`, x: dx, y: topLaneBottomY, radius: topPostCapR, kickSpeed: 0 },
    );
  }

  const gateTopY = 711;
  const gateBottomY = 758;
  const leftLaneDivX = 46;
  const rightLaneDivX = 286;
  const lowerLaneDivTopY = 1094;
  const lowerLaneDivKneeY = 1156;

  walls.push(
    // Outer left & right vertical arena walls
    {
      kind: 'segment',
      id: 'wall-left-outer',
      tag: 'wall',
      ax: left,
      ay: archCy,
      bx: left,
      by: 1172,
      restitution: 0.52,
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
      restitution: 0.52,
      active: true,
    },

    // Left 3-Target Clockwork Drop Target Bank smooth lead-in bevels (x=17.5..18.5 clears x=30 kickback lane, no proud spacers)
    {
      kind: 'segment',
      id: 'wall-target-bevel-top',
      tag: 'wall',
      ax: left,
      ay: 926,
      bx: 17.5,
      by: 936,
      restitution: 0.52,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-target-bevel-bot',
      tag: 'wall',
      ax: 17.5,
      ay: 1022,
      bx: left,
      by: 1032,
      restitution: 0.52,
      active: true,
    },

    // Right 3-Target Chrono Standup Bank bevels & spacers (staggered vertically +12u vs left, x=314.5..313.5 clears x=302 kickback lane)
    {
      kind: 'segment',
      id: 'wall-target-right-bevel-top',
      tag: 'wall',
      ax: dividerX,
      ay: 938,
      bx: 314.5,
      by: 948,
      restitution: 0.52,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-target-right-spacer-1',
      tag: 'wall',
      ax: 313.5,
      ay: 974,
      bx: 313.5,
      by: 978,
      restitution: 0.52,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-target-right-spacer-2',
      tag: 'wall',
      ax: 313.5,
      ay: 1004,
      bx: 313.5,
      by: 1008,
      restitution: 0.52,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-target-right-bevel-bot',
      tag: 'wall',
      ax: 314.5,
      ay: 1034,
      bx: dividerX,
      by: 1044,
      restitution: 0.52,
      active: true,
    },

    // Verified safe Lower Left Inlane & Outlane
    {
      kind: 'segment',
      id: 'wall-lower-left-divider',
      tag: 'wall',
      ax: leftLaneDivX,
      ay: lowerLaneDivTopY,
      bx: leftLaneDivX,
      by: lowerLaneDivKneeY,
      restitution: 0.45,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-lower-left-inlane',
      tag: 'wall',
      ax: leftLaneDivX,
      ay: lowerLaneDivKneeY,
      bx: 92,
      by: lowerFlipperY,
      restitution: 0.24,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-lower-left-outlane',
      tag: 'wall',
      ax: left,
      ay: 1172,
      bx: 66,
      by: 1254,
      restitution: 0.3,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-left-drain-guard',
      tag: 'wall',
      ax: 66,
      ay: 1254,
      bx: 66,
      by: TWIN_DECK_WORLD_HEIGHT + 40,
      restitution: 0.3,
      active: true,
    },

    // Verified safe Lower Right Inlane & Outlane
    {
      kind: 'segment',
      id: 'wall-lower-right-divider',
      tag: 'wall',
      ax: rightLaneDivX,
      ay: lowerLaneDivTopY,
      bx: rightLaneDivX,
      by: lowerLaneDivKneeY,
      restitution: 0.45,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-lower-right-inlane',
      tag: 'wall',
      ax: rightLaneDivX,
      ay: lowerLaneDivKneeY,
      bx: 240,
      by: lowerFlipperY,
      restitution: 0.24,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-lower-right-outlane',
      tag: 'wall',
      ax: dividerX,
      ay: 1172,
      bx: 266,
      by: 1254,
      restitution: 0.3,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-right-drain-guard',
      tag: 'wall',
      ax: 266,
      ay: 1254,
      bx: 266,
      by: TWIN_DECK_WORLD_HEIGHT + 40,
      restitution: 0.3,
      active: true,
    },
  );

  postCaps.push(
    { id: 'post-left-lane-div', x: leftLaneDivX, y: lowerLaneDivTopY, radius: 3, kickSpeed: 0 },
    { id: 'post-right-lane-div', x: rightLaneDivX, y: lowerLaneDivTopY, radius: 3, kickSpeed: 0 },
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

  const boostZones: BoostZone[] = [
    {
      id: 'boost-launch-lane',
      minX: dividerX,
      maxX: right,
      minY: 740,
      maxY: restY - 4,
      accelX: 0,
      accelY: 0,
      requireVyBelow: -50,
      gravityScale: 0.36,
      onlyInLaunchLane: true,
    },
  ];

  // Zone 3: Midfield 3-Clockwork Pop-Bumper Cluster (>= 38u to P1 anchors, >= 60u pairwise, anti-loop whitelisted)
  const bumpers: BumperMechanicConfig[] = [
    { id: 'bumper-belfry-left', x: 108, y: 920, radius: 14, kickSpeed: 490, label: 'clock' },
    { id: 'bumper-belfry-right', x: 224, y: 920, radius: 14, kickSpeed: 490, label: 'clock' },
    {
      id: 'bumper-belfry-center',
      x: playfieldCenterX,
      y: 986,
      radius: 13,
      kickSpeed: 435,
      label: 'clock',
    },
  ];

  // Zone 1: Top 3 Clock-Inscription Rollovers (Skill Shot + Flipper Lane Change)
  const rollovers: RolloverMechanicConfig[] = [
    { id: 'rollover-1', x: 130, y: 721, radius: 10, label: 'clock' },
    { id: 'rollover-2', x: playfieldCenterX, y: 721, radius: 10, label: 'clock' },
    { id: 'rollover-3', x: 202, y: 721, radius: 10, label: 'clock' },
  ];

  // Zone 1: Dual Wing High-Speed Clockwork Spinners across left/right back-arch entrances (zero-blocking)
  const spinners: SpinnerMechanicConfig[] = [
    {
      id: 'spinner-left',
      side: 'left',
      ax: 18,
      ay: 748,
      bx: 58,
      by: 748,
      cooldownSeconds: 0.25,
    },
    {
      id: 'spinner-right',
      side: 'right',
      ax: 274,
      ay: 748,
      bx: 314,
      by: 748,
      cooldownSeconds: 0.25,
    },
  ];

  // Zone 3: Lower-Mid Clockwork Pressure Plate (zero-blocking floor sensor, 8s cooldown)
  const pressurePlates: PressurePlateMechanicConfig[] = [
    {
      id: 'pressure-plate-belfry',
      deck: 'lower',
      x: playfieldCenterX,
      y: 1048,
      radius: 13,
      cooldownSeconds: 8,
    },
  ];

  const slingshots: SlingshotMechanicConfig[] = [
    {
      id: 'slingshot-lower-left',
      p0: { x: 78, y: 1096 },
      p1: { x: 78, y: 1146 },
      p2: { x: 111, y: 1162 },
      kickSpeed: 470,
    },
    {
      id: 'slingshot-lower-right',
      p0: { x: 254, y: 1099 },
      p1: { x: 254, y: 1148 },
      p2: { x: 221, y: 1162 },
      kickSpeed: 470,
    },
  ];

  const kickbacks: KickbackMechanicConfig[] = [
    {
      id: 'kickback-left',
      side: 'left',
      x: (left + leftLaneDivX) * 0.5, // 30
      y: 1148,
      radius: 14,
      kickSpeed: 1000,
      launchDir: { x: 0, y: -1 },
      pistonBaseY: 1172,
      initiallyArmed: true,
    },
    {
      id: 'kickback-right',
      side: 'right',
      x: (rightLaneDivX + dividerX) * 0.5, // 302
      y: 1148,
      radius: 14,
      kickSpeed: 1000,
      launchDir: { x: 0, y: -1 },
      pistonBaseY: 1172,
      initiallyArmed: true,
    },
  ];

  // Zone 3: Left 3 Physical Clockwork Drop Targets (dropOnHit: true) & Right 3 Chrono Standup Targets (staggered vertically, slight slant)
  const dropTargets: DropTargetMechanicConfig[] = [
    {
      id: 'target-left-1',
      bank: 'left',
      ax: 17.5,
      ay: 936,
      bx: 18.5,
      by: 962,
      kickSpeed: 310,
      dropOnHit: true,
    },
    {
      id: 'target-left-2',
      bank: 'left',
      ax: 18.5,
      ay: 966,
      bx: 18.5,
      by: 992,
      kickSpeed: 310,
      dropOnHit: true,
    },
    {
      id: 'target-left-3',
      bank: 'left',
      ax: 18.5,
      ay: 996,
      bx: 17.5,
      by: 1022,
      kickSpeed: 310,
      dropOnHit: true,
    },
    { id: 'target-right-1', bank: 'right', ax: 314.5, ay: 948, bx: 313.5, by: 974, kickSpeed: 310 },
    {
      id: 'target-right-2',
      bank: 'right',
      ax: 313.5,
      ay: 978,
      bx: 313.5,
      by: 1004,
      kickSpeed: 310,
    },
    {
      id: 'target-right-3',
      bank: 'right',
      ax: 313.5,
      ay: 1008,
      bx: 314.5,
      by: 1034,
      kickSpeed: 310,
    },
  ];

  // Verified >= 35u clearance midfield safe slots for dynamic Clockwork Chest (r=15) & Curse Tiles (r=22)
  const chestSafeSlots: Vec2[] = [
    { x: playfieldCenterX, y: 892 },
    { x: 96, y: 1028 },
    { x: 236, y: 1028 },
  ];

  return {
    id: 'shadow_belfry',
    name: '幽影钟楼',
    tableNumber: 5,
    singleScreen: true,
    left,
    right,
    top,
    dividerX,
    playfieldCenterX,
    gateTopY,
    gateBottomY,
    floorY,
    restY,
    archPoints,
    walls,
    oneWayGate,
    returnRailGates: [],
    postCaps,
    boostZones,
    upperFlipperY: lowerFlipperY,
    lowerFlipperY,
    lowerFlippers: {
      leftPivot: { x: 92, y: lowerFlipperY },
      rightPivot: { x: 240, y: lowerFlipperY },
      length: 56,
      radius: 6.5,
    },
    bumpers,
    slingshots,
    rollovers,
    kickbacks,
    dropTargets,
    spinners,
    pressurePlates,
    braziers: [],
    phantomPendulum: {
      id: 'phantom-pendulum',
      x: playfieldCenterX,
      y: 952,
      radius: 58,
      dampFactor: 0.94,
      deflectAccel: 430,
    },
    belfryGears: [
      { id: 'belfry-gear-left', x: 116, y: 952, radius: 44, dir: -1, accel: 360 },
      { id: 'belfry-gear-right', x: 216, y: 952, radius: 44, dir: 1, accel: 360 },
    ],
    chestSafeSlots,
    curseSafeSlots: {
      upper: [],
      lower: [
        { x: playfieldCenterX, y: 892 },
        { x: 96, y: 1028 },
        { x: 236, y: 1028 },
      ],
    },
    guardPost: {
      id: 'guard-post-center',
      x: playfieldCenterX,
      y: 1222,
      radius: 8,
      durationSeconds: 9,
      kickSpeed: 420,
    },
    prismReflectors: [],
    runeGates: [],
    elevatedRamps: [],
    upperBallista: buildUpperBallista(5),
    upperSaucer: buildUpperSaucer(5),
    metrics: {
      launchLaneWidth: right - dividerX, // 30u
      topChannelWidths: [31, 31, 31],
      leftReturnRailWidth: 32,
      rightReturnRailWidth: 32,
      leftOutlaneWidth: leftLaneDivX - left, // 32u
      leftInlaneWidth: 32,
      rightInlaneWidth: 32,
      rightOutlaneWidth: dividerX - rightLaneDivX, // 32u
      upperCenterDrainGap: 45,
      lowerCenterDrainGap: 47.4,
    },
  };
}

export function buildTwinDeckPresetForTable(tableNumber: TableNumber): TwinDeckPresetData {
  if (tableNumber === 2) return buildCandyCrystalMineTwinDeckPreset();
  if (tableNumber === 3) return buildStarlightRuinsTwinDeckPreset();
  if (tableNumber === 4) return buildMagmaForgeTwinDeckPreset();
  if (tableNumber === 5) return buildShadowBelfryTwinDeckPreset();
  return buildMushroomGrottoTwinDeckPreset();
}
