import { describe, expect, it } from 'vitest';
import { HP_PER_HALF_HEART, WAVE_CLEAR_HEAL_HP, WAVE_TRANSITION_DURATION } from '../data/biomes';
import { MECH_SYNERGY_COOLDOWN_SECONDS, MECH_SYNERGY_EMPTY_DECK_ENERGY } from '../data/creatures';
import {
  createTableSimulation,
  stepRoomFrame,
  triggerCrystalPrismResonance,
  triggerSquadSkill,
  ULT_BOSS_CHARGE_CUT,
} from '../engine/tableSimulation';

const IDLE = { leftPressed: false, rightPressed: false, plungerHeld: false };

describe('TableSimulation: damage attribution and support passive edge invariants', () => {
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
