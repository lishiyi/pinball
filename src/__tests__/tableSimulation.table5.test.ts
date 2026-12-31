import { describe, expect, it } from 'vitest';
import {
  getSecretBossHalfHpFloor,
  HP_PER_HALF_HEART,
  STANDARD_TABLE_COUNT,
  TOTAL_TABLE_COUNT,
} from '../data/biomes';
import {
  TABLE5_BOSS_POS,
  TABLE5_BOSS_RADIUS,
  TABLE5_P1_ANCHOR_HP,
  TABLE5_PHASE_MAX_HP,
} from '../data/encounters';
import { spawnExtraBall } from '../engine/physics';
import { applyEnemyDamage, interruptOrStaggerEnemy } from '../engine/simulation/combatSkills';
import { handleTableColliderHit } from '../engine/simulation/tableColliderHandlers';
import {
  BELFRY_BUMPER_RESONANCE_ATK_MULT,
  BELFRY_BUMPER_RESONANCE_BOSS_STAGGER,
  BELFRY_BUMPER_RESONANCE_HITS_NORMAL,
  BELFRY_BUMPER_RESONANCE_HITS_P3,
  BELFRY_CHEST_COINS,
  BELFRY_CHEST_DIRECT_BUFF_SECONDS,
  BELFRY_CHRONO_STASIS_CHARGE_MULT,
  BELFRY_CHRONO_STASIS_DURATION,
  BELFRY_DROP_OVERFLOW_COINS,
  BELFRY_MAX_TOTAL_BALLS,
  BELFRY_P1_ONE_ANCHOR_DR,
  BELFRY_P1_RESONANCE_SECONDS,
  BELFRY_P1_TWO_ANCHOR_DR,
  BELFRY_P2_CURSE_DISPEL_STAGGER,
  BELFRY_P2_OVERCHARGE_BOSS_BOOST,
  BELFRY_P2_SAWTOOTH_CYCLE_SECONDS,
  BELFRY_P2_SAWTOOTH_INTERRUPT_STAGGER,
  BELFRY_P2_SAWTOOTH_POSITIONS,
  BELFRY_P2_SAWTOOTH_RADIUS,
  BELFRY_P2_SAWTOOTH_WARNING_SECONDS,
  BELFRY_P3_ECLIPSE_MAX_Y,
  BELFRY_P3_OBELISK_POSITIONS,
  BELFRY_P3_OBELISK_RADIUS,
  BELFRY_P3_RED_MOON_BUFF_SECONDS,
  BELFRY_P3_RED_MOON_COINS,
  BELFRY_P3_SAUCER_EJECT_ANGLES,
  BELFRY_P3_SAUCER_HOLD_SECONDS,
  BELFRY_P3_WEAKPOINT_CRIT_MULT,
  BELFRY_P3_WEAKPOINT_SECONDS,
  BELFRY_PHASE_CUTSCENE_SECONDS,
  BELFRY_PHASE_CUTSCENE_SKIP_LOCK,
  BELFRY_PHASE_INVULN_SECONDS,
  BELFRY_PHASE_RESUME_SLOWMO_SECONDS,
  BELFRY_ROLLOVER_ALL_LIT_COINS,
  BELFRY_ROLLOVER_ALL_LIT_STAGGER,
  BELFRY_WEAKPOINT_POS,
  countGhostBalls,
  countRealPrimaryBalls,
  createTableSimulation,
  fastForwardBelfryCutscene,
  getRoomHudSnapshot,
  getTableEnchantKind,
  handleBelfryBumperHit,
  handleBelfryPhaseFixtureHit,
  handleBelfryWeakpointSensorHit,
  setBelfryBossPhaseForDebug,
  spawnSealedDungeonChest,
  stepRoomFrame,
  tryTriggerBelfryP3DualBall,
  unsealDungeonChest,
} from '../engine/tableSimulation';
import {
  BALLISTA_GLOBAL_COOLDOWN_SECONDS,
  BALLISTA_MAX_AIM_SECONDS,
} from '../engine/upperBallista';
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

describe('Table 5 Shadow Belfry — Single-Screen 3-Bar Boss, High-Density Midfield & P3 Permanent Dual-Ball', () => {
  it('enables singleScreen mode, locks camera at y=640, and equips all 10 high-density midfield mechanisms', () => {
    expect(STANDARD_TABLE_COUNT).toBe(4);
    expect(TOTAL_TABLE_COUNT).toBe(5);

    const sim = makeTable5Sim(5100);
    expect(sim.singleScreen).toBe(true);
    expect(sim.layout.singleScreen).toBe(true);
    expect(sim.camera.cameraY).toBe(640);
    expect(sim.camera.activeDeck).toBe('lower');
    expect(sim.layout.elevatedRamps?.length ?? 0).toBe(0);
    expect(sim.layout.lockVault).toBeUndefined();
    expect(sim.layout.diverter).toBeUndefined();
    expect(sim.layout.campHole).toBeUndefined();
    expect(sim.layout.myceliumRing).toBeUndefined();
    expect(sim.layout.flippers.upperLeft).toBeUndefined();
    expect(sim.layout.flippers.upperRight).toBeUndefined();

    // High-density single-screen hardware present
    expect(sim.rollovers.length).toBe(3);
    expect(sim.spinners.length).toBe(2);
    expect(sim.layout.bumpers.length).toBe(3);
    expect(sim.pressurePlates.length).toBe(1);
    expect(sim.layout.upperBallista?.side).toBe('left');
    expect(sim.upperBallista?.sleeping).toBe(false);
    expect(sim.layout.upperSaucer).toBeDefined();
    expect(sim.layout.chestSafeSlots?.length).toBe(3);

    // Even if ball flies near top arch (y=685), camera stays locked at y=640
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = 166;
    sim.world.ball.y = 695;
    sim.world.ball.vy = -300;
    for (let f = 0; f < 10; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    }
    expect(sim.camera.cameraY).toBe(640);
    expect(sim.camera.activeDeck).toBe('lower');

    const hud = getRoomHudSnapshot(sim);
    expect(hud.singleScreen).toBe(true);
    expect(hud.offscreenObjectiveDeck).toBeNull();
    expect(hud.chargingEnemyOffscreen).toBe(false);
  });

  it('enforces 3 independent full-width HP bars (no overflow penetration, 1.2s invuln refill, only 3rd bar triggers True Clear)', () => {
    const sim = makeTable5Sim(5101);
    expect(sim.belfryBoss).not.toBeNull();
    expect(sim.belfryBoss!.phase).toBe(1);
    expect(sim.belfryBoss!.phaseMaxHp).toBe(TABLE5_PHASE_MAX_HP[0]);
    expect(sim.belfryBoss!.phaseHp).toBe(TABLE5_PHASE_MAX_HP[0]);

    const boss = sim.enemies.find((e) => e.isBoss)!;
    expect(boss.creatureId).toBe('boss_clockwork_lord');
    expect(boss.x).toBe(TABLE5_BOSS_POS.x);
    expect(boss.y).toBe(TABLE5_BOSS_POS.y);
    expect(boss.radius).toBe(TABLE5_BOSS_RADIUS);
    expect(boss.maxHp).toBe(TABLE5_PHASE_MAX_HP[0]);
    expect(boss.attackDamage).toBe(10);
    // Left-wall Execution Ballista is active immediately from Phase 1
    expect(sim.upperBallista?.sleeping).toBe(false);

    // Massive hit in P1 shatters bar 1 with ZERO overflow carry into bar 2
    applyEnemyDamage(sim, boss, 99999, true, 'ballDirect');
    expect(sim.status).toBe('playing');
    expect(boss.alive).toBe(true);
    expect(sim.belfryBoss!.phase).toBe(2);
    expect(sim.belfryBoss!.phaseMaxHp).toBe(TABLE5_PHASE_MAX_HP[1]);
    expect(sim.belfryBoss!.phaseHp).toBe(TABLE5_PHASE_MAX_HP[1]);
    expect(boss.hp).toBe(TABLE5_PHASE_MAX_HP[1]);
    expect(sim.belfryBoss!.phaseCutsceneTimer).toBeCloseTo(BELFRY_PHASE_CUTSCENE_SECONDS, 2);
    expect(sim.belfryBoss!.phaseInvulnTimer).toBeCloseTo(BELFRY_PHASE_INVULN_SECONDS, 2);
    expect(sim.belfryBoss!.phaseRefillProgress).toBe(0);
    expect(sim.enemies.some((e) => e.alive && e.creatureId === 'summon_belfry_anchor')).toBe(false);
    expect(sim.upperBallista?.sleeping).toBe(false);

    // Damage during cutscene & post-cutscene invuln is ignored
    applyEnemyDamage(sim, boss, 500, false, 'ballDirect');
    expect(boss.hp).toBe(TABLE5_PHASE_MAX_HP[1]);

    // Step past 2.0s cutscene -> HP bar is 100% refilled and stays filled during 0.3s post-cutscene invuln
    for (let f = 0; f < Math.ceil((BELFRY_PHASE_CUTSCENE_SECONDS + 0.05) * 60); f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    }
    expect(sim.belfryBoss!.phaseCutsceneTimer).toBe(0);
    expect(sim.belfryBoss!.phaseRefillProgress).toBe(1);
    expect(sim.belfryBoss!.phaseInvulnTimer).toBeGreaterThan(0);

    // Step past brief 0.3s landing invuln + slow-mo -> Boss becomes damageable and HP bar never re-empties
    for (let f = 0; f < 36; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    }
    expect(sim.belfryBoss!.phaseInvulnTimer).toBe(0);
    expect(sim.belfryBoss!.phaseRefillProgress).toBe(1);

    // Massive hit in P2 shatters bar 2 with ZERO overflow carry into bar 3
    applyEnemyDamage(sim, boss, 99999, true, 'ballDirect');
    expect(sim.status).toBe('playing');
    expect(boss.alive).toBe(true);
    expect(sim.belfryBoss!.phase).toBe(3);
    expect(sim.belfryBoss!.phaseMaxHp).toBe(TABLE5_PHASE_MAX_HP[2]);
    expect(sim.belfryBoss!.phaseHp).toBe(TABLE5_PHASE_MAX_HP[2]);
    expect(boss.hp).toBe(TABLE5_PHASE_MAX_HP[2]);
    expect(boss.attackDamage).toBe(15);
    expect(sim.belfryBoss!.phaseCutsceneTimer).toBeCloseTo(BELFRY_PHASE_CUTSCENE_SECONDS, 2);
    expect(sim.belfryBoss!.phaseInvulnTimer).toBeCloseTo(BELFRY_PHASE_INVULN_SECONDS, 2);

    // Shattering bar 3 defeats Boss and triggers True Ending victory
    sim.belfryBoss!.phaseCutsceneTimer = 0;
    sim.belfryBoss!.phaseInvulnTimer = 0;
    applyEnemyDamage(sim, boss, 99999, true, 'ballDirect');
    expect(boss.alive).toBe(false);
    expect(sim.status).toBe('victory');
  });

  it('applies P1 dual shield tower DR ladder (35% -> 18% -> 0%), triggers 10s Armor-Break Resonance & drops Echo Bumper', () => {
    const sim = makeTable5Sim(5102);
    const boss = sim.enemies.find((e) => e.isBoss)!;
    const anchors = sim.enemies.filter((e) => e.creatureId === 'summon_belfry_anchor');
    expect(anchors).toHaveLength(2);
    expect(anchors[0]!.maxHp).toBe(TABLE5_P1_ANCHOR_HP);

    // 2 shield towers alive -> 35% DR
    const hp0 = boss.hp;
    applyEnemyDamage(sim, boss, 200, false, 'ballDirect');
    expect(hp0 - boss.hp).toBe(Math.round(200 * (1 - BELFRY_P1_TWO_ANCHOR_DR)));

    // Shatter 1st shield tower -> 18% DR + Echo Bumper dropped
    applyEnemyDamage(sim, anchors[0]!, anchors[0]!.maxHp + 100, false, 'ballDirect');
    expect(anchors[0]!.alive).toBe(false);
    expect(sim.belfryBoss!.armorBreakResonanceTimer).toBe(0);

    const hp1 = boss.hp;
    applyEnemyDamage(sim, boss, 200, false, 'ballDirect');
    expect(hp1 - boss.hp).toBe(Math.round(200 * (1 - BELFRY_P1_ONE_ANCHOR_DR)));

    // Shatter 2nd shield tower -> 10.0s Armor-Break Resonance (0% DR) & Echo Bumper present (<= 2 cap)
    applyEnemyDamage(sim, anchors[1]!, anchors[1]!.maxHp + 100, false, 'ballDirect');
    expect(anchors[1]!.alive).toBe(false);
    expect(sim.belfryBoss!.armorBreakResonanceTimer).toBeCloseTo(BELFRY_P1_RESONANCE_SECONDS, 2);
    expect(sim.echoBumpers.length).toBeGreaterThanOrEqual(1);
    expect(sim.echoBumpers.length).toBeLessThanOrEqual(2);

    const hp2 = boss.hp;
    applyEnemyDamage(sim, boss, 200, false, 'ballDirect');
    expect(hp2 - boss.hp).toBe(200);
  });

  it('activates left Sweeping Ballista from P1 (1.8s timeout & 10s cooldown), right Clockwork Saucer, and P2 Dual Shadow Gears', () => {
    const sim = makeTable5Sim(5103);
    const boss = sim.enemies.find((e) => e.isBoss)!;

    // P1: Left Sweeping Ballista is active immediately at (32, 796), auto-fires at 1.8s, enters 10s CD
    expect(sim.upperBallista?.sleeping).toBe(false);
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    const bDef = sim.layout.upperBallista!;
    ball.x = bDef.pos.x;
    ball.y = bDef.pos.y;
    ball.vx = 0;
    ball.vy = 0;
    ball.ballistaCooldown = 0;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.upperBallista!.capturedBallId).toBe(ball.id);

    const frames = Math.ceil((BALLISTA_MAX_AIM_SECONDS + 0.15) * 60);
    for (let f = 0; f < frames; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
      if (sim.upperBallista!.firedCount > 0) break;
    }
    expect(sim.upperBallista!.firedCount).toBe(1);
    expect(sim.upperBallista!.capturedBallId).toBeNull();
    expect(sim.upperBallista!.globalCooldown).toBeGreaterThan(
      BALLISTA_GLOBAL_COOLDOWN_SECONDS - 0.5,
    );

    // P1: Right Clockwork Saucer captures ball for 0.38s, fires 2 tableMechanic arcs & spawns 2 PickupMotes
    const sDef = sim.layout.upperSaucer!;
    const mechBefore = sim.damageBySource.tableMechanic;
    const motesBefore = sim.pickupMotes.length;
    ball.x = sDef.pos.x;
    ball.y = sDef.pos.y;
    ball.vx = 0;
    ball.vy = 0;
    ball.saucerCooldown = 0;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.upperSaucer!.capturedBallId).toBe(ball.id);
    for (let f = 0; f < 35; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
      if (sim.upperSaucer!.triggerCount > 0) break;
    }
    expect(sim.upperSaucer!.triggerCount).toBe(1);
    expect(sim.damageBySource.tableMechanic).toBeGreaterThan(mechBefore);
    expect(sim.pickupMotes.length).toBeGreaterThanOrEqual(motesBefore + 2);

    // Advance cleanly to Phase 2 -> Dual Shadow Gears tangential vortex active
    applyEnemyDamage(sim, boss, 99999, true, 'ballDirect');
    sim.belfryBoss!.phaseCutsceneTimer = 0;
    sim.belfryBoss!.phaseInvulnTimer = 0;
    expect(sim.belfryBoss!.phase).toBe(2);
    expect(BELFRY_P2_CURSE_DISPEL_STAGGER).toBe(0.25);

    const gear = sim.layout.belfryGears![0]!;
    ball.x = gear.x + 20;
    ball.y = gear.y;
    ball.vx = 0;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(Math.abs(ball.vx) + Math.abs(ball.vy)).toBeGreaterThan(0);
  });

  it('releases permanent coexisting real 2nd ball on P3 interrupt/breach (cap 2), with 0-HP drain on 1st drop & -10 HP on last drop', () => {
    const sim = makeTable5Sim(5104);
    const boss = sim.enemies.find((e) => e.isBoss)!;

    // Fast-forward cleanly to Phase 3
    applyEnemyDamage(sim, boss, 99999, true, 'ballDirect');
    sim.belfryBoss!.phaseCutsceneTimer = 0;
    sim.belfryBoss!.phaseInvulnTimer = 0;
    applyEnemyDamage(sim, boss, 99999, true, 'ballDirect');
    sim.belfryBoss!.phaseCutsceneTimer = 0;
    sim.belfryBoss!.phaseInvulnTimer = 0;
    expect(sim.belfryBoss!.phase).toBe(3);

    // Put primary ball cleanly on playfield
    const mainBall = sim.world.ball;
    mainBall.inLaunchLane = false;
    mainBall.atPlungerRest = false;
    mainBall.x = 166;
    mainBall.y = 1040;
    mainBall.vx = 0;
    mainBall.vy = -200;
    expect(countRealPrimaryBalls(sim)).toBe(1);

    // Interrupt P3 Boss -> stuns 5s, opens 5s rear Weakpoint Breach at (166, 722), AND releases permanent real 2nd ball!
    boss.chargeProgress = 0.78;
    const broke = interruptOrStaggerEnemy(sim, boss, 0.25, true, false);
    expect(broke).toBe(true);
    expect(boss.broken).toBe(true);
    expect(boss.breakTimer).toBeGreaterThanOrEqual(BELFRY_P3_WEAKPOINT_SECONDS);
    expect(sim.belfryBoss!.weakpointTimer).toBeCloseTo(BELFRY_P3_WEAKPOINT_SECONDS, 2);
    expect(sim.belfryBoss!.weakpointCollider?.active).toBe(true);
    expect(countRealPrimaryBalls(sim)).toBe(2);
    expect(sim.world.balls.every((b) => !b.isGhost && !b.isWizardBall)).toBe(true);

    // Real ball hitting Weakpoint Breach at (166, 722) while already at 2 real balls:
    // deals 3.2x ballDirect crit, NEVER spawns a 3rd ball, grants 3.5s Red Moon buff & +6 coins
    mainBall.x = BELFRY_WEAKPOINT_POS.x;
    mainBall.y = BELFRY_WEAKPOINT_POS.y;
    const directBefore = sim.damageBySource.ballDirect;
    const bossHpBefore = boss.hp;
    const coinsBefore = sim.coinBySource.mechanic;

    const hitOk = handleBelfryWeakpointSensorHit(sim, mainBall);
    expect(hitOk).toBe(true);
    const expectedDmg = Math.round(sim.baseAtk * BELFRY_P3_WEAKPOINT_CRIT_MULT);
    expect(bossHpBefore - boss.hp).toBe(expectedDmg);
    expect(sim.damageBySource.ballDirect - directBefore).toBe(expectedDmg);
    expect(countRealPrimaryBalls(sim)).toBe(2);
    expect(sim.world.balls.length).toBe(2);
    expect(sim.belfryBoss!.p3RedMoonBuffTimer).toBeCloseTo(BELFRY_P3_RED_MOON_BUFF_SECONDS, 2);
    expect(sim.coinBySource.mechanic - coinsBefore).toBe(BELFRY_P3_RED_MOON_COINS);

    // Ghost ball cannot trigger weakpoint if reopened
    sim.belfryBoss!.weakpointTimer = 3.0;
    const ghostSim = makeTable5Sim(5105);
    const ghostBoss = ghostSim.enemies.find((e) => e.isBoss)!;
    applyEnemyDamage(ghostSim, ghostBoss, 99999, true, 'ballDirect');
    ghostSim.belfryBoss!.phaseCutsceneTimer = 0;
    ghostSim.belfryBoss!.phaseInvulnTimer = 0;
    applyEnemyDamage(ghostSim, ghostBoss, 99999, true, 'ballDirect');
    ghostSim.belfryBoss!.phaseCutsceneTimer = 0;
    ghostSim.belfryBoss!.phaseInvulnTimer = 0;
    ghostSim.belfryBoss!.weakpointTimer = 4.0;
    const ghost = spawnExtraBall(ghostSim.world, 166, 722, 0, -220, 0, {
      isGhost: true,
      ghostTtl: 8,
    });
    expect(ghost).not.toBeNull();
    expect(handleBelfryWeakpointSensorHit(ghostSim, ghost!)).toBe(false);

    // Permanent dual-ball drain rules:
    // Dropping 1 of 2 real balls -> ZERO HP penalty, 1 real ball remains
    const hpBeforeDrop = sim.hp;
    sim.world.balls[1]!.y = sim.layout.worldHeight + 40;
    sim.world.balls[1]!.vy = 400;
    sim.world.balls[0]!.y = 920;
    sim.world.balls[0]!.vy = -100;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.hp).toBe(hpBeforeDrop);
    expect(countRealPrimaryBalls(sim)).toBe(1);

    // Dropping the sole remaining real ball -> standard -10 HP penalty
    sim.freeDrainSavesLeft = 0;
    sim.world.ball.bubbleShieldTimer = 0;
    sim.world.ball.y = sim.layout.worldHeight + 40;
    sim.world.ball.vy = 400;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.hp).toBe(hpBeforeDrop - 10);

    // Triggering P3 dual-ball when back to 1 ball works again cleanly
    sim.world.ball.respawnTimer = 0;
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.y = 1000;
    expect(tryTriggerBelfryP3DualBall(sim, 'breach')).toBe(true);
    expect(countRealPrimaryBalls(sim)).toBe(2);
  });

  it('applies 8s Chrono-Stasis slowing Boss charge by 40% (0.60x rate) on single-screen Table 5', () => {
    expect(getTableEnchantKind(5)).toBe('chrono-stasis');
    expect(BELFRY_CHRONO_STASIS_DURATION).toBe(8.0);

    const simNormal = makeTable5Sim(5106);
    const simStasis = makeTable5Sim(5106);

    for (const s of [simNormal, simStasis]) {
      s.world.ball.inLaunchLane = false;
      s.world.ball.atPlungerRest = false;
      s.world.ball.x = 166;
      s.world.ball.y = 1020;
      s.world.ball.vx = 0;
      s.world.ball.vy = 0;
      const bossIdx = s.enemies.findIndex((e) => e.isBoss);
      s.activeEnemyIndex = bossIdx;
    }

    simStasis.ballEnchantKind = 'chrono-stasis';
    simStasis.ballEnchantTimer = BELFRY_CHRONO_STASIS_DURATION;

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

  it('triggers 3-bumper Clockwork Resonance every 5 hits in P1/P2 and every 4 hits + Red Moon bolt in P3', () => {
    const sim = makeTable5Sim(5107);
    const boss = sim.enemies.find((e) => e.isBoss)!;
    const bLeft = sim.layout.bumpers[0]!;
    boss.chargeProgress = 0.5;
    const mechBefore = sim.damageBySource.tableMechanic;

    for (let i = 0; i < BELFRY_BUMPER_RESONANCE_HITS_NORMAL - 1; i += 1) {
      expect(handleBelfryBumperHit(sim, bLeft.x, bLeft.y)).toBe(false);
    }
    expect(sim.belfryBoss!.bumperResonanceHits).toBe(BELFRY_BUMPER_RESONANCE_HITS_NORMAL - 1);

    // 5th hit triggers 120u wave (0.85x baseAtk tableMechanic) & shaves Boss charge by 0.12
    expect(handleBelfryBumperHit(sim, bLeft.x, bLeft.y)).toBe(true);
    expect(sim.belfryBoss!.bumperResonanceHits).toBe(0);
    expect(sim.belfryBoss!.bumperResonanceTriggers).toBe(1);
    expect(boss.chargeProgress).toBeCloseTo(0.5 - BELFRY_BUMPER_RESONANCE_BOSS_STAGGER, 2);
    expect(sim.damageBySource.tableMechanic - mechBefore).toBeGreaterThanOrEqual(
      Math.round(sim.baseAtk * BELFRY_BUMPER_RESONANCE_ATK_MULT * 0.5),
    );

    // Phase 3 drops resonance threshold to 4 hits and launches extra curved Red Moon bolt to Boss
    applyEnemyDamage(sim, boss, 99999, true, 'ballDirect');
    sim.belfryBoss!.phaseCutsceneTimer = 0;
    sim.belfryBoss!.phaseInvulnTimer = 0;
    applyEnemyDamage(sim, boss, 99999, true, 'ballDirect');
    sim.belfryBoss!.phaseCutsceneTimer = 0;
    sim.belfryBoss!.phaseInvulnTimer = 0;
    expect(sim.belfryBoss!.phase).toBe(3);

    const p3MechBefore = sim.damageBySource.tableMechanic;
    const p3ArcsBefore = sim.arcProjectiles.length;
    for (let i = 0; i < BELFRY_BUMPER_RESONANCE_HITS_P3 - 1; i += 1) {
      expect(handleBelfryBumperHit(sim, bLeft.x, bLeft.y)).toBe(false);
    }
    expect(handleBelfryBumperHit(sim, bLeft.x, bLeft.y)).toBe(true);
    expect(sim.arcProjectiles.length).toBeGreaterThan(p3ArcsBefore);
    expect(sim.damageBySource.tableMechanic).toBeGreaterThan(p3MechBefore);
  });

  it('triggers Clockwork Rescue on left 3 physical drop targets and 8s Chrono-Stasis on right 3 standup targets (auto-extinguishing after 8s)', () => {
    const sim = makeTable5Sim(5108);
    const leftTargets = sim.dropTargets.filter((t) => t.bank === 'left');
    const rightTargets = sim.dropTargets.filter((t) => t.bank === 'right');
    expect(leftTargets).toHaveLength(3);
    expect(rightTargets).toHaveLength(3);

    // Put main ball on playfield & unarm left kickback to verify relight
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = 166;
    sim.world.ball.y = 950;
    sim.kickbacks[0]!.state.armed = false;
    sim.kickbacks[0]!.state.relightCooldown = 0;
    sim.guardPost!.update(99);
    expect(sim.guardPost!.isActive()).toBe(false);

    // Hit all 3 left physical drop targets
    for (let i = 0; i < leftTargets.length; i += 1) {
      const t = leftTargets[i]!;
      const col = t.getColliders()[0]!;
      const triggered = t.onBallInteract({
        colliderId: col.id,
        ballId: sim.world.ball.id,
        ballX: sim.world.ball.x,
        ballY: sim.world.ball.y,
        impactSpeed: 400,
        normalX: 1,
        normalY: 0,
      });
      expect(triggered).toBe(true);
      if (i < 2) {
        expect(col.active).toBe(false); // physically dropped
      }
      handleTableColliderHit({
        sim,
        collider: col,
        impactSpeed: 400,
        nx: 1,
        ny: 0,
        hitBall: sim.world.ball,
        hitDeck: 'lower',
        mech: t,
        triggered,
        wasRolloverLit: false,
        wasTargetLit: false,
        preTargetMech: t,
      });
    }

    // All 3 dropped -> 9s guard post raised, kickback relit, 10s ghost ball spawned, targets re-raised
    expect(sim.guardPost!.isActive()).toBe(true);
    expect(sim.kickbacks[0]!.state.armed).toBe(true);
    expect(countGhostBalls(sim)).toBe(1);
    expect(sim.world.balls.length).toBe(2);
    expect(leftTargets.every((t) => !t.isLit() && t.getColliders()[0]!.active)).toBe(true);

    // Trigger left drop bank again while ghost ball is active -> overflow fallback (+8 coins + 3s buff, ghost stays <= 1)
    const coinsBefore = sim.coinBySource.mechanic;
    for (const t of leftTargets) {
      t.update(0.3);
      const col = t.getColliders()[0]!;
      const triggered = t.onBallInteract({
        colliderId: col.id,
        ballId: sim.world.ball.id,
        ballX: sim.world.ball.x,
        ballY: sim.world.ball.y,
        impactSpeed: 400,
        normalX: 1,
        normalY: 0,
      });
      expect(triggered).toBe(true);
      handleTableColliderHit({
        sim,
        collider: col,
        impactSpeed: 400,
        nx: 1,
        ny: 0,
        hitBall: sim.world.ball,
        hitDeck: 'lower',
        mech: t,
        triggered,
        wasRolloverLit: false,
        wasTargetLit: false,
        preTargetMech: t,
      });
    }
    expect(countGhostBalls(sim)).toBe(1);
    expect(sim.coinBySource.mechanic - coinsBefore).toBe(BELFRY_DROP_OVERFLOW_COINS);
    expect(sim.belfryBoss!.clockworkDirectBuffTimer).toBeGreaterThan(0);

    // Right 3 Chrono Standup Targets -> all 3 lit activates 8s Chrono-Stasis and auto-extinguishes when timer ends
    for (const t of rightTargets) {
      const col = t.getColliders()[0]!;
      const triggered = t.onBallInteract({
        colliderId: col.id,
        ballId: sim.world.ball.id,
        ballX: sim.world.ball.x,
        ballY: sim.world.ball.y,
        impactSpeed: 400,
        normalX: -1,
        normalY: 0,
      });
      handleTableColliderHit({
        sim,
        collider: col,
        impactSpeed: 400,
        nx: -1,
        ny: 0,
        hitBall: sim.world.ball,
        hitDeck: 'lower',
        mech: t,
        triggered,
        wasRolloverLit: false,
        wasTargetLit: false,
        preTargetMech: t,
      });
    }
    expect(sim.ballEnchantKind).toBe('chrono-stasis');
    expect(sim.ballEnchantTimer).toBeCloseTo(BELFRY_CHRONO_STASIS_DURATION, 2);
    expect(rightTargets.every((t) => t.isLit())).toBe(true);

    // Expire Chrono-Stasis -> right standups automatically extinguish for next cycle
    sim.ballEnchantTimer = 0.01;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.ballEnchantTimer).toBe(0);
    expect(rightTargets.every((t) => !t.isLit())).toBe(true);
  });

  it('enforces Clockwork Chest anti-ball-overlap spawning, unseal rewards, <=3 global ball cap with P3 dual-ball, and top 3 rollover Boss stagger', () => {
    const sim = makeTable5Sim(5109);
    const boss = sim.enemies.find((e) => e.isBoss)!;

    // Anti-ball-overlap check: placing a ball on slot 0 forces chest onto an open slot
    const slots = sim.layout.chestSafeSlots!;
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = slots[0]!.x;
    sim.world.ball.y = slots[0]!.y;
    const chest = spawnSealedDungeonChest(sim);
    expect(chest).not.toBeNull();
    expect(Math.hypot(chest!.x - sim.world.ball.x, chest!.y - sim.world.ball.y)).toBeGreaterThan(
      sim.world.ball.radius + chest!.radius + 8,
    );

    // Advance to Phase 3 and spawn 2 permanent real balls
    applyEnemyDamage(sim, boss, 99999, true, 'ballDirect');
    sim.belfryBoss!.phaseCutsceneTimer = 0;
    sim.belfryBoss!.phaseInvulnTimer = 0;
    applyEnemyDamage(sim, boss, 99999, true, 'ballDirect');
    sim.belfryBoss!.phaseCutsceneTimer = 0;
    sim.belfryBoss!.phaseInvulnTimer = 0;
    expect(tryTriggerBelfryP3DualBall(sim, 'interrupt')).toBe(true);
    expect(countRealPrimaryBalls(sim)).toBe(2);

    // Unseal Clockwork Chest -> +12 coins, 2 motes, 6s +20% direct buff, 10s ghost ball (total = 3 <= cap!)
    const coinsBefore = sim.coinBySource.mechanic;
    const motesBefore = sim.pickupMotes.length;
    unsealDungeonChest(sim, chest!.x, chest!.y);
    expect(sim.coinBySource.mechanic - coinsBefore).toBe(BELFRY_CHEST_COINS);
    expect(sim.pickupMotes.length).toBeGreaterThanOrEqual(motesBefore + 2);
    expect(sim.belfryBoss!.clockworkDirectBuffTimer).toBeCloseTo(
      BELFRY_CHEST_DIRECT_BUFF_SECONDS,
      2,
    );
    expect(sim.world.balls.length).toBe(BELFRY_MAX_TOTAL_BALLS);
    expect(countRealPrimaryBalls(sim)).toBe(2);
    expect(countGhostBalls(sim)).toBe(1);

    // Another unseal while at 3 balls NEVER exceeds 3 balls
    unsealDungeonChest(sim, slots[1]!.x, slots[1]!.y);
    expect(sim.world.balls.length).toBeLessThanOrEqual(BELFRY_MAX_TOTAL_BALLS);

    // Top 3 clock rollovers all-lit -> shaves Boss 0.15 charge, +3 combo, +4 coins, resets lamps
    boss.chargeProgress = 0.6;
    const comboBefore = sim.combo;
    const rollCoinsBefore = sim.coinBySource.mechanic;
    for (const r of sim.rollovers) {
      const col = r.getColliders()[0]!;
      const triggered = r.onBallInteract({
        colliderId: col.id,
        ballId: sim.world.ball.id,
        ballX: sim.world.ball.x,
        ballY: sim.world.ball.y,
        impactSpeed: 300,
        normalX: 0,
        normalY: 1,
      });
      handleTableColliderHit({
        sim,
        collider: col,
        impactSpeed: 300,
        nx: 0,
        ny: 1,
        hitBall: sim.world.ball,
        hitDeck: 'lower',
        mech: r,
        triggered,
        wasRolloverLit: false,
        wasTargetLit: false,
        preTargetMech: undefined,
      });
    }
    expect(boss.chargeProgress).toBeCloseTo(0.6 - BELFRY_ROLLOVER_ALL_LIT_STAGGER, 2);
    expect(sim.combo - comboBefore).toBeGreaterThanOrEqual(3);
    expect(sim.coinBySource.mechanic - rollCoinsBefore).toBe(BELFRY_ROLLOVER_ALL_LIT_COINS);
    expect(sim.rollovers.every((r) => !r.isLit())).toBe(true);
  });

  it('destroys/raises phase fixtures with >=35u clearances, enforces P2 sawtooth overcharge & P3 eclipse/divider rules, and restores cleanly on P1 debug jump', () => {
    const sim = makeTable5Sim(5110);
    const boss = sim.enemies.find((e) => e.isBoss)!;
    const centerBumper = sim.mechanics.find((m) => m.id === 'bumper-belfry-center')!;
    const topDividers = sim.layout.walls.filter((w) => w.id.startsWith('top-lane-divider-'));
    const topCaps = sim.layout.postCaps.filter((c) => c.id.startsWith('top-lane-cap-'));

    // P1 baseline: all 3 bumpers & top dividers active, zero dynamic phase fixtures
    expect(centerBumper.getVisualState().active).toBe(true);
    expect(topDividers.every((w) => w.active !== false)).toBe(true);
    expect(topCaps.every((c) => c.active !== false)).toBe(true);
    expect(sim.belfryBoss!.phaseFixtures).toHaveLength(0);

    // P1 -> P2: destroys center bumper, spawns 2 sawtooth posts at (70,968)/(262,968) with >=35u clearance
    applyEnemyDamage(sim, boss, 99999, true, 'ballDirect');
    sim.belfryBoss!.phaseCutsceneTimer = 0;
    sim.belfryBoss!.phaseInvulnTimer = 0;
    sim.belfryBoss!.phaseResumeSlowMoTimer = 0;
    expect(sim.belfryBoss!.phase).toBe(2);
    expect(centerBumper.getVisualState().active).toBe(false);
    expect(sim.belfryBoss!.phaseFixtures).toHaveLength(2);
    expect(sim.belfryBoss!.phaseFixtures.every((f) => f.kind === 'sawtooth_post')).toBe(true);
    expect(sim.belfryBoss!.destroyedFixtures.some((d) => d.id === 'bumper-belfry-center')).toBe(
      true,
    );

    // Verify >= 35u edge-to-edge clearance against side bumpers & chest slots
    const sideBumpers = sim.layout.bumpers.filter((b) => b.id !== 'bumper-belfry-center');
    for (const def of BELFRY_P2_SAWTOOTH_POSITIONS) {
      for (const b of sideBumpers) {
        const gap = Math.hypot(def.x - b.x, def.y - b.y) - BELFRY_P2_SAWTOOTH_RADIUS - b.radius;
        expect(gap).toBeGreaterThanOrEqual(35);
      }
      for (const slot of sim.layout.chestSafeSlots ?? []) {
        const gap = Math.hypot(def.x - slot.x, def.y - slot.y) - BELFRY_P2_SAWTOOTH_RADIUS - 15;
        expect(gap).toBeGreaterThanOrEqual(35);
      }
    }

    // P2 Sawtooth cycle 1 lights ONLY the left post; uninterrupted spawns curse & boosts Boss charge
    boss.chargeProgress = 0.2;
    sim.belfryBoss!.p2SawtoothCycleTimer = 0.05;
    for (let f = 0; f < 5; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    }
    expect(sim.belfryBoss!.phaseFixtures[0]!.overchargeActive).toBe(true);
    expect(sim.belfryBoss!.phaseFixtures[0]!.overchargeTimer).toBeGreaterThan(
      BELFRY_P2_SAWTOOTH_WARNING_SECONDS - 0.15,
    );
    expect(sim.belfryBoss!.phaseFixtures[1]!.overchargeActive).toBe(false);
    for (let f = 0; f < Math.ceil((BELFRY_P2_SAWTOOTH_WARNING_SECONDS + 0.2) * 60); f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    }
    expect(sim.belfryBoss!.p2SawtoothOverchargeCount).toBe(1);
    expect(sim.enemies.some((e) => e.alive && e.creatureId === 'summon_belfry_guard')).toBe(false);
    expect(boss.chargeProgress).toBeCloseTo(0.2 + BELFRY_P2_OVERCHARGE_BOSS_BOOST, 2);

    // P2 Sawtooth cycle 2 alternates to light ONLY the right post; hitting the unlit left post does NOT interrupt
    sim.belfryBoss!.p2SawtoothCycleTimer = 0.01;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.belfryBoss!.phaseFixtures[0]!.overchargeActive).toBe(false);
    expect(sim.belfryBoss!.phaseFixtures[1]!.overchargeActive).toBe(true);
    const bossHpBefore = boss.hp;
    boss.chargeProgress = 0.5;
    const unlitHitOk = handleBelfryPhaseFixtureHit(
      sim,
      sim.belfryBoss!.phaseFixtures[0]!.id,
      sim.world.ball,
    );
    expect(unlitHitOk).toBe(true);
    expect(sim.belfryBoss!.phaseFixtures[1]!.overchargeActive).toBe(true);
    expect(sim.belfryBoss!.p2SawtoothInterruptCount).toBe(0);
    expect(boss.chargeProgress).toBeCloseTo(0.5, 2);

    // Hitting the lit right post interrupts pulse (-4% stagger, zero free direct damage)
    const hitOk = handleBelfryPhaseFixtureHit(
      sim,
      sim.belfryBoss!.phaseFixtures[1]!.id,
      sim.world.ball,
    );
    expect(hitOk).toBe(true);
    expect(boss.hp).toBe(bossHpBefore);
    expect(boss.chargeProgress).toBeCloseTo(0.5 - BELFRY_P2_SAWTOOTH_INTERRUPT_STAGGER, 2);
    expect(sim.belfryBoss!.p2SawtoothInterruptCount).toBe(1);
    expect(sim.belfryBoss!.phaseFixtures.every((f) => !f.overchargeActive)).toBe(true);
    expect(sim.belfryBoss!.p2SawtoothCycleTimer).toBeCloseTo(BELFRY_P2_SAWTOOTH_CYCLE_SECONDS, 2);

    // Cycle 3 alternates back to the left post
    sim.belfryBoss!.p2SawtoothCycleTimer = 0.01;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.belfryBoss!.phaseFixtures[0]!.overchargeActive).toBe(true);
    expect(sim.belfryBoss!.phaseFixtures[1]!.overchargeActive).toBe(false);

    // P2 -> P3: destroys sawtooth posts & top dividers/caps, mutates saucer (0.22s hold, midfield angles), raises 2 Astral Obelisks
    applyEnemyDamage(sim, boss, 99999, true, 'ballDirect');
    sim.belfryBoss!.phaseCutsceneTimer = 0;
    sim.belfryBoss!.phaseInvulnTimer = 0;
    expect(sim.belfryBoss!.phase).toBe(3);
    expect(topDividers.every((w) => w.active === false)).toBe(true);
    expect(topCaps.every((c) => c.active === false)).toBe(true);
    expect(sim.belfryBoss!.p3AltarOvercharged).toBe(true);
    expect(sim.upperSaucer?.holdSecondsOverride).toBe(BELFRY_P3_SAUCER_HOLD_SECONDS);
    expect(sim.upperSaucer?.ejectAnglesOverride).toEqual(BELFRY_P3_SAUCER_EJECT_ANGLES);
    expect(sim.belfryBoss!.phaseFixtures).toHaveLength(2);
    expect(sim.belfryBoss!.phaseFixtures.every((f) => f.kind === 'astral_obelisk')).toBe(true);
    for (const def of BELFRY_P3_OBELISK_POSITIONS) {
      const bossGap =
        Math.hypot(def.x - TABLE5_BOSS_POS.x, def.y - TABLE5_BOSS_POS.y) -
        BELFRY_P3_OBELISK_RADIUS -
        TABLE5_BOSS_RADIUS;
      expect(bossGap).toBeGreaterThanOrEqual(35);
    }

    // P3 Eclipse force: active only at y < 970 and strictly never adds downward vy toward flipper drain
    boss.chargeProgress = 0.8;
    sim.belfryBoss!.p3EclipseSqueezeIntensity = 1;
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = 120;
    ball.y = 850;
    ball.vx = 0;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(Math.abs(ball.vx)).toBeGreaterThan(0);

    // Below y = BELFRY_P3_ECLIPSE_MAX_Y: eclipse applies zero swirl (ball at y=1020)
    const lowerSim = makeTable5Sim(5111);
    setBelfryBossPhaseForDebug(lowerSim, 3, false);
    lowerSim.belfryBoss!.phaseInvulnTimer = 0;
    lowerSim.belfryBoss!.p3EclipseSqueezeIntensity = 1;
    const lowerBoss = lowerSim.enemies.find((e) => e.isBoss)!;
    lowerBoss.chargeProgress = 0.8;
    const lb = lowerSim.world.ball;
    lb.inLaunchLane = false;
    lb.atPlungerRest = false;
    lb.x = 166;
    lb.y = BELFRY_P3_ECLIPSE_MAX_Y + 40;
    lb.vx = 0;
    lb.vy = 0;
    stepRoomFrame(lowerSim, 1 / 60, IDLE_INPUT);
    // Only normal gravity acts on ball; eclipse never adds horizontal pull below y=970
    expect(Math.abs(lb.vx)).toBeLessThan(1);

    // Debug jump back to P1 restores center bumper, top dividers, post caps, saucer defaults, and clears dynamic fixtures
    expect(setBelfryBossPhaseForDebug(sim, 1)).toBe(true);
    expect(sim.belfryBoss!.phase).toBe(1);
    expect(centerBumper.getVisualState().active).toBe(true);
    expect(topDividers.every((w) => w.active === true)).toBe(true);
    expect(topCaps.every((c) => c.active === true)).toBe(true);
    expect(sim.belfryBoss!.p3AltarOvercharged).toBe(false);
    expect(sim.upperSaucer?.holdSecondsOverride).toBeNull();
    expect(sim.upperSaucer?.ejectAnglesOverride).toBeNull();
    expect(sim.belfryBoss!.phaseFixtures).toHaveLength(0);
    expect(sim.belfryBoss!.destroyedFixtures).toHaveLength(0);
  });

  it('freezes physics & shield timers during 2.0s cutscene, enforces rising-edge fast-forward after 0.35s, and resumes with 0.3s slow-mo (no vy clamp)', () => {
    const sim = makeTable5Sim(5112);
    const boss = sim.enemies.find((e) => e.isBoss)!;
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = 166;
    ball.y = 1090;
    ball.vx = 40;
    ball.vy = 420;

    // Hold left flipper down BEFORE bar break to verify continuous hold never triggers fast-forward
    stepRoomFrame(sim, 1 / 60, { leftPressed: true, rightPressed: false, plungerHeld: false });

    applyEnemyDamage(sim, boss, 99999, true, 'ballDirect');
    const state = sim.belfryBoss!;
    expect(state.phaseCutsceneTimer).toBeCloseTo(BELFRY_PHASE_CUTSCENE_SECONDS, 2);
    expect(state.phaseResumeSlowMoTimer).toBeCloseTo(BELFRY_PHASE_RESUME_SLOWMO_SECONDS, 2);

    const frozenX = ball.x;
    const frozenY = ball.y;
    const frozenVy = ball.vy;
    const frozenShield = ball.bubbleShieldTimer;

    // Before 0.35s lock: fastForward is rejected, physics stays completely frozen, shield does not drain
    expect(fastForwardBelfryCutscene(sim)).toBe(false);
    for (let f = 0; f < 15; f += 1) {
      const steps = stepRoomFrame(sim, 1 / 60, {
        leftPressed: true,
        rightPressed: false,
        plungerHeld: false,
      });
      expect(steps).toBe(0);
    }
    expect(ball.x).toBe(frozenX);
    expect(ball.y).toBe(frozenY);
    expect(ball.vy).toBe(frozenVy);
    expect(ball.bubbleShieldTimer).toBe(frozenShield);
    expect(state.phaseCutsceneFastForwarded).toBe(false);

    // Step past 0.35s lock while STILL holding left flipper -> still NOT fast-forwarded (rising edge only!)
    for (let f = 0; f < Math.ceil(BELFRY_PHASE_CUTSCENE_SKIP_LOCK * 60); f += 1) {
      stepRoomFrame(sim, 1 / 60, { leftPressed: true, rightPressed: false, plungerHeld: false });
    }
    expect(state.phaseCutsceneFastForwarded).toBe(false);

    // Fresh rising edge on right flipper triggers 3.5x fast-forward cleanly
    stepRoomFrame(sim, 1 / 60, { leftPressed: true, rightPressed: true, plungerHeld: false });
    expect(state.phaseCutsceneFastForwarded).toBe(true);

    // Fast-forward finishes quickly (< 35 frames)
    for (let f = 0; f < 35; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
      if (state.phaseCutsceneTimer === 0) break;
    }
    expect(state.phaseCutsceneTimer).toBe(0);
    expect(state.phaseRefillProgress).toBe(1);
    expect(state.phaseResumeSlowMoTimer).toBeCloseTo(BELFRY_PHASE_RESUME_SLOWMO_SECONDS, 2);

    // First post-cutscene frame runs in ease-in slow-motion (fewer substeps than normal 8) and does NOT clamp vy
    const slowSteps = stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(slowSteps).toBeGreaterThan(0);
    expect(slowSteps).toBeLessThan(8);
    expect(ball.vy).toBeGreaterThan(360);
  });

  it('skips P1 armor-break event and echo bumper when 2nd anchor backlash triggers P1->P2 transition', () => {
    const sim = makeTable5Sim(5920);
    const boss = sim.enemies.find((e) => e.isBoss)!;
    const anchors = sim.enemies.filter((e) => e.alive && e.creatureId === 'summon_belfry_anchor');
    expect(anchors).toHaveLength(2);

    // Defeat 1st anchor normally
    applyEnemyDamage(sim, anchors[0]!, anchors[0]!.maxHp + 100, true, 'ballDirect');
    expect(sim.belfryBoss!.phase).toBe(1);

    // Clear pre-existing echo bumpers and flush earlier events
    sim.echoBumpers.length = 0;
    sim.eventBus.flush();

    // Bring Boss P1 HP low enough that the 2nd anchor's backlash empties P1 HP
    boss.hp = 1;
    sim.belfryBoss!.phaseHp = 1;

    const events: string[] = [];
    sim.eventBus.subscribe((evt) => {
      events.push(evt.kind);
    });

    // Defeat 2nd anchor -> backlash triggers P1->P2 cutscene
    applyEnemyDamage(sim, anchors[1]!, anchors[1]!.maxHp + 100, true, 'ballDirect');
    sim.eventBus.flush();

    expect(sim.belfryBoss!.phase).toBe(2);
    expect(sim.belfryBoss!.phaseCutsceneTimer).toBeCloseTo(BELFRY_PHASE_CUTSCENE_SECONDS, 2);
    expect(sim.belfryBoss!.armorBreakResonanceTimer).toBe(0);
    expect(sim.echoBumpers).toHaveLength(0);
    expect(events).toContain('belfry-phase-change');
    expect(events).not.toContain('belfry-armor-break');
    expect(events.filter((t) => t === 'guard-post-up')).toHaveLength(1);
  });
});
