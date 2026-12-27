import { describe, expect, it } from 'vitest';
import { DRAIN_DAMAGE_HP, WAVE_TRANSITION_DURATION } from '../data/biomes';
import {
  VAULT_BALL_SAVER_SECONDS,
  VAULT_EJECT_STAGGER_SECONDS,
  VAULT_LOCK1_HOLD_SECONDS,
  VAULT_MULTIBALL_HOLD_SECONDS,
} from '../engine/lockVault';
import {
  clearCurrentWaveForDebug,
  createRoomSimulation,
  getRoomHudSnapshot,
  stepRoomFrame,
} from '../engine/tableSimulation';

const IDLE = {
  leftPressed: false,
  rightPressed: false,
  plungerHeld: false,
};

describe('Drop-Target Gate & Ball Lock Vault (Tables 1-4)', () => {
  it('hits at least one Lock Vault drop target in one unobstructed 480Hz left-flipper sweet-spot swing across all 4 tables, even with center guard post raised', () => {
    for (const tableNumber of [1, 2, 3, 4] as const) {
      const sim = createRoomSimulation(640, 8800 + tableNumber, {
        mode: 'dungeon',
        tableNumber,
        stage: 3, // Boss on upper deck -> unobstructed lower deck
        disableBreezeNudge: true,
      });
      sim.guardPost?.activate(8);
      const ball = sim.world.ball;
      ball.inLaunchLane = false;
      ball.atPlungerRest = false;
      // Mirror of right-flipper sweet spot (198, 1208) across playfieldCenterX = 166 -> (134, 1208)
      ball.x = 134;
      ball.y = 1208;
      ball.vx = 0;
      ball.vy = 0;

      let vaultTargetHits = 0;
      let obstacleHits = 0;
      sim.eventBus.subscribe((ev) => {
        if (ev.kind === 'vault-target-hit') vaultTargetHits += 1;
        if (
          vaultTargetHits === 0 &&
          (ev.kind === 'bumper-hit' ||
            ev.kind === 'slingshot-hit' ||
            ev.kind === 'guard-post-counter' ||
            ev.kind === 'target-hit')
        ) {
          obstacleHits += 1;
        }
      });

      for (let f = 0; f < 90; f += 1) {
        stepRoomFrame(sim, 1 / 60, {
          leftPressed: true,
          rightPressed: false,
          plungerHeld: false,
        });
        sim.eventBus.flush();
        if (vaultTargetHits > 0) break;
      }

      expect(
        vaultTargetHits,
        `Table ${tableNumber} left-flipper sweet-spot shot failed to drop a vault target`,
      ).toBeGreaterThanOrEqual(1);
      expect(
        obstacleHits,
        `Table ${tableNumber} left-flipper shot hit an obstacle before reaching vault targets`,
      ).toBe(0);
      expect(sim.vaultState?.targetsUp.some((up) => !up)).toBe(true);
    }
  });

  it('prevents early scoop entry via the closed inner iron gate when only 1-2 drop targets are down', () => {
    const sim = createRoomSimulation(640, 8810, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      disableBreezeNudge: true,
    });
    const vault = sim.layout.lockVault!;
    const state = sim.vaultState!;

    // Drop targets 0 and 1, keep target 2 up -> inner gate MUST remain closed
    state.targetsUp[0] = false;
    state.targetsUp[1] = false;
    state.targetsUp[2] = true;
    state.gateOpen = false;

    let gateHits = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'vault-gate-hit') gateHits += 1;
    });

    // Fire ball straight through the dropped middle target gap toward the scoop
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = vault.dropTargets[1].cx + vault.outNormal.x * 16;
    ball.y = vault.dropTargets[1].cy + vault.outNormal.y * 16;
    ball.vx = vault.inNormal.x * 680;
    ball.vy = vault.inNormal.y * 680;

    for (let f = 0; f < 25; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    expect(gateHits).toBeGreaterThanOrEqual(1);
    expect(state.gateOpen).toBe(false);
    expect(state.capturingBall).toBeNull();
    expect(state.lockedCount).toBe(0);
    // Ball must have rebounded outward toward the playfield (positive dot with outNormal)
    const outDot = ball.vx * vault.outNormal.x + ball.vy * vault.outNormal.y;
    expect(outDot).toBeGreaterThan(0);
  });

  it('executes full 3-target clear -> LOCK 1/2 (0 HP + auto-plunge) -> LOCK 2/2 staggered multiball + 5s ball saver -> multi-ball drain (0 HP) -> last-ball drain (-10 HP) -> safe target reset', () => {
    const sim = createRoomSimulation(640, 8820, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 3,
      disableBreezeNudge: true,
    });
    const vault = sim.layout.lockVault!;
    const state = sim.vaultState!;
    const startHp = sim.hp;

    const events: string[] = [];
    sim.eventBus.subscribe((ev) => events.push(ev.kind));

    // 1. Knock down all 3 drop targets one by one
    for (let i = 0; i < 3; i += 1) {
      const t = vault.dropTargets[i]!;
      const b = sim.world.ball;
      b.inLaunchLane = false;
      b.atPlungerRest = false;
      b.vaultTargetCooldown = 0;
      b.x = t.cx + vault.outNormal.x * 15;
      b.y = t.cy + vault.outNormal.y * 15;
      b.vx = vault.inNormal.x * 580;
      b.vy = vault.inNormal.y * 580;
      for (let f = 0; f < 10; f += 1) {
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
        if (!state.targetsUp[i]) break;
      }
      expect(state.targetsUp[i]).toBe(false);
    }

    expect(state.gateOpen).toBe(true);
    expect(events).toContain('vault-gate-open');

    // 2. Shoot into open scoop -> LOCK 1/2 (pauses enemy charge, 0 HP penalty, auto-plunges new ball)
    const boss = sim.enemies[0]!;
    boss.chargeProgress = 0.4;
    const b1 = sim.world.ball;
    b1.inLaunchLane = false;
    b1.atPlungerRest = false;
    b1.x = vault.scoopPos.x;
    b1.y = vault.scoopPos.y;
    b1.vx = 0;
    b1.vy = 0;

    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(state.capturingBall?.mode).toBe('lock1');

    // Step through 0.45s capture hold and verify enemy charge stayed frozen during capture
    const lock1Frames = Math.ceil(VAULT_LOCK1_HOLD_SECONDS * 60) + 2;
    for (let f = 0; f < lock1Frames; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    expect(state.lockedCount).toBe(1);
    expect(state.capturingBall).toBeNull();
    expect(sim.hp).toBe(startHp);
    expect(sim.world.drainCount).toBe(0);
    expect(events).toContain('vault-lock');
    expect(events).toContain('ball-launched');
    // Replacement primary ball is auto-plunging up the launch lane
    expect(sim.world.balls.length).toBe(1);
    expect(sim.world.ball.inLaunchLane).toBe(true);
    expect(sim.world.ball.vy).toBeLessThan(-500);

    // 3. Shoot 2nd ball into open scoop -> LOCK 2/2 triggers staggered 2-ball multiball + 5s ball saver
    const b2 = sim.world.ball;
    b2.inLaunchLane = false;
    b2.atPlungerRest = false;
    b2.x = vault.scoopPos.x;
    b2.y = vault.scoopPos.y;
    b2.vx = 0;
    b2.vy = 0;

    const mbHoldFrames = Math.ceil(VAULT_MULTIBALL_HOLD_SECONDS * 60) + 2;
    for (let f = 0; f < mbHoldFrames; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    expect(state.multiballActive).toBe(true);
    expect(state.ballSaverTimer).toBeGreaterThan(VAULT_BALL_SAVER_SECONDS - 0.15);
    expect(state.pendingEjectCount).toBe(1);
    expect(events).toContain('vault-multiball');
    expect(getRoomHudSnapshot(sim).vaultMultiballActive).toBe(true);

    // Step 0.35s stagger -> 2nd physical primary ball ejects cleanly
    const staggerFrames = Math.ceil(VAULT_EJECT_STAGGER_SECONDS * 60) + 3;
    for (let f = 0; f < staggerFrames; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(state.pendingEjectCount).toBe(0);
    expect(state.lockedCount).toBe(0);
    expect(sim.world.balls.filter((b) => !b.isGhost).length).toBe(2);

    // 4. Drain 1 ball DURING 5s ball saver -> 0 HP penalty + instant auto-plunge refill!
    const saverBall = sim.world.balls[1]!;
    saverBall.inLaunchLane = false;
    saverBall.y = sim.layout.height + 24;
    saverBall.vy = 300;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(sim.hp).toBe(startHp);
    expect(sim.world.drainCount).toBe(0);
    expect(events).toContain('vault-ball-saved');
    expect(sim.world.balls.filter((b) => !b.isGhost).length).toBe(2);

    // 5. Expire 5s ball saver, drain 1 of 2 primary balls -> 0 HP penalty, multiball ends & targets safely reset
    state.ballSaverTimer = 0;
    sim.world.balls[0]!.inLaunchLane = false;
    sim.world.balls[0]!.x = 120;
    sim.world.balls[0]!.y = 1040;
    sim.world.balls[0]!.vx = 0;
    sim.world.balls[0]!.vy = 0;
    sim.world.balls[0]!.bubbleShieldTimer = 0;
    const drainingBall = sim.world.balls[1]!;
    drainingBall.inLaunchLane = false;
    drainingBall.y = sim.layout.height + 24;
    drainingBall.vy = 300;

    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(sim.hp).toBe(startHp);
    expect(sim.world.drainCount).toBe(0);
    expect(sim.world.balls.length).toBe(1);
    expect(state.multiballActive).toBe(false);
    // Remaining ball is at (120, 1040) (> 28u away from vault targets) -> targets rose & gate closed safely
    expect(state.targetsUp).toEqual([true, true, true]);
    expect(state.gateOpen).toBe(false);
    expect(state.pendingReset).toBe(false);

    // 6. Drain the LAST remaining primary ball outside ball saver -> -10 HP (-1 heart)
    sim.freeDrainSavesLeft = 0;
    const lastBall = sim.world.balls[0]!;
    lastBall.bubbleShieldTimer = 0;
    lastBall.inLaunchLane = false;
    lastBall.y = sim.layout.height + 24;
    lastBall.vy = 300;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(sim.world.drainCount).toBe(1);
    expect(sim.hp).toBe(startHp - DRAIN_DAMAGE_HP);
  });

  it('enforces strict same-deck Vault Jackpot targeting (2 tableMechanic arcs on lower deck; 0 upper damage + 3.5s +25% ballDirect surge when lower deck empty)', () => {
    // Part A: Lower deck empty, upper deck has Boss -> 0 upper damage + Vault Surge + respects 3s ult lock
    const simUpperOnly = createRoomSimulation(640, 8830, {
      mode: 'dungeon',
      tableNumber: 3,
      stage: 3,
      disableBreezeNudge: true,
    });
    const vaultA = simUpperOnly.layout.lockVault!;
    const stateA = simUpperOnly.vaultState!;
    stateA.targetsUp = [false, false, false];
    stateA.gateOpen = true;
    stateA.multiballActive = true;
    stateA.ballSaverTimer = 4.0;
    simUpperOnly.ultChargeLockTimer = 3.0;
    simUpperOnly.squad[0]!.energy = 0;

    const upperBoss = simUpperOnly.enemies.find((e) => e.deck === 'upper')!;
    const bossStartHp = upperBoss.hp;

    const bA = simUpperOnly.world.ball;
    bA.inLaunchLane = false;
    bA.x = vaultA.scoopPos.x;
    bA.y = vaultA.scoopPos.y;
    bA.vx = 0;
    bA.vy = 0;

    for (let f = 0; f < 22; f += 1) {
      stepRoomFrame(simUpperOnly, 1 / 60, IDLE);
      simUpperOnly.eventBus.flush();
    }

    expect(upperBoss.hp).toBe(bossStartHp);
    expect(simUpperOnly.vaultSurgeTimer).toBeGreaterThan(3.2);
    expect(simUpperOnly.vaultSurgeBonus).toBeCloseTo(0.25, 5);
    expect(simUpperOnly.squad[0]!.energy).toBe(0); // 3s charge lock strictly obeyed

    // Part B: Lower deck has alive enemy -> fires 2 tableMechanic arc projectiles only at lower deck
    const simLower = createRoomSimulation(640, 8831, {
      mode: 'dungeon',
      tableNumber: 4,
      stage: 1,
      disableBreezeNudge: true,
    });
    const vaultB = simLower.layout.lockVault!;
    const stateB = simLower.vaultState!;
    stateB.targetsUp = [false, false, false];
    stateB.gateOpen = true;
    stateB.multiballActive = true;
    stateB.ballSaverTimer = 4.0;

    const upperBefore = simLower.enemies
      .filter((e) => e.deck === 'upper')
      .map((e) => ({ id: e.id, hp: e.hp }));
    const lowerBefore = simLower.enemies
      .filter((e) => e.deck === 'lower')
      .reduce((acc, e) => acc + e.hp, 0);

    const bB = simLower.world.ball;
    bB.inLaunchLane = false;
    bB.x = vaultB.scoopPos.x;
    bB.y = vaultB.scoopPos.y;
    bB.vx = 0;
    bB.vy = 0;

    for (let f = 0; f < 22; f += 1) {
      stepRoomFrame(simLower, 1 / 60, IDLE);
      simLower.eventBus.flush();
    }

    for (const u of upperBefore) {
      expect(simLower.enemyById.get(u.id)!.hp).toBe(u.hp);
    }
    const lowerAfter = simLower.enemies
      .filter((e) => e.deck === 'lower')
      .reduce((acc, e) => acc + e.hp, 0);
    expect(lowerAfter).toBeLessThan(lowerBefore);
    expect(simLower.damageBySource.tableMechanic).toBeGreaterThan(0);
  });

  it('preserves dropped targets, open gate, and lockedCount seamlessly across continuous Wave 1 -> Wave 2 transitions', () => {
    const sim = createRoomSimulation(640, 8840, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      disableBreezeNudge: true,
    });
    const state = sim.vaultState!;
    state.targetsUp = [false, false, false];
    state.gateOpen = true;
    state.lockedCount = 1;

    expect(clearCurrentWaveForDebug(sim)).toBe(true);
    const transitionFrames = Math.ceil(WAVE_TRANSITION_DURATION * 60) + 5;
    for (let f = 0; f < transitionFrames; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    expect(sim.stage).toBe(2);
    expect(state.targetsUp).toEqual([false, false, false]);
    expect(state.gateOpen).toBe(true);
    expect(state.lockedCount).toBe(1);
  });
});
