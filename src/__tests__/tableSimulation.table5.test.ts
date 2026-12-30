import { describe, expect, it } from 'vitest';
import {
  getSecretBossHalfHpFloor,
  HP_PER_HALF_HEART,
  STANDARD_TABLE_COUNT,
  TOTAL_TABLE_COUNT,
} from '../data/biomes';
import { TABLE5_BOSS_MAX_HP } from '../data/encounters';
import { BELFRY_CROSS_DECK_RAMP_ID } from '../engine/elevatedRamp';
import { spawnExtraBall } from '../engine/physics';
import { applyEnemyDamage, interruptOrStaggerEnemy } from '../engine/simulation/combatSkills';
import {
  BELFRY_CHRONO_STASIS_CHARGE_MULT,
  BELFRY_P1_ONE_ANCHOR_DR,
  BELFRY_P1_RESONANCE_SECONDS,
  BELFRY_P1_TWO_ANCHOR_DR,
  BELFRY_P2_HP_RATIO,
  BELFRY_P3_HP_RATIO,
  BELFRY_P3_WEAKPOINT_CRIT_MULT,
  BELFRY_P3_WEAKPOINT_SECONDS,
  BELFRY_PHASE_INVULN_SECONDS,
  createTableSimulation,
  getTableEnchantKind,
  handleBelfryWeakpointSensorHit,
  stepRoomFrame,
} from '../engine/tableSimulation';
import {
  completeStageRestAndAdvance,
  createInitialSaveWithStarter,
  enterSecretFinalTable,
  finishRunAsDefeatOrAbandon,
  resolveStageCleared,
  startNewRun,
  swapActiveRunLeader,
} from '../game/progression';

const IDLE_INPUT = { leftPressed: false, rightPressed: false, plungerHeld: false };

function makeTable5Sim(seed = 5050) {
  return createTableSimulation(640, seed, {
    mode: 'dungeon',
    tableNumber: 5,
    stage: 3,
    squadIds: ['ember_fox', 'bubble_otter', 'shroom_calf'],
    skillLevels: { ember_fox: 2, bubble_otter: 2, shroom_calf: 2 },
    relicIds: ['amber_fang', 'star_bell', 'honey_comb'],
    hp: 60,
    maxHp: 100,
    disableBreezeNudge: true,
  });
}

describe('Table 5 Shadow Belfry — 3-Phase Boss, Weakpoint Breach, Chrono-Stasis & Secret Prep', () => {
  it('enforces P1 -> P2 (66%) and P2 -> P3 (33%) phase HP-locks, 1.2s invuln, and phase escalation', () => {
    expect(STANDARD_TABLE_COUNT).toBe(4);
    expect(TOTAL_TABLE_COUNT).toBe(5);

    const sim = makeTable5Sim(5101);
    expect(sim.belfryBoss).not.toBeNull();
    expect(sim.belfryBoss!.phase).toBe(1);

    const boss = sim.enemies.find((e) => e.isBoss)!;
    expect(boss.creatureId).toBe('boss_clockwork_lord');
    expect(boss.maxHp).toBe(TABLE5_BOSS_MAX_HP);
    expect(boss.attackDamage).toBe(10);

    // Massive hit in P1 clamps strictly at 66% threshold and never skips P2
    const p2Floor = Math.round(boss.maxHp * BELFRY_P2_HP_RATIO);
    applyEnemyDamage(sim, boss, 99999, true, 'ballDirect');
    expect(boss.hp).toBe(p2Floor);
    expect(sim.belfryBoss!.phase).toBe(2);
    expect(sim.belfryBoss!.phaseInvulnTimer).toBeCloseTo(BELFRY_PHASE_INVULN_SECONDS, 2);

    // P1 anchors cleared; P2 lower guard + clockwork doll spawned
    expect(sim.enemies.some((e) => e.alive && e.creatureId === 'summon_belfry_anchor')).toBe(false);
    expect(sim.enemies.some((e) => e.alive && e.creatureId === 'summon_belfry_guard')).toBe(true);
    expect(sim.enemies.some((e) => e.alive && e.creatureId === 'summon_clockwork_doll')).toBe(true);

    // Damage during 1.2s phase invuln is ignored
    applyEnemyDamage(sim, boss, 500, false, 'ballDirect');
    expect(boss.hp).toBe(p2Floor);

    // Advance past 1.2s invuln, then deal massive hit -> clamps strictly at 33% into P3
    sim.belfryBoss!.phaseInvulnTimer = 0;
    const p3Floor = Math.round(boss.maxHp * BELFRY_P3_HP_RATIO);
    applyEnemyDamage(sim, boss, 99999, true, 'ballDirect');
    expect(boss.hp).toBe(p3Floor);
    expect(sim.belfryBoss!.phase).toBe(3);
    expect(boss.attackDamage).toBe(15);
    expect(sim.belfryBoss!.phaseInvulnTimer).toBeCloseTo(BELFRY_PHASE_INVULN_SECONDS, 2);
  });

  it('applies P1 dual anchor DR (35% -> 15% -> 0%) and triggers 12s Armor-Break Resonance when both anchors shatter', () => {
    const sim = makeTable5Sim(5102);
    const boss = sim.enemies.find((e) => e.isBoss)!;
    const anchors = sim.enemies.filter((e) => e.creatureId === 'summon_belfry_anchor');
    expect(anchors).toHaveLength(2);

    // 2 anchors alive -> 35% DR
    const hp0 = boss.hp;
    applyEnemyDamage(sim, boss, 200, false, 'ballDirect');
    expect(hp0 - boss.hp).toBe(Math.round(200 * (1 - BELFRY_P1_TWO_ANCHOR_DR)));

    // Shatter 1st anchor -> 15% DR
    applyEnemyDamage(sim, anchors[0]!, anchors[0]!.maxHp + 100, false, 'ballDirect');
    expect(anchors[0]!.alive).toBe(false);
    expect(sim.belfryBoss!.armorBreakResonanceTimer).toBe(0);

    const hp1 = boss.hp;
    applyEnemyDamage(sim, boss, 200, false, 'ballDirect');
    expect(hp1 - boss.hp).toBe(Math.round(200 * (1 - BELFRY_P1_ONE_ANCHOR_DR)));

    // Shatter 2nd anchor -> activates 12s Armor-Break Resonance with 0% DR
    applyEnemyDamage(sim, anchors[1]!, anchors[1]!.maxHp + 100, false, 'ballDirect');
    expect(anchors[1]!.alive).toBe(false);
    expect(sim.belfryBoss!.armorBreakResonanceTimer).toBeCloseTo(BELFRY_P1_RESONANCE_SECONDS, 2);

    const hp2 = boss.hp;
    applyEnemyDamage(sim, boss, 200, false, 'ballDirect');
    expect(hp2 - boss.hp).toBe(200);
  });

  it('opens 5s Weakpoint Breach on P3 Boss interrupt; real ball deals ballDirect crit & boards cross-deck wireform while ghost ball is ignored', () => {
    const sim = makeTable5Sim(5103);
    const boss = sim.enemies.find((e) => e.isBoss)!;

    // Fast-forward cleanly to Phase 3
    applyEnemyDamage(sim, boss, 99999, true, 'ballDirect');
    sim.belfryBoss!.phaseInvulnTimer = 0;
    applyEnemyDamage(sim, boss, 99999, true, 'ballDirect');
    sim.belfryBoss!.phaseInvulnTimer = 0;
    expect(sim.belfryBoss!.phase).toBe(3);

    // Interrupt P3 Boss in danger zone -> stuns 5s & opens 5s Weakpoint Breach
    boss.chargeProgress = 0.78;
    const broke = interruptOrStaggerEnemy(sim, boss, 0.25, true, false);
    expect(broke).toBe(true);
    expect(boss.broken).toBe(true);
    expect(boss.breakTimer).toBeGreaterThanOrEqual(BELFRY_P3_WEAKPOINT_SECONDS);
    expect(sim.belfryBoss!.weakpointTimer).toBeCloseTo(BELFRY_P3_WEAKPOINT_SECONDS, 2);
    expect(sim.belfryBoss!.weakpointCollider?.active).toBe(true);

    // Ghost ball MUST NOT trigger Weakpoint Breach
    const ghost = spawnExtraBall(sim.world, 166, 104, 0, -220, 0, { isGhost: true, ghostTtl: 8 });
    expect(ghost).not.toBeNull();
    const ghostTriggered = handleBelfryWeakpointSensorHit(sim, ghost!);
    expect(ghostTriggered).toBe(false);
    expect(sim.belfryBoss!.weakpointTimer).toBeGreaterThan(0);

    // Real main ball triggers Weakpoint Breach -> ballDirect 3.2x crit + boards Cross-Deck Belfry Wireform
    const mainBall = sim.world.ball;
    mainBall.inLaunchLane = false;
    mainBall.atPlungerRest = false;
    mainBall.elevation = 'playfield';
    mainBall.x = 166;
    mainBall.y = 104;
    const directBefore = sim.damageBySource.ballDirect;
    const bossHpBefore = boss.hp;

    const realTriggered = handleBelfryWeakpointSensorHit(sim, mainBall);
    expect(realTriggered).toBe(true);
    const expectedDmg = Math.round(sim.baseAtk * BELFRY_P3_WEAKPOINT_CRIT_MULT);
    expect(bossHpBefore - boss.hp).toBe(expectedDmg);
    expect(sim.damageBySource.ballDirect - directBefore).toBe(expectedDmg);
    expect(sim.belfryBoss!.weakpointTimer).toBe(0);
    expect(mainBall.elevation).toBe('elevated');
    expect(mainBall.rampRide?.rampId).toBe(BELFRY_CROSS_DECK_RAMP_ID);
    expect(mainBall.elevatedCrossDeck).toBe(true);

    // Stepping simulation glides the ball smoothly across y=640 down to the lower right inlane
    let sawMidDescentCamera = false;
    for (let f = 0; f < 180; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
      if (sim.camera.cameraY > 80 && sim.camera.cameraY < 560) {
        sawMidDescentCamera = true;
      }
      if (mainBall.elevation === 'playfield') break;
    }
    expect(sawMidDescentCamera).toBe(true);
    expect(mainBall.elevation).toBe('playfield');
    expect(mainBall.y).toBeGreaterThan(1050);
  });

  it('slows same-deck enemy charge by 0.65x during Chrono-Stasis enchantment and never deals cross-deck damage', () => {
    expect(getTableEnchantKind(5)).toBe('chrono-stasis');

    const simNormal = makeTable5Sim(5104);
    const simStasis = makeTable5Sim(5104);

    for (const s of [simNormal, simStasis]) {
      s.world.ball.inLaunchLane = false;
      s.world.ball.atPlungerRest = false;
      s.world.ball.x = 166;
      s.world.ball.y = 460;
      s.world.ball.vx = 0;
      s.world.ball.vy = 0;
      const bossIdx = s.enemies.findIndex((e) => e.isBoss);
      s.activeEnemyIndex = bossIdx;
    }

    simStasis.ballEnchantKind = 'chrono-stasis';
    simStasis.ballEnchantTimer = 10;

    // Step 12 frames (0.2s) with ball on upper deck
    for (let f = 0; f < 12; f += 1) {
      stepRoomFrame(simNormal, 1 / 60, IDLE_INPUT);
      stepRoomFrame(simStasis, 1 / 60, IDLE_INPUT);
    }

    const normalBoss = simNormal.enemies.find((e) => e.isBoss)!;
    const stasisBoss = simStasis.enemies.find((e) => e.isBoss)!;
    expect(normalBoss.chargeProgress).toBeGreaterThan(0);
    expect(stasisBoss.chargeProgress / normalBoss.chargeProgress).toBeCloseTo(
      BELFRY_CHRONO_STASIS_CHARGE_MULT,
      1,
    );

    // Triggering 3 direct hits on lower anchors during Chrono-Stasis never damages upper Boss
    const upperBoss = simStasis.enemies.find((e) => e.isBoss)!;
    const lowerAnchors = simStasis.enemies.filter((e) => e.deck === 'lower');
    const upperHpBefore = upperBoss.hp;
    for (let hit = 0; hit < 3; hit += 1) {
      simStasis.world.ball.x = lowerAnchors[0]!.x;
      simStasis.world.ball.y = lowerAnchors[0]!.y + lowerAnchors[0]!.radius + 4;
      simStasis.world.ball.vx = 0;
      simStasis.world.ball.vy = -620;
      lowerAnchors[0]!.hitCooldown = 0;
      stepRoomFrame(simStasis, 1 / 60, IDLE_INPUT);
    }
    expect(upperBoss.hp).toBe(upperHpBefore);
  });

  it('enforces Table 4 -> Table 5 secret prep rules (free swap, half-HP floor, no extra relic/upgrade) and Table 5 defeat/victory outcomes', () => {
    let save = createInitialSaveWithStarter('ember_fox');
    save = {
      ...save,
      meta: {
        ...save.meta,
        unlockedCreatures: ['ember_fox', 'bubble_otter', 'shroom_calf'],
        squad: ['ember_fox', 'bubble_otter', 'shroom_calf'],
      },
    };
    save = startNewRun(save, 9090);
    // Simulate reaching Table 4 Wave 3 with 3 relics and Lv.2 skills
    save = {
      ...save,
      activeRun: {
        ...save.activeRun!,
        tableNumber: 4,
        stage: 3,
        clearedTables: [1, 2, 3],
        relicIds: ['amber_fang', 'star_bell', 'honey_comb'],
        skillLevels: { ember_fox: 2, bubble_otter: 1, shroom_calf: 1 },
        maxHp: 110,
        hp: 30,
      },
    };

    // Clear Table 4 Boss at 30 HP (< halfFloor = roundToHalfHeart(55) = 55)
    save = resolveStageCleared(save, { endingHp: 30, capturedIds: [] });
    expect(save.activeRun!.awaitingSecretBossChoice).toBe(true);
    expect(save.meta.firstClearFloors).toContain(4);
    const coinsAfterT4 = save.meta.starCoins;

    // Free leader swap works directly on awaitingSecretBossChoice
    save = swapActiveRunLeader(save, 1);
    expect(save.activeRun!.squad[0]).toBe('bubble_otter');

    // Entering Table 5 raises 30 HP -> halfFloor (55, multiple of 5) with ZERO new relic or skill upgrade
    const halfFloor = getSecretBossHalfHpFloor(110);
    expect(halfFloor).toBe(55);
    expect(halfFloor % HP_PER_HALF_HEART).toBe(0);
    const enteredLowHp = enterSecretFinalTable(save);
    expect(enteredLowHp.activeRun!.tableNumber).toBe(5);
    expect(enteredLowHp.activeRun!.hp).toBe(halfFloor);
    expect(enteredLowHp.activeRun!.relicIds).toEqual(['amber_fang', 'star_bell', 'honey_comb']);
    expect(enteredLowHp.activeRun!.skillLevels).toEqual({
      ember_fox: 2,
      bubble_otter: 1,
      shroom_calf: 1,
    });

    // When ending Table 4 HP >= halfFloor (e.g. 85 HP), entering Table 5 preserves exact 85 HP
    const saveHighHp = {
      ...save,
      activeRun: { ...save.activeRun!, hp: 85 },
    };
    const enteredHighHp = enterSecretFinalTable(saveHighHp);
    expect(enteredHighHp.activeRun!.hp).toBe(85);

    // Table 5 Defeat preserves all Table 4 clear records & star coins with zero penalty
    const afterDefeat = finishRunAsDefeatOrAbandon(enteredLowHp);
    expect(afterDefeat.activeRun).toBeNull();
    expect(afterDefeat.meta.firstClearFloors).toContain(4);
    expect(afterDefeat.meta.starCoins).toBe(coinsAfterT4);
    expect(afterDefeat.meta.secretBossCleared).toBeUndefined();

    // Table 5 Victory records True Clear, keeps firstClearFloors strictly <= 4, and awards +50% bounty
    const runCoinsBeforeT5 = enteredLowHp.activeRun!.coinsEarned;
    const settledT5 = resolveStageCleared(enteredLowHp, { endingHp: 40, capturedIds: [] });
    expect(settledT5.meta.secretBossCleared).toBe(true);
    expect(settledT5.meta.trueClearCount).toBe(1);
    expect(settledT5.meta.firstClearFloors.every((f) => f <= STANDARD_TABLE_COUNT)).toBe(true);
    expect(settledT5.meta.starCoins).toBeGreaterThan(
      coinsAfterT4 + Math.round(runCoinsBeforeT5 * 0.5),
    );
    expect(settledT5.meta.candies.bubble_otter ?? 0).toBeGreaterThanOrEqual(2);

    const finalized = completeStageRestAndAdvance(settledT5, {
      chosenRelicId: null,
      campAction: null,
    });
    expect(finalized.runCompleted).toBe(true);
    expect(finalized.save.activeRun).toBeNull();
  });
});
