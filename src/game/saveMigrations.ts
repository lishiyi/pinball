import {
  EXPEDITION_TABLES,
  HP_PER_HALF_HEART,
  HP_PER_HEART,
  roundToHalfHeart,
  type TableNumber,
  type TableStageNumber,
} from '../data/biomes';
import { COLLECTIBLE_CREATURE_IDS, MAX_CREATURE_STARS, MAX_SKILL_LEVEL } from '../data/creatures';
import { RELICS_BY_ID } from '../data/relics';
import { MAX_RANK_LEVEL, MAX_TABLE_BOND_STACKS } from '../engine/rankSystem';
import type { ControlMode } from '../engine/tableSimulation';

const KNOWN_CREATURE_ID_SET = new Set<string>(COLLECTIBLE_CREATURE_IDS);

function isKnownCreatureId(value: unknown): value is string {
  return typeof value === 'string' && KNOWN_CREATURE_ID_SET.has(value);
}

function isKnownRelicId(value: unknown): value is string {
  return typeof value === 'string' && Object.hasOwn(RELICS_BY_ID, value);
}

function parseUniqueKnownIds(
  raw: unknown,
  predicate: (value: unknown) => value is string,
  limit?: number,
): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (!predicate(item) || seen.has(item)) continue;
    seen.add(item);
    result.push(item);
    if (limit !== undefined && result.length >= limit) break;
  }
  return result;
}

export const CURRENT_SAVE_VERSION = 2;

export interface CampLevels {
  readonly tent: number;
  readonly wax: number;
  readonly cookie: number;
  readonly pocket: number;
  readonly nest: number;
}

export const ZERO_CAMP_LEVELS: CampLevels = {
  tent: 0,
  wax: 0,
  cookie: 0,
  pocket: 0,
  nest: 0,
};

export interface PendingStageRestState {
  readonly tableNumber: TableNumber;
  readonly clearedStage: TableStageNumber;
  readonly coinsEarned: number;
  readonly chestBonusCoins: number;
  readonly rankLevel?: number;
  readonly rankBonusCoins?: number;
  readonly relicBonusCoins?: number;
  readonly supportBonusCoins?: number;
  readonly synergyBonusCoins?: number;
  readonly sustainOverflowCoins?: number;
  readonly bondStacksGained?: number;
  readonly hpHealed: number;
  readonly capturedIds: readonly string[];
  readonly newUnlocks: readonly string[];
  readonly candiesEarned: Readonly<Record<string, number>>;
  readonly relicChoices: readonly string[];
  readonly bossFirstClearBabyId: string | null;
  readonly bossRepeatCandyId: string | null;
  readonly isTableBoss: boolean;
  readonly relicRerollCount?: number;
}

export interface ActiveRunState {
  readonly runSeed: number;
  readonly tableNumber: TableNumber;
  readonly stage: TableStageNumber;
  readonly clearedTables: readonly number[];
  readonly hp: number;
  readonly maxHp: number;
  readonly squad: readonly string[];
  readonly skillLevels: Readonly<Record<string, number>>;
  readonly relicIds: readonly string[];
  readonly coinsEarned: number;
  readonly capturedInRun: readonly string[];
  readonly bossBabiesUnlockedInRun?: readonly string[];
  readonly stagesCleared: number;
  /** M2.5c in-table Rank 1->5 progression (resets on next table). */
  readonly rankLevel: number;
  readonly rankEnergy: number;
  /** M2.5c full-squad / duplicate-ID in-table bond stacks (+8%/stack, max 3, resets on next table). */
  readonly tableBondStacks: number;
  /** True when clearing a non-boss stage with 2-ball Multiball active, carrying both balls into next stage. */
  readonly carryMultiball?: boolean;
  /** Remaining free relic rerolls granted by Stardust Pocket camp upgrade (Lv.2-5). */
  readonly relicRerollsLeft?: number;
  /** Run-start snapshots of meta camp/star multipliers so mid-run home edits stay consistent. */
  readonly waxMultiplier?: number;
  readonly campCaptureBonus?: number;
  readonly creatureStars?: Readonly<Record<string, number>>;
  /** Mid-table checkpoint accumulators already persisted to meta/run so defeat/refresh never loses captures or wave coins. */
  readonly tableCapturedIds?: readonly string[];
  readonly tableNewUnlocks?: readonly string[];
  readonly tableCandiesEarned?: Readonly<Record<string, number>>;
  readonly tableBondStacksGained?: number;
  readonly tableBankedCoins?: number;
  readonly tableWaveCoins?: number;
  readonly tableChestCoins?: number;
  readonly tableWavesClearedCount?: number;
  /** True after clearing standard Table 4 Boss while offering optional entry to Table 5 Shadow Belfry. */
  readonly awaitingSecretBossChoice?: boolean;
  readonly pendingStageRest: PendingStageRestState | null;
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
  /** True once the player has conquered hidden Table 5 (Shadow Belfry). */
  readonly secretBossCleared?: boolean;
  /** Total count of True Clear victories on hidden Table 5. */
  readonly trueClearCount?: number;
  readonly tutorialSeen: boolean;
  readonly seenHints?: readonly string[];
  readonly campLevels: CampLevels;
  readonly creatureStars: Readonly<Record<string, number>>;
  readonly settings: {
    readonly controlMode: ControlMode;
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

function parseNonNegInt(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : fallback;
}

function parseCampLevels(raw: unknown): CampLevels {
  if (!isObject(raw)) return { ...ZERO_CAMP_LEVELS };
  return {
    tent: Math.min(5, parseNonNegInt(raw.tent, 0)),
    wax: Math.min(5, parseNonNegInt(raw.wax, 0)),
    cookie: Math.min(5, parseNonNegInt(raw.cookie, 0)),
    pocket: Math.min(5, parseNonNegInt(raw.pocket, 0)),
    nest: Math.min(5, parseNonNegInt(raw.nest, 0)),
  };
}

function parseCreatureStars(raw: unknown): Record<string, number> {
  const creatureStars: Record<string, number> = {};
  if (isObject(raw)) {
    for (const [k, v] of Object.entries(raw)) {
      if (isKnownCreatureId(k) && typeof v === 'number' && Number.isFinite(v) && v >= 1) {
        creatureStars[k] = Math.min(MAX_CREATURE_STARS, Math.floor(v));
      }
    }
  }
  return creatureStars;
}

function parseTableNumber(value: unknown): TableNumber | null {
  const found = EXPEDITION_TABLES.find((t) => t.tableNumber === value);
  return found ? found.tableNumber : null;
}

function parseStageNumber(value: unknown): TableStageNumber | null {
  return value === 1 || value === 2 || value === 3 ? value : null;
}

function parsePendingStageRest(raw: unknown): PendingStageRestState | null {
  if (!isObject(raw)) return null;
  const tableNumber = parseTableNumber(raw.tableNumber);
  const clearedStage = parseStageNumber(raw.clearedStage);
  if (!tableNumber || !clearedStage) return null;

  const candiesEarned: Record<string, number> = {};
  if (isObject(raw.candiesEarned)) {
    for (const [k, v] of Object.entries(raw.candiesEarned)) {
      if (!isKnownCreatureId(k)) continue;
      const n = parseNonNegInt(v, 0);
      if (n > 0) candiesEarned[k] = n;
    }
  }

  return {
    tableNumber,
    clearedStage,
    coinsEarned: parseNonNegInt(raw.coinsEarned, 0),
    chestBonusCoins: parseNonNegInt(raw.chestBonusCoins, 0),
    rankLevel: Math.max(1, Math.min(MAX_RANK_LEVEL, parseNonNegInt(raw.rankLevel, 1))),
    rankBonusCoins: parseNonNegInt(raw.rankBonusCoins, 0),
    relicBonusCoins: parseNonNegInt(raw.relicBonusCoins, 0),
    supportBonusCoins: parseNonNegInt(raw.supportBonusCoins, 0),
    synergyBonusCoins: parseNonNegInt(raw.synergyBonusCoins, 0),
    sustainOverflowCoins: parseNonNegInt(raw.sustainOverflowCoins, 0),
    bondStacksGained: Math.min(MAX_TABLE_BOND_STACKS, parseNonNegInt(raw.bondStacksGained, 0)),
    hpHealed: parseNonNegInt(raw.hpHealed, 0),
    capturedIds: parseUniqueKnownIds(raw.capturedIds, isKnownCreatureId),
    newUnlocks: parseUniqueKnownIds(raw.newUnlocks, isKnownCreatureId),
    candiesEarned,
    relicChoices: parseUniqueKnownIds(raw.relicChoices, isKnownRelicId),
    bossFirstClearBabyId: isKnownCreatureId(raw.bossFirstClearBabyId)
      ? raw.bossFirstClearBabyId
      : null,
    bossRepeatCandyId: isKnownCreatureId(raw.bossRepeatCandyId) ? raw.bossRepeatCandyId : null,
    isTableBoss: Boolean(raw.isTableBoss),
    relicRerollCount: parseNonNegInt(raw.relicRerollCount, 0),
  };
}

/**
 * Validates and migrates raw parsed save payloads across schema versions.
 * v1 -> v2 drops legacy branching-map activeRun while preserving 100% of meta
 * and pre-initializing tutorialSeen, campLevels, and creatureStars.
 */
export function migrateSave(raw: unknown): SaveData | null {
  if (!isObject(raw)) return null;
  const version = typeof raw.saveVersion === 'number' ? raw.saveVersion : 0;
  if (version < 1 || version > CURRENT_SAVE_VERSION) return null;

  const metaRaw = raw.meta;
  if (!isObject(metaRaw)) return null;

  const unlockedCreatures = parseUniqueKnownIds(metaRaw.unlockedCreatures, isKnownCreatureId);
  const squad = parseUniqueKnownIds(metaRaw.squad, isKnownCreatureId, 3);

  const candies: Record<string, number> = {};
  if (isObject(metaRaw.candies)) {
    for (const [k, v] of Object.entries(metaRaw.candies)) {
      if (isKnownCreatureId(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        candies[k] = Math.floor(v);
      }
    }
  }

  const creatureStars = parseCreatureStars(metaRaw.creatureStars);

  const firstClearFloors = Array.isArray(metaRaw.firstClearFloors)
    ? metaRaw.firstClearFloors.filter((n): n is number => typeof n === 'number' && n >= 1)
    : [];

  const settingsRaw = isObject(metaRaw.settings) ? metaRaw.settings : {};
  const controlMode: ControlMode = settingsRaw.controlMode === 'one-hand' ? 'one-hand' : 'dual';

  const seenHints =
    version >= 2 && Array.isArray(metaRaw.seenHints)
      ? Array.from(
          new Set(
            metaRaw.seenHints.filter(
              (h): h is string => typeof h === 'string' && h.length > 0 && h.length <= 32,
            ),
          ),
        ).slice(0, 32)
      : undefined;

  const trueClearCount = parseNonNegInt(metaRaw.trueClearCount, 0);
  const secretBossCleared = Boolean(metaRaw.secretBossCleared) || trueClearCount > 0;

  const meta: SaveMetaState = {
    starterPicked: Boolean(metaRaw.starterPicked) && unlockedCreatures.length > 0,
    starCoins: parseNonNegInt(metaRaw.starCoins, 0),
    unlockedCreatures,
    candies,
    squad: squad.length > 0 ? squad : unlockedCreatures.slice(0, 1),
    firstClearFloors,
    bestFloor: parseNonNegInt(metaRaw.bestFloor, 0),
    totalRuns: parseNonNegInt(metaRaw.totalRuns, 0),
    ...(secretBossCleared ? { secretBossCleared: true } : {}),
    ...(trueClearCount > 0 ? { trueClearCount } : {}),
    tutorialSeen: version >= 2 ? Boolean(metaRaw.tutorialSeen) : false,
    ...(seenHints && seenHints.length > 0 ? { seenHints } : {}),
    campLevels: version >= 2 ? parseCampLevels(metaRaw.campLevels) : { ...ZERO_CAMP_LEVELS },
    creatureStars: version >= 2 ? creatureStars : {},
    settings: {
      controlMode,
    },
  };

  // v1 -> v2 strictly discards old room-map activeRun
  let activeRun: ActiveRunState | null = null;
  if (version >= 2 && isObject(raw.activeRun)) {
    const run = raw.activeRun;
    const tableNumber = parseTableNumber(run.tableNumber);
    const stage = parseStageNumber(run.stage);
    if (
      tableNumber &&
      stage &&
      typeof run.runSeed === 'number' &&
      typeof run.hp === 'number' &&
      typeof run.maxHp === 'number' &&
      Array.isArray(run.squad)
    ) {
      const runSquad = parseUniqueKnownIds(run.squad, isKnownCreatureId, 3);
      const skillLevels: Record<string, number> = {};
      if (isObject(run.skillLevels)) {
        for (const [k, v] of Object.entries(run.skillLevels)) {
          if (isKnownCreatureId(k) && typeof v === 'number' && Number.isFinite(v)) {
            skillLevels[k] = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(v)));
          }
        }
      }
      for (const id of runSquad) {
        if (!skillLevels[id]) skillLevels[id] = 1;
      }

      if (
        runSquad.length > 0 &&
        Number.isFinite(run.hp) &&
        Number.isFinite(run.maxHp) &&
        run.hp > 0
      ) {
        const waxMultiplier =
          typeof run.waxMultiplier === 'number' &&
          Number.isFinite(run.waxMultiplier) &&
          run.waxMultiplier >= 1
            ? Math.min(2, run.waxMultiplier)
            : undefined;
        const campCaptureBonus =
          typeof run.campCaptureBonus === 'number' &&
          Number.isFinite(run.campCaptureBonus) &&
          run.campCaptureBonus >= 0
            ? Math.min(0.5, run.campCaptureBonus)
            : undefined;
        const runStars = isObject(run.creatureStars)
          ? parseCreatureStars(run.creatureStars)
          : undefined;
        const bossBabiesUnlockedInRun = Array.isArray(run.bossBabiesUnlockedInRun)
          ? parseUniqueKnownIds(run.bossBabiesUnlockedInRun, isKnownCreatureId)
          : undefined;
        const tableCapturedIds = Array.isArray(run.tableCapturedIds)
          ? run.tableCapturedIds.filter(isKnownCreatureId).slice(0, 24)
          : undefined;
        const tableNewUnlocks = Array.isArray(run.tableNewUnlocks)
          ? parseUniqueKnownIds(run.tableNewUnlocks, isKnownCreatureId)
          : undefined;
        let tableCandiesEarned: Record<string, number> | undefined;
        if (isObject(run.tableCandiesEarned)) {
          const parsedCandies: Record<string, number> = {};
          for (const [k, v] of Object.entries(run.tableCandiesEarned)) {
            if (!isKnownCreatureId(k)) continue;
            const n = parseNonNegInt(v, 0);
            if (n > 0) parsedCandies[k] = n;
          }
          if (Object.keys(parsedCandies).length > 0) {
            tableCandiesEarned = parsedCandies;
          }
        }
        const tableBondStacksGained =
          typeof run.tableBondStacksGained === 'number'
            ? Math.min(MAX_TABLE_BOND_STACKS, parseNonNegInt(run.tableBondStacksGained, 0))
            : undefined;
        const tableBankedCoins =
          typeof run.tableBankedCoins === 'number'
            ? parseNonNegInt(run.tableBankedCoins, 0)
            : undefined;
        const tableWaveCoins =
          typeof run.tableWaveCoins === 'number'
            ? parseNonNegInt(run.tableWaveCoins, 0)
            : undefined;
        const tableChestCoins =
          typeof run.tableChestCoins === 'number'
            ? parseNonNegInt(run.tableChestCoins, 0)
            : undefined;
        const tableWavesClearedCount =
          typeof run.tableWavesClearedCount === 'number'
            ? Math.min(3, parseNonNegInt(run.tableWavesClearedCount, 0))
            : undefined;

        const normalizedMaxHp = Math.max(
          HP_PER_HEART,
          Math.round(run.maxHp / HP_PER_HEART) * HP_PER_HEART,
        );
        const normalizedHp = Math.min(normalizedMaxHp, roundToHalfHeart(run.hp, HP_PER_HALF_HEART));

        activeRun = {
          runSeed: run.runSeed >>> 0,
          tableNumber,
          stage,
          clearedTables: Array.isArray(run.clearedTables)
            ? run.clearedTables.filter(
                (n): n is number =>
                  typeof n === 'number' && EXPEDITION_TABLES.some((t) => t.tableNumber === n),
              )
            : [],
          hp: normalizedHp,
          maxHp: normalizedMaxHp,
          squad: runSquad,
          skillLevels,
          relicIds: parseUniqueKnownIds(run.relicIds, isKnownRelicId),
          coinsEarned: parseNonNegInt(run.coinsEarned, 0),
          capturedInRun: parseUniqueKnownIds(run.capturedInRun, isKnownCreatureId),
          ...(bossBabiesUnlockedInRun ? { bossBabiesUnlockedInRun } : {}),
          stagesCleared: parseNonNegInt(run.stagesCleared, 0),
          rankLevel: Math.max(1, Math.min(MAX_RANK_LEVEL, parseNonNegInt(run.rankLevel, 1))),
          rankEnergy: parseNonNegInt(run.rankEnergy, 0),
          tableBondStacks: Math.min(MAX_TABLE_BOND_STACKS, parseNonNegInt(run.tableBondStacks, 0)),
          carryMultiball: Boolean(run.carryMultiball),
          relicRerollsLeft: Math.min(4, parseNonNegInt(run.relicRerollsLeft, 0)),
          ...(waxMultiplier !== undefined ? { waxMultiplier } : {}),
          ...(campCaptureBonus !== undefined ? { campCaptureBonus } : {}),
          ...(runStars !== undefined ? { creatureStars: runStars } : {}),
          ...(tableCapturedIds && tableCapturedIds.length > 0 ? { tableCapturedIds } : {}),
          ...(tableNewUnlocks && tableNewUnlocks.length > 0 ? { tableNewUnlocks } : {}),
          ...(tableCandiesEarned ? { tableCandiesEarned } : {}),
          ...(tableBondStacksGained ? { tableBondStacksGained } : {}),
          ...(tableBankedCoins ? { tableBankedCoins } : {}),
          ...(tableWaveCoins ? { tableWaveCoins } : {}),
          ...(tableChestCoins ? { tableChestCoins } : {}),
          ...(tableWavesClearedCount ? { tableWavesClearedCount } : {}),
          ...(run.awaitingSecretBossChoice ? { awaitingSecretBossChoice: true } : {}),
          pendingStageRest: parsePendingStageRest(run.pendingStageRest),
        };
      }
    }
  }

  return {
    saveVersion: CURRENT_SAVE_VERSION,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
    meta,
    activeRun,
  };
}
