import type { SeededRng } from '../game/prng';
import type { BallState, FlipperInput, PhysicsWorld } from './physics';
import type { FlipperGeometryConfig } from './tableBuilder';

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
  if (inwardFrac < BOT_ROOT_QUIET_INWARD_FRAC) {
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

/**
 * Deterministic twin-deck auto-flipper bot used for headless balance runs,
 * E2E verification, and ?debug=1 observation.
 */
export function computeAutoFlipperInput(
  world: PhysicsWorld,
  profile: BotSkillProfile,
  rng: SeededRng,
  timers: BotTimerState,
  dt: number,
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

  if (balls.length === 1 && ball.atPlungerRest) {
    return {
      leftPressed: false,
      rightPressed: false,
      plungerHeld: plunger.charge < 0.78,
    };
  }
  if (balls.length === 1 && ball.inLaunchLane) {
    return {
      leftPressed: false,
      rightPressed: false,
      plungerHeld: false,
    };
  }

  const isNormal = profile === 'normal';
  const upperOffset = isNormal ? 38 : 62;
  const lowerOffset = isNormal ? 16 : 30;
  const cooldownSec = isNormal ? 0.34 : 0.18;
  const holdSec = isNormal ? 0.095 : 0.115;

  let wantLeft = false;
  let wantRight = false;
  let leftTriggerX = 0;
  let leftTriggerY = 0;
  let rightTriggerX = 0;
  let rightTriggerY = 0;

  for (let i = 0; i < balls.length; i += 1) {
    const b = balls[i]!;
    if (b.respawnTimer > 0 || b.inLaunchLane) continue;

    if (
      !wantLeft &&
      (isBallInFlipperStrikeZone(b, lowerLeft, upperOffset, lowerOffset, layout.playfieldCenterX) ||
        (upperLeft !== undefined &&
          isBallInFlipperStrikeZone(
            b,
            upperLeft,
            upperOffset,
            lowerOffset,
            layout.playfieldCenterX,
          )))
    ) {
      wantLeft = true;
      leftTriggerX = b.x;
      leftTriggerY = b.y;
    }

    if (
      !wantRight &&
      (isBallInFlipperStrikeZone(
        b,
        lowerRight,
        upperOffset,
        lowerOffset,
        layout.playfieldCenterX,
      ) ||
        (upperRight !== undefined &&
          isBallInFlipperStrikeZone(
            b,
            upperRight,
            upperOffset,
            lowerOffset,
            layout.playfieldCenterX,
          )))
    ) {
      wantRight = true;
      rightTriggerX = b.x;
      rightTriggerY = b.y;
    }
  }

  if (
    wantLeft &&
    timers.botLeftCooldown <= 0 &&
    timers.botLeftHoldTimer <= 0 &&
    timers.botMissSkipLeft <= 0 &&
    timers.botLeftBackoffTimer <= 0
  ) {
    if (isNormal && rng.next() < 0.36) {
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

      if (timers.botLeftRepeatCount >= BOT_REPEAT_MAX_CONSECUTIVE) {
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
    if (isNormal && rng.next() < 0.36) {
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

      if (timers.botRightRepeatCount >= BOT_REPEAT_MAX_CONSECUTIVE) {
        timers.botRightBackoffTimer = BOT_REPEAT_BACKOFF_SEC;
        timers.botRightRepeatCount = 0;
      } else {
        timers.botRightHoldTimer = holdSec;
        timers.botRightCooldown = cooldownSec;
      }
    }
  }

  return {
    leftPressed: timers.botLeftHoldTimer > 0,
    rightPressed: timers.botRightHoldTimer > 0,
    plungerHeld: ball.atPlungerRest && plunger.charge < 0.78,
  };
}
