import { describe, expect, it } from 'vitest';
import { CAMP_HOLE_HEAL_HP, CHEST_BONUS_COINS, CHEST_SHIELD_SECONDS } from '../data/biomes';
import {
  BALL_MULT_HARD_CAP,
  BASE_BREAK_MULTIPLIER,
  CombatPipeline,
  SKILL_MULT_HARD_CAP,
} from '../engine/combatPipeline';
import {
  createTableSimulation,
  DANGER_CHARGE_THRESHOLD,
  getRoomHudSnapshot,
  stepRoomFrame,
  triggerSquadSkill,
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
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;

    // Triggering squad skill interrupts danger-window enemy immediately
    expect(triggerSquadSkill(sim, 0)).toBe(true);
    expect(target.broken).toBe(true);
    expect(target.chargeProgress).toBe(0);
  });

  it('heals +12 HP once per stage in warm camp hole, then dims & instant-ejects with +5 energy only', () => {
    const sim = createTableSimulation(640, 3100, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      hp: 60,
      maxHp: 100,
    });
    const hole = sim.layout.campHole!;
    const ball = sim.world.ball;

    // First entry -> holds 0.4s, heals +12 HP, dims hole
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
    const energyBeforeRepeat = sim.squad[0]!.energy;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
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
    s3.squad[0]!.energy = s3.squad[0]!.maxEnergy;
    triggerSquadSkill(s3, 0);

    expect(boss.alive).toBe(false);
    expect(s3.enemies.every((e) => !e.alive)).toBe(true);
    expect(s3.status).toBe('victory');
  });

  it('flags cross-deck offscreen enemy charge in HUD snapshot when ball is on lower deck', () => {
    const sim = createTableSimulation(640, 6666, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 2, // Stage 2 elite & guards are on upper deck; chest is on lower deck
    });
    // Camera starts at lower deck (cameraY = 640); advance upper elite charge into danger window
    sim.enemies[0]!.chargeProgress = 0.8;
    const hud = getRoomHudSnapshot(sim);

    expect(hud.activeDeck).toBe('lower');
    expect(hud.chargingEnemyDeck).toBe('upper');
    expect(hud.chargingEnemyOffscreen).toBe(true);
    expect(hud.chargingEnemyDanger).toBe(true);
  });

  it('triggers top star rollover only once during 0.25s dwell (~120 substeps) and re-triggers with +2 energy after exit + cooldown', () => {
    const sim = createTableSimulation(640, 7001, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['ember_fox'],
      autoSkill: true,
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

  it('restricts aoe_scorch and star_burst upward lift to descending balls below y=240 and throttles autoSkill', () => {
    const sim = createTableSimulation(640, 7002, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['ember_fox', 'stardust_hamster'],
      autoSkill: true,
    });
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    // 1. Upper playfield (y <= 240) descending -> no upward lift from aoe_scorch
    ball.x = 166;
    ball.y = 180;
    ball.vy = 120;
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    expect(triggerSquadSkill(sim, 0)).toBe(true);
    expect(ball.vy).toBe(120);

    // 2. Lower playfield (y > 240) ascending (vy <= 0) -> no upward lift from star_burst
    ball.y = 420;
    ball.vy = -120;
    sim.squad[1]!.energy = sim.squad[1]!.maxEnergy;
    expect(triggerSquadSkill(sim, 1)).toBe(true);
    expect(ball.vy).toBe(-120);

    // 3. Mid/lower playfield (y > 240) descending (vy > 0) -> upward lift applies!
    ball.y = 420;
    ball.vy = 140;
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    expect(triggerSquadSkill(sim, 0)).toBe(true);
    expect(ball.vy).toBeLessThanOrEqual(-540);

    // 4. autoSkill global 0.35s throttle prevents back-to-back multi-member firing
    sim.eventBus.flush();
    let skillPulses = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'skill-pulse') skillPulses += 1;
    });
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    sim.squad[1]!.energy = sim.squad[1]!.maxEnergy;
    stepRoomFrame(sim, 1 / 60, IDLE);
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(skillPulses).toBe(1);
    expect(sim.autoSkillCooldown).toBeGreaterThan(0);
  });

  it('fires remote mycelium spore beam after 3 independent passes, damaging upper enemy and interrupting danger charge', () => {
    const sim = createTableSimulation(640, 7003, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 2,
      squadIds: ['ember_fox'],
    });
    expect(sim.myceliumRing).not.toBeNull();
    const ringVis = sim.myceliumRing!.getVisualState();
    const upperElite = sim.enemies.find((e) => e.deck === 'upper')!;
    const hpBefore = upperElite.hp;
    upperElite.chargeProgress = DANGER_CHARGE_THRESHOLD + 0.05;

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
    expect(upperElite.hp).toBe(hpBefore - expectedDmg);
    expect(upperElite.broken).toBe(true);
    expect(upperElite.chargeProgress).toBe(0);
    expect(sim.myceliumBeam).not.toBeNull();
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
    boss.chargeProgress = 0.995;
    stepRoomFrame(sim, 0.1, IDLE);
    sim.eventBus.flush();

    const aliveSummons = sim.enemies.filter((e) => e.alive && !e.isBoss);
    expect(aliveSummons.length).toBe(2);
    expect(aliveSummons.some((e) => e.deck === 'upper')).toBe(true);
    expect(aliveSummons.some((e) => e.deck === 'lower')).toBe(true);

    // Another Boss attack must respect the 2-summon cap
    sim.activeEnemyIndex = 0;
    boss.chargeProgress = 0.995;
    stepRoomFrame(sim, 0.1, IDLE);
    sim.eventBus.flush();
    expect(sim.enemies.filter((e) => e.alive && !e.isBoss).length).toBe(2);
  });
});
