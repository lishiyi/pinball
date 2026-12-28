import { describe, expect, it } from 'vitest';
import {
  BOT_REPEAT_BACKOFF_SEC,
  BOT_REPEAT_MAX_CONSECUTIVE,
  computeAutoFlipperInput,
  createInitialBotTimerState,
  isBallInFlipperStrikeZone,
} from '../engine/autoFlipperBot';
import { createPhysicsWorld } from '../engine/physics';
import { buildTableLayout } from '../engine/tableBuilder';
import { createSeededRng } from '../game/prng';

function createTestWorld() {
  const layout = buildTableLayout(640, 1);
  const world = createPhysicsWorld(layout, 42);
  world.ball.atPlungerRest = false;
  world.ball.inLaunchLane = false;
  world.ball.respawnTimer = 0;
  return world;
}

describe('autoFlipperBot', () => {
  it('suppresses flipper strikes while ball is in the inlane or on the pivot root, then fires in mid/tip sweet spot', () => {
    const world = createTestWorld();
    const rightFlipper = world.layout.flippers.right;
    const leftFlipper = world.layout.flippers.left;
    const rng = createSeededRng(1234);

    // 1. Ball rolling down right inlane behind right pivot
    world.ball.x = rightFlipper.pivot.x + 20;
    world.ball.y = rightFlipper.pivot.y - 40;
    world.ball.vx = -70;
    world.ball.vy = 90;
    const timersRight = createInitialBotTimerState();
    const inlaneInput = computeAutoFlipperInput(world, 'skilled', rng, timersRight, 1 / 60);
    expect(inlaneInput.rightPressed).toBe(false);
    expect(inlaneInput.leftPressed).toBe(false);

    // 2. Ball right on top of right pivot root (repro coordinate: d ≈ 18px, inwardFrac ≈ 0.03)
    world.ball.x = rightFlipper.pivot.x - 1.5;
    world.ball.y = rightFlipper.pivot.y - 18;
    world.ball.vx = -70;
    world.ball.vy = 76;
    const rootInput = computeAutoFlipperInput(world, 'skilled', rng, timersRight, 1 / 60);
    expect(rootInput.rightPressed).toBe(false);

    // 3. Ball rolls inward to mid-blade sweet spot -> triggers right flipper cleanly
    world.ball.x = rightFlipper.pivot.x - rightFlipper.length * 0.52;
    world.ball.y = rightFlipper.pivot.y - 6;
    world.ball.vx = -65;
    world.ball.vy = 85;
    const midInput = computeAutoFlipperInput(world, 'skilled', rng, timersRight, 1 / 60);
    expect(midInput.rightPressed).toBe(true);
    expect(midInput.leftPressed).toBe(false);

    // 4. Symmetric check on left flipper: root quiet zone vs tip strike
    const timersLeft = createInitialBotTimerState();
    world.ball.x = leftFlipper.pivot.x + 2;
    world.ball.y = leftFlipper.pivot.y - 17;
    world.ball.vx = 60;
    world.ball.vy = 70;
    expect(computeAutoFlipperInput(world, 'skilled', rng, timersLeft, 1 / 60).leftPressed).toBe(
      false,
    );

    world.ball.x = leftFlipper.pivot.x + leftFlipper.length * 0.78;
    world.ball.y = leftFlipper.pivot.y + 4;
    world.ball.vx = 40;
    world.ball.vy = 110;
    expect(computeAutoFlipperInput(world, 'skilled', rng, timersLeft, 1 / 60).leftPressed).toBe(
      true,
    );
  });

  it('triggers temporary backoff after repeated same-side low-corner micro-flips, then recovers', () => {
    const world = createTestWorld();
    const rightFlipper = world.layout.flippers.right;
    const rng = createSeededRng(5678);
    const timers = createInitialBotTimerState();

    // Place ball at a fixed spot inside the right strike zone
    world.ball.x = rightFlipper.pivot.x - rightFlipper.length * 0.4;
    world.ball.y = rightFlipper.pivot.y - 12;
    world.ball.vx = -20;
    world.ball.vy = 60;

    // Trigger (BOT_REPEAT_MAX_CONSECUTIVE - 1) valid flips spaced by 0.25s
    for (let flip = 0; flip < BOT_REPEAT_MAX_CONSECUTIVE - 1; flip += 1) {
      const inp = computeAutoFlipperInput(world, 'skilled', rng, timers, 1 / 60);
      expect(inp.rightPressed).toBe(true);
      // Advance 0.25s so hold + cooldown expire while repeat window stays active
      timers.botRightHoldTimer = 0;
      timers.botRightCooldown = 0;
      timers.botRightRepeatWindow = Math.max(0.1, timers.botRightRepeatWindow - 0.25);
    }

    // The Nth rapid flip in the same pocket enters backoff instead of firing
    const backoffInput = computeAutoFlipperInput(world, 'skilled', rng, timers, 1 / 60);
    expect(backoffInput.rightPressed).toBe(false);
    expect(timers.botRightBackoffTimer).toBeCloseTo(BOT_REPEAT_BACKOFF_SEC, 5);

    // Still suppressed mid-backoff
    const midBackoff = computeAutoFlipperInput(
      world,
      'skilled',
      rng,
      timers,
      BOT_REPEAT_BACKOFF_SEC * 0.5,
    );
    expect(midBackoff.rightPressed).toBe(false);

    // Resumes firing once backoff finishes
    const afterBackoff = computeAutoFlipperInput(
      world,
      'skilled',
      rng,
      timers,
      BOT_REPEAT_BACKOFF_SEC * 0.6,
    );
    expect(afterBackoff.rightPressed).toBe(true);
  });

  it('still allows normal fast falling saves targeting mid-blade above the flipper', () => {
    const world = createTestWorld();
    const rightFlipper = world.layout.flippers.right;
    const inZone = isBallInFlipperStrikeZone(
      {
        x: rightFlipper.pivot.x - rightFlipper.length * 0.55,
        y: rightFlipper.pivot.y - 45,
        vy: 500,
      },
      rightFlipper,
      62,
      30,
      world.layout.playfieldCenterX,
    );
    expect(inZone).toBe(true);
  });
});
