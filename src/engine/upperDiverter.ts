import type { TableNumber } from '../data/biomes';
import type { Vec2 } from './vector';

export type DiverterMode = 'orbit' | 'divert';

export interface DiverterDef {
  readonly id: string;
  readonly pivot: Vec2;
  readonly length: number;
  readonly orbitAngle: number;
  readonly divertAngle: number;
  readonly frontNormalSign: 1 | -1;
  readonly orbitSensor: {
    readonly x: number;
    readonly y: number;
    readonly r: number;
  };
  readonly divertExitDir: Vec2;
}

export interface DiverterState {
  activeState: DiverterMode;
  desiredState: DiverterMode;
  bladeAnim: number;
  flutterTimer: number;
  charge: number;
  activeTimer: number;
  bossTriggerCooldown: number;
  readonly ballCooldowns: Map<number, number>;
  readonly sensorInsideBallIds: Set<number>;
}

export const DIVERTER_SAFE_SWITCH_RADIUS = 34;
export const DIVERTER_BLADE_ANIM_SECONDS = 0.12;
export const DIVERTER_FLUTTER_SECONDS = 0.08;
export const DIVERTER_ACTIVE_DURATION = 14.0;
export const DIVERTER_BOSS_TRIGGER_COOLDOWN = 12.0;
export const DIVERTER_BALL_COOLDOWN = 0.75;
export const DIVERTER_BOSS_CHARGE_THRESHOLD = 0.6;
export const DIVERTER_MIN_EXIT_SPEED = 580;
export const DIVERTER_MAX_EXIT_SPEED = 680;
export const DIVERTER_STRIKE_DURATION = 3.0;
export const DIVERTER_STRIKE_EMPTY_DECK_DURATION = 4.0;
export const DIVERTER_STRIKE_BASE_BOOST = 0.3;
export const DIVERTER_STRIKE_FULL_CHARGE_BOOST = 0.4;
export const DIVERTER_BOSS_EXTRA_STAGGER = 0.22;

export function createDiverterState(): DiverterState {
  return {
    activeState: 'orbit',
    desiredState: 'orbit',
    bladeAnim: 0,
    flutterTimer: 0,
    charge: 0,
    activeTimer: 0,
    bossTriggerCooldown: 0,
    ballCooldowns: new Map<number, number>(),
    sensorInsideBallIds: new Set<number>(),
  };
}

export function resetDiverterState(state: DiverterState): void {
  state.activeState = 'orbit';
  state.desiredState = 'orbit';
  state.bladeAnim = 0;
  state.flutterTimer = 0;
  state.charge = 0;
  state.activeTimer = 0;
  state.bossTriggerCooldown = 0;
  state.ballCooldowns.clear();
  state.sensorInsideBallIds.clear();
}

export function getDiverterBladeTip(def: DiverterDef, angle: number): Vec2 {
  return {
    x: def.pivot.x + Math.cos(angle) * def.length,
    y: def.pivot.y + Math.sin(angle) * def.length,
  };
}

export function getDiverterFrontNormal(def: DiverterDef, angle: number): Vec2 {
  return {
    x: -Math.sin(angle) * def.frontNormalSign,
    y: Math.cos(angle) * def.frontNormalSign,
  };
}

function distPointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-9) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

/**
 * Returns the minimum distance from a point (e.g. a ball center) to the diverter's
 * hinge pivot and swept blade corridor (orbit, mid-sweep, and divert segments).
 */
export function getDiverterMinPointDistance(def: DiverterDef, px: number, py: number): number {
  const orbitTip = getDiverterBladeTip(def, def.orbitAngle);
  const midTip = getDiverterBladeTip(def, (def.orbitAngle + def.divertAngle) * 0.5);
  const divertTip = getDiverterBladeTip(def, def.divertAngle);
  return Math.min(
    Math.hypot(px - def.pivot.x, py - def.pivot.y),
    distPointToSegment(px, py, def.pivot.x, def.pivot.y, orbitTip.x, orbitTip.y),
    distPointToSegment(px, py, def.pivot.x, def.pivot.y, midTip.x, midTip.y),
    distPointToSegment(px, py, def.pivot.x, def.pivot.y, divertTip.x, divertTip.y),
  );
}

/**
 * Safe-Switch Interlock: returns true only when every active playfield ball is
 * strictly beyond DIVERTER_SAFE_SWITCH_RADIUS (> 34u) from the diverter sweep zone.
 */
export function canSafelySwitchDiverter(
  def: DiverterDef,
  balls: readonly {
    readonly x: number;
    readonly y: number;
    readonly respawnTimer: number;
    readonly inLaunchLane: boolean;
    readonly elevation: string;
  }[],
): boolean {
  for (let i = 0; i < balls.length; i += 1) {
    const b = balls[i]!;
    if (b.respawnTimer > 0 || b.inLaunchLane || b.elevation !== 'playfield') continue;
    if (getDiverterMinPointDistance(def, b.x, b.y) <= DIVERTER_SAFE_SWITCH_RADIUS) {
      return false;
    }
  }
  return true;
}

/**
 * Builds the verified upper-left arch mechanical diverter for Tables 1-4.
 *
 * Geometry verification against the shared 360x1280 elliptical upper arch (cx=181, cy=110, rx=167, ry=98):
 * - Pivot (44, 58) seats 2.9u inside arch-5 (43.6, 54.3), zero static wall overlap.
 * - Orbit angle -35 deg (-0.6109 rad): tip (71.9, 38.5) hugs the inner arch rim with 40.0u clearance to top-lane-divider-0 (112, 54..82, r=3).
 * - Divert angle +8 deg (+0.1396 rad): 43 deg smooth deflection off ascending left-rail arch tangent (-35 deg), tip (77.7, 62.7) preserves 31.3u (>= 28u) clearance to top-lane-divider-0 and 94.0u to Boss (166, 144, r=26).
 * - Exit vector (+35 deg, unit (0.8192, 0.5736)) clears divider-0 bottom cap (y=82+3) by >= 10u and dives cleanly into Boss (166, 144) / Capture Ring (166, 210).
 */
export function buildUpperArchDiverter(_tableNumber: TableNumber): DiverterDef {
  return {
    id: 'upper-arch-diverter',
    pivot: { x: 44, y: 58 },
    length: 34,
    orbitAngle: -0.6109,
    divertAngle: 0.1396,
    frontNormalSign: 1,
    orbitSensor: { x: 68, y: 49, r: 14 },
    divertExitDir: { x: 0.8192, y: 0.5736 },
  };
}
