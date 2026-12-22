import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createCameraState,
  resolveViewportHeight,
  updateCameraState,
} from '../engine/cameraController';
import {
  advancePhysicsFrame,
  BALL_RADIUS,
  createPhysicsWorld,
  type FlipperInput,
  MAX_BALL_SPEED,
} from '../engine/physics';
import { buildTwinDeckTableLayout, TABLE_WIDTH, WORLD_HEIGHT } from '../engine/tableBuilder';
import { createRoomSimulation, getRoomHudSnapshot, stepRoomFrame } from '../engine/tableSimulation';
import { createSeededRng } from '../game/prng';

const IDLE_INPUT: FlipperInput = {
  leftPressed: false,
  rightPressed: false,
  plungerHeld: false,
};

function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

describe('M2.5a/M3 360x1280 twin-deck geometry & zero-overlap invariants (Tables 1-3)', () => {
  it('enforces >= 28u narrow channel clearance and 40-52u upper center drain opening across all 3 tables', () => {
    for (const tableNumber of [1, 2, 3] as const) {
      const layout = buildTwinDeckTableLayout(tableNumber);
      expect(layout.tableNumber).toBe(tableNumber);
      expect(layout.width).toBe(TABLE_WIDTH);
      expect(layout.worldHeight).toBe(WORLD_HEIGHT);
      expect(layout.isTwinDeck).toBe(true);
      expect(layout.metrics).toBeDefined();

      const m = layout.metrics!;
      expect(m.launchLaneWidth).toBeGreaterThanOrEqual(28);
      expect(m.launchLaneWidth).toBeLessThanOrEqual(32);
      for (const chWidth of m.topChannelWidths) {
        expect(chWidth).toBeGreaterThanOrEqual(28);
        expect(chWidth).toBeLessThanOrEqual(32);
      }
      expect(m.leftReturnRailWidth).toBeGreaterThanOrEqual(28);
      expect(m.rightReturnRailWidth).toBeGreaterThanOrEqual(28);
      expect(m.leftOutlaneWidth).toBeGreaterThanOrEqual(28);
      expect(m.leftInlaneWidth).toBeGreaterThanOrEqual(28);
      expect(m.rightInlaneWidth).toBeGreaterThanOrEqual(28);
      expect(m.rightOutlaneWidth).toBeGreaterThanOrEqual(28);

      // Upper center safe drain opening: 40-52u
      expect(m.upperCenterDrainGap).toBeGreaterThanOrEqual(40);
      expect(m.upperCenterDrainGap).toBeLessThanOrEqual(52);
    }
  });

  it('keeps all colliders in legal bounds and zero overlap across Tables 1-3 x Stages 1-3 x 3 variants', () => {
    for (const tableNumber of [1, 2, 3] as const) {
      const layout = buildTwinDeckTableLayout(tableNumber);
      expect(layout.captureRing.x).toBe(166);
      expect(layout.captureRing.y).toBe(210);

      for (const w of layout.walls) {
        expect(w.ax).toBeGreaterThanOrEqual(0);
        expect(w.ax).toBeLessThanOrEqual(TABLE_WIDTH);
        expect(w.bx).toBeGreaterThanOrEqual(0);
        expect(w.bx).toBeLessThanOrEqual(TABLE_WIDTH);
        expect(w.ay).toBeGreaterThanOrEqual(0);
        expect(w.by).toBeGreaterThanOrEqual(0);
        if (!w.id.includes('drain-guard')) {
          expect(w.ay).toBeLessThanOrEqual(WORLD_HEIGHT);
          expect(w.by).toBeLessThanOrEqual(WORLD_HEIGHT);
        }
      }

      // Check capture ring vs bumpers and Table 3 star-wheel
      for (const bumper of layout.bumpers) {
        const dist = Math.hypot(bumper.x - layout.captureRing.x, bumper.y - layout.captureRing.y);
        expect(dist).toBeGreaterThan(bumper.radius + layout.captureRing.radius + 8);
      }
      if (layout.starWheel) {
        const sw = layout.starWheel;
        const dist = Math.hypot(sw.x - layout.captureRing.x, sw.y - layout.captureRing.y);
        expect(dist).toBeGreaterThan(sw.radius + layout.captureRing.radius + 8);
        for (const bumper of layout.bumpers) {
          const bDist = Math.hypot(sw.x - bumper.x, sw.y - bumper.y);
          expect(bDist).toBeGreaterThan(sw.radius + bumper.radius + BALL_RADIUS * 2);
        }
      }
      if (tableNumber === 2) {
        expect(layout.prismReflectors?.length).toBe(2);
      }
      if (tableNumber === 3) {
        expect(layout.starWheel).toBeDefined();
        expect(layout.runeGates?.length).toBe(2);
        expect(layout.myceliumRing?.warpToUpper).toBe(true);
      }

      // Check top 3 channel divider top caps maintain >= 28u clear gap to the elliptical arch
      const archWalls = layout.walls.filter((w) => w.id.startsWith('arch-'));
      const topDividerCaps = layout.postCaps.filter((c) => c.id.startsWith('top-lane-cap-top-'));
      expect(topDividerCaps.length).toBe(4);
      for (const cap of topDividerCaps) {
        let minDist = Number.POSITIVE_INFINITY;
        for (const seg of archWalls) {
          const d = pointToSegmentDist(cap.x, cap.y, seg.ax, seg.ay, seg.bx, seg.by);
          if (d < minDist) minDist = d;
        }
        expect(minDist - cap.radius).toBeGreaterThanOrEqual(28);
      }

      // Check lower-deck mechanics exist and stay in legal bounds
      expect(layout.myceliumRing).toBeDefined();
      expect(layout.guardPost).toBeDefined();
      expect(layout.bumpers.some((b) => b.id === 'bumper-lower-center')).toBe(true);
      const deflectors = layout.postCaps.filter((c) => c.id.startsWith('post-lower-deflect-'));
      expect(deflectors.length).toBe(2);
      for (const def of deflectors) {
        const railWallX = def.x < layout.playfieldCenterX ? 45 : 287;
        expect(Math.abs(def.x - railWallX) - def.radius).toBeGreaterThanOrEqual(30);
      }
      const leftTargets = layout.dropTargets.filter((t) => (t.bank ?? 'left') === 'left');
      const rightTargets = layout.dropTargets.filter((t) => t.bank === 'right');
      const upperLeftTargets = layout.dropTargets.filter((t) => t.bank === 'upper-left');
      const upperRightTargets = layout.dropTargets.filter((t) => t.bank === 'upper-right');
      expect(leftTargets.length).toBe(3);
      expect(rightTargets.length).toBe(2);
      expect(upperLeftTargets.length).toBe(2);
      expect(upperRightTargets.length).toBe(2);
      for (const t of layout.dropTargets) {
        expect(t.ax).toBeGreaterThan(layout.bounds.left);
        expect(t.ax).toBeLessThan(layout.launchLane.dividerX);
        if (t.bank === 'upper-left' || t.bank === 'upper-right') {
          expect(t.ay).toBeGreaterThan(240);
          expect(t.by).toBeLessThan(490);
          // Must stay clear below Table 2 prism reflectors (y<=346) and above return rail gates (y>=494)
          for (const prism of layout.prismReflectors ?? []) {
            expect(t.ay - prism.p2.y).toBeGreaterThanOrEqual(28);
          }
          for (const gate of layout.returnRailGates) {
            expect(gate.ay - t.by).toBeGreaterThanOrEqual(28);
          }
          for (const gate of layout.runeGates ?? []) {
            const d = pointToSegmentDist(gate.x, gate.y, t.ax, t.ay, t.bx, t.by);
            expect(d - gate.radius).toBeGreaterThanOrEqual(28);
          }
          const capDist = pointToSegmentDist(
            layout.captureRing.x,
            layout.captureRing.y,
            t.ax,
            t.ay,
            t.bx,
            t.by,
          );
          expect(capDist).toBeGreaterThan(layout.captureRing.radius + 28);
        } else {
          expect(t.ay).toBeGreaterThan(640);
          expect(t.by).toBeLessThan(WORLD_HEIGHT);
        }
      }

      // Check left & right upward return rail entrance spinners stay inside rail channels with zero overlap
      expect(layout.spinners?.length).toBe(2);
      for (const sp of layout.spinners ?? []) {
        const spWidth = Math.hypot(sp.bx - sp.ax, sp.by - sp.ay);
        expect(spWidth).toBeGreaterThanOrEqual(24);
        expect(spWidth).toBeLessThanOrEqual(31);
        expect(sp.ay).toBeGreaterThan(524);
        expect(sp.ay).toBeLessThan(836);
        if (sp.side === 'left') {
          expect(sp.ax).toBeGreaterThanOrEqual(layout.bounds.left);
          expect(sp.bx).toBeLessThanOrEqual(45);
        } else {
          expect(sp.ax).toBeGreaterThanOrEqual(287);
          expect(sp.bx).toBeLessThanOrEqual(layout.launchLane.dividerX);
        }
        for (const def of deflectors) {
          const d = pointToSegmentDist(def.x, def.y, sp.ax, sp.ay, sp.bx, sp.by);
          expect(d).toBeGreaterThan(def.radius + BALL_RADIUS);
        }
        for (const t of layout.dropTargets) {
          const midX = (t.ax + t.bx) * 0.5;
          const midY = (t.ay + t.by) * 0.5;
          expect(pointToSegmentDist(midX, midY, sp.ax, sp.ay, sp.bx, sp.by)).toBeGreaterThan(28);
        }
      }

      const topDividerBotCaps = layout.postCaps.filter((c) => c.id.startsWith('top-lane-cap-bot-'));

      // Check all 3 stages x 3 encounter variants (+ sandbox for Table 1)
      const configs: {
        mode: 'sandbox' | 'dungeon';
        tableNumber: 1 | 2 | 3;
        stage?: 1 | 2 | 3;
        variantIndex?: number;
      }[] = tableNumber === 1 ? [{ mode: 'sandbox', tableNumber: 1 }] : [];
      for (const stage of [1, 2, 3] as const) {
        for (const variantIndex of [0, 1, 2]) {
          configs.push({ mode: 'dungeon', tableNumber, stage, variantIndex });
        }
      }

      const upperTargets = layout.dropTargets.filter(
        (t) => t.bank === 'upper-left' || t.bank === 'upper-right',
      );

      for (const cfg of configs) {
        const sim = createRoomSimulation(640, 2026, cfg);
        const checkTargets = [
          ...sim.enemies.map((e) => ({ x: e.x, y: e.y, radius: e.radius })),
          ...(cfg.mode === 'dungeon' && cfg.stage === 3
            ? [
                { x: 82, y: 404, radius: 17 },
                { x: 250, y: 404, radius: 17 },
                { x: 106, y: 902, radius: 17 },
                { x: 212, y: 902, radius: 17 },
              ]
            : []),
        ];

        for (const enemy of checkTargets) {
          const ringDist = Math.hypot(
            enemy.x - layout.captureRing.x,
            enemy.y - layout.captureRing.y,
          );
          expect(ringDist).toBeGreaterThan(enemy.radius + layout.captureRing.radius);

          for (const ut of upperTargets) {
            const utDist = pointToSegmentDist(enemy.x, enemy.y, ut.ax, ut.ay, ut.bx, ut.by);
            expect(utDist - enemy.radius).toBeGreaterThanOrEqual(28);
          }

          for (const sp of layout.spinners ?? []) {
            const spDist = pointToSegmentDist(enemy.x, enemy.y, sp.ax, sp.ay, sp.bx, sp.by);
            expect(spDist).toBeGreaterThan(enemy.radius + BALL_RADIUS);
          }

          for (const bumper of layout.bumpers) {
            const bDist = Math.hypot(enemy.x - bumper.x, enemy.y - bumper.y);
            expect(bDist).toBeGreaterThan(enemy.radius + bumper.radius + BALL_RADIUS * 2);
          }

          if (layout.starWheel) {
            const swDist = Math.hypot(enemy.x - layout.starWheel.x, enemy.y - layout.starWheel.y);
            expect(swDist).toBeGreaterThan(
              enemy.radius + layout.starWheel.radius + BALL_RADIUS * 2,
            );
          }

          for (const prism of layout.prismReflectors ?? []) {
            const d1 = pointToSegmentDist(
              enemy.x,
              enemy.y,
              prism.p0.x,
              prism.p0.y,
              prism.p1.x,
              prism.p1.y,
            );
            const d2 = pointToSegmentDist(
              enemy.x,
              enemy.y,
              prism.p1.x,
              prism.p1.y,
              prism.p2.x,
              prism.p2.y,
            );
            expect(Math.min(d1, d2) - enemy.radius).toBeGreaterThanOrEqual(28);
          }

          for (const gate of layout.runeGates ?? []) {
            const gDist = Math.hypot(enemy.x - gate.x, enemy.y - gate.y);
            expect(gDist).toBeGreaterThan(enemy.radius + gate.radius);
          }

          for (const def of deflectors) {
            const defDist = Math.hypot(enemy.x - def.x, enemy.y - def.y);
            expect(defDist - enemy.radius - def.radius).toBeGreaterThanOrEqual(28);
          }

          if (layout.campHole) {
            const campDist = Math.hypot(enemy.x - layout.campHole.x, enemy.y - layout.campHole.y);
            expect(campDist).toBeGreaterThan(
              enemy.radius + layout.campHole.radius + BALL_RADIUS * 2,
            );
          }

          if (layout.myceliumRing) {
            const mycDist = Math.hypot(
              enemy.x - layout.myceliumRing.x,
              enemy.y - layout.myceliumRing.y,
            );
            expect(mycDist).toBeGreaterThan(enemy.radius + layout.myceliumRing.radius);
          }

          if (layout.guardPost) {
            const gpDist = Math.hypot(enemy.x - layout.guardPost.x, enemy.y - layout.guardPost.y);
            expect(gpDist).toBeGreaterThan(
              enemy.radius + layout.guardPost.radius + BALL_RADIUS * 2,
            );
          }

          for (const cap of topDividerBotCaps) {
            if (enemy.y < 200) {
              expect(enemy.y - enemy.radius - (cap.y + cap.radius)).toBeGreaterThanOrEqual(28);
            }
          }
        }
      }
    }
  });

  it('clears the 1217u launch lane smoothly for 45% to 100% charge without exceeding MAX_BALL_SPEED', () => {
    const layout = buildTwinDeckTableLayout();
    const exitSpeeds: number[] = [];

    for (const targetCharge of [0.45, 0.72, 1.0]) {
      const world = createPhysicsWorld(layout, 4200 + Math.round(targetCharge * 100));
      // Hold plunger until reaching targetCharge
      let holdFrames = 0;
      while (world.plunger.charge < targetCharge && holdFrames < 90) {
        advancePhysicsFrame(world, 1 / 60, {
          leftPressed: false,
          rightPressed: false,
          plungerHeld: true,
        });
        holdFrames += 1;
      }

      // Release and verify ball climbs out of the launch lane into the upper arch
      let exitedLane = false;
      let exitSpeed = 0;
      for (let f = 0; f < 140; f += 1) {
        advancePhysicsFrame(world, 1 / 60, IDLE_INPUT);
        expect(world.maxObservedSpeed).toBeLessThanOrEqual(MAX_BALL_SPEED + 1e-4);
        if (!world.ball.inLaunchLane) {
          exitedLane = true;
          exitSpeed = Math.hypot(world.ball.vx, world.ball.vy);
          break;
        }
      }

      expect(exitedLane).toBe(true);
      expect(world.ball.y).toBeLessThan(200);
      exitSpeeds.push(exitSpeed);
    }

    // Stronger charge should arrive at the top arch faster than minimum charge (preserving Skill Shot window)
    expect(exitSpeeds[2]!).toBeGreaterThan(exitSpeeds[0]! + 120);
  });

  it('unbinds touch for ★ Lane Change immediately after launch while still ascending the launch lane', () => {
    const sim = createRoomSimulation(640, 5150);
    expect(sim.world.ball.atPlungerRest).toBe(true);
    expect(sim.skillShotLaneIndex).toBe(1);

    // Quick launch
    stepRoomFrame(sim, 1 / 60, {
      leftPressed: false,
      rightPressed: false,
      plungerHeld: false,
      plungerQuickLaunch: true,
    });

    // Ball is now ascending inside launch lane: inLaunchLane === true, atPlungerRest === false
    expect(sim.world.ball.inLaunchLane).toBe(true);
    expect(sim.world.ball.atPlungerRest).toBe(false);

    // Pressing right immediately rotates Skill Shot ★ lane from 1 -> 2 even before leaving the lane!
    stepRoomFrame(sim, 1 / 60, {
      leftPressed: false,
      rightPressed: true,
      plungerHeld: false,
    });
    expect(sim.skillShotLaneIndex).toBe(2);
    expect(sim.world.ball.inLaunchLane).toBe(true);
  });
});

describe('M2.5a Twin-Deck Camera Controller', () => {
  it('stays on lower deck at plunger rest, switches with ±36u hysteresis + 0.35s cooldown, breaks lock on deep fall, caps speed, and uses ±42u continuous deadzone', () => {
    const cam = createCameraState(1280, 640, 'discrete-640');
    expect(cam.activeDeck).toBe('lower');
    expect(cam.cameraY).toBe(640);
    expect(cam.cameraVy).toBe(0);
    expect(cam.switchCooldown).toBe(0);

    // Resting at plunger stays pinned at bottom
    updateCameraState(
      cam,
      [{ y: 1240, inLaunchLane: true, atPlungerRest: true, respawnTimer: 0 }],
      1 / 60,
    );
    expect(cam.activeDeck).toBe('lower');
    expect(cam.targetY).toBe(640);

    // Ball inside ±36u hysteresis band (610 > 604) stays on lower deck
    updateCameraState(
      cam,
      [{ y: 610, inLaunchLane: true, atPlungerRest: false, respawnTimer: 0 }],
      1 / 60,
    );
    expect(cam.activeDeck).toBe('lower');

    // Ball crosses above 604 -> switches to upper deck & arms 0.35s cooldown
    updateCameraState(
      cam,
      [{ y: 600, inLaunchLane: true, atPlungerRest: false, respawnTimer: 0 }],
      1 / 60,
    );
    expect(cam.activeDeck).toBe('upper');
    expect(cam.targetY).toBe(0);
    expect(cam.switchCooldown).toBeCloseTo(0.35, 3);

    // SmoothDamp peak speed cap: single 60fps frame never snaps more than MAX_CAMERA_SPEED / 60 (~24.2u)
    const firstFrameDelta = Math.abs(640 - cam.cameraY);
    expect(firstFrameDelta).toBeGreaterThan(0);
    expect(firstFrameDelta).toBeLessThanOrEqual(1450 / 60 + 0.05);

    // During 0.35s cooldown, a mild dip below 676 (y=690 <= 760) must NOT jitter back to lower deck
    updateCameraState(
      cam,
      [{ y: 690, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 }],
      1 / 60,
    );
    expect(cam.activeDeck).toBe('upper');

    // Emergency lower break: diving deep (y=770 > 760) immediately breaks cooldown to prevent missed drains
    updateCameraState(
      cam,
      [{ y: 770, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 }],
      1 / 60,
    );
    expect(cam.activeDeck).toBe('lower');
    expect(cam.targetY).toBe(640);

    // Verify full SmoothDamp glide across 640u never exceeds MAX_CAMERA_SPEED per frame and settles smoothly
    const glideCam = createCameraState(1280, 640, 'discrete-640');
    let maxFrameDelta = 0;
    for (let f = 0; f < 45; f += 1) {
      const prevY = glideCam.cameraY;
      updateCameraState(
        glideCam,
        [{ y: 320, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 }],
        1 / 60,
      );
      maxFrameDelta = Math.max(maxFrameDelta, Math.abs(glideCam.cameraY - prevY));
    }
    expect(maxFrameDelta).toBeLessThanOrEqual(1450 / 60 + 0.05);
    expect(glideCam.cameraY).toBeLessThan(12);

    // After cooldown expires (>0.35s), normal crossing below 676 switches back to lower deck
    updateCameraState(
      glideCam,
      [{ y: 685, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 }],
      1 / 60,
    );
    expect(glideCam.activeDeck).toBe('lower');
    expect(glideCam.targetY).toBe(640);

    // Continuous mode ±42u vertical deadzone: small micro-bounces do not move targetY
    const contCam = createCameraState(1280, 640, 'continuous');
    contCam.cameraY = 300;
    contCam.targetY = 300;
    const centerY = contCam.targetY + contCam.viewportHeight * 0.48; // 607.2
    updateCameraState(
      contCam,
      [{ y: centerY + 35, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 }],
      1 / 60,
    );
    expect(contCam.targetY).toBe(300);
    updateCameraState(
      contCam,
      [{ y: centerY - 38, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 }],
      1 / 60,
    );
    expect(contCam.targetY).toBe(300);
    updateCameraState(
      contCam,
      [{ y: centerY + 70, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 }],
      1 / 60,
    );
    expect(contCam.targetY).toBeGreaterThan(300);

    // 580 micro-follow mode: upper stays in [0, 60] and lower stays in [640, 700]
    const cam580 = createCameraState(1280, 580, 'follow-580');
    expect(resolveViewportHeight('follow-580', 520)).toBe(580);
    updateCameraState(
      cam580,
      [{ y: 578, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 }],
      0.5,
    );
    expect(cam580.activeDeck).toBe('upper');
    expect(cam580.targetY).toBeGreaterThanOrEqual(55);
    expect(cam580.targetY).toBeLessThanOrEqual(60);

    // Multi-ball priority: if one ball is upper and one is lower, lock lower deck
    updateCameraState(
      cam,
      [
        { y: 200, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 },
        { y: 800, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 },
      ],
      1 / 60,
    );
    expect(cam.activeDeck).toBe('lower');
  });
});

describe('M2.5a Headless Fuzz Anti-Jam Suite (disableBreezeNudge: true)', () => {
  const yieldEventLoop = () => new Promise<void>((resolve) => setImmediate(resolve));

  it('runs 20 deterministic seeds x 45s with disabled auto-unstuck and guarantees zero jams (>2.5s in 20u radius), zero NaN, and zero tunneling', async () => {
    const SEEDS = 20;
    const DURATION_SEC = 45;
    const FPS = 60;
    const FRAME_DT = 1 / FPS;
    const TOTAL_FRAMES = DURATION_SEC * FPS;
    const MAX_DWELL_SECONDS = 2.5;
    const DWELL_RADIUS_SQ = 20 * 20;

    let worstDwellSec = 0;

    for (let s = 0; s < SEEDS; s += 1) {
      if (s > 0 && s % 4 === 0) await yieldEventLoop();
      const seed = 1001 + s;
      const sim = createRoomSimulation(640, seed, {
        mode: 'sandbox',
        disableBreezeNudge: true,
      });
      const fuzzRng = createSeededRng(seed * 7919 + 17);

      let targetCharge = 0.48 + fuzzRng.next() * 0.5;
      let leftHold = 0;
      let leftCooldown = 0;
      let rightHold = 0;
      let rightCooldown = 0;

      let anchorX = sim.world.ball.x;
      let anchorY = sim.world.ball.y;
      let dwellSec = 0;

      for (let frame = 0; frame < TOTAL_FRAMES; frame += 1) {
        const ball = sim.world.ball;

        // Deterministic randomized flipper pulses (single-hold cap < 0.8s: 0.08s..0.38s)
        leftHold = Math.max(0, leftHold - FRAME_DT);
        leftCooldown = Math.max(0, leftCooldown - FRAME_DT);
        rightHold = Math.max(0, rightHold - FRAME_DT);
        rightCooldown = Math.max(0, rightCooldown - FRAME_DT);

        let plungerHeld = false;
        if (ball.atPlungerRest) {
          if (sim.world.plunger.charge < targetCharge) {
            plungerHeld = true;
          } else {
            plungerHeld = false;
            targetCharge = 0.48 + fuzzRng.next() * 0.5;
          }
        } else {
          if (leftHold <= 0 && leftCooldown <= 0 && fuzzRng.next() < 0.14) {
            leftHold = 0.08 + fuzzRng.next() * 0.28;
            leftCooldown = leftHold + 0.12 + fuzzRng.next() * 0.35;
          }
          if (rightHold <= 0 && rightCooldown <= 0 && fuzzRng.next() < 0.14) {
            rightHold = 0.08 + fuzzRng.next() * 0.28;
            rightCooldown = rightHold + 0.12 + fuzzRng.next() * 0.35;
          }
        }

        stepRoomFrame(sim, FRAME_DT, {
          leftPressed: leftHold > 0,
          rightPressed: rightHold > 0,
          plungerHeld,
        });
        sim.eventBus.flush();

        // Finite & containment invariants
        expect(Number.isFinite(ball.x)).toBe(true);
        expect(Number.isFinite(ball.y)).toBe(true);
        expect(Number.isFinite(ball.vx)).toBe(true);
        expect(Number.isFinite(ball.vy)).toBe(true);
        expect(ball.x).toBeGreaterThanOrEqual(sim.layout.bounds.left + BALL_RADIUS - 1.5);
        expect(ball.x).toBeLessThanOrEqual(sim.layout.bounds.right - BALL_RADIUS + 1.5);
        expect(ball.y).toBeGreaterThanOrEqual(sim.layout.bounds.top + BALL_RADIUS - 1.5);

        // Explicitly exclude plunger rest, 0.6s drain respawn, and 0.4s camp hole hold
        const exempt = ball.atPlungerRest || ball.respawnTimer > 0 || ball.campHoldTimer > 0;
        if (exempt) {
          anchorX = ball.x;
          anchorY = ball.y;
          dwellSec = 0;
          continue;
        }

        const dx = ball.x - anchorX;
        const dy = ball.y - anchorY;
        if (dx * dx + dy * dy > DWELL_RADIUS_SQ) {
          anchorX = ball.x;
          anchorY = ball.y;
          dwellSec = 0;
        } else {
          dwellSec += FRAME_DT;
          if (dwellSec > worstDwellSec) worstDwellSec = dwellSec;
          expect(
            dwellSec,
            `Seed ${seed} jammed at (${ball.x.toFixed(1)}, ${ball.y.toFixed(1)}) for ${dwellSec.toFixed(2)}s`,
          ).toBeLessThanOrEqual(MAX_DWELL_SECONDS);
        }
      }

      expect(sim.world.breezeCount).toBe(0);
      const hud = getRoomHudSnapshot(sim);
      expect(hud.totalHits).toBeGreaterThan(0);
    }

    expect(worstDwellSec).toBeLessThanOrEqual(MAX_DWELL_SECONDS);
  }, 60_000);

  it('passes strict Table-1-parity zero-rescue anti-jam fuzz tests on M3 Table 2 (Crystal Mine) and Table 3 (Starlight Ruins)', async () => {
    const SEEDS = 20;
    const DURATION_SEC = 45;
    const FPS = 60;
    const FRAME_DT = 1 / FPS;
    const TOTAL_FRAMES = DURATION_SEC * FPS;
    const DWELL_RADIUS_SQ = 20 * 20;
    const MAX_DWELL_SECONDS = 2.5;

    for (const tableNumber of [2, 3] as const) {
      for (let s = 0; s < SEEDS; s += 1) {
        if (s > 0 && s % 4 === 0) await yieldEventLoop();
        const seed = tableNumber * 1000 + 101 + s;
        const sim = createRoomSimulation(640, seed, {
          mode: 'dungeon',
          tableNumber,
          stage: ((s % 3) + 1) as 1 | 2 | 3,
          disableBreezeNudge: true,
        });
        const fuzzRng = createSeededRng(seed * 7919 + tableNumber * 31);

        let anchorX = sim.world.ball.x;
        let anchorY = sim.world.ball.y;
        let dwellSec = 0;
        let leftHold = 0;
        let rightHold = 0;
        let leftCooldown = 0;
        let rightCooldown = 0;
        let targetCharge = 0.48 + fuzzRng.next() * 0.5;

        for (let frame = 0; frame < TOTAL_FRAMES && sim.status === 'playing'; frame += 1) {
          const ball = sim.world.ball;
          leftHold = Math.max(0, leftHold - FRAME_DT);
          leftCooldown = Math.max(0, leftCooldown - FRAME_DT);
          rightHold = Math.max(0, rightHold - FRAME_DT);
          rightCooldown = Math.max(0, rightCooldown - FRAME_DT);

          let plungerHeld = false;
          if (ball.atPlungerRest) {
            if (sim.world.plunger.charge < targetCharge) {
              plungerHeld = true;
            } else {
              plungerHeld = false;
              targetCharge = 0.48 + fuzzRng.next() * 0.5;
            }
          } else {
            if (leftHold <= 0 && leftCooldown <= 0 && fuzzRng.next() < 0.14) {
              leftHold = 0.08 + fuzzRng.next() * 0.28;
              leftCooldown = leftHold + 0.12 + fuzzRng.next() * 0.35;
            }
            if (rightHold <= 0 && rightCooldown <= 0 && fuzzRng.next() < 0.14) {
              rightHold = 0.08 + fuzzRng.next() * 0.28;
              rightCooldown = rightHold + 0.12 + fuzzRng.next() * 0.35;
            }
          }

          stepRoomFrame(sim, FRAME_DT, {
            leftPressed: leftHold > 0,
            rightPressed: rightHold > 0,
            plungerHeld,
          });
          sim.eventBus.flush();

          expect(Number.isFinite(ball.x)).toBe(true);
          expect(Number.isFinite(ball.y)).toBe(true);
          expect(Number.isFinite(ball.vx)).toBe(true);
          expect(Number.isFinite(ball.vy)).toBe(true);
          expect(ball.x).toBeGreaterThanOrEqual(sim.layout.bounds.left + BALL_RADIUS - 1.5);
          expect(ball.x).toBeLessThanOrEqual(sim.layout.bounds.right - BALL_RADIUS + 1.5);
          expect(ball.y).toBeGreaterThanOrEqual(sim.layout.bounds.top + BALL_RADIUS - 1.5);

          const exempt = ball.atPlungerRest || ball.respawnTimer > 0 || ball.campHoldTimer > 0;
          if (exempt) {
            anchorX = ball.x;
            anchorY = ball.y;
            dwellSec = 0;
            continue;
          }

          const dx = ball.x - anchorX;
          const dy = ball.y - anchorY;
          if (dx * dx + dy * dy > DWELL_RADIUS_SQ) {
            anchorX = ball.x;
            anchorY = ball.y;
            dwellSec = 0;
          } else {
            dwellSec += FRAME_DT;
            expect(
              dwellSec,
              `Table ${tableNumber} seed ${seed} jammed at (${ball.x.toFixed(1)}, ${ball.y.toFixed(1)}) for ${dwellSec.toFixed(2)}s`,
            ).toBeLessThanOrEqual(MAX_DWELL_SECONDS);
          }
        }

        expect(sim.world.breezeCount).toBe(0);
        const hud = getRoomHudSnapshot(sim);
        expect(hud.totalHits).toBeGreaterThan(0);
      }
    }
  }, 60_000);

  it('passes strict zero-rescue anti-jam fuzz tests on Table 1 dungeon mode (20 seeds x 45s with all dungeon gimmicks)', async () => {
    const SEEDS = 20;
    const DURATION_SEC = 45;
    const FPS = 60;
    const FRAME_DT = 1 / FPS;
    const TOTAL_FRAMES = DURATION_SEC * FPS;
    const DWELL_RADIUS_SQ = 20 * 20;
    const MAX_DWELL_SECONDS = 2.5;

    for (let s = 0; s < SEEDS; s += 1) {
      if (s > 0 && s % 4 === 0) await yieldEventLoop();
      const seed = 1101 + s;
      const sim = createRoomSimulation(640, seed, {
        mode: 'dungeon',
        tableNumber: 1,
        stage: ((s % 3) + 1) as 1 | 2 | 3,
        disableBreezeNudge: true,
      });
      const fuzzRng = createSeededRng(seed * 7919 + 19);

      let anchorX = sim.world.ball.x;
      let anchorY = sim.world.ball.y;
      let dwellSec = 0;
      let leftHold = 0;
      let rightHold = 0;
      let leftCooldown = 0;
      let rightCooldown = 0;
      let targetCharge = 0.48 + fuzzRng.next() * 0.5;

      for (let frame = 0; frame < TOTAL_FRAMES && sim.status === 'playing'; frame += 1) {
        const ball = sim.world.ball;
        leftHold = Math.max(0, leftHold - FRAME_DT);
        leftCooldown = Math.max(0, leftCooldown - FRAME_DT);
        rightHold = Math.max(0, rightHold - FRAME_DT);
        rightCooldown = Math.max(0, rightCooldown - FRAME_DT);

        let plungerHeld = false;
        if (ball.atPlungerRest) {
          if (sim.world.plunger.charge < targetCharge) {
            plungerHeld = true;
          } else {
            plungerHeld = false;
            targetCharge = 0.48 + fuzzRng.next() * 0.5;
          }
        } else {
          if (leftHold <= 0 && leftCooldown <= 0 && fuzzRng.next() < 0.14) {
            leftHold = 0.08 + fuzzRng.next() * 0.28;
            leftCooldown = leftHold + 0.12 + fuzzRng.next() * 0.35;
          }
          if (rightHold <= 0 && rightCooldown <= 0 && fuzzRng.next() < 0.14) {
            rightHold = 0.08 + fuzzRng.next() * 0.28;
            rightCooldown = rightHold + 0.12 + fuzzRng.next() * 0.35;
          }
        }

        stepRoomFrame(sim, FRAME_DT, {
          leftPressed: leftHold > 0,
          rightPressed: rightHold > 0,
          plungerHeld,
        });
        sim.eventBus.flush();

        for (const b of sim.world.balls) {
          expect(Number.isFinite(b.x)).toBe(true);
          expect(Number.isFinite(b.y)).toBe(true);
          expect(Number.isFinite(b.vx)).toBe(true);
          expect(Number.isFinite(b.vy)).toBe(true);
          expect(b.x).toBeGreaterThanOrEqual(sim.layout.bounds.left + BALL_RADIUS - 1.5);
          expect(b.x).toBeLessThanOrEqual(sim.layout.bounds.right - BALL_RADIUS + 1.5);
          expect(b.y).toBeGreaterThanOrEqual(sim.layout.bounds.top + BALL_RADIUS - 1.5);
        }

        const exempt = ball.atPlungerRest || ball.respawnTimer > 0 || ball.campHoldTimer > 0;
        if (exempt) {
          anchorX = ball.x;
          anchorY = ball.y;
          dwellSec = 0;
          continue;
        }

        const dx = ball.x - anchorX;
        const dy = ball.y - anchorY;
        if (dx * dx + dy * dy > DWELL_RADIUS_SQ) {
          anchorX = ball.x;
          anchorY = ball.y;
          dwellSec = 0;
        } else {
          dwellSec += FRAME_DT;
          expect(
            dwellSec,
            `Table 1 dungeon seed ${seed} jammed at (${ball.x.toFixed(1)}, ${ball.y.toFixed(1)}) for ${dwellSec.toFixed(2)}s`,
          ).toBeLessThanOrEqual(MAX_DWELL_SECONDS);
        }
      }

      expect(sim.world.breezeCount).toBe(0);
      const hud = getRoomHudSnapshot(sim);
      expect(hud.totalHits).toBeGreaterThan(0);
    }
  }, 60_000);
});

describe('Dungeon Gimmicks Geometry Clearance & Renderer Performance Hygiene', () => {
  it('verifies zero overlap and >= 28u solid clearance for pressure plates, braziers, chest slots, and Table 1-3 unique gimmicks', () => {
    for (const tableNumber of [1, 2, 3] as const) {
      const layout = buildTwinDeckTableLayout(tableNumber);
      const plates = layout.pressurePlates ?? [];
      const braziers = layout.braziers ?? [];
      const chestSlots = layout.chestSafeSlots ?? [];

      expect(plates.length).toBe(2);
      expect(plates.some((p) => p.deck === 'upper')).toBe(true);
      expect(plates.some((p) => p.deck === 'lower')).toBe(true);
      expect(braziers.length).toBe(3);
      expect(chestSlots.length).toBeGreaterThanOrEqual(3);

      if (tableNumber === 1) {
        expect(layout.sporeGeyser).toBeDefined();
        expect(layout.prismTurret).toBeUndefined();
        expect(layout.gravityWell).toBeUndefined();
      } else if (tableNumber === 2) {
        expect(layout.sporeGeyser).toBeUndefined();
        expect(layout.prismTurret).toBeDefined();
        expect(layout.gravityWell).toBeUndefined();
      } else {
        expect(layout.sporeGeyser).toBeUndefined();
        expect(layout.prismTurret).toBeUndefined();
        expect(layout.gravityWell).toBeDefined();
      }

      // 1. Pressure plates & braziers (pure sensors): zero overlap with bumpers, rollovers, targets, spinners, campHole, myceliumRing, captureRing
      const sensors = [
        ...plates.map((p) => ({ id: p.id, x: p.x, y: p.y, r: p.radius })),
        ...braziers.map((b) => ({ id: b.id, x: b.x, y: b.y, r: b.radius })),
      ];
      for (let i = 0; i < sensors.length; i += 1) {
        const s = sensors[i]!;
        expect(s.x - s.r).toBeGreaterThan(layout.bounds.left);
        expect(s.x + s.r).toBeLessThan(layout.launchLane.dividerX);
        for (let j = i + 1; j < sensors.length; j += 1) {
          const other = sensors[j]!;
          expect(Math.hypot(s.x - other.x, s.y - other.y)).toBeGreaterThan(s.r + other.r + 8);
        }
        for (const bumper of layout.bumpers) {
          expect(Math.hypot(s.x - bumper.x, s.y - bumper.y)).toBeGreaterThan(
            s.r + bumper.radius + 4,
          );
        }
        for (const rollover of layout.rollovers) {
          expect(Math.hypot(s.x - rollover.x, s.y - rollover.y)).toBeGreaterThan(
            s.r + rollover.radius + 8,
          );
        }
        if (layout.campHole) {
          expect(Math.hypot(s.x - layout.campHole.x, s.y - layout.campHole.y)).toBeGreaterThan(
            s.r + layout.campHole.radius + 4,
          );
        }
        if (layout.myceliumRing) {
          expect(
            Math.hypot(s.x - layout.myceliumRing.x, s.y - layout.myceliumRing.y),
          ).toBeGreaterThan(s.r + layout.myceliumRing.radius + 4);
        }
        expect(Math.hypot(s.x - layout.captureRing.x, s.y - layout.captureRing.y)).toBeGreaterThan(
          s.r + layout.captureRing.radius + 4,
        );
        for (const target of layout.dropTargets) {
          expect(
            pointToSegmentDist(s.x, s.y, target.ax, target.ay, target.bx, target.by),
          ).toBeGreaterThan(s.r + 4);
        }
        for (const sp of layout.spinners ?? []) {
          expect(pointToSegmentDist(s.x, s.y, sp.ax, sp.ay, sp.bx, sp.by)).toBeGreaterThan(s.r + 4);
        }
      }

      // 2. Solid unique gimmicks (Table 2 Prism Turret r=13, Table 3 Gravity Well core r=12) & Chest Safe Slots (r=15):
      //    strict >= 28u clear passage against all bumpers, walls, postCaps, targets, and guardPost
      const solidChecks: { id: string; x: number; y: number; r: number }[] = chestSlots.map(
        (slot, idx) => ({ id: `chest-slot-${idx}`, x: slot.x, y: slot.y, r: 15 }),
      );
      if (layout.prismTurret) {
        solidChecks.push({
          id: layout.prismTurret.id,
          x: layout.prismTurret.x,
          y: layout.prismTurret.y,
          r: layout.prismTurret.radius,
        });
      }
      if (layout.gravityWell) {
        solidChecks.push({
          id: layout.gravityWell.id,
          x: layout.gravityWell.x,
          y: layout.gravityWell.y,
          r: layout.gravityWell.coreRadius,
        });
      }

      for (const item of solidChecks) {
        for (const wall of layout.walls) {
          const d = pointToSegmentDist(item.x, item.y, wall.ax, wall.ay, wall.bx, wall.by);
          expect(
            d - item.r,
            `Table ${tableNumber} ${item.id} too close to wall ${wall.id}`,
          ).toBeGreaterThanOrEqual(28);
        }
        for (const bumper of layout.bumpers) {
          const gap = Math.hypot(item.x - bumper.x, item.y - bumper.y) - item.r - bumper.radius;
          expect(
            gap,
            `Table ${tableNumber} ${item.id} too close to ${bumper.id}`,
          ).toBeGreaterThanOrEqual(28);
        }
        if (layout.starWheel) {
          const gap =
            Math.hypot(item.x - layout.starWheel.x, item.y - layout.starWheel.y) -
            item.r -
            layout.starWheel.radius;
          expect(gap).toBeGreaterThanOrEqual(28);
        }
        if (layout.guardPost) {
          const gap =
            Math.hypot(item.x - layout.guardPost.x, item.y - layout.guardPost.y) -
            item.r -
            layout.guardPost.radius;
          expect(gap).toBeGreaterThanOrEqual(28);
        }
        for (const cap of layout.postCaps) {
          const gap = Math.hypot(item.x - cap.x, item.y - cap.y) - item.r - cap.radius;
          expect(gap).toBeGreaterThanOrEqual(28);
        }
      }
    }
  });

  it('enforces zero shadowBlur, zero ctx.filter, and zero setLineDash across src/engine/renderer/', () => {
    const rendererDir = join(process.cwd(), 'src', 'engine', 'renderer');
    const files = readdirSync(rendererDir).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const source = readFileSync(join(rendererDir, file), 'utf8');
      // Strip comments before checking API usage
      const codeOnly = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(codeOnly, `${file} must not use shadowBlur`).not.toMatch(/\.shadowBlur\b/);
      expect(codeOnly, `${file} must not use ctx.filter`).not.toMatch(/\.filter\s*=/);
      expect(codeOnly, `${file} must not use setLineDash`).not.toMatch(/\.setLineDash\s*\(/);
    }
  });
});
