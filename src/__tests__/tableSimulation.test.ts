import { describe, expect, it } from 'vitest';
import {
  DECK_SPLIT_Y,
  MANUAL_DECK_OVERRIDE_SECONDS,
  UPPER_BALLISTA_POST_FIRE_HOLD,
} from '../engine/cameraController';
import {
  createRoomSimulation,
  getRoomHudSnapshot,
  requestCameraDeckOverride,
  stepRoomFrame,
  triggerMultiball,
  triggerSquadSkill,
} from '../engine/tableSimulation';

const IDLE_INPUT = { leftPressed: false, rightPressed: false, plungerHeld: false };

describe('tableSimulation — multiball camera focus, manual override & same-deck ultimate', () => {
  it('auto-focuses upper deck when split multiball has upper-only enemies and fires Leader Ultimate strictly on upper deck', () => {
    const sim = createRoomSimulation(640, 42, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox', 'dew_slime', 'moss_golem'],
    });

    // Put main ball in upper deck and spawn a second real ball in lower deck
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = 170;
    sim.world.ball.y = 260;
    sim.world.ball.vx = 0;
    sim.world.ball.vy = -40;

    triggerMultiball(sim, 170, 920);
    const secondBall = sim.world.balls[1]!;
    secondBall.inLaunchLane = false;
    secondBall.atPlungerRest = false;
    secondBall.isGhost = false;
    secondBall.x = 170;
    secondBall.y = 920;
    secondBall.vx = 0;
    secondBall.vy = 40;

    // Eliminate all lower-deck enemies so only upper-deck enemies remain alive
    for (const enemy of sim.enemies) {
      if (enemy.deck === 'lower') {
        enemy.alive = false;
        enemy.hp = 0;
        enemy.collider.active = false;
      }
    }
    const upperEnemies = sim.enemies.filter((e) => e.alive && e.deck === 'upper');
    expect(upperEnemies.length).toBeGreaterThan(0);

    // Step simulation: camera switches to upper deck despite lower real ball
    sim.camera.switchCooldown = 0;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.camera.activeDeck).toBe('upper');

    const hud = getRoomHudSnapshot(sim);
    expect(hud.upperBallCount).toBe(1);
    expect(hud.lowerBallCount).toBe(1);
    expect(hud.activeDeck).toBe('upper');
    expect(hud.leaderUltimate?.hasValidTarget).toBe(true);

    // Charge leader ultimate to full and fire: must damage upper enemy and never touch lower deck
    const hpBefore = upperEnemies.map((e) => e.hp);
    sim.squad[0]!.energy = sim.squad[0]!.maxEnergy;
    sim.energy = 100;
    sim.ultCooldownTimer = 0;

    const fired = triggerSquadSkill(sim, 0);
    expect(fired).toBe(true);
    const hpAfter = upperEnemies.map((e) => e.hp);
    expect(hpAfter.some((hp, idx) => hp < hpBefore[idx]!)).toBe(true);
  });

  it('locks camera deck for 4.5s via requestCameraDeckOverride and auto-clears when that deck empties', () => {
    const sim = createRoomSimulation(640, 77, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });

    // Place 1 real ball in upper deck and 1 real ball in lower deck (with lower enemies alive)
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = 170;
    sim.world.ball.y = 280;
    sim.world.ball.vx = 0;
    sim.world.ball.vy = 0;

    triggerMultiball(sim, 170, 940);
    const lowerBall = sim.world.balls[1]!;
    lowerBall.inLaunchLane = false;
    lowerBall.atPlungerRest = false;
    lowerBall.isGhost = false;
    lowerBall.x = 170;
    lowerBall.y = 940;
    lowerBall.vx = 0;
    lowerBall.vy = 0;

    // Request manual lock to upper deck
    expect(requestCameraDeckOverride(sim, 'upper')).toBe(true);
    expect(sim.cameraManualOverrideDeck).toBe('upper');
    expect(sim.cameraManualOverrideTimer).toBeCloseTo(MANUAL_DECK_OVERRIDE_SECONDS, 3);
    expect(sim.camera.activeDeck).toBe('upper');

    // Step 1 frame: stays locked on upper even though lower enemies are alive
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.camera.activeDeck).toBe('upper');
    expect(sim.cameraManualOverrideDeck).toBe('upper');
    expect(sim.cameraManualOverrideTimer).toBeLessThan(MANUAL_DECK_OVERRIDE_SECONDS);

    // Move the upper ball into lower deck -> manual override must auto-clear
    sim.world.ball.y = DECK_SPLIT_Y + 140;
    sim.world.ball.vy = 420;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.cameraManualOverrideDeck).toBeNull();
    expect(sim.cameraManualOverrideTimer).toBe(0);
    expect(sim.camera.activeDeck).toBe('lower');

    // Refuses to lock onto an empty deck
    expect(requestCameraDeckOverride(sim, 'upper')).toBe(false);
  });

  it('locks camera on upper deck during Upper Ballista capture and holds for 0.8s after firing', () => {
    const sim = createRoomSimulation(640, 101, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });
    expect(sim.layout.upperBallista).not.toBeNull();
    expect(sim.upperBallista).not.toBeNull();
    const ballistaDef = sim.layout.upperBallista!;
    const ballistaState = sim.upperBallista!;

    // Split multiball: upper ball captured in ballista, lower ball active on lower deck
    sim.world.ball.inLaunchLane = false;
    sim.world.ball.atPlungerRest = false;
    sim.world.ball.x = ballistaDef.pos.x;
    sim.world.ball.y = ballistaDef.pos.y;
    sim.world.ball.vx = 0;
    sim.world.ball.vy = 0;
    sim.world.ball.ballistaCaptured = true;
    ballistaState.capturedBallId = sim.world.ball.id;
    ballistaState.loadTimer = 0;
    ballistaState.inputGraceTimer = 0;
    ballistaState.aimTimer = 0.2;

    triggerMultiball(sim, 170, 950);
    const lowerBall = sim.world.balls[1]!;
    lowerBall.inLaunchLane = false;
    lowerBall.atPlungerRest = false;
    lowerBall.isGhost = false;
    lowerBall.x = 170;
    lowerBall.y = 950;
    lowerBall.vx = 0;
    lowerBall.vy = 0;

    // Force lower deck + active cooldown first, then step: ballista capture breaks cooldown -> upper
    sim.camera.activeDeck = 'lower';
    sim.camera.switchCooldown = 0.8;
    stepRoomFrame(sim, 1 / 60, IDLE_INPUT);
    expect(sim.camera.activeDeck).toBe('upper');
    expect(getRoomHudSnapshot(sim).upperBallistaCaptured).toBe(true);

    // Fire ballista with flipper rising edge -> sets 0.8s post-fire timer and holds upper deck
    stepRoomFrame(sim, 1 / 60, { leftPressed: true, rightPressed: false, plungerHeld: false });
    expect(ballistaState.capturedBallId).toBeNull();
    expect(sim.upperBallistaPostFireTimer).toBeGreaterThan(UPPER_BALLISTA_POST_FIRE_HOLD - 0.05);
    expect(sim.camera.activeDeck).toBe('upper');
  });
});
