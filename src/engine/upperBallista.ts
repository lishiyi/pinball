import type { TableNumber } from '../data/biomes';
import type { Vec2 } from './vector';

export interface UpperBallistaDef {
  readonly id: string;
  readonly pos: Vec2;
  readonly captureRadius: number;
  readonly sweepMinAngle: number;
  readonly sweepMaxAngle: number;
  readonly sweepSpeed: number;
  readonly launchSpeed: number;
  readonly side: 'left' | 'right';
}

export interface UpperBallistaState {
  angle: number;
  sweepDir: 1 | -1;
  capturedBallId: number | null;
  captureStartX: number;
  captureStartY: number;
  loadTimer: number;
  aimTimer: number;
  inputGraceTimer: number;
  globalCooldown: number;
  sleeping: boolean;
  recoilAnim: number;
  firedCount: number;
}

export const BALLISTA_LOAD_SECONDS = 0.15;
export const BALLISTA_MAX_AIM_SECONDS = 1.8;
export const BALLISTA_INPUT_GRACE_SECONDS = 0.18;
export const BALLISTA_BALL_COOLDOWN_SECONDS = 0.65;
export const BALLISTA_GLOBAL_COOLDOWN_SECONDS = 10.0;
export const BALLISTA_SHOT_BUFF_SECONDS = 2.2;
export const BALLISTA_PIERCE_DAMAGE_BONUS = 0.35;
export const BALLISTA_STAGGER_NORMAL = 0.35;
export const BALLISTA_STAGGER_BOSS = 0.3;
export const BALLISTA_MUZZLE_OFFSET = 12;

export function isUpperBallistaReady(state: Readonly<UpperBallistaState>): boolean {
  return state.capturedBallId === null && state.globalCooldown <= 0 && !state.sleeping;
}

export function createUpperBallistaState(def: UpperBallistaDef): UpperBallistaState {
  return {
    angle: (def.sweepMinAngle + def.sweepMaxAngle) * 0.5,
    sweepDir: 1,
    capturedBallId: null,
    captureStartX: def.pos.x,
    captureStartY: def.pos.y,
    loadTimer: 0,
    aimTimer: 0,
    inputGraceTimer: 0,
    globalCooldown: 0,
    sleeping: false,
    recoilAnim: 0,
    firedCount: 0,
  };
}

export function resetUpperBallistaState(state: UpperBallistaState, def: UpperBallistaDef): void {
  state.angle = (def.sweepMinAngle + def.sweepMaxAngle) * 0.5;
  state.sweepDir = 1;
  state.capturedBallId = null;
  state.captureStartX = def.pos.x;
  state.captureStartY = def.pos.y;
  state.loadTimer = 0;
  state.aimTimer = 0;
  state.inputGraceTimer = 0;
  state.globalCooldown = 0;
  state.sleeping = false;
  state.recoilAnim = 0;
}

/**
 * Builds the verified upper-deck wall-mounted Sweeping Ballista for Tables 1-4.
 *
 * Geometry clearances (all 4 tables, right outer wall x = 318, BALL_RADIUS = 11):
 * - Embedded flush at x = 300 (18u from wall; wall-hugging ball center x = 307 sits 7u inside captureRadius 14.5u).
 * - Table 1 (300, 270): >= 28.5u gap to bumper-upper-right (240, 274 r=17), unobstructed line to Boss (166, 144) & Saucer (166, 210).
 * - Table 2 (300, 262): >= 30.0u center-to-segment clearance above prism-reflector-right (318, 286)-(304, 316) and >= 31.6u below shoulder bevel (318, 236).
 * - Table 3 (300, 274): >= 29.5u gap to bumper-upper-right (240, 274 r=16) and >= 36.7u gap above rune-gate-right (268, 332 r=15).
 * - Table 4 (300, 272): >= 29.5u gap to bumper-upper-right (240, 274 r=16), unobstructed sniper lines to Boss (166, 144) and Forge Anvil (166, 392).
 * - Sweep sectors [2.34..3.94] rad strictly cover the upper-deck combat arena (Boss, Elite, Saucer, opposite standups, table gimmicks)
 *   while staying >= 19.5 deg above the upper center drain gap and clear of acute wall corners.
 */
export function buildUpperBallista(tableNumber: TableNumber): UpperBallistaDef {
  if (tableNumber === 2) {
    return {
      id: 'upper-ballista',
      pos: { x: 300, y: 262 },
      captureRadius: 14.5,
      sweepMinAngle: 2.34,
      sweepMaxAngle: 3.94,
      sweepSpeed: 1.92,
      launchSpeed: 905,
      side: 'right',
    };
  }
  if (tableNumber === 3) {
    return {
      id: 'upper-ballista',
      pos: { x: 300, y: 274 },
      captureRadius: 14.5,
      sweepMinAngle: 2.38,
      sweepMaxAngle: 4.0,
      sweepSpeed: 1.88,
      launchSpeed: 895,
      side: 'right',
    };
  }
  if (tableNumber === 4) {
    return {
      id: 'upper-ballista',
      pos: { x: 300, y: 272 },
      captureRadius: 14.5,
      sweepMinAngle: 2.38,
      sweepMaxAngle: 3.98,
      sweepSpeed: 1.96,
      launchSpeed: 915,
      side: 'right',
    };
  }
  if (tableNumber === 5) {
    return {
      id: 'upper-ballista',
      pos: { x: 294, y: 822 },
      captureRadius: 16.5,
      sweepMinAngle: 2.55,
      sweepMaxAngle: 3.68,
      sweepSpeed: 1.95,
      launchSpeed: 930,
      side: 'right',
    };
  }
  return {
    id: 'upper-ballista',
    pos: { x: 300, y: 270 },
    captureRadius: 14.5,
    sweepMinAngle: 2.38,
    sweepMaxAngle: 3.98,
    sweepSpeed: 1.85,
    launchSpeed: 885,
    side: 'right',
  };
}
