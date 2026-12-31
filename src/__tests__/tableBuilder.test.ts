import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createCameraState,
  resolveViewportHeight,
  updateCameraState,
} from '../engine/cameraController';
import {
  RAMP_SHADOW_OFFSET_X,
  RAMP_SHADOW_OFFSET_Y,
  RAMP_WIREFORM_HALF_WIDTH,
} from '../engine/elevatedRamp';
import {
  advancePhysicsFrame,
  BALL_RADIUS,
  createPhysicsWorld,
  type FlipperInput,
  MAX_BALL_SPEED,
  RAMP_MAX_RIDE_SPEED,
  RAMP_MIN_RIDE_SPEED,
} from '../engine/physics';
import { buildTwinDeckTableLayout, TABLE_WIDTH, WORLD_HEIGHT } from '../engine/tableBuilder';
import { createRoomSimulation, getRoomHudSnapshot, stepRoomFrame } from '../engine/tableSimulation';
import { getDiverterBladeTip } from '../engine/upperDiverter';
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

function segmentToSegmentDist(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): number {
  const ccw = (p1x: number, p1y: number, p2x: number, p2y: number, p3x: number, p3y: number) =>
    (p3y - p1y) * (p2x - p1x) - (p2y - p1y) * (p3x - p1x);
  const d1 = ccw(ax, ay, bx, by, cx, cy);
  const d2 = ccw(ax, ay, bx, by, dx, dy);
  const d3 = ccw(cx, cy, dx, dy, ax, ay);
  const d4 = ccw(cx, cy, dx, dy, bx, by);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return 0;
  }
  return Math.min(
    pointToSegmentDist(ax, ay, cx, cy, dx, dy),
    pointToSegmentDist(bx, by, cx, cy, dx, dy),
    pointToSegmentDist(cx, cy, ax, ay, bx, by),
    pointToSegmentDist(dx, dy, ax, ay, bx, by),
  );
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

  it('keeps all colliders in legal bounds and zero overlap across Tables 1-5 x Stages 1-3 x 3 variants', () => {
    for (const tableNumber of [1, 2, 3, 4, 5] as const) {
      const layout = buildTwinDeckTableLayout(tableNumber);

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

      if (tableNumber === 5) {
        // Dedicated single-screen high-density gothic clocktower arena (y = 640..1280)
        expect(layout.singleScreen).toBe(true);
        expect(layout.bounds.top).toBe(676);
        expect(layout.captureRing).toBeUndefined();
        expect(layout.flippers.upperLeft).toBeUndefined();
        expect(layout.flippers.upperRight).toBeUndefined();
        expect(layout.elevatedRamps?.length ?? 0).toBe(0);
        expect(layout.lockVault).toBeUndefined();
        expect(layout.diverter).toBeUndefined();
        expect(layout.campHole).toBeUndefined();
        expect(layout.myceliumRing).toBeUndefined();
        expect(layout.braziers?.length ?? 0).toBe(0);

        // 10 high-density mechanism groups
        const topDividers5 = layout.walls.filter((w) => w.id.startsWith('top-lane-divider-'));
        expect(topDividers5.length).toBe(2);
        expect(layout.rollovers.length).toBe(3);
        expect(layout.spinners?.length).toBe(2);
        expect(layout.upperBallista).toBeDefined();
        expect(layout.upperBallista!.side).toBe('left');
        expect(layout.upperSaucer).toBeDefined();
        expect(layout.bumpers.length).toBe(3);
        expect(layout.pressurePlates?.length).toBe(1);
        expect(layout.chestSafeSlots?.length).toBe(3);
        expect(layout.guardPost?.durationSeconds).toBe(9);
        expect(layout.belfryGears?.length).toBe(2);
        expect(layout.phantomPendulum).toBeDefined();
        expect(layout.phantomPendulum!.x).toBe(166);
        expect(layout.phantomPendulum!.y).toBe(952);

        // Left 3 Physical Drop Targets (dropOnHit: true) & Right 3 Chrono Standup Targets
        const t5Left = layout.dropTargets.filter((t) => (t.bank ?? 'left') === 'left');
        const t5Right = layout.dropTargets.filter((t) => t.bank === 'right');
        expect(t5Left.length).toBe(3);
        expect(t5Left.every((t) => t.dropOnHit === true)).toBe(true);
        expect(t5Right.length).toBe(3);
        expect(t5Right.every((t) => !t.dropOnHit)).toBe(true);

        // Verify giant Boss (166, 796 r=28) & P1 shield towers (94, 852 / 238, 852 r=17) clearances >= 28u
        const sim5 = createRoomSimulation(640, 2026, { mode: 'dungeon', tableNumber: 5, stage: 3 });
        const boss5 = sim5.enemies.find((e) => e.isBoss)!;
        const anchors5 = sim5.enemies.filter((e) => !e.isBoss);
        expect(boss5.radius).toBe(28);
        expect(anchors5.length).toBe(2);

        // Top 2 dividers: center lane width >= 28u, clearance to top arch >= 28u, clearance to Boss >= 28u
        const archWalls5 = layout.walls.filter((w) => w.id.startsWith('arch-'));
        const distToArch5 = (px: number, py: number): number => {
          let m = Number.POSITIVE_INFINITY;
          for (const seg of archWalls5) {
            const d = pointToSegmentDist(px, py, seg.ax, seg.ay, seg.bx, seg.by);
            if (d < m) m = d;
          }
          return m;
        };
        expect(distToArch5(boss5.x, boss5.y) - boss5.radius).toBeGreaterThanOrEqual(36);
        const topCaps5 = layout.postCaps.filter((p) => p.id.startsWith('top-lane-cap-'));
        expect(topCaps5.length).toBe(4);
        for (const cap of topCaps5) {
          expect(distToArch5(cap.x, cap.y) - cap.radius).toBeGreaterThanOrEqual(28);
          expect(
            Math.hypot(cap.x - boss5.x, cap.y - boss5.y) - cap.radius - boss5.radius,
          ).toBeGreaterThanOrEqual(28);
        }
        expect(
          Math.abs(topDividers5[1]!.ax - topDividers5[0]!.ax) - 2 * topCaps5[0]!.radius,
        ).toBeGreaterThanOrEqual(28);

        // Pairwise clearances >= 28u across ALL enemies, 3 midfield bumpers, left ballista, right saucer, and chest safe slots
        const solidCircles = [
          ...sim5.enemies.map((e) => ({ x: e.x, y: e.y, r: e.radius, kind: 'enemy' as const })),
          ...layout.bumpers.map((b) => ({ x: b.x, y: b.y, r: b.radius, kind: 'bumper' as const })),
        ];
        for (let i = 0; i < solidCircles.length; i += 1) {
          const a = solidCircles[i]!;
          expect(a.x - a.r - layout.bounds.left).toBeGreaterThanOrEqual(28);
          expect(layout.launchLane.dividerX - (a.x + a.r)).toBeGreaterThanOrEqual(28);
          for (let j = i + 1; j < solidCircles.length; j += 1) {
            const b = solidCircles[j]!;
            expect(Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r).toBeGreaterThanOrEqual(28);
          }
          if (layout.upperBallista) {
            const bd =
              Math.hypot(a.x - layout.upperBallista.pos.x, a.y - layout.upperBallista.pos.y) -
              a.r -
              layout.upperBallista.captureRadius;
            expect(bd).toBeGreaterThanOrEqual(28);
          }
          if (layout.upperSaucer) {
            const sd =
              Math.hypot(a.x - layout.upperSaucer.pos.x, a.y - layout.upperSaucer.pos.y) -
              a.r -
              layout.upperSaucer.outerRadius;
            expect(sd).toBeGreaterThanOrEqual(28);
          }
          for (const slot of layout.chestSafeSlots ?? []) {
            expect(Math.hypot(a.x - slot.x, a.y - slot.y) - a.r - 15).toBeGreaterThanOrEqual(28);
          }
        }
        // Pressure plate clearance to all solid circles >= 28u
        const plate5 = layout.pressurePlates![0]!;
        for (const a of solidCircles) {
          expect(
            Math.hypot(a.x - plate5.x, a.y - plate5.y) - a.r - plate5.radius,
          ).toBeGreaterThanOrEqual(28);
        }
        continue;
      }

      const capRing = layout.captureRing!;
      expect(capRing.x).toBe(166);
      expect(capRing.y).toBe(210);

      // Check capture ring vs bumpers and Table 3 star-wheel
      for (const bumper of layout.bumpers) {
        const dist = Math.hypot(bumper.x - capRing.x, bumper.y - capRing.y);
        expect(dist).toBeGreaterThan(bumper.radius + capRing.radius + 8);
      }
      if (layout.starWheel) {
        const sw = layout.starWheel;
        const dist = Math.hypot(sw.x - capRing.x, sw.y - capRing.y);
        expect(dist).toBeGreaterThan(sw.radius + capRing.radius + 8);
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
      if (tableNumber === 4) {
        expect(layout.forgeAnvil).toBeDefined();
        expect(layout.myceliumRing?.theme).toBe('bellows');
        expect(layout.guardPost?.durationSeconds).toBe(9);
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
      expect(layout.bumpers.some((b) => b.id === 'bumper-lower-left')).toBe(false);
      const deflectors = layout.postCaps.filter((c) => c.id.startsWith('post-lower-deflect-'));
      expect(deflectors.length).toBe(0);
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
          const capDist = pointToSegmentDist(capRing.x, capRing.y, t.ax, t.ay, t.bx, t.by);
          expect(capDist).toBeGreaterThan(capRing.radius + 28);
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
        tableNumber: 1 | 2 | 3 | 4 | 5;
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
          const ringDist = Math.hypot(enemy.x - capRing.x, enemy.y - capRing.y);
          expect(ringDist).toBeGreaterThan(enemy.radius + capRing.radius);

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

  it('gates predictive downward switch past upper flipper tips, never yanks camera down while ball is on upper deck, and recovers via emergency upper break & dwell timer', () => {
    // 1. High-speed downward balls STILL inside the upper deck (above/at upper flippers y <= 617)
    // must NOT prematurely switch the camera to the lower deck
    const upperGuardCam = createCameraState(1280, 640, 'discrete-640');
    upperGuardCam.activeDeck = 'upper';
    upperGuardCam.cameraY = 0;
    upperGuardCam.targetY = 0;
    upperGuardCam.switchCooldown = 0;
    for (const sample of [
      { y: 480, vy: 1090 }, // mid-upper bumper/enemy ricochet
      { y: 540, vy: 700 }, // above upper inlanes
      { y: 585, vy: 450 }, // at upper flipper pivot (y=578)
      { y: 612, vy: 240 }, // grazing upper flipper tip (~607 + 8.5 = 615.5)
    ]) {
      updateCameraState(
        upperGuardCam,
        [{ ...sample, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 }],
        1 / 60,
      );
      expect(upperGuardCam.activeDeck).toBe('upper');
      expect(upperGuardCam.targetY).toBe(0);
    }

    // 2. Predictive lower lead AFTER clearing upper flipper tips: y=620 >= 618 with vy=240 -> 620 + 36 = 656 > 640
    const leadCam = createCameraState(1280, 640, 'discrete-640');
    leadCam.activeDeck = 'upper';
    leadCam.cameraY = 0;
    leadCam.targetY = 0;
    leadCam.switchCooldown = 0;
    updateCameraState(
      leadCam,
      [{ y: 620, vy: 240, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 }],
      1 / 60,
    );
    expect(leadCam.activeDeck).toBe('lower');
    expect(leadCam.targetY).toBe(640);

    // 3. Fast-drop cooldown bypass: once past upper flipper tips (y=620 >= 618), vy=450 > 400 breaks cooldown immediately
    const fastCam = createCameraState(1280, 640, 'discrete-640');
    fastCam.activeDeck = 'upper';
    fastCam.cameraY = 0;
    fastCam.targetY = 0;
    fastCam.switchCooldown = 0.3;
    updateCameraState(
      fastCam,
      [{ y: 620, vy: 450, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 }],
      1 / 60,
    );
    expect(fastCam.activeDeck).toBe('lower');
    expect(fastCam.targetY).toBe(640);

    // 4. Upward weak-shot debounce: crossing y=590 with weak vy=-120 (apex ~580 > 560) stays on lower deck
    const upCam = createCameraState(1280, 640, 'discrete-640');
    upCam.activeDeck = 'lower';
    upCam.cameraY = 640;
    upCam.targetY = 640;
    upCam.switchCooldown = 0;
    updateCameraState(
      upCam,
      [{ y: 590, vy: -120, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 }],
      1 / 60,
    );
    expect(upCam.activeDeck).toBe('lower');

    // Strong upward shot (y=590, vy=-460 -> apex ~447 <= 560) switches cleanly to upper deck
    updateCameraState(
      upCam,
      [{ y: 590, vy: -460, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 }],
      1 / 60,
    );
    expect(upCam.activeDeck).toBe('upper');
    expect(upCam.targetY).toBe(0);
    // SmoothDamp anti-nausea cap still enforced on fast upward switch
    expect(Math.abs(640 - upCam.cameraY)).toBeLessThanOrEqual(1450 / 60 + 0.05);

    // 5. Emergency upper break: ball deep in upper deck (e.g. Starlight Warp Vortex y=468) breaks cooldown immediately
    const warpCam = createCameraState(1280, 640, 'discrete-640');
    warpCam.activeDeck = 'lower';
    warpCam.cameraY = 640;
    warpCam.targetY = 640;
    warpCam.switchCooldown = 0.3;
    updateCameraState(
      warpCam,
      [{ y: 468, vy: -560, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 }],
      1 / 60,
    );
    expect(warpCam.activeDeck).toBe('upper');
    expect(warpCam.targetY).toBe(0);

    // 6. Upper dwell recovery: ball cradled/resting on upper flipper (y=578, vy=0) recovers to upper deck
    const dwellCam = createCameraState(1280, 640, 'discrete-640');
    dwellCam.activeDeck = 'lower';
    dwellCam.cameraY = 640;
    dwellCam.targetY = 640;
    dwellCam.switchCooldown = 0;
    for (let f = 0; f < 20; f += 1) {
      updateCameraState(
        dwellCam,
        [{ y: 578, vy: 0, inLaunchLane: false, atPlungerRest: false, respawnTimer: 0 }],
        1 / 60,
      );
    }
    expect(dwellCam.activeDeck).toBe('upper');
    expect(dwellCam.targetY).toBe(0);
  });
});

describe('M2.5a Headless Fuzz Anti-Jam Suite (disableBreezeNudge: true, observe-only loop detection)', () => {
  const yieldEventLoop = () => new Promise<void>((resolve) => setImmediate(resolve));

  function runZeroRescueFuzzSeed(
    seed: number,
    options: { mode: 'sandbox' | 'dungeon'; tableNumber: 1 | 2 | 3 | 4 | 5; stage?: 1 | 2 | 3 },
    durationSec: number,
    rngSalt: number,
  ): { worstDwellSec: number; totalHits: number } {
    const FPS = 60;
    const FRAME_DT = 1 / FPS;
    const TOTAL_FRAMES = durationSec * FPS;
    const MAX_DWELL_SECONDS = 2.5;
    const DWELL_RADIUS_SQ = 20 * 20;

    const sim = createRoomSimulation(640, seed, {
      mode: options.mode,
      tableNumber: options.tableNumber,
      ...(options.stage ? { stage: options.stage } : {}),
      disableBreezeNudge: true,
    });
    const fuzzRng = createSeededRng(seed * 7919 + rngSalt);
    const dwellByBall = new Map<
      number,
      { anchorX: number; anchorY: number; dwellSec: number; pivotStallSec: number }
    >();

    let targetCharge = 0.48 + fuzzRng.next() * 0.5;
    let leftHold = 0;
    let leftCooldown = 0;
    let rightHold = 0;
    let rightCooldown = 0;
    let worstDwellSec = 0;

    for (let frame = 0; frame < TOTAL_FRAMES && sim.status === 'playing'; frame += 1) {
      const primary = sim.world.ball;

      // Deterministic randomized flipper pulses (single-hold cap < 0.8s: 0.08s..0.38s)
      leftHold = Math.max(0, leftHold - FRAME_DT);
      leftCooldown = Math.max(0, leftCooldown - FRAME_DT);
      rightHold = Math.max(0, rightHold - FRAME_DT);
      rightCooldown = Math.max(0, rightCooldown - FRAME_DT);

      let plungerHeld = false;
      if (primary.atPlungerRest) {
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

      // Check EVERY active ball (primary + multiball + ghost balls) for containment, NaN, dwell, and pivot stall
      const activeIds = new Set<number>();
      for (const b of sim.world.balls) {
        activeIds.add(b.id);
        expect(Number.isFinite(b.x)).toBe(true);
        expect(Number.isFinite(b.y)).toBe(true);
        expect(Number.isFinite(b.vx)).toBe(true);
        expect(Number.isFinite(b.vy)).toBe(true);
        expect(b.x).toBeGreaterThanOrEqual(sim.layout.bounds.left + BALL_RADIUS - 1.5);
        expect(b.x).toBeLessThanOrEqual(sim.layout.bounds.right - BALL_RADIUS + 1.5);
        expect(b.y).toBeGreaterThanOrEqual(sim.layout.bounds.top + BALL_RADIUS - 1.5);

        const exempt = b.atPlungerRest || b.respawnTimer > 0 || b.campHoldTimer > 0;
        let rec = dwellByBall.get(b.id);
        if (!rec || exempt) {
          rec = { anchorX: b.x, anchorY: b.y, dwellSec: 0, pivotStallSec: 0 };
          dwellByBall.set(b.id, rec);
          continue;
        }

        // Verify zero > 1.0s low-speed stalling atop any resting flipper pivot
        const speed = Math.hypot(b.vx, b.vy);
        let nearRestingPivot = false;
        for (const fl of sim.world.allFlippers) {
          if (
            !fl.pressed &&
            Math.hypot(b.x - fl.pivot.x, b.y - fl.pivot.y) < fl.radius + BALL_RADIUS + 14
          ) {
            nearRestingPivot = true;
            break;
          }
        }
        if (nearRestingPivot && speed < 25) {
          rec.pivotStallSec += FRAME_DT;
          expect(
            rec.pivotStallSec,
            `T${options.tableNumber} ${options.mode} seed ${seed} ball ${b.id} stalled near resting flipper pivot (${b.x.toFixed(1)}, ${b.y.toFixed(1)}) for ${rec.pivotStallSec.toFixed(2)}s`,
          ).toBeLessThanOrEqual(1.0);
        } else {
          rec.pivotStallSec = 0;
        }

        const dx = b.x - rec.anchorX;
        const dy = b.y - rec.anchorY;
        if (dx * dx + dy * dy > DWELL_RADIUS_SQ) {
          rec.anchorX = b.x;
          rec.anchorY = b.y;
          rec.dwellSec = 0;
        } else {
          rec.dwellSec += FRAME_DT;
          if (rec.dwellSec > worstDwellSec) worstDwellSec = rec.dwellSec;
          expect(
            rec.dwellSec,
            `T${options.tableNumber} ${options.mode} seed ${seed} ball ${b.id} jammed at (${b.x.toFixed(1)}, ${b.y.toFixed(1)}) for ${rec.dwellSec.toFixed(2)}s`,
          ).toBeLessThanOrEqual(MAX_DWELL_SECONDS);
        }
      }
      for (const id of dwellByBall.keys()) {
        if (!activeIds.has(id)) dwellByBall.delete(id);
      }
    }

    expect(sim.world.breezeCount).toBe(0);
    expect(sim.world.loopDetectedCount).toBe(0);
    const hud = getRoomHudSnapshot(sim);
    expect(hud.totalHits).toBeGreaterThan(0);
    return { worstDwellSec, totalHits: hud.totalHits };
  }

  it('runs 20 deterministic seeds x 45s on Table 1 sandbox with observe-only loop detection and guarantees zero jams, zero loops, zero NaN, and zero tunneling', async () => {
    let worstDwellSec = 0;
    for (let s = 0; s < 20; s += 1) {
      if (s > 0 && s % 4 === 0) await yieldEventLoop();
      const res = runZeroRescueFuzzSeed(1001 + s, { mode: 'sandbox', tableNumber: 1 }, 45, 17);
      if (res.worstDwellSec > worstDwellSec) worstDwellSec = res.worstDwellSec;
    }
    expect(worstDwellSec).toBeLessThanOrEqual(2.5);
  }, 60_000);

  it('passes strict zero-rescue anti-jam & loop-detection fuzz tests on Tables 2, 3 (incl. seed 53038), 4, and 5 (Shadow Belfry) across all active balls', async () => {
    for (const tableNumber of [2, 3, 4, 5] as const) {
      for (let s = 0; s < 20; s += 1) {
        if (s > 0 && s % 4 === 0) await yieldEventLoop();
        const seed = tableNumber === 3 && s === 0 ? 53038 : tableNumber * 1000 + 101 + s;
        runZeroRescueFuzzSeed(
          seed,
          {
            mode: 'dungeon',
            tableNumber,
            stage: tableNumber === 5 ? 3 : (((s % 3) + 1) as 1 | 2 | 3),
          },
          45,
          tableNumber * 31,
        );
      }
    }
  }, 120_000);

  it('passes strict zero-rescue anti-jam & loop-detection fuzz tests on Table 1 dungeon mode (20 seeds x 45s with all dungeon gimmicks & active balls)', async () => {
    for (let s = 0; s < 20; s += 1) {
      if (s > 0 && s % 4 === 0) await yieldEventLoop();
      runZeroRescueFuzzSeed(
        1101 + s,
        { mode: 'dungeon', tableNumber: 1, stage: ((s % 3) + 1) as 1 | 2 | 3 },
        45,
        19,
      );
    }
  }, 60_000);
});

describe('Dungeon Gimmicks Geometry Clearance & Renderer Performance Hygiene', () => {
  it('verifies zero overlap and >= 28u solid clearance for pressure plates, braziers, chest slots, and Table 1-4 unique gimmicks', () => {
    for (const tableNumber of [1, 2, 3, 4] as const) {
      const layout = buildTwinDeckTableLayout(tableNumber);
      const plates = layout.pressurePlates ?? [];
      const braziers = layout.braziers ?? [];
      const chestSlots = layout.chestSafeSlots ?? [];

      expect(plates.length).toBe(1);
      expect(plates.every((p) => p.deck === 'upper')).toBe(true);
      expect(braziers.length).toBe(3);
      expect(chestSlots.length).toBeGreaterThanOrEqual(3);

      // Elevated Wireform Ramp LUT validity, compact single-side bounds, zero campHole occlusion & >=28u entrance clearance
      const ramps = layout.elevatedRamps ?? [];
      expect(ramps.length).toBe(1);
      const ramp = ramps[0]!;
      expect(ramp.deck).toBe('lower');
      expect(ramp.lut.length).toBeGreaterThanOrEqual(33);
      expect(ramp.lut.length).toBeLessThanOrEqual(49);
      // Compact single-side arc (~40%-50% shorter than legacy ~620u cross-table arc)
      expect(ramp.totalLength).toBeGreaterThanOrEqual(300);
      expect(ramp.totalLength).toBeLessThanOrEqual(390);
      const nominalRideSpeed = (RAMP_MIN_RIDE_SPEED + RAMP_MAX_RIDE_SPEED) * 0.5;
      const nominalFlightSeconds = ramp.totalLength / nominalRideSpeed;
      expect(nominalFlightSeconds).toBeGreaterThanOrEqual(0.45);
      expect(nominalFlightSeconds).toBeLessThanOrEqual(0.7);
      expect(ramp.entryWidth).toBeGreaterThanOrEqual(48);
      expect(ramp.entryWidth).toBeLessThanOrEqual(54);
      expect(ramp.entryX).toBeGreaterThanOrEqual(104);
      expect(ramp.entryX).toBeLessThanOrEqual(120);
      expect(ramp.entryY).toBeGreaterThanOrEqual(795);
      expect(ramp.entryY).toBeLessThanOrEqual(835);
      expect(ramp.guideArrows.length).toBe(3);
      expect(ramp.lut[0]!.z).toBe(0);
      expect(ramp.lut[ramp.lut.length - 1]!.z).toBe(0);
      expect(Math.max(...ramp.lut.map((s) => s.z))).toBeGreaterThanOrEqual(0.95);
      for (const s of ramp.lut) {
        expect(Number.isFinite(s.x)).toBe(true);
        expect(Number.isFinite(s.y)).toBe(true);
        expect(Number.isFinite(s.tx)).toBe(true);
        expect(Number.isFinite(s.ty)).toBe(true);
        expect(s.x).toBeGreaterThan(layout.bounds.left + 12);
        expect(s.x).toBeLessThan(layout.launchLane.dividerX - 12);
        // Never crosses center axis (playfieldCenterX) — stays tucked on left vertical band
        expect(s.x).toBeLessThan(layout.playfieldCenterX - 30);
        // Never crosses DECK_SPLIT_Y = 640 or camera switch threshold y < 604 (stays >= 685)
        expect(s.y).toBeGreaterThanOrEqual(685);
        expect(s.y).toBeLessThanOrEqual(1140);
        expect(s.z).toBeGreaterThanOrEqual(0);
        expect(s.z).toBeLessThanOrEqual(1);

        // Hard zero-occlusion constraint against campHole (spine, outer wireform rails, and drop shadow)
        if (layout.campHole) {
          const minCampClearance = layout.campHole.radius + 24;
          const nx = -s.ty;
          const ny = s.tx;
          const checkPts = [
            [s.x, s.y],
            [s.x + RAMP_SHADOW_OFFSET_X, s.y + RAMP_SHADOW_OFFSET_Y],
            [s.x + nx * RAMP_WIREFORM_HALF_WIDTH, s.y + ny * RAMP_WIREFORM_HALF_WIDTH],
            [s.x - nx * RAMP_WIREFORM_HALF_WIDTH, s.y - ny * RAMP_WIREFORM_HALF_WIDTH],
            [
              s.x + RAMP_SHADOW_OFFSET_X + nx * RAMP_WIREFORM_HALF_WIDTH,
              s.y + RAMP_SHADOW_OFFSET_Y + ny * RAMP_WIREFORM_HALF_WIDTH,
            ],
            [
              s.x + RAMP_SHADOW_OFFSET_X - nx * RAMP_WIREFORM_HALF_WIDTH,
              s.y + RAMP_SHADOW_OFFSET_Y - ny * RAMP_WIREFORM_HALF_WIDTH,
            ],
          ] as const;
          for (const [px, py] of checkPts) {
            expect(
              Math.hypot(px - layout.campHole.x, py - layout.campHole.y),
              `Table ${tableNumber} ramp encroaches on campHole`,
            ).toBeGreaterThanOrEqual(minCampClearance);
          }
        }
      }
      // Entrance clearance >= 28u against all bumpers, postCaps, and left return rail
      expect(ramp.entryX - 45).toBeGreaterThanOrEqual(28);
      for (const bumper of layout.bumpers) {
        const gap =
          Math.hypot(ramp.entryX - bumper.x, ramp.entryY - bumper.y) -
          ramp.entryWidth * 0.5 -
          bumper.radius;
        expect(
          gap,
          `Table ${tableNumber} ramp entrance too close to ${bumper.id}`,
        ).toBeGreaterThanOrEqual(28);
      }
      for (const cap of layout.postCaps) {
        const gap =
          Math.hypot(ramp.entryX - cap.x, ramp.entryY - cap.y) - ramp.entryWidth * 0.5 - cap.radius;
        expect(
          gap,
          `Table ${tableNumber} ramp entrance too close to ${cap.id}`,
        ).toBeGreaterThanOrEqual(28);
      }

      // Unobstructed golden shooting corridor: segment from right flipper sweet spot
      // (contactFrac = 0.58 at mid-sweep strike pose) to ramp entrance center must keep >= 16u
      // clear radius (ball radius 11u + 5u safety margin) from EVERY lower-deck static collider
      // including bumpers, deflector posts, walls, slingshots, and the raised center guard post.
      const rf = layout.flippers.right;
      const strikeAngle = rf.restAngle + 0.22;
      const sDirX = Math.cos(strikeAngle);
      const sDirY = Math.sin(strikeAngle);
      const sUpNx = -sDirY;
      const sUpNy = sDirX;
      const sweetX = rf.pivot.x + sDirX * (0.58 * rf.length) + sUpNx * (BALL_RADIUS + rf.radius);
      const sweetY = rf.pivot.y + sDirY * (0.58 * rf.length) + sUpNy * (BALL_RADIUS + rf.radius);
      const CORRIDOR_MIN_RADIUS = 16;

      for (const bumper of layout.bumpers) {
        if (bumper.y < 640) continue;
        const clear =
          pointToSegmentDist(bumper.x, bumper.y, sweetX, sweetY, ramp.entryX, ramp.entryY) -
          bumper.radius;
        expect(
          clear,
          `Table ${tableNumber} ${bumper.id} encroaches on right-flipper ramp shot corridor`,
        ).toBeGreaterThanOrEqual(CORRIDOR_MIN_RADIUS);
      }
      for (const cap of layout.postCaps) {
        if (cap.y < 640) continue;
        const clear =
          pointToSegmentDist(cap.x, cap.y, sweetX, sweetY, ramp.entryX, ramp.entryY) - cap.radius;
        expect(
          clear,
          `Table ${tableNumber} ${cap.id} encroaches on right-flipper ramp shot corridor`,
        ).toBeGreaterThanOrEqual(CORRIDOR_MIN_RADIUS);
      }
      if (layout.guardPost) {
        const gp = layout.guardPost;
        const clear =
          pointToSegmentDist(gp.x, gp.y, sweetX, sweetY, ramp.entryX, ramp.entryY) - gp.radius;
        expect(
          clear,
          `Table ${tableNumber} ${gp.id} encroaches on right-flipper ramp shot corridor`,
        ).toBeGreaterThanOrEqual(CORRIDOR_MIN_RADIUS);
      }
      for (const wall of layout.walls) {
        if (Math.max(wall.ay, wall.by) < 640) continue;
        const clear = segmentToSegmentDist(
          wall.ax,
          wall.ay,
          wall.bx,
          wall.by,
          sweetX,
          sweetY,
          ramp.entryX,
          ramp.entryY,
        );
        expect(
          clear,
          `Table ${tableNumber} wall ${wall.id} encroaches on right-flipper ramp shot corridor`,
        ).toBeGreaterThanOrEqual(CORRIDOR_MIN_RADIUS);
      }
      for (const sling of layout.slingshots) {
        const edges = [
          [sling.p0, sling.p1],
          [sling.p1, sling.p2],
          [sling.p2, sling.p0],
        ] as const;
        for (const [a, b] of edges) {
          const clear = segmentToSegmentDist(
            a.x,
            a.y,
            b.x,
            b.y,
            sweetX,
            sweetY,
            ramp.entryX,
            ramp.entryY,
          );
          expect(
            clear,
            `Table ${tableNumber} ${sling.id} encroaches on right-flipper ramp shot corridor`,
          ).toBeGreaterThanOrEqual(CORRIDOR_MIN_RADIUS);
        }
      }
      // Exit aligns cleanly inside left inlane channel (between left divider x=46 & left slingshot x=78)
      expect(ramp.exitX).toBeGreaterThan(46 + BALL_RADIUS);
      expect(ramp.exitX).toBeLessThan(78 - BALL_RADIUS);
      expect(ramp.exitDirY).toBeGreaterThan(0.8);

      // Lock Vault geometry, clearances, zero campHole occlusion & unobstructed left-flipper corridor
      const vault = layout.lockVault;
      expect(vault, `Table ${tableNumber} missing lockVault`).toBeDefined();
      if (vault) {
        expect(vault.deck).toBe('lower');
        expect(vault.dropTargets.length).toBe(3);
        expect(vault.storageSlots.length).toBe(2);
        expect(vault.scoopRadius).toBeGreaterThanOrEqual(18);
        expect(vault.scoopRadius).toBeLessThanOrEqual(20);
        // Vault stays strictly on lower-right half, zero conflict with left elevated ramp
        expect(vault.bankLeft.x).toBeGreaterThan(layout.playfieldCenterX + 30);
        expect(vault.center.x).toBeGreaterThanOrEqual(225);
        expect(vault.center.x).toBeLessThanOrEqual(292);
        expect(vault.center.y).toBeGreaterThanOrEqual(745);
        expect(vault.center.y).toBeLessThanOrEqual(855);
        for (const t of vault.dropTargets) {
          expect(t.length).toBeGreaterThanOrEqual(20);
          expect(t.length).toBeLessThanOrEqual(22);
          expect(t.ax).toBeGreaterThan(layout.bounds.left + 12);
          expect(t.bx).toBeLessThanOrEqual(287);
        }
        // Storage slots tucked strictly left of right return rail wall (x <= 286)
        for (const slot of vault.storageSlots) {
          expect(slot.x).toBeLessThanOrEqual(286);
          expect(slot.y).toBeGreaterThan(680);
          expect(slot.y).toBeLessThan(836);
        }
        // Right return rail mouth (287, 836) remains >= 28u clear from target bank right corner
        expect(
          Math.hypot(287 - vault.bankRight.x, 836 - vault.bankRight.y) - 2,
        ).toBeGreaterThanOrEqual(28);
        // Hard zero-occlusion constraint against campHole (>= campHole.radius + 24u)
        if (layout.campHole) {
          const minCampClearance = layout.campHole.radius + 24;
          const vaultPts = [
            vault.center,
            vault.bankLeft,
            vault.bankRight,
            vault.scoopPos,
            ...vault.storageSlots,
            ...vault.cavityPolygon,
          ];
          for (const pt of vaultPts) {
            expect(
              Math.hypot(pt.x - layout.campHole.x, pt.y - layout.campHole.y),
              `Table ${tableNumber} lockVault encroaches on campHole`,
            ).toBeGreaterThanOrEqual(minCampClearance);
          }
        }
        // Clearance >= 28u against all bumpers and elevated ramp entrance
        for (const bumper of layout.bumpers) {
          if (bumper.y < 640) continue;
          const tDist =
            pointToSegmentDist(
              bumper.x,
              bumper.y,
              vault.bankLeft.x,
              vault.bankLeft.y,
              vault.bankRight.x,
              vault.bankRight.y,
            ) - bumper.radius;
          expect(
            tDist,
            `Table ${tableNumber} ${bumper.id} too close to vault drop targets`,
          ).toBeGreaterThanOrEqual(28);
          for (const hw of vault.housingWalls) {
            const hwDist =
              pointToSegmentDist(bumper.x, bumper.y, hw.ax, hw.ay, hw.bx, hw.by) - bumper.radius;
            expect(
              hwDist,
              `Table ${tableNumber} ${bumper.id} too close to ${hw.id}`,
            ).toBeGreaterThanOrEqual(28);
          }
        }
        // Unobstructed left-flipper golden shooting corridor: segment from left flipper sweet spot
        // (contactFrac = 0.58 at mid-sweep strike pose) to vault drop-target center must keep >= 16u
        // clear radius from EVERY lower-deck static collider (bumpers, postCaps, guardPost, walls, slingshots).
        const lf = layout.flippers.left;
        const lStrikeAngle = lf.restAngle - 0.22;
        const lDirX = Math.cos(lStrikeAngle);
        const lDirY = Math.sin(lStrikeAngle);
        const lUpNx = lDirY;
        const lUpNy = -lDirX;
        const lSweetX = lf.pivot.x + lDirX * (0.58 * lf.length) + lUpNx * (BALL_RADIUS + lf.radius);
        const lSweetY = lf.pivot.y + lDirY * (0.58 * lf.length) + lUpNy * (BALL_RADIUS + lf.radius);

        for (const bumper of layout.bumpers) {
          if (bumper.y < 640) continue;
          const clear =
            pointToSegmentDist(
              bumper.x,
              bumper.y,
              lSweetX,
              lSweetY,
              vault.center.x,
              vault.center.y,
            ) - bumper.radius;
          expect(
            clear,
            `Table ${tableNumber} ${bumper.id} encroaches on left-flipper vault shot corridor`,
          ).toBeGreaterThanOrEqual(CORRIDOR_MIN_RADIUS);
        }
        for (const cap of layout.postCaps) {
          if (cap.y < 640) continue;
          const clear =
            pointToSegmentDist(cap.x, cap.y, lSweetX, lSweetY, vault.center.x, vault.center.y) -
            cap.radius;
          expect(
            clear,
            `Table ${tableNumber} ${cap.id} encroaches on left-flipper vault shot corridor`,
          ).toBeGreaterThanOrEqual(CORRIDOR_MIN_RADIUS);
        }
        if (layout.guardPost) {
          const gp = layout.guardPost;
          const clear =
            pointToSegmentDist(gp.x, gp.y, lSweetX, lSweetY, vault.center.x, vault.center.y) -
            gp.radius;
          expect(
            clear,
            `Table ${tableNumber} ${gp.id} encroaches on left-flipper vault shot corridor`,
          ).toBeGreaterThanOrEqual(CORRIDOR_MIN_RADIUS);
        }
        for (const wall of layout.walls) {
          if (Math.max(wall.ay, wall.by) < 640) continue;
          const clear = segmentToSegmentDist(
            wall.ax,
            wall.ay,
            wall.bx,
            wall.by,
            lSweetX,
            lSweetY,
            vault.center.x,
            vault.center.y,
          );
          expect(
            clear,
            `Table ${tableNumber} wall ${wall.id} encroaches on left-flipper vault shot corridor`,
          ).toBeGreaterThanOrEqual(CORRIDOR_MIN_RADIUS);
        }
        for (const sling of layout.slingshots) {
          const edges = [
            [sling.p0, sling.p1],
            [sling.p1, sling.p2],
            [sling.p2, sling.p0],
          ] as const;
          for (const [a, b] of edges) {
            const clear = segmentToSegmentDist(
              a.x,
              a.y,
              b.x,
              b.y,
              lSweetX,
              lSweetY,
              vault.center.x,
              vault.center.y,
            );
            expect(
              clear,
              `Table ${tableNumber} ${sling.id} encroaches on left-flipper vault shot corridor`,
            ).toBeGreaterThanOrEqual(CORRIDOR_MIN_RADIUS);
          }
        }
      }

      if (tableNumber === 1) {
        expect(layout.sporeGeyser).toBeDefined();
        expect(layout.prismTurret).toBeUndefined();
        expect(layout.gravityWell).toBeUndefined();
        expect(layout.forgeAnvil).toBeUndefined();
      } else if (tableNumber === 2) {
        expect(layout.sporeGeyser).toBeUndefined();
        expect(layout.prismTurret).toBeDefined();
        expect(layout.gravityWell).toBeUndefined();
        expect(layout.forgeAnvil).toBeUndefined();
      } else if (tableNumber === 3) {
        expect(layout.sporeGeyser).toBeUndefined();
        expect(layout.prismTurret).toBeUndefined();
        expect(layout.gravityWell).toBeDefined();
        expect(layout.forgeAnvil).toBeUndefined();
      } else {
        expect(layout.sporeGeyser).toBeUndefined();
        expect(layout.prismTurret).toBeUndefined();
        expect(layout.gravityWell).toBeUndefined();
        expect(layout.forgeAnvil).toBeDefined();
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
        if (layout.captureRing) {
          expect(
            Math.hypot(s.x - layout.captureRing.x, s.y - layout.captureRing.y),
          ).toBeGreaterThan(s.r + layout.captureRing.radius + 4);
        }
        for (const target of layout.dropTargets) {
          expect(
            pointToSegmentDist(s.x, s.y, target.ax, target.ay, target.bx, target.by),
          ).toBeGreaterThan(s.r + 4);
        }
        for (const sp of layout.spinners ?? []) {
          expect(pointToSegmentDist(s.x, s.y, sp.ax, sp.ay, sp.bx, sp.by)).toBeGreaterThan(s.r + 4);
        }
      }

      // 2. Solid unique gimmicks (Table 2 Prism Turret r=13, Table 3 Gravity Well core r=12, Table 4 Forge Anvil r=14) & Chest Safe Slots (r=15):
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
      if (layout.forgeAnvil) {
        solidChecks.push({
          id: layout.forgeAnvil.id,
          x: layout.forgeAnvil.x,
          y: layout.forgeAnvil.y,
          r: layout.forgeAnvil.radius,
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
    const entitiesDir = join(rendererDir, 'entities');
    const filePaths = [
      ...readdirSync(rendererDir)
        .filter((f) => f.endsWith('.ts'))
        .map((f) => ({ name: f, full: join(rendererDir, f) })),
      ...readdirSync(entitiesDir)
        .filter((f) => f.endsWith('.ts'))
        .map((f) => ({ name: `entities/${f}`, full: join(entitiesDir, f) })),
    ];
    expect(filePaths.length).toBeGreaterThan(0);

    for (const file of filePaths) {
      const source = readFileSync(file.full, 'utf8');
      // Strip comments before checking API usage
      const codeOnly = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(codeOnly, `${file.name} must not use shadowBlur`).not.toMatch(/\.shadowBlur\b/);
      expect(codeOnly, `${file.name} must not use ctx.filter`).not.toMatch(/\.filter\s*=/);
      expect(codeOnly, `${file.name} must not use setLineDash`).not.toMatch(/\.setLineDash\s*\(/);
    }
  });

  it('anchors guardPost in the lower flipper drain gap with zero sweep overlap and reliable SDTM interception across all 4 tables', () => {
    for (const tableNumber of [1, 2, 3, 4] as const) {
      const layout = buildTwinDeckTableLayout(tableNumber);
      const gp = layout.guardPost;
      expect(gp, `Table ${tableNumber} missing guardPost`).toBeDefined();
      if (!gp) continue;

      const lf = layout.flippers.left;
      const rf = layout.flippers.right;
      const leftTipX = lf.pivot.x + Math.cos(lf.restAngle) * lf.length;
      const leftTipY = lf.pivot.y + Math.sin(lf.restAngle) * lf.length;
      const rightTipX = rf.pivot.x + Math.cos(rf.restAngle) * rf.length;
      const rightTipY = rf.pivot.y + Math.sin(rf.restAngle) * rf.length;
      const midX = (leftTipX + rightTipX) / 2;
      const restTipY = (leftTipY + rightTipY) / 2;

      // Centered in lower drain gap, 0..8u below resting flipper tip line, radius 6..7
      expect(gp.x).toBeCloseTo(midX, 3);
      expect(gp.y).toBeGreaterThanOrEqual(restTipY);
      expect(gp.y).toBeLessThanOrEqual(restTipY + 8);
      expect(gp.radius).toBeGreaterThanOrEqual(6);
      expect(gp.radius).toBeLessThanOrEqual(7);
      expect(gp.kickSpeed).toBeGreaterThanOrEqual(380);
      expect(gp.kickSpeed).toBeLessThanOrEqual(430);

      // Zero overlap with both lower flippers across entire rest -> active sweep envelope
      for (const flipper of [lf, rf]) {
        let minClearance = Number.POSITIVE_INFINITY;
        const steps = 24;
        for (let i = 0; i <= steps; i += 1) {
          const t = i / steps;
          const angle = flipper.restAngle + (flipper.activeAngle - flipper.restAngle) * t;
          const tipX = flipper.pivot.x + Math.cos(angle) * flipper.length;
          const tipY = flipper.pivot.y + Math.sin(angle) * flipper.length;
          const clearance =
            pointToSegmentDist(gp.x, gp.y, flipper.pivot.x, flipper.pivot.y, tipX, tipY) -
            flipper.radius -
            gp.radius;
          if (clearance < minClearance) minClearance = clearance;
        }
        expect(
          minClearance,
          `Table ${tableNumber} guardPost overlaps ${flipper.side} flipper sweep`,
        ).toBeGreaterThanOrEqual(8);
      }

      // SDTM interception: gap between resting flipper tip and guardPost is strictly < ball diameter
      const restSideGap = Math.hypot(gp.x - leftTipX, gp.y - leftTipY) - lf.radius - gp.radius;
      expect(restSideGap).toBeLessThan(BALL_RADIUS * 2);
    }
  });

  it('anchors left & right outlane kickbacks cleanly inside all 4 tables without overlapping launch lane or inlanes', () => {
    for (const tableNumber of [1, 2, 3, 4] as const) {
      const layout = buildTwinDeckTableLayout(tableNumber);
      const leftKb = layout.kickbacks.find((k) => k.side === 'left');
      const rightKb = layout.kickbacks.find((k) => k.side === 'right');
      expect(leftKb, `Table ${tableNumber} missing left kickback`).toBeDefined();
      expect(rightKb, `Table ${tableNumber} missing right kickback`).toBeDefined();
      if (!leftKb || !rightKb) continue;

      expect(leftKb.initiallyArmed).toBe(true);
      expect(rightKb.initiallyArmed).toBe(false);

      // Left outlane is x=14..46 (center 30); right outlane is x=286..318 (center 302, strictly inside launchLane.dividerX=318)
      expect(leftKb.x).toBeGreaterThan(14 + BALL_RADIUS);
      expect(leftKb.x).toBeLessThan(46 - BALL_RADIUS);
      expect(rightKb.x).toBeGreaterThan(286 + BALL_RADIUS);
      expect(rightKb.x).toBeLessThan(layout.launchLane.dividerX - BALL_RADIUS);

      for (const kb of [leftKb, rightKb]) {
        expect(kb.radius).toBeGreaterThanOrEqual(12);
        expect(kb.radius).toBeLessThanOrEqual(15);
        expect(layout.height - kb.y).toBeGreaterThanOrEqual(24);
        expect(kb.pistonBaseY).toBeGreaterThan(kb.y);
        expect(Math.hypot(kb.launchDir.x, kb.launchDir.y)).toBeCloseTo(1, 5);
        expect(kb.launchDir.y).toBeLessThan(-0.95);
        expect(kb.kickSpeed).toBeGreaterThanOrEqual(960);
        expect(kb.kickSpeed).toBeLessThanOrEqual(1040);
      }
    }
  });

  it('anchors upper arch mechanical diverter with >= 28u clearance, zero static overlap, and zero Boss overhead compression across all 4 tables', () => {
    for (const tableNumber of [1, 2, 3, 4] as const) {
      const layout = buildTwinDeckTableLayout(tableNumber);
      const dv = layout.diverter;
      expect(dv, `Table ${tableNumber} missing upper arch diverter`).toBeDefined();
      if (!dv) continue;

      expect(dv.length).toBeGreaterThanOrEqual(30);
      expect(dv.length).toBeLessThanOrEqual(36);
      expect(Math.abs(dv.frontNormalSign)).toBe(1);
      expect(Math.hypot(dv.divertExitDir.x, dv.divertExitDir.y)).toBeCloseTo(1, 3);
      const swingDeg = ((dv.divertAngle - dv.orbitAngle) * 180) / Math.PI;
      expect(swingDeg).toBeGreaterThanOrEqual(38);
      expect(swingDeg).toBeLessThanOrEqual(44);

      const orbitTip = getDiverterBladeTip(dv, dv.orbitAngle);
      const divertTip = getDiverterBladeTip(dv, dv.divertAngle);
      const states = [
        { name: 'orbit', tip: orbitTip },
        { name: 'divert', tip: divertTip },
      ] as const;

      for (const st of states) {
        // Must stay inside legal upper-deck playfield bounds and clear of Boss overhead corridor (x=140..192, y=85..118)
        expect(dv.pivot.x).toBeGreaterThan(layout.bounds.left);
        expect(st.tip.x).toBeLessThan(112 - 28); // >= 28u left of top-lane-divider-0 (x=112)
        expect(st.tip.y).toBeGreaterThan(layout.bounds.top);

        // Zero static overlap & >= 28u channel clearance to top-lane-divider-0 (x=112, y=54..82, cap r=3)
        let minDivGap = Number.POSITIVE_INFINITY;
        for (let i = 0; i <= 16; i += 1) {
          const t = i / 16;
          const bx = dv.pivot.x + (st.tip.x - dv.pivot.x) * t;
          const by = dv.pivot.y + (st.tip.y - dv.pivot.y) * t;
          const d = pointToSegmentDist(bx, by, 112, 54, 112, 82) - 3;
          if (d < minDivGap) minDivGap = d;
        }
        expect(
          minDivGap,
          `Table ${tableNumber} diverter (${st.name}) too close to top-lane-divider-0`,
        ).toBeGreaterThanOrEqual(28);

        // Zero static overlap with Boss (166,144 r=26), Wave 2 Elite (166,146 r=22), Capture Ring, upper bumpers, braziers, rune gates
        const obstacles: { name: string; x: number; y: number; r: number }[] = [
          { name: 'boss', x: 166, y: 144, r: 26 },
          { name: 'elite', x: 166, y: 146, r: 22 },
          {
            name: 'captureRing',
            x: layout.captureRing!.x,
            y: layout.captureRing!.y,
            r: layout.captureRing!.radius,
          },
          ...layout.bumpers
            .filter((b) => b.y < 640)
            .map((b) => ({ name: b.id, x: b.x, y: b.y, r: b.radius })),
          ...(layout.braziers ?? [])
            .filter((b) => b.y < 640)
            .map((b) => ({ name: b.id, x: b.x, y: b.y, r: b.radius })),
          ...(layout.runeGates ?? []).map((g) => ({ name: g.id, x: g.x, y: g.y, r: g.radius })),
        ];
        for (const obs of obstacles) {
          const gap =
            pointToSegmentDist(obs.x, obs.y, dv.pivot.x, dv.pivot.y, st.tip.x, st.tip.y) - obs.r;
          expect(
            gap,
            `Table ${tableNumber} diverter (${st.name}) overlaps ${obs.name}`,
          ).toBeGreaterThanOrEqual(28);
        }

        // Zero overlap with Table 2 prism reflectors
        for (const pr of layout.prismReflectors ?? []) {
          for (const pt of [pr.p0, pr.p1, pr.p2]) {
            const gap = pointToSegmentDist(pt.x, pt.y, dv.pivot.x, dv.pivot.y, st.tip.x, st.tip.y);
            expect(gap).toBeGreaterThanOrEqual(28);
          }
        }
      }

      // Orbit sensor sits cleanly inside upper arch corridor and clear of top-lane-divider-0
      expect(
        pointToSegmentDist(dv.orbitSensor.x, dv.orbitSensor.y, 112, 54, 112, 82) - 3,
      ).toBeGreaterThanOrEqual(28);
    }
  });

  it('anchors Upper Sweeping Ballista and Upper Kickout Saucer with legal bounds, zero static overlap, >= 28u clearances, and upper-deck-only sweep sectors across all 4 tables', () => {
    for (const tableNumber of [1, 2, 3, 4] as const) {
      const layout = buildTwinDeckTableLayout(tableNumber);
      const ballista = layout.upperBallista;
      const saucer = layout.upperSaucer;
      expect(ballista, `Table ${tableNumber} missing upperBallista`).toBeDefined();
      expect(saucer, `Table ${tableNumber} missing upperSaucer`).toBeDefined();
      if (!ballista || !saucer) continue;

      // 1. Upper Ballista legal upper-deck placement & non-overlapping clearances
      expect(ballista.pos.x).toBeGreaterThan(layout.bounds.left + BALL_RADIUS);
      expect(ballista.pos.x).toBeLessThan(layout.launchLane.dividerX - BALL_RADIUS);
      expect(ballista.pos.y).toBeGreaterThan(180);
      expect(ballista.pos.y).toBeLessThan(380);
      expect(ballista.captureRadius).toBeGreaterThanOrEqual(14);
      expect(ballista.captureRadius).toBeLessThanOrEqual(15.5);
      expect(ballista.launchSpeed).toBeGreaterThanOrEqual(860);
      expect(ballista.launchSpeed).toBeLessThanOrEqual(920);
      expect(ballista.sweepMaxAngle).toBeGreaterThan(ballista.sweepMinAngle);

      // Every sweep angle must aim strictly into the upper-deck combat arena (never into upper center drain x=144..188, y=610)
      for (let i = 0; i <= 16; i += 1) {
        const a =
          ballista.sweepMinAngle + ((ballista.sweepMaxAngle - ballista.sweepMinAngle) * i) / 16;
        const dx = Math.cos(a);
        const dy = Math.sin(a);
        // For right-mounted ballista, rays must point leftward into the playfield
        if (ballista.side === 'right') {
          expect(dx).toBeLessThan(-0.4);
        } else {
          expect(dx).toBeGreaterThan(0.4);
        }
        // Sampled point 120u down-barrel must remain strictly inside upper deck (y < 520)
        const probeX = ballista.pos.x + dx * 120;
        const probeY = ballista.pos.y + dy * 120;
        expect(probeX).toBeGreaterThan(layout.bounds.left);
        expect(probeX).toBeLessThan(layout.launchLane.dividerX);
        expect(probeY).toBeGreaterThan(layout.bounds.top + 10);
        expect(probeY).toBeLessThan(520);
      }

      // Zero static overlap with all upper bumpers, braziers, pressure plates, rune gates, enemies, and table gimmicks
      const upperObstacles: { name: string; x: number; y: number; r: number }[] = [
        { name: 'boss', x: 166, y: 144, r: 26 },
        { name: 'elite', x: 166, y: 146, r: 23 },
        { name: 'upper-left-enemy', x: 82, y: 404, r: 19 },
        { name: 'upper-right-enemy', x: 250, y: 404, r: 19 },
        ...layout.bumpers
          .filter((b) => b.y < 640)
          .map((b) => ({ name: b.id, x: b.x, y: b.y, r: b.radius })),
        ...(layout.braziers ?? [])
          .filter((b) => b.y < 640)
          .map((b) => ({ name: b.id, x: b.x, y: b.y, r: b.radius })),
        ...(layout.pressurePlates ?? [])
          .filter((p) => p.y < 640)
          .map((p) => ({ name: p.id, x: p.x, y: p.y, r: p.radius })),
        ...(layout.runeGates ?? []).map((g) => ({ name: g.id, x: g.x, y: g.y, r: g.radius })),
        ...(layout.prismTurret
          ? [
              {
                name: 'prismTurret',
                x: layout.prismTurret.x,
                y: layout.prismTurret.y,
                r: layout.prismTurret.radius,
              },
            ]
          : []),
        ...(layout.starWheel
          ? [
              {
                name: 'starWheel',
                x: layout.starWheel.x,
                y: layout.starWheel.y,
                r: layout.starWheel.radius,
              },
            ]
          : []),
        ...(layout.gravityWell
          ? [
              {
                name: 'gravityWellCore',
                x: layout.gravityWell.x,
                y: layout.gravityWell.y,
                r: layout.gravityWell.coreRadius,
              },
            ]
          : []),
        ...(layout.forgeAnvil
          ? [
              {
                name: 'forgeAnvil',
                x: layout.forgeAnvil.x,
                y: layout.forgeAnvil.y,
                r: layout.forgeAnvil.radius,
              },
            ]
          : []),
      ];

      for (const obs of upperObstacles) {
        const ballistaGap =
          Math.hypot(ballista.pos.x - obs.x, ballista.pos.y - obs.y) -
          ballista.captureRadius -
          obs.r;
        expect(
          ballistaGap,
          `Table ${tableNumber} upperBallista overlaps ${obs.name}`,
        ).toBeGreaterThanOrEqual(28);
      }

      // Zero static overlap with Table 2 prism reflectors & upper standup targets
      for (const pr of layout.prismReflectors ?? []) {
        const d1 = pointToSegmentDist(
          ballista.pos.x,
          ballista.pos.y,
          pr.p0.x,
          pr.p0.y,
          pr.p1.x,
          pr.p1.y,
        );
        const d2 = pointToSegmentDist(
          ballista.pos.x,
          ballista.pos.y,
          pr.p1.x,
          pr.p1.y,
          pr.p2.x,
          pr.p2.y,
        );
        expect(Math.min(d1, d2) - ballista.captureRadius).toBeGreaterThan(10);
      }
      for (const tgt of layout.dropTargets.filter((t) => t.ay < 640)) {
        const td = pointToSegmentDist(
          ballista.pos.x,
          ballista.pos.y,
          tgt.ax,
          tgt.ay,
          tgt.bx,
          tgt.by,
        );
        expect(td - ballista.captureRadius).toBeGreaterThanOrEqual(28);
      }

      // 2. Upper Kickout Saucer coincides with top Capture Ring (166, 210), zero Boss/Elite overlap, safe eject angles
      expect(saucer.pos.x).toBe(layout.captureRing!.x);
      expect(saucer.pos.y).toBe(layout.captureRing!.y);
      expect(saucer.outerRadius).toBe(22);
      expect(saucer.scoopRadius).toBeGreaterThanOrEqual(14);
      expect(saucer.scoopRadius).toBeLessThanOrEqual(15);
      expect(saucer.ejectSpeed).toBeGreaterThanOrEqual(560);
      expect(saucer.ejectSpeed).toBeLessThanOrEqual(640);
      expect(saucer.ejectAngles).toHaveLength(2);
      // Zero overlap with Wave 3 Boss (166, 144 r=26) & Wave 2 Elite (166, 146 r=23)
      expect(
        Math.hypot(saucer.pos.x - 166, saucer.pos.y - 144) - saucer.outerRadius - 26,
      ).toBeGreaterThan(12);
      expect(
        Math.hypot(saucer.pos.x - 166, saucer.pos.y - 146) - saucer.outerRadius - 23,
      ).toBeGreaterThan(12);
      // Eject angles must never point straight down the center seam (|angle - PI/2| > 0.7 rad)
      for (const ang of saucer.ejectAngles) {
        expect(Math.abs(ang - Math.PI * 0.5)).toBeGreaterThan(0.7);
      }
    }
  });

  it('places Lower Launch Diverter exit in verified open lower-deck space with >= 28u clearance on all 4 tables', () => {
    for (const tableNumber of [1, 2, 3, 4] as const) {
      const layout = buildTwinDeckTableLayout(tableNumber);
      const exit = layout.lowerLaunchExit;
      expect(exit).toBeDefined();
      if (!exit) continue;

      // 1. Trigger & exit strictly in lower deck, inside dividerX with safe wall margin
      expect(exit.triggerY).toBeGreaterThan(640);
      expect(exit.exitPos.y).toBeGreaterThan(640);
      expect(exit.exitPos.x).toBeLessThanOrEqual(layout.launchLane.dividerX - BALL_RADIUS - 5);
      expect(exit.minExitSpeed).toBeGreaterThanOrEqual(560);
      expect(exit.maxExitSpeed).toBeLessThanOrEqual(700);
      expect(exit.minExitSpeed).toBeLessThan(exit.maxExitSpeed);

      // 2. Exit direction feeds left / slightly down-left into lower combat zone (never upward into return rail or straight down)
      expect(Math.cos(exit.exitAngle)).toBeLessThan(-0.9);
      expect(Math.sin(exit.exitAngle)).toBeGreaterThanOrEqual(0);
      expect(Math.sin(exit.exitAngle)).toBeLessThan(0.35);

      // 3. Zero static overlap with walls, post caps, bumpers, campHole, and lockVault
      for (const w of layout.walls) {
        const d = pointToSegmentDist(exit.exitPos.x, exit.exitPos.y, w.ax, w.ay, w.bx, w.by);
        expect(d).toBeGreaterThanOrEqual(BALL_RADIUS + 5);
      }
      for (const cap of layout.postCaps) {
        const clear =
          Math.hypot(exit.exitPos.x - cap.x, exit.exitPos.y - cap.y) - BALL_RADIUS - cap.radius;
        expect(clear).toBeGreaterThanOrEqual(28);
      }
      for (const b of layout.bumpers) {
        const clear =
          Math.hypot(exit.exitPos.x - b.x, exit.exitPos.y - b.y) - BALL_RADIUS - b.radius;
        expect(clear).toBeGreaterThanOrEqual(28);
      }
      if (layout.campHole) {
        const clear =
          Math.hypot(exit.exitPos.x - layout.campHole.x, exit.exitPos.y - layout.campHole.y) -
          BALL_RADIUS -
          layout.campHole.radius;
        expect(clear).toBeGreaterThanOrEqual(28);
      }
      if (layout.lockVault) {
        for (const hw of layout.lockVault.housingWalls) {
          const d = pointToSegmentDist(exit.exitPos.x, exit.exitPos.y, hw.ax, hw.ay, hw.bx, hw.by);
          expect(d - BALL_RADIUS).toBeGreaterThanOrEqual(28);
        }
      }

      // 4. Launch lane divider remains 100% continuous across triggerY (no bidirectional wall gap)
      const dividerWall = layout.walls.find((w) => w.id === 'wall-launch-divider');
      expect(dividerWall).toBeDefined();
      expect(dividerWall!.ay).toBeLessThan(exit.triggerY - 50);
      expect(dividerWall!.by).toBeGreaterThan(exit.triggerY + 50);
    }
  });
});
