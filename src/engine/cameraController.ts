import {
  type ActiveDeck,
  type CameraMode,
  DECK_SPLIT_Y,
  resolveViewportHeight,
} from './cameraConfig';
import { clamp } from './vector';

export { type ActiveDeck, type CameraMode, DECK_SPLIT_Y, resolveViewportHeight };

export const DECK_HYSTERESIS = 36;
export const UPPER_ENTER_Y = DECK_SPLIT_Y - DECK_HYSTERESIS; // 604
export const LOWER_ENTER_Y = DECK_SPLIT_Y + DECK_HYSTERESIS; // 676
export const MAX_CAMERA_SPEED = 1450;
export const DECK_SWITCH_COOLDOWN = 0.35;
export const EMERGENCY_LOWER_Y = 760;
export const EMERGENCY_UPPER_Y = 480;
export const UPPER_EXIT_MIN_Y = 618; // Past upper flipper tips (~607u) + ball radius (~8.5u): point of no return
export const LOWER_LEAD_TIME = 0.15;
export const FAST_DROP_VY = 400;
export const UPPER_APEX_Y = 560;
export const UPPER_DWELL_SWITCH_SECONDS = 0.28;
export const CAMERA_GRAVITY = 740;
export const CONTINUOUS_DEADZONE = 42;

export interface CameraBallSample {
  readonly y: number;
  readonly vy?: number;
  readonly inLaunchLane: boolean;
  readonly atPlungerRest: boolean;
  readonly respawnTimer: number;
}

export interface CameraState {
  mode: CameraMode;
  worldHeight: number;
  viewportHeight: number;
  cameraY: number;
  targetY: number;
  cameraVy: number;
  switchCooldown: number;
  upperDwellTime: number;
  activeDeck: ActiveDeck;
}

export function createCameraState(
  worldHeight: number,
  viewportHeight = 640,
  mode: CameraMode = 'discrete-640',
): CameraState {
  const maxCameraY = Math.max(0, worldHeight - viewportHeight);
  // Start on lower deck so player immediately sees the resting plunger spring
  const startY = maxCameraY;
  return {
    mode,
    worldHeight,
    viewportHeight,
    cameraY: startY,
    targetY: startY,
    cameraVy: 0,
    switchCooldown: 0,
    upperDwellTime: 0,
    activeDeck: worldHeight > DECK_SPLIT_Y ? 'lower' : 'upper',
  };
}

/**
 * Critically-damped smooth damp with hard peak speed cap (MAX_CAMERA_SPEED).
 * Produces an ease-in -> constant cruise -> ease-out glide without abrupt initial snap.
 */
function smoothDampCamera(
  current: number,
  target: number,
  currentVelocity: number,
  smoothTime: number,
  maxSpeed: number,
  dt: number,
): { value: number; velocity: number } {
  if (dt <= 0) {
    return { value: target, velocity: 0 };
  }
  const st = Math.max(0.0001, smoothTime);
  const omega = 2 / st;
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);

  let change = current - target;
  const maxChange = maxSpeed * st;
  change = clamp(change, -maxChange, maxChange);
  const tempTarget = current - change;

  const temp = (currentVelocity + omega * change) * dt;
  let nextVelocity = (currentVelocity - omega * temp) * exp;
  let nextValue = tempTarget + (change + temp) * exp;

  // Prevent overshoot past target
  if (target - current > 0 === nextValue > target) {
    nextValue = target;
    nextVelocity = 0;
  }

  // Hard cap per-frame speed and displacement to MAX_CAMERA_SPEED
  const maxStep = maxSpeed * dt;
  const delta = nextValue - current;
  if (Math.abs(delta) > maxStep) {
    nextValue = current + Math.sign(delta) * maxStep;
    nextVelocity = Math.sign(delta) * maxSpeed;
  }
  nextVelocity = clamp(nextVelocity, -maxSpeed, maxSpeed);

  return { value: nextValue, velocity: nextVelocity };
}

function shouldSwitchLower(ball: CameraBallSample): boolean {
  if (ball.y > LOWER_ENTER_Y) return true;
  const vy = ball.vy ?? 0;
  // Only apply downward predictive lead once the ball has cleared the upper flipper tips (UPPER_EXIT_MIN_Y),
  // so high-speed downward ricochets/shots inside the upper deck never prematurely yank the camera down.
  return ball.y >= UPPER_EXIT_MIN_Y && vy > 0 && ball.y + vy * LOWER_LEAD_TIME > DECK_SPLIT_Y;
}

function isFastDropLower(ball: CameraBallSample): boolean {
  const vy = ball.vy ?? 0;
  return vy > FAST_DROP_VY && shouldSwitchLower(ball);
}

function canEnterUpperDeck(ball: CameraBallSample): boolean {
  if (ball.y >= UPPER_ENTER_Y || shouldSwitchLower(ball)) return false;
  if (ball.vy === undefined) return true;
  const predictedApexY = ball.vy < 0 ? ball.y - (ball.vy * ball.vy) / (2 * CAMERA_GRAVITY) : ball.y;
  return predictedApexY <= UPPER_APEX_Y;
}

/**
 * Updates the twin-deck camera with gated predictive lower-deck lead, fast-drop & deep-upper
 * cooldown overrides, upward apex anti-jitter guard, continuous vertical deadzone, and speed-capped SmoothDamp.
 */
export function updateCameraState(
  camera: CameraState,
  balls: readonly CameraBallSample[],
  dt: number,
): void {
  const safeDt = Math.max(0, dt);
  camera.switchCooldown = Math.max(0, camera.switchCooldown - safeDt);

  const maxCameraY = Math.max(0, camera.worldHeight - camera.viewportHeight);
  if (maxCameraY <= 0) {
    camera.cameraY = 0;
    camera.targetY = 0;
    camera.cameraVy = 0;
    camera.upperDwellTime = 0;
    camera.activeDeck = 'upper';
    return;
  }

  const liveBalls = balls.filter((b) => b.respawnTimer <= 0);
  if (liveBalls.length === 0) {
    // During bottom drain respawn, smoothly settle at lower deck ready for launch
    camera.upperDwellTime = 0;
    if (camera.activeDeck !== 'lower') {
      camera.activeDeck = 'lower';
      camera.switchCooldown = DECK_SWITCH_COOLDOWN;
    }
    camera.targetY = maxCameraY;
    const damped = smoothDampCamera(
      camera.cameraY,
      camera.targetY,
      camera.cameraVy,
      0.08,
      MAX_CAMERA_SPEED,
      safeDt,
    );
    camera.cameraY = clamp(damped.value, 0, maxCameraY);
    camera.cameraVy = damped.velocity;
    if (Math.abs(camera.targetY - camera.cameraY) < 0.25 && Math.abs(camera.cameraVy) < 1) {
      camera.cameraY = camera.targetY;
      camera.cameraVy = 0;
    }
    return;
  }

  // If the sole ball is resting on the plunger, stay pinned at bottom (no up-down-up oscillation)
  const singleAtRest = liveBalls.length === 1 && liveBalls[0]!.atPlungerRest;
  if (singleAtRest) {
    camera.activeDeck = 'lower';
    camera.upperDwellTime = 0;
  } else {
    const allAboveUpperEnter = liveBalls.every((b) => b.y < UPPER_ENTER_Y && !shouldSwitchLower(b));
    if (camera.activeDeck === 'lower' && allAboveUpperEnter) {
      camera.upperDwellTime += safeDt;
    } else {
      camera.upperDwellTime = 0;
    }

    // Emergency lower break: if viewing upper deck and any ball is diving fast past upper flippers
    // or already deep below EMERGENCY_LOWER_Y, immediately override cooldown.
    const emergencyLower =
      camera.activeDeck === 'upper' &&
      liveBalls.some((b) => b.y > EMERGENCY_LOWER_Y || isFastDropLower(b));

    // Emergency upper break: if viewing lower deck and all live balls are deep inside the upper deck
    // (e.g. Starlight Warp Vortex teleport or remaining upper ball after lower multiball drains),
    // immediately override cooldown so the player never stares at an empty lower deck.
    const emergencyUpper =
      camera.activeDeck === 'lower' &&
      liveBalls.every((b) => b.y < EMERGENCY_UPPER_Y && !shouldSwitchLower(b));

    if (emergencyLower) {
      camera.activeDeck = 'lower';
      camera.switchCooldown = DECK_SWITCH_COOLDOWN;
      camera.upperDwellTime = 0;
    } else if (emergencyUpper) {
      camera.activeDeck = 'upper';
      camera.switchCooldown = DECK_SWITCH_COOLDOWN;
      camera.upperDwellTime = 0;
    } else if (camera.switchCooldown <= 0) {
      // Multi-ball priority: if ANY ball is on/entering the lower deck, lock lower deck to prevent drains
      const hasLowerBallStrict = liveBalls.some(shouldSwitchLower);
      const hasLowerBallSoft = liveBalls.some((b) => b.y >= DECK_SPLIT_Y || shouldSwitchLower(b));
      const allUpper =
        liveBalls.every(canEnterUpperDeck) ||
        (allAboveUpperEnter && camera.upperDwellTime >= UPPER_DWELL_SWITCH_SECONDS);

      if (camera.activeDeck === 'lower') {
        if (allUpper) {
          camera.activeDeck = 'upper';
          camera.switchCooldown = DECK_SWITCH_COOLDOWN;
          camera.upperDwellTime = 0;
        }
      } else if (hasLowerBallStrict || (liveBalls.length > 1 && hasLowerBallSoft)) {
        camera.activeDeck = 'lower';
        camera.switchCooldown = DECK_SWITCH_COOLDOWN;
        camera.upperDwellTime = 0;
      }
    }
  }

  // Pick focus ball Y (deepest lower ball when multi-ball or lower deck active, else primary ball)
  let focusY = liveBalls[0]!.y;
  for (let i = 1; i < liveBalls.length; i += 1) {
    const b = liveBalls[i]!;
    if (b.y > focusY) focusY = b.y;
  }

  if (camera.mode === 'continuous') {
    // Plan B: smooth continuous follow with ±42u vertical deadzone around viewport center
    const anchorOffset = camera.viewportHeight * 0.48;
    const viewCenterY = camera.targetY + anchorOffset;
    const offsetFromCenter = focusY - viewCenterY;
    if (Math.abs(offsetFromCenter) > CONTINUOUS_DEADZONE) {
      const shiftedCenter = focusY - Math.sign(offsetFromCenter) * CONTINUOUS_DEADZONE;
      camera.targetY = clamp(shiftedCenter - anchorOffset, 0, maxCameraY);
    }
  } else if (camera.mode === 'follow-580' && camera.viewportHeight < DECK_SPLIT_Y) {
    // Short-screen zoom evaluation: within-deck micro-follow eliminates y=580..700 blindspot
    const extraSpan = DECK_SPLIT_Y - camera.viewportHeight; // 60u for viewportH=580
    if (camera.activeDeck === 'upper') {
      // Upper deck covers [0, 640]: map ball y in [180, 560] -> cameraY in [0, extraSpan]
      const t = clamp((focusY - 180) / 380, 0, 1);
      camera.targetY = clamp(t * extraSpan, 0, extraSpan);
    } else {
      // Lower deck covers [640, 1280]: map ball y in [700, 1140] -> cameraY in [640, 640 + extraSpan]
      const t = clamp((focusY - 700) / 440, 0, 1);
      camera.targetY = clamp(DECK_SPLIT_Y + t * extraSpan, DECK_SPLIT_Y, maxCameraY);
    }
  } else {
    // Default discrete twin-deck (640): upper=0, lower=maxCameraY (640)
    camera.targetY = camera.activeDeck === 'upper' ? 0 : maxCameraY;
  }

  const smoothTime = camera.mode === 'continuous' ? 0.075 : 0.06;
  const damped = smoothDampCamera(
    camera.cameraY,
    camera.targetY,
    camera.cameraVy,
    smoothTime,
    MAX_CAMERA_SPEED,
    safeDt,
  );
  camera.cameraY = clamp(damped.value, 0, maxCameraY);
  camera.cameraVy = damped.velocity;
  if (Math.abs(camera.targetY - camera.cameraY) < 0.25 && Math.abs(camera.cameraVy) < 1) {
    camera.cameraY = camera.targetY;
    camera.cameraVy = 0;
  }
}
