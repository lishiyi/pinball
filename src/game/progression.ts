import {
  BASE_MAX_HP,
  BONFIRE_DUPLICATE_EGG_CANDIES,
  CROSS_TABLE_HEAL_PERCENT,
  DUPLICATE_CAPTURE_CANDIES,
  formatHeartsText,
  getExpeditionTable,
  getSecretBossHalfHpFloor,
  HP_PER_HALF_HEART,
  roundToHalfHeart,
  STAGE_BASE_HEAL,
  STAGE_REST_HEAL_PERCENT,
  STANDARD_TABLE_COUNT,
  STARTER_BONUS_COINS,
  type TableNumber,
  type TableStageNumber,
} from '../data/biomes';
import {
  type CampUpgradeId,
  getCampCaptureBonus,
  getCampEggRareBonus,
  getCampMaxHpBonus,
  getCampRelicRareWeightBonus,
  getCampRelicRerolls,
  getCampStartingRelicMode,
  getCampUpgradeCost,
  getCampWaxMultiplier,
} from '../data/campUpgrades';
import {
  EGG_COMMON_POOL,
  EGG_RARE_POOL,
  EVOLVE_CANDY_COST,
  evaluateSquadSynergy,
  FULL_SQUAD_CAPTURE_FALLBACK_COINS,
  getCreature,
  getCreatureStarLevel,
  getLineCandyCount,
  getStarUpCandyCost,
  isFinalFormCreature,
  MAX_SKILL_LEVEL,
  pickFullSquadCaptureUpgradeTarget,
  type StarterId,
} from '../data/creatures';
import { ALL_RELICS, type RelicConfig, summarizeRelicPostBattleBonuses } from '../data/relics';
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
  type CampLevels,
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

export function markHintSeen(save: SaveData, hintKey: string): SaveData {
  if (!hintKey || hintKey.length > 32) return save;
  const existing = save.meta.seenHints ?? [];
  if (existing.includes(hintKey)) return save;
  return {
    ...save,
    updatedAt: Date.now(),
    meta: {
      ...save.meta,
      seenHints: [...existing, hintKey].slice(0, 32),
    },
  };
}

function pickStartingRelics(runSeed: number, campLevels: CampLevels): string[] {
  const mode = getCampStartingRelicMode(campLevels);
  if (mode === 'none') return [];
  const pool = mode === 'common' ? ALL_RELICS.filter((r) => r.rarity === 'common') : ALL_RELICS;
  if (pool.length === 0) return [];
  const rng = createSeededRng(deriveStageSeed(runSeed, 1, 1, 'loot') ^ 0x51a7c0de);
  const picked = pool[rng.int(0, pool.length - 1)]!;
  return [picked.id];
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

  const maxHp = BASE_MAX_HP + getCampMaxHpBonus(save.meta.campLevels);
  const normalizedSeed = runSeed >>> 0;
  const startingRelics = pickStartingRelics(normalizedSeed, save.meta.campLevels);
  const relicRerollsLeft = getCampRelicRerolls(save.meta.campLevels);

  const activeRun: ActiveRunState = {
    runSeed: normalizedSeed,
    tableNumber: 1,
    stage: 1,
    clearedTables: [],
    hp: maxHp,
    maxHp,
    squad,
    skillLevels,
    relicIds: startingRelics,
    coinsEarned: 0,
    capturedInRun: [],
    bossBabiesUnlockedInRun: [],
    stagesCleared: 0,
    rankLevel: 1,
    rankEnergy: 0,
    tableBondStacks: 0,
    relicRerollsLeft,
    waxMultiplier: getCampWaxMultiplier(save.meta.campLevels),
    campCaptureBonus: getCampCaptureBonus(save.meta.campLevels),
    creatureStars: { ...save.meta.creatureStars },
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

export function toggleSquadMember(squad: readonly string[], creatureId: string): string[] {
  if (squad.includes(creatureId)) {
    if (squad.length <= 1) return [...squad];
    return squad.filter((id) => id !== creatureId);
  }
  if (squad.length < 3) {
    return [...squad, creatureId];
  }
  return [squad[0]!, squad[1]!, creatureId];
}

export function promoteSquadLeader(squad: readonly string[], creatureId: string): string[] {
  return [creatureId, ...squad.filter((id) => id !== creatureId)].slice(0, 3);
}

/**
 * Swaps a slotted support creature directly with the current Leader (slot 0),
 * preserving the other support slot in place.
 */
export function swapSquadLeader(squad: readonly string[], creatureId: string): string[] {
  const idx = squad.indexOf(creatureId);
  if (idx <= 0) return [...squad];
  const next = [...squad];
  const prevLeader = next[0]!;
  next[0] = creatureId;
  next[idx] = prevLeader;
  return next.slice(0, 3);
}

/**
 * Swaps an active run's support slot (`slotIndex` >= 1) with the Leader slot (0).
 * Because `run.skillLevels` is keyed by creatureId, every creature's skill level follows it automatically.
 */
export function swapRunSquadLeader(run: ActiveRunState, slotIndex: number): ActiveRunState {
  if (!Number.isInteger(slotIndex) || slotIndex <= 0 || slotIndex >= run.squad.length) {
    return run;
  }
  const nextSquad = [...run.squad];
  const prevLeader = nextSquad[0]!;
  nextSquad[0] = nextSquad[slotIndex]!;
  nextSquad[slotIndex] = prevLeader;
  return {
    ...run,
    squad: nextSquad,
  };
}

/**
 * Persists a cross-table rest leader swap onto `save.activeRun`.
 */
export function swapActiveRunLeader(save: SaveData, slotIndex: number): SaveData {
  const run = save.activeRun;
  if (!run) return save;
  const nextRun = swapRunSquadLeader(run, slotIndex);
  if (nextRun === run) return save;
  return {
    ...save,
    updatedAt: Date.now(),
    activeRun: nextRun,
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

function consumeLineCandies(
  candies: Readonly<Record<string, number>>,
  creatureId: string,
  cost: number,
): Record<string, number> | null {
  if (getLineCandyCount(candies, creatureId) < cost) return null;
  const next: Record<string, number> = { ...candies };
  const c = getCreature(creatureId);
  let remaining = cost;

  const own = next[creatureId] ?? 0;
  const takeOwn = Math.min(own, remaining);
  if (takeOwn > 0) {
    next[creatureId] = own - takeOwn;
    remaining -= takeOwn;
  }

  if (remaining > 0 && c.evolvedFrom) {
    const pre = next[c.evolvedFrom] ?? 0;
    const takePre = Math.min(pre, remaining);
    next[c.evolvedFrom] = pre - takePre;
    remaining -= takePre;
  }

  return remaining === 0 ? next : null;
}

/**
 * Evolves a base-stage creature (costs 5 candies, +25% baseAtk in evolved config).
 * Unlocks the evolved form in Pokedex and auto-upgrades its slot in meta.squad if present.
 */
export function evolveCreature(save: SaveData, creatureId: string): SaveData {
  const creature = getCreature(creatureId);
  const targetId = creature.evolvesTo;
  if (!targetId || !save.meta.unlockedCreatures.includes(creatureId)) return save;
  if (save.meta.unlockedCreatures.includes(targetId)) return save;

  const nextCandies = consumeLineCandies(save.meta.candies, creatureId, EVOLVE_CANDY_COST);
  if (!nextCandies) return save;

  const nextUnlocked = [...save.meta.unlockedCreatures, targetId];
  const nextSquad = save.meta.squad.map((id) => (id === creatureId ? targetId : id));
  const nextStars = {
    ...save.meta.creatureStars,
    [targetId]: save.meta.creatureStars[targetId] ?? 1,
  };

  return {
    ...save,
    updatedAt: Date.now(),
    meta: {
      ...save.meta,
      unlockedCreatures: nextUnlocked,
      candies: nextCandies,
      squad: nextSquad,
      creatureStars: nextStars,
    },
  };
}

/**
 * Upgrades a final-stage creature from 1★ → 5★ (costs 5 / 8 / 12 / 16 candies; +8% atk & +6% skill per star).
 */
export function starUpCreature(save: SaveData, creatureId: string): SaveData {
  if (!save.meta.unlockedCreatures.includes(creatureId)) return save;
  if (!isFinalFormCreature(creatureId)) return save;

  const currentStars = getCreatureStarLevel(save.meta.creatureStars, creatureId);
  const cost = getStarUpCandyCost(currentStars);
  if (cost === null) return save;

  const nextCandies = consumeLineCandies(save.meta.candies, creatureId, cost);
  if (!nextCandies) return save;

  return {
    ...save,
    updatedAt: Date.now(),
    meta: {
      ...save.meta,
      candies: nextCandies,
      creatureStars: {
        ...save.meta.creatureStars,
        [creatureId]: currentStars + 1,
      },
    },
  };
}

/**
 * Purchases the next level (Lv.1→5) of one of the 5 permanent camp facilities using Star Coins.
 */
export function upgradeCampFacility(save: SaveData, facilityId: CampUpgradeId): SaveData {
  const currentLevel = save.meta.campLevels[facilityId];
  const cost = getCampUpgradeCost(facilityId, currentLevel);
  if (cost === null || save.meta.starCoins < cost) return save;

  return {
    ...save,
    updatedAt: Date.now(),
    meta: {
      ...save.meta,
      starCoins: save.meta.starCoins - cost,
      campLevels: {
        ...save.meta.campLevels,
        [facilityId]: currentLevel + 1,
      },
    },
  };
}

function rollStageRelicChoices(
  runSeed: number,
  tableNumber: TableNumber,
  stage: TableStageNumber,
  ownedRelics: readonly string[],
  campLevels: CampLevels,
  rerollAttempt = 0,
  excludeIds: readonly string[] = [],
): string[] {
  const owned = new Set(ownedRelics);
  const excluded = new Set(excludeIds);
  let candidates: RelicConfig[] = ALL_RELICS.filter((r) => !owned.has(r.id) && !excluded.has(r.id));
  if (candidates.length < 3) {
    candidates = ALL_RELICS.filter((r) => !owned.has(r.id));
  }

  const baseSeed = deriveStageSeed(runSeed, tableNumber, stage, 'loot');
  const rng = createSeededRng((baseSeed ^ Math.imul(rerollAttempt + 1, 0x9e3779b1)) >>> 0);
  const rareWeight = 1 + getCampRelicRareWeightBonus(campLevels);

  const remaining = [...candidates];
  const picked: string[] = [];

  while (picked.length < 3 && remaining.length > 0) {
    let totalWeight = 0;
    for (const r of remaining) {
      totalWeight += r.rarity === 'rare' ? rareWeight : 1;
    }
    let roll = rng.next() * totalWeight;
    let chosenIdx = remaining.length - 1;
    for (let i = 0; i < remaining.length; i += 1) {
      const w = remaining[i]!.rarity === 'rare' ? rareWeight : 1;
      roll -= w;
      if (roll <= 0) {
        chosenIdx = i;
        break;
      }
    }
    picked.push(remaining[chosenIdx]!.id);
    remaining.splice(chosenIdx, 1);
  }

  return picked;
}

export function rerollStageRelics(save: SaveData): SaveData {
  const run = save.activeRun;
  const pending = run?.pendingStageRest;
  if (!run || !pending || pending.relicChoices.length === 0) return save;
  const rerollsLeft = run.relicRerollsLeft ?? 0;
  if (rerollsLeft <= 0) return save;

  const nextRerollCount = (pending.relicRerollCount ?? 0) + 1;
  const nextChoices = rollStageRelicChoices(
    run.runSeed,
    run.tableNumber,
    pending.clearedStage,
    run.relicIds,
    save.meta.campLevels,
    nextRerollCount,
    pending.relicChoices,
  );

  return {
    ...save,
    updatedAt: Date.now(),
    activeRun: {
      ...run,
      relicRerollsLeft: rerollsLeft - 1,
      pendingStageRest: {
        ...pending,
        relicChoices: nextChoices,
        relicRerollCount: nextRerollCount,
      },
    },
  };
}

export interface StageClearInput {
  readonly endingHp: number;
  readonly capturedIds: readonly string[];
  readonly chestBonusCoins?: number;
  readonly waveCoinsEarned?: number;
  readonly sustainOverflowCoins?: number;
  readonly clearedStage?: TableStageNumber;
  readonly wavesCleared?: number;
  readonly rankLevel?: number;
  readonly rankEnergy?: number;
  readonly activeBallCount?: number;
}

export interface WaveCheckpointInput {
  readonly nextStage: TableStageNumber;
  readonly hp: number;
  readonly rankLevel: number;
  readonly rankEnergy: number;
  readonly tableBondStacks: number;
  readonly waveCoinsEarned: number;
  readonly chestBonusCoins: number;
  readonly wavesCleared: number;
  readonly activeBallCount?: number;
}

/**
 * Immediately commits a mid-battle creature capture to meta Pokedex/candies and activeRun squad/bond
 * so defeat, abandon, or iOS background termination never loses a caught creature.
 */
export function recordMidBattleCapture(save: SaveData, creatureId: string): SaveData {
  const run = save.activeRun;
  if (!run || run.pendingStageRest || !creatureId) return save;

  const unlocked = new Set(save.meta.unlockedCreatures);
  const candies: Record<string, number> = { ...save.meta.candies };
  const tableNewUnlocks = [...(run.tableNewUnlocks ?? [])];
  const tableCandiesEarned: Record<string, number> = { ...(run.tableCandiesEarned ?? {}) };
  const squad = [...run.squad];
  const skillLevels: Record<string, number> = { ...run.skillLevels };
  let tableBondStacks = Math.max(0, Math.min(MAX_TABLE_BOND_STACKS, run.tableBondStacks));
  let tableBondStacksGained = run.tableBondStacksGained ?? 0;
  let tableChestCoins = run.tableChestCoins ?? 0;

  if (!unlocked.has(creatureId)) {
    unlocked.add(creatureId);
    if (!tableNewUnlocks.includes(creatureId)) {
      tableNewUnlocks.push(creatureId);
    }
  } else {
    candies[creatureId] = (candies[creatureId] ?? 0) + DUPLICATE_CAPTURE_CANDIES;
    tableCandiesEarned[creatureId] =
      (tableCandiesEarned[creatureId] ?? 0) + DUPLICATE_CAPTURE_CANDIES;
  }

  if (squad.length < 3 && !squad.includes(creatureId)) {
    squad.push(creatureId);
    skillLevels[creatureId] = 1;
  } else {
    if (tableBondStacks < MAX_TABLE_BOND_STACKS) {
      tableBondStacks += 1;
      tableBondStacksGained = Math.min(MAX_TABLE_BOND_STACKS, tableBondStacksGained + 1);
    }
    if (squad.length >= 3) {
      const upgradeTargetId = pickFullSquadCaptureUpgradeTarget(squad, skillLevels);
      if (upgradeTargetId) {
        skillLevels[upgradeTargetId] = Math.min(
          MAX_SKILL_LEVEL,
          (skillLevels[upgradeTargetId] ?? 1) + 1,
        );
      } else {
        tableChestCoins += FULL_SQUAD_CAPTURE_FALLBACK_COINS;
      }
    }
  }

  const metaSquad = [...save.meta.squad];
  for (const id of squad) {
    if (metaSquad.length < 3 && !metaSquad.includes(id)) {
      metaSquad.push(id);
    }
  }

  return {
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
      squad,
      skillLevels,
      tableBondStacks,
      tableChestCoins,
      capturedInRun: [...run.capturedInRun, creatureId],
      tableCapturedIds: [...(run.tableCapturedIds ?? []), creatureId],
      tableNewUnlocks,
      tableCandiesEarned,
      tableBondStacksGained,
    },
  };
}

/**
 * Persists a wave-clear checkpoint (next wave stage, healed HP, Rank, Bond, and banked wave/chest coins)
 * so reloading/restarting resumes at the next wave and neither loses coins nor allows free full-table resets.
 */
export function recordWaveCheckpoint(save: SaveData, input: WaveCheckpointInput): SaveData {
  const run = save.activeRun;
  if (!run || run.pendingStageRest) return save;

  const safeHp = Math.min(
    run.maxHp,
    roundToHalfHeart(Math.max(HP_PER_HALF_HEART, input.hp), HP_PER_HALF_HEART),
  );
  const nextStage = Math.max(run.stage, Math.min(3, input.nextStage)) as TableStageNumber;
  const nextRankEnergy = Math.max(run.rankEnergy, Math.floor(input.rankEnergy));
  const nextRankLevel = Math.max(
    run.rankLevel,
    Math.min(
      MAX_RANK_LEVEL,
      Math.floor(input.rankLevel || computeRankLevelFromEnergy(nextRankEnergy)),
    ),
  );
  const nextBondStacks = Math.max(
    run.tableBondStacks,
    Math.min(MAX_TABLE_BOND_STACKS, Math.floor(input.tableBondStacks)),
  );
  const nextWaveCoins = Math.max(run.tableWaveCoins ?? 0, Math.floor(input.waveCoinsEarned));
  const nextChestCoins = Math.max(run.tableChestCoins ?? 0, Math.floor(input.chestBonusCoins));
  const targetRawBanked = nextWaveCoins + nextChestCoins;
  const prevBanked = run.tableBankedCoins ?? 0;
  const coinDelta = Math.max(0, targetRawBanked - prevBanked);

  const prevWavesCounted = run.tableWavesClearedCount ?? 0;
  const nextWavesCounted = Math.min(2, Math.max(prevWavesCounted, Math.floor(input.wavesCleared)));
  const waveDelta = Math.max(0, nextWavesCounted - prevWavesCounted);

  return {
    ...save,
    updatedAt: Date.now(),
    meta: {
      ...save.meta,
      starCoins: save.meta.starCoins + coinDelta,
    },
    activeRun: {
      ...run,
      stage: nextStage,
      hp: safeHp,
      rankLevel: nextRankLevel,
      rankEnergy: nextRankEnergy,
      tableBondStacks: nextBondStacks,
      carryMultiball: (input.activeBallCount ?? 1) >= 2,
      coinsEarned: run.coinsEarned + coinDelta,
      stagesCleared: run.stagesCleared + waveDelta,
      tableBankedCoins: prevBanked + coinDelta,
      tableWaveCoins: nextWaveCoins,
      tableChestCoins: nextChestCoins,
      tableWavesClearedCount: nextWavesCounted,
    },
  };
}

/**
 * Persists mid-wave HP reductions (and any unbanked chest coins) so force-quitting after taking damage
 * cannot restore pre-damage HP on reload.
 */
export function recordMidBattleHpSync(
  save: SaveData,
  hp: number,
  chestBonusCoins?: number,
): SaveData {
  const run = save.activeRun;
  if (!run || run.pendingStageRest || hp <= 0) return save;

  const safeHp = Math.min(
    run.maxHp,
    roundToHalfHeart(Math.max(HP_PER_HALF_HEART, hp), HP_PER_HALF_HEART),
  );
  const nextChestCoins = Math.max(
    run.tableChestCoins ?? 0,
    Math.floor(chestBonusCoins ?? run.tableChestCoins ?? 0),
  );
  const targetRawBanked = (run.tableWaveCoins ?? 0) + nextChestCoins;
  const prevBanked = run.tableBankedCoins ?? 0;
  const coinDelta = Math.max(0, targetRawBanked - prevBanked);

  if (safeHp >= run.hp && coinDelta === 0) return save;

  return {
    ...save,
    updatedAt: Date.now(),
    meta: {
      ...save.meta,
      starCoins: save.meta.starCoins + coinDelta,
    },
    activeRun: {
      ...run,
      hp: Math.min(run.hp, safeHp),
      coinsEarned: run.coinsEarned + coinDelta,
      tableBankedCoins: prevBanked + coinDelta,
      tableChestCoins: nextChestCoins,
    },
  };
}

/**
 * Banks any unbanked raw wave/chest coins earned during the current wave before defeat or abandon,
 * ensuring coins collected from chests or waves are never lost when a run ends early.
 */
export function flushUnbankedTableCoins(
  save: SaveData,
  waveCoinsEarned = 0,
  chestBonusCoins = 0,
): SaveData {
  const run = save.activeRun;
  if (!run) return save;

  const nextWaveCoins = Math.max(run.tableWaveCoins ?? 0, Math.floor(waveCoinsEarned));
  const nextChestCoins = Math.max(run.tableChestCoins ?? 0, Math.floor(chestBonusCoins));
  const targetRawBanked = nextWaveCoins + nextChestCoins;
  const prevBanked = run.tableBankedCoins ?? 0;
  const coinDelta = Math.max(0, targetRawBanked - prevBanked);
  if (coinDelta === 0) return save;

  return {
    ...save,
    updatedAt: Date.now(),
    meta: {
      ...save.meta,
      starCoins: save.meta.starCoins + coinDelta,
    },
    activeRun: {
      ...run,
      coinsEarned: run.coinsEarned + coinDelta,
      tableBankedCoins: prevBanked + coinDelta,
      tableWaveCoins: nextWaveCoins,
      tableChestCoins: nextChestCoins,
    },
  };
}

/**
 * Resolves clearing a table (all 3 continuous waves ending in Boss) or a legacy single-stage checkpoint:
 * - Orthogonal meta Pokedex unlock / duplicate candies (+3), deduplicating captures already committed mid-battle
 * - Orthogonal in-run squad auto-join (< 3, no duplicate ID) OR in-table +8% bond stack (max 3)
 * - Accumulated wave coins + Boss/stage coins + chest bonus × Rank/Relic/Support coin multipliers (net of wave-checkpoint deposits)
 * - Base post-battle heal (+10 HP + relic extraPostBattleHeal, quantized to 5 HP)
 * - Rolls 3 Relic choices for cross-table rest whenever another table follows
 */
export function resolveStageCleared(save: SaveData, input: StageClearInput): SaveData {
  const run = save.activeRun;
  if (!run || run.pendingStageRest) return save;

  const tableCfg = getExpeditionTable(run.tableNumber);
  const isSecretTable = Boolean(tableCfg.isSecretFinal);
  const clearedStage = input.clearedStage ?? run.stage;
  const isTableBoss = clearedStage === 3 || isSecretTable;
  const hasNextTable = getNextPlayableTable(run.tableNumber) !== null;

  const unlocked = new Set(save.meta.unlockedCreatures);
  const candies: Record<string, number> = { ...save.meta.candies };
  const squad = [...run.squad];
  const skillLevels: Record<string, number> = { ...run.skillLevels };
  let tableBondStacks = Math.max(0, Math.min(MAX_TABLE_BOND_STACKS, run.tableBondStacks));

  // Preserve summary items already committed mid-battle on this table, and subtract them by multiset
  // from input.capturedIds so live captures are never double-processed while direct calls still work.
  const alreadyProcessedCaptures = [...(run.tableCapturedIds ?? [])];
  const skipCounts = new Map<string, number>();
  for (const id of alreadyProcessedCaptures) {
    skipCounts.set(id, (skipCounts.get(id) ?? 0) + 1);
  }

  let bondStacksGained = run.tableBondStacksGained ?? 0;
  let extraFullSquadCoins = 0;
  const newUnlocks: string[] = [...(run.tableNewUnlocks ?? [])];
  const candiesEarned: Record<string, number> = { ...(run.tableCandiesEarned ?? {}) };
  const newlyProcessedCaptures: string[] = [];

  for (const creatureId of input.capturedIds) {
    const remainingSkips = skipCounts.get(creatureId) ?? 0;
    if (remainingSkips > 0) {
      skipCounts.set(creatureId, remainingSkips - 1);
      continue;
    }

    newlyProcessedCaptures.push(creatureId);

    // 1. Out-of-run Pokedex & candies (always unlocks new Pokedex entry even if squad is full)
    if (!unlocked.has(creatureId)) {
      unlocked.add(creatureId);
      if (!newUnlocks.includes(creatureId)) {
        newUnlocks.push(creatureId);
      }
    } else {
      candies[creatureId] = (candies[creatureId] ?? 0) + DUPLICATE_CAPTURE_CANDIES;
      candiesEarned[creatureId] = (candiesEarned[creatureId] ?? 0) + DUPLICATE_CAPTURE_CANDIES;
    }

    // 2. In-run squad auto-join (< 3 & unique ID) OR in-table +8% bond stack + full-squad growth
    if (squad.length < 3 && !squad.includes(creatureId)) {
      squad.push(creatureId);
      skillLevels[creatureId] = 1;
    } else {
      if (tableBondStacks < MAX_TABLE_BOND_STACKS) {
        tableBondStacks += 1;
        bondStacksGained = Math.min(MAX_TABLE_BOND_STACKS, bondStacksGained + 1);
      }
      if (squad.length >= 3) {
        const upgradeTargetId = pickFullSquadCaptureUpgradeTarget(squad, skillLevels);
        if (upgradeTargetId) {
          skillLevels[upgradeTargetId] = Math.min(
            MAX_SKILL_LEVEL,
            (skillLevels[upgradeTargetId] ?? 1) + 1,
          );
        } else {
          extraFullSquadCoins += FULL_SQUAD_CAPTURE_FALLBACK_COINS;
        }
      }
    }
  }

  const allTableCapturedIds = [...alreadyProcessedCaptures, ...newlyProcessedCaptures];

  let bossFirstClearBabyId: string | null = null;
  let bossRepeatCandyId: string | null = null;
  const firstClearFloors = new Set(save.meta.firstClearFloors);

  if (isTableBoss && !isSecretTable) {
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

  const relicBonuses = summarizeRelicPostBattleBonuses(run.relicIds);
  const skipPostBossHeal =
    isTableBoss && (run.tableNumber === STANDARD_TABLE_COUNT || isSecretTable);
  const baseHeal = skipPostBossHeal
    ? 0
    : roundToHalfHeart(STAGE_BASE_HEAL + relicBonuses.extraPostBattleHeal, 0);
  const safeEndingHp = Math.min(
    run.maxHp,
    roundToHalfHeart(Math.max(HP_PER_HALF_HEART, input.endingHp), HP_PER_HALF_HEART),
  );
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

  const chestBonusCoins = Math.max(
    (run.tableChestCoins ?? 0) + extraFullSquadCoins,
    Math.floor(input.chestBonusCoins ?? 0),
  );
  const waveBonusCoins = Math.max(run.tableWaveCoins ?? 0, Math.floor(input.waveCoinsEarned ?? 0));
  const sustainOverflowCoins = Math.max(0, Math.floor(input.sustainOverflowCoins ?? 0));
  const stageBaseCoins = (tableCfg.stageCoins[clearedStage] ?? 20) + waveBonusCoins;
  const rawCoins = stageBaseCoins + chestBonusCoins;
  const rankCoinMult = getRankCoinMultiplier(nextRankLevel);
  const synergy = evaluateSquadSynergy(squad);
  const synergyCoinMult = 1 + (synergy?.coinBonusMult ?? 0);
  const coinsAfterRank = Math.round(rawCoins * rankCoinMult);
  const rankBonusCoins = Math.max(0, coinsAfterRank - rawCoins);
  const coinsAfterRelic = Math.round(rawCoins * rankCoinMult * relicBonuses.coinRewardMult);
  const relicBonusCoins = Math.max(0, coinsAfterRelic - coinsAfterRank);
  const coinsAfterSynergy = Math.round(coinsAfterRelic * synergyCoinMult);
  const synergyBonusCoins = Math.max(0, coinsAfterSynergy - coinsAfterRelic);
  const baseCoinsEarned = coinsAfterSynergy + sustainOverflowCoins;
  const alreadyBankedCoins = run.tableBankedCoins ?? 0;
  const baseRemainingCoinsDelta = Math.max(0, baseCoinsEarned - alreadyBankedCoins);

  // Table 5 True Clear awards +50% endgame bounty (star coins + candies) on top of regular settlement
  let trueClearBonusCoins = 0;
  if (isTableBoss && isSecretTable) {
    trueClearBonusCoins = Math.round((run.coinsEarned + baseRemainingCoinsDelta) * 0.5);
    const candyKeys = Object.keys(candiesEarned);
    for (const cid of candyKeys) {
      const extra = Math.max(1, Math.ceil((candiesEarned[cid] ?? 0) * 0.5));
      candies[cid] = (candies[cid] ?? 0) + extra;
      candiesEarned[cid] = (candiesEarned[cid] ?? 0) + extra;
    }
    for (const sid of squad) {
      const squadBonus = 2;
      candies[sid] = (candies[sid] ?? 0) + squadBonus;
      candiesEarned[sid] = (candiesEarned[sid] ?? 0) + squadBonus;
    }
  }

  const coinsEarned = baseCoinsEarned + trueClearBonusCoins;
  const supportBonusCoins = 0;
  const remainingCoinsDelta = baseRemainingCoinsDelta + trueClearBonusCoins;

  // Offer Relic 3-choice on cross-table rest (Table 1/2/3 clear) or legacy stage 1/2 rest; none on Table 4/5 clear
  const offersRestChoices = !isTableBoss || hasNextTable;
  const relicChoices = offersRestChoices
    ? rollStageRelicChoices(
        run.runSeed,
        run.tableNumber,
        clearedStage,
        run.relicIds,
        save.meta.campLevels,
      )
    : [];

  const pendingStageRest: PendingStageRestState = {
    tableNumber: run.tableNumber,
    clearedStage,
    coinsEarned,
    chestBonusCoins,
    rankLevel: nextRankLevel,
    rankBonusCoins,
    relicBonusCoins,
    supportBonusCoins,
    synergyBonusCoins,
    sustainOverflowCoins,
    bondStacksGained,
    hpHealed: actualHealed,
    capturedIds: allTableCapturedIds,
    newUnlocks,
    candiesEarned,
    relicChoices,
    bossFirstClearBabyId,
    bossRepeatCandyId,
    isTableBoss,
    relicRerollCount: 0,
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
  const bossBabiesUnlockedInRun =
    bossFirstClearBabyId && !(run.bossBabiesUnlockedInRun ?? []).includes(bossFirstClearBabyId)
      ? [...(run.bossBabiesUnlockedInRun ?? []), bossFirstClearBabyId]
      : (run.bossBabiesUnlockedInRun ?? []);
  const alreadyCountedWaves = run.tableWavesClearedCount ?? 0;
  const totalWavesForTable = Math.max(alreadyCountedWaves + 1, Math.floor(input.wavesCleared ?? 1));
  const wavesClearedDelta = Math.max(1, totalWavesForTable - alreadyCountedWaves);
  const nextSecretBossCleared =
    Boolean(save.meta.secretBossCleared) || (isTableBoss && isSecretTable);
  const nextTrueClearCount =
    (save.meta.trueClearCount ?? 0) + (isTableBoss && isSecretTable ? 1 : 0);
  const awaitingSecretBossChoice = isTableBoss && run.tableNumber === STANDARD_TABLE_COUNT;

  return {
    ...save,
    updatedAt: Date.now(),
    meta: {
      ...save.meta,
      starCoins: save.meta.starCoins + remainingCoinsDelta,
      unlockedCreatures: Array.from(unlocked),
      candies,
      squad: metaSquad,
      firstClearFloors: Array.from(firstClearFloors).sort((a, b) => a - b),
      bestFloor:
        isTableBoss && !isSecretTable
          ? Math.max(save.meta.bestFloor, run.tableNumber)
          : save.meta.bestFloor,
      ...(nextSecretBossCleared ? { secretBossCleared: true } : {}),
      ...(nextTrueClearCount > 0 ? { trueClearCount: nextTrueClearCount } : {}),
    },
    activeRun: {
      ...run,
      stage: clearedStage,
      clearedTables,
      hp: healedHp,
      squad,
      skillLevels,
      coinsEarned: run.coinsEarned + remainingCoinsDelta,
      capturedInRun: [...run.capturedInRun, ...newlyProcessedCaptures],
      bossBabiesUnlockedInRun,
      stagesCleared: run.stagesCleared + wavesClearedDelta,
      rankLevel: nextRankLevel,
      rankEnergy: nextRankEnergy,
      tableBondStacks,
      carryMultiball: !isTableBoss && (input.activeBallCount ?? 1) >= 2,
      tableBankedCoins: Math.max(alreadyBankedCoins, coinsEarned),
      tableWaveCoins: waveBonusCoins,
      tableChestCoins: chestBonusCoins,
      tableCapturedIds: allTableCapturedIds,
      tableNewUnlocks: newUnlocks,
      tableCandiesEarned: candiesEarned,
      tableBondStacksGained: bondStacksGained,
      tableWavesClearedCount: totalWavesForTable,
      ...(awaitingSecretBossChoice ? { awaitingSecretBossChoice: true } : {}),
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
 * Completes the unified cross-table rest modal (Relic 3-choice + Camp Supply 3-choice)
 * or legacy inter-stage rest checkpoint, then advances cleanly to the next table (or victory).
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

  const nextTable = pending.isTableBoss ? getNextPlayableTable(run.tableNumber) : null;

  // Final table clear completes the expedition immediately
  if (pending.isTableBoss && !nextTable) {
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

  // 1. Apply chosen relic (or skip)
  const nextRelics =
    input.chosenRelicId &&
    pending.relicChoices.includes(input.chosenRelicId) &&
    !run.relicIds.includes(input.chosenRelicId)
      ? [...run.relicIds, input.chosenRelicId]
      : run.relicIds;

  // 2. Apply chosen Camp Supply action (heal / egg / skill +1 Lv)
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
    const healPct = pending.isTableBoss ? CROSS_TABLE_HEAL_PERCENT : STAGE_REST_HEAL_PERCENT;
    const healAmt = roundToHalfHeart(run.maxHp * healPct);
    const before = hp;
    hp = Math.min(run.maxHp, hp + healAmt);
    campSummary = `烤棉花糖恢复 +${formatHeartsText(hp - before)}`;
  } else if (action?.kind === 'egg') {
    const rng = createSeededRng(
      deriveStageSeed(run.runSeed, run.tableNumber, pending.clearedStage, 'rest-egg'),
    );
    const rareChance = Math.min(0.75, 0.25 + getCampEggRareBonus(save.meta.campLevels));
    const isRare = rng.next() < rareChance;
    const pool = isRare ? EGG_RARE_POOL : EGG_COMMON_POOL;
    const hatchedId = pool[rng.int(0, pool.length - 1)]!;
    hatchedCreatureId = hatchedId;
    const hatchedName = getCreature(hatchedId).name;
    if (!unlocked.has(hatchedId)) {
      unlocked.add(hatchedId);
      campSummary = `孵化新萌宠 ${hatchedName}`;
    } else {
      candies[hatchedId] = (candies[hatchedId] ?? 0) + BONFIRE_DUPLICATE_EGG_CANDIES;
      campSummary = `孵化重复 ${hatchedName}，转化为 +${BONFIRE_DUPLICATE_EGG_CANDIES} 糖果`;
    }
    if (squad.length < 3 && !squad.includes(hatchedId)) {
      squad.push(hatchedId);
      skillLevels[hatchedId] = 1;
    } else if (!pending.isTableBoss && tableBondStacks < MAX_TABLE_BOND_STACKS) {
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
    campSummary = `${getCreature(targetId).name}技能提升至 Lv.${nextLv}`;
  } else if (pending.isTableBoss) {
    // Fallback cross-table rest heal when campAction is omitted
    const crossTableHeal = roundToHalfHeart(run.maxHp * CROSS_TABLE_HEAL_PERCENT);
    const before = hp;
    hp = Math.min(run.maxHp, hp + crossTableHeal);
    campSummary = `跨台休整 +${formatHeartsText(hp - before)}`;
  }

  if (pending.isTableBoss && nextTable) {
    return {
      save: {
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
          tableNumber: nextTable,
          stage: 1,
          hp,
          squad,
          skillLevels,
          relicIds: nextRelics,
          rankLevel: 1,
          rankEnergy: 0,
          tableBondStacks: 0,
          carryMultiball: false,
          tableCapturedIds: undefined,
          tableNewUnlocks: undefined,
          tableCandiesEarned: undefined,
          tableBondStacksGained: undefined,
          tableBankedCoins: undefined,
          tableWaveCoins: undefined,
          tableChestCoins: undefined,
          tableWavesClearedCount: undefined,
          pendingStageRest: null,
        },
      },
      runCompleted: false,
      campSummary,
      hatchedCreatureId,
    };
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
      tableCapturedIds: undefined,
      tableNewUnlocks: undefined,
      tableCandiesEarned: undefined,
      tableBondStacksGained: undefined,
      tableBankedCoins: undefined,
      tableWaveCoins: undefined,
      tableChestCoins: undefined,
      tableWavesClearedCount: undefined,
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

/**
 * Transitions a post-Table-4 active run directly into hidden Table 5 (Shadow Belfry).
 * Strictly grants NO extra relic, NO skill upgrade, and NO full heal:
 * - Preserves current squad (including any free leader swap), relics, and skillLevels
 * - Raises HP to `roundToHalfHeart(maxHp / 2)` ONLY if current HP is strictly below that floor
 * - Keeps original HP unchanged when `run.hp >= halfFloor`
 */
export function enterSecretFinalTable(save: SaveData): SaveData {
  const run = save.activeRun;
  if (!run) return save;
  if (run.tableNumber !== STANDARD_TABLE_COUNT && !run.awaitingSecretBossChoice) {
    return save;
  }

  const halfFloor = getSecretBossHalfHpFloor(run.maxHp);
  const entryHp = Math.max(run.hp, halfFloor);

  return {
    ...save,
    updatedAt: Date.now(),
    activeRun: {
      ...run,
      tableNumber: 5,
      stage: 3,
      hp: Math.min(run.maxHp, entryHp),
      rankLevel: 1,
      rankEnergy: 0,
      tableBondStacks: 0,
      carryMultiball: false,
      tableCapturedIds: undefined,
      tableNewUnlocks: undefined,
      tableCandiesEarned: undefined,
      tableBondStacksGained: undefined,
      tableBankedCoins: undefined,
      tableWaveCoins: undefined,
      tableChestCoins: undefined,
      tableWavesClearedCount: undefined,
      awaitingSecretBossChoice: false,
      pendingStageRest: null,
    },
  };
}

export function finishRunAsDefeatOrAbandon(save: SaveData): SaveData {
  return {
    ...save,
    updatedAt: Date.now(),
    activeRun: null,
  };
}
