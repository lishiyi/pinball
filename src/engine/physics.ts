import { DRAIN_DAMAGE_HP } from '../data/biomes';
import { createSeededRng, type SeededRng } from '../game/prng';
import type { CombatEventBus } from './combatEvents';
import {
  type ElevatedRampDef,
  type ElevatedRampSampleOut,
  sampleElevatedRamp,
} from './elevatedRamp';
import {
  createVaultState,
  isPointInsideVaultCavity,
  type LockVaultDef,
  pointToVaultSegmentDist,
  VAULT_BALL_SAVER_SECONDS,
  VAULT_EJECT_STAGGER_SECONDS,
  VAULT_EXIT_COOLDOWN_JACKPOT,
  VAULT_EXIT_COOLDOWN_MULTIBALL,
  VAULT_JACKPOT_HOLD_SECONDS,
  VAULT_LOCK1_HOLD_SECONDS,
  VAULT_MAX_ACTIVE_BALLS,
  VAULT_MULTIBALL_HOLD_SECONDS,
  VAULT_RESET_SAFE_CLEARANCE,
  type VaultCaptureMode,
  type VaultState,
} from './lockVault';
import type { CircleCollider, PhysicsCollider, SegmentCollider } from './mechanics/types';
import type { FlipperGeometryConfig, TableLayout } from './tableBuilder';
import {
  BALLISTA_BALL_COOLDOWN_SECONDS,
  BALLISTA_GLOBAL_COOLDOWN_SECONDS,
  BALLISTA_INPUT_GRACE_SECONDS,
  BALLISTA_LOAD_SECONDS,
  BALLISTA_MAX_AIM_SECONDS,
  BALLISTA_MUZZLE_OFFSET,
  BALLISTA_SHOT_BUFF_SECONDS,
  createUpperBallistaState,
  type UpperBallistaDef,
  type UpperBallistaState,
} from './upperBallista';
import {
  createDiverterState,
  DIVERTER_BALL_COOLDOWN,
  DIVERTER_FLUTTER_SECONDS,
  DIVERTER_MAX_EXIT_SPEED,
  DIVERTER_MIN_EXIT_SPEED,
  type DiverterDef,
  type DiverterState,
  getDiverterBladeTip,
  getDiverterFrontNormal,
} from './upperDiverter';
import {
  createUpperSaucerState,
  SAUCER_BALL_COOLDOWN_SECONDS,
  SAUCER_FAST_DROP_EJECT_ANGLES,
  SAUCER_FAST_DROP_HOLD_SECONDS,
  type UpperSaucerDef,
  type UpperSaucerState,
} from './upperSaucer';
import { clamp, closestPointOnSegment } from './vector';

export const SUB_DT = 1 / 480;
export const EPSILON = 1e-9;
export const MAX_FRAME_DT = 1 / 20;
export const MAX_SUBSTEPS = 24;
export const MAX_BALL_SPEED = 1300;
export const BALL_RADIUS = 11;
export const GRAVITY = 740;
export const AIR_DRAG_PER_SEC = 0.13;
export const BREEZE_STUCK_SECONDS = 5.0;
export const BREEZE_STUCK_MAX_SPEED = 18;
export const BREEZE_STUCK_MAX_RADIUS = 6;
export const FLIPPER_REST_ROLLING_DRAG_PER_SEC = 0.65;
export const FLIPPER_ROOT_DEAD_CENTER_MIN_SPEED = 68;
export const FLIPPER_ROOT_ROLLOFF_ACCEL = 420;
export const FLIPPER_ROOT_ROLLOFF_TARGET_SPEED = 120;
export const FLIPPER_REST_SLIDE_ACCEL = 280;
export const FLIPPER_REST_SLIDE_MAX_SPEED = 310;
export const TABLE_NUDGE_COOLDOWN_SECONDS = 2.5;
export const LOOP_WINDOW_SECONDS = 4.2;
export const LOOP_MIN_HITS = 9;
export const LOOP_MIN_SPAN_SECONDS = 1.6;
export const LOOP_BUMPER_FALLBACK_WINDOW_SECONDS = 6.0;
export const LOOP_BUMPER_FALLBACK_HITS = 20;
export const LOOP_BUMPER_FALLBACK_MAX_SPREAD = 48;
export const KICK_SPEED_JITTER = 0.035;
export const KICK_ANGLE_JITTER_RAD = 0.045;
export const BUBBLE_SHIELD_DURATION = 1.5;
export const RESPAWN_DELAY_SECONDS = 0.6;
export const RAMP_MIN_RIDE_SPEED = 340;
export const RAMP_MAX_RIDE_SPEED = 780;
export const RAMP_MIN_BALL_SPEED = 400;
export const RAMP_MIN_APPROACH_DOT = 0.45;
export const RAMP_FUNNEL_ARC_LENGTH = 30;
export const RAMP_EXIT_COOLDOWN_SECONDS = 0.5;
export const RAMP_REJECT_COOLDOWN_SECONDS = 0.35;
export const GUARD_POST_ONE_WAY_UPWARD_VY = -80;
export const GUARD_POST_DEAD_CENTER_DX = 2.0;
export const GUARD_POST_LATERAL_ESCAPE_SPEED = 78;
export const GUARD_POST_POPUP_UPWARD_SPEED = 240;

const RAMP_SAMPLE_SCRATCH: ElevatedRampSampleOut = {
  x: 0,
  y: 0,
  tx: 0,
  ty: -1,
  z: 0,
  dzDs: 0,
};

export type ShotZone = 'root' | 'mid' | 'tip' | null;
export type BallElevation = 'playfield' | 'elevated';

export interface BallRampRideState {
  rampId: string;
  distance: number;
  speed: number;
  /** Signed initial lateral offset along the entrance normal, smoothly funneled to 0. */
  entryLateralOffset?: number;
}

export interface FlipperInput {
  leftPressed: boolean;
  rightPressed: boolean;
  plungerHeld: boolean;
  plungerQuickLaunch?: boolean;
}

export type FlipperInputProvider = FlipperInput | ((tickIndex: number) => FlipperInput);

export interface BallState {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  inLaunchLane: boolean;
  /** True ONLY while resting on the plunger spring; becomes false the moment ball launches upward. */
  atPlungerRest: boolean;
  respawnTimer: number;
  bubbleShieldTimer: number;
  campHoldTimer: number;
  campHoleCooldown: number;
  stuckTimer: number;
  stuckAnchorX: number;
  stuckAnchorY: number;
  /** True for temporary dungeon chest ghost balls (0 drain damage, auto-expires). */
  isGhost: boolean;
  /** Remaining lifetime in seconds for ghost balls (0 for normal balls). */
  ghostTtl: number;
  /** True for temporary 18s Wizard Mode spirit balls (0 drain damage, never locks vault slots). */
  isWizardBall: boolean;
  /** Z-axis physics elevation layer ('playfield' = ground plane, 'elevated' = wireform ramp). */
  elevation: BallElevation;
  /** Normalized elevation above playfield (0..1) for shadow offset and Z-scale rendering. */
  rampZ: number;
  /** Active spline ride progress when `elevation === 'elevated'`, otherwise null. */
  rampRide: BallRampRideState | null;
  /** True while riding a cross-deck elevated wireform (drives smooth camera glide across y=640). */
  elevatedCrossDeck?: boolean;
  /** Per-ball exit cooldown preventing immediate ramp re-entry after landing. */
  rampExitCooldown: number;
  /** Per-ball cooldown preventing half-ramp reject spam. */
  rampRejectCooldown: number;
  /** Per-ball edge-detection latch while overlapping a ramp entrance mouth. */
  rampWasInEntry: boolean;
  /** Per-ball cooldown preventing immediate Lock Vault re-capture after ejection. */
  vaultExitCooldown: number;
  /** Per-ball 480Hz edge cooldown for Lock Vault drop targets. */
  vaultTargetCooldown: number;
  /** Per-ball 480Hz edge cooldown for closed Lock Vault inner gate clang feedback. */
  vaultGateCooldown: number;
  /** True while held inside the Lock Vault scoop animation. */
  vaultCaptured: boolean;
  /** Per-ball cooldown preventing immediate Upper Ballista re-capture after firing. */
  ballistaCooldown: number;
  /** Remaining duration of the Upper Ballista armor-piercing shot buff (+35% ballDirect + extra stagger). */
  ballistaShotTimer: number;
  /** True while held inside the Upper Sweeping Ballista. */
  ballistaCaptured: boolean;
  /** Per-ball cooldown preventing immediate Upper Saucer re-capture after ejection. */
  saucerCooldown: number;
  /** Remaining duration of empty-deck Saucer Charge buff (+15% next ballDirect hit). */
  saucerChargeTimer: number;
  /** True while held inside the Upper Kickout Saucer. */
  saucerCaptured: boolean;
  /** Recent active-kicker group keys used to detect high-speed infinite bounce loops. */
  loopHitKeys: string[];
  loopHitTimes: number[];
  loopHitXs: number[];
  loopHitYs: number[];
  loopHitIsBumper: boolean[];
  loopLastHitTime: number;
  rapidTrapCount: number;
  rapidTrapLastX: number;
  rapidTrapLastY: number;
  rapidTrapLastTime: number;
}

export interface FlipperState extends FlipperGeometryConfig {
  angle: number;
  angularVelocity: number;
  pressed: boolean;
  struckThisSweep: boolean;
}

export interface PlungerState {
  charge: number;
  wasHeld: boolean;
  lastLaunchSpeed: number;
  /** Raw plunger charge (0..1) captured at manual release for lower-diverter sweet-spot detection. */
  lastLaunchCharge: number;
}

export interface PhysicsContactCallback {
  onColliderHit?: (
    collider: PhysicsCollider,
    impactSpeed: number,
    nx: number,
    ny: number,
    ball: BallState,
  ) => void;
  onFlipperHit?: (side: 'left' | 'right', shotZone: ShotZone, exitSpeed: number) => void;
  /** Observational callback firing on any ball-flipper contact (active or resting) without altering physics. */
  onFlipperContact?: (side: 'left' | 'right', isLower: boolean, ball: BallState) => void;
  /** Observational callback firing at the exact 480Hz substep a ball exits the launch lane. */
  onLaunchLaneExit?: (ball: BallState) => void;
  /** Fires when an ascending launch-lane ball is diverted one-way into the lower deck. */
  onLowerLaunchExit?: (ball: BallState, exitSpeed: number, sweetSpot: boolean) => void;
  onCampHoleTrigger?: (ball: BallState, isFirstHealMode: boolean) => void;
  /** Optional 480Hz substep force hook for pure force fields (Spore Geyser, Gravity Well). */
  onSubstepForce?: (ball: BallState, dt: number) => void;
  /** Fires when a ball boards an elevated wireform ramp at sufficient approach speed. */
  onRampEnter?: (ball: BallState, ramp: ElevatedRampDef, approachSpeed: number) => void;
  /** Fires when a ball climbs partially into a ramp mouth and rolls back (half-ramp reject). */
  onRampReject?: (ball: BallState, ramp: ElevatedRampDef, approachSpeed: number) => void;
  /** Fires when an elevated ball completes the wireform ramp and lands back on the playfield. */
  onRampComplete?: (ball: BallState, ramp: ElevatedRampDef) => void;
  /** Fires when a ball drops one of the 3 Lock Vault drop targets. */
  onVaultTargetHit?: (
    ball: BallState,
    vault: LockVaultDef,
    targetIndex: 0 | 1 | 2,
    allCleared: boolean,
  ) => void;
  /** Fires when a ball rebounds off the closed inner iron gate behind the drop targets. */
  onVaultGateHit?: (ball: BallState, vault: LockVaultDef) => void;
  /** Fires when a ball enters the open Lock Vault scoop and starts its capture hold. */
  onVaultScoopCapture?: (ball: BallState, vault: LockVaultDef, mode: VaultCaptureMode) => void;
  /** Fires when a Lock Vault capture hold completes (lock1, multiball_start, or jackpot). */
  onVaultCaptureComplete?: (
    vault: LockVaultDef,
    mode: VaultCaptureMode,
    ball: BallState | null,
  ) => void;
  /** Fires when a staggered locked ball ejects from the Lock Vault scoop. */
  onVaultBallEjected?: (ball: BallState, vault: LockVaultDef) => void;
  /** Fires when the 5s multiball ball saver auto-plunges a replacement ball after a drain. */
  onVaultBallSaved?: (ball: BallState, vault: LockVaultDef) => void;
  /** Fires when the 6s Wizard Mode ball saver auto-plunges a replacement primary ball after a drain. */
  onWizardBallSaved?: (ball: BallState) => void;
  /** Fires on 480Hz sensor edge when an active playfield ball passes the upper arch orbit sensor. */
  onDiverterOrbitPass?: (ball: BallState, diverter: DiverterDef) => void;
  /** Fires on 480Hz front-face collision when the extended diverter cleanly deflects a ball. */
  onDiverterFrontDeflect?: (
    ball: BallState,
    diverter: DiverterDef,
    contactX: number,
    contactY: number,
  ) => void;
  /** Fires when a primary playfield ball is captured by the Upper Sweeping Ballista. */
  onBallistaCapture?: (ball: BallState, ballista: UpperBallistaDef) => void;
  /** Fires when the Upper Sweeping Ballista fires (manual flipper press or 3.2s auto fallback). */
  onBallistaFire?: (
    ball: BallState,
    ballista: UpperBallistaDef,
    angle: number,
    autoTimeout: boolean,
  ) => void;
  /** Fires when a primary playfield ball is captured by the Upper Kickout Saucer. */
  onSaucerCapture?: (ball: BallState, saucer: UpperSaucerDef) => void;
  /** Fires when the Upper Kickout Saucer completes its 0.40s hold and ejects the ball. */
  onSaucerEject?: (ball: BallState, saucer: UpperSaucerDef, angle: number) => void;
}

export interface PhysicsWorldOptions {
  readonly disableBreezeNudge?: boolean;
}

export interface PhysicsWorld {
  readonly layout: TableLayout;
  readonly seed: number;
  readonly rng: SeededRng;
  /** Primary ball reference (always points to balls[0]) for backward compatibility. */
  ball: BallState;
  balls: BallState[];
  nextBallId: number;
  flippers: {
    left: FlipperState;
    right: FlipperState;
    upperLeft?: FlipperState;
    upperRight?: FlipperState;
  };
  readonly allFlippers: FlipperState[];
  plunger: PlungerState;
  dynamicColliders: PhysicsCollider[];
  /** Extra attack-only strike radius (u) applied exclusively to `enemy` colliders (e.g. Table 3 Starfall Enchant). */
  enemyExtraHitRadius: number;
  disableBreezeNudge: boolean;
  campHoleInstantEject: boolean;
  /** True while Wizard Mode's initial 6s primary ball saver is active. */
  wizardSaverActive: boolean;
  /** True when upper deck has 0 alive enemies and lower deck has alive enemies (retracts upper flippers & opens center drop). */
  upperFastDropActive: boolean;
  /** True when lower deck has 0 alive enemies and upper deck has alive enemies (strengthens return-rail updraft). */
  lowerEmptyBoostActive: boolean;
  /** True when upper deck has 0 alive enemies and lower deck has alive enemies (auto-enables lower launch diverter). */
  lowerLaunchDiverterActive: boolean;
  vaultState: VaultState | null;
  diverterState: DiverterState | null;
  upperBallistaState: UpperBallistaState | null;
  upperSaucerState: UpperSaucerState | null;
  accumulator: number;
  tickIndex: number;
  elapsedTime: number;
  stuckTimer: number;
  breezeCount: number;
  loopDetectedCount: number;
  loopBreakCount: number;
  nudgeCount: number;
  nudgeCooldown: number;
  drainCount: number;
  lastShotSpeed: number;
  lastShotZone: ShotZone;
  maxObservedSpeed: number;
  lastSubsteps: number;
}

function resetBallLoopTracker(ball: BallState): void {
  ball.loopHitKeys.length = 0;
  ball.loopHitTimes.length = 0;
  ball.loopHitXs.length = 0;
  ball.loopHitYs.length = 0;
  ball.loopHitIsBumper.length = 0;
  ball.loopLastHitTime = -999;
  ball.rapidTrapCount = 0;
  ball.rapidTrapLastTime = -999;
}

export function clearBallRampState(ball: BallState): void {
  ball.elevation = 'playfield';
  ball.rampZ = 0;
  ball.rampRide = null;
  ball.elevatedCrossDeck = false;
  ball.rampExitCooldown = 0;
  ball.rampRejectCooldown = 0;
  ball.rampWasInEntry = false;
}

/**
 * Directly boards a playfield ball onto a named elevated wireform ramp (e.g. Table 5 Phase 3
 * Weakpoint Breach transferring the ball onto the Cross-Deck Belfry Wireform).
 */
export function boardBallOntoElevatedRamp(
  world: PhysicsWorld,
  ball: BallState,
  rampId: string,
  initSpeed = 580,
): boolean {
  const ramps = world.layout.elevatedRamps;
  if (!ramps || ramps.length === 0) return false;
  const ramp = ramps.find((r) => r.id === rampId);
  if (!ramp) return false;
  const clampedSpeed = clamp(initSpeed, RAMP_MIN_RIDE_SPEED, RAMP_MAX_RIDE_SPEED);
  ball.elevation = 'elevated';
  ball.rampZ = 0.05;
  ball.elevatedCrossDeck = Boolean(ramp.crossDeck);
  ball.rampRide = {
    rampId: ramp.id,
    distance: 0,
    speed: clampedSpeed,
    entryLateralOffset: 0,
  };
  ball.rampWasInEntry = true;
  ball.rampExitCooldown = 0;
  sampleElevatedRamp(ramp, 0, RAMP_SAMPLE_SCRATCH);
  ball.x = RAMP_SAMPLE_SCRATCH.x;
  ball.y = RAMP_SAMPLE_SCRATCH.y;
  ball.vx = RAMP_SAMPLE_SCRATCH.tx * clampedSpeed;
  ball.vy = RAMP_SAMPLE_SCRATCH.ty * clampedSpeed;
  ball.stuckTimer = 0;
  if (ball === world.ball) world.stuckTimer = 0;
  resetBallLoopTracker(ball);
  return true;
}

function makeFlipperState(cfg: FlipperGeometryConfig): FlipperState {
  return {
    ...cfg,
    angle: cfg.restAngle,
    angularVelocity: 0,
    pressed: false,
    struckThisSweep: false,
  };
}

export function createPhysicsWorld(
  layout: TableLayout,
  seed = 1337,
  dynamicColliders: readonly PhysicsCollider[] = [],
  options?: PhysicsWorldOptions,
): PhysicsWorld {
  const primaryBall: BallState = {
    id: 1,
    x: layout.launchLane.centerX,
    y: layout.launchLane.restY,
    vx: 0,
    vy: 0,
    radius: BALL_RADIUS,
    inLaunchLane: true,
    atPlungerRest: true,
    respawnTimer: 0,
    bubbleShieldTimer: 0,
    campHoldTimer: 0,
    campHoleCooldown: 0,
    stuckTimer: 0,
    stuckAnchorX: layout.launchLane.centerX,
    stuckAnchorY: layout.launchLane.restY,
    isGhost: false,
    ghostTtl: 0,
    isWizardBall: false,
    elevation: 'playfield',
    rampZ: 0,
    rampRide: null,
    rampExitCooldown: 0,
    rampRejectCooldown: 0,
    rampWasInEntry: false,
    vaultExitCooldown: 0,
    vaultTargetCooldown: 0,
    vaultGateCooldown: 0,
    vaultCaptured: false,
    ballistaCooldown: 0,
    ballistaShotTimer: 0,
    ballistaCaptured: false,
    saucerCooldown: 0,
    saucerChargeTimer: 0,
    saucerCaptured: false,
    loopHitKeys: [],
    loopHitTimes: [],
    loopHitXs: [],
    loopHitYs: [],
    loopHitIsBumper: [],
    loopLastHitTime: -999,
    rapidTrapCount: 0,
    rapidTrapLastX: 0,
    rapidTrapLastY: 0,
    rapidTrapLastTime: -999,
  };

  const left = makeFlipperState(layout.flippers.left);
  const right = makeFlipperState(layout.flippers.right);
  const upperLeft = layout.flippers.upperLeft
    ? makeFlipperState(layout.flippers.upperLeft)
    : undefined;
  const upperRight = layout.flippers.upperRight
    ? makeFlipperState(layout.flippers.upperRight)
    : undefined;

  const allFlippers: FlipperState[] = [left, right];
  if (upperLeft) allFlippers.push(upperLeft);
  if (upperRight) allFlippers.push(upperRight);

  return {
    layout,
    seed,
    rng: createSeededRng(seed),
    ball: primaryBall,
    balls: [primaryBall],
    nextBallId: 2,
    flippers: {
      left,
      right,
      ...(upperLeft ? { upperLeft } : {}),
      ...(upperRight ? { upperRight } : {}),
    },
    allFlippers,
    plunger: {
      charge: 0,
      wasHeld: false,
      lastLaunchSpeed: 0,
      lastLaunchCharge: 0,
    },
    dynamicColliders: [...dynamicColliders],
    enemyExtraHitRadius: 0,
    disableBreezeNudge: options?.disableBreezeNudge ?? false,
    campHoleInstantEject: false,
    wizardSaverActive: false,
    upperFastDropActive: false,
    lowerEmptyBoostActive: false,
    lowerLaunchDiverterActive: false,
    vaultState: layout.lockVault ? createVaultState() : null,
    diverterState: layout.diverter ? createDiverterState() : null,
    upperBallistaState: layout.upperBallista
      ? createUpperBallistaState(layout.upperBallista)
      : null,
    upperSaucerState: layout.upperSaucer ? createUpperSaucerState(layout.upperSaucer) : null,
    accumulator: 0,
    tickIndex: 0,
    elapsedTime: 0,
    stuckTimer: 0,
    breezeCount: 0,
    loopDetectedCount: 0,
    loopBreakCount: 0,
    nudgeCount: 0,
    nudgeCooldown: 0,
    drainCount: 0,
    lastShotSpeed: 0,
    lastShotZone: null,
    maxObservedSpeed: 0,
    lastSubsteps: 0,
  };
}

export function resetBallToLaunchLane(world: PhysicsWorld): void {
  const { launchLane } = world.layout;
  const ball = world.ball;
  ball.x = launchLane.centerX;
  ball.y = launchLane.restY;
  ball.vx = 0;
  ball.vy = 0;
  ball.inLaunchLane = true;
  ball.atPlungerRest = true;
  ball.respawnTimer = 0;
  ball.campHoldTimer = 0;
  ball.campHoleCooldown = 0;
  ball.stuckTimer = 0;
  ball.stuckAnchorX = launchLane.centerX;
  ball.stuckAnchorY = launchLane.restY;
  ball.isGhost = false;
  ball.ghostTtl = 0;
  ball.isWizardBall = false;
  ball.vaultExitCooldown = 0;
  ball.vaultTargetCooldown = 0;
  ball.vaultGateCooldown = 0;
  ball.vaultCaptured = false;
  ball.ballistaCooldown = 0;
  ball.ballistaShotTimer = 0;
  ball.ballistaCaptured = false;
  ball.saucerCooldown = 0;
  ball.saucerChargeTimer = 0;
  ball.saucerCaptured = false;
  clearBallRampState(ball);
  resetBallLoopTracker(ball);
  world.balls = [ball];
  world.plunger.charge = 0;
  world.plunger.wasHeld = false;
  world.plunger.lastLaunchCharge = 0;
  world.stuckTimer = 0;
}

/**
 * Grants or refreshes the lower-deck bottom bubble shield across all active balls
 * using unified Math.max semantics across relics, skills, chest, and Multiball.
 */
export function grantBottomShield(world: PhysicsWorld, durationSeconds: number): void {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return;
  for (let i = 0; i < world.balls.length; i += 1) {
    const b = world.balls[i]!;
    b.bubbleShieldTimer = Math.max(b.bubbleShieldTimer, durationSeconds);
  }
}

/**
 * Spawns a new pinball in the launch lane and immediately executes a smooth
 * Auto-Plunge into the main playfield (used by Lock Vault LOCK 1/2, ball savers,
 * and Wizard Mode spirit ball launches). Enforces the global VAULT_MAX_ACTIVE_BALLS (3) hard cap.
 */
export function autoPlungeBallFromLaunchLane(
  world: PhysicsWorld,
  eventBus?: CombatEventBus,
  shieldSeconds = BUBBLE_SHIELD_DURATION,
  options?: {
    readonly isWizardBall?: boolean;
  },
): BallState | null {
  const isWizardBall = options?.isWizardBall ?? false;
  if (world.balls.length >= VAULT_MAX_ACTIVE_BALLS) {
    if (isWizardBall) {
      return null;
    }
    const ghostIdx = world.balls.findIndex((b) => b.isGhost);
    const evictIdx = ghostIdx >= 0 ? ghostIdx : world.balls.findIndex((b) => b.isWizardBall);
    if (evictIdx >= 0) {
      world.balls.splice(evictIdx, 1);
      if (world.balls.length > 0) world.ball = world.balls[0]!;
    } else {
      return null;
    }
  }
  const { launchLane, isTwinDeck } = world.layout;
  const launchSpeed = isTwinDeck
    ? 1120 + world.rng.range(-18, 18)
    : 1100 + world.rng.range(-18, 22);
  const fresh: BallState = {
    id: world.nextBallId,
    x: launchLane.centerX,
    y: launchLane.restY,
    vx: 0,
    vy: -launchSpeed,
    radius: BALL_RADIUS,
    inLaunchLane: true,
    atPlungerRest: false,
    respawnTimer: 0,
    bubbleShieldTimer: shieldSeconds,
    campHoldTimer: 0,
    campHoleCooldown: 0,
    stuckTimer: 0,
    stuckAnchorX: launchLane.centerX,
    stuckAnchorY: launchLane.restY,
    isGhost: false,
    ghostTtl: 0,
    isWizardBall,
    elevation: 'playfield',
    rampZ: 0,
    rampRide: null,
    rampExitCooldown: 0,
    rampRejectCooldown: 0,
    rampWasInEntry: false,
    vaultExitCooldown: 0,
    vaultTargetCooldown: 0,
    vaultGateCooldown: 0,
    vaultCaptured: false,
    ballistaCooldown: 0,
    ballistaShotTimer: 0,
    ballistaCaptured: false,
    saucerCooldown: 0,
    saucerChargeTimer: 0,
    saucerCaptured: false,
    loopHitKeys: [],
    loopHitTimes: [],
    loopHitXs: [],
    loopHitYs: [],
    loopHitIsBumper: [],
    loopLastHitTime: -999,
    rapidTrapCount: 0,
    rapidTrapLastX: 0,
    rapidTrapLastY: 0,
    rapidTrapLastTime: -999,
  };
  world.nextBallId += 1;
  clampBallSpeed(fresh);
  world.balls.push(fresh);
  world.ball = world.balls[0]!;
  world.plunger.charge = 0;
  world.plunger.wasHeld = false;
  world.plunger.lastLaunchSpeed = launchSpeed;
  world.plunger.lastLaunchCharge = 0;
  eventBus?.push('ball-launched', fresh.x, fresh.y, launchSpeed);
  return fresh;
}

/**
 * Spawns an extra pinball directly onto the playfield (never entering the launch lane),
 * enforcing `options.maxBalls` (default 2 for chest/rank5; capped at VAULT_MAX_ACTIVE_BALLS = 3).
 */
export function spawnExtraBall(
  world: PhysicsWorld,
  x: number,
  y: number,
  vx: number,
  vy: number,
  shieldSeconds = 0,
  options?: {
    readonly isGhost?: boolean;
    readonly ghostTtl?: number;
    readonly isWizardBall?: boolean;
    readonly maxBalls?: number;
    readonly vaultExitCooldown?: number;
  },
): BallState | null {
  const cap = Math.min(VAULT_MAX_ACTIVE_BALLS, Math.max(1, options?.maxBalls ?? 2));
  if (world.balls.length >= cap) {
    if (shieldSeconds > 0) {
      grantBottomShield(world, shieldSeconds);
    }
    return null;
  }

  const inheritedShield = Math.max(world.ball?.bubbleShieldTimer ?? 0, shieldSeconds);
  const isGhost = options?.isGhost ?? false;
  const isWizardBall = options?.isWizardBall ?? false;
  const extra: BallState = {
    id: world.nextBallId,
    x,
    y,
    vx,
    vy,
    radius: BALL_RADIUS,
    inLaunchLane: false,
    atPlungerRest: false,
    respawnTimer: 0,
    bubbleShieldTimer: inheritedShield,
    campHoldTimer: 0,
    campHoleCooldown: 0,
    stuckTimer: 0,
    stuckAnchorX: x,
    stuckAnchorY: y,
    isGhost,
    ghostTtl: isGhost ? (options?.ghostTtl ?? 12) : 0,
    isWizardBall,
    elevation: 'playfield',
    rampZ: 0,
    rampRide: null,
    rampExitCooldown: 0,
    rampRejectCooldown: 0,
    rampWasInEntry: false,
    vaultExitCooldown: options?.vaultExitCooldown ?? 0,
    vaultTargetCooldown: 0,
    vaultGateCooldown: 0,
    vaultCaptured: false,
    ballistaCooldown: 0,
    ballistaShotTimer: 0,
    ballistaCaptured: false,
    saucerCooldown: 0,
    saucerChargeTimer: 0,
    saucerCaptured: false,
    loopHitKeys: [],
    loopHitTimes: [],
    loopHitXs: [],
    loopHitYs: [],
    loopHitIsBumper: [],
    loopLastHitTime: -999,
    rapidTrapCount: 0,
    rapidTrapLastX: 0,
    rapidTrapLastY: 0,
    rapidTrapLastTime: -999,
  };
  world.nextBallId += 1;
  clampBallSpeed(extra);
  world.balls.push(extra);
  world.ball = world.balls[0]!;
  if (inheritedShield > 0) {
    grantBottomShield(world, inheritedShield);
  }
  return extra;
}

/**
 * Applies a player-triggered classic pinball table nudge/shake to all live balls in play.
 * Enforces a short cooldown to prevent spam while reliably breaking repetitive bounce rhythms.
 */
export function applyTableNudge(world: PhysicsWorld, eventBus?: CombatEventBus): boolean {
  if (world.nudgeCooldown > 0) return false;

  const { layout } = world;
  let nudgedAny = false;
  let focusX = layout.playfieldCenterX;
  let focusY = layout.height * 0.5;

  for (let i = 0; i < world.balls.length; i += 1) {
    const ball = world.balls[i]!;
    if (
      ball.inLaunchLane ||
      ball.respawnTimer > 0 ||
      ball.campHoldTimer > 0 ||
      ball.elevation === 'elevated'
    ) {
      continue;
    }
    const inwardDir = ball.x >= layout.playfieldCenterX ? -1 : 1;
    const lateralKick = inwardDir * world.rng.range(140, 220) + world.rng.range(-75, 75);
    ball.vx += lateralKick;
    ball.vy = Math.min(ball.vy - 240, -340);
    clampBallSpeed(ball);
    ball.stuckTimer = 0;
    ball.stuckAnchorX = ball.x;
    ball.stuckAnchorY = ball.y;
    resetBallLoopTracker(ball);
    if (!nudgedAny) {
      focusX = ball.x;
      focusY = ball.y;
    }
    nudgedAny = true;
  }

  if (!nudgedAny) return false;

  world.stuckTimer = 0;
  world.nudgeCount += 1;
  world.nudgeCooldown = TABLE_NUDGE_COOLDOWN_SECONDS;
  eventBus?.push('table-nudge', focusX, focusY, 1);
  return true;
}

function normalizeLoopKey(colliderId: string): string {
  if (colliderId.startsWith('target-right-')) return 'target-right';
  if (colliderId.startsWith('target-left-')) return 'target-left';
  if (colliderId.startsWith('target-upper-left-')) return 'target-upper-left';
  if (colliderId.startsWith('target-upper-right-')) return 'target-upper-right';
  return colliderId;
}

function isBumperLoopCollider(colliderId: string, colliderTag?: string): boolean {
  return (
    colliderTag === 'bumper' ||
    colliderTag === 'echo-bumper' ||
    colliderTag === 'dungeon-chest' ||
    colliderTag === 'prism-turret' ||
    colliderTag === 'gravity-well-core' ||
    colliderTag === 'forge-anvil' ||
    colliderId.startsWith('bumper-') ||
    colliderId.startsWith('echo-bumper-') ||
    colliderId.startsWith('dungeon-chest-') ||
    colliderId.startsWith('prism-turret') ||
    colliderId.startsWith('gravity-well') ||
    colliderId.startsWith('forge-anvil')
  );
}

function recordKickerHit(
  world: PhysicsWorld,
  ball: BallState,
  colliderId: string,
  colliderTag?: string,
): void {
  const now = world.elapsedTime;
  const dtRapid = now - ball.rapidTrapLastTime;
  const distRapid = Math.hypot(ball.x - ball.rapidTrapLastX, ball.y - ball.rapidTrapLastY);
  if (dtRapid < 0.04 && distRapid < 10) {
    ball.rapidTrapCount += 1;
  } else if (dtRapid > 0.12 || distRapid > 24) {
    ball.rapidTrapCount = 0;
  }
  ball.rapidTrapLastX = ball.x;
  ball.rapidTrapLastY = ball.y;
  ball.rapidTrapLastTime = now;

  // Enemy hits deal combat damage and mutate board state; never treat them as static geometry loops.
  if (colliderTag === 'enemy') {
    return;
  }

  const key = normalizeLoopKey(colliderId);
  const lastIdx = ball.loopHitKeys.length - 1;
  // Deduplicate same-contact substep chatter while still recording distinct bounces
  if (
    lastIdx >= 0 &&
    ball.loopHitKeys[lastIdx] === key &&
    now - ball.loopHitTimes[lastIdx]! < 0.045
  ) {
    return;
  }

  ball.loopHitKeys.push(key);
  ball.loopHitTimes.push(now);
  ball.loopHitXs.push(ball.x);
  ball.loopHitYs.push(ball.y);
  ball.loopHitIsBumper.push(isBumperLoopCollider(colliderId, colliderTag));
  ball.loopLastHitTime = now;

  // Keep hits within the bumper fallback interval (and cap buffer length at 24)
  while (
    ball.loopHitTimes.length > 0 &&
    (now - ball.loopHitTimes[0]! > LOOP_BUMPER_FALLBACK_WINDOW_SECONDS ||
      ball.loopHitTimes.length > 24)
  ) {
    ball.loopHitKeys.shift();
    ball.loopHitTimes.shift();
    ball.loopHitXs.shift();
    ball.loopHitYs.shift();
    ball.loopHitIsBumper.shift();
  }
}

function checkAndBreakBallLoop(
  world: PhysicsWorld,
  ball: BallState,
  isActivelyCradling: boolean,
  eventBus?: CombatEventBus,
): boolean {
  if (ball.inLaunchLane || isActivelyCradling) {
    return false;
  }

  const now = world.elapsedTime;
  if (ball.loopHitTimes.length > 0 && now - ball.loopLastHitTime > 2.2) {
    resetBallLoopTracker(ball);
    return false;
  }

  // Case 1: High-frequency micro-trap (e.g. wedged in a tight corner or polygon pocket)
  const isRapidMicroTrap = ball.rapidTrapCount >= 18;

  // Case 2: High-speed periodic bounce loop on static kickers (excluding fun mushroom bumper combos)
  let isPeriodicLoop = false;
  const totalHits = ball.loopHitKeys.length;
  if (totalHits >= LOOP_MIN_HITS) {
    let recentStart = totalHits;
    let recentNonBumperCount = 0;

    let allMinX = Number.POSITIVE_INFINITY;
    let allMaxX = Number.NEGATIVE_INFINITY;
    let allMinY = Number.POSITIVE_INFINITY;
    let allMaxY = Number.NEGATIVE_INFINITY;
    let recentMinX = Number.POSITIVE_INFINITY;
    let recentMaxX = Number.NEGATIVE_INFINITY;
    let recentMinY = Number.POSITIVE_INFINITY;
    let recentMaxY = Number.NEGATIVE_INFINITY;

    for (let i = 0; i < totalHits; i += 1) {
      const hx = ball.loopHitXs[i]!;
      const hy = ball.loopHitYs[i]!;
      if (hx < allMinX) allMinX = hx;
      if (hx > allMaxX) allMaxX = hx;
      if (hy < allMinY) allMinY = hy;
      if (hy > allMaxY) allMaxY = hy;

      if (now - ball.loopHitTimes[i]! <= LOOP_WINDOW_SECONDS) {
        if (recentStart === totalHits) recentStart = i;
        if (hx < recentMinX) recentMinX = hx;
        if (hx > recentMaxX) recentMaxX = hx;
        if (hy < recentMinY) recentMinY = hy;
        if (hy > recentMaxY) recentMaxY = hy;
        if (!ball.loopHitIsBumper[i]) {
          recentNonBumperCount += 1;
        }
      }
    }

    const recentCount = totalHits - recentStart;
    const stillActiveInLoopZone =
      now - ball.loopLastHitTime <= 0.75 &&
      ball.x >= recentMinX - 56 &&
      ball.x <= recentMaxX + 56 &&
      ball.y >= recentMinY - 56 &&
      ball.y <= recentMaxY + 56;
    if (recentCount >= LOOP_MIN_HITS && stillActiveInLoopZone) {
      const spanSec = now - ball.loopHitTimes[recentStart]!;
      const recentSpreadX = recentMaxX - recentMinX;
      const recentSpreadY = recentMaxY - recentMinY;
      if (spanSec >= 0.85) {
        let distinctCount = 0;
        for (let i = recentStart; i < totalHits; i += 1) {
          const k = ball.loopHitKeys[i]!;
          let seen = false;
          for (let j = recentStart; j < i; j += 1) {
            if (ball.loopHitKeys[j] === k) {
              seen = true;
              break;
            }
          }
          if (!seen) distinctCount += 1;
        }
        const isTightStaticTrap =
          distinctCount <= 3 &&
          recentNonBumperCount >= 9 &&
          recentSpreadX < 100 &&
          recentSpreadY < 100;
        const isCompactZone = recentSpreadX < 150 && recentSpreadY < 150;
        const isTwoObjectStaticPingPong =
          spanSec >= LOOP_MIN_SPAN_SECONDS && distinctCount <= 2 && recentNonBumperCount >= 8;
        const isThreeObjectStaticCycle =
          spanSec >= LOOP_MIN_SPAN_SECONDS &&
          distinctCount === 3 &&
          recentNonBumperCount >= 8 &&
          isCompactZone;
        if (isTightStaticTrap || isTwoObjectStaticPingPong || isThreeObjectStaticCycle) {
          isPeriodicLoop = true;
        }
      }
    }

    if (!isPeriodicLoop && recentNonBumperCount < 8 && stillActiveInLoopZone) {
      // Pure bumper / echo-bumper cluster combo: never interrupt exciting pinball bumper chains
      // unless truly trapped vibrating in a tiny stagnant pocket.
      const fallbackSpan = now - ball.loopHitTimes[0]!;
      if (
        totalHits >= LOOP_BUMPER_FALLBACK_HITS &&
        fallbackSpan >= 2.0 &&
        allMaxX - allMinX < LOOP_BUMPER_FALLBACK_MAX_SPREAD &&
        allMaxY - allMinY < LOOP_BUMPER_FALLBACK_MAX_SPREAD
      ) {
        isPeriodicLoop = true;
      }
    }
  }

  if (!isRapidMicroTrap && !isPeriodicLoop) {
    return false;
  }

  world.loopDetectedCount += 1;
  if (world.disableBreezeNudge) {
    resetBallLoopTracker(ball);
    return false;
  }

  const centerX = world.layout.playfieldCenterX;
  if (isRapidMicroTrap) {
    const pushDirX = ball.x >= centerX ? -1 : 1;
    ball.x = clamp(
      ball.x + pushDirX * 16,
      world.layout.bounds.left + ball.radius + 4,
      world.layout.launchLane.dividerX - ball.radius - 4,
    );
    ball.y = Math.max(world.layout.bounds.top + ball.radius + 8, ball.y - 18);
  }

  // Drain-safe escape impulse: lift cleanly upward & inward toward mid-playfield
  const toCenterVx = clamp((centerX - ball.x) * 2.4, -260, 260);
  ball.vx = toCenterVx + world.rng.range(-105, 105);
  ball.vy = -560 - world.rng.range(0, 120);
  clampBallSpeed(ball);

  ball.stuckTimer = 0;
  if (ball === world.ball) world.stuckTimer = 0;
  resetBallLoopTracker(ball);
  world.loopBreakCount += 1;
  world.breezeCount += 1;
  eventBus?.push('breeze-nudge', ball.x, ball.y, 600, 1);
  return true;
}

function clampBallSpeed(ball: BallState): number {
  const speedSq = ball.vx * ball.vx + ball.vy * ball.vy;
  if (speedSq > MAX_BALL_SPEED * MAX_BALL_SPEED) {
    const speed = Math.sqrt(speedSq);
    const ratio = MAX_BALL_SPEED / speed;
    ball.vx *= ratio;
    ball.vy *= ratio;
    return MAX_BALL_SPEED;
  }
  return Math.sqrt(speedSq);
}

function resolveSegmentCollision(
  ball: BallState,
  seg: SegmentCollider,
  callback?: PhysicsContactCallback,
  rng?: SeededRng,
): boolean {
  if (seg.active === false) return false;

  const closest = closestPointOnSegment(ball.x, ball.y, seg.ax, seg.ay, seg.bx, seg.by);
  if (closest.distSq >= ball.radius * ball.radius) return false;

  const dist = Math.sqrt(closest.distSq);
  let nx: number;
  let ny: number;

  if (dist > 1e-7) {
    nx = (ball.x - closest.x) / dist;
    ny = (ball.y - closest.y) / dist;
  } else {
    const segDx = seg.bx - seg.ax;
    const segDy = seg.by - seg.ay;
    const segLen = Math.hypot(segDx, segDy) || 1;
    nx = -segDy / segLen;
    ny = segDx / segLen;
  }

  // One-way gate check: only collide when ball is approaching against the blocking normal
  if (seg.oneWayNormalX !== undefined && seg.oneWayNormalY !== undefined) {
    const align = nx * seg.oneWayNormalX + ny * seg.oneWayNormalY;
    const vnGate = ball.vx * seg.oneWayNormalX + ball.vy * seg.oneWayNormalY;
    if (align < 0 || vnGate >= 0) {
      return false;
    }
    nx = seg.oneWayNormalX;
    ny = seg.oneWayNormalY;
  }

  if (seg.isSensor) {
    callback?.onColliderHit?.(seg, Math.hypot(ball.vx, ball.vy), nx, ny, ball);
    return true;
  }

  // Push ball out of penetration
  const overlap = ball.radius - dist;
  ball.x += nx * overlap;
  ball.y += ny * overlap;

  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    const impactSpeed = -vn;
    const tx = -ny;
    const ty = nx;
    const vt = ball.vx * tx + ball.vy * ty;

    let outVn = -vn * seg.restitution;
    let outNx = nx;
    let outNy = ny;
    if (seg.kickSpeed !== undefined && seg.kickSpeed > 0 && outVn <= seg.kickSpeed) {
      outVn = seg.kickSpeed;
      if (rng) {
        outVn *= 1 + rng.range(-KICK_SPEED_JITTER, KICK_SPEED_JITTER);
        const angleJitter = rng.range(-KICK_ANGLE_JITTER_RAD, KICK_ANGLE_JITTER_RAD);
        const cosA = Math.cos(angleJitter);
        const sinA = Math.sin(angleJitter);
        outNx = nx * cosA - ny * sinA;
        outNy = nx * sinA + ny * cosA;
      }
    }

    const outTx = -outNy;
    const outTy = outNx;
    const dampedVt = vt * 0.985;
    ball.vx = outNx * outVn + outTx * dampedVt;
    ball.vy = outNy * outVn + outTy * dampedVt;

    callback?.onColliderHit?.(seg, impactSpeed, nx, ny, ball);
    return true;
  }

  return false;
}

function resolveGuardPostLateralSign(ball: BallState, elapsedTime: number): number {
  if (Math.abs(ball.vx) >= 8) {
    return Math.sign(ball.vx);
  }
  return (ball.id + Math.floor(elapsedTime * 10)) % 2 === 0 ? 1 : -1;
}

/**
 * Safely ejects any active playfield ball overlapping a newly raised guard post
 * upward and out of the drain zone so raising the post never squeezes a ball down.
 */
export function ejectBallsFromGuardPost(
  world: PhysicsWorld,
  postX: number,
  postY: number,
  postRadius: number,
): void {
  for (let i = 0; i < world.balls.length; i += 1) {
    const ball = world.balls[i]!;
    if (
      ball.respawnTimer > 0 ||
      ball.inLaunchLane ||
      ball.elevation === 'elevated' ||
      ball.campHoldTimer > 0 ||
      ball.vaultCaptured ||
      ball.ballistaCaptured ||
      ball.saucerCaptured
    ) {
      continue;
    }
    const dx = ball.x - postX;
    const dy = ball.y - postY;
    const minDist = ball.radius + postRadius;
    if (dx * dx + dy * dy >= minDist * minDist) continue;

    // Push strictly upward clear of the post top so the ball is never forced into the drain
    ball.y = Math.min(ball.y, postY - (minDist + 1));
    ball.vy = Math.min(ball.vy, -GUARD_POST_POPUP_UPWARD_SPEED);
    if (Math.abs(dx) < GUARD_POST_DEAD_CENTER_DX) {
      const lateralSign = resolveGuardPostLateralSign(ball, world.elapsedTime);
      if (Math.abs(ball.vx) < GUARD_POST_LATERAL_ESCAPE_SPEED) {
        ball.vx = lateralSign * GUARD_POST_LATERAL_ESCAPE_SPEED;
      }
    }
  }
}

function resolveCircleCollision(
  ball: BallState,
  circle: CircleCollider,
  callback?: PhysicsContactCallback,
  rng?: SeededRng,
  extraHitRadius = 0,
  elapsedTime = 0,
): boolean {
  if (circle.active === false) return false;

  // One-way guard post gate: let clearly upward shots pass through unobstructed
  if (circle.tag === 'guard-post' && ball.vy <= GUARD_POST_ONE_WAY_UPWARD_VY) {
    return false;
  }

  const dx = ball.x - circle.x;
  const dy = ball.y - circle.y;
  const solidMinDist = ball.radius + circle.radius;
  const strikeMinDist = solidMinDist + Math.max(0, extraHitRadius);
  const distSq = dx * dx + dy * dy;
  if (distSq >= strikeMinDist * strikeMinDist) return false;

  const dist = Math.sqrt(distSq);
  const nx = dist > 1e-7 ? dx / dist : 0;
  const ny = dist > 1e-7 ? dy / dist : -1;

  if (circle.isSensor) {
    callback?.onColliderHit?.(circle, Math.hypot(ball.vx, ball.vy), nx, ny, ball);
    return true;
  }

  // Attack-only extended strike envelope (e.g. Table 3 Starfall Enchant): triggers combat hit
  // without altering solid collision bounds or risking tunnel/jam geometry changes.
  if (dist >= solidMinDist) {
    callback?.onColliderHit?.(circle, Math.hypot(ball.vx, ball.vy), nx, ny, ball);
    return false;
  }

  const overlap = solidMinDist - dist;
  ball.x += nx * overlap;
  ball.y += ny * overlap;

  const vn = ball.vx * nx + ball.vy * ny;
  const impactSpeed = Math.max(Math.hypot(ball.vx, ball.vy), -vn);
  if (vn < 0) {
    const tx = -ny;
    const ty = nx;
    const vt = ball.vx * tx + ball.vy * ty;

    let outVn = -vn * circle.restitution;
    let outNx = nx;
    let outNy = ny;
    if (circle.kickSpeed !== undefined && circle.kickSpeed > 0 && outVn <= circle.kickSpeed) {
      outVn = circle.kickSpeed;
      if (rng) {
        outVn *= 1 + rng.range(-KICK_SPEED_JITTER, KICK_SPEED_JITTER);
        const angleJitter = rng.range(-KICK_ANGLE_JITTER_RAD, KICK_ANGLE_JITTER_RAD);
        const cosA = Math.cos(angleJitter);
        const sinA = Math.sin(angleJitter);
        outNx = nx * cosA - ny * sinA;
        outNy = nx * sinA + ny * cosA;
      }
    }

    const outTx = -outNy;
    const outTy = outNx;
    ball.vx = outNx * outVn + outTx * vt;
    ball.vy = outNy * outVn + outTy * vt;

    if (circle.tag === 'guard-post') {
      const minRescueUpVy = Math.min(360, (circle.kickSpeed ?? 395) * 0.9);
      if (ny <= 0.15 && ball.vy > -minRescueUpVy) {
        ball.vy = -minRescueUpVy;
      }
      // Dead-center vertical drop: add gentle lateral escape bias toward left/right flipper
      if (Math.abs(dx) < GUARD_POST_DEAD_CENTER_DX) {
        const lateralSign = resolveGuardPostLateralSign(ball, elapsedTime);
        if (Math.abs(ball.vx) < GUARD_POST_LATERAL_ESCAPE_SPEED) {
          ball.vx = lateralSign * GUARD_POST_LATERAL_ESCAPE_SPEED;
        }
      }
    }

    // Prevent unstable v=0 balance dead-center atop passive rounded post caps
    if (
      (circle.kickSpeed ?? 0) <= 0 &&
      ny < -0.95 &&
      Math.abs(ball.vx) < 28 &&
      Math.abs(ball.vy) < 60
    ) {
      const rollSign = dx !== 0 ? Math.sign(dx) : circle.x < 166 ? 1 : -1;
      if (ball.vx * rollSign < 24) {
        ball.vx = rollSign * 24;
      }
    }

    callback?.onColliderHit?.(circle, impactSpeed, nx, ny, ball);
    return true;
  }

  return false;
}

function resolveBallToBallCollision(a: BallState, b: BallState): void {
  if (
    a.respawnTimer > 0 ||
    b.respawnTimer > 0 ||
    a.campHoldTimer > 0 ||
    b.campHoldTimer > 0 ||
    a.vaultCaptured ||
    b.vaultCaptured ||
    a.ballistaCaptured ||
    b.ballistaCaptured ||
    a.saucerCaptured ||
    b.saucerCaptured ||
    a.elevation === 'elevated' ||
    b.elevation === 'elevated'
  ) {
    return;
  }
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const minDist = a.radius + b.radius;
  const distSq = dx * dx + dy * dy;
  if (distSq >= minDist * minDist || distSq < 1e-9) return;

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = (minDist - dist) * 0.5;
  a.x -= nx * overlap;
  a.y -= ny * overlap;
  b.x += nx * overlap;
  b.y += ny * overlap;

  const rvx = b.vx - a.vx;
  const rvy = b.vy - a.vy;
  const relVn = rvx * nx + rvy * ny;
  if (relVn < 0) {
    const impulse = -(1 + 0.92) * relVn * 0.5;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
    clampBallSpeed(a);
    clampBallSpeed(b);
  }
}

function getFlipperTip(flipper: FlipperState): { x: number; y: number } {
  return {
    x: flipper.pivot.x + Math.cos(flipper.angle) * flipper.length,
    y: flipper.pivot.y + Math.sin(flipper.angle) * flipper.length,
  };
}

function signedAboveFlipper(flipper: FlipperState, angle: number, px: number, py: number): number {
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  const upNx = flipper.side === 'left' ? dirY : -dirY;
  const upNy = flipper.side === 'left' ? -dirX : dirX;
  return (px - flipper.pivot.x) * upNx + (py - flipper.pivot.y) * upNy;
}

function advanceFlipperKinematics(
  flipper: FlipperState,
  pressed: boolean,
  dt: number,
  emitPressEvent: boolean,
  eventBus?: CombatEventBus,
): { prevAngle: number; omega: number } {
  const wasPressed = flipper.pressed;
  flipper.pressed = pressed;
  if (!pressed) {
    flipper.struckThisSweep = false;
  }
  if (pressed && !wasPressed) {
    flipper.struckThisSweep = false;
    if (emitPressEvent) {
      eventBus?.push(
        'flipper-press',
        flipper.pivot.x,
        flipper.pivot.y,
        flipper.side === 'left' ? 0 : 1,
      );
    }
  }

  const prevAngle = flipper.angle;
  const targetAngle = pressed ? flipper.activeAngle : flipper.restAngle;
  const diff = targetAngle - prevAngle;
  const maxRate = pressed ? flipper.upAngularSpeed : flipper.downAngularSpeed;
  const maxStep = maxRate * dt;

  const nextAngle = Math.abs(diff) <= maxStep ? targetAngle : prevAngle + Math.sign(diff) * maxStep;
  const omega = (nextAngle - prevAngle) / dt;
  flipper.angle = nextAngle;
  flipper.angularVelocity = omega;
  return { prevAngle, omega };
}

/** Retraction angle offset (rad) opening the upper center drop gap from ~45.6u to ~111.8u. */
const UPPER_FAST_DROP_RETRACT_OFFSET = 0.86;

function isBallBlockingUpperFlipperRestore(world: PhysicsWorld, flipper: FlipperState): boolean {
  const restTipX = flipper.pivot.x + Math.cos(flipper.restAngle) * flipper.length;
  const restTipY = flipper.pivot.y + Math.sin(flipper.restAngle) * flipper.length;
  const curTip = getFlipperTip(flipper);
  const safeDist = BALL_RADIUS + flipper.radius + 8;
  const safeDistSq = safeDist * safeDist;
  for (let i = 0; i < world.balls.length; i += 1) {
    const b = world.balls[i]!;
    if (b.respawnTimer > 0 || b.inLaunchLane || b.elevation !== 'playfield') continue;
    if (b.y < flipper.pivot.y - 16 || b.y > flipper.pivot.y + flipper.length + BALL_RADIUS + 12) {
      continue;
    }
    const cRest = closestPointOnSegment(
      b.x,
      b.y,
      flipper.pivot.x,
      flipper.pivot.y,
      restTipX,
      restTipY,
    );
    const dRestSq = (b.x - cRest.x) ** 2 + (b.y - cRest.y) ** 2;
    if (dRestSq < safeDistSq) return true;
    const cCur = closestPointOnSegment(
      b.x,
      b.y,
      flipper.pivot.x,
      flipper.pivot.y,
      curTip.x,
      curTip.y,
    );
    const dCurSq = (b.x - cCur.x) ** 2 + (b.y - cCur.y) ** 2;
    if (dCurSq < safeDistSq) return true;
  }
  return false;
}

function advanceUpperFlipperKinematics(
  world: PhysicsWorld,
  flipper: FlipperState,
  pressed: boolean,
  dt: number,
  eventBus?: CombatEventBus,
): { prevAngle: number; omega: number } {
  const retractAngle =
    flipper.side === 'left'
      ? flipper.restAngle + UPPER_FAST_DROP_RETRACT_OFFSET
      : flipper.restAngle - UPPER_FAST_DROP_RETRACT_OFFSET;
  const isRetracted =
    flipper.side === 'left'
      ? flipper.angle > flipper.restAngle + 0.02
      : flipper.angle < flipper.restAngle - 0.02;

  if (world.upperFastDropActive) {
    flipper.pressed = false;
    flipper.struckThisSweep = false;
    const prevAngle = flipper.angle;
    const diff = retractAngle - prevAngle;
    const maxStep = flipper.downAngularSpeed * 0.9 * dt;
    const nextAngle =
      Math.abs(diff) <= maxStep ? retractAngle : prevAngle + Math.sign(diff) * maxStep;
    const omega = (nextAngle - prevAngle) / dt;
    flipper.angle = nextAngle;
    flipper.angularVelocity = omega;
    return { prevAngle, omega };
  }

  if (isRetracted) {
    flipper.pressed = false;
    flipper.struckThisSweep = false;
    const prevAngle = flipper.angle;
    if (isBallBlockingUpperFlipperRestore(world, flipper)) {
      flipper.angularVelocity = 0;
      return { prevAngle, omega: 0 };
    }
    const diff = flipper.restAngle - prevAngle;
    const maxStep = flipper.downAngularSpeed * 0.7 * dt;
    const nextAngle =
      Math.abs(diff) <= maxStep ? flipper.restAngle : prevAngle + Math.sign(diff) * maxStep;
    const omega = (nextAngle - prevAngle) / dt;
    flipper.angle = nextAngle;
    flipper.angularVelocity = omega;
    return { prevAngle, omega };
  }

  return advanceFlipperKinematics(flipper, pressed, dt, false, eventBus);
}

function collideBallWithFlipper(
  world: PhysicsWorld,
  ball: BallState,
  flipper: FlipperState,
  prevAngle: number,
  omega: number,
  dt: number,
  eventBus?: CombatEventBus,
  callback?: PhysicsContactCallback,
): void {
  if (ball.respawnTimer > 0 || ball.campHoldTimer > 0) return;

  const nextAngle = flipper.angle;
  const prevSigned = signedAboveFlipper(flipper, prevAngle, ball.x, ball.y);
  const tip = getFlipperTip(flipper);
  const closest = closestPointOnSegment(
    ball.x,
    ball.y,
    flipper.pivot.x,
    flipper.pivot.y,
    tip.x,
    tip.y,
  );

  const combinedRadius = ball.radius + flipper.radius;
  const nextSigned = signedAboveFlipper(flipper, nextAngle, ball.x, ball.y);

  const sweepingUp =
    (flipper.side === 'left' && omega < -0.5) || (flipper.side === 'right' && omega > 0.5);
  const radialProj =
    (ball.x - flipper.pivot.x) * Math.cos(nextAngle) +
    (ball.y - flipper.pivot.y) * Math.sin(nextAngle);
  const sweptCrossed =
    sweepingUp &&
    prevSigned >= -combinedRadius * 0.25 &&
    nextSigned < combinedRadius &&
    radialProj >= -flipper.radius &&
    radialProj <= flipper.length + ball.radius * 0.6;

  if (closest.distSq >= combinedRadius * combinedRadius && !sweptCrossed) {
    return;
  }

  const dirX = Math.cos(nextAngle);
  const dirY = Math.sin(nextAngle);
  const upNx = flipper.side === 'left' ? dirY : -dirY;
  const upNy = flipper.side === 'left' ? -dirX : dirX;

  let nx: number;
  let ny: number;

  if (sweptCrossed) {
    nx = upNx;
    ny = upNy;
    const clampedProj = clamp(radialProj, 0, flipper.length);
    const contactX = flipper.pivot.x + dirX * clampedProj;
    const contactY = flipper.pivot.y + dirY * clampedProj;
    ball.x = contactX + nx * (combinedRadius + 0.5);
    ball.y = contactY + ny * (combinedRadius + 0.5);
  } else {
    const dist = Math.sqrt(closest.distSq);
    if (dist > 1e-7) {
      nx = (ball.x - closest.x) / dist;
      ny = (ball.y - closest.y) / dist;
    } else {
      nx = upNx;
      ny = upNy;
    }
    const overlap = combinedRadius - dist;
    ball.x += nx * overlap;
    ball.y += ny * overlap;
  }

  const contactFrac = clamp(closest.t, 0, 1);
  const r = contactFrac * flipper.length;
  const surfVx = -r * Math.sin(nextAngle) * omega;
  const surfVy = r * Math.cos(nextAngle) * omega;

  const relVx = ball.vx - surfVx;
  const relVy = ball.vy - surfVy;
  const relVn = relVx * nx + relVy * ny;

  if (relVn >= 0 && !sweptCrossed) {
    return;
  }

  const isLowerFlipper = !world.layout.isTwinDeck || flipper.pivot.y >= 640;
  callback?.onFlipperContact?.(flipper.side, isLowerFlipper, ball);

  const tx = -ny;
  const ty = nx;
  const relVt = relVx * tx + relVy * ty;

  if (sweepingUp && !flipper.struckThisSweep) {
    flipper.struckThisSweep = true;
    resetBallLoopTracker(ball);
    const surfVn = Math.max(0, surfVx * nx + surfVy * ny);
    const calibratedBase = 420 + contactFrac * 740;
    const bounceBonus = Math.min(110, Math.max(0, -relVn) * 0.1);
    const targetVn = Math.max(surfVn * 1.18, calibratedBase) + bounceBonus;

    const targetVt = relVt * 0.35 + (surfVx * tx + surfVy * ty) * 0.15;
    ball.vx = nx * targetVn + tx * targetVt;
    ball.vy = ny * targetVn + ty * targetVt;

    const exitSpeed = clampBallSpeed(ball);
    const shotZone: ShotZone = contactFrac < 0.36 ? 'root' : contactFrac < 0.7 ? 'mid' : 'tip';
    world.lastShotSpeed = exitSpeed;
    world.lastShotZone = shotZone;

    eventBus?.push(
      'flipper-hit',
      closest.x,
      closest.y,
      exitSpeed,
      shotZone === 'tip' ? 2 : shotZone === 'mid' ? 1 : 0,
      flipper.side,
    );
    callback?.onFlipperHit?.(flipper.side, shotZone, exitSpeed);
  } else if (sweepingUp) {
    const surfVn = Math.max(0, surfVx * nx + surfVy * ny);
    const ballVn = ball.vx * nx + ball.vy * ny;
    if (ballVn < surfVn + 10) {
      const targetVn = surfVn + 10;
      const ballVt = (ball.vx * tx + ball.vy * ty) * 0.35;
      ball.vx = nx * targetVn + tx * ballVt;
      ball.vy = ny * targetVn + ty * ballVt;
      clampBallSpeed(ball);
    }
  } else {
    const cradleRestitution = flipper.pressed ? 0.14 : 0.22;
    const outRelVn = -Math.min(0, relVn) * cradleRestitution;
    const settledVn = outRelVn < 22 ? 0 : outRelVn;
    // Preserve high tangential damping when player holds flipper up to cradle;
    // use frame-rate-independent low rolling drag when flipper is relaxed so balls glide smoothly.
    const tangentFactor = flipper.pressed
      ? 0.92
      : Math.exp(-FLIPPER_REST_ROLLING_DRAG_PER_SEC * dt);
    const dampedVt = relVt * tangentFactor;

    ball.vx = surfVx + nx * settledVn + tx * dampedVt;
    ball.vy = surfVy + ny * settledVn + ty * dampedVt;

    const isRestingFlipper =
      !flipper.pressed && Math.abs(omega) < 0.25 && Math.abs(nextAngle - flipper.restAngle) < 0.08;

    // Resting flipper top surface: break pivot dead-center equilibrium and apply smooth slide assist toward tip.
    // Strictly disabled while flipper.pressed or sweeping/raised so cradling and aiming are unaffected.
    if (isRestingFlipper && ny < -0.25) {
      const tipDot = tx * dirX + ty * dirY;
      const slideTx = tipDot >= 0 ? tx : -tx;
      const slideTy = tipDot >= 0 ? ty : -ty;
      let vSlide = ball.vx * slideTx + ball.vy * slideTy;

      if (contactFrac < 0.25 && vSlide < FLIPPER_ROOT_ROLLOFF_TARGET_SPEED) {
        if (Math.abs(nx) < 0.25 && vSlide < FLIPPER_ROOT_DEAD_CENTER_MIN_SPEED) {
          const boost = FLIPPER_ROOT_DEAD_CENTER_MIN_SPEED - vSlide;
          ball.vx += slideTx * boost;
          ball.vy += slideTy * boost;
          vSlide = FLIPPER_ROOT_DEAD_CENTER_MIN_SPEED;
        }
        const nextRootV = Math.min(
          FLIPPER_ROOT_ROLLOFF_TARGET_SPEED,
          vSlide + FLIPPER_ROOT_ROLLOFF_ACCEL * dt,
        );
        const rootDv = nextRootV - vSlide;
        if (rootDv > 0) {
          ball.vx += slideTx * rootDv;
          ball.vy += slideTy * rootDv;
          vSlide = nextRootV;
        }
      }

      if (vSlide >= -25 && vSlide < FLIPPER_REST_SLIDE_MAX_SPEED) {
        const nextSlideV = Math.min(
          FLIPPER_REST_SLIDE_MAX_SPEED,
          vSlide + FLIPPER_REST_SLIDE_ACCEL * dt,
        );
        const slideDv = nextSlideV - vSlide;
        if (slideDv > 0) {
          ball.vx += slideTx * slideDv;
          ball.vy += slideTy * slideDv;
        }
      }
    }
  }
}

function updatePlunger(
  world: PhysicsWorld,
  input: FlipperInput,
  dt: number,
  eventBus?: CombatEventBus,
): void {
  const { ball, plunger, layout } = world;
  const { launchLane } = layout;

  if (!ball.inLaunchLane) {
    ball.atPlungerRest = false;
    plunger.charge = Math.max(0, plunger.charge - dt * 5);
    plunger.wasHeld = false;
    return;
  }

  const plungerHeadBallY = launchLane.restY + plunger.charge * 12;
  const restingNearPlunger = ball.y >= launchLane.restY - 28 && ball.vy > -180;
  ball.atPlungerRest = restingNearPlunger;

  if (input.plungerQuickLaunch && restingNearPlunger) {
    const launchSpeed = layout.singleScreen
      ? 845 + world.rng.range(-18, 18)
      : layout.isTwinDeck
        ? 1120 + world.rng.range(-20, 20)
        : 1100 + world.rng.range(-20, 25);
    ball.vy = -launchSpeed;
    ball.vx = 0;
    ball.atPlungerRest = false;
    plunger.charge = 0;
    plunger.wasHeld = false;
    plunger.lastLaunchSpeed = launchSpeed;
    plunger.lastLaunchCharge = 0;
    ball.bubbleShieldTimer = Math.max(
      ball.bubbleShieldTimer,
      layout.singleScreen ? 5.5 : BUBBLE_SHIELD_DURATION,
    );
    eventBus?.push('ball-launched', ball.x, ball.y, launchSpeed);
    return;
  }

  if (input.plungerHeld && restingNearPlunger) {
    plunger.wasHeld = true;
    plunger.charge = Math.min(1, plunger.charge + dt * 1.45);
    ball.y = launchLane.restY + plunger.charge * 12;
    ball.vy = 0;
  } else if (plunger.wasHeld) {
    plunger.wasHeld = false;
    const rawCharge = plunger.charge;
    const effectiveCharge = Math.max(0.45, rawCharge);
    const launchSpeed = layout.singleScreen
      ? 690 + effectiveCharge * 240 + world.rng.range(-12, 12)
      : layout.isTwinDeck
        ? 840 + effectiveCharge * 420 + world.rng.range(-12, 12)
        : 820 + effectiveCharge * 420 + world.rng.range(-15, 18);
    plunger.charge = 0;
    if (restingNearPlunger) {
      ball.vy = -launchSpeed;
      ball.vx = 0;
      ball.atPlungerRest = false;
      plunger.lastLaunchSpeed = launchSpeed;
      plunger.lastLaunchCharge = rawCharge;
      ball.bubbleShieldTimer = Math.max(
        ball.bubbleShieldTimer,
        layout.singleScreen ? 5.5 : BUBBLE_SHIELD_DURATION,
      );
      eventBus?.push('ball-launched', ball.x, ball.y, launchSpeed);
    }
  } else if (restingNearPlunger && ball.y >= plungerHeadBallY && ball.vy >= 0) {
    // Support resting ball cleanly on top of the plunger head without dropping through the spring
    ball.y = plungerHeadBallY;
    ball.vy = 0;
  }
}

function applyBoostZones(
  ball: BallState,
  layout: TableLayout,
  dt: number,
  lowerEmptyBoostActive: boolean,
): number {
  let gravityScale = 1;
  for (let i = 0; i < layout.boostZones.length; i += 1) {
    const zone = layout.boostZones[i]!;
    if (zone.onlyInLaunchLane !== undefined && ball.inLaunchLane !== zone.onlyInLaunchLane) {
      continue;
    }
    if (ball.x < zone.minX || ball.x > zone.maxX || ball.y < zone.minY || ball.y > zone.maxY) {
      continue;
    }
    const isReturnRail = lowerEmptyBoostActive && zone.id.startsWith('boost-return-rail-');
    const reqVy =
      isReturnRail && zone.requireVyBelow !== undefined
        ? Math.max(zone.requireVyBelow, -45)
        : zone.requireVyBelow;
    if (reqVy !== undefined && ball.vy >= reqVy) {
      continue;
    }
    const zoneGrav = isReturnRail ? Math.min(zone.gravityScale ?? 1, 0.25) : zone.gravityScale;
    if (zoneGrav !== undefined && zoneGrav < gravityScale) {
      gravityScale = zoneGrav;
    }
    if (zone.accelX !== 0 || zone.accelY !== 0) {
      const ay = isReturnRail ? zone.accelY * 1.28 : zone.accelY;
      const maxUp =
        zone.maxUpwardSpeed !== undefined
          ? isReturnRail
            ? Math.min(920, zone.maxUpwardSpeed + 60)
            : zone.maxUpwardSpeed
          : undefined;
      ball.vx += zone.accelX * dt;
      ball.vy += ay * dt;
      if (maxUp !== undefined && ball.vy < -maxUp) {
        ball.vy = -maxUp;
      }
    }
  }

  // Gentle mouth funnel below left/right upward return rails when lower deck is empty and upper has enemies
  if (
    lowerEmptyBoostActive &&
    layout.isTwinDeck &&
    !layout.singleScreen &&
    !ball.inLaunchLane &&
    ball.elevation === 'playfield' &&
    ball.y >= 832 &&
    ball.y <= 910 &&
    ball.vy < -110
  ) {
    if (ball.x >= layout.bounds.left && ball.x <= 60) {
      ball.vx += clamp((29.5 - ball.x) * 10, -180, 180) * dt;
      ball.vy -= 170 * dt;
    } else if (ball.x >= 272 && ball.x <= layout.launchLane.dividerX) {
      ball.vx += clamp((302.5 - ball.x) * 10, -180, 180) * dt;
      ball.vy -= 170 * dt;
    }
  }

  return gravityScale;
}

/**
 * Executes a single deterministic 480Hz physics substep.
 */
export function stepPhysics(
  world: PhysicsWorld,
  dt: number,
  input: FlipperInput,
  eventBus?: CombatEventBus,
  callback?: PhysicsContactCallback,
): void {
  const { layout } = world;
  world.tickIndex += 1;
  world.elapsedTime += dt;
  if (world.nudgeCooldown > 0) {
    world.nudgeCooldown = Math.max(0, world.nudgeCooldown - dt);
  }

  if (world.stuckTimer > world.ball.stuckTimer) {
    world.ball.stuckTimer = world.stuckTimer;
    world.ball.stuckAnchorX = world.ball.x;
    world.ball.stuckAnchorY = world.ball.y;
  }

  // Handle single-ball drain respawn countdown
  if (world.balls.length === 1 && world.ball.respawnTimer > 0) {
    world.ball.respawnTimer = Math.max(0, world.ball.respawnTimer - dt);
    if (world.ball.respawnTimer === 0) {
      resetBallToLaunchLane(world);
    }
    return;
  }

  updatePlunger(world, input, dt, eventBus);

  // Advance flipper kinematics ONCE per substep (upper + lower pairs synced by side).
  // Right flipper is suppressed ONLY while the sole ball rests on the plunger spring;
  // as soon as it launches upward in the launch lane, both sides unlock immediately for Lane Change!
  const suppressRightFlipper = world.balls.length === 1 && world.ball.atPlungerRest;
  const effectiveRightPressed = suppressRightFlipper ? false : input.rightPressed;
  const flipperPressRisingEdge =
    (input.leftPressed && !world.flippers.left.pressed) ||
    (effectiveRightPressed && !world.flippers.right.pressed);

  const leftKin = advanceFlipperKinematics(
    world.flippers.left,
    input.leftPressed,
    dt,
    true,
    eventBus,
  );
  const rightKin = advanceFlipperKinematics(
    world.flippers.right,
    effectiveRightPressed,
    dt,
    true,
    eventBus,
  );
  const upperLeftKin = world.flippers.upperLeft
    ? advanceUpperFlipperKinematics(
        world,
        world.flippers.upperLeft,
        input.leftPressed,
        dt,
        eventBus,
      )
    : null;
  const upperRightKin = world.flippers.upperRight
    ? advanceUpperFlipperKinematics(
        world,
        world.flippers.upperRight,
        effectiveRightPressed,
        dt,
        eventBus,
      )
    : null;

  const drag = 1 - AIR_DRAG_PER_SEC * dt;
  const minX = layout.bounds.left + BALL_RADIUS;
  const maxX = layout.bounds.right - BALL_RADIUS;
  const minY = layout.bounds.top + BALL_RADIUS;
  const drainThresholdY = layout.height + BALL_RADIUS * 1.4;
  const campHole = layout.campHole;
  const elevatedRamps = layout.elevatedRamps;
  const lockVault = layout.lockVault;
  const vaultState = world.vaultState;
  const diverter = layout.diverter;
  const diverterState = world.diverterState;
  const upperBallista = layout.upperBallista;
  const upperBallistaState = world.upperBallistaState;
  const upperSaucer = layout.upperSaucer;
  const upperSaucerState = world.upperSaucerState;

  if (diverterState) {
    for (const [ballId, cd] of diverterState.ballCooldowns) {
      const next = cd - dt;
      if (next <= 0) {
        diverterState.ballCooldowns.delete(ballId);
      } else {
        diverterState.ballCooldowns.set(ballId, next);
      }
    }
  }

  for (let bIdx = 0; bIdx < world.balls.length; bIdx += 1) {
    const ball = world.balls[bIdx]!;
    if (ball.respawnTimer > 0) {
      diverterState?.sensorInsideBallIds.delete(ball.id);
      continue;
    }

    // Ghost ball expiration: vanish cleanly with zero HP penalty
    if (ball.isGhost) {
      ball.ghostTtl = Math.max(0, ball.ghostTtl - dt);
      if (ball.ghostTtl <= 0) {
        if (world.balls.length > 1) {
          const carryShield = ball.bubbleShieldTimer;
          world.balls.splice(bIdx, 1);
          bIdx -= 1;
          world.ball = world.balls[0]!;
          if (carryShield > 0) {
            grantBottomShield(world, carryShield);
          }
          continue;
        }
        // Sole ball was a ghost ball (primary already drained earlier): restore primary ball at launch lane with 0 penalty
        ball.isGhost = false;
        ball.ghostTtl = 0;
        ball.respawnTimer = RESPAWN_DELAY_SECONDS;
        ball.vx = 0;
        ball.vy = 0;
        ball.stuckTimer = 0;
        clearBallRampState(ball);
        resetBallLoopTracker(ball);
        continue;
      }
    }

    if (ball.bubbleShieldTimer > 0) {
      ball.bubbleShieldTimer = Math.max(0, ball.bubbleShieldTimer - dt);
    }
    if (ball.campHoleCooldown > 0) {
      ball.campHoleCooldown = Math.max(0, ball.campHoleCooldown - dt);
    }
    if (ball.rampExitCooldown > 0) {
      ball.rampExitCooldown = Math.max(0, ball.rampExitCooldown - dt);
    }
    if (ball.rampRejectCooldown > 0) {
      ball.rampRejectCooldown = Math.max(0, ball.rampRejectCooldown - dt);
    }
    if (ball.vaultExitCooldown > 0) {
      ball.vaultExitCooldown = Math.max(0, ball.vaultExitCooldown - dt);
    }
    if (ball.vaultTargetCooldown > 0) {
      ball.vaultTargetCooldown = Math.max(0, ball.vaultTargetCooldown - dt);
    }
    if (ball.vaultGateCooldown > 0) {
      ball.vaultGateCooldown = Math.max(0, ball.vaultGateCooldown - dt);
    }
    if (ball.ballistaCooldown > 0) {
      ball.ballistaCooldown = Math.max(0, ball.ballistaCooldown - dt);
    }
    if (ball.ballistaShotTimer > 0) {
      ball.ballistaShotTimer = Math.max(0, ball.ballistaShotTimer - dt);
    }
    if (ball.saucerCooldown > 0) {
      ball.saucerCooldown = Math.max(0, ball.saucerCooldown - dt);
    }
    if (ball.saucerChargeTimer > 0) {
      ball.saucerChargeTimer = Math.max(0, ball.saucerChargeTimer - dt);
    }

    // Elevated wireform ramp Z-axis runtime: completely isolated from playfield colliders & drain
    if (ball.elevation === 'elevated' && ball.rampRide && elevatedRamps) {
      const ride = ball.rampRide;
      let ramp: ElevatedRampDef | undefined;
      for (let rIdx = 0; rIdx < elevatedRamps.length; rIdx += 1) {
        if (elevatedRamps[rIdx]!.id === ride.rampId) {
          ramp = elevatedRamps[rIdx]!;
          break;
        }
      }
      if (!ramp) {
        clearBallRampState(ball);
      } else {
        sampleElevatedRamp(ramp, ride.distance, RAMP_SAMPLE_SCRATCH);
        // Natural elevation gradient: climbs slightly slower, descends faster, strictly clamped [340, 780]
        const nextSpeed = Number.isFinite(ride.speed)
          ? ride.speed - RAMP_SAMPLE_SCRATCH.dzDs * 18000 * dt
          : RAMP_MIN_RIDE_SPEED;
        ride.speed = clamp(nextSpeed, RAMP_MIN_RIDE_SPEED, RAMP_MAX_RIDE_SPEED);
        ride.distance += ride.speed * dt;
        ball.stuckTimer = 0;
        if (ball === world.ball) world.stuckTimer = 0;
        resetBallLoopTracker(ball);

        if (ride.distance >= ramp.totalLength) {
          ball.elevation = 'playfield';
          ball.rampZ = 0;
          ball.rampRide = null;
          ball.elevatedCrossDeck = false;
          ball.rampExitCooldown = RAMP_EXIT_COOLDOWN_SECONDS;
          ball.rampWasInEntry = false;
          ball.x = ramp.exitX;
          ball.y = ramp.exitY;
          ball.vx = ramp.exitDirX * ramp.exitSpeed;
          ball.vy = ramp.exitDirY * ramp.exitSpeed;
          clampBallSpeed(ball);
          if (callback?.onRampComplete) {
            callback.onRampComplete(ball, ramp);
          } else {
            eventBus?.push('ramp-complete', ramp.exitX, ramp.exitY, 1, 0, ramp.id);
          }
        } else {
          sampleElevatedRamp(ramp, ride.distance, RAMP_SAMPLE_SCRATCH);
          const initialOffset = ride.entryLateralOffset ?? 0;
          let lateralOffset = 0;
          if (initialOffset !== 0 && ride.distance < RAMP_FUNNEL_ARC_LENGTH) {
            const u = clamp(ride.distance / RAMP_FUNNEL_ARC_LENGTH, 0, 1);
            const smooth = u * u * (3 - 2 * u);
            lateralOffset = initialOffset * (1 - smooth);
          }
          const nx = -RAMP_SAMPLE_SCRATCH.ty;
          const ny = RAMP_SAMPLE_SCRATCH.tx;
          ball.x = RAMP_SAMPLE_SCRATCH.x + nx * lateralOffset;
          ball.y = RAMP_SAMPLE_SCRATCH.y + ny * lateralOffset;
          ball.vx = RAMP_SAMPLE_SCRATCH.tx * ride.speed;
          ball.vy = RAMP_SAMPLE_SCRATCH.ty * ride.speed;
          ball.rampZ = RAMP_SAMPLE_SCRATCH.z;
          const speed = Math.hypot(ball.vx, ball.vy);
          if (speed > world.maxObservedSpeed) {
            world.maxObservedSpeed = speed;
          }
        }
        continue;
      }
    }

    // Lock Vault scoop magnetic capture hold (pulls ball smoothly into scoop center)
    if (ball.vaultCaptured) {
      const cap = vaultState?.capturingBall;
      if (lockVault && cap && cap.ballId === ball.id) {
        const progress = clamp(1 - cap.timer / Math.max(1e-4, cap.duration), 0, 1);
        const easeOut = 1 - (1 - progress) * (1 - progress);
        ball.x = cap.startX + (lockVault.scoopPos.x - cap.startX) * easeOut;
        ball.y = cap.startY + (lockVault.scoopPos.y - cap.startY) * easeOut;
        ball.vx = 0;
        ball.vy = 0;
        ball.stuckTimer = 0;
        if (ball === world.ball) world.stuckTimer = 0;
        resetBallLoopTracker(ball);
        continue;
      }
      ball.vaultCaptured = false;
    }

    // Upper Sweeping Ballista magnetic breech hold (smoothly pulls ball to pivot while sweeping)
    if (ball.ballistaCaptured) {
      if (upperBallista && upperBallistaState && upperBallistaState.capturedBallId === ball.id) {
        const loadProg = clamp(
          1 - upperBallistaState.loadTimer / Math.max(1e-4, BALLISTA_LOAD_SECONDS),
          0,
          1,
        );
        const easeOut = 1 - (1 - loadProg) * (1 - loadProg);
        ball.x =
          upperBallistaState.captureStartX +
          (upperBallista.pos.x - upperBallistaState.captureStartX) * easeOut;
        ball.y =
          upperBallistaState.captureStartY +
          (upperBallista.pos.y - upperBallistaState.captureStartY) * easeOut;
        ball.vx = 0;
        ball.vy = 0;
        ball.stuckTimer = 0;
        if (ball === world.ball) world.stuckTimer = 0;
        resetBallLoopTracker(ball);
        continue;
      }
      ball.ballistaCaptured = false;
    }

    // Upper Kickout Saucer 0.40s magnetic hold (smoothly centers ball in scoop)
    if (ball.saucerCaptured) {
      if (upperSaucer && upperSaucerState && upperSaucerState.capturedBallId === ball.id) {
        const effectiveHold = upperSaucerState.holdSecondsOverride ?? upperSaucer.holdSeconds;
        const elapsedHold = Math.max(0, effectiveHold - upperSaucerState.holdTimer);
        const centerProg = clamp(elapsedHold / 0.14, 0, 1);
        const easeOut = 1 - (1 - centerProg) * (1 - centerProg);
        ball.x =
          upperSaucerState.captureStartX +
          (upperSaucer.pos.x - upperSaucerState.captureStartX) * easeOut;
        ball.y =
          upperSaucerState.captureStartY +
          (upperSaucer.pos.y - upperSaucerState.captureStartY) * easeOut;
        ball.vx = 0;
        ball.vy = 0;
        ball.stuckTimer = 0;
        if (ball === world.ball) world.stuckTimer = 0;
        resetBallLoopTracker(ball);
        continue;
      }
      ball.saucerCaptured = false;
    }

    // Handle lower-right camp eject hole 0.4s hold & eject
    if (ball.campHoldTimer > 0 && campHole) {
      ball.campHoldTimer = Math.max(0, ball.campHoldTimer - dt);
      ball.x = campHole.x;
      ball.y = campHole.y;
      ball.vx = 0;
      ball.vy = 0;
      ball.stuckTimer = 0;
      resetBallLoopTracker(ball);
      if (ball.campHoldTimer === 0) {
        ball.vx = campHole.ejectVx + world.rng.range(-22, 22);
        ball.vy = campHole.ejectVy + world.rng.range(-25, 25);
        clampBallSpeed(ball);
        ball.campHoleCooldown = campHole.cooldownSeconds;
        eventBus?.push('camp-hole-eject', campHole.x, campHole.y, 1, 0, campHole.id);
      }
      continue;
    }

    // Integrate velocity with boost zones, 480Hz pure force fields (Spore Geyser / Gravity Well) & low-gravity guide rails
    const gravityScale = applyBoostZones(ball, layout, dt, world.lowerEmptyBoostActive);
    ball.vy += GRAVITY * gravityScale * dt;
    if (!ball.inLaunchLane && callback?.onSubstepForce) {
      callback.onSubstepForce(ball, dt);
    }
    // Gentle magnetic funnel inside open Lock Vault cavity toward scoop center
    if (
      lockVault &&
      vaultState?.gateOpen &&
      !vaultState.capturingBall &&
      !ball.inLaunchLane &&
      ball.vaultExitCooldown <= 0 &&
      isPointInsideVaultCavity(lockVault, ball.x, ball.y)
    ) {
      const sdx = lockVault.scoopPos.x - ball.x;
      const sdy = lockVault.scoopPos.y - ball.y;
      const sDist = Math.hypot(sdx, sdy);
      if (sDist > 1e-4) {
        const pull = 1650 * dt;
        ball.vx += (sdx / sDist) * pull;
        ball.vy += (sdy / sDist) * pull;
      }
    }
    ball.vx *= drag;
    ball.vy *= drag;
    clampBallSpeed(ball);

    const prevY = ball.y;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    // 480Hz one-way lower-deck launch-lane diverter:
    // Only intercepts ascending launch-lane balls crossing triggerY from below (prevY > triggerY),
    // so balls already past triggerY toward the upper arch are never pulled back mid-flight.
    // The divider wall remains 100% continuous & solid for playfield balls (!ball.inLaunchLane).
    if (
      ball.inLaunchLane &&
      world.lowerLaunchDiverterActive &&
      layout.lowerLaunchExit &&
      ball.vy < 0 &&
      prevY > layout.lowerLaunchExit.triggerY &&
      ball.y <= layout.lowerLaunchExit.triggerY
    ) {
      const exitDef = layout.lowerLaunchExit;
      const speedNorm = clamp((Math.abs(ball.vy) - 650) / 550, 0, 1);
      const exitSpeed =
        exitDef.minExitSpeed + speedNorm * (exitDef.maxExitSpeed - exitDef.minExitSpeed);
      const angle = exitDef.exitAngle + world.rng.range(-0.045, 0.045);
      const dirX = Math.cos(angle);
      const dirY = Math.sin(angle);
      let ex = exitDef.exitPos.x;
      let ey = exitDef.exitPos.y;
      const maxExitX = layout.launchLane.dividerX - ball.radius - 2;
      for (let cIdx = 0; cIdx < world.dynamicColliders.length; cIdx += 1) {
        const col = world.dynamicColliders[cIdx]!;
        if (!col.active || col.kind !== 'circle') continue;
        const minDist = ball.radius + col.radius + 3;
        const dist = Math.hypot(ex - col.x, ey - col.y);
        if (dist < minDist) {
          const push = minDist - dist;
          ex = Math.min(maxExitX, ex + dirX * push);
          ey += dirY * push;
        }
      }
      ball.x = Math.min(maxExitX, ex);
      ball.y = ey;
      ball.vx = dirX * exitSpeed;
      ball.vy = dirY * exitSpeed;
      ball.inLaunchLane = false;
      ball.atPlungerRest = false;
      ball.stuckTimer = 0;
      if (ball === world.ball) world.stuckTimer = 0;
      resetBallLoopTracker(ball);
      const sweetSpot =
        world.plunger.lastLaunchCharge >= 0.65 && world.plunger.lastLaunchCharge <= 0.85;
      world.plunger.lastLaunchCharge = 0;
      callback?.onLowerLaunchExit?.(ball, exitSpeed, sweetSpot);
    }

    // 480Hz edge-triggered elevated ramp entrance & half-ramp reject detection (per-ball state)
    if (elevatedRamps && elevatedRamps.length > 0 && !ball.inLaunchLane) {
      let anyInEntry = false;
      let boardedRamp = false;
      for (let rIdx = 0; rIdx < elevatedRamps.length; rIdx += 1) {
        const ramp = elevatedRamps[rIdx]!;
        const dx = ball.x - ramp.entryX;
        const dy = ball.y - ramp.entryY;
        const along = dx * ramp.entryDirX + dy * ramp.entryDirY;
        const perp = -dx * ramp.entryDirY + dy * ramp.entryDirX;
        const halfEntryW = ramp.entryWidth * 0.5;
        if (Math.abs(perp) <= halfEntryW && along >= -3 && along <= ramp.entryDepth * 0.5) {
          anyInEntry = true;
          if (!ball.rampWasInEntry && ball.rampExitCooldown <= 0) {
            const ballSpeed = Math.hypot(ball.vx, ball.vy);
            const vApproach = ball.vx * ramp.entryDirX + ball.vy * ramp.entryDirY;
            const approachDot = ballSpeed > EPSILON ? vApproach / ballSpeed : 0;
            if (
              vApproach >= ramp.minEntrySpeed &&
              ballSpeed >= RAMP_MIN_BALL_SPEED &&
              approachDot >= RAMP_MIN_APPROACH_DOT
            ) {
              const initSpeed = clamp(vApproach * 0.94, 520, RAMP_MAX_RIDE_SPEED);
              const entryLateralOffset = clamp(perp, -halfEntryW, halfEntryW);
              const startDistance = clamp(along, 0, ramp.entryDepth * 0.5);
              ball.elevation = 'elevated';
              ball.rampZ = 0.02;
              ball.elevatedCrossDeck = Boolean(ramp.crossDeck);
              ball.rampRide = {
                rampId: ramp.id,
                distance: startDistance,
                speed: initSpeed,
                entryLateralOffset,
              };
              ball.rampWasInEntry = true;
              sampleElevatedRamp(ramp, startDistance, RAMP_SAMPLE_SCRATCH);
              const startU = clamp(startDistance / RAMP_FUNNEL_ARC_LENGTH, 0, 1);
              const startSmooth = startU * startU * (3 - 2 * startU);
              const startLateral = entryLateralOffset * (1 - startSmooth);
              ball.x = RAMP_SAMPLE_SCRATCH.x - RAMP_SAMPLE_SCRATCH.ty * startLateral;
              ball.y = RAMP_SAMPLE_SCRATCH.y + RAMP_SAMPLE_SCRATCH.tx * startLateral;
              ball.vx = RAMP_SAMPLE_SCRATCH.tx * initSpeed;
              ball.vy = RAMP_SAMPLE_SCRATCH.ty * initSpeed;
              ball.stuckTimer = 0;
              if (ball === world.ball) world.stuckTimer = 0;
              resetBallLoopTracker(ball);
              if (callback?.onRampEnter) {
                callback.onRampEnter(ball, ramp, vApproach);
              } else {
                eventBus?.push('ramp-enter', ramp.entryX, ramp.entryY, vApproach, 0, ramp.id);
              }
              boardedRamp = true;
              break;
            }
            if (
              vApproach >= ramp.rejectMinSpeed &&
              approachDot >= RAMP_MIN_APPROACH_DOT &&
              ball.rampRejectCooldown <= 0
            ) {
              const rollbackSpeed = clamp(vApproach * 0.58, 150, 240);
              const deltaV = vApproach + rollbackSpeed;
              ball.vx -= ramp.entryDirX * deltaV;
              ball.vy -= ramp.entryDirY * deltaV;
              clampBallSpeed(ball);
              ball.rampRejectCooldown = RAMP_REJECT_COOLDOWN_SECONDS;
              ball.rampWasInEntry = true;
              eventBus?.push('ramp-reject', ramp.entryX, ramp.entryY, vApproach, 0, ramp.id);
              callback?.onRampReject?.(ball, ramp, vApproach);
            }
          }
        }
      }
      if (!anyInEntry) {
        ball.rampWasInEntry = false;
      }
      if (boardedRamp) {
        continue;
      }
    }

    // Collide with lower & upper flippers
    collideBallWithFlipper(
      world,
      ball,
      world.flippers.left,
      leftKin.prevAngle,
      leftKin.omega,
      dt,
      eventBus,
      callback,
    );
    collideBallWithFlipper(
      world,
      ball,
      world.flippers.right,
      rightKin.prevAngle,
      rightKin.omega,
      dt,
      eventBus,
      callback,
    );
    if (world.flippers.upperLeft && upperLeftKin) {
      collideBallWithFlipper(
        world,
        ball,
        world.flippers.upperLeft,
        upperLeftKin.prevAngle,
        upperLeftKin.omega,
        dt,
        eventBus,
        callback,
      );
    }
    if (world.flippers.upperRight && upperRightKin) {
      collideBallWithFlipper(
        world,
        ball,
        world.flippers.upperRight,
        upperRightKin.prevAngle,
        upperRightKin.omega,
        dt,
        eventBus,
        callback,
      );
    }

    // 2 solver passes for crisp corner & V-cradle stability
    for (let pass = 0; pass < 2; pass += 1) {
      const cb = pass === 0 ? callback : undefined;
      const kickerRng = pass === 0 ? world.rng : undefined;
      for (let i = 0; i < layout.walls.length; i += 1) {
        resolveSegmentCollision(ball, layout.walls[i]!, cb);
      }
      // Upper Arch Mechanical Diverter blade (active only in 'divert' state on playfield; backside one-way pass-through)
      if (
        pass === 0 &&
        diverter &&
        diverterState &&
        diverterState.activeState === 'divert' &&
        !ball.inLaunchLane
      ) {
        const bladeTip = getDiverterBladeTip(diverter, diverter.divertAngle);
        const closest = closestPointOnSegment(
          ball.x,
          ball.y,
          diverter.pivot.x,
          diverter.pivot.y,
          bladeTip.x,
          bladeTip.y,
        );
        if (closest.distSq < ball.radius * ball.radius) {
          const nFront = getDiverterFrontNormal(diverter, diverter.divertAngle);
          const side = (ball.x - closest.x) * nFront.x + (ball.y - closest.y) * nFront.y;
          const vnFront = ball.vx * nFront.x + ball.vy * nFront.y;
          if (side >= -3 && vnFront < -15) {
            ball.x = closest.x + nFront.x * (ball.radius + 0.8);
            ball.y = closest.y + nFront.y * (ball.radius + 0.8);
            const inSpeed = Math.hypot(ball.vx, ball.vy);
            const specVx = ball.vx - 2 * vnFront * nFront.x;
            const specVy = ball.vy - 2 * vnFront * nFront.y;
            const specLen = Math.hypot(specVx, specVy) || 1;
            let outX = diverter.divertExitDir.x * 0.85 + (specVx / specLen) * 0.15;
            let outY = diverter.divertExitDir.y * 0.85 + (specVy / specLen) * 0.15;
            const outLen = Math.hypot(outX, outY) || 1;
            outX /= outLen;
            outY /= outLen;
            if (outX * nFront.x + outY * nFront.y < 0.35) {
              outX = diverter.divertExitDir.x;
              outY = diverter.divertExitDir.y;
            }
            const targetSpeed = clamp(
              Math.max(inSpeed, 620),
              DIVERTER_MIN_EXIT_SPEED,
              DIVERTER_MAX_EXIT_SPEED,
            );
            ball.vx = outX * targetSpeed;
            ball.vy = outY * targetSpeed;
            ball.stuckTimer = 0;
            if ((diverterState.ballCooldowns.get(ball.id) ?? 0) <= 0) {
              diverterState.ballCooldowns.set(ball.id, DIVERTER_BALL_COOLDOWN);
              diverterState.desiredState = 'orbit';
              callback?.onDiverterFrontDeflect?.(ball, diverter, closest.x, closest.y);
            }
          } else {
            // Backside one-way pass-through: skip solid collision, trigger subtle 0.08s flutter
            diverterState.flutterTimer = Math.max(
              diverterState.flutterTimer,
              DIVERTER_FLUTTER_SECONDS,
            );
          }
        }
      }
      // Lock Vault housing walls, 3 dynamic drop targets, and closed inner iron gate
      if (lockVault && vaultState && !ball.inLaunchLane) {
        for (let i = 0; i < lockVault.housingWalls.length; i += 1) {
          resolveSegmentCollision(ball, lockVault.housingWalls[i]!, cb);
        }
        if (ball.vaultExitCooldown <= 0) {
          for (let t = 0; t < 3; t += 1) {
            const idx = t as 0 | 1 | 2;
            if (!vaultState.targetsUp[idx]) continue;
            const target = lockVault.dropTargets[idx];
            if (resolveSegmentCollision(ball, target.collider, undefined, kickerRng)) {
              if (pass === 0 && ball.vaultTargetCooldown <= 0) {
                vaultState.targetsUp[idx] = false;
                vaultState.targetHitFlash[idx] = 1;
                ball.vaultTargetCooldown = 0.05;
                recordKickerHit(world, ball, target.id, 'target');
                const allCleared =
                  !vaultState.targetsUp[0] && !vaultState.targetsUp[1] && !vaultState.targetsUp[2];
                if (allCleared) {
                  vaultState.gateOpen = true;
                  vaultState.gateClearsCount += 1;
                }
                if (callback?.onVaultTargetHit) {
                  callback.onVaultTargetHit(ball, lockVault, idx, allCleared);
                } else {
                  const remainingUp =
                    (vaultState.targetsUp[0] ? 1 : 0) +
                    (vaultState.targetsUp[1] ? 1 : 0) +
                    (vaultState.targetsUp[2] ? 1 : 0);
                  eventBus?.push(
                    'vault-target-hit',
                    target.cx,
                    target.cy,
                    idx,
                    remainingUp,
                    target.id,
                  );
                  if (allCleared) {
                    eventBus?.push(
                      'vault-gate-open',
                      lockVault.center.x,
                      lockVault.center.y,
                      vaultState.lockedCount,
                      0,
                      lockVault.id,
                    );
                  }
                }
              }
            }
          }
          if (!vaultState.gateOpen) {
            if (resolveSegmentCollision(ball, lockVault.gateSegment, undefined, kickerRng)) {
              if (pass === 0 && ball.vaultGateCooldown <= 0) {
                ball.vaultGateCooldown = 0.14;
                vaultState.gateHitFlash = 1;
                recordKickerHit(world, ball, lockVault.gateSegment.id, 'wall');
                if (callback?.onVaultGateHit) {
                  callback.onVaultGateHit(ball, lockVault);
                } else {
                  eventBus?.push('vault-gate-hit', ball.x, ball.y, 0, 0, lockVault.id);
                }
              }
            }
          }
        }
      }
      for (let i = 0; i < layout.postCaps.length; i += 1) {
        const cap = layout.postCaps[i]!;
        if (
          resolveCircleCollision(ball, cap, cb, kickerRng) &&
          pass === 0 &&
          (cap.kickSpeed ?? 0) > 0
        ) {
          recordKickerHit(world, ball, cap.id, cap.tag);
        }
      }
      if (!ball.inLaunchLane) {
        resolveSegmentCollision(ball, layout.oneWayGate, cb);
      }
      for (let i = 0; i < layout.returnRailGates.length; i += 1) {
        resolveSegmentCollision(ball, layout.returnRailGates[i]!, cb);
      }
      for (let i = world.dynamicColliders.length - 1; i >= 0; i -= 1) {
        const col = world.dynamicColliders[i]!;
        const extraR =
          pass === 0 && col.kind === 'circle' && col.tag === 'enemy'
            ? world.enemyExtraHitRadius
            : 0;
        const hit =
          col.kind === 'circle'
            ? resolveCircleCollision(ball, col, cb, kickerRng, extraR, world.elapsedTime)
            : resolveSegmentCollision(ball, col, cb, kickerRng);
        if (hit && pass === 0 && !col.isSensor && (col.kickSpeed ?? 0) > 0) {
          recordKickerHit(world, ball, col.id, col.tag);
        }
      }
    }

    // 480Hz per-ball edge detection for Upper Arch Diverter outer orbit sensor
    if (diverter && diverterState && !ball.inLaunchLane) {
      const odx = ball.x - diverter.orbitSensor.x;
      const ody = ball.y - diverter.orbitSensor.y;
      const triggerR = diverter.orbitSensor.r + ball.radius;
      if (odx * odx + ody * ody <= triggerR * triggerR) {
        if (!diverterState.sensorInsideBallIds.has(ball.id)) {
          diverterState.sensorInsideBallIds.add(ball.id);
          if (
            diverterState.activeState === 'orbit' &&
            (diverterState.ballCooldowns.get(ball.id) ?? 0) <= 0
          ) {
            diverterState.ballCooldowns.set(ball.id, DIVERTER_BALL_COOLDOWN);
            callback?.onDiverterOrbitPass?.(ball, diverter);
          }
        }
      } else {
        diverterState.sensorInsideBallIds.delete(ball.id);
      }
    } else if (diverterState) {
      diverterState.sensorInsideBallIds.delete(ball.id);
    }

    // Check entry into open Lock Vault magnetic scoop
    if (
      lockVault &&
      vaultState?.gateOpen &&
      !vaultState.capturingBall &&
      !ball.inLaunchLane &&
      ball.vaultExitCooldown <= 0
    ) {
      const vdx = ball.x - lockVault.scoopPos.x;
      const vdy = ball.y - lockVault.scoopPos.y;
      if (vdx * vdx + vdy * vdy <= lockVault.scoopRadius * lockVault.scoopRadius) {
        const mode: VaultCaptureMode =
          vaultState.multiballActive || ball.isWizardBall
            ? 'jackpot'
            : vaultState.lockedCount === 0
              ? 'lock1'
              : 'multiball_start';
        const duration =
          mode === 'jackpot'
            ? VAULT_JACKPOT_HOLD_SECONDS
            : mode === 'lock1'
              ? VAULT_LOCK1_HOLD_SECONDS
              : VAULT_MULTIBALL_HOLD_SECONDS;
        vaultState.capturingBall = {
          ballId: ball.id,
          timer: duration,
          duration,
          startX: ball.x,
          startY: ball.y,
          mode,
        };
        ball.vaultCaptured = true;
        ball.vx = 0;
        ball.vy = 0;
        ball.stuckTimer = 0;
        if (ball === world.ball) world.stuckTimer = 0;
        resetBallLoopTracker(ball);
        callback?.onVaultScoopCapture?.(ball, lockVault, mode);
        continue;
      }
    }

    // 480Hz capture detection for Upper Wall-Mounted Sweeping Ballista (non-ghost playfield balls only)
    if (
      upperBallista &&
      upperBallistaState &&
      upperBallistaState.capturedBallId === null &&
      upperBallistaState.globalCooldown <= 0 &&
      !upperBallistaState.sleeping &&
      !ball.inLaunchLane &&
      !ball.isGhost &&
      ball.elevation === 'playfield' &&
      ball.ballistaCooldown <= 0
    ) {
      const bdx = ball.x - upperBallista.pos.x;
      const bdy = ball.y - upperBallista.pos.y;
      if (bdx * bdx + bdy * bdy <= upperBallista.captureRadius * upperBallista.captureRadius) {
        upperBallistaState.capturedBallId = ball.id;
        upperBallistaState.captureStartX = ball.x;
        upperBallistaState.captureStartY = ball.y;
        upperBallistaState.loadTimer = BALLISTA_LOAD_SECONDS;
        upperBallistaState.aimTimer = 0;
        upperBallistaState.inputGraceTimer = BALLISTA_INPUT_GRACE_SECONDS;
        ball.ballistaCaptured = true;
        ball.vx = 0;
        ball.vy = 0;
        ball.stuckTimer = 0;
        if (ball === world.ball) world.stuckTimer = 0;
        resetBallLoopTracker(ball);
        callback?.onBallistaCapture?.(ball, upperBallista);
        continue;
      }
    }

    // 480Hz capture detection for Upper Kickout Saucer (non-ghost playfield balls only)
    if (
      upperSaucer &&
      upperSaucerState &&
      upperSaucerState.capturedBallId === null &&
      !ball.inLaunchLane &&
      !ball.isGhost &&
      ball.elevation === 'playfield' &&
      ball.saucerCooldown <= 0
    ) {
      const sdx = ball.x - upperSaucer.pos.x;
      const sdy = ball.y - upperSaucer.pos.y;
      if (sdx * sdx + sdy * sdy <= upperSaucer.scoopRadius * upperSaucer.scoopRadius) {
        upperSaucerState.capturedBallId = ball.id;
        upperSaucerState.captureStartX = ball.x;
        upperSaucerState.captureStartY = ball.y;
        const baseHold = upperSaucerState.holdSecondsOverride ?? upperSaucer.holdSeconds;
        upperSaucerState.holdTimer = upperSaucerState.fastDropMode
          ? SAUCER_FAST_DROP_HOLD_SECONDS
          : baseHold;
        ball.saucerCaptured = true;
        ball.vx = 0;
        ball.vy = 0;
        ball.stuckTimer = 0;
        if (ball === world.ball) world.stuckTimer = 0;
        resetBallLoopTracker(ball);
        callback?.onSaucerCapture?.(ball, upperSaucer);
        continue;
      }
    }

    // Check entry into lower-right warm camp eject hole
    if (campHole && !ball.inLaunchLane && ball.campHoleCooldown <= 0) {
      const dx = ball.x - campHole.x;
      const dy = ball.y - campHole.y;
      if (dx * dx + dy * dy <= campHole.radius * campHole.radius) {
        const isFirstHealMode = !world.campHoleInstantEject;
        ball.x = campHole.x;
        ball.y = campHole.y;
        ball.stuckTimer = 0;
        if (isFirstHealMode) {
          ball.vx = 0;
          ball.vy = 0;
          ball.campHoldTimer = campHole.holdSeconds;
          resetBallLoopTracker(ball);
          if (!callback?.onCampHoleTrigger) {
            eventBus?.push('camp-hole-enter', campHole.x, campHole.y, 12, 20, campHole.id);
          }
        } else {
          ball.vx = campHole.ejectVx + world.rng.range(-22, 22);
          ball.vy = campHole.ejectVy + world.rng.range(-25, 25);
          clampBallSpeed(ball);
          ball.campHoldTimer = 0;
          ball.campHoleCooldown = campHole.cooldownSeconds;
          recordKickerHit(world, ball, campHole.id, 'camp-hole');
          if (!callback?.onCampHoleTrigger) {
            eventBus?.push('camp-hole-repeat', campHole.x, campHole.y, 5, 0, campHole.id);
          }
        }
        callback?.onCampHoleTrigger?.(ball, isFirstHealMode);
        continue;
      }
    }

    // Launch lane exit detection
    if (ball.inLaunchLane && ball.x < layout.launchLane.dividerX - ball.radius * 0.65) {
      ball.inLaunchLane = false;
      ball.atPlungerRest = false;
      callback?.onLaunchLaneExit?.(ball);
    }

    // Outer containment safety clamp
    if (ball.x < minX) {
      ball.x = minX;
      if (ball.vx < 0) ball.vx = -ball.vx * 0.5;
    } else if (ball.x > maxX) {
      ball.x = maxX;
      if (ball.vx > 0) ball.vx = -ball.vx * 0.5;
    }
    if (ball.y < minY) {
      ball.y = minY;
      if (ball.vy < 0) ball.vy = -ball.vy * 0.5;
    }

    const speed = clampBallSpeed(ball);
    if (speed > world.maxObservedSpeed) {
      world.maxObservedSpeed = speed;
    }

    // Bottom bubble shield save & drain check
    // Multiball, Vault Ball-Saver & Wizard Mode Ball-Saver rules:
    // - Ghost & Wizard Spirit balls NEVER incur HP penalty or activate skillShot on drain.
    // - During Wizard Mode's initial 6s primary saver, any draining primary ball is auto-plunged back with 0 HP penalty.
    // - While >= 1 other primary ball remains (or during Vault 5s saver / multiball), draining one ball has ZERO HP penalty.
    if (!ball.inLaunchLane && ball.y > drainThresholdY) {
      const isNonFatalSubBall = ball.isGhost || ball.isWizardBall;
      let livePrimary = 0;
      for (let k = 0; k < world.balls.length; k += 1) {
        const kb = world.balls[k]!;
        if (!kb.isGhost && !kb.isWizardBall && kb.respawnTimer <= 0) livePrimary += 1;
      }
      const pendingVault = vaultState ? vaultState.pendingEjectCount : 0;
      const remainingPrimary = (isNonFatalSubBall ? livePrimary : livePrimary - 1) + pendingVault;
      const vaultSaverActive = Boolean(lockVault && vaultState && vaultState.ballSaverTimer > 0);
      const wizardSaverActive = world.wizardSaverActive;

      if (isNonFatalSubBall) {
        if (world.balls.length > 1) {
          const carryShield = ball.bubbleShieldTimer;
          world.balls.splice(bIdx, 1);
          bIdx -= 1;
          world.ball = world.balls[0]!;
          if (carryShield > 0) {
            grantBottomShield(world, carryShield);
          }
          continue;
        }
        ball.isGhost = false;
        ball.ghostTtl = 0;
        ball.isWizardBall = false;
        ball.respawnTimer = RESPAWN_DELAY_SECONDS;
        ball.vx = 0;
        ball.vy = 0;
        ball.stuckTimer = 0;
        world.stuckTimer = 0;
        resetBallLoopTracker(ball);
        continue;
      }

      if (wizardSaverActive) {
        const carryShield = ball.bubbleShieldTimer;
        world.balls.splice(bIdx, 1);
        bIdx -= 1;
        const saved = autoPlungeBallFromLaunchLane(world, eventBus, carryShield);
        if (saved) {
          if (callback?.onWizardBallSaved) {
            callback.onWizardBallSaved(saved);
          } else {
            eventBus?.push('wizard-ball-saved', saved.x, saved.y, 1, 0, 'wizard-saver');
          }
        }
        if (world.balls.length > 0) {
          world.ball = world.balls[0]!;
        } else {
          autoPlungeBallFromLaunchLane(world, eventBus, carryShield);
        }
        continue;
      }

      if (remainingPrimary >= 1 || vaultSaverActive || world.balls.length > 1) {
        const carryShield = ball.bubbleShieldTimer;
        world.balls.splice(bIdx, 1);
        bIdx -= 1;
        if (vaultSaverActive && lockVault && remainingPrimary < 2) {
          const saved = autoPlungeBallFromLaunchLane(world, eventBus);
          if (saved) {
            if (callback?.onVaultBallSaved) {
              callback.onVaultBallSaved(saved, lockVault);
            } else {
              eventBus?.push('vault-ball-saved', saved.x, saved.y, 1, 0, lockVault.id);
            }
          }
        }
        if (world.balls.length > 0) {
          world.ball = world.balls[0]!;
          if (carryShield > 0) {
            grantBottomShield(world, carryShield);
          }
        } else {
          // Safety fallback: never leave world.balls empty
          autoPlungeBallFromLaunchLane(world, eventBus);
        }
        continue;
      }

      // Sole remaining primary ball draining outside ball saver -> standard -10 HP penalty
      world.drainCount += 1;
      ball.respawnTimer = RESPAWN_DELAY_SECONDS;
      ball.vx = 0;
      ball.vy = 0;
      ball.stuckTimer = 0;
      world.stuckTimer = 0;
      resetBallLoopTracker(ball);
      eventBus?.push('ball-drained', ball.x, layout.height - 8, DRAIN_DAMAGE_HP);
      continue;
    }

    // Bottom bubble shield bounce (only when sole ball approaches drain line)
    if (
      !ball.inLaunchLane &&
      world.balls.length === 1 &&
      !ball.isGhost &&
      !ball.isWizardBall &&
      ball.y > layout.height - 16 &&
      ball.bubbleShieldTimer > 0 &&
      ball.vy > 0
    ) {
      ball.y = layout.height - 18;
      ball.vy = -Math.max(700, Math.abs(ball.vy) * 0.9);
      ball.vx += (layout.playfieldCenterX - ball.x) * 1.5;
      clampBallSpeed(ball);
      ball.bubbleShieldTimer = 0;
      resetBallLoopTracker(ball);
      eventBus?.push('bubble-saved', ball.x, ball.y, 1);
    }

    // Upper fast-drop pivot slide-off: when upper flippers droop downward during fast-drop,
    // prevent balls from wedging in the V-pocket between the upper inlane wall and pivot cap.
    if (world.upperFastDropActive && !ball.inLaunchLane) {
      for (let f = 0; f < world.allFlippers.length; f += 1) {
        const fl = world.allFlippers[f]!;
        if (fl.deck !== 'upper') continue;
        const dx = ball.x - fl.pivot.x;
        const dy = ball.y - fl.pivot.y;
        const pocketRadius = fl.radius + ball.radius + 14;
        if (dy <= 8 && dx * dx + dy * dy <= pocketRadius * pocketRadius) {
          const curSpeed = Math.hypot(ball.vx, ball.vy);
          if (curSpeed < 120) {
            const inwardDir = fl.side === 'left' ? 1 : -1;
            if (ball.vx * inwardDir < 95) {
              ball.vx += inwardDir * 680 * dt;
            }
            if (curSpeed < 45) {
              ball.vx = inwardDir * Math.max(Math.abs(ball.vx), 95);
              ball.vy = Math.min(ball.vy, -24);
            }
            clampBallSpeed(ball);
          }
        }
      }
    }

    // Flipper-zone exemption (100% exempt from breeze nudge during sliding or cradling)
    let isActivelyCradling = false;
    let inFlipperZone = false;
    for (let f = 0; f < world.allFlippers.length; f += 1) {
      const fl = world.allFlippers[f]!;
      // Drooped upper flippers ignore player input during fast-drop and must never suppress anti-stuck rescue
      if (world.upperFastDropActive && fl.deck === 'upper') continue;
      const restTipY = fl.pivot.y + Math.sin(fl.restAngle) * fl.length;
      const activeTipY = fl.pivot.y + Math.sin(fl.activeAngle) * fl.length;
      const minX = fl.side === 'left' ? fl.pivot.x - 28 : fl.pivot.x - fl.length - 20;
      const maxX = fl.side === 'left' ? fl.pivot.x + fl.length + 20 : fl.pivot.x + 28;
      const minY = Math.min(fl.pivot.y, activeTipY) - 34;
      const maxY = Math.max(fl.pivot.y, restTipY) + 22;
      if (ball.x >= minX && ball.x <= maxX && ball.y >= minY && ball.y <= maxY) {
        inFlipperZone = true;
        if (fl.pressed) {
          isActivelyCradling = true;
          break;
        }
      }
    }

    // Extreme non-flipper anti-softlock fallback (>= 5.0s, speed < 18 u/s, radius < 6u).
    // Observation (stuckTimer & loopDetectedCount) remains active even when disableBreezeNudge is true.
    if (!ball.inLaunchLane && !inFlipperZone && speed < BREEZE_STUCK_MAX_SPEED) {
      if (ball.stuckTimer === 0) {
        ball.stuckAnchorX = ball.x;
        ball.stuckAnchorY = ball.y;
        ball.stuckTimer = dt;
      } else {
        const sdx = ball.x - ball.stuckAnchorX;
        const sdy = ball.y - ball.stuckAnchorY;
        if (sdx * sdx + sdy * sdy > BREEZE_STUCK_MAX_RADIUS * BREEZE_STUCK_MAX_RADIUS) {
          ball.stuckAnchorX = ball.x;
          ball.stuckAnchorY = ball.y;
          ball.stuckTimer = 0;
        } else {
          ball.stuckTimer += dt;
        }
      }
      if (ball === world.ball) {
        world.stuckTimer = ball.stuckTimer;
      }
      if (!world.disableBreezeNudge && ball.stuckTimer >= BREEZE_STUCK_SECONDS) {
        ball.stuckTimer = 0;
        ball.stuckAnchorX = ball.x;
        ball.stuckAnchorY = ball.y;
        if (ball === world.ball) world.stuckTimer = 0;
        resetBallLoopTracker(ball);
        world.breezeCount += 1;
        const angle = -Math.PI * 0.5 + world.rng.range(-0.65, 0.65);
        const impulse = 290;
        ball.vx += Math.cos(angle) * impulse;
        ball.vy += Math.sin(angle) * impulse;
        clampBallSpeed(ball);
        eventBus?.push('breeze-nudge', ball.x, ball.y, impulse);
      }
    } else {
      ball.stuckTimer = 0;
      ball.stuckAnchorX = ball.x;
      ball.stuckAnchorY = ball.y;
      if (ball === world.ball) world.stuckTimer = 0;
    }

    if (!ball.inLaunchLane) {
      checkAndBreakBallLoop(world, ball, isActivelyCradling, eventBus);
    }
  }

  // Advance Lock Vault animations, capture timers, staggered multiball ejects & safe target reset
  if (lockVault && vaultState) {
    for (let t = 0; t < 3; t += 1) {
      const idx = t as 0 | 1 | 2;
      const targetAnim = vaultState.targetsUp[idx] ? 1 : 0;
      const curAnim = vaultState.targetDropAnim[idx];
      if (curAnim < targetAnim) {
        vaultState.targetDropAnim[idx] = Math.min(1, curAnim + dt * 9.0);
      } else if (curAnim > targetAnim) {
        vaultState.targetDropAnim[idx] = Math.max(0, curAnim - dt * 9.0);
      }
      if (vaultState.targetHitFlash[idx] > 0) {
        vaultState.targetHitFlash[idx] = Math.max(0, vaultState.targetHitFlash[idx] - dt * 5.0);
      }
    }
    const gateGoal = vaultState.gateOpen ? 1 : 0;
    if (vaultState.gateOpenAnim < gateGoal) {
      vaultState.gateOpenAnim = Math.min(1, vaultState.gateOpenAnim + dt * 5.5);
    } else if (vaultState.gateOpenAnim > gateGoal) {
      vaultState.gateOpenAnim = Math.max(0, vaultState.gateOpenAnim - dt * 5.5);
    }
    if (vaultState.gateHitFlash > 0) {
      vaultState.gateHitFlash = Math.max(0, vaultState.gateHitFlash - dt * 5.0);
    }
    if (vaultState.ballSaverTimer > 0) {
      vaultState.ballSaverTimer = Math.max(0, vaultState.ballSaverTimer - dt);
    }

    if (vaultState.capturingBall) {
      const cap = vaultState.capturingBall;
      cap.timer = Math.max(0, cap.timer - dt);
      if (cap.timer === 0) {
        const capIdx = world.balls.findIndex((b) => b.id === cap.ballId);
        const capBall = capIdx >= 0 ? world.balls[capIdx]! : null;
        const mode = cap.mode;
        vaultState.capturingBall = null;

        if (mode === 'lock1') {
          vaultState.lockedCount = 1;
          if (capBall && capIdx >= 0) {
            capBall.vaultCaptured = false;
            const carryShield = capBall.bubbleShieldTimer;
            world.balls.splice(capIdx, 1);
            const hasLivePrimary = world.balls.some(
              (b) => !b.isGhost && !b.isWizardBall && b.respawnTimer <= 0,
            );
            if (!hasLivePrimary) {
              autoPlungeBallFromLaunchLane(
                world,
                eventBus,
                Math.max(BUBBLE_SHIELD_DURATION, carryShield),
              );
            }
          }
          if (world.balls.length > 0) {
            world.ball = world.balls[0]!;
          }
          if (callback?.onVaultCaptureComplete) {
            callback.onVaultCaptureComplete(lockVault, 'lock1', capBall);
          } else {
            eventBus?.push(
              'vault-lock',
              lockVault.scoopPos.x,
              lockVault.scoopPos.y,
              1,
              2,
              lockVault.id,
            );
          }
        } else if (mode === 'multiball_start') {
          vaultState.multiballActive = true;
          vaultState.multiballTriggersCount += 1;
          vaultState.ballSaverTimer = VAULT_BALL_SAVER_SECONDS;
          vaultState.pendingEjectCount = 1;
          vaultState.ejectDelayTimer = VAULT_EJECT_STAGGER_SECONDS;
          vaultState.lockedCount = 1;
          if (capBall) {
            const jitter = world.rng.range(-0.045, 0.045);
            const cosJ = Math.cos(jitter);
            const sinJ = Math.sin(jitter);
            const ex = lockVault.ejectDir.x * cosJ - lockVault.ejectDir.y * sinJ;
            const ey = lockVault.ejectDir.x * sinJ + lockVault.ejectDir.y * cosJ;
            const spd = lockVault.ejectSpeed + world.rng.range(-18, 18);
            capBall.x = lockVault.scoopPos.x;
            capBall.y = lockVault.scoopPos.y;
            capBall.vx = ex * spd;
            capBall.vy = ey * spd;
            clampBallSpeed(capBall);
            capBall.vaultCaptured = false;
            capBall.vaultExitCooldown = VAULT_EXIT_COOLDOWN_MULTIBALL;
            capBall.inLaunchLane = false;
            capBall.atPlungerRest = false;
            capBall.stuckTimer = 0;
            resetBallLoopTracker(capBall);
          }
          if (callback?.onVaultCaptureComplete) {
            callback.onVaultCaptureComplete(lockVault, 'multiball_start', capBall);
          } else {
            eventBus?.push(
              'vault-multiball',
              lockVault.scoopPos.x,
              lockVault.scoopPos.y,
              2,
              VAULT_BALL_SAVER_SECONDS,
              lockVault.id,
            );
          }
        } else {
          vaultState.jackpotCount += 1;
          if (capBall) {
            const jitter = world.rng.range(-0.055, 0.055);
            const cosJ = Math.cos(jitter);
            const sinJ = Math.sin(jitter);
            const ex = lockVault.ejectDir.x * cosJ - lockVault.ejectDir.y * sinJ;
            const ey = lockVault.ejectDir.x * sinJ + lockVault.ejectDir.y * cosJ;
            const spd = lockVault.ejectSpeed * 1.04 + world.rng.range(-18, 18);
            capBall.x = lockVault.scoopPos.x;
            capBall.y = lockVault.scoopPos.y;
            capBall.vx = ex * spd;
            capBall.vy = ey * spd;
            clampBallSpeed(capBall);
            capBall.vaultCaptured = false;
            capBall.vaultExitCooldown = VAULT_EXIT_COOLDOWN_JACKPOT;
            capBall.inLaunchLane = false;
            capBall.atPlungerRest = false;
            capBall.stuckTimer = 0;
            resetBallLoopTracker(capBall);
          }
          if (callback?.onVaultCaptureComplete) {
            callback.onVaultCaptureComplete(lockVault, 'jackpot', capBall);
          } else {
            eventBus?.push(
              'vault-jackpot',
              lockVault.scoopPos.x,
              lockVault.scoopPos.y,
              0,
              0,
              lockVault.id,
            );
          }
        }
      }
    }

    if (vaultState.pendingEjectCount > 0) {
      vaultState.ejectDelayTimer = Math.max(0, vaultState.ejectDelayTimer - dt);
      if (vaultState.ejectDelayTimer === 0) {
        vaultState.pendingEjectCount -= 1;
        vaultState.lockedCount = Math.max(0, vaultState.lockedCount - 1) as 0 | 1 | 2;
        if (world.balls.length >= VAULT_MAX_ACTIVE_BALLS) {
          const ghostIdx = world.balls.findIndex((b) => b.isGhost);
          const evictIdx = ghostIdx >= 0 ? ghostIdx : world.balls.findIndex((b) => b.isWizardBall);
          if (evictIdx >= 0) {
            world.balls.splice(evictIdx, 1);
          }
        }
        const jitter = world.rng.range(-0.06, 0.06);
        const cosJ = Math.cos(jitter);
        const sinJ = Math.sin(jitter);
        const ex = lockVault.ejectDir.x * cosJ - lockVault.ejectDir.y * sinJ;
        const ey = lockVault.ejectDir.x * sinJ + lockVault.ejectDir.y * cosJ;
        const spd = lockVault.ejectSpeed + world.rng.range(-18, 18);
        const ejected = spawnExtraBall(
          world,
          lockVault.scoopPos.x,
          lockVault.scoopPos.y,
          ex * spd,
          ey * spd,
          0,
          {
            maxBalls: VAULT_MAX_ACTIVE_BALLS,
            vaultExitCooldown: VAULT_EXIT_COOLDOWN_MULTIBALL,
          },
        );
        if (ejected) {
          callback?.onVaultBallEjected?.(ejected, lockVault);
        }
      }
    }

    let livePrimaryAfter = 0;
    for (let k = 0; k < world.balls.length; k += 1) {
      const kb = world.balls[k]!;
      if (!kb.isGhost && !kb.isWizardBall && kb.respawnTimer <= 0) livePrimaryAfter += 1;
    }
    if (
      vaultState.multiballActive &&
      vaultState.ballSaverTimer <= 0 &&
      vaultState.pendingEjectCount === 0 &&
      !vaultState.capturingBall &&
      livePrimaryAfter <= 1
    ) {
      vaultState.multiballActive = false;
      vaultState.pendingReset = true;
    }

    if (
      vaultState.pendingReset &&
      !vaultState.capturingBall &&
      vaultState.pendingEjectCount === 0
    ) {
      let allClear = true;
      for (let k = 0; k < world.balls.length; k += 1) {
        const kb = world.balls[k]!;
        if (kb.respawnTimer > 0 || kb.elevation === 'elevated') continue;
        if (isPointInsideVaultCavity(lockVault, kb.x, kb.y)) {
          allClear = false;
          break;
        }
        const segDist = pointToVaultSegmentDist(
          kb.x,
          kb.y,
          lockVault.bankLeft.x,
          lockVault.bankLeft.y,
          lockVault.bankRight.x,
          lockVault.bankRight.y,
        );
        const scoopDist = Math.hypot(kb.x - lockVault.scoopPos.x, kb.y - lockVault.scoopPos.y);
        if (
          segDist <= VAULT_RESET_SAFE_CLEARANCE ||
          scoopDist <= lockVault.scoopRadius + kb.radius + 8
        ) {
          allClear = false;
          break;
        }
      }
      if (allClear) {
        vaultState.targetsUp[0] = true;
        vaultState.targetsUp[1] = true;
        vaultState.targetsUp[2] = true;
        vaultState.gateOpen = false;
        vaultState.pendingReset = false;
        eventBus?.push('vault-reset', lockVault.center.x, lockVault.center.y, 0, 0, lockVault.id);
      }
    }
  }

  // Advance Upper Sweeping Ballista state machine (sweep, manual flipper launch, 1.8s auto fallback, 10s global CD)
  if (upperBallista && upperBallistaState) {
    if (upperBallistaState.recoilAnim > 0) {
      upperBallistaState.recoilAnim = Math.max(0, upperBallistaState.recoilAnim - dt * 4.8);
    }
    if (upperBallistaState.capturedBallId === null && upperBallistaState.globalCooldown > 0) {
      upperBallistaState.globalCooldown = Math.max(0, upperBallistaState.globalCooldown - dt);
    }
    if (upperBallistaState.capturedBallId !== null) {
      let capBall: BallState | undefined;
      for (let k = 0; k < world.balls.length; k += 1) {
        if (world.balls[k]!.id === upperBallistaState.capturedBallId) {
          capBall = world.balls[k]!;
          break;
        }
      }
      if (!capBall || capBall.respawnTimer > 0) {
        upperBallistaState.capturedBallId = null;
        upperBallistaState.loadTimer = 0;
        upperBallistaState.aimTimer = 0;
        upperBallistaState.inputGraceTimer = 0;
      } else {
        // Sweep barrel smoothly back and forth across [sweepMinAngle, sweepMaxAngle]
        let nextAngle =
          upperBallistaState.angle + upperBallistaState.sweepDir * upperBallista.sweepSpeed * dt;
        if (nextAngle >= upperBallista.sweepMaxAngle) {
          nextAngle = upperBallista.sweepMaxAngle;
          upperBallistaState.sweepDir = -1;
        } else if (nextAngle <= upperBallista.sweepMinAngle) {
          nextAngle = upperBallista.sweepMinAngle;
          upperBallistaState.sweepDir = 1;
        }
        upperBallistaState.angle = nextAngle;

        if (upperBallistaState.loadTimer > 0) {
          upperBallistaState.loadTimer = Math.max(0, upperBallistaState.loadTimer - dt);
        }
        if (upperBallistaState.inputGraceTimer > 0) {
          upperBallistaState.inputGraceTimer = Math.max(0, upperBallistaState.inputGraceTimer - dt);
        }
        upperBallistaState.aimTimer += dt;

        const manualFire =
          upperBallistaState.loadTimer <= 0 &&
          upperBallistaState.inputGraceTimer <= 0 &&
          flipperPressRisingEdge;
        const autoTimeoutFire = upperBallistaState.aimTimer >= BALLISTA_MAX_AIM_SECONDS;
        if (manualFire || autoTimeoutFire) {
          const fireAngle = upperBallistaState.angle;
          const cosA = Math.cos(fireAngle);
          const sinA = Math.sin(fireAngle);
          capBall.ballistaCaptured = false;
          capBall.x = clamp(
            upperBallista.pos.x + cosA * BALLISTA_MUZZLE_OFFSET,
            minX + 1,
            layout.launchLane.dividerX - BALL_RADIUS - 1,
          );
          capBall.y = clamp(
            upperBallista.pos.y + sinA * BALLISTA_MUZZLE_OFFSET,
            minY + 1,
            layout.height - 20,
          );
          capBall.vx = cosA * upperBallista.launchSpeed;
          capBall.vy = sinA * upperBallista.launchSpeed;
          clampBallSpeed(capBall);
          capBall.ballistaCooldown = BALLISTA_BALL_COOLDOWN_SECONDS;
          capBall.ballistaShotTimer = BALLISTA_SHOT_BUFF_SECONDS;
          capBall.stuckTimer = 0;
          if (capBall === world.ball) world.stuckTimer = 0;
          resetBallLoopTracker(capBall);

          upperBallistaState.capturedBallId = null;
          upperBallistaState.loadTimer = 0;
          upperBallistaState.aimTimer = 0;
          upperBallistaState.inputGraceTimer = 0;
          upperBallistaState.globalCooldown = BALLISTA_GLOBAL_COOLDOWN_SECONDS;
          upperBallistaState.recoilAnim = 1.0;
          upperBallistaState.firedCount += 1;

          if (callback?.onBallistaFire) {
            callback.onBallistaFire(capBall, upperBallista, fireAngle, autoTimeoutFire);
          } else {
            eventBus?.push(
              'ballista-fire',
              upperBallista.pos.x,
              upperBallista.pos.y,
              Math.round(fireAngle * 1000),
              autoTimeoutFire ? 1 : 0,
              upperBallista.id,
            );
          }
        }
      }
    }
  }

  // Advance Upper Kickout Saucer hold & alternating safe ejection (or fast downward drop when upper deck is empty)
  if (upperSaucer && upperSaucerState) {
    if (upperSaucerState.kickAnim > 0) {
      upperSaucerState.kickAnim = Math.max(0, upperSaucerState.kickAnim - dt * 4.2);
    }
    if (upperSaucerState.capturedBallId !== null) {
      let capBall: BallState | undefined;
      for (let k = 0; k < world.balls.length; k += 1) {
        if (world.balls[k]!.id === upperSaucerState.capturedBallId) {
          capBall = world.balls[k]!;
          break;
        }
      }
      if (!capBall || capBall.respawnTimer > 0) {
        upperSaucerState.capturedBallId = null;
        upperSaucerState.holdTimer = 0;
      } else {
        if (
          upperSaucerState.fastDropMode &&
          upperSaucerState.holdTimer > SAUCER_FAST_DROP_HOLD_SECONDS
        ) {
          upperSaucerState.holdTimer = SAUCER_FAST_DROP_HOLD_SECONDS;
        }
        upperSaucerState.holdTimer = Math.max(0, upperSaucerState.holdTimer - dt);
        if (upperSaucerState.holdTimer === 0) {
          const angles = upperSaucerState.ejectAnglesOverride ?? upperSaucer.ejectAngles;
          const ejectAngle = upperSaucerState.fastDropMode
            ? SAUCER_FAST_DROP_EJECT_ANGLES[upperSaucerState.ejectToggle]
            : angles[upperSaucerState.ejectToggle];
          upperSaucerState.ejectToggle = upperSaucerState.ejectToggle === 0 ? 1 : 0;
          upperSaucerState.lastEjectAngle = ejectAngle;
          upperSaucerState.kickAnim = 1.0;
          upperSaucerState.triggerCount += 1;
          upperSaucerState.capturedBallId = null;

          capBall.saucerCaptured = false;
          capBall.x = upperSaucer.pos.x;
          capBall.y = upperSaucer.pos.y;
          capBall.vx = Math.cos(ejectAngle) * upperSaucer.ejectSpeed;
          capBall.vy = Math.sin(ejectAngle) * upperSaucer.ejectSpeed;
          clampBallSpeed(capBall);
          capBall.saucerCooldown = SAUCER_BALL_COOLDOWN_SECONDS;
          capBall.stuckTimer = 0;
          if (capBall === world.ball) world.stuckTimer = 0;
          resetBallLoopTracker(capBall);

          if (callback?.onSaucerEject) {
            callback.onSaucerEject(capBall, upperSaucer, ejectAngle);
          } else {
            eventBus?.push(
              'saucer-eject',
              upperSaucer.pos.x,
              upperSaucer.pos.y,
              Math.round(ejectAngle * 1000),
              0,
              upperSaucer.id,
            );
          }
        }
      }
    }
  }

  // Ball-to-ball collisions when multi-ball is active
  for (let i = 0; i < world.balls.length; i += 1) {
    for (let j = i + 1; j < world.balls.length; j += 1) {
      resolveBallToBallCollision(world.balls[i]!, world.balls[j]!);
    }
  }

  // Keep world.ball synced to balls[0] and world.stuckTimer synced if manually mutated in tests
  world.ball = world.balls[0]!;
}

/**
 * Advances the physics simulation by one animation frame using the fixed 480Hz accumulator
 * with epsilon tolerance and death-spiral cap (MAX_FRAME_DT = 1/20, MAX_SUBSTEPS = 24).
 */
export function advancePhysicsFrame(
  world: PhysicsWorld,
  rawFrameDt: number,
  inputOrProvider: FlipperInputProvider,
  eventBus?: CombatEventBus,
  callback?: PhysicsContactCallback,
): number {
  const safeDt =
    Number.isFinite(rawFrameDt) && rawFrameDt > 0 ? Math.min(rawFrameDt, MAX_FRAME_DT) : 0;
  world.accumulator += safeDt;

  // Allow tests that set world.stuckTimer directly to propagate to primary ball
  if (world.stuckTimer > world.ball.stuckTimer) {
    world.ball.stuckTimer = world.stuckTimer;
  }

  let steps = 0;
  while (world.accumulator + EPSILON >= SUB_DT && steps < MAX_SUBSTEPS) {
    const input =
      typeof inputOrProvider === 'function' ? inputOrProvider(world.tickIndex) : inputOrProvider;
    stepPhysics(world, SUB_DT, input, eventBus, callback);
    world.accumulator = Math.max(0, world.accumulator - SUB_DT);
    steps += 1;
  }

  if (steps === MAX_SUBSTEPS) {
    world.accumulator = 0;
  }

  world.lastSubsteps = steps;
  return steps;
}
