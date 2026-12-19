import { STARTER_IDS } from '../src/data/creatures.ts';
import {
  type BotSkillProfile,
  createTableSimulation,
  stepRoomFrame,
} from '../src/engine/tableSimulation.ts';
import {
  completeStageRestAndAdvance,
  createInitialSaveWithStarter,
  resolveStageCleared,
  startNewRun,
} from '../src/game/progression.ts';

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
}

const MAX_STAGE_SECONDS = 320;
const FRAME_DT = 1 / 60;
const IDLE_INPUT = { leftPressed: false, rightPressed: false, plungerHeld: false };

function simulateTable1Run(seed: number, profile: BotSkillProfile) {
  const starterId = STARTER_IDS[seed % STARTER_IDS.length]!;
  let save = createInitialSaveWithStarter(starterId);
  save = startNewRun(save, seed);

  let totalCaptures = 0;
  let totalDurationSec = 0;
  let totalDamageTaken = 0;
  let totalBreezeNudges = 0;
  let totalMultiballs = 0;
  let finalRankLevel = 1;
  let finalBondStacks = 0;
  let cleared = false;

  while (save.activeRun) {
    const run = save.activeRun;
    const stageSeed = (seed * 31 + run.stage * 997) >>> 0 || 1;

    const sim = createTableSimulation(640, stageSeed, {
      mode: 'dungeon',
      tableNumber: run.tableNumber,
      stage: run.stage,
      variantIndex: seed + run.stage,
      squadIds: run.squad,
      skillLevels: run.skillLevels,
      relicIds: run.relicIds,
      unlockedCreatureIds: save.meta.unlockedCreatures,
      hp: run.hp,
      maxHp: run.maxHp,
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
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function runBatch(profile: BotSkillProfile, runs: number): ProfileStats {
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
  };

  for (let i = 0; i < runs; i += 1) {
    const res = simulateTable1Run(10000 + i * 37, profile);
    if (res.cleared) stats.clears += 1;
    stats.totalCaptures += res.totalCaptures;
    stats.totalDamageTaken += res.totalDamageTaken;
    stats.totalBreezeNudges += res.totalBreezeNudges;
    stats.totalBondStacks += res.finalBondStacks;
    stats.totalMultiballs += res.totalMultiballs;
    stats.finalRankCounts[res.finalRankLevel] =
      (stats.finalRankCounts[res.finalRankLevel] ?? 0) + 1;
    stats.durationsSec.push(res.totalDurationSec);
  }

  return stats;
}

const RUNS_PER_PROFILE = Number(process.env.SIM_RUNS ?? 25);
console.log(
  `\n=== Poko Pinball Dungeon M3 Balance Simulation (${RUNS_PER_PROFILE * 2} full 3-Table runs, 360x1280) ===`,
);

for (const profile of ['normal', 'skilled'] as const) {
  const s = runBatch(profile, RUNS_PER_PROFILE);
  const clearRate = ((s.clears / s.runs) * 100).toFixed(1);
  const avgDmgTaken = (s.totalDamageTaken / s.runs).toFixed(1);
  const avgCaptures = (s.totalCaptures / s.runs).toFixed(2);
  const avgNudges = (s.totalBreezeNudges / s.runs).toFixed(2);
  const avgMulti = (s.totalMultiballs / s.runs).toFixed(2);
  const avgBond = (s.totalBondStacks / s.runs).toFixed(2);
  const medMin = (median(s.durationsSec) / 60).toFixed(2);
  const rankDist = [1, 2, 3, 4, 5].map((lv) => `Lv${lv}:${s.finalRankCounts[lv] ?? 0}`).join(' ');

  console.log(
    `[${profile.padEnd(7)}] runs=${s.runs} | 3-tbl-clear=${clearRate}% | medTime=${medMin}m | avgDmg=${avgDmgTaken} | cap=${avgCaptures} | multi=${avgMulti} | bond=${avgBond} | nudge=${avgNudges}/run | ranks=[${rankDist}]`,
  );
}
