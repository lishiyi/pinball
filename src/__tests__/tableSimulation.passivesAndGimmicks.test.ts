import { describe, expect, it } from 'vitest';
import { DRAIN_DAMAGE_HP, HP_PER_HALF_HEART } from '../data/biomes';
import { CREATURES } from '../data/creatures';
import {
  clearDynamicAftermath,
  createTableSimulation,
  getRoomHudSnapshot,
  spawnSealedDungeonChest,
  stepRoomFrame,
  triggerSquadSkill,
  unsealDungeonChest,
} from '../engine/tableSimulation';

const IDLE = { leftPressed: false, rightPressed: false, plungerHeld: false };

describe('TableSimulation: support passives, Pressure Plate, CurseTile, Enchanted Ball, Sealed Chest, and stage gimmicks', () => {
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
});
