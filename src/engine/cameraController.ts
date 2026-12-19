import { clamp } from './vector';

export type CameraMode = 'discrete-640' | 'follow-580' | 'continuous';
export type ActiveDeck = 'upper' | 'lower';

export const DECK_SPLIT_Y = 640;
export const DECK_HYSTERESIS = 24;
export const UPPER_ENTER_Y = DECK_SPLIT_Y - DECK_HYSTERESIS; // 616
export const LOWER_ENTER_Y = DECK_SPLIT_Y + DECK_HYSTERESIS; // 664

export interface CameraBallSample {
  readonly y: number;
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
  activeDeck: ActiveDeck;
}

/**
 * Resolves the logical viewport height for a camera mode & available stage height.
 * - `discrete-640`: always 640 (zero blindspot, zero clipping on iPhone SE)
 * - `follow-580`: 580 zoomed evaluation mode with within-deck micro-follow
 * - `continuous` (Plan B): 580 on short screens (< 560px available height), else 640
 */
export function resolveViewportHeight(
  mode: CameraMode,
  availHeight?: number,
  debugOverrideHeight?: number | null,
): number {
  if (debugOverrideHeight !== undefined && debugOverrideHeight !== null) {
    return debugOverrideHeight;
  }
  if (mode === 'follow-580') return 580;
  if (mode === 'continuous') {
    return availHeight !== undefined && availHeight < 560 ? 580 : 640;
  }
  return 640;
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
    activeDeck: worldHeight > DECK_SPLIT_Y ? 'lower' : 'upper',
  };
}

/**
 * Updates the twin-deck camera with hysteresis, one-way launch climb,
 * multi-ball lower-deck priority, and zero blindspot bounds.
 */
export function updateCameraState(
  camera: CameraState,
  balls: readonly CameraBallSample[],
  dt: number,
): void {
  const maxCameraY = Math.max(0, camera.worldHeight - camera.viewportHeight);
  if (maxCameraY <= 0) {
    camera.cameraY = 0;
    camera.targetY = 0;
    camera.activeDeck = 'upper';
    return;
  }

  const liveBalls = balls.filter((b) => b.respawnTimer <= 0);
  if (liveBalls.length === 0) {
    // During bottom drain respawn, smoothly settle at lower deck ready for launch
    camera.activeDeck = 'lower';
    camera.targetY = maxCameraY;
    const alpha = 1 - Math.exp(-8 * Math.max(0, dt));
    camera.cameraY = clamp(
      camera.cameraY + (camera.targetY - camera.cameraY) * alpha,
      0,
      maxCameraY,
    );
    return;
  }

  // If the sole ball is resting on the plunger, stay pinned at bottom (no up-down-up oscillation)
  const singleAtRest = liveBalls.length === 1 && liveBalls[0]!.atPlungerRest;
  if (singleAtRest) {
    camera.activeDeck = 'lower';
  } else {
    // Multi-ball priority: if ANY ball is on the lower deck, lock/prefer lower deck to prevent drains
    const hasLowerBallStrict = liveBalls.some((b) => b.y > LOWER_ENTER_Y);
    const hasLowerBallSoft = liveBalls.some((b) => b.y >= UPPER_ENTER_Y);
    const allUpper = liveBalls.every((b) => b.y < UPPER_ENTER_Y);

    if (camera.activeDeck === 'lower') {
      if (allUpper) {
        camera.activeDeck = 'upper';
      }
    } else {
      if (hasLowerBallStrict || (liveBalls.length > 1 && hasLowerBallSoft)) {
        camera.activeDeck = 'lower';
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
    // Plan B: smooth continuous follow centered slightly above vertical midpoint
    camera.targetY = clamp(focusY - camera.viewportHeight * 0.48, 0, maxCameraY);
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

  const damping = camera.mode === 'continuous' ? 12.0 : 10.5;
  const alpha = dt <= 0 ? 1 : 1 - Math.exp(-damping * dt);
  camera.cameraY = clamp(camera.cameraY + (camera.targetY - camera.cameraY) * alpha, 0, maxCameraY);
  if (Math.abs(camera.targetY - camera.cameraY) < 0.25) {
    camera.cameraY = camera.targetY;
  }
}
