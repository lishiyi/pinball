import type {
  MapNodeType,
  StageEnemySpawn,
  TableNumber,
  TableStageNumber,
} from '../../data/biomes';
import {
  type CreaturePassiveKind,
  type CreatureVectorShape,
  type ElementType,
  MAX_SKILL_LEVEL,
} from '../../data/creatures';
import type { SeededRng } from '../../game/prng';
import type { BotSkillProfile, BotTimerState } from '../autoFlipperBot';
import type { ActiveDeck, CameraMode, CameraState } from '../cameraController';
import type { CombatEventBus } from '../combatEvents';
import type { CombatPipeline, DamageBySourceStats, DamageSource } from '../combatPipeline';
import type { VaultState } from '../lockVault';
import type {
  BrazierMechanic,
  CaptureRingMechanic,
  DropTargetMechanic,
  ForgeAnvilMechanic,
  GravityWellMechanic,
  GuardPostMechanic,
  KickbackMechanic,
  KickbackSideState,
  MyceliumRingMechanic,
  PressurePlateMechanic,
  PrismReflectorMechanic,
  PrismTurretMechanic,
  RuneGateMechanic,
  SpinnerMechanic,
  SporeGeyserMechanic,
  StarRolloverMechanic,
  StarWheelMechanic,
} from '../mechanics/builtInMechanics';
import type { CircleCollider, TableMechanic } from '../mechanics/types';
import type { PhysicsWorld, ShotZone } from '../physics';
import type { TableLayout } from '../tableBuilder';
import type { UpperBallistaState } from '../upperBallista';
import type { DiverterState } from '../upperDiverter';
import type { UpperSaucerState } from '../upperSaucer';

export type { BotSkillProfile } from '../autoFlipperBot';
export type { DamageBySourceStats, DamageSource } from '../combatPipeline';

export type ControlMode = 'dual' | 'one-hand';
export type RoomMode = 'sandbox' | 'dungeon';
export type RoomStatus = 'playing' | 'victory' | 'defeat';

export type CoinSource = 'combatClear' | 'mechanic' | 'bonus';

export interface CoinBySourceStats {
  combatClear: number;
  mechanic: number;
  bonus: number;
}

export function createCoinBySourceStats(): CoinBySourceStats {
  return { combatClear: 0, mechanic: 0, bonus: 0 };
}

/** Last 30% of enemy charge bar is the red danger interrupt zone. */
export const DANGER_CHARGE_THRESHOLD = 0.7;

/** Ultimate rhythm & impact constants (low-frequency high-impact rework). */
export const ULT_COOLDOWN_SECONDS = 14.0;
export const ULT_CHARGE_LOCK_SECONDS = 3.0;
export const MULTIBALL_CHARGE_MULTIPLIER = 0.6;
export const MAX_ULT_CHARGE_RATE_BONUS = 0.6;
export const ULT_TACTICAL_COUNTER_MULT = 1.2;
export const ULT_BOSS_CHARGE_CUT = 0.55;
export const ULT_HITSTOP_SECONDS = 0.09;
export const RELIC_COMBO_ENERGY_MILESTONE = 10;
export const SPINNER_MAX_BASE_ENERGY_NORMAL = 6;
export const SPINNER_MAX_BASE_ENERGY_OVERDRIVE = 6;
export const EMPTY_DECK_FALLBACK_ENERGY = 4;
export const DMG_TABLE: DamageSource = 'tableMechanic';

/** Skill Shot tuning constants (manual launch only, 3.5s active span). */
export const SKILL_SHOT_WINDOW_SECONDS = 3.5;
export const SKILL_SHOT_FLASH_SECONDS = 1.2;
export const SKILL_SHOT_ENERGY = 10;
export const SKILL_SHOT_COINS = 3;
export const SKILL_SHOT_EXTRA_COINS = 3;
export const SKILL_SHOT_COMBO = 3;

/** Full-HP Camp Prep tuning constants (20s cooldown, 6s +20% ballDirect buff). */
export const CAMP_PREP_COOLDOWN_SECONDS = 20.0;
export const CAMP_PREP_BUFF_SECONDS = 6.0;
export const CAMP_PREP_DIRECT_DAMAGE_BONUS = 0.2;
export const CAMP_PREP_BUFF_COINS = 3;
export const CAMP_PREP_COOLDOWN_COINS = 1;

export interface SkillShotState {
  active: boolean;
  targetLaneIndex: 0 | 1 | 2;
  launched: boolean;
  windowTimer: number;
  flashTimer: number;
}

/** 5-slot central Dungeon Master Matrix -> 18s Wizard Mode constants. */
export const MASTER_BADGE_KEYS = ['ramp', 'vault', 'enchant', 'chest', 'counter'] as const;
export type MasterBadgeKey = (typeof MASTER_BADGE_KEYS)[number];
export const MASTER_BADGE_COMBO_REWARD = 2;
export const MASTER_BADGE_COIN_REWARD = 2;
export const MASTER_BADGE_ENERGY_REWARD = 3;
export const MASTER_COUNTER_FALLBACK_STEPS = 2;
export const WIZARD_MODE_DURATION_SECONDS = 18.0;
export const WIZARD_PRELUDE_SECONDS = 0.4;
export const WIZARD_SAVER_SECONDS = 6.0;
export const WIZARD_BALL_STAGGER_SECONDS = 0.3;
export const WIZARD_ENCHANT_MIN_SECONDS = 10.0;
export const WIZARD_DIRECT_DAMAGE_BONUS = 0.3;
export const WIZARD_MECHANIC_BONUS_COINS = 1;
export const WIZARD_FULL_BALL_COMPENSATION_COINS = 4;
export const WIZARD_MAX_BONUS_COINS = 15;
export const WIZARD_MAX_TOTAL_BALLS = 3;

export interface MasterMatrixBadges {
  ramp: boolean;
  vault: boolean;
  enchant: boolean;
  chest: boolean;
  counter: boolean;
}

export interface MasterMatrixState {
  badges: MasterMatrixBadges;
  counterSteps: number;
  wizardActive: boolean;
  wizardTimer: number;
  wizardPreludeTimer: number;
  wizardSaverTimer: number;
  wizardPending: boolean;
  wizardBonusCoinsEarned: number;
  wizardCompletions: number;
  pendingWizardBalls: number;
  wizardBallLaunchDelay: number;
  lastLitBadge: MasterBadgeKey | null;
  badgeFlashTimers: [number, number, number, number, number];
}

/** Scales ultimate stagger fraction across Lv.1 -> Lv.4 (+12% per level, capped at 0.95). */
export function getScaledSkillStagger(baseStagger: number, skillLevel: number): number {
  if (baseStagger <= 0) return 0;
  const clamped = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(skillLevel)));
  return Math.min(0.95, Number((baseStagger * (1 + (clamped - 1) * 0.12)).toFixed(3)));
}

export interface SimEnemy {
  readonly id: string;
  readonly creatureId: string;
  readonly name: string;
  readonly element: ElementType;
  readonly x: number;
  readonly y: number;
  readonly deck: ActiveDeck;
  readonly radius: number;
  maxHp: number;
  attackDamage: number;
  readonly capturable: boolean;
  readonly baseCaptureRate: number;
  readonly isElite: boolean;
  readonly isBoss: boolean;
  readonly isChest: boolean;
  readonly color: string;
  readonly accentColor: string;
  readonly shape: CreatureVectorShape;
  hp: number;
  alive: boolean;
  captured: boolean;
  broken: boolean;
  breakTimer: number;
  mercyBreakTriggered: boolean;
  mercyInvulnTimer: number;
  captureCooldown: number;
  captureShakeTimer: number;
  pendingCaptureSuccess: boolean;
  hitFlash: number;
  squash: number;
  /** Pure-visual 80ms directional squash/rebound timer (does not affect physics). */
  hitSquashTimer: number;
  /** Pure-visual incoming hit unit vector for directional squash & crescent flash. */
  hitDirX: number;
  hitDirY: number;
  /** Pure-visual 0.45s recoil wobble + orbiting stars timer on break/crit. */
  breakStunTimer: number;
  /** Pure-visual Boss charge-cut residual arc origin & 0.35s decay timer. */
  chargeCutFrom: number;
  chargeCutTimer: number;
  /** Pure-visual venom/burn hit ring timer & kind (0=none, 1=venom, 2=burn). */
  burnFlashTimer: number;
  burnFlashKind: 0 | 1 | 2;
  chargeProgress: number;
  chargeDuration: number;
  freezeTimer: number;
  freezeCooldown: number;
  moltenVulnerableTimer: number;
  hitCooldown: number;
  collider: CircleCollider;
}

export interface SquadMemberSim {
  readonly slotIndex: number;
  readonly role: 'leader' | 'support';
  readonly creatureId: string;
  readonly name: string;
  readonly element: ElementType;
  readonly color: string;
  readonly accentColor: string;
  readonly shape: CreatureVectorShape;
  readonly skillName: string;
  readonly passiveShortLabel: string;
  skillLevel: number;
  maxEnergy: number;
  energy: number;
}

export type UltBlockedReason = 'no-target-upper' | 'no-target-lower' | 'no-target';

export interface SupportPassiveState {
  readonly slotIndex: 1 | 2;
  readonly creatureId: string;
  readonly name: string;
  readonly element: ElementType;
  readonly color: string;
  readonly passiveId: string;
  readonly passiveName: string;
  readonly shortLabel: string;
  readonly kind: CreaturePassiveKind;
  level: number;
  effectiveValue: number;
  triggerEvery: number;
  comboAccumulator: number;
  cooldownTimer: number;
  procFlashTimer: number;
  procCount: number;
}

export interface LeaderUltimateHud {
  readonly creatureId: string;
  readonly name: string;
  readonly element: ElementType;
  readonly color: string;
  readonly accentColor: string;
  readonly skillName: string;
  readonly skillLevel: number;
  readonly energy: number;
  readonly maxEnergy: number;
  readonly ready: boolean;
  readonly energyFull: boolean;
  readonly cooldown: number;
  readonly cooldownMax: number;
  readonly hasValidTarget: boolean;
}

export interface SupportPassiveHud {
  readonly slotIndex: 1 | 2;
  readonly creatureId: string;
  readonly name: string;
  readonly element: ElementType;
  readonly color: string;
  readonly passiveName: string;
  readonly shortLabel: string;
  readonly kind: CreaturePassiveKind;
  readonly level: number;
  readonly procActive: boolean;
  readonly procFlashTimer: number;
}

export interface SquadMemberHud {
  readonly slotIndex: number;
  readonly role: 'leader' | 'support';
  readonly creatureId: string;
  readonly name: string;
  readonly element: ElementType;
  readonly color: string;
  readonly skillName: string;
  readonly passiveShortLabel: string;
  readonly skillLevel: number;
  readonly energy: number;
  readonly maxEnergy: number;
  readonly ready: boolean;
  readonly procActive: boolean;
}

export interface ActiveCaptureProjectile {
  readonly targetId: string;
  readonly startX: number;
  readonly startY: number;
  readonly endX: number;
  readonly endY: number;
  elapsed: number;
  readonly duration: number;
}

export interface RoomBattleConfig {
  readonly mode?: RoomMode;
  readonly tableNumber?: TableNumber;
  readonly stage?: TableStageNumber;
  /** Legacy M2 roomType compatibility (used only when `stage` is omitted). */
  readonly roomType?: Exclude<MapNodeType, 'bonfire'>;
  readonly floor?: number;
  readonly step?: number;
  readonly variantIndex?: number;
  readonly tableVariantBase?: number;
  readonly initialWaveCoinsEarned?: number;
  readonly initialChestBonusCoins?: number;
  readonly initialWavesCleared?: number;
  readonly squadIds?: readonly string[];
  readonly skillLevels?: Readonly<Record<string, number>>;
  readonly relicIds?: readonly string[];
  readonly unlockedCreatureIds?: readonly string[];
  readonly hp?: number;
  readonly maxHp?: number;
  readonly roomsClearedThisRun?: number;
  readonly waxMultiplier?: number;
  readonly creatureStars?: Readonly<Record<string, number>>;
  readonly campCaptureBonus?: number;
  readonly rankLevel?: number;
  readonly rankEnergy?: number;
  readonly tableBondStacks?: number;
  readonly carryMultiball?: boolean;
  readonly carryShieldSeconds?: number;
  readonly autoFlipperBot?: boolean;
  readonly botProfile?: BotSkillProfile;
  readonly wireframe?: boolean;
  readonly controlMode?: ControlMode;
  readonly cameraMode?: CameraMode;
  readonly disableBreezeNudge?: boolean;
}

export interface RoomHudSnapshot {
  hp: number;
  maxHp: number;
  combo: number;
  maxCombo: number;
  energy: number;
  wave: number;
  waveIndex: 0 | 1 | 2;
  wavesPerTable: number;
  waveTransitionTimer: number;
  waveBannerText: string;
  waveCoinsEarned: number;
  wavesCleared: number;
  tableNumber: TableNumber;
  stage: TableStageNumber;
  stageTargetTotal: number;
  stageTargetsRemaining: number;
  bossHpRatio: number | null;
  bossName: string | null;
  chestBonusCoins: number;
  campHoleHealedThisStage: boolean;
  chargingEnemyDeck: ActiveDeck | null;
  chargingEnemyProgress: number;
  chargingEnemyDanger: boolean;
  chargingEnemyOffscreen: boolean;
  chargingEnemyName: string | null;
  offscreenObjectiveDeck: ActiveDeck | null;
  teamDamageFlashSeq: number;
  lastDamageAmount: number;
  totalHits: number;
  enemiesRemaining: number;
  activeEnemyHp: number | null;
  inLaunchLane: boolean;
  atPlungerRest: boolean;
  plungerCharge: number;
  bubbleShieldActive: boolean;
  freeDrainSavesLeft: number;
  lastShotSpeed: number;
  lastShotZone: ShotZone;
  fps: number;
  substeps: number;
  drainCount: number;
  breezeCount: number;
  loopBreakCount: number;
  nudgeCount: number;
  nudgeCooldown: number;
  status: RoomStatus;
  captureRingActive: boolean;
  lockedCaptureTargetId: string | null;
  capturedCreatureIds: readonly string[];
  leaderUltimate: LeaderUltimateHud | null;
  ultCooldown: number;
  ultCooldownMax: number;
  supports: readonly SupportPassiveHud[];
  squad: readonly SquadMemberHud[];
  elapsedSeconds: number;
  damageTaken: number;
  worldHeight: number;
  viewportHeight: number;
  cameraY: number;
  activeDeck: ActiveDeck;
  cameraMode: CameraMode;
  skillShotLaneIndex: number;
  ballCount: number;
  upperBallCount: number;
  lowerBallCount: number;
  upperBallistaCaptured: boolean;
  upperEnemyChargingDanger: boolean;
  cameraManualOverrideDeck: ActiveDeck | null;
  rankLevel: number;
  rankEnergy: number;
  rankProgress: number;
  tableBondStacks: number;
  ballEnchantTimer: number;
  ballEnchantMaxDuration: number;
  ballEnchantKind: BallEnchantKind | null;
  litBraziers: number;
  totalBraziers: number;
  hasGhostBall: boolean;
  vaultLockedCount: 0 | 1 | 2;
  vaultGateOpen: boolean;
  vaultMultiballActive: boolean;
  vaultBallSaverTimer: number;
  masterBadgesLit: number;
  wizardModeActive: boolean;
  wizardModeTimer: number;
  wizardSaverTimer: number;
  wizardCompletions: number;
  lowerLaunchDiverterActive: boolean;
  singleScreen?: boolean;
  belfryPhase?: 1 | 2 | 3;
  belfryPhaseHp?: number;
  belfryPhaseMaxHp?: number;
  belfryPhaseGhostHp?: number;
  belfryPhaseRefillProgress?: number;
}

export interface LowerLaunchDiverterState {
  /** Automatically true ONLY when upperAliveCount === 0 && lowerAliveCount > 0. */
  active: boolean;
  /** Smooth 0 (retracted flush against divider wall) -> 1 (extended across launch lane) flap animation. */
  flapAnim: number;
  /** One-way spring wire gate kick animation (1 -> 0 decay on lower-deck exit). */
  gateKickAnim: number;
}

export type BallEnchantKind =
  'venom-fire' | 'frost-prism' | 'starfall' | 'molten-hammer' | 'chrono-stasis';

export type BelfryPhaseFixtureKind = 'sawtooth_post' | 'astral_obelisk';

export interface BelfryPhaseFixture {
  readonly id: string;
  readonly kind: BelfryPhaseFixtureKind;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly baseKickSpeed: number;
  readonly collider: CircleCollider;
  emergeProgress: number;
  pulse: number;
  hitCooldown: number;
  overchargeActive: boolean;
  overchargeTimer: number;
}

export interface BelfryDestroyedFixture {
  readonly id: string;
  readonly kind: 'bumper' | 'divider' | 'sawtooth_post' | 'saucer_shell';
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly destroyedInPhase: 2 | 3;
  shatterAge: number;
}

export interface BelfryBossState {
  phase: 1 | 2 | 3;
  phaseHp: number;
  phaseMaxHp: number;
  phaseGhostHp: number;
  phaseGhostDelayTimer: number;
  phaseRefillProgress: number;
  phaseBreakFlashTimer: number;
  phaseInvulnTimer: number;
  phaseCutsceneTimer: number;
  phaseCutsceneDuration: number;
  phaseCutsceneFromPhase: 1 | 2;
  phaseCutsceneToPhase: 2 | 3;
  phaseCutsceneFastForwarded: boolean;
  phaseResumeSlowMoTimer: number;
  armorBreakResonanceTimer: number;
  weakpointTimer: number;
  readonly weakpointMaxDuration: number;
  readonly weakpointPos: { readonly x: number; readonly y: number };
  readonly weakpointRadius: number;
  weakpointCollider: CircleCollider | null;
  gearAngle: number;
  pendulumPhase: number;
  pendulumDeflectActive: boolean;
  chronoStasisHitCount: number;
  p3DualBallTriggered: boolean;
  p3DualBallTriggerCount: number;
  p3RedMoonBuffTimer: number;
  bumperResonanceHits: number;
  bumperResonanceTriggers: number;
  clockworkDirectBuffTimer: number;
  chestRespawnTimer: number;
  p2GuardSpawnTimer: number;
  p2GuardSideToggle: 0 | 1;
  phaseFixtures: BelfryPhaseFixture[];
  destroyedFixtures: BelfryDestroyedFixture[];
  p2SawtoothCycleTimer: number;
  p2SawtoothSideToggle: 0 | 1;
  p2SawtoothOverchargeCount: number;
  p2SawtoothInterruptCount: number;
  p3EclipseSqueezeIntensity: number;
  p3AltarOvercharged: boolean;
  dropBankClears: number;
  standupBankClears: number;
  chestUnseals: number;
  rolloverClears: number;
  spawnCounter: number;
}

export interface SimCurseTile {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly deck: ActiveDeck;
  readonly casterId: string;
  ttl: number;
  readonly maxTtl: number;
  dispelled: boolean;
  readonly collider: CircleCollider;
}

export interface SimDungeonChest {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  locks: number;
  readonly maxLocks: number;
  hitCooldown: number;
  pulse: number;
  readonly collider: CircleCollider;
}

export type ArcProjectileStyle =
  'spore' | 'crystal-shard' | 'star-meteor' | 'curse-counter' | 'molten-slag' | 'belfry-chime';

export interface ActiveArcProjectile {
  readonly startX: number;
  readonly startY: number;
  readonly ctrlX: number;
  readonly ctrlY: number;
  readonly endX: number;
  readonly endY: number;
  readonly style: ArcProjectileStyle;
  elapsed: number;
  readonly duration: number;
}

export interface ActiveResonanceWave {
  readonly x: number;
  readonly y: number;
  readonly maxRadius: number;
  readonly color: string;
  readonly accentColor: string;
  elapsed: number;
  readonly duration: number;
}

export interface ActiveFrostArc {
  readonly points: readonly { readonly x: number; readonly y: number }[];
  elapsed: number;
  readonly duration: number;
}

export interface SimEchoBumper {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly maxHits: number;
  hits: number;
  ttl: number;
  readonly maxTtl: number;
  hitCooldown: number;
  pulse: number;
  readonly noUltEnergy?: boolean;
  readonly collider: CircleCollider;
}

export interface SimPickupMote {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly visualRadius: number;
  ttl: number;
  readonly maxTtl: number;
  readonly phase: number;
  collected: boolean;
  readonly noUltEnergy?: boolean;
  readonly collider: CircleCollider;
}

export type ComboShotTargetKind = 'left-orbit' | 'right-orbit' | 'center-pad';

export interface ComboShotTargetState {
  target: ComboShotTargetKind | null;
  timer: number;
  maxTimer: number;
  chainCount: number;
}

export const CAPTURE_WINDOW_DURATION = 9.0;
export const CAPTURE_WINDOW_RADIUS = 26;
export const CAPTURE_WINDOW_MAX_PER_TABLE = 2;
export const CAPTURE_WINDOW_UPPER_POS = { x: 166, y: 210 } as const;
export const CAPTURE_WINDOW_LOWER_POS = { x: 166, y: 945 } as const;
export const CAPTURE_WINDOW_COMBO_BONUS = 2;
export const CAPTURE_WINDOW_COINS_BONUS = 3;
export const CAPTURE_WINDOW_CAPTURED_ANIM_SECONDS = 0.8;

export interface SimCaptureWindow {
  active: boolean;
  timer: number;
  maxDuration: number;
  deck: ActiveDeck;
  pos: { x: number; y: number };
  radius: number;
  triggeredCountThisTable: number;
  justCapturedAnim: number;
  lastCapturedPos: { x: number; y: number };
  lastCapturedCreatureId: string | null;
}

export interface RoomSimulation extends BotTimerState {
  readonly mode: RoomMode;
  readonly tableNumber: TableNumber;
  readonly singleScreen: boolean;
  stage: TableStageNumber;
  stageTargetTotal: number;
  readonly continuousWaves: boolean;
  readonly tableVariantBase: number;
  waveIndex: 0 | 1 | 2;
  waveTransitionTimer: number;
  waveBannerText: string;
  pendingWaveSpawns: readonly StageEnemySpawn[];
  waveCoinsEarned: number;
  wavesCleared: number;
  readonly roomType: Exclude<MapNodeType, 'bonfire'>;
  readonly floor: number;
  readonly roomsClearedThisRun: number;
  readonly layout: TableLayout;
  readonly world: PhysicsWorld;
  readonly camera: CameraState;
  readonly eventBus: CombatEventBus;
  readonly pipeline: CombatPipeline;
  readonly combatRng: SeededRng;
  readonly mechanics: readonly TableMechanic[];
  readonly rollovers: readonly StarRolloverMechanic[];
  readonly kickbacks: readonly KickbackMechanic[];
  readonly kickbackState: {
    readonly left: KickbackSideState;
    readonly right: KickbackSideState;
  };
  readonly dropTargets: readonly DropTargetMechanic[];
  readonly spinners: readonly SpinnerMechanic[];
  readonly pressurePlates: readonly PressurePlateMechanic[];
  readonly braziers: readonly BrazierMechanic[];
  readonly sporeGeyser: SporeGeyserMechanic | null;
  readonly prismTurret: PrismTurretMechanic | null;
  readonly gravityWell: GravityWellMechanic | null;
  readonly forgeAnvil: ForgeAnvilMechanic | null;
  readonly captureRing: CaptureRingMechanic | null;
  readonly myceliumRing: MyceliumRingMechanic | null;
  readonly guardPost: GuardPostMechanic | null;
  readonly prismReflectors: readonly PrismReflectorMechanic[];
  readonly starWheel: StarWheelMechanic | null;
  readonly runeGates: readonly RuneGateMechanic[];
  readonly mechanicByColliderId: ReadonlyMap<string, TableMechanic>;
  readonly enemies: SimEnemy[];
  readonly enemyById: Map<string, SimEnemy>;
  readonly echoBumpers: SimEchoBumper[];
  readonly echoBumperById: Map<string, SimEchoBumper>;
  readonly pickupMotes: SimPickupMote[];
  readonly pickupMoteById: Map<string, SimPickupMote>;
  readonly curseTiles: SimCurseTile[];
  readonly curseTileById: Map<string, SimCurseTile>;
  curseSpawnCounter: number;
  lastCurseSpawnTime: { upper: number; lower: number };
  ballEnchantTimer: number;
  ballEnchantMaxDuration: number;
  ballEnchantKind: BallEnchantKind | null;
  forgeAnvilHeat: 0 | 1 | 2;
  temperedBallTimer: number;
  bellowsBoostTimer: number;
  guardPostCounterCooldown: number;
  moltenHammerHitCount: number;
  belfryBoss: BelfryBossState | null;
  rampComboCount: number;
  rampComboTimer: number;
  rampSurgeTimer: number;
  rampSurgeBonus: number;
  rampCompletions: number;
  /** Brief ~220ms flash timer for the twin gantry pillar LEDs on successful ramp entry. */
  rampEntryFlashTimer: number;
  vaultState: VaultState | null;
  vaultSurgeTimer: number;
  vaultSurgeBonus: number;
  readonly diverter: DiverterState | null;
  readonly lowerLaunchDiverter: LowerLaunchDiverterState;
  readonly upperBallista: UpperBallistaState | null;
  upperBallistaPostFireTimer: number;
  cameraManualOverrideDeck: ActiveDeck | null;
  cameraManualOverrideTimer: number;
  readonly upperSaucer: UpperSaucerState | null;
  divertedStrikeTimer: number;
  divertedStrikeBoost: number;
  readonly masterMatrix: MasterMatrixState;
  dungeonChest: SimDungeonChest | null;
  dungeonChestSpawnedThisStage: boolean;
  dungeonChestSpawnDelay: number;
  dungeonChestCounter: number;
  captureWindow: SimCaptureWindow;
  readonly arcProjectiles: ActiveArcProjectile[];
  readonly resonanceWaves: ActiveResonanceWave[];
  readonly frostArcs: ActiveFrostArc[];
  echoSpawnCounter: number;
  bossEchoMilestones: number;
  overdriveTimer: number;
  overdriveMaxDuration: number;
  upperTargetGuideSide: 'upper-left' | 'upper-right' | null;
  comboShotTarget: ComboShotTargetState;
  lastSpinnerTriggerTime: { left: number; right: number };
  readonly squad: SquadMemberSim[];
  readonly supportPassives: SupportPassiveState[];
  readonly unlockedSet: Set<string>;
  readonly capturedCreatureIds: string[];
  readonly waxMultiplier: number;
  readonly creatureStars: Readonly<Record<string, number>>;
  baseAtk: number;
  readonly leaderElement: ElementType;
  readonly leaderColor: string;
  readonly leaderAccentColor: string;
  starChargeMult: number;
  supportUltChargeMult: number;
  supportBreakPowerBonus: number;
  synergyBallDirectBonus: number;
  synergyCoinBonus: number;
  synergyUltChargeBonus: number;
  readonly campCaptureBonus: number;
  rankLevel: number;
  rankEnergy: number;
  rankEnergyFraction: number;
  rank5MultiballTriggered: boolean;
  tableBondStacks: number;
  viewportHeight: number;
  autoFlipperBot: boolean;
  botProfile: BotSkillProfile;
  wasLeaderUltReady: boolean;
  ultCooldownTimer: number;
  readonly ultCooldownMax: number;
  ultChargeLockTimer: number;
  ultHitstopTimer: number;
  lastUltBlockedReason: UltBlockedReason | null;
  relicComboEnergyAccumulator: number;
  railBoostTimer: number;
  wireframe: boolean;
  controlMode: ControlMode;
  status: RoomStatus;
  hp: number;
  maxHp: number;
  damageTaken: number;
  readonly damageBySource: DamageBySourceStats;
  readonly coinBySource: CoinBySourceStats;
  chestBonusCoins: number;
  sustainOverflowCoins: number;
  campHoleHealedThisStage: boolean;
  /** Remaining cooldown (seconds) before full-HP Camp Prep can trigger again (default 20s). */
  campPrepCooldown: number;
  /** Remaining duration (seconds) of Camp Prep +20% ballDirect damage buff (default 6s). */
  campPrepBuffTimer: number;
  teamDamageFlashSeq: number;
  lastDamageAmount: number;
  elapsedSeconds: number;
  freeDrainSavesLeft: number;
  combo: number;
  maxCombo: number;
  /** Mirrors leader / sandbox energy [0..100] for M1 compatibility. */
  energy: number;
  wave: number;
  totalHits: number;
  activeEnemyIndex: number;
  lockedCaptureTargetId: string | null;
  isSteppingPhysics: boolean;
  readonly pendingDynamicColliderRemovals: Set<string>;
  captureProjectile: ActiveCaptureProjectile | null;
  bossSummonCounter: number;
  waveRespawnTimer: number;
  skillShot: SkillShotState;
  skillShotLaneIndex: number;
  skillShotReady: boolean;
  prevMainBallAtPlungerRest: boolean;
  prevLeftPressed: boolean;
  prevRightPressed: boolean;
  ballInReturnRailIds: Set<number>;
  railArcCooldown: number;
  prevBallDeck: ActiveDeck;
  safeDropEmitted: boolean;
  ballTrail: { x: number; y: number }[];
  ballTrails: Map<number, { x: number; y: number }[]>;
  fpsEstimate: number;
}
