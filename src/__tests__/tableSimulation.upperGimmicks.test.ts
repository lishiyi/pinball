import { describe, expect, it } from 'vitest';
import { createRoomSimulation, stepRoomFrame } from '../engine/tableSimulation';
import {
  BALLISTA_GLOBAL_COOLDOWN_SECONDS,
  BALLISTA_INPUT_GRACE_SECONDS,
  BALLISTA_LOAD_SECONDS,
  BALLISTA_MAX_AIM_SECONDS,
  BALLISTA_PIERCE_DAMAGE_BONUS,
  BALLISTA_STAGGER_BOSS,
  BALLISTA_STAGGER_NORMAL,
  isUpperBallistaReady,
} from '../engine/upperBallista';
import {
  SAUCER_ARC_COUNT,
  SAUCER_ARC_DAMAGE_MULT,
  SAUCER_CHARGE_BUFF_SECONDS,
  SAUCER_FAST_DROP_HOLD_SECONDS,
  SAUCER_HOLD_SECONDS,
} from '../engine/upperSaucer';

const IDLE_INPUT = { leftPressed: false, rightPressed: false, plungerHeld: false };

function placePrimaryPlayfieldBall(
  sim: ReturnType<typeof createRoomSimulation>,
  x: number,
  y: number,
  vx = 0,
  vy = 0,
): void {
  const b = sim.world.ball;
  b.inLaunchLane = false;
  b.atPlungerRest = false;
  b.respawnTimer = 0;
  b.x = x;
  b.y = y;
  b.vx = vx;
  b.vy = vy;
  b.ballistaCooldown = 0;
  b.ballistaShotTimer = 0;
  b.ballistaCaptured = false;
  b.saucerCooldown = 0;
  b.saucerChargeTimer = 0;
  b.saucerCaptured = false;
}

describe('Upper Sweeping Ballista & Kickout Saucer (Tables 1-4)', () => {
  it('captures primary ball in Upper Ballista, sweeps angle, ignores input during grace, and launches on either flipper press with piercing buff', () => {
    for (const side of ['left', 'right'] as const) {
      const sim = createRoomSimulation(640, 9101, { mode: 'dungeon', tableNumber: 1, stage: 1 });
      const def = sim.layout.upperBallista!;
      const st = sim.upperBallista!;
      expect(def).toBeDefined();
      expect(st).toBeDefined();

      placePrimaryPlayfieldBall(sim, def.pos.x + 4, def.pos.y, -20, 10);
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);

      expect(st.capturedBallId).toBe(sim.world.ball.id);
      expect(sim.world.ball.ballistaCaptured).toBe(true);
      expect(st.loadTimer).toBeGreaterThan(0);
      expect(st.inputGraceTimer).toBeGreaterThan(0);

      const angleAfterCapture = st.angle;

      // Press flipper during grace window -> MUST NOT fire prematurely
      stepRoomFrame(sim, 1 / 60, {
        leftPressed: side === 'left',
        rightPressed: side === 'right',
        plungerHeld: false,
      });
      expect(st.capturedBallId).toBe(sim.world.ball.id);
      expect(st.firedCount).toBe(0);

      // Release flipper and advance past loadTimer & inputGraceTimer while confirming angle sweeps
      const waitFrames = Math.ceil(
        (Math.max(BALLISTA_LOAD_SECONDS, BALLISTA_INPUT_GRACE_SECONDS) + 0.12) * 60,
      );
      for (let f = 0; f < waitFrames; f += 1) {
        stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
      }
      expect(st.capturedBallId).toBe(sim.world.ball.id);
      expect(st.angle).not.toBeCloseTo(angleAfterCapture, 3);
      expect(st.angle).toBeGreaterThanOrEqual(def.sweepMinAngle);
      expect(st.angle).toBeLessThanOrEqual(def.sweepMaxAngle);

      const fireEvents: { x: number; y: number; value: number; secondaryValue: number }[] = [];
      sim.eventBus.subscribe((ev) => {
        if (ev.kind === 'ballista-fire') {
          fireEvents.push({ x: ev.x, y: ev.y, value: ev.value, secondaryValue: ev.secondaryValue });
        }
      });

      const angleBeforeFire = st.angle;
      const comboBefore = sim.combo;
      // Press chosen flipper (left or right) -> fires immediately along barrel angle!
      stepRoomFrame(sim, 1 / 60, {
        leftPressed: side === 'left',
        rightPressed: side === 'right',
        plungerHeld: false,
      });
      sim.eventBus.flush();

      expect(st.capturedBallId).toBeNull();
      expect(sim.world.ball.ballistaCaptured).toBe(false);
      expect(st.firedCount).toBe(1);
      expect(st.globalCooldown).toBeGreaterThan(BALLISTA_GLOBAL_COOLDOWN_SECONDS - 0.1);
      expect(isUpperBallistaReady(st)).toBe(false);
      expect(sim.world.ball.ballistaShotTimer).toBeGreaterThan(2.0);
      expect(sim.world.ball.ballistaCooldown).toBeGreaterThan(0.5);
      expect(sim.combo).toBeGreaterThanOrEqual(comboBefore + 2);
      expect(fireEvents.length).toBe(1);
      expect(fireEvents[0]!.secondaryValue).toBe(0); // manual fire, not auto timeout

      const launchSpeed = Math.hypot(sim.world.ball.vx, sim.world.ball.vy);
      expect(launchSpeed).toBeGreaterThan(def.launchSpeed * 0.85);
      const launchAngle = Math.atan2(sim.world.ball.vy, sim.world.ball.vx);
      const normAngle = launchAngle < 0 ? launchAngle + Math.PI * 2 : launchAngle;
      expect(Math.abs(normAngle - angleBeforeFire)).toBeLessThan(0.25);
    }
  });

  it('auto-fires Upper Ballista at BALLISTA_MAX_AIM_SECONDS (3.0s–4.0s window), ignores balls during 10s global cooldown, and sleeps when upper deck has no alive enemies', () => {
    expect(BALLISTA_MAX_AIM_SECONDS).toBeGreaterThanOrEqual(3.0);
    expect(BALLISTA_MAX_AIM_SECONDS).toBeLessThanOrEqual(4.0);

    const sim = createRoomSimulation(640, 9102, { mode: 'dungeon', tableNumber: 2, stage: 1 });
    const def = sim.layout.upperBallista!;
    const st = sim.upperBallista!;
    placePrimaryPlayfieldBall(sim, def.pos.x, def.pos.y, 0, 0);
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(st.capturedBallId).toBe(sim.world.ball.id);

    let autoFired = false;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'ballista-fire' && ev.secondaryValue === 1) autoFired = true;
    });

    const totalFrames = Math.ceil((BALLISTA_MAX_AIM_SECONDS + 0.12) * 60);
    for (let f = 0; f < totalFrames; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
      sim.eventBus.flush();
      if (autoFired) break;
    }

    expect(st.capturedBallId).toBeNull();
    expect(st.firedCount).toBe(1);
    expect(autoFired).toBe(true);
    expect(sim.world.ball.ballistaCaptured).toBe(false);
    expect(Math.hypot(sim.world.ball.vx, sim.world.ball.vy)).toBeGreaterThan(500);
    expect(st.globalCooldown).toBeGreaterThan(BALLISTA_GLOBAL_COOLDOWN_SECONDS - 0.5);

    // During global cooldown, even with ball cooldown cleared, ball passes through without capturing
    placePrimaryPlayfieldBall(sim, def.pos.x, def.pos.y, -40, 10);
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(st.capturedBallId).toBeNull();
    expect(sim.world.ball.ballistaCaptured).toBe(false);

    // Once global cooldown expires while upper enemies are alive, ballista becomes ready again
    st.globalCooldown = 0;
    expect(isUpperBallistaReady(st)).toBe(true);

    // Clear all upper enemies while keeping lower enemies alive -> ballista sleeps and refuses capture
    for (const e of sim.enemies) {
      if (e.deck === 'upper') {
        e.alive = false;
        e.hp = 0;
        e.collider.active = false;
      }
    }
    placePrimaryPlayfieldBall(sim, def.pos.x, def.pos.y, -30, 20);
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(st.sleeping).toBe(true);
    expect(isUpperBallistaReady(st)).toBe(false);
    expect(st.capturedBallId).toBeNull();
    expect(sim.world.ball.ballistaCaptured).toBe(false);
  });

  it('applies +35% ballDirect bonus & extra stagger on upper normal/Boss enemies (without instant-clearing Boss) and consumes buff on first hit', () => {
    // 1. Baseline vs Piercing hit on Upper Normal Enemy
    const simBase = createRoomSimulation(640, 9103, { mode: 'dungeon', tableNumber: 1, stage: 1 });
    const simPierce = createRoomSimulation(640, 9103, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });
    const eBase = simBase.enemies.find((e) => e.alive && e.deck === 'upper')!;
    const ePierce = simPierce.enemies.find((e) => e.alive && e.deck === 'upper')!;
    eBase.hp = 9999;
    eBase.chargeProgress = 0.6;
    ePierce.hp = 9999;
    ePierce.chargeProgress = 0.6;

    placePrimaryPlayfieldBall(simBase, eBase.x - eBase.radius - 13, eBase.y, 680, 0);
    placePrimaryPlayfieldBall(simPierce, ePierce.x - ePierce.radius - 13, ePierce.y, 680, 0);
    simPierce.world.ball.ballistaShotTimer = 2.0;

    for (let f = 0; f < 4; f += 1) {
      stepRoomFrame(simBase, 1 / 60, IDLE_INPUT);
      stepRoomFrame(simPierce, 1 / 60, IDLE_INPUT);
    }

    const baseDmg = 9999 - eBase.hp;
    const pierceDmg = 9999 - ePierce.hp;
    expect(baseDmg).toBeGreaterThan(0);
    expect(pierceDmg / baseDmg).toBeGreaterThanOrEqual(1 + BALLISTA_PIERCE_DAMAGE_BONUS - 0.08);
    expect(simPierce.damageBySource.ballDirect).toBeGreaterThanOrEqual(pierceDmg);
    expect(simPierce.damageBySource.tableMechanic).toBe(0);
    expect(simPierce.world.ball.ballistaShotTimer).toBe(0); // consumed on first hit
    // Normal enemy charge reduced by extra -0.35 (total >= 0.47 from 0.60 -> <= 0.14)
    expect(eBase.chargeProgress - ePierce.chargeProgress).toBeGreaterThanOrEqual(
      BALLISTA_STAGGER_NORMAL - 0.05,
    );

    // 2. Boss enemy at 0.80 red danger bar: cut by ~0.12 + 0.30 = 0.42, NOT instant-cleared to 0!
    const simBoss = createRoomSimulation(640, 9104, { mode: 'dungeon', tableNumber: 1, stage: 3 });
    const boss = simBoss.enemies.find((e) => e.alive && e.isBoss)!;
    boss.hp = 9999;
    boss.chargeProgress = 0.82;
    placePrimaryPlayfieldBall(simBoss, boss.x - boss.radius - 13, boss.y, 680, 0);
    simBoss.world.ball.ballistaShotTimer = 2.0;

    for (let f = 0; f < 4; f += 1) {
      stepRoomFrame(simBoss, 1 / 60, IDLE_INPUT);
    }

    expect(simBoss.world.ball.ballistaShotTimer).toBe(0);
    expect(boss.broken).toBe(false);
    expect(boss.chargeProgress).toBeGreaterThan(0.25);
    expect(boss.chargeProgress).toBeLessThanOrEqual(0.82 - BALLISTA_STAGGER_BOSS);
  });

  it('holds ball in Upper Kickout Saucer for 0.40s when upper has enemies, enters <=0.18s downward fast-drop & retracts upper flippers when upper deck is empty', () => {
    // A. Upper enemies alive: saucer fires 2 arcProjectiles at upper target (tableMechanic) & staggers
    const simUpper = createRoomSimulation(640, 9105, { mode: 'dungeon', tableNumber: 1, stage: 2 });
    const def = simUpper.layout.upperSaucer!;
    const st = simUpper.upperSaucer!;
    const upperElite = simUpper.enemies.find((e) => e.alive && e.deck === 'upper')!;
    const lowerEnemy = simUpper.enemies.find((e) => e.alive && e.deck === 'lower')!;
    upperElite.hp = 5000;
    upperElite.chargeProgress = 0.55;
    const lowerHpBefore = lowerEnemy.hp;

    placePrimaryPlayfieldBall(simUpper, def.pos.x, def.pos.y, 0, 120);
    stepRoomFrame(simUpper, 1 / 60, IDLE_INPUT);
    expect(st.capturedBallId).toBe(simUpper.world.ball.id);
    expect(simUpper.world.ball.saucerCaptured).toBe(true);
    expect(st.fastDropMode).toBe(false);

    // Still held at 0.25s (< 0.40s)
    for (let f = 0; f < 14; f += 1) {
      stepRoomFrame(simUpper, 1 / 60, IDLE_INPUT);
    }
    expect(st.capturedBallId).toBe(simUpper.world.ball.id);

    // Releases right around 0.40s
    for (let f = 0; f < 14; f += 1) {
      stepRoomFrame(simUpper, 1 / 60, IDLE_INPUT);
    }
    expect(st.capturedBallId).toBeNull();
    expect(st.triggerCount).toBe(1);
    expect(st.ejectToggle).toBe(1);
    expect(simUpper.world.ball.saucerCooldown).toBeGreaterThan(0.5);

    const expectedPerShot = Math.max(1, Math.round(simUpper.baseAtk * SAUCER_ARC_DAMAGE_MULT));
    expect(5000 - upperElite.hp).toBe(expectedPerShot * SAUCER_ARC_COUNT);
    expect(simUpper.damageBySource.tableMechanic).toBe(expectedPerShot * SAUCER_ARC_COUNT);
    expect(lowerEnemy.hp).toBe(lowerHpBefore); // strict same-deck targeting!
    expect(upperElite.chargeProgress).toBeLessThan(0.45);

    // B. Upper deck EMPTY, lower enemies ALIVE: fast-drop mode activates (retracts upper flippers, <=0.18s saucer hold, downward eject, 0 lower damage)
    expect(SAUCER_FAST_DROP_HOLD_SECONDS).toBeLessThanOrEqual(0.18);
    expect(SAUCER_FAST_DROP_HOLD_SECONDS).toBeLessThan(SAUCER_HOLD_SECONDS);
    const simEmpty = createRoomSimulation(640, 9106, { mode: 'dungeon', tableNumber: 3, stage: 1 });
    for (const e of simEmpty.enemies) {
      if (e.deck === 'upper') {
        e.alive = false;
        e.hp = 0;
        e.collider.active = false;
      }
    }
    const lowerTargets = simEmpty.enemies.filter((e) => e.alive && e.deck === 'lower');
    expect(lowerTargets.length).toBeGreaterThan(0);
    const lowerHpsBefore = lowerTargets.map((e) => e.hp);
    const coinsBefore = simEmpty.chestBonusCoins;

    placePrimaryPlayfieldBall(simEmpty, def.pos.x, def.pos.y, 0, 100);
    const fastHoldFrames = Math.ceil((SAUCER_FAST_DROP_HOLD_SECONDS + 0.04) * 60);
    for (let f = 0; f < fastHoldFrames; f += 1) {
      stepRoomFrame(simEmpty, 1 / 60, {
        leftPressed: true,
        rightPressed: true,
        plungerHeld: false,
      });
    }

    expect(simEmpty.world.upperFastDropActive).toBe(true);
    expect(simEmpty.upperSaucer!.fastDropMode).toBe(true);
    expect(simEmpty.upperSaucer!.triggerCount).toBe(1);
    // Upper flippers retract downward (widening center drop opening) even when flippers are held
    expect(simEmpty.world.flippers.upperLeft!.angle).toBeGreaterThan(
      simEmpty.world.flippers.upperLeft!.restAngle + 0.4,
    );
    expect(simEmpty.world.flippers.upperRight!.angle).toBeLessThan(
      simEmpty.world.flippers.upperRight!.restAngle - 0.4,
    );
    // Ejected downward toward the open center chute (sin(angle) > 0.9, vy > 0)
    expect(Math.sin(simEmpty.upperSaucer!.lastEjectAngle)).toBeGreaterThan(0.9);
    expect(simEmpty.world.ball.vy).toBeGreaterThan(450);
    expect(lowerTargets.map((e) => e.hp)).toEqual(lowerHpsBefore);
    expect(simEmpty.damageBySource.tableMechanic).toBe(0);
    expect(simEmpty.chestBonusCoins).toBeGreaterThanOrEqual(coinsBefore + 3);
    expect(simEmpty.world.ball.saucerChargeTimer).toBeGreaterThan(
      SAUCER_CHARGE_BUFF_SECONDS - 0.25,
    );

    // Second saucer entry toggles eject angle back to 0 within fast-drop hold
    simEmpty.world.ball.saucerCooldown = 0;
    placePrimaryPlayfieldBall(simEmpty, def.pos.x, def.pos.y, 0, 100);
    for (let f = 0; f < fastHoldFrames; f += 1) {
      stepRoomFrame(simEmpty, 1 / 60, IDLE_INPUT);
    }
    expect(simEmpty.upperSaucer!.triggerCount).toBe(2);
    expect(simEmpty.upperSaucer!.ejectToggle).toBe(0);
    expect(Math.sin(simEmpty.upperSaucer!.lastEjectAngle)).toBeGreaterThan(0.9);
  });

  it('ignores ghost balls, slows upper enemy charge to 0.25x during solo upper capture, protects multiball drain count, and preserves captured balls across Wave 1->2 transition', () => {
    const sim = createRoomSimulation(640, 9107, { mode: 'dungeon', tableNumber: 4, stage: 1 });
    const ballistaDef = sim.layout.upperBallista!;
    const saucerDef = sim.layout.upperSaucer!;

    // 1. Ghost ball passes straight through both Ballista and Saucer without capturing
    const b = sim.world.ball;
    placePrimaryPlayfieldBall(sim, ballistaDef.pos.x, ballistaDef.pos.y, 0, 0);
    b.isGhost = true;
    b.ghostTtl = 10;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.upperBallista!.capturedBallId).toBeNull();

    b.x = saucerDef.pos.x;
    b.y = saucerDef.pos.y;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.upperSaucer!.capturedBallId).toBeNull();

    // 2. Solo primary ball captured in Ballista slows upper enemy charge growth to 0.25x
    b.isGhost = false;
    b.ghostTtl = 0;
    const upperEnemy = sim.enemies.find((e) => e.alive && e.deck === 'upper')!;
    sim.activeEnemyIndex = sim.enemies.indexOf(upperEnemy);
    upperEnemy.chargeProgress = 0.1;
    placePrimaryPlayfieldBall(sim, ballistaDef.pos.x, ballistaDef.pos.y, 0, 0);
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.upperBallista!.capturedBallId).toBe(b.id);

    const chargeBefore = upperEnemy.chargeProgress;
    for (let f = 0; f < 30; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    }
    const chargeDelta = upperEnemy.chargeProgress - chargeBefore;
    const expectedFullDelta = 0.5 / upperEnemy.chargeDuration;
    expect(chargeDelta).toBeLessThan(expectedFullDelta * 0.4);
    expect(chargeDelta).toBeGreaterThan(0);

    // 3. Multiball drain safety: while primary ball #1 is captured in Ballista, draining primary ball #2 incurs ZERO HP penalty
    const hpBeforeDrain = sim.hp;
    const secondBall = {
      ...b,
      id: 99,
      x: sim.layout.playfieldCenterX,
      y: sim.layout.height + 25,
      vx: 0,
      vy: 400,
      ballistaCaptured: false,
      saucerCaptured: false,
      isGhost: false,
      isWizardBall: false,
      loopHitKeys: [],
      loopHitTimes: [],
      loopHitXs: [],
      loopHitYs: [],
      loopHitIsBumper: [],
    };
    sim.world.balls.push(secondBall);
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.hp).toBe(hpBeforeDrain);
    expect(sim.world.drainCount).toBe(0);
    expect(sim.world.balls.length).toBe(1);
    expect(sim.upperBallista!.capturedBallId).toBe(b.id);

    // 4. Wave 1 -> Wave 2 transition keeps captured ball intact and fires cleanly on timeout
    for (const e of sim.enemies) {
      e.alive = false;
      e.hp = 0;
      e.collider.active = false;
    }
    sim.enemies[0]!.alive = true;
    sim.enemies[0]!.hp = 1;
    // Trigger wave clear directly via small step after setting waveTransitionTimer
    sim.waveTransitionTimer = 0.05;
    for (let f = 0; f < 10; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    }
    expect(sim.waveIndex).toBe(1);
    expect(sim.world.balls.length).toBe(1);
    expect(sim.upperBallista!.capturedBallId).toBe(b.id);
  });

  it('never stalls balls in the upper flipper pivot V-pocket during upper fast-drop across Tables 1-4', () => {
    const tables: readonly (1 | 2 | 3 | 4)[] = [1, 2, 3, 4];
    const leftDropXs = [50, 64, 78, 86, 91] as const;

    for (const tableNumber of tables) {
      const sim = createRoomSimulation(640, 9200 + tableNumber, {
        mode: 'dungeon',
        tableNumber,
        stage: 1,
        disableBreezeNudge: true,
      });
      // Clear upper enemies while leaving lower enemies alive so upperFastDropActive engages
      for (const e of sim.enemies) {
        if (e.deck === 'upper') {
          e.alive = false;
          e.hp = 0;
          e.collider.active = false;
        }
      }
      // Step briefly so upper flippers fully retract into drooped fast-drop posture
      for (let f = 0; f < 30; f += 1) {
        stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
      }
      expect(sim.world.upperFastDropActive).toBe(true);

      const leftPivot = sim.world.flippers.upperLeft!.pivot;
      const rightPivot = sim.world.flippers.upperRight!.pivot;
      const centerX = sim.layout.playfieldCenterX;
      const pivotCrestY =
        leftPivot.y - sim.world.flippers.upperLeft!.radius - sim.world.ball.radius;

      const testDrops: Array<{ label: string; x: number; y: number }> = [
        { label: 'left-pivot-crest', x: leftPivot.x, y: pivotCrestY },
        { label: 'right-pivot-crest', x: rightPivot.x, y: pivotCrestY },
      ];
      for (const lx of leftDropXs) {
        const rx = centerX * 2 - lx;
        testDrops.push(
          { label: `left-x${lx}`, x: lx, y: 500 },
          { label: `right-x${rx}`, x: rx, y: 500 },
        );
      }

      for (const drop of testDrops) {
        placePrimaryPlayfieldBall(sim, drop.x, drop.y, 0, 0);
        let reachedLower = false;
        for (let f = 0; f < 180; f += 1) {
          stepRoomFrame(sim, 1 / 60, {
            leftPressed: f % 10 < 4,
            rightPressed: f % 10 < 4,
            plungerHeld: false,
          });
          if (sim.world.ball.y > 640) {
            reachedLower = true;
            break;
          }
        }
        expect(
          reachedLower,
          `T${tableNumber} ${drop.label} stalled at (${sim.world.ball.x.toFixed(1)}, ${sim.world.ball.y.toFixed(1)})`,
        ).toBe(true);
        expect(sim.world.breezeCount).toBe(0);
      }
    }
  });
});
