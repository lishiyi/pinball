import { appendFileSync } from 'node:fs';
import { getExpeditionTable, type TableNumber } from '../src/data/biomes.ts';
import {
  CAMP_UPGRADES,
  getCampCaptureBonus,
  getCampWaxMultiplier,
} from '../src/data/campUpgrades.ts';
import { MAX_SKILL_LEVEL, STARTER_IDS } from '../src/data/creatures.ts';
import { DECK_SPLIT_Y } from '../src/engine/cameraController.ts';
import {
  type BotSkillProfile,
  type CoinBySourceStats,
  createTableSimulation,
  DANGER_CHARGE_THRESHOLD,
  type DamageBySourceStats,
  stepRoomFrame,
  triggerSkillPulse,
} from '../src/engine/tableSimulation.ts';
import { deriveStageSeed, getNextPlayableTable } from '../src/game/expeditionPlan.ts';
import {
  completeStageRestAndAdvance,
  createInitialSaveWithStarter,
  enterSecretFinalTable,
  flushUnbankedTableCoins,
  resolveStageCleared,
  startNewRun,
} from '../src/game/progression.ts';
import type { CampLevels } from '../src/game/saveMigrations.ts';

type RunFailureReason = 'none' | 'hpDeath' | 'timeout' | 'noProgress';

interface TableMetricBucket {
  entries: number;
  clears: number;
  hpDeaths: number;
  timeouts: number;
  noProgresses: number;
  durationsSec: number[];
  totalElapsedSec: number;
  totalPlayingSec: number;
  emptyDeckUpperSec: number;
  emptyDeckLowerSec: number;
  ballistaHoldSec: number;
  totalUltCasts: number;
  rankMaxTimesSec: number[];
  totalDamageTaken: number;
  totalBreezeNudges: number;
  totalRampCompletions: number;
  totalVaultGateClears: number;
  totalVaultMultiballs: number;
  totalWizardModes: number;
  totalBallistaFires: number;
  totalSaucerTriggers: number;
  totalCoinsEarned: number;
  p3DualBallRuns: number;
  p3DualBallTriggers: number;
  t5BumperResonances: number;
  t5DropBankClears: number;
  t5StandupBankClears: number;
  t5ChestUnseals: number;
  t5RolloverClears: number;
  damageBySource: DamageBySourceStats;
}

interface ProfileStats {
  profile: BotSkillProfile;
  runs: number;
  clears: number;
  hpDeaths: number;
  timeouts: number;
  noProgresses: number;
  totalCaptures: number;
  totalDamageTaken: number;
  totalBreezeNudges: number;
  totalRampCompletions: number;
  totalVaultGateClears: number;
  totalVaultMultiballs: number;
  totalWizardModes: number;
  totalBallistaFires: number;
  totalSaucerTriggers: number;
  totalBondStacks: number;
  totalMultiballs: number;
  totalUltCasts: number;
  totalElapsedSec: number;
  totalPlayingSec: number;
  emptyDeckUpperSec: number;
  emptyDeckLowerSec: number;
  ballistaHoldSec: number;
  finalRankCounts: Record<number, number>;
  durationsSec: number[];
  clearDurationsSec: number[];
  rankMaxTimesSec: number[];
  allCoins: number[];
  clearCoins: number[];
  failCoins: number[];
  allCoinBySource: CoinBySourceStats;
  clearCoinBySource: CoinBySourceStats;
  failCoinBySource: CoinBySourceStats;
  damageBySource: DamageBySourceStats;
  perTable: Record<TableNumber, TableMetricBucket>;
}

const MAX_TABLE_SECONDS = Number(process.env.SIM_MAX_TABLE_SEC ?? 780);
const NO_PROGRESS_SECONDS = Number(process.env.SIM_NO_PROGRESS_SEC ?? 45);
const FRAME_DT = 1 / 60;
const IDLE_INPUT = { leftPressed: false, rightPressed: false, plungerHeld: false };

function makeEmptyDamageStats(): DamageBySourceStats {
  return {
    ballDirect: 0,
    leaderUltimate: 0,
    assistPassive: 0,
    assistComboBolt: 0,
    tableMechanic: 0,
  };
}

function makeEmptyCoinStats(): CoinBySourceStats {
  return {
    combatClear: 0,
    mechanic: 0,
    bonus: 0,
  };
}

function addCoinStats(target: CoinBySourceStats, src: CoinBySourceStats): void {
  target.combatClear += src.combatClear;
  target.mechanic += src.mechanic;
  target.bonus += src.bonus;
}

function countCampUpgradesFromZero(budget: number): {
  poolCount: number;
  poolNextPct: number;
  singleTrackAvg: number;
  singleTrackRange: string;
} {
  const safeBudget = Math.max(0, budget);
  // 1) Greedy cheapest-first across all 5 facilities starting from Lv.0
  const levels = CAMP_UPGRADES.map(() => 0);
  let remaining = safeBudget;
  let poolCount = 0;
  let nextCost = 0;
  while (true) {
    let bestIdx = -1;
    let bestCost = Number.POSITIVE_INFINITY;
    for (let i = 0; i < CAMP_UPGRADES.length; i += 1) {
      const lv = levels[i]!;
      const cost = CAMP_UPGRADES[i]!.costs[lv];
      if (cost !== undefined && cost < bestCost) {
        bestCost = cost;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;
    nextCost = bestCost;
    if (remaining < bestCost) break;
    remaining -= bestCost;
    levels[bestIdx]! += 1;
    poolCount += 1;
  }
  const poolNextPct = nextCost > 0 ? Math.min(99, Math.round((remaining / nextCost) * 100)) : 0;

  // 2) Single-facility consecutive levels from Lv.0
  const perFacility = CAMP_UPGRADES.map((u) => {
    let rem = safeBudget;
    let count = 0;
    for (const c of u.costs) {
      if (rem < c) break;
      rem -= c;
      count += 1;
    }
    return count;
  });
  const singleTrackAvg =
    perFacility.reduce((sum, v) => sum + v, 0) / Math.max(1, perFacility.length);
  const minTrack = Math.min(...perFacility);
  const maxTrack = Math.max(...perFacility);
  return {
    poolCount,
    poolNextPct,
    singleTrackAvg,
    singleTrackRange: minTrack === maxTrack ? `${minTrack}` : `${minTrack}-${maxTrack}`,
  };
}

function getTotalDamageDealt(d: DamageBySourceStats): number {
  return d.ballDirect + d.leaderUltimate + d.assistPassive + d.tableMechanic;
}

function addDamageStats(target: DamageBySourceStats, src: DamageBySourceStats): void {
  target.ballDirect += src.ballDirect;
  target.leaderUltimate += src.leaderUltimate;
  target.assistPassive += src.assistPassive;
  target.assistComboBolt += src.assistComboBolt;
  target.tableMechanic += src.tableMechanic;
}

function makeTableBucket(): TableMetricBucket {
  return {
    entries: 0,
    clears: 0,
    hpDeaths: 0,
    timeouts: 0,
    noProgresses: 0,
    durationsSec: [],
    totalElapsedSec: 0,
    totalPlayingSec: 0,
    emptyDeckUpperSec: 0,
    emptyDeckLowerSec: 0,
    ballistaHoldSec: 0,
    totalUltCasts: 0,
    rankMaxTimesSec: [],
    totalDamageTaken: 0,
    totalBreezeNudges: 0,
    totalRampCompletions: 0,
    totalVaultGateClears: 0,
    totalVaultMultiballs: 0,
    totalWizardModes: 0,
    totalBallistaFires: 0,
    totalSaucerTriggers: 0,
    totalCoinsEarned: 0,
    p3DualBallRuns: 0,
    p3DualBallTriggers: 0,
    t5BumperResonances: 0,
    t5DropBankClears: 0,
    t5StandupBankClears: 0,
    t5ChestUnseals: 0,
    t5RolloverClears: 0,
    damageBySource: makeEmptyDamageStats(),
  };
}

function simulateFullRun(
  seed: number,
  profile: BotSkillProfile,
  campLevels?: CampLevels,
  starterStars = 1,
  initialSquad?: readonly string[],
  includeSecret = false,
) {
  const starterId = STARTER_IDS[seed % STARTER_IDS.length]!;
  let save = createInitialSaveWithStarter(starterId);
  if (campLevels || starterStars > 1 || initialSquad) {
    const resolvedSquad =
      initialSquad && initialSquad.length > 0 ? [...initialSquad] : save.meta.squad;
    const resolvedUnlocks = Array.from(new Set([...save.meta.unlockedCreatures, ...resolvedSquad]));
    save = {
      ...save,
      meta: {
        ...save.meta,
        squad: resolvedSquad,
        unlockedCreatures: resolvedUnlocks,
        campLevels: campLevels ?? save.meta.campLevels,
        creatureStars:
          starterStars > 1 ? { [resolvedSquad[0]!]: starterStars } : save.meta.creatureStars,
      },
    };
  }
  save = startNewRun(save, seed);
  const startStarCoins = save.meta.starCoins;
  let standardEndStarCoins: number | null = null;
  const runCoinBySource = makeEmptyCoinStats();
  const perTableCoins: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

  let totalCaptures = 0;
  let totalDurationSec = 0;
  let totalPlayingSec = 0;
  let emptyDeckUpperSec = 0;
  let emptyDeckLowerSec = 0;
  let ballistaHoldSec = 0;
  let totalDamageTaken = 0;
  let totalBreezeNudges = 0;
  let totalRampCompletions = 0;
  let totalVaultGateClears = 0;
  let totalVaultMultiballs = 0;
  let totalWizardModes = 0;
  let totalBallistaFires = 0;
  let totalSaucerTriggers = 0;
  let totalMultiballs = 0;
  let totalUltCasts = 0;
  let finalRankLevel = 1;
  let finalBondStacks = 0;
  let cleared = false;
  let failureReason: RunFailureReason = 'none';
  let failureTable: TableNumber | null = null;
  let t5P3DualBallTriggered = false;
  let t5P3DualBallTriggers = 0;
  let t5BumperResonances = 0;
  let t5DropBankClears = 0;
  let t5StandupBankClears = 0;
  let t5ChestUnseals = 0;
  let t5RolloverClears = 0;

  const perTableDuration: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const perTablePlayingSec: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const perTableEmptyUpperSec: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const perTableEmptyLowerSec: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const perTableBallistaHoldSec: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const perTableUltCasts: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const perTableRankMaxTimeSec: Record<TableNumber, number | null> = {
    1: null,
    2: null,
    3: null,
    4: null,
    5: null,
  };
  const perTableDamage: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const perTableNudges: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const perTableRamps: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const perTableVaultGates: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const perTableVaultMultiballs: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const perTableWizardModes: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const perTableBallistaFires: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const perTableSaucerTriggers: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const perTableEntered: Record<TableNumber, boolean> = {
    1: false,
    2: false,
    3: false,
    4: false,
    5: false,
  };
  const perTableCleared: Record<TableNumber, boolean> = {
    1: false,
    2: false,
    3: false,
    4: false,
    5: false,
  };
  const perTableFailure: Record<TableNumber, RunFailureReason> = {
    1: 'none',
    2: 'none',
    3: 'none',
    4: 'none',
    5: 'none',
  };
  const totalDamageBySource = makeEmptyDamageStats();
  const perTableDamageBySource: Record<TableNumber, DamageBySourceStats> = {
    1: makeEmptyDamageStats(),
    2: makeEmptyDamageStats(),
    3: makeEmptyDamageStats(),
    4: makeEmptyDamageStats(),
    5: makeEmptyDamageStats(),
  };

  while (save.activeRun) {
    const run = save.activeRun;
    const tbl = run.tableNumber;
    perTableEntered[tbl] = true;

    // Match App.tsx exact seed and encounter variant derivation
    const stageSeed = deriveStageSeed(run.runSeed, tbl, run.stage, 'encounter');
    const variantIndex = run.runSeed + run.stage * 31;

    const sim = createTableSimulation(640, stageSeed, {
      mode: 'dungeon',
      tableNumber: tbl,
      stage: run.stage,
      variantIndex,
      squadIds: run.squad,
      skillLevels: run.skillLevels,
      relicIds: run.relicIds,
      unlockedCreatureIds: save.meta.unlockedCreatures,
      hp: run.hp,
      maxHp: run.maxHp,
      waxMultiplier: run.waxMultiplier ?? getCampWaxMultiplier(save.meta.campLevels),
      creatureStars: run.creatureStars ?? save.meta.creatureStars,
      campCaptureBonus: run.campCaptureBonus ?? getCampCaptureBonus(save.meta.campLevels),
      rankLevel: run.rankLevel,
      rankEnergy: run.rankEnergy,
      tableBondStacks: run.tableBondStacks,
      carryMultiball: run.carryMultiball,
      autoFlipperBot: true,
      botProfile: profile,
    });

    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'multiball-start') totalMultiballs += 1;
    });

    const maxFrames = MAX_TABLE_SECONDS * 60;
    let botUltDelayFrames = 0;
    let ultHoldFrames = 0;
    let noDmgElapsedSec = 0;
    let noDmgMinY = sim.world.ball.y;
    let noDmgMaxY = sim.world.ball.y;
    let lastDamageDealt = 0;
    let lastWavesCleared = sim.wavesCleared;
    let stageNoProgress = false;

    const isSecretTbl = tbl === 5;
    for (let f = 0; f < maxFrames && sim.status === 'playing'; f += 1) {
      stepRoomFrame(sim, FRAME_DT, IDLE_INPUT);

      if (!isSecretTbl) totalPlayingSec += FRAME_DT;
      perTablePlayingSec[tbl] += FRAME_DT;
      if (sim.upperBallista && sim.upperBallista.capturedBallId !== null) {
        if (!isSecretTbl) ballistaHoldSec += FRAME_DT;
        perTableBallistaHoldSec[tbl] += FRAME_DT;
      }
      if (sim.waveTransitionTimer <= 0) {
        let hasUpperAlive = false;
        let hasLowerAlive = false;
        for (let ei = 0; ei < sim.enemies.length; ei += 1) {
          const e = sim.enemies[ei]!;
          if (!e.alive) continue;
          if (e.deck === 'upper') hasUpperAlive = true;
          else hasLowerAlive = true;
        }
        if (hasUpperAlive !== hasLowerAlive) {
          let hasUpperBall = false;
          let hasLowerBall = false;
          for (let bi = 0; bi < sim.world.balls.length; bi += 1) {
            const b = sim.world.balls[bi]!;
            if (b.respawnTimer > 0 || b.inLaunchLane || b.isGhost) continue;
            if (b.y < DECK_SPLIT_Y) hasUpperBall = true;
            else hasLowerBall = true;
          }
          if (!hasUpperAlive && hasLowerAlive && hasUpperBall && !hasLowerBall) {
            if (!isSecretTbl) emptyDeckUpperSec += FRAME_DT;
            perTableEmptyUpperSec[tbl] += FRAME_DT;
          } else if (!hasLowerAlive && hasUpperAlive && hasLowerBall && !hasUpperBall) {
            if (!isSecretTbl) emptyDeckLowerSec += FRAME_DT;
            perTableEmptyLowerSec[tbl] += FRAME_DT;
          }
        }
      }

      // Manual bot ultimate casting: only when full, off cooldown, and an alive target exists on activeDeck.
      // Briefly holds for a charging/danger target to exploit tactical counter windows.
      if (botUltDelayFrames > 0) {
        botUltDelayFrames -= 1;
      } else {
        const leader = sim.squad[0];
        const canCast = Boolean(
          leader &&
            leader.energy >= leader.maxEnergy &&
            sim.ultCooldownTimer <= 0 &&
            sim.waveTransitionTimer <= 0,
        );
        if (canCast) {
          let hasTarget = false;
          let hasPriorityThreat = false;
          for (let ei = 0; ei < sim.enemies.length; ei += 1) {
            const e = sim.enemies[ei]!;
            if (!e.alive || e.deck !== sim.camera.activeDeck) continue;
            hasTarget = true;
            if (
              e.chargeProgress >= DANGER_CHARGE_THRESHOLD ||
              e.broken ||
              (isSecretTbl && e.isBoss && e.chargeProgress >= 0.48)
            ) {
              hasPriorityThreat = true;
              break;
            }
          }
          if (hasTarget) {
            ultHoldFrames += 1;
            const holdLimit = profile === 'skilled' ? 90 : 45;
            if (hasPriorityThreat || ultHoldFrames >= holdLimit) {
              if (triggerSkillPulse(sim)) {
                if (!isSecretTbl) totalUltCasts += 1;
                perTableUltCasts[tbl] += 1;
                botUltDelayFrames = 18;
                ultHoldFrames = 0;
              }
            }
          }
        } else {
          ultHoldFrames = 0;
        }
      }
      sim.eventBus.flush();
      if (perTableRankMaxTimeSec[tbl] === null && sim.rankLevel >= 5) {
        perTableRankMaxTimeSec[tbl] = perTableDuration[tbl] + sim.elapsedSeconds;
      }

      const dmgDealt = getTotalDamageDealt(sim.damageBySource);
      if (dmgDealt > lastDamageDealt || sim.wavesCleared > lastWavesCleared) {
        lastDamageDealt = dmgDealt;
        lastWavesCleared = sim.wavesCleared;
        noDmgElapsedSec = 0;
        noDmgMinY = sim.world.ball.y;
        noDmgMaxY = sim.world.ball.y;
      } else if (sim.status === 'playing') {
        noDmgElapsedSec += FRAME_DT;
        const by = sim.world.ball.y;
        if (by < noDmgMinY) noDmgMinY = by;
        if (by > noDmgMaxY) noDmgMaxY = by;
        const confinedTrap = noDmgElapsedSec >= NO_PROGRESS_SECONDS && noDmgMaxY - noDmgMinY < 220;
        const extendedStall = noDmgElapsedSec >= NO_PROGRESS_SECONDS * 4;
        if (confinedTrap || extendedStall) {
          stageNoProgress = true;
          break;
        }
      }
    }

    const vGates = sim.vaultState?.gateClearsCount ?? 0;
    const vMbs = sim.vaultState?.multiballTriggersCount ?? 0;
    const wizCount = sim.masterMatrix.wizardCompletions;
    const ballistaCount = sim.upperBallista?.firedCount ?? 0;
    const saucerCount = sim.upperSaucer?.triggerCount ?? 0;
    if (!isSecretTbl) {
      totalDurationSec += sim.elapsedSeconds;
      totalDamageTaken += sim.damageTaken;
      totalBreezeNudges += sim.world.breezeCount;
      totalRampCompletions += sim.rampCompletions;
      totalVaultGateClears += vGates;
      totalVaultMultiballs += vMbs;
      totalWizardModes += wizCount;
      totalBallistaFires += ballistaCount;
      totalSaucerTriggers += saucerCount;
      addDamageStats(totalDamageBySource, sim.damageBySource);
      finalRankLevel = sim.rankLevel;
      finalBondStacks = sim.tableBondStacks;
    }
    perTableDuration[tbl] += sim.elapsedSeconds;
    perTableDamage[tbl] += sim.damageTaken;
    perTableNudges[tbl] += sim.world.breezeCount;
    perTableRamps[tbl] += sim.rampCompletions;
    perTableVaultGates[tbl] += vGates;
    perTableVaultMultiballs[tbl] += vMbs;
    perTableWizardModes[tbl] += wizCount;
    perTableBallistaFires[tbl] += ballistaCount;
    perTableSaucerTriggers[tbl] += saucerCount;
    if (tbl === 5 && sim.belfryBoss) {
      if (sim.belfryBoss.p3DualBallTriggered) t5P3DualBallTriggered = true;
      t5P3DualBallTriggers += sim.belfryBoss.p3DualBallTriggerCount;
      t5BumperResonances += sim.belfryBoss.bumperResonanceTriggers;
      t5DropBankClears += sim.belfryBoss.dropBankClears;
      t5StandupBankClears += sim.belfryBoss.standupBankClears;
      t5ChestUnseals += sim.belfryBoss.chestUnseals;
      t5RolloverClears += sim.belfryBoss.rolloverClears;
    }
    addDamageStats(perTableDamageBySource[tbl], sim.damageBySource);

    if (sim.status !== 'victory') {
      const reason: RunFailureReason =
        sim.status === 'defeat' || sim.hp <= 0
          ? 'hpDeath'
          : stageNoProgress
            ? 'noProgress'
            : 'timeout';
      perTableFailure[tbl] = reason;
      if (!isSecretTbl) {
        failureReason = reason;
        failureTable = tbl;
        save = flushUnbankedTableCoins(save, sim.waveCoinsEarned, sim.chestBonusCoins);
        const failTableCoins = sim.waveCoinsEarned + sim.chestBonusCoins;
        perTableCoins[tbl] += failTableCoins;
        runCoinBySource.combatClear += sim.coinBySource.combatClear;
        runCoinBySource.mechanic += sim.coinBySource.mechanic;
        runCoinBySource.bonus += Math.max(0, sim.coinBySource.bonus - sim.sustainOverflowCoins);
      }
      break;
    }

    if (!isSecretTbl) totalCaptures += sim.capturedCreatureIds.length;
    save = resolveStageCleared(save, {
      endingHp: sim.hp,
      capturedIds: sim.capturedCreatureIds,
      chestBonusCoins: sim.chestBonusCoins,
      waveCoinsEarned: sim.waveCoinsEarned,
      sustainOverflowCoins: sim.sustainOverflowCoins,
      clearedStage: sim.stage,
      wavesCleared: sim.wavesCleared,
      rankLevel: sim.rankLevel,
      rankEnergy: sim.rankEnergy,
      activeBallCount: sim.world.balls.length,
    });

    const pending = save.activeRun!.pendingStageRest!;
    if (!isSecretTbl) {
      const tableCfg = getExpeditionTable(tbl);
      const bossStageCoins = tableCfg.stageCoins[pending.clearedStage] ?? 20;
      const extraFullSquadCoins = Math.max(0, pending.chestBonusCoins - sim.chestBonusCoins);
      runCoinBySource.combatClear += bossStageCoins + sim.coinBySource.combatClear;
      runCoinBySource.mechanic += sim.coinBySource.mechanic;
      runCoinBySource.bonus +=
        sim.coinBySource.bonus +
        extraFullSquadCoins +
        (pending.rankBonusCoins ?? 0) +
        (pending.relicBonusCoins ?? 0) +
        (pending.synergyBonusCoins ?? 0);
    }
    perTableCoins[tbl] += pending.coinsEarned;

    if (pending.isTableBoss) {
      perTableCleared[tbl] = true;
    }

    if (tbl === 4 && pending.isTableBoss && includeSecret && profile === 'skilled') {
      cleared = true;
      standardEndStarCoins = save.meta.starCoins;
      save = enterSecretFinalTable(save);
      continue;
    }

    const hasNextTable = !pending.isTableBoss || getNextPlayableTable(tbl) !== null;
    const relicChoice = hasNextTable ? (pending.relicChoices[0] ?? null) : null;
    const upgradableId = save.activeRun!.squad.find(
      (id) => (save.activeRun!.skillLevels[id] ?? 1) < MAX_SKILL_LEVEL,
    );
    const campAction = !hasNextTable
      ? null
      : save.activeRun!.hp < save.activeRun!.maxHp * 0.72
        ? ({ kind: 'heal' } as const)
        : save.activeRun!.squad.length < 3
          ? ({ kind: 'egg' } as const)
          : upgradableId
            ? ({ kind: 'upgrade_skill', creatureId: upgradableId } as const)
            : ({ kind: 'heal' } as const);

    const advanced = completeStageRestAndAdvance(save, {
      chosenRelicId: relicChoice,
      campAction,
    });
    save = advanced.save;
    if (save.activeRun && !isSecretTbl) {
      finalBondStacks = save.activeRun.tableBondStacks;
    }
    if (advanced.runCompleted) {
      if (!isSecretTbl) cleared = true;
      break;
    }
  }

  const totalCoinsEarned = Math.max(
    0,
    (standardEndStarCoins ?? save.meta.starCoins) - startStarCoins,
  );

  return {
    cleared,
    failureReason,
    failureTable,
    totalCoinsEarned,
    coinBySource: runCoinBySource,
    perTableCoins,
    totalCaptures,
    totalDurationSec,
    totalPlayingSec,
    emptyDeckUpperSec,
    emptyDeckLowerSec,
    ballistaHoldSec,
    totalDamageTaken,
    totalBreezeNudges,
    totalRampCompletions,
    totalVaultGateClears,
    totalVaultMultiballs,
    totalWizardModes,
    totalBallistaFires,
    totalSaucerTriggers,
    totalMultiballs,
    totalUltCasts,
    finalRankLevel,
    finalBondStacks,
    totalDamageBySource,
    perTableDamageBySource,
    perTableDuration,
    perTablePlayingSec,
    perTableEmptyUpperSec,
    perTableEmptyLowerSec,
    perTableBallistaHoldSec,
    perTableUltCasts,
    perTableRankMaxTimeSec,
    perTableDamage,
    perTableNudges,
    perTableRamps,
    perTableVaultGates,
    perTableVaultMultiballs,
    perTableWizardModes,
    perTableBallistaFires,
    perTableSaucerTriggers,
    perTableEntered,
    perTableCleared,
    perTableFailure,
    t5P3DualBallTriggered,
    t5P3DualBallTriggers,
    t5BumperResonances,
    t5DropBankClears,
    t5StandupBankClears,
    t5ChestUnseals,
    t5RolloverClears,
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

const ALL_TABLES: readonly TableNumber[] = [1, 2, 3, 4];

function runBatch(
  profile: BotSkillProfile,
  runs: number,
  campLevels?: CampLevels,
  starterStars = 1,
  initialSquad?: readonly string[],
  includeSecret = false,
): ProfileStats {
  const stats: ProfileStats = {
    profile,
    runs,
    clears: 0,
    hpDeaths: 0,
    timeouts: 0,
    noProgresses: 0,
    totalCaptures: 0,
    totalDamageTaken: 0,
    totalBreezeNudges: 0,
    totalRampCompletions: 0,
    totalVaultGateClears: 0,
    totalVaultMultiballs: 0,
    totalWizardModes: 0,
    totalBallistaFires: 0,
    totalSaucerTriggers: 0,
    totalBondStacks: 0,
    totalMultiballs: 0,
    totalUltCasts: 0,
    totalElapsedSec: 0,
    totalPlayingSec: 0,
    emptyDeckUpperSec: 0,
    emptyDeckLowerSec: 0,
    ballistaHoldSec: 0,
    finalRankCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    durationsSec: [],
    clearDurationsSec: [],
    rankMaxTimesSec: [],
    allCoins: [],
    clearCoins: [],
    failCoins: [],
    allCoinBySource: makeEmptyCoinStats(),
    clearCoinBySource: makeEmptyCoinStats(),
    failCoinBySource: makeEmptyCoinStats(),
    damageBySource: makeEmptyDamageStats(),
    perTable: {
      1: makeTableBucket(),
      2: makeTableBucket(),
      3: makeTableBucket(),
      4: makeTableBucket(),
      5: makeTableBucket(),
    },
  };

  const tablesToCollect: readonly TableNumber[] = includeSecret ? [1, 2, 3, 4, 5] : ALL_TABLES;

  for (let i = 0; i < runs; i += 1) {
    const res = simulateFullRun(
      10000 + (SEED_OFFSET + i) * 37,
      profile,
      campLevels,
      starterStars,
      initialSquad,
      includeSecret,
    );
    stats.allCoins.push(res.totalCoinsEarned);
    addCoinStats(stats.allCoinBySource, res.coinBySource);
    if (res.cleared) {
      stats.clears += 1;
      stats.clearDurationsSec.push(res.totalDurationSec);
      stats.clearCoins.push(res.totalCoinsEarned);
      addCoinStats(stats.clearCoinBySource, res.coinBySource);
    } else {
      stats.failCoins.push(res.totalCoinsEarned);
      addCoinStats(stats.failCoinBySource, res.coinBySource);
      if (res.failureReason === 'hpDeath') {
        stats.hpDeaths += 1;
      } else if (res.failureReason === 'timeout') {
        stats.timeouts += 1;
      } else if (res.failureReason === 'noProgress') {
        stats.noProgresses += 1;
      }
    }
    stats.totalCaptures += res.totalCaptures;
    stats.totalDamageTaken += res.totalDamageTaken;
    stats.totalBreezeNudges += res.totalBreezeNudges;
    stats.totalRampCompletions += res.totalRampCompletions;
    stats.totalVaultGateClears += res.totalVaultGateClears;
    stats.totalVaultMultiballs += res.totalVaultMultiballs;
    stats.totalWizardModes += res.totalWizardModes;
    stats.totalBallistaFires += res.totalBallistaFires;
    stats.totalSaucerTriggers += res.totalSaucerTriggers;
    stats.totalBondStacks += res.finalBondStacks;
    stats.totalMultiballs += res.totalMultiballs;
    stats.totalUltCasts += res.totalUltCasts;
    stats.totalElapsedSec += res.totalDurationSec;
    stats.totalPlayingSec += res.totalPlayingSec;
    stats.emptyDeckUpperSec += res.emptyDeckUpperSec;
    stats.emptyDeckLowerSec += res.emptyDeckLowerSec;
    stats.ballistaHoldSec += res.ballistaHoldSec;
    addDamageStats(stats.damageBySource, res.totalDamageBySource);
    stats.finalRankCounts[res.finalRankLevel] =
      (stats.finalRankCounts[res.finalRankLevel] ?? 0) + 1;
    stats.durationsSec.push(res.totalDurationSec);

    for (const tbl of tablesToCollect) {
      if (res.perTableEntered[tbl]) {
        const b = stats.perTable[tbl];
        b.entries += 1;
        b.totalElapsedSec += res.perTableDuration[tbl];
        b.totalPlayingSec += res.perTablePlayingSec[tbl];
        b.emptyDeckUpperSec += res.perTableEmptyUpperSec[tbl];
        b.emptyDeckLowerSec += res.perTableEmptyLowerSec[tbl];
        b.ballistaHoldSec += res.perTableBallistaHoldSec[tbl];
        b.totalUltCasts += res.perTableUltCasts[tbl];
        b.totalCoinsEarned += res.perTableCoins[tbl];
        addDamageStats(b.damageBySource, res.perTableDamageBySource[tbl]);
        if (res.perTableCleared[tbl]) {
          b.clears += 1;
          b.durationsSec.push(res.perTableDuration[tbl]);
        } else if (res.perTableFailure[tbl] === 'hpDeath') {
          b.hpDeaths += 1;
        } else if (res.perTableFailure[tbl] === 'timeout') {
          b.timeouts += 1;
        } else if (res.perTableFailure[tbl] === 'noProgress') {
          b.noProgresses += 1;
        }
        const rankMaxSec = res.perTableRankMaxTimeSec[tbl];
        if (rankMaxSec !== null) {
          b.rankMaxTimesSec.push(rankMaxSec);
          if (tbl !== 5) stats.rankMaxTimesSec.push(rankMaxSec);
        }
        b.totalDamageTaken += res.perTableDamage[tbl];
        b.totalBreezeNudges += res.perTableNudges[tbl];
        b.totalRampCompletions += res.perTableRamps[tbl];
        b.totalVaultGateClears += res.perTableVaultGates[tbl];
        b.totalVaultMultiballs += res.perTableVaultMultiballs[tbl];
        b.totalWizardModes += res.perTableWizardModes[tbl];
        b.totalBallistaFires += res.perTableBallistaFires[tbl];
        b.totalSaucerTriggers += res.perTableSaucerTriggers[tbl];
        if (tbl === 5) {
          if (res.t5P3DualBallTriggered) b.p3DualBallRuns += 1;
          b.p3DualBallTriggers += res.t5P3DualBallTriggers;
          b.t5BumperResonances += res.t5BumperResonances;
          b.t5DropBankClears += res.t5DropBankClears;
          b.t5StandupBankClears += res.t5StandupBankClears;
          b.t5ChestUnseals += res.t5ChestUnseals;
          b.t5RolloverClears += res.t5RolloverClears;
        }
      }
    }
  }

  return stats;
}

function getAvgNudgesPerTable(s: ProfileStats): number {
  const totalEntries = ALL_TABLES.reduce((acc, tbl) => acc + s.perTable[tbl].entries, 0);
  return totalEntries > 0 ? s.totalBreezeNudges / totalEntries : 0;
}

function getStallRate(s: ProfileStats): number {
  return s.runs > 0 ? (s.timeouts + s.noProgresses) / s.runs : 0;
}

function formatDamageShareLine(prefix: string, d: DamageBySourceStats): string {
  const total = getTotalDamageDealt(d);
  if (total <= 0) return `${prefix}: no damage`;
  const pct = (v: number) => ((v / total) * 100).toFixed(1);
  const petPct = ((d.leaderUltimate + d.assistPassive) / total) * 100;
  const petFlag = petPct > 35 ? ' [HIGH >35%]' : '';
  return `${prefix}: ball=${pct(d.ballDirect)}% | ult=${pct(d.leaderUltimate)}% | assist=${pct(d.assistPassive)}%(bolt:${pct(d.assistComboBolt)}%) | table=${pct(d.tableMechanic)}% | petTotal=${petPct.toFixed(1)}%${petFlag}`;
}

function formatDamageShareCompact(d: DamageBySourceStats): string {
  const total = getTotalDamageDealt(d);
  if (total <= 0) return '--';
  const pct = (v: number) => `${((v / total) * 100).toFixed(1)}%`;
  return `ball ${pct(d.ballDirect)} / ult ${pct(d.leaderUltimate)} / assist ${pct(d.assistPassive)} / tbl ${pct(d.tableMechanic)}`;
}

function formatRatioPct(part: number, total: number): string {
  return total > 0 ? ((part / total) * 100).toFixed(1) : '0.0';
}

function formatCoinBucketLine(label: string, values: number[], buckets: CoinBySourceStats): string {
  if (values.length === 0) return `${label}=--`;
  const n = values.length;
  const avg = average(values);
  const med = median(values);
  const combatAvg = buckets.combatClear / n;
  const mechAvg = buckets.mechanic / n;
  const bonusAvg = buckets.bonus / n;
  const upg = countCampUpgradesFromZero(avg);
  return `${label}(n=${n}): avg=${avg.toFixed(1)} med=${med.toFixed(1)} [combat=${combatAvg.toFixed(1)}, mech=${mechAvg.toFixed(1)}, bonus=${bonusAvg.toFixed(1)}] -> campUpgFromLv0: pool=${upg.poolCount}(+${upg.poolNextPct}%), singleAvg=${upg.singleTrackAvg.toFixed(2)}(${upg.singleTrackRange})`;
}

function printBatch(label: string, s: ProfileStats): string {
  const clearRate = ((s.clears / s.runs) * 100).toFixed(1);
  const stallCount = s.timeouts + s.noProgresses;
  const stallRate = ((stallCount / s.runs) * 100).toFixed(1);
  const hpDeathRate = ((s.hpDeaths / s.runs) * 100).toFixed(1);
  const avgDmgTaken = (s.totalDamageTaken / s.runs).toFixed(1);
  const avgCaptures = (s.totalCaptures / s.runs).toFixed(2);
  const avgNudges = (s.totalBreezeNudges / s.runs).toFixed(2);
  const avgNudgesPerTbl = getAvgNudgesPerTable(s).toFixed(2);
  const avgMulti = (s.totalMultiballs / s.runs).toFixed(2);
  const avgWizardModesPerRun = (s.totalWizardModes / s.runs).toFixed(2);
  const avgBond = (s.totalBondStacks / s.runs).toFixed(2);
  const medMin = (median(s.durationsSec) / 60).toFixed(2);
  const clearMedMin =
    s.clearDurationsSec.length > 0 ? (median(s.clearDurationsSec) / 60).toFixed(2) : '--';
  const rank5AvgMin =
    s.rankMaxTimesSec.length > 0 ? (average(s.rankMaxTimesSec) / 60).toFixed(2) : '--';
  const totalTableEntries = ALL_TABLES.reduce((acc, tbl) => acc + s.perTable[tbl].entries, 0);
  const avgUltCastsPerTable =
    totalTableEntries > 0 ? (s.totalUltCasts / totalTableEntries).toFixed(2) : '0.00';
  const avgRampsPerTable =
    totalTableEntries > 0 ? (s.totalRampCompletions / totalTableEntries).toFixed(2) : '0.00';
  const avgBallistaPerTable =
    totalTableEntries > 0 ? (s.totalBallistaFires / totalTableEntries).toFixed(2) : '0.00';
  const avgSaucerPerTable =
    totalTableEntries > 0 ? (s.totalSaucerTriggers / totalTableEntries).toFixed(2) : '0.00';
  const avgUltIntervalSec =
    s.totalUltCasts > 0 ? (s.totalElapsedSec / s.totalUltCasts).toFixed(1) : '--';
  const emptyDeckUpperPct = formatRatioPct(s.emptyDeckUpperSec, s.totalPlayingSec);
  const emptyDeckLowerPct = formatRatioPct(s.emptyDeckLowerSec, s.totalPlayingSec);
  const emptyDeckTotalPct = formatRatioPct(
    s.emptyDeckUpperSec + s.emptyDeckLowerSec,
    s.totalPlayingSec,
  );
  const ballistaHoldPct = formatRatioPct(s.ballistaHoldSec, s.totalPlayingSec);
  const rankDist = [1, 2, 3, 4, 5].map((lv) => `Lv${lv}:${s.finalRankCounts[lv] ?? 0}`).join(' ');

  const perTableSummary = ALL_TABLES.map((tbl) => {
    const b = s.perTable[tbl];
    const tClear = b.entries > 0 ? ((b.clears / b.entries) * 100).toFixed(0) : '0';
    const tMed = b.durationsSec.length > 0 ? (median(b.durationsSec) / 60).toFixed(2) : '--';
    const tDmg = b.entries > 0 ? (b.totalDamageTaken / b.entries).toFixed(1) : '0.0';
    const tStall = b.timeouts + b.noProgresses;
    const tNudge = b.entries > 0 ? (b.totalBreezeNudges / b.entries).toFixed(2) : '0.00';
    const tUlt = b.entries > 0 ? (b.totalUltCasts / b.entries).toFixed(1) : '0.0';
    return `T${tbl}:${tClear}%(hpD:${b.hpDeaths},to/np:${tStall})/${tMed}m/dmg${tDmg}/u${tUlt}/n${tNudge}`;
  }).join(' | ');

  const coinAllLine = formatCoinBucketLine('ALL', s.allCoins, s.allCoinBySource);
  const coinClearLine = formatCoinBucketLine('CLEAR', s.clearCoins, s.clearCoinBySource);
  const coinFailLine = formatCoinBucketLine('FAIL', s.failCoins, s.failCoinBySource);

  console.log(
    `[${label.padEnd(15)}] runs=${s.runs} | 4-tbl=${clearRate}% | hpDeath=${s.hpDeaths}(${hpDeathRate}%) | to/np=${stallCount}(${stallRate}%,to=${s.timeouts},np=${s.noProgresses}) | med=${medMin}m(clear=${clearMedMin}m) | ult=${avgUltCastsPerTable}/tbl(${avgUltIntervalSec}s) | ramp=${avgRampsPerTable}/tbl | ballista=${avgBallistaPerTable}/tbl(hold=${ballistaHoldPct}%) | saucer=${avgSaucerPerTable}/tbl | emptyDeck=${emptyDeckTotalPct}%(up=${emptyDeckUpperPct}%,lo=${emptyDeckLowerPct}%) | avgWizardModesPerRun=${avgWizardModesPerRun} | dmg=${avgDmgTaken} | cap=${avgCaptures} | multi=${avgMulti} | bond=${avgBond} | nudge=${avgNudges}(${avgNudgesPerTbl}/tbl) | rank5Avg=${rank5AvgMin}m(${s.rankMaxTimesSec.length}/${totalTableEntries}) | ${perTableSummary} | [${rankDist}]`,
  );
  console.log(`  ${formatDamageShareLine('DMG ALL', s.damageBySource)}`);
  console.log(`  COINS ${coinAllLine}`);
  console.log(`        ${coinClearLine} | ${coinFailLine}`);
  for (const tbl of ALL_TABLES) {
    const b = s.perTable[tbl];
    const tClear = b.entries > 0 ? ((b.clears / b.entries) * 100).toFixed(1) : '0.0';
    const tHpD = b.entries > 0 ? ((b.hpDeaths / b.entries) * 100).toFixed(1) : '0.0';
    const tMed = b.durationsSec.length > 0 ? (median(b.durationsSec) / 60).toFixed(2) : '--';
    const tDmg = b.entries > 0 ? (b.totalDamageTaken / b.entries).toFixed(1) : '0.0';
    const tCoins = b.entries > 0 ? (b.totalCoinsEarned / b.entries).toFixed(1) : '0.0';
    const tBal = b.entries > 0 ? (b.totalBallistaFires / b.entries).toFixed(2) : '0.00';
    const tBalHold = formatRatioPct(b.ballistaHoldSec, b.totalPlayingSec);
    const tSau = b.entries > 0 ? (b.totalSaucerTriggers / b.entries).toFixed(2) : '0.00';
    const tEmpUp = formatRatioPct(b.emptyDeckUpperSec, b.totalPlayingSec);
    const tEmpLo = formatRatioPct(b.emptyDeckLowerSec, b.totalPlayingSec);
    const tEmpTot = formatRatioPct(b.emptyDeckUpperSec + b.emptyDeckLowerSec, b.totalPlayingSec);
    console.log(
      `  T${tbl} (${b.clears}/${b.entries}=${tClear}%, hpDeath=${b.hpDeaths}/${tHpD}%, to=${b.timeouts}, np=${b.noProgresses}, med=${tMed}m, avgDmg=${tDmg}, avgCoins=${tCoins}, bal=${tBal}/tbl[${tBalHold}%], sau=${tSau}/tbl, empty=${tEmpTot}%[up=${tEmpUp}%,lo=${tEmpLo}%]) | ${formatDamageShareLine(`DMG T${tbl}`, b.damageBySource)}`,
    );
  }

  const mdLines = [
    `### \`${label}\` (${s.runs} runs)`,
    `- **4-Table Clear**: ${s.clears}/${s.runs} (${clearRate}%) | **hpDeath**: ${s.hpDeaths} (${hpDeathRate}%) | **timeout/noProgress**: ${stallCount} (${stallRate}%, to=${s.timeouts}, np=${s.noProgresses})`,
    `- **Duration**: all median ${medMin}m (clear-only median ${clearMedMin}m) | **Avg Damage Taken**: ${avgDmgTaken} | **Escapes/Table**: ${avgNudgesPerTbl} | **avgWizardModesPerRun**: ${avgWizardModesPerRun}`,
    `- **Star Coins**: ${coinAllLine} | ${coinClearLine} | ${coinFailLine}`,
    `- **Empty Deck**: total ${emptyDeckTotalPct}% (upper=${emptyDeckUpperPct}%, lower=${emptyDeckLowerPct}%) | **Ballista**: ${avgBallistaPerTable}/tbl (hold=${ballistaHoldPct}%)`,
    `- **Damage Share (All)**: ${formatDamageShareCompact(s.damageBySource)}`,
    '',
    '| Table | Clear Rate | hpDeath | timeout / noProgress | Median Clear | Avg Dmg Taken | Empty Deck (Up/Lo/Tot) | Ballista (/tbl, hold%) | Damage Share |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const tbl of ALL_TABLES) {
    const b = s.perTable[tbl];
    const tClear =
      b.entries > 0
        ? `${b.clears}/${b.entries} (${((b.clears / b.entries) * 100).toFixed(1)}%)`
        : '--';
    const tHpD =
      b.entries > 0 ? `${b.hpDeaths} (${((b.hpDeaths / b.entries) * 100).toFixed(1)}%)` : '0';
    const tStall = `${b.timeouts} / ${b.noProgresses}`;
    const tMed = b.durationsSec.length > 0 ? `${(median(b.durationsSec) / 60).toFixed(2)}m` : '--';
    const tDmg = b.entries > 0 ? (b.totalDamageTaken / b.entries).toFixed(1) : '--';
    const tBal = b.entries > 0 ? (b.totalBallistaFires / b.entries).toFixed(2) : '0.00';
    const tBalHold = formatRatioPct(b.ballistaHoldSec, b.totalPlayingSec);
    const tEmpUp = formatRatioPct(b.emptyDeckUpperSec, b.totalPlayingSec);
    const tEmpLo = formatRatioPct(b.emptyDeckLowerSec, b.totalPlayingSec);
    const tEmpTot = formatRatioPct(b.emptyDeckUpperSec + b.emptyDeckLowerSec, b.totalPlayingSec);
    mdLines.push(
      `| T${tbl} | ${tClear} | ${tHpD} | ${tStall} | ${tMed} | ${tDmg} | ${tEmpUp}% / ${tEmpLo}% / ${tEmpTot}% | ${tBal} (${tBalHold}%) | ${formatDamageShareCompact(b.damageBySource)} |`,
    );
  }
  mdLines.push('');
  return mdLines.join('\n');
}

function printSecretTableSummary(label: string, b: TableMetricBucket): string {
  const clearPct = b.entries > 0 ? ((b.clears / b.entries) * 100).toFixed(1) : '0.0';
  const medClearMin = b.durationsSec.length > 0 ? (median(b.durationsSec) / 60).toFixed(2) : '--';
  const avgAllMin = b.entries > 0 ? (b.totalElapsedSec / b.entries / 60).toFixed(2) : '--';
  const avgNudges = b.entries > 0 ? (b.totalBreezeNudges / b.entries).toFixed(2) : '0.00';
  const avgDmgTaken = b.entries > 0 ? (b.totalDamageTaken / b.entries).toFixed(1) : '--';
  const avgUlt = b.entries > 0 ? (b.totalUltCasts / b.entries).toFixed(1) : '0.0';
  const avgBallista = b.entries > 0 ? (b.totalBallistaFires / b.entries).toFixed(2) : '0.00';
  const avgSaucer = b.entries > 0 ? (b.totalSaucerTriggers / b.entries).toFixed(2) : '0.00';
  const avgBumperRes = b.entries > 0 ? (b.t5BumperResonances / b.entries).toFixed(2) : '0.00';
  const avgDropBank = b.entries > 0 ? (b.t5DropBankClears / b.entries).toFixed(2) : '0.00';
  const avgStandupBank = b.entries > 0 ? (b.t5StandupBankClears / b.entries).toFixed(2) : '0.00';
  const avgChest = b.entries > 0 ? (b.t5ChestUnseals / b.entries).toFixed(2) : '0.00';
  const avgRollover = b.entries > 0 ? (b.t5RolloverClears / b.entries).toFixed(2) : '0.00';
  const empUp = formatRatioPct(b.emptyDeckUpperSec, b.totalPlayingSec);
  const empLo = formatRatioPct(b.emptyDeckLowerSec, b.totalPlayingSec);
  const empTot = formatRatioPct(b.emptyDeckUpperSec + b.emptyDeckLowerSec, b.totalPlayingSec);
  const totalDmg = getTotalDamageDealt(b.damageBySource);
  const ballDirectPct =
    totalDmg > 0 ? ((b.damageBySource.ballDirect / totalDmg) * 100).toFixed(1) : '0.0';
  const petTotal = b.damageBySource.leaderUltimate + b.damageBySource.assistPassive;
  const petTotalPct = totalDmg > 0 ? ((petTotal / totalDmg) * 100).toFixed(1) : '0.0';
  const mechPct =
    totalDmg > 0 ? ((b.damageBySource.tableMechanic / totalDmg) * 100).toFixed(1) : '0.0';
  const dualBallRatePct = b.entries > 0 ? ((b.p3DualBallRuns / b.entries) * 100).toFixed(1) : '0.0';
  const avgDualBallTriggers =
    b.entries > 0 ? (b.p3DualBallTriggers / b.entries).toFixed(2) : '0.00';

  console.log(`\n  [T5 Shadow Belfry | ${label}]`);
  console.log(
    `    Clear: ${b.clears}/${b.entries} (${clearPct}%) | hpDeath=${b.hpDeaths}, timeout=${b.timeouts}, noProg=${b.noProgresses}`,
  );
  console.log(
    `    Duration: clearMed=${medClearMin}m (avgAll=${avgAllMin}m) | dmgTaken=${avgDmgTaken} | escapes=${avgNudges}/tbl`,
  );
  console.log(
    `    EmptyDeck: up=${empUp}% lo=${empLo}% tot=${empTot}% | ult=${avgUlt}/tbl | ballista=${avgBallista}/tbl | saucer=${avgSaucer}/tbl | p3DualBall=${b.p3DualBallRuns}/${b.entries} (${dualBallRatePct}%, avg=${avgDualBallTriggers}/tbl)`,
  );
  console.log(
    `    MidfieldGimmicks: bumperRes=${avgBumperRes}/tbl | dropBank=${avgDropBank}/tbl | standupBank=${avgStandupBank}/tbl | chest=${avgChest}/tbl | rollover=${avgRollover}/tbl`,
  );
  console.log(
    `    DamageShare: ballDirect=${ballDirectPct}% | petTotal=${petTotalPct}% (ult=${formatRatioPct(b.damageBySource.leaderUltimate, totalDmg)}%, assist=${formatRatioPct(b.damageBySource.assistPassive, totalDmg)}%) | tableMechanic=${mechPct}%`,
  );

  return [
    `### T5 Shadow Belfry (${label})`,
    `- **Clear**: ${b.clears}/${b.entries} (${clearPct}%) | **hpDeath**: ${b.hpDeaths} | **timeout/noProg**: ${b.timeouts}/${b.noProgresses}`,
    `- **Duration**: clear median ${medClearMin}m (avg all ${avgAllMin}m) | **Avg Dmg Taken**: ${avgDmgTaken} | **Escapes/Tbl**: ${avgNudges}`,
    `- **Empty Deck**: up=${empUp}% / lo=${empLo}% / tot=${empTot}% | **Ult/Ballista/Saucer**: ${avgUlt} / ${avgBallista} / ${avgSaucer} | **P3 Dual-Ball**: ${b.p3DualBallRuns}/${b.entries} (${dualBallRatePct}%, avg ${avgDualBallTriggers}/tbl)`,
    `- **Midfield Gimmicks**: bumperRes=${avgBumperRes} / dropBank=${avgDropBank} / standupBank=${avgStandupBank} / chest=${avgChest} / rollover=${avgRollover}`,
    `- **Damage Share**: ballDirect=${ballDirectPct}% | petTotal=${petTotalPct}% | tableMechanic=${mechPct}%`,
    '',
  ].join('\n');
}

const RUNS_PER_PROFILE = Number(process.env.SIM_RUNS ?? 50);
const SEED_OFFSET = Number(process.env.SIM_SEED_OFFSET ?? 0);
const INCLUDE_CAMP_PRESET = process.env.SIM_CAMP === '1';
const INCLUDE_SECRET =
  process.argv.includes('--include-secret') || process.env.SIM_INCLUDE_SECRET === '1';
const SIM_ONLY = process.env.SIM_ONLY?.trim();
const MAX_NUDGES_PER_TABLE = Number(process.env.SIM_MAX_NUDGE_PER_TABLE ?? 1.0);
const ENFORCE_NUDGE_GATE = process.env.SIM_ENFORCE_NUDGE_GATE !== '0';
const MAX_STALL_RATE = Number(process.env.SIM_MAX_STALL_RATE ?? 0.1);
const ENFORCE_STALL_GATE = process.env.SIM_ENFORCE_STALL_GATE !== '0';

console.log(
  `\n=== Poko Pinball Dungeon M4 Balance Simulation (${RUNS_PER_PROFILE} runs/profile, maxTable=${MAX_TABLE_SECONDS}s, noProgress=${NO_PROGRESS_SECONDS}s, 360x1280${INCLUDE_SECRET ? ', +T5 Secret' : ''}) ===`,
);

const gateFailures: string[] = [];
const summarySections: string[] = [
  `## Poko Pinball Balance Simulation (${RUNS_PER_PROFILE} runs/profile)`,
  '',
];

for (const profile of ['normal', 'skilled'] as const) {
  if (SIM_ONLY && SIM_ONLY !== profile) continue;
  const label = `fresh:${profile}`;
  const runSecret = INCLUDE_SECRET && profile === 'skilled';
  const batch = runBatch(profile, RUNS_PER_PROFILE, undefined, 1, undefined, runSecret);
  summarySections.push(printBatch(label, batch));
  if (runSecret) {
    summarySections.push(printSecretTableSummary(label, batch.perTable[5]));
  }

  if (ENFORCE_NUDGE_GATE) {
    const avgPerTbl = getAvgNudgesPerTable(batch);
    if (avgPerTbl > MAX_NUDGES_PER_TABLE) {
      gateFailures.push(
        `${label} overall avg nudges/table=${avgPerTbl.toFixed(2)} > ${MAX_NUDGES_PER_TABLE.toFixed(2)}`,
      );
    }
    for (const tbl of ALL_TABLES) {
      const b = batch.perTable[tbl];
      const tAvg = b.entries > 0 ? b.totalBreezeNudges / b.entries : 0;
      if (tAvg > MAX_NUDGES_PER_TABLE) {
        gateFailures.push(
          `${label} T${tbl} avg nudges/table=${tAvg.toFixed(2)} > ${MAX_NUDGES_PER_TABLE.toFixed(2)}`,
        );
      }
    }
  }

  const stallRate = getStallRate(batch);
  if (ENFORCE_STALL_GATE && stallRate > MAX_STALL_RATE) {
    gateFailures.push(
      `${label} timeout/noProgress rate=${(stallRate * 100).toFixed(1)}% (${batch.timeouts + batch.noProgresses}/${batch.runs}) > ${(MAX_STALL_RATE * 100).toFixed(1)}%`,
    );
  }
}

if (INCLUDE_CAMP_PRESET && (!SIM_ONLY || SIM_ONLY === 'camp')) {
  const midCamp: CampLevels = { tent: 2, wax: 2, cookie: 2, pocket: 2, nest: 2 };
  summarySections.push(
    printBatch('camp2/2★:skill', runBatch('skilled', Math.min(25, RUNS_PER_PROFILE), midCamp, 2)),
  );
}

if (process.env.SIM_BOLT !== '0' && (!SIM_ONLY || SIM_ONLY === 'bolt')) {
  summarySections.push(
    printBatch(
      'combo-bolt:skill',
      runBatch('skilled', Math.min(12, RUNS_PER_PROFILE), undefined, 1, [
        'bubble_otter',
        'ember_fox',
        'shroom_calf',
      ]),
    ),
  );
}

if (gateFailures.length > 0) {
  console.error(`[BALANCE GATE FAIL]:\n- ${gateFailures.join('\n- ')}`);
  summarySections.push(
    `> [!CAUTION]\n> **Balance Gate Failed**:\n${gateFailures.map((f) => `> - ${f}`).join('\n')}\n`,
  );
  if (ENFORCE_NUDGE_GATE || ENFORCE_STALL_GATE) {
    process.exitCode = 1;
  }
} else {
  console.log(
    `[BALANCE GATE PASS] Escapes <= ${MAX_NUDGES_PER_TABLE.toFixed(2)}/tbl and timeout/noProgress <= ${(MAX_STALL_RATE * 100).toFixed(1)}%.`,
  );
  summarySections.push(
    `> [!NOTE]\n> **Balance Gate Passed**: escapes <= ${MAX_NUDGES_PER_TABLE.toFixed(2)}/table, timeout/noProgress <= ${(MAX_STALL_RATE * 100).toFixed(1)}%.\n`,
  );
}

if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summarySections.join('\n')}\n`, 'utf8');
}
