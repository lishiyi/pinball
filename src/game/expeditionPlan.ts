import {
  EXPEDITION_TABLES,
  getExpeditionTable,
  STANDARD_EXPEDITION_TABLES,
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
    title: '第 1 波 · 探索清怪',
    shortGoal: '清空上下层 4 怪',
    targetCount: 4,
    icon: 'target',
  },
  {
    stage: 2,
    stageId: 'stage2',
    title: '第 2 波 · 精英与宝箱',
    shortGoal: '清空 4 目标',
    targetCount: 4,
    icon: 'target',
  },
  {
    stage: 3,
    stageId: 'boss',
    title: '第 3 波 · 呆萌大菇王',
    shortGoal: '击败上层大菇王',
    targetCount: 1,
    icon: 'crown',
  },
];

export function getTableStages(tableNumber: TableNumber): readonly StageDescriptor[] {
  const cfg = getExpeditionTable(tableNumber);
  if (cfg.isSecretFinal) {
    return [
      {
        stage: 1,
        stageId: 'stage1',
        title: '一阶段 · 铜钟封印',
        shortGoal: '击碎下层双锚破甲',
        targetCount: 1,
        icon: 'bell',
      },
      {
        stage: 2,
        stageId: 'stage2',
        title: '二阶段 · 齿轮接管',
        shortGoal: '反制诅咒压制领主',
        targetCount: 1,
        icon: 'settings',
      },
      {
        stage: 3,
        stageId: 'boss',
        title: `三阶段 · ${cfg.bossName}`,
        shortGoal: '破招贯穿午夜终结',
        targetCount: 1,
        icon: 'clocktower',
      },
    ];
  }
  return [
    TABLE1_STAGES[0]!,
    TABLE1_STAGES[1]!,
    {
      stage: 3,
      stageId: 'boss',
      title: `第 3 波 · ${cfg.bossName}`,
      shortGoal: `击败${cfg.bossName}`,
      targetCount: 1,
      icon: 'crown',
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
 * Computes display state for expedition tables.
 * Keeps the standard 4-table itinerary intact; appends Table 5 only when active or cleared.
 */
export function buildExpeditionItinerary(
  activeTable: TableNumber,
  activeStage: TableStageNumber,
  clearedTables: readonly number[],
): ExpeditionTableStatus[] {
  const clearedSet = new Set(clearedTables);
  const visibleTables = EXPEDITION_TABLES.filter(
    (config) =>
      !config.isSecretFinal ||
      config.tableNumber === activeTable ||
      clearedSet.has(config.tableNumber),
  );
  return visibleTables.map((config) => {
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

/**
 * Returns the next standard expedition table (1 -> 2 -> 3 -> 4 -> null).
 * Table 5 (Shadow Belfry) is entered strictly via the post-Table-4 optional secret choice.
 */
export function getNextPlayableTable(tableNumber: TableNumber): TableNumber | null {
  const idx = STANDARD_EXPEDITION_TABLES.findIndex((t) => t.tableNumber === tableNumber);
  if (idx < 0 || idx + 1 >= STANDARD_EXPEDITION_TABLES.length) return null;
  return STANDARD_EXPEDITION_TABLES[idx + 1]!.tableNumber;
}
