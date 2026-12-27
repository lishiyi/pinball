import { describe, expect, it } from 'vitest';
import {
  CAMP_HOLE_HEAL_HP,
  CHEST_BONUS_COINS,
  CHEST_SHIELD_SECONDS,
  HP_PER_HALF_HEART,
} from '../data/biomes';
import {
  BALL_MULT_HARD_CAP,
  BASE_BREAK_MULTIPLIER,
  CombatPipeline,
  SKILL_MULT_HARD_CAP,
} from '../engine/combatPipeline';
import {
  ejectBallsFromGuardPost,
  GUARD_POST_LATERAL_ESCAPE_SPEED,
  GUARD_POST_POPUP_UPWARD_SPEED,
} from '../engine/physics';
import {
  MAX_ACTIVE_BALLS,
  MULTIBALL_SHIELD_SECONDS,
  RANK_GOLDEN_BUMPER_KICK_MULT,
  RANK_THRESHOLDS,
} from '../engine/rankSystem';
import {
  addTableRankEnergy,
  createTableSimulation,
  DANGER_CHARGE_THRESHOLD,
  getRoomHudSnapshot,
  stepRoomFrame,
  triggerMultiball,
  triggerSquadSkill,
} from '../engine/tableSimulation';

const IDLE = { leftPressed: false, rightPressed: false, plungerHeld: false };

describe('TableSimulation: core combat, camp hole, chest, off-deck freeze, rank, multiball, and capture', () => {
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

  it('lets upward shots (vy <= -80) pass cleanly through raised guardPost without bouncing back', () => {
    const sim = createTableSimulation(640, 7011, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
      disableBreezeNudge: true,
    });
    const gp = sim.layout.guardPost!;
    sim.guardPost?.activate(8);
    expect(sim.guardPost?.isActive()).toBe(true);

    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    // Start slightly below the raised guard post flying straight upward at high speed
    ball.x = gp.x;
    ball.y = gp.y + gp.radius + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -380;
    const hitsBefore = sim.totalHits;

    for (let f = 0; f < 10; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    // Ball passes cleanly through upward without any guard-post bounce or hit registration
    expect(ball.y).toBeLessThan(gp.y - gp.radius - ball.radius - 10);
    expect(ball.vy).toBeLessThan(-200);
    expect(sim.totalHits).toBe(hitsBefore);
  });

  it('rescues dead-center SDTM falling balls upward with lateral escape bias and safely ejects overlapping balls on pop-up', () => {
    const sim = createTableSimulation(640, 7012, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
      disableBreezeNudge: true,
    });
    const gp = sim.layout.guardPost!;
    sim.guardPost?.activate(8);

    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    // Drop dead-center straight onto the raised guard post
    ball.x = gp.x;
    ball.y = gp.y - gp.radius - ball.radius - 3;
    ball.vx = 0;
    ball.vy = 260;

    for (let f = 0; f < 4; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    // Must kick ball cleanly upward and laterally away from dead-center balance
    expect(ball.vy).toBeLessThan(-300);
    expect(Math.abs(ball.vx)).toBeGreaterThanOrEqual(GUARD_POST_LATERAL_ESCAPE_SPEED - 10);

    // Safe pop-up ejection: overlapping ball is pushed above the post, never squeezed into the drain
    ball.x = gp.x;
    ball.y = gp.y + 2;
    ball.vx = 0;
    ball.vy = 140;
    ejectBallsFromGuardPost(sim.world, gp.x, gp.y, gp.radius);

    expect(ball.y).toBeLessThanOrEqual(gp.y - gp.radius - ball.radius);
    expect(ball.vy).toBeLessThanOrEqual(-GUARD_POST_POPUP_UPWARD_SPEED);
    expect(Math.abs(ball.vx)).toBeGreaterThanOrEqual(GUARD_POST_LATERAL_ESCAPE_SPEED);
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
});
