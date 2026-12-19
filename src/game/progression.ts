import {
  BASE_MAX_HP,
  BONFIRE_DUPLICATE_EGG_CANDIES,
  DUPLICATE_CAPTURE_CANDIES,
  getExpeditionTable,
  STAGE_BASE_HEAL,
  STAGE_REST_HEAL_PERCENT,
  STARTER_BONUS_COINS,
  type TableNumber,
  type TableStageNumber,
} from '../data/biomes';
import { FLOOR1_EGG_POOL, MAX_SKILL_LEVEL, type StarterId } from '../data/creatures';
import { M2_RELICS } from '../data/relics';
import { CombatPipeline } from '../engine/combatPipeline';
import {
  computeRankLevelFromEnergy,
  getRankCoinMultiplier,
  MAX_RANK_LEVEL,
  MAX_TABLE_BOND_STACKS,
} from '../engine/rankSystem';
import { deriveStageSeed, getNextPlayableTable } from './expeditionPlan';
import { createSeededRng } from './prng';
import {
  type ActiveRunState,
  CURRENT_SAVE_VERSION,
  type PendingStageRestState,
  type SaveData,
  ZERO_CAMP_LEVELS,
} from './saveMigrations';

export function createInitialSaveWithStarter(starterId: StarterId): SaveData {
  return {
    saveVersion: CURRENT_SAVE_VERSION,
    updatedAt: Date.now(),
    meta: {
      starterPicked: true,
      starCoins: STARTER_BONUS_COINS,
      unlockedCreatures: [starterId],
      candies: {},
      squad: [starterId],
      firstClearFloors: [],
      bestFloor: 0,
      totalRuns: 0,
      tutorialSeen: false,
      campLevels: { ...ZERO_CAMP_LEVELS },
      creatureStars: {},
      settings: {
        controlMode: 'dual',
        autoSkill: false,
      },
    },
    activeRun: null,
  };
}

export function markTutorialSeen(save: SaveData): SaveData {
  if (save.meta.tutorialSeen) return save;
  return {
    ...save,
    updatedAt: Date.now(),
    meta: {
      ...save.meta,
      tutorialSeen: true,
    },
  };
}

export function startNewRun(save: SaveData, runSeed: number): SaveData {
  const squad =
    save.meta.squad.length > 0
      ? [...save.meta.squad.slice(0, 3)]
      : save.meta.unlockedCreatures.slice(0, 1);
  const skillLevels: Record<string, number> = {};
  for (const id of squad) {
    skillLevels[id] = 1;
  }

  const maxHp = BASE_MAX_HP + save.meta.campLevels.tent * 10;

  const activeRun: ActiveRunState = {
    runSeed: runSeed >>> 0,
    tableNumber: 1,
    stage: 1,
    clearedTables: [],
    hp: maxHp,
    maxHp,
    squad,
    skillLevels,
    relicIds: [],
    coinsEarned: 0,
    capturedInRun: [],
    stagesCleared: 0,
    rankLevel: 1,
    rankEnergy: 0,
    tableBondStacks: 0,
    pendingStageRest: null,
  };

  return {
    ...save,
    updatedAt: Date.now(),
    meta: {
      ...save.meta,
      totalRuns: save.meta.totalRuns + 1,
    },
    activeRun,
  };
}

export function updateMetaSquad(save: SaveData, nextSquad: readonly string[]): SaveData {
  const unlockedSet = new Set(save.meta.unlockedCreatures);
  const deduped: string[] = [];
  for (const id of nextSquad) {
    if (unlockedSet.has(id) && !deduped.includes(id) && deduped.length < 3) {
      deduped.push(id);
    }
  }
  if (deduped.length === 0) return save;
  return {
    ...save,
    updatedAt: Date.now(),
    meta: {
      ...save.meta,
      squad: deduped,
    },
  };
}

function rollStageRelicChoices(
  runSeed: number,
  tableNumber: TableNumber,
  stage: TableStageNumber,
  ownedRelics: readonly string[],
): string[] {
  const owned = new Set(ownedRelics);
  const pool = M2_RELICS.map((r) => r.id).filter((id) => !owned.has(id));
  const rng = createSeededRng(deriveStageSeed(runSeed, tableNumber, stage, 'loot'));
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = rng.int(0, i);
    const tmp = shuffled[i]!;
    shuffled[i] = shuffled[j]!;
    shuffled[j] = tmp;
  }
  return shuffled.slice(0, 3);
}

export interface StageClearInput {
  readonly endingHp: number;
  readonly capturedIds: readonly string[];
  readonly chestBonusCoins?: number;
  readonly rankLevel?: number;
  readonly rankEnergy?: number;
  readonly activeBallCount?: number;
}

/**
 * Resolves clearing Stage 1, 2, or 3 (Boss) of the active table:
 * - Orthogonal meta Pokedex unlock / duplicate candies (+3)
 * - Orthogonal in-run squad auto-join (< 3, no duplicate ID) OR in-table +8% bond stack (max 3)
 * - Stage star coins + optional Stage 2 chest bonus coins × Rank coin multiplier (+5%/Rank)
 * - Stage base heal (+10 HP + star_clover)
 * - Preserves Rank Lv.1-5, tableBondStacks, and active 2-ball Multiball across stages of the same table
 */
export function resolveStageCleared(save: SaveData, input: StageClearInput): SaveData {
  const run = save.activeRun;
  if (!run) return save;

  const tableCfg = getExpeditionTable(run.tableNumber);
  const clearedStage = run.stage;
  const isTableBoss = clearedStage === 3;

  const unlocked = new Set(save.meta.unlockedCreatures);
  const candies: Record<string, number> = { ...save.meta.candies };
  const squad = [...run.squad];
  const skillLevels: Record<string, number> = { ...run.skillLevels };
  let tableBondStacks = Math.max(0, Math.min(MAX_TABLE_BOND_STACKS, run.tableBondStacks));
  let bondStacksGained = 0;
  const newUnlocks: string[] = [];
  const candiesEarned: Record<string, number> = {};

  for (const creatureId of input.capturedIds) {
    // 1. Out-of-run Pokedex & candies (always unlocks new Pokedex entry even if squad is full)
    if (!unlocked.has(creatureId)) {
      unlocked.add(creatureId);
      newUnlocks.push(creatureId);
    } else {
      candies[creatureId] = (candies[creatureId] ?? 0) + DUPLICATE_CAPTURE_CANDIES;
      candiesEarned[creatureId] = (candiesEarned[creatureId] ?? 0) + DUPLICATE_CAPTURE_CANDIES;
    }

    // 2. In-run squad auto-join (< 3 & unique ID) OR in-table +8% bond stack (max 3)
    if (squad.length < 3 && !squad.includes(creatureId)) {
      squad.push(creatureId);
      skillLevels[creatureId] = 1;
    } else if (tableBondStacks < MAX_TABLE_BOND_STACKS) {
      tableBondStacks += 1;
      bondStacksGained += 1;
    }
  }

  let bossFirstClearBabyId: string | null = null;
  let bossRepeatCandyId: string | null = null;
  const firstClearFloors = new Set(save.meta.firstClearFloors);

  if (isTableBoss) {
    const babyId = tableCfg.bossBabyId;
    if (!firstClearFloors.has(run.tableNumber)) {
      firstClearFloors.add(run.tableNumber);
      bossFirstClearBabyId = babyId;
      if (!unlocked.has(babyId)) {
        unlocked.add(babyId);
        newUnlocks.push(babyId);
      }
    } else {
      bossRepeatCandyId = babyId;
      candies[babyId] = (candies[babyId] ?? 0) + DUPLICATE_CAPTURE_CANDIES;
      candiesEarned[babyId] = (candiesEarned[babyId] ?? 0) + DUPLICATE_CAPTURE_CANDIES;
    }
  }

  const pipeline = new CombatPipeline(run.relicIds);
  const baseHeal = STAGE_BASE_HEAL + pipeline.relicSummary.extraPostBattleHeal;
  const safeEndingHp = Math.max(1, Math.min(run.maxHp, Math.round(input.endingHp)));
  const healedHp = Math.min(run.maxHp, safeEndingHp + baseHeal);
  const actualHealed = Math.max(0, healedHp - safeEndingHp);

  const nextRankEnergy = Math.max(run.rankEnergy, Math.floor(input.rankEnergy ?? run.rankEnergy));
  const nextRankLevel = Math.max(
    run.rankLevel,
    Math.min(
      MAX_RANK_LEVEL,
      Math.floor(input.rankLevel ?? computeRankLevelFromEnergy(nextRankEnergy)),
    ),
  );

  const chestBonusCoins = Math.max(0, Math.floor(input.chestBonusCoins ?? 0));
  const stageBaseCoins = tableCfg.stageCoins[clearedStage] ?? 20;
  const rawCoins = stageBaseCoins + chestBonusCoins;
  const rankCoinMult = getRankCoinMultiplier(nextRankLevel);
  const coinsEarned = Math.round(rawCoins * rankCoinMult);
  const rankBonusCoins = Math.max(0, coinsEarned - rawCoins);

  const relicChoices = isTableBoss
    ? []
    : rollStageRelicChoices(run.runSeed, run.tableNumber, clearedStage, run.relicIds);

  const pendingStageRest: PendingStageRestState = {
    tableNumber: run.tableNumber,
    clearedStage,
    coinsEarned,
    chestBonusCoins,
    rankLevel: nextRankLevel,
    rankBonusCoins,
    bondStacksGained,
    hpHealed: actualHealed,
    capturedIds: [...input.capturedIds],
    newUnlocks,
    candiesEarned,
    relicChoices,
    bossFirstClearBabyId,
    bossRepeatCandyId,
    isTableBoss,
  };

  // Sync newly joined squad members to meta squad if meta squad has room
  const metaSquad = [...save.meta.squad];
  for (const id of squad) {
    if (metaSquad.length < 3 && !metaSquad.includes(id)) {
      metaSquad.push(id);
    }
  }

  const clearedTables =
    isTableBoss && !run.clearedTables.includes(run.tableNumber)
      ? [...run.clearedTables, run.tableNumber]
      : run.clearedTables;

  return {
    ...save,
    updatedAt: Date.now(),
    meta: {
      ...save.meta,
      starCoins: save.meta.starCoins + coinsEarned,
      unlockedCreatures: Array.from(unlocked),
      candies,
      squad: metaSquad,
      firstClearFloors: Array.from(firstClearFloors).sort((a, b) => a - b),
      bestFloor: isTableBoss ? Math.max(save.meta.bestFloor, run.tableNumber) : save.meta.bestFloor,
    },
    activeRun: {
      ...run,
      clearedTables,
      hp: healedHp,
      squad,
      skillLevels,
      coinsEarned: run.coinsEarned + coinsEarned,
      capturedInRun: [...run.capturedInRun, ...input.capturedIds],
      stagesCleared: run.stagesCleared + 1,
      rankLevel: nextRankLevel,
      rankEnergy: nextRankEnergy,
      tableBondStacks,
      carryMultiball: !isTableBoss && (input.activeBallCount ?? 1) >= 2,
      pendingStageRest,
    },
  };
}

export type CampSupplyAction =
  | { readonly kind: 'heal' }
  | { readonly kind: 'egg' }
  | { readonly kind: 'upgrade_skill'; readonly creatureId: string };

export interface StageRestResolutionInput {
  readonly chosenRelicId: string | null;
  readonly campAction: CampSupplyAction | null;
}

export interface StageRestResolutionResult {
  readonly save: SaveData;
  readonly runCompleted: boolean;
  readonly campSummary: string;
  readonly hatchedCreatureId: string | null;
}

/**
 * Completes the unified inter-stage rest modal (Relic 3-choice + Camp Supply 3-choice)
 * in a single pause, then checkpoints cleanly at the start of the next stage (or finishes the run on Table 1 Boss).
 */
export function completeStageRestAndAdvance(
  save: SaveData,
  input: StageRestResolutionInput,
): StageRestResolutionResult {
  const run = save.activeRun;
  const pending = run?.pendingStageRest;
  if (!run || !pending) {
    return { save, runCompleted: false, campSummary: '', hatchedCreatureId: null };
  }

  // Boss clear finishes the table (and finishes run when no next playable table is unlocked in M2.5)
  if (pending.isTableBoss) {
    const nextTable = getNextPlayableTable(run.tableNumber);
    if (!nextTable) {
      return {
        save: {
          ...save,
          updatedAt: Date.now(),
          activeRun: null,
        },
        runCompleted: true,
        campSummary: '',
        hatchedCreatureId: null,
      };
    }

    const crossTableHeal = Math.round(run.maxHp * 0.4);
    return {
      save: {
        ...save,
        updatedAt: Date.now(),
        activeRun: {
          ...run,
          tableNumber: nextTable,
          stage: 1,
          hp: Math.min(run.maxHp, run.hp + crossTableHeal),
          rankLevel: 1,
          rankEnergy: 0,
          tableBondStacks: 0,
          carryMultiball: false,
          pendingStageRest: null,
        },
      },
      runCompleted: false,
      campSummary: `跨台休整 +${crossTableHeal} HP`,
      hatchedCreatureId: null,
    };
  }

  // 1. Apply chosen relic (or skip)
  const nextRelics =
    input.chosenRelicId &&
    pending.relicChoices.includes(input.chosenRelicId) &&
    !run.relicIds.includes(input.chosenRelicId)
      ? [...run.relicIds, input.chosenRelicId]
      : run.relicIds;

  // 2. Apply chosen Camp Supply action (35% HP heal / hatch egg / skill +1 Lv)
  let hp = run.hp;
  const squad = [...run.squad];
  const skillLevels: Record<string, number> = { ...run.skillLevels };
  let tableBondStacks = Math.max(0, Math.min(MAX_TABLE_BOND_STACKS, run.tableBondStacks));
  const unlocked = new Set(save.meta.unlockedCreatures);
  const candies: Record<string, number> = { ...save.meta.candies };
  const metaSquad = [...save.meta.squad];
  let campSummary = '';
  let hatchedCreatureId: string | null = null;

  const action = input.campAction;
  if (action?.kind === 'heal') {
    const healAmt = Math.round(run.maxHp * STAGE_REST_HEAL_PERCENT);
    const before = hp;
    hp = Math.min(run.maxHp, hp + healAmt);
    campSummary = `烤棉花糖恢复 +${hp - before} HP`;
  } else if (action?.kind === 'egg') {
    const rng = createSeededRng(
      deriveStageSeed(run.runSeed, run.tableNumber, pending.clearedStage, 'rest-egg'),
    );
    const hatchedId = FLOOR1_EGG_POOL[rng.int(0, FLOOR1_EGG_POOL.length - 1)]!;
    hatchedCreatureId = hatchedId;
    if (!unlocked.has(hatchedId)) {
      unlocked.add(hatchedId);
      campSummary = `孵化新萌宠 ${hatchedId}`;
    } else {
      candies[hatchedId] = (candies[hatchedId] ?? 0) + BONFIRE_DUPLICATE_EGG_CANDIES;
      campSummary = `孵化重复萌宠，转化为 +${BONFIRE_DUPLICATE_EGG_CANDIES} 糖果`;
    }
    if (squad.length < 3 && !squad.includes(hatchedId)) {
      squad.push(hatchedId);
      skillLevels[hatchedId] = 1;
    } else if (tableBondStacks < MAX_TABLE_BOND_STACKS) {
      tableBondStacks += 1;
      campSummary += ` · 羁绊 +8% (${tableBondStacks}/${MAX_TABLE_BOND_STACKS})`;
    }
    if (metaSquad.length < 3 && !metaSquad.includes(hatchedId)) {
      metaSquad.push(hatchedId);
    }
  } else if (action?.kind === 'upgrade_skill') {
    const targetId = squad.includes(action.creatureId) ? action.creatureId : squad[0]!;
    const currentLv = skillLevels[targetId] ?? 1;
    const nextLv = Math.min(MAX_SKILL_LEVEL, currentLv + 1);
    skillLevels[targetId] = nextLv;
    campSummary = `技能提升至 Lv.${nextLv}`;
  }

  const nextStage = Math.min(3, pending.clearedStage + 1) as TableStageNumber;

  const nextSave: SaveData = {
    ...save,
    updatedAt: Date.now(),
    meta: {
      ...save.meta,
      unlockedCreatures: Array.from(unlocked),
      candies,
      squad: metaSquad,
    },
    activeRun: {
      ...run,
      stage: nextStage,
      hp,
      squad,
      skillLevels,
      relicIds: nextRelics,
      tableBondStacks,
      pendingStageRest: null,
    },
  };

  return {
    save: nextSave,
    runCompleted: false,
    campSummary,
    hatchedCreatureId,
  };
}

export function finishRunAsDefeatOrAbandon(save: SaveData): SaveData {
  return {
    ...save,
    updatedAt: Date.now(),
    activeRun: null,
  };
}
