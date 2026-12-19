import type { SeededRng } from '../game/prng';
import type { FlipperInput, PhysicsWorld } from './physics';

export type BotSkillProfile = 'normal' | 'skilled';

export interface BotTimerState {
  botLeftHoldTimer: number;
  botRightHoldTimer: number;
  botLeftCooldown: number;
  botRightCooldown: number;
  botMissSkipLeft: number;
  botMissSkipRight: number;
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
  const { ball, layout, plunger } = world;
  const lowerFlipperY = layout.flippers.left.pivot.y;
  const upperFlipperY = layout.flippers.upperLeft?.pivot.y;

  timers.botLeftHoldTimer = Math.max(0, timers.botLeftHoldTimer - dt);
  timers.botRightHoldTimer = Math.max(0, timers.botRightHoldTimer - dt);
  timers.botLeftCooldown = Math.max(0, timers.botLeftCooldown - dt);
  timers.botRightCooldown = Math.max(0, timers.botRightCooldown - dt);
  timers.botMissSkipLeft = Math.max(0, timers.botMissSkipLeft - dt);
  timers.botMissSkipRight = Math.max(0, timers.botMissSkipRight - dt);

  if (ball.atPlungerRest) {
    return {
      leftPressed: false,
      rightPressed: false,
      plungerHeld: plunger.charge < 0.78,
    };
  }
  if (ball.inLaunchLane) {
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

  const inLowerZone =
    ball.y > lowerFlipperY - upperOffset && ball.y < lowerFlipperY + lowerOffset && ball.vy > -110;
  const inUpperZone =
    upperFlipperY !== undefined &&
    ball.y > upperFlipperY - upperOffset &&
    ball.y < upperFlipperY + lowerOffset &&
    ball.vy > -110;

  if (inLowerZone || inUpperZone) {
    if (
      ball.x <= layout.playfieldCenterX + 10 &&
      timers.botLeftCooldown <= 0 &&
      timers.botLeftHoldTimer <= 0 &&
      timers.botMissSkipLeft <= 0
    ) {
      if (isNormal && rng.next() < 0.36) {
        timers.botMissSkipLeft = 0.28;
      } else {
        timers.botLeftHoldTimer = holdSec;
        timers.botLeftCooldown = cooldownSec;
      }
    }
    if (
      ball.x >= layout.playfieldCenterX - 10 &&
      timers.botRightCooldown <= 0 &&
      timers.botRightHoldTimer <= 0 &&
      timers.botMissSkipRight <= 0
    ) {
      if (isNormal && rng.next() < 0.36) {
        timers.botMissSkipRight = 0.28;
      } else {
        timers.botRightHoldTimer = holdSec;
        timers.botRightCooldown = cooldownSec;
      }
    }
  }

  return {
    leftPressed: timers.botLeftHoldTimer > 0,
    rightPressed: timers.botRightHoldTimer > 0,
    plungerHeld: false,
  };
}
