import { describe, expect, it } from 'vitest';
import {
  type CameraBallSample,
  createCameraState,
  MAX_CAMERA_SPEED,
  MULTIBALL_SWITCH_COOLDOWN,
  updateCameraState,
} from '../engine/cameraController';

function makeBall(
  y: number,
  opts?: { vy?: number; isGhost?: boolean; atPlungerRest?: boolean; respawnTimer?: number },
): CameraBallSample {
  return {
    y,
    vy: opts?.vy,
    inLaunchLane: false,
    atPlungerRest: opts?.atPlungerRest ?? false,
    respawnTimer: opts?.respawnTimer ?? 0,
    isGhost: opts?.isGhost ?? false,
  };
}

describe('cameraController — multiball 4-tier focus & anti-jitter', () => {
  it('T2: switches to and stays on upper deck during split multiball when only upper-deck enemies are alive', () => {
    const cam = createCameraState(1280, 640, 'discrete-640');
    expect(cam.activeDeck).toBe('lower');

    const balls = [makeBall(280, { vy: -120 }), makeBall(980, { vy: 160 })];
    updateCameraState(cam, balls, 1 / 60, {
      upperAliveEnemies: 2,
      lowerAliveEnemies: 0,
    });

    expect(cam.activeDeck).toBe('upper');
    expect(cam.targetY).toBe(0);
    expect(cam.switchCooldown).toBeCloseTo(MULTIBALL_SWITCH_COOLDOWN, 3);

    // Even when the lower ball drops deep toward the drain (y=1200), upper real ball keeps camera steady on upper
    for (let i = 0; i < 30; i += 1) {
      const prevY = cam.cameraY;
      updateCameraState(cam, [makeBall(300, { vy: 40 }), makeBall(1210, { vy: 520 })], 1 / 60, {
        upperAliveEnemies: 2,
        lowerAliveEnemies: 0,
      });
      expect(cam.activeDeck).toBe('upper');
      expect(Math.abs(cam.cameraY - prevY)).toBeLessThanOrEqual(MAX_CAMERA_SPEED / 60 + 0.05);
    }

    // Continuous mode focuses the highest upper entity ball when activeDeck === 'upper'
    const contCam = createCameraState(1280, 640, 'continuous');
    contCam.activeDeck = 'upper';
    contCam.cameraY = 300;
    contCam.targetY = 300;
    updateCameraState(contCam, [makeBall(160), makeBall(420), makeBall(1020)], 1 / 60, {
      upperAliveEnemies: 1,
      lowerAliveEnemies: 0,
    });
    expect(contCam.activeDeck).toBe('upper');
    expect(contCam.targetY).toBeLessThan(300);
  });

  it('T2: stays on lower deck during split multiball when lower-deck enemies are still alive', () => {
    const cam = createCameraState(1280, 640, 'discrete-640');
    updateCameraState(cam, [makeBall(260), makeBall(960)], 1 / 60, {
      upperAliveEnemies: 2,
      lowerAliveEnemies: 1,
    });
    expect(cam.activeDeck).toBe('lower');
    expect(cam.targetY).toBe(640);
  });

  it('T0: ghost balls never steal focus from real entity balls', () => {
    // Case A: Upper real ball + lower ghost ball -> follows upper real ball even if lower has enemies
    const camA = createCameraState(1280, 640, 'discrete-640');
    updateCameraState(
      camA,
      [makeBall(320, { isGhost: false }), makeBall(1040, { isGhost: true })],
      1 / 60,
      { upperAliveEnemies: 0, lowerAliveEnemies: 2 },
    );
    expect(camA.activeDeck).toBe('upper');
    expect(camA.targetY).toBe(0);

    // Case B: Upper ghost ball + lower real ball -> stays on lower to protect sole real ball even if all enemies are upper
    const camB = createCameraState(1280, 640, 'discrete-640');
    updateCameraState(
      camB,
      [makeBall(240, { isGhost: true }), makeBall(960, { isGhost: false })],
      1 / 60,
      { upperAliveEnemies: 3, lowerAliveEnemies: 0 },
    );
    expect(camB.activeDeck).toBe('lower');
    expect(camB.targetY).toBe(640);
  });

  it('T1: upper ballista capture and 0.8s post-fire timer immediately break cooldown to lock upper deck', () => {
    const cam = createCameraState(1280, 640, 'discrete-640');
    cam.activeDeck = 'lower';
    cam.switchCooldown = MULTIBALL_SWITCH_COOLDOWN;

    // Captured in ballista breaks cooldown immediately even with lower ball + lower enemies
    updateCameraState(cam, [makeBall(420), makeBall(980)], 1 / 60, {
      upperAliveEnemies: 1,
      lowerAliveEnemies: 2,
      upperBallistaCaptured: true,
      upperBallistaPostFireTimer: 0,
    });
    expect(cam.activeDeck).toBe('upper');
    expect(cam.targetY).toBe(0);

    // After firing, 0.8s post-fire hold keeps camera on upper deck
    updateCameraState(cam, [makeBall(380), makeBall(1020)], 0.4, {
      upperAliveEnemies: 1,
      lowerAliveEnemies: 2,
      upperBallistaCaptured: false,
      upperBallistaPostFireTimer: 0.4,
    });
    expect(cam.activeDeck).toBe('upper');
  });

  it('T3: enforces 0.85s multiball anti-jitter cooldown, holds during wave transition, and breaks lock when last real ball fast-drops', () => {
    const cam = createCameraState(1280, 640, 'discrete-640');
    // Switch to upper on upper-only objectives -> arms 0.85s cooldown
    updateCameraState(cam, [makeBall(300), makeBall(940)], 1 / 60, {
      upperAliveEnemies: 1,
      lowerAliveEnemies: 0,
    });
    expect(cam.activeDeck).toBe('upper');
    expect(cam.switchCooldown).toBeCloseTo(MULTIBALL_SWITCH_COOLDOWN, 3);

    // Within 0.85s window, even if a lower enemy spawns, do not whip back immediately
    updateCameraState(cam, [makeBall(320), makeBall(960)], 0.4, {
      upperAliveEnemies: 1,
      lowerAliveEnemies: 1,
    });
    expect(cam.activeDeck).toBe('upper');

    // During wave transition buffer, hold current deck even after cooldown expires
    updateCameraState(cam, [makeBall(320), makeBall(960)], 0.6, {
      upperAliveEnemies: 0,
      lowerAliveEnemies: 2,
      waveTransitionActive: true,
    });
    expect(cam.activeDeck).toBe('upper');

    // Once wave transition ends and cooldown is 0, switches cleanly to lower
    updateCameraState(cam, [makeBall(320), makeBall(960)], 1 / 60, {
      upperAliveEnemies: 0,
      lowerAliveEnemies: 2,
      waveTransitionActive: false,
    });
    expect(cam.activeDeck).toBe('lower');

    // Emergency save: upper real balls drop to 0 and last real ball fast-drops (vy > 360 && y > 676) -> breaks cooldown immediately
    const dropCam = createCameraState(1280, 640, 'discrete-640');
    dropCam.activeDeck = 'upper';
    dropCam.cameraY = 0;
    dropCam.targetY = 0;
    dropCam.switchCooldown = MULTIBALL_SWITCH_COOLDOWN;

    updateCameraState(dropCam, [makeBall(682, { vy: 380 }), makeBall(920, { vy: 120 })], 1 / 60, {
      upperAliveEnemies: 1,
      lowerAliveEnemies: 0,
    });
    expect(dropCam.activeDeck).toBe('lower');
    expect(dropCam.targetY).toBe(640);
  });

  it('Priority 0: manual deck override locks onto target deck while a live ball exists there and falls back when empty', () => {
    const cam = createCameraState(1280, 640, 'discrete-640');
    // Normally lower would win (lowerAliveEnemies > 0), but manual override forces upper
    updateCameraState(cam, [makeBall(320), makeBall(960)], 1 / 60, {
      upperAliveEnemies: 1,
      lowerAliveEnemies: 2,
      manualOverrideDeck: 'upper',
      manualOverrideTimer: 4.5,
    });
    expect(cam.activeDeck).toBe('upper');

    // If upper deck has zero live balls, manual override is ignored and camera returns to lower
    updateCameraState(cam, [makeBall(860, { vy: 100 }), makeBall(960, { vy: 120 })], 1 / 60, {
      upperAliveEnemies: 1,
      lowerAliveEnemies: 2,
      manualOverrideDeck: 'upper',
      manualOverrideTimer: 3.0,
    });
    expect(cam.activeDeck).toBe('lower');
  });
});
