import { describe, expect, it } from 'vitest';
import {
  CHEST_BONUS_COINS,
  HP_PER_HALF_HEART,
  WAVE_CLEAR_HEAL_HP,
  WAVE_TRANSITION_DURATION,
} from '../data/biomes';
import { RANK_ENERGY_REWARDS } from '../engine/rankSystem';
import {
  addTableRankEnergy,
  createTableSimulation,
  resetRoomBall,
  stepRoomFrame,
  triggerSquadSkill,
} from '../engine/tableSimulation';

const IDLE = { leftPressed: false, rightPressed: false, plungerHeld: false };

describe('TableSimulation: mercy protection, continuous 3-wave combat, and same-deck invariants', () => {
  it('prevents combo_bolt follow-up shots from piercing first-capture mercy protection via mercyInvulnTimer', () => {
    const sim = createTableSimulation(640, 9201, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['bubble_otter', 'ember_fox'], // ember_fox in support slot 1 => combo_bolt
      unlockedCreatureIds: ['bubble_otter', 'ember_fox'],
      disableBreezeNudge: true,
    });

    const wild = sim.enemies.find(
      (e) => e.alive && e.capturable && !sim.unlockedSet.has(e.creatureId),
    )!;
    expect(wild).toBeDefined();
    // Put combo_bolt 1 combo away from firing so the colliding hit's addCombo triggers combo_bolt immediately
    const boltSupport = sim.supportPassives.find((p) => p.kind === 'combo_bolt')!;
    boltSupport.comboAccumulator = boltSupport.triggerEvery - 1;

    // Make enemy low enough that combo_bolt triggers mercy-break (leaving 1 HP)
    wild.hp = 5;
    // Ensure wild is the priority enemy for combo_bolt
    for (const e of sim.enemies) {
      if (e.id !== wild.id) {
        e.alive = false;
        e.collider.active = false;
      }
    }

    let mercyCount = 0;
    let defeatCount = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'mercy-break' && ev.targetId === wild.id) mercyCount += 1;
      if (ev.kind === 'enemy-defeated' && ev.targetId === wild.id) defeatCount += 1;
    });

    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = wild.x - wild.radius - ball.radius + 3;
    ball.y = wild.y;
    ball.vx = 540;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(mercyCount).toBe(1);
    expect(defeatCount).toBe(0);
    expect(wild.alive).toBe(true);
    expect(wild.hp).toBe(1);
    expect(wild.mercyInvulnTimer).toBeGreaterThan(0.5);

    // After mercy invulnerability window expires, a follow-up hit can finish the enemy
    for (let f = 0; f < 60; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
    }
    expect(wild.mercyInvulnTimer).toBe(0);
    wild.hitCooldown = 0;
    ball.x = wild.x - wild.radius - ball.radius + 3;
    ball.y = wild.y;
    ball.vx = 540;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(defeatCount).toBe(1);
    expect(wild.alive).toBe(false);
  });

  it('never defeats a Stage-2 chest mimic twice when combo_bolt kills it during ball collision', () => {
    const sim = createTableSimulation(640, 9202, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 2,
      squadIds: ['bubble_otter', 'ember_fox'],
      unlockedCreatureIds: ['bubble_otter', 'ember_fox'],
      disableBreezeNudge: true,
    });

    const chest = sim.enemies.find((e) => e.alive && e.isChest)!;
    expect(chest).toBeDefined();
    for (const e of sim.enemies) {
      if (e.id !== chest.id) {
        e.alive = false;
        e.collider.active = false;
      }
    }

    const boltSupport = sim.supportPassives.find((p) => p.kind === 'combo_bolt')!;
    boltSupport.comboAccumulator = boltSupport.triggerEvery - 1;
    chest.hp = 5;

    let defeatCount = 0;
    let chestBrokenCount = 0;
    let multiballCount = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'enemy-defeated' && ev.targetId === chest.id) defeatCount += 1;
      if (ev.kind === 'chest-opened' && ev.targetId === chest.id) chestBrokenCount += 1;
      if (ev.kind === 'multiball-start') multiballCount += 1;
    });

    const rankBefore = sim.rankEnergy;
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = chest.x - chest.radius - ball.radius + 3;
    ball.y = chest.y;
    ball.vx = 520;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(defeatCount).toBe(1);
    expect(chestBrokenCount).toBe(1);
    expect(multiballCount).toBe(1);
    expect(sim.chestBonusCoins).toBe(CHEST_BONUS_COINS);
    expect(sim.rankEnergy - rankBefore).toBe(RANK_ENERGY_REWARDS.eliteOrChest);
  });

  it('accumulates fractional Rank energy so small spinner ticks preserve support rank bonuses', () => {
    const sim = createTableSimulation(640, 9203, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox', 'clover_cat'], // clover_cat Lv.1 => +22% rank energy boost
    });
    expect(sim.supportRankMult).toBeCloseTo(1.22, 4);

    // 50 single-point spinner ticks * 1.22 = 61 exact energy (previously rounded to 50)
    for (let i = 0; i < 50; i += 1) {
      addTableRankEnergy(sim, 1);
    }
    expect(sim.rankEnergy).toBe(61);
  });

  it('respawns an unopened Sealed Dungeon Chest after resetRoomBall without duplicating an opened chest', () => {
    const sim = createTableSimulation(640, 9204, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });
    for (let f = 0; f < 190; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
    }
    expect(sim.dungeonChest).not.toBeNull();
    expect(sim.dungeonChestSpawnedThisStage).toBe(true);

    // Reset while unopened -> clears current chest and allows respawn on next step
    resetRoomBall(sim);
    expect(sim.dungeonChest).toBeNull();
    expect(sim.dungeonChestSpawnedThisStage).toBe(false);
    stepRoomFrame(sim, 1 / 60, IDLE);
    expect(sim.dungeonChest).not.toBeNull();
    expect(sim.dungeonChestSpawnedThisStage).toBe(true);

    // Open chest via final lock hit, then reset -> must NOT spawn a second chest in the same stage
    const chest = sim.dungeonChest!;
    chest.locks = 1;
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = chest.x - chest.radius - ball.radius + 3;
    ball.y = chest.y;
    ball.vx = 420;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);
    expect(sim.dungeonChest).toBeNull();
    resetRoomBall(sim);
    expect(sim.dungeonChestSpawnedThisStage).toBe(true);
    stepRoomFrame(sim, 1 / 60, IDLE);
    expect(sim.dungeonChest).toBeNull();
  });

  it('runs continuous 3-wave combat (Wave 1 -> Wave 2 -> Wave 3 Boss) without pausing ball physics, preserves combo, pushes overlapping balls safely, and only wins after Wave 3', () => {
    const sim = createTableSimulation(640, 9301, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
      hp: 70,
      maxHp: 100,
      disableBreezeNudge: true,
    });
    expect(sim.waveIndex).toBe(0);
    expect(sim.continuousWaves).toBe(true);

    // Seed active ball, combo, a CurseTile, and an EchoBumper that will overlap Wave 2 spawn
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = 166;
    ball.y = 480;
    ball.vx = 120;
    ball.vy = -80;
    sim.combo = 6;
    const curseCollider = {
      kind: 'circle' as const,
      id: 'curse-test-1',
      tag: 'curse-tile' as const,
      x: 166,
      y: 920,
      radius: 26,
      restitution: 0.85,
      isSensor: true,
      active: true,
    };
    const curseTile = {
      id: 'curse-test-1',
      x: 166,
      y: 920,
      radius: 26,
      deck: 'lower' as const,
      casterId: sim.enemies[0]!.id,
      ttl: 8,
      maxTtl: 8,
      dispelled: false,
      collider: curseCollider,
    };
    sim.world.dynamicColliders.push(curseCollider);
    sim.curseTiles.push(curseTile);
    sim.curseTileById.set(curseTile.id, curseTile);

    // Clear all Wave 1 enemies -> triggers 1.8s wave transition (NOT victory!)
    for (const e of sim.enemies) {
      e.hp = 1;
    }
    sim.camera.activeDeck = 'lower';
    sim.ultCooldownTimer = 0;
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    triggerSquadSkill(sim, 0);
    sim.camera.activeDeck = 'upper';
    sim.ultCooldownTimer = 0;
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    triggerSquadSkill(sim, 0);
    sim.ultHitstopTimer = 0;
    sim.eventBus.flush();

    expect(sim.status).toBe('playing');
    expect(sim.waveIndex).toBe(0);
    expect(sim.waveTransitionTimer).toBeCloseTo(WAVE_TRANSITION_DURATION, 3);
    expect(sim.waveBannerText).toContain('第 1 波清除');
    expect(sim.curseTiles.length).toBe(0);
    expect(sim.hp).toBe(70 + WAVE_CLEAR_HEAL_HP);
    expect(sim.hp % HP_PER_HALF_HEART).toBe(0);
    expect(sim.pendingWaveSpawns.length).toBeGreaterThan(0);

    // Place ball right on top of the first pending Wave 2 spawn AND an overlapping EchoBumper
    const firstSpawn = sim.pendingWaveSpawns[0]!;
    const overlapEchoCollider = {
      kind: 'circle' as const,
      id: 'echo-overlap-test',
      tag: 'echo-bumper' as const,
      x: firstSpawn.x,
      y: firstSpawn.y,
      radius: 16,
      restitution: 1.05,
      active: true,
    };
    const overlapEcho = {
      id: 'echo-overlap-test',
      x: firstSpawn.x,
      y: firstSpawn.y,
      radius: 16,
      maxHits: 3,
      hits: 0,
      ttl: 12,
      maxTtl: 12,
      hitCooldown: 0,
      pulse: 0,
      collider: overlapEchoCollider,
    };
    sim.world.dynamicColliders.push(overlapEchoCollider);
    sim.echoBumpers.push(overlapEcho);
    sim.echoBumperById.set(overlapEcho.id, overlapEcho);

    // Step across the 1.8s transition while verifying ball continues moving & combo does not decay
    const comboBefore = sim.combo;
    for (let f = 0; f < 107; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
    }
    expect(sim.combo).toBeGreaterThanOrEqual(comboBefore);
    expect(sim.waveTransitionTimer).toBeGreaterThan(0);

    // Move ball directly onto firstSpawn right before transition finishes to test anti-crush push-out
    ball.x = firstSpawn.x;
    ball.y = firstSpawn.y;
    ball.vx = 0;
    ball.vy = 0;
    for (let f = 0; f < 4; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    // Wave 2 is now live; ball pushed safely outside spawned enemy radius; overlapping echo bumper pruned
    expect(sim.waveIndex).toBe(1);
    expect(sim.stage).toBe(2);
    expect(sim.status).toBe('playing');
    expect(sim.echoBumpers.find((eb) => eb.id === 'echo-overlap-test')).toBeUndefined();
    const spawnedWave2 = sim.enemies.find(
      (e) => e.alive && Math.abs(e.x - firstSpawn.x) < 1 && Math.abs(e.y - firstSpawn.y) < 1,
    )!;
    expect(spawnedWave2).toBeDefined();
    expect(Number.isFinite(ball.x)).toBe(true);
    expect(Number.isFinite(ball.y)).toBe(true);
    expect(Math.hypot(ball.x - spawnedWave2.x, ball.y - spawnedWave2.y)).toBeGreaterThanOrEqual(
      spawnedWave2.radius + ball.radius + 5,
    );

    // Clear all Wave 2 enemies -> transitions to Wave 3 Boss (still playing, NOT victory!)
    for (const e of sim.enemies) {
      e.hp = 1;
    }
    sim.camera.activeDeck = 'lower';
    sim.ultCooldownTimer = 0;
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    triggerSquadSkill(sim, 0);
    sim.camera.activeDeck = 'upper';
    sim.ultCooldownTimer = 0;
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    triggerSquadSkill(sim, 0);
    sim.ultHitstopTimer = 0;
    expect(sim.status).toBe('playing');
    expect(sim.waveTransitionTimer).toBeGreaterThan(0);

    for (let f = 0; f < 115; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(sim.waveIndex).toBe(2);
    expect(sim.stage).toBe(3);
    expect(sim.enemies.some((e) => e.alive && e.isBoss)).toBe(true);
    expect(sim.status).toBe('playing');

    // Clear Wave 3 Boss -> NOW table completes with victory!
    const boss = sim.enemies.find((e) => e.alive && e.isBoss)!;
    boss.hp = 1;
    sim.camera.activeDeck = boss.deck;
    sim.ultCooldownTimer = 0;
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    expect(triggerSquadSkill(sim, 0)).toBe(true);
    expect(sim.status).toBe('victory');
    expect(sim.wavesCleared).toBe(3);
    expect(sim.waveCoinsEarned).toBeGreaterThan(0);
  });

  it('blocks offensive manual ultimate on empty lower deck without spending energy or hurting upper enemies', () => {
    const sim = createTableSimulation(640, 9302, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3, // Stage 3 Boss & summon are strictly on upper deck; lower deck has 0 enemies
      squadIds: ['ember_fox'],
    });
    const upperEnemies = sim.enemies.filter((e) => e.alive && e.deck === 'upper');
    expect(upperEnemies.length).toBeGreaterThan(0);
    expect(sim.enemies.some((e) => e.alive && e.deck === 'lower')).toBe(false);

    const upperHpBefore = upperEnemies.map((e) => e.hp);
    const leader = sim.squad[0]!;
    leader.energy = leader.maxEnergy;
    sim.energy = 100;
    sim.camera.activeDeck = 'lower';

    let blockedEvents = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'skill-blocked') blockedEvents += 1;
    });

    // Attempting manual cast on empty lower deck must be blocked with 0 energy cost, 0 cooldown, and 0 upper damage
    expect(triggerSquadSkill(sim, 0)).toBe(false);
    sim.eventBus.flush();
    expect(blockedEvents).toBe(1);
    expect(leader.energy).toBe(leader.maxEnergy);
    expect(sim.energy).toBe(100);
    expect(sim.ultCooldownTimer).toBe(0);
    expect(upperEnemies.map((e) => e.hp)).toEqual(upperHpBefore);
  });

  it('guarantees zero cross-deck damage across center ring, echo burst, cross-shot, passives, pressure plate, and Table 2 Crystal Prism', () => {
    // 1. Lower-deck mechanics with 0 lower enemies & alive upper enemies (Table 1 Stage 3)
    const sim = createTableSimulation(640, 9303, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['ember_fox', 'leaf_hedgehog', 'spark_owl'],
      disableBreezeNudge: true,
    });
    const simPassives = createTableSimulation(640, 9304, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['bubble_otter', 'ember_fox', 'crystal_crab'], // combo_bolt + mech_synergy
      disableBreezeNudge: true,
    });

    const upperBefore = sim.enemies.map((e) => e.hp);
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    // 1a. Lower-deck Mycelium Ring 3 passes -> triggers Upward Boost (+4 fallback energy, guardPost, railBoostTimer) & 0 upper damage
    const ringVis = sim.myceliumRing!.getVisualState();
    sim.squad[0]!.energy = 0;
    for (let pass = 0; pass < 3; pass += 1) {
      ball.x = ringVis.x;
      ball.y = ringVis.y;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
      if (pass < 2) {
        for (let f = 0; f < 40; f += 1) {
          ball.x = 166;
          ball.y = 1020;
          ball.vx = 0;
          ball.vy = 0;
          stepRoomFrame(sim, 1 / 60, IDLE);
          sim.eventBus.flush();
        }
      }
    }
    expect(sim.enemies.map((e) => e.hp)).toEqual(upperBefore);
    expect(sim.squad[0]!.energy).toBeGreaterThanOrEqual(4);
    expect(sim.guardPost?.isActive()).toBe(true);
    expect(sim.railBoostTimer).toBeGreaterThan(0);

    // 1b. Lower-deck EchoBumper 3rd-hit burst -> 0 upper damage, grants +2 hit + 4 fallback energy & +2 coins
    const coinsBeforeEcho = sim.chestBonusCoins;
    sim.squad[0]!.energy = 0;
    const lowerEchoCollider = {
      kind: 'circle' as const,
      id: 'echo-lower-burst',
      tag: 'echo-bumper' as const,
      x: 166,
      y: 960,
      radius: 16,
      restitution: 1.05,
      active: true,
    };
    const lowerEcho = {
      id: 'echo-lower-burst',
      x: 166,
      y: 960,
      radius: 16,
      maxHits: 3,
      hits: 2,
      ttl: 10,
      maxTtl: 10,
      hitCooldown: 0,
      pulse: 0,
      collider: lowerEchoCollider,
    };
    sim.world.dynamicColliders.push(lowerEchoCollider);
    sim.echoBumpers.push(lowerEcho);
    sim.echoBumperById.set(lowerEcho.id, lowerEcho);
    ball.x = 166;
    ball.y = 960 + 16 + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -420;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(sim.enemies.map((e) => e.hp)).toEqual(upperBefore);
    expect(sim.chestBonusCoins).toBeGreaterThanOrEqual(coinsBeforeEcho + 2);
    expect(sim.squad[0]!.energy).toBeCloseTo(6, 2);

    // 1c. Lower-deck Cross-Shot hit on center-pad -> 0 upper damage, grants +4 ring + 4 fallback energy & +2 coins
    // Wait out myceliumRing's 0.6s re-entry cooldown after 1a
    for (let f = 0; f < 40; f += 1) {
      ball.x = 166;
      ball.y = 1020;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
    }
    const coinsBeforeCross = sim.chestBonusCoins;
    sim.squad[0]!.energy = 0;
    sim.comboShotTarget = {
      target: 'center-pad',
      timer: 5,
      maxTimer: 8,
      chainCount: 0,
    };
    ball.x = ringVis.x;
    ball.y = ringVis.y;
    ball.vx = 0;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(sim.enemies.map((e) => e.hp)).toEqual(upperBefore);
    expect(sim.chestBonusCoins).toBeGreaterThanOrEqual(coinsBeforeCross + 2);
    expect(sim.squad[0]!.energy).toBeGreaterThanOrEqual(8);
    expect(sim.squad[0]!.energy).toBeLessThanOrEqual(12);

    // 1d. Lower-deck Pressure Plate -> 0 upper damage
    const lowerPlate = sim.pressurePlates.find((p) => p.getVisualState().y > 640);
    if (lowerPlate) {
      const plateVis = lowerPlate.getVisualState();
      ball.x = plateVis.x;
      ball.y = plateVis.y;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(sim.enemies.map((e) => e.hp)).toEqual(upperBefore);

    // 1e. Lower-deck combo_bolt & mech_synergy support passives -> 0 upper damage
    const upperPassivesBefore = simPassives.enemies.map((e) => e.hp);
    const boltSupport = simPassives.supportPassives.find((p) => p.kind === 'combo_bolt');
    const mechSupport = simPassives.supportPassives.find((p) => p.kind === 'mech_synergy');
    if (boltSupport) boltSupport.comboAccumulator = boltSupport.triggerEvery - 1;
    if (mechSupport) mechSupport.cooldownTimer = 0;
    const lowerTarget = simPassives.dropTargets.find((t) => t.getVisualState().y > 640)!;
    const ltVis = lowerTarget.getVisualState();
    const bp = simPassives.world.ball;
    bp.inLaunchLane = false;
    bp.atPlungerRest = false;
    bp.x = ltVis.x + (ltVis.x < 166 ? 10 : -10);
    bp.y = ltVis.y;
    bp.vx = ltVis.x < 166 ? -400 : 400;
    bp.vy = 0;
    stepRoomFrame(simPassives, 1 / 60, IDLE);
    simPassives.eventBus.flush();
    expect(simPassives.enemies.map((e) => e.hp)).toEqual(upperPassivesBefore);

    // 2. Table 2 Crystal Resonance Prism (upper deck): 0 damage to lower enemies when upper deck is empty
    const sim2 = createTableSimulation(640, 9305, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
      disableBreezeNudge: true,
    });
    for (const e of sim2.enemies) {
      if (e.deck === 'upper') {
        e.alive = false;
        e.hp = 0;
        e.collider.active = false;
      }
    }
    const lowerEnemies2 = sim2.enemies.filter((e) => e.alive && e.deck === 'lower');
    expect(lowerEnemies2.length).toBeGreaterThan(0);
    const lowerHpBefore2 = lowerEnemies2.map((e) => e.hp);
    const prismVis = sim2.prismTurret!.getVisualState();
    const b2 = sim2.world.ball;
    b2.inLaunchLane = false;
    b2.atPlungerRest = false;
    b2.x = prismVis.x;
    b2.y = prismVis.y + prismVis.radius + b2.radius - 3;
    b2.vx = 0;
    b2.vy = -500;
    stepRoomFrame(sim2, 1 / 60, IDLE);
    sim2.eventBus.flush();

    expect(lowerEnemies2.map((e) => e.hp)).toEqual(lowerHpBefore2);
    expect(sim2.resonanceWaves.length).toBeGreaterThan(0);
  });
});
