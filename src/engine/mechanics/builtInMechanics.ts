import {
  RANK_GOLDEN_BUMPER_KICK_MULT,
  RANK_GOLDEN_BUMPER_LEVEL,
  RANK_KICKBACK_ARC_LEVEL,
} from '../rankSystem';
import {
  type BallInteractionContext,
  type CircleCollider,
  MechanicRegistry,
  type MechanicVisualState,
  type PhysicsCollider,
  type SegmentCollider,
  type TableMechanic,
} from './types';

export interface BumperMechanicConfig {
  id: string;
  x: number;
  y: number;
  radius: number;
  kickSpeed: number;
  restitution?: number;
  label?: string;
}

export interface SensorPresenceBall {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly respawnTimer: number;
  readonly inLaunchLane: boolean;
}

function pruneExitedSensorBalls(
  overlappingBallIds: Set<number>,
  collider: CircleCollider,
  balls: readonly SensorPresenceBall[],
): void {
  if (overlappingBallIds.size === 0) return;
  for (const ballId of overlappingBallIds) {
    const ball = balls.find((b) => b.id === ballId);
    if (!ball || ball.respawnTimer > 0 || ball.inLaunchLane) {
      overlappingBallIds.delete(ballId);
      continue;
    }
    const dx = ball.x - collider.x;
    const dy = ball.y - collider.y;
    const exitDist = ball.radius + collider.radius + 1;
    if (dx * dx + dy * dy >= exitDist * exitDist) {
      overlappingBallIds.delete(ballId);
    }
  }
}

function pruneExitedSegmentSensorBalls(
  overlappingBallIds: Set<number>,
  collider: SegmentCollider,
  balls: readonly SensorPresenceBall[],
): void {
  if (overlappingBallIds.size === 0) return;
  const segDx = collider.bx - collider.ax;
  const segDy = collider.by - collider.ay;
  const segLenSq = segDx * segDx + segDy * segDy;
  for (const ballId of overlappingBallIds) {
    const ball = balls.find((b) => b.id === ballId);
    if (!ball || ball.respawnTimer > 0 || ball.inLaunchLane) {
      overlappingBallIds.delete(ballId);
      continue;
    }
    const t =
      segLenSq > 1e-8
        ? Math.max(
            0,
            Math.min(
              1,
              ((ball.x - collider.ax) * segDx + (ball.y - collider.ay) * segDy) / segLenSq,
            ),
          )
        : 0;
    const cx = collider.ax + t * segDx;
    const cy = collider.ay + t * segDy;
    const dx = ball.x - cx;
    const dy = ball.y - cy;
    const exitDist = ball.radius + 1;
    if (dx * dx + dy * dy >= exitDist * exitDist) {
      overlappingBallIds.delete(ballId);
    }
  }
}

export class MushroomBumperMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'bumper';
  readonly isUpperCore: boolean;
  private readonly baseKickSpeed: number;
  private kickSpeedOverride: number | null = null;
  private readonly collider: CircleCollider;
  private golden = false;
  private pulse = 0;
  private readonly label?: string;

  constructor(config: BumperMechanicConfig) {
    this.id = config.id;
    this.label = config.label;
    this.baseKickSpeed = config.kickSpeed;
    this.isUpperCore = config.y < 640 || config.id.startsWith('bumper-upper-');
    this.collider = {
      kind: 'circle',
      id: config.id,
      tag: 'bumper',
      x: config.x,
      y: config.y,
      radius: config.radius,
      restitution: config.restitution ?? 1.05,
      kickSpeed: config.kickSpeed,
      active: true,
    };
  }

  getColliders(): readonly PhysicsCollider[] {
    return [this.collider];
  }

  isActive(): boolean {
    return this.collider.active !== false;
  }

  setActive(active: boolean): void {
    this.collider.active = active;
    if (!active) {
      this.pulse = 0;
    }
  }

  setKickSpeedOverride(kickSpeed: number | null): void {
    this.kickSpeedOverride = kickSpeed;
    this.syncKickSpeed();
  }

  private syncKickSpeed(): void {
    if (this.kickSpeedOverride !== null) {
      this.collider.kickSpeed = this.kickSpeedOverride;
      return;
    }
    this.collider.kickSpeed = this.golden
      ? Math.round(this.baseKickSpeed * RANK_GOLDEN_BUMPER_KICK_MULT)
      : this.baseKickSpeed;
  }

  isGolden(): boolean {
    return this.golden;
  }

  onRankChange(rankLevel: number): void {
    if (!this.isUpperCore) return;
    const nextGolden = rankLevel >= RANK_GOLDEN_BUMPER_LEVEL;
    if (nextGolden !== this.golden) {
      this.golden = nextGolden;
      this.syncKickSpeed();
      if (this.golden) {
        this.pulse = 1;
      }
    }
  }

  update(dt: number): void {
    if (this.pulse > 0) {
      this.pulse = Math.max(0, this.pulse - dt * 5.2);
    }
  }

  onBallInteract(_ctx: BallInteractionContext): boolean {
    if (this.collider.active === false) return false;
    this.pulse = 1;
    return true;
  }

  getVisualState(): MechanicVisualState {
    return {
      id: this.id,
      type: this.type,
      x: this.collider.x,
      y: this.collider.y,
      radius: this.collider.radius,
      pulse: this.pulse,
      lit: this.pulse > 0.15,
      active: this.collider.active !== false,
      golden: this.golden,
      label: this.label,
    };
  }
}

export interface SlingshotMechanicConfig {
  id: string;
  /** Triangle vertices: p0 = top, p1 = outer bottom, p2 = inner bottom (p0 -> p2 is active kicker face). */
  p0: { x: number; y: number };
  p1: { x: number; y: number };
  p2: { x: number; y: number };
  kickSpeed: number;
}

export class SlingshotMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'slingshot';
  private readonly colliders: readonly SegmentCollider[];
  private readonly points: readonly { x: number; y: number }[];
  private readonly centerX: number;
  private readonly centerY: number;
  private pulse = 0;

  constructor(config: SlingshotMechanicConfig) {
    this.id = config.id;
    this.points = [config.p0, config.p1, config.p2];
    this.centerX = (config.p0.x + config.p1.x + config.p2.x) / 3;
    this.centerY = (config.p0.y + config.p1.y + config.p2.y) / 3;

    // Active kicking face is p0 -> p2 (faces inward toward playfield center)
    this.colliders = [
      {
        kind: 'segment',
        id: `${config.id}:kicker`,
        tag: 'slingshot',
        ax: config.p0.x,
        ay: config.p0.y,
        bx: config.p2.x,
        by: config.p2.y,
        restitution: 0.95,
        kickSpeed: config.kickSpeed,
        active: true,
      },
      {
        kind: 'segment',
        id: `${config.id}:back`,
        tag: 'wall',
        ax: config.p0.x,
        ay: config.p0.y,
        bx: config.p1.x,
        by: config.p1.y,
        restitution: 0.55,
        active: true,
      },
      {
        kind: 'segment',
        id: `${config.id}:base`,
        tag: 'wall',
        ax: config.p1.x,
        ay: config.p1.y,
        bx: config.p2.x,
        by: config.p2.y,
        restitution: 0.55,
        active: true,
      },
    ];
  }

  getColliders(): readonly PhysicsCollider[] {
    return this.colliders;
  }

  update(dt: number): void {
    if (this.pulse > 0) {
      this.pulse = Math.max(0, this.pulse - dt * 6);
    }
  }

  onBallInteract(ctx: BallInteractionContext): boolean {
    if (ctx.colliderId === `${this.id}:kicker`) {
      this.pulse = 1;
      return true;
    }
    return false;
  }

  getVisualState(): MechanicVisualState {
    return {
      id: this.id,
      type: this.type,
      x: this.centerX,
      y: this.centerY,
      radius: 16,
      pulse: this.pulse,
      lit: this.pulse > 0.15,
      points: this.points,
    };
  }
}

export interface RolloverMechanicConfig {
  id: string;
  x: number;
  y: number;
  radius: number;
  label?: string;
}

export class StarRolloverMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'rollover';
  private readonly collider: CircleCollider;
  private readonly overlappingBallIds = new Set<number>();
  private lit = false;
  private pulse = 0;
  private cooldown = 0;
  private readonly label?: string;

  constructor(config: RolloverMechanicConfig) {
    this.id = config.id;
    this.label = config.label;
    this.collider = {
      kind: 'circle',
      id: config.id,
      tag: 'rollover',
      x: config.x,
      y: config.y,
      radius: config.radius,
      restitution: 0,
      isSensor: true,
      active: true,
    };
  }

  getColliders(): readonly PhysicsCollider[] {
    return [this.collider];
  }

  syncBallPresence(balls: readonly SensorPresenceBall[]): void {
    pruneExitedSensorBalls(this.overlappingBallIds, this.collider, balls);
  }

  update(dt: number): void {
    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - dt);
    }
    if (this.pulse > 0) {
      this.pulse = Math.max(0, this.pulse - dt * 3.5);
    }
  }

  onBallInteract(ctx: BallInteractionContext): boolean {
    if (this.overlappingBallIds.has(ctx.ballId) || this.cooldown > 0) return false;
    this.overlappingBallIds.add(ctx.ballId);
    this.lit = true;
    this.pulse = 1;
    this.cooldown = 0.35;
    return true;
  }

  isLit(): boolean {
    return this.lit;
  }

  setLit(lit: boolean): void {
    this.lit = lit;
  }

  resetLit(): void {
    this.lit = false;
  }

  getVisualState(): MechanicVisualState {
    return {
      id: this.id,
      type: this.type,
      x: this.collider.x,
      y: this.collider.y,
      radius: this.collider.radius,
      pulse: this.pulse,
      lit: this.lit,
      label: this.label,
    };
  }
}

export interface CaptureRingMechanicConfig {
  id: string;
  x: number;
  y: number;
  radius: number;
}

export class CaptureRingMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'capture-ring';
  private readonly collider: CircleCollider;
  private available = false;
  private pulse = 0;
  private cooldown = 0;
  private maxCooldown = 1.2;

  constructor(config: CaptureRingMechanicConfig) {
    this.id = config.id;
    this.collider = {
      kind: 'circle',
      id: config.id,
      tag: 'capture-ring',
      x: config.x,
      y: config.y,
      radius: config.radius,
      restitution: 0,
      isSensor: true,
      active: false,
    };
  }

  getColliders(): readonly PhysicsCollider[] {
    return [this.collider];
  }

  setAvailable(available: boolean): void {
    this.available = available;
    this.collider.active = available && this.cooldown <= 0;
  }

  isReady(): boolean {
    return this.available && this.cooldown <= 0;
  }

  triggerThrow(cooldownSec: number): void {
    this.maxCooldown = Math.max(0.3, cooldownSec);
    this.cooldown = this.maxCooldown;
    this.pulse = 1;
    this.collider.active = false;
  }

  getCooldownFraction(): number {
    if (this.maxCooldown <= 0) return 0;
    return Math.max(0, Math.min(1, this.cooldown / this.maxCooldown));
  }

  update(dt: number): void {
    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - dt);
    }
    if (this.pulse > 0) {
      this.pulse = Math.max(0, this.pulse - dt * 3.8);
    }
    this.collider.active = this.available && this.cooldown <= 0;
  }

  onBallInteract(_ctx: BallInteractionContext): boolean {
    if (!this.isReady()) return false;
    this.pulse = 1;
    return true;
  }

  getVisualState(): MechanicVisualState {
    return {
      id: this.id,
      type: this.type,
      x: this.collider.x,
      y: this.collider.y,
      radius: this.collider.radius,
      pulse: this.pulse,
      lit: this.available && this.cooldown <= 0,
      label: this.available ? 'capture' : '',
    };
  }
}

export const KICKBACK_GRACE_SECONDS = 0.45;
export const KICKBACK_RELIGHT_COOLDOWN_SECONDS = 10.0;
export const KICKBACK_PISTON_ANIM_SECONDS = 0.28;
export const KICKBACK_RELIGHT_FLASH_SECONDS = 0.45;
export const KICKBACK_BALL_COOLDOWN_SECONDS = 0.3;
export const KICKBACK_TRIGGER_MIN_VY = -40;

export interface KickbackSideState {
  armed: boolean;
  graceTimer: number;
  relightCooldown: number;
  pistonAnim: number;
  relightFlashTimer: number;
}

export interface KickbackMechanicConfig {
  id: string;
  side: 'left' | 'right';
  x: number;
  y: number;
  radius: number;
  kickSpeed: number;
  launchDir: { readonly x: number; readonly y: number };
  pistonBaseY: number;
  initiallyArmed?: boolean;
}

export class KickbackMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'kickback';
  readonly side: 'left' | 'right';
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly kickSpeed: number;
  readonly launchDir: { readonly x: number; readonly y: number };
  readonly pistonBaseY: number;
  readonly initiallyArmed: boolean;
  readonly state: KickbackSideState;
  private readonly ballCooldowns = new Map<number, number>();
  private pulse = 0;

  constructor(config: KickbackMechanicConfig) {
    this.id = config.id;
    this.side = config.side;
    this.x = config.x;
    this.y = config.y;
    this.radius = config.radius;
    this.kickSpeed = config.kickSpeed;
    const len = Math.hypot(config.launchDir.x, config.launchDir.y);
    this.launchDir =
      len > 1e-6 ? { x: config.launchDir.x / len, y: config.launchDir.y / len } : { x: 0, y: -1 };
    this.pistonBaseY = config.pistonBaseY;
    this.initiallyArmed = config.initiallyArmed ?? false;
    this.state = {
      armed: this.initiallyArmed,
      graceTimer: 0,
      relightCooldown: 0,
      pistonAnim: 0,
      relightFlashTimer: 0,
    };
  }

  /** Kickbacks are evaluated directly in 480Hz physics substeps with zero solid geometry. */
  getColliders(): readonly PhysicsCollider[] {
    return [];
  }

  isArmed(): boolean {
    return this.state.armed;
  }

  canRelight(): boolean {
    return !this.state.armed && this.state.graceTimer <= 0 && this.state.relightCooldown <= 0;
  }

  arm(force = false): boolean {
    if (!force && !this.canRelight()) return false;
    this.state.armed = true;
    if (force) {
      this.state.graceTimer = 0;
      this.state.relightCooldown = 0;
    }
    this.state.relightFlashTimer = KICKBACK_RELIGHT_FLASH_SECONDS;
    this.pulse = 1;
    return true;
  }

  discharge(): void {
    this.state.armed = false;
    this.state.graceTimer = KICKBACK_GRACE_SECONDS;
    this.state.relightCooldown = KICKBACK_RELIGHT_COOLDOWN_SECONDS;
    this.state.pistonAnim = 1;
    this.pulse = 1;
  }

  resetForNewBall(): void {
    this.state.armed = this.initiallyArmed;
    this.state.graceTimer = 0;
    this.state.relightCooldown = 0;
    this.state.pistonAnim = 0;
    this.state.relightFlashTimer = 0;
    this.pulse = 0;
    this.ballCooldowns.clear();
  }

  tickBallCooldown(ballId: number, dt: number): void {
    const cd = this.ballCooldowns.get(ballId);
    if (cd === undefined) return;
    const next = cd - dt;
    if (next <= 0) {
      this.ballCooldowns.delete(ballId);
    } else {
      this.ballCooldowns.set(ballId, next);
    }
  }

  canTriggerForBall(ballId: number): boolean {
    if ((this.ballCooldowns.get(ballId) ?? 0) > 0) return false;
    return this.state.armed || this.state.graceTimer > 0;
  }

  fireForBall(ballId: number): 'initial' | 'grace' | null {
    if (!this.canTriggerForBall(ballId)) return null;
    this.ballCooldowns.set(ballId, KICKBACK_BALL_COOLDOWN_SECONDS);
    if (this.state.armed) {
      this.state.armed = false;
      this.state.graceTimer = KICKBACK_GRACE_SECONDS;
      this.state.relightCooldown = KICKBACK_RELIGHT_COOLDOWN_SECONDS;
      this.state.pistonAnim = 1;
      this.pulse = 1;
      return 'initial';
    }
    if (this.state.graceTimer > 0) {
      this.state.pistonAnim = 1;
      this.pulse = 1;
      return 'grace';
    }
    return null;
  }

  onRankChange(rankLevel: number): void {
    if (rankLevel >= RANK_KICKBACK_ARC_LEVEL && !this.state.armed) {
      this.arm(true);
    }
  }

  update(dt: number): void {
    if (this.state.graceTimer > 0) {
      if (dt >= this.state.graceTimer) {
        const overflow = dt - this.state.graceTimer;
        this.state.graceTimer = 0;
        if (overflow > 0 && this.state.relightCooldown > 0) {
          this.state.relightCooldown = Math.max(0, this.state.relightCooldown - overflow);
        }
      } else {
        this.state.graceTimer -= dt;
      }
    } else if (this.state.relightCooldown > 0) {
      this.state.relightCooldown = Math.max(0, this.state.relightCooldown - dt);
    }
    if (this.state.pistonAnim > 0) {
      this.state.pistonAnim = Math.max(
        0,
        this.state.pistonAnim - dt / KICKBACK_PISTON_ANIM_SECONDS,
      );
    }
    if (this.state.relightFlashTimer > 0) {
      this.state.relightFlashTimer = Math.max(0, this.state.relightFlashTimer - dt);
    }
    if (this.pulse > 0) {
      this.pulse = Math.max(0, this.pulse - dt * 3.8);
    }
  }

  onBallInteract(_ctx: BallInteractionContext): boolean {
    return false;
  }

  getVisualState(): MechanicVisualState {
    return {
      id: this.id,
      type: this.type,
      side: this.side,
      x: this.x,
      y: this.y,
      radius: this.radius,
      pulse: this.pulse,
      lit: this.state.armed,
      pistonAnim: this.state.pistonAnim,
      pistonBaseY: this.pistonBaseY,
      relightFlash: this.state.relightFlashTimer / KICKBACK_RELIGHT_FLASH_SECONDS,
      graceActive: this.state.graceTimer > 0,
      onCooldown:
        !this.state.armed && (this.state.graceTimer > 0 || this.state.relightCooldown > 0),
      label: '▲',
    };
  }
}

export type DropTargetBank = 'left' | 'right' | 'upper-left' | 'upper-right';

export interface DropTargetMechanicConfig {
  id: string;
  bank?: DropTargetBank;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  kickSpeed?: number;
  /** When true, hitting this target physically drops its collider flush until resetLit() re-raises it. */
  dropOnHit?: boolean;
}

export class DropTargetMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'target';
  readonly bank: DropTargetBank;
  readonly dropOnHit: boolean;
  private readonly collider: SegmentCollider;
  private readonly centerX: number;
  private readonly centerY: number;
  private readonly points: readonly { x: number; y: number }[];
  private lit = false;
  private pulse = 0;
  private cooldown = 0;

  constructor(config: DropTargetMechanicConfig) {
    this.id = config.id;
    this.bank = config.bank ?? 'left';
    this.dropOnHit = Boolean(config.dropOnHit);
    this.centerX = (config.ax + config.bx) / 2;
    this.centerY = (config.ay + config.by) / 2;
    this.points = [
      { x: config.ax, y: config.ay },
      { x: config.bx, y: config.by },
    ];
    this.collider = {
      kind: 'segment',
      id: config.id,
      tag: 'target',
      ax: config.ax,
      ay: config.ay,
      bx: config.bx,
      by: config.by,
      restitution: 0.9,
      kickSpeed: config.kickSpeed ?? 420,
      active: true,
    };
  }

  getColliders(): readonly PhysicsCollider[] {
    return [this.collider];
  }

  isLit(): boolean {
    return this.lit;
  }

  forceLight(): boolean {
    if (this.lit) return false;
    this.lit = true;
    this.pulse = 1;
    if (this.dropOnHit) {
      this.collider.active = false;
    }
    return true;
  }

  getSegment(): {
    readonly ax: number;
    readonly ay: number;
    readonly bx: number;
    readonly by: number;
  } {
    return {
      ax: this.collider.ax,
      ay: this.collider.ay,
      bx: this.collider.bx,
      by: this.collider.by,
    };
  }

  resetLit(): void {
    this.lit = false;
    if (this.dropOnHit) {
      this.collider.active = true;
    }
  }

  update(dt: number): void {
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.pulse > 0) this.pulse = Math.max(0, this.pulse - dt * 4.5);
  }

  onBallInteract(_ctx: BallInteractionContext): boolean {
    if (this.cooldown > 0) return false;
    if (this.dropOnHit && this.lit) return false;
    this.lit = true;
    this.pulse = 1;
    this.cooldown = 0.2;
    if (this.dropOnHit) {
      this.collider.active = false;
    }
    return true;
  }

  getVisualState(): MechanicVisualState {
    return {
      id: this.id,
      type: this.type,
      x: this.centerX,
      y: this.centerY,
      radius: 12,
      pulse: this.pulse,
      lit: this.lit,
      bank: this.bank,
      points: this.points,
      ...(this.dropOnHit ? { dropped: this.lit } : {}),
    };
  }
}

export interface MyceliumRingMechanicConfig {
  id: string;
  x: number;
  y: number;
  radius: number;
  requiredCharges?: number;
  cooldownSeconds?: number;
  theme?: 'mycelium' | 'crystal' | 'vortex' | 'bellows';
  warpToUpper?: boolean;
}

export class MyceliumRingMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'mycelium-ring';
  readonly requiredCharges: number;
  readonly theme: 'mycelium' | 'crystal' | 'vortex' | 'bellows';
  readonly warpToUpper: boolean;
  private readonly cooldownSeconds: number;
  private readonly collider: CircleCollider;
  private readonly overlappingBallIds = new Set<number>();
  private charges = 0;
  private chargeStep = 1;
  private cooldown = 0;
  private pulse = 0;

  constructor(config: MyceliumRingMechanicConfig) {
    this.id = config.id;
    this.requiredCharges = config.requiredCharges ?? 3;
    this.theme = config.theme ?? 'mycelium';
    this.warpToUpper = config.warpToUpper ?? false;
    this.cooldownSeconds = config.cooldownSeconds ?? 0.6;
    this.collider = {
      kind: 'circle',
      id: config.id,
      tag: 'mycelium-ring',
      x: config.x,
      y: config.y,
      radius: config.radius,
      restitution: 0,
      isSensor: true,
      active: true,
    };
  }

  getColliders(): readonly PhysicsCollider[] {
    return [this.collider];
  }

  syncBallPresence(balls: readonly SensorPresenceBall[]): void {
    pruneExitedSensorBalls(this.overlappingBallIds, this.collider, balls);
  }

  setChargeStep(step: number): void {
    this.chargeStep = Math.max(1, Math.floor(step));
  }

  getCharges(): number {
    return this.charges;
  }

  consumeFullCharge(): boolean {
    if (this.charges < this.requiredCharges) return false;
    this.charges = 0;
    this.pulse = 1;
    return true;
  }

  update(dt: number): void {
    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - dt);
    }
    if (this.pulse > 0) {
      this.pulse = Math.max(0, this.pulse - dt * 3.2);
    }
  }

  onBallInteract(ctx: BallInteractionContext): boolean {
    if (this.overlappingBallIds.has(ctx.ballId) || this.cooldown > 0) return false;
    this.overlappingBallIds.add(ctx.ballId);
    this.charges = Math.min(this.requiredCharges, this.charges + this.chargeStep);
    this.pulse = 1;
    this.cooldown = this.cooldownSeconds;
    return true;
  }

  getVisualState(): MechanicVisualState {
    return {
      id: this.id,
      type: this.type,
      x: this.collider.x,
      y: this.collider.y,
      radius: this.collider.radius,
      pulse: this.pulse,
      lit: this.charges > 0,
      charge: this.charges,
      maxCharge: this.requiredCharges,
      overdrive: this.chargeStep > 1,
      theme: this.theme,
    };
  }
}

export interface GuardPostMechanicConfig {
  id: string;
  x: number;
  y: number;
  radius: number;
  kickSpeed: number;
  durationSeconds?: number;
}

export class GuardPostMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'guard-post';
  private readonly defaultDuration: number;
  private readonly collider: CircleCollider;
  private remainingTimer = 0;
  private maxDuration: number;
  private pulse = 0;

  constructor(config: GuardPostMechanicConfig) {
    this.id = config.id;
    this.defaultDuration = config.durationSeconds ?? 8;
    this.maxDuration = this.defaultDuration;
    this.collider = {
      kind: 'circle',
      id: config.id,
      tag: 'guard-post',
      x: config.x,
      y: config.y,
      radius: config.radius,
      restitution: 0.95,
      kickSpeed: config.kickSpeed,
      active: false,
    };
  }

  getColliders(): readonly PhysicsCollider[] {
    return [this.collider];
  }

  activate(durationSeconds = this.defaultDuration): void {
    this.maxDuration = Math.max(0.5, durationSeconds);
    this.remainingTimer = this.maxDuration;
    this.collider.active = true;
    this.pulse = 1;
  }

  getDefaultDuration(): number {
    return this.defaultDuration;
  }

  isActive(): boolean {
    return this.remainingTimer > 0 && this.collider.active === true;
  }

  getRemainingSeconds(): number {
    return this.remainingTimer;
  }

  reduceTimer(seconds: number): boolean {
    if (!this.isActive() || seconds <= 0) return false;
    this.remainingTimer = Math.max(0, this.remainingTimer - seconds);
    if (this.remainingTimer === 0) {
      this.collider.active = false;
    }
    return true;
  }

  getRemainingFraction(): number {
    if (this.maxDuration <= 0 || this.remainingTimer <= 0) return 0;
    return Math.max(0, Math.min(1, this.remainingTimer / this.maxDuration));
  }

  update(dt: number): void {
    if (this.remainingTimer > 0) {
      this.remainingTimer = Math.max(0, this.remainingTimer - dt);
      if (this.remainingTimer === 0) {
        this.collider.active = false;
      }
    }
    if (this.pulse > 0) {
      this.pulse = Math.max(0, this.pulse - dt * 4.5);
    }
  }

  onBallInteract(_ctx: BallInteractionContext): boolean {
    if (!this.isActive()) return false;
    this.pulse = 1;
    return true;
  }

  getVisualState(): MechanicVisualState {
    return {
      id: this.id,
      type: this.type,
      x: this.collider.x,
      y: this.collider.y,
      radius: this.collider.radius,
      pulse: this.pulse,
      lit: this.isActive(),
      remainingFraction: this.getRemainingFraction(),
    };
  }
}

export interface PrismReflectorMechanicConfig {
  id: string;
  /** Flush wall-mounted triangular crystal facet: p0 (top wall) -> p1 (apex inward) -> p2 (bottom wall). */
  p0: { x: number; y: number };
  p1: { x: number; y: number };
  p2: { x: number; y: number };
  kickSpeed: number;
}

/**
 * Table 2 signature mechanic: faceted crystal prism deflector wall that refracts shots
 * with crisp kick velocity and fires a prism resonance bolt toward upper enemies.
 */
export class PrismReflectorMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'prism-reflector';
  private readonly colliders: readonly SegmentCollider[];
  private readonly points: readonly { x: number; y: number }[];
  private readonly centerX: number;
  private readonly centerY: number;
  private pulse = 0;
  private cooldown = 0;

  constructor(config: PrismReflectorMechanicConfig) {
    this.id = config.id;
    this.points = [config.p0, config.p1, config.p2];
    this.centerX = (config.p0.x + config.p1.x + config.p2.x) / 3;
    this.centerY = (config.p0.y + config.p1.y + config.p2.y) / 3;
    this.colliders = [
      {
        kind: 'segment',
        id: `${config.id}:upper`,
        tag: 'prism-reflector',
        ax: config.p0.x,
        ay: config.p0.y,
        bx: config.p1.x,
        by: config.p1.y,
        restitution: 1.02,
        kickSpeed: config.kickSpeed,
        active: true,
      },
      {
        kind: 'segment',
        id: `${config.id}:lower`,
        tag: 'prism-reflector',
        ax: config.p1.x,
        ay: config.p1.y,
        bx: config.p2.x,
        by: config.p2.y,
        restitution: 1.02,
        kickSpeed: config.kickSpeed,
        active: true,
      },
    ];
  }

  getColliders(): readonly PhysicsCollider[] {
    return this.colliders;
  }

  update(dt: number): void {
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.pulse > 0) this.pulse = Math.max(0, this.pulse - dt * 4.8);
  }

  onBallInteract(_ctx: BallInteractionContext): boolean {
    if (this.cooldown > 0) return false;
    this.pulse = 1;
    this.cooldown = 0.25;
    return true;
  }

  getVisualState(): MechanicVisualState {
    return {
      id: this.id,
      type: this.type,
      x: this.centerX,
      y: this.centerY,
      radius: 16,
      pulse: this.pulse,
      lit: this.pulse > 0.15,
      points: this.points,
    };
  }
}

export interface StarWheelMechanicConfig {
  id: string;
  x: number;
  y: number;
  radius: number;
  kickSpeed: number;
  spinImpulse: number;
  angularVelocity: number;
}

/**
 * Table 3 signature mechanic: rotating star-wheel diverter that spins deterministically
 * and imparts tangential deflection impulses on impact, reversing direction every 3 hits.
 */
export class StarWheelMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'star-wheel';
  readonly spinImpulse: number;
  private readonly baseKickSpeed: number;
  private readonly baseAngularVelocity: number;
  private readonly collider: CircleCollider;
  private angle = 0;
  private spinDirection: 1 | -1 = 1;
  private hitsSinceFlip = 0;
  private golden = false;
  private pulse = 0;

  constructor(config: StarWheelMechanicConfig) {
    this.id = config.id;
    this.baseKickSpeed = config.kickSpeed;
    this.spinImpulse = config.spinImpulse;
    this.baseAngularVelocity = config.angularVelocity;
    this.collider = {
      kind: 'circle',
      id: config.id,
      tag: 'star-wheel',
      x: config.x,
      y: config.y,
      radius: config.radius,
      restitution: 1.05,
      kickSpeed: config.kickSpeed,
      active: true,
    };
  }

  getColliders(): readonly PhysicsCollider[] {
    return [this.collider];
  }

  getSpinDirection(): 1 | -1 {
    return this.spinDirection;
  }

  isGolden(): boolean {
    return this.golden;
  }

  onRankChange(rankLevel: number): void {
    const nextGolden = rankLevel >= RANK_GOLDEN_BUMPER_LEVEL;
    if (nextGolden !== this.golden) {
      this.golden = nextGolden;
      this.collider.kickSpeed = this.golden
        ? Math.round(this.baseKickSpeed * RANK_GOLDEN_BUMPER_KICK_MULT)
        : this.baseKickSpeed;
      if (this.golden) this.pulse = 1;
    }
  }

  update(dt: number): void {
    const speedBoost = 1 + this.pulse * 1.4;
    this.angle =
      (this.angle + this.baseAngularVelocity * this.spinDirection * speedBoost * dt) %
      (Math.PI * 2);
    if (this.pulse > 0) {
      this.pulse = Math.max(0, this.pulse - dt * 4.2);
    }
  }

  onBallInteract(_ctx: BallInteractionContext): boolean {
    this.pulse = 1;
    this.hitsSinceFlip += 1;
    if (this.hitsSinceFlip >= 3) {
      this.hitsSinceFlip = 0;
      this.spinDirection = this.spinDirection === 1 ? -1 : 1;
    }
    return true;
  }

  getVisualState(): MechanicVisualState {
    return {
      id: this.id,
      type: this.type,
      x: this.collider.x,
      y: this.collider.y,
      radius: this.collider.radius,
      pulse: this.pulse,
      lit: this.pulse > 0.15,
      golden: this.golden,
      angle: this.angle,
      label: '✦',
    };
  }
}

export interface RuneGateMechanicConfig {
  id: string;
  side: 'left' | 'right';
  x: number;
  y: number;
  radius: number;
  cooldownSeconds?: number;
}

/**
 * Table 3 signature mechanic: dual pass-through rune switch gates.
 * Lighting both left and right gates triggers Twin Rune Resonance damage & stagger.
 */
export class RuneGateMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'rune-gate';
  readonly side: 'left' | 'right';
  private readonly cooldownSeconds: number;
  private readonly collider: CircleCollider;
  private readonly overlappingBallIds = new Set<number>();
  private lit = false;
  private pulse = 0;
  private cooldown = 0;

  constructor(config: RuneGateMechanicConfig) {
    this.id = config.id;
    this.side = config.side;
    this.cooldownSeconds = config.cooldownSeconds ?? 0.45;
    this.collider = {
      kind: 'circle',
      id: config.id,
      tag: 'rune-gate',
      x: config.x,
      y: config.y,
      radius: config.radius,
      restitution: 0,
      isSensor: true,
      active: true,
    };
  }

  getColliders(): readonly PhysicsCollider[] {
    return [this.collider];
  }

  syncBallPresence(balls: readonly SensorPresenceBall[]): void {
    pruneExitedSensorBalls(this.overlappingBallIds, this.collider, balls);
  }

  isLit(): boolean {
    return this.lit;
  }

  resetLit(): void {
    this.lit = false;
  }

  forceLight(): boolean {
    if (this.lit) return false;
    this.lit = true;
    this.pulse = 1;
    return true;
  }

  update(dt: number): void {
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.pulse > 0) this.pulse = Math.max(0, this.pulse - dt * 3.5);
  }

  onBallInteract(ctx: BallInteractionContext): boolean {
    if (this.overlappingBallIds.has(ctx.ballId) || this.cooldown > 0) return false;
    this.overlappingBallIds.add(ctx.ballId);
    this.lit = true;
    this.pulse = 1;
    this.cooldown = this.cooldownSeconds;
    return true;
  }

  getVisualState(): MechanicVisualState {
    return {
      id: this.id,
      type: this.type,
      x: this.collider.x,
      y: this.collider.y,
      radius: this.collider.radius,
      pulse: this.pulse,
      lit: this.lit,
      label: this.side === 'left' ? '◈' : '◇',
    };
  }
}

export interface SpinnerMechanicConfig {
  id: string;
  side: 'left' | 'right';
  ax: number;
  ay: number;
  bx: number;
  by: number;
  cooldownSeconds?: number;
}

/**
 * Classic pinball rail-entrance spinner sensor (zero-blocking).
 * Uses 480Hz enter-edge detection (per ball.id) + cooldown gating, then spins down over
 * ~0.6-1.4s while settling velocity-scaled ticks (2..9) one revolution at a time.
 */
export class SpinnerMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'spinner';
  readonly side: 'left' | 'right';
  spinVelocity = 0;
  spinAngle = 0;
  pendingTicks = 0;
  spinEnergyGranted = 0;
  overdriveMult = 1;
  private readonly cooldownSeconds: number;
  private readonly collider: SegmentCollider;
  private readonly points: readonly { x: number; y: number }[];
  private readonly centerX: number;
  private readonly centerY: number;
  private readonly overlappingBallIds = new Set<number>();
  private tickAngleAccum = 0;
  private cooldown = 0;
  private pulse = 0;

  constructor(config: SpinnerMechanicConfig) {
    this.id = config.id;
    this.side = config.side;
    this.cooldownSeconds = config.cooldownSeconds ?? 0.25;
    this.centerX = (config.ax + config.bx) / 2;
    this.centerY = (config.ay + config.by) / 2;
    this.points = [
      { x: config.ax, y: config.ay },
      { x: config.bx, y: config.by },
    ];
    this.collider = {
      kind: 'segment',
      id: config.id,
      tag: 'spinner',
      ax: config.ax,
      ay: config.ay,
      bx: config.bx,
      by: config.by,
      restitution: 0,
      isSensor: true,
      active: true,
    };
  }

  getColliders(): readonly PhysicsCollider[] {
    return [this.collider];
  }

  syncBallPresence(balls: readonly SensorPresenceBall[]): void {
    pruneExitedSegmentSensorBalls(this.overlappingBallIds, this.collider, balls);
  }

  resetSpin(): void {
    this.spinVelocity = 0;
    this.pendingTicks = 0;
    this.spinEnergyGranted = 0;
    this.tickAngleAccum = 0;
    this.cooldown = 0;
    this.pulse = 0;
    this.overlappingBallIds.clear();
  }

  update(dt: number): void {
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.pulse > 0) this.pulse = Math.max(0, this.pulse - dt * 4.2);
    if (this.pendingTicks === 0 && this.spinVelocity > 0) {
      this.spinAngle = (this.spinAngle + this.spinVelocity * dt) % (Math.PI * 2);
      this.spinVelocity *= Math.exp(-5.5 * dt);
      if (this.spinVelocity < 0.15) {
        this.spinVelocity = 0;
      }
    }
  }

  /**
   * Advances damped rotation and settles completed ticks for this simulation step.
   * Returns how many spinner ticks completed during `dt`.
   */
  consumeTicks(dt: number): number {
    if (this.pendingTicks <= 0 || dt <= 0) return 0;
    const minVel = 5.4 + this.pendingTicks * 0.9;
    if (this.spinVelocity < minVel) {
      this.spinVelocity = minVel;
    }
    const deltaAngle = this.spinVelocity * dt;
    this.spinAngle = (this.spinAngle + deltaAngle) % (Math.PI * 2);
    this.tickAngleAccum += deltaAngle;

    let completed = 0;
    const radPerTick = Math.PI * 0.92;
    while (this.tickAngleAccum >= radPerTick && this.pendingTicks > 0) {
      this.tickAngleAccum -= radPerTick;
      this.pendingTicks -= 1;
      completed += 1;
    }

    const nextMinVel = this.pendingTicks > 0 ? 5.4 + this.pendingTicks * 0.9 : 0;
    this.spinVelocity = Math.max(nextMinVel, this.spinVelocity * Math.exp(-1.75 * dt));
    if (completed > 0) {
      this.pulse = Math.max(this.pulse, 0.8);
    }
    return completed;
  }

  onBallInteract(ctx: BallInteractionContext): boolean {
    if (this.overlappingBallIds.has(ctx.ballId) || this.cooldown > 0) return false;
    this.overlappingBallIds.add(ctx.ballId);

    if (this.pendingTicks === 0) {
      this.spinEnergyGranted = 0;
    }
    const ticks = Math.max(2, Math.min(9, Math.floor(ctx.impactSpeed / 130)));
    this.pendingTicks = Math.min(18, this.pendingTicks + ticks);
    this.spinVelocity = Math.max(this.spinVelocity, 10 + this.pendingTicks * 2.6);
    this.cooldown = this.cooldownSeconds;
    this.pulse = 1;
    return true;
  }

  getVisualState(): MechanicVisualState {
    return {
      id: this.id,
      type: this.type,
      x: this.centerX,
      y: this.centerY,
      radius:
        Math.hypot(this.points[1]!.x - this.points[0]!.x, this.points[1]!.y - this.points[0]!.y) *
        0.5,
      pulse: this.pulse,
      lit: this.pendingTicks > 0 || this.spinVelocity > 0.5,
      angle: this.spinAngle,
      spinVelocity: this.spinVelocity,
      overdrive: this.overdriveMult > 1,
      points: this.points,
    };
  }
}

export interface PressurePlateMechanicConfig {
  id: string;
  deck: 'upper' | 'lower';
  x: number;
  y: number;
  radius: number;
  cooldownSeconds?: number;
}

/**
 * Embedded dungeon stone pressure plate (zero-blocking sensor).
 * Uses 480Hz per-ball entry/exit edge-gating + 6s cooldown to fire a same-deck spike/bolt volley.
 */
export class PressurePlateMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'pressure-plate';
  readonly deck: 'upper' | 'lower';
  readonly cooldownSeconds: number;
  private readonly collider: CircleCollider;
  private readonly overlappingBallIds = new Set<number>();
  private cooldown = 0;
  private pulse = 0;

  constructor(config: PressurePlateMechanicConfig) {
    this.id = config.id;
    this.deck = config.deck;
    this.cooldownSeconds = config.cooldownSeconds ?? 6;
    this.collider = {
      kind: 'circle',
      id: config.id,
      tag: 'pressure-plate',
      x: config.x,
      y: config.y,
      radius: config.radius,
      restitution: 0,
      isSensor: true,
      active: true,
    };
  }

  getColliders(): readonly PhysicsCollider[] {
    return [this.collider];
  }

  syncBallPresence(balls: readonly SensorPresenceBall[]): void {
    pruneExitedSensorBalls(this.overlappingBallIds, this.collider, balls);
  }

  update(dt: number): void {
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.pulse > 0) this.pulse = Math.max(0, this.pulse - dt * 3.2);
  }

  onBallInteract(ctx: BallInteractionContext): boolean {
    if (this.overlappingBallIds.has(ctx.ballId) || this.cooldown > 0) return false;
    this.overlappingBallIds.add(ctx.ballId);
    this.cooldown = this.cooldownSeconds;
    this.pulse = 1;
    return true;
  }

  getCooldown(): number {
    return this.cooldown;
  }

  isReady(): boolean {
    return this.cooldown <= 0;
  }

  getVisualState(): MechanicVisualState {
    return {
      id: this.id,
      type: this.type,
      x: this.collider.x,
      y: this.collider.y,
      radius: this.collider.radius,
      pulse: this.pulse,
      lit: this.cooldown <= 0,
      remainingFraction: this.cooldown > 0 ? this.cooldown / this.cooldownSeconds : 0,
      deck: this.deck,
    };
  }
}

export interface BrazierMechanicConfig {
  id: string;
  x: number;
  y: number;
  radius: number;
  cooldownSeconds?: number;
}

/**
 * Embedded dungeon brazier sensor (zero-blocking).
 * Lighting all 3 braziers extinguishes the chain and grants 10s table-themed Enchanted Ball.
 */
export class BrazierMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'brazier';
  private readonly collider: CircleCollider;
  private readonly cooldownSeconds: number;
  private readonly overlappingBallIds = new Set<number>();
  private lit = false;
  private cooldown = 0;
  private pulse = 0;

  constructor(config: BrazierMechanicConfig) {
    this.id = config.id;
    this.cooldownSeconds = config.cooldownSeconds ?? 0.25;
    this.collider = {
      kind: 'circle',
      id: config.id,
      tag: 'brazier',
      x: config.x,
      y: config.y,
      radius: config.radius,
      restitution: 0,
      isSensor: true,
      active: true,
    };
  }

  getColliders(): readonly PhysicsCollider[] {
    return [this.collider];
  }

  syncBallPresence(balls: readonly SensorPresenceBall[]): void {
    pruneExitedSensorBalls(this.overlappingBallIds, this.collider, balls);
  }

  update(dt: number): void {
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.pulse > 0) this.pulse = Math.max(0, this.pulse - dt * 3.6);
  }

  onBallInteract(ctx: BallInteractionContext): boolean {
    if (this.overlappingBallIds.has(ctx.ballId) || this.cooldown > 0 || this.lit) return false;
    this.overlappingBallIds.add(ctx.ballId);
    this.lit = true;
    this.cooldown = this.cooldownSeconds;
    this.pulse = 1;
    return true;
  }

  isLit(): boolean {
    return this.lit;
  }

  forceLight(): boolean {
    if (this.lit) return false;
    this.lit = true;
    this.cooldown = this.cooldownSeconds;
    this.pulse = 1;
    return true;
  }

  extinguish(): void {
    this.lit = false;
    this.pulse = 0.7;
  }

  getVisualState(): MechanicVisualState {
    return {
      id: this.id,
      type: this.type,
      x: this.collider.x,
      y: this.collider.y,
      radius: this.collider.radius,
      pulse: this.pulse,
      lit: this.lit,
    };
  }
}

export interface SporeGeyserMechanicConfig {
  id: string;
  x: number;
  y: number;
  radius: number;
  chargeSeconds?: number;
  eruptSeconds?: number;
  forceX: number;
  forceY: number;
  maxUpwardVy: number;
}

/**
 * Table 1 unique pure force-field gimmick: periodic Spore Geyser (4s charge / 3s eruption).
 * Zero solid colliders; applies smooth capped upward airflow during eruption only.
 */
export class SporeGeyserMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'spore-geyser';
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly chargeSeconds: number;
  readonly eruptSeconds: number;
  readonly forceX: number;
  readonly forceY: number;
  readonly maxUpwardVy: number;
  private cycleTimer = 0;
  private pulse = 0;

  constructor(config: SporeGeyserMechanicConfig) {
    this.id = config.id;
    this.x = config.x;
    this.y = config.y;
    this.radius = config.radius;
    this.chargeSeconds = config.chargeSeconds ?? 4;
    this.eruptSeconds = config.eruptSeconds ?? 3;
    this.forceX = config.forceX;
    this.forceY = config.forceY;
    this.maxUpwardVy = config.maxUpwardVy;
  }

  getColliders(): readonly PhysicsCollider[] {
    return [];
  }

  update(dt: number): void {
    const cycle = this.chargeSeconds + this.eruptSeconds;
    this.cycleTimer = (this.cycleTimer + dt) % cycle;
    if (this.pulse > 0) this.pulse = Math.max(0, this.pulse - dt * 3);
  }

  onBallInteract(): boolean {
    return false;
  }

  isErupting(): boolean {
    return this.cycleTimer >= this.chargeSeconds;
  }

  setCycleTime(seconds: number): void {
    const cycle = this.chargeSeconds + this.eruptSeconds;
    this.cycleTimer = ((seconds % cycle) + cycle) % cycle;
  }

  applyForceToBall(
    ball: { x: number; y: number; vx: number; vy: number; radius: number },
    dt: number,
  ): boolean {
    if (!this.isErupting()) return false;
    const dx = ball.x - this.x;
    const dy = ball.y - this.y;
    const reach = this.radius + ball.radius;
    const distSq = dx * dx + dy * dy;
    if (distSq > reach * reach) return false;

    const dist = Math.sqrt(distSq);
    const falloff = 0.55 + 0.45 * (1 - dist / reach);
    if (ball.vy > this.maxUpwardVy) {
      ball.vy = Math.max(this.maxUpwardVy, ball.vy + this.forceY * falloff * dt);
    }
    ball.vx += this.forceX * falloff * dt;
    this.pulse = Math.max(this.pulse, 0.85);
    return true;
  }

  getVisualState(): MechanicVisualState {
    const erupting = this.isErupting();
    const phaseProgress = erupting
      ? (this.cycleTimer - this.chargeSeconds) / this.eruptSeconds
      : this.cycleTimer / this.chargeSeconds;
    return {
      id: this.id,
      type: this.type,
      x: this.x,
      y: this.y,
      radius: this.radius,
      pulse: this.pulse,
      lit: erupting,
      phase: erupting ? 'erupting' : 'charging',
      phaseProgress,
    };
  }
}

export interface PrismTurretMechanicConfig {
  id: string;
  x: number;
  y: number;
  radius: number;
  kickSpeed: number;
  angularVelocity: number;
  cooldownSeconds?: number;
  initialAngle?: number;
}

/**
 * Table 2 unique gimmick: Rotating Prism Laser Turret.
 * Slowly rotates an aiming pointer; when struck by a ball (0.35s cooldown), fires a piercing
 * crystal laser along the pointer angle that damages enemies and remotely lights standup targets.
 */
export class PrismTurretMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'prism-turret';
  readonly angularVelocity: number;
  readonly cooldownSeconds: number;
  private readonly collider: CircleCollider;
  private angle: number;
  private cooldown = 0;
  private pulse = 0;

  constructor(config: PrismTurretMechanicConfig) {
    this.id = config.id;
    this.angularVelocity = config.angularVelocity;
    this.cooldownSeconds = config.cooldownSeconds ?? 0.35;
    this.angle = config.initialAngle ?? -Math.PI * 0.5;
    this.collider = {
      kind: 'circle',
      id: config.id,
      tag: 'prism-turret',
      x: config.x,
      y: config.y,
      radius: config.radius,
      restitution: 0.85,
      kickSpeed: config.kickSpeed,
      isSensor: false,
      active: true,
    };
  }

  getColliders(): readonly PhysicsCollider[] {
    return [this.collider];
  }

  update(dt: number): void {
    this.angle = (this.angle + this.angularVelocity * dt) % (Math.PI * 2);
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.pulse > 0) this.pulse = Math.max(0, this.pulse - dt * 4);
  }

  onBallInteract(): boolean {
    if (this.cooldown > 0) return false;
    this.cooldown = this.cooldownSeconds;
    this.pulse = 1;
    return true;
  }

  getAngle(): number {
    return this.angle;
  }

  setAngle(angleRad: number): void {
    this.angle = angleRad;
  }

  getVisualState(): MechanicVisualState {
    return {
      id: this.id,
      type: this.type,
      x: this.collider.x,
      y: this.collider.y,
      radius: this.collider.radius,
      pulse: this.pulse,
      lit: this.cooldown <= 0,
      angle: this.angle,
    };
  }
}

export interface GravityWellMechanicConfig {
  id: string;
  x: number;
  y: number;
  outerRadius: number;
  coreRadius: number;
  kickSpeed: number;
  pullAccel: number;
  tangentAccel: number;
}

/**
 * Table 3 unique gimmick: Astral Gravity Well.
 * Outer pure force field gently bends flyby trajectories with centripetal + tangential slingshot
 * assist, while the inner elastic repulsion core immediately kicks out balls to prevent trapping.
 */
export class GravityWellMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'gravity-well';
  readonly outerRadius: number;
  readonly pullAccel: number;
  readonly tangentAccel: number;
  private readonly collider: CircleCollider;
  private swirlAngle = 0;
  private cooldown = 0;
  private pulse = 0;

  constructor(config: GravityWellMechanicConfig) {
    this.id = config.id;
    this.outerRadius = config.outerRadius;
    this.pullAccel = config.pullAccel;
    this.tangentAccel = config.tangentAccel;
    this.collider = {
      kind: 'circle',
      id: config.id,
      tag: 'gravity-well-core',
      x: config.x,
      y: config.y,
      radius: config.coreRadius,
      restitution: 0.9,
      kickSpeed: config.kickSpeed,
      isSensor: false,
      active: true,
    };
  }

  getColliders(): readonly PhysicsCollider[] {
    return [this.collider];
  }

  update(dt: number): void {
    this.swirlAngle = (this.swirlAngle + 1.8 * dt) % (Math.PI * 2);
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.pulse > 0) this.pulse = Math.max(0, this.pulse - dt * 3.8);
  }

  onBallInteract(): boolean {
    if (this.cooldown > 0) return false;
    this.cooldown = 0.08;
    this.pulse = 1;
    return true;
  }

  applyForceToBall(
    ball: { x: number; y: number; vx: number; vy: number; radius: number },
    dt: number,
  ): boolean {
    const dx = this.collider.x - ball.x;
    const dy = this.collider.y - ball.y;
    const distSq = dx * dx + dy * dy;
    const minPullDist = this.collider.radius + ball.radius + 1;
    if (distSq <= minPullDist * minPullDist || distSq >= this.outerRadius * this.outerRadius) {
      return false;
    }
    const dist = Math.sqrt(distSq);
    const ux = dx / dist;
    const uy = dy / dist;
    const tx = -uy;
    const ty = ux;
    const span = Math.max(1, this.outerRadius - minPullDist);
    const factor = Math.max(0.18, Math.min(1, 1 - (dist - minPullDist) / span));
    ball.vx += (ux * this.pullAccel + tx * this.tangentAccel) * factor * dt;
    ball.vy += (uy * this.pullAccel + ty * this.tangentAccel) * factor * dt;
    return true;
  }

  getVisualState(): MechanicVisualState {
    return {
      id: this.id,
      type: this.type,
      x: this.collider.x,
      y: this.collider.y,
      radius: this.collider.radius,
      outerRadius: this.outerRadius,
      pulse: this.pulse,
      lit: true,
      angle: this.swirlAngle,
    };
  }
}

export interface ForgeAnvilMechanicConfig {
  id: string;
  x: number;
  y: number;
  radius: number;
  kickSpeed: number;
  cooldownSeconds?: number;
}

/**
 * Table 4 unique upper-deck physical gimmick: Quenching Forge Anvil.
 * Struck balls bounce off with a 0.25s hit cooldown, build heat (0 -> 1 -> 2 -> slam reset),
 * grant 2.5s Tempered Ball buff, and trigger a molten-gold upper-deck shockwave on the 3rd hit.
 */
export class ForgeAnvilMechanic implements TableMechanic {
  readonly id: string;
  readonly type = 'forge-anvil';
  readonly cooldownSeconds: number;
  private readonly collider: CircleCollider;
  private heat: 0 | 1 | 2 = 0;
  private cooldown = 0;
  private pulse = 0;

  constructor(config: ForgeAnvilMechanicConfig) {
    this.id = config.id;
    this.cooldownSeconds = config.cooldownSeconds ?? 0.25;
    this.collider = {
      kind: 'circle',
      id: config.id,
      tag: 'forge-anvil',
      x: config.x,
      y: config.y,
      radius: config.radius,
      restitution: 0.88,
      kickSpeed: config.kickSpeed,
      isSensor: false,
      active: true,
    };
  }

  getColliders(): readonly PhysicsCollider[] {
    return [this.collider];
  }

  update(dt: number): void {
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.pulse > 0) this.pulse = Math.max(0, this.pulse - dt * 4);
  }

  onBallInteract(): boolean {
    if (this.cooldown > 0) return false;
    this.cooldown = this.cooldownSeconds;
    this.pulse = 1;
    return true;
  }

  getHeat(): 0 | 1 | 2 {
    return this.heat;
  }

  setHeat(heat: 0 | 1 | 2): void {
    this.heat = heat;
  }

  resetHeat(): void {
    this.heat = 0;
    this.cooldown = 0;
    this.pulse = 0;
  }

  getVisualState(): MechanicVisualState {
    return {
      id: this.id,
      type: this.type,
      x: this.collider.x,
      y: this.collider.y,
      radius: this.collider.radius,
      pulse: this.pulse,
      lit: this.heat > 0 || this.pulse > 0.1,
      charge: this.heat,
      maxCharge: 3,
    };
  }
}

export function createBuiltInMechanicRegistry(): MechanicRegistry {
  const registry = new MechanicRegistry();
  registry.register<BumperMechanicConfig>('bumper', (cfg) => new MushroomBumperMechanic(cfg));
  registry.register<SlingshotMechanicConfig>('slingshot', (cfg) => new SlingshotMechanic(cfg));
  registry.register<RolloverMechanicConfig>('rollover', (cfg) => new StarRolloverMechanic(cfg));
  registry.register<CaptureRingMechanicConfig>(
    'capture-ring',
    (cfg) => new CaptureRingMechanic(cfg),
  );
  registry.register<KickbackMechanicConfig>('kickback', (cfg) => new KickbackMechanic(cfg));
  registry.register<DropTargetMechanicConfig>('target', (cfg) => new DropTargetMechanic(cfg));
  registry.register<MyceliumRingMechanicConfig>(
    'mycelium-ring',
    (cfg) => new MyceliumRingMechanic(cfg),
  );
  registry.register<GuardPostMechanicConfig>('guard-post', (cfg) => new GuardPostMechanic(cfg));
  registry.register<PrismReflectorMechanicConfig>(
    'prism-reflector',
    (cfg) => new PrismReflectorMechanic(cfg),
  );
  registry.register<StarWheelMechanicConfig>('star-wheel', (cfg) => new StarWheelMechanic(cfg));
  registry.register<RuneGateMechanicConfig>('rune-gate', (cfg) => new RuneGateMechanic(cfg));
  registry.register<SpinnerMechanicConfig>('spinner', (cfg) => new SpinnerMechanic(cfg));
  registry.register<PressurePlateMechanicConfig>(
    'pressure-plate',
    (cfg) => new PressurePlateMechanic(cfg),
  );
  registry.register<BrazierMechanicConfig>('brazier', (cfg) => new BrazierMechanic(cfg));
  registry.register<SporeGeyserMechanicConfig>(
    'spore-geyser',
    (cfg) => new SporeGeyserMechanic(cfg),
  );
  registry.register<PrismTurretMechanicConfig>(
    'prism-turret',
    (cfg) => new PrismTurretMechanic(cfg),
  );
  registry.register<GravityWellMechanicConfig>(
    'gravity-well',
    (cfg) => new GravityWellMechanic(cfg),
  );
  registry.register<ForgeAnvilMechanicConfig>('forge-anvil', (cfg) => new ForgeAnvilMechanic(cfg));
  return registry;
}
