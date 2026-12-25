export type CameraMode = 'discrete-640' | 'follow-580' | 'continuous';
export type ActiveDeck = 'upper' | 'lower';

export const DECK_SPLIT_Y = 640;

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
