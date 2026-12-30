import { describe, expect, it } from 'vitest';
import { spawnExtraBall } from '../engine/physics';
import {
  createRoomSimulation,
  MULTIBALL_CHARGE_MULTIPLIER,
  resetRoomBall,
  stepRoomFrame,
  ULT_CHARGE_LOCK_SECONDS,
} from '../engine/tableSimulation';
import {
  DIVERTER_ACTIVE_DURATION,
  DIVERTER_BOSS_TRIGGER_COOLDOWN,
  DIVERTER_MAX_EXIT_SPEED,
  DIVERTER_MIN_EXIT_SPEED,
  DIVERTER_SAFE_SWITCH_RADIUS,
  DIVERTER_STRIKE_BASE_BOOST,
  DIVERTER_STRIKE_DURATION,
  DIVERTER_STRIKE_EMPTY_DECK_DURATION,
  DIVERTER_STRIKE_FULL_CHARGE_BOOST,
  getDiverterBladeTip,
  getDiverterFrontNormal,
} from '../engine/upperDiverter';

const IDLE = { leftPressed: false, rightPressed: false, plungerHeld: false };

function placeBallInPlay(
  sim: ReturnType<typeof createRoomSimulation>,
  x: number,
  y: number,
  vx: number,
  vy: number,
): void {
  const b = sim.world.ball;
  b.x = x;
  b.y = y;
  b.vx = vx;
  b.vy = vy;
  b.inLaunchLane = false;
  b.atPlungerRest = false;
  b.respawnTimer = 0;
  b.elevation = 'playfield';
}

describe('Upper Arch Mechanical Diverter physics, safe interlock & state machine', () => {
  it('enforces safe-switch interlock (< 34u holds state, > 34u switches immediately and advances bladeAnim)', () => {
    const sim = createRoomSimulation(640, 42, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });
    const dv = sim.diverter!;
    const def = sim.layout.diverter!;
    const switchedEvents: number[] = [];
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'diverter-switch') switchedEvents.push(ev.value);
    });

    // Place ball within < 34u of the diverter pivot
    placeBallInPlay(sim, def.pivot.x + 18, def.pivot.y + 16, 0, 0);
    dv.desiredState = 'divert';
    dv.activeTimer = DIVERTER_ACTIVE_DURATION;

    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(dv.activeState).toBe('orbit');
    expect(dv.bladeAnim).toBe(0);
    expect(switchedEvents.length).toBe(0);

    // Move ball strictly beyond > 34u away from the entire sweep corridor
    placeBallInPlay(sim, 166, 300, 0, 0);
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(dv.activeState).toBe('divert');
    expect(switchedEvents).toEqual([1]);
    expect(dv.bladeAnim).toBeGreaterThan(0);

    // After ~0.12s (8 frames), bladeAnim reaches 1
    for (let i = 0; i < 8; i += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
    }
    expect(dv.bladeAnim).toBe(1);
    expect(DIVERTER_SAFE_SWITCH_RADIUS).toBe(34);
  });

  it('deflects front-face ascending hits along divertExitDir, grants +30%/+40% ballDirect strike, interrupts/staggers, and auto-resets', () => {
    // 1. Test full-charge (+40%) front deflection against Wave 3 Boss (extra 0.22 stagger)
    const sim = createRoomSimulation(640, 77, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
    });
    const dv = sim.diverter!;
    const def = sim.layout.diverter!;
    dv.activeState = 'divert';
    dv.desiredState = 'divert';
    dv.charge = 2;
    dv.activeTimer = DIVERTER_ACTIVE_DURATION;
    dv.bladeAnim = 1;

    const tip = getDiverterBladeTip(def, def.divertAngle);
    const nFront = getDiverterFrontNormal(def, def.divertAngle);
    const midX = (def.pivot.x + tip.x) * 0.5;
    const midY = (def.pivot.y + tip.y) * 0.5;

    const deflectEvents: number[] = [];
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'diverter-deflect') deflectEvents.push(ev.value);
    });

    const coinsBefore = sim.chestBonusCoins;
    const comboBefore = sim.combo;
    const motesBefore = sim.pickupMotes.length;

    // Approach front face from below-left moving up-right
    placeBallInPlay(sim, midX + nFront.x * 13, midY + nFront.y * 13, 380, -480);
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(deflectEvents).toEqual([40]);
    expect(dv.desiredState).toBe('orbit');
    expect(dv.charge).toBe(0);
    expect(sim.combo).toBeGreaterThanOrEqual(comboBefore + 3);
    expect(sim.chestBonusCoins).toBe(coinsBefore + 3);
    expect(sim.pickupMotes.length).toBe(motesBefore + 2); // Table 1 synergy: +2 upper PickupMotes
    expect(sim.divertedStrikeTimer).toBeGreaterThan(DIVERTER_STRIKE_DURATION - 0.1);
    expect(sim.divertedStrikeBoost).toBeCloseTo(DIVERTER_STRIKE_FULL_CHARGE_BOOST, 5);

    // Velocity redirected cleanly along divertExitDir within [580, 680]
    const speed = Math.hypot(sim.world.ball.vx, sim.world.ball.vy);
    expect(speed).toBeGreaterThanOrEqual(DIVERTER_MIN_EXIT_SPEED - 15);
    expect(speed).toBeLessThanOrEqual(DIVERTER_MAX_EXIT_SPEED + 15);
    const dotExit =
      (sim.world.ball.vx * def.divertExitDir.x + sim.world.ball.vy * def.divertExitDir.y) / speed;
    expect(dotExit).toBeGreaterThan(0.9);

    // Once ball flies > 34u away, diverter safely resets back to 'orbit'
    placeBallInPlay(sim, 166, 260, 0, 0);
    stepRoomFrame(sim, 1 / 60, IDLE);
    expect(dv.activeState).toBe('orbit');

    // Measure direct ballDirect damage with +40% diverted strike vs baseline on Boss
    const baselineSim = createRoomSimulation(640, 77, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
    });
    const baseBoss = baselineSim.enemies.find((e) => e.isBoss)!;
    const boostedBoss = sim.enemies.find((e) => e.isBoss)!;
    baseBoss.chargeProgress = 0.5;
    boostedBoss.chargeProgress = 0.5;
    // Sync combo so comparison isolates divertedStrikeBoost cleanly
    baselineSim.combo = sim.combo;

    placeBallInPlay(baselineSim, baseBoss.x, baseBoss.y + baseBoss.radius + 10, 0, -520);
    placeBallInPlay(sim, boostedBoss.x, boostedBoss.y + boostedBoss.radius + 10, 0, -520);
    stepRoomFrame(baselineSim, 1 / 60, IDLE);
    stepRoomFrame(sim, 1 / 60, IDLE);

    expect(sim.divertedStrikeTimer).toBe(0);
    expect(sim.divertedStrikeBoost).toBe(0);
    expect(sim.damageBySource.ballDirect).toBeGreaterThan(baselineSim.damageBySource.ballDirect);
    expect(sim.damageBySource.ballDirect / baselineSim.damageBySource.ballDirect).toBeGreaterThan(
      1.32,
    );
    // Boss took extra 0.22 stagger cut compared to baseline
    expect(boostedBoss.chargeProgress).toBeLessThan(baseBoss.chargeProgress - 0.18);

    // 2. Test base (+30%) diverted strike directly breaks a normal/elite upper enemy
    const eliteSim = createRoomSimulation(640, 88, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 2,
    });
    const elite = eliteSim.enemies.find((e) => e.isElite && e.deck === 'upper')!;
    elite.chargeProgress = 0.25;
    eliteSim.divertedStrikeTimer = DIVERTER_STRIKE_DURATION;
    eliteSim.divertedStrikeBoost = DIVERTER_STRIKE_BASE_BOOST;
    placeBallInPlay(eliteSim, elite.x, elite.y + elite.radius + 10, 0, -500);
    stepRoomFrame(eliteSim, 1 / 60, IDLE);

    expect(elite.broken).toBe(true);
    expect(elite.chargeProgress).toBe(0);
    expect(eliteSim.damageBySource.ballDirect).toBeGreaterThan(0);
  });

  it('allows backside one-way pass-through with zero blocking and triggers 0.08s flutterTimer', () => {
    const sim = createRoomSimulation(640, 55, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
    });
    const dv = sim.diverter!;
    const def = sim.layout.diverter!;
    dv.activeState = 'divert';
    dv.desiredState = 'divert';
    dv.bladeAnim = 1;

    const tip = getDiverterBladeTip(def, def.divertAngle);
    const nFront = getDiverterFrontNormal(def, def.divertAngle);
    const midX = (def.pivot.x + tip.x) * 0.5;
    const midY = (def.pivot.y + tip.y) * 0.5;

    let deflected = false;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'diverter-deflect') deflected = true;
    });

    // Place ball on the BACK side (-nFront) moving straight through toward the front (+nFront)
    placeBallInPlay(
      sim,
      midX - nFront.x * 13,
      midY - nFront.y * 13,
      nFront.x * 480,
      nFront.y * 480,
    );

    let sawFlutter = false;
    for (let i = 0; i < 4; i += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      if (dv.flutterTimer > 0) sawFlutter = true;
    }
    sim.eventBus.flush();

    expect(deflected).toBe(false);
    expect(sawFlutter).toBe(true);
    // Ball passed completely through onto the front side (+nFront) without bouncing back
    const finalSide = (sim.world.ball.x - midX) * nFront.x + (sim.world.ball.y - midY) * nFront.y;
    expect(finalSide).toBeGreaterThan(10);
    expect(sim.world.ball.vx * nFront.x + sim.world.ball.vy * nFront.y).toBeGreaterThan(250);
  });

  it('never damages lower-deck enemies when upper deck is empty and obeys 3s charge lock + 0.6x multiball scaling', () => {
    // Table 2 has crystal resonance micro-wave synergy -> must STILL deal 0 damage to lower deck when upper deck is empty!
    const sim = createRoomSimulation(640, 91, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
    });
    for (const e of sim.enemies) {
      if (e.deck === 'upper') {
        e.alive = false;
        e.hp = 0;
        e.collider.active = false;
      }
    }
    const lowerEnemies = sim.enemies.filter((e) => e.deck === 'lower' && e.alive);
    expect(lowerEnemies.length).toBeGreaterThan(0);
    const lowerHpBefore = lowerEnemies.map((e) => e.hp);

    const dv = sim.diverter!;
    const def = sim.layout.diverter!;
    dv.activeState = 'divert';
    dv.desiredState = 'divert';
    dv.charge = 1;

    // 1) Check 3s charge lock blocks leader energy gain on deflect
    sim.ultChargeLockTimer = ULT_CHARGE_LOCK_SECONDS;
    const leader = sim.squad[0]!;
    leader.energy = 0;
    const coinsBefore = sim.chestBonusCoins;

    const tip = getDiverterBladeTip(def, def.divertAngle);
    const nFront = getDiverterFrontNormal(def, def.divertAngle);
    const midX = (def.pivot.x + tip.x) * 0.5;
    const midY = (def.pivot.y + tip.y) * 0.5;
    placeBallInPlay(sim, midX + nFront.x * 13, midY + nFront.y * 13, 380, -480);
    stepRoomFrame(sim, 1 / 60, IDLE);

    // Zero cross-deck damage
    expect(lowerEnemies.map((e) => e.hp)).toEqual(lowerHpBefore);
    expect(sim.damageBySource.tableMechanic).toBe(0);
    expect(sim.damageBySource.ballDirect).toBe(0);
    // Coins kept, divertedStrike extended to 4.0s, energy blocked by 3s lock
    expect(sim.chestBonusCoins).toBe(coinsBefore + 3);
    expect(sim.divertedStrikeTimer).toBeGreaterThan(DIVERTER_STRIKE_EMPTY_DECK_DURATION - 0.1);
    expect(leader.energy).toBe(0);

    // 2) Check multiball 0.6x scaling on orbit sensor energy
    const mbSim = createRoomSimulation(640, 92, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });
    const singleSim = createRoomSimulation(640, 92, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });
    spawnExtraBall(mbSim.world, 166, 1080, 0, 0, 3);
    mbSim.squad[0]!.energy = 0;
    singleSim.squad[0]!.energy = 0;

    const sensor = singleSim.layout.diverter!.orbitSensor;
    placeBallInPlay(singleSim, sensor.x - 24, sensor.y, 420, 0);
    placeBallInPlay(mbSim, sensor.x - 24, sensor.y, 420, 0);
    for (let i = 0; i < 4; i += 1) {
      stepRoomFrame(singleSim, 1 / 60, IDLE);
      stepRoomFrame(mbSim, 1 / 60, IDLE);
    }

    expect(singleSim.squad[0]!.energy).toBeGreaterThan(0);
    expect(mbSim.squad[0]!.energy).toBeCloseTo(
      singleSim.squad[0]!.energy * MULTIBALL_CHARGE_MULTIPLIER,
      4,
    );
  });

  it('triggers diverter open via 2 orbit passes, 3 top rollovers all-lit, or Boss charge >= 0.60, preserves charge across waves, and resets on resetRoomBall', () => {
    // A) 2 orbit passes (respecting 0.75s cooldown) -> opens diverter
    const sim = createRoomSimulation(640, 101, {
      mode: 'dungeon',
      tableNumber: 3,
      stage: 1,
    });
    const dv = sim.diverter!;
    const sensor = sim.layout.diverter!.orbitSensor;
    const openEvents: number[] = [];
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'diverter-open') openEvents.push(ev.secondaryValue);
    });

    // Pass 1
    placeBallInPlay(sim, sensor.x - 24, sensor.y, 420, 0);
    for (let i = 0; i < 4; i += 1) stepRoomFrame(sim, 1 / 60, IDLE);
    expect(dv.charge).toBe(1);
    expect(dv.desiredState).toBe('orbit');

    // Immediate retry within 0.75s cooldown must NOT double-count
    placeBallInPlay(sim, 166, 300, 0, 0);
    stepRoomFrame(sim, 1 / 60, IDLE);
    placeBallInPlay(sim, sensor.x - 24, sensor.y, 420, 0);
    for (let i = 0; i < 4; i += 1) stepRoomFrame(sim, 1 / 60, IDLE);
    expect(dv.charge).toBe(1);

    // Wait out 0.75s cooldown, then Pass 2 -> charge=2, desiredState='divert', activeTimer=14.0
    placeBallInPlay(sim, 166, 300, 0, 0);
    for (let i = 0; i < 50; i += 1) stepRoomFrame(sim, 1 / 60, IDLE);
    placeBallInPlay(sim, sensor.x - 24, sensor.y, 420, 0);
    for (let i = 0; i < 4; i += 1) stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(dv.charge).toBe(2);
    expect(dv.desiredState).toBe('divert');
    expect(dv.activeTimer).toBeGreaterThan(DIVERTER_ACTIVE_DURATION - 0.2);
    expect(openEvents).toEqual([0]);

    // Wave transition buffer pauses activeTimer decay and preserves charge
    sim.waveTransitionTimer = 1.5;
    const timerBeforePause = dv.activeTimer;
    placeBallInPlay(sim, 166, 300, 0, 0);
    stepRoomFrame(sim, 1 / 60, IDLE);
    expect(dv.activeTimer).toBe(timerBeforePause);
    expect(dv.charge).toBe(2);

    // resetRoomBall resets diverter back to 'orbit'
    resetRoomBall(sim);
    expect(dv.activeState).toBe('orbit');
    expect(dv.desiredState).toBe('orbit');
    expect(dv.charge).toBe(0);

    // B) Top 3 rollovers all-lit triggers diverter open
    const rSim = createRoomSimulation(640, 102, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });
    const rollovers = rSim.rollovers;
    expect(rollovers.length).toBe(3);
    rollovers[0]!.setLit(true);
    rollovers[1]!.setLit(true);
    const r2Vis = rollovers[2]!.getVisualState();
    placeBallInPlay(rSim, r2Vis.x, r2Vis.y, 0, 180);
    stepRoomFrame(rSim, 1 / 60, IDLE);
    expect(rSim.diverter!.desiredState).toBe('divert');
    expect(rSim.diverter!.activeTimer).toBeGreaterThan(DIVERTER_ACTIVE_DURATION - 0.1);

    // C) Upper Boss charge >= 0.60 triggers diverter open with 12s cooldown
    const bSim = createRoomSimulation(640, 103, {
      mode: 'dungeon',
      tableNumber: 4,
      stage: 3,
    });
    const boss = bSim.enemies.find((e) => e.isBoss)!;
    boss.chargeProgress = 0.62;
    placeBallInPlay(bSim, 166, 360, 0, 0);
    stepRoomFrame(bSim, 1 / 60, IDLE);
    expect(bSim.diverter!.desiredState).toBe('divert');
    expect(bSim.diverter!.activeState).toBe('divert');
    expect(bSim.diverter!.bossTriggerCooldown).toBeGreaterThan(
      DIVERTER_BOSS_TRIGGER_COOLDOWN - 0.1,
    );

    // Table 4 themed synergy: front deflect increments forgeAnvilHeat (capped at 2)
    const def4 = bSim.layout.diverter!;
    const tip4 = getDiverterBladeTip(def4, def4.divertAngle);
    const n4 = getDiverterFrontNormal(def4, def4.divertAngle);
    placeBallInPlay(
      bSim,
      (def4.pivot.x + tip4.x) * 0.5 + n4.x * 13,
      (def4.pivot.y + tip4.y) * 0.5 + n4.y * 13,
      380,
      -480,
    );
    stepRoomFrame(bSim, 1 / 60, IDLE);
    expect(bSim.forgeAnvilHeat).toBe(1);
    expect(bSim.temperedBallTimer).toBeGreaterThan(2);
  });

  it('lights 1 unlit rune gate on Table 3 diverter synergy and grants +3 bonus coins when all lit', () => {
    const sim = createRoomSimulation(640, 109, {
      mode: 'dungeon',
      tableNumber: 3,
      stage: 1,
    });
    const dv = sim.diverter!;
    const def = sim.layout.diverter!;
    const tip = getDiverterBladeTip(def, def.divertAngle);
    const nFront = getDiverterFrontNormal(def, def.divertAngle);
    const hitX = (def.pivot.x + tip.x) * 0.5 + nFront.x * 13;
    const hitY = (def.pivot.y + tip.y) * 0.5 + nFront.y * 13;

    // 1st deflect lights 1st rune gate
    dv.activeState = 'divert';
    dv.desiredState = 'divert';
    placeBallInPlay(sim, hitX, hitY, 380, -480);
    stepRoomFrame(sim, 1 / 60, IDLE);
    expect(sim.runeGates.filter((g) => g.isLit()).length).toBe(1);

    // Light all remaining rune gates manually, clear cooldown, deflect again -> +2 bonus coins (total +5)
    for (const g of sim.runeGates) g.forceLight();
    dv.ballCooldowns.clear();
    dv.activeState = 'divert';
    dv.desiredState = 'divert';
    const coinsBefore = sim.chestBonusCoins;
    placeBallInPlay(sim, hitX, hitY, 380, -480);
    stepRoomFrame(sim, 1 / 60, IDLE);
    expect(sim.chestBonusCoins).toBe(coinsBefore + 5);
    expect(sim.coinBySource.mechanic).toBe(sim.chestBonusCoins);
  });

  it('awards 0 star coins on high-frequency diverter orbit passes while preserving combo, energy, and diverter charge', () => {
    const sim = createRoomSimulation(640, 111, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });
    const dv = sim.diverter!;
    const sensor = sim.layout.diverter!.orbitSensor;
    const coinsBefore = sim.chestBonusCoins;
    const comboBefore = sim.combo;
    sim.squad[0]!.energy = 0;

    placeBallInPlay(sim, sensor.x - 24, sensor.y, 420, 0);
    for (let i = 0; i < 4; i += 1) stepRoomFrame(sim, 1 / 60, IDLE);

    expect(dv.charge).toBe(1);
    expect(sim.combo).toBeGreaterThanOrEqual(comboBefore + 1);
    expect(sim.squad[0]!.energy).toBeGreaterThan(0);
    expect(sim.chestBonusCoins).toBe(coinsBefore);
    expect(sim.coinBySource.mechanic).toBe(0);
  });
});
