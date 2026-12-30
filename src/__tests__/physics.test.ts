import { describe, expect, it } from 'vitest';
import { CombatEventBus } from '../engine/combatEvents';
import {
  advancePhysicsFrame,
  applyTableNudge,
  BALL_RADIUS,
  BREEZE_STUCK_SECONDS,
  createPhysicsWorld,
  type FlipperInput,
  MAX_BALL_SPEED,
  MAX_SUBSTEPS,
  SUB_DT,
  stepPhysics,
  TABLE_NUDGE_COOLDOWN_SECONDS,
} from '../engine/physics';
import {
  buildTableLayout,
  buildTwinDeckTableLayout,
  TABLE_HEIGHT_OPTIONS,
  TABLE_WIDTH,
} from '../engine/tableBuilder';
import { createRoomSimulation, stepRoomFrame, triggerTableNudge } from '../engine/tableSimulation';
import type { TableHeightOption } from '../game/debugProbe';

const IDLE_INPUT: FlipperInput = {
  leftPressed: false,
  rightPressed: false,
  plungerHeld: false,
};

function runForDuration(
  fps: number,
  durationSec: number,
  height: TableHeightOption,
  setup: (world: ReturnType<typeof createPhysicsWorld>) => void,
  inputAtTick?: (tick: number) => FlipperInput,
) {
  const layout = buildTableLayout(height);
  const world = createPhysicsWorld(layout, 424242);
  setup(world);

  const frameDt = 1 / fps;
  const totalFrames = Math.round(durationSec * fps);
  for (let frame = 0; frame < totalFrames; frame += 1) {
    advancePhysicsFrame(world, frameDt, inputAtTick ?? IDLE_INPUT);
  }
  return world;
}

describe('480Hz deterministic pinball physics engine (M1 TDD)', () => {
  it('produces identical trajectories across 30fps, 60fps, and 120fps with no input over 3s', () => {
    const setupBall = (world: ReturnType<typeof createPhysicsWorld>) => {
      world.ball.x = 138;
      world.ball.y = 140;
      world.ball.vx = 240;
      world.ball.vy = -120;
      world.ball.inLaunchLane = false;
    };

    const w30 = runForDuration(30, 3, 600, setupBall);
    const w60 = runForDuration(60, 3, 600, setupBall);
    const w120 = runForDuration(120, 3, 600, setupBall);

    expect(w30.tickIndex).toBe(1440);
    expect(w60.tickIndex).toBe(1440);
    expect(w120.tickIndex).toBe(1440);

    for (const other of [w30, w120]) {
      expect(Math.abs(other.ball.x - w60.ball.x)).toBeLessThan(0.01);
      expect(Math.abs(other.ball.y - w60.ball.y)).toBeLessThan(0.01);
      expect(Math.abs(other.ball.vx - w60.ball.vx)).toBeLessThan(0.01);
      expect(Math.abs(other.ball.vy - w60.ball.vy)).toBeLessThan(0.01);
    }
  });

  it('produces identical trajectories across 30/60/120fps with substep-boundary-aligned flipper input', () => {
    const setupBall = (world: ReturnType<typeof createPhysicsWorld>) => {
      world.ball.x = 122;
      world.ball.y = 430;
      world.ball.vx = 18;
      world.ball.vy = 160;
      world.ball.inLaunchLane = false;
    };

    const scheduledInput = (tick: number): FlipperInput => ({
      leftPressed: (tick >= 160 && tick < 272) || (tick >= 720 && tick < 864),
      rightPressed: (tick >= 400 && tick < 512) || (tick >= 1008 && tick < 1152),
      plungerHeld: false,
    });

    const w30 = runForDuration(30, 3, 600, setupBall, scheduledInput);
    const w60 = runForDuration(60, 3, 600, setupBall, scheduledInput);
    const w120 = runForDuration(120, 3, 600, setupBall, scheduledInput);

    for (const other of [w30, w120]) {
      expect(Math.abs(other.ball.x - w60.ball.x)).toBeLessThan(0.01);
      expect(Math.abs(other.ball.y - w60.ball.y)).toBeLessThan(0.01);
      expect(Math.abs(other.ball.vx - w60.ball.vx)).toBeLessThan(0.01);
      expect(Math.abs(other.ball.vy - w60.ball.vy)).toBeLessThan(0.01);
    }
  });

  it('prevents death spiral by capping frame dt and clearing leftover accumulator at MAX_SUBSTEPS', () => {
    const world = createPhysicsWorld(buildTableLayout(600), 1001);
    world.ball.x = 165;
    world.ball.y = 200;
    world.ball.vx = 100;
    world.ball.vy = 0;
    world.ball.inLaunchLane = false;

    const stepsTaken = advancePhysicsFrame(world, 2.5, IDLE_INPUT);
    expect(stepsTaken).toBe(MAX_SUBSTEPS);
    expect(world.accumulator).toBe(0);
    expect(Number.isFinite(world.ball.x)).toBe(true);
    expect(Number.isFinite(world.ball.y)).toBe(true);
  });

  it('prevents tunneling at MAX_BALL_SPEED (1300 u/s) against walls and fast-sweeping flipper tip', () => {
    const layout = buildTableLayout(600);
    const world = createPhysicsWorld(layout, 2025);

    // 1) Fire ball straight at the left wall at maximum allowed speed
    world.ball.x = 80;
    world.ball.y = 260;
    world.ball.vx = -MAX_BALL_SPEED;
    world.ball.vy = -120;
    world.ball.inLaunchLane = false;

    for (let i = 0; i < 120; i += 1) {
      stepPhysics(world, SUB_DT, IDLE_INPUT);
      const speed = Math.hypot(world.ball.vx, world.ball.vy);
      expect(speed).toBeLessThanOrEqual(MAX_BALL_SPEED + 1e-4);
      expect(world.ball.x).toBeGreaterThanOrEqual(layout.bounds.left + BALL_RADIUS - 1.5);
      expect(world.ball.x).toBeLessThanOrEqual(layout.bounds.right - BALL_RADIUS + 1.5);
      expect(world.ball.y).toBeGreaterThanOrEqual(layout.bounds.top + BALL_RADIUS - 1.5);
    }
    // Must have bounced back rightward
    expect(world.ball.vx).toBeGreaterThan(0);

    // 2) Drop a fast ball straight onto the tip of an upward-sweeping left flipper
    const flipWorld = createPhysicsWorld(layout, 2026);
    const leftFlipper = flipWorld.flippers.left;
    const tipX =
      leftFlipper.pivot.x + Math.cos(leftFlipper.restAngle) * (leftFlipper.length * 0.85);
    const tipY =
      leftFlipper.pivot.y + Math.sin(leftFlipper.restAngle) * (leftFlipper.length * 0.85);

    flipWorld.ball.x = tipX;
    flipWorld.ball.y = tipY - BALL_RADIUS - 18;
    flipWorld.ball.vx = 0;
    flipWorld.ball.vy = MAX_BALL_SPEED * 0.85;
    flipWorld.ball.inLaunchLane = false;

    let minYAfterContact = Number.POSITIVE_INFINITY;
    let passedBelowFlipper = false;
    for (let i = 0; i < 80; i += 1) {
      stepPhysics(flipWorld, SUB_DT, {
        leftPressed: true,
        rightPressed: false,
        plungerHeld: false,
      });
      const speed = Math.hypot(flipWorld.ball.vx, flipWorld.ball.vy);
      expect(speed).toBeLessThanOrEqual(MAX_BALL_SPEED + 1e-4);
      if (flipWorld.ball.y > leftFlipper.pivot.y + 42) {
        passedBelowFlipper = true;
      }
      if (flipWorld.ball.vy < 0) {
        minYAfterContact = Math.min(minYAfterContact, flipWorld.ball.y);
      }
    }

    expect(passedBelowFlipper).toBe(false);
    expect(minYAfterContact).toBeLessThan(tipY - 25);
  });

  it('produces a clear root-to-tip shot speed gradient on sweeping flippers', () => {
    const measureLaunchSpeed = (fractionAlongFlipper: number): number => {
      const layout = buildTableLayout(600);
      const world = createPhysicsWorld(layout, 3030);
      const lf = world.flippers.left;

      const hitX = lf.pivot.x + Math.cos(lf.restAngle) * (lf.length * fractionAlongFlipper);
      const hitY = lf.pivot.y + Math.sin(lf.restAngle) * (lf.length * fractionAlongFlipper);

      // Rest the ball right on top of the flipper surface
      world.ball.x = hitX;
      world.ball.y = hitY - BALL_RADIUS - lf.radius - 0.5;
      world.ball.vx = 0;
      world.ball.vy = 20;
      world.ball.inLaunchLane = false;

      let peakUpwardSpeed = 0;
      for (let i = 0; i < 60; i += 1) {
        stepPhysics(world, SUB_DT, {
          leftPressed: true,
          rightPressed: false,
          plungerHeld: false,
        });
        if (world.ball.vy < 0) {
          const speed = Math.hypot(world.ball.vx, world.ball.vy);
          if (speed > peakUpwardSpeed) peakUpwardSpeed = speed;
        }
      }
      return peakUpwardSpeed;
    };

    const rootSpeed = measureLaunchSpeed(0.22);
    const midSpeed = measureLaunchSpeed(0.55);
    const tipSpeed = measureLaunchSpeed(0.88);

    expect(rootSpeed).toBeGreaterThan(250);
    expect(midSpeed).toBeGreaterThan(rootSpeed + 180);
    expect(tipSpeed).toBeGreaterThan(midSpeed + 180);
    expect(tipSpeed).toBeGreaterThanOrEqual(1020);
    expect(tipSpeed).toBeLessThanOrEqual(MAX_BALL_SPEED + 1e-4);
  });

  it('allows stable ball cradling when holding a raised flipper', () => {
    const layout = buildTableLayout(600);
    const world = createPhysicsWorld(layout, 4040);

    // Pre-raise the left flipper fully
    for (let i = 0; i < 120; i += 1) {
      stepPhysics(world, SUB_DT, {
        leftPressed: true,
        rightPressed: false,
        plungerHeld: false,
      });
    }

    // Roll ball gently down the left inlane into the raised flipper pocket
    const lf = world.flippers.left;
    world.ball.x = lf.pivot.x - 16;
    world.ball.y = lf.pivot.y - 38;
    world.ball.vx = 35;
    world.ball.vy = 60;
    world.ball.inLaunchLane = false;

    for (let i = 0; i < 480; i += 1) {
      stepPhysics(world, SUB_DT, {
        leftPressed: true,
        rightPressed: false,
        plungerHeld: false,
      });
    }

    // Ball should still be resting stably near the left flipper pivot/pocket, not drained or blasted away
    expect(world.ball.y).toBeGreaterThan(lf.pivot.y - 50);
    expect(world.ball.y).toBeLessThan(lf.pivot.y + 15);
    expect(Math.hypot(world.ball.vx, world.ball.vy)).toBeLessThan(120);
  });

  it('launches cleanly from the right plunger lane through the one-way gate and blocks re-entry', () => {
    const layout = buildTableLayout(600);
    const world = createPhysicsWorld(layout, 5050);

    expect(world.ball.inLaunchLane).toBe(true);

    // Charge plunger for 0.6s then release
    for (let i = 0; i < 288; i += 1) {
      stepPhysics(world, SUB_DT, {
        leftPressed: false,
        rightPressed: false,
        plungerHeld: true,
      });
    }
    expect(world.plunger.charge).toBeGreaterThan(0.5);

    // Release and simulate 1.2s
    let exitedLane = false;
    for (let i = 0; i < 576; i += 1) {
      stepPhysics(world, SUB_DT, IDLE_INPUT);
      if (!world.ball.inLaunchLane && world.ball.x < layout.launchLane.dividerX - BALL_RADIUS) {
        exitedLane = true;
        break;
      }
    }
    expect(exitedLane).toBe(true);

    // Now shoot ball directly rightward at the closed one-way gate from inside the main playfield
    world.ball.inLaunchLane = false;
    world.ball.x = layout.launchLane.dividerX - BALL_RADIUS - 14;
    world.ball.y = (layout.launchLane.gateTopY + layout.launchLane.gateBottomY) * 0.5;
    world.ball.vx = 900;
    world.ball.vy = 0;

    for (let i = 0; i < 60; i += 1) {
      stepPhysics(world, SUB_DT, IDLE_INPUT);
    }

    expect(world.ball.x).toBeLessThan(layout.launchLane.dividerX);
    expect(world.ball.vx).toBeLessThan(0);
  });

  it('applies anti-stuck breeze nudge after BREEZE_STUCK_SECONDS (5.0s) when ball stalls in playfield', () => {
    const layout = buildTableLayout(600);
    const world = createPhysicsWorld(layout, 6060);

    // Place ball stationary on top of a bumper (synthetic stall scenario)
    const topBumper = layout.bumpers[0]!;
    world.ball.inLaunchLane = false;
    world.ball.x = topBumper.x;
    world.ball.y = topBumper.y - topBumper.radius - BALL_RADIUS - 0.1;
    world.ball.vx = 0;
    world.ball.vy = 0;

    // Directly test stuck timer accumulation over BREEZE_STUCK_SECONDS
    world.stuckTimer = BREEZE_STUCK_SECONDS - SUB_DT * 2;
    let nudged = false;
    for (let i = 0; i < 10; i += 1) {
      const prevBreezeCount = world.breezeCount;
      stepPhysics(world, SUB_DT, IDLE_INPUT);
      if (world.breezeCount > prevBreezeCount) {
        nudged = true;
        break;
      }
    }

    expect(nudged).toBe(true);
    expect(Math.hypot(world.ball.vx, world.ball.vy)).toBeGreaterThan(150);
  });

  it('builds valid closed table layouts and clears launch arch for all heights (540 / 600 / 640 / 660)', () => {
    for (const height of TABLE_HEIGHT_OPTIONS) {
      const layout = buildTableLayout(height);
      expect(layout.width).toBe(TABLE_WIDTH);
      expect(layout.height).toBe(height);
      expect(layout.walls.length).toBeGreaterThan(10);
      expect(layout.bumpers.length).toBeGreaterThanOrEqual(3);
      expect(layout.flippers.left.pivot.y).toBeLessThan(height - 30);
      expect(layout.flippers.right.pivot.y).toBe(layout.flippers.left.pivot.y);

      const world = createPhysicsWorld(layout, 7070 + height);
      expect(Number.isFinite(world.ball.x)).toBe(true);
      expect(Number.isFinite(world.ball.y)).toBe(true);

      // Quick-launch must cleanly clear the top arch and enter playfield even on taller 640/660 tables
      let exitedLane = false;
      for (let i = 0; i < 90; i += 1) {
        advancePhysicsFrame(world, 1 / 60, {
          leftPressed: false,
          rightPressed: false,
          plungerHeld: false,
          plungerQuickLaunch: i === 0,
        });
        if (!world.ball.inLaunchLane) {
          exitedLane = true;
          break;
        }
      }
      expect(exitedLane).toBe(true);
    }
  });

  it('breaks lower-deck slingshot-slingshot-target infinite loops across Tables 1-3 and escapes micro-traps', () => {
    const cases: {
      tableNumber: 1 | 2 | 3;
      x: number;
      y: number;
      vx: number;
      vy: number;
      left: boolean;
    }[] = [
      // Exact Table 1 lower-deck right-slingshot -> left-slingshot -> right-target limit cycle
      { tableNumber: 1, x: 226.06, y: 1138, vx: -532.88, vy: -202.48, left: true },
      // Table 2 & 3 lower-deck slingshot-target limit cycle
      { tableNumber: 2, x: 100, y: 1100, vx: 400, vy: -100, left: false },
      { tableNumber: 3, x: 100, y: 1100, vx: 400, vy: -100, left: false },
      // Synthetic micro-trap inside right slingshot polygon pocket
      { tableNumber: 1, x: 240, y: 1150, vx: -500, vy: -150, left: false },
    ];

    for (const c of cases) {
      const sim = createRoomSimulation(640, 361, { tableNumber: c.tableNumber });
      sim.enemies.length = 0;
      const b = sim.world.ball;
      b.inLaunchLane = false;
      b.atPlungerRest = false;
      b.x = c.x;
      b.y = c.y;
      b.vx = c.vx;
      b.vy = c.vy;

      let lateSlingshotOrTargetHits = 0;
      sim.eventBus.subscribe((ev) => {
        if (
          sim.world.elapsedTime >= 8 &&
          (ev.kind === 'slingshot-hit' || ev.kind === 'target-hit')
        ) {
          lateSlingshotOrTargetHits += 1;
        }
      });

      for (let f = 0; f < 1080; f += 1) {
        stepRoomFrame(sim, 1 / 60, {
          leftPressed: c.left,
          rightPressed: false,
          plungerHeld: false,
        });
        sim.eventBus.flush();
      }

      // Ball must escape the repetitive slingshot-target band well before 8..18s
      expect(lateSlingshotOrTargetHits).toBeLessThan(6);
      expect(Number.isFinite(b.x)).toBe(true);
      expect(Number.isFinite(b.y)).toBe(true);
    }
  });

  it('auto-breaks synthetic high-speed periodic kicker loops with an upward drain-safe impulse', () => {
    const layout = buildTableLayout(600);
    const leftKicker = {
      kind: 'segment' as const,
      id: 'test-kicker-left',
      tag: 'slingshot' as const,
      ax: 130,
      ay: 240,
      bx: 130,
      by: 340,
      restitution: 1,
      kickSpeed: 280,
      active: true,
    };
    const rightKicker = {
      kind: 'segment' as const,
      id: 'test-kicker-right',
      tag: 'slingshot' as const,
      ax: 202,
      ay: 240,
      bx: 202,
      by: 340,
      restitution: 1,
      kickSpeed: 280,
      active: true,
    };
    const floorKicker = {
      kind: 'segment' as const,
      id: 'test-kicker-floor',
      tag: 'target' as const,
      ax: 130,
      ay: 340,
      bx: 202,
      by: 340,
      restitution: 1,
      kickSpeed: 260,
      active: true,
    };
    const world = createPhysicsWorld(layout, 8080, [leftKicker, rightKicker, floorKicker]);
    const bus = new CombatEventBus();
    let loopBreakEvents = 0;
    bus.subscribe((ev) => {
      if (ev.kind === 'breeze-nudge' && ev.secondaryValue === 1) {
        loopBreakEvents += 1;
      }
    });

    world.ball.inLaunchLane = false;
    world.ball.atPlungerRest = false;
    world.ball.x = 166;
    world.ball.y = 290;
    world.ball.vx = 280;
    world.ball.vy = 0;

    for (let f = 0; f < 300; f += 1) {
      advancePhysicsFrame(world, 1 / 60, IDLE_INPUT, bus);
      bus.flush();
      if (world.loopBreakCount > 0) break;
    }

    expect(world.loopBreakCount).toBeGreaterThanOrEqual(1);
    expect(loopBreakEvents).toBeGreaterThanOrEqual(1);
    expect(world.ball.vy).toBeLessThan(-350);
  });

  it('supports player-triggered table nudge with cooldown, launch-lane guard, and table-nudge event', () => {
    const sim = createRoomSimulation(640, 9090, { tableNumber: 1 });
    let nudgeEvents = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'table-nudge') nudgeEvents += 1;
    });

    // Cannot nudge while ball is still resting in launch lane
    expect(triggerTableNudge(sim)).toBe(false);
    expect(sim.world.nudgeCount).toBe(0);

    // Move ball into playfield and nudge
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = 260;
    sim.world.ball.y = 1080;
    sim.world.ball.vx = 100;
    sim.world.ball.vy = 180;

    expect(triggerTableNudge(sim)).toBe(true);
    sim.eventBus.flush();
    expect(sim.world.nudgeCount).toBe(1);
    expect(nudgeEvents).toBe(1);
    expect(sim.world.ball.vy).toBeLessThanOrEqual(-340);
    expect(sim.world.nudgeCooldown).toBeCloseTo(TABLE_NUDGE_COOLDOWN_SECONDS, 4);

    // Blocked while on cooldown
    expect(applyTableNudge(sim.world, sim.eventBus)).toBe(false);

    // Advance past cooldown and confirm it works again
    for (let f = 0; f < Math.ceil((TABLE_NUDGE_COOLDOWN_SECONDS + 0.15) * 60); f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
      sim.eventBus.flush();
    }
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.respawnTimer = 0;
    sim.world.ball.campHoldTimer = 0;
    expect(triggerTableNudge(sim)).toBe(true);
    expect(sim.world.nudgeCount).toBe(2);
  });

  it('decouples loopDetectedCount from breeze intervention when disableBreezeNudge is true', () => {
    const layout = buildTwinDeckTableLayout(1);
    const leftKicker = {
      kind: 'segment' as const,
      id: 'obs-kicker-left',
      tag: 'slingshot' as const,
      ax: 136,
      ay: 840,
      bx: 136,
      by: 930,
      restitution: 1,
      kickSpeed: 300,
      active: true,
    };
    const rightKicker = {
      kind: 'segment' as const,
      id: 'obs-kicker-right',
      tag: 'slingshot' as const,
      ax: 196,
      ay: 840,
      bx: 196,
      by: 930,
      restitution: 1,
      kickSpeed: 300,
      active: true,
    };
    const floorKicker = {
      kind: 'segment' as const,
      id: 'obs-kicker-floor',
      tag: 'target' as const,
      ax: 136,
      ay: 930,
      bx: 196,
      by: 930,
      restitution: 1,
      kickSpeed: 280,
      active: true,
    };
    const world = createPhysicsWorld(layout, 8081, [leftKicker, rightKicker, floorKicker], {
      disableBreezeNudge: true,
    });
    world.ball.inLaunchLane = false;
    world.ball.atPlungerRest = false;
    world.ball.x = 166;
    world.ball.y = 885;
    world.ball.vx = 290;
    world.ball.vy = 0;

    for (let f = 0; f < 240; f += 1) {
      advancePhysicsFrame(world, 1 / 60, IDLE_INPUT);
      if (world.loopDetectedCount > 0) break;
    }

    expect(world.loopDetectedCount).toBeGreaterThanOrEqual(1);
    expect(world.loopBreakCount).toBe(0);
    expect(world.breezeCount).toBe(0);
  });

  it('eliminates v=0 dead-center stalling atop flipper pivot caps without altering shot feel', () => {
    const layout = buildTwinDeckTableLayout(3);
    const world = createPhysicsWorld(layout, 53038, [], { disableBreezeNudge: true });
    const rightFlipper = world.flippers.right;

    // Place ball dead-center directly atop the right flipper pivot cap at (240, 1200.5) with v=0
    world.ball.inLaunchLane = false;
    world.ball.atPlungerRest = false;
    world.ball.x = rightFlipper.pivot.x;
    world.ball.y = rightFlipper.pivot.y - world.ball.radius - rightFlipper.radius;
    world.ball.vx = 0;
    world.ball.vy = 0;

    const startX = world.ball.x;
    const startY = world.ball.y;
    for (let f = 0; f < 45; f += 1) {
      advancePhysicsFrame(world, 1 / 60, IDLE_INPUT);
    }

    // Within 0.75s the ball must roll smoothly inward onto the flipper blade instead of stalling
    expect(world.ball.x).toBeLessThan(startX - 8);
    expect(Math.hypot(world.ball.x - startX, world.ball.y - startY)).toBeGreaterThan(10);
  });

  it('glides swiftly from resting left/right flipper pivot to tip (<= 0.55s) with zero breeze nudge', () => {
    const layout = buildTwinDeckTableLayout(1);
    for (const side of ['left', 'right'] as const) {
      const world = createPhysicsWorld(layout, 7777, [], { disableBreezeNudge: false });
      const fl = world.flippers[side];
      world.ball.inLaunchLane = false;
      world.ball.atPlungerRest = false;
      world.ball.x = fl.pivot.x;
      world.ball.y = fl.pivot.y - fl.radius - world.ball.radius - 0.5;
      world.ball.vx = 0;
      world.ball.vy = 0;

      const dirX = Math.cos(fl.restAngle);
      const dirY = Math.sin(fl.restAngle);
      let timeToMidTip = -1;

      for (let f = 1; f <= 90; f += 1) {
        advancePhysicsFrame(world, 1 / 60, IDLE_INPUT);
        const frac =
          ((world.ball.x - fl.pivot.x) * dirX + (world.ball.y - fl.pivot.y) * dirY) / fl.length;
        if (timeToMidTip < 0 && frac >= 0.75) {
          timeToMidTip = f / 60;
        }
      }

      expect(timeToMidTip).toBeGreaterThan(0);
      expect(timeToMidTip).toBeLessThanOrEqual(0.55);
      expect(world.breezeCount).toBe(0);
      expect(world.stuckTimer).toBe(0);
    }
  });

  it('preserves raised flipper cradling and 100% exempts flipper zone from breeze nudge for > 5.0s', () => {
    const layout = buildTwinDeckTableLayout(1);
    const world = createPhysicsWorld(layout, 4041, [], { disableBreezeNudge: false });

    // Pre-raise the left flipper fully
    const holdLeft = { leftPressed: true, rightPressed: false, plungerHeld: false };
    for (let f = 0; f < 20; f += 1) {
      advancePhysicsFrame(world, 1 / 60, holdLeft);
    }

    // Drop ball gently into the raised left flipper root V-pocket
    const lf = world.flippers.left;
    world.ball.inLaunchLane = false;
    world.ball.atPlungerRest = false;
    world.ball.x = lf.pivot.x - 10;
    world.ball.y = lf.pivot.y - 34;
    world.ball.vx = 20;
    world.ball.vy = 40;

    // Hold cradle for 5.5s (> BREEZE_STUCK_SECONDS)
    for (let f = 0; f < Math.ceil((BREEZE_STUCK_SECONDS + 0.5) * 60); f += 1) {
      advancePhysicsFrame(world, 1 / 60, holdLeft);
    }

    expect(world.breezeCount).toBe(0);
    expect(world.stuckTimer).toBe(0);
    expect(world.ball.y).toBeGreaterThan(lf.pivot.y - 55);
    expect(world.ball.y).toBeLessThan(lf.pivot.y + 15);
    expect(Math.hypot(world.ball.vx, world.ball.vy)).toBeLessThan(80);
  });

  it('only triggers non-flipper breeze fallback after >= 5.0s extreme stall and keeps observation active when disabled', () => {
    const layout = buildTwinDeckTableLayout(1);
    // Flat horizontal trap shelf well outside any flipper zone
    const shelf = {
      kind: 'segment' as const,
      id: 'test-dead-shelf',
      tag: 'wall' as const,
      ax: 130,
      ay: 880,
      bx: 210,
      by: 880,
      restitution: 0,
      active: true,
    };

    // 1) Active breeze nudge: must NOT fire at 2.5s, MUST fire once >= BREEZE_STUCK_SECONDS (5.0s)
    const world = createPhysicsWorld(layout, 6061, [shelf], { disableBreezeNudge: false });
    world.ball.inLaunchLane = false;
    world.ball.atPlungerRest = false;
    world.ball.x = 170;
    world.ball.y = 880 - BALL_RADIUS;
    world.ball.vx = 0;
    world.ball.vy = 0;

    for (let f = 0; f < Math.round(2.5 * 60); f += 1) {
      advancePhysicsFrame(world, 1 / 60, IDLE_INPUT);
    }
    expect(world.breezeCount).toBe(0);
    expect(world.stuckTimer).toBeGreaterThan(2.0);
    expect(world.stuckTimer).toBeLessThan(BREEZE_STUCK_SECONDS);

    for (let f = 0; f < Math.ceil((BREEZE_STUCK_SECONDS - 2.5 + 0.25) * 60); f += 1) {
      advancePhysicsFrame(world, 1 / 60, IDLE_INPUT);
      if (world.breezeCount > 0) break;
    }
    expect(world.breezeCount).toBe(1);
    expect(Math.hypot(world.ball.vx, world.ball.vy)).toBeGreaterThan(150);

    // 2) disableBreezeNudge: true still observes stall duration without intervening
    const obsWorld = createPhysicsWorld(layout, 6062, [shelf], { disableBreezeNudge: true });
    obsWorld.ball.inLaunchLane = false;
    obsWorld.ball.atPlungerRest = false;
    obsWorld.ball.x = 170;
    obsWorld.ball.y = 880 - BALL_RADIUS;
    obsWorld.ball.vx = 0;
    obsWorld.ball.vy = 0;

    for (let f = 0; f < Math.ceil((BREEZE_STUCK_SECONDS + 0.2) * 60); f += 1) {
      advancePhysicsFrame(obsWorld, 1 / 60, IDLE_INPUT);
    }
    expect(obsWorld.breezeCount).toBe(0);
    expect(obsWorld.stuckTimer).toBeGreaterThanOrEqual(BREEZE_STUCK_SECONDS);
  });
});
