import {
  HP_PER_HALF_HEART,
  HP_PER_HEART,
  roundToHalfHeart,
  type StageEnemySpawn,
  type TableNumber,
  type TableStageNumber,
} from '../../data/biomes';
import {
  evaluateSquadSynergy,
  getCreature,
  getScaledSkillEnergyCost,
  hasStarElementBonus,
  STAR_ELEMENT_ENERGY_BONUS,
} from '../../data/creatures';
import {
  buildFloor1Encounter,
  buildTableStageEncounter,
  type RoomEnemySpawn,
} from '../../data/encounters';
import type { TableHeightOption } from '../../game/debugProbe';
import { deriveStageSeed } from '../../game/expeditionPlan';
import { createSeededRng } from '../../game/prng';
import { createInitialBotTimerState } from '../autoFlipperBot';
import {
  type CameraMode,
  createCameraState,
  DECK_SPLIT_Y,
  updateCameraState,
} from '../cameraController';
import { CombatEventBus } from '../combatEvents';
import { CombatPipeline, createDamageBySourceStats, getSquadBaseAttack } from '../combatPipeline';
import {
  type BrazierMechanic,
  type CaptureRingMechanic,
  createBuiltInMechanicRegistry,
  type DropTargetMechanic,
  type ForgeAnvilMechanic,
  type GravityWellMechanic,
  type GuardPostMechanic,
  type KickbackMechanic,
  type MyceliumRingMechanic,
  type PressurePlateMechanic,
  type PrismReflectorMechanic,
  type PrismTurretMechanic,
  type RuneGateMechanic,
  type SpinnerMechanic,
  type SporeGeyserMechanic,
  type StarRolloverMechanic,
  type StarWheelMechanic,
} from '../mechanics/builtInMechanics';
import type { CircleCollider, PhysicsCollider, TableMechanic } from '../mechanics/types';
import { createPhysicsWorld, grantBottomShield, spawnExtraBall } from '../physics';
import {
  computeRankLevelFromEnergy,
  getTableBondMultiplier,
  MAX_RANK_LEVEL,
  MAX_TABLE_BOND_STACKS,
  MULTIBALL_SHIELD_SECONDS,
  RANK_MAX_DMG_LEVEL,
} from '../rankSystem';
import { buildTwinDeckTableLayout, type TableLayout } from '../tableBuilder';
import { createInitialBelfryBossState } from './belfryBoss';
import { createInitialCaptureWindow } from './captureWindow';
import { buildSupportPassiveState, computeSupportPassiveAggregates } from './coreHelpers';
import { createMasterMatrixState } from './masterMatrix';
import {
  type RoomBattleConfig,
  type RoomMode,
  type RoomSimulation,
  type SimCurseTile,
  type SimEchoBumper,
  type SimEnemy,
  type SimPickupMote,
  type SquadMemberSim,
  type SupportPassiveState,
  ULT_COOLDOWN_SECONDS,
} from './types';

export function buildEnemyFromStageSpawn(spawn: StageEnemySpawn, index: number): SimEnemy {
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
    hitSquashTimer: 0,
    hitDirX: 0,
    hitDirY: -1,
    breakStunTimer: 0,
    chargeCutFrom: 0,
    chargeCutTimer: 0,
    burnFlashTimer: 0,
    burnFlashKind: 0,
    chargeProgress: 0,
    chargeDuration: spawn.chargeDuration,
    freezeTimer: 0,
    freezeCooldown: 0,
    moltenVulnerableTimer: 0,
    hitCooldown: 0,
    collider,
  };
}

export function buildEnemyFromLegacySpawn(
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

export function createSandboxEnemies(layout: TableLayout): SimEnemy[] {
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
      hitSquashTimer: 0,
      hitDirX: 0,
      hitDirY: -1,
      breakStunTimer: 0,
      chargeCutFrom: 0,
      chargeCutTimer: 0,
      burnFlashTimer: 0,
      burnFlashKind: 0,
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
  const isSecretFinal = tableNumber === 5;
  const stage: TableStageNumber =
    isSecretFinal && mode === 'dungeon'
      ? 3
      : (options?.stage ??
        (options?.roomType === 'boss' ? 3 : options?.roomType === 'elite' ? 2 : 1));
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
  const captureRing = layout.captureRing
    ? (registry.create('capture-ring', layout.captureRing) as CaptureRingMechanic)
    : null;
  if (captureRing) mechanics.push(captureRing);
  const myceliumRing = layout.myceliumRing
    ? (registry.create('mycelium-ring', layout.myceliumRing) as MyceliumRingMechanic)
    : null;
  if (myceliumRing) mechanics.push(myceliumRing);
  const guardPost = layout.guardPost
    ? (registry.create('guard-post', layout.guardPost) as GuardPostMechanic)
    : null;
  if (guardPost) {
    if (isSecretFinal) {
      guardPost.activate(guardPost.getDefaultDuration());
    }
    mechanics.push(guardPost);
  }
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

  const singleScreen = Boolean(layout.singleScreen);
  if (isSecretFinal && world.upperBallistaState) {
    // Table 5 Execution Ballista stays active across all 3 phases (1.8s timeout & 10s cooldown)
    world.upperBallistaState.sleeping = false;
  }

  const cameraMode: CameraMode = options?.cameraMode ?? 'discrete-640';
  const camera = createCameraState(layout.worldHeight, viewportHeight, cameraMode);
  if (singleScreen) {
    updateCameraState(camera, world.balls, 0, { singleScreen: true });
  }

  // Carryover active 2-ball Multiball from the previous stage of the same table
  if (options?.carryMultiball) {
    world.ball.x = singleScreen ? 116 : 128;
    world.ball.y = singleScreen ? 726 : 286;
    world.ball.vx = -150;
    world.ball.vy = singleScreen ? 120 : -220;
    world.ball.inLaunchLane = false;
    world.ball.atPlungerRest = false;
    spawnExtraBall(
      world,
      singleScreen ? 216 : 204,
      singleScreen ? 726 : 286,
      150,
      singleScreen ? 120 : -220,
      Math.max(startShield, MULTIBALL_SHIELD_SECONDS),
    );
    updateCameraState(camera, world.balls, 0, singleScreen ? { singleScreen: true } : undefined);
  }

  const eventBus = new CombatEventBus(128);
  const combatRng = createSeededRng(deriveStageSeed(seed, tableNumber, stage, 'combat'));
  const maxHp = Math.max(HP_PER_HEART, roundToHalfHeart(options?.maxHp ?? 100, HP_PER_HEART));
  const rawHp = options?.hp ?? maxHp;
  const startHp = rawHp <= 0 ? 0 : Math.min(maxHp, roundToHalfHeart(rawHp, HP_PER_HALF_HEART));

  const continuousWaves =
    !isSecretFinal &&
    mode === 'dungeon' &&
    (options?.stage !== undefined || options?.roomType === undefined);
  const tableVariantBase = options?.tableVariantBase ?? options?.variantIndex ?? seed;
  const initialWaveIndex = (isSecretFinal ? 2 : stage - 1) as 0 | 1 | 2;
  const initialWaveCoinsEarned = Math.max(0, Math.floor(options?.initialWaveCoinsEarned ?? 0));
  const initialChestBonusCoins = Math.max(0, Math.floor(options?.initialChestBonusCoins ?? 0));
  const initialWavesCleared = Math.max(0, Math.floor(options?.initialWavesCleared ?? 0));

  const leftKickback = kickbacks.find((k) => k.side === 'left');
  const rightKickback = kickbacks.find((k) => k.side === 'right');
  const emptyKickbackState = () => ({
    armed: false,
    graceTimer: 0,
    relightCooldown: 0,
    pistonAnim: 0,
    relightFlashTimer: 0,
  });

  return {
    mode,
    tableNumber,
    singleScreen,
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
    kickbackState: {
      left: leftKickback ? leftKickback.state : emptyKickbackState(),
      right: rightKickback ? rightKickback.state : emptyKickbackState(),
    },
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
    belfryBoss: isSecretFinal ? createInitialBelfryBossState() : null,
    rampComboCount: 0,
    rampComboTimer: 0,
    rampSurgeTimer: 0,
    rampSurgeBonus: 0,
    rampCompletions: 0,
    rampEntryFlashTimer: 0,
    vaultState: world.vaultState,
    vaultSurgeTimer: 0,
    vaultSurgeBonus: 0,
    diverter: world.diverterState,
    lowerLaunchDiverter: {
      active: false,
      flapAnim: 0,
      gateKickAnim: 0,
    },
    upperBallista: world.upperBallistaState,
    upperBallistaPostFireTimer: 0,
    cameraManualOverrideDeck: null,
    cameraManualOverrideTimer: 0,
    upperSaucer: world.upperSaucerState,
    divertedStrikeTimer: 0,
    divertedStrikeBoost: 0,
    masterMatrix: createMasterMatrixState(),
    dungeonChest: null,
    dungeonChestSpawnedThisStage: isSecretFinal,
    dungeonChestSpawnDelay: 3.0,
    dungeonChestCounter: 0,
    captureWindow: createInitialCaptureWindow(),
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
    synergyBallDirectBonus: evaluateSquadSynergy(squadIds)?.ballDirectBonus ?? 0,
    synergyCoinBonus: evaluateSquadSynergy(squadIds)?.coinBonusMult ?? 0,
    synergyUltChargeBonus: evaluateSquadSynergy(squadIds)?.ultChargeBonus ?? 0,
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
    lastUltBlockedReason: null,
    relicComboEnergyAccumulator: 0,
    railBoostTimer: 0,
    wireframe: options?.wireframe ?? false,
    controlMode: options?.controlMode ?? 'dual',
    status: 'playing',
    hp: startHp,
    maxHp,
    damageTaken: 0,
    damageBySource: createDamageBySourceStats(),
    coinBySource: { combatClear: 0, mechanic: 0, bonus: 0 },
    chestBonusCoins: initialChestBonusCoins,
    sustainOverflowCoins: 0,
    campHoleHealedThisStage: false,
    campPrepCooldown: 0,
    campPrepBuffTimer: 0,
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
    ...(() => {
      const initialManualReady =
        rollovers.length > 0 && world.balls.length === 1 && world.ball.atPlungerRest;
      const targetLaneIndex = (Math.floor(combatRng.next() * 3) % 3) as 0 | 1 | 2;
      return {
        skillShot: {
          active: initialManualReady,
          targetLaneIndex,
          launched: false,
          windowTimer: 0,
          flashTimer: 0,
        },
        skillShotLaneIndex: targetLaneIndex,
        skillShotReady: initialManualReady,
        prevMainBallAtPlungerRest: world.ball.atPlungerRest,
      };
    })(),
    prevLeftPressed: false,
    prevRightPressed: false,
    ballInReturnRailIds: new Set<number>(),
    railArcCooldown: 0,
    prevBallDeck: options?.carryMultiball ? 'upper' : 'lower',
    safeDropEmitted: false,
    ballTrail: [],
    ballTrails: new Map<number, { x: number; y: number }[]>(),
    fpsEstimate: 60,
    ...createInitialBotTimerState(),
  };
}

export const createTableSimulation = createRoomSimulation;
