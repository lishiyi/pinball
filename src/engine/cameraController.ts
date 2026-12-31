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
export const MULTIBALL_SWITCH_COOLDOWN = 0.85;
export const MANUAL_DECK_OVERRIDE_SECONDS = 4.5;
export const UPPER_BALLISTA_POST_FIRE_HOLD = 0.8;
export const EMERGENCY_LOWER_Y = 760;
export const EMERGENCY_UPPER_Y = 480;
export const UPPER_EXIT_MIN_Y = 618; // Past upper flipper tips (~607u) + ball radius (~8.5u): point of no return
export const LOWER_LEAD_TIME = 0.15;
export const FAST_DROP_VY = 400;
export const LAST_BALL_FAST_DROP_VY = 360;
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
  readonly isGhost?: boolean;
  readonly elevatedCrossDeck?: boolean;
}

export interface CameraFocusContext {
  readonly singleScreen?: boolean;
  readonly upperAliveEnemies?: number;
  readonly lowerAliveEnemies?: number;
  readonly upperBallistaCaptured?: boolean;
  readonly upperBallistaPostFireTimer?: number;
  readonly waveTransitionActive?: boolean;
  readonly manualOverrideDeck?: ActiveDeck | null;
  readonly manualOverrideTimer?: number;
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

function isLastBallFastDrop(ball: CameraBallSample): boolean {
  const vy = ball.vy ?? 0;
  if (vy > LAST_BALL_FAST_DROP_VY && ball.y > LOWER_ENTER_Y) return true;
  return ball.y >= UPPER_EXIT_MIN_Y && vy > 0 && ball.y + vy * LOWER_LEAD_TIME > DECK_SPLIT_Y;
}

function canEnterUpperDeck(ball: CameraBallSample): boolean {
  if (ball.y >= UPPER_ENTER_Y || shouldSwitchLower(ball)) return false;
  if (ball.vy === undefined) return true;
  const predictedApexY = ball.vy < 0 ? ball.y - (ball.vy * ball.vy) / (2 * CAMERA_GRAVITY) : ball.y;
  return predictedApexY <= UPPER_APEX_Y;
}

function isBallOnDeck(ball: CameraBallSample, deck: ActiveDeck): boolean {
  return deck === 'upper' ? ball.y < DECK_SPLIT_Y : ball.y >= DECK_SPLIT_Y;
}

/**
 * Picks the vertical focus anchor for continuous / micro-follow modes.
 * Upper-deck focus tracks the highest entity ball on the upper deck;
 * lower-deck focus tracks the deepest entity ball on the lower deck.
 */
function pickFocusY(
  activeDeck: ActiveDeck,
  decisionBalls: readonly CameraBallSample[],
  liveBalls: readonly CameraBallSample[],
): number {
  const deckDecisionBalls = decisionBalls.filter((b) => isBallOnDeck(b, activeDeck));
  const pool =
    deckDecisionBalls.length > 0
      ? deckDecisionBalls
      : liveBalls.filter((b) => isBallOnDeck(b, activeDeck));
  const candidates = pool.length > 0 ? pool : decisionBalls;

  let focusY = candidates[0]!.y;
  if (activeDeck === 'upper') {
    for (let i = 1; i < candidates.length; i += 1) {
      const y = candidates[i]!.y;
      if (y < focusY) focusY = y;
    }
  } else {
    for (let i = 1; i < candidates.length; i += 1) {
      const y = candidates[i]!.y;
      if (y > focusY) focusY = y;
    }
  }
  return focusY;
}

/**
 * Updates the twin-deck camera with 4-tier multiball focus priority, ghost-ball filtering,
 * upper ballista lock, objective-driven deck selection, manual override lock,
 * anti-jitter cooldowns, and speed-capped SmoothDamp.
 */
export function updateCameraState(
  camera: CameraState,
  balls: readonly CameraBallSample[],
  dt: number,
  context?: CameraFocusContext,
): void {
  const safeDt = Math.max(0, dt);
  camera.switchCooldown = Math.max(0, camera.switchCooldown - safeDt);

  const maxCameraY = Math.max(0, camera.worldHeight - camera.viewportHeight);
  if (context?.singleScreen) {
    const lockedY = Math.max(DECK_SPLIT_Y, maxCameraY);
    const clampedY = Math.min(lockedY, maxCameraY);
    camera.cameraY = clampedY;
    camera.targetY = clampedY;
    camera.cameraVy = 0;
    camera.upperDwellTime = 0;
    camera.switchCooldown = 0;
    camera.activeDeck = 'lower';
    return;
  }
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

  // T0: Entity (non-ghost) primary ball filter.
  // Whenever >= 1 real ball is active, ghost balls never steal camera deck priority.
  const realBalls = liveBalls.filter((b) => !b.isGhost);
  const decisionBalls = realBalls.length > 0 ? realBalls : liveBalls;

  const manualDeck = context?.manualOverrideDeck ?? null;
  const manualTimer = context?.manualOverrideTimer ?? 0;
  const manualLockActive =
    manualDeck !== null && manualTimer > 0 && liveBalls.some((b) => isBallOnDeck(b, manualDeck));

  const upperBallistaFocus =
    Boolean(context?.upperBallistaCaptured) || (context?.upperBallistaPostFireTimer ?? 0) > 0;
  const waveTransitionActive = Boolean(context?.waveTransitionActive);

  // If the sole ball is resting on the plunger, stay pinned at bottom (no up-down-up oscillation)
  const singleAtRest = liveBalls.length === 1 && liveBalls[0]!.atPlungerRest;
  if (singleAtRest) {
    camera.activeDeck = 'lower';
    camera.upperDwellTime = 0;
  } else if (manualLockActive && manualDeck !== null) {
    // Priority 0: Explicit player manual deck lock (holds while target deck has at least one live ball)
    camera.activeDeck = manualDeck;
    camera.upperDwellTime = 0;
  } else if (upperBallistaFocus) {
    // T1: Upper Ballista aiming / 0.8s post-fire observation immediately breaks cooldown
    if (camera.activeDeck !== 'upper') {
      camera.activeDeck = 'upper';
      camera.switchCooldown = DECK_SWITCH_COOLDOWN;
    }
    camera.upperDwellTime = 0;
  } else if (waveTransitionActive) {
    // Hold current deck steady during wave transition buffer
    camera.upperDwellTime = 0;
  } else if (decisionBalls.length === 1) {
    // Single entity ball: preserve exact single-ball hysteresis, dwell, and emergency-break semantics
    const ball = decisionBalls[0]!;
    const aboveUpperEnter = ball.y < UPPER_ENTER_Y && !shouldSwitchLower(ball);
    if (camera.activeDeck === 'lower' && aboveUpperEnter) {
      camera.upperDwellTime += safeDt;
    } else {
      camera.upperDwellTime = 0;
    }

    const emergencyLower =
      camera.activeDeck === 'upper' &&
      (ball.y > EMERGENCY_LOWER_Y || isFastDropLower(ball) || isLastBallFastDrop(ball));
    const emergencyUpper =
      camera.activeDeck === 'lower' && ball.y < EMERGENCY_UPPER_Y && !shouldSwitchLower(ball);

    if (emergencyLower) {
      camera.activeDeck = 'lower';
      camera.switchCooldown = DECK_SWITCH_COOLDOWN;
      camera.upperDwellTime = 0;
    } else if (emergencyUpper) {
      camera.activeDeck = 'upper';
      camera.switchCooldown = DECK_SWITCH_COOLDOWN;
      camera.upperDwellTime = 0;
    } else if (camera.switchCooldown <= 0) {
      const canGoUpper =
        canEnterUpperDeck(ball) ||
        (aboveUpperEnter && camera.upperDwellTime >= UPPER_DWELL_SWITCH_SECONDS);

      if (camera.activeDeck === 'lower') {
        if (canGoUpper) {
          camera.activeDeck = 'upper';
          camera.switchCooldown = DECK_SWITCH_COOLDOWN;
          camera.upperDwellTime = 0;
        }
      } else if (shouldSwitchLower(ball)) {
        camera.activeDeck = 'lower';
        camera.switchCooldown = DECK_SWITCH_COOLDOWN;
        camera.upperDwellTime = 0;
      }
    }
  } else {
    // Multi-ball (>= 2 real balls): T2 objective-driven selection + T3 0.85s anti-jitter & last-ball save
    const upperRealBalls = decisionBalls.filter((b) => b.y < DECK_SPLIT_Y && !shouldSwitchLower(b));
    const lowerRealBalls = decisionBalls.filter((b) => b.y >= DECK_SPLIT_Y || shouldSwitchLower(b));

    if (lowerRealBalls.length === 0) {
      // All real balls are on upper deck
      const allAboveUpperEnter = decisionBalls.every(
        (b) => b.y < UPPER_ENTER_Y && !shouldSwitchLower(b),
      );
      if (camera.activeDeck === 'lower' && allAboveUpperEnter) {
        camera.upperDwellTime += safeDt;
      } else {
        camera.upperDwellTime = 0;
      }
      const emergencyUpper =
        camera.activeDeck === 'lower' &&
        decisionBalls.every((b) => b.y < EMERGENCY_UPPER_Y && !shouldSwitchLower(b));

      if (emergencyUpper) {
        camera.activeDeck = 'upper';
        camera.switchCooldown = MULTIBALL_SWITCH_COOLDOWN;
        camera.upperDwellTime = 0;
      } else if (camera.activeDeck === 'lower' && camera.switchCooldown <= 0) {
        const allUpper =
          decisionBalls.every(canEnterUpperDeck) ||
          (allAboveUpperEnter && camera.upperDwellTime >= UPPER_DWELL_SWITCH_SECONDS);
        if (allUpper) {
          camera.activeDeck = 'upper';
          camera.switchCooldown = MULTIBALL_SWITCH_COOLDOWN;
          camera.upperDwellTime = 0;
        }
      }
    } else if (upperRealBalls.length === 0) {
      // Zero real balls remain on upper deck: fast-drop emergency break protects last lower balls
      camera.upperDwellTime = 0;
      const emergencyLower =
        camera.activeDeck === 'upper' &&
        decisionBalls.some(
          (b) => b.y > EMERGENCY_LOWER_Y || isFastDropLower(b) || isLastBallFastDrop(b),
        );
      if (emergencyLower) {
        camera.activeDeck = 'lower';
        camera.switchCooldown = MULTIBALL_SWITCH_COOLDOWN;
      } else if (camera.activeDeck === 'upper' && camera.switchCooldown <= 0) {
        camera.activeDeck = 'lower';
        camera.switchCooldown = MULTIBALL_SWITCH_COOLDOWN;
      }
    } else {
      // Split multiball: real balls occupy both upper and lower decks simultaneously.
      // T2: If all remaining combat objectives are on upper deck, focus upper; otherwise focus lower.
      camera.upperDwellTime = 0;
      const upperAlive = context?.upperAliveEnemies ?? 0;
      const lowerAlive = context?.lowerAliveEnemies ?? 0;
      const desiredDeck: ActiveDeck = upperAlive > 0 && lowerAlive === 0 ? 'upper' : 'lower';

      if (camera.activeDeck !== desiredDeck && camera.switchCooldown <= 0) {
        camera.activeDeck = desiredDeck;
        camera.switchCooldown = MULTIBALL_SWITCH_COOLDOWN;
      }
    }
  }

  const crossDeckBall = decisionBalls.find((b) => b.elevatedCrossDeck);
  if (crossDeckBall) {
    // Smoothly track cross-deck elevated wireform descent across y=640 without abrupt deck snap
    camera.activeDeck = crossDeckBall.y < DECK_SPLIT_Y ? 'upper' : 'lower';
    camera.upperDwellTime = 0;
    const anchorOffset = camera.viewportHeight * 0.48;
    camera.targetY = clamp(crossDeckBall.y - anchorOffset, 0, maxCameraY);
    const damped = smoothDampCamera(
      camera.cameraY,
      camera.targetY,
      camera.cameraVy,
      0.085,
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

  const focusY = pickFocusY(camera.activeDeck, decisionBalls, liveBalls);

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
