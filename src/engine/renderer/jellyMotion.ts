/**
 * Pure deterministic jelly squash-and-stretch math for M4 visual polish.
 * Preserves perceived volume (sx * sy ≈ 1) and stays free of browser globals.
 */

export interface Scale2D {
  readonly sx: number;
  readonly sy: number;
}

export interface VelocityStretch {
  readonly angle: number;
  readonly sx: number;
  readonly sy: number;
}

/**
 * Computes damped elastic jelly squash-and-stretch on impact (0 <= intensity <= 1)
 * combined with a gentle organic idle breathing wave.
 */
export function computeJellyScale(
  impactIntensity: number,
  elapsedSeconds: number,
  phaseOffset = 0,
  idleAmplitude = 0.032,
  impactStrength = 0.24,
): Scale2D {
  const clampedImpact = Math.max(0, Math.min(1, impactIntensity));
  const idleWave = Math.sin(elapsedSeconds * 3.8 + phaseOffset) * idleAmplitude;
  // Damped elastic oscillation: initial wide squash -> tall spring rebound -> settle
  const elasticWave =
    clampedImpact > 0.001
      ? Math.cos((1 - clampedImpact) * Math.PI * 2.4) * clampedImpact * impactStrength
      : 0;

  const delta = idleWave + elasticWave;
  const sx = Math.max(0.72, Math.min(1.36, 1 + delta));
  const sy = Math.max(0.72, Math.min(1.36, 1 / sx));
  return { sx, sy };
}

/**
 * Computes bouncy jelly scale for bumpers, star wheels, guard posts, and rollovers.
 */
export function computeBumperJellyScale(pulse: number, strength = 0.26): Scale2D {
  const p = Math.max(0, Math.min(1, pulse));
  if (p <= 0.001) return { sx: 1, sy: 1 };
  const rebound = Math.cos((1 - p) * Math.PI * 2.2) * p;
  const sx = 1 + rebound * strength;
  const sy = 1 + p * (strength * 0.45) - rebound * (strength * 0.55);
  return {
    sx: Math.max(0.82, Math.min(1.35, sx)),
    sy: Math.max(0.82, Math.min(1.35, sy)),
  };
}

/**
 * Computes subtle velocity-aligned pinball stretch at high speeds (> 420 u/s).
 */
export function computeBallVelocityStretch(
  vx: number,
  vy: number,
  maxStretch = 0.14,
): VelocityStretch {
  const speed = Math.hypot(vx, vy);
  if (speed <= 420) {
    return { angle: 0, sx: 1, sy: 1 };
  }
  const t = Math.min(1, (speed - 420) / 1100);
  const sx = 1 + t * maxStretch;
  const sy = 1 / Math.sqrt(sx);
  return {
    angle: Math.atan2(vy, vx),
    sx,
    sy,
  };
}
