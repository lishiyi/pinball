import type { TableNumber } from '../src/data/biomes.ts';
import { getCampCaptureBonus, getCampWaxMultiplier } from '../src/data/campUpgrades.ts';
import { STARTER_IDS } from '../src/data/creatures.ts';
import {
  type BotSkillProfile,
  createTableSimulation,
  stepRoomFrame,
} from '../src/engine/tableSimulation.ts';
import { deriveStageSeed } from '../src/game/expeditionPlan.ts';
import {
  completeStageRestAndAdvance,
  createInitialSaveWithStarter,
  resolveStageCleared,
  startNewRun,
} from '../src/game/progression.ts';
import type { CampLevels } from '../src/game/saveMigrations.ts';

interface TableMetricBucket {
  entries: number;
  clears: number;
  durationsSec: number[];
  totalDamageTaken: number;
  totalBreezeNudges: number;
}

interface ProfileStats {
  profile: BotSkillProfile;
  runs: number;
  clears: number;
  totalCaptures: number;
  totalDamageTaken: number;
  totalBreezeNudges: number;
  totalBondStacks: number;
  totalMultiballs: number;
  finalRankCounts: Record<number, number>;
  durationsSec: number[];
  perTable: Record<TableNumber, TableMetricBucket>;
}

const MAX_STAGE_SECONDS = 320;
const FRAME_DT = 1 / 60;
const IDLE_INPUT = { leftPressed: false, rightPressed: false, plungerHeld: false };

function makeTableBucket(): TableMetricBucket {
  return { entries: 0, clears: 0, durationsSec: [], totalDamageTaken: 0, totalBreezeNudges: 0 };
}

function simulateFullRun(
  seed: number,
  profile: BotSkillProfile,
  campLevels?: CampLevels,
  starterStars = 1,
) {
  const starterId = STARTER_IDS[seed % STARTER_IDS.length]!;
  let save = createInitialSaveWithStarter(starterId);
  if (campLevels || starterStars > 1) {
    save = {
      ...save,
      meta: {
        ...save.meta,
        campLevels: campLevels ?? save.meta.campLevels,
        creatureStars: starterStars > 1 ? { [starterId]: starterStars } : save.meta.creatureStars,
      },
    };
  }
  save = startNewRun(save, seed);

  let totalCaptures = 0;
  let totalDurationSec = 0;
  let totalDamageTaken = 0;
  let totalBreezeNudges = 0;
  let totalMultiballs = 0;
  let finalRankLevel = 1;
  let finalBondStacks = 0;
  let cleared = false;

  const perTableDuration: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0 };
  const perTableDamage: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0 };
  const perTableNudges: Record<TableNumber, number> = { 1: 0, 2: 0, 3: 0 };
  const perTableEntered: Record<TableNumber, boolean> = { 1: false, 2: false, 3: false };
  const perTableCleared: Record<TableNumber, boolean> = { 1: false, 2: false, 3: false };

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
      autoSkill: true,
    });

    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'multiball-start') totalMultiballs += 1;
    });

    const maxFrames = MAX_STAGE_SECONDS * 60;
    for (let f = 0; f < maxFrames && sim.status === 'playing'; f += 1) {
      stepRoomFrame(sim, FRAME_DT, IDLE_INPUT);
      sim.eventBus.flush();
    }

    totalDurationSec += sim.elapsedSeconds;
    totalDamageTaken += sim.damageTaken;
    totalBreezeNudges += sim.world.breezeCount;
    perTableDuration[tbl] += sim.elapsedSeconds;
    perTableDamage[tbl] += sim.damageTaken;
    perTableNudges[tbl] += sim.world.breezeCount;
    finalRankLevel = sim.rankLevel;
    finalBondStacks = sim.tableBondStacks;

    if (sim.status !== 'victory') {
      break;
    }

    totalCaptures += sim.capturedCreatureIds.length;
    save = resolveStageCleared(save, {
      endingHp: sim.hp,
      capturedIds: sim.capturedCreatureIds,
      chestBonusCoins: sim.chestBonusCoins,
      rankLevel: sim.rankLevel,
      rankEnergy: sim.rankEnergy,
      activeBallCount: sim.world.balls.length,
    });

    const pending = save.activeRun!.pendingStageRest!;
    if (pending.isTableBoss) {
      perTableCleared[tbl] = true;
    }

    const relicChoice = pending.relicChoices[0] ?? null;
    const campAction =
      save.activeRun!.hp < save.activeRun!.maxHp * 0.72
        ? ({ kind: 'heal' } as const)
        : save.activeRun!.squad.length < 3
          ? ({ kind: 'egg' } as const)
          : ({ kind: 'upgrade_skill', creatureId: save.activeRun!.squad[0]! } as const);

    const advanced = completeStageRestAndAdvance(save, {
      chosenRelicId: relicChoice,
      campAction: pending.isTableBoss ? null : campAction,
    });
    save = advanced.save;
    if (save.activeRun) {
      finalBondStacks = save.activeRun.tableBondStacks;
    }
    if (advanced.runCompleted) {
      cleared = true;
      break;
    }
  }

  return {
    cleared,
    totalCaptures,
    totalDurationSec,
    totalDamageTaken,
    totalBreezeNudges,
    totalMultiballs,
    finalRankLevel,
    finalBondStacks,
    perTableDuration,
    perTableDamage,
    perTableNudges,
    perTableEntered,
    perTableCleared,
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function runBatch(
  profile: BotSkillProfile,
  runs: number,
  campLevels?: CampLevels,
  starterStars = 1,
): ProfileStats {
  const stats: ProfileStats = {
    profile,
    runs,
    clears: 0,
    totalCaptures: 0,
    totalDamageTaken: 0,
    totalBreezeNudges: 0,
    totalBondStacks: 0,
    totalMultiballs: 0,
    finalRankCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    durationsSec: [],
    perTable: {
      1: makeTableBucket(),
      2: makeTableBucket(),
      3: makeTableBucket(),
    },
  };

  for (let i = 0; i < runs; i += 1) {
    const res = simulateFullRun(10000 + i * 37, profile, campLevels, starterStars);
    if (res.cleared) stats.clears += 1;
    stats.totalCaptures += res.totalCaptures;
    stats.totalDamageTaken += res.totalDamageTaken;
    stats.totalBreezeNudges += res.totalBreezeNudges;
    stats.totalBondStacks += res.finalBondStacks;
    stats.totalMultiballs += res.totalMultiballs;
    stats.finalRankCounts[res.finalRankLevel] =
      (stats.finalRankCounts[res.finalRankLevel] ?? 0) + 1;
    stats.durationsSec.push(res.totalDurationSec);

    for (const tbl of [1, 2, 3] as const) {
      if (res.perTableEntered[tbl]) {
        const b = stats.perTable[tbl];
        b.entries += 1;
        if (res.perTableCleared[tbl]) {
          b.clears += 1;
          b.durationsSec.push(res.perTableDuration[tbl]);
        }
        b.totalDamageTaken += res.perTableDamage[tbl];
        b.totalBreezeNudges += res.perTableNudges[tbl];
      }
    }
  }

  return stats;
}

function printBatch(label: string, s: ProfileStats): void {
  const clearRate = ((s.clears / s.runs) * 100).toFixed(1);
  const avgDmgTaken = (s.totalDamageTaken / s.runs).toFixed(1);
  const avgCaptures = (s.totalCaptures / s.runs).toFixed(2);
  const avgNudges = (s.totalBreezeNudges / s.runs).toFixed(2);
  const avgMulti = (s.totalMultiballs / s.runs).toFixed(2);
  const avgBond = (s.totalBondStacks / s.runs).toFixed(2);
  const medMin = (median(s.durationsSec) / 60).toFixed(2);
  const rankDist = [1, 2, 3, 4, 5].map((lv) => `Lv${lv}:${s.finalRankCounts[lv] ?? 0}`).join(' ');

  const perTableSummary = ([1, 2, 3] as const)
    .map((tbl) => {
      const b = s.perTable[tbl];
      const tClear = b.entries > 0 ? ((b.clears / b.entries) * 100).toFixed(0) : '0';
      const tMed = (median(b.durationsSec) / 60).toFixed(2);
      const tNudge = b.entries > 0 ? (b.totalBreezeNudges / b.entries).toFixed(2) : '0.00';
      return `T${tbl}:${tClear}%/${tMed}m/n${tNudge}`;
    })
    .join(' | ');

  console.log(
    `[${label.padEnd(15)}] runs=${s.runs} | 3-tbl=${clearRate}% | med=${medMin}m | dmg=${avgDmgTaken} | cap=${avgCaptures} | multi=${avgMulti} | bond=${avgBond} | nudge=${avgNudges} | ${perTableSummary} | [${rankDist}]`,
  );
}

const RUNS_PER_PROFILE = Number(process.env.SIM_RUNS ?? 50);
const INCLUDE_CAMP_PRESET = process.env.SIM_CAMP === '1';

console.log(
  `\n=== Poko Pinball Dungeon M3 Balance Simulation (${RUNS_PER_PROFILE * 2} full 3-Table runs, App-parity seeds, 360x1280) ===`,
);

for (const profile of ['normal', 'skilled'] as const) {
  printBatch(`fresh:${profile}`, runBatch(profile, RUNS_PER_PROFILE));
}

if (INCLUDE_CAMP_PRESET) {
  const midCamp: CampLevels = { tent: 2, wax: 2, cookie: 2, pocket: 2, nest: 2 };
  printBatch('camp2/2★:skill', runBatch('skilled', Math.min(25, RUNS_PER_PROFILE), midCamp, 2));
}
