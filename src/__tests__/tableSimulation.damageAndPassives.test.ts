import { describe, expect, it } from 'vitest';
import {
  DRAIN_DAMAGE_HP,
  HP_PER_HALF_HEART,
  WAVE_CLEAR_HEAL_HP,
  WAVE_TRANSITION_DURATION,
} from '../data/biomes';
import { FREEZE_CONTROL_DURATIONS, getCreature, getPassiveEffectiveValue } from '../data/creatures';
import {
  createTableSimulation,
  stepRoomFrame,
  triggerCrystalPrismResonance,
  triggerSquadSkill,
  ULT_BOSS_CHARGE_CUT,
} from '../engine/tableSimulation';

const IDLE = { leftPressed: false, rightPressed: false, plungerHeld: false };

describe('TableSimulation: damage attribution, 3 ultimate archetypes, and 4 support passives', () => {
  it('tracks damageBySource accurately across ballDirect, leaderUltimate, assistComboBolt, and tableMechanic', () => {
    const sim = createTableSimulation(640, 9401, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 3, // Boss + upper enemies
      squadIds: ['ember_fox', 'shroom_calf', 'leaf_hedgehog'],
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

    // 3. Table mechanic (Table 2 Crystal Prism) -> tableMechanic only (mech_synergy removed)
    triggerCrystalPrismResonance(sim, boss.x, boss.y + 40);
    const afterPrismHp = totalEnemyHp();
    expect(sim.damageBySource.tableMechanic).toBeGreaterThan(0);
    expect(sim.damageBySource.tableMechanic).toBe(afterUltHp - afterPrismHp);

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
    expect(d.assistPassive).toBe(d.assistComboBolt);
    const totalTracked = d.ballDirect + d.leaderUltimate + d.assistPassive + d.tableMechanic;
    expect(totalTracked).toBe(initialTotalHp - totalEnemyHp());
  });

  it('blocks ALL ultimate archetypes (including freeze_control) on empty decks without burning energy or cooldown', () => {
    for (const leaderId of ['ember_fox', 'leaf_hedgehog', 'bubble_otter', 'cotton_sheep']) {
      const sim = createTableSimulation(640, 9402, {
        mode: 'dungeon',
        tableNumber: 1,
        stage: 3, // Upper-deck Boss + summon only; lower deck is empty
        squadIds: [leaderId],
        hp: 50,
        maxHp: 100,
        disableBreezeNudge: true,
      });
      sim.camera.activeDeck = 'lower';
      sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
      let blockedCount = 0;
      sim.eventBus.subscribe((ev) => {
        if (ev.kind === 'skill-blocked') blockedCount += 1;
      });

      expect(triggerSquadSkill(sim, 0), `${leaderId} should be blocked on empty deck`).toBe(false);
      sim.eventBus.flush();

      expect(blockedCount).toBe(1);
      expect(sim.squad[0]!.energy).toBe(sim.squad[0]!.maxEnergy);
      expect(sim.ultCooldownTimer).toBe(0);
      expect(sim.hp).toBe(50);
    }
  });

  it('freezes same-deck enemy charge progress for 2.0/2.3/2.6/3.0s on freeze_control ult without affecting the opposite deck or healing', () => {
    for (const [idx, expectedSec] of FREEZE_CONTROL_DURATIONS.entries()) {
      const lv = idx + 1;
      const sim = createTableSimulation(640, 9403 + lv, {
        mode: 'dungeon',
        tableNumber: 1,
        stage: 1, // Both upper & lower enemies present
        squadIds: ['bubble_otter'],
        skillLevels: { bubble_otter: lv },
        hp: 50,
        maxHp: 100,
        disableBreezeNudge: true,
      });
      for (const e of sim.enemies) {
        e.hp = 5000;
        e.chargeProgress = 0.25;
      }
      sim.camera.activeDeck = 'upper';
      sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
      expect(triggerSquadSkill(sim, 0)).toBe(true);
      sim.eventBus.flush();

      // Zero active heal from freeze_control ult
      expect(sim.hp).toBe(50);

      const upperEnemies = sim.enemies.filter((e) => e.deck === 'upper');
      const lowerEnemies = sim.enemies.filter((e) => e.deck === 'lower');
      for (const u of upperEnemies) {
        expect(u.freezeTimer).toBeCloseTo(expectedSec, 4);
      }
      for (const l of lowerEnemies) {
        expect(l.freezeTimer).toBe(0);
        expect(l.hp).toBe(5000);
      }

      // Verify frozen enemy's chargeProgress stays paused during freeze window
      const frozenUpper = upperEnemies[0]!;
      sim.activeEnemyIndex = sim.enemies.indexOf(frozenUpper);
      frozenUpper.broken = false;
      frozenUpper.breakTimer = 0;
      const chargeBeforeStep = frozenUpper.chargeProgress;
      const ball = sim.world.ball;
      ball.inLaunchLane = false;
      ball.atPlungerRest = false;
      ball.x = 166;
      ball.y = 480;
      ball.vx = 0;
      ball.vy = 0;
      sim.ultHitstopTimer = 0;
      for (let f = 0; f < 30; f += 1) {
        ball.x = 166;
        ball.y = 480;
        ball.vx = 0;
        ball.vy = 0;
        stepRoomFrame(sim, 1 / 60, IDLE);
      }
      expect(frozenUpper.chargeProgress).toBe(chargeBeforeStep);
      expect(frozenUpper.freezeTimer).toBeLessThan(expectedSec);
      expect(frozenUpper.freezeTimer).toBeGreaterThan(0);
    }
  });

  it('hits strictly 1 priority enemy on the active deck for single_snipe ultimates', () => {
    const sim = createTableSimulation(640, 9410, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['leaf_hedgehog'],
      disableBreezeNudge: true,
    });
    for (const e of sim.enemies) {
      e.hp = 5000;
    }
    sim.camera.activeDeck = 'upper';
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    expect(triggerSquadSkill(sim, 0)).toBe(true);

    const upperDamaged = sim.enemies.filter((e) => e.deck === 'upper' && e.hp < 5000);
    const lowerDamaged = sim.enemies.filter((e) => e.deck === 'lower' && e.hp < 5000);
    expect(upperDamaged.length).toBe(1);
    expect(lowerDamaged.length).toBe(0);
  });

  it('enforces combo_bolt 12-combo Lv.1 threshold, 0.55x baseAtk damage, and holds counter without consuming on empty deck', () => {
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
    expect(bolt.effectiveValue).toBeCloseTo(
      getPassiveEffectiveValue(getCreature('ember_fox').passive, 1),
      5,
    );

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

    // Triggering 12 combos on empty lower deck must NEVER deal cross-deck damage AND must NOT consume counter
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
    expect(bolt.procCount).toBe(1);
    expect(bolt.comboAccumulator).toBe(bolt.triggerEvery);

    // Returning to upper deck and scoring 1 hit fires the held bolt immediately!
    ball.x = upperBumper.x;
    ball.y = upperBumper.y + upperBumper.radius + ball.radius - 1;
    ball.vx = 0;
    ball.vy = -420;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(bolt.procCount).toBe(2);
    expect(sim.damageBySource.assistComboBolt).toBe(expectedBoltDmg * 2);
  });

  it('settles heart_sustain heal strictly once on full table clear (5/10/15/20 HP for Lv.1-4, capped at maxHp) and never on Wave 1->2, Wave 2->3, drain, or ult', () => {
    for (const [lv, expectedHeal] of [
      [1, 5],
      [2, 10],
      [3, 15],
      [4, 20],
    ] as const) {
      const sim = createTableSimulation(640, 9405 + lv, {
        mode: 'dungeon',
        tableNumber: 1,
        stage: 1,
        squadIds: ['ember_fox', 'bubble_otter'],
        skillLevels: { bubble_otter: lv },
        hp: 60,
        maxHp: 100,
        disableBreezeNudge: true,
      });
      const sustain = sim.supportPassives[0]!;
      expect(sustain.kind).toBe('heart_sustain');

      // Drain deals full DRAIN_DAMAGE_HP (first-drain mitigation removed)
      const ball = sim.world.ball;
      ball.inLaunchLane = false;
      ball.atPlungerRest = false;
      ball.x = sim.layout.playfieldCenterX;
      ball.y = sim.layout.height + 24;
      ball.vx = 0;
      ball.vy = 400;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
      const hpAfterDrain = 60 - DRAIN_DAMAGE_HP; // 50
      expect(sim.hp).toBe(hpAfterDrain);
      expect(sustain.procCount).toBe(0);

      // Clear Wave 1 -> ONLY base WAVE_CLEAR_HEAL_HP (+10), NOT heart_sustain
      for (const e of sim.enemies) {
        e.alive = false;
        e.hp = 0;
        e.collider.active = false;
      }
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
      expect(sim.hp).toBe(hpAfterDrain + WAVE_CLEAR_HEAL_HP);
      expect(sustain.procCount).toBe(0);

      // Advance into Wave 2 and clear Wave 2 -> ONLY base WAVE_CLEAR_HEAL_HP
      for (let f = 0; f < Math.ceil(WAVE_TRANSITION_DURATION * 60) + 5; f += 1) {
        ball.x = 166;
        ball.y = 480;
        ball.vx = 0;
        ball.vy = 0;
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
      }
      expect(sim.waveIndex).toBe(1);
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

      expect(sim.hp).toBe(hpAfterDrain + WAVE_CLEAR_HEAL_HP * 2);
      expect(sustain.procCount).toBe(0);

      // Advance into Wave 3 (Boss) and defeat Boss -> triggers heart_sustain ONCE for expectedHeal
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
      expect(sim.hp).toBe(Math.min(100, hpAfterDrain + WAVE_CLEAR_HEAL_HP * 2 + expectedHeal));
      expect(sim.hp % HP_PER_HALF_HEART).toBe(0);
      expect(sustain.procCount).toBe(1);
    }
    expect(ULT_BOSS_CHARGE_CUT).toBeCloseTo(0.55, 5);
  });

  it('scales break_power direct ball hit damage by +20%..+35% strictly attributed to ballDirect', () => {
    const runHit = (supportId: 'leaf_hedgehog' | 'bubble_otter', skillLevel: number) => {
      const sim = createTableSimulation(640, 9420, {
        mode: 'dungeon',
        tableNumber: 1,
        stage: 3,
        squadIds: ['ember_fox', supportId], // both leaf_hedgehog and bubble_otter have baseAtk 15
        skillLevels: { [supportId]: skillLevel },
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

    const neutral = runHit('bubble_otter', 1);
    const bpLv1 = runHit('leaf_hedgehog', 1);
    const bpLv4 = runHit('leaf_hedgehog', 4);
    expect(bpLv1.dmg / neutral.dmg).toBeCloseTo(1.2, 1);
    expect(bpLv4.dmg / neutral.dmg).toBeCloseTo(1.35, 1);
    expect(bpLv4.ballDirect).toBe(bpLv4.dmg);
    expect(bpLv4.assistPassive).toBe(0);
  });
});
