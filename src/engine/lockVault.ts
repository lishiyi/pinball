import type { TableNumber } from '../data/biomes';
import type { SegmentCollider } from './mechanics/types';
import type { Vec2 } from './vector';

export const VAULT_TARGET_WIDTH = 21;
export const VAULT_TARGET_GAP = 3;
export const VAULT_GATE_OFFSET = 4.5;
export const VAULT_SCOOP_RADIUS = 19;
export const VAULT_LOCK1_HOLD_SECONDS = 0.45;
export const VAULT_MULTIBALL_HOLD_SECONDS = 0.65;
export const VAULT_JACKPOT_HOLD_SECONDS = 0.25;
export const VAULT_EJECT_STAGGER_SECONDS = 0.35;
export const VAULT_BALL_SAVER_SECONDS = 5.0;
export const VAULT_EXIT_COOLDOWN_MULTIBALL = 0.55;
export const VAULT_EXIT_COOLDOWN_JACKPOT = 0.6;
export const VAULT_RESET_SAFE_CLEARANCE = 28;
export const VAULT_MAX_ACTIVE_BALLS = 3;

export interface LockVaultTargetDef {
  readonly id: string;
  readonly index: 0 | 1 | 2;
  readonly ax: number;
  readonly ay: number;
  readonly bx: number;
  readonly by: number;
  readonly cx: number;
  readonly cy: number;
  readonly length: number;
  readonly kickSpeed: number;
  readonly collider: SegmentCollider;
}

export interface LockVaultDef {
  readonly id: string;
  readonly deck: 'lower';
  readonly center: Vec2;
  readonly bankLeft: Vec2;
  readonly bankRight: Vec2;
  readonly tangent: Vec2;
  readonly outNormal: Vec2;
  readonly inNormal: Vec2;
  readonly tiltRad: number;
  readonly dropTargets: readonly [LockVaultTargetDef, LockVaultTargetDef, LockVaultTargetDef];
  readonly gateSegment: SegmentCollider;
  readonly housingWalls: readonly SegmentCollider[];
  readonly scoopPos: Vec2;
  readonly scoopRadius: number;
  readonly storageSlots: readonly [Vec2, Vec2];
  readonly ejectDir: Vec2;
  readonly ejectSpeed: number;
  readonly guideLights: readonly [Vec2, Vec2, Vec2];
  readonly lockChevrons: readonly [Vec2, Vec2, Vec2];
  readonly cavityPolygon: readonly Vec2[];
}

export type VaultCaptureMode = 'lock1' | 'multiball_start' | 'jackpot';

export interface VaultCapturingBall {
  ballId: number;
  timer: number;
  duration: number;
  startX: number;
  startY: number;
  mode: VaultCaptureMode;
}

export interface VaultState {
  targetsUp: [boolean, boolean, boolean];
  targetDropAnim: [number, number, number];
  targetHitFlash: [number, number, number];
  gateOpen: boolean;
  gateOpenAnim: number;
  gateHitFlash: number;
  lockedCount: 0 | 1 | 2;
  capturingBall: VaultCapturingBall | null;
  pendingEjectCount: number;
  ejectDelayTimer: number;
  multiballActive: boolean;
  ballSaverTimer: number;
  pendingReset: boolean;
  gateClearsCount: number;
  multiballTriggersCount: number;
  jackpotCount: number;
}

export function createVaultState(): VaultState {
  return {
    targetsUp: [true, true, true],
    targetDropAnim: [1, 1, 1],
    targetHitFlash: [0, 0, 0],
    gateOpen: false,
    gateOpenAnim: 0,
    gateHitFlash: 0,
    lockedCount: 0,
    capturingBall: null,
    pendingEjectCount: 0,
    ejectDelayTimer: 0,
    multiballActive: false,
    ballSaverTimer: 0,
    pendingReset: false,
    gateClearsCount: 0,
    multiballTriggersCount: 0,
    jackpotCount: 0,
  };
}

export function resetVaultState(state: VaultState): void {
  state.targetsUp[0] = true;
  state.targetsUp[1] = true;
  state.targetsUp[2] = true;
  state.targetDropAnim[0] = 1;
  state.targetDropAnim[1] = 1;
  state.targetDropAnim[2] = 1;
  state.targetHitFlash[0] = 0;
  state.targetHitFlash[1] = 0;
  state.targetHitFlash[2] = 0;
  state.gateOpen = false;
  state.gateOpenAnim = 0;
  state.gateHitFlash = 0;
  state.lockedCount = 0;
  state.capturingBall = null;
  state.pendingEjectCount = 0;
  state.ejectDelayTimer = 0;
  state.multiballActive = false;
  state.ballSaverTimer = 0;
  state.pendingReset = false;
}

/**
 * Computes shortest distance from point (px, py) to segment (ax, ay)-(bx, by).
 */
export function pointToVaultSegmentDist(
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
  const t = lenSq > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Checks if a ball center lies strictly inside the open vault cavity behind the gate plane.
 */
export function isPointInsideVaultCavity(vault: LockVaultDef, px: number, py: number): boolean {
  const relX = px - vault.center.x;
  const relY = py - vault.center.y;
  const depth = relX * vault.inNormal.x + relY * vault.inNormal.y;
  const lateral = relX * vault.tangent.x + relY * vault.tangent.y;
  return depth > VAULT_GATE_OFFSET - 1 && depth < 68 && Math.abs(lateral) < 38 && px < 287;
}

/**
 * Builds the 4-table symmetrical lower-deck Drop-Target Gate & Ball Lock Vault.
 *
 * Placement & clearances (right-center golden zone, mirroring the left elevated wireform ramp):
 * - 3 side-by-side 21u drop targets with 3u gaps (total bank width 69u) angled 22 deg toward
 *   the lower-left flipper sweet spot (127.7, 1208.7).
 * - Inner steel gate segment sits 4.5u behind the target bank so partial target clears can never
 *   wedge a ball or grant early scoop entry.
 * - Right housing connects flush into wall-right-return-inner (x = 287) above y = 810, leaving
 *   the right upward return rail (x = 287..318, mouth at y = 836) 100% unobstructed (>= 29u) and
 *   maintaining >= 145u clearance from campHole (268, 956, r = 16).
 * - Steep ~34 deg sloped roof deflects upper-deck drops smoothly into the lower playfield with
 *   zero flat shelves.
 */
export function buildLowerDeckLockVault(tableNumber: TableNumber): LockVaultDef {
  const centerX = tableNumber === 2 || tableNumber === 4 ? 241 : 240;
  const centerY = tableNumber === 2 ? 790 : tableNumber === 3 ? 794 : 792;
  const targetKickSpeed =
    tableNumber === 4 ? 455 : tableNumber === 2 ? 450 : tableNumber === 3 ? 440 : 435;
  const ejectSpeed =
    tableNumber === 4 ? 575 : tableNumber === 2 ? 570 : tableNumber === 3 ? 560 : 555;

  const tiltRad = (22 * Math.PI) / 180;
  const tx = Math.cos(tiltRad); // ~0.9272
  const ty = Math.sin(tiltRad); // ~0.3746
  const outNx = -ty; // ~-0.3746 (down-left toward left flipper)
  const outNy = tx; // ~+0.9272
  const inNx = ty; // ~+0.3746 (up-right into vault cavity)
  const inNy = -tx; // ~-0.9272

  const totalWidth = VAULT_TARGET_WIDTH * 3 + VAULT_TARGET_GAP * 2; // 69u
  const halfW = totalWidth * 0.5; // 34.5u
  const bankLeft: Vec2 = { x: centerX - halfW * tx, y: centerY - halfW * ty };
  const bankRight: Vec2 = { x: centerX + halfW * tx, y: centerY + halfW * ty };

  const makeTarget = (index: 0 | 1 | 2): LockVaultTargetDef => {
    const sStart = -halfW + index * (VAULT_TARGET_WIDTH + VAULT_TARGET_GAP);
    const sEnd = sStart + VAULT_TARGET_WIDTH;
    const sMid = (sStart + sEnd) * 0.5;
    const ax = centerX + sStart * tx;
    const ay = centerY + sStart * ty;
    const bx = centerX + sEnd * tx;
    const by = centerY + sEnd * ty;
    const id = `vault-target-${index}`;
    const collider: SegmentCollider = {
      kind: 'segment',
      id,
      tag: 'target',
      ax,
      ay,
      bx,
      by,
      restitution: 0.72,
      kickSpeed: targetKickSpeed,
      active: true,
    };
    return {
      id,
      index,
      ax,
      ay,
      bx,
      by,
      cx: centerX + sMid * tx,
      cy: centerY + sMid * ty,
      length: VAULT_TARGET_WIDTH,
      kickSpeed: targetKickSpeed,
      collider,
    };
  };

  const dropTargets: readonly [LockVaultTargetDef, LockVaultTargetDef, LockVaultTargetDef] = [
    makeTarget(0),
    makeTarget(1),
    makeTarget(2),
  ];

  // Smooth inner iron gate 4.5u behind drop targets, spanning flush across the mouth corners
  const gateExtend = 2.5;
  const gateSegment: SegmentCollider = {
    kind: 'segment',
    id: 'vault-inner-gate',
    tag: 'wall',
    ax: centerX - (halfW + gateExtend) * tx + VAULT_GATE_OFFSET * inNx,
    ay: centerY - (halfW + gateExtend) * ty + VAULT_GATE_OFFSET * inNy,
    bx: centerX + (halfW + gateExtend) * tx + VAULT_GATE_OFFSET * inNx,
    by: centerY + (halfW + gateExtend) * ty + VAULT_GATE_OFFSET * inNy,
    restitution: 0.64,
    kickSpeed: 245,
    active: true,
  };

  // Vault housing polygon flush against wall-right-return-inner (x = 287) with steep anti-jam roof
  const railInnerX = 287;
  const cheekTop: Vec2 = { x: bankLeft.x + 12, y: bankLeft.y - 33 };
  const roofRight: Vec2 = { x: railInnerX, y: cheekTop.y - 44 };
  const rightFlush: Vec2 = { x: railInnerX, y: bankRight.y + 5 };

  const housingWalls: readonly SegmentCollider[] = [
    {
      kind: 'segment',
      id: 'wall-vault-left-cheek',
      tag: 'wall',
      ax: bankLeft.x,
      ay: bankLeft.y,
      bx: cheekTop.x,
      by: cheekTop.y,
      restitution: 0.58,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-vault-roof',
      tag: 'wall',
      ax: cheekTop.x,
      ay: cheekTop.y,
      bx: roofRight.x,
      by: roofRight.y,
      restitution: 0.55,
      active: true,
    },
    {
      kind: 'segment',
      id: 'wall-vault-right-bevel',
      tag: 'wall',
      ax: bankRight.x,
      ay: bankRight.y,
      bx: rightFlush.x,
      by: rightFlush.y,
      restitution: 0.55,
      active: true,
    },
  ];

  // Spacious scoop center inside the vault cavity (24u behind target bank center)
  const scoopPos: Vec2 = {
    x: centerX + 24 * inNx,
    y: centerY + 24 * inNy,
  };

  // Two physical ball storage slots mounted along the right interior flank (x = 277 <= 287)
  const storageSlots: readonly [Vec2, Vec2] = [
    { x: 277, y: centerY - 54 },
    { x: 277, y: centerY - 30 },
  ];

  // Safe eject vector aiming down-left toward mid-playfield / left flipper (avoids center drain)
  const rawEjectX = -0.44;
  const rawEjectY = 0.898;
  const ejectLen = Math.hypot(rawEjectX, rawEjectY);
  const ejectDir: Vec2 = { x: rawEjectX / ejectLen, y: rawEjectY / ejectLen };

  // 3 embedded LEDs 10.5u in front of each drop target
  const guideLights: readonly [Vec2, Vec2, Vec2] = [
    { x: dropTargets[0].cx + outNx * 10.5, y: dropTargets[0].cy + outNy * 10.5 },
    { x: dropTargets[1].cx + outNx * 10.5, y: dropTargets[1].cy + outNy * 10.5 },
    { x: dropTargets[2].cx + outNx * 10.5, y: dropTargets[2].cy + outNy * 10.5 },
  ];

  // 3 chasing LOCK chevron inserts leading into the vault mouth along the left-flipper line
  const lockChevrons: readonly [Vec2, Vec2, Vec2] = [
    { x: centerX + outNx * 44, y: centerY + outNy * 44 },
    { x: centerX + outNx * 30, y: centerY + outNy * 30 },
    { x: centerX + outNx * 17, y: centerY + outNy * 17 },
  ];

  const cavityPolygon: readonly Vec2[] = [bankLeft, cheekTop, roofRight, rightFlush, bankRight];

  return {
    id: 'lower-lock-vault',
    deck: 'lower',
    center: { x: centerX, y: centerY },
    bankLeft,
    bankRight,
    tangent: { x: tx, y: ty },
    outNormal: { x: outNx, y: outNy },
    inNormal: { x: inNx, y: inNy },
    tiltRad,
    dropTargets,
    gateSegment,
    housingWalls,
    scoopPos,
    scoopRadius: VAULT_SCOOP_RADIUS,
    storageSlots,
    ejectDir,
    ejectSpeed,
    guideLights,
    lockChevrons,
    cavityPolygon,
  };
}
