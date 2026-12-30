import { describe, expect, it } from 'vitest';
import { spawnExtraBall } from '../engine/physics';
import { createTableSimulation, stepRoomFrame } from '../engine/tableSimulation';

const IDLE = { leftPressed: false, rightPressed: false, plungerHeld: false };

describe('Table 4 (Magma Forge) exclusive mechanics and strict same-deck invariants', () => {
  it('heats Forge Anvil over 3 hits, grants 2.5s Tempered Ball (+20% ballDirect + 0.15 stagger), and slams upper-deck enemies only + spawns 2 slag motes', () => {
    const sim = createTableSimulation(640, 9501, {
      mode: 'dungeon',
      tableNumber: 4,
      stage: 1,
      squadIds: ['ember_fox', 'shroom_calf'],
      disableBreezeNudge: true,
    });
    expect(sim.forgeAnvil).not.toBeNull();
    const anvil = sim.layout.forgeAnvil!;
    const upperEnemies = sim.enemies.filter((e) => e.deck === 'upper');
    const lowerEnemies = sim.enemies.filter((e) => e.deck === 'lower');
    expect(upperEnemies.length).toBe(2);
    expect(lowerEnemies.length).toBe(2);

    const upperHpBefore = upperEnemies.map((e) => e.hp);
    const lowerHpBefore = lowerEnemies.map((e) => e.hp);
    for (const u of upperEnemies) u.chargeProgress = 0.5;

    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    const strikeAnvil = () => {
      ball.x = anvil.x;
      ball.y = anvil.y + anvil.radius + ball.radius - 1;
      ball.vx = 0;
      ball.vy = -460;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
      // Advance past 0.25s hit cooldown safely in open air
      for (let f = 0; f < 18; f += 1) {
        ball.x = 166;
        ball.y = 480;
        ball.vx = 0;
        ball.vy = 0;
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
      }
    };

    // Hit 1 & 2 build heat and grant 2.5s Tempered Ball
    strikeAnvil();
    expect(sim.forgeAnvilHeat).toBe(1);
    expect(sim.temperedBallTimer).toBeGreaterThan(2.0);
    strikeAnvil();
    expect(sim.forgeAnvilHeat).toBe(2);
    expect(upperEnemies.map((e) => e.hp)).toEqual(upperHpBefore);

    // Hit 3 resets heat to 0, slams all upper enemies (tableMechanic), staggers charge, spawns 2 slag PickupMotes, never touches lower deck
    const slamDmgExpected = Math.max(2, Math.round(sim.baseAtk * 1.15));
    const tableDmgBefore = sim.damageBySource.tableMechanic;
    strikeAnvil();
    expect(sim.forgeAnvilHeat).toBe(0);
    expect(sim.pickupMotes.length).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < upperEnemies.length; i += 1) {
      expect(upperEnemies[i]!.hp).toBeLessThanOrEqual(upperHpBefore[i]! - slamDmgExpected);
      expect(upperEnemies[i]!.chargeProgress).toBeLessThan(0.5);
    }
    expect(lowerEnemies.map((e) => e.hp)).toEqual(lowerHpBefore);
    expect(sim.damageBySource.tableMechanic).toBeGreaterThanOrEqual(
      tableDmgBefore + slamDmgExpected * upperEnemies.length,
    );

    // Tempered Ball (+20% ballDirect) boosts the next single direct enemy hit and is then consumed
    const target = upperEnemies[0]!;
    target.hp = 5000;
    target.hitCooldown = 0;
    sim.temperedBallTimer = 2.5;
    const directBefore = sim.damageBySource.ballDirect;
    ball.x = target.x;
    ball.y = target.y + target.radius + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -520;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    const temperedDmg = sim.damageBySource.ballDirect - directBefore;
    expect(sim.temperedBallTimer).toBe(0);
    expect(temperedDmg).toBeGreaterThan(0);

    // Follow-up hit without Tempered Ball deals strictly less damage at identical speed
    target.hitCooldown = 0;
    target.broken = false;
    sim.combo = 1;
    const directBeforePlain = sim.damageBySource.ballDirect;
    ball.x = target.x;
    ball.y = target.y + target.radius + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -520;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    const plainDmg = sim.damageBySource.ballDirect - directBeforePlain;
    expect(temperedDmg).toBeGreaterThan(plainDmg);
  });

  it('triggers Furnace Bellows empty-deck boost (+4 energy + 6s bellowsBoostTimer, never cross-deck) and 9s counter Guard Post strictly on lower deck', () => {
    const sim = createTableSimulation(640, 9502, {
      mode: 'dungeon',
      tableNumber: 4,
      stage: 1,
      squadIds: ['ember_fox'],
      disableBreezeNudge: true,
    });
    const upperEnemies = sim.enemies.filter((e) => e.deck === 'upper');
    const lowerEnemies = sim.enemies.filter((e) => e.deck === 'lower');
    const ring = sim.layout.myceliumRing!;
    const gp = sim.layout.guardPost!;
    expect(gp.durationSeconds).toBe(9);

    // Clear lower deck enemies to test empty-lower-deck Bellows Boost & Guard Post fallback
    for (const le of lowerEnemies) {
      le.alive = false;
      le.hp = 0;
      le.collider.active = false;
    }
    const upperHpBefore = upperEnemies.map((e) => e.hp);
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    // Charge Bellows ring 3 times
    for (let i = 0; i < 3; i += 1) {
      ball.x = ring.x;
      ball.y = ring.y;
      ball.vx = 0;
      ball.vy = -120;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
      for (let f = 0; f < 38; f += 1) {
        ball.x = 166;
        ball.y = 1040;
        ball.vx = 0;
        ball.vy = 0;
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
      }
    }

    // Must never damage upper deck; must activate 6s bellowsBoostTimer and raise 9s Guard Post
    expect(upperEnemies.map((e) => e.hp)).toEqual(upperHpBefore);
    expect(sim.bellowsBoostTimer).toBeGreaterThan(4.5);
    expect(sim.guardPost?.isActive()).toBe(true);

    // Climbing left return rail and exiting upper mouth (y < 512) grants 2.5s Tempered Ball
    sim.temperedBallTimer = 0;
    ball.x = 28;
    ball.y = 700;
    ball.vx = 0;
    ball.vy = -500;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    ball.x = 28;
    ball.y = 500;
    ball.vx = 40;
    ball.vy = -480;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(sim.temperedBallTimer).toBeGreaterThan(2.0);

    // Guard Post counter-fire when lower deck is empty -> +2 energy, never hits upper deck
    const upperHpBeforeGuardPost = upperEnemies.map((e) => e.hp);
    const leader = sim.squad[0]!;
    leader.energy = 0;
    sim.guardPostCounterCooldown = 0;
    ball.x = gp.x;
    ball.y = gp.y - gp.radius - ball.radius + 1;
    ball.vx = 0;
    ball.vy = 320;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(upperEnemies.map((e) => e.hp)).toEqual(upperHpBeforeGuardPost);
    expect(leader.energy).toBeGreaterThanOrEqual(5); // +3 guard-post hit +2 empty-deck counter

    // Revive one lower enemy -> Guard Post counter-fire hits lower enemy (DMG_TABLE) after 0.6s cooldown
    const lowerTarget = lowerEnemies[0]!;
    lowerTarget.alive = true;
    lowerTarget.hp = 500;
    lowerTarget.collider.active = true;
    sim.guardPostCounterCooldown = 0;
    const expectedSparkDmg = Math.max(1, Math.round(sim.baseAtk * 0.55));
    const tableDmgBefore = sim.damageBySource.tableMechanic;
    ball.x = gp.x;
    ball.y = gp.y - gp.radius - ball.radius + 1;
    ball.vx = 0;
    ball.vy = 320;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(lowerTarget.hp).toBe(500 - expectedSparkDmg);
    expect(sim.damageBySource.tableMechanic).toBe(tableDmgBefore + expectedSparkDmg);
    expect(upperEnemies.map((e) => e.hp)).toEqual(upperHpBeforeGuardPost);
  });

  it('applies Table 4 Molten Hammer (+25% ballDirect molten vulnerability) and triggers 95u same-deck iron-spark splash every 2 direct hits', () => {
    const sim = createTableSimulation(640, 9503, {
      mode: 'dungeon',
      tableNumber: 4,
      stage: 1,
      squadIds: ['ember_fox'],
      disableBreezeNudge: true,
    });
    const upperA = sim.enemies.find((e) => e.deck === 'upper')!;
    const upperB = sim.enemies.filter((e) => e.deck === 'upper')[1]!;
    const lowerA = sim.enemies.find((e) => e.deck === 'lower')!;

    // Place upperB within 95u of upperA to verify 2nd-hit splash radius; lowerA is on lower deck
    (upperB as { x: number; y: number }).x = upperA.x + 80;
    (upperB as { x: number; y: number }).y = upperA.y;
    upperB.collider.x = upperB.x;
    upperB.collider.y = upperB.y;
    upperA.hp = 5000;
    upperB.hp = 5000;
    const lowerHpBefore = lowerA.hp;

    // Activate Molten Hammer 10s enchant
    sim.ballEnchantKind = 'molten-hammer';
    sim.ballEnchantTimer = 10;
    sim.moltenHammerHitCount = 0;

    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    // Hit 1: sets moltenVulnerableTimer = 4, deals +25% ballDirect, no spark splash yet
    const directBefore = sim.damageBySource.ballDirect;
    const tableBefore = sim.damageBySource.tableMechanic;
    ball.x = upperA.x;
    ball.y = upperA.y + upperA.radius + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -520;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(upperA.moltenVulnerableTimer).toBeGreaterThan(3.8);
    expect(sim.damageBySource.ballDirect).toBeGreaterThan(directBefore);
    expect(upperB.hp).toBe(5000);
    expect(sim.damageBySource.tableMechanic).toBe(tableBefore);

    // Hit 2: triggers 95u same-deck iron-spark splash hitting upperB (tableMechanic) but never lowerA
    upperA.hitCooldown = 0;
    const expectedSplash = Math.max(1, Math.round(sim.baseAtk * 0.45));
    ball.x = upperA.x;
    ball.y = upperA.y + upperA.radius + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -520;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(upperB.hp).toBe(5000 - expectedSplash);
    expect(sim.damageBySource.tableMechanic).toBe(tableBefore + expectedSplash);
    expect(lowerA.hp).toBe(lowerHpBefore);
  });
});

describe('Elevated Wireform Ramp (Tables 1-4)', () => {
  it('triggers Half-Ramp Reject on low-speed approach without boarding elevated layer', () => {
    const sim = createTableSimulation(640, 9601, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      disableBreezeNudge: true,
    });
    const ramp = sim.layout.elevatedRamps![0]!;
    let rejects = 0;
    let enters = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'ramp-reject') rejects += 1;
      if (ev.kind === 'ramp-enter') enters += 1;
    });

    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = ramp.entryX - ramp.entryDirX * 14;
    ball.y = ramp.entryY - ramp.entryDirY * 14;
    // Approach speed 320 (within [185, 400)) -> must reject, not board
    ball.vx = ramp.entryDirX * 320;
    ball.vy = ramp.entryDirY * 320;

    for (let f = 0; f < 6; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    expect(enters).toBe(0);
    expect(rejects).toBe(1);
    expect(ball.elevation).toBe('playfield');
    expect(ball.rampRide).toBeNull();
    // Velocity along entryDir must be reversed (pushed back down)
    const vAlong = ball.vx * ramp.entryDirX + ball.vy * ramp.entryDirY;
    expect(vAlong).toBeLessThan(0);
  });

  it('accepts off-center moderately angled high-speed shots with smooth lateral funneling (zero teleport snap) and triggers gantry LED flash', () => {
    const sim = createTableSimulation(640, 9605, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      disableBreezeNudge: true,
    });
    const ramp = sim.layout.elevatedRamps![0]!;
    const nx = -ramp.entryDirY;
    const ny = ramp.entryDirX;

    // Place ball off-center (+13u laterally) approaching at ~35 deg angle with speed 620
    // (dot ~ 0.819 >= 0.45, vApproach ~ 508 >= 400)
    const entryAngle = Math.atan2(ramp.entryDirY, ramp.entryDirX);
    const shotAngle = entryAngle + (35 * Math.PI) / 180;
    const shotSpeed = 620;
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = ramp.entryX - ramp.entryDirX * 14 + nx * 13;
    ball.y = ramp.entryY - ramp.entryDirY * 14 + ny * 13;
    ball.vx = Math.cos(shotAngle) * shotSpeed;
    ball.vy = Math.sin(shotAngle) * shotSpeed;

    let boardedFrame = -1;
    let maxFrameJump = 0;
    let initialLateral = 0;
    for (let f = 0; f < 20; f += 1) {
      const prevX = ball.x;
      const prevY = ball.y;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
      const jump = Math.hypot(ball.x - prevX, ball.y - prevY);
      if (jump > maxFrameJump) maxFrameJump = jump;
      if (boardedFrame === -1 && ball.elevation === 'elevated' && ball.rampRide) {
        boardedFrame = f;
        initialLateral = Math.abs(ball.rampRide.entryLateralOffset ?? 0);
        // Gantry twin LED flash (~220ms) must be active right after entry
        expect(sim.rampEntryFlashTimer).toBeGreaterThan(0.15);
      }
      if (boardedFrame !== -1 && f >= boardedFrame + 6) break;
    }

    expect(boardedFrame).toBeGreaterThanOrEqual(0);
    // Recorded non-trivial lateral offset and kept per-frame motion continuous (no instant center teleport)
    expect(initialLateral).toBeGreaterThan(6);
    expect(maxFrameJump).toBeLessThan(18);
    // After riding past the 30u funnel zone, ball converges tightly onto the spline centerline
    expect(ball.rampRide).not.toBeNull();
    expect(ball.rampRide!.distance).toBeGreaterThan(30);
    const sample = { x: 0, y: 0, tx: 0, ty: -1, z: 0, dzDs: 0 };
    const midLut = ramp.lut.reduce((best, cur) =>
      Math.abs(cur.s - ball.rampRide!.distance) < Math.abs(best.s - ball.rampRide!.distance)
        ? cur
        : best,
    );
    sample.x = midLut.x;
    sample.y = midLut.y;
    expect(Math.hypot(ball.x - sample.x, ball.y - sample.y)).toBeLessThan(8);
  });

  it('ignores sideways grazing high-speed balls (dot < 0.45) and reverse balls without boarding or rejecting', () => {
    for (const mode of ['grazing', 'reverse'] as const) {
      const sim = createTableSimulation(640, mode === 'grazing' ? 9606 : 9607, {
        mode: 'dungeon',
        tableNumber: 2,
        stage: 1,
        disableBreezeNudge: true,
      });
      const ramp = sim.layout.elevatedRamps![0]!;
      let enters = 0;
      let rejects = 0;
      sim.eventBus.subscribe((ev) => {
        if (ev.kind === 'ramp-enter') enters += 1;
        if (ev.kind === 'ramp-reject') rejects += 1;
      });

      const entryAngle = Math.atan2(ramp.entryDirY, ramp.entryDirX);
      const ball = sim.world.ball;
      ball.inLaunchLane = false;
      ball.atPlungerRest = false;
      ball.x = ramp.entryX;
      ball.y = ramp.entryY;
      if (mode === 'grazing') {
        // 75 deg off entryDir -> cos(75 deg) ~ 0.259 < 0.45, even at 960 u/s
        const grazeAngle = entryAngle + (75 * Math.PI) / 180;
        ball.vx = Math.cos(grazeAngle) * 960;
        ball.vy = Math.sin(grazeAngle) * 960;
      } else {
        // Reverse velocity pointing directly out of the entrance
        ball.vx = -ramp.entryDirX * 720;
        ball.vy = -ramp.entryDirY * 720;
      }

      for (let f = 0; f < 4; f += 1) {
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
      }

      expect(enters).toBe(0);
      expect(rejects).toBe(0);
      expect(ball.elevation).toBe('playfield');
      expect(ball.rampRide).toBeNull();
    }
  });

  it('boards elevated layer on high-speed shot, flies over lower obstacles with zero collisions, and lands in left inlane within 0.45s-0.70s', () => {
    for (const tableNumber of [1, 2, 3, 4] as const) {
      const sim = createTableSimulation(640, 9610 + tableNumber, {
        mode: 'dungeon',
        tableNumber,
        stage: 1,
        disableBreezeNudge: true,
      });
      const ramp = sim.layout.elevatedRamps![0]!;
      const midSample = ramp.lut[Math.floor(ramp.lut.length * 0.45)]!;

      // Place a lower enemy directly underneath the elevated ramp spine
      const lowerEnemy = sim.enemies.find((e) => e.deck === 'lower' && e.alive)!;
      Object.assign(lowerEnemy, { x: midSample.x, y: midSample.y });
      lowerEnemy.collider.x = midSample.x;
      lowerEnemy.collider.y = midSample.y;
      lowerEnemy.hp = 5000;

      let entered = false;
      let completed = false;
      let bumperHits = 0;
      let directHitsDuringFlight = 0;
      sim.eventBus.subscribe((ev) => {
        if (ev.kind === 'ramp-enter') entered = true;
        if (ev.kind === 'ramp-complete') completed = true;
        if (ev.kind === 'bumper-hit') bumperHits += 1;
      });

      const ball = sim.world.ball;
      ball.inLaunchLane = false;
      ball.atPlungerRest = false;
      ball.x = ramp.entryX - ramp.entryDirX * 14;
      ball.y = ramp.entryY - ramp.entryDirY * 14;
      ball.vx = ramp.entryDirX * 720;
      ball.vy = ramp.entryDirY * 720;

      let maxZ = 0;
      let flightSeconds = 0;
      for (let f = 0; f < 120; f += 1) {
        const directBefore = sim.damageBySource.ballDirect;
        const wasElevated = ball.elevation === 'elevated';
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
        if (ball.elevation === 'elevated') {
          flightSeconds += 1 / 60;
          if (ball.rampZ > maxZ) maxZ = ball.rampZ;
        }
        if (wasElevated && ball.elevation === 'elevated') {
          if (sim.damageBySource.ballDirect > directBefore) {
            directHitsDuringFlight += 1;
          }
        }
        if (completed) break;
      }

      expect(entered).toBe(true);
      expect(completed).toBe(true);
      expect(maxZ).toBeGreaterThan(0.95);
      expect(flightSeconds).toBeGreaterThanOrEqual(0.45);
      expect(flightSeconds).toBeLessThanOrEqual(0.7);
      expect(bumperHits).toBe(0);
      expect(directHitsDuringFlight).toBe(0);
      expect(ball.elevation).toBe('playfield');
      expect(ball.rampZ).toBe(0);
      expect(ball.rampRide).toBeNull();
      // Landed cleanly inside left inlane heading downward toward left flipper
      expect(Math.abs(ball.x - ramp.exitX)).toBeLessThan(8);
      expect(ball.vy).toBeGreaterThanOrEqual(260);
    }
  });

  it('supports two balls riding the elevated ramp simultaneously without blocking each other', () => {
    const sim = createTableSimulation(640, 9620, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
      disableBreezeNudge: true,
    });
    const ramp = sim.layout.elevatedRamps![0]!;
    let completions = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'ramp-complete') completions += 1;
    });

    const ball1 = sim.world.ball;
    ball1.inLaunchLane = false;
    ball1.atPlungerRest = false;
    ball1.x = ramp.entryX - ramp.entryDirX * 14;
    ball1.y = ramp.entryY - ramp.entryDirY * 14;
    ball1.vx = ramp.entryDirX * 680;
    ball1.vy = ramp.entryDirY * 680;

    // Step 4 frames so ball1 boards first
    for (let f = 0; f < 4; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(ball1.elevation).toBe('elevated');

    // Spawn second ball right behind ball1 aiming into the same ramp entrance
    const ball2 = spawnExtraBall(
      sim.world,
      ramp.entryX - ramp.entryDirX * 14,
      ramp.entryY - ramp.entryDirY * 14,
      ramp.entryDirX * 700,
      ramp.entryDirY * 700,
    )!;
    expect(ball2).not.toBeNull();

    let bothElevatedAtOnce = false;
    for (let f = 0; f < 130; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
      if (ball1.elevation === 'elevated' && ball2.elevation === 'elevated') {
        bothElevatedAtOnce = true;
      }
      if (completions >= 2) break;
    }

    expect(bothElevatedAtOnce).toBe(true);
    expect(completions).toBe(2);
    expect(ball1.elevation).toBe('playfield');
    expect(ball2.elevation).toBe('playfield');
  });

  it('accumulates Ramp Chain, boosts next ballDirect hit + charge shave via Ramp Surge, and grants 3-chain master PickupMotes & coins', () => {
    const sim = createTableSimulation(640, 9630, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      disableBreezeNudge: true,
    });
    const ramp = sim.layout.elevatedRamps![0]!;
    for (const e of sim.enemies) e.hp = 5000;

    const completeOneRide = () => {
      const b = sim.world.ball;
      b.inLaunchLane = false;
      b.atPlungerRest = false;
      b.rampExitCooldown = 0;
      b.rampWasInEntry = false;
      b.x = ramp.entryX - ramp.entryDirX * 14;
      b.y = ramp.entryY - ramp.entryDirY * 14;
      b.vx = ramp.entryDirX * 760;
      b.vy = ramp.entryDirY * 760;
      const startDone = sim.rampCompletions;
      for (let f = 0; f < 120 && sim.rampCompletions === startDone; f += 1) {
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
      }
    };

    // Measure baseline direct hit damage without Ramp Surge
    const lowerEnemy = sim.enemies.find((e) => e.deck === 'lower' && e.alive)!;
    lowerEnemy.chargeProgress = 0.5;
    const b = sim.world.ball;
    b.inLaunchLane = false;
    b.atPlungerRest = false;
    b.x = lowerEnemy.x;
    b.y = lowerEnemy.y + lowerEnemy.radius + b.radius - 2;
    b.vx = 0;
    b.vy = -520;
    const direct0 = sim.damageBySource.ballDirect;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    const baseHitDmg = sim.damageBySource.ballDirect - direct0;
    expect(baseHitDmg).toBeGreaterThan(0);

    // Complete 3 consecutive ramp rides
    completeOneRide();
    expect(sim.rampComboCount).toBe(1);
    expect(sim.rampSurgeBonus).toBeCloseTo(0.2, 5);
    expect(sim.rampSurgeTimer).toBeGreaterThan(3.0);

    completeOneRide();
    expect(sim.rampComboCount).toBe(2);
    expect(sim.rampSurgeBonus).toBeCloseTo(0.3, 5);

    const motesBefore3 = sim.pickupMotes.length;
    const coinsBefore3 = sim.chestBonusCoins;
    completeOneRide();
    expect(sim.rampComboCount).toBe(3);
    expect(sim.rampSurgeBonus).toBeCloseTo(0.4, 5);
    expect(sim.pickupMotes.length).toBeGreaterThanOrEqual(motesBefore3 + 2);
    // 3rd ride awards Math.min(3, 1+floor(3/2))=2 + 3 master bonus = +5 coins
    expect(sim.chestBonusCoins).toBeGreaterThanOrEqual(coinsBefore3 + 5);

    // Next direct hit consumes Ramp Surge (+40% ballDirect + extra 0.12 charge shave)
    lowerEnemy.hitCooldown = 0;
    lowerEnemy.broken = false;
    lowerEnemy.chargeProgress = 0.5;
    sim.combo = 0;
    b.x = lowerEnemy.x;
    b.y = lowerEnemy.y + lowerEnemy.radius + b.radius - 2;
    b.vx = 0;
    b.vy = -520;
    const directBeforeSurge = sim.damageBySource.ballDirect;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    const surgeHitDmg = sim.damageBySource.ballDirect - directBeforeSurge;
    expect(surgeHitDmg).toBeGreaterThan(baseHitDmg);
    expect(sim.rampSurgeTimer).toBe(0);
    expect(sim.rampSurgeBonus).toBe(0);
    // Charge bar shaved by at least 0.12 base + 0.12 Ramp Surge = 0.24
    expect(lowerEnemy.chargeProgress).toBeLessThan(0.3);
  });

  it('never damages upper-deck enemies when lower deck is empty, extends Ramp Surge to 4.5s, and respects 3s ult charge lock', () => {
    const sim = createTableSimulation(640, 9640, {
      mode: 'dungeon',
      tableNumber: 3,
      stage: 3, // Boss on upper deck; lower deck is empty
      disableBreezeNudge: true,
    });
    const ramp = sim.layout.elevatedRamps![0]!;
    const upperEnemies = sim.enemies.filter((e) => e.deck === 'upper' && e.alive);
    expect(upperEnemies.length).toBeGreaterThan(0);
    expect(sim.enemies.filter((e) => e.deck === 'lower' && e.alive).length).toBe(0);
    const upperHpBefore = upperEnemies.map((e) => e.hp);

    // Engage 3s post-ult charge lock and zero energy
    sim.ultChargeLockTimer = 3.0;
    sim.squad[0]!.energy = 0;

    let completeEvent: { value: number; secondaryValue: number } | null = null;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'ramp-complete') {
        completeEvent = { value: ev.value, secondaryValue: ev.secondaryValue };
      }
    });

    const b = sim.world.ball;
    b.inLaunchLane = false;
    b.atPlungerRest = false;
    b.x = ramp.entryX - ramp.entryDirX * 14;
    b.y = ramp.entryY - ramp.entryDirY * 14;
    b.vx = ramp.entryDirX * 760;
    b.vy = ramp.entryDirY * 760;

    for (let f = 0; f < 120 && !completeEvent; f += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    expect(completeEvent).not.toBeNull();
    expect(completeEvent!.secondaryValue).toBe(0);
    // 0 cross-deck damage to upper enemies!
    expect(upperEnemies.map((e) => e.hp)).toEqual(upperHpBefore);
    expect(sim.damageBySource.tableMechanic).toBe(0);
    // Surge extended to 4.5s on empty lower deck
    expect(sim.rampSurgeTimer).toBeGreaterThan(4.3);
    // Leader energy stayed 0 because 3s ultChargeLockTimer was active
    expect(sim.squad[0]!.energy).toBe(0);
  });

  it('boards the elevated ramp in one unobstructed shot from a genuine 480Hz right-flipper sweet-spot swing (and left-flipper straight-up swing) across all 4 tables, even with center guard post raised', () => {
    for (const tableNumber of [1, 2, 3, 4] as const) {
      // 1. Right-flipper cross-table sweet-spot one-shot (flipper starts at restAngle, zero ball velocity)
      const simRight = createTableSimulation(640, 9700 + tableNumber, {
        mode: 'dungeon',
        tableNumber,
        stage: 3, // Boss on upper deck -> unobstructed lower deck
        disableBreezeNudge: true,
      });
      // Raise the center guard post to verify even an active guard post does not block the corridor
      simRight.guardPost?.activate(8);
      const ramp = simRight.layout.elevatedRamps![0]!;
      const ball = simRight.world.ball;
      ball.inLaunchLane = false;
      ball.atPlungerRest = false;
      ball.x = 198;
      ball.y = 1208;
      ball.vx = 0;
      ball.vy = 0;

      let enteredAtSec = -1;
      let completedAtSec = -1;
      let obstacleHits = 0;
      let sawElevated = false;
      simRight.eventBus.subscribe((ev) => {
        if (ev.kind === 'ramp-enter' && enteredAtSec < 0) enteredAtSec = elapsed;
        if (ev.kind === 'ramp-complete' && completedAtSec < 0) completedAtSec = elapsed;
        if (
          ev.kind === 'bumper-hit' ||
          ev.kind === 'slingshot-hit' ||
          ev.kind === 'guard-post-counter' ||
          ev.kind === 'target-hit'
        ) {
          obstacleHits += 1;
        }
      });

      let elapsed = 0;
      for (let f = 0; f < 110; f += 1) {
        elapsed = (f + 1) / 60;
        stepRoomFrame(simRight, 1 / 60, {
          leftPressed: false,
          rightPressed: true,
          plungerHeld: false,
        });
        simRight.eventBus.flush();
        if (ball.elevation === 'elevated') sawElevated = true;
        if (completedAtSec >= 0) break;
      }

      expect(sawElevated, `Table ${tableNumber} right-flipper shot failed to elevate`).toBe(true);
      expect(
        enteredAtSec,
        `Table ${tableNumber} right-flipper shot did not enter within 1s`,
      ).toBeGreaterThan(0);
      expect(enteredAtSec).toBeLessThanOrEqual(1.0);
      expect(
        obstacleHits,
        `Table ${tableNumber} right-flipper shot hit an obstacle before ramp`,
      ).toBe(0);
      expect(completedAtSec).toBeGreaterThan(enteredAtSec);
      const rideSec = completedAtSec - enteredAtSec;
      expect(rideSec).toBeGreaterThanOrEqual(0.45);
      expect(rideSec).toBeLessThanOrEqual(0.7);
      // Clean return into left inlane heading straight onto left flipper
      expect(ball.elevation).toBe('playfield');
      expect(Math.abs(ball.x - ramp.exitX)).toBeLessThan(8);
      expect(ball.vy).toBeGreaterThanOrEqual(260);

      // 2. Left-flipper mid-blade straight-up one-shot also boards cleanly via dot >= 0.45 cone
      const simLeft = createTableSimulation(640, 9750 + tableNumber, {
        mode: 'dungeon',
        tableNumber,
        stage: 3,
        disableBreezeNudge: true,
      });
      simLeft.guardPost?.activate(8);
      const lBall = simLeft.world.ball;
      lBall.inLaunchLane = false;
      lBall.atPlungerRest = false;
      lBall.x = 136;
      lBall.y = 1198;
      lBall.vx = 0;
      lBall.vy = 0;

      let leftEnteredSec = -1;
      let leftCompletedSec = -1;
      let leftObstacleHits = 0;
      simLeft.eventBus.subscribe((ev) => {
        if (ev.kind === 'ramp-enter' && leftEnteredSec < 0) leftEnteredSec = lElapsed;
        if (ev.kind === 'ramp-complete' && leftCompletedSec < 0) leftCompletedSec = lElapsed;
        if (
          ev.kind === 'bumper-hit' ||
          ev.kind === 'slingshot-hit' ||
          ev.kind === 'guard-post-counter' ||
          ev.kind === 'target-hit'
        ) {
          leftObstacleHits += 1;
        }
      });

      let lElapsed = 0;
      for (let f = 0; f < 110; f += 1) {
        lElapsed = (f + 1) / 60;
        stepRoomFrame(simLeft, 1 / 60, {
          leftPressed: true,
          rightPressed: false,
          plungerHeld: false,
        });
        simLeft.eventBus.flush();
        if (leftCompletedSec >= 0) break;
      }

      expect(
        leftEnteredSec,
        `Table ${tableNumber} left-flipper shot failed to board`,
      ).toBeGreaterThan(0);
      expect(leftEnteredSec).toBeLessThanOrEqual(1.0);
      expect(leftObstacleHits).toBe(0);
      expect(leftCompletedSec).toBeGreaterThan(leftEnteredSec);
      expect(Math.abs(lBall.x - ramp.exitX)).toBeLessThan(8);
      expect(lBall.vy).toBeGreaterThanOrEqual(260);
    }
  });
});
