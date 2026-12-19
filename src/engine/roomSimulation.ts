import {
  buildFloor1Encounter,
  DRAIN_DAMAGE_HP,
  FLOOR1_BIOME,
  type MapNodeType,
  type RoomEnemySpawn,
} from '../data/biomes';
import {
  type CreatureVectorShape,
  type ElementType,
  getCreature,
  getScaledSkillEnergyCost,
  getScaledSkillPowerMult,
  hasStarElementBonus,
  STAR_ELEMENT_ENERGY_BONUS,
} from '../data/creatures';
import type { TableHeightOption } from '../game/debugProbe';
import { createSeededRng, deriveSeed, type SeededRng } from '../game/prng';
import {
  type ActiveDeck,
  type CameraMode,
  type CameraState,
  createCameraState,
  updateCameraState,
} from './cameraController';
import {
  CAPTURE_FAIL_COOLDOWN,
  CAPTURE_RING_BASE_COOLDOWN,
  CAPTURE_SHAKE_DURATION,
  computeCaptureRate,
  evaluateMercyBreak,
  MERCY_BREAK_DURATION,
  selectCaptureTarget,
} from './captureSystem';
import { CombatEventBus } from './combatEvents';
import { CombatPipeline, getSquadBaseAttack } from './combatPipeline';
import {
  type CaptureRingMechanic,
  createBuiltInMechanicRegistry,
  type DropTargetMechanic,
  type KickbackMechanic,
  type StarRolloverMechanic,
} from './mechanics/builtInMechanics';
import type { CircleCollider, PhysicsCollider, TableMechanic } from './mechanics/types';
import {
  advancePhysicsFrame,
  createPhysicsWorld,
  type FlipperInput,
  type PhysicsWorld,
  resetBallToLaunchLane,
  type ShotZone,
  SUB_DT,
} from './physics';
import { buildTwinDeckTableLayout, type TableLayout } from './tableBuilder';
import { clamp } from './vector';

export type ControlMode = 'dual' | 'one-hand';
export type RoomMode = 'sandbox' | 'dungeon';
export type RoomStatus = 'playing' | 'victory' | 'defeat';
export type BotSkillProfile = 'normal' | 'skilled';

export interface SimEnemy {
  readonly id: string;
  readonly creatureId: string;
  readonly name: string;
  readonly element: ElementType;
  readonly x: number;
  readonly y: number;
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
  captureCooldown: number;
  captureShakeTimer: number;
  pendingCaptureSuccess: boolean;
  hitFlash: number;
  squash: number;
  chargeProgress: number;
  chargeDuration: number;
  hitCooldown: number;
  collider: CircleCollider;
}

export interface SquadMemberSim {
  readonly slotIndex: number;
  readonly creatureId: string;
  readonly name: string;
  readonly element: ElementType;
  readonly color: string;
  readonly accentColor: string;
  readonly shape: CreatureVectorShape;
  readonly skillName: string;
  readonly skillLevel: number;
  readonly maxEnergy: number;
  energy: number;
}

export interface SquadMemberHud {
  readonly slotIndex: number;
  readonly creatureId: string;
  readonly name: string;
  readonly element: ElementType;
  readonly color: string;
  readonly skillName: string;
  readonly skillLevel: number;
  readonly energy: number;
  readonly maxEnergy: number;
  readonly ready: boolean;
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
  readonly roomType?: Exclude<MapNodeType, 'bonfire'>;
  readonly floor?: number;
  readonly step?: number;
  readonly variantIndex?: number;
  readonly squadIds?: readonly string[];
  readonly skillLevels?: Readonly<Record<string, number>>;
  readonly relicIds?: readonly string[];
  readonly unlockedCreatureIds?: readonly string[];
  readonly hp?: number;
  readonly maxHp?: number;
  readonly roomsClearedThisRun?: number;
  readonly waxMultiplier?: number;
  readonly campCaptureBonus?: number;
  readonly autoFlipperBot?: boolean;
  readonly botProfile?: BotSkillProfile;
  readonly autoSkill?: boolean;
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
  status: RoomStatus;
  captureRingActive: boolean;
  lockedCaptureTargetId: string | null;
  capturedCreatureIds: readonly string[];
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
}

export interface RoomSimulation {
  readonly mode: RoomMode;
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
  readonly captureRing: CaptureRingMechanic;
  readonly mechanicByColliderId: ReadonlyMap<string, TableMechanic>;
  readonly enemies: SimEnemy[];
  readonly enemyById: Map<string, SimEnemy>;
  readonly squad: SquadMemberSim[];
  readonly unlockedSet: Set<string>;
  readonly capturedCreatureIds: string[];
  readonly baseAtk: number;
  readonly leaderElement: ElementType;
  readonly leaderColor: string;
  readonly leaderAccentColor: string;
  readonly starChargeMult: number;
  readonly campCaptureBonus: number;
  viewportHeight: number;
  autoFlipperBot: boolean;
  botProfile: BotSkillProfile;
  autoSkill: boolean;
  wireframe: boolean;
  controlMode: ControlMode;
  status: RoomStatus;
  hp: number;
  maxHp: number;
  damageTaken: number;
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
  captureProjectile: ActiveCaptureProjectile | null;
  bossSummonCounter: number;
  waveRespawnTimer: number;
  skillShotLaneIndex: number;
  skillShotReady: boolean;
  prevLeftPressed: boolean;
  prevRightPressed: boolean;
  ballTrail: { x: number; y: number }[];
  fpsEstimate: number;
  botLeftHoldTimer: number;
  botRightHoldTimer: number;
  botLeftCooldown: number;
  botRightCooldown: number;
  botMissSkipLeft: number;
  botMissSkipRight: number;
}

function buildEnemyFromSpawn(spawn: RoomEnemySpawn, index: number, layout: TableLayout): SimEnemy {
  const cfg = getCreature(spawn.creatureId);
  // On 360x1280 twin-deck, place encounter enemies in verified non-overlapping upper deck slots
  const y = layout.isTwinDeck
    ? spawn.yRatio <= 0.3
      ? 150
      : 396
    : Math.round(layout.height * spawn.yRatio);
  const x = layout.isTwinDeck
    ? spawn.yRatio <= 0.3
      ? layout.playfieldCenterX
      : spawn.x < layout.playfieldCenterX
        ? 78
        : 254
    : spawn.x;
  const id = `enemy-${index}-${spawn.creatureId}`;
  const collider: CircleCollider = {
    kind: 'circle',
    id,
    tag: 'enemy',
    x,
    y,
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
    x,
    y,
    radius: spawn.radius,
    maxHp: spawn.maxHp,
    attackDamage: spawn.attackDamage,
    capturable: spawn.isChest ? false : cfg.capturable,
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
    captureCooldown: 0,
    captureShakeTimer: 0,
    pendingCaptureSuccess: false,
    hitFlash: 0,
    squash: 0,
    chargeProgress: 0,
    chargeDuration: spawn.chargeDuration,
    hitCooldown: 0,
    collider,
  };
}

function createSandboxEnemies(layout: TableLayout): SimEnemy[] {
  const mapping: readonly { creatureId: string; anchorIdx: number }[] = [
    { creatureId: 'coal_dragon', anchorIdx: 0 },
    { creatureId: 'slime_drop', anchorIdx: 1 },
    { creatureId: 'shroom_calf', anchorIdx: 2 },
  ];
  return layout.enemyAnchors.map((anchor, index) => {
    const creatureId = mapping[index]?.creatureId ?? 'slime_drop';
    const cfg = getCreature(creatureId);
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
      creatureId,
      name: anchor.name,
      element: cfg.element,
      x: anchor.x,
      y: anchor.y,
      radius: anchor.radius,
      maxHp: anchor.maxHp,
      attackDamage: 5,
      capturable: true,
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
      captureCooldown: 0,
      captureShakeTimer: 0,
      pendingCaptureSuccess: false,
      hitFlash: 0,
      squash: 0,
      chargeProgress: 0,
      chargeDuration: 9.5 + index * 0.7,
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
  const roomType = options?.roomType ?? 'normal';
  const floor = options?.floor ?? 1;
  const step = options?.step ?? 1;
  const layout = buildTwinDeckTableLayout();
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

  const enemies =
    mode === 'dungeon'
      ? buildFloor1Encounter(roomType, step, options?.variantIndex ?? seed).map((spawn, idx) =>
          buildEnemyFromSpawn(spawn, idx, layout),
        )
      : createSandboxEnemies(layout);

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
      creatureId,
      name: cfg.name,
      element: cfg.element,
      color: cfg.color,
      accentColor: cfg.accentColor,
      shape: cfg.shape,
      skillName: cfg.skill.name,
      skillLevel,
      maxEnergy: getScaledSkillEnergyCost(cfg.maxEnergy, skillLevel),
      energy: 0,
    };
  });

  const leaderCfg = getCreature(squadIds[0] ?? 'ember_fox');
  const pipeline = new CombatPipeline(options?.relicIds ?? []);
  const world = createPhysicsWorld(layout, seed, dynamicColliders, {
    disableBreezeNudge: options?.disableBreezeNudge,
  });
  if (pipeline.relicSummary.startShieldSeconds > 0) {
    world.ball.bubbleShieldTimer = Math.max(
      world.ball.bubbleShieldTimer,
      pipeline.relicSummary.startShieldSeconds,
    );
  }

  const cameraMode: CameraMode = options?.cameraMode ?? 'discrete-640';
  const camera = createCameraState(layout.worldHeight, viewportHeight, cameraMode);

  const eventBus = new CombatEventBus(128);
  const combatRng = createSeededRng(deriveSeed(seed, floor, `${roomType}-${step}`, 'combat'));
  const maxHp = options?.maxHp ?? 100;
  const startHp = Math.min(maxHp, options?.hp ?? maxHp);

  return {
    mode,
    roomType,
    floor,
    roomsClearedThisRun: options?.roomsClearedThisRun ?? 0,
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
    captureRing,
    mechanicByColliderId,
    enemies,
    enemyById,
    squad,
    unlockedSet: new Set(options?.unlockedCreatureIds ?? squadIds),
    capturedCreatureIds: [],
    baseAtk: getSquadBaseAttack(squadIds, options?.waxMultiplier ?? 1),
    leaderElement: leaderCfg.element,
    leaderColor: leaderCfg.color,
    leaderAccentColor: leaderCfg.accentColor,
    starChargeMult: hasStarElementBonus(squadIds) ? STAR_ELEMENT_ENERGY_BONUS : 1,
    campCaptureBonus: options?.campCaptureBonus ?? 0,
    viewportHeight,
    autoFlipperBot: options?.autoFlipperBot ?? false,
    botProfile: options?.botProfile ?? 'skilled',
    autoSkill: options?.autoSkill ?? false,
    wireframe: options?.wireframe ?? false,
    controlMode: options?.controlMode ?? 'dual',
    status: 'playing',
    hp: startHp,
    maxHp,
    damageTaken: 0,
    elapsedSeconds: 0,
    freeDrainSavesLeft: pipeline.relicSummary.freeDrainSavesPerRoom,
    combo: 0,
    maxCombo: 0,
    energy: 0,
    wave: 1,
    totalHits: 0,
    activeEnemyIndex: 0,
    lockedCaptureTargetId: null,
    captureProjectile: null,
    bossSummonCounter: 0,
    waveRespawnTimer: 0,
    skillShotLaneIndex: 1,
    skillShotReady: true,
    prevLeftPressed: false,
    prevRightPressed: false,
    ballTrail: [],
    fpsEstimate: 60,
    botLeftHoldTimer: 0,
    botRightHoldTimer: 0,
    botLeftCooldown: 0,
    botRightCooldown: 0,
    botMissSkipLeft: 0,
    botMissSkipRight: 0,
  };
}

function findNextAliveEnemyIndex(enemies: readonly SimEnemy[], startAfter: number): number {
  const len = enemies.length;
  for (let offset = 1; offset <= len; offset += 1) {
    const idx = (startAfter + offset) % len;
    if (enemies[idx]?.alive) return idx;
  }
  return -1;
}

function addSquadEnergy(sim: RoomSimulation, baseGain: number): void {
  const gain = (baseGain + sim.pipeline.relicSummary.extraEnergyOnCombo) * sim.starChargeMult;
  for (let i = 0; i < sim.squad.length; i += 1) {
    const member = sim.squad[i]!;
    member.energy = Math.min(member.maxEnergy, member.energy + gain);
  }
  const leader = sim.squad[0];
  sim.energy = leader ? Math.min(100, Math.round((leader.energy / leader.maxEnergy) * 100)) : 0;
}

function applyTeamDamage(sim: RoomSimulation, amount: number): void {
  if (amount <= 0 || sim.status !== 'playing') return;
  sim.damageTaken += amount;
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

function checkRoomOrWaveCleared(sim: RoomSimulation): void {
  const anyAlive = sim.enemies.some((e) => e.alive);
  if (anyAlive) return;

  if (sim.mode === 'dungeon') {
    if (sim.status === 'playing') {
      sim.status = 'victory';
      sim.eventBus.push(
        'room-cleared',
        sim.layout.playfieldCenterX,
        sim.layout.height * 0.32,
        sim.capturedCreatureIds.length,
      );
    }
    return;
  }

  if (sim.waveRespawnTimer <= 0) {
    sim.waveRespawnTimer = 1.1;
    sim.hp = Math.min(sim.maxHp, sim.hp + 8);
    sim.eventBus.push(
      'wave-cleared',
      sim.layout.playfieldCenterX,
      sim.layout.height * 0.3,
      sim.wave,
    );
  }
}

function applyEnemyDamage(
  sim: RoomSimulation,
  enemy: SimEnemy,
  rawDamage: number,
  isCrit: boolean,
): void {
  const mercy = evaluateMercyBreak(enemy, rawDamage, sim.unlockedSet);
  enemy.hp = Math.max(0, enemy.hp - mercy.finalDamage);
  enemy.hitFlash = 1;
  enemy.squash = 1;

  sim.eventBus.push('enemy-hit', enemy.x, enemy.y, mercy.finalDamage, isCrit ? 1 : 0, enemy.id);

  if (mercy.triggeredMercy) {
    enemy.mercyBreakTriggered = true;
    enemy.broken = true;
    enemy.breakTimer = MERCY_BREAK_DURATION;
    enemy.chargeProgress = 0;
    sim.eventBus.push('mercy-break', enemy.x, enemy.y, 1, 0, enemy.id);
    return;
  }

  if (enemy.hp <= 0) {
    enemy.alive = false;
    enemy.collider.active = false;
    sim.eventBus.push('enemy-defeated', enemy.x, enemy.y, mercy.finalDamage, 0, enemy.id);

    const nextAlive = findNextAliveEnemyIndex(sim.enemies, sim.activeEnemyIndex);
    if (nextAlive === -1) {
      checkRoomOrWaveCleared(sim);
    } else if (!sim.enemies[sim.activeEnemyIndex]?.alive) {
      sim.activeEnemyIndex = nextAlive;
    }
  }
}

function spawnBossSporeling(sim: RoomSimulation): void {
  const aliveSummons = sim.enemies.filter((e) => e.alive && e.creatureId === FLOOR1_BIOME.summonId);
  if (aliveSummons.length >= 2) return;

  const slotPositions = [
    { x: 78, yRatio: 0.49 },
    { x: 254, yRatio: 0.49 },
  ];
  const slot =
    slotPositions.find((p) => !aliveSummons.some((s) => Math.abs(s.x - p.x) < 25)) ??
    slotPositions[0]!;

  sim.bossSummonCounter += 1;
  const spawned = buildEnemyFromSpawn(
    {
      creatureId: FLOOR1_BIOME.summonId,
      x: slot.x,
      yRatio: slot.yRatio,
      radius: 17,
      maxHp: 56,
      attackDamage: 5,
      chargeDuration: 9.8,
    },
    100 + sim.bossSummonCounter,
    sim.layout,
  );
  sim.enemies.push(spawned);
  sim.enemyById.set(spawned.id, spawned);
  sim.world.dynamicColliders.push(spawned.collider);
  sim.eventBus.push('boss-summon', spawned.x, spawned.y, 1, 0, spawned.id);
}

function computeBotInput(sim: RoomSimulation, dt: number): FlipperInput {
  const { ball, layout, plunger } = sim.world;
  const lowerFlipperY = layout.flippers.left.pivot.y;
  const upperFlipperY = layout.flippers.upperLeft?.pivot.y;

  sim.botLeftHoldTimer = Math.max(0, sim.botLeftHoldTimer - dt);
  sim.botRightHoldTimer = Math.max(0, sim.botRightHoldTimer - dt);
  sim.botLeftCooldown = Math.max(0, sim.botLeftCooldown - dt);
  sim.botRightCooldown = Math.max(0, sim.botRightCooldown - dt);
  sim.botMissSkipLeft = Math.max(0, sim.botMissSkipLeft - dt);
  sim.botMissSkipRight = Math.max(0, sim.botMissSkipRight - dt);

  if (ball.atPlungerRest) {
    return {
      leftPressed: false,
      rightPressed: false,
      plungerHeld: plunger.charge < 0.78,
    };
  }
  if (ball.inLaunchLane) {
    return {
      leftPressed: false,
      rightPressed: false,
      plungerHeld: false,
    };
  }

  const isNormal = sim.botProfile === 'normal';
  const upperOffset = isNormal ? 38 : 62;
  const lowerOffset = isNormal ? 16 : 30;
  const cooldownSec = isNormal ? 0.34 : 0.18;
  const holdSec = isNormal ? 0.095 : 0.115;

  const inLowerZone =
    ball.y > lowerFlipperY - upperOffset && ball.y < lowerFlipperY + lowerOffset && ball.vy > -110;
  const inUpperZone =
    upperFlipperY !== undefined &&
    ball.y > upperFlipperY - upperOffset &&
    ball.y < upperFlipperY + lowerOffset &&
    ball.vy > -110;

  if (inLowerZone || inUpperZone) {
    if (
      ball.x <= layout.playfieldCenterX + 10 &&
      sim.botLeftCooldown <= 0 &&
      sim.botLeftHoldTimer <= 0 &&
      sim.botMissSkipLeft <= 0
    ) {
      if (isNormal && sim.combatRng.next() < 0.36) {
        sim.botMissSkipLeft = 0.28;
      } else {
        sim.botLeftHoldTimer = holdSec;
        sim.botLeftCooldown = cooldownSec;
      }
    }
    if (
      ball.x >= layout.playfieldCenterX - 10 &&
      sim.botRightCooldown <= 0 &&
      sim.botRightHoldTimer <= 0 &&
      sim.botMissSkipRight <= 0
    ) {
      if (isNormal && sim.combatRng.next() < 0.36) {
        sim.botMissSkipRight = 0.28;
      } else {
        sim.botRightHoldTimer = holdSec;
        sim.botRightCooldown = cooldownSec;
      }
    }
  }

  return {
    leftPressed: sim.botLeftHoldTimer > 0,
    rightPressed: sim.botRightHoldTimer > 0,
    plungerHeld: false,
  };
}

/**
 * Triggers the active skill of a specific squad member slot (0..2).
 */
export function triggerSquadSkill(sim: RoomSimulation, slotIndex: number): boolean {
  if (sim.status !== 'playing') return false;
  const member = sim.squad[slotIndex];
  if (!member) return false;

  const legacyReady = slotIndex === 0 && sim.energy >= 100;
  if (member.energy < member.maxEnergy && !legacyReady) return false;

  member.energy = 0;
  if (slotIndex === 0) {
    sim.energy = 0;
  } else {
    const leader = sim.squad[0];
    sim.energy = leader ? Math.min(100, Math.round((leader.energy / leader.maxEnergy) * 100)) : 0;
  }

  const cfg = getCreature(member.creatureId);
  const skill = cfg.skill;
  const scaledMult = getScaledSkillPowerMult(skill.damageMult, member.skillLevel);
  const scaleFactor = 1 + (member.skillLevel - 1) * 0.2;

  if (skill.bonusCombo > 0) {
    sim.combo += skill.bonusCombo;
    sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
  }

  if (skill.healAmount > 0) {
    const heal = Math.round(skill.healAmount * scaleFactor);
    sim.hp = Math.min(sim.maxHp, sim.hp + heal);
  }

  if (skill.shieldDuration > 0) {
    const shieldSec = skill.shieldDuration * scaleFactor;
    sim.world.ball.bubbleShieldTimer = Math.max(sim.world.ball.bubbleShieldTimer, shieldSec);
  }

  // Force break on active charging enemy if skill supports it
  if (skill.forceBreak) {
    const active = sim.enemies[sim.activeEnemyIndex];
    const target = active?.alive ? active : sim.enemies.find((e) => e.alive);
    if (target) {
      target.broken = true;
      target.breakTimer = Math.max(target.breakTimer, 4.0);
      target.chargeProgress = 0;
      sim.eventBus.push('enemy-break', target.x, target.y, 1, 0, target.id);
    }
  }

  let totalSkillDmg = 0;
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const enemy = sim.enemies[i]!;
    if (!enemy.alive) continue;
    const breakdown = sim.pipeline.computeDamage({
      baseAtk: sim.baseAtk,
      impactSpeed: 1000,
      attackerElement: cfg.element,
      defenderElement: enemy.element,
      combo: sim.combo,
      isBroken: enemy.broken,
      isSkill: true,
      skillPowerMult: scaledMult,
    });
    totalSkillDmg += breakdown.damage;
    if (skill.staggerFraction > 0) {
      enemy.chargeProgress = Math.max(0, enemy.chargeProgress - skill.staggerFraction);
    }
    applyEnemyDamage(sim, enemy, breakdown.damage, breakdown.elementMult > 1);
  }

  // Upward playful boost for fire/star skills if ball is descending in main field
  const { ball } = sim.world;
  if (
    (skill.kind === 'aoe_scorch' || skill.kind === 'star_burst') &&
    !ball.inLaunchLane &&
    ball.respawnTimer <= 0 &&
    ball.vy > -250
  ) {
    ball.vy = Math.min(ball.vy - 360, -540);
  }

  sim.eventBus.push(
    'skill-pulse',
    sim.layout.playfieldCenterX,
    sim.layout.height * 0.46,
    totalSkillDmg,
    slotIndex,
    member.creatureId,
  );

  checkRoomOrWaveCleared(sim);
  return true;
}

/**
 * Triggers the first ready squad member's skill (preserves M1 single-button & swipe-up API).
 */
export function triggerSkillPulse(sim: RoomSimulation): boolean {
  if (sim.energy >= 100) {
    return triggerSquadSkill(sim, 0);
  }
  for (let i = 0; i < sim.squad.length; i += 1) {
    const member = sim.squad[i]!;
    if (member.energy >= member.maxEnergy) {
      return triggerSquadSkill(sim, i);
    }
  }
  return false;
}

function respawnWave(sim: RoomSimulation): void {
  sim.wave += 1;
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const enemy = sim.enemies[i]!;
    enemy.hp = enemy.maxHp;
    enemy.alive = true;
    enemy.captured = false;
    enemy.broken = false;
    enemy.breakTimer = 0;
    enemy.mercyBreakTriggered = false;
    enemy.captureCooldown = 0;
    enemy.captureShakeTimer = 0;
    enemy.hitFlash = 0.6;
    enemy.squash = 0.6;
    enemy.chargeProgress = 0;
    enemy.hitCooldown = 0;
    enemy.collider.active = true;
  }
  sim.activeEnemyIndex = 0;
}

export function resetRoomBall(sim: RoomSimulation): void {
  resetBallToLaunchLane(sim.world);
  sim.ballTrail.length = 0;
  sim.skillShotReady = true;
}

export function setRoomCameraConfig(
  sim: RoomSimulation,
  mode: CameraMode,
  viewportHeight: number,
): void {
  sim.viewportHeight = viewportHeight;
  sim.camera.mode = mode;
  sim.camera.viewportHeight = viewportHeight;
  const maxCamY = Math.max(0, sim.camera.worldHeight - viewportHeight);
  sim.camera.cameraY = clamp(sim.camera.cameraY, 0, maxCamY);
  sim.camera.targetY = clamp(sim.camera.targetY, 0, maxCamY);
}

function rotateRollovers(sim: RoomSimulation, direction: -1 | 1): void {
  const n = sim.rollovers.length;
  if (n < 2) return;
  const prev = sim.rollovers.map((r) => r.isLit());
  for (let i = 0; i < n; i += 1) {
    const src = (i - direction + n) % n;
    sim.rollovers[i]!.setLit(prev[src]!);
  }
  sim.skillShotLaneIndex = (sim.skillShotLaneIndex + direction + n) % n;
}

/**
 * Advances the room simulation by one animation frame using the 480Hz physics accumulator.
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

  // Re-arm Skill Shot when sole ball returns to plunger rest
  if (sim.world.ball.atPlungerRest) {
    sim.skillShotReady = true;
  }

  // Lane Change: rising edge of left/right input rotates top ★ rollovers & Skill Shot target
  // Works even while ball is ascending the launch lane (unlocked the moment atPlungerRest becomes false!)
  if (!sim.autoFlipperBot && !sim.world.ball.atPlungerRest) {
    if (manualInput.leftPressed && !sim.prevLeftPressed) {
      rotateRollovers(sim, -1);
    }
    if (manualInput.rightPressed && !sim.prevRightPressed) {
      rotateRollovers(sim, 1);
    }
  }
  sim.prevLeftPressed = manualInput.leftPressed;
  sim.prevRightPressed = manualInput.rightPressed;

  // Sync Capture Ring availability before physics step
  const preTarget = selectCaptureTarget(
    sim.enemies,
    sim.layout.captureRing.x,
    sim.layout.captureRing.y,
    sim.unlockedSet,
  );
  sim.lockedCaptureTargetId = preTarget?.id ?? null;
  sim.captureRing.setAvailable(preTarget !== null);

  const { mechanicByColliderId, enemyById } = sim;

  const prevDrainCount = sim.world.drainCount;
  const wasCampHolding = sim.world.ball.campHoldTimer > 0;

  const steps = advancePhysicsFrame(
    sim.world,
    rawFrameDt,
    () => (sim.autoFlipperBot ? computeBotInput(sim, SUB_DT) : manualInput),
    sim.eventBus,
    {
      onColliderHit: (collider, impactSpeed, nx, ny, hitBall) => {
        if (sim.status !== 'playing') return;

        const mech = mechanicByColliderId.get(collider.id);
        if (mech) {
          mech.onBallInteract({
            colliderId: collider.id,
            ballX: hitBall.x,
            ballY: hitBall.y,
            impactSpeed,
            normalX: nx,
            normalY: ny,
          });
        }

        if (collider.tag === 'bumper' && collider.kind === 'circle') {
          sim.combo += 1;
          sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
          sim.totalHits += 1;
          addSquadEnergy(sim, 4);
          sim.eventBus.push(
            'bumper-hit',
            collider.x,
            collider.y,
            impactSpeed,
            sim.combo,
            collider.id,
          );
        } else if (collider.tag === 'slingshot') {
          sim.combo += 1;
          sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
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
            sim.combo += 1;
            sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
            sim.totalHits += 1;
            addSquadEnergy(sim, 6);
            sim.eventBus.push('kickback-save', collider.x, collider.y, kb.kickSpeed, 0, kb.id);
          }
        } else if (collider.tag === 'target') {
          sim.combo += 1;
          sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
          sim.totalHits += 1;
          addSquadEnergy(sim, 4);
          sim.eventBus.push(
            'target-hit',
            hitBall.x,
            hitBall.y,
            impactSpeed,
            sim.combo,
            collider.id,
          );
          if (sim.dropTargets.length > 0 && sim.dropTargets.every((t) => t.isLit())) {
            for (const t of sim.dropTargets) t.resetLit();
            for (const kb of sim.kickbacks) kb.arm();
            sim.combo += 2;
            sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
            addSquadEnergy(sim, 12);
            sim.eventBus.push('target-bank-cleared', hitBall.x, hitBall.y, 1, 0, 'target-bank');
          }
        } else if (collider.tag === 'rollover' && collider.kind === 'circle') {
          const laneIdx = sim.rollovers.findIndex((r) => r.id === collider.id);
          sim.totalHits += 1;
          addSquadEnergy(sim, 8);
          sim.eventBus.push('rollover-lit', collider.x, collider.y, 1, 0, collider.id);
          if (sim.skillShotReady && laneIdx === sim.skillShotLaneIndex) {
            sim.skillShotReady = false;
            sim.combo += 3;
            sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
            addSquadEnergy(sim, 16);
            sim.eventBus.push('skill-shot', collider.x, collider.y, 1, laneIdx, collider.id);
          }
          if (sim.rollovers.length > 0 && sim.rollovers.every((r) => r.isLit())) {
            sim.combo += 3;
            sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
            addSquadEnergy(sim, 12);
            for (const r of sim.rollovers) r.resetLit();
          }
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
            floor: sim.floor,
            roomsClearedThisRun: sim.roomsClearedThisRun,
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
          sim.combo += 1;
          sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
          sim.totalHits += 1;
          addSquadEnergy(sim, 8);

          const breakdown = sim.pipeline.computeDamage({
            baseAtk: sim.baseAtk,
            impactSpeed,
            attackerElement: sim.leaderElement,
            defenderElement: enemy.element,
            combo: sim.combo,
            isBroken: enemy.broken,
          });

          // Only purposeful fast/tip shots stagger enemy charge (prevents casual bounce stunlock)
          const staggerSpeedThreshold =
            sim.pipeline.relicSummary.extraStaggerFraction > 0 ? 980 : 1080;
          if (impactSpeed >= staggerSpeedThreshold && !enemy.broken) {
            const stagger = 0.14 + sim.pipeline.relicSummary.extraStaggerFraction;
            enemy.chargeProgress = Math.max(0, enemy.chargeProgress - stagger);
            if (impactSpeed >= 1340) {
              enemy.broken = true;
              enemy.breakTimer = Math.max(enemy.breakTimer, 3.0);
              sim.eventBus.push('enemy-break', enemy.x, enemy.y, 1, 0, enemy.id);
            }
          }

          applyEnemyDamage(
            sim,
            enemy,
            breakdown.damage,
            impactSpeed >= 1150 || breakdown.elementMult > 1 || enemy.broken,
          );
        }
      },
    },
  );

  const simDt = steps * SUB_DT;
  sim.elapsedSeconds += simDt;

  // Handle drain penalty (with bubble_charm free drain save)
  if (sim.world.drainCount > prevDrainCount) {
    if (sim.freeDrainSavesLeft > 0) {
      sim.freeDrainSavesLeft -= 1;
      sim.eventBus.push('bubble-saved', sim.layout.playfieldCenterX, sim.layout.height - 20, 1);
    } else {
      sim.combo = 0;
      applyTeamDamage(sim, DRAIN_DAMAGE_HP);
    }
  }

  // Update mechanic animations & timers
  for (const mech of sim.mechanics) {
    mech.update(simDt);
  }

  // Update flying capture ball animation
  if (sim.captureProjectile) {
    sim.captureProjectile.elapsed += simDt;
    if (sim.captureProjectile.elapsed >= sim.captureProjectile.duration) {
      sim.captureProjectile = null;
    }
  }

  // Update enemies (cooldowns, break timers, capture shake resolution)
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const enemy = sim.enemies[i]!;
    if (enemy.hitCooldown > 0) enemy.hitCooldown = Math.max(0, enemy.hitCooldown - simDt);
    if (enemy.hitFlash > 0) enemy.hitFlash = Math.max(0, enemy.hitFlash - simDt * 5.5);
    if (enemy.squash > 0) enemy.squash = Math.max(0, enemy.squash - simDt * 6.5);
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
          sim.eventBus.push('capture-success', enemy.x, enemy.y, 1, 0, enemy.creatureId);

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

  // Auto-skill trigger when enabled (e.g. headless bot or player auto-skill setting)
  if (sim.autoSkill && sim.status === 'playing' && !sim.world.ball.inLaunchLane) {
    for (let i = 0; i < sim.squad.length; i += 1) {
      const m = sim.squad[i]!;
      if (m.energy >= m.maxEnergy) {
        triggerSquadSkill(sim, i);
        break;
      }
    }
  }

  // Shared single-enemy action queue (only 1 non-broken enemy charges at a time)
  if (sim.status === 'playing') {
    if (sim.mode === 'sandbox' && sim.waveRespawnTimer > 0) {
      sim.waveRespawnTimer = Math.max(0, sim.waveRespawnTimer - simDt);
      if (sim.waveRespawnTimer === 0) {
        respawnWave(sim);
      }
    } else if (!sim.world.ball.inLaunchLane) {
      let active = sim.enemies[sim.activeEnemyIndex];
      if (!active?.alive || active.broken) {
        const nextIdx = findNextAliveEnemyIndex(sim.enemies, sim.activeEnemyIndex);
        if (nextIdx >= 0 && !sim.enemies[nextIdx]!.broken) {
          sim.activeEnemyIndex = nextIdx;
          active = sim.enemies[nextIdx];
        } else {
          active = undefined;
        }
      }
      if (active?.alive && !active.broken && active.captureShakeTimer <= 0) {
        active.chargeProgress += simDt / active.chargeDuration;
        if (active.chargeProgress >= 1) {
          active.chargeProgress = 0;
          active.squash = 0.85;
          applyTeamDamage(sim, active.attackDamage);
          sim.eventBus.push('enemy-attack', active.x, active.y, active.attackDamage, 0, active.id);
          if (active.isBoss && sim.status === 'playing') {
            spawnBossSporeling(sim);
          }
          const nextIdx = findNextAliveEnemyIndex(sim.enemies, sim.activeEnemyIndex);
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

  // Handle camp eject hole instant supply (+12 HP & +12 energy on entry)
  if (!wasCampHolding && sim.world.ball.campHoldTimer > 0) {
    sim.hp = Math.min(sim.maxHp, sim.hp + 12);
    addSquadEnergy(sim, 12);
  }

  // Clear Skill Shot grace once ball drops to lower half of upper deck
  if (sim.skillShotReady && !sim.world.ball.inLaunchLane && sim.world.ball.y > 260) {
    sim.skillShotReady = false;
  }

  // Update twin-deck camera with hysteresis & one-way launch climb
  updateCameraState(sim.camera, sim.world.balls, simDt);

  // Record smooth ball trail
  if (sim.world.ball.respawnTimer <= 0) {
    sim.ballTrail.push({ x: sim.world.ball.x, y: sim.world.ball.y });
    if (sim.ballTrail.length > 10) {
      sim.ballTrail.shift();
    }
  } else if (sim.ballTrail.length > 0) {
    sim.ballTrail.length = 0;
  }

  return steps;
}

export function getRoomHudSnapshot(sim: RoomSimulation): RoomHudSnapshot {
  let enemiesRemaining = 0;
  for (const enemy of sim.enemies) {
    if (enemy.alive) enemiesRemaining += 1;
  }
  const activeEnemy = sim.enemies[sim.activeEnemyIndex];

  return {
    hp: sim.hp,
    maxHp: sim.maxHp,
    combo: sim.combo,
    maxCombo: sim.maxCombo,
    energy: Math.round(sim.energy),
    wave: sim.wave,
    totalHits: sim.totalHits,
    enemiesRemaining,
    activeEnemyHp: activeEnemy?.alive ? activeEnemy.hp : null,
    inLaunchLane: sim.world.ball.inLaunchLane,
    atPlungerRest: sim.world.ball.atPlungerRest,
    plungerCharge: sim.world.plunger.charge,
    bubbleShieldActive: sim.world.ball.bubbleShieldTimer > 0,
    freeDrainSavesLeft: sim.freeDrainSavesLeft,
    lastShotSpeed: Math.round(sim.world.lastShotSpeed),
    lastShotZone: sim.world.lastShotZone,
    fps: Math.round(sim.fpsEstimate),
    substeps: sim.world.lastSubsteps,
    drainCount: sim.world.drainCount,
    breezeCount: sim.world.breezeCount,
    status: sim.status,
    captureRingActive: sim.lockedCaptureTargetId !== null,
    lockedCaptureTargetId: sim.lockedCaptureTargetId,
    capturedCreatureIds: [...sim.capturedCreatureIds],
    squad: sim.squad.map((m) => ({
      slotIndex: m.slotIndex,
      creatureId: m.creatureId,
      name: m.name,
      element: m.element,
      color: m.color,
      skillName: m.skillName,
      skillLevel: m.skillLevel,
      energy: Math.round(m.energy),
      maxEnergy: m.maxEnergy,
      ready: m.energy >= m.maxEnergy,
    })),
    elapsedSeconds: Math.round(sim.elapsedSeconds),
    damageTaken: sim.damageTaken,
    worldHeight: sim.layout.worldHeight,
    viewportHeight: sim.camera.viewportHeight,
    cameraY: Number(sim.camera.cameraY.toFixed(1)),
    activeDeck: sim.camera.activeDeck,
    cameraMode: sim.camera.mode,
    skillShotLaneIndex: sim.skillShotLaneIndex,
    ballCount: sim.world.balls.length,
  };
}
