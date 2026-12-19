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
import { createRoomSimulation, getRoomHudSnapshot, stepRoomFrame } from '../engine/roomSimulation';
import { buildTwinDeckTableLayout, TABLE_WIDTH, WORLD_HEIGHT } from '../engine/tableBuilder';
import { createSeededRng } from '../game/prng';

const IDLE_INPUT: FlipperInput = {
  leftPressed: false,
  rightPressed: false,
  plungerHeld: false,
};

describe('M2.5a 360x1280 twin-deck geometry & zero-overlap invariants', () => {
  it('enforces >= 28u narrow channel clearance and 40-52u upper center drain opening', () => {
    const layout = buildTwinDeckTableLayout();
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
  });

  it('keeps all colliders in legal bounds and zero overlap between capture ring (166,210), bumpers, and enemies', () => {
    const layout = buildTwinDeckTableLayout();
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

    // Check capture ring vs bumpers
    for (const bumper of layout.bumpers) {
      const dist = Math.hypot(bumper.x - layout.captureRing.x, bumper.y - layout.captureRing.y);
      expect(dist).toBeGreaterThan(bumper.radius + layout.captureRing.radius + 8);
    }

    // Check top 3 ★ divider top caps maintain >= 28u clear gap to the elliptical arch
    const archWalls = layout.walls.filter((w) => w.id.startsWith('arch-'));
    const topDividerCaps = layout.postCaps.filter((c) => c.id.startsWith('top-lane-cap-top-'));
    expect(topDividerCaps.length).toBe(4);
    for (const cap of topDividerCaps) {
      let minDist = Number.POSITIVE_INFINITY;
      for (const seg of archWalls) {
        const dx = seg.bx - seg.ax;
        const dy = seg.by - seg.ay;
        const lenSq = dx * dx + dy * dy;
        const t =
          lenSq > 0
            ? Math.max(0, Math.min(1, ((cap.x - seg.ax) * dx + (cap.y - seg.ay) * dy) / lenSq))
            : 0;
        const d = Math.hypot(cap.x - (seg.ax + t * dx), cap.y - (seg.ay + t * dy));
        if (d < minDist) minDist = d;
      }
      expect(minDist - cap.radius).toBeGreaterThanOrEqual(28);
    }

    // Check lower-deck new mechanics exist and stay in legal bounds
    expect(layout.myceliumRing).toBeDefined();
    expect(layout.guardPost).toBeDefined();
    expect(layout.bumpers.some((b) => b.id === 'bumper-lower-center')).toBe(true);
    const deflectors = layout.postCaps.filter((c) => c.id.startsWith('post-lower-deflect-'));
    expect(deflectors.length).toBe(2);
    for (const def of deflectors) {
      // >= 30u clear distance from return rail inner walls (x=45 / x=287)
      const railWallX = def.x < layout.playfieldCenterX ? 45 : 287;
      expect(Math.abs(def.x - railWallX) - def.radius).toBeGreaterThanOrEqual(30);
    }
    const leftTargets = layout.dropTargets.filter((t) => (t.bank ?? 'left') === 'left');
    const rightTargets = layout.dropTargets.filter((t) => t.bank === 'right');
    expect(leftTargets.length).toBe(3);
    expect(rightTargets.length).toBe(2);
    for (const t of layout.dropTargets) {
      expect(t.ax).toBeGreaterThan(layout.bounds.left);
      expect(t.ax).toBeLessThan(layout.launchLane.dividerX);
      expect(t.ay).toBeGreaterThan(640);
      expect(t.by).toBeLessThan(WORLD_HEIGHT);
    }

    // Check every M2.5b Table 1 stage (1, 2, 3), sandbox spawns, and Boss lower summon slots
    const roomConfigs = [
      { mode: 'sandbox' as const },
      { mode: 'dungeon' as const, tableNumber: 1 as const, stage: 1 as const },
      { mode: 'dungeon' as const, tableNumber: 1 as const, stage: 2 as const },
      { mode: 'dungeon' as const, tableNumber: 1 as const, stage: 3 as const },
    ];
    const topDividerBotCaps = layout.postCaps.filter((c) => c.id.startsWith('top-lane-cap-bot-'));

    for (const cfg of roomConfigs) {
      const sim = createRoomSimulation(640, 2026, cfg);
      const checkTargets = [
        ...sim.enemies.map((e) => ({ x: e.x, y: e.y, radius: e.radius })),
        ...(cfg.mode === 'dungeon' && cfg.stage === 3
          ? [
              { x: 106, y: 902, radius: 17 },
              { x: 212, y: 902, radius: 17 },
            ]
          : []),
      ];

      for (const enemy of checkTargets) {
        const ringDist = Math.hypot(enemy.x - layout.captureRing.x, enemy.y - layout.captureRing.y);
        expect(ringDist).toBeGreaterThan(enemy.radius + layout.captureRing.radius);

        for (const bumper of layout.bumpers) {
          const bDist = Math.hypot(enemy.x - bumper.x, enemy.y - bumper.y);
          expect(bDist).toBeGreaterThan(enemy.radius + bumper.radius + BALL_RADIUS * 2);
        }

        for (const def of deflectors) {
          const defDist = Math.hypot(enemy.x - def.x, enemy.y - def.y);
          expect(defDist - enemy.radius - def.radius).toBeGreaterThanOrEqual(28);
        }

        if (layout.campHole) {
          const campDist = Math.hypot(enemy.x - layout.campHole.x, enemy.y - layout.campHole.y);
          expect(campDist).toBeGreaterThan(enemy.radius + layout.campHole.radius + BALL_RADIUS * 2);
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
          expect(gpDist).toBeGreaterThan(enemy.radius + layout.guardPost.radius + BALL_RADIUS * 2);
        }

        for (const cap of topDividerBotCaps) {
          if (enemy.y < 200) {
            expect(enemy.y - enemy.radius - (cap.y + cap.radius)).toBeGreaterThanOrEqual(28);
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
  it('stays on lower deck at plunger rest, switches one-way across y=640 with ±24u hysteresis, and keeps 580 mode blindspot-free', () => {
    const cam = createCameraState(1280, 640, 'discrete-640');
    expect(cam.activeDeck).toBe('lower');
    expect(cam.cameraY).toBe(640);

    // Resting at plunger stays pinned at bottom
    updateCameraState(
      cam,
      [{ y: 1240, inLaunchLane: true, atPlungerRest: true, respawnTimer: 0 }],
      1 / 60,
    );
    expect(cam.activeDeck).toBe('lower');
    expect(cam.targetY).toBe(640);

    // Ball inside hysteresis band (620 > 616) stays on lower deck
    updateCameraState(
      cam,
      [{ y: 620, inLaunchLane: true, atPlungerRest: false, respawnTimer: 0 }],
      1 / 60,
    );
    expect(cam.activeDeck).toBe('lower');

    // Ball crosses above 616 -> switches once to upper deck
    updateCameraState(
      cam,
      [{ y: 600, inLaunchLane: true, atPlungerRest: false, respawnTimer: 0 }],
      1 / 60,
    );
    expect(cam.activeDeck).toBe('upper');
    expect(cam.targetY).toBe(0);

    // Ball dipping slightly into hysteresis band (650 < 664) stays on upper deck
    updateCameraState(
      cam,
      [{ y: 650, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 }],
      1 / 60,
    );
    expect(cam.activeDeck).toBe('upper');

    // Ball falls below 664 -> switches smoothly to lower deck
    updateCameraState(
      cam,
      [{ y: 670, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 }],
      1 / 60,
    );
    expect(cam.activeDeck).toBe('lower');
    expect(cam.targetY).toBe(640);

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
  it('runs 20 deterministic seeds x 45s with disabled auto-unstuck and guarantees zero jams (>2.5s in 20u radius), zero NaN, and zero tunneling', () => {
    const SEEDS = 20;
    const DURATION_SEC = 45;
    const FPS = 60;
    const FRAME_DT = 1 / FPS;
    const TOTAL_FRAMES = DURATION_SEC * FPS;
    const MAX_DWELL_SECONDS = 2.5;
    const DWELL_RADIUS_SQ = 20 * 20;

    let worstDwellSec = 0;

    for (let s = 0; s < SEEDS; s += 1) {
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
  }, 30_000);

  it('passes zero-rescue anti-jam fuzz tests on M3 Table 2 (Crystal Mine) and Table 3 (Starlight Ruins)', () => {
    const FRAME_DT = 1 / 60;
    const SECONDS_PER_SEED = 18;
    const TOTAL_FRAMES = SECONDS_PER_SEED * 60;
    const DWELL_RADIUS_SQ = 5 * 5;
    const MAX_DWELL_SECONDS = 3.5;

    for (const tableNumber of [2, 3] as const) {
      const layout = buildTwinDeckTableLayout(tableNumber);
      expect(layout.tableNumber).toBe(tableNumber);
      expect(layout.metrics!.launchLaneWidth).toBeGreaterThanOrEqual(28);
      expect(layout.metrics!.upperCenterDrainGap).toBeGreaterThanOrEqual(40);
      expect(layout.metrics!.upperCenterDrainGap).toBeLessThanOrEqual(52);

      for (const seed of [2101, 3102, 4103, 5104]) {
        const sim = createRoomSimulation(640, seed, {
          mode: 'dungeon',
          tableNumber,
          stage: ((seed % 3) + 1) as 1 | 2 | 3,
          disableBreezeNudge: true,
        });
        const fuzzRng = createSeededRng(seed ^ (tableNumber * 0x51a7));

        let anchorX = sim.world.ball.x;
        let anchorY = sim.world.ball.y;
        let dwellSec = 0;
        let leftHold = 0;
        let rightHold = 0;
        let leftCooldown = 0;
        let rightCooldown = 0;
        let targetCharge = 0.55 + fuzzRng.next() * 0.43;

        for (let frame = 0; frame < TOTAL_FRAMES; frame += 1) {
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
      }
    }
  }, 30_000);
});
