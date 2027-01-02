import type { SeededRng } from '../game/prng';
import type { BallState, FlipperInput, PhysicsWorld } from './physics';
import type { FlipperGeometryConfig } from './tableBuilder';
import { BALLISTA_MAX_AIM_SECONDS } from './upperBallista';

export type BotSkillProfile = 'normal' | 'skilled';

/**
 * Minimum horizontal fraction inward from the flipper pivot before the bot
 * fires. Keeps the flipper relaxed while the ball is still in the inlane or
 * sitting on the pivot root so it naturally rolls into the mid/tip sweet spot.
 */
export const BOT_ROOT_QUIET_INWARD_FRAC = 0.22;

/**
 * Minimum Euclidean distance from pivot (as a fraction of flipper length) when
 * axial contact fraction is still near the root.
 */
export const BOT_ROOT_QUIET_PIVOT_DIST_FRAC = 0.34;
export const BOT_ROOT_QUIET_AXIAL_FRAC = 0.24;

/** Same-side low-corner repetitive micro-flip backoff parameters. */
export const BOT_REPEAT_WINDOW_SEC = 1.35;
export const BOT_REPEAT_RADIUS_PX = 44;
export const BOT_REPEAT_MAX_CONSECUTIVE = 4;
export const BOT_REPEAT_BACKOFF_SEC = 0.55;

export interface BotTimerState {
  botLeftHoldTimer: number;
  botRightHoldTimer: number;
  botLeftCooldown: number;
  botRightCooldown: number;
  botMissSkipLeft: number;
  botMissSkipRight: number;
  botLeftBackoffTimer: number;
  botRightBackoffTimer: number;
  botLeftRepeatCount: number;
  botRightRepeatCount: number;
  botLeftRepeatWindow: number;
  botRightRepeatWindow: number;
  botLeftLastFlipX: number;
  botLeftLastFlipY: number;
  botRightLastFlipX: number;
  botRightLastFlipY: number;
}

export function createInitialBotTimerState(): BotTimerState {
  return {
    botLeftHoldTimer: 0,
    botRightHoldTimer: 0,
    botLeftCooldown: 0,
    botRightCooldown: 0,
    botMissSkipLeft: 0,
    botMissSkipRight: 0,
    botLeftBackoffTimer: 0,
    botRightBackoffTimer: 0,
    botLeftRepeatCount: 0,
    botRightRepeatCount: 0,
    botLeftRepeatWindow: 0,
    botRightRepeatWindow: 0,
    botLeftLastFlipX: 0,
    botLeftLastFlipY: 0,
    botRightLastFlipX: 0,
    botRightLastFlipY: 0,
  };
}

/**
 * Evaluates whether a ball is in the actionable strike zone of a specific
 * flipper, excluding the pivot root quiet zone so the ball rolls down to the
 * mid-blade/tip sweet spot instead of bouncing repeatedly off the root.
 */
export function isBallInFlipperStrikeZone(
  ball: Pick<BallState, 'x' | 'y' | 'vy'>,
  flipper: FlipperGeometryConfig,
  upperOffset: number,
  lowerOffset: number,
  playfieldCenterX: number,
  minInwardFrac = BOT_ROOT_QUIET_INWARD_FRAC,
): boolean {
  if (
    ball.y <= flipper.pivot.y - upperOffset ||
    ball.y >= flipper.pivot.y + lowerOffset ||
    ball.vy <= -110
  ) {
    return false;
  }

  if (flipper.side === 'left' && ball.x > playfieldCenterX + 10) return false;
  if (flipper.side === 'right' && ball.x < playfieldCenterX - 10) return false;

  const dx = ball.x - flipper.pivot.x;
  const dy = ball.y - flipper.pivot.y;
  const inwardX = flipper.side === 'left' ? dx : -dx;
  const inwardFrac = inwardX / flipper.length;
  if (inwardFrac < minInwardFrac) {
    return false;
  }

  const pivotDist = Math.hypot(dx, dy);
  const axialFrac =
    (dx * Math.cos(flipper.restAngle) + dy * Math.sin(flipper.restAngle)) / flipper.length;
  if (
    pivotDist < flipper.length * BOT_ROOT_QUIET_PIVOT_DIST_FRAC &&
    axialFrac < BOT_ROOT_QUIET_AXIAL_FRAC
  ) {
    return false;
  }

  return true;
}

export interface BotAimEnemy {
  readonly alive: boolean;
  readonly deck: 'upper' | 'lower';
  readonly x: number;
  readonly y: number;
  readonly chargeProgress: number;
  readonly creatureId?: string;
}

function normalizeAngleNear(angle: number, reference: number): number {
  let a = angle;
  const twoPi = Math.PI * 2;
  while (a - reference > Math.PI) a -= twoPi;
  while (a - reference < -Math.PI) a += twoPi;
  return a;
}

/**
 * Deterministic twin-deck auto-flipper bot used for headless balance runs,
 * E2E verification, and ?debug=1 observation.
 */
export interface BotBonusTarget {
  readonly x: number;
  readonly y: number;
  readonly priority: number;
}

export function computeAutoFlipperInput(
  world: PhysicsWorld,
  profile: BotSkillProfile,
  rng: SeededRng,
  timers: BotTimerState,
  dt: number,
  enemies?: readonly BotAimEnemy[],
  bonusTargets?: readonly BotBonusTarget[],
): FlipperInput {
  const { ball, balls, layout, plunger } = world;
  const lowerLeft = layout.flippers.left;
  const lowerRight = layout.flippers.right;
  const upperLeft = layout.flippers.upperLeft;
  const upperRight = layout.flippers.upperRight;

  timers.botLeftHoldTimer = Math.max(0, timers.botLeftHoldTimer - dt);
  timers.botRightHoldTimer = Math.max(0, timers.botRightHoldTimer - dt);
  timers.botLeftCooldown = Math.max(0, timers.botLeftCooldown - dt);
  timers.botRightCooldown = Math.max(0, timers.botRightCooldown - dt);
  timers.botMissSkipLeft = Math.max(0, timers.botMissSkipLeft - dt);
  timers.botMissSkipRight = Math.max(0, timers.botMissSkipRight - dt);
  timers.botLeftBackoffTimer = Math.max(0, timers.botLeftBackoffTimer - dt);
  timers.botRightBackoffTimer = Math.max(0, timers.botRightBackoffTimer - dt);
  timers.botLeftRepeatWindow = Math.max(0, timers.botLeftRepeatWindow - dt);
  timers.botRightRepeatWindow = Math.max(0, timers.botRightRepeatWindow - dt);
  if (timers.botLeftRepeatWindow <= 0) timers.botLeftRepeatCount = 0;
  if (timers.botRightRepeatWindow <= 0) timers.botRightRepeatCount = 0;

  const targetPlungerCharge = layout.singleScreen ? 0.72 : 0.78;
  if (balls.length === 1 && ball.atPlungerRest) {
    return {
      leftPressed: false,
      rightPressed: false,
      plungerHeld: plunger.charge < targetPlungerCharge,
    };
  }
  if (balls.length === 1 && ball.inLaunchLane) {
    return {
      leftPressed: false,
      rightPressed: false,
      plungerHeld: false,
    };
  }

  const isSingleScreen = Boolean(layout.singleScreen);
  let hasUpperAlive = false;
  let hasLowerAlive = false;
  if (!isSingleScreen && enemies && enemies.length > 0) {
    for (let i = 0; i < enemies.length; i += 1) {
      const e = enemies[i]!;
      if (!e.alive) continue;
      if (e.deck === 'upper') hasUpperAlive = true;
      else hasLowerAlive = true;
    }
  }
  const upperEmptyLowerAlive =
    !isSingleScreen &&
    (world.upperFastDropActive ||
      (Boolean(enemies && enemies.length > 0) && !hasUpperAlive && hasLowerAlive));
  const lowerEmptyUpperAlive =
    !isSingleScreen &&
    (world.lowerEmptyBoostActive ||
      (Boolean(enemies && enemies.length > 0) && !hasLowerAlive && hasUpperAlive));

  const isNormal = profile === 'normal';
  const upperOffset = isSingleScreen && !isNormal ? 50 : isNormal ? 38 : 62;
  const lowerOffset = isSingleScreen && !isNormal ? 20 : isNormal ? 16 : 30;
  // When lower deck is empty and upper has targets, tighten shot readiness to drive back up the return rails promptly
  const cooldownSec = isSingleScreen
    ? isNormal
      ? 0.28
      : 0.08
    : lowerEmptyUpperAlive
      ? isNormal
        ? 0.25
        : 0.14
      : isNormal
        ? 0.34
        : 0.18;
  const holdSec = isSingleScreen && !isNormal ? 0.092 : isNormal ? 0.095 : 0.115;
  const normalMissSkipProb = lowerEmptyUpperAlive ? 0.22 : 0.36;
  const lowerMinInwardFrac = BOT_ROOT_QUIET_INWARD_FRAC;

  let wantLeft = false;
  let wantRight = false;
  let leftTriggerX = 0;
  let leftTriggerY = 0;
  let leftTriggerVy = 0;
  let rightTriggerX = 0;
  let rightTriggerY = 0;
  let rightTriggerVy = 0;

  // In single-screen multiball (P3 permanent dual-ball), prioritize the lowest / fastest-falling ball first
  let leftUrgency = Number.NEGATIVE_INFINITY;
  let rightUrgency = Number.NEGATIVE_INFINITY;

  for (let i = 0; i < balls.length; i += 1) {
    const b = balls[i]!;
    if (b.respawnTimer > 0 || b.inLaunchLane || b.ballistaCaptured || b.saucerCaptured) continue;

    const urgency = b.y + Math.max(0, b.vy) * 0.22;

    if (
      isBallInFlipperStrikeZone(
        b,
        lowerLeft,
        upperOffset,
        lowerOffset,
        layout.playfieldCenterX,
        lowerMinInwardFrac,
      ) ||
      (!isSingleScreen &&
        !upperEmptyLowerAlive &&
        upperLeft !== undefined &&
        isBallInFlipperStrikeZone(b, upperLeft, upperOffset, lowerOffset, layout.playfieldCenterX))
    ) {
      if (!wantLeft || (isSingleScreen && urgency > leftUrgency)) {
        wantLeft = true;
        leftUrgency = urgency;
        leftTriggerX = b.x;
        leftTriggerY = b.y;
        leftTriggerVy = b.vy;
      }
    }

    if (
      isBallInFlipperStrikeZone(
        b,
        lowerRight,
        upperOffset,
        lowerOffset,
        layout.playfieldCenterX,
        lowerMinInwardFrac,
      ) ||
      (!isSingleScreen &&
        !upperEmptyLowerAlive &&
        upperRight !== undefined &&
        isBallInFlipperStrikeZone(b, upperRight, upperOffset, lowerOffset, layout.playfieldCenterX))
    ) {
      if (!wantRight || (isSingleScreen && urgency > rightUrgency)) {
        wantRight = true;
        rightUrgency = urgency;
        rightTriggerX = b.x;
        rightTriggerY = b.y;
        rightTriggerVy = b.vy;
      }
    }
  }

  if (
    wantLeft &&
    timers.botLeftCooldown <= 0 &&
    timers.botLeftHoldTimer <= 0 &&
    timers.botMissSkipLeft <= 0 &&
    timers.botLeftBackoffTimer <= 0
  ) {
    if (isNormal && rng.next() < normalMissSkipProb) {
      timers.botMissSkipLeft = 0.28;
    } else {
      const nearPrev =
        timers.botLeftRepeatWindow > 0 &&
        Math.hypot(
          leftTriggerX - timers.botLeftLastFlipX,
          leftTriggerY - timers.botLeftLastFlipY,
        ) <= BOT_REPEAT_RADIUS_PX;
      timers.botLeftRepeatCount = nearPrev ? timers.botLeftRepeatCount + 1 : 1;
      timers.botLeftLastFlipX = leftTriggerX;
      timers.botLeftLastFlipY = leftTriggerY;
      timers.botLeftRepeatWindow = BOT_REPEAT_WINDOW_SEC;

      const skipBackoff = isSingleScreen && !isNormal && leftTriggerVy > 180;
      if (!skipBackoff && timers.botLeftRepeatCount >= BOT_REPEAT_MAX_CONSECUTIVE) {
        timers.botLeftBackoffTimer = BOT_REPEAT_BACKOFF_SEC;
        timers.botLeftRepeatCount = 0;
      } else {
        timers.botLeftHoldTimer = holdSec;
        timers.botLeftCooldown = cooldownSec;
      }
    }
  }

  if (
    wantRight &&
    timers.botRightCooldown <= 0 &&
    timers.botRightHoldTimer <= 0 &&
    timers.botMissSkipRight <= 0 &&
    timers.botRightBackoffTimer <= 0
  ) {
    if (isNormal && rng.next() < normalMissSkipProb) {
      timers.botMissSkipRight = 0.28;
    } else {
      const nearPrev =
        timers.botRightRepeatWindow > 0 &&
        Math.hypot(
          rightTriggerX - timers.botRightLastFlipX,
          rightTriggerY - timers.botRightLastFlipY,
        ) <= BOT_REPEAT_RADIUS_PX;
      timers.botRightRepeatCount = nearPrev ? timers.botRightRepeatCount + 1 : 1;
      timers.botRightLastFlipX = rightTriggerX;
      timers.botRightLastFlipY = rightTriggerY;
      timers.botRightRepeatWindow = BOT_REPEAT_WINDOW_SEC;

      const skipBackoff = isSingleScreen && !isNormal && rightTriggerVy > 180;
      if (!skipBackoff && timers.botRightRepeatCount >= BOT_REPEAT_MAX_CONSECUTIVE) {
        timers.botRightBackoffTimer = BOT_REPEAT_BACKOFF_SEC;
        timers.botRightRepeatCount = 0;
      } else {
        timers.botRightHoldTimer = holdSec;
        timers.botRightCooldown = cooldownSec;
      }
    }
  }

  // Sweeping Ballista aiming (adapted to BALLISTA_MAX_AIM_SECONDS timeout):
  // - Single-screen Table 5 targets any alive enemy (Boss heart priority); twin-deck targets upper deck
  // - Near timeout (>= BALLISTA_MAX_AIM_SECONDS - 0.35), widen tolerance so bot releases cleanly without stalling
  const ballista = layout.upperBallista;
  const ballistaState = world.upperBallistaState;
  if (
    ballista &&
    ballistaState &&
    ballistaState.capturedBallId !== null &&
    ballistaState.loadTimer <= 0 &&
    ballistaState.inputGraceTimer <= 0
  ) {
    const midAngle = (ballista.sweepMinAngle + ballista.sweepMaxAngle) * 0.5;
    let bestPos: { readonly x: number; readonly y: number } | null = null;
    let bestPriority = -1;
    let bestDistSq = Number.POSITIVE_INFINITY;
    if (enemies && enemies.length > 0) {
      for (let i = 0; i < enemies.length; i += 1) {
        const e = enemies[i]!;
        if (!e.alive || (!isSingleScreen && e.deck !== 'upper')) continue;
        const dSq = (e.x - ballista.pos.x) ** 2 + (e.y - ballista.pos.y) ** 2;
        if (
          bestPos === null ||
          e.chargeProgress > bestPriority + 0.04 ||
          (Math.abs(e.chargeProgress - bestPriority) <= 0.04 && dSq < bestDistSq)
        ) {
          bestPos = e;
          bestPriority = e.chargeProgress;
          bestDistSq = dSq;
        }
      }
    }
    if (isSingleScreen && bonusTargets && bonusTargets.length > 0) {
      for (let i = 0; i < bonusTargets.length; i += 1) {
        const t = bonusTargets[i]!;
        const dSq = (t.x - ballista.pos.x) ** 2 + (t.y - ballista.pos.y) ** 2;
        if (
          bestPos === null ||
          t.priority > bestPriority + 0.04 ||
          (Math.abs(t.priority - bestPriority) <= 0.04 && dSq < bestDistSq)
        ) {
          bestPos = t;
          bestPriority = t.priority;
          bestDistSq = dSq;
        }
      }
    }

    let desiredAngle: number;
    let aimTolerance: number;
    if (bestPos) {
      const dist = Math.hypot(bestPos.x - ballista.pos.x, bestPos.y - ballista.pos.y);
      const flightT = dist / Math.max(400, ballista.launchSpeed);
      const gravityDrop = 0.5 * 740 * flightT * flightT;
      const aimY = bestPos.y - gravityDrop;
      const rawDesired = normalizeAngleNear(
        Math.atan2(aimY - ballista.pos.y, bestPos.x - ballista.pos.x),
        midAngle,
      );
      desiredAngle = Math.max(ballista.sweepMinAngle, Math.min(ballista.sweepMaxAngle, rawDesired));
      aimTolerance = isNormal ? 0.18 : 0.12;
    } else {
      // No alive enemy in target deck: aim toward center-midfield (or upper-to-lower lane on T1-T4)
      desiredAngle = ballista.side === 'left' ? midAngle : ballista.sweepMinAngle + 0.08;
      aimTolerance = 0.28;
    }
    if (ballistaState.aimTimer >= BALLISTA_MAX_AIM_SECONDS - 0.35) {
      aimTolerance = Math.max(aimTolerance, 0.45);
    }

    if (Math.abs(ballistaState.angle - desiredAngle) <= aimTolerance) {
      if (!world.flippers.left.pressed && timers.botLeftHoldTimer <= 0) {
        timers.botLeftHoldTimer = 0.06;
      } else if (!world.flippers.right.pressed && timers.botRightHoldTimer <= 0) {
        timers.botRightHoldTimer = 0.06;
      }
    }
  }

  return {
    leftPressed: timers.botLeftHoldTimer > 0,
    rightPressed: timers.botRightHoldTimer > 0,
    plungerHeld: ball.atPlungerRest && plunger.charge < targetPlungerCharge,
  };
}
