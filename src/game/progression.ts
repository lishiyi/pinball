import {
  BASE_MAX_HP,
  BONFIRE_DUPLICATE_EGG_CANDIES,
  BONFIRE_HEAL_PERCENT,
  DUPLICATE_CAPTURE_CANDIES,
  FLOOR1_BIOME,
  STARTER_BONUS_COINS,
} from '../data/biomes';
import { FLOOR1_EGG_POOL, MAX_SKILL_LEVEL, type StarterId } from '../data/creatures';
import { M2_RELICS } from '../data/relics';
import { CombatPipeline } from '../engine/combatPipeline';
import { type FloorMapNode, generateFloorMap } from './mapGenerator';
import { createSeededRng, deriveSeed } from './prng';
import {
  type ActiveRunState,
  CURRENT_SAVE_VERSION,
  type PendingRewardState,
  type SaveData,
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
      settings: {
        controlMode: 'dual',
        autoSkill: false,
      },
    },
    activeRun: null,
  };
}

export function startNewRun(save: SaveData, runSeed: number): SaveData {
  const floor = 1;
  const map = generateFloorMap(runSeed, floor);
  const squad =
    save.meta.squad.length > 0
      ? [...save.meta.squad.slice(0, 3)]
      : save.meta.unlockedCreatures.slice(0, 1);
  const skillLevels: Record<string, number> = {};
  for (const id of squad) {
    skillLevels[id] = 1;
  }

  const activeRun: ActiveRunState = {
    runSeed: runSeed >>> 0,
    floor,
    map,
    lastClearedNodeId: null,
    activeNodeId: null,
    clearedNodeIds: [],
    hp: BASE_MAX_HP,
    maxHp: BASE_MAX_HP,
    squad,
    skillLevels,
    relicIds: [],
    coinsEarned: 0,
    capturedInRun: [],
    roomsCleared: 0,
    pendingReward: null,
    pendingBonfireNodeId: null,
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

export function selectMapNode(save: SaveData, nodeId: string): SaveData {
  const run = save.activeRun;
  if (!run) return save;
  const node = run.map.nodesById[nodeId];
  if (!node) return save;

  if (node.type === 'bonfire') {
    return {
      ...save,
      updatedAt: Date.now(),
      activeRun: {
        ...run,
        activeNodeId: nodeId,
        pendingBonfireNodeId: nodeId,
      },
    };
  }

  return {
    ...save,
    updatedAt: Date.now(),
    activeRun: {
      ...run,
      activeNodeId: nodeId,
      pendingBonfireNodeId: null,
    },
  };
}

function rollRelicChoices(
  runSeed: number,
  floor: number,
  nodeId: string,
  ownedRelics: readonly string[],
): string[] {
  const owned = new Set(ownedRelics);
  const pool = M2_RELICS.map((r) => r.id).filter((id) => !owned.has(id));
  const rng = createSeededRng(deriveSeed(runSeed, floor, nodeId, 'relic-loot'));
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = rng.int(0, i);
    const tmp = shuffled[i]!;
    shuffled[i] = shuffled[j]!;
    shuffled[j] = tmp;
  }
  return shuffled.slice(0, 3);
}

/**
 * Resolves a victorious battle room: applies captures (auto-joins squad if < 3, else candies),
 * post-battle healing, star coins, Boss first-clear baby creature, and 3-choice relic roll.
 */
export function resolveBattleVictory(
  save: SaveData,
  node: FloorMapNode,
  endingHp: number,
  capturedIds: readonly string[],
): SaveData {
  const run = save.activeRun;
  if (!run || node.type === 'bonfire') return save;

  const unlocked = new Set(save.meta.unlockedCreatures);
  const candies: Record<string, number> = { ...save.meta.candies };
  const squad = [...run.squad];
  const skillLevels: Record<string, number> = { ...run.skillLevels };
  const newUnlocks: string[] = [];
  const candiesEarned: Record<string, number> = {};

  for (const creatureId of capturedIds) {
    if (!unlocked.has(creatureId)) {
      unlocked.add(creatureId);
      newUnlocks.push(creatureId);
      if (squad.length < 3 && !squad.includes(creatureId)) {
        squad.push(creatureId);
        skillLevels[creatureId] = 1;
      }
    } else {
      candies[creatureId] = (candies[creatureId] ?? 0) + DUPLICATE_CAPTURE_CANDIES;
      candiesEarned[creatureId] = (candiesEarned[creatureId] ?? 0) + DUPLICATE_CAPTURE_CANDIES;
    }
  }

  const isFloorBoss = node.type === 'boss';
  let bossFirstClearBabyId: string | null = null;
  let bossRepeatCandyId: string | null = null;
  const firstClearFloors = new Set(save.meta.firstClearFloors);

  if (isFloorBoss) {
    const babyId = FLOOR1_BIOME.bossBabyId;
    if (!firstClearFloors.has(run.floor)) {
      firstClearFloors.add(run.floor);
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
  const baseHeal =
    node.type === 'boss'
      ? Math.round(run.maxHp * FLOOR1_BIOME.postBattleHeal.bossPercent)
      : node.type === 'elite'
        ? FLOOR1_BIOME.postBattleHeal.elite
        : node.type === 'treasure'
          ? FLOOR1_BIOME.postBattleHeal.treasure
          : FLOOR1_BIOME.postBattleHeal.normal;
  const totalHeal = baseHeal + pipeline.relicSummary.extraPostBattleHeal;
  const healedHp = Math.min(run.maxHp, Math.max(1, endingHp) + totalHeal);
  const actualHealed = Math.max(0, healedHp - Math.max(1, endingHp));

  const coinsEarned =
    node.type === 'boss'
      ? FLOOR1_BIOME.coinReward.boss
      : node.type === 'elite'
        ? FLOOR1_BIOME.coinReward.elite
        : node.type === 'treasure'
          ? FLOOR1_BIOME.coinReward.treasure
          : FLOOR1_BIOME.coinReward.normal;

  const relicChoices = isFloorBoss
    ? []
    : rollRelicChoices(run.runSeed, run.floor, node.id, run.relicIds);

  const pendingReward: PendingRewardState = {
    nodeId: node.id,
    nodeType: node.type,
    coinsEarned,
    hpHealed: actualHealed,
    capturedIds: [...capturedIds],
    newUnlocks,
    candiesEarned,
    relicChoices,
    bossFirstClearBabyId,
    bossRepeatCandyId,
    isFloorBoss,
  };

  // Sync newly auto-joined squad members to meta squad too if meta squad had < 3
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
      starCoins: save.meta.starCoins + coinsEarned,
      unlockedCreatures: Array.from(unlocked),
      candies,
      squad: metaSquad,
      firstClearFloors: Array.from(firstClearFloors).sort((a, b) => a - b),
      bestFloor: isFloorBoss ? Math.max(save.meta.bestFloor, run.floor) : save.meta.bestFloor,
    },
    activeRun: {
      ...run,
      hp: healedHp,
      squad,
      skillLevels,
      coinsEarned: run.coinsEarned + coinsEarned,
      capturedInRun: [...run.capturedInRun, ...capturedIds],
      roomsCleared: run.roomsCleared + 1,
      lastClearedNodeId: node.id,
      activeNodeId: null,
      clearedNodeIds: run.clearedNodeIds.includes(node.id)
        ? run.clearedNodeIds
        : [...run.clearedNodeIds, node.id],
      pendingReward,
    },
  };
}

/**
 * Completes the reward screen (choosing 1 relic or skipping).
 * If this was the Floor 1 Boss in M2, returns `runCompleted = true` so App transitions to RunResult.
 */
export function claimRewardAndAdvance(
  save: SaveData,
  chosenRelicId: string | null,
): { save: SaveData; runCompleted: boolean } {
  const run = save.activeRun;
  if (!run?.pendingReward) {
    return { save, runCompleted: false };
  }

  const nextRelics =
    chosenRelicId &&
    run.pendingReward.relicChoices.includes(chosenRelicId) &&
    !run.relicIds.includes(chosenRelicId)
      ? [...run.relicIds, chosenRelicId]
      : run.relicIds;

  const isRunComplete = run.pendingReward.isFloorBoss;

  return {
    save: {
      ...save,
      updatedAt: Date.now(),
      activeRun: isRunComplete
        ? null
        : {
            ...run,
            relicIds: nextRelics,
            pendingReward: null,
          },
    },
    runCompleted: isRunComplete,
  };
}

export type BonfireAction =
  | { readonly kind: 'heal' }
  | { readonly kind: 'egg' }
  | { readonly kind: 'upgrade_skill'; readonly creatureId: string };

export interface BonfireOutcome {
  readonly save: SaveData;
  readonly summary: string;
}

/**
 * Applies one of the 3 Bonfire Rest Room actions and checkpoints progress on the map.
 */
export function applyBonfireAction(save: SaveData, action: BonfireAction): BonfireOutcome {
  const run = save.activeRun;
  if (!run?.pendingBonfireNodeId) {
    return { save, summary: '' };
  }

  const nodeId = run.pendingBonfireNodeId;
  let hp = run.hp;
  const squad = [...run.squad];
  const skillLevels: Record<string, number> = { ...run.skillLevels };
  const unlocked = new Set(save.meta.unlockedCreatures);
  const candies: Record<string, number> = { ...save.meta.candies };
  const metaSquad = [...save.meta.squad];
  let summary = '';

  if (action.kind === 'heal') {
    const healAmt = Math.round(run.maxHp * BONFIRE_HEAL_PERCENT);
    const before = hp;
    hp = Math.min(run.maxHp, hp + healAmt);
    summary = `恢复了 +${hp - before} HP`;
  } else if (action.kind === 'egg') {
    const rng = createSeededRng(deriveSeed(run.runSeed, run.floor, nodeId, 'bonfire-egg'));
    const hatchedId = FLOOR1_EGG_POOL[rng.int(0, FLOOR1_EGG_POOL.length - 1)]!;
    if (!unlocked.has(hatchedId)) {
      unlocked.add(hatchedId);
      if (squad.length < 3 && !squad.includes(hatchedId)) {
        squad.push(hatchedId);
        skillLevels[hatchedId] = 1;
      }
      if (metaSquad.length < 3 && !metaSquad.includes(hatchedId)) {
        metaSquad.push(hatchedId);
      }
      summary = `孵化新萌宠 ${hatchedId}`;
    } else {
      candies[hatchedId] = (candies[hatchedId] ?? 0) + BONFIRE_DUPLICATE_EGG_CANDIES;
      summary = `孵化重复萌宠，转化为 +${BONFIRE_DUPLICATE_EGG_CANDIES} 糖果`;
    }
  } else {
    const targetId = squad.includes(action.creatureId) ? action.creatureId : squad[0]!;
    const currentLv = skillLevels[targetId] ?? 1;
    const nextLv = Math.min(MAX_SKILL_LEVEL, currentLv + 1);
    skillLevels[targetId] = nextLv;
    summary = `技能提升至 Lv.${nextLv}`;
  }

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
      hp,
      squad,
      skillLevels,
      lastClearedNodeId: nodeId,
      activeNodeId: null,
      pendingBonfireNodeId: null,
      clearedNodeIds: run.clearedNodeIds.includes(nodeId)
        ? run.clearedNodeIds
        : [...run.clearedNodeIds, nodeId],
    },
  };

  return { save: nextSave, summary };
}

export function finishRunAsDefeatOrAbandon(save: SaveData): SaveData {
  return {
    ...save,
    updatedAt: Date.now(),
    activeRun: null,
  };
}
