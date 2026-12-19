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
  durationsSec: number[];
}

const MAX_STAGE_SECONDS = 260;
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
      autoFlipperBot: true,
      botProfile: profile,
      autoSkill: true,
    });

    const maxFrames = MAX_STAGE_SECONDS * 60;
    for (let f = 0; f < maxFrames && sim.status === 'playing'; f += 1) {
      stepRoomFrame(sim, FRAME_DT, IDLE_INPUT);
      sim.eventBus.flush();
    }

    totalDurationSec += sim.elapsedSeconds;
    totalDamageTaken += sim.damageTaken;
    totalBreezeNudges += sim.world.breezeCount;

    if (sim.status !== 'victory') {
      break;
    }

    totalCaptures += sim.capturedCreatureIds.length;
    save = resolveStageCleared(save, {
      endingHp: sim.hp,
      capturedIds: sim.capturedCreatureIds,
      chestBonusCoins: sim.chestBonusCoins,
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
    durationsSec: [],
  };

  for (let i = 0; i < runs; i += 1) {
    const res = simulateTable1Run(10000 + i * 37, profile);
    if (res.cleared) stats.clears += 1;
    stats.totalCaptures += res.totalCaptures;
    stats.totalDamageTaken += res.totalDamageTaken;
    stats.totalBreezeNudges += res.totalBreezeNudges;
    stats.durationsSec.push(res.totalDurationSec);
  }

  return stats;
}

const RUNS_PER_PROFILE = Number(process.env.SIM_RUNS ?? 50);
console.log(
  `\n=== Poko Pinball Dungeon M2.5b Balance Simulation (${RUNS_PER_PROFILE * 2} Table-1 3-Stage runs, 360x1280) ===`,
);

for (const profile of ['normal', 'skilled'] as const) {
  const s = runBatch(profile, RUNS_PER_PROFILE);
  const clearRate = ((s.clears / s.runs) * 100).toFixed(1);
  const avgDmgTaken = (s.totalDamageTaken / s.runs).toFixed(1);
  const avgCaptures = (s.totalCaptures / s.runs).toFixed(2);
  const avgNudges = (s.totalBreezeNudges / s.runs).toFixed(2);
  const medMin = (median(s.durationsSec) / 60).toFixed(2);

  console.log(
    `[${profile.padEnd(7)}] runs=${s.runs} | Table1 clear=${clearRate}% | medianTime=${medMin}m | avgDmgTaken=${avgDmgTaken} | avgCaptures=${avgCaptures}/run | avgBreezeNudge=${avgNudges}/table`,
  );
}
