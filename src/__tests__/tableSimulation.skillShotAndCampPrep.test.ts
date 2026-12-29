import { describe, expect, it } from 'vitest';
import { CAMP_HOLE_HEAL_HP, HP_PER_HALF_HEART } from '../data/biomes';
import {
  CAMP_PREP_BUFF_COINS,
  CAMP_PREP_BUFF_SECONDS,
  CAMP_PREP_COOLDOWN_COINS,
  CAMP_PREP_COOLDOWN_SECONDS,
  createTableSimulation,
  SKILL_SHOT_COINS,
  SKILL_SHOT_COMBO,
  SKILL_SHOT_ENERGY,
  SKILL_SHOT_EXTRA_COINS,
  SKILL_SHOT_WINDOW_SECONDS,
  stepRoomFrame,
  tryArmKickback,
} from '../engine/tableSimulation';

const IDLE = { leftPressed: false, rightPressed: false, plungerHeld: false };

describe('Skill Shot (manual launch, pre-launch lane change, 3.5s active span, auto-plunge isolation)', () => {
  it('starts armed at manual plunger rest and cycles targetLaneIndex with left/right flippers pre-launch', () => {
    const sim = createTableSimulation(640, 9401, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
      disableBreezeNudge: true,
    });

    expect(sim.world.ball.atPlungerRest).toBe(true);
    expect(sim.skillShot.active).toBe(true);
    expect(sim.skillShot.launched).toBe(false);
    expect(sim.skillShot.windowTimer).toBe(0);
    expect([0, 1, 2]).toContain(sim.skillShot.targetLaneIndex);

    const cycleEvents: number[] = [];
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'skill-shot-cycle') cycleEvents.push(ev.value);
    });

    const initial = sim.skillShot.targetLaneIndex;
    // Right flipper tap -> cycles +1
    stepRoomFrame(sim, 1 / 60, { leftPressed: false, rightPressed: true, plungerHeld: false });
    sim.eventBus.flush();
    expect(sim.skillShot.targetLaneIndex).toBe((initial + 1) % 3);
    expect(sim.skillShotLaneIndex).toBe(sim.skillShot.targetLaneIndex);

    // Release then Left flipper tap -> cycles -1 back to initial
    stepRoomFrame(sim, 1 / 60, IDLE);
    stepRoomFrame(sim, 1 / 60, { leftPressed: true, rightPressed: false, plungerHeld: false });
    sim.eventBus.flush();
    expect(sim.skillShot.targetLaneIndex).toBe(initial);
    expect(cycleEvents.length).toBe(2);
  });

  it('activates 3.5s window on launch-lane exit, grants energy/coins/combo + kickback (or +6 extra coins), and consumes once', () => {
    const sim = createTableSimulation(640, 9402, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
      disableBreezeNudge: true,
    });

    // Launch ball manually and step until it physically exits the launch lane
    stepRoomFrame(sim, 1 / 60, {
      leftPressed: false,
      rightPressed: false,
      plungerHeld: false,
      plungerQuickLaunch: true,
    });
    for (let f = 0; f < 90 && sim.world.ball.inLaunchLane; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
    }

    expect(sim.world.ball.inLaunchLane).toBe(false);
    expect(sim.skillShot.active).toBe(true);
    expect(sim.skillShot.launched).toBe(true);
    expect(sim.skillShot.windowTimer).toBeGreaterThan(3.0);
    expect(sim.skillShot.windowTimer).toBeLessThanOrEqual(SKILL_SHOT_WINDOW_SECONDS);

    // Left kickback starts armed, right starts unarmed -> Skill Shot should arm right kickback!
    expect(sim.kickbackState.left.armed).toBe(true);
    expect(sim.kickbackState.right.armed).toBe(false);

    const targetIdx = sim.skillShot.targetLaneIndex;
    const rolloverVis = sim.rollovers[targetIdx]!.getVisualState();
    const coinsBefore = sim.chestBonusCoins;
    const comboBefore = sim.combo;
    const energyBefore = sim.squad[0]!.energy;

    let skillShotHits = 0;
    let lastEventValue = -1;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'skill-shot') {
        skillShotHits += 1;
        lastEventValue = ev.value;
      }
    });

    // Route ball cleanly into target top rollover lane
    const ball = sim.world.ball;
    ball.x = rolloverVis.x;
    ball.y = rolloverVis.y;
    ball.vx = 0;
    ball.vy = 60;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(skillShotHits).toBe(1);
    expect(lastEventValue).toBe(1); // armed kickback
    expect(sim.skillShot.active).toBe(false);
    expect(sim.skillShot.flashTimer).toBeGreaterThan(0);
    expect(sim.chestBonusCoins).toBe(coinsBefore + SKILL_SHOT_COINS);
    expect(sim.combo).toBeGreaterThanOrEqual(comboBefore + SKILL_SHOT_COMBO);
    expect(sim.squad[0]!.energy).toBeGreaterThanOrEqual(energyBefore + SKILL_SHOT_ENERGY);
    expect(sim.kickbackState.right.armed).toBe(true);

    // Re-hitting same rollover after cooldown must NOT re-trigger Skill Shot
    ball.x = 166;
    ball.y = 420;
    for (let f = 0; f < 30; f += 1) stepRoomFrame(sim, 1 / 60, IDLE);
    ball.x = rolloverVis.x;
    ball.y = rolloverVis.y;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(skillShotHits).toBe(1);

    // Case 2: Both kickbacks already armed -> grants +SKILL_SHOT_EXTRA_COINS extra coins
    const sim2 = createTableSimulation(640, 9403, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
      squadIds: ['ember_fox'],
      disableBreezeNudge: true,
    });
    tryArmKickback(sim2, 'right');
    expect(sim2.kickbacks.every((k) => k.isArmed())).toBe(true);

    stepRoomFrame(sim2, 1 / 60, {
      leftPressed: false,
      rightPressed: false,
      plungerHeld: false,
      plungerQuickLaunch: true,
    });
    for (let f = 0; f < 90 && sim2.world.ball.inLaunchLane; f += 1) {
      stepRoomFrame(sim2, 1 / 60, IDLE);
    }
    const targetVis2 = sim2.rollovers[sim2.skillShot.targetLaneIndex]!.getVisualState();
    const coins2Before = sim2.chestBonusCoins;
    sim2.world.ball.x = targetVis2.x;
    sim2.world.ball.y = targetVis2.y;
    sim2.world.ball.vx = 0;
    sim2.world.ball.vy = 60;
    stepRoomFrame(sim2, 1 / 60, IDLE);
    expect(sim2.chestBonusCoins).toBe(coins2Before + SKILL_SHOT_COINS + SKILL_SHOT_EXTRA_COINS);
  });

  it('expires after 3.5s or cancels immediately upon touching a lower flipper', () => {
    // 1. Timeout after 3.5s
    const simTimeout = createTableSimulation(640, 9404, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
      disableBreezeNudge: true,
    });
    stepRoomFrame(simTimeout, 1 / 60, {
      leftPressed: false,
      rightPressed: false,
      plungerHeld: false,
      plungerQuickLaunch: true,
    });
    for (let f = 0; f < 90 && simTimeout.world.ball.inLaunchLane; f += 1) {
      stepRoomFrame(simTimeout, 1 / 60, IDLE);
    }
    expect(simTimeout.skillShot.active).toBe(true);
    expect(simTimeout.skillShot.launched).toBe(true);

    // Keep ball hovering safely in upper air while 3.6s elapses
    for (let f = 0; f < 220; f += 1) {
      simTimeout.world.ball.x = 166;
      simTimeout.world.ball.y = 320;
      simTimeout.world.ball.vx = 0;
      simTimeout.world.ball.vy = 0;
      stepRoomFrame(simTimeout, 1 / 60, IDLE);
    }
    expect(simTimeout.skillShot.active).toBe(false);
    expect(simTimeout.skillShot.windowTimer).toBe(0);

    // 2. Lower flipper contact cancels Skill Shot immediately
    const simFlip = createTableSimulation(640, 9405, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
      disableBreezeNudge: true,
    });
    stepRoomFrame(simFlip, 1 / 60, {
      leftPressed: false,
      rightPressed: false,
      plungerHeld: false,
      plungerQuickLaunch: true,
    });
    for (let f = 0; f < 90 && simFlip.world.ball.inLaunchLane; f += 1) {
      stepRoomFrame(simFlip, 1 / 60, IDLE);
    }
    expect(simFlip.skillShot.active).toBe(true);

    const lf = simFlip.layout.flippers.left;
    simFlip.world.ball.x = lf.pivot.x + 24;
    simFlip.world.ball.y = lf.pivot.y + 4;
    simFlip.world.ball.vx = 0;
    simFlip.world.ball.vy = 320;
    for (let f = 0; f < 10 && simFlip.skillShot.active; f += 1) {
      stepRoomFrame(simFlip, 1 / 60, IDLE);
    }
    expect(simFlip.skillShot.active).toBe(false);
  });

  it('never arms Skill Shot on Lock Vault LOCK 1/2 auto-plunge or 5s Ball Saver auto-plunge', () => {
    const sim = createTableSimulation(640, 9406, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
      disableBreezeNudge: true,
    });
    const vault = sim.layout.lockVault!;
    const vState = sim.vaultState!;

    // Clear initial manual Skill Shot (simulate normal mid-game state)
    sim.skillShot.active = false;
    sim.skillShot.launched = false;
    sim.skillShotReady = false;

    // 1. Trigger LOCK 1/2 -> auto-plunge replacement ball from launch lane
    vState.targetsUp[0] = false;
    vState.targetsUp[1] = false;
    vState.targetsUp[2] = false;
    vState.gateOpen = true;
    for (const t of vault.dropTargets) t.collider.active = false;
    vault.gateSegment.active = false;

    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = vault.scoopPos.x;
    ball.y = vault.scoopPos.y;
    ball.vx = 0;
    ball.vy = 0;

    for (let f = 0; f < 65; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
    }
    expect(vState.lockedCount).toBe(1);
    expect(sim.skillShot.active).toBe(false);

    // 2. Trigger 5s Ball Saver auto-plunge after draining during multiball saver
    vState.multiballActive = true;
    vState.ballSaverTimer = 4.0;
    const drainBall = sim.world.ball;
    drainBall.inLaunchLane = false;
    drainBall.atPlungerRest = false;
    drainBall.x = 166;
    drainBall.y = sim.layout.height + 24;
    drainBall.vy = 240;

    for (let f = 0; f < 25; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
    }
    expect(sim.skillShot.active).toBe(false);
    expect(sim.skillShotReady).toBe(false);
  });
});

describe('Camp Hole Full-HP Camp Prep & 5-HP Atomic Heal', () => {
  it('preserves 5-HP atomic (+10 HP) heal when hp < maxHp', () => {
    const sim = createTableSimulation(640, 9501, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      hp: 75,
      maxHp: 100,
      squadIds: ['ember_fox'],
      disableBreezeNudge: true,
    });
    const hole = sim.layout.campHole!;
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = hole.x;
    ball.y = hole.y;
    ball.vx = 0;
    ball.vy = 0;

    stepRoomFrame(sim, 1 / 60, IDLE);
    expect(sim.hp).toBe(75 + CAMP_HOLE_HEAL_HP);
    expect(sim.hp % HP_PER_HALF_HEART).toBe(0);
    expect(sim.campPrepCooldown).toBe(0);
  });

  it('triggers Camp Prep at full HP: arms unlit kickback first, else grants 6s +20% ballDirect buff +5 coins, gated by 20s cooldown', () => {
    const sim = createTableSimulation(640, 9502, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      hp: 100,
      maxHp: 100,
      squadIds: ['ember_fox'],
      disableBreezeNudge: true,
    });
    const hole = sim.layout.campHole!;
    const ball = sim.world.ball;
    expect(sim.kickbackState.left.armed).toBe(true);
    expect(sim.kickbackState.right.armed).toBe(false);

    // 1. Full HP with right kickback unlit -> arms right kickback and starts 20s cooldown (does NOT spend heal)
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = hole.x;
    ball.y = hole.y;
    ball.vx = 0;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);

    expect(sim.kickbackState.right.armed).toBe(true);
    expect(sim.campHoleHealedThisStage).toBe(false);
    expect(sim.campPrepCooldown).toBeGreaterThan(CAMP_PREP_COOLDOWN_SECONDS - 0.1);
    expect(sim.campPrepBuffTimer).toBe(0);

    // 2. Re-entering during 20s cooldown grants only +2 coins & +1 combo, does NOT activate buff
    ball.campHoldTimer = 0;
    ball.campHoleCooldown = 0;
    const coinsBeforeCd = sim.chestBonusCoins;
    const comboBeforeCd = sim.combo;
    ball.x = hole.x;
    ball.y = hole.y;
    ball.vx = 0;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);

    expect(sim.chestBonusCoins).toBe(coinsBeforeCd + CAMP_PREP_COOLDOWN_COINS);
    expect(sim.combo).toBe(comboBeforeCd + 1);
    expect(sim.campPrepBuffTimer).toBe(0);

    // 3. After cooldown expires with BOTH kickbacks armed -> activates 6s +20% ballDirect buff +5 coins
    sim.campPrepCooldown = 0;
    ball.campHoldTimer = 0;
    ball.campHoleCooldown = 0;
    const coinsBeforeBuff = sim.chestBonusCoins;
    ball.x = hole.x;
    ball.y = hole.y;
    ball.vx = 0;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);

    expect(sim.campPrepBuffTimer).toBeGreaterThan(CAMP_PREP_BUFF_SECONDS - 0.1);
    expect(sim.campPrepCooldown).toBeGreaterThan(CAMP_PREP_COOLDOWN_SECONDS - 0.1);
    expect(sim.chestBonusCoins).toBe(coinsBeforeBuff + CAMP_PREP_BUFF_COINS);

    // 4. Verify +20% ballDirect damage attribution vs unbuffed baseline on identical same-deck enemy hit
    const makeCompareSim = (withBuff: boolean) => {
      const s = createTableSimulation(640, 9503, {
        mode: 'dungeon',
        tableNumber: 1,
        stage: 1,
        hp: 100,
        maxHp: 100,
        squadIds: ['ember_fox'],
        disableBreezeNudge: true,
      });
      if (withBuff) s.campPrepBuffTimer = CAMP_PREP_BUFF_SECONDS;
      const lowerEnemy = s.enemies.find((e) => e.alive && e.deck === 'lower')!;
      lowerEnemy.hp = 9999;
      const b = s.world.ball;
      b.inLaunchLane = false;
      b.atPlungerRest = false;
      b.x = lowerEnemy.x;
      b.y = lowerEnemy.y + lowerEnemy.radius + b.radius - 1;
      b.vx = 0;
      b.vy = -520;
      stepRoomFrame(s, 1 / 60, IDLE);
      return {
        ballDirect: s.damageBySource.ballDirect,
        tableMech: s.damageBySource.tableMechanic,
        ult: s.damageBySource.leaderUltimate,
      };
    };

    const baseHit = makeCompareSim(false);
    const buffHit = makeCompareSim(true);
    expect(baseHit.ballDirect).toBeGreaterThan(0);
    expect(buffHit.ballDirect).toBeGreaterThan(baseHit.ballDirect);
    expect(buffHit.ballDirect).toBeCloseTo(Math.round(baseHit.ballDirect * 1.2), -1);
    expect(buffHit.tableMech).toBe(0);
    expect(buffHit.ult).toBe(0);
  });
});
