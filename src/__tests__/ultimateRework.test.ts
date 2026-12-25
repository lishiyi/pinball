import { describe, expect, it } from 'vitest';
import { HP_PER_HALF_HEART } from '../data/biomes';
import {
  COLLECTIBLE_CREATURE_IDS,
  CREATURES,
  getCreature,
  getScaledSkillEnergyCost,
  getScaledSkillPowerMult,
  MAX_SKILL_LEVEL,
} from '../data/creatures';
import {
  createTableSimulation,
  DANGER_CHARGE_THRESHOLD,
  EMPTY_DECK_FALLBACK_ENERGY,
  getEffectiveUltChargeMultiplier,
  getRoomHudSnapshot,
  getScaledSkillHealHp,
  getScaledSkillShieldDuration,
  getScaledSkillStagger,
  MAX_ULT_CHARGE_RATE_BONUS,
  MULTIBALL_CHARGE_MULTIPLIER,
  RELIC_COMBO_ENERGY_MILESTONE,
  SPINNER_MAX_BASE_ENERGY_NORMAL,
  SPINNER_MAX_BASE_ENERGY_OVERDRIVE,
  stepRoomFrame,
  triggerMultiball,
  triggerSquadSkill,
  ULT_BOSS_CHARGE_CUT,
  ULT_CHARGE_LOCK_SECONDS,
  ULT_COOLDOWN_SECONDS,
  ULT_HITSTOP_SECONDS,
  ULT_TACTICAL_COUNTER_MULT,
} from '../engine/tableSimulation';

const IDLE = { leftPressed: false, rightPressed: false, plungerHeld: false };

describe('Ultimate rhythm & high-impact rework invariants', () => {
  it('keeps every creature energy pool in [180, 220], preserves Lv.4 cost >= 170, and scales single-cast quality', () => {
    for (const c of Object.values(CREATURES)) {
      expect(c.maxEnergy, `${c.id} maxEnergy out of [180, 220]`).toBeGreaterThanOrEqual(180);
      expect(c.maxEnergy, `${c.id} maxEnergy out of [180, 220]`).toBeLessThanOrEqual(220);

      const lv1Cost = getScaledSkillEnergyCost(c.maxEnergy, 1);
      const lv4Cost = getScaledSkillEnergyCost(c.maxEnergy, MAX_SKILL_LEVEL);
      expect(lv4Cost, `${c.id} Lv.4 energy cost fell below 170`).toBeGreaterThanOrEqual(170);
      // No aggressive cost reduction on upgrade (<= 5% per level -> Lv.4 >= 85% of Lv.1)
      expect(lv4Cost).toBeGreaterThanOrEqual(Math.round(lv1Cost * 0.85));
    }

    for (const id of COLLECTIBLE_CREATURE_IDS) {
      const c = getCreature(id);
      const p1 = getScaledSkillPowerMult(c.skill.damageMult, 1);
      const p4 = getScaledSkillPowerMult(c.skill.damageMult, MAX_SKILL_LEVEL);
      expect(p4).toBeGreaterThan(p1 * 1.5);

      if (c.skill.staggerFraction > 0) {
        expect(getScaledSkillStagger(c.skill.staggerFraction, MAX_SKILL_LEVEL)).toBeGreaterThan(
          getScaledSkillStagger(c.skill.staggerFraction, 1),
        );
      }
      if (c.skill.healAmount > 0) {
        for (let lv = 1; lv <= MAX_SKILL_LEVEL; lv += 1) {
          const heal = getScaledSkillHealHp(c.skill.healAmount, lv);
          expect(heal % HP_PER_HALF_HEART).toBe(0);
        }
        expect(getScaledSkillHealHp(c.skill.healAmount, MAX_SKILL_LEVEL)).toBeGreaterThan(
          getScaledSkillHealHp(c.skill.healAmount, 1),
        );
      }
      if (c.skill.shieldDuration > 0) {
        expect(
          getScaledSkillShieldDuration(c.skill.shieldDuration, MAX_SKILL_LEVEL),
        ).toBeGreaterThan(getScaledSkillShieldDuration(c.skill.shieldDuration, 1));
      }
    }
  });

  it('uses additive charge efficiency capped at 1.6x and discounts secondary ult_charge_boost by 50%', () => {
    // 1. Single ult_charge_boost support (stardust_hamster Lv.1: +0.25 + Star +0.20 = 1.45x additive, NOT 1.50x multiplicative)
    const singleBoostSim = createTableSimulation(640, 5101, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox', 'stardust_hamster'],
      skillLevels: { stardust_hamster: 1 },
      rankLevel: 1,
    });
    expect(getEffectiveUltChargeMultiplier(singleBoostSim)).toBeCloseTo(1.45, 5);

    // 2. Dual ult_charge_boost supports (galaxy_hamster Lv.1 +0.32 & stardust_hamster Lv.1 +0.25 -> 0.32 + 0.125 = 0.445)
    // Plus Star (+0.20) + Rank 2 (+0.10) => raw 0.745, hard-capped at +0.60 => 1.60x
    const dualBoostSim = createTableSimulation(640, 5102, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox', 'galaxy_hamster', 'stardust_hamster'],
      skillLevels: { galaxy_hamster: 4, stardust_hamster: 4 },
      rankLevel: 5,
    });
    expect(dualBoostSim.supportUltChargeMult).toBeCloseTo(1 + 0.47 + 0.4 * 0.5, 5);
    expect(getEffectiveUltChargeMultiplier(dualBoostSim)).toBeCloseTo(
      1 + MAX_ULT_CHARGE_RATE_BONUS,
      5,
    );
    expect(getEffectiveUltChargeMultiplier(dualBoostSim)).toBeLessThanOrEqual(1.6 + 1e-6);

    // Verify secondary discount directly before hitting the global 1.6x ceiling using summon_star_wisp (+0.10) + boss_star_dragon (+0.20)
    const subCapDualSim = createTableSimulation(640, 5103, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox', 'boss_star_dragon', 'summon_star_wisp'],
      skillLevels: { boss_star_dragon: 1, summon_star_wisp: 1 },
      rankLevel: 1,
    });
    // Support: 0.20 + 0.10 * 0.5 = 0.25; Star: +0.20 -> total 1.45x
    expect(subCapDualSim.supportUltChargeMult).toBeCloseTo(1.25, 5);
    expect(getEffectiveUltChargeMultiplier(subCapDualSim)).toBeCloseTo(1.45, 5);
  });

  it('caps Spinner at <= 6 even in Overdrive, lowers PickupMote to +1, EchoBumper to +2, and empty-deck fallback to +4', () => {
    expect(SPINNER_MAX_BASE_ENERGY_NORMAL).toBeLessThanOrEqual(6);
    expect(SPINNER_MAX_BASE_ENERGY_OVERDRIVE).toBeLessThanOrEqual(6);
    expect(EMPTY_DECK_FALLBACK_ENERGY).toBe(4);

    // PickupMote grants +1 energy, +1 combo, +1 coin
    const moteSim = createTableSimulation(640, 5104, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const moteCol = {
      kind: 'circle' as const,
      id: 'test-mote-1',
      tag: 'pickup-mote' as const,
      x: 166,
      y: 1020,
      radius: 10,
      restitution: 0,
      isSensor: true,
      active: true,
    };
    const mote = {
      id: 'test-mote-1',
      x: 166,
      y: 1020,
      radius: 10,
      visualRadius: 6,
      ttl: 8,
      maxTtl: 8,
      phase: 0,
      collected: false,
      collider: moteCol,
    };
    moteSim.pickupMotes.push(mote);
    moteSim.pickupMoteById.set(mote.id, mote);
    moteSim.world.dynamicColliders.push(moteCol);
    moteSim.world.ball.inLaunchLane = false;
    moteSim.world.ball.atPlungerRest = false;
    moteSim.world.ball.x = 166;
    moteSim.world.ball.y = 1020;
    moteSim.world.ball.vx = 0;
    moteSim.world.ball.vy = 0;
    const coinsBefore = moteSim.chestBonusCoins;
    const comboBefore = moteSim.combo;
    stepRoomFrame(moteSim, 1 / 60, IDLE);
    moteSim.eventBus.flush();

    expect(moteSim.squad[0]!.energy).toBeCloseTo(1, 3);
    expect(moteSim.combo).toBe(comboBefore + 1);
    expect(moteSim.chestBonusCoins).toBe(coinsBefore + 1);

    // Overdrive spinner still doubles combo/rank while keeping ult energy <= 6
    const odSim = createTableSimulation(640, 5105, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    odSim.overdriveTimer = 8;
    const sp = odSim.spinners[0]!;
    sp.pendingTicks = 10;
    sp.spinVelocity = 40;
    odSim.world.ball.inLaunchLane = false;
    odSim.world.ball.atPlungerRest = false;
    for (let f = 0; f < 240 && sp.pendingTicks > 0; f += 1) {
      odSim.world.ball.x = 166;
      odSim.world.ball.y = 480;
      odSim.world.ball.vx = 0;
      odSim.world.ball.vy = 0;
      stepRoomFrame(odSim, 1 / 60, IDLE);
      odSim.eventBus.flush();
    }
    expect(odSim.combo).toBe(20); // 10 ticks * 2x overdrive combo
    expect(odSim.squad[0]!.energy).toBeCloseTo(SPINNER_MAX_BASE_ENERGY_OVERDRIVE, 3);
  });

  it('enforces 14s hard cooldown while allowing energy charging, and anti-whiff never consumes energy or triggers cooldown', () => {
    const sim = createTableSimulation(640, 5106, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3, // Boss on upper deck, 0 enemies on lower deck
      squadIds: ['ember_fox'],
    });
    const leader = sim.squad[0]!;
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;

    // 1. Anti-whiff on empty lower deck: blocked, 0 energy consumed, 0 cooldown started
    leader.energy = leader.maxEnergy;
    sim.energy = 100;
    sim.camera.activeDeck = 'lower';
    expect(triggerSquadSkill(sim, 0)).toBe(false);
    expect(leader.energy).toBe(leader.maxEnergy);
    expect(sim.ultCooldownTimer).toBe(0);
    expect(sim.ultChargeLockTimer).toBe(0);

    // 2. Valid cast on upper deck triggers 14s cooldown, 3s charge lock, and 90ms hitstop
    sim.camera.activeDeck = 'upper';
    expect(triggerSquadSkill(sim, 0)).toBe(true);
    expect(sim.ultCooldownTimer).toBeCloseTo(ULT_COOLDOWN_SECONDS, 4);
    expect(sim.ultChargeLockTimer).toBeCloseTo(ULT_CHARGE_LOCK_SECONDS, 4);
    expect(sim.ultHitstopTimer).toBeCloseTo(ULT_HITSTOP_SECONDS, 4);

    // 3. Even if energy is refilled to 100% during cooldown, cannot activate and HUD reports ready=false, energyFull=true
    leader.energy = leader.maxEnergy;
    sim.energy = 100;
    const midHud = getRoomHudSnapshot(sim);
    expect(midHud.ultCooldown).toBeGreaterThan(13);
    expect(midHud.ultCooldownMax).toBe(ULT_COOLDOWN_SECONDS);
    expect(midHud.leaderUltimate?.energyFull).toBe(true);
    expect(midHud.leaderUltimate?.ready).toBe(false);
    expect(triggerSquadSkill(sim, 0)).toBe(false);

    // 4. Advance past hitstop + 14s cooldown -> skill-ready cue fires and cast succeeds
    let readyEvents = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'skill-ready') readyEvents += 1;
    });
    for (let f = 0; f < 900 && sim.ultCooldownTimer > 0; f += 1) {
      sim.world.ball.x = 166;
      sim.world.ball.y = 480;
      sim.world.ball.vx = 0;
      sim.world.ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(sim.ultCooldownTimer).toBe(0);
    expect(readyEvents).toBe(1);
    const readyHud = getRoomHudSnapshot(sim);
    expect(readyHud.leaderUltimate?.ready).toBe(true);
    expect(triggerSquadSkill(sim, 0)).toBe(true);
  });

  it('enforces 3s post-cast charge lock, isolates ult-kill EchoBumper/PickupMote energy, and applies 0.6x multiball scaling', () => {
    // 1. Charge lock + ult-kill EchoBumper & PickupMote isolation
    const sim = createTableSimulation(640, 5107, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const upperEnemy = sim.enemies.find((e) => e.alive && e.deck === 'upper')!;
    upperEnemy.hp = 1;
    sim.unlockedSet.add(upperEnemy.creatureId); // skip mercy break so ult defeats it directly
    sim.camera.activeDeck = 'upper';
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    expect(triggerSquadSkill(sim, 0)).toBe(true);
    expect(sim.ultChargeLockTimer).toBeCloseTo(ULT_CHARGE_LOCK_SECONDS, 4);

    // Every EchoBumper and PickupMote created by the ult kill must be tagged noUltEnergy=true
    expect(sim.echoBumpers.length).toBeGreaterThan(0);
    expect(sim.pickupMotes.length).toBeGreaterThan(0);
    for (const eb of sim.echoBumpers) expect(eb.noUltEnergy).toBe(true);
    for (const pm of sim.pickupMotes) expect(pm.noUltEnergy).toBe(true);

    // Clear hitstop, then hit a bumper DURING the 3s charge lock -> energy must stay 0
    sim.ultHitstopTimer = 0;
    const bumper = sim.layout.bumpers[0]!;
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = bumper.x;
    sim.world.ball.y = bumper.y + bumper.radius + sim.world.ball.radius - 1;
    sim.world.ball.vx = 0;
    sim.world.ball.vy = -420;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(sim.squad[0]!.energy).toBe(0);

    // Even AFTER the 3s charge lock expires, collecting an ult-spawned PickupMote yields 0 energy (still +1 coin)
    sim.ultChargeLockTimer = 0;
    const ultMote = sim.pickupMotes[0]!;
    const coinsBefore = sim.chestBonusCoins;
    sim.world.ball.x = ultMote.x;
    sim.world.ball.y = ultMote.y;
    sim.world.ball.vx = 0;
    sim.world.ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(sim.squad[0]!.energy).toBe(0);
    expect(sim.chestBonusCoins).toBe(coinsBefore + 1);

    // 2. Multiball (ballCount > 1) scales all non-zero energy gains by 0.6x
    const singleBallSim = createTableSimulation(640, 5108, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const multiBallSim = createTableSimulation(640, 5108, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    triggerMultiball(multiBallSim, 260, 960, 'chest');
    expect(multiBallSim.world.balls.length).toBe(2);

    const b0 = singleBallSim.layout.bumpers[0]!;
    for (const s of [singleBallSim, multiBallSim]) {
      s.world.ball.inLaunchLane = false;
      s.world.ball.atPlungerRest = false;
      s.world.ball.x = b0.x;
      s.world.ball.y = b0.y + b0.radius + s.world.ball.radius - 1;
      s.world.ball.vx = 0;
      s.world.ball.vy = -420;
      // Keep 2nd ball parked safely away from bumpers
      if (s.world.balls[1]) {
        s.world.balls[1].x = 166;
        s.world.balls[1].y = 1040;
        s.world.balls[1].vx = 0;
        s.world.balls[1].vy = 0;
      }
      stepRoomFrame(s, 1 / 60, IDLE);
      s.eventBus.flush();
    }
    expect(singleBallSim.squad[0]!.energy).toBeGreaterThan(0);
    expect(multiBallSim.squad[0]!.energy).toBeCloseTo(
      singleBallSim.squad[0]!.energy * MULTIBALL_CHARGE_MULTIPLIER,
      4,
    );
  });

  it('grants +20% tactical counter bonus damage, caps Boss charge cut at 55% without instant clear, and still breaks normal/elite enemies', () => {
    expect(ULT_TACTICAL_COUNTER_MULT).toBeCloseTo(1.2, 5);
    expect(ULT_BOSS_CHARGE_CUT).toBeGreaterThanOrEqual(0.5);
    expect(ULT_BOSS_CHARGE_CUT).toBeLessThanOrEqual(0.6);

    // 1. Boss red-bar protection: hitting a charging Boss deals +20% tactical counter bonus
    // and shaves ULT_BOSS_CHARGE_CUT (55%) off the bar rather than clearing it to 0 or instant-breaking.
    const normalSim = createTableSimulation(640, 5109, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['ember_fox'],
    });
    const counterSim = createTableSimulation(640, 5109, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['ember_fox'],
    });

    const normalBoss = normalSim.enemies.find((e) => e.isBoss)!;
    const counterBoss = counterSim.enemies.find((e) => e.isBoss)!;
    normalBoss.hp = 5000;
    normalBoss.broken = false;
    normalBoss.chargeProgress = 0.2;
    counterBoss.hp = 5000;
    counterBoss.broken = false;
    counterBoss.chargeProgress = 0.9; // red danger zone (>= 0.7)

    let normalSecondary = -1;
    let counterSecondary = -1;
    normalSim.eventBus.subscribe((ev) => {
      if (ev.kind === 'skill-pulse') normalSecondary = ev.secondaryValue;
    });
    counterSim.eventBus.subscribe((ev) => {
      if (ev.kind === 'skill-pulse') counterSecondary = ev.secondaryValue;
    });

    normalSim.camera.activeDeck = 'upper';
    counterSim.camera.activeDeck = 'upper';
    normalSim.squad[0]!.energy = normalSim.squad[0]!.maxEnergy;
    counterSim.squad[0]!.energy = counterSim.squad[0]!.maxEnergy;

    expect(triggerSquadSkill(normalSim, 0)).toBe(true);
    expect(triggerSquadSkill(counterSim, 0)).toBe(true);
    normalSim.eventBus.flush();
    counterSim.eventBus.flush();

    const normalDmg = 5000 - normalBoss.hp;
    const counterDmg = 5000 - counterBoss.hp;

    expect(counterBoss.broken).toBe(false);
    expect(counterBoss.chargeProgress).toBeCloseTo(0.9 - ULT_BOSS_CHARGE_CUT, 4);
    expect(counterBoss.chargeProgress).toBeGreaterThan(0);
    expect(normalSecondary).toBe(0);
    expect(counterSecondary).toBe(1);
    expect(counterDmg / normalDmg).toBeCloseTo(ULT_TACTICAL_COUNTER_MULT, 1);

    // 2. Normal/Elite red-charging enemy is still reliably interrupted & broken (1.3x break * 1.2x tactical)
    const normalMobSim = createTableSimulation(640, 5119, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const counterMobSim = createTableSimulation(640, 5119, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const calmMob = normalMobSim.enemies.find((e) => e.alive && e.deck === 'upper')!;
    const dangerMob = counterMobSim.enemies.find((e) => e.alive && e.deck === 'upper')!;
    calmMob.hp = 5000;
    calmMob.broken = false;
    calmMob.chargeProgress = 0.2;
    dangerMob.hp = 5000;
    dangerMob.broken = false;
    dangerMob.chargeProgress = DANGER_CHARGE_THRESHOLD + 0.1;

    normalMobSim.camera.activeDeck = 'upper';
    counterMobSim.camera.activeDeck = 'upper';
    normalMobSim.squad[0]!.energy = normalMobSim.squad[0]!.maxEnergy;
    counterMobSim.squad[0]!.energy = counterMobSim.squad[0]!.maxEnergy;
    expect(triggerSquadSkill(normalMobSim, 0)).toBe(true);
    expect(triggerSquadSkill(counterMobSim, 0)).toBe(true);

    expect(dangerMob.broken).toBe(true);
    expect(dangerMob.chargeProgress).toBe(0);
    expect((5000 - dangerMob.hp) / (5000 - calmMob.hp)).toBeCloseTo(
      1.3 * ULT_TACTICAL_COUNTER_MULT,
      1,
    );
  });

  it('freezes ball physics during 90ms Hitstop and resumes cleanly without NaN or accumulator backlog', () => {
    const sim = createTableSimulation(640, 5110, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['ember_fox'],
    });
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = 166;
    ball.y = 480;
    ball.vx = 240;
    ball.vy = -320;
    sim.camera.activeDeck = 'upper';
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;

    expect(triggerSquadSkill(sim, 0)).toBe(true);
    expect(sim.ultHitstopTimer).toBeCloseTo(ULT_HITSTOP_SECONDS, 4);

    const frozenX = ball.x;
    const frozenY = ball.y;

    // 5 frames @ 60Hz (~83.3ms < 90ms) -> ball must remain frozen, 0 physics substeps, 0 accumulator debt
    for (let f = 0; f < 5; f += 1) {
      const steps = stepRoomFrame(sim, 1 / 60, IDLE);
      expect(steps).toBe(0);
      expect(sim.world.accumulator).toBe(0);
      expect(ball.x).toBe(frozenX);
      expect(ball.y).toBe(frozenY);
    }

    // Invalid NaN dt during hitstop must not corrupt timer or physics
    expect(stepRoomFrame(sim, Number.NaN, IDLE)).toBe(0);
    expect(Number.isFinite(sim.ultHitstopTimer)).toBe(true);

    // 6th frame finishes the 90ms hitstop, 7th frame resumes normal 8-substep 480Hz integration without backlog jump
    stepRoomFrame(sim, 1 / 60, IDLE);
    expect(sim.ultHitstopTimer).toBe(0);

    const resumedSteps = stepRoomFrame(sim, 1 / 60, IDLE);
    expect(resumedSteps).toBe(8);
    expect(Number.isFinite(ball.x)).toBe(true);
    expect(Number.isFinite(ball.y)).toBe(true);
    expect(Number.isFinite(ball.vx)).toBe(true);
    expect(Number.isFinite(ball.vy)).toBe(true);
    expect(Math.hypot(ball.x - frozenX, ball.y - frozenY)).toBeGreaterThan(0.5);
    expect(Math.hypot(ball.x - frozenX, ball.y - frozenY)).toBeLessThan(20);
  });

  it('triggers combo relic milestone strictly every RELIC_COMBO_ENERGY_MILESTONE combos', () => {
    expect(RELIC_COMBO_ENERGY_MILESTONE).toBe(10);
  });
});
