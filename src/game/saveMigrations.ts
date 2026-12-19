import type { MapNodeType } from '../data/biomes';
import type { ControlMode } from '../engine/roomSimulation';
import type { FloorMap } from './mapGenerator';

export const CURRENT_SAVE_VERSION = 1;

export interface PendingRewardState {
  readonly nodeId: string;
  readonly nodeType: Exclude<MapNodeType, 'bonfire'>;
  readonly coinsEarned: number;
  readonly hpHealed: number;
  readonly capturedIds: readonly string[];
  readonly newUnlocks: readonly string[];
  readonly candiesEarned: Readonly<Record<string, number>>;
  readonly relicChoices: readonly string[];
  readonly bossFirstClearBabyId: string | null;
  readonly bossRepeatCandyId: string | null;
  readonly isFloorBoss: boolean;
}

export interface ActiveRunState {
  readonly runSeed: number;
  readonly floor: number;
  readonly map: FloorMap;
  readonly lastClearedNodeId: string | null;
  readonly activeNodeId: string | null;
  readonly clearedNodeIds: readonly string[];
  readonly hp: number;
  readonly maxHp: number;
  readonly squad: readonly string[];
  readonly skillLevels: Readonly<Record<string, number>>;
  readonly relicIds: readonly string[];
  readonly coinsEarned: number;
  readonly capturedInRun: readonly string[];
  readonly roomsCleared: number;
  readonly pendingReward: PendingRewardState | null;
  readonly pendingBonfireNodeId: string | null;
}

export interface SaveMetaState {
  readonly starterPicked: boolean;
  readonly starCoins: number;
  readonly unlockedCreatures: readonly string[];
  readonly candies: Readonly<Record<string, number>>;
  readonly squad: readonly string[];
  readonly firstClearFloors: readonly number[];
  readonly bestFloor: number;
  readonly totalRuns: number;
  readonly settings: {
    readonly controlMode: ControlMode;
    readonly autoSkill: boolean;
  };
}

export interface SaveData {
  readonly saveVersion: number;
  readonly updatedAt: number;
  readonly meta: SaveMetaState;
  readonly activeRun: ActiveRunState | null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates and migrates raw parsed save payloads across schema versions.
 * Returns null if the payload is corrupted or unrecognized.
 */
export function migrateSave(raw: unknown): SaveData | null {
  if (!isObject(raw)) return null;
  const version = typeof raw.saveVersion === 'number' ? raw.saveVersion : 0;
  if (version < 1 || version > CURRENT_SAVE_VERSION) return null;

  const metaRaw = raw.meta;
  if (!isObject(metaRaw)) return null;

  const unlockedCreatures = Array.isArray(metaRaw.unlockedCreatures)
    ? metaRaw.unlockedCreatures.filter((id): id is string => typeof id === 'string')
    : [];
  const squad = Array.isArray(metaRaw.squad)
    ? metaRaw.squad.filter((id): id is string => typeof id === 'string').slice(0, 3)
    : [];

  const candies: Record<string, number> = {};
  if (isObject(metaRaw.candies)) {
    for (const [k, v] of Object.entries(metaRaw.candies)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        candies[k] = Math.floor(v);
      }
    }
  }

  const firstClearFloors = Array.isArray(metaRaw.firstClearFloors)
    ? metaRaw.firstClearFloors.filter((n): n is number => typeof n === 'number' && n >= 1)
    : [];

  const settingsRaw = isObject(metaRaw.settings) ? metaRaw.settings : {};
  const controlMode: ControlMode = settingsRaw.controlMode === 'one-hand' ? 'one-hand' : 'dual';
  const autoSkill = Boolean(settingsRaw.autoSkill);

  const meta: SaveMetaState = {
    starterPicked: Boolean(metaRaw.starterPicked) && unlockedCreatures.length > 0,
    starCoins:
      typeof metaRaw.starCoins === 'number' && Number.isFinite(metaRaw.starCoins)
        ? Math.max(0, Math.floor(metaRaw.starCoins))
        : 0,
    unlockedCreatures,
    candies,
    squad: squad.length > 0 ? squad : unlockedCreatures.slice(0, 1),
    firstClearFloors,
    bestFloor:
      typeof metaRaw.bestFloor === 'number' && Number.isFinite(metaRaw.bestFloor)
        ? Math.max(0, Math.floor(metaRaw.bestFloor))
        : 0,
    totalRuns:
      typeof metaRaw.totalRuns === 'number' && Number.isFinite(metaRaw.totalRuns)
        ? Math.max(0, Math.floor(metaRaw.totalRuns))
        : 0,
    settings: {
      controlMode,
      autoSkill,
    },
  };

  let activeRun: ActiveRunState | null = null;
  if (isObject(raw.activeRun) && isObject(raw.activeRun.map)) {
    const run = raw.activeRun;
    if (
      typeof run.runSeed === 'number' &&
      typeof run.floor === 'number' &&
      typeof run.hp === 'number' &&
      typeof run.maxHp === 'number' &&
      Array.isArray(run.squad)
    ) {
      activeRun = run as unknown as ActiveRunState;
    }
  }

  return {
    saveVersion: CURRENT_SAVE_VERSION,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
    meta,
    activeRun,
  };
}
