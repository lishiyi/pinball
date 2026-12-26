import {
  CAMP_HOLE_FIRST_ENERGY,
  CAMP_HOLE_HEAL_HP,
  CAMP_HOLE_REPEAT_ENERGY,
  CHEST_BONUS_COINS,
  CHEST_BONUS_ENERGY,
  CHEST_SHIELD_SECONDS,
  DRAIN_DAMAGE_HP,
  getExpeditionTable,
  HP_PER_HALF_HEART,
  HP_PER_HEART,
  type MapNodeType,
  roundToHalfHeart,
  type StageEnemySpawn,
  type TableNumber,
  type TableStageNumber,
  WAVE_CLEAR_HEAL_HP,
  WAVE_TRANSITION_DURATION,
  WAVES_PER_TABLE,
} from '../data/biomes';
import {
  type CreaturePassiveKind,
  type CreatureVectorShape,
  type ElementType,
  getCreature,
  getCreatureStarLevel,
  getPassiveEffectiveValue,
  getPassiveFirstDrainMitigation,
  getPassiveMaxRankBallDmgBonus,
  getPassiveMechBonusEnergy,
  getPassiveTriggerEvery,
  getScaledSkillEnergyCost,
  getScaledSkillPowerMult,
  hasStarElementBonus,
  MAX_SKILL_LEVEL,
  MECH_SYNERGY_COOLDOWN_SECONDS,
  MECH_SYNERGY_EMPTY_DECK_ENERGY,
  STAR_ELEMENT_ENERGY_BONUS,
} from '../data/creatures';
import {
  buildFloor1Encounter,
  buildTableStageEncounter,
  type RoomEnemySpawn,
} from '../data/encounters';
import type { TableHeightOption } from '../game/debugProbe';
import { deriveStageSeed } from '../game/expeditionPlan';
import { createSeededRng, type SeededRng } from '../game/prng';
import {
  type BotSkillProfile,
  type BotTimerState,
  computeAutoFlipperInput,
} from './autoFlipperBot';
import {
  type ActiveDeck,
  type CameraMode,
  type CameraState,
  createCameraState,
  DECK_SPLIT_Y,
  updateCameraState,
} from './cameraController';
import {
  CAPTURE_FAIL_COOLDOWN,
  CAPTURE_RING_BASE_COOLDOWN,
  CAPTURE_SHAKE_DURATION,
  computeCaptureRate,
  evaluateMercyBreak,
  MERCY_BREAK_DURATION,
  MERCY_INVULN_DURATION,
  selectCaptureTarget,
} from './captureSystem';
import { CombatEventBus } from './combatEvents';
import {
  CombatPipeline,
  createDamageBySourceStats,
  type DamageBySourceStats,
  type DamageSource,
  getSquadBaseAttack,
  recordDamageBySource,
} from './combatPipeline';
import type { ElevatedRampDef } from './elevatedRamp';
import {
  type BrazierMechanic,
  type CaptureRingMechanic,
  createBuiltInMechanicRegistry,
  type DropTargetMechanic,
  type ForgeAnvilMechanic,
  type GravityWellMechanic,
  type GuardPostMechanic,
  type KickbackMechanic,
  MushroomBumperMechanic,
  type MyceliumRingMechanic,
  type PressurePlateMechanic,
  type PrismReflectorMechanic,
  type PrismTurretMechanic,
  type RuneGateMechanic,
  type SpinnerMechanic,
  type SporeGeyserMechanic,
  StarRolloverMechanic,
  StarWheelMechanic,
} from './mechanics/builtInMechanics';
import type { CircleCollider, PhysicsCollider, TableMechanic } from './mechanics/types';
import {
  advancePhysicsFrame,
  applyTableNudge,
  type BallState,
  clearBallRampState,
  createPhysicsWorld,
  type FlipperInput,
  grantBottomShield,
  MAX_BALL_SPEED,
  type PhysicsWorld,
  resetBallToLaunchLane,
  type ShotZone,
  SUB_DT,
  spawnExtraBall,
} from './physics';
import {
  computeRankLevelFromEnergy,
  getRankChargeMultiplier,
  getRankDmgMultiplier,
  getRankProgressFraction,
  getTableBondMultiplier,
  LOWER_BUMPER_BASE_ENERGY,
  MAX_ACTIVE_BALLS,
  MAX_RANK_LEVEL,
  MAX_TABLE_BOND_STACKS,
  MULTIBALL_OVERFLOW_ENERGY,
  MULTIBALL_SHIELD_SECONDS,
  RANK_ENERGY_REWARDS,
  RANK_KICKBACK_ARC_LEVEL,
  RANK_MAX_DMG_LEVEL,
  RANK_RAIL_ARC_DAMAGE_MULT,
  UPPER_BUMPER_BASE_ENERGY,
  UPPER_BUMPER_GOLDEN_ENERGY,
} from './rankSystem';
import { buildTwinDeckTableLayout, type TableLayout } from './tableBuilder';
import { clamp } from './vector';

export type { BotSkillProfile } from './autoFlipperBot';
export type { DamageBySourceStats, DamageSource } from './combatPipeline';

export type ControlMode = 'dual' | 'one-hand';
export type RoomMode = 'sandbox' | 'dungeon';
export type RoomStatus = 'playing' | 'victory' | 'defeat';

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
const DMG_TABLE: DamageSource = 'tableMechanic';

/** Scales ultimate stagger fraction across Lv.1 -> Lv.4 (+12% per level, capped at 0.95). */
export function getScaledSkillStagger(baseStagger: number, skillLevel: number): number {
  if (baseStagger <= 0) return 0;
  const clamped = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(skillLevel)));
  return Math.min(0.95, Number((baseStagger * (1 + (clamped - 1) * 0.12)).toFixed(3)));
}

/** Scales ultimate heal HP in strict 5-HP (0.5 heart) increments per level (+5 HP per level). */
export function getScaledSkillHealHp(baseHeal: number, skillLevel: number): number {
  if (baseHeal <= 0) return 0;
  const clamped = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(skillLevel)));
  return roundToHalfHeart(baseHeal + (clamped - 1) * HP_PER_HALF_HEART, HP_PER_HALF_HEART);
}

/** Scales ultimate bottom bubble shield duration across Lv.1 -> Lv.4 (+20% per level). */
export function getScaledSkillShieldDuration(baseDuration: number, skillLevel: number): number {
  if (baseDuration <= 0) return 0;
  const clamped = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(skillLevel)));
  return Number((baseDuration * (1 + (clamped - 1) * 0.2)).toFixed(2));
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
  readonly maxHp: number;
  readonly attackDamage: number;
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
  readonly skillLevel: number;
  readonly maxEnergy: number;
  energy: number;
}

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
  readonly level: number;
  readonly effectiveValue: number;
  readonly triggerEvery: number;
  readonly cooldown: number;
  readonly bonusEnergy: number;
  readonly firstDrainMitigationHp: number;
  comboAccumulator: number;
  cooldownTimer: number;
  procFlashTimer: number;
  firstDrainShieldAvailable: boolean;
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
}

export type BallEnchantKind = 'venom-fire' | 'frost-prism' | 'starfall' | 'molten-hammer';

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
  'spore' | 'crystal-shard' | 'star-meteor' | 'curse-counter' | 'molten-slag';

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

export interface RoomSimulation extends BotTimerState {
  readonly mode: RoomMode;
  readonly tableNumber: TableNumber;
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
  readonly dropTargets: readonly DropTargetMechanic[];
  readonly spinners: readonly SpinnerMechanic[];
  readonly pressurePlates: readonly PressurePlateMechanic[];
  readonly braziers: readonly BrazierMechanic[];
  readonly sporeGeyser: SporeGeyserMechanic | null;
  readonly prismTurret: PrismTurretMechanic | null;
  readonly gravityWell: GravityWellMechanic | null;
  readonly forgeAnvil: ForgeAnvilMechanic | null;
  readonly captureRing: CaptureRingMechanic;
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
  rampComboCount: number;
  rampComboTimer: number;
  rampSurgeTimer: number;
  rampSurgeBonus: number;
  rampCompletions: number;
  dungeonChest: SimDungeonChest | null;
  dungeonChestSpawnedThisStage: boolean;
  dungeonChestSpawnDelay: number;
  dungeonChestCounter: number;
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
  supportRankMult: number;
  supportMaxRankBallDmgBonus: number;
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
  relicComboEnergyAccumulator: number;
  railBoostTimer: number;
  wireframe: boolean;
  controlMode: ControlMode;
  status: RoomStatus;
  hp: number;
  maxHp: number;
  damageTaken: number;
  readonly damageBySource: DamageBySourceStats;
  chestBonusCoins: number;
  campHoleHealedThisStage: boolean;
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
  skillShotLaneIndex: number;
  skillShotReady: boolean;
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

function buildEnemyFromStageSpawn(spawn: StageEnemySpawn, index: number): SimEnemy {
  const cfg = getCreature(spawn.creatureId);
  const id = `enemy-${index}-${spawn.creatureId}`;
  const collider: CircleCollider = {
    kind: 'circle',
    id,
    tag: 'enemy',
    x: spawn.x,
    y: spawn.y,
    radius: spawn.radius,
    restitution: 0.9,
    kickSpeed: 380,
    active: true,
  };

  return {
    id,
    creatureId: spawn.creatureId,
    name: spawn.customName ?? cfg.name,
    element: cfg.element,
    x: spawn.x,
    y: spawn.y,
    deck: spawn.deck,
    radius: spawn.radius,
    maxHp: spawn.maxHp,
    attackDamage: spawn.attackDamage,
    capturable: spawn.capturable,
    baseCaptureRate: cfg.baseCaptureRate,
    isElite: Boolean(spawn.isElite),
    isBoss: Boolean(spawn.isBoss),
    isChest: Boolean(spawn.isChest),
    color: spawn.isChest ? '#ffbe55' : cfg.color,
    accentColor: spawn.isChest ? '#fff8ec' : cfg.accentColor,
    shape: spawn.isChest ? 'chest' : cfg.shape,
    hp: spawn.maxHp,
    alive: true,
    captured: false,
    broken: false,
    breakTimer: 0,
    mercyBreakTriggered: false,
    mercyInvulnTimer: 0,
    captureCooldown: 0,
    captureShakeTimer: 0,
    pendingCaptureSuccess: false,
    hitFlash: 0,
    squash: 0,
    chargeProgress: 0,
    chargeDuration: spawn.chargeDuration,
    freezeTimer: 0,
    freezeCooldown: 0,
    moltenVulnerableTimer: 0,
    hitCooldown: 0,
    collider,
  };
}

function buildEnemyFromLegacySpawn(
  spawn: RoomEnemySpawn,
  index: number,
  layout: TableLayout,
): SimEnemy {
  const cfg = getCreature(spawn.creatureId);
  const y = layout.isTwinDeck
    ? spawn.yRatio <= 0.3
      ? 148
      : 404
    : Math.round(layout.height * spawn.yRatio);
  const x = layout.isTwinDeck
    ? spawn.yRatio <= 0.3
      ? layout.playfieldCenterX
      : spawn.x < layout.playfieldCenterX
        ? 82
        : 250
    : spawn.x;
  return buildEnemyFromStageSpawn(
    {
      creatureId: spawn.creatureId,
      x,
      y,
      deck: y < DECK_SPLIT_Y ? 'upper' : 'lower',
      radius: spawn.radius,
      maxHp: spawn.maxHp,
      attackDamage: spawn.attackDamage,
      chargeDuration: spawn.chargeDuration,
      capturable: spawn.isChest ? false : cfg.capturable,
      isElite: spawn.isElite,
      isBoss: spawn.isBoss,
      isChest: spawn.isChest,
      customName: spawn.customName,
    },
    index,
  );
}

function createSandboxEnemies(layout: TableLayout): SimEnemy[] {
  const mapping: readonly { creatureId: string; capturable: boolean }[] = [
    { creatureId: 'coal_dragon', capturable: true },
    { creatureId: 'slime_drop', capturable: true },
    { creatureId: 'shroom_calf', capturable: false },
  ];
  return layout.enemyAnchors.map((anchor, index) => {
    const info = mapping[index] ?? { creatureId: 'slime_drop', capturable: true };
    const cfg = getCreature(info.creatureId);
    const collider: CircleCollider = {
      kind: 'circle',
      id: anchor.id,
      tag: 'enemy',
      x: anchor.x,
      y: anchor.y,
      radius: anchor.radius,
      restitution: 0.9,
      kickSpeed: 380,
      active: true,
    };

    return {
      id: anchor.id,
      creatureId: info.creatureId,
      name: anchor.name,
      element: cfg.element,
      x: anchor.x,
      y: anchor.y,
      deck: anchor.y < DECK_SPLIT_Y ? 'upper' : 'lower',
      radius: anchor.radius,
      maxHp: anchor.maxHp,
      attackDamage: 5,
      capturable: info.capturable,
      baseCaptureRate: cfg.baseCaptureRate,
      isElite: false,
      isBoss: false,
      isChest: false,
      color: anchor.color,
      accentColor: anchor.accentColor,
      shape: cfg.shape,
      hp: anchor.maxHp,
      alive: true,
      captured: false,
      broken: false,
      breakTimer: 0,
      mercyBreakTriggered: false,
      mercyInvulnTimer: 0,
      captureCooldown: 0,
      captureShakeTimer: 0,
      pendingCaptureSuccess: false,
      hitFlash: 0,
      squash: 0,
      chargeProgress: 0,
      chargeDuration: 9.5 + index * 0.7,
      freezeTimer: 0,
      freezeCooldown: 0,
      moltenVulnerableTimer: 0,
      hitCooldown: 0,
      collider,
    };
  });
}

export function createRoomSimulation(
  viewportHeight: TableHeightOption,
  seed = 1337,
  options?: RoomBattleConfig,
): RoomSimulation {
  const mode: RoomMode = options?.mode ?? 'sandbox';
  const tableNumber: TableNumber = options?.tableNumber ?? ((options?.floor ?? 1) as TableNumber);
  const stage: TableStageNumber =
    options?.stage ?? (options?.roomType === 'boss' ? 3 : options?.roomType === 'elite' ? 2 : 1);
  const roomType = options?.roomType ?? (stage === 3 ? 'boss' : stage === 2 ? 'elite' : 'normal');
  const floor = options?.floor ?? tableNumber;
  const step = options?.step ?? stage;
  const layout = buildTwinDeckTableLayout(tableNumber);
  const registry = createBuiltInMechanicRegistry();

  const mechanics: TableMechanic[] = [];
  for (const cfg of layout.bumpers) {
    mechanics.push(registry.create('bumper', cfg));
  }
  for (const cfg of layout.slingshots) {
    mechanics.push(registry.create('slingshot', cfg));
  }
  const rollovers: StarRolloverMechanic[] = [];
  for (const cfg of layout.rollovers) {
    const rollover = registry.create('rollover', cfg) as StarRolloverMechanic;
    mechanics.push(rollover);
    rollovers.push(rollover);
  }
  const kickbacks: KickbackMechanic[] = [];
  for (const cfg of layout.kickbacks) {
    const kb = registry.create('kickback', cfg) as KickbackMechanic;
    mechanics.push(kb);
    kickbacks.push(kb);
  }
  const dropTargets: DropTargetMechanic[] = [];
  for (const cfg of layout.dropTargets) {
    const target = registry.create('target', cfg) as DropTargetMechanic;
    mechanics.push(target);
    dropTargets.push(target);
  }
  const captureRing = registry.create('capture-ring', layout.captureRing) as CaptureRingMechanic;
  mechanics.push(captureRing);
  const myceliumRing = layout.myceliumRing
    ? (registry.create('mycelium-ring', layout.myceliumRing) as MyceliumRingMechanic)
    : null;
  if (myceliumRing) mechanics.push(myceliumRing);
  const guardPost = layout.guardPost
    ? (registry.create('guard-post', layout.guardPost) as GuardPostMechanic)
    : null;
  if (guardPost) mechanics.push(guardPost);
  const prismReflectors: PrismReflectorMechanic[] = [];
  for (const cfg of layout.prismReflectors ?? []) {
    const prism = registry.create('prism-reflector', cfg) as PrismReflectorMechanic;
    mechanics.push(prism);
    prismReflectors.push(prism);
  }
  const starWheel = layout.starWheel
    ? (registry.create('star-wheel', layout.starWheel) as StarWheelMechanic)
    : null;
  if (starWheel) mechanics.push(starWheel);
  const runeGates: RuneGateMechanic[] = [];
  for (const cfg of layout.runeGates ?? []) {
    const gate = registry.create('rune-gate', cfg) as RuneGateMechanic;
    mechanics.push(gate);
    runeGates.push(gate);
  }
  const spinners: SpinnerMechanic[] = [];
  for (const cfg of layout.spinners ?? []) {
    const spinner = registry.create('spinner', cfg) as SpinnerMechanic;
    mechanics.push(spinner);
    spinners.push(spinner);
  }
  const pressurePlates: PressurePlateMechanic[] = [];
  for (const cfg of layout.pressurePlates ?? []) {
    const plate = registry.create('pressure-plate', cfg) as PressurePlateMechanic;
    mechanics.push(plate);
    pressurePlates.push(plate);
  }
  const braziers: BrazierMechanic[] = [];
  for (const cfg of layout.braziers ?? []) {
    const brazier = registry.create('brazier', cfg) as BrazierMechanic;
    mechanics.push(brazier);
    braziers.push(brazier);
  }
  const sporeGeyser = layout.sporeGeyser
    ? (registry.create('spore-geyser', layout.sporeGeyser) as SporeGeyserMechanic)
    : null;
  if (sporeGeyser) mechanics.push(sporeGeyser);
  const prismTurret = layout.prismTurret
    ? (registry.create('prism-turret', layout.prismTurret) as PrismTurretMechanic)
    : null;
  if (prismTurret) mechanics.push(prismTurret);
  const gravityWell = layout.gravityWell
    ? (registry.create('gravity-well', layout.gravityWell) as GravityWellMechanic)
    : null;
  if (gravityWell) mechanics.push(gravityWell);
  const forgeAnvil = layout.forgeAnvil
    ? (registry.create('forge-anvil', layout.forgeAnvil) as ForgeAnvilMechanic)
    : null;
  if (forgeAnvil) mechanics.push(forgeAnvil);

  const enemies =
    mode === 'dungeon'
      ? options?.stage !== undefined
        ? buildTableStageEncounter(tableNumber, stage, options?.variantIndex ?? seed).map(
            (spawn, idx) => buildEnemyFromStageSpawn(spawn, idx),
          )
        : buildFloor1Encounter(roomType, step, options?.variantIndex ?? seed).map((spawn, idx) =>
            buildEnemyFromLegacySpawn(spawn, idx, layout),
          )
      : createSandboxEnemies(layout);

  const stageTargetTotal = stage === 3 && mode === 'dungeon' ? 1 : enemies.length;

  const dynamicColliders: PhysicsCollider[] = [];
  const mechanicByColliderId = new Map<string, TableMechanic>();
  for (const mech of mechanics) {
    for (const col of mech.getColliders()) {
      dynamicColliders.push(col);
      mechanicByColliderId.set(col.id, mech);
    }
  }
  const enemyById = new Map<string, SimEnemy>();
  for (const enemy of enemies) {
    dynamicColliders.push(enemy.collider);
    enemyById.set(enemy.id, enemy);
  }

  const squadIds =
    options?.squadIds && options.squadIds.length > 0 ? options.squadIds.slice(0, 3) : ['ember_fox'];
  const skillLevels = options?.skillLevels ?? {};
  const squad: SquadMemberSim[] = squadIds.map((creatureId, slotIndex) => {
    const cfg = getCreature(creatureId);
    const skillLevel = Math.max(1, Math.min(4, skillLevels[creatureId] ?? 1));
    return {
      slotIndex,
      role: slotIndex === 0 ? 'leader' : 'support',
      creatureId,
      name: cfg.name,
      element: cfg.element,
      color: cfg.color,
      accentColor: cfg.accentColor,
      shape: cfg.shape,
      skillName: cfg.skill.name,
      passiveShortLabel: cfg.passive.shortLabel,
      skillLevel,
      maxEnergy: getScaledSkillEnergyCost(cfg.maxEnergy, skillLevel),
      energy: 0,
    };
  });
  const supportPassives: SupportPassiveState[] = [];
  for (let i = 1; i < squad.length; i += 1) {
    const member = squad[i]!;
    supportPassives.push(
      buildSupportPassiveState(i as 1 | 2, member.creatureId, member.skillLevel),
    );
  }
  const initialPassiveBonuses = computeSupportPassiveAggregates(supportPassives);

  const leaderCfg = getCreature(squadIds[0] ?? 'ember_fox');
  const pipeline = new CombatPipeline(options?.relicIds ?? []);
  const world = createPhysicsWorld(layout, seed, dynamicColliders, {
    disableBreezeNudge: options?.disableBreezeNudge,
  });

  const initialRankEnergy = Math.max(0, Math.floor(options?.rankEnergy ?? 0));
  const initialRankLevel = Math.max(
    1,
    Math.min(MAX_RANK_LEVEL, options?.rankLevel ?? computeRankLevelFromEnergy(initialRankEnergy)),
  );
  for (const mech of mechanics) {
    mech.onRankChange?.(initialRankLevel);
  }

  const initialBondStacks = Math.max(
    0,
    Math.min(MAX_TABLE_BOND_STACKS, Math.floor(options?.tableBondStacks ?? 0)),
  );
  const waxMultiplier = options?.waxMultiplier ?? 1;

  const startShield = Math.max(
    pipeline.relicSummary.startShieldSeconds,
    options?.carryShieldSeconds ?? 0,
    options?.carryMultiball ? MULTIBALL_SHIELD_SECONDS : 0,
  );
  if (startShield > 0) {
    grantBottomShield(world, startShield);
  }

  const cameraMode: CameraMode = options?.cameraMode ?? 'discrete-640';
  const camera = createCameraState(layout.worldHeight, viewportHeight, cameraMode);

  // Carryover active 2-ball Multiball from the previous stage of the same table
  if (options?.carryMultiball) {
    world.ball.x = 128;
    world.ball.y = 286;
    world.ball.vx = -150;
    world.ball.vy = -220;
    world.ball.inLaunchLane = false;
    world.ball.atPlungerRest = false;
    spawnExtraBall(world, 204, 286, 150, -220, Math.max(startShield, MULTIBALL_SHIELD_SECONDS));
    updateCameraState(camera, world.balls, 0);
  }

  const eventBus = new CombatEventBus(128);
  const combatRng = createSeededRng(deriveStageSeed(seed, tableNumber, stage, 'combat'));
  const maxHp = Math.max(HP_PER_HEART, roundToHalfHeart(options?.maxHp ?? 100, HP_PER_HEART));
  const rawHp = options?.hp ?? maxHp;
  const startHp = rawHp <= 0 ? 0 : Math.min(maxHp, roundToHalfHeart(rawHp, HP_PER_HALF_HEART));

  const continuousWaves =
    mode === 'dungeon' && (options?.stage !== undefined || options?.roomType === undefined);
  const tableVariantBase = options?.tableVariantBase ?? options?.variantIndex ?? seed;
  const initialWaveIndex = (stage - 1) as 0 | 1 | 2;
  const initialWaveCoinsEarned = Math.max(0, Math.floor(options?.initialWaveCoinsEarned ?? 0));
  const initialChestBonusCoins = Math.max(0, Math.floor(options?.initialChestBonusCoins ?? 0));
  const initialWavesCleared = Math.max(0, Math.floor(options?.initialWavesCleared ?? 0));

  return {
    mode,
    tableNumber,
    stage,
    stageTargetTotal,
    continuousWaves,
    tableVariantBase,
    waveIndex: initialWaveIndex,
    waveTransitionTimer: 0,
    waveBannerText: '',
    pendingWaveSpawns: [],
    waveCoinsEarned: initialWaveCoinsEarned,
    wavesCleared: initialWavesCleared,
    roomType,
    floor,
    roomsClearedThisRun: options?.roomsClearedThisRun ?? Math.max(0, stage - 1),
    layout,
    world,
    camera,
    eventBus,
    pipeline,
    combatRng,
    mechanics,
    rollovers,
    kickbacks,
    dropTargets,
    spinners,
    pressurePlates,
    braziers,
    sporeGeyser,
    prismTurret,
    gravityWell,
    forgeAnvil,
    captureRing,
    myceliumRing,
    guardPost,
    prismReflectors,
    starWheel,
    runeGates,
    mechanicByColliderId,
    enemies,
    enemyById,
    echoBumpers: [],
    echoBumperById: new Map<string, SimEchoBumper>(),
    pickupMotes: [],
    pickupMoteById: new Map<string, SimPickupMote>(),
    curseTiles: [],
    curseTileById: new Map<string, SimCurseTile>(),
    curseSpawnCounter: 0,
    lastCurseSpawnTime: { upper: -999, lower: -999 },
    ballEnchantTimer: 0,
    ballEnchantMaxDuration: 10,
    ballEnchantKind: null,
    forgeAnvilHeat: 0,
    temperedBallTimer: 0,
    bellowsBoostTimer: 0,
    guardPostCounterCooldown: 0,
    moltenHammerHitCount: 0,
    rampComboCount: 0,
    rampComboTimer: 0,
    rampSurgeTimer: 0,
    rampSurgeBonus: 0,
    rampCompletions: 0,
    dungeonChest: null,
    dungeonChestSpawnedThisStage: false,
    dungeonChestSpawnDelay: 3.0,
    dungeonChestCounter: 0,
    arcProjectiles: [],
    resonanceWaves: [],
    frostArcs: [],
    echoSpawnCounter: 0,
    bossEchoMilestones: 0,
    overdriveTimer: 0,
    overdriveMaxDuration: 8,
    upperTargetGuideSide: null,
    comboShotTarget: {
      target: null,
      timer: 0,
      maxTimer: 5,
      chainCount: 0,
    },
    lastSpinnerTriggerTime: { left: -10, right: -10 },
    squad,
    supportPassives,
    unlockedSet: new Set(options?.unlockedCreatureIds ?? squadIds),
    capturedCreatureIds: [],
    waxMultiplier,
    creatureStars: options?.creatureStars ?? {},
    baseAtk: getSquadBaseAttack(
      squadIds,
      waxMultiplier * getTableBondMultiplier(initialBondStacks),
      options?.creatureStars,
    ),
    leaderElement: leaderCfg.element,
    leaderColor: leaderCfg.color,
    leaderAccentColor: leaderCfg.accentColor,
    starChargeMult: hasStarElementBonus(squadIds) ? STAR_ELEMENT_ENERGY_BONUS : 1,
    supportUltChargeMult: initialPassiveBonuses.ultChargeMult,
    supportBreakPowerBonus: initialPassiveBonuses.breakPowerBonus,
    supportRankMult: initialPassiveBonuses.rankMult,
    supportMaxRankBallDmgBonus: initialPassiveBonuses.maxRankBallDmgBonus,
    campCaptureBonus: options?.campCaptureBonus ?? 0,
    rankLevel: initialRankLevel,
    rankEnergy: initialRankEnergy,
    rankEnergyFraction: 0,
    rank5MultiballTriggered: initialRankLevel >= RANK_MAX_DMG_LEVEL,
    tableBondStacks: initialBondStacks,
    viewportHeight,
    autoFlipperBot: options?.autoFlipperBot ?? false,
    botProfile: options?.botProfile ?? 'skilled',
    wasLeaderUltReady: false,
    ultCooldownTimer: 0,
    ultCooldownMax: ULT_COOLDOWN_SECONDS,
    ultChargeLockTimer: 0,
    ultHitstopTimer: 0,
    relicComboEnergyAccumulator: 0,
    railBoostTimer: 0,
    wireframe: options?.wireframe ?? false,
    controlMode: options?.controlMode ?? 'dual',
    status: 'playing',
    hp: startHp,
    maxHp,
    damageTaken: 0,
    damageBySource: createDamageBySourceStats(),
    chestBonusCoins: initialChestBonusCoins,
    campHoleHealedThisStage: false,
    teamDamageFlashSeq: 0,
    lastDamageAmount: 0,
    elapsedSeconds: 0,
    freeDrainSavesLeft: pipeline.relicSummary.freeDrainSavesPerStage,
    combo: 0,
    maxCombo: 0,
    energy: 0,
    wave: stage,
    totalHits: 0,
    activeEnemyIndex: 0,
    lockedCaptureTargetId: null,
    isSteppingPhysics: false,
    pendingDynamicColliderRemovals: new Set<string>(),
    captureProjectile: null,
    bossSummonCounter: 0,
    waveRespawnTimer: 0,
    skillShotLaneIndex: 1,
    skillShotReady: true,
    prevLeftPressed: false,
    prevRightPressed: false,
    ballInReturnRailIds: new Set<number>(),
    railArcCooldown: 0,
    prevBallDeck: options?.carryMultiball ? 'upper' : 'lower',
    safeDropEmitted: false,
    ballTrail: [],
    ballTrails: new Map<number, { x: number; y: number }[]>(),
    fpsEstimate: 60,
    botLeftHoldTimer: 0,
    botRightHoldTimer: 0,
    botLeftCooldown: 0,
    botRightCooldown: 0,
    botMissSkipLeft: 0,
    botMissSkipRight: 0,
  };
}

export const createTableSimulation = createRoomSimulation;

function getDefaultArcStyle(tableNumber: TableNumber): ArcProjectileStyle {
  if (tableNumber === 2) return 'crystal-shard';
  if (tableNumber === 3) return 'star-meteor';
  if (tableNumber === 4) return 'molten-slag';
  return 'spore';
}

function getTableThemeRippleColors(tableNumber: TableNumber): { color: string; accent: string } {
  if (tableNumber === 2) return { color: '#6ec8ff', accent: '#ff99c8' };
  if (tableNumber === 3) return { color: '#c490ff', accent: '#ffdf7a' };
  if (tableNumber === 4) return { color: '#ff8c2e', accent: '#ffd166' };
  return { color: '#5bd1a4', accent: '#ffbe55' };
}

function spawnArcProjectile(
  sim: RoomSimulation,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  style: ArcProjectileStyle = getDefaultArcStyle(sim.tableNumber),
  duration = 0.23,
  curveSign?: -1 | 1,
): void {
  const dx = endX - startX;
  const dy = endY - startY;
  const dist = Math.hypot(dx, dy);
  const nx = dist > 1e-3 ? -dy / dist : 0;
  const ny = dist > 1e-3 ? dx / dist : -1;
  const sign: -1 | 1 = curveSign ?? (sim.arcProjectiles.length % 2 === 0 ? 1 : -1);
  const archOffset = clamp(dist * 0.28, 22, 58) * sign;
  const ctrlX = (startX + endX) * 0.5 + nx * archOffset;
  const ctrlY = (startY + endY) * 0.5 + ny * archOffset;
  sim.arcProjectiles.push({
    startX,
    startY,
    ctrlX,
    ctrlY,
    endX,
    endY,
    style,
    elapsed: 0,
    duration,
  });
}

function spawnResonanceWave(
  sim: RoomSimulation,
  x: number,
  y: number,
  maxRadius: number,
  color: string,
  accentColor: string,
  duration = 0.34,
): void {
  sim.resonanceWaves.push({
    x,
    y,
    maxRadius,
    color,
    accentColor,
    elapsed: 0,
    duration,
  });
}

function spawnFrostArc(
  sim: RoomSimulation,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
): void {
  const dx = endX - startX;
  const dy = endY - startY;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / dist;
  const ny = dx / dist;
  const segments = 5;
  const points: { x: number; y: number }[] = [{ x: startX, y: startY }];
  for (let i = 1; i < segments; i += 1) {
    const t = i / segments;
    const jitter = (i % 2 === 0 ? 1 : -1) * (8 + sim.combatRng.next() * 7);
    points.push({
      x: startX + dx * t + nx * jitter,
      y: startY + dy * t + ny * jitter,
    });
  }
  points.push({ x: endX, y: endY });
  sim.frostArcs.push({
    points,
    elapsed: 0,
    duration: 0.18,
  });
}

function buildSupportPassiveState(
  slotIndex: 1 | 2,
  creatureId: string,
  level: number,
): SupportPassiveState {
  const cfg = getCreature(creatureId);
  const p = cfg.passive;
  const clampedLevel = Math.max(1, Math.min(4, Math.floor(level)));
  const firstDrainMitigationHp = getPassiveFirstDrainMitigation(p, clampedLevel);
  return {
    slotIndex,
    creatureId,
    name: cfg.name,
    element: cfg.element,
    color: cfg.color,
    passiveId: p.id,
    passiveName: p.name,
    shortLabel: p.shortLabel,
    kind: p.kind,
    level: clampedLevel,
    effectiveValue: getPassiveEffectiveValue(p, clampedLevel),
    triggerEvery: getPassiveTriggerEvery(p, clampedLevel),
    cooldown: p.cooldown ?? MECH_SYNERGY_COOLDOWN_SECONDS,
    bonusEnergy: getPassiveMechBonusEnergy(p, clampedLevel),
    firstDrainMitigationHp,
    comboAccumulator: 0,
    cooldownTimer: 0,
    procFlashTimer: 0,
    firstDrainShieldAvailable: p.kind === 'heart_sustain' && firstDrainMitigationHp > 0,
    procCount: 0,
  };
}

function computeSupportPassiveAggregates(passives: readonly SupportPassiveState[]): {
  ultChargeMult: number;
  breakPowerBonus: number;
  rankMult: number;
  maxRankBallDmgBonus: number;
} {
  const ultBoosts: number[] = [];
  let breakPowerBonus = 0;
  let rankBonus = 0;
  let maxRankBallDmgBonus = 0;
  for (let i = 0; i < passives.length; i += 1) {
    const p = passives[i]!;
    if (p.kind === 'ult_charge_boost') {
      ultBoosts.push(p.effectiveValue);
    } else if (p.kind === 'break_power') {
      breakPowerBonus += p.effectiveValue;
    } else if (p.kind === 'coin_rank_boost') {
      rankBonus += p.effectiveValue;
      maxRankBallDmgBonus += getPassiveMaxRankBallDmgBonus(
        getCreature(p.creatureId).passive,
        p.level,
      );
    }
  }
  ultBoosts.sort((a, b) => b - a);
  let ultBonus = 0;
  for (let i = 0; i < ultBoosts.length; i += 1) {
    ultBonus += i === 0 ? ultBoosts[i]! : ultBoosts[i]! * 0.5;
  }
  return {
    ultChargeMult: 1 + ultBonus,
    breakPowerBonus,
    rankMult: 1 + rankBonus,
    maxRankBallDmgBonus,
  };
}

function recomputeSquadStats(sim: RoomSimulation): void {
  const ids = sim.squad.map((m) => m.creatureId);
  sim.baseAtk = getSquadBaseAttack(
    ids,
    sim.waxMultiplier * getTableBondMultiplier(sim.tableBondStacks),
    sim.creatureStars,
  );
  sim.starChargeMult = hasStarElementBonus(ids) ? STAR_ELEMENT_ENERGY_BONUS : 1;
  const agg = computeSupportPassiveAggregates(sim.supportPassives);
  sim.supportUltChargeMult = agg.ultChargeMult;
  sim.supportBreakPowerBonus = agg.breakPowerBonus;
  sim.supportRankMult = agg.rankMult;
  sim.supportMaxRankBallDmgBonus = agg.maxRankBallDmgBonus;
}

function deckFromY(y: number): ActiveDeck {
  return y < DECK_SPLIT_Y ? 'upper' : 'lower';
}

interface AddComboOptions {
  readonly grantRelicEnergy?: boolean;
  readonly deck?: ActiveDeck;
}

function addCombo(sim: RoomSimulation, delta: number, options?: AddComboOptions): void {
  if (delta <= 0) return;
  sim.combo += delta;
  sim.maxCombo = Math.max(sim.maxCombo, sim.combo);

  if (sim.status !== 'playing') return;
  const grantRelicEnergy = options?.grantRelicEnergy ?? true;
  if (grantRelicEnergy && sim.pipeline.relicSummary.extraEnergyOnCombo > 0) {
    sim.relicComboEnergyAccumulator += delta;
    while (sim.relicComboEnergyAccumulator >= RELIC_COMBO_ENERGY_MILESTONE) {
      sim.relicComboEnergyAccumulator -= RELIC_COMBO_ENERGY_MILESTONE;
      addSquadEnergy(sim, sim.pipeline.relicSummary.extraEnergyOnCombo);
    }
  }

  const comboDeck = options?.deck ?? sim.camera.activeDeck;
  for (let i = 0; i < sim.supportPassives.length; i += 1) {
    const p = sim.supportPassives[i]!;
    if (p.kind !== 'combo_bolt') continue;
    p.comboAccumulator += delta;
    while (p.comboAccumulator >= p.triggerEvery && sim.status === 'playing') {
      p.comboAccumulator -= p.triggerEvery;
      const target = findPriorityAliveEnemy(sim, comboDeck);
      p.procFlashTimer = 0.7;
      p.procCount += 1;
      const originX = p.slotIndex === 1 ? 64 : sim.layout.width - 64;
      const originY = comboDeck === 'upper' ? 560 : 1200;
      if (!target) {
        addSquadEnergy(sim, 2);
        sim.eventBus.push('passive-proc', originX, originY, 0, p.slotIndex, p.creatureId);
        break;
      }
      const dmg = Math.max(
        1,
        Math.round(sim.baseAtk * p.effectiveValue * getRankDmgMultiplier(sim.rankLevel)),
      );
      spawnArcProjectile(
        sim,
        originX,
        originY,
        target.x,
        target.y,
        getDefaultArcStyle(sim.tableNumber),
        0.24,
        p.slotIndex === 1 ? -1 : 1,
      );
      interruptOrStaggerEnemy(sim, target, 0.15, true, false);
      applyEnemyDamage(sim, target, dmg, true, 'assistComboBolt');
      sim.eventBus.push('passive-proc', target.x, target.y, dmg, p.slotIndex, p.creatureId);
    }
  }
}

function triggerMechSynergyPassives(sim: RoomSimulation, originX: number, originY: number): void {
  if (sim.status !== 'playing') return;
  const triggerDeck = deckFromY(originY);
  for (let i = 0; i < sim.supportPassives.length; i += 1) {
    const p = sim.supportPassives[i]!;
    if (p.kind !== 'mech_synergy' || p.cooldownTimer > 0) continue;
    p.cooldownTimer = p.cooldown;
    p.procFlashTimer = 0.7;
    p.procCount += 1;

    // Single-effect split (no double-dipping damage + energy):
    // - Same-deck alive target: fire 1 lightweight pulse (no ult energy)
    // - Empty deck: grant +2 leader ult energy only (respecting 3s lock, 0.6x multiball, 1.6x cap)
    const target = findPriorityAliveEnemy(sim, triggerDeck);
    let dmg = 0;
    if (target) {
      dmg = Math.max(
        1,
        Math.round(sim.baseAtk * p.effectiveValue * getRankDmgMultiplier(sim.rankLevel)),
      );
      spawnArcProjectile(
        sim,
        originX,
        originY,
        target.x,
        target.y,
        getDefaultArcStyle(sim.tableNumber),
        0.23,
      );
      interruptOrStaggerEnemy(sim, target, 0.15, true, false);
      applyEnemyDamage(sim, target, dmg, false, 'assistMechSynergy');
    } else {
      const energyGain = p.bonusEnergy > 0 ? p.bonusEnergy : MECH_SYNERGY_EMPTY_DECK_ENERGY;
      addSquadEnergy(sim, energyGain);
    }
    sim.eventBus.push(
      'passive-proc',
      target ? target.x : originX,
      target ? target.y : originY,
      dmg,
      p.slotIndex,
      p.creatureId,
    );
  }
}

function findNextAliveEnemyIndex(enemies: readonly SimEnemy[], startAfter: number): number {
  const len = enemies.length;
  for (let offset = 1; offset <= len; offset += 1) {
    const idx = (startAfter + offset) % len;
    if (enemies[idx]?.alive) return idx;
  }
  return -1;
}

/**
 * Returns the set of decks ('upper' | 'lower') currently occupied by live in-play balls
 * (excluding respawning balls and balls still inside the launch lane).
 */
export function getActiveBallDecks(sim: RoomSimulation): Set<ActiveDeck> {
  const decks = new Set<ActiveDeck>();
  for (let i = 0; i < sim.world.balls.length; i += 1) {
    const b = sim.world.balls[i]!;
    if (b.respawnTimer <= 0 && !b.inLaunchLane) {
      decks.add(b.y < DECK_SPLIT_Y ? 'upper' : 'lower');
    }
  }
  return decks;
}

/**
 * Finds the next alive, non-broken enemy residing on one of `activeBallDecks`.
 * When multiball occupies both decks simultaneously, prioritizes `preferredDeck` (camera.activeDeck).
 */
function findNextEligibleEnemyIndexOnDecks(
  enemies: readonly SimEnemy[],
  startAfter: number,
  activeBallDecks: ReadonlySet<ActiveDeck>,
  preferredDeck: ActiveDeck,
): number {
  const len = enemies.length;
  if (len === 0 || activeBallDecks.size === 0) return -1;

  if (activeBallDecks.size > 1) {
    for (let offset = 1; offset <= len; offset += 1) {
      const idx = (startAfter + offset) % len;
      const e = enemies[idx];
      if (e?.alive && !e.broken && e.deck === preferredDeck) {
        return idx;
      }
    }
  }

  for (let offset = 1; offset <= len; offset += 1) {
    const idx = (startAfter + offset) % len;
    const e = enemies[idx];
    if (e?.alive && !e.broken && activeBallDecks.has(e.deck)) {
      return idx;
    }
  }
  return -1;
}

function syncLeaderUltReadyCue(sim: RoomSimulation): void {
  const leader = sim.squad[0];
  if (!leader) return;
  const isReadyNow = leader.energy >= leader.maxEnergy && sim.ultCooldownTimer <= 0;
  if (isReadyNow && !sim.wasLeaderUltReady) {
    sim.wasLeaderUltReady = true;
    sim.eventBus.push(
      'skill-ready',
      sim.layout.playfieldCenterX,
      sim.camera.cameraY + sim.camera.viewportHeight * 0.52,
      100,
      0,
      leader.creatureId,
    );
  } else if (!isReadyNow) {
    sim.wasLeaderUltReady = false;
  }
}

/**
 * Computes the effective Leader ultimate charge efficiency using additive stacking
 * (Star element + support `ult_charge_boost` + Rank bonus) hard-capped at +60% (1.6x).
 */
export function getEffectiveUltChargeMultiplier(sim: RoomSimulation): number {
  const starBonus = Math.max(0, sim.starChargeMult - 1);
  const supportBonus = Math.max(0, sim.supportUltChargeMult - 1);
  const rankBonus = Math.max(0, getRankChargeMultiplier(sim.rankLevel) - 1);
  const totalBonus = Math.min(MAX_ULT_CHARGE_RATE_BONUS, starBonus + supportBonus + rankBonus);
  return 1 + totalBonus;
}

/**
 * Concentrates all battle energy into the single Leader Ultimate gauge (squad[0]),
 * scaled by additive capped charge efficiency (<= 1.6x) and multiball 0.6x dampening.
 * Blocked during the 3s post-cast charge lock (`ultChargeLockTimer > 0`).
 * Emits a one-shot `'skill-ready'` cue when full AND off cooldown.
 */
function addSquadEnergy(sim: RoomSimulation, baseGain: number): void {
  if (baseGain <= 0 || sim.ultChargeLockTimer > 0) return;
  const leader = sim.squad[0];
  if (!leader) {
    sim.energy = 0;
    return;
  }
  const multiballScale = sim.world.balls.length > 1 ? MULTIBALL_CHARGE_MULTIPLIER : 1;
  const gain = baseGain * getEffectiveUltChargeMultiplier(sim) * multiballScale;
  leader.energy = Math.min(leader.maxEnergy, leader.energy + gain);
  sim.energy = Math.min(100, Math.floor((leader.energy / leader.maxEnergy) * 100));
  syncLeaderUltReadyCue(sim);

  // Briefly flash ult_charge_boost support badges on significant charge gains (throttled)
  if (baseGain >= 4 && sim.supportUltChargeMult > 1) {
    for (let i = 0; i < sim.supportPassives.length; i += 1) {
      const p = sim.supportPassives[i]!;
      if (p.kind === 'ult_charge_boost' && p.cooldownTimer <= 0) {
        p.procFlashTimer = 0.7;
        p.cooldownTimer = 2.0;
        p.procCount += 1;
      }
    }
  }
}

/**
 * Triggers 2-ball Multiball from the specified playfield position (never entering launch lane).
 * Enforces the global MAX_ACTIVE_BALLS (2) hard cap: if already at 2 balls, refreshes the 8s
 * bottom shield and pulses +25 leader ultimate energy instead.
 */
export function triggerMultiball(
  sim: RoomSimulation,
  spawnX: number,
  spawnY: number,
  source: 'chest' | 'rank5' = 'chest',
): boolean {
  if (sim.world.balls.length >= MAX_ACTIVE_BALLS) {
    grantBottomShield(sim.world, MULTIBALL_SHIELD_SECONDS);
    addSquadEnergy(sim, MULTIBALL_OVERFLOW_ENERGY);
    sim.eventBus.push(
      'multiball-overflow',
      spawnX,
      spawnY,
      MULTIBALL_OVERFLOW_ENERGY,
      MULTIBALL_SHIELD_SECONDS,
      source,
    );
    return false;
  }

  const dir = sim.combatRng.next() < 0.5 ? -1 : 1;
  const vx = dir * sim.combatRng.range(160, 260);
  const vy = -sim.combatRng.range(520, 680);
  const spawned = spawnExtraBall(sim.world, spawnX, spawnY, vx, vy, MULTIBALL_SHIELD_SECONDS);
  if (!spawned) return false;

  sim.eventBus.push(
    'multiball-start',
    spawnX,
    spawnY,
    sim.world.balls.length,
    MULTIBALL_SHIELD_SECONDS,
    source,
  );
  return true;
}

/**
 * Adds table Rank energy (scaled by support `coin_rank_boost` passives) and triggers
 * Rank Lv.2 -> Lv.5 mechanic evolutions without ever resetting on ball drain.
 */
export function addTableRankEnergy(sim: RoomSimulation, amount: number): void {
  if (amount <= 0 || sim.status !== 'playing') return;
  const exactGain = sim.supportRankMult > 1 ? amount * sim.supportRankMult : amount;
  const total = sim.rankEnergyFraction + exactGain;
  const wholeGain = Math.floor(total + 1e-9);
  sim.rankEnergyFraction = Math.max(0, total - wholeGain);
  if (wholeGain > 0) {
    sim.rankEnergy += wholeGain;
  }
  if (sim.supportRankMult > 1 && amount >= 5) {
    for (let i = 0; i < sim.supportPassives.length; i += 1) {
      const p = sim.supportPassives[i]!;
      if (p.kind === 'coin_rank_boost' && p.cooldownTimer <= 0) {
        p.procFlashTimer = 0.7;
        p.cooldownTimer = 2.0;
        p.procCount += 1;
      }
    }
  }
  const nextLevel = computeRankLevelFromEnergy(sim.rankEnergy);
  if (nextLevel <= sim.rankLevel) return;

  for (let lv = sim.rankLevel + 1; lv <= nextLevel; lv += 1) {
    sim.rankLevel = lv;
    for (const mech of sim.mechanics) {
      mech.onRankChange?.(lv);
    }
    sim.eventBus.push(
      'rank-up',
      sim.layout.playfieldCenterX,
      sim.camera.cameraY + sim.camera.viewportHeight * 0.35,
      lv,
      sim.rankEnergy,
      'rank',
    );

    if (lv >= RANK_MAX_DMG_LEVEL && !sim.rank5MultiballTriggered) {
      sim.rank5MultiballTriggered = true;
      // Upper-deck core spout (166, 278): verified zero-overlap clear point
      triggerMultiball(sim, sim.layout.playfieldCenterX, 278, 'rank5');
    }
  }
}

function applyTeamDamage(sim: RoomSimulation, amount: number): void {
  if (amount <= 0 || sim.status !== 'playing') return;
  sim.damageTaken += amount;
  sim.teamDamageFlashSeq += 1;
  sim.lastDamageAmount = amount;
  if (sim.mode === 'sandbox') {
    sim.hp = Math.max(10, sim.hp - amount);
    return;
  }
  sim.hp = Math.max(0, sim.hp - amount);
  if (sim.hp <= 0) {
    sim.status = 'defeat';
    sim.eventBus.push('room-failed', sim.layout.playfieldCenterX, sim.layout.height * 0.5, 0);
  }
}

const MAX_ECHO_BUMPERS = 4;
const MAX_PICKUP_MOTES = 10;
const ECHO_BUMPER_RADIUS = 12;
const ECHO_BUMPER_KICK_SPEED = 415;
const ECHO_BUMPER_MAX_HITS = 3;
const ECHO_BUMPER_TTL = 10;
const ECHO_BUMPER_HIT_COOLDOWN = 0.12;
const PICKUP_MOTE_SENSOR_RADIUS = 10;
const PICKUP_MOTE_VISUAL_RADIUS = 6;
const PICKUP_MOTE_TTL = 8;

const ECHO_BUMPER_MIN_CLEARANCE = 28;

function flushPendingDynamicColliderRemovals(sim: RoomSimulation): void {
  if (sim.pendingDynamicColliderRemovals.size === 0) return;
  const cols = sim.world.dynamicColliders;
  for (let i = cols.length - 1; i >= 0; i -= 1) {
    if (sim.pendingDynamicColliderRemovals.has(cols[i]!.id)) {
      cols.splice(i, 1);
    }
  }
  sim.pendingDynamicColliderRemovals.clear();
}

function removeDynamicCollider(sim: RoomSimulation, colliderId: string): void {
  const cols = sim.world.dynamicColliders;
  for (let i = cols.length - 1; i >= 0; i -= 1) {
    if (cols[i]!.id === colliderId) {
      cols[i]!.active = false;
      if (sim.isSteppingPhysics) {
        sim.pendingDynamicColliderRemovals.add(colliderId);
      } else {
        cols.splice(i, 1);
      }
      return;
    }
  }
}

function removeEchoBumper(sim: RoomSimulation, id: string): void {
  const idx = sim.echoBumpers.findIndex((e) => e.id === id);
  if (idx >= 0) {
    const [removed] = sim.echoBumpers.splice(idx, 1);
    if (removed) {
      removed.collider.active = false;
      removeDynamicCollider(sim, removed.collider.id);
    }
  }
  sim.echoBumperById.delete(id);
}

function removePickupMote(sim: RoomSimulation, id: string): void {
  const idx = sim.pickupMotes.findIndex((m) => m.id === id);
  if (idx >= 0) {
    const [removed] = sim.pickupMotes.splice(idx, 1);
    if (removed) {
      removed.collected = true;
      removed.collider.active = false;
      removeDynamicCollider(sim, removed.collider.id);
    }
  }
  sim.pickupMoteById.delete(id);
}

function clearCurseTiles(sim: RoomSimulation): void {
  while (sim.curseTiles.length > 0) {
    const curse = sim.curseTiles.pop()!;
    curse.dispelled = true;
    curse.collider.active = false;
    removeDynamicCollider(sim, curse.collider.id);
  }
  sim.curseTileById.clear();
}

/**
 * Safely clears all temporary aftermath entities (Echo Bumpers, Pickup Motes, arc projectiles,
 * resonance waves, frost arcs, overdrive, and cross-shot chains) on stage/table finish or room reset.
 */
export function clearDynamicAftermath(sim: RoomSimulation): void {
  while (sim.echoBumpers.length > 0) {
    const echo = sim.echoBumpers.pop()!;
    echo.collider.active = false;
    removeDynamicCollider(sim, echo.collider.id);
  }
  sim.echoBumperById.clear();

  while (sim.pickupMotes.length > 0) {
    const mote = sim.pickupMotes.pop()!;
    mote.collected = true;
    mote.collider.active = false;
    removeDynamicCollider(sim, mote.collider.id);
  }
  sim.pickupMoteById.clear();

  clearCurseTiles(sim);

  if (sim.dungeonChest) {
    sim.dungeonChest.collider.active = false;
    removeDynamicCollider(sim, sim.dungeonChest.collider.id);
    sim.dungeonChest = null;
  }

  // Clear temporary ghost balls cleanly on stage reset / wave reset
  for (let i = sim.world.balls.length - 1; i >= 0; i -= 1) {
    const b = sim.world.balls[i]!;
    if (b.isGhost) {
      if (sim.world.balls.length > 1) {
        sim.world.balls.splice(i, 1);
      } else {
        b.isGhost = false;
        b.ghostTtl = 0;
      }
    }
  }
  if (sim.world.balls.length > 0) {
    sim.world.ball = sim.world.balls[0]!;
  }
  for (let i = 0; i < sim.world.balls.length; i += 1) {
    clearBallRampState(sim.world.balls[i]!);
  }

  sim.arcProjectiles.length = 0;
  sim.resonanceWaves.length = 0;
  sim.frostArcs.length = 0;
  sim.railBoostTimer = 0;
  sim.forgeAnvilHeat = 0;
  sim.forgeAnvil?.resetHeat();
  sim.temperedBallTimer = 0;
  sim.bellowsBoostTimer = 0;
  sim.guardPostCounterCooldown = 0;
  sim.moltenHammerHitCount = 0;
  sim.rampComboCount = 0;
  sim.rampComboTimer = 0;
  sim.rampSurgeTimer = 0;
  sim.rampSurgeBonus = 0;
  for (const enemy of sim.enemies) {
    enemy.moltenVulnerableTimer = 0;
  }
  sim.overdriveTimer = 0;
  sim.upperTargetGuideSide = null;
  sim.myceliumRing?.setChargeStep(1);
  for (const sp of sim.spinners) {
    sp.overdriveMult = 1;
    sp.resetSpin();
  }
  sim.comboShotTarget = {
    target: null,
    timer: 0,
    maxTimer: 5,
    chainCount: 0,
  };
}

const CURSE_TILE_RADIUS = 22;
const CURSE_TILE_DURATION = 8;
const CURSE_TILE_SPAWN_COOLDOWN = 10;
const BALL_ENCHANT_DURATION = 10;
const DUNGEON_CHEST_RADIUS = 15;
const DUNGEON_CHEST_LOCKS = 3;
const DUNGEON_CHEST_HIT_COOLDOWN = 0.14;
const GHOST_BALL_TTL = 12;

export function getTableEnchantKind(tableNumber: TableNumber): BallEnchantKind {
  if (tableNumber === 2) return 'frost-prism';
  if (tableNumber === 3) return 'starfall';
  if (tableNumber === 4) return 'molten-hammer';
  return 'venom-fire';
}

function removeCurseTile(sim: RoomSimulation, id: string): void {
  const idx = sim.curseTiles.findIndex((c) => c.id === id);
  if (idx >= 0) {
    const [removed] = sim.curseTiles.splice(idx, 1);
    if (removed) {
      removed.dispelled = true;
      removed.collider.active = false;
      removeDynamicCollider(sim, removed.collider.id);
    }
  }
  sim.curseTileById.delete(id);
}

export function spawnCurseTileForCaster(
  sim: RoomSimulation,
  caster: SimEnemy,
): SimCurseTile | null {
  if (sim.status !== 'playing' || !caster.alive) return null;
  if (sim.curseTiles.some((c) => c.deck === caster.deck)) return null;
  if (sim.elapsedSeconds - sim.lastCurseSpawnTime[caster.deck] < CURSE_TILE_SPAWN_COOLDOWN) {
    return null;
  }

  const slots = sim.layout.curseSafeSlots?.[caster.deck] ?? [];
  if (slots.length === 0) return null;

  let chosen = slots[0]!;
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i]!;
    const blockedByEnemy = sim.enemies.some(
      (e) => e.alive && Math.hypot(e.x - slot.x, e.y - slot.y) < e.radius + CURSE_TILE_RADIUS + 4,
    );
    const blockedByChest =
      sim.dungeonChest !== null &&
      Math.hypot(sim.dungeonChest.x - slot.x, sim.dungeonChest.y - slot.y) <
        sim.dungeonChest.radius + CURSE_TILE_RADIUS + 4;
    if (!blockedByEnemy && !blockedByChest) {
      chosen = slot;
      break;
    }
  }

  sim.curseSpawnCounter += 1;
  const id = `curse-tile-${sim.curseSpawnCounter}`;
  const collider: CircleCollider = {
    kind: 'circle',
    id,
    tag: 'curse-tile',
    x: chosen.x,
    y: chosen.y,
    radius: CURSE_TILE_RADIUS,
    restitution: 0,
    isSensor: true,
    active: true,
  };
  const tile: SimCurseTile = {
    id,
    x: chosen.x,
    y: chosen.y,
    radius: CURSE_TILE_RADIUS,
    deck: caster.deck,
    casterId: caster.id,
    ttl: CURSE_TILE_DURATION,
    maxTtl: CURSE_TILE_DURATION,
    dispelled: false,
    collider,
  };
  sim.curseTiles.push(tile);
  sim.curseTileById.set(id, tile);
  sim.world.dynamicColliders.push(collider);
  sim.lastCurseSpawnTime[caster.deck] = sim.elapsedSeconds;
  sim.eventBus.push('curse-tile-spawn', tile.x, tile.y, CURSE_TILE_DURATION, 0, caster.id);
  return tile;
}

function removeDungeonChest(sim: RoomSimulation): void {
  if (!sim.dungeonChest) return;
  sim.dungeonChest.collider.active = false;
  removeDynamicCollider(sim, sim.dungeonChest.collider.id);
  sim.dungeonChest = null;
}

export function spawnSealedDungeonChest(sim: RoomSimulation): SimDungeonChest | null {
  if (sim.status !== 'playing' || sim.dungeonChest !== null) return null;
  const slots = sim.layout.chestSafeSlots ?? [];
  if (slots.length === 0) return null;

  let chosen: { x: number; y: number } | null = null;
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i]!;
    const blockedByEnemy = sim.enemies.some(
      (e) =>
        e.alive && Math.hypot(e.x - slot.x, e.y - slot.y) < e.radius + DUNGEON_CHEST_RADIUS + 28,
    );
    if (blockedByEnemy) continue;
    const overlappingBall = sim.world.balls.some(
      (b) =>
        b.respawnTimer <= 0 &&
        !b.inLaunchLane &&
        Math.hypot(b.x - slot.x, b.y - slot.y) < b.radius + DUNGEON_CHEST_RADIUS + 10,
    );
    if (overlappingBall) continue;
    chosen = slot;
    break;
  }
  if (!chosen) return null;

  sim.dungeonChestCounter += 1;
  const id = `dungeon-chest-${sim.dungeonChestCounter}`;
  const collider: CircleCollider = {
    kind: 'circle',
    id,
    tag: 'dungeon-chest',
    x: chosen.x,
    y: chosen.y,
    radius: DUNGEON_CHEST_RADIUS,
    restitution: 0.82,
    kickSpeed: 430,
    isSensor: false,
    active: true,
  };
  const chest: SimDungeonChest = {
    id,
    x: chosen.x,
    y: chosen.y,
    radius: DUNGEON_CHEST_RADIUS,
    locks: DUNGEON_CHEST_LOCKS,
    maxLocks: DUNGEON_CHEST_LOCKS,
    hitCooldown: 0,
    pulse: 1,
    collider,
  };
  sim.dungeonChest = chest;
  sim.dungeonChestSpawnedThisStage = true;
  sim.world.dynamicColliders.push(collider);
  sim.eventBus.push('dungeon-chest-spawn', chest.x, chest.y, chest.locks, 0, chest.id);
  return chest;
}

function spawnTreasureMotes(
  sim: RoomSimulation,
  cx: number,
  cy: number,
  count: number,
  spreadRadius = 22,
): void {
  const minX = sim.layout.bounds.left + 26;
  const maxX = sim.layout.launchLane.dividerX - 26;
  const minY = sim.layout.bounds.top + 36;
  const maxY = sim.layout.worldHeight - 130;
  for (let i = 0; i < count; i += 1) {
    while (sim.pickupMotes.length >= MAX_PICKUP_MOTES) {
      const oldest = sim.pickupMotes[0];
      if (!oldest) break;
      removePickupMote(sim, oldest.id);
    }
    const angle = (Math.PI * 2 * i) / count + Math.PI * 0.25;
    const mx = clamp(cx + Math.cos(angle) * spreadRadius, minX, maxX);
    const my = clamp(cy + Math.sin(angle) * spreadRadius, minY, maxY);
    sim.echoSpawnCounter += 1;
    const moteId = `pickup-mote-${sim.echoSpawnCounter}`;
    const moteCol: CircleCollider = {
      kind: 'circle',
      id: moteId,
      tag: 'pickup-mote',
      x: mx,
      y: my,
      radius: PICKUP_MOTE_SENSOR_RADIUS,
      restitution: 0,
      isSensor: true,
      active: true,
    };
    const mote: SimPickupMote = {
      id: moteId,
      x: mx,
      y: my,
      radius: PICKUP_MOTE_SENSOR_RADIUS,
      visualRadius: PICKUP_MOTE_VISUAL_RADIUS,
      ttl: PICKUP_MOTE_TTL,
      maxTtl: PICKUP_MOTE_TTL,
      phase: i * 1.4,
      collected: false,
      collider: moteCol,
    };
    sim.pickupMotes.push(mote);
    sim.pickupMoteById.set(moteId, mote);
    sim.world.dynamicColliders.push(moteCol);
  }
}

export type ChestUnsealRewardKind =
  'ghost-ball' | 'treasure-burst' | 'holy-spring-heal' | 'holy-spring-shockwave';

export function unsealDungeonChest(
  sim: RoomSimulation,
  cx: number,
  cy: number,
  forcedRoll?: 0 | 1 | 2,
): ChestUnsealRewardKind {
  triggerMechSynergyPassives(sim, cx, cy);
  const rawRoll = forcedRoll ?? Math.floor(sim.combatRng.next() * 3);
  let branch = rawRoll;
  if (branch === 0 && sim.world.balls.length >= MAX_ACTIVE_BALLS) {
    branch = 1;
  }

  if (branch === 0) {
    const dir = sim.combatRng.next() < 0.5 ? -1 : 1;
    const vx = dir * sim.combatRng.range(150, 240);
    const vy = -sim.combatRng.range(480, 620);
    spawnExtraBall(sim.world, cx, cy, vx, vy, 0, {
      isGhost: true,
      ghostTtl: GHOST_BALL_TTL,
    });
    sim.eventBus.push('dungeon-chest-unseal', cx, cy, GHOST_BALL_TTL, 1, 'ghost-ball');
    return 'ghost-ball';
  }

  if (branch === 1) {
    spawnTreasureMotes(sim, cx, cy, 4);
    sim.chestBonusCoins += 8;
    addSquadEnergy(sim, 18);
    sim.eventBus.push('dungeon-chest-unseal', cx, cy, 8, 2, 'treasure-burst');
    return 'treasure-burst';
  }

  // Branch 2: Holy Spring Blessing (+5 HP strict half-heart heal, or full-deck break shockwave at full HP)
  if (sim.hp < sim.maxHp) {
    const healHp = roundToHalfHeart(5, HP_PER_HALF_HEART);
    sim.hp = Math.min(sim.maxHp, roundToHalfHeart(sim.hp + healHp, HP_PER_HALF_HEART));
    sim.eventBus.push('dungeon-chest-unseal', cx, cy, healHp, 3, 'holy-spring-heal');
    return 'holy-spring-heal';
  }

  const chestDeck: ActiveDeck = cy < DECK_SPLIT_Y ? 'upper' : 'lower';
  const shockDmg = Math.max(1, Math.round(sim.baseAtk * 1.0));
  spawnResonanceWave(sim, cx, cy, 130, '#6ec8ff', '#ffd56b', 0.38);
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const e = sim.enemies[i]!;
    if (!e.alive || e.deck !== chestDeck) continue;
    e.chargeProgress = Math.max(0, e.chargeProgress - 0.35);
    applyEnemyDamage(sim, e, shockDmg, true, DMG_TABLE);
  }
  sim.eventBus.push('dungeon-chest-unseal', cx, cy, shockDmg, 4, 'holy-spring-shockwave');
  return 'holy-spring-shockwave';
}

function handleUpperTargetBankProgress(
  sim: RoomSimulation,
  bank: 'upper-left' | 'upper-right',
  wasTargetLit: boolean,
  hitX: number,
  hitY: number,
): void {
  const bankTargets = sim.dropTargets.filter((t) => t.bank === bank);
  if (!wasTargetLit && bankTargets.length > 0 && bankTargets.every((t) => t.isLit())) {
    addSquadEnergy(sim, 6);
    armComboShot(sim, 'center-pad', 6);

    const allUpperTargets = sim.dropTargets.filter(
      (t) => t.bank === 'upper-left' || t.bank === 'upper-right',
    );
    if (allUpperTargets.length > 0 && allUpperTargets.every((t) => t.isLit())) {
      for (const t of allUpperTargets) t.resetLit();
      sim.upperTargetGuideSide = null;
      sim.overdriveTimer = 8;
      sim.overdriveMaxDuration = 8;
      sim.myceliumRing?.setChargeStep(2);
      for (const sp of sim.spinners) sp.overdriveMult = 2;
      addTableRankEnergy(sim, 25);
      sim.eventBus.push('overdrive-start', hitX, hitY, 8, sim.tableNumber, 'overdrive');
    } else {
      sim.upperTargetGuideSide = bank === 'upper-left' ? 'upper-right' : 'upper-left';
      sim.eventBus.push('target-bank-cleared', hitX, hitY, 1, 2, `target-bank-${bank}`);
    }
  }
}

const CRYSTAL_PRISM_WAVE_RADIUS = 125;

/**
 * Table 2 signature Crystal Resonance Prism:
 * 1) Emits a local circular crystal resonance wave (radius 125u, strictly same-deck)
 *    dealing AoE damage and shaving enemy charge bars.
 * 2) Launches 2 curved Crystal Shards toward nearby same-deck alive enemies or unlit standup targets.
 */
export function triggerCrystalPrismResonance(
  sim: RoomSimulation,
  originX: number,
  originY: number,
  _angleRad = 0,
): { hitEnemies: number; litTargets: number; shardsLaunched: number } {
  const sourceDeck = deckFromY(originY);
  spawnResonanceWave(sim, originX, originY, CRYSTAL_PRISM_WAVE_RADIUS, '#6ec8ff', '#ff99c8', 0.34);

  // 1. Local circular resonance wave (125u, strictly same-deck)
  const waveDmg = Math.max(1, Math.round(sim.baseAtk * 0.48));
  const hitEnemyIds = new Set<string>();
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const e = sim.enemies[i]!;
    if (!e.alive || e.deck !== sourceDeck) continue;
    const dist = Math.hypot(e.x - originX, e.y - originY);
    if (dist <= CRYSTAL_PRISM_WAVE_RADIUS + e.radius) {
      hitEnemyIds.add(e.id);
      e.chargeProgress = Math.max(0, e.chargeProgress - 0.18);
      applyEnemyDamage(sim, e, waveDmg, false, DMG_TABLE);
    }
  }

  // 2. Launch 2 curved Crystal Shards toward nearby same-deck alive enemies or unlit same-deck standup targets
  const shardDmg = Math.max(1, Math.round(sim.baseAtk * 0.34));
  const sameDeckEnemies = sim.enemies
    .filter((e) => e.alive && e.deck === sourceDeck)
    .sort(
      (a, b) => Math.hypot(a.x - originX, a.y - originY) - Math.hypot(b.x - originX, b.y - originY),
    );
  const sameDeckUnlitTargets = sim.dropTargets
    .filter((t) => {
      const isUpper = t.bank === 'upper-left' || t.bank === 'upper-right';
      return (sourceDeck === 'upper' ? isUpper : !isUpper) && !t.isLit();
    })
    .sort((a, b) => {
      const sa = a.getSegment();
      const sb = b.getSegment();
      const da = Math.hypot((sa.ax + sa.bx) * 0.5 - originX, (sa.ay + sa.by) * 0.5 - originY);
      const db = Math.hypot((sb.ax + sb.bx) * 0.5 - originX, (sb.ay + sb.by) * 0.5 - originY);
      return da - db;
    });

  let shardsLaunched = 0;
  let litTargets = 0;

  // Assign up to 2 shards across distinct same-deck enemies first
  for (let i = 0; i < sameDeckEnemies.length && shardsLaunched < 2; i += 1) {
    const target = sameDeckEnemies[i]!;
    if (!target.alive) continue;
    const sign: -1 | 1 = shardsLaunched % 2 === 0 ? -1 : 1;
    spawnArcProjectile(sim, originX, originY, target.x, target.y, 'crystal-shard', 0.23, sign);
    hitEnemyIds.add(target.id);
    applyEnemyDamage(sim, target, shardDmg, true, DMG_TABLE);
    shardsLaunched += 1;
  }

  // Remaining shard slots light unlit same-deck standup targets
  for (let i = 0; i < sameDeckUnlitTargets.length && shardsLaunched < 2; i += 1) {
    const target = sameDeckUnlitTargets[i]!;
    if (target.isLit()) continue;
    if (target.forceLight()) {
      litTargets += 1;
      const seg = target.getSegment();
      const midX = (seg.ax + seg.bx) * 0.5;
      const midY = (seg.ay + seg.by) * 0.5;
      const sign: -1 | 1 = shardsLaunched % 2 === 0 ? -1 : 1;
      spawnArcProjectile(sim, originX, originY, midX, midY, 'crystal-shard', 0.22, sign);
      addCombo(sim, 1, { deck: sourceDeck });
      addSquadEnergy(sim, 4);
      sim.eventBus.push('target-hit', midX, midY, 500, sim.combo, target.id);
      if (target.bank === 'upper-left' || target.bank === 'upper-right') {
        handleUpperTargetBankProgress(sim, target.bank, false, midX, midY);
      }
      shardsLaunched += 1;
    }
  }

  // If 1 shard remains and an alive same-deck enemy still stands, curve the 2nd shard to it
  if (shardsLaunched < 2) {
    const fallbackEnemy = sim.enemies.find((e) => e.alive && e.deck === sourceDeck);
    if (fallbackEnemy) {
      const sign: -1 | 1 = shardsLaunched % 2 === 0 ? -1 : 1;
      spawnArcProjectile(
        sim,
        originX,
        originY,
        fallbackEnemy.x,
        fallbackEnemy.y,
        'crystal-shard',
        0.24,
        sign,
      );
      hitEnemyIds.add(fallbackEnemy.id);
      applyEnemyDamage(sim, fallbackEnemy, shardDmg, true, DMG_TABLE);
      shardsLaunched += 1;
    }
  }

  const hitEnemies = hitEnemyIds.size;
  if (hitEnemies === 0 && litTargets === 0) {
    addSquadEnergy(sim, 4);
    sim.chestBonusCoins += 1;
  }

  sim.eventBus.push('prism-laser-fire', originX, originY, hitEnemies, litTargets, 'prism-turret');
  triggerMechSynergyPassives(sim, originX, originY);
  return { hitEnemies, litTargets, shardsLaunched };
}

/** Backward-compatible alias for Table 2 Crystal Resonance Prism trigger. */
export const firePrismTurretLaser = triggerCrystalPrismResonance;

function findPriorityAliveEnemy(
  sim: RoomSimulation,
  preferredDeck?: ActiveDeck,
): SimEnemy | undefined {
  const pool = preferredDeck
    ? sim.enemies.filter((e) => e.alive && e.deck === preferredDeck)
    : sim.enemies.filter((e) => e.alive);
  if (pool.length === 0) return undefined;
  const danger = pool.find((e) => !e.broken && e.chargeProgress >= DANGER_CHARGE_THRESHOLD);
  if (danger) return danger;
  const active = sim.enemies[sim.activeEnemyIndex];
  if (active?.alive && (!preferredDeck || active.deck === preferredDeck)) return active;
  const boss = pool.find((e) => e.isBoss);
  if (boss) return boss;
  return pool[0];
}

function clampMotePosition(
  sim: RoomSimulation,
  x: number,
  y: number,
  deck: ActiveDeck,
): { x: number; y: number } {
  if (deck === 'upper') {
    const minX = sim.layout.bounds.left + 32; // 46 (clear of outer wall & upper targets)
    const maxX = sim.layout.launchLane.dividerX - 32; // 286 (clear of divider & launch lane)
    return {
      x: clamp(x, minX, maxX),
      y: clamp(y, 122, 476),
    };
  }
  const minX = sim.layout.bounds.left + 48; // 62 (clear of left return rail & lower targets)
  const maxX = sim.layout.launchLane.dividerX - 48; // 270 (clear of right return rail & launch lane)
  return {
    x: clamp(x, minX, maxX),
    y: clamp(y, 692, 1054),
  };
}

function isEchoBumperPositionSafe(
  sim: RoomSimulation,
  px: number,
  py: number,
  deck: ActiveDeck,
): boolean {
  const wallMargin = ECHO_BUMPER_RADIUS + ECHO_BUMPER_MIN_CLEARANCE;
  const minX = sim.layout.bounds.left + wallMargin;
  const maxX = sim.layout.launchLane.dividerX - wallMargin;
  if (px < minX || px > maxX) return false;
  if (deck === 'upper') {
    if (py < sim.layout.bounds.top + wallMargin || py > DECK_SPLIT_Y - 110) return false;
  } else {
    if (py < DECK_SPLIT_Y + 48 || py > 1054) return false;
  }

  for (let i = 0; i < sim.world.balls.length; i += 1) {
    const b = sim.world.balls[i]!;
    if (b.respawnTimer > 0 || b.inLaunchLane) continue;
    if (Math.hypot(b.x - px, b.y - py) < b.radius + ECHO_BUMPER_RADIUS + 4) {
      return false;
    }
  }

  for (let i = 0; i < sim.enemies.length; i += 1) {
    const enemy = sim.enemies[i]!;
    if (
      enemy.alive &&
      Math.hypot(enemy.x - px, enemy.y - py) <
        enemy.radius + ECHO_BUMPER_RADIUS + ECHO_BUMPER_MIN_CLEARANCE
    ) {
      return false;
    }
  }

  for (let i = 0; i < sim.echoBumpers.length; i += 1) {
    const echo = sim.echoBumpers[i]!;
    if (
      Math.hypot(echo.x - px, echo.y - py) <
      echo.radius + ECHO_BUMPER_RADIUS + ECHO_BUMPER_MIN_CLEARANCE
    ) {
      return false;
    }
  }

  if (
    sim.dungeonChest &&
    Math.hypot(sim.dungeonChest.x - px, sim.dungeonChest.y - py) <
      sim.dungeonChest.radius + ECHO_BUMPER_RADIUS + ECHO_BUMPER_MIN_CLEARANCE
  ) {
    return false;
  }

  for (let i = 0; i < sim.layout.bumpers.length; i += 1) {
    const bumper = sim.layout.bumpers[i]!;
    if (
      Math.hypot(bumper.x - px, bumper.y - py) <
      bumper.radius + ECHO_BUMPER_RADIUS + ECHO_BUMPER_MIN_CLEARANCE
    ) {
      return false;
    }
  }

  if (
    sim.layout.starWheel &&
    Math.hypot(sim.layout.starWheel.x - px, sim.layout.starWheel.y - py) <
      sim.layout.starWheel.radius + ECHO_BUMPER_RADIUS + ECHO_BUMPER_MIN_CLEARANCE
  ) {
    return false;
  }

  if (
    sim.layout.forgeAnvil &&
    Math.hypot(sim.layout.forgeAnvil.x - px, sim.layout.forgeAnvil.y - py) <
      sim.layout.forgeAnvil.radius + ECHO_BUMPER_RADIUS + ECHO_BUMPER_MIN_CLEARANCE
  ) {
    return false;
  }

  return true;
}

function findSafeEchoBumperPosition(
  sim: RoomSimulation,
  preferredX: number,
  preferredY: number,
): { x: number; y: number } | null {
  const deck = deckFromY(preferredY);
  if (isEchoBumperPositionSafe(sim, preferredX, preferredY, deck)) {
    return { x: preferredX, y: preferredY };
  }
  const radii = [34, 46];
  for (let rIdx = 0; rIdx < radii.length; rIdx += 1) {
    const dist = radii[rIdx]!;
    for (let k = 0; k < 8; k += 1) {
      const angle = (k * Math.PI) / 4;
      const cx = preferredX + Math.cos(angle) * dist;
      const cy = preferredY + Math.sin(angle) * dist;
      if (isEchoBumperPositionSafe(sim, cx, cy, deck)) {
        return { x: cx, y: cy };
      }
    }
  }
  return null;
}

function spawnEchoBumperWithMotes(
  sim: RoomSimulation,
  x: number,
  y: number,
  fromUlt = false,
): boolean {
  const safePos = findSafeEchoBumperPosition(sim, x, y);
  if (!safePos) return false;
  const sx = safePos.x;
  const sy = safePos.y;

  if (sim.echoBumpers.length >= MAX_ECHO_BUMPERS) {
    const oldest = sim.echoBumpers[0];
    if (oldest) removeEchoBumper(sim, oldest.id);
  }

  sim.echoSpawnCounter += 1;
  const seq = sim.echoSpawnCounter;
  const echoId = `echo-bumper-${seq}`;
  const collider: CircleCollider = {
    kind: 'circle',
    id: echoId,
    tag: 'echo-bumper',
    x: sx,
    y: sy,
    radius: ECHO_BUMPER_RADIUS,
    restitution: 1.0,
    kickSpeed: ECHO_BUMPER_KICK_SPEED,
    active: true,
  };
  const echo: SimEchoBumper = {
    id: echoId,
    x: sx,
    y: sy,
    radius: ECHO_BUMPER_RADIUS,
    maxHits: ECHO_BUMPER_MAX_HITS,
    hits: 0,
    ttl: ECHO_BUMPER_TTL,
    maxTtl: ECHO_BUMPER_TTL,
    hitCooldown: 0,
    pulse: 1,
    noUltEnergy: fromUlt,
    collider,
  };
  sim.echoBumpers.push(echo);
  sim.echoBumperById.set(echoId, echo);
  sim.world.dynamicColliders.push(collider);

  // Spawn 2 Pickup Motes in safe 26-36u ring around the Echo Bumper, avoiding active balls on spawn frame
  const deck: ActiveDeck = sy < DECK_SPLIT_Y ? 'upper' : 'lower';
  let baseAngle = sim.combatRng.next() * Math.PI * 2;
  const nearestBall = sim.world.balls.find((b) => b.respawnTimer <= 0 && !b.inLaunchLane);
  if (nearestBall) {
    const ballAngle = Math.atan2(nearestBall.y - sy, nearestBall.x - sx);
    baseAngle = ballAngle + Math.PI * 0.5 + (sim.combatRng.next() - 0.5) * 0.35;
  }
  const overlapsAnyBall = (px: number, py: number): boolean =>
    sim.world.balls.some(
      (b) =>
        b.respawnTimer <= 0 &&
        !b.inLaunchLane &&
        Math.hypot(px - b.x, py - b.y) < b.radius + PICKUP_MOTE_SENSOR_RADIUS + 4,
    );

  for (let i = 0; i < 2; i += 1) {
    if (sim.pickupMotes.length >= MAX_PICKUP_MOTES) {
      const oldestMote = sim.pickupMotes[0];
      if (oldestMote) removePickupMote(sim, oldestMote.id);
    }
    const dist = 26 + sim.combatRng.next() * 10; // 26..36u
    let angle = baseAngle + i * Math.PI + (sim.combatRng.next() - 0.5) * 0.35;
    let clamped = clampMotePosition(
      sim,
      sx + Math.cos(angle) * dist,
      sy + Math.sin(angle) * dist,
      deck,
    );
    // Rotate candidate angle if clamping pushed it onto an active ball
    for (let attempt = 1; attempt <= 6 && overlapsAnyBall(clamped.x, clamped.y); attempt += 1) {
      angle += Math.PI / 3;
      clamped = clampMotePosition(
        sim,
        sx + Math.cos(angle) * dist,
        sy + Math.sin(angle) * dist,
        deck,
      );
    }
    const moteId = `pickup-mote-${seq}-${i}`;
    const moteCol: CircleCollider = {
      kind: 'circle',
      id: moteId,
      tag: 'pickup-mote',
      x: clamped.x,
      y: clamped.y,
      radius: PICKUP_MOTE_SENSOR_RADIUS,
      restitution: 0,
      isSensor: true,
      active: true,
    };
    const mote: SimPickupMote = {
      id: moteId,
      x: clamped.x,
      y: clamped.y,
      radius: PICKUP_MOTE_SENSOR_RADIUS,
      visualRadius: PICKUP_MOTE_VISUAL_RADIUS,
      ttl: PICKUP_MOTE_TTL,
      maxTtl: PICKUP_MOTE_TTL,
      phase: sim.combatRng.next() * Math.PI * 2,
      collected: false,
      noUltEnergy: fromUlt,
      collider: moteCol,
    };
    sim.pickupMotes.push(mote);
    sim.pickupMoteById.set(moteId, mote);
    sim.world.dynamicColliders.push(moteCol);
  }
  return true;
}

function spawnBossMilestoneEcho(sim: RoomSimulation, fromUlt = false): void {
  // Verified safe upper-deck offset points near Boss (166, 144) and summon slots
  const candidates: readonly { x: number; y: number }[] = [
    { x: 94, y: 176 },
    { x: 238, y: 176 },
    { x: 82, y: 404 },
    { x: 250, y: 404 },
  ];
  const chosen = candidates.find((pt) => isEchoBumperPositionSafe(sim, pt.x, pt.y, 'upper'));
  if (!chosen) return;
  spawnEchoBumperWithMotes(sim, chosen.x, chosen.y, fromUlt);
}

function armComboShot(sim: RoomSimulation, target: ComboShotTargetKind, duration: number): void {
  sim.comboShotTarget.target = target;
  sim.comboShotTarget.timer = duration;
  sim.comboShotTarget.maxTimer = duration;
}

function triggerCrossShot(
  sim: RoomSimulation,
  originX: number,
  originY: number,
  hitKind: ComboShotTargetKind,
): void {
  sim.comboShotTarget.chainCount += 1;
  const chain = sim.comboShotTarget.chainCount;
  const triggerDeck = deckFromY(originY);
  addCombo(sim, 3, { deck: triggerDeck });
  addTableRankEnergy(sim, 12);

  const target = findPriorityAliveEnemy(sim, triggerDeck);
  let dmg = 0;
  if (target) {
    addSquadEnergy(sim, 6);
    const mult = 0.9 + Math.min(chain, 3) * 0.12;
    dmg = Math.max(1, Math.round(sim.baseAtk * mult));
    applyEnemyDamage(sim, target, dmg, true, DMG_TABLE);
    spawnArcProjectile(
      sim,
      originX,
      originY,
      target.x,
      target.y,
      getDefaultArcStyle(sim.tableNumber),
      0.25,
    );
  } else {
    addSquadEnergy(sim, EMPTY_DECK_FALLBACK_ENERGY);
    sim.chestBonusCoins += 2;
  }

  sim.eventBus.push(
    'cross-shot',
    target ? target.x : originX,
    target ? target.y : originY,
    dmg,
    chain,
    hitKind,
  );

  triggerMechSynergyPassives(sim, originX, originY);

  // Chain-light the next target guide point (orbit -> center-pad -> opposite orbit)
  if (sim.status === 'playing') {
    if (hitKind === 'left-orbit' || hitKind === 'right-orbit') {
      armComboShot(sim, 'center-pad', 6);
    } else {
      armComboShot(sim, chain % 2 === 1 ? 'left-orbit' : 'right-orbit', 5);
    }
  }
}

function handleOrbitCrossShot(
  sim: RoomSimulation,
  side: 'left' | 'right',
  originX: number,
  originY: number,
): void {
  const hitKind: ComboShotTargetKind = side === 'left' ? 'left-orbit' : 'right-orbit';
  const opposite: ComboShotTargetKind = side === 'left' ? 'right-orbit' : 'left-orbit';
  if (sim.comboShotTarget.target === hitKind && sim.comboShotTarget.timer > 0) {
    triggerCrossShot(sim, originX, originY, hitKind);
  } else {
    armComboShot(sim, opposite, 5);
  }
}

function pushBallsOutOfSpawnedEnemies(sim: RoomSimulation, newEnemies: readonly SimEnemy[]): void {
  const minX = sim.layout.bounds.left + 12;
  const maxX = sim.layout.launchLane.dividerX - 12;
  const minY = sim.layout.bounds.top + 12;
  const maxY = sim.layout.worldHeight - 40;

  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < sim.world.balls.length; i += 1) {
      const b = sim.world.balls[i]!;
      if (b.respawnTimer > 0 || b.inLaunchLane) continue;
      for (let j = 0; j < newEnemies.length; j += 1) {
        const e = newEnemies[j]!;
        if (!e.alive) continue;
        const minDist = e.radius + b.radius + 6;
        const dx = b.x - e.x;
        const dy = b.y - e.y;
        const dist = Math.hypot(dx, dy);
        if (dist < minDist) {
          let nx = dist > 1e-4 ? dx / dist : 0;
          let ny = dist > 1e-4 ? dy / dist : 1;
          if (!Number.isFinite(nx) || !Number.isFinite(ny) || (nx === 0 && ny === 0)) {
            nx = 0;
            ny = 1;
          }
          b.x = clamp(e.x + nx * minDist, minX, maxX);
          b.y = clamp(e.y + ny * minDist, minY, maxY);
          const radialVel = b.vx * nx + b.vy * ny;
          if (!Number.isFinite(radialVel) || radialVel < 260) {
            const pushBoost = Number.isFinite(radialVel) ? 260 - radialVel : 260;
            b.vx = (Number.isFinite(b.vx) ? b.vx : 0) + nx * pushBoost;
            b.vy = (Number.isFinite(b.vy) ? b.vy : 0) + ny * pushBoost;
            const spd = Math.hypot(b.vx, b.vy);
            if (spd > MAX_BALL_SPEED) {
              const s = MAX_BALL_SPEED / spd;
              b.vx *= s;
              b.vy *= s;
            }
          }
        }
      }
    }
  }
}

function pushSingleBallOutOfAliveEnemies(sim: RoomSimulation, ball: BallState): void {
  const minX = sim.layout.bounds.left + 12;
  const maxX = sim.layout.launchLane.dividerX - 12;
  const minY = sim.layout.bounds.top + 12;
  const maxY = sim.layout.worldHeight - 40;

  for (let pass = 0; pass < 2; pass += 1) {
    for (let j = 0; j < sim.enemies.length; j += 1) {
      const e = sim.enemies[j]!;
      if (!e.alive) continue;
      const minDist = e.radius + ball.radius + 6;
      const dx = ball.x - e.x;
      const dy = ball.y - e.y;
      const dist = Math.hypot(dx, dy);
      if (dist < minDist) {
        let nx = dist > 1e-4 ? dx / dist : 0;
        let ny = dist > 1e-4 ? dy / dist : 1;
        if (!Number.isFinite(nx) || !Number.isFinite(ny) || (nx === 0 && ny === 0)) {
          nx = 0;
          ny = 1;
        }
        ball.x = clamp(e.x + nx * minDist, minX, maxX);
        ball.y = clamp(e.y + ny * minDist, minY, maxY);
        const radialVel = ball.vx * nx + ball.vy * ny;
        if (!Number.isFinite(radialVel) || radialVel < 260) {
          const pushBoost = Number.isFinite(radialVel) ? 260 - radialVel : 260;
          ball.vx = (Number.isFinite(ball.vx) ? ball.vx : 0) + nx * pushBoost;
          ball.vy = (Number.isFinite(ball.vy) ? ball.vy : 0) + ny * pushBoost;
          const spd = Math.hypot(ball.vx, ball.vy);
          if (spd > MAX_BALL_SPEED) {
            const s = MAX_BALL_SPEED / spd;
            ball.vx *= s;
            ball.vy *= s;
          }
        }
      }
    }
  }
}

function clearSingleBallTrail(sim: RoomSimulation, ball: BallState): void {
  const trail = sim.ballTrails.get(ball.id);
  if (trail) trail.length = 0;
  if (ball === sim.world.ball) {
    sim.ballTrail.length = 0;
  }
}

function handleElevatedRampComplete(
  sim: RoomSimulation,
  ball: BallState,
  ramp: ElevatedRampDef,
): void {
  pushSingleBallOutOfAliveEnemies(sim, ball);
  clearSingleBallTrail(sim, ball);

  if (sim.status !== 'playing') {
    sim.eventBus.push('ramp-complete', ramp.exitX, ramp.exitY, 1, 0, ramp.id);
    return;
  }

  sim.rampCompletions += 1;
  sim.rampComboCount += 1;
  sim.rampComboTimer = 6.5;

  addCombo(sim, 2, { deck: 'lower' });
  sim.totalHits += 1;
  sim.chestBonusCoins += Math.min(6, 2 + sim.rampComboCount);
  addSquadEnergy(sim, 4);
  triggerMechSynergyPassives(sim, ramp.exitX, ramp.exitY);

  const surgeBonus = sim.rampComboCount >= 3 ? 0.4 : sim.rampComboCount === 2 ? 0.3 : 0.2;
  sim.rampSurgeBonus = Math.max(sim.rampSurgeBonus, surgeBonus);
  sim.rampSurgeTimer = Math.max(sim.rampSurgeTimer, 3.5);

  // Strict same-deck pulse: ONLY target alive lower-deck enemies; never attack upper deck!
  const lowerTarget = findPriorityAliveEnemy(sim, 'lower');
  if (lowerTarget) {
    const pulseDmg = Math.max(1, Math.round(sim.baseAtk * 0.55));
    spawnArcProjectile(
      sim,
      ramp.exitX,
      ramp.exitY,
      lowerTarget.x,
      lowerTarget.y,
      getDefaultArcStyle(sim.tableNumber),
      0.24,
    );
    applyEnemyDamage(sim, lowerTarget, pulseDmg, false, DMG_TABLE);
  } else {
    // Empty lower deck -> extend Ramp Surge to 4.5s to empower upward rail assault
    sim.rampSurgeTimer = Math.max(sim.rampSurgeTimer, 4.5);
  }

  // 3-chain Ramp Master bonus: 2 safe lower-deck PickupMotes + 5 bonus coins
  if (sim.rampComboCount % 3 === 0) {
    const safeSlot = sim.layout.curseSafeSlots?.lower[0] ?? {
      x: sim.layout.playfieldCenterX,
      y: 1008,
    };
    spawnTreasureMotes(sim, safeSlot.x, safeSlot.y, 2, 24);
    sim.chestBonusCoins += 5;
  }

  sim.eventBus.push(
    'ramp-complete',
    ramp.exitX,
    ramp.exitY,
    sim.rampComboCount,
    lowerTarget ? 1 : 0,
    ramp.id,
  );
}

function pruneOverlappingEchoBumpers(sim: RoomSimulation, newEnemies: readonly SimEnemy[]): void {
  for (let i = sim.echoBumpers.length - 1; i >= 0; i -= 1) {
    const echo = sim.echoBumpers[i]!;
    const overlaps = newEnemies.some(
      (e) =>
        e.alive &&
        Math.hypot(echo.x - e.x, echo.y - e.y) < echo.radius + e.radius + ECHO_BUMPER_MIN_CLEARANCE,
    );
    if (overlaps) {
      removeEchoBumper(sim, echo.id);
    }
  }
}

function spawnNextContinuousWave(sim: RoomSimulation): void {
  const nextWaveIndex = Math.min(WAVES_PER_TABLE - 1, sim.waveIndex + 1) as 0 | 1 | 2;
  const nextStage = (nextWaveIndex + 1) as TableStageNumber;

  // Remove previous wave enemy colliders cleanly
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const old = sim.enemies[i]!;
    old.collider.active = false;
    removeDynamicCollider(sim, old.collider.id);
  }
  sim.enemies.length = 0;
  sim.enemyById.clear();

  const spawns =
    sim.pendingWaveSpawns.length > 0
      ? sim.pendingWaveSpawns
      : buildTableStageEncounter(sim.tableNumber, nextStage, sim.tableVariantBase + nextStage * 31);

  const spawnedEnemies = spawns.map((spawn, idx) =>
    buildEnemyFromStageSpawn(spawn, nextWaveIndex * 10 + idx),
  );
  for (let i = 0; i < spawnedEnemies.length; i += 1) {
    const e = spawnedEnemies[i]!;
    sim.enemies.push(e);
    sim.enemyById.set(e.id, e);
    sim.world.dynamicColliders.push(e.collider);
  }

  sim.waveIndex = nextWaveIndex;
  sim.stage = nextStage;
  sim.wave = nextStage;
  sim.stageTargetTotal = nextStage === 3 ? 1 : spawnedEnemies.length;
  sim.activeEnemyIndex = 0;
  sim.bossSummonCounter = 0;
  sim.bossEchoMilestones = 0;
  sim.pendingWaveSpawns = [];
  sim.waveBannerText = '';

  // Safe anti-overlap ball push-out & overlapping EchoBumper cleanup
  pushBallsOutOfSpawnedEnemies(sim, spawnedEnemies);
  pruneOverlappingEchoBumpers(sim, spawnedEnemies);

  // Refresh Sealed Dungeon Chest eligibility if previous chest was unsealed or overlaps new spawns
  if (sim.dungeonChest) {
    const chestOverlaps = spawnedEnemies.some(
      (e) =>
        e.alive &&
        Math.hypot(sim.dungeonChest!.x - e.x, sim.dungeonChest!.y - e.y) <
          sim.dungeonChest!.radius + e.radius + 20,
    );
    if (chestOverlaps) {
      removeDungeonChest(sim);
    }
  }
  if (sim.dungeonChest === null) {
    sim.dungeonChestSpawnedThisStage = false;
    sim.dungeonChestSpawnDelay = sim.elapsedSeconds + 3.0;
  }
}

function checkRoomOrWaveCleared(sim: RoomSimulation): void {
  const anyAlive = sim.enemies.some((e) => e.alive);
  if (anyAlive) return;

  if (sim.mode === 'dungeon') {
    if (sim.status !== 'playing') return;

    // Continuous 3-wave table combat: Wave 1 & Wave 2 clear transition smoothly without pausing ball physics
    if (sim.continuousWaves && sim.waveIndex < WAVES_PER_TABLE - 1) {
      if (sim.waveTransitionTimer > 0) return;

      const clearedWaveStage = (sim.waveIndex + 1) as TableStageNumber;
      const nextStage = (sim.waveIndex + 2) as TableStageNumber;
      const tableCfg = getExpeditionTable(sim.tableNumber);

      sim.wavesCleared += 1;
      sim.waveCoinsEarned += tableCfg.stageCoins[clearedWaveStage] ?? 20;

      // Clear enemy curse traps from the cleared wave while keeping balls, motes, and table mechanics live
      clearCurseTiles(sim);

      // Wave-clear sustain: base +10 HP (1❤ via WAVE_CLEAR_HEAL_HP); heart_sustain heals strictly once on full table clear
      const totalWaveHeal = roundToHalfHeart(WAVE_CLEAR_HEAL_HP, 0);
      const beforeHp = sim.hp;
      if (totalWaveHeal > 0) {
        sim.hp = Math.min(sim.maxHp, roundToHalfHeart(sim.hp + totalWaveHeal, HP_PER_HALF_HEART));
      }
      const actualHeal = Math.max(0, sim.hp - beforeHp);

      sim.pendingWaveSpawns = buildTableStageEncounter(
        sim.tableNumber,
        nextStage,
        sim.tableVariantBase + nextStage * 31,
      );
      sim.waveTransitionTimer = WAVE_TRANSITION_DURATION;
      sim.waveBannerText =
        sim.waveIndex === 0
          ? '✨ 第 1 波清除 · 精英来袭！'
          : `⚠️ 第 2 波清除 · ${tableCfg.bossName}降临！`;

      sim.eventBus.push(
        'wave-cleared',
        sim.layout.playfieldCenterX,
        sim.camera.cameraY + sim.camera.viewportHeight * 0.35,
        clearedWaveStage,
        actualHeal,
        'table-wave',
      );
      return;
    }

    // Wave 3 (Boss) cleared — or legacy non-continuous single-room clear -> table victory!
    sim.wavesCleared += 1;

    // Apply support `heart_sustain` table-clear heal (strictly quantized to 5-HP / 0.5❤ increments)
    let sustainRaw = 0;
    for (let i = 0; i < sim.supportPassives.length; i += 1) {
      const p = sim.supportPassives[i]!;
      if (p.kind === 'heart_sustain' && p.effectiveValue > 0) {
        sustainRaw += p.effectiveValue;
        p.procFlashTimer = 0.7;
        p.procCount += 1;
      }
    }
    const sustainHeal = sustainRaw > 0 ? roundToHalfHeart(sustainRaw, 0) : 0;
    if (sustainHeal > 0) {
      const beforeHp = sim.hp;
      sim.hp = Math.min(sim.maxHp, sim.hp + sustainHeal);
      const actualHeal = Math.max(0, sim.hp - beforeHp);
      if (actualHeal > 0) {
        const healer = sim.supportPassives.find((p) => p.kind === 'heart_sustain');
        sim.eventBus.push(
          'passive-proc',
          sim.layout.playfieldCenterX,
          sim.camera.cameraY + sim.camera.viewportHeight * 0.52,
          actualHeal,
          healer?.slotIndex ?? 1,
          healer?.creatureId ?? 'heart_sustain',
        );
      }
    }

    sim.status = 'victory';
    clearDynamicAftermath(sim);
    sim.eventBus.push(
      'stage-cleared',
      sim.layout.playfieldCenterX,
      sim.camera.cameraY + sim.camera.viewportHeight * 0.35,
      sim.stage,
      sim.capturedCreatureIds.length,
    );
    sim.eventBus.push(
      'room-cleared',
      sim.layout.playfieldCenterX,
      sim.layout.height * 0.32,
      sim.capturedCreatureIds.length,
    );
    return;
  }

  if (sim.waveRespawnTimer <= 0) {
    sim.waveRespawnTimer = 1.1;
    sim.hp = Math.min(sim.maxHp, sim.hp + 10);
    sim.eventBus.push(
      'wave-cleared',
      sim.layout.playfieldCenterX,
      sim.layout.height * 0.3,
      sim.wave,
    );
  }
}

/**
 * Debug-only helper (gated behind ?debug=1) that defeats remaining enemies of the current wave
 * and runs the genuine wave-clear transition & event emission.
 */
export function clearCurrentWaveForDebug(sim: RoomSimulation): boolean {
  if (sim.mode !== 'dungeon' || sim.status !== 'playing') return false;
  if (!sim.continuousWaves || sim.waveIndex >= WAVES_PER_TABLE - 1) return false;
  for (const e of sim.enemies) {
    e.alive = false;
    e.hp = 0;
    e.collider.active = false;
  }
  checkRoomOrWaveCleared(sim);
  return true;
}

function triggerChestBreakBonus(sim: RoomSimulation, chest: SimEnemy, fromUlt = false): void {
  sim.chestBonusCoins += CHEST_BONUS_COINS;
  if (!fromUlt) {
    addSquadEnergy(sim, CHEST_BONUS_ENERGY);
  }
  grantBottomShield(sim.world, CHEST_SHIELD_SECONDS);
  sim.eventBus.push(
    'chest-opened',
    chest.x,
    chest.y,
    CHEST_BONUS_COINS,
    CHEST_SHIELD_SECONDS,
    chest.id,
  );
  // M2.5c: breaking the Wave 2 chest immediately ejects a 2nd ball in place (capped at 2)
  triggerMultiball(sim, chest.x, chest.y, 'chest');
}

function applyEnemyDamage(
  sim: RoomSimulation,
  enemy: SimEnemy,
  rawDamage: number,
  isCrit: boolean,
  source: DamageSource,
  options?: { readonly fromUlt?: boolean },
): void {
  if (!enemy.alive || enemy.mercyInvulnTimer > 0) return;
  const fromUlt = Boolean(options?.fromUlt);
  const mercy = evaluateMercyBreak(enemy, rawDamage, sim.unlockedSet);
  const hpBefore = enemy.hp;
  enemy.hp = Math.max(0, enemy.hp - mercy.finalDamage);
  const effectiveDamage = Math.max(0, hpBefore - enemy.hp);
  if (effectiveDamage > 0) {
    recordDamageBySource(sim.damageBySource, source, effectiveDamage);
  }
  enemy.hitFlash = 1;
  enemy.squash = 1;

  sim.eventBus.push('enemy-hit', enemy.x, enemy.y, mercy.finalDamage, isCrit ? 1 : 0, enemy.id);

  if (mercy.triggeredMercy) {
    enemy.mercyBreakTriggered = true;
    enemy.mercyInvulnTimer = MERCY_INVULN_DURATION;
    enemy.broken = true;
    enemy.breakTimer = MERCY_BREAK_DURATION;
    enemy.chargeProgress = 0;
    sim.eventBus.push('mercy-break', enemy.x, enemy.y, 1, 0, enemy.id);
    return;
  }

  // Boss HP milestones (~33% HP lost each: crossing 66% and 33% HP spawns an Echo Bumper nearby)
  if (enemy.isBoss && enemy.hp > 0 && enemy.maxHp > 0) {
    const ratio = enemy.hp / enemy.maxHp;
    if (sim.bossEchoMilestones < 1 && ratio <= 2 / 3) {
      sim.bossEchoMilestones = 1;
      spawnBossMilestoneEcho(sim, fromUlt);
    }
    if (sim.bossEchoMilestones < 2 && ratio <= 1 / 3) {
      sim.bossEchoMilestones = 2;
      spawnBossMilestoneEcho(sim, fromUlt);
    }
  }

  if (enemy.hp <= 0) {
    enemy.alive = false;
    enemy.collider.active = false;
    sim.eventBus.push('enemy-defeated', enemy.x, enemy.y, mercy.finalDamage, 0, enemy.id);

    if (enemy.isChest) {
      addTableRankEnergy(sim, RANK_ENERGY_REWARDS.eliteOrChest);
      triggerChestBreakBonus(sim, enemy, fromUlt);
    } else if (enemy.isElite) {
      addTableRankEnergy(sim, RANK_ENERGY_REWARDS.eliteOrChest);
    } else if (enemy.creatureId.startsWith('summon_')) {
      addTableRankEnergy(sim, RANK_ENERGY_REWARDS.bossSummon);
    } else if (!enemy.isBoss) {
      addTableRankEnergy(sim, RANK_ENERGY_REWARDS.normalEnemy);
    }

    // Wave 3 Boss defeat immediately clears any remaining summons and completes the table
    if (enemy.isBoss) {
      for (const other of sim.enemies) {
        if (other.alive) {
          other.alive = false;
          other.hp = 0;
          other.collider.active = false;
        }
      }
      checkRoomOrWaveCleared(sim);
      return;
    }

    // Spawn an Echo Bumper + 2 Pickup Motes at the defeated non-Boss enemy's coordinates
    // (tagged noUltEnergy when defeated by Leader Ultimate to prevent self-refill loops)
    spawnEchoBumperWithMotes(sim, enemy.x, enemy.y, fromUlt);

    const nextAlive = findNextAliveEnemyIndex(sim.enemies, sim.activeEnemyIndex);
    if (nextAlive === -1) {
      checkRoomOrWaveCleared(sim);
    } else if (!sim.enemies[sim.activeEnemyIndex]?.alive) {
      sim.activeEnemyIndex = nextAlive;
    }
  }
}

function interruptOrStaggerEnemy(
  sim: RoomSimulation,
  enemy: SimEnemy,
  baseStagger: number,
  allowDangerInterrupt: boolean,
  forceBreak = false,
): boolean {
  if (!enemy.alive || enemy.broken) return false;
  if (forceBreak || (allowDangerInterrupt && enemy.chargeProgress >= DANGER_CHARGE_THRESHOLD)) {
    enemy.broken = true;
    enemy.breakTimer = Math.max(enemy.breakTimer, 3.2);
    enemy.chargeProgress = 0;
    sim.eventBus.push('enemy-break', enemy.x, enemy.y, 1, 1, enemy.id);
    return true;
  }
  if (baseStagger > 0) {
    enemy.chargeProgress = Math.max(0, enemy.chargeProgress - baseStagger);
  }
  return false;
}

function spawnBossSporeling(sim: RoomSimulation): void {
  const tableCfg = getExpeditionTable(sim.tableNumber);
  const aliveSummons = sim.enemies.filter((e) => e.alive && e.creatureId === tableCfg.summonId);
  if (aliveSummons.length >= 2) return;

  const slotPositions: readonly { x: number; y: number; deck: 'upper' | 'lower' }[] = [
    { x: 82, y: 404, deck: 'upper' },
    { x: 106, y: 902, deck: 'lower' },
    { x: 250, y: 404, deck: 'upper' },
    { x: 212, y: 902, deck: 'lower' },
  ];
  const isFree = (p: { x: number; y: number }): boolean =>
    !aliveSummons.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < 30);

  const upperCount = aliveSummons.filter((s) => s.deck === 'upper').length;
  const lowerCount = aliveSummons.filter((s) => s.deck === 'lower').length;
  const preferredDeck: 'upper' | 'lower' =
    upperCount > lowerCount
      ? 'lower'
      : lowerCount > upperCount
        ? 'upper'
        : sim.bossSummonCounter % 2 === 0
          ? 'lower'
          : 'upper';

  const startOffset = sim.bossSummonCounter % slotPositions.length;
  const rotatedSlots = [
    ...slotPositions.slice(startOffset),
    ...slotPositions.slice(0, startOffset),
  ];
  const slot =
    rotatedSlots.find((p) => p.deck === preferredDeck && isFree(p)) ??
    rotatedSlots.find((p) => isFree(p)) ??
    slotPositions[0]!;

  sim.bossSummonCounter += 1;
  const summonAttack = 5;
  const summonChargeDuration =
    sim.tableNumber === 4
      ? 11.4
      : sim.tableNumber === 3
        ? 12.0
        : sim.tableNumber === 2
          ? 12.6
          : 13.4;
  const spawned = buildEnemyFromStageSpawn(
    {
      creatureId: tableCfg.summonId,
      x: slot.x,
      y: slot.y,
      deck: slot.deck,
      radius: 17,
      maxHp: tableCfg.summonHp,
      attackDamage: summonAttack,
      chargeDuration: summonChargeDuration,
      capturable: false,
    },
    100 + sim.bossSummonCounter,
  );
  sim.enemies.push(spawned);
  sim.enemyById.set(spawned.id, spawned);
  sim.world.dynamicColliders.push(spawned.collider);
  sim.eventBus.push('boss-summon', spawned.x, spawned.y, 1, 0, spawned.id);
}

function isPureDefensiveSkill(skill: ReturnType<typeof getCreature>['skill']): boolean {
  return (
    skill.damageMult <= 0 &&
    !skill.forceBreak &&
    skill.staggerFraction <= 0 &&
    (skill.healAmount > 0 || skill.shieldDuration > 0)
  );
}

function hasLeaderUltimateTarget(sim: RoomSimulation, creatureId: string): boolean {
  const skill = getCreature(creatureId).skill;
  if (isPureDefensiveSkill(skill)) return true;
  const activeDeck = sim.camera.activeDeck;
  return sim.enemies.some((e) => e.alive && e.deck === activeDeck);
}

/**
 * Triggers the Leader's active ultimate skill manually (slot 0 only).
 * Strictly scoped to `sim.camera.activeDeck`: offensive/control ultimates refuse to fire
 * (without consuming energy or starting cooldown) if no alive enemy exists on the current active deck.
 */
export function triggerSquadSkill(sim: RoomSimulation, slotIndex: number): boolean {
  if (sim.status !== 'playing') return false;
  if (slotIndex !== 0) return false;
  const member = sim.squad[0];
  if (!member) return false;

  if (member.energy < member.maxEnergy) return false;
  if (sim.ultCooldownTimer > 0) return false;

  const cfg = getCreature(member.creatureId);
  const skill = cfg.skill;
  const activeDeck = sim.camera.activeDeck;
  const sameDeckEnemies = sim.enemies.filter((e) => e.alive && e.deck === activeDeck);
  const isPureDefensive = isPureDefensiveSkill(skill);

  // Anti-whiff protection: never cross-deck attack, never burn energy, and never start cooldown
  if (!isPureDefensive && sameDeckEnemies.length === 0) {
    sim.eventBus.push(
      'skill-blocked',
      sim.layout.playfieldCenterX,
      sim.camera.cameraY + sim.camera.viewportHeight * 0.48,
      0,
      activeDeck === 'lower' ? 1 : 2,
      member.creatureId,
    );
    return false;
  }

  // Snapshot tactical counter targets BEFORE forceBreak / stagger alters enemy state
  const tacticalEnemyIds = new Set<string>();
  if (skill.damageMult > 0) {
    for (let i = 0; i < sameDeckEnemies.length; i += 1) {
      const e = sameDeckEnemies[i]!;
      if (e.broken || e.chargeProgress >= DANGER_CHARGE_THRESHOLD) {
        tacticalEnemyIds.add(e.id);
      }
    }
  }

  member.energy = 0;
  sim.energy = 0;
  sim.wasLeaderUltReady = false;
  sim.ultCooldownTimer = sim.ultCooldownMax;
  sim.ultChargeLockTimer = ULT_CHARGE_LOCK_SECONDS;
  sim.ultHitstopTimer = ULT_HITSTOP_SECONDS;
  sim.world.accumulator = 0;

  const starLevel = getCreatureStarLevel(sim.creatureStars, member.creatureId);
  const scaledMult = getScaledSkillPowerMult(skill.damageMult, member.skillLevel, starLevel);
  const scaledStagger = getScaledSkillStagger(skill.staggerFraction, member.skillLevel);

  if (skill.bonusCombo > 0) {
    addCombo(sim, skill.bonusCombo, { grantRelicEnergy: false, deck: activeDeck });
  }

  if (skill.healAmount > 0) {
    const heal = getScaledSkillHealHp(skill.healAmount, member.skillLevel);
    sim.hp = Math.min(sim.maxHp, sim.hp + heal);
  }

  // Support `heart_sustain` resonance: gently heals +5 HP (0.5❤) on Leader Ult cast (15s cooldown)
  if (sim.hp < sim.maxHp) {
    for (let i = 0; i < sim.supportPassives.length; i += 1) {
      const p = sim.supportPassives[i]!;
      if (p.kind === 'heart_sustain' && p.cooldownTimer <= 0 && sim.hp < sim.maxHp) {
        p.cooldownTimer = 15;
        p.procFlashTimer = 0.7;
        p.procCount += 1;
        const resonanceHeal = HP_PER_HALF_HEART;
        sim.hp = Math.min(sim.maxHp, sim.hp + resonanceHeal);
        sim.eventBus.push(
          'passive-proc',
          sim.layout.playfieldCenterX,
          sim.camera.cameraY + sim.camera.viewportHeight * 0.52,
          resonanceHeal,
          p.slotIndex,
          p.creatureId,
        );
      }
    }
  }

  if (skill.shieldDuration > 0) {
    const shieldSec = getScaledSkillShieldDuration(skill.shieldDuration, member.skillLevel);
    grantBottomShield(sim.world, shieldSec);
  }

  // Force break strictly on active deck's non-Boss enemy (Bosses use fixed charge cut below)
  if (skill.forceBreak && sameDeckEnemies.length > 0) {
    const active = sim.enemies[sim.activeEnemyIndex];
    const target =
      active?.alive && active.deck === activeDeck && !active.isBoss
        ? active
        : sameDeckEnemies.find((e) => !e.isBoss);
    if (target) {
      interruptOrStaggerEnemy(sim, target, 0, true, true);
    }
  }

  let totalSkillDmg = 0;
  let tacticalCounterHits = 0;
  const rankDmgMult = getRankDmgMultiplier(sim.rankLevel);
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const enemy = sim.enemies[i]!;
    if (!enemy.alive || enemy.deck !== activeDeck) continue;
    // Normal/Elite enemies in the red danger zone are reliably interrupted & broken;
    // Bosses retain charge pressure via a fixed 55% bar cut instead of instant full clear.
    if (enemy.isBoss) {
      if (!enemy.broken) {
        enemy.chargeProgress = Math.max(0, enemy.chargeProgress - ULT_BOSS_CHARGE_CUT);
      }
    } else {
      interruptOrStaggerEnemy(sim, enemy, scaledStagger, true, false);
    }
    const isTacticalCounter = tacticalEnemyIds.has(enemy.id);
    if (isTacticalCounter) {
      tacticalCounterHits += 1;
    }
    const breakdown = sim.pipeline.computeDamage({
      baseAtk: sim.baseAtk,
      impactSpeed: 1000,
      attackerElement: cfg.element,
      defenderElement: enemy.element,
      combo: sim.combo,
      isBroken: enemy.broken,
      isSkill: true,
      isBossOrElite: enemy.isBoss || enemy.isElite,
      skillPowerMult: scaledMult,
      rankDmgMult,
    });
    const finalDamage = isTacticalCounter
      ? Math.max(1, Math.round(breakdown.damage * ULT_TACTICAL_COUNTER_MULT))
      : breakdown.damage;
    totalSkillDmg += finalDamage;
    applyEnemyDamage(
      sim,
      enemy,
      finalDamage,
      isTacticalCounter || breakdown.elementMult > 1,
      'leaderUltimate',
      {
        fromUlt: true,
      },
    );
  }

  // Upward playful boost for fire/star skills only when ball is descending in mid/lower playfield
  if (skill.kind === 'aoe_scorch' || skill.kind === 'star_burst') {
    for (let i = 0; i < sim.world.balls.length; i += 1) {
      const b = sim.world.balls[i]!;
      if (!b.inLaunchLane && b.respawnTimer <= 0 && b.y > 240 && b.vy > 0) {
        b.vy = Math.min(b.vy - 360, -540);
      }
    }
  }

  sim.eventBus.push(
    'skill-pulse',
    sim.layout.playfieldCenterX,
    sim.camera.cameraY + sim.camera.viewportHeight * 0.45,
    totalSkillDmg,
    tacticalCounterHits > 0 ? 1 : 0,
    member.creatureId,
  );

  checkRoomOrWaveCleared(sim);
  return true;
}

/**
 * Triggers the Leader's active ultimate skill (single-button, keyboard & swipe-up API).
 */
export function triggerSkillPulse(sim: RoomSimulation): boolean {
  return triggerSquadSkill(sim, 0);
}

function respawnWave(sim: RoomSimulation): void {
  clearDynamicAftermath(sim);
  sim.wave += 1;
  const scale = 1 + (sim.wave - 1) * 0.16;
  for (const enemy of sim.enemies) {
    enemy.hp = Math.round(enemy.maxHp * scale);
    enemy.alive = true;
    enemy.captured = false;
    enemy.broken = false;
    enemy.breakTimer = 0;
    enemy.mercyBreakTriggered = false;
    enemy.mercyInvulnTimer = 0;
    enemy.captureCooldown = 0;
    enemy.captureShakeTimer = 0;
    enemy.chargeProgress = 0;
    enemy.hitFlash = 0;
    enemy.squash = 0;
    enemy.collider.active = true;
  }
  sim.activeEnemyIndex = 0;
}

export function resetRoomBall(sim: RoomSimulation): void {
  const hadUnopenedChest = sim.dungeonChest !== null;
  clearDynamicAftermath(sim);
  if (hadUnopenedChest) {
    sim.dungeonChestSpawnedThisStage = false;
  }
  resetBallToLaunchLane(sim.world);
  sim.ballTrail.length = 0;
  sim.ballTrails.clear();
}

/**
 * Triggers a player-initiated table nudge/shake to rescue stuck or looping balls.
 */
export function triggerTableNudge(sim: RoomSimulation): boolean {
  if (sim.status !== 'playing') return false;
  return applyTableNudge(sim.world, sim.eventBus);
}

export function setRoomCameraConfig(
  sim: RoomSimulation,
  cameraMode: CameraMode,
  viewportHeight: TableHeightOption,
): void {
  sim.viewportHeight = viewportHeight;
  sim.camera.viewportHeight = viewportHeight;
  sim.camera.mode = cameraMode;
  updateCameraState(sim.camera, sim.world.balls, 0);
}

function rotateRollovers(sim: RoomSimulation, direction: -1 | 1): void {
  const count = sim.rollovers.length;
  if (count < 2) return;
  const prevLit = sim.rollovers.map((r) => r.isLit());
  for (let i = 0; i < count; i += 1) {
    const fromIdx = (i - direction + count) % count;
    sim.rollovers[i]!.setLit(prevLit[fromIdx]!);
  }
  sim.skillShotLaneIndex = (sim.skillShotLaneIndex + direction + count) % count;
}

function isInReturnRailZone(x: number, y: number): boolean {
  if (y < 492 || y > 838) return false;
  return x <= 46 || (x >= 286 && x <= 318);
}

function triggerReturnRailArc(sim: RoomSimulation, x: number, y: number): void {
  sim.railArcCooldown = 1.2;
  const arcDeck = deckFromY(y);
  addCombo(sim, 2, { deck: arcDeck });
  addSquadEnergy(sim, 10);
  addTableRankEnergy(sim, RANK_ENERGY_REWARDS.railArc);

  const target = findPriorityAliveEnemy(sim, arcDeck);
  let interrupted = false;
  let arcDmg = 0;

  if (target) {
    interrupted = interruptOrStaggerEnemy(sim, target, 0.35, true, false);
    const arcMult = sim.rankLevel >= RANK_KICKBACK_ARC_LEVEL ? RANK_RAIL_ARC_DAMAGE_MULT : 1;
    arcDmg = Math.max(
      1,
      Math.round(sim.baseAtk * 0.92 * arcMult * getRankDmgMultiplier(sim.rankLevel)),
    );
    applyEnemyDamage(sim, target, arcDmg, interrupted, DMG_TABLE);
  } else {
    addSquadEnergy(sim, EMPTY_DECK_FALLBACK_ENERGY);
    sim.chestBonusCoins += 1;
  }

  sim.eventBus.push('rail-arc', x, y, arcDmg, interrupted ? 1 : 0, target?.id ?? '');

  // Also arm/complete Cross-Shot orbit if not already triggered by the rail entrance spinner
  const side: 'left' | 'right' = x < sim.layout.playfieldCenterX ? 'left' : 'right';
  if (sim.status === 'playing' && sim.elapsedSeconds - sim.lastSpinnerTriggerTime[side] > 1.2) {
    handleOrbitCrossShot(sim, side, x, y);
  }
}

/**
 * Advances the twin-deck table simulation by one animation frame using the 480Hz physics accumulator.
 */
export function stepRoomFrame(
  sim: RoomSimulation,
  rawFrameDt: number,
  manualInput: FlipperInput,
): number {
  if (sim.status !== 'playing') return 0;

  if (rawFrameDt > 0 && Number.isFinite(rawFrameDt)) {
    const instFps = clamp(1 / rawFrameDt, 1, 240);
    sim.fpsEstimate = sim.fpsEstimate * 0.88 + instFps * 0.12;
  }

  // 90ms Ultimate Hitstop: freezes physics integration without accumulating fixed-step dt debt
  if (sim.ultHitstopTimer > 0) {
    const safeDt = Number.isFinite(rawFrameDt) && rawFrameDt > 0 ? Math.min(rawFrameDt, 1 / 20) : 0;
    sim.ultHitstopTimer = Math.max(0, sim.ultHitstopTimer - safeDt);
    sim.world.accumulator = 0;
    sim.world.lastSubsteps = 0;
    return 0;
  }

  // Re-arm Skill Shot when sole ball returns to plunger rest
  if (sim.world.ball.atPlungerRest) {
    sim.skillShotReady = true;
  }

  // Lane Change: rising edge of left/right input rotates top ★ rollovers & Skill Shot target
  if (!sim.autoFlipperBot && !sim.world.ball.atPlungerRest) {
    if (sim.controlMode === 'one-hand') {
      if (
        (manualInput.leftPressed && !sim.prevLeftPressed) ||
        (manualInput.rightPressed && !sim.prevRightPressed)
      ) {
        rotateRollovers(sim, 1);
      }
    } else {
      if (manualInput.leftPressed && !sim.prevLeftPressed) {
        rotateRollovers(sim, -1);
      }
      if (manualInput.rightPressed && !sim.prevRightPressed) {
        rotateRollovers(sim, 1);
      }
    }
  }
  sim.prevLeftPressed = manualInput.leftPressed;
  sim.prevRightPressed = manualInput.rightPressed;

  // Sync Capture Ring availability, overdrive step, and sensor presence before physics step
  const preTarget = selectCaptureTarget(
    sim.enemies,
    sim.layout.captureRing.x,
    sim.layout.captureRing.y,
    sim.unlockedSet,
  );
  sim.lockedCaptureTargetId = preTarget?.id ?? null;
  sim.captureRing.setAvailable(preTarget !== null);
  const preOverdriveMult = sim.overdriveTimer > 0 ? 2 : 1;
  sim.myceliumRing?.setChargeStep(preOverdriveMult);
  for (const r of sim.rollovers) r.syncBallPresence(sim.world.balls);
  sim.myceliumRing?.syncBallPresence(sim.world.balls);
  for (const g of sim.runeGates) g.syncBallPresence(sim.world.balls);
  for (const sp of sim.spinners) {
    sp.overdriveMult = preOverdriveMult;
    sp.syncBallPresence(sim.world.balls);
  }
  for (const plate of sim.pressurePlates) plate.syncBallPresence(sim.world.balls);
  for (const brazier of sim.braziers) brazier.syncBallPresence(sim.world.balls);

  // Table 3 Starfall Enchant expands enemy attack-only hit radius by +3u (zero wall/solid collision change)
  sim.world.enemyExtraHitRadius =
    sim.ballEnchantTimer > 0 && sim.ballEnchantKind === 'starfall' ? 3 : 0;

  const { mechanicByColliderId, enemyById } = sim;
  const prevDrainCount = sim.world.drainCount;

  let steps = 0;
  sim.isSteppingPhysics = true;
  try {
    steps = advancePhysicsFrame(
      sim.world,
      rawFrameDt,
      () =>
        sim.autoFlipperBot
          ? computeAutoFlipperInput(sim.world, sim.botProfile, sim.combatRng, sim, SUB_DT)
          : manualInput,
      sim.eventBus,
      {
        onSubstepForce: (ball, subDt) => {
          if (sim.status !== 'playing') return;
          sim.sporeGeyser?.applyForceToBall(ball, subDt);
          sim.gravityWell?.applyForceToBall(ball, subDt);
        },
        onCampHoleTrigger: (_ball, isFirstHealMode) => {
          if (sim.status !== 'playing') return;
          if (isFirstHealMode && !sim.campHoleHealedThisStage) {
            sim.hp = Math.min(sim.maxHp, sim.hp + CAMP_HOLE_HEAL_HP);
            addSquadEnergy(sim, CAMP_HOLE_FIRST_ENERGY);
            sim.campHoleHealedThisStage = true;
            sim.world.campHoleInstantEject = true;
          } else {
            addSquadEnergy(sim, CAMP_HOLE_REPEAT_ENERGY);
          }
        },
        onRampEnter: (ball, ramp, approachSpeed) => {
          clearSingleBallTrail(sim, ball);
          sim.eventBus.push(
            'ramp-enter',
            ramp.entryX,
            ramp.entryY,
            approachSpeed,
            sim.rampComboCount,
            ramp.id,
          );
        },
        onRampComplete: (ball, ramp) => {
          handleElevatedRampComplete(sim, ball, ramp);
        },
        onColliderHit: (collider, impactSpeed, nx, ny, hitBall) => {
          if (sim.status !== 'playing') return;
          const hitDeck = deckFromY(hitBall.y);

          const mech = mechanicByColliderId.get(collider.id);
          const wasRolloverLit =
            collider.tag === 'rollover' && mech instanceof StarRolloverMechanic
              ? mech.isLit()
              : false;
          const preTargetMech =
            collider.tag === 'target'
              ? sim.dropTargets.find((t) => t.id === collider.id)
              : undefined;
          const wasTargetLit = preTargetMech ? preTargetMech.isLit() : false;
          const triggered = mech
            ? mech.onBallInteract({
                colliderId: collider.id,
                ballId: hitBall.id,
                ballX: hitBall.x,
                ballY: hitBall.y,
                impactSpeed,
                normalX: nx,
                normalY: ny,
              })
            : true;

          if (collider.tag === 'bumper' && collider.kind === 'circle') {
            addCombo(sim, 1, { deck: hitDeck });
            sim.totalHits += 1;
            const bumperEnergy =
              mech instanceof MushroomBumperMechanic && mech.isUpperCore
                ? mech.isGolden()
                  ? UPPER_BUMPER_GOLDEN_ENERGY
                  : UPPER_BUMPER_BASE_ENERGY
                : LOWER_BUMPER_BASE_ENERGY;
            addSquadEnergy(sim, bumperEnergy);
            addTableRankEnergy(sim, RANK_ENERGY_REWARDS.bumper);
            sim.eventBus.push(
              'bumper-hit',
              collider.x,
              collider.y,
              impactSpeed,
              sim.combo,
              collider.id,
            );
          } else if (collider.tag === 'guard-post' && collider.kind === 'circle') {
            if (!triggered) return;
            addCombo(sim, 1, { deck: hitDeck });
            sim.totalHits += 1;
            addSquadEnergy(sim, 3);
            sim.eventBus.push(
              'bumper-hit',
              collider.x,
              collider.y,
              impactSpeed,
              sim.combo,
              collider.id,
            );
            if (sim.tableNumber === 4 && sim.guardPostCounterCooldown <= 0) {
              sim.guardPostCounterCooldown = 0.6;
              const lowerTarget = findPriorityAliveEnemy(sim, 'lower');
              if (lowerTarget) {
                const sparkDmg = Math.max(1, Math.round(sim.baseAtk * 0.55));
                applyEnemyDamage(sim, lowerTarget, sparkDmg, false, DMG_TABLE);
                spawnArcProjectile(
                  sim,
                  collider.x,
                  collider.y,
                  lowerTarget.x,
                  lowerTarget.y,
                  'molten-slag',
                  0.22,
                );
                spawnResonanceWave(sim, collider.x, collider.y, 46, '#ff8c2e', '#ffd166', 0.24);
                sim.eventBus.push(
                  'guard-post-counter',
                  lowerTarget.x,
                  lowerTarget.y,
                  sparkDmg,
                  1,
                  lowerTarget.id,
                );
              } else {
                addSquadEnergy(sim, 2);
                spawnResonanceWave(sim, collider.x, collider.y, 42, '#ff8c2e', '#ffd166', 0.22);
                sim.eventBus.push('guard-post-counter', collider.x, collider.y, 2, 0, collider.id);
              }
            }
          } else if (collider.tag === 'slingshot') {
            addCombo(sim, 1, { deck: hitDeck });
            sim.totalHits += 1;
            addSquadEnergy(sim, 3);
            sim.eventBus.push(
              'slingshot-hit',
              hitBall.x,
              hitBall.y,
              impactSpeed,
              sim.combo,
              collider.id,
            );
          } else if (collider.tag === 'kickback' && collider.kind === 'circle') {
            const kb = sim.kickbacks.find((k) => k.id === collider.id);
            if (kb?.isArmed()) {
              kb.discharge();
              hitBall.vy = -Math.max(kb.kickSpeed, Math.abs(hitBall.vy));
              hitBall.vx = kb.side === 'left' ? 140 : -140;
              addCombo(sim, 1, { deck: hitDeck });
              sim.totalHits += 1;
              addSquadEnergy(sim, 6);
              sim.eventBus.push('kickback-save', collider.x, collider.y, kb.kickSpeed, 0, kb.id);
            }
          } else if (collider.tag === 'target') {
            if (!triggered) return;
            const hitTarget = preTargetMech ?? sim.dropTargets.find((t) => t.id === collider.id);
            const bank = hitTarget?.bank ?? 'left';
            const isUpperTarget = bank === 'upper-left' || bank === 'upper-right';

            if (!isUpperTarget || !wasTargetLit) {
              addCombo(sim, 1, { deck: hitDeck });
              sim.totalHits += 1;
              addSquadEnergy(sim, 4);
            }
            sim.eventBus.push(
              'target-hit',
              hitBall.x,
              hitBall.y,
              impactSpeed,
              sim.combo,
              collider.id,
            );

            const bankTargets = sim.dropTargets.filter((t) => t.bank === bank);
            if (isUpperTarget) {
              if (!wasTargetLit && bankTargets.length > 0 && bankTargets.every((t) => t.isLit())) {
                // Side 2-target bonus + Cross-Shot center-pad lighting (6s)
                addSquadEnergy(sim, 6);
                armComboShot(sim, 'center-pad', 6);

                const allUpperTargets = sim.dropTargets.filter(
                  (t) => t.bank === 'upper-left' || t.bank === 'upper-right',
                );
                if (allUpperTargets.length > 0 && allUpperTargets.every((t) => t.isLit())) {
                  for (const t of allUpperTargets) t.resetLit();
                  sim.upperTargetGuideSide = null;
                  sim.overdriveTimer = 8;
                  sim.overdriveMaxDuration = 8;
                  sim.myceliumRing?.setChargeStep(2);
                  for (const sp of sim.spinners) sp.overdriveMult = 2;
                  addTableRankEnergy(sim, 25);
                  sim.eventBus.push(
                    'overdrive-start',
                    hitBall.x,
                    hitBall.y,
                    8,
                    sim.tableNumber,
                    'overdrive',
                  );
                } else {
                  sim.upperTargetGuideSide = bank === 'upper-left' ? 'upper-right' : 'upper-left';
                  sim.eventBus.push(
                    'target-bank-cleared',
                    hitBall.x,
                    hitBall.y,
                    1,
                    2,
                    `target-bank-${bank}`,
                  );
                }
              }
            } else if (bankTargets.length > 0 && bankTargets.every((t) => t.isLit())) {
              for (const t of bankTargets) t.resetLit();
              armComboShot(sim, 'center-pad', 6);
              if (bank === 'left') {
                for (const kb of sim.kickbacks) kb.arm();
                addCombo(sim, 2, { deck: hitDeck });
                addSquadEnergy(sim, 12);
                addTableRankEnergy(sim, RANK_ENERGY_REWARDS.targetBankLeft);
                sim.eventBus.push(
                  'target-bank-cleared',
                  hitBall.x,
                  hitBall.y,
                  1,
                  0,
                  'target-bank-left',
                );
              } else {
                const rightKb = sim.kickbacks.find(
                  (k) => k.id === 'kickback-right' || k.side === 'right',
                );
                rightKb?.arm();
                addCombo(sim, 2, { deck: hitDeck });
                addSquadEnergy(sim, 10);
                addTableRankEnergy(sim, RANK_ENERGY_REWARDS.targetBankRight);
                sim.eventBus.push(
                  'target-bank-cleared',
                  hitBall.x,
                  hitBall.y,
                  1,
                  1,
                  'target-bank-right',
                );
              }
              if (sim.guardPost) {
                const dur = sim.guardPost.getDefaultDuration();
                sim.guardPost.activate(dur);
                const gpVis = sim.guardPost.getVisualState();
                sim.eventBus.push('guard-post-up', gpVis.x, gpVis.y, dur, 0, sim.guardPost.id);
              }
            }
          } else if (collider.tag === 'prism-reflector') {
            if (!triggered) return;
            addCombo(sim, 1, { deck: hitDeck });
            sim.totalHits += 1;
            addSquadEnergy(sim, 6);
            addTableRankEnergy(sim, 5);
            const vis = mech?.getVisualState();
            const originX = vis ? vis.x : hitBall.x;
            const originY = vis ? vis.y : hitBall.y;
            const reflectorDeck = deckFromY(originY);
            const target = findPriorityAliveEnemy(sim, reflectorDeck);
            let prismDmg = 0;
            if (target) {
              prismDmg = Math.max(1, Math.round(sim.baseAtk * 0.65));
              applyEnemyDamage(sim, target, prismDmg, false, DMG_TABLE);
              spawnArcProjectile(sim, originX, originY, target.x, target.y, 'crystal-shard', 0.22);
            } else {
              addSquadEnergy(sim, 4);
              sim.chestBonusCoins += 1;
            }
            sim.eventBus.push(
              'bumper-hit',
              hitBall.x,
              hitBall.y,
              impactSpeed,
              sim.combo,
              collider.id,
            );
          } else if (collider.tag === 'star-wheel' && collider.kind === 'circle') {
            addCombo(sim, 1, { deck: hitDeck });
            sim.totalHits += 1;
            if (mech instanceof StarWheelMechanic) {
              const spinDir = mech.getSpinDirection();
              const tx = -ny * spinDir;
              const ty = nx * spinDir;
              hitBall.vx += tx * mech.spinImpulse;
              hitBall.vy += ty * mech.spinImpulse;
              const speed = Math.hypot(hitBall.vx, hitBall.vy);
              if (speed > MAX_BALL_SPEED) {
                const s = MAX_BALL_SPEED / speed;
                hitBall.vx *= s;
                hitBall.vy *= s;
              }
              addSquadEnergy(sim, mech.isGolden() ? 12 : 8);
            } else {
              addSquadEnergy(sim, 8);
            }
            addTableRankEnergy(sim, 6);
            sim.eventBus.push(
              'bumper-hit',
              collider.x,
              collider.y,
              impactSpeed,
              sim.combo,
              collider.id,
            );
          } else if (collider.tag === 'rune-gate' && collider.kind === 'circle') {
            if (!triggered) return;
            sim.totalHits += 1;
            addSquadEnergy(sim, 10);
            addTableRankEnergy(sim, 8);
            const litGates = sim.runeGates.filter((g) => g.isLit()).length;
            sim.eventBus.push(
              'rollover-lit',
              collider.x,
              collider.y,
              litGates,
              sim.runeGates.length || 2,
              collider.id,
            );

            if (sim.runeGates.length > 0 && sim.runeGates.every((g) => g.isLit())) {
              for (const g of sim.runeGates) g.resetLit();
              const gateDeck = deckFromY(collider.y);
              addCombo(sim, 3, { deck: gateDeck });
              addSquadEnergy(sim, 16);
              addTableRankEnergy(sim, 20);
              const target = findPriorityAliveEnemy(sim, gateDeck);
              let dmg = 0;
              let interrupted = false;
              if (target) {
                interrupted = interruptOrStaggerEnemy(sim, target, 0.4, true, false);
                dmg = Math.max(1, Math.round(sim.baseAtk * 1.1));
                applyEnemyDamage(sim, target, dmg, interrupted, DMG_TABLE);
                spawnArcProjectile(
                  sim,
                  collider.x,
                  collider.y,
                  target.x,
                  target.y,
                  'star-meteor',
                  0.25,
                );
              } else {
                addSquadEnergy(sim, EMPTY_DECK_FALLBACK_ENERGY);
                sim.chestBonusCoins += 2;
              }
              sim.eventBus.push(
                'mycelium-burst',
                target ? target.x : collider.x,
                target ? target.y : collider.y,
                dmg,
                interrupted ? 1 : 0,
                'rune-resonance',
              );
            }
          } else if (collider.tag === 'rollover' && collider.kind === 'circle') {
            if (!triggered) return;
            const laneIdx = sim.rollovers.findIndex((r) => r.id === collider.id);
            sim.totalHits += 1;
            addSquadEnergy(sim, wasRolloverLit ? 2 : 8);
            addTableRankEnergy(
              sim,
              wasRolloverLit ? RANK_ENERGY_REWARDS.rolloverRepeat : RANK_ENERGY_REWARDS.rolloverLit,
            );
            const litCount = sim.rollovers.filter((r) => r.isLit()).length;
            sim.eventBus.push('rollover-lit', collider.x, collider.y, litCount, 3, collider.id);

            if (sim.skillShotReady && laneIdx === sim.skillShotLaneIndex) {
              sim.skillShotReady = false;
              addCombo(sim, 3, { deck: 'upper' });
              addSquadEnergy(sim, 16);
              sim.eventBus.push('skill-shot', collider.x, collider.y, 1, laneIdx, collider.id);
            }

            if (sim.rollovers.length > 0 && sim.rollovers.every((r) => r.isLit())) {
              addCombo(sim, 3, { deck: 'upper' });
              addSquadEnergy(sim, 20);
              addTableRankEnergy(sim, RANK_ENERGY_REWARDS.rolloverAllLit);
              const target = findPriorityAliveEnemy(sim, 'upper');
              if (target) {
                interruptOrStaggerEnemy(sim, target, 0.35, true, true);
              } else {
                addSquadEnergy(sim, EMPTY_DECK_FALLBACK_ENERGY);
                sim.chestBonusCoins += 1;
              }
              sim.eventBus.push(
                'rollover-all-lit',
                sim.layout.playfieldCenterX,
                108,
                20,
                0,
                'rollovers',
              );
              triggerMechSynergyPassives(sim, sim.layout.playfieldCenterX, 108);
              for (const r of sim.rollovers) r.resetLit();
            }
          } else if (collider.tag === 'mycelium-ring' && collider.kind === 'circle') {
            if (!triggered || !sim.myceliumRing) return;
            addCombo(sim, 1, { deck: hitDeck });
            sim.totalHits += 1;
            addSquadEnergy(sim, 4);

            if (sim.myceliumRing.consumeFullCharge()) {
              addTableRankEnergy(sim, RANK_ENERGY_REWARDS.myceliumBurst);
              if (
                sim.myceliumRing.warpToUpper &&
                !hitBall.inLaunchLane &&
                hitBall.respawnTimer <= 0
              ) {
                // True Starlight Warp Vortex: teleport ball from lower vortex cleanly into upper ruins open air
                hitBall.x = sim.layout.playfieldCenterX;
                hitBall.y = 468;
                hitBall.vx = (sim.combatRng.next() - 0.5) * 180;
                hitBall.vy = -560;
                const trail = sim.ballTrails.get(hitBall.id);
                if (trail) trail.length = 0;
                if (hitBall.id === sim.world.ball.id) {
                  sim.ballTrail.length = 0;
                }
              }

              // Strictly same-deck targeting (never shoot across decks to upper enemies!)
              const ringDeck = deckFromY(collider.y);
              const target = findPriorityAliveEnemy(sim, ringDeck);

              if (target) {
                const interrupted = interruptOrStaggerEnemy(sim, target, 0.35, true, false);
                const beamDmg = Math.max(1, Math.round(sim.baseAtk * 1.35));
                applyEnemyDamage(sim, target, beamDmg, interrupted, DMG_TABLE);
                spawnArcProjectile(
                  sim,
                  collider.x,
                  collider.y,
                  target.x,
                  target.y,
                  getDefaultArcStyle(sim.tableNumber),
                  0.24,
                );
                sim.eventBus.push(
                  'mycelium-burst',
                  target.x,
                  target.y,
                  beamDmg,
                  interrupted ? 1 : 0,
                  target.id,
                );
              } else {
                // Upward Assault Charge Boost / Table 4 Furnace Bellows Boost:
                // +4 Leader energy + raise/extend Guard Post + upward rail boost (never cross-deck)
                addSquadEnergy(sim, EMPTY_DECK_FALLBACK_ENERGY);
                if (sim.tableNumber === 4) {
                  sim.bellowsBoostTimer = 6.0;
                } else {
                  sim.railBoostTimer = 6.0;
                }
                if (sim.guardPost) {
                  const dur = sim.guardPost.getDefaultDuration();
                  sim.guardPost.activate(dur);
                  const gpVis = sim.guardPost.getVisualState();
                  sim.eventBus.push('guard-post-up', gpVis.x, gpVis.y, dur, 0, sim.guardPost.id);
                }
                const ripple = getTableThemeRippleColors(sim.tableNumber);
                spawnResonanceWave(
                  sim,
                  collider.x,
                  collider.y,
                  84,
                  ripple.color,
                  ripple.accent,
                  0.34,
                );
                sim.eventBus.push(
                  'mycelium-burst',
                  collider.x,
                  collider.y,
                  EMPTY_DECK_FALLBACK_ENERGY,
                  2,
                  'upward-boost',
                );
              }
              triggerMechSynergyPassives(sim, collider.x, collider.y);
            } else {
              sim.eventBus.push(
                'mycelium-charge',
                collider.x,
                collider.y,
                sim.myceliumRing.getCharges(),
                sim.myceliumRing.requiredCharges,
                collider.id,
              );
            }

            if (
              sim.status === 'playing' &&
              sim.comboShotTarget.target === 'center-pad' &&
              sim.comboShotTarget.timer > 0
            ) {
              triggerCrossShot(sim, collider.x, collider.y, 'center-pad');
            }
          } else if (collider.tag === 'spinner') {
            if (!triggered) return;
            const sp = sim.spinners.find((s) => s.id === collider.id);
            if (sp) {
              sim.totalHits += 1;
              sim.lastSpinnerTriggerTime[sp.side] = sim.elapsedSeconds;
              handleOrbitCrossShot(sim, sp.side, hitBall.x, hitBall.y);
            }
          } else if (collider.tag === 'echo-bumper' && collider.kind === 'circle') {
            const echo = sim.echoBumperById.get(collider.id);
            if (!echo || echo.hitCooldown > 0 || echo.hits >= echo.maxHits) return;
            echo.hitCooldown = ECHO_BUMPER_HIT_COOLDOWN;
            echo.hits += 1;
            echo.pulse = 1;
            addCombo(sim, 2, { deck: hitDeck });
            sim.totalHits += 1;
            if (!echo.noUltEnergy) {
              addSquadEnergy(sim, 2);
            }
            sim.eventBus.push('echo-bumper-hit', echo.x, echo.y, echo.hits, echo.maxHits, echo.id);

            if (echo.hits >= echo.maxHits) {
              const ex = echo.x;
              const ey = echo.y;
              const echoNoUltEnergy = Boolean(echo.noUltEnergy);
              removeEchoBumper(sim, echo.id);

              const ripple = getTableThemeRippleColors(sim.tableNumber);
              spawnResonanceWave(sim, ex, ey, 72, ripple.color, ripple.accent, 0.3);

              const echoDeck: ActiveDeck = ey < DECK_SPLIT_Y ? 'upper' : 'lower';
              const target = findPriorityAliveEnemy(sim, echoDeck);
              if (target) {
                const splashDmg = Math.max(1, Math.round(sim.baseAtk * 0.68));
                target.chargeProgress = Math.max(0, target.chargeProgress - 0.2);
                applyEnemyDamage(sim, target, splashDmg, false, DMG_TABLE);
                spawnArcProjectile(
                  sim,
                  ex,
                  ey,
                  target.x,
                  target.y,
                  getDefaultArcStyle(sim.tableNumber),
                  0.22,
                );
                sim.eventBus.push('echo-bumper-burst', ex, ey, splashDmg, 1, target.id);
              } else {
                const burstEnergy = echoNoUltEnergy ? 0 : EMPTY_DECK_FALLBACK_ENERGY;
                if (burstEnergy > 0) {
                  addSquadEnergy(sim, burstEnergy);
                }
                sim.chestBonusCoins += 2;
                sim.eventBus.push('echo-bumper-burst', ex, ey, burstEnergy, 0, 'empty');
              }
              triggerMechSynergyPassives(sim, ex, ey);
            }
          } else if (collider.tag === 'pressure-plate' && collider.kind === 'circle') {
            if (!triggered) return;
            const plate = sim.pressurePlates.find((p) => p.id === collider.id);
            if (!plate) return;
            addCombo(sim, 2, { deck: plate.deck });
            sim.totalHits += 1;
            const ripple = getTableThemeRippleColors(sim.tableNumber);
            spawnResonanceWave(sim, collider.x, collider.y, 112, ripple.color, ripple.accent, 0.32);
            const plateDmg = Math.max(1, Math.round(sim.baseAtk * 0.6));
            let hitCount = 0;
            for (let i = 0; i < sim.enemies.length; i += 1) {
              const e = sim.enemies[i]!;
              if (!e.alive || e.deck !== plate.deck) continue;
              hitCount += 1;
              e.chargeProgress = Math.max(0, e.chargeProgress - 0.15);
              applyEnemyDamage(sim, e, plateDmg, false, DMG_TABLE);
            }
            if (hitCount === 0) {
              addSquadEnergy(sim, 4);
              sim.chestBonusCoins += 1;
            }
            sim.eventBus.push(
              'pressure-plate-trigger',
              collider.x,
              collider.y,
              plateDmg,
              hitCount,
              plate.id,
            );
            triggerMechSynergyPassives(sim, collider.x, collider.y);
          } else if (collider.tag === 'curse-tile' && collider.kind === 'circle') {
            const curse = sim.curseTileById.get(collider.id);
            if (!curse || curse.dispelled) return;
            const cx = curse.x;
            const cy = curse.y;
            const cDeck = curse.deck;
            const casterId = curse.casterId;
            removeCurseTile(sim, curse.id);

            const caster = sim.enemyById.get(casterId);
            const target =
              caster?.alive && caster.deck === cDeck ? caster : findPriorityAliveEnemy(sim, cDeck);
            let counterDmg = 0;
            if (target) {
              counterDmg = Math.max(2, Math.round(sim.baseAtk * 1.35));
              target.chargeProgress = Math.max(0, target.chargeProgress - 0.3);
              applyEnemyDamage(sim, target, counterDmg, true, DMG_TABLE);
              spawnArcProjectile(sim, cx, cy, target.x, target.y, 'curse-counter', 0.24);
            } else {
              addSquadEnergy(sim, 4);
              sim.chestBonusCoins += 1;
            }
            addSquadEnergy(sim, 10);
            addCombo(sim, 2, { deck: cDeck });
            sim.totalHits += 1;
            sim.eventBus.push(
              'curse-tile-dispel',
              cx,
              cy,
              counterDmg,
              target ? 1 : 0,
              target?.id ?? casterId,
            );
            triggerMechSynergyPassives(sim, cx, cy);
          } else if (collider.tag === 'brazier' && collider.kind === 'circle') {
            if (!triggered) return;
            addCombo(sim, 1, { deck: hitDeck });
            sim.totalHits += 1;
            addSquadEnergy(sim, 4);
            let litCount = 0;
            for (let i = 0; i < sim.braziers.length; i += 1) {
              if (sim.braziers[i]!.isLit()) litCount += 1;
            }
            sim.eventBus.push(
              'brazier-lit',
              collider.x,
              collider.y,
              litCount,
              sim.braziers.length,
              collider.id,
            );
            if (sim.braziers.length > 0 && litCount === sim.braziers.length) {
              for (const b of sim.braziers) b.extinguish();
              const enchantKind = getTableEnchantKind(sim.tableNumber);
              sim.ballEnchantTimer = BALL_ENCHANT_DURATION;
              sim.ballEnchantMaxDuration = BALL_ENCHANT_DURATION;
              sim.ballEnchantKind = enchantKind;
              sim.moltenHammerHitCount = 0;
              sim.eventBus.push(
                'ball-enchant-start',
                collider.x,
                collider.y,
                BALL_ENCHANT_DURATION,
                sim.tableNumber,
                enchantKind,
              );
              triggerMechSynergyPassives(sim, collider.x, collider.y);
            }
          } else if (collider.tag === 'dungeon-chest' && collider.kind === 'circle') {
            const chest = sim.dungeonChest;
            if (!chest || chest.id !== collider.id || chest.hitCooldown > 0 || chest.locks <= 0) {
              return;
            }
            chest.hitCooldown = DUNGEON_CHEST_HIT_COOLDOWN;
            const lockBreak = sim.ballEnchantTimer > 0 ? 2 : 1;
            chest.locks = Math.max(0, chest.locks - lockBreak);
            chest.pulse = 1;
            sim.chestBonusCoins += 2;
            addSquadEnergy(sim, 5);
            addCombo(sim, 1, { deck: hitDeck });
            sim.totalHits += 1;
            sim.eventBus.push(
              'dungeon-chest-hit',
              chest.x,
              chest.y,
              chest.locks,
              lockBreak,
              chest.id,
            );
            if (chest.locks <= 0) {
              const cx = chest.x;
              const cy = chest.y;
              removeDungeonChest(sim);
              unsealDungeonChest(sim, cx, cy);
            }
          } else if (collider.tag === 'prism-turret' && collider.kind === 'circle') {
            if (!triggered || !sim.prismTurret) return;
            const prismDeck = deckFromY(collider.y);
            addCombo(sim, 1, { deck: prismDeck });
            sim.totalHits += 1;
            addSquadEnergy(sim, 4);
            triggerCrystalPrismResonance(sim, collider.x, collider.y, sim.prismTurret.getAngle());
          } else if (collider.tag === 'gravity-well-core' && collider.kind === 'circle') {
            if (!triggered) return;
            addCombo(sim, 1, { deck: hitDeck });
            sim.totalHits += 1;
            addSquadEnergy(sim, 3);
            sim.eventBus.push(
              'gravity-well-pulse',
              collider.x,
              collider.y,
              impactSpeed,
              sim.combo,
              collider.id,
            );
          } else if (collider.tag === 'forge-anvil' && collider.kind === 'circle') {
            if (!triggered || !sim.forgeAnvil) return;
            const anvilDeck = deckFromY(collider.y);
            addCombo(sim, 1, { deck: anvilDeck });
            sim.totalHits += 1;
            addSquadEnergy(sim, 4);
            sim.temperedBallTimer = 2.5;

            const nextHeat = sim.forgeAnvilHeat + 1;
            if (nextHeat >= 3) {
              sim.forgeAnvilHeat = 0;
              sim.forgeAnvil.setHeat(0);
              spawnResonanceWave(sim, collider.x, collider.y, 148, '#ff8c2e', '#ffd166', 0.42);
              const slamDmg = Math.max(2, Math.round(sim.baseAtk * 1.15));
              let hitCount = 0;
              for (let i = 0; i < sim.enemies.length; i += 1) {
                const target = sim.enemies[i]!;
                if (!target.alive || target.deck !== 'upper') continue;
                hitCount += 1;
                const interrupted = interruptOrStaggerEnemy(sim, target, 0.2, true, false);
                applyEnemyDamage(sim, target, slamDmg, interrupted, DMG_TABLE);
              }
              if (hitCount === 0) {
                addSquadEnergy(sim, EMPTY_DECK_FALLBACK_ENERGY);
              }
              spawnTreasureMotes(sim, collider.x, collider.y, 2, 34);
              sim.eventBus.push(
                'forge-anvil-slam',
                collider.x,
                collider.y,
                hitCount > 0 ? slamDmg : EMPTY_DECK_FALLBACK_ENERGY,
                hitCount,
                collider.id,
              );
              triggerMechSynergyPassives(sim, collider.x, collider.y);
            } else {
              sim.forgeAnvilHeat = nextHeat as 1 | 2;
              sim.forgeAnvil.setHeat(sim.forgeAnvilHeat);
              spawnResonanceWave(sim, collider.x, collider.y, 52, '#ff8c2e', '#ffd166', 0.24);
              sim.eventBus.push(
                'forge-anvil-hit',
                collider.x,
                collider.y,
                sim.forgeAnvilHeat,
                3,
                collider.id,
              );
            }
          } else if (collider.tag === 'pickup-mote' && collider.kind === 'circle') {
            const mote = sim.pickupMoteById.get(collider.id);
            if (!mote || mote.collected) return;
            const mx = mote.x;
            const my = mote.y;
            const mid = mote.id;
            const moteNoUltEnergy = Boolean(mote.noUltEnergy);
            removePickupMote(sim, mid);
            addCombo(sim, 1, { deck: hitDeck });
            sim.totalHits += 1;
            if (!moteNoUltEnergy) {
              addSquadEnergy(sim, 1);
            }
            sim.chestBonusCoins += 1;
            sim.eventBus.push('pickup-mote', mx, my, 1, 0, mid);
          } else if (collider.tag === 'capture-ring') {
            if (!sim.captureRing.isReady()) return;
            const target = selectCaptureTarget(
              sim.enemies,
              sim.layout.captureRing.x,
              sim.layout.captureRing.y,
              sim.unlockedSet,
            );
            if (!target) return;

            const cd = Math.max(
              0.4,
              CAPTURE_RING_BASE_COOLDOWN + sim.pipeline.relicSummary.captureCooldownDelta,
            );
            sim.captureRing.triggerThrow(cd);
            const rate = computeCaptureRate(target, {
              relicBonus: sim.pipeline.relicSummary.captureRateBonus,
              campBonus: sim.campCaptureBonus,
              tableNumber: sim.tableNumber,
              stage: sim.stage,
              squadSize: sim.squad.length,
            });
            target.captureShakeTimer = CAPTURE_SHAKE_DURATION;
            target.pendingCaptureSuccess = sim.combatRng.next() < rate;
            sim.captureProjectile = {
              targetId: target.id,
              startX: sim.layout.captureRing.x,
              startY: sim.layout.captureRing.y,
              endX: target.x,
              endY: target.y,
              elapsed: 0,
              duration: 0.22,
            };
            sim.eventBus.push(
              'capture-throw',
              target.x,
              target.y,
              Math.round(rate * 100),
              0,
              target.id,
            );
          } else if (collider.tag === 'enemy') {
            const enemy = enemyById.get(collider.id);
            if (!enemy?.alive || enemy.hitCooldown > 0) return;

            enemy.hitCooldown = 0.12;
            addCombo(sim, 1, { deck: enemy.deck });
            sim.totalHits += 1;
            addSquadEnergy(sim, 9);
            if (!enemy.alive) return;

            // M2.5b: regular hits push back charge (boosted by support `break_power`);
            // ANY hit in last 30% red danger zone interrupts & breaks!
            const hadTemperedBall = sim.temperedBallTimer > 0;
            if (hadTemperedBall) {
              sim.temperedBallTimer = 0;
            }
            const hadRampSurge = sim.rampSurgeTimer > 0 && sim.rampSurgeBonus > 0;
            const appliedRampSurgeBonus = hadRampSurge ? sim.rampSurgeBonus : 0;
            if (hadRampSurge) {
              sim.rampSurgeTimer = 0;
              sim.rampSurgeBonus = 0;
            }
            const staggerAmount =
              (0.12 + sim.pipeline.relicSummary.extraStaggerFraction) *
                (1 + sim.supportBreakPowerBonus) +
              (hadTemperedBall ? 0.15 : 0) +
              (hadRampSurge ? 0.12 : 0);
            const highSpeedBreak = impactSpeed >= 1080;
            interruptOrStaggerEnemy(sim, enemy, staggerAmount, true, highSpeedBreak);

            const activeEnchant = sim.ballEnchantTimer > 0 ? sim.ballEnchantKind : null;
            if (activeEnchant === 'molten-hammer') {
              enemy.moltenVulnerableTimer = 4.0;
            }
            const hasMoltenVuln = enemy.moltenVulnerableTimer > 0;
            const isHighSpeedCrit = impactSpeed >= 940;
            const coinRankMaxBonus =
              sim.rankLevel >= MAX_RANK_LEVEL ? sim.supportMaxRankBallDmgBonus : 0;
            const breakdown = sim.pipeline.computeDamage({
              baseAtk: sim.baseAtk,
              impactSpeed,
              attackerElement: sim.leaderElement,
              defenderElement: enemy.element,
              combo: sim.combo,
              isBroken: enemy.broken,
              isBossOrElite: enemy.isBoss || enemy.isElite,
              rankDmgMult: getRankDmgMultiplier(sim.rankLevel),
              breakPowerBonus: sim.supportBreakPowerBonus,
              coinRankMaxBonus,
              isCrit: isHighSpeedCrit,
              enchantBreakCritBonus: activeEnchant === 'starfall' ? 0.35 : 0,
              temperedBonus: hadTemperedBall ? 0.2 : 0,
              moltenVulnBonus: hasMoltenVuln ? 0.25 : 0,
              rampSurgeBonus: appliedRampSurgeBonus,
            });

            applyEnemyDamage(
              sim,
              enemy,
              breakdown.damage,
              isHighSpeedCrit ||
                breakdown.elementMult > 1 ||
                enemy.broken ||
                hadTemperedBall ||
                hadRampSurge ||
                hasMoltenVuln,
              'ballDirect',
            );

            // Table-specific Enchanted Ball procs (strictly same-deck)
            if (activeEnchant === 'venom-fire') {
              const splashDmg = Math.max(1, Math.round(breakdown.damage * 0.5));
              spawnResonanceWave(sim, enemy.x, enemy.y, 72, '#4ee28a', '#ff9f43', 0.28);
              let splashed = 0;
              for (let i = 0; i < sim.enemies.length; i += 1) {
                const other = sim.enemies[i]!;
                if (!other.alive || other.id === enemy.id || other.deck !== enemy.deck) continue;
                splashed += 1;
                applyEnemyDamage(sim, other, splashDmg, false, DMG_TABLE);
                spawnArcProjectile(sim, enemy.x, enemy.y, other.x, other.y, 'spore', 0.21);
              }
              sim.eventBus.push(
                'enchant-proc',
                enemy.x,
                enemy.y,
                splashed > 0 ? splashDmg : 0,
                1,
                enemy.id,
              );
            } else if (activeEnchant === 'frost-prism') {
              if (enemy.alive && enemy.freezeCooldown <= 0) {
                enemy.freezeTimer = 2.0;
                enemy.freezeCooldown = 4.0;
              }
              let nearest: SimEnemy | null = null;
              let bestDistSq = Number.POSITIVE_INFINITY;
              for (let i = 0; i < sim.enemies.length; i += 1) {
                const other = sim.enemies[i]!;
                if (!other.alive || other.id === enemy.id || other.deck !== enemy.deck) continue;
                const dSq = (other.x - enemy.x) ** 2 + (other.y - enemy.y) ** 2;
                if (dSq < bestDistSq) {
                  bestDistSq = dSq;
                  nearest = other;
                }
              }
              let refractDmg = 0;
              if (nearest) {
                refractDmg = Math.max(1, Math.round(sim.baseAtk * 0.6));
                applyEnemyDamage(sim, nearest, refractDmg, false, DMG_TABLE);
                if (bestDistSq <= 160 * 160) {
                  spawnFrostArc(sim, enemy.x, enemy.y, nearest.x, nearest.y);
                } else {
                  spawnArcProjectile(
                    sim,
                    enemy.x,
                    enemy.y,
                    nearest.x,
                    nearest.y,
                    'crystal-shard',
                    0.22,
                  );
                }
              }
              sim.eventBus.push(
                'enchant-proc',
                nearest ? nearest.x : enemy.x,
                nearest ? nearest.y : enemy.y,
                refractDmg,
                2,
                nearest?.id ?? enemy.id,
              );
            } else if (activeEnchant === 'starfall') {
              sim.eventBus.push('enchant-proc', enemy.x, enemy.y, breakdown.damage, 3, enemy.id);
            } else if (activeEnchant === 'molten-hammer') {
              sim.moltenHammerHitCount += 1;
              if (sim.moltenHammerHitCount >= 2) {
                sim.moltenHammerHitCount = 0;
                const sparkRadius = 95;
                const sparkDmg = Math.max(1, Math.round(sim.baseAtk * 0.45));
                spawnResonanceWave(sim, enemy.x, enemy.y, sparkRadius, '#ff8c2e', '#ffd166', 0.3);
                let splashed = 0;
                for (let i = 0; i < sim.enemies.length; i += 1) {
                  const other = sim.enemies[i]!;
                  if (!other.alive || other.id === enemy.id || other.deck !== enemy.deck) continue;
                  if (Math.hypot(other.x - enemy.x, other.y - enemy.y) > sparkRadius) continue;
                  splashed += 1;
                  applyEnemyDamage(sim, other, sparkDmg, false, DMG_TABLE);
                  spawnArcProjectile(sim, enemy.x, enemy.y, other.x, other.y, 'molten-slag', 0.19);
                }
                sim.eventBus.push(
                  'enchant-proc',
                  enemy.x,
                  enemy.y,
                  splashed > 0 ? sparkDmg : 0,
                  4,
                  enemy.id,
                );
              } else {
                sim.eventBus.push('enchant-proc', enemy.x, enemy.y, 0, 4, enemy.id);
              }
            }

            if (sim.supportBreakPowerBonus > 0 || coinRankMaxBonus > 0) {
              for (let i = 0; i < sim.supportPassives.length; i += 1) {
                const p = sim.supportPassives[i]!;
                if (p.cooldownTimer > 0) continue;
                if (p.kind === 'break_power' && sim.supportBreakPowerBonus > 0) {
                  p.procFlashTimer = 0.7;
                  p.cooldownTimer = 0.75;
                  p.procCount += 1;
                  sim.eventBus.push(
                    'passive-proc',
                    enemy.x,
                    enemy.y,
                    Math.round(p.effectiveValue * 100),
                    p.slotIndex,
                    p.creatureId,
                  );
                } else if (p.kind === 'coin_rank_boost' && coinRankMaxBonus > 0) {
                  p.procFlashTimer = 0.7;
                  p.cooldownTimer = 2.0;
                  p.procCount += 1;
                }
              }
            }
          }
        },
      },
    );
  } finally {
    sim.isSteppingPhysics = false;
    flushPendingDynamicColliderRemovals(sim);
  }

  // Prune exited balls from sensor presence sets after physics step
  for (const r of sim.rollovers) r.syncBallPresence(sim.world.balls);
  sim.myceliumRing?.syncBallPresence(sim.world.balls);
  for (const g of sim.runeGates) g.syncBallPresence(sim.world.balls);
  for (const sp of sim.spinners) sp.syncBallPresence(sim.world.balls);
  for (const plate of sim.pressurePlates) plate.syncBallPresence(sim.world.balls);
  for (const brazier of sim.braziers) brazier.syncBallPresence(sim.world.balls);

  const simDt = steps * SUB_DT;
  sim.elapsedSeconds += simDt;
  if (sim.ultChargeLockTimer > 0) {
    sim.ultChargeLockTimer = Math.max(0, sim.ultChargeLockTimer - simDt);
  }
  if (sim.ultCooldownTimer > 0) {
    sim.ultCooldownTimer = Math.max(0, sim.ultCooldownTimer - simDt);
    if (sim.ultCooldownTimer === 0) {
      syncLeaderUltReadyCue(sim);
    }
  }
  if (sim.railArcCooldown > 0) {
    sim.railArcCooldown = Math.max(0, sim.railArcCooldown - simDt);
  }
  if (sim.railBoostTimer > 0) {
    sim.railBoostTimer = Math.max(0, sim.railBoostTimer - simDt);
  }
  if (sim.temperedBallTimer > 0) {
    sim.temperedBallTimer = Math.max(0, sim.temperedBallTimer - simDt);
  }
  if (sim.bellowsBoostTimer > 0) {
    sim.bellowsBoostTimer = Math.max(0, sim.bellowsBoostTimer - simDt);
  }
  if (sim.guardPostCounterCooldown > 0) {
    sim.guardPostCounterCooldown = Math.max(0, sim.guardPostCounterCooldown - simDt);
  }
  if (sim.rampComboTimer > 0 && sim.waveTransitionTimer <= 0) {
    sim.rampComboTimer = Math.max(0, sim.rampComboTimer - simDt);
    if (sim.rampComboTimer === 0) {
      sim.rampComboCount = 0;
    }
  }
  if (sim.rampSurgeTimer > 0) {
    sim.rampSurgeTimer = Math.max(0, sim.rampSurgeTimer - simDt);
    if (sim.rampSurgeTimer === 0) {
      sim.rampSurgeBonus = 0;
    }
  }
  for (let i = 0; i < sim.supportPassives.length; i += 1) {
    const p = sim.supportPassives[i]!;
    if (p.cooldownTimer > 0) {
      p.cooldownTimer = Math.max(0, p.cooldownTimer - simDt);
    }
    if (p.procFlashTimer > 0) {
      p.procFlashTimer = Math.max(0, p.procFlashTimer - simDt);
    }
  }

  // Update Overdrive timer (8s double spinner combo/rank yield + 2-charge center pad; spinner ult energy stays capped)
  if (sim.overdriveTimer > 0) {
    sim.overdriveTimer = Math.max(0, sim.overdriveTimer - simDt);
    if (sim.overdriveTimer === 0) {
      sim.myceliumRing?.setChargeStep(1);
      for (const sp of sim.spinners) sp.overdriveMult = 1;
    }
  }

  // Settle Spinner damped rotation ticks (capped base energy <= 6 per spin even during Overdrive)
  const spinnerMult = sim.overdriveTimer > 0 ? 2 : 1;
  const maxSpinEnergy =
    spinnerMult > 1 ? SPINNER_MAX_BASE_ENERGY_OVERDRIVE : SPINNER_MAX_BASE_ENERGY_NORMAL;
  for (const sp of sim.spinners) {
    sp.overdriveMult = spinnerMult;
    const ticksDone = sp.consumeTicks(simDt);
    if (ticksDone > 0 && sim.status === 'playing') {
      const vis = sp.getVisualState();
      const spinnerDeck = deckFromY(vis.y);
      for (let t = 0; t < ticksDone; t += 1) {
        addCombo(sim, spinnerMult, { grantRelicEnergy: false, deck: spinnerDeck });
        const remaining = Math.max(0, maxSpinEnergy - sp.spinEnergyGranted);
        const energyGrant = Math.min(1, remaining);
        if (energyGrant > 0) {
          sp.spinEnergyGranted += energyGrant;
          addSquadEnergy(sim, energyGrant);
        }
        addTableRankEnergy(sim, spinnerMult);
        sim.eventBus.push('spinner-tick', vis.x, vis.y, spinnerMult, sp.pendingTicks, sp.id);
      }
      triggerMechSynergyPassives(sim, vis.x, vis.y);
    }
  }

  // Update Cross-Shot Combo Insert countdown
  if (sim.comboShotTarget.timer > 0 && sim.waveTransitionTimer <= 0) {
    sim.comboShotTarget.timer = Math.max(0, sim.comboShotTarget.timer - simDt);
    if (sim.comboShotTarget.timer === 0) {
      sim.comboShotTarget.target = null;
      sim.comboShotTarget.chainCount = 0;
    }
  }

  // Update Ball Enchant countdown
  if (sim.ballEnchantTimer > 0) {
    sim.ballEnchantTimer = Math.max(0, sim.ballEnchantTimer - simDt);
    if (sim.ballEnchantTimer === 0) {
      sim.ballEnchantKind = null;
      sim.world.enemyExtraHitRadius = 0;
    }
  }

  // Spawn 1 Sealed Dungeon Chest ~3s into each dungeon stage (prioritizing open safe slots)
  if (
    sim.mode === 'dungeon' &&
    sim.status === 'playing' &&
    !sim.dungeonChestSpawnedThisStage &&
    sim.elapsedSeconds >= sim.dungeonChestSpawnDelay
  ) {
    spawnSealedDungeonChest(sim);
  }
  if (sim.dungeonChest) {
    if (sim.dungeonChest.hitCooldown > 0) {
      sim.dungeonChest.hitCooldown = Math.max(0, sim.dungeonChest.hitCooldown - simDt);
    }
    if (sim.dungeonChest.pulse > 0) {
      sim.dungeonChest.pulse = Math.max(0, sim.dungeonChest.pulse - simDt * 4.5);
    }
  }

  const activeBallDecks = getActiveBallDecks(sim);

  // Update Curse Tiles TTL -> pause while no live ball occupies that deck;
  // timeout boosts caster charge by +0.25 (capped at 0.90 so returning players still have reaction time)
  for (let i = sim.curseTiles.length - 1; i >= 0; i -= 1) {
    const curse = sim.curseTiles[i]!;
    if (activeBallDecks.has(curse.deck)) {
      curse.ttl -= simDt;
    }
    if (curse.ttl <= 0 || curse.dispelled) {
      const cx = curse.x;
      const cy = curse.y;
      const casterId = curse.casterId;
      const wasDispelled = curse.dispelled;
      removeCurseTile(sim, curse.id);
      if (!wasDispelled && sim.status === 'playing') {
        const caster = sim.enemyById.get(casterId);
        if (caster?.alive) {
          caster.chargeProgress = Math.max(
            caster.chargeProgress,
            Math.min(0.9, caster.chargeProgress + 0.25),
          );
        }
        sim.eventBus.push('curse-tile-explode', cx, cy, 25, 0, casterId);
      }
    }
  }

  // Update Echo Bumpers & Pickup Motes TTL/cooldowns and prune expired entities
  for (let i = sim.echoBumpers.length - 1; i >= 0; i -= 1) {
    const echo = sim.echoBumpers[i]!;
    if (echo.hitCooldown > 0) echo.hitCooldown = Math.max(0, echo.hitCooldown - simDt);
    if (echo.pulse > 0) echo.pulse = Math.max(0, echo.pulse - simDt * 5);
    echo.ttl -= simDt;
    if (echo.ttl <= 0) {
      removeEchoBumper(sim, echo.id);
    }
  }
  for (let i = sim.pickupMotes.length - 1; i >= 0; i -= 1) {
    const mote = sim.pickupMotes[i]!;
    mote.ttl -= simDt;
    if (mote.ttl <= 0 || mote.collected) {
      removePickupMote(sim, mote.id);
    }
  }

  // Track upward return rail climbs -> trigger Break Arc when exiting to upper deck
  for (const b of sim.world.balls) {
    if (b.respawnTimer > 0 || b.inLaunchLane || b.elevation === 'elevated') {
      sim.ballInReturnRailIds.delete(b.id);
      continue;
    }
    if (isInReturnRailZone(b.x, b.y) && b.vy < -80) {
      if (sim.railBoostTimer > 0 && b.vy > -820) {
        b.vy = -820;
        sim.railBoostTimer = 0;
      } else if (sim.bellowsBoostTimer > 0 && b.vy > -780) {
        b.vy = Math.max(-780, b.vy - 120 * simDt * 60);
      } else if (sim.rampSurgeTimer > 0 && b.vy > -760) {
        b.vy = Math.max(-760, b.vy - 95 * simDt * 60);
      }
      sim.ballInReturnRailIds.add(b.id);
    } else if (sim.ballInReturnRailIds.has(b.id) && b.y < 512) {
      sim.ballInReturnRailIds.delete(b.id);
      if (sim.bellowsBoostTimer > 0) {
        sim.temperedBallTimer = Math.max(sim.temperedBallTimer, 2.5);
      }
      if (sim.railArcCooldown <= 0 && sim.status === 'playing') {
        triggerReturnRailArc(sim, b.x, b.y);
      }
    } else if (b.y > 860) {
      sim.ballInReturnRailIds.delete(b.id);
    }
  }

  // Detect first safe upper->lower drop for Tier 2 newbie toast
  const mainBall = sim.world.ball;
  if (!mainBall.inLaunchLane && mainBall.respawnTimer <= 0) {
    const curDeck: ActiveDeck = mainBall.y < DECK_SPLIT_Y ? 'upper' : 'lower';
    if (
      !sim.safeDropEmitted &&
      sim.prevBallDeck === 'upper' &&
      curDeck === 'lower' &&
      mainBall.y > 668
    ) {
      sim.safeDropEmitted = true;
      sim.eventBus.push('deck-drop-safe', mainBall.x, mainBall.y, 0, 0, 'safe-drop');
    }
    sim.prevBallDeck = curDeck;
  }

  // Handle lower-deck drain penalty (with bubble_charm free drain save & heart_sustain first-drain shield)
  if (sim.world.drainCount > prevDrainCount) {
    if (sim.freeDrainSavesLeft > 0) {
      sim.freeDrainSavesLeft -= 1;
      sim.eventBus.push('bubble-saved', sim.layout.playfieldCenterX, sim.layout.height - 20, 1);
    } else {
      // Preserve combo during wave transition grace buffer
      if (sim.waveTransitionTimer <= 0) {
        sim.combo = 0;
      }
      let drainDamage = DRAIN_DAMAGE_HP;
      for (let i = 0; i < sim.supportPassives.length; i += 1) {
        const p = sim.supportPassives[i]!;
        if (
          p.kind === 'heart_sustain' &&
          p.firstDrainShieldAvailable &&
          p.firstDrainMitigationHp > 0 &&
          drainDamage > 0
        ) {
          const mitigation = roundToHalfHeart(
            Math.min(drainDamage, p.firstDrainMitigationHp),
            HP_PER_HALF_HEART,
          );
          p.firstDrainShieldAvailable = false;
          p.procFlashTimer = 0.7;
          p.procCount += 1;
          drainDamage = roundToHalfHeart(Math.max(0, drainDamage - mitigation), 0);
          grantBottomShield(sim.world, 3);
          sim.eventBus.push(
            'passive-proc',
            sim.layout.playfieldCenterX,
            sim.layout.height - 32,
            mitigation,
            p.slotIndex,
            p.creatureId,
          );
        }
      }
      if (drainDamage > 0) {
        applyTeamDamage(sim, drainDamage);
      }
    }
  }

  // Update mechanic animations & timers
  for (const mech of sim.mechanics) {
    mech.update(simDt);
  }

  // Update flying capture ball, curved arc projectiles, resonance waves & frost crackle arcs
  if (sim.captureProjectile) {
    sim.captureProjectile.elapsed += simDt;
    if (sim.captureProjectile.elapsed >= sim.captureProjectile.duration) {
      sim.captureProjectile = null;
    }
  }
  for (let i = sim.arcProjectiles.length - 1; i >= 0; i -= 1) {
    const proj = sim.arcProjectiles[i]!;
    proj.elapsed += simDt;
    if (proj.elapsed >= proj.duration) {
      sim.arcProjectiles.splice(i, 1);
    }
  }
  for (let i = sim.resonanceWaves.length - 1; i >= 0; i -= 1) {
    const wave = sim.resonanceWaves[i]!;
    wave.elapsed += simDt;
    if (wave.elapsed >= wave.duration) {
      sim.resonanceWaves.splice(i, 1);
    }
  }
  for (let i = sim.frostArcs.length - 1; i >= 0; i -= 1) {
    const arc = sim.frostArcs[i]!;
    arc.elapsed += simDt;
    if (arc.elapsed >= arc.duration) {
      sim.frostArcs.splice(i, 1);
    }
  }

  // Update enemies (cooldowns, freeze timers, break timers, capture shake resolution)
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const enemy = sim.enemies[i]!;
    if (enemy.hitCooldown > 0) enemy.hitCooldown = Math.max(0, enemy.hitCooldown - simDt);
    if (enemy.mercyInvulnTimer > 0) {
      enemy.mercyInvulnTimer = Math.max(0, enemy.mercyInvulnTimer - simDt);
    }
    if (enemy.hitFlash > 0) enemy.hitFlash = Math.max(0, enemy.hitFlash - simDt * 5.5);
    if (enemy.squash > 0) enemy.squash = Math.max(0, enemy.squash - simDt * 6.5);
    if (enemy.freezeTimer > 0) enemy.freezeTimer = Math.max(0, enemy.freezeTimer - simDt);
    if (enemy.freezeCooldown > 0) enemy.freezeCooldown = Math.max(0, enemy.freezeCooldown - simDt);
    if (enemy.moltenVulnerableTimer > 0) {
      enemy.moltenVulnerableTimer = Math.max(0, enemy.moltenVulnerableTimer - simDt);
    }
    if (enemy.captureCooldown > 0) {
      enemy.captureCooldown = Math.max(0, enemy.captureCooldown - simDt);
    }
    if (enemy.broken) {
      enemy.breakTimer = Math.max(0, enemy.breakTimer - simDt);
      if (enemy.breakTimer === 0) {
        enemy.broken = false;
      }
    }
    if (enemy.alive && enemy.captureShakeTimer > 0) {
      enemy.captureShakeTimer = Math.max(0, enemy.captureShakeTimer - simDt);
      if (enemy.captureShakeTimer === 0) {
        if (enemy.pendingCaptureSuccess) {
          enemy.captured = true;
          enemy.alive = false;
          enemy.collider.active = false;
          sim.capturedCreatureIds.push(enemy.creatureId);
          sim.unlockedSet.add(enemy.creatureId);
          addTableRankEnergy(
            sim,
            enemy.isElite ? RANK_ENERGY_REWARDS.eliteOrChest : RANK_ENERGY_REWARDS.normalEnemy,
          );
          sim.eventBus.push('capture-success', enemy.x, enemy.y, 1, 0, enemy.creatureId);

          // M2.5c orthogonal in-run squad auto-join (< 3 & unique ID) or in-table +8% bond stack (max 3)
          const alreadyInSquad = sim.squad.some((m) => m.creatureId === enemy.creatureId);
          if (sim.squad.length < 3 && !alreadyInSquad) {
            const cfg = getCreature(enemy.creatureId);
            const newSlotIndex = sim.squad.length;
            sim.squad.push({
              slotIndex: newSlotIndex,
              role: 'support',
              creatureId: enemy.creatureId,
              name: cfg.name,
              element: cfg.element,
              color: cfg.color,
              accentColor: cfg.accentColor,
              shape: cfg.shape,
              skillName: cfg.skill.name,
              passiveShortLabel: cfg.passive.shortLabel,
              skillLevel: 1,
              maxEnergy: getScaledSkillEnergyCost(cfg.maxEnergy, 1),
              energy: 0,
            });
            if (newSlotIndex === 1 || newSlotIndex === 2) {
              sim.supportPassives.push(buildSupportPassiveState(newSlotIndex, enemy.creatureId, 1));
            }
            recomputeSquadStats(sim);
            sim.eventBus.push(
              'squad-joined',
              enemy.x,
              enemy.y,
              sim.squad.length,
              0,
              enemy.creatureId,
            );
          } else {
            if (sim.tableBondStacks < MAX_TABLE_BOND_STACKS) {
              sim.tableBondStacks += 1;
              recomputeSquadStats(sim);
            }
            sim.eventBus.push(
              'bond-stack-up',
              enemy.x,
              enemy.y,
              sim.tableBondStacks,
              Math.round((getTableBondMultiplier(sim.tableBondStacks) - 1) * 100),
              enemy.creatureId,
            );
          }

          const nextAlive = findNextAliveEnemyIndex(sim.enemies, sim.activeEnemyIndex);
          if (nextAlive === -1) {
            checkRoomOrWaveCleared(sim);
          } else if (!sim.enemies[sim.activeEnemyIndex]?.alive) {
            sim.activeEnemyIndex = nextAlive;
          }
        } else {
          enemy.captureCooldown = CAPTURE_FAIL_COOLDOWN;
          enemy.squash = 0.8;
          sim.eventBus.push('capture-fail', enemy.x, enemy.y, 0, 0, enemy.id);
        }
      }
    }
  }

  // Same-deck single-enemy action queue & continuous 3-wave transition timer:
  // Leader Ultimate is strictly manual-only (never auto-cast!).
  if (sim.status === 'playing') {
    syncLeaderUltReadyCue(sim);
    if (sim.waveTransitionTimer > 0) {
      sim.waveTransitionTimer = Math.max(0, sim.waveTransitionTimer - simDt);
      if (sim.waveTransitionTimer === 0) {
        spawnNextContinuousWave(sim);
      }
    } else if (sim.mode === 'sandbox' && sim.waveRespawnTimer > 0) {
      sim.waveRespawnTimer = Math.max(0, sim.waveRespawnTimer - simDt);
      if (sim.waveRespawnTimer === 0) {
        respawnWave(sim);
      }
    } else if (activeBallDecks.size > 0) {
      let active = sim.enemies[sim.activeEnemyIndex];
      if (!active?.alive || active.broken || !activeBallDecks.has(active.deck)) {
        const nextIdx = findNextEligibleEnemyIndexOnDecks(
          sim.enemies,
          sim.activeEnemyIndex,
          activeBallDecks,
          sim.camera.activeDeck,
        );
        if (nextIdx >= 0) {
          sim.activeEnemyIndex = nextIdx;
          active = sim.enemies[nextIdx];
        } else {
          active = undefined;
        }
      }
      if (
        active?.alive &&
        !active.broken &&
        active.freezeTimer <= 0 &&
        activeBallDecks.has(active.deck) &&
        active.captureShakeTimer <= 0
      ) {
        const prevCharge = active.chargeProgress;
        active.chargeProgress += simDt / active.chargeDuration;
        if ((active.isElite || active.isBoss) && prevCharge < 0.5 && active.chargeProgress >= 0.5) {
          spawnCurseTileForCaster(sim, active);
        }
        if (active.chargeProgress >= 1) {
          active.chargeProgress = 0;
          active.squash = 0.85;
          applyTeamDamage(sim, active.attackDamage);

          // Flag whether attacking enemy was offscreen above (1), below (2), or onscreen (0)
          const offscreenDir =
            active.y + active.radius < sim.camera.cameraY + 6
              ? 1
              : active.y - active.radius > sim.camera.cameraY + sim.camera.viewportHeight - 6
                ? 2
                : 0;
          sim.eventBus.push(
            'enemy-attack',
            active.x,
            active.y,
            active.attackDamage,
            offscreenDir,
            active.id,
          );
          if (active.isBoss && sim.status === 'playing') {
            spawnBossSporeling(sim);
          }
          const nextIdx = findNextEligibleEnemyIndexOnDecks(
            sim.enemies,
            sim.activeEnemyIndex,
            activeBallDecks,
            sim.camera.activeDeck,
          );
          if (nextIdx >= 0) {
            sim.activeEnemyIndex = nextIdx;
          }
        }
      }
    }
  }

  // Refresh capture target lock after step
  const postTarget = selectCaptureTarget(
    sim.enemies,
    sim.layout.captureRing.x,
    sim.layout.captureRing.y,
    sim.unlockedSet,
  );
  sim.lockedCaptureTargetId = postTarget?.id ?? null;
  sim.captureRing.setAvailable(postTarget !== null);

  // Clear Skill Shot grace once ball drops to lower half of upper deck
  if (sim.skillShotReady && !sim.world.ball.inLaunchLane && sim.world.ball.y > 260) {
    sim.skillShotReady = false;
  }

  // Update twin-deck camera with hysteresis & one-way launch climb
  updateCameraState(sim.camera, sim.world.balls, simDt);

  // Record smooth per-ball trails scaled by Rank (Lv.1: 6, Lv.2-4: 10, Lv.5: 12)
  const maxTrailLen = sim.rankLevel >= RANK_MAX_DMG_LEVEL ? 12 : sim.rankLevel >= 2 ? 10 : 6;
  const activeBallIds = new Set<number>();
  for (let i = 0; i < sim.world.balls.length; i += 1) {
    const b = sim.world.balls[i]!;
    activeBallIds.add(b.id);
    let trail = sim.ballTrails.get(b.id);
    if (!trail) {
      trail = [];
      sim.ballTrails.set(b.id, trail);
    }
    if (b.respawnTimer <= 0) {
      trail.push({ x: b.x, y: b.y });
      while (trail.length > maxTrailLen) {
        trail.shift();
      }
    } else if (trail.length > 0) {
      trail.length = 0;
    }
  }
  for (const id of sim.ballTrails.keys()) {
    if (!activeBallIds.has(id)) {
      sim.ballTrails.delete(id);
    }
  }
  sim.ballTrail = sim.ballTrails.get(sim.world.ball.id) ?? [];

  return steps;
}

export function getRoomHudSnapshot(sim: RoomSimulation): RoomHudSnapshot {
  let enemiesRemaining = 0;
  let hasUpperAlive = false;
  let hasLowerAlive = false;
  let bossEnemy: SimEnemy | null = null;
  for (const enemy of sim.enemies) {
    if (enemy.alive) {
      enemiesRemaining += 1;
      if (enemy.deck === 'upper') hasUpperAlive = true;
      else hasLowerAlive = true;
    }
    if (enemy.isBoss) bossEnemy = enemy;
  }
  const activeBallDecks = getActiveBallDecks(sim);
  const activeEnemy = sim.enemies[sim.activeEnemyIndex];
  const isCharging = Boolean(
    activeEnemy?.alive && !activeEnemy.broken && activeBallDecks.has(activeEnemy.deck),
  );
  const chargingOffscreen =
    isCharging && activeEnemy
      ? activeEnemy.y + activeEnemy.radius < sim.camera.cameraY + 6 ||
        activeEnemy.y - activeEnemy.radius > sim.camera.cameraY + sim.camera.viewportHeight - 6
      : false;
  const offscreenObjectiveDeck: ActiveDeck | null =
    sim.camera.activeDeck === 'lower' && !hasLowerAlive && hasUpperAlive
      ? 'upper'
      : sim.camera.activeDeck === 'upper' && !hasUpperAlive && hasLowerAlive
        ? 'lower'
        : null;

  const stageTargetsRemaining =
    sim.stage === 3 && bossEnemy ? (bossEnemy.alive ? 1 : 0) : enemiesRemaining;

  const leader = sim.squad[0];
  const ultCooldownRounded = Number(sim.ultCooldownTimer.toFixed(2));
  const leaderEnergyFull = Boolean(
    leader && (leader.energy >= leader.maxEnergy || sim.energy >= 100),
  );
  const leaderReady = Boolean(leaderEnergyFull && sim.ultCooldownTimer <= 0);
  const leaderUltimate: LeaderUltimateHud | null = leader
    ? {
        creatureId: leader.creatureId,
        name: leader.name,
        element: leader.element,
        color: leader.color,
        accentColor: leader.accentColor,
        skillName: leader.skillName,
        skillLevel: leader.skillLevel,
        energy: Math.round(leader.energy),
        maxEnergy: leader.maxEnergy,
        ready: leaderReady,
        energyFull: leaderEnergyFull,
        cooldown: ultCooldownRounded,
        cooldownMax: sim.ultCooldownMax,
        hasValidTarget: hasLeaderUltimateTarget(sim, leader.creatureId),
      }
    : null;

  const supports: SupportPassiveHud[] = sim.supportPassives.map((p) => ({
    slotIndex: p.slotIndex,
    creatureId: p.creatureId,
    name: p.name,
    element: p.element,
    color: p.color,
    passiveName: p.passiveName,
    shortLabel: p.shortLabel,
    kind: p.kind,
    level: p.level,
    procActive: p.procFlashTimer > 0,
    procFlashTimer: Number(p.procFlashTimer.toFixed(2)),
  }));

  return {
    hp: sim.hp,
    maxHp: sim.maxHp,
    combo: sim.combo,
    maxCombo: sim.maxCombo,
    energy: Math.round(sim.energy),
    wave: sim.wave,
    waveIndex: sim.waveIndex,
    wavesPerTable: WAVES_PER_TABLE,
    waveTransitionTimer: Number(sim.waveTransitionTimer.toFixed(2)),
    waveBannerText: sim.waveBannerText,
    waveCoinsEarned: sim.waveCoinsEarned,
    wavesCleared: sim.wavesCleared,
    tableNumber: sim.tableNumber,
    stage: sim.stage,
    stageTargetTotal: sim.stageTargetTotal,
    stageTargetsRemaining,
    bossHpRatio: bossEnemy ? clamp(bossEnemy.hp / bossEnemy.maxHp, 0, 1) : null,
    bossName: bossEnemy?.name ?? null,
    chestBonusCoins: sim.chestBonusCoins,
    campHoleHealedThisStage: sim.campHoleHealedThisStage,
    chargingEnemyDeck: isCharging && activeEnemy ? activeEnemy.deck : null,
    chargingEnemyProgress: isCharging && activeEnemy ? activeEnemy.chargeProgress : 0,
    chargingEnemyDanger:
      isCharging && activeEnemy ? activeEnemy.chargeProgress >= DANGER_CHARGE_THRESHOLD : false,
    chargingEnemyOffscreen: chargingOffscreen,
    chargingEnemyName: isCharging && activeEnemy ? activeEnemy.name : null,
    offscreenObjectiveDeck,
    teamDamageFlashSeq: sim.teamDamageFlashSeq,
    lastDamageAmount: sim.lastDamageAmount,
    totalHits: sim.totalHits,
    enemiesRemaining,
    activeEnemyHp: activeEnemy?.alive ? activeEnemy.hp : null,
    inLaunchLane: sim.world.ball.inLaunchLane,
    atPlungerRest: sim.world.ball.atPlungerRest,
    plungerCharge: sim.world.plunger.charge,
    bubbleShieldActive: sim.world.balls.some((b) => b.bubbleShieldTimer > 0),
    freeDrainSavesLeft: sim.freeDrainSavesLeft,
    lastShotSpeed: Math.round(sim.world.lastShotSpeed),
    lastShotZone: sim.world.lastShotZone,
    fps: Math.round(sim.fpsEstimate),
    substeps: sim.world.lastSubsteps,
    drainCount: sim.world.drainCount,
    breezeCount: sim.world.breezeCount,
    loopBreakCount: sim.world.loopBreakCount,
    nudgeCount: sim.world.nudgeCount,
    nudgeCooldown: Number(sim.world.nudgeCooldown.toFixed(2)),
    status: sim.status,
    captureRingActive: sim.lockedCaptureTargetId !== null,
    lockedCaptureTargetId: sim.lockedCaptureTargetId,
    capturedCreatureIds: [...sim.capturedCreatureIds],
    leaderUltimate,
    ultCooldown: ultCooldownRounded,
    ultCooldownMax: sim.ultCooldownMax,
    supports,
    squad: sim.squad.map((m) => {
      const passiveState = sim.supportPassives.find((p) => p.slotIndex === m.slotIndex);
      return {
        slotIndex: m.slotIndex,
        role: m.role,
        creatureId: m.creatureId,
        name: m.name,
        element: m.element,
        color: m.color,
        skillName: m.skillName,
        passiveShortLabel: m.passiveShortLabel,
        skillLevel: m.skillLevel,
        energy: m.slotIndex === 0 ? Math.round(m.energy) : 0,
        maxEnergy: m.maxEnergy,
        ready: m.slotIndex === 0 && leaderReady,
        procActive: Boolean(passiveState && passiveState.procFlashTimer > 0),
      };
    }),
    elapsedSeconds: Math.round(sim.elapsedSeconds),
    damageTaken: sim.damageTaken,
    worldHeight: sim.layout.worldHeight,
    viewportHeight: sim.camera.viewportHeight,
    cameraY: Number(sim.camera.cameraY.toFixed(1)),
    activeDeck: sim.camera.activeDeck,
    cameraMode: sim.camera.mode,
    skillShotLaneIndex: sim.skillShotLaneIndex,
    ballCount: sim.world.balls.length,
    rankLevel: sim.rankLevel,
    rankEnergy: sim.rankEnergy,
    rankProgress: getRankProgressFraction(sim.rankLevel, sim.rankEnergy),
    tableBondStacks: sim.tableBondStacks,
    ballEnchantTimer: Number(sim.ballEnchantTimer.toFixed(2)),
    ballEnchantMaxDuration: sim.ballEnchantMaxDuration,
    ballEnchantKind: sim.ballEnchantKind,
    litBraziers: sim.braziers.filter((b) => b.isLit()).length,
    totalBraziers: sim.braziers.length,
    hasGhostBall: sim.world.balls.some((b) => b.isGhost),
  };
}
