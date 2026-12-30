import { describe, expect, it } from 'vitest';
import type { CombatEventSlot } from '../engine/combatEvents';
import {
  KICKBACK_GRACE_SECONDS,
  KICKBACK_RELIGHT_COOLDOWN_SECONDS,
} from '../engine/mechanics/builtInMechanics';
import { type FlipperInput, spawnExtraBall } from '../engine/physics';
import {
  clearCurrentWaveForDebug,
  createTableSimulation,
  stepRoomFrame,
  tryArmKickback,
} from '../engine/tableSimulation';

const IDLE: FlipperInput = { leftPressed: false, rightPressed: false, plungerHeld: false };

describe('Outlane Kickback (Left / Right) state machine & 480Hz rescue physics', () => {
  it('initializes left armed / right unarmed, preserves state across Wave 1->2 transition, and resets after true -1 heart drain', () => {
    const sim = createTableSimulation(640, 9101, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
      hp: 100,
      maxHp: 100,
    });

    expect(sim.kickbackState.left.armed).toBe(true);
    expect(sim.kickbackState.right.armed).toBe(false);

    // Discharge left and arm right before transitioning Wave 1 -> Wave 2
    const leftKb = sim.kickbacks.find((k) => k.side === 'left')!;
    leftKb.discharge();
    expect(tryArmKickback(sim, 'right')).toBe(true);
    expect(sim.kickbackState.left.armed).toBe(false);
    expect(sim.kickbackState.right.armed).toBe(true);

    // Clear Wave 1 and advance through transition into Wave 2 -> kickback state MUST be preserved
    clearCurrentWaveForDebug(sim);
    for (let f = 0; f < 160; f += 1) {
      sim.world.ball.inLaunchLane = false;
      sim.world.ball.atPlungerRest = false;
      sim.world.ball.x = 166;
      sim.world.ball.y = 460;
      sim.world.ball.vx = 0;
      sim.world.ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(sim.waveIndex).toBe(1);
    expect(sim.kickbackState.left.armed).toBe(false);
    expect(sim.kickbackState.right.armed).toBe(true);

    // True -1 heart HP-deducting drain -> resets to left armed, right unarmed
    const hpBefore = sim.hp;
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.bubbleShieldTimer = 0;
    sim.world.ball.x = 166;
    sim.world.ball.y = sim.layout.height + 30;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(sim.hp).toBeLessThan(hpBefore);
    expect(sim.kickbackState.left.armed).toBe(true);
    expect(sim.kickbackState.right.armed).toBe(false);
    expect(sim.kickbackState.left.relightCooldown).toBe(0);
  });

  it('rescues falling primary ball at high upward speed without HP loss, consumes armed, and enters grace + 10s relight cooldown', () => {
    const sim = createTableSimulation(640, 9102, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
      squadIds: ['ember_fox'],
      hp: 100,
      maxHp: 100,
    });
    const events: CombatEventSlot[] = [];
    sim.eventBus.subscribe((ev) => events.push({ ...ev }));

    const leftKb = sim.kickbacks.find((k) => k.side === 'left')!;
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.elevation = 'playfield';
    ball.isGhost = false;
    ball.x = leftKb.x + 1.5;
    ball.y = leftKb.y - 4;
    ball.vx = 10;
    ball.vy = 260;

    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(ball.vy).toBeLessThan(-700);
    expect(sim.hp).toBe(100);
    expect(sim.world.drainCount).toBe(0);
    expect(sim.kickbackState.left.armed).toBe(false);
    expect(sim.kickbackState.left.graceTimer).toBeGreaterThan(0.35);
    expect(sim.kickbackState.left.graceTimer).toBeLessThanOrEqual(KICKBACK_GRACE_SECONDS);
    expect(sim.kickbackState.left.relightCooldown).toBeCloseTo(
      KICKBACK_RELIGHT_COOLDOWN_SECONDS,
      2,
    );
    expect(sim.kickbackState.left.pistonAnim).toBeGreaterThan(0.8);
    expect(events.some((e) => e.kind === 'kickback-fired' && e.secondaryValue === 0)).toBe(true);
  });

  it('rescues a second primary ball entering the same outlane during the 0.45s grace window', () => {
    const sim = createTableSimulation(640, 9103, {
      mode: 'dungeon',
      tableNumber: 3,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const leftKb = sim.kickbacks.find((k) => k.side === 'left')!;
    const ball1 = sim.world.ball;
    ball1.inLaunchLane = false;
    ball1.atPlungerRest = false;
    ball1.x = leftKb.x;
    ball1.y = leftKb.y;
    ball1.vx = 0;
    ball1.vy = 220;

    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(ball1.vy).toBeLessThan(-700);
    expect(sim.kickbackState.left.armed).toBe(false);
    expect(sim.kickbackState.left.graceTimer).toBeGreaterThan(0.3);

    // Spawn 2nd primary ball and drop it into the same outlane within grace window
    const ball2 = spawnExtraBall(sim.world, leftKb.x, leftKb.y - 2, 0, 240);
    expect(ball2).not.toBeNull();
    if (!ball2) return;
    ball2.inLaunchLane = false;
    ball2.atPlungerRest = false;
    ball2.isGhost = false;

    // Advance 6 frames (~0.10s, well inside 0.45s grace) so pistonAnim drops slightly first
    for (let i = 0; i < 6; i += 1) {
      ball2.x = 166;
      ball2.y = 460;
      ball2.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    const pistonBeforeSecondSave = sim.kickbackState.left.pistonAnim;
    ball2.x = leftKb.x;
    ball2.y = leftKb.y;
    ball2.vx = 0;
    ball2.vy = 240;

    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(ball2.vy).toBeLessThan(-700);
    expect(sim.kickbackState.left.pistonAnim).toBeGreaterThan(pistonBeforeSecondSave);
  });

  it('does NOT trigger or consume armed state for ghost balls or upward-moving balls (vy < -100)', () => {
    const sim = createTableSimulation(640, 9104, {
      mode: 'dungeon',
      tableNumber: 4,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const leftKb = sim.kickbacks.find((k) => k.side === 'left')!;
    expect(sim.kickbackState.left.armed).toBe(true);

    // 1. Upward primary ball passing through sensor must NOT trigger
    const primary = sim.world.ball;
    primary.inLaunchLane = false;
    primary.atPlungerRest = false;
    primary.x = leftKb.x;
    primary.y = leftKb.y;
    primary.vx = 0;
    primary.vy = -260;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(sim.kickbackState.left.armed).toBe(true);

    // Move primary away, spawn ghost ball falling directly through armed left kickback
    primary.x = 166;
    primary.y = 460;
    primary.vx = 0;
    primary.vy = 0;
    const ghost = spawnExtraBall(sim.world, leftKb.x, leftKb.y, 0, 260, 2, {
      isGhost: true,
      ghostTtl: 10,
    });
    expect(ghost).not.toBeNull();
    if (!ghost) return;
    ghost.inLaunchLane = false;
    ghost.atPlungerRest = false;

    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(sim.kickbackState.left.armed).toBe(true);
    expect(ghost.vy).toBeGreaterThan(0);
  });

  it('enforces 10s relight cooldown guardrail and relights via left/right standup targets, vault wall clear, and top 3 rollovers', () => {
    const sim = createTableSimulation(640, 9105, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const leftKb = sim.kickbacks.find((k) => k.side === 'left')!;
    leftKb.discharge();

    // During grace + 10s cooldown, tryArmKickback must refuse and grant +2 energy fallback (0 coins)
    const coinsBefore = sim.chestBonusCoins;
    const energyBefore = sim.squad[0]!.energy;
    expect(tryArmKickback(sim, 'left')).toBe(false);
    expect(sim.kickbackState.left.armed).toBe(false);
    expect(sim.chestBonusCoins).toBe(coinsBefore);
    expect(sim.squad[0]!.energy).toBeGreaterThan(energyBefore);

    // Expire grace (0.45s) + relight cooldown (10.0s)
    leftKb.update(KICKBACK_GRACE_SECONDS + 0.05);
    expect(leftKb.canRelight()).toBe(false);
    leftKb.update(KICKBACK_RELIGHT_COOLDOWN_SECONDS + 0.05);
    expect(leftKb.canRelight()).toBe(true);

    // 1. Top 3 rollovers all lit -> tryArmKickback('auto') prefers left first
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    for (const rollover of sim.rollovers) {
      const vis = rollover.getVisualState();
      ball.x = vis.x;
      ball.y = vis.y;
      ball.vx = 0;
      ball.vy = 80;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(sim.kickbackState.left.armed).toBe(true);
    expect(sim.kickbackState.right.armed).toBe(false);

    // Move ball out of rollover sensors and wait 0.5s for per-rollover cooldown before starting cycle 2
    for (let f = 0; f < 30; f += 1) {
      ball.x = 166;
      ball.y = 460;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    // 2. Top 3 rollovers all lit again while left is armed -> arms right!
    for (const rollover of sim.rollovers) {
      const vis = rollover.getVisualState();
      ball.x = vis.x;
      ball.y = vis.y;
      ball.vx = 0;
      ball.vy = 80;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(sim.kickbackState.right.armed).toBe(true);

    // 3. Discharge right, expire cooldown, then clear vault drop-target wall -> arms right!
    const rightKb = sim.kickbacks.find((k) => k.side === 'right')!;
    rightKb.discharge();
    rightKb.update(KICKBACK_GRACE_SECONDS + KICKBACK_RELIGHT_COOLDOWN_SECONDS + 0.1);
    expect(sim.kickbackState.right.armed).toBe(false);

    const vault = sim.layout.lockVault!;
    for (const target of vault.dropTargets) {
      ball.vaultTargetCooldown = 0;
      ball.x = target.cx + vault.outNormal.x * 15;
      ball.y = target.cy + vault.outNormal.y * 15;
      ball.vx = vault.inNormal.x * 580;
      ball.vy = vault.inNormal.y * 580;
      for (let f = 0; f < 4; f += 1) {
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
      }
    }
    expect(sim.kickbackState.right.armed).toBe(true);
  });
});
