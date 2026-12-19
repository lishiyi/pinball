import {
  EXPEDITION_TABLES,
  getExpeditionTable,
  type TableExpeditionConfig,
  type TableNumber,
  type TableStageNumber,
} from '../data/biomes';
import { deriveSeed } from './prng';

export type StageStreamKey = 'combat' | 'loot' | 'capture' | 'rest-egg' | 'encounter';

export interface StageDescriptor {
  readonly stage: TableStageNumber;
  readonly stageId: 'stage1' | 'stage2' | 'boss';
  readonly title: string;
  readonly shortGoal: string;
  readonly targetCount: number;
  readonly icon: string;
}

export const TABLE1_STAGES: readonly StageDescriptor[] = [
  {
    stage: 1,
    stageId: 'stage1',
    title: '阶段 1 · 探索清怪',
    shortGoal: '清空上下层 4 怪',
    targetCount: 4,
    icon: '🎯',
  },
  {
    stage: 2,
    stageId: 'stage2',
    title: '阶段 2 · 精英与宝箱',
    shortGoal: '清空 4 目标',
    targetCount: 4,
    icon: '🎯',
  },
  {
    stage: 3,
    stageId: 'boss',
    title: '阶段 3 · 呆萌大菇王',
    shortGoal: '击败上层大菇王',
    targetCount: 1,
    icon: '👑',
  },
];

export function getTableStages(tableNumber: TableNumber): readonly StageDescriptor[] {
  const cfg = getExpeditionTable(tableNumber);
  return [
    TABLE1_STAGES[0]!,
    TABLE1_STAGES[1]!,
    {
      stage: 3,
      stageId: 'boss',
      title: `阶段 3 · ${cfg.bossName}`,
      shortGoal: `击败${cfg.bossName}`,
      targetCount: 1,
      icon: '👑',
    },
  ];
}

export function getStageDescriptor(
  stage: TableStageNumber,
  tableNumber: TableNumber = 1,
): StageDescriptor {
  const stages = getTableStages(tableNumber);
  return stages[stage - 1] ?? stages[0]!;
}

export function getStageId(stage: TableStageNumber): 'stage1' | 'stage2' | 'boss' {
  return stage === 1 ? 'stage1' : stage === 2 ? 'stage2' : 'boss';
}

/**
 * Derives an isolated deterministic 32-bit PRNG seed scoped to
 * (runSeed, tableNumber, stageId, streamKey) per PLAN.md §4.3.
 */
export function deriveStageSeed(
  runSeed: number,
  tableNumber: TableNumber,
  stage: TableStageNumber,
  streamKey: StageStreamKey,
): number {
  return deriveSeed(runSeed, tableNumber, getStageId(stage), streamKey);
}

export interface ExpeditionTableStatus {
  readonly config: TableExpeditionConfig;
  readonly state: 'cleared' | 'active' | 'locked';
  readonly currentStage: TableStageNumber | null;
}

/**
 * Computes display state for all 3 expedition tables.
 */
export function buildExpeditionItinerary(
  activeTable: TableNumber,
  activeStage: TableStageNumber,
  clearedTables: readonly number[],
): ExpeditionTableStatus[] {
  const clearedSet = new Set(clearedTables);
  return EXPEDITION_TABLES.map((config) => {
    if (!config.playableInM25) {
      return {
        config,
        state: 'locked',
        currentStage: null,
      };
    }
    if (clearedSet.has(config.tableNumber)) {
      return {
        config,
        state: 'cleared',
        currentStage: 3,
      };
    }
    if (config.tableNumber === activeTable) {
      return {
        config,
        state: 'active',
        currentStage: activeStage,
      };
    }
    return {
      config,
      state: 'locked',
      currentStage: null,
    };
  });
}

export function getNextPlayableTable(tableNumber: TableNumber): TableNumber | null {
  const nextNum = (tableNumber + 1) as TableNumber;
  if (nextNum > 3) return null;
  const cfg = getExpeditionTable(nextNum);
  return cfg.playableInM25 ? nextNum : null;
}
