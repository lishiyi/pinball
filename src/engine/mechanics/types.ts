export type ColliderTag =
  | 'wall'
  | 'oneway-gate'
  | 'bumper'
  | 'slingshot'
  | 'enemy'
  | 'rollover'
  | 'boost'
  | 'capture-ring'
  | 'kickback'
  | 'target'
  | 'camp-hole'
  | 'mycelium-ring'
  | 'guard-post'
  | 'prism-reflector'
  | 'star-wheel'
  | 'rune-gate'
  | 'echo-bumper'
  | 'pickup-mote'
  | 'spinner'
  | 'pressure-plate'
  | 'curse-tile'
  | 'brazier'
  | 'dungeon-chest'
  | 'prism-turret'
  | 'gravity-well-core'
  | 'forge-anvil'
  | 'belfry-weakpoint'
  | 'belfry-fixture';

export interface CircleCollider {
  readonly kind: 'circle';
  readonly id: string;
  readonly tag: ColliderTag;
  x: number;
  y: number;
  radius: number;
  restitution: number;
  /** Minimum outgoing speed impulse applied on impact (e.g. mushroom bumpers). */
  kickSpeed?: number;
  isSensor?: boolean;
  active?: boolean;
}

export interface SegmentCollider {
  readonly kind: 'segment';
  readonly id: string;
  readonly tag: ColliderTag;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  restitution: number;
  /** Optional kick speed along the outward normal (e.g. slingshots). */
  kickSpeed?: number;
  /** If defined, blocks only collisions approaching from the side facing this unit normal. */
  oneWayNormalX?: number;
  oneWayNormalY?: number;
  isSensor?: boolean;
  active?: boolean;
}

export type PhysicsCollider = CircleCollider | SegmentCollider;

export interface BallInteractionContext {
  readonly colliderId: string;
  readonly ballId: number;
  readonly ballX: number;
  readonly ballY: number;
  readonly impactSpeed: number;
  readonly normalX: number;
  readonly normalY: number;
}

export interface TableMechanic {
  readonly id: string;
  readonly type: string;
  getColliders(): readonly PhysicsCollider[];
  update(dt: number): void;
  /** Returns true if the interaction actually triggered (passes cooldown/edge gating). */
  onBallInteract(ctx: BallInteractionContext): boolean;
  /** Visual state snapshot for the renderer (pulse intensity, lit state, etc.). */
  getVisualState(): MechanicVisualState;
  /** Optional M2.5c table Rank Lv.1-5 evolution hook. */
  onRankChange?(rankLevel: number): void;
}

export interface MechanicVisualState {
  readonly id: string;
  readonly type: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly pulse: number;
  readonly lit: boolean;
  readonly active?: boolean;
  readonly golden?: boolean;
  readonly label?: string;
  readonly points?: readonly { x: number; y: number }[];
  readonly charge?: number;
  readonly maxCharge?: number;
  readonly remainingFraction?: number;
  readonly angle?: number;
  readonly side?: 'left' | 'right';
  readonly pistonAnim?: number;
  readonly pistonBaseY?: number;
  readonly relightFlash?: number;
  readonly graceActive?: boolean;
  readonly onCooldown?: boolean;
  readonly spinVelocity?: number;
  readonly overdrive?: boolean;
  readonly bank?: string;
  readonly theme?: 'mycelium' | 'crystal' | 'vortex' | 'bellows';
  readonly deck?: 'upper' | 'lower';
  readonly outerRadius?: number;
  readonly phase?: 'charging' | 'erupting';
  readonly phaseProgress?: number;
  readonly dropped?: boolean;
}

export type MechanicFactory<TConfig = unknown> = (config: TConfig) => TableMechanic;

export class MechanicRegistry {
  private factories = new Map<string, MechanicFactory<never>>();

  register<TConfig>(type: string, factory: MechanicFactory<TConfig>): void {
    this.factories.set(type, factory as MechanicFactory<never>);
  }

  create<TConfig>(type: string, config: TConfig): TableMechanic {
    const factory = this.factories.get(type);
    if (!factory) {
      throw new Error(`Unknown table mechanic type: ${type}`);
    }
    return (factory as MechanicFactory<TConfig>)(config);
  }

  has(type: string): boolean {
    return this.factories.has(type);
  }
}
