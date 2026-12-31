import type { TableNumber } from '../data/biomes';
import type { Vec2 } from './vector';

export interface UpperSaucerDef {
  readonly id: string;
  readonly pos: Vec2;
  readonly outerRadius: number;
  readonly scoopRadius: number;
  readonly holdSeconds: number;
  readonly ejectSpeed: number;
  readonly ejectAngles: readonly [number, number];
}

export interface UpperSaucerState {
  capturedBallId: number | null;
  captureStartX: number;
  captureStartY: number;
  holdTimer: number;
  ejectToggle: 0 | 1;
  kickAnim: number;
  lastEjectAngle: number;
  triggerCount: number;
  fastDropMode: boolean;
  holdSecondsOverride: number | null;
  ejectAnglesOverride: readonly [number, number] | null;
}

export const SAUCER_HOLD_SECONDS = 0.4;
export const SAUCER_FAST_DROP_HOLD_SECONDS = 0.16;
export const SAUCER_FAST_DROP_EJECT_ANGLES: readonly [number, number] = [1.26, 1.88];
export const SAUCER_BALL_COOLDOWN_SECONDS = 0.85;
export const SAUCER_CHARGE_BUFF_SECONDS = 3.0;
export const SAUCER_CHARGE_DAMAGE_BONUS = 0.15;
export const SAUCER_ARC_DAMAGE_MULT = 0.55;
export const SAUCER_ARC_COUNT = 2;
export const SAUCER_ENEMY_STAGGER = 0.18;

export function createUpperSaucerState(def: UpperSaucerDef): UpperSaucerState {
  return {
    capturedBallId: null,
    captureStartX: def.pos.x,
    captureStartY: def.pos.y,
    holdTimer: 0,
    ejectToggle: 0,
    kickAnim: 0,
    lastEjectAngle: def.ejectAngles[0],
    triggerCount: 0,
    fastDropMode: false,
    holdSecondsOverride: null,
    ejectAnglesOverride: null,
  };
}

export function resetUpperSaucerState(state: UpperSaucerState): void {
  state.capturedBallId = null;
  state.holdTimer = 0;
  state.ejectToggle = 0;
  state.kickAnim = 0;
  state.fastDropMode = false;
  state.holdSecondsOverride = null;
  state.ejectAnglesOverride = null;
}

/**
 * Builds the upgraded Upper Kickout Saucer mounted on the existing top Capture Ring
 * center (166, 210) across Tables 1-4.
 *
 * Geometry clearances:
 * - Outer visual claw frame r = 22, inner magnetic scoop r = 14.5.
 * - 66u below Wave 3 Boss (166, 144 r=26 -> 18u outer clearance) and 64u below Wave 2 Elite (166, 146 r=22..23).
 * - Eject angle 0 (~0.23..0.27 rad) clears bumper-upper-right cleanly and feeds directly into the right-wall Sweeping Ballista.
 * - Eject angle 1 (~2.88..2.90 rad) clears bumper-upper-left cleanly and feeds the left standup targets / table flank gimmicks.
 * - Neither angle aims toward the upper center drain seam or acute wall pockets.
 */
export function buildUpperSaucer(tableNumber: TableNumber): UpperSaucerDef {
  if (tableNumber === 2) {
    return {
      id: 'upper-saucer',
      pos: { x: 166, y: 210 },
      outerRadius: 22,
      scoopRadius: 14.5,
      holdSeconds: SAUCER_HOLD_SECONDS,
      ejectSpeed: 610,
      ejectAngles: [0.23, 2.89],
    };
  }
  if (tableNumber === 3) {
    return {
      id: 'upper-saucer',
      pos: { x: 166, y: 210 },
      outerRadius: 22,
      scoopRadius: 14.5,
      holdSeconds: SAUCER_HOLD_SECONDS,
      ejectSpeed: 600,
      ejectAngles: [0.27, 2.89],
    };
  }
  if (tableNumber === 4) {
    return {
      id: 'upper-saucer',
      pos: { x: 166, y: 210 },
      outerRadius: 22,
      scoopRadius: 14.5,
      holdSeconds: SAUCER_HOLD_SECONDS,
      ejectSpeed: 620,
      ejectAngles: [0.25, 2.88],
    };
  }
  if (tableNumber === 5) {
    return {
      id: 'upper-saucer',
      pos: { x: 270, y: 790 },
      outerRadius: 20,
      scoopRadius: 14,
      holdSeconds: 0.38,
      ejectSpeed: 615,
      ejectAngles: [2.16, 2.74],
    };
  }
  return {
    id: 'upper-saucer',
    pos: { x: 166, y: 210 },
    outerRadius: 22,
    scoopRadius: 14.5,
    holdSeconds: SAUCER_HOLD_SECONDS,
    ejectSpeed: 590,
    ejectAngles: [0.24, 2.9],
  };
}
