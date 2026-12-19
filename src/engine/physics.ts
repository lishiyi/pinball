import { createSeededRng, type SeededRng } from '../game/prng';
import type { CombatEventBus } from './combatEvents';
import type { CircleCollider, PhysicsCollider, SegmentCollider } from './mechanics/types';
import type { FlipperGeometryConfig, TableLayout } from './tableBuilder';
import { clamp, closestPointOnSegment } from './vector';

export const SUB_DT = 1 / 480;
export const EPSILON = 1e-9;
export const MAX_FRAME_DT = 1 / 20;
export const MAX_SUBSTEPS = 24;
export const MAX_BALL_SPEED = 1650;
export const BALL_RADIUS = 11;
export const GRAVITY = 900;
export const AIR_DRAG_PER_SEC = 0.08;
export const BREEZE_STUCK_SECONDS = 2.5;
export const BUBBLE_SHIELD_DURATION = 1.5;
export const RESPAWN_DELAY_SECONDS = 0.6;

export type ShotZone = 'root' | 'mid' | 'tip' | null;

export interface FlipperInput {
  leftPressed: boolean;
  rightPressed: boolean;
  plungerHeld: boolean;
  plungerQuickLaunch?: boolean;
}

export type FlipperInputProvider = FlipperInput | ((tickIndex: number) => FlipperInput);

export interface BallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  inLaunchLane: boolean;
  respawnTimer: number;
  bubbleShieldTimer: number;
}

export interface FlipperState extends FlipperGeometryConfig {
  angle: number;
  angularVelocity: number;
  pressed: boolean;
  struckThisSweep: boolean;
}

export interface PlungerState {
  charge: number;
  wasHeld: boolean;
  lastLaunchSpeed: number;
}

export interface PhysicsContactCallback {
  onColliderHit?: (collider: PhysicsCollider, impactSpeed: number, nx: number, ny: number) => void;
  onFlipperHit?: (side: 'left' | 'right', shotZone: ShotZone, exitSpeed: number) => void;
}

export interface PhysicsWorld {
  readonly layout: TableLayout;
  readonly seed: number;
  readonly rng: SeededRng;
  ball: BallState;
  flippers: {
    left: FlipperState;
    right: FlipperState;
  };
  plunger: PlungerState;
  dynamicColliders: PhysicsCollider[];
  accumulator: number;
  tickIndex: number;
  elapsedTime: number;
  stuckTimer: number;
  breezeCount: number;
  drainCount: number;
  lastShotSpeed: number;
  lastShotZone: ShotZone;
  maxObservedSpeed: number;
  lastSubsteps: number;
}

export function createPhysicsWorld(
  layout: TableLayout,
  seed = 1337,
  dynamicColliders: readonly PhysicsCollider[] = [],
): PhysicsWorld {
  const world: PhysicsWorld = {
    layout,
    seed,
    rng: createSeededRng(seed),
    ball: {
      x: layout.launchLane.centerX,
      y: layout.launchLane.restY,
      vx: 0,
      vy: 0,
      radius: BALL_RADIUS,
      inLaunchLane: true,
      respawnTimer: 0,
      bubbleShieldTimer: 0,
    },
    flippers: {
      left: {
        ...layout.flippers.left,
        angle: layout.flippers.left.restAngle,
        angularVelocity: 0,
        pressed: false,
        struckThisSweep: false,
      },
      right: {
        ...layout.flippers.right,
        angle: layout.flippers.right.restAngle,
        angularVelocity: 0,
        pressed: false,
        struckThisSweep: false,
      },
    },
    plunger: {
      charge: 0,
      wasHeld: false,
      lastLaunchSpeed: 0,
    },
    dynamicColliders: [...dynamicColliders],
    accumulator: 0,
    tickIndex: 0,
    elapsedTime: 0,
    stuckTimer: 0,
    breezeCount: 0,
    drainCount: 0,
    lastShotSpeed: 0,
    lastShotZone: null,
    maxObservedSpeed: 0,
    lastSubsteps: 0,
  };

  return world;
}

export function resetBallToLaunchLane(world: PhysicsWorld): void {
  const { launchLane } = world.layout;
  world.ball.x = launchLane.centerX;
  world.ball.y = launchLane.restY;
  world.ball.vx = 0;
  world.ball.vy = 0;
  world.ball.inLaunchLane = true;
  world.ball.respawnTimer = 0;
  world.plunger.charge = 0;
  world.plunger.wasHeld = false;
  world.stuckTimer = 0;
}

function clampBallSpeed(ball: BallState): number {
  const speedSq = ball.vx * ball.vx + ball.vy * ball.vy;
  if (speedSq > MAX_BALL_SPEED * MAX_BALL_SPEED) {
    const speed = Math.sqrt(speedSq);
    const ratio = MAX_BALL_SPEED / speed;
    ball.vx *= ratio;
    ball.vy *= ratio;
    return MAX_BALL_SPEED;
  }
  return Math.sqrt(speedSq);
}

function resolveSegmentCollision(
  ball: BallState,
  seg: SegmentCollider,
  callback?: PhysicsContactCallback,
): boolean {
  if (seg.active === false) return false;

  const closest = closestPointOnSegment(ball.x, ball.y, seg.ax, seg.ay, seg.bx, seg.by);
  if (closest.distSq >= ball.radius * ball.radius) return false;

  const dist = Math.sqrt(closest.distSq);
  let nx: number;
  let ny: number;

  if (dist > 1e-7) {
    nx = (ball.x - closest.x) / dist;
    ny = (ball.y - closest.y) / dist;
  } else {
    const segDx = seg.bx - seg.ax;
    const segDy = seg.by - seg.ay;
    const segLen = Math.hypot(segDx, segDy) || 1;
    nx = -segDy / segLen;
    ny = segDx / segLen;
  }

  // One-way gate check: only collide when ball is approaching against the blocking normal
  if (seg.oneWayNormalX !== undefined && seg.oneWayNormalY !== undefined) {
    const align = nx * seg.oneWayNormalX + ny * seg.oneWayNormalY;
    const vnGate = ball.vx * seg.oneWayNormalX + ball.vy * seg.oneWayNormalY;
    if (align < 0 || vnGate >= 0) {
      return false;
    }
    nx = seg.oneWayNormalX;
    ny = seg.oneWayNormalY;
  }

  if (seg.isSensor) {
    callback?.onColliderHit?.(seg, Math.hypot(ball.vx, ball.vy), nx, ny);
    return true;
  }

  // Push ball out of penetration
  const overlap = ball.radius - dist;
  ball.x += nx * overlap;
  ball.y += ny * overlap;

  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    const impactSpeed = -vn;
    const tx = -ny;
    const ty = nx;
    const vt = ball.vx * tx + ball.vy * ty;

    let outVn = -vn * seg.restitution;
    if (seg.kickSpeed !== undefined && outVn < seg.kickSpeed) {
      outVn = seg.kickSpeed;
    }

    // Light tangential wall friction for natural rolling down inlanes
    const dampedVt = vt * 0.985;
    ball.vx = nx * outVn + tx * dampedVt;
    ball.vy = ny * outVn + ty * dampedVt;

    callback?.onColliderHit?.(seg, impactSpeed, nx, ny);
    return true;
  }

  return false;
}

function resolveCircleCollision(
  ball: BallState,
  circle: CircleCollider,
  callback?: PhysicsContactCallback,
): boolean {
  if (circle.active === false) return false;

  const dx = ball.x - circle.x;
  const dy = ball.y - circle.y;
  const minDist = ball.radius + circle.radius;
  const distSq = dx * dx + dy * dy;
  if (distSq >= minDist * minDist) return false;

  const dist = Math.sqrt(distSq);
  const nx = dist > 1e-7 ? dx / dist : 0;
  const ny = dist > 1e-7 ? dy / dist : -1;

  if (circle.isSensor) {
    callback?.onColliderHit?.(circle, Math.hypot(ball.vx, ball.vy), nx, ny);
    return true;
  }

  const overlap = minDist - dist;
  ball.x += nx * overlap;
  ball.y += ny * overlap;

  const vn = ball.vx * nx + ball.vy * ny;
  const impactSpeed = Math.max(Math.hypot(ball.vx, ball.vy), -vn);
  if (vn < 0) {
    const tx = -ny;
    const ty = nx;
    const vt = ball.vx * tx + ball.vy * ty;

    let outVn = -vn * circle.restitution;
    if (circle.kickSpeed !== undefined && outVn < circle.kickSpeed) {
      outVn = circle.kickSpeed;
    }

    ball.vx = nx * outVn + tx * vt;
    ball.vy = ny * outVn + ty * vt;
    callback?.onColliderHit?.(circle, impactSpeed, nx, ny);
    return true;
  }

  return false;
}

function getFlipperTip(flipper: FlipperState): { x: number; y: number } {
  return {
    x: flipper.pivot.x + Math.cos(flipper.angle) * flipper.length,
    y: flipper.pivot.y + Math.sin(flipper.angle) * flipper.length,
  };
}

/**
 * Computes signed height of point (px, py) above the flipper line (positive = above / playfield side).
 */
function signedAboveFlipper(flipper: FlipperState, angle: number, px: number, py: number): number {
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  // Upward-facing unit normal for both left (dirX > 0) and right (dirX < 0) flippers
  const upNx = flipper.side === 'left' ? dirY : -dirY;
  const upNy = flipper.side === 'left' ? -dirX : dirX;
  return (px - flipper.pivot.x) * upNx + (py - flipper.pivot.y) * upNy;
}

function updateAndCollideFlipper(
  world: PhysicsWorld,
  flipper: FlipperState,
  pressed: boolean,
  dt: number,
  eventBus?: CombatEventBus,
  callback?: PhysicsContactCallback,
): void {
  const wasPressed = flipper.pressed;
  flipper.pressed = pressed;
  if (!pressed) {
    flipper.struckThisSweep = false;
  }
  if (pressed && !wasPressed) {
    flipper.struckThisSweep = false;
    eventBus?.push(
      'flipper-press',
      flipper.pivot.x,
      flipper.pivot.y,
      flipper.side === 'left' ? 0 : 1,
    );
  }

  const prevAngle = flipper.angle;
  const targetAngle = pressed ? flipper.activeAngle : flipper.restAngle;
  const diff = targetAngle - prevAngle;
  const maxRate = pressed ? flipper.upAngularSpeed : flipper.downAngularSpeed;
  const maxStep = maxRate * dt;

  let nextAngle: number;
  if (Math.abs(diff) <= maxStep) {
    nextAngle = targetAngle;
  } else {
    nextAngle = prevAngle + Math.sign(diff) * maxStep;
  }

  const omega = (nextAngle - prevAngle) / dt;
  const prevSigned = signedAboveFlipper(flipper, prevAngle, world.ball.x, world.ball.y);
  flipper.angle = nextAngle;
  flipper.angularVelocity = omega;

  const ball = world.ball;
  const tip = getFlipperTip(flipper);
  const closest = closestPointOnSegment(
    ball.x,
    ball.y,
    flipper.pivot.x,
    flipper.pivot.y,
    tip.x,
    tip.y,
  );

  const combinedRadius = ball.radius + flipper.radius;
  const nextSigned = signedAboveFlipper(flipper, nextAngle, ball.x, ball.y);

  // Swept anti-tunneling check: catch balls that crossed through an upward-sweeping flipper in this substep
  const sweepingUp =
    (flipper.side === 'left' && omega < -0.5) || (flipper.side === 'right' && omega > 0.5);
  const radialProj =
    (ball.x - flipper.pivot.x) * Math.cos(nextAngle) +
    (ball.y - flipper.pivot.y) * Math.sin(nextAngle);
  const sweptCrossed =
    sweepingUp &&
    prevSigned >= -combinedRadius * 0.25 &&
    nextSigned < combinedRadius &&
    radialProj >= -flipper.radius &&
    radialProj <= flipper.length + ball.radius * 0.6;

  if (closest.distSq >= combinedRadius * combinedRadius && !sweptCrossed) {
    return;
  }

  const dirX = Math.cos(nextAngle);
  const dirY = Math.sin(nextAngle);
  const upNx = flipper.side === 'left' ? dirY : -dirY;
  const upNy = flipper.side === 'left' ? -dirX : dirX;

  let nx: number;
  let ny: number;

  if (sweptCrossed) {
    nx = upNx;
    ny = upNy;
    const clampedProj = clamp(radialProj, 0, flipper.length);
    const contactX = flipper.pivot.x + dirX * clampedProj;
    const contactY = flipper.pivot.y + dirY * clampedProj;
    ball.x = contactX + nx * (combinedRadius + 0.5);
    ball.y = contactY + ny * (combinedRadius + 0.5);
  } else {
    const dist = Math.sqrt(closest.distSq);
    if (dist > 1e-7) {
      nx = (ball.x - closest.x) / dist;
      ny = (ball.y - closest.y) / dist;
    } else {
      nx = upNx;
      ny = upNy;
    }
    const overlap = combinedRadius - dist;
    ball.x += nx * overlap;
    ball.y += ny * overlap;
  }

  const contactFrac = clamp(closest.t, 0, 1);
  const r = contactFrac * flipper.length;
  // Exact rotational surface velocity at contact distance r: d/dt(pivot + r*(cos a, sin a))
  const surfVx = -r * Math.sin(nextAngle) * omega;
  const surfVy = r * Math.cos(nextAngle) * omega;

  const relVx = ball.vx - surfVx;
  const relVy = ball.vy - surfVy;
  const relVn = relVx * nx + relVy * ny;

  if (relVn >= 0 && !sweptCrossed) {
    return;
  }

  const tx = -ny;
  const ty = nx;
  const relVt = relVx * tx + relVy * ty;

  if (sweepingUp && !flipper.struckThisSweep) {
    flipper.struckThisSweep = true;
    // Active upward strike: root (~600 u/s) -> mid (~1030 u/s) -> tip (~1480 u/s), capped at 1650 u/s
    const surfVn = Math.max(0, surfVx * nx + surfVy * ny);
    const calibratedBase = 480 + contactFrac * 1060;
    const bounceBonus = Math.min(140, Math.max(0, -relVn) * 0.12);
    const targetVn = Math.max(surfVn * 1.32, calibratedBase) + bounceBonus;

    // Gentle tangential carry so aiming along the flipper feels natural
    const targetVt = relVt * 0.35 + (surfVx * tx + surfVy * ty) * 0.15;
    ball.vx = nx * targetVn + tx * targetVt;
    ball.vy = ny * targetVn + ty * targetVt;

    const exitSpeed = clampBallSpeed(ball);
    const shotZone: ShotZone = contactFrac < 0.36 ? 'root' : contactFrac < 0.7 ? 'mid' : 'tip';
    world.lastShotSpeed = exitSpeed;
    world.lastShotZone = shotZone;

    eventBus?.push(
      'flipper-hit',
      closest.x,
      closest.y,
      exitSpeed,
      shotZone === 'tip' ? 2 : shotZone === 'mid' ? 1 : 0,
      flipper.side,
    );
    callback?.onFlipperHit?.(flipper.side, shotZone, exitSpeed);
  } else if (sweepingUp) {
    // Already struck during this sweep: resolve pure kinematic separation without double-boosting
    const surfVn = Math.max(0, surfVx * nx + surfVy * ny);
    const ballVn = ball.vx * nx + ball.vy * ny;
    if (ballVn < surfVn + 20) {
      const targetVn = surfVn + 20;
      const ballVt = ball.vx * tx + ball.vy * ty;
      ball.vx = nx * targetVn + tx * ballVt;
      ball.vy = ny * targetVn + ty * ballVt;
      clampBallSpeed(ball);
    }
  } else {
    // Resting or held-up cradle contact: low restitution + gentle friction so the ball settles cleanly in the pocket
    const cradleRestitution = pressed ? 0.14 : 0.22;
    const outRelVn = -Math.min(0, relVn) * cradleRestitution;
    // Clamp tiny bounce speeds to zero to eliminate micro-jitter during cradling
    const settledVn = outRelVn < 22 ? 0 : outRelVn;
    const dampedVt = relVt * (pressed ? 0.92 : 0.96);

    ball.vx = surfVx + nx * settledVn + tx * dampedVt;
    ball.vy = surfVy + ny * settledVn + ty * dampedVt;
  }
}

function updatePlunger(
  world: PhysicsWorld,
  input: FlipperInput,
  dt: number,
  eventBus?: CombatEventBus,
): void {
  const { ball, plunger, layout } = world;
  const { launchLane } = layout;

  if (!ball.inLaunchLane) {
    plunger.charge = Math.max(0, plunger.charge - dt * 5);
    plunger.wasHeld = false;
    return;
  }

  const restingNearPlunger = ball.y >= launchLane.restY - 22 && Math.abs(ball.vy) < 120;

  if (input.plungerQuickLaunch && restingNearPlunger) {
    const launchSpeed = 1280 + world.rng.range(-25, 35);
    ball.vy = -launchSpeed;
    ball.vx = 0;
    plunger.charge = 0;
    plunger.wasHeld = false;
    plunger.lastLaunchSpeed = launchSpeed;
    ball.bubbleShieldTimer = BUBBLE_SHIELD_DURATION;
    eventBus?.push('ball-launched', ball.x, ball.y, launchSpeed);
    return;
  }

  if (input.plungerHeld) {
    plunger.wasHeld = true;
    plunger.charge = Math.min(1, plunger.charge + dt * 1.45);
    // Keep ball visually sitting on top of the compressing plunger head
    if (restingNearPlunger) {
      ball.y = Math.max(ball.y, launchLane.restY + plunger.charge * 12);
      ball.vy = Math.min(ball.vy, 0);
    }
  } else if (plunger.wasHeld) {
    plunger.wasHeld = false;
    const effectiveCharge = Math.max(0.45, plunger.charge);
    const launchSpeed = 940 + effectiveCharge * 540 + world.rng.range(-18, 22);
    plunger.charge = 0;
    if (restingNearPlunger) {
      ball.vy = -launchSpeed;
      ball.vx = 0;
      plunger.lastLaunchSpeed = launchSpeed;
      ball.bubbleShieldTimer = BUBBLE_SHIELD_DURATION;
      eventBus?.push('ball-launched', ball.x, ball.y, launchSpeed);
    }
  }
}

/**
 * Executes a single deterministic 480Hz physics substep.
 */
export function stepPhysics(
  world: PhysicsWorld,
  dt: number,
  input: FlipperInput,
  eventBus?: CombatEventBus,
  callback?: PhysicsContactCallback,
): void {
  const { ball, layout } = world;
  world.tickIndex += 1;
  world.elapsedTime += dt;

  // Handle drain respawn countdown
  if (ball.respawnTimer > 0) {
    ball.respawnTimer = Math.max(0, ball.respawnTimer - dt);
    if (ball.respawnTimer === 0) {
      resetBallToLaunchLane(world);
    }
    return;
  }

  if (ball.bubbleShieldTimer > 0) {
    ball.bubbleShieldTimer = Math.max(0, ball.bubbleShieldTimer - dt);
  }

  updatePlunger(world, input, dt, eventBus);

  // Semi-implicit Euler integration
  ball.vy += GRAVITY * dt;
  const drag = 1 - AIR_DRAG_PER_SEC * dt;
  ball.vx *= drag;
  ball.vy *= drag;

  clampBallSpeed(ball);

  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  // Update flipper states & resolve swept flipper collisions
  // Right flipper ignores rightPressed while the ball is inside the launch lane (zero-conflict control switch)
  const effectiveRightPressed = ball.inLaunchLane ? false : input.rightPressed;
  updateAndCollideFlipper(world, world.flippers.left, input.leftPressed, dt, eventBus, callback);
  updateAndCollideFlipper(
    world,
    world.flippers.right,
    effectiveRightPressed,
    dt,
    eventBus,
    callback,
  );

  // Resolve static walls (2 solver passes for crisp corner & V-cradle stability)
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < layout.walls.length; i += 1) {
      resolveSegmentCollision(ball, layout.walls[i]!, pass === 0 ? callback : undefined);
    }

    // One-way gate blocks re-entry once ball has exited the launch lane
    if (!ball.inLaunchLane) {
      resolveSegmentCollision(ball, layout.oneWayGate, pass === 0 ? callback : undefined);
    }

    // Dynamic colliders (bumpers, slingshots, enemies, rollovers)
    for (let i = 0; i < world.dynamicColliders.length; i += 1) {
      const col = world.dynamicColliders[i]!;
      if (col.kind === 'circle') {
        resolveCircleCollision(ball, col, pass === 0 ? callback : undefined);
      } else {
        resolveSegmentCollision(ball, col, pass === 0 ? callback : undefined);
      }
    }
  }

  // Launch lane exit detection
  if (ball.inLaunchLane && ball.x < layout.launchLane.dividerX - ball.radius * 0.65) {
    ball.inLaunchLane = false;
  }

  // Safety outer ceiling/side containment clamp (guarantees zero out-of-bounds tunneling)
  const minX = layout.bounds.left + ball.radius;
  const maxX = layout.bounds.right - ball.radius;
  const minY = layout.bounds.top + ball.radius;
  if (ball.x < minX) {
    ball.x = minX;
    if (ball.vx < 0) ball.vx = -ball.vx * 0.5;
  } else if (ball.x > maxX) {
    ball.x = maxX;
    if (ball.vx > 0) ball.vx = -ball.vx * 0.5;
  }
  if (ball.y < minY) {
    ball.y = minY;
    if (ball.vy < 0) ball.vy = -ball.vy * 0.5;
  }

  const speed = clampBallSpeed(ball);
  if (speed > world.maxObservedSpeed) {
    world.maxObservedSpeed = speed;
  }

  // Bottom bubble shield save (1.5s grace after launch)
  const drainThresholdY = layout.height + ball.radius * 1.4;
  if (
    !ball.inLaunchLane &&
    ball.y > layout.height - 16 &&
    ball.bubbleShieldTimer > 0 &&
    ball.vy > 0
  ) {
    ball.y = layout.height - 18;
    ball.vy = -Math.max(820, Math.abs(ball.vy) * 0.9);
    ball.vx += (layout.playfieldCenterX - ball.x) * 1.5;
    clampBallSpeed(ball);
    ball.bubbleShieldTimer = 0;
    eventBus?.push('bubble-saved', ball.x, ball.y, 1);
  } else if (!ball.inLaunchLane && ball.y > drainThresholdY) {
    // Ball drained: trigger 0.6s respawn back to launch lane
    world.drainCount += 1;
    ball.respawnTimer = RESPAWN_DELAY_SECONDS;
    ball.vx = 0;
    ball.vy = 0;
    world.stuckTimer = 0;
    eventBus?.push('ball-drained', ball.x, layout.height - 8, 8);
  }

  // Anti-stuck 2.5s breeze nudge (disabled in launch lane or while intentionally cradling on a raised flipper)
  const isActivelyCradling =
    (world.flippers.left.pressed || world.flippers.right.pressed) &&
    ball.y > layout.flippers.left.pivot.y - 54;

  if (!ball.inLaunchLane && !isActivelyCradling && speed < 32) {
    world.stuckTimer += dt;
    if (world.stuckTimer >= BREEZE_STUCK_SECONDS) {
      world.stuckTimer = 0;
      world.breezeCount += 1;
      const angle = -Math.PI * 0.5 + world.rng.range(-0.65, 0.65);
      const impulse = 290;
      ball.vx += Math.cos(angle) * impulse;
      ball.vy += Math.sin(angle) * impulse;
      clampBallSpeed(ball);
      eventBus?.push('breeze-nudge', ball.x, ball.y, impulse);
    }
  } else {
    world.stuckTimer = 0;
  }
}

/**
 * Advances the physics simulation by one animation frame using the fixed 480Hz accumulator
 * with epsilon tolerance and death-spiral cap (MAX_FRAME_DT = 1/20, MAX_SUBSTEPS = 24).
 */
export function advancePhysicsFrame(
  world: PhysicsWorld,
  rawFrameDt: number,
  inputOrProvider: FlipperInputProvider,
  eventBus?: CombatEventBus,
  callback?: PhysicsContactCallback,
): number {
  const safeDt =
    Number.isFinite(rawFrameDt) && rawFrameDt > 0 ? Math.min(rawFrameDt, MAX_FRAME_DT) : 0;
  world.accumulator += safeDt;

  let steps = 0;
  while (world.accumulator + EPSILON >= SUB_DT && steps < MAX_SUBSTEPS) {
    const input =
      typeof inputOrProvider === 'function' ? inputOrProvider(world.tickIndex) : inputOrProvider;
    stepPhysics(world, SUB_DT, input, eventBus, callback);
    world.accumulator = Math.max(0, world.accumulator - SUB_DT);
    steps += 1;
  }

  if (steps === MAX_SUBSTEPS) {
    // Discard leftover remainder on slow devices to prevent death spiral
    world.accumulator = 0;
  }

  world.lastSubsteps = steps;
  return steps;
}
