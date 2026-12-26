import { describe, expect, it } from 'vitest';
import {
  CAMP_HOLE_HEAL_HP,
  CHEST_BONUS_COINS,
  CHEST_SHIELD_SECONDS,
  DRAIN_DAMAGE_HP,
  HP_PER_HALF_HEART,
  WAVE_CLEAR_HEAL_HP,
  WAVE_TRANSITION_DURATION,
} from '../data/biomes';
import {
  CREATURES,
  MECH_SYNERGY_COOLDOWN_SECONDS,
  MECH_SYNERGY_EMPTY_DECK_ENERGY,
} from '../data/creatures';
import { buildTableStageEncounter } from '../data/encounters';
import {
  BALL_MULT_HARD_CAP,
  BASE_BREAK_MULTIPLIER,
  CombatPipeline,
  SKILL_MULT_HARD_CAP,
} from '../engine/combatPipeline';
import { spawnExtraBall } from '../engine/physics';
import {
  MAX_ACTIVE_BALLS,
  MULTIBALL_SHIELD_SECONDS,
  RANK_ENERGY_REWARDS,
  RANK_GOLDEN_BUMPER_KICK_MULT,
  RANK_THRESHOLDS,
} from '../engine/rankSystem';
import {
  addTableRankEnergy,
  clearDynamicAftermath,
  createTableSimulation,
  DANGER_CHARGE_THRESHOLD,
  getRoomHudSnapshot,
  resetRoomBall,
  spawnSealedDungeonChest,
  stepRoomFrame,
  triggerCrystalPrismResonance,
  triggerMultiball,
  triggerSquadSkill,
  ULT_BOSS_CHARGE_CUT,
  unsealDungeonChest,
} from '../engine/tableSimulation';

const IDLE = { leftPressed: false, rightPressed: false, plungerHeld: false };

describe('M2.5b 3-stage Table 1 mechanics, capped damage, camp hole, chest, Boss, and cross-deck cues', () => {
  it('enforces M2.5-spec §3.1 capped ball (5.0x) and independent skill (3.5x) multipliers', () => {
    const pipe = new CombatPipeline(['amber_wax', 'star_clover', 'break_hammer']);
    // Extreme stacked modifiers must be hard-capped at 5.0x for ball hits
    pipe.registerModifier({
      id: 'test-huge',
      priority: 100,
      modifyDamageMult: (m) => m * 20,
    });

    const ballHit = pipe.computeDamage({
      baseAtk: 20,
      impactSpeed: 1500,
      attackerElement: 'fire',
      defenderElement: 'leaf',
      combo: 30,
      isBroken: true,
    });
    expect(ballHit.breakMult).toBeCloseTo(BASE_BREAK_MULTIPLIER + 0.25, 5);
    expect(ballHit.damage).toBe(Math.round(20 * BALL_MULT_HARD_CAP));

    // Skill powerMult (e.g. 3.6x at Lv.4) sits outside the 3.5x multiplier cap
    const skillHit = pipe.computeDamage({
      baseAtk: 20,
      impactSpeed: 1000,
      attackerElement: 'fire',
      defenderElement: 'leaf',
      combo: 30,
      isBroken: true,
      isSkill: true,
      skillPowerMult: 3.6,
    });
    expect(skillHit.damage).toBe(Math.round(20 * 3.6 * SKILL_MULT_HARD_CAP));
  });

  it('interrupts & breaks charging enemy in last 30% red danger window via skill or direct hit', () => {
    const sim = createTableSimulation(640, 2026, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 2,
      squadIds: ['ember_fox'],
      unlockedCreatureIds: ['ember_fox'],
    });

    const target = sim.enemies[0]!;
    target.chargeProgress = DANGER_CHARGE_THRESHOLD + 0.08;
    sim.camera.activeDeck = target.deck;
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;

    // Triggering squad skill interrupts danger-window enemy immediately
    expect(triggerSquadSkill(sim, 0)).toBe(true);
    expect(target.broken).toBe(true);
    expect(target.chargeProgress).toBe(0);
  });

  it('heals +10 HP (1❤) once per stage in warm camp hole, then dims & instant-ejects with +5 energy only', () => {
    const sim = createTableSimulation(640, 3100, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      hp: 60,
      maxHp: 100,
    });
    expect(CAMP_HOLE_HEAL_HP).toBe(10);
    const hole = sim.layout.campHole!;
    const ball = sim.world.ball;

    // First entry -> holds 0.4s, heals +10 HP (1❤), dims hole
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = hole.x;
    ball.y = hole.y;
    ball.vx = 0;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);

    expect(sim.campHoleHealedThisStage).toBe(true);
    expect(sim.hp).toBe(60 + CAMP_HOLE_HEAL_HP);
    expect(ball.campHoldTimer).toBeGreaterThan(0);
    expect(sim.world.campHoleInstantEject).toBe(true);

    // Wait out hold & cooldown
    for (let f = 0; f < 160; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
    }

    // Second entry in same stage -> instant eject (campHoldTimer === 0), NO repeat HP heal, +energy only
    const hpBeforeRepeat = sim.hp;
    sim.squad[0]!.energy = 0;
    const energyBeforeRepeat = sim.squad[0]!.energy;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.respawnTimer = 0;
    ball.campHoleCooldown = 0;
    ball.x = hole.x;
    ball.y = hole.y;
    ball.vx = 0;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);

    expect(sim.hp).toBe(hpBeforeRepeat);
    expect(ball.campHoldTimer).toBe(0);
    expect(sim.squad[0]!.energy).toBeGreaterThan(energyBeforeRepeat);
  });

  it('awards Stage 2 chest bonus coins + 8s shield and clears Stage 3 summons immediately when Boss falls', () => {
    // Stage 2 Chest
    const s2 = createTableSimulation(640, 4444, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 2,
      squadIds: ['ember_fox'],
    });
    const chest = s2.enemies.find((e) => e.isChest)!;
    expect(chest).toBeDefined();
    chest.hp = 1;
    s2.camera.activeDeck = chest.deck;
    s2.squad[0]!.energy = s2.squad[0]!.maxEnergy;
    triggerSquadSkill(s2, 0);

    expect(chest.alive).toBe(false);
    expect(s2.chestBonusCoins).toBe(CHEST_BONUS_COINS);
    expect(s2.world.ball.bubbleShieldTimer).toBeGreaterThanOrEqual(CHEST_SHIELD_SECONDS);

    // Stage 3 Boss defeat clears remaining summons immediately
    const s3 = createTableSimulation(640, 5555, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['ember_fox'],
    });
    expect(s3.enemies.length).toBeGreaterThanOrEqual(2);
    const boss = s3.enemies.find((e) => e.isBoss)!;
    boss.hp = 1;
    s3.camera.activeDeck = boss.deck;
    s3.squad[0]!.energy = s3.squad[0]!.maxEnergy;
    triggerSquadSkill(s3, 0);

    expect(boss.alive).toBe(false);
    expect(s3.enemies.every((e) => !e.alive)).toBe(true);
    expect(s3.status).toBe('victory');
  });

  it('pauses off-deck enemy charging when ball is on lower deck (15s frozen, 0 damage), then resumes and attacks when ball returns to upper deck', () => {
    const sim = createTableSimulation(640, 6666, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3, // Stage 3 starts with Boss + upper summon only (zero lower-deck enemies)
      hp: 100,
      maxHp: 100,
    });
    const boss = sim.enemies[0]!;
    boss.chargeProgress = 0.45;
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    // Keep ball on lower deck (y = 950) for 15 continuous seconds -> upper enemies must remain frozen
    for (let f = 0; f < 900; f += 1) {
      ball.x = 166;
      ball.y = 950;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    expect(boss.chargeProgress).toBeCloseTo(0.45, 5);
    expect(sim.hp).toBe(100);
    expect(sim.damageTaken).toBe(0);

    const lowerHud = getRoomHudSnapshot(sim);
    expect(lowerHud.activeDeck).toBe('lower');
    expect(lowerHud.chargingEnemyDeck).toBeNull();
    expect(lowerHud.chargingEnemyDanger).toBe(false);
    expect(lowerHud.offscreenObjectiveDeck).toBe('upper');

    // Move ball back to upper deck (y = 300) -> upper boss resumes from 0.45 and attacks when full
    let attacked = false;
    for (let f = 0; f < 600 && !attacked; f += 1) {
      ball.x = 166;
      ball.y = 300;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
      if (sim.hp < 100) attacked = true;
    }

    expect(attacked).toBe(true);
    expect(sim.hp).toBe(100 - boss.attackDamage);
    expect(boss.attackDamage % HP_PER_HALF_HEART).toBe(0);
    const upperHud = getRoomHudSnapshot(sim);
    expect(upperHud.activeDeck).toBe('upper');
    expect(upperHud.chargingEnemyDeck).toBe('upper');
  });

  it('triggers top star rollover only once during 0.25s dwell (~120 substeps) and re-triggers with +2 energy after exit + cooldown', () => {
    const sim = createTableSimulation(640, 7001, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['ember_fox'],
    });
    // Disable skill-shot bonus on lane 0 (default skillShotLaneIndex is 1)
    const rollover = sim.rollovers[0]!;
    const rVis = rollover.getVisualState();
    const ball = sim.world.ball;

    let rolloverLitEvents = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'rollover-lit') rolloverLitEvents += 1;
    });

    // Dwell continuously inside rollover circle for 0.25s (15 frames = 120 substeps)
    for (let f = 0; f < 15; f += 1) {
      ball.inLaunchLane = false;
      ball.atPlungerRest = false;
      ball.x = rVis.x;
      ball.y = rVis.y;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    expect(rolloverLitEvents).toBe(1);
    expect(sim.status).toBe('playing');
    expect(sim.squad[0]!.energy).toBe(8);

    // Continue dwelling past the 0.35s cooldown (another 15 frames) without exiting: still 1 trigger!
    for (let f = 0; f < 15; f += 1) {
      ball.x = rVis.x;
      ball.y = rVis.y;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(rolloverLitEvents).toBe(1);
    expect(sim.squad[0]!.energy).toBe(8);

    // Leave sensor into open playfield (avoid bumpers) and wait out 0.35s cooldown
    for (let f = 0; f < 25; f += 1) {
      ball.x = 166;
      ball.y = 480;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    // Re-enter already-lit rollover -> triggers 2nd time with reduced +2 energy
    ball.x = rVis.x;
    ball.y = rVis.y;
    ball.vx = 0;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(rolloverLitEvents).toBe(2);
    expect(sim.squad[0]!.energy).toBe(10);
  });

  it('restricts aoe_scorch and star_burst upward lift to descending balls below y=240 and never auto-casts ultimates', () => {
    const sim = createTableSimulation(640, 7002, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['ember_fox', 'stardust_hamster'],
    });
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    sim.camera.activeDeck = 'upper';

    // 1. Upper playfield (y <= 240) descending -> no upward lift from aoe_scorch
    ball.x = 166;
    ball.y = 180;
    ball.vy = 120;
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    expect(triggerSquadSkill(sim, 0)).toBe(true);
    expect(ball.vy).toBe(120);

    // 2. Support slot (index 1) cannot be manually cast; test star_burst with stardust_hamster as leader
    expect(triggerSquadSkill(sim, 1)).toBe(false);
    const starLeaderSim = createTableSimulation(640, 7002, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['stardust_hamster', 'ember_fox'],
    });
    starLeaderSim.world.ball.inLaunchLane = false;
    starLeaderSim.world.ball.atPlungerRest = false;
    starLeaderSim.camera.activeDeck = 'upper';
    starLeaderSim.world.ball.y = 420;
    starLeaderSim.world.ball.vy = -120;
    starLeaderSim.squad[0]!.energy = starLeaderSim.squad[0]!.maxEnergy;
    expect(triggerSquadSkill(starLeaderSim, 0)).toBe(true);
    expect(starLeaderSim.world.ball.vy).toBe(-120);

    // 3. Mid/lower playfield (y > 240) descending (vy > 0) -> upward lift applies!
    ball.y = 420;
    ball.vy = 140;
    sim.ultCooldownTimer = 0;
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    expect(triggerSquadSkill(sim, 0)).toBe(true);
    expect(ball.vy).toBeLessThanOrEqual(-540);

    // 4. Full energy never auto-fires on stepped frames (pure manual cast)
    sim.eventBus.flush();
    let skillPulses = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'skill-pulse') skillPulses += 1;
    });
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    stepRoomFrame(sim, 1 / 60, IDLE);
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(skillPulses).toBe(0);
  });

  it('triggers lower-deck mycelium spore arc projectile on lower enemies and never crosses to upper enemies', () => {
    const sim = createTableSimulation(640, 7003, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 2,
      squadIds: ['ember_fox'],
    });
    expect(sim.myceliumRing).not.toBeNull();
    const ringVis = sim.myceliumRing!.getVisualState();
    const upperElite = sim.enemies.find((e) => e.deck === 'upper')!;
    const lowerEnemy = sim.enemies.find((e) => e.deck === 'lower')!;
    const upperHpBefore = upperElite.hp;
    const lowerHpBefore = lowerEnemy.hp;
    lowerEnemy.chargeProgress = DANGER_CHARGE_THRESHOLD + 0.05;

    let burstEvents = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'mycelium-burst') burstEvents += 1;
    });

    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    for (let pass = 0; pass < 3; pass += 1) {
      // Enter ring and dwell briefly (multiple substeps should only count once)
      for (let f = 0; f < 4; f += 1) {
        ball.x = ringVis.x;
        ball.y = ringVis.y;
        ball.vx = 0;
        ball.vy = 0;
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
      }
      if (pass < 2) {
        expect(sim.myceliumRing!.getCharges()).toBe(pass + 1);
        expect(burstEvents).toBe(0);
        // Exit ring and wait out 0.6s cooldown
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

    const expectedDmg = Math.max(1, Math.round(sim.baseAtk * 1.35));
    expect(burstEvents).toBe(1);
    expect(sim.myceliumRing!.getCharges()).toBe(0);
    expect(lowerEnemy.hp).toBe(Math.max(0, lowerHpBefore - expectedDmg));
    expect(lowerEnemy.broken).toBe(true);
    expect(lowerEnemy.chargeProgress).toBe(0);
    expect(upperElite.hp).toBe(upperHpBefore);
    expect(sim.arcProjectiles.length).toBeGreaterThan(0);
  });

  it('clears right 2-target bank independently to arm kickback-right and raise timed center guard post for 8s', () => {
    const sim = createTableSimulation(640, 7004, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const rightTargets = sim.dropTargets.filter((t) => t.bank === 'right');
    expect(rightTargets.length).toBe(2);
    const rightKb = sim.kickbacks.find((k) => k.id === 'kickback-right')!;
    expect(rightKb.isArmed()).toBe(false);
    expect(sim.guardPost?.isActive()).toBe(false);

    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    for (const target of rightTargets) {
      const vis = target.getVisualState();
      // Approach target face at x=308 from left toward right
      ball.x = vis.x - 10;
      ball.y = vis.y;
      ball.vx = 360;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    expect(rightKb.isArmed()).toBe(true);
    expect(rightTargets.every((t) => !t.isLit())).toBe(true);
    expect(sim.guardPost?.isActive()).toBe(true);
    expect(sim.guardPost?.getRemainingSeconds()).toBeGreaterThan(7.5);

    // Wait 8.2s -> guard post retracts automatically
    for (let f = 0; f < 500; f += 1) {
      ball.x = 166;
      ball.y = 480;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
    }
    expect(sim.guardPost?.isActive()).toBe(false);
  });

  it('alternates Stage 3 Boss sporeling summons onto the lower deck while capping alive summons at 2', () => {
    const sim = createTableSimulation(640, 7005, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      hp: 100,
      maxHp: 100,
    });
    const boss = sim.enemies.find((e) => e.isBoss)!;
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = 166;
    ball.y = 480;
    ball.vx = 0;
    ball.vy = 0;

    // Initial state has 1 upper summon -> next Boss attack should backfill a lower-deck summon
    sim.activeEnemyIndex = 0;
    boss.chargeProgress = 0.998;
    stepRoomFrame(sim, 0.1, IDLE);
    sim.eventBus.flush();

    const aliveSummons = sim.enemies.filter((e) => e.alive && !e.isBoss);
    expect(aliveSummons.length).toBe(2);
    expect(aliveSummons.some((e) => e.deck === 'upper')).toBe(true);
    expect(aliveSummons.some((e) => e.deck === 'lower')).toBe(true);

    // Another Boss attack must respect the 2-summon cap
    sim.activeEnemyIndex = 0;
    boss.chargeProgress = 0.998;
    stepRoomFrame(sim, 0.1, IDLE);
    sim.eventBus.flush();
    expect(sim.enemies.filter((e) => e.alive && !e.isBoss).length).toBe(2);
  });

  it('evolves Rank Lv.1 -> Lv.5 mechanics (Lv.2 +10% energy, Lv.3 Golden bumpers, Lv.4 dual kickbacks + 2x arc, Lv.5 1.15x dmg + Starlight Multiball) and survives drains', () => {
    const sim = createTableSimulation(640, 8101, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 2,
      squadIds: ['ember_fox'],
      hp: 100,
      maxHp: 100,
    });
    const upperBumper = sim.mechanics.find((m) => m.id === 'bumper-upper-left')!;
    const baseKick = upperBumper.getColliders()[0]!.kickSpeed!;
    const rightKb = sim.kickbacks.find((k) => k.id === 'kickback-right')!;
    expect(rightKb.isArmed()).toBe(false);
    expect(sim.rankLevel).toBe(1);

    // Rank 1 -> 2 (+10% energy efficiency)
    addTableRankEnergy(sim, RANK_THRESHOLDS[1]);
    expect(sim.rankLevel).toBe(2);
    expect(upperBumper.getVisualState().golden).toBe(false);

    // Drain sole ball -> Rank MUST NOT reset on drain!
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.bubbleShieldTimer = 0;
    sim.world.ball.y = sim.layout.height + 30;
    stepRoomFrame(sim, 1 / 60, IDLE);
    expect(sim.rankLevel).toBe(2);

    // Respawn back to active play for Rank 3 -> 5 checks
    sim.world.ball.respawnTimer = 0;
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = 166;
    sim.world.ball.y = 460;

    // Rank 2 -> 3: upper core bumpers evolve into Golden Super State (+12% kickSpeed, 6->10 energy)
    addTableRankEnergy(sim, RANK_THRESHOLDS[2] - sim.rankEnergy);
    expect(sim.rankLevel).toBe(3);
    expect(upperBumper.getVisualState().golden).toBe(true);
    expect(upperBumper.getColliders()[0]!.kickSpeed).toBe(
      Math.round(baseKick * RANK_GOLDEN_BUMPER_KICK_MULT),
    );

    // Rank 3 -> 4: both outlane kickbacks arm simultaneously
    addTableRankEnergy(sim, RANK_THRESHOLDS[3] - sim.rankEnergy);
    expect(sim.rankLevel).toBe(4);
    expect(sim.kickbacks.every((k) => k.isArmed())).toBe(true);

    // Rank 4 -> 5: Starlight Max triggers 1x 2-ball Multiball from upper core spout + 8s bottom shield
    addTableRankEnergy(sim, RANK_THRESHOLDS[4] - sim.rankEnergy);
    expect(sim.rankLevel).toBe(5);
    expect(sim.world.balls.length).toBe(MAX_ACTIVE_BALLS);
    expect(sim.world.ball.bubbleShieldTimer).toBeGreaterThanOrEqual(MULTIBALL_SHIELD_SECONDS);

    // Overflow Multiball trigger while already at 2 balls: keeps 2-ball cap and pulses +25 energy + 8s shield
    const energyBeforeOverflow = sim.squad[0]!.energy;
    const spawned = triggerMultiball(sim, 166, 278, 'chest');
    expect(spawned).toBe(false);
    expect(sim.world.balls.length).toBe(MAX_ACTIVE_BALLS);
    expect(sim.squad[0]!.energy).toBeGreaterThan(energyBeforeOverflow);
  });

  it('destroys drained secondary ball cleanly (0 HP, preserves shield, bubble_charm, and Combo), and carries Multiball into next stage', () => {
    const sim = createTableSimulation(640, 8102, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 2,
      squadIds: ['ember_fox'],
      relicIds: ['bubble_charm'],
      hp: 90,
      maxHp: 100,
    });
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = 166;
    sim.world.ball.y = 400;
    sim.combo = 12;

    expect(triggerMultiball(sim, 166, 278, 'chest')).toBe(true);
    expect(sim.world.balls.length).toBe(2);
    const savesBefore = sim.freeDrainSavesLeft;
    expect(savesBefore).toBeGreaterThan(0);

    // Drop the 2nd ball past bottom drain threshold while 8s shield is active
    const secondBall = sim.world.balls[1]!;
    secondBall.x = 166;
    secondBall.y = sim.layout.height + 30;
    secondBall.vy = 200;
    stepRoomFrame(sim, 1 / 60, IDLE);

    // Secondary ball destroyed cleanly: 1 ball remains, 0 HP lost, shield preserved, bubble_charm untouched, Combo intact!
    expect(sim.world.balls.length).toBe(1);
    expect(sim.hp).toBe(90);
    expect(sim.combo).toBe(12);
    expect(sim.freeDrainSavesLeft).toBe(savesBefore);
    expect(sim.world.drainCount).toBe(0);
    expect(sim.world.ball.bubbleShieldTimer).toBeGreaterThan(7);

    // Carryover Multiball into Stage 3 starts immediately with 2 active balls + 8s bottom shield
    const stage3Carry = createTableSimulation(640, 8103, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['ember_fox'],
      rankLevel: 4,
      rankEnergy: 380,
      carryMultiball: true,
    });
    expect(stage3Carry.world.balls.length).toBe(2);
    expect(stage3Carry.world.ball.bubbleShieldTimer).toBeGreaterThanOrEqual(
      MULTIBALL_SHIELD_SECONDS,
    );
    expect(stage3Carry.kickbacks.every((k) => k.isArmed())).toBe(true);
  });

  it('joins captured creature into empty squad slot live mid-battle and stacks +8% in-table bond (up to +24%) on full/duplicate capture', () => {
    const sim = createTableSimulation(640, 8104, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 2,
      squadIds: ['ember_fox', 'bubble_otter'],
      unlockedCreatureIds: ['ember_fox', 'bubble_otter', 'clover_cat'],
    });
    const baseAtkBefore = sim.baseAtk;
    const elite = sim.enemies[0]!; // clover_cat (already unlocked in meta, not in squad yet)
    const guard1 = sim.enemies[1]!;
    const guard2 = sim.enemies[2]!;

    // 1st capture: clover_cat -> even though already unlocked in meta, joins 3rd squad slot live!
    elite.captureShakeTimer = 0.01;
    elite.pendingCaptureSuccess = true;
    stepRoomFrame(sim, 1 / 60, IDLE);
    expect(sim.squad.length).toBe(3);
    expect(sim.squad[2]!.creatureId).toBe(elite.creatureId);
    expect(sim.tableBondStacks).toBe(0);

    // 2nd capture: squad is now full (3) -> stacks +1 in-table bond (+8% ATK)
    const atkAt3Pets = sim.baseAtk;
    guard1.captureShakeTimer = 0.01;
    guard1.pendingCaptureSuccess = true;
    stepRoomFrame(sim, 1 / 60, IDLE);
    expect(sim.squad.length).toBe(3);
    expect(sim.tableBondStacks).toBe(1);
    expect(sim.baseAtk).toBeCloseTo(atkAt3Pets * 1.08, 4);

    // 3rd capture: stacks +2 in-table bond (+16% ATK)
    guard2.captureShakeTimer = 0.01;
    guard2.pendingCaptureSuccess = true;
    stepRoomFrame(sim, 1 / 60, IDLE);
    expect(sim.tableBondStacks).toBe(2);
    expect(sim.baseAtk).toBeCloseTo(atkAt3Pets * 1.16, 4);
    expect(baseAtkBefore).toBeGreaterThan(0);
  });

  it('triggers Table 2 Prism Reflector refraction bolt damage and respects 10s crystal guard post duration', () => {
    const sim = createTableSimulation(640, 8201, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    expect(sim.prismReflectors.length).toBe(2);
    expect(sim.guardPost?.getDefaultDuration()).toBe(10);

    const upperEnemy = sim.enemies.find((e) => e.deck === 'upper')!;
    const hpBefore = upperEnemy.hp;
    const leftPrism = sim.prismReflectors[0]!.getVisualState();

    // Shoot ball directly into left prism reflector apex at (28, 316)
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = leftPrism.points![1]!.x + 12;
    ball.y = leftPrism.points![1]!.y;
    ball.vx = -450;
    ball.vy = 0;

    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(upperEnemy.hp).toBeLessThan(hpBefore);
    expect(sim.arcProjectiles.length).toBeGreaterThan(0);

    // Clearing right target bank raises the Table 2 guard post for its configured 10s
    const rightTargets = sim.dropTargets.filter((t) => t.bank === 'right');
    for (const t of rightTargets) {
      const vis = t.getVisualState();
      ball.x = vis.x - 10;
      ball.y = vis.y;
      ball.vx = 360;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(sim.guardPost?.isActive()).toBe(true);
    expect(sim.guardPost?.getRemainingSeconds()).toBeGreaterThan(9.5);
  });

  it('runs Table 3 Rotating Star-Wheel deflection, Dual Rune Gate resonance, and 2-charge Starlight Warp Vortex teleport', () => {
    const sim = createTableSimulation(640, 8202, {
      mode: 'dungeon',
      tableNumber: 3,
      stage: 2,
      squadIds: ['ember_fox'],
    });
    expect(sim.starWheel).not.toBeNull();
    expect(sim.runeGates.length).toBe(2);
    expect(sim.myceliumRing?.warpToUpper).toBe(true);
    expect(sim.myceliumRing?.requiredCharges).toBe(2);

    // 1. Star-Wheel rotates over time and deflects impacting balls tangentially
    const wheel = sim.starWheel!;
    const initialAngle = wheel.getVisualState().angle ?? 0;
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = wheel.getVisualState().x;
    ball.y = wheel.getVisualState().y + wheel.getVisualState().radius + 10;
    ball.vx = 0;
    ball.vy = -500;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(wheel.getVisualState().angle).not.toBe(initialAngle);
    expect(Math.abs(ball.vx)).toBeGreaterThan(50);

    // 2. Dual Rune Gates: lighting left then right triggers Twin Rune Resonance damage & resets gates
    const upperTarget = sim.enemies.find((e) => e.deck === 'upper')!;
    const hpBeforeRune = upperTarget.hp;
    for (const gate of sim.runeGates) {
      const gVis = gate.getVisualState();
      ball.x = gVis.x;
      ball.y = gVis.y;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(upperTarget.hp).toBeLessThan(hpBeforeRune);
    expect(sim.runeGates.every((g) => !g.isLit())).toBe(true);

    // 3. Starlight Warp Vortex: 2 passes fire cosmic beam and warp ball straight into upper deck (y < 640)
    const ringVis = sim.myceliumRing!.getVisualState();
    for (let pass = 0; pass < 2; pass += 1) {
      ball.x = ringVis.x;
      ball.y = ringVis.y;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
      if (pass === 0) {
        for (let f = 0; f < 40; f += 1) {
          ball.x = 166;
          ball.y = 1040;
          ball.vx = 0;
          ball.vy = 0;
          stepRoomFrame(sim, 1 / 60, IDLE);
        }
      }
    }
    expect(ball.y).toBeLessThan(640);
    expect(sim.myceliumRing!.getCharges()).toBe(0);
    const warpedTrail = sim.ballTrails.get(ball.id) ?? [];
    expect(warpedTrail.every((pt) => pt.y < 640)).toBe(true);
  });

  it('rotates top rollover skillShotLaneIndex in one-hand mode when both flippers press together', () => {
    const sim = createTableSimulation(640, 8301, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
      controlMode: 'one-hand',
    });
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = 166;
    ball.y = 820;

    const beforeIdx = sim.skillShotLaneIndex;
    stepRoomFrame(sim, 1 / 60, { leftPressed: true, rightPressed: true, plungerHeld: false });
    expect(sim.skillShotLaneIndex).toBe((beforeIdx + 1) % sim.rollovers.length);

    // Holding does not rotate again until release + next press
    stepRoomFrame(sim, 1 / 60, { leftPressed: true, rightPressed: true, plungerHeld: false });
    expect(sim.skillShotLaneIndex).toBe((beforeIdx + 1) % sim.rollovers.length);
  });

  it('normalizes Table 2 and Table 3 boss summon attack damage to 5 HP (0.5❤)', () => {
    for (const tableNumber of [2, 3] as const) {
      const sim = createTableSimulation(640, 8400 + tableNumber, {
        mode: 'dungeon',
        tableNumber,
        stage: 3,
        squadIds: ['ember_fox'],
      });
      const ball = sim.world.ball;
      ball.inLaunchLane = false;
      ball.atPlungerRest = false;
      ball.x = 166;
      ball.y = 350;

      const boss = sim.enemies.find((e) => e.isBoss)!;
      boss.chargeProgress = 0.995;
      const initialCount = sim.enemies.length;

      for (let i = 0; i < 10 && sim.enemies.length === initialCount; i += 1) {
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
      }

      const summon = sim.enemies.find((e) => !e.isBoss && e.alive);
      expect(summon).toBeDefined();
      expect(summon?.attackDamage).toBe(5);
    }
  });

  it('clears ballTrail and ballTrails when resetRoomBall is called', () => {
    const sim = createTableSimulation(640, 8501, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = 166;
    ball.y = 780;
    ball.vx = 180;
    ball.vy = -220;

    for (let i = 0; i < 6; i += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
    }
    expect(sim.ballTrail.length).toBeGreaterThan(0);
    expect(sim.ballTrails.size).toBeGreaterThan(0);

    resetRoomBall(sim);
    expect(sim.ballTrail.length).toBe(0);
    expect(sim.ballTrails.size).toBe(0);
  });

  it('spawns Echo Bumper + 2 Pickup Motes on monster defeat, bursts on 3rd hit with splash damage, and clears on reset/stage clear', () => {
    const sim = createTableSimulation(640, 8601, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
      unlockedCreatureIds: [
        'ember_fox',
        'slime_drop',
        'shroom_calf',
        'coal_dragon',
        'leaf_hedgehog',
      ],
    });
    const victim = sim.enemies[0]!;
    const survivor = sim.enemies[1]!;
    victim.hp = 1;
    survivor.chargeProgress = 0.5;
    const survivorHpBefore = survivor.hp;

    // Kill the first enemy via direct ball collision
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = victim.x;
    ball.y = victim.y + victim.radius + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -520;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(victim.alive).toBe(false);
    expect(sim.echoBumpers.length).toBe(1);
    expect(sim.echoBumpers[0]!.x).toBe(victim.x);
    expect(sim.echoBumpers[0]!.y).toBe(victim.y);
    expect(sim.pickupMotes.length).toBe(2);

    // Collect 1 Pickup Mote -> +1 combo, +3 energy, +1 coin
    const mote = sim.pickupMotes[0]!;
    const coinsBefore = sim.chestBonusCoins;
    const comboBeforeMote = sim.combo;
    ball.x = mote.x;
    ball.y = mote.y;
    ball.vx = 40;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(sim.pickupMotes.length).toBe(1);
    expect(sim.chestBonusCoins).toBe(coinsBefore + 1);
    expect(sim.combo).toBeGreaterThanOrEqual(comboBeforeMote + 1);

    // Hit Echo Bumper 3 times (spacing > 0.12s cooldown) -> bursts & splashes survivor
    const echo = sim.echoBumpers[0]!;
    const burstEvents: string[] = [];
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'echo-bumper-burst') burstEvents.push(ev.targetId);
    });

    for (let hit = 0; hit < 3; hit += 1) {
      ball.x = echo.x;
      ball.y = echo.y + echo.radius + ball.radius - 1;
      ball.vx = 0;
      ball.vy = -480;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
      // Move ball clear and advance past 0.12s hitCooldown
      ball.x = 166;
      ball.y = 740;
      ball.vx = 0;
      ball.vy = 0;
      for (let f = 0; f < 10; f += 1) {
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
      }
    }

    expect(sim.echoBumpers.length).toBe(0);
    expect(burstEvents.length).toBe(1);
    expect(survivor.hp).toBeLessThan(survivorHpBefore);

    // Spawn another Echo Bumper then verify resetRoomBall clears Echo Bumpers & Pickup Motes
    survivor.hp = 1;
    ball.x = survivor.x;
    ball.y = survivor.y + survivor.radius + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -500;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(sim.echoBumpers.length).toBe(1);
    expect(sim.pickupMotes.length).toBeGreaterThanOrEqual(2);

    resetRoomBall(sim);
    expect(sim.echoBumpers.length).toBe(0);
    expect(sim.pickupMotes.length).toBe(0);

    // Boss HP milestones (crossing 66% and 33% HP) each spawn 1 Echo Bumper + 2 Pickup Motes
    const bossSim = createTableSimulation(640, 8605, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['ember_fox'],
    });
    const boss = bossSim.enemies.find((e) => e.isBoss)!;
    expect(bossSim.echoBumpers.length).toBe(0);
    boss.hp = Math.round(boss.maxHp * 0.67);
    bossSim.camera.activeDeck = boss.deck;
    bossSim.squad[0]!.energy = bossSim.squad[0]!.maxEnergy;
    triggerSquadSkill(bossSim, 0);
    expect(bossSim.echoBumpers.length).toBe(1);
    expect(bossSim.pickupMotes.length).toBe(2);
  });

  it('settles velocity-scaled multi-tick Spinner rewards without 480Hz substep spam while dwelling inside', () => {
    const sim = createTableSimulation(640, 8602, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const leftSpinner = sim.spinners.find((s) => s.side === 'left')!;
    expect(leftSpinner).toBeDefined();
    const spVis = leftSpinner.getVisualState();

    const tickEvents: number[] = [];
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'spinner-tick') tickEvents.push(ev.value);
    });

    // High-speed pass (~780u/s -> floor(780/130) = 6 ticks) entering from slightly below sensor
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = spVis.x;
    ball.y = spVis.y + 8;
    ball.vx = 0;
    ball.vy = -780;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    const queuedAfterEnter = leftSpinner.pendingTicks + tickEvents.length;
    expect(queuedAfterEnter).toBeGreaterThanOrEqual(5);
    expect(queuedAfterEnter).toBeLessThanOrEqual(9);

    // Park/dwell the ball directly inside the spinner sensor for 0.4s (~192 substeps past 0.25s cooldown):
    // enter-edge gating must prevent any additional re-triggering while stationary inside!
    const totalExpected = queuedAfterEnter;
    for (let f = 0; f < 24; f += 1) {
      ball.x = spVis.x;
      ball.y = spVis.y;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(leftSpinner.pendingTicks + tickEvents.length).toBe(totalExpected);

    // Move ball away into open air (preventing drain reset) and let remaining damped ticks finish within ~1.4s
    for (let f = 0; f < 90 && leftSpinner.pendingTicks > 0; f += 1) {
      ball.x = 166;
      ball.y = 480;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(leftSpinner.pendingTicks).toBe(0);
    expect(tickEvents.length).toBe(totalExpected);
    expect(sim.combo).toBeGreaterThanOrEqual(totalExpected);
    expect(sim.maxCombo).toBeGreaterThanOrEqual(totalExpected);
  });

  it('activates 8s Overdrive when all 4 upper side standup targets are lit, making center pad advance 2 charges per pass', () => {
    const sim = createTableSimulation(640, 8603, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const upperTargets = sim.dropTargets.filter(
      (t) => t.bank === 'upper-left' || t.bank === 'upper-right',
    );
    expect(upperTargets.length).toBe(4);

    let overdriveStarted = false;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'overdrive-start') overdriveStarted = true;
    });

    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    for (const target of upperTargets) {
      const vis = target.getVisualState();
      const fromRight = target.bank === 'upper-left';
      ball.x = vis.x + (fromRight ? ball.radius - 1 : -(ball.radius - 1));
      ball.y = vis.y;
      ball.vx = fromRight ? -420 : 420;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    expect(overdriveStarted).toBe(true);
    expect(sim.overdriveTimer).toBeGreaterThan(7.5);
    expect(upperTargets.every((t) => !t.isLit())).toBe(true);

    // Single pass through lower center pad (requiredCharges = 3) must advance 2 charges directly!
    const ring = sim.myceliumRing!;
    const ringVis = ring.getVisualState();
    expect(ring.getCharges()).toBe(0);

    ball.x = ringVis.x;
    ball.y = ringVis.y;
    ball.vx = 0;
    ball.vy = -260;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(ring.getCharges()).toBe(2);
  });

  it('lights right-orbit Cross-Shot chevron on left spinner pass and fires homing bolt damage on right spinner pass within 5s', () => {
    const sim = createTableSimulation(640, 8604, {
      mode: 'dungeon',
      tableNumber: 3,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const leftSpinner = sim.spinners.find((s) => s.side === 'left')!;
    const rightSpinner = sim.spinners.find((s) => s.side === 'right')!;
    const lVis = leftSpinner.getVisualState();
    const rVis = rightSpinner.getVisualState();

    const totalEnemyHpBefore = sim.enemies.reduce((sum, e) => sum + e.hp, 0);
    let crossShotEvents = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'cross-shot') crossShotEvents += 1;
    });

    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    // 1. Pass through left spinner -> lights right-orbit for 5s
    ball.x = lVis.x;
    ball.y = lVis.y;
    ball.vx = 0;
    ball.vy = -650;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(sim.comboShotTarget.target).toBe('right-orbit');
    expect(sim.comboShotTarget.timer).toBeGreaterThan(4.5);

    // 2. Pass through right spinner within 5s -> triggers Cross-Shot homing damage & chains to center-pad
    ball.x = rVis.x;
    ball.y = rVis.y;
    ball.vx = 0;
    ball.vy = -650;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    const totalEnemyHpAfter = sim.enemies.reduce((sum, e) => sum + e.hp, 0);
    expect(crossShotEvents).toBe(1);
    expect(sim.comboShotTarget.chainCount).toBe(1);
    expect(sim.comboShotTarget.target).toBe('center-pad');
    expect(totalEnemyHpAfter).toBeLessThan(totalEnemyHpBefore);
  });

  it('deducts 10 HP (1❤) on bottom drain and enforces 5-HP multiples on all creature heals and Table 1-3 enemy attacks', () => {
    expect(DRAIN_DAMAGE_HP).toBe(10);

    // 1. Bottom drain deducts exactly 10 HP (1❤) and pushes ball-drained with value 10
    const drainSim = createTableSimulation(640, 9101, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      hp: 80,
      maxHp: 100,
    });
    const drainEventValues: number[] = [];
    drainSim.eventBus.subscribe((ev) => {
      if (ev.kind === 'ball-drained') drainEventValues.push(ev.value);
    });
    const ball = drainSim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.bubbleShieldTimer = 0;
    ball.x = 166;
    ball.y = drainSim.layout.height + 24;
    ball.vx = 0;
    ball.vy = 200;
    stepRoomFrame(drainSim, 1 / 60, IDLE);
    drainSim.eventBus.flush();

    expect(drainSim.hp).toBe(70);
    expect(drainEventValues).toEqual([10]);

    // 2. Every creature in catalog has healAmount as a multiple of 5, and scaled Lv.1-4 heals stay multiples of 5
    for (const creature of Object.values(CREATURES)) {
      expect(creature.skill.healAmount % HP_PER_HALF_HEART).toBe(0);
      if (creature.skill.healAmount > 0) {
        for (const skillLevel of [1, 2, 3, 4]) {
          const healSim = createTableSimulation(640, 9200 + skillLevel, {
            mode: 'dungeon',
            tableNumber: 1,
            stage: 1,
            hp: 40,
            maxHp: 100,
            squadIds: [creature.id],
            skillLevels: { [creature.id]: skillLevel },
          });
          healSim.squad[0]!.energy = healSim.squad[0]!.maxEnergy;
          expect(triggerSquadSkill(healSim, 0)).toBe(true);
          const healed = healSim.hp - 40;
          expect(healed).toBeGreaterThan(0);
          expect(healed % HP_PER_HALF_HEART).toBe(0);
        }
      }
    }

    // 3. Every Table 1-3 x Stage 1-3 x variant enemy attackDamage is a strict multiple of 5
    for (const tableNumber of [1, 2, 3] as const) {
      for (const stage of [1, 2, 3] as const) {
        for (const variant of [0, 1, 2]) {
          const spawns = buildTableStageEncounter(tableNumber, stage, variant);
          for (const spawn of spawns) {
            expect(spawn.attackDamage).toBeGreaterThanOrEqual(HP_PER_HALF_HEART);
            expect(spawn.attackDamage % HP_PER_HALF_HEART).toBe(0);
          }
        }
      }
    }
  });

  it('does not falsely trigger anti-loop escape during rapid lower 3-mushroom bumper chains, while still rescuing true dead-end loops', () => {
    // 1. High-frequency lower 3-bumper chain (12 hits in ~2.4s) must NOT trigger forced loop escape
    const bumperSim = createTableSimulation(640, 9301, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });
    bumperSim.enemies.length = 0;
    const lowerBumpers = bumperSim.layout.bumpers.filter((b) => b.id.startsWith('bumper-lower-'));
    expect(lowerBumpers).toHaveLength(3);

    let bumperHitCount = 0;
    bumperSim.eventBus.subscribe((ev) => {
      if (ev.kind === 'bumper-hit') bumperHitCount += 1;
    });

    const ball = bumperSim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    for (let hitIdx = 0; hitIdx < 12; hitIdx += 1) {
      const target = lowerBumpers[hitIdx % lowerBumpers.length]!;
      // Place ball approaching the bumper edge and step 12 frames (0.2s) -> 12 hits across 2.4s
      ball.x = target.x;
      ball.y = target.y + target.radius + ball.radius + 3;
      ball.vx = 0;
      ball.vy = -420;
      for (let f = 0; f < 12; f += 1) {
        stepRoomFrame(bumperSim, 1 / 60, IDLE);
        bumperSim.eventBus.flush();
      }
    }

    expect(bumperHitCount).toBeGreaterThanOrEqual(10);
    expect(bumperSim.world.loopBreakCount).toBe(0);
    expect(bumperSim.world.breezeCount).toBe(0);

    // 2. Genuine static-kicker dead-end loop (facing non-bumper kickers) MUST still be rescued
    const trapSim = createTableSimulation(640, 9302, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });
    trapSim.enemies.length = 0;
    trapSim.world.dynamicColliders.push(
      {
        kind: 'segment',
        id: 'deadend-wall-left',
        tag: 'slingshot',
        ax: 136,
        ay: 840,
        bx: 136,
        by: 930,
        restitution: 1,
        kickSpeed: 300,
        active: true,
      },
      {
        kind: 'segment',
        id: 'deadend-wall-right',
        tag: 'slingshot',
        ax: 196,
        ay: 840,
        bx: 196,
        by: 930,
        restitution: 1,
        kickSpeed: 300,
        active: true,
      },
      {
        kind: 'segment',
        id: 'deadend-floor',
        tag: 'target',
        ax: 136,
        ay: 930,
        bx: 196,
        by: 930,
        restitution: 1,
        kickSpeed: 280,
        active: true,
      },
    );

    const trapBall = trapSim.world.ball;
    trapBall.inLaunchLane = false;
    trapBall.atPlungerRest = false;
    trapBall.x = 166;
    trapBall.y = 885;
    trapBall.vx = 290;
    trapBall.vy = 0;

    for (let f = 0; f < 240; f += 1) {
      stepRoomFrame(trapSim, 1 / 60, IDLE);
      trapSim.eventBus.flush();
      if (trapSim.world.loopBreakCount > 0) break;
    }

    expect(trapSim.world.loopBreakCount).toBeGreaterThanOrEqual(1);
    expect(trapSim.world.breezeCount).toBeGreaterThanOrEqual(1);
  });

  it('concentrates all energy into Leader (slot 0) and rejects manual active casts on support slots 1 and 2', () => {
    const sim = createTableSimulation(640, 8101, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox', 'bubble_otter', 'leaf_hedgehog'],
    });
    const enemy = sim.enemies.find((e) => e.alive)!;
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    // Collide ball with enemy to generate energy
    ball.x = enemy.x - enemy.radius - ball.radius + 2;
    ball.y = enemy.y;
    ball.vx = 480;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(sim.squad[0]!.energy).toBeGreaterThan(0);
    expect(sim.squad[1]!.energy).toBe(0);
    expect(sim.squad[2]!.energy).toBe(0);

    // Even if someone mutates support energy, manual cast on slots 1/2 must be rejected
    sim.squad[1]!.energy = sim.squad[1]!.maxEnergy;
    sim.squad[2]!.energy = sim.squad[2]!.maxEnergy;
    expect(triggerSquadSkill(sim, 1)).toBe(false);
    expect(triggerSquadSkill(sim, 2)).toBe(false);

    const hud = getRoomHudSnapshot(sim);
    expect(hud.leaderUltimate?.creatureId).toBe('ember_fox');
    expect(hud.supports).toHaveLength(2);
    expect(hud.supports[0]!.creatureId).toBe('bubble_otter');
    expect(hud.supports[1]!.creatureId).toBe('leaf_hedgehog');
    expect(hud.squad[1]!.ready).toBe(false);
    expect(hud.squad[2]!.ready).toBe(false);
  });

  it('fires combo_bolt support passive homing shot after combo threshold and damages priority enemy', () => {
    const sim = createTableSimulation(640, 8102, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['bubble_otter', 'ember_fox'], // ember_fox in support slot 1 => combo_bolt (every 12 combos at Lv.1)
    });
    const support = sim.supportPassives[0]!;
    expect(support.kind).toBe('combo_bolt');
    const boss = sim.enemies.find((e) => e.alive)!;
    const hpBefore = boss.hp;

    let passiveProcs = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'passive-proc' && ev.targetId === 'ember_fox') passiveProcs += 1;
    });

    // Repeatedly hit a bumper or use spinner/rollover — easiest deterministic combo driver is leader ult bonusCombo
    // or bumper hits. Here we bounce ball into a lower bumper 12 times.
    const bumper = sim.layout.bumpers[0]!;
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    for (let hit = 0; hit < support.triggerEvery; hit += 1) {
      ball.x = bumper.x - bumper.radius - ball.radius + 1;
      ball.y = bumper.y;
      ball.vx = 420;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    expect(passiveProcs).toBeGreaterThanOrEqual(1);
    expect(boss.hp).toBeLessThan(hpBefore);
    expect(support.procCount).toBeGreaterThanOrEqual(1);
    expect(support.procFlashTimer).toBeGreaterThan(0);
  });

  it('accelerates Leader energy charge with ult_charge_boost support passive', () => {
    const baseSim = createTableSimulation(640, 8103, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox', 'bubble_otter'],
    });
    const boostSim = createTableSimulation(640, 8103, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox', 'stardust_hamster'], // star element + ult_charge_boost (+15%)
    });

    for (const s of [baseSim, boostSim]) {
      const bumper = s.layout.bumpers[0]!;
      const b = s.world.ball;
      b.inLaunchLane = false;
      b.atPlungerRest = false;
      b.x = bumper.x - bumper.radius - b.radius + 1;
      b.y = bumper.y;
      b.vx = 420;
      b.vy = 0;
      stepRoomFrame(s, 1 / 60, IDLE);
      s.eventBus.flush();
    }

    expect(boostSim.supportUltChargeMult).toBeGreaterThan(1);
    expect(boostSim.squad[0]!.energy).toBeGreaterThan(baseSim.squad[0]!.energy);
  });

  it('applies heart_sustain first-drain mitigation and stage-clear heal in strict 5-HP multiples', () => {
    const sim = createTableSimulation(640, 8104, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['ember_fox', 'bubble_otter'], // bubble_otter support => heart_sustain (5 HP drain shield + 5 HP stage heal)
      hp: 80,
      maxHp: 100,
    });
    const support = sim.supportPassives[0]!;
    expect(support.kind).toBe('heart_sustain');
    expect(support.firstDrainShieldAvailable).toBe(true);

    // 1. Trigger first drain -> should lose only 5 HP (10 - 5) instead of 10 HP
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = sim.layout.playfieldCenterX;
    ball.y = sim.layout.height + 24;
    ball.vx = 0;
    ball.vy = 400;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(sim.hp).toBe(80 - (DRAIN_DAMAGE_HP - HP_PER_HALF_HEART)); // 75 HP
    expect(sim.hp % HP_PER_HALF_HEART).toBe(0);
    expect(support.firstDrainShieldAvailable).toBe(false);

    // 2. Defeat Wave 3 Boss via leader ultimate on upper deck -> stage-clear sustain heal adds +5 HP (strictly multiple of 5)
    for (const enemy of sim.enemies) {
      enemy.hp = 1;
    }
    sim.camera.activeDeck = 'upper';
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    expect(triggerSquadSkill(sim, 0)).toBe(true);
    sim.eventBus.flush();

    expect(sim.status).toBe('victory');
    expect(sim.hp).toBe(85); // 75 + 5 (ult resonance) + 5 (stage clear) = 85
    expect(sim.hp % HP_PER_HALF_HEART).toBe(0);
  });

  it('swaps active ultimate and support passive identities cleanly when swapping squad[0] and squad[1]', () => {
    const simA = createTableSimulation(640, 8105, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox', 'bubble_otter'],
    });
    const simB = createTableSimulation(640, 8105, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['bubble_otter', 'ember_fox'],
    });

    const hudA = getRoomHudSnapshot(simA);
    const hudB = getRoomHudSnapshot(simB);

    expect(hudA.leaderUltimate?.creatureId).toBe('ember_fox');
    expect(hudA.leaderUltimate?.skillName).toBe(CREATURES.ember_fox!.skill.name);
    expect(hudA.supports[0]?.creatureId).toBe('bubble_otter');
    expect(hudA.supports[0]?.kind).toBe('heart_sustain');

    expect(hudB.leaderUltimate?.creatureId).toBe('bubble_otter');
    expect(hudB.leaderUltimate?.skillName).toBe(CREATURES.bubble_otter!.skill.name);
    expect(hudB.supports[0]?.creatureId).toBe('ember_fox');
    expect(hudB.supports[0]?.kind).toBe('combo_bolt');
  });

  it('reports leaderUltimate.hasValidTarget accurately across active decks', () => {
    const sim = createTableSimulation(640, 8106, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox', 'bubble_otter'],
    });
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    sim.energy = 100;
    sim.camera.activeDeck = 'lower';

    expect(getRoomHudSnapshot(sim).leaderUltimate?.ready).toBe(true);
    expect(getRoomHudSnapshot(sim).leaderUltimate?.hasValidTarget).toBe(true);

    // Clear all lower-deck enemies while keeping upper-deck enemies alive
    for (const enemy of sim.enemies) {
      if (enemy.deck === 'lower') {
        enemy.alive = false;
        enemy.hp = 0;
      }
    }
    const lowerEmptyHud = getRoomHudSnapshot(sim);
    expect(lowerEmptyHud.leaderUltimate?.ready).toBe(true);
    expect(lowerEmptyHud.leaderUltimate?.hasValidTarget).toBe(false);

    // Switching camera to upper deck restores valid targets
    sim.camera.activeDeck = 'upper';
    expect(getRoomHudSnapshot(sim).leaderUltimate?.hasValidTarget).toBe(true);
  });

  it('triggers Pressure Plate once via 480Hz edge-gating with 6s cooldown and damages only same-deck enemies', () => {
    const sim = createTableSimulation(640, 9101, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });
    const upperPlate = sim.pressurePlates.find((p) => p.deck === 'upper')!;
    expect(upperPlate).toBeDefined();
    const platePos = upperPlate.getVisualState();
    const upperEnemies = sim.enemies.filter((e) => e.alive && e.deck === 'upper');
    const lowerEnemies = sim.enemies.filter((e) => e.alive && e.deck === 'lower');
    expect(upperEnemies.length).toBeGreaterThan(0);
    expect(lowerEnemies.length).toBeGreaterThan(0);

    for (const e of sim.enemies) {
      e.chargeProgress = 0.5;
    }
    const upperHpBefore = upperEnemies.map((e) => e.hp);
    const lowerHpBefore = lowerEnemies.map((e) => e.hp);
    const expectedDmg = Math.max(1, Math.round(sim.baseAtk * 0.6));

    // Dwell on upper plate for 0.12s (~57 substeps): must trigger ONLY ONCE
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = platePos.x;
    ball.y = platePos.y;
    ball.vx = 0;
    ball.vy = 0;

    let triggerEvents = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'pressure-plate-trigger') triggerEvents += 1;
    });

    for (let i = 0; i < 6; i += 1) {
      ball.x = platePos.x;
      ball.y = platePos.y;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    expect(triggerEvents).toBe(1);
    expect(sim.combo).toBe(2);
    expect(upperPlate.getCooldown()).toBeGreaterThan(5.5);
    upperEnemies.forEach((e, idx) => {
      expect(e.hp).toBe(Math.max(0, upperHpBefore[idx]! - expectedDmg));
      expect(e.chargeProgress).toBeLessThanOrEqual(0.38);
    });
    lowerEnemies.forEach((e, idx) => {
      expect(e.hp).toBe(lowerHpBefore[idx]!);
      expect(e.chargeProgress).toBeCloseTo(0.5, 2);
    });

    // Exit and re-enter during 6s cooldown -> must NOT re-trigger
    ball.x = 166;
    ball.y = 440;
    stepRoomFrame(sim, 1 / 60, IDLE);
    ball.x = platePos.x;
    ball.y = platePos.y;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(triggerEvents).toBe(1);

    // Advance past 6s cooldown after exiting -> must re-trigger cleanly
    ball.x = 166;
    ball.y = 440;
    for (let f = 0; f < 370; f += 1) {
      ball.x = 166;
      ball.y = 440;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
    }
    ball.x = platePos.x;
    ball.y = platePos.y;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(triggerEvents).toBe(2);
  });

  it('spawns CurseTile at Elite/Boss 0.5 charge, counters on ball dispel with mech_synergy, and boosts caster charge on timeout without HP loss', () => {
    const sim = createTableSimulation(640, 9102, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['ember_fox', 'shroom_calf'],
    });
    const boss = sim.enemies.find((e) => e.isBoss)!;
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = 166;
    ball.y = 460;
    ball.vx = 0;
    ball.vy = 0;

    // Cross 0.5 charge -> spawns 1 CurseTile on upper deck
    sim.activeEnemyIndex = sim.enemies.indexOf(boss);
    boss.chargeProgress = 0.498;
    stepRoomFrame(sim, 0.2, IDLE);
    sim.eventBus.flush();

    expect(sim.curseTiles.length).toBe(1);
    const curse = sim.curseTiles[0]!;
    expect(curse.deck).toBe('upper');

    // Roll ball onto CurseTile -> immediate dispel, counter-damage, charge cut, +10 energy, mech_synergy proc
    const hpBefore = boss.hp;
    const chargeBefore = boss.chargeProgress;
    const energyBefore = sim.squad[0]!.energy;
    const expectedCounterDmg = Math.max(2, Math.round(sim.baseAtk * 1.35));
    ball.x = curse.x;
    ball.y = curse.y;
    ball.vx = 0;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(sim.curseTiles.length).toBe(0);
    expect(boss.hp).toBeLessThanOrEqual(hpBefore - expectedCounterDmg);
    expect(boss.chargeProgress).toBeLessThan(chargeBefore);
    expect(sim.squad[0]!.energy).toBeGreaterThanOrEqual(energyBefore + 10);

    // Timeout path: advance cooldown > 10s, spawn a new CurseTile and let 8s expire without touching it
    sim.elapsedSeconds += 12;
    boss.chargeProgress = 0.498;
    ball.x = 166;
    ball.y = 580;
    stepRoomFrame(sim, 0.2, IDLE);
    sim.eventBus.flush();
    expect(sim.curseTiles.length).toBe(1);

    const hpTeamBefore = sim.hp;
    // Move ball to lower deck -> upper-deck curse tile TTL must pause while unreachable
    ball.x = 166;
    ball.y = 840;
    ball.vx = 0;
    ball.vy = 0;
    boss.chargeProgress = 0.8;
    sim.curseTiles[0]!.ttl = 0.05;
    let exploded = false;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'curse-tile-explode') exploded = true;
    });
    stepRoomFrame(sim, 0.1, IDLE);
    sim.eventBus.flush();

    expect(exploded).toBe(false);
    expect(sim.curseTiles.length).toBe(1);
    expect(sim.curseTiles[0]!.ttl).toBeCloseTo(0.05, 4);
    expect(boss.chargeProgress).toBeCloseTo(0.8, 4);

    // Return ball to upper deck (away from curse tile) -> TTL expires, charge boosts by +0.25 capped at 0.90
    ball.x = 166;
    ball.y = 580;
    ball.vx = 0;
    ball.vy = 0;
    boss.freezeTimer = 1.0; // Isolate curse timeout boost from normal boss charge advance
    stepRoomFrame(sim, 0.1, IDLE);
    sim.eventBus.flush();

    expect(exploded).toBe(true);
    expect(sim.curseTiles.length).toBe(0);
    expect(boss.chargeProgress).toBeCloseTo(0.9, 2);
    expect(sim.hp).toBe(hpTeamBefore); // Never deals direct HP damage or instant unreactable attack

    // clearDynamicAftermath clears active curse tiles
    boss.freezeTimer = 0;
    sim.elapsedSeconds += 12;
    ball.x = 166;
    ball.y = 460;
    boss.chargeProgress = 0.498;
    stepRoomFrame(sim, 0.2, IDLE);
    expect(sim.curseTiles.length).toBe(1);
    clearDynamicAftermath(sim);
    expect(sim.curseTiles.length).toBe(0);
  });

  it('activates 10s Enchanted Ball after lighting all 3 braziers and triggers Table 1 Venom-Fire, Table 2 Frost-Prism, and Table 3 Starfall rules', () => {
    // 1. Table 1 Venom-Fire: lighting all 3 braziers -> resets braziers, sets 10s enchant, splashes 50% dmg to same-deck enemies
    const sim1 = createTableSimulation(640, 9103, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });
    expect(sim1.braziers.length).toBe(3);
    const ball1 = sim1.world.ball;
    ball1.inLaunchLane = false;
    ball1.atPlungerRest = false;

    for (const brazier of sim1.braziers) {
      const vis = brazier.getVisualState();
      ball1.x = vis.x;
      ball1.y = vis.y;
      ball1.vx = 0;
      ball1.vy = 0;
      stepRoomFrame(sim1, 1 / 60, IDLE);
      sim1.eventBus.flush();
    }
    expect(sim1.ballEnchantTimer).toBeGreaterThan(9.5);
    expect(sim1.ballEnchantKind).toBe('venom-fire');
    expect(sim1.braziers.every((b) => !b.isLit())).toBe(true);

    const [upperA, upperB] = sim1.enemies.filter((e) => e.alive && e.deck === 'upper');
    const lowerEnemy = sim1.enemies.find((e) => e.alive && e.deck === 'lower')!;
    expect(upperA && upperB).toBeTruthy();
    const upperBHpBefore = upperB!.hp;
    const lowerHpBefore = lowerEnemy.hp;

    ball1.x = upperA!.x - upperA!.radius - ball1.radius + 3;
    ball1.y = upperA!.y;
    ball1.vx = 520;
    ball1.vy = 0;
    stepRoomFrame(sim1, 1 / 60, IDLE);
    sim1.eventBus.flush();

    expect(upperB!.hp).toBeLessThan(upperBHpBefore); // Same-deck 50% splash
    expect(lowerEnemy.hp).toBe(lowerHpBefore); // Never splashes cross-deck

    // 2. Table 2 Frost-Prism: freezes enemy charge for 2.0s (4.0s internal freeze cooldown) and refracts ice beam to nearest same-deck enemy
    const sim2 = createTableSimulation(640, 9104, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
    });
    sim2.ballEnchantTimer = 10;
    sim2.ballEnchantKind = 'frost-prism';
    const [t2UpperA, t2UpperB] = sim2.enemies.filter((e) => e.alive && e.deck === 'upper');
    const t2BHpBefore = t2UpperB!.hp;
    const ball2 = sim2.world.ball;
    ball2.inLaunchLane = false;
    ball2.atPlungerRest = false;
    ball2.x = t2UpperA!.x - t2UpperA!.radius - ball2.radius + 3;
    ball2.y = t2UpperA!.y;
    ball2.vx = 480;
    ball2.vy = 0;
    stepRoomFrame(sim2, 1 / 60, IDLE);
    sim2.eventBus.flush();

    expect(t2UpperA!.freezeTimer).toBeGreaterThan(1.9);
    expect(t2UpperA!.freezeCooldown).toBeGreaterThan(3.9);
    expect(t2UpperB!.hp).toBe(
      Math.max(0, t2BHpBefore - Math.max(1, Math.round(sim2.baseAtk * 0.6))),
    );

    // While frozen, active enemy charge bar must NOT advance
    sim2.activeEnemyIndex = sim2.enemies.indexOf(t2UpperA!);
    t2UpperA!.chargeProgress = 0.3;
    ball2.x = 166;
    ball2.y = 480;
    ball2.vx = 0;
    ball2.vy = 0;
    stepRoomFrame(sim2, 0.2, IDLE);
    expect(t2UpperA!.chargeProgress).toBeCloseTo(0.3, 3);

    // 3. Table 3 Starfall: +3u attack-only enemy hit radius & +35% break/crit damage multiplier
    const sim3 = createTableSimulation(640, 9105, {
      mode: 'dungeon',
      tableNumber: 3,
      stage: 2,
    });
    const target3 = sim3.enemies.find((e) => e.alive && e.isElite) ?? sim3.enemies[0]!;
    target3.broken = true;
    target3.breakTimer = 5;
    const baseBreakDmg = sim3.pipeline.computeDamage({
      baseAtk: sim3.baseAtk,
      impactSpeed: 600,
      attackerElement: sim3.leaderElement,
      defenderElement: target3.element,
      combo: 0,
      isBroken: true,
      isBossOrElite: true,
    }).damage;
    const starfallBreakDmg = sim3.pipeline.computeDamage({
      baseAtk: sim3.baseAtk,
      impactSpeed: 600,
      attackerElement: sim3.leaderElement,
      defenderElement: target3.element,
      combo: 0,
      isBroken: true,
      isBossOrElite: true,
      enchantBreakCritBonus: 0.35,
    }).damage;
    expect(starfallBreakDmg).toBeGreaterThan(baseBreakDmg);

    // Verify +3u extended strike envelope hits enemy when ball is 1.5u outside solid radius
    sim3.ballEnchantTimer = 10;
    sim3.ballEnchantKind = 'starfall';
    const hp3Before = target3.hp;
    const ball3 = sim3.world.ball;
    ball3.inLaunchLane = false;
    ball3.atPlungerRest = false;
    ball3.x = target3.x + target3.radius + ball3.radius + 1.5;
    ball3.y = target3.y;
    ball3.vx = 0;
    ball3.vy = 0;
    stepRoomFrame(sim3, 1 / 60, IDLE);
    expect(sim3.world.enemyExtraHitRadius).toBe(3);
    expect(target3.hp).toBeLessThan(hp3Before);
  });

  it('spawns Sealed Dungeon Chest at 3s, breaks 2 locks while enchanted, heals strict +5 HP via Holy Spring, and drains Ghost Ball with 0 HP penalty', () => {
    const sim = createTableSimulation(640, 9106, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      hp: 80,
      maxHp: 100,
    });
    // Advance past 3s -> chest spawns automatically at a validated safe slot
    for (let f = 0; f < 190; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
    }
    expect(sim.dungeonChest).not.toBeNull();
    const chest = sim.dungeonChest!;
    expect(chest.locks).toBe(3);

    // Enchanted ball breaks 2 locks in a single hit
    sim.ballEnchantTimer = 8;
    sim.ballEnchantKind = 'venom-fire';
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = chest.x - chest.radius - ball.radius + 3;
    ball.y = chest.y;
    ball.vx = 480;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(chest.locks).toBe(1);

    // Wait hitCooldown (0.14s) and hit again -> unseals & removes chest
    chest.hitCooldown = 0;
    ball.x = chest.x - chest.radius - ball.radius + 3;
    ball.y = chest.y;
    ball.vx = 480;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(sim.dungeonChest).toBeNull();

    // Verify Holy Spring heals strictly +5 HP (0.5❤) when below maxHp
    sim.hp = 80;
    const rewardHeal = unsealDungeonChest(sim, 166, 856, 2);
    expect(rewardHeal).toBe('holy-spring-heal');
    expect(sim.hp).toBe(85);
    expect(sim.hp % HP_PER_HALF_HEART).toBe(0);

    // Verify Treasure Burst spawns 4 Pickup Motes + 8 coins + 18 energy
    clearDynamicAftermath(sim);
    const coinsBefore = sim.chestBonusCoins;
    const rewardBurst = unsealDungeonChest(sim, 166, 856, 1);
    expect(rewardBurst).toBe('treasure-burst');
    expect(sim.pickupMotes.length).toBe(4);
    expect(sim.chestBonusCoins).toBe(coinsBefore + 8);

    // Verify Ghost Ball spawns with 12s TTL, activates multiball ballCount=2, and draining it causes 0 HP / 0 drain penalty
    clearDynamicAftermath(sim);
    const rewardGhost = unsealDungeonChest(sim, 166, 856, 0);
    expect(rewardGhost).toBe('ghost-ball');
    expect(sim.world.balls.length).toBe(2);
    const ghost = sim.world.balls.find((b) => b.isGhost)!;
    expect(ghost).toBeDefined();
    expect(ghost.ghostTtl).toBeCloseTo(12, 1);
    expect(getRoomHudSnapshot(sim).hasGhostBall).toBe(true);
    expect(getRoomHudSnapshot(sim).ballCount).toBe(2);

    const hpBeforeDrain = sim.hp;
    const drainsBefore = sim.world.drainCount;
    ghost.y = sim.layout.height + 30;
    ghost.vy = 400;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(sim.world.balls.length).toBe(1);
    expect(sim.hp).toBe(hpBeforeDrain);
    expect(sim.world.drainCount).toBe(drainsBefore);

    // Also verify spawnSealedDungeonChest respects stage-2 occupied (166,856) slot by picking fallback
    const simStage2 = createTableSimulation(640, 9107, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 2,
    });
    const spawned2 = spawnSealedDungeonChest(simStage2);
    expect(spawned2).not.toBeNull();
    expect(spawned2!.x).toBe(114);
    expect(spawned2!.y).toBe(1022);
  });

  it('operates Table 1 Spore Geyser lift, Table 2 Prism Laser Turret ray damage & remote target lighting, and Table 3 Gravity Well arc deflection without trapping', () => {
    // 1. Table 1 Spore Geyser: dormant during 0..4s, lifts ball upward during 4..7s eruption
    const sim1 = createTableSimulation(640, 9108, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });
    const geyser = sim1.sporeGeyser!;
    expect(geyser).toBeDefined();
    geyser.setCycleTime(1.0); // Charging phase
    expect(geyser.isErupting()).toBe(false);
    const b1 = sim1.world.ball;
    b1.inLaunchLane = false;
    b1.atPlungerRest = false;
    b1.x = geyser.x;
    b1.y = geyser.y;
    b1.vx = 0;
    b1.vy = 100;
    stepRoomFrame(sim1, 0.05, IDLE);
    expect(b1.vy).toBeGreaterThan(100); // Gravity pulls down while dormant

    geyser.setCycleTime(4.5); // Erupting phase
    expect(geyser.isErupting()).toBe(true);
    b1.x = geyser.x;
    b1.y = geyser.y;
    b1.vx = 0;
    b1.vy = 100;
    stepRoomFrame(sim1, 0.1, IDLE);
    expect(b1.vy).toBeLessThan(80); // Net upward lift beats gravity

    // 2. Table 2 Crystal Resonance Prism: emits 125u same-deck resonance wave + 2 curved crystal shards
    const sim2 = createTableSimulation(640, 9109, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
    });
    const turret = sim2.prismTurret!;
    expect(turret).toBeDefined();
    const initialAngle = turret.getAngle();
    stepRoomFrame(sim2, 0.5, IDLE);
    expect(turret.getAngle()).not.toBeCloseTo(initialAngle, 3);

    const upperEnemy = sim2.enemies.find((e) => e.alive && e.deck === 'upper')!;
    const lowerEnemy = sim2.enemies.find((e) => e.alive && e.deck === 'lower')!;
    const upperEnemyHpBefore = upperEnemy.hp;
    const lowerEnemyHpBefore = lowerEnemy.hp;
    const turretVis = turret.getVisualState();

    const b2 = sim2.world.ball;
    b2.inLaunchLane = false;
    b2.atPlungerRest = false;
    b2.x = turretVis.x;
    b2.y = turretVis.y + turretVis.radius + b2.radius - 3;
    b2.vx = 0;
    b2.vy = -520;
    stepRoomFrame(sim2, 1 / 60, IDLE);
    sim2.eventBus.flush();

    expect(upperEnemy.hp).toBeLessThan(upperEnemyHpBefore);
    expect(lowerEnemy.hp).toBe(lowerEnemyHpBefore);
    expect(sim2.resonanceWaves.length).toBeGreaterThan(0);
    expect(sim2.arcProjectiles.some((p) => p.style === 'crystal-shard')).toBe(true);

    // 3. Table 3 Gravity Well: bends flyby ball trajectory horizontally and ejects any ball hitting inner core
    const sim3 = createTableSimulation(640, 9110, {
      mode: 'dungeon',
      tableNumber: 3,
      stage: 1,
      disableBreezeNudge: true,
    });
    const well = sim3.gravityWell!;
    expect(well).toBeDefined();
    const wellVis = well.getVisualState();
    const b3 = sim3.world.ball;
    b3.inLaunchLane = false;
    b3.atPlungerRest = false;
    // Pass 38u right of well center going straight upward -> pulled left (vx < 0) into curved arc
    b3.x = wellVis.x + 38;
    b3.y = wellVis.y + 8;
    b3.vx = 0;
    b3.vy = -420;
    stepRoomFrame(sim3, 0.08, IDLE);
    expect(b3.vx).toBeLessThan(-10);

    // Send ball straight into inner core -> safely repelled outward, never trapped
    b3.x = wellVis.x + wellVis.radius + b3.radius - 2;
    b3.y = wellVis.y;
    b3.vx = -220;
    b3.vy = 0;
    stepRoomFrame(sim3, 0.05, IDLE);
    expect(b3.vx).toBeGreaterThan(200);
    expect(Math.hypot(b3.x - wellVis.x, b3.y - wellVis.y)).toBeGreaterThan(
      wellVis.radius + b3.radius,
    );
  });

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

  it('tracks damageBySource accurately across ballDirect, leaderUltimate, assistComboBolt, assistMechSynergy, and tableMechanic', () => {
    const sim = createTableSimulation(640, 9401, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 3, // Boss + upper enemies
      squadIds: ['ember_fox', 'ember_fox', 'shroom_calf'],
      disableBreezeNudge: true,
    });
    for (const e of sim.enemies) {
      e.hp = 5000;
    }
    const totalEnemyHp = () => sim.enemies.reduce((sum, e) => sum + e.hp, 0);
    const boss = sim.enemies.find((e) => e.isBoss)!;
    const initialTotalHp = totalEnemyHp();

    // 1. Direct ball hit -> ballDirect
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = boss.x;
    ball.y = boss.y + boss.radius + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -520;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(sim.damageBySource.ballDirect).toBeGreaterThan(0);
    const afterBallHp = totalEnemyHp();
    expect(sim.damageBySource.ballDirect).toBe(initialTotalHp - afterBallHp);

    // 2. Leader ultimate -> leaderUltimate
    sim.camera.activeDeck = 'upper';
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    expect(triggerSquadSkill(sim, 0)).toBe(true);
    sim.eventBus.flush();
    const afterUltHp = totalEnemyHp();
    expect(sim.damageBySource.leaderUltimate).toBe(afterBallHp - afterUltHp);
    expect(sim.damageBySource.leaderUltimate).toBeGreaterThan(0);

    // 3. Table mechanic (Table 2 Crystal Prism) + mech_synergy passive -> tableMechanic + assistMechSynergy
    const mech = sim.supportPassives.find((p) => p.kind === 'mech_synergy')!;
    mech.cooldownTimer = 0;
    triggerCrystalPrismResonance(sim, boss.x, boss.y + 40);
    const afterPrismHp = totalEnemyHp();
    expect(sim.damageBySource.tableMechanic).toBeGreaterThan(0);
    expect(sim.damageBySource.assistMechSynergy).toBeGreaterThan(0);
    expect(sim.damageBySource.tableMechanic + sim.damageBySource.assistMechSynergy).toBe(
      afterUltHp - afterPrismHp,
    );

    // 4. combo_bolt passive -> assistComboBolt
    const bolt = sim.supportPassives.find((p) => p.kind === 'combo_bolt')!;
    bolt.comboAccumulator = bolt.triggerEvery - 1;
    const bumper = sim.layout.bumpers.find((b) => b.y < 640) ?? sim.layout.bumpers[0]!;
    sim.ultHitstopTimer = 0;
    ball.x = bumper.x;
    ball.y = bumper.y + bumper.radius + ball.radius - 1;
    ball.vx = 0;
    ball.vy = -420;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(sim.damageBySource.assistComboBolt).toBeGreaterThan(0);

    // Total consistency: sum of 4 main buckets === total effective HP deducted
    const d = sim.damageBySource;
    expect(d.assistPassive).toBe(d.assistComboBolt + d.assistMechSynergy);
    const totalTracked = d.ballDirect + d.leaderUltimate + d.assistPassive + d.tableMechanic;
    expect(totalTracked).toBe(initialTotalHp - totalEnemyHp());
  });

  it('enforces mech_synergy 1.10s throttle and single-effect split (damage-only vs +2 energy-only on empty deck)', () => {
    // 1. Same-deck alive target: fires pulse damage, grants 0 ult energy, and respects 1.10s cooldown
    const simHit = createTableSimulation(640, 9402, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 3,
      squadIds: ['ember_fox', 'shroom_calf'],
      disableBreezeNudge: true,
    });
    const boss = simHit.enemies.find((e) => e.isBoss)!;
    boss.hp = 5000;
    const mech = simHit.supportPassives[0]!;
    expect(mech.kind).toBe('mech_synergy');
    expect(mech.cooldown).toBeCloseTo(MECH_SYNERGY_COOLDOWN_SECONDS, 5);

    simHit.squad[0]!.energy = 0;
    triggerCrystalPrismResonance(simHit, boss.x, boss.y + 40);
    expect(mech.procCount).toBe(1);
    expect(mech.cooldownTimer).toBeCloseTo(MECH_SYNERGY_COOLDOWN_SECONDS, 4);
    expect(simHit.damageBySource.assistMechSynergy).toBeGreaterThan(0);
    // Prism hit enemies so prism itself granted 0 empty-deck energy, and mech_synergy must NOT double-dip energy
    expect(simHit.squad[0]!.energy).toBe(0);

    // Repeating mechanic trigger immediately while cooldownTimer > 0 must NOT proc mech_synergy again
    const mechDmgAfterFirst = simHit.damageBySource.assistMechSynergy;
    triggerCrystalPrismResonance(simHit, boss.x, boss.y + 40);
    expect(mech.procCount).toBe(1);
    expect(simHit.damageBySource.assistMechSynergy).toBe(mechDmgAfterFirst);

    // 2. Empty trigger deck: grants +2 leader energy only, deals 0 cross-deck damage
    const simEmpty = createTableSimulation(640, 9403, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox', 'shroom_calf'],
      disableBreezeNudge: true,
    });
    // Clear upper-deck enemies so upper deck is empty while lower-deck enemies remain alive
    for (const e of simEmpty.enemies) {
      if (e.deck === 'upper') {
        e.alive = false;
        e.hp = 0;
        e.collider.active = false;
      }
    }
    const lowerTarget = simEmpty.enemies.find((e) => e.deck === 'lower' && e.alive)!;
    const lowerHpBefore = lowerTarget.hp;
    const upperPlate = simEmpty.pressurePlates.find((p) => p.deck === 'upper')!;
    const upVis = upperPlate.getVisualState();
    simEmpty.squad[0]!.energy = 0;
    const b = simEmpty.world.ball;
    b.inLaunchLane = false;
    b.atPlungerRest = false;
    b.x = upVis.x;
    b.y = upVis.y;
    b.vx = 0;
    b.vy = 0;
    stepRoomFrame(simEmpty, 1 / 60, IDLE);
    simEmpty.eventBus.flush();

    expect(lowerTarget.hp).toBe(lowerHpBefore);
    expect(simEmpty.damageBySource.assistMechSynergy).toBe(0);
    expect(simEmpty.supportPassives[0]!.procCount).toBe(1);
    // Pressure plate empty-deck (+4) + mech_synergy empty-deck (+2) = 6 energy
    expect(simEmpty.squad[0]!.energy).toBeCloseTo(4 + MECH_SYNERGY_EMPTY_DECK_ENERGY, 3);
  });

  it('enforces combo_bolt 12-combo Lv.1 threshold, 0.55x baseAtk damage, assistComboBolt attribution, and same-deck targeting', () => {
    const sim = createTableSimulation(640, 9404, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3, // Upper-deck Boss + summon; lower deck is empty
      squadIds: ['bubble_otter', 'ember_fox'],
      skillLevels: { ember_fox: 1 },
      disableBreezeNudge: true,
    });
    const bolt = sim.supportPassives[0]!;
    expect(bolt.kind).toBe('combo_bolt');
    expect(bolt.triggerEvery).toBe(12);
    expect(bolt.effectiveValue).toBeCloseTo(0.55, 5);

    const boss = sim.enemies.find((e) => e.isBoss)!;
    boss.hp = 5000;
    const upperBumper = sim.layout.bumpers.find((b) => b.y < 640)!;
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    // 11 hits must not fire yet
    for (let i = 0; i < 11; i += 1) {
      ball.x = upperBumper.x;
      ball.y = upperBumper.y + upperBumper.radius + ball.radius - 1;
      ball.vx = 0;
      ball.vy = -420;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(bolt.procCount).toBe(0);
    expect(sim.damageBySource.assistComboBolt).toBe(0);

    // 12th hit on upper deck fires exactly 1 bolt for round(baseAtk * 0.55) and records assistComboBolt
    const expectedBoltDmg = Math.max(1, Math.round(sim.baseAtk * bolt.effectiveValue));
    ball.x = upperBumper.x;
    ball.y = upperBumper.y + upperBumper.radius + ball.radius - 1;
    ball.vx = 0;
    ball.vy = -420;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(bolt.procCount).toBe(1);
    expect(sim.damageBySource.assistComboBolt).toBe(expectedBoltDmg);
    expect(sim.damageBySource.assistPassive).toBe(expectedBoltDmg);

    // Triggering 12 combos on empty lower deck must NEVER deal cross-deck damage to upper enemies
    const upperHpBeforeLower = sim.enemies
      .filter((e) => e.deck === 'upper')
      .reduce((sum, e) => sum + e.hp, 0);
    const lowerBumper = sim.layout.bumpers.find((b) => b.y >= 640)!;
    for (let i = 0; i < 12; i += 1) {
      ball.x = lowerBumper.x;
      ball.y = lowerBumper.y + lowerBumper.radius + ball.radius - 1;
      ball.vx = 0;
      ball.vy = -420;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    const upperHpAfterLower = sim.enemies
      .filter((e) => e.deck === 'upper')
      .reduce((sum, e) => sum + e.hp, 0);
    expect(upperHpAfterLower).toBe(upperHpBeforeLower);
    expect(sim.damageBySource.assistComboBolt).toBe(expectedBoltDmg);
    expect(bolt.procCount).toBe(2);
  });

  it('settles heart_sustain clear heal strictly once per full table (never on Wave 1->2 or Wave 2->3) and preserves once-per-table drain shield', () => {
    const sim = createTableSimulation(640, 9405, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1, // Continuous 3-wave table starting at Wave 1
      squadIds: ['ember_fox', 'bubble_otter'], // bubble_otter Lv.1 => +5 HP table-clear heal, 5 HP first-drain shield
      hp: 60,
      maxHp: 100,
      disableBreezeNudge: true,
    });
    const sustain = sim.supportPassives[0]!;
    expect(sustain.kind).toBe('heart_sustain');

    // Consume the once-per-table first-drain shield in Wave 1
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = sim.layout.playfieldCenterX;
    ball.y = sim.layout.height + 24;
    ball.vx = 0;
    ball.vy = 400;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(sim.hp).toBe(55); // 60 - (10 - 5)
    expect(sustain.firstDrainShieldAvailable).toBe(false);
    const procsBeforeWaveClear = sustain.procCount;

    // Clear Wave 1 -> should heal ONLY base WAVE_CLEAR_HEAL_HP (+5), NOT heart_sustain
    for (const e of sim.enemies) {
      e.alive = false;
      e.hp = 0;
      e.collider.active = false;
    }
    // Trigger checkRoomOrWaveCleared via stepRoomFrame after reviving 1 enemy with 1 HP and hitting via ult?
    // Simpler: revive 1 enemy on upper deck, unlock it, and defeat it with a direct ball collision (avoiding ult resonance)
    const w1 = sim.enemies[0]!;
    w1.alive = true;
    w1.hp = 1;
    w1.collider.active = true;
    sim.unlockedSet.add(w1.creatureId);
    ball.respawnTimer = 0;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = w1.x;
    ball.y = w1.y + w1.radius + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -520;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(sim.waveTransitionTimer).toBeGreaterThan(0);
    expect(sim.hp).toBe(55 + WAVE_CLEAR_HEAL_HP); // 60 HP (no heart_sustain bonus on Wave 1 clear)
    expect(sustain.procCount).toBe(procsBeforeWaveClear);

    // Advance past Wave 1->2 transition; firstDrainShieldAvailable must remain false (not reset)
    for (let f = 0; f < Math.ceil(WAVE_TRANSITION_DURATION * 60) + 5; f += 1) {
      ball.x = 166;
      ball.y = 480;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(sim.waveIndex).toBe(1);
    expect(sustain.firstDrainShieldAvailable).toBe(false);

    // Clear Wave 2 -> again ONLY base WAVE_CLEAR_HEAL_HP (+5), NOT heart_sustain
    for (let i = 1; i < sim.enemies.length; i += 1) {
      sim.enemies[i]!.alive = false;
      sim.enemies[i]!.hp = 0;
      sim.enemies[i]!.collider.active = false;
    }
    const w2 = sim.enemies[0]!;
    w2.hp = 1;
    sim.unlockedSet.add(w2.creatureId);
    ball.x = w2.x;
    ball.y = w2.y + w2.radius + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -520;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(sim.hp).toBe(55 + WAVE_CLEAR_HEAL_HP * 2);
    expect(sustain.procCount).toBe(procsBeforeWaveClear);

    // Advance into Wave 3 (Boss) and defeat Boss via direct ball hit -> triggers heart_sustain ONCE (+5 HP)
    for (let f = 0; f < Math.ceil(WAVE_TRANSITION_DURATION * 60) + 5; f += 1) {
      ball.x = 166;
      ball.y = 480;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(sim.waveIndex).toBe(2);
    const boss = sim.enemies.find((e) => e.isBoss)!;
    boss.hp = 1;
    ball.x = boss.x;
    ball.y = boss.y + boss.radius + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -520;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(sim.status).toBe('victory');
    expect(sim.hp).toBe(55 + WAVE_CLEAR_HEAL_HP * 2 + 5); // strictly 1 heart_sustain table-clear heal, multiple of 5
    expect(sim.hp % HP_PER_HALF_HEART).toBe(0);
    expect(sustain.procCount).toBe(procsBeforeWaveClear + 1);
  });

  it('activates coin_rank_boost direct ball damage conversion strictly at Rank Lv.5 and attributes it to ballDirect', () => {
    // Compare identical baseAtk teams: clover_cat (baseAtk 18, coin_rank_boost) vs cotton_sheep (baseAtk 18, heart_sustain)
    const runHitAtRank = (
      supportId: 'clover_cat' | 'cotton_sheep',
      rankLevel: number,
      skillLevel = 1,
    ) => {
      const sim = createTableSimulation(640, 9406, {
        mode: 'dungeon',
        tableNumber: 1,
        stage: 3,
        squadIds: ['ember_fox', supportId],
        skillLevels: { [supportId]: skillLevel },
        rankLevel,
        disableBreezeNudge: true,
      });
      const boss = sim.enemies.find((e) => e.isBoss)!;
      boss.hp = 5000;
      const b = sim.world.ball;
      b.inLaunchLane = false;
      b.atPlungerRest = false;
      b.x = boss.x;
      b.y = boss.y + boss.radius + b.radius - 2;
      b.vx = 0;
      b.vy = -600;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
      return {
        dmg: 5000 - boss.hp,
        ballDirect: sim.damageBySource.ballDirect,
        assistPassive: sim.damageBySource.assistPassive,
      };
    };

    // Before Rank Lv.5 (Rank Lv.4): coin_rank_boost must NOT trigger ball damage conversion early
    const r4Neutral = runHitAtRank('cotton_sheep', 4, 4);
    const r4Clover = runHitAtRank('clover_cat', 4, 4);
    expect(r4Clover.dmg).toBe(r4Neutral.dmg);

    // At Rank Lv.5: Lv.1 grants +6%, Lv.4 grants +12%, all attributed strictly to ballDirect
    const r5Neutral = runHitAtRank('cotton_sheep', 5, 1);
    const r5CloverLv1 = runHitAtRank('clover_cat', 5, 1);
    const r5CloverLv4 = runHitAtRank('clover_cat', 5, 4);
    expect(r5CloverLv1.dmg).toBeGreaterThan(r5Neutral.dmg);
    expect(r5CloverLv4.dmg).toBeGreaterThan(r5CloverLv1.dmg);
    expect(r5CloverLv1.dmg / r5Neutral.dmg).toBeCloseTo(1.06, 1);
    expect(r5CloverLv4.dmg / r5Neutral.dmg).toBeCloseTo(1.12, 1);
    expect(r5CloverLv4.ballDirect).toBe(r5CloverLv4.dmg);
    expect(r5CloverLv4.assistPassive).toBe(0);
    expect(ULT_BOSS_CHARGE_CUT).toBeCloseTo(0.55, 5);
  });
});

describe('Table 4 (Magma Forge) exclusive mechanics and strict same-deck invariants', () => {
  it('heats Forge Anvil over 3 hits, grants 2.5s Tempered Ball (+20% ballDirect + 0.15 stagger), and slams upper-deck enemies only + spawns 2 slag motes', () => {
    const sim = createTableSimulation(640, 9501, {
      mode: 'dungeon',
      tableNumber: 4,
      stage: 1,
      squadIds: ['ember_fox', 'shroom_calf'],
      disableBreezeNudge: true,
    });
    expect(sim.forgeAnvil).not.toBeNull();
    const anvil = sim.layout.forgeAnvil!;
    const upperEnemies = sim.enemies.filter((e) => e.deck === 'upper');
    const lowerEnemies = sim.enemies.filter((e) => e.deck === 'lower');
    expect(upperEnemies.length).toBe(2);
    expect(lowerEnemies.length).toBe(2);

    const upperHpBefore = upperEnemies.map((e) => e.hp);
    const lowerHpBefore = lowerEnemies.map((e) => e.hp);
    for (const u of upperEnemies) u.chargeProgress = 0.5;

    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    const strikeAnvil = () => {
      ball.x = anvil.x;
      ball.y = anvil.y + anvil.radius + ball.radius - 1;
      ball.vx = 0;
      ball.vy = -460;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
      // Advance past 0.25s hit cooldown safely in open air
      for (let f = 0; f < 18; f += 1) {
        ball.x = 166;
        ball.y = 480;
        ball.vx = 0;
        ball.vy = 0;
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
      }
    };

    // Hit 1 & 2 build heat and grant 2.5s Tempered Ball
    strikeAnvil();
    expect(sim.forgeAnvilHeat).toBe(1);
    expect(sim.temperedBallTimer).toBeGreaterThan(2.0);
    strikeAnvil();
    expect(sim.forgeAnvilHeat).toBe(2);
    expect(upperEnemies.map((e) => e.hp)).toEqual(upperHpBefore);

    // Hit 3 resets heat to 0, slams all upper enemies (tableMechanic), staggers charge, spawns 2 slag PickupMotes, never touches lower deck
    const slamDmgExpected = Math.max(2, Math.round(sim.baseAtk * 1.15));
    const tableDmgBefore = sim.damageBySource.tableMechanic;
    strikeAnvil();
    expect(sim.forgeAnvilHeat).toBe(0);
    expect(sim.pickupMotes.length).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < upperEnemies.length; i += 1) {
      expect(upperEnemies[i]!.hp).toBeLessThanOrEqual(upperHpBefore[i]! - slamDmgExpected);
      expect(upperEnemies[i]!.chargeProgress).toBeLessThan(0.5);
    }
    expect(lowerEnemies.map((e) => e.hp)).toEqual(lowerHpBefore);
    expect(sim.damageBySource.tableMechanic).toBeGreaterThanOrEqual(
      tableDmgBefore + slamDmgExpected * upperEnemies.length,
    );

    // Tempered Ball (+20% ballDirect) boosts the next single direct enemy hit and is then consumed
    const target = upperEnemies[0]!;
    target.hp = 5000;
    target.hitCooldown = 0;
    sim.temperedBallTimer = 2.5;
    const directBefore = sim.damageBySource.ballDirect;
    ball.x = target.x;
    ball.y = target.y + target.radius + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -520;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    const temperedDmg = sim.damageBySource.ballDirect - directBefore;
    expect(sim.temperedBallTimer).toBe(0);
    expect(temperedDmg).toBeGreaterThan(0);

    // Follow-up hit without Tempered Ball deals strictly less damage at identical speed
    target.hitCooldown = 0;
    target.broken = false;
    sim.combo = 1;
    const directBeforePlain = sim.damageBySource.ballDirect;
    ball.x = target.x;
    ball.y = target.y + target.radius + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -520;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    const plainDmg = sim.damageBySource.ballDirect - directBeforePlain;
    expect(temperedDmg).toBeGreaterThan(plainDmg);
  });

  it('triggers Furnace Bellows empty-deck boost (+4 energy + 6s bellowsBoostTimer, never cross-deck) and 9s counter Guard Post strictly on lower deck', () => {
    const sim = createTableSimulation(640, 9502, {
      mode: 'dungeon',
      tableNumber: 4,
      stage: 1,
      squadIds: ['ember_fox'],
      disableBreezeNudge: true,
    });
    const upperEnemies = sim.enemies.filter((e) => e.deck === 'upper');
    const lowerEnemies = sim.enemies.filter((e) => e.deck === 'lower');
    const ring = sim.layout.myceliumRing!;
    const gp = sim.layout.guardPost!;
    expect(gp.durationSeconds).toBe(9);

    // Clear lower deck enemies to test empty-lower-deck Bellows Boost & Guard Post fallback
    for (const le of lowerEnemies) {
      le.alive = false;
      le.hp = 0;
      le.collider.active = false;
    }
    const upperHpBefore = upperEnemies.map((e) => e.hp);
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    // Charge Bellows ring 3 times
    for (let i = 0; i < 3; i += 1) {
      ball.x = ring.x;
      ball.y = ring.y;
      ball.vx = 0;
      ball.vy = -120;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
      for (let f = 0; f < 38; f += 1) {
        ball.x = 166;
        ball.y = 1040;
        ball.vx = 0;
        ball.vy = 0;
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
      }
    }

    // Must never damage upper deck; must activate 6s bellowsBoostTimer and raise 9s Guard Post
    expect(upperEnemies.map((e) => e.hp)).toEqual(upperHpBefore);
    expect(sim.bellowsBoostTimer).toBeGreaterThan(4.5);
    expect(sim.guardPost?.isActive()).toBe(true);

    // Climbing left return rail and exiting upper mouth (y < 512) grants 2.5s Tempered Ball
    sim.temperedBallTimer = 0;
    ball.x = 28;
    ball.y = 700;
    ball.vx = 0;
    ball.vy = -500;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    ball.x = 28;
    ball.y = 500;
    ball.vx = 40;
    ball.vy = -480;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(sim.temperedBallTimer).toBeGreaterThan(2.0);

    // Guard Post counter-fire when lower deck is empty -> +2 energy, never hits upper deck
    const upperHpBeforeGuardPost = upperEnemies.map((e) => e.hp);
    const leader = sim.squad[0]!;
    leader.energy = 0;
    sim.guardPostCounterCooldown = 0;
    ball.x = gp.x;
    ball.y = gp.y - gp.radius - ball.radius + 1;
    ball.vx = 0;
    ball.vy = 320;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(upperEnemies.map((e) => e.hp)).toEqual(upperHpBeforeGuardPost);
    expect(leader.energy).toBeGreaterThanOrEqual(5); // +3 guard-post hit +2 empty-deck counter

    // Revive one lower enemy -> Guard Post counter-fire hits lower enemy (DMG_TABLE) after 0.6s cooldown
    const lowerTarget = lowerEnemies[0]!;
    lowerTarget.alive = true;
    lowerTarget.hp = 500;
    lowerTarget.collider.active = true;
    sim.guardPostCounterCooldown = 0;
    const expectedSparkDmg = Math.max(1, Math.round(sim.baseAtk * 0.55));
    const tableDmgBefore = sim.damageBySource.tableMechanic;
    ball.x = gp.x;
    ball.y = gp.y - gp.radius - ball.radius + 1;
    ball.vx = 0;
    ball.vy = 320;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(lowerTarget.hp).toBe(500 - expectedSparkDmg);
    expect(sim.damageBySource.tableMechanic).toBe(tableDmgBefore + expectedSparkDmg);
    expect(upperEnemies.map((e) => e.hp)).toEqual(upperHpBeforeGuardPost);
  });

  it('applies Table 4 Molten Hammer (+25% ballDirect molten vulnerability) and triggers 95u same-deck iron-spark splash every 2 direct hits', () => {
    const sim = createTableSimulation(640, 9503, {
      mode: 'dungeon',
      tableNumber: 4,
      stage: 1,
      squadIds: ['ember_fox'],
      disableBreezeNudge: true,
    });
    const upperA = sim.enemies.find((e) => e.deck === 'upper')!;
    const upperB = sim.enemies.filter((e) => e.deck === 'upper')[1]!;
    const lowerA = sim.enemies.find((e) => e.deck === 'lower')!;

    // Place upperB within 95u of upperA to verify 2nd-hit splash radius; lowerA is on lower deck
    (upperB as { x: number; y: number }).x = upperA.x + 80;
    (upperB as { x: number; y: number }).y = upperA.y;
    upperB.collider.x = upperB.x;
    upperB.collider.y = upperB.y;
    upperA.hp = 5000;
    upperB.hp = 5000;
    const lowerHpBefore = lowerA.hp;

    // Activate Molten Hammer 10s enchant
    sim.ballEnchantKind = 'molten-hammer';
    sim.ballEnchantTimer = 10;
    sim.moltenHammerHitCount = 0;

    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    // Hit 1: sets moltenVulnerableTimer = 4, deals +25% ballDirect, no spark splash yet
    const directBefore = sim.damageBySource.ballDirect;
    const tableBefore = sim.damageBySource.tableMechanic;
    ball.x = upperA.x;
    ball.y = upperA.y + upperA.radius + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -520;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(upperA.moltenVulnerableTimer).toBeGreaterThan(3.8);
    expect(sim.damageBySource.ballDirect).toBeGreaterThan(directBefore);
    expect(upperB.hp).toBe(5000);
    expect(sim.damageBySource.tableMechanic).toBe(tableBefore);

    // Hit 2: triggers 95u same-deck iron-spark splash hitting upperB (tableMechanic) but never lowerA
    upperA.hitCooldown = 0;
    const expectedSplash = Math.max(1, Math.round(sim.baseAtk * 0.45));
    ball.x = upperA.x;
    ball.y = upperA.y + upperA.radius + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -520;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(upperB.hp).toBe(5000 - expectedSplash);
    expect(sim.damageBySource.tableMechanic).toBe(tableBefore + expectedSplash);
    expect(lowerA.hp).toBe(lowerHpBefore);
  });
});

describe('Elevated Wireform Ramp (Tables 1-4)', () => {
  it('triggers Half-Ramp Reject on low-speed approach without boarding elevated layer', () => {
    const sim = createTableSimulation(640, 9601, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      disableBreezeNudge: true,
    });
    const ramp = sim.layout.elevatedRamps![0]!;
    let rejects = 0;
    let enters = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'ramp-reject') rejects += 1;
      if (ev.kind === 'ramp-enter') enters += 1;
    });

    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = ramp.entryX - ramp.entryDirX * 14;
    ball.y = ramp.entryY - ramp.entryDirY * 14;
    // Approach speed 320 (within [220, 480)) -> must reject, not board
    ball.vx = ramp.entryDirX * 320;
    ball.vy = ramp.entryDirY * 320;

    for (let f = 0; f < 6; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    expect(enters).toBe(0);
    expect(rejects).toBe(1);
    expect(ball.elevation).toBe('playfield');
    expect(ball.rampRide).toBeNull();
    // Velocity along entryDir must be reversed (pushed back down)
    const vAlong = ball.vx * ramp.entryDirX + ball.vy * ramp.entryDirY;
    expect(vAlong).toBeLessThan(0);
  });

  it('boards elevated layer on high-speed shot, flies over lower bumpers & enemies with zero collisions, and lands in right inlane within ~1s', () => {
    for (const tableNumber of [1, 2, 3, 4] as const) {
      const sim = createTableSimulation(640, 9610 + tableNumber, {
        mode: 'dungeon',
        tableNumber,
        stage: 1,
        disableBreezeNudge: true,
      });
      const ramp = sim.layout.elevatedRamps![0]!;
      const midSample = ramp.lut[Math.floor(ramp.lut.length * 0.45)]!;

      // Place a lower enemy directly underneath the elevated ramp spine
      const lowerEnemy = sim.enemies.find((e) => e.deck === 'lower' && e.alive)!;
      Object.assign(lowerEnemy, { x: midSample.x, y: midSample.y });
      lowerEnemy.collider.x = midSample.x;
      lowerEnemy.collider.y = midSample.y;
      lowerEnemy.hp = 5000;

      let entered = false;
      let completed = false;
      let bumperHits = 0;
      let directHitsDuringFlight = 0;
      sim.eventBus.subscribe((ev) => {
        if (ev.kind === 'ramp-enter') entered = true;
        if (ev.kind === 'ramp-complete') completed = true;
        if (ev.kind === 'bumper-hit') bumperHits += 1;
      });

      const ball = sim.world.ball;
      ball.inLaunchLane = false;
      ball.atPlungerRest = false;
      ball.x = ramp.entryX - ramp.entryDirX * 14;
      ball.y = ramp.entryY - ramp.entryDirY * 14;
      ball.vx = ramp.entryDirX * 720;
      ball.vy = ramp.entryDirY * 720;

      let maxZ = 0;
      let flightSeconds = 0;
      for (let f = 0; f < 120; f += 1) {
        const directBefore = sim.damageBySource.ballDirect;
        const wasElevated = ball.elevation === 'elevated';
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
        if (ball.elevation === 'elevated') {
          flightSeconds += 1 / 60;
          if (ball.rampZ > maxZ) maxZ = ball.rampZ;
        }
        if (wasElevated && ball.elevation === 'elevated') {
          if (sim.damageBySource.ballDirect > directBefore) {
            directHitsDuringFlight += 1;
          }
        }
        if (completed) break;
      }

      expect(entered).toBe(true);
      expect(completed).toBe(true);
      expect(maxZ).toBeGreaterThan(0.9);
      expect(flightSeconds).toBeGreaterThan(0.6);
      expect(flightSeconds).toBeLessThan(1.4);
      expect(bumperHits).toBe(0);
      expect(directHitsDuringFlight).toBe(0);
      expect(ball.elevation).toBe('playfield');
      expect(ball.rampZ).toBe(0);
      expect(ball.rampRide).toBeNull();
      // Landed cleanly inside right inlane heading downward toward right flipper
      expect(Math.abs(ball.x - ramp.exitX)).toBeLessThan(8);
      expect(ball.vy).toBeGreaterThanOrEqual(260);
    }
  });

  it('supports two balls riding the elevated ramp simultaneously without blocking each other', () => {
    const sim = createTableSimulation(640, 9620, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
      disableBreezeNudge: true,
    });
    const ramp = sim.layout.elevatedRamps![0]!;
    let completions = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'ramp-complete') completions += 1;
    });

    const ball1 = sim.world.ball;
    ball1.inLaunchLane = false;
    ball1.atPlungerRest = false;
    ball1.x = ramp.entryX - ramp.entryDirX * 14;
    ball1.y = ramp.entryY - ramp.entryDirY * 14;
    ball1.vx = ramp.entryDirX * 680;
    ball1.vy = ramp.entryDirY * 680;

    // Step 4 frames so ball1 boards first
    for (let f = 0; f < 4; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(ball1.elevation).toBe('elevated');

    // Spawn second ball right behind ball1 aiming into the same ramp entrance
    const ball2 = spawnExtraBall(
      sim.world,
      ramp.entryX - ramp.entryDirX * 14,
      ramp.entryY - ramp.entryDirY * 14,
      ramp.entryDirX * 700,
      ramp.entryDirY * 700,
    )!;
    expect(ball2).not.toBeNull();

    let bothElevatedAtOnce = false;
    for (let f = 0; f < 130; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
      if (ball1.elevation === 'elevated' && ball2.elevation === 'elevated') {
        bothElevatedAtOnce = true;
      }
      if (completions >= 2) break;
    }

    expect(bothElevatedAtOnce).toBe(true);
    expect(completions).toBe(2);
    expect(ball1.elevation).toBe('playfield');
    expect(ball2.elevation).toBe('playfield');
  });

  it('accumulates Ramp Chain, boosts next ballDirect hit + charge shave via Ramp Surge, and grants 3-chain master PickupMotes & coins', () => {
    const sim = createTableSimulation(640, 9630, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      disableBreezeNudge: true,
    });
    const ramp = sim.layout.elevatedRamps![0]!;
    for (const e of sim.enemies) e.hp = 5000;

    const completeOneRide = () => {
      const b = sim.world.ball;
      b.inLaunchLane = false;
      b.atPlungerRest = false;
      b.rampExitCooldown = 0;
      b.rampWasInEntry = false;
      b.x = ramp.entryX - ramp.entryDirX * 14;
      b.y = ramp.entryY - ramp.entryDirY * 14;
      b.vx = ramp.entryDirX * 760;
      b.vy = ramp.entryDirY * 760;
      const startDone = sim.rampCompletions;
      for (let f = 0; f < 120 && sim.rampCompletions === startDone; f += 1) {
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
      }
    };

    // Measure baseline direct hit damage without Ramp Surge
    const lowerEnemy = sim.enemies.find((e) => e.deck === 'lower' && e.alive)!;
    lowerEnemy.chargeProgress = 0.5;
    const b = sim.world.ball;
    b.inLaunchLane = false;
    b.atPlungerRest = false;
    b.x = lowerEnemy.x;
    b.y = lowerEnemy.y + lowerEnemy.radius + b.radius - 2;
    b.vx = 0;
    b.vy = -520;
    const direct0 = sim.damageBySource.ballDirect;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    const baseHitDmg = sim.damageBySource.ballDirect - direct0;
    expect(baseHitDmg).toBeGreaterThan(0);

    // Complete 3 consecutive ramp rides
    completeOneRide();
    expect(sim.rampComboCount).toBe(1);
    expect(sim.rampSurgeBonus).toBeCloseTo(0.2, 5);
    expect(sim.rampSurgeTimer).toBeGreaterThan(3.0);

    completeOneRide();
    expect(sim.rampComboCount).toBe(2);
    expect(sim.rampSurgeBonus).toBeCloseTo(0.3, 5);

    const motesBefore3 = sim.pickupMotes.length;
    const coinsBefore3 = sim.chestBonusCoins;
    completeOneRide();
    expect(sim.rampComboCount).toBe(3);
    expect(sim.rampSurgeBonus).toBeCloseTo(0.4, 5);
    expect(sim.pickupMotes.length).toBeGreaterThanOrEqual(motesBefore3 + 2);
    // 3rd ride awards Math.min(6, 2+3)=5 + 5 master bonus = +10 coins
    expect(sim.chestBonusCoins).toBeGreaterThanOrEqual(coinsBefore3 + 10);

    // Next direct hit consumes Ramp Surge (+40% ballDirect + extra 0.12 charge shave)
    lowerEnemy.hitCooldown = 0;
    lowerEnemy.broken = false;
    lowerEnemy.chargeProgress = 0.5;
    sim.combo = 0;
    b.x = lowerEnemy.x;
    b.y = lowerEnemy.y + lowerEnemy.radius + b.radius - 2;
    b.vx = 0;
    b.vy = -520;
    const directBeforeSurge = sim.damageBySource.ballDirect;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    const surgeHitDmg = sim.damageBySource.ballDirect - directBeforeSurge;
    expect(surgeHitDmg).toBeGreaterThan(baseHitDmg);
    expect(sim.rampSurgeTimer).toBe(0);
    expect(sim.rampSurgeBonus).toBe(0);
    // Charge bar shaved by at least 0.12 base + 0.12 Ramp Surge = 0.24
    expect(lowerEnemy.chargeProgress).toBeLessThan(0.3);
  });

  it('never damages upper-deck enemies when lower deck is empty, extends Ramp Surge to 4.5s, and respects 3s ult charge lock', () => {
    const sim = createTableSimulation(640, 9640, {
      mode: 'dungeon',
      tableNumber: 3,
      stage: 3, // Boss on upper deck; lower deck is empty
      disableBreezeNudge: true,
    });
    const ramp = sim.layout.elevatedRamps![0]!;
    const upperEnemies = sim.enemies.filter((e) => e.deck === 'upper' && e.alive);
    expect(upperEnemies.length).toBeGreaterThan(0);
    expect(sim.enemies.filter((e) => e.deck === 'lower' && e.alive).length).toBe(0);
    const upperHpBefore = upperEnemies.map((e) => e.hp);

    // Engage 3s post-ult charge lock and zero energy
    sim.ultChargeLockTimer = 3.0;
    sim.squad[0]!.energy = 0;

    let completeEvent: { value: number; secondaryValue: number } | null = null;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'ramp-complete') {
        completeEvent = { value: ev.value, secondaryValue: ev.secondaryValue };
      }
    });

    const b = sim.world.ball;
    b.inLaunchLane = false;
    b.atPlungerRest = false;
    b.x = ramp.entryX - ramp.entryDirX * 14;
    b.y = ramp.entryY - ramp.entryDirY * 14;
    b.vx = ramp.entryDirX * 760;
    b.vy = ramp.entryDirY * 760;

    for (let f = 0; f < 120 && !completeEvent; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    expect(completeEvent).not.toBeNull();
    expect(completeEvent!.secondaryValue).toBe(0);
    // 0 cross-deck damage to upper enemies!
    expect(upperEnemies.map((e) => e.hp)).toEqual(upperHpBefore);
    expect(sim.damageBySource.tableMechanic).toBe(0);
    // Surge extended to 4.5s on empty lower deck
    expect(sim.rampSurgeTimer).toBeGreaterThan(4.3);
    // Leader energy stayed 0 because 3s ultChargeLockTimer was active
    expect(sim.squad[0]!.energy).toBe(0);
  });
});
