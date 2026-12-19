import { STARTER_IDS } from '../src/data/creatures.ts';
import {
  type BotSkillProfile,
  createRoomSimulation,
  stepRoomFrame,
} from '../src/engine/roomSimulation.ts';
import { getSelectableNodeIds } from '../src/game/mapGenerator.ts';
import {
  applyBonfireAction,
  claimRewardAndAdvance,
  createInitialSaveWithStarter,
  resolveBattleVictory,
  selectMapNode,
  startNewRun,
} from '../src/game/progression.ts';

interface ProfileStats {
  profile: BotSkillProfile;
  runs: number;
  clears: number;
  normalRoomCount: number;
  normalRoomNetHpLossSum: number;
  normalRoomDamageTakenSum: number;
  totalCaptures: number;
  totalDurationSec: number;
  bossClears: number;
}

const MAX_ROOM_SECONDS = 150;
const FRAME_DT = 1 / 60;
const IDLE_INPUT = { leftPressed: false, rightPressed: false, plungerHeld: false };

function simulateFloor1Run(seed: number, profile: BotSkillProfile) {
  const starterId = STARTER_IDS[seed % STARTER_IDS.length]!;
  let save = createInitialSaveWithStarter(starterId);
  save = startNewRun(save, seed);

  let normalRooms = 0;
  let normalNetHpLoss = 0;
  let normalDamageTaken = 0;
  let totalCaptures = 0;
  let totalDurationSec = 0;
  let cleared = false;

  while (save.activeRun) {
    const run = save.activeRun;
    const nextIds = getSelectableNodeIds(run.map, run.lastClearedNodeId);
    if (nextIds.length === 0) break;

    // Prefer bonfire when HP < 75%, otherwise pick deterministic branch
    const candidates = nextIds.map((id) => run.map.nodesById[id]!);
    const chosen =
      candidates.find((n) => n.type === 'bonfire' && run.hp < run.maxHp * 0.78) ??
      candidates.find((n) => n.type === 'treasure') ??
      candidates[seed % candidates.length]!;

    save = selectMapNode(save, chosen.id);

    if (chosen.type === 'bonfire') {
      const action =
        save.activeRun!.hp < save.activeRun!.maxHp * 0.75
          ? ({ kind: 'heal' } as const)
          : ({ kind: 'upgrade_skill', creatureId: save.activeRun!.squad[0]! } as const);
      save = applyBonfireAction(save, action).save;
      totalDurationSec += 12;
      continue;
    }

    const activeRun = save.activeRun!;
    const hpBeforeRoom = activeRun.hp;
    const roomSeed = (seed * 31 + chosen.step * 997 + chosen.col * 17) >>> 0 || 1;

    const sim = createRoomSimulation(600, roomSeed, {
      mode: 'dungeon',
      roomType: chosen.type,
      floor: activeRun.floor,
      step: chosen.step,
      variantIndex: chosen.variantIndex,
      squadIds: activeRun.squad,
      skillLevels: activeRun.skillLevels,
      relicIds: activeRun.relicIds,
      unlockedCreatureIds: save.meta.unlockedCreatures,
      hp: activeRun.hp,
      maxHp: activeRun.maxHp,
      roomsClearedThisRun: activeRun.roomsCleared,
      autoFlipperBot: true,
      botProfile: profile,
      autoSkill: true,
    });

    const maxFrames = MAX_ROOM_SECONDS * 60;
    for (let f = 0; f < maxFrames && sim.status === 'playing'; f += 1) {
      stepRoomFrame(sim, FRAME_DT, IDLE_INPUT);
      sim.eventBus.flush();
    }

    totalDurationSec += sim.elapsedSeconds;

    if (sim.status !== 'victory') {
      break;
    }

    totalCaptures += sim.capturedCreatureIds.length;
    save = resolveBattleVictory(save, chosen, sim.hp, sim.capturedCreatureIds);
    const hpAfterPostHeal = save.activeRun!.hp;

    if (chosen.type === 'normal') {
      normalRooms += 1;
      normalNetHpLoss += Math.max(0, hpBeforeRoom - hpAfterPostHeal);
      normalDamageTaken += sim.damageTaken;
    }

    const relicChoice = save.activeRun!.pendingReward?.relicChoices[0] ?? null;
    const claimed = claimRewardAndAdvance(save, relicChoice);
    save = claimed.save;
    if (claimed.runCompleted) {
      cleared = true;
      break;
    }
  }

  return {
    cleared,
    normalRooms,
    normalNetHpLoss,
    normalDamageTaken,
    totalCaptures,
    totalDurationSec,
  };
}

function runBatch(profile: BotSkillProfile, runs: number): ProfileStats {
  const stats: ProfileStats = {
    profile,
    runs,
    clears: 0,
    normalRoomCount: 0,
    normalRoomNetHpLossSum: 0,
    normalRoomDamageTakenSum: 0,
    totalCaptures: 0,
    totalDurationSec: 0,
    bossClears: 0,
  };

  for (let i = 0; i < runs; i += 1) {
    const res = simulateFloor1Run(10000 + i * 37, profile);
    if (res.cleared) {
      stats.clears += 1;
      stats.bossClears += 1;
    }
    stats.normalRoomCount += res.normalRooms;
    stats.normalRoomNetHpLossSum += res.normalNetHpLoss;
    stats.normalRoomDamageTakenSum += res.normalDamageTaken;
    stats.totalCaptures += res.totalCaptures;
    stats.totalDurationSec += res.totalDurationSec;
  }

  return stats;
}

const RUNS_PER_PROFILE = Number(process.env.SIM_RUNS ?? 50);
console.log(
  `\n=== Poko Pinball Dungeon M2 Balance Simulation (${RUNS_PER_PROFILE * 2} Floor-1 runs, 360x600) ===`,
);

for (const profile of ['normal', 'skilled'] as const) {
  const s = runBatch(profile, RUNS_PER_PROFILE);
  const clearRate = ((s.clears / s.runs) * 100).toFixed(1);
  const avgNetLoss =
    s.normalRoomCount > 0 ? (s.normalRoomNetHpLossSum / s.normalRoomCount).toFixed(1) : '0.0';
  const avgDmgTaken =
    s.normalRoomCount > 0 ? (s.normalRoomDamageTakenSum / s.normalRoomCount).toFixed(1) : '0.0';
  const avgCaptures = (s.totalCaptures / s.runs).toFixed(2);
  const avgDurMin = (s.totalDurationSec / s.runs / 60).toFixed(2);

  console.log(
    `[${profile.padEnd(7)}] runs=${s.runs} | Floor1 clear=${clearRate}% | normalRoom avgNetHpLoss=${avgNetLoss} (rawDmg=${avgDmgTaken}) | avgCaptures=${avgCaptures}/run | avgFloor1Time=${avgDurMin}m`,
  );
}
