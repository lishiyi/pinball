import { describe, expect, it } from 'vitest';
import { DRAIN_DAMAGE_HP, HP_PER_HALF_HEART } from '../data/biomes';
import { CREATURES } from '../data/creatures';
import { buildTableStageEncounter } from '../data/encounters';
import {
  createTableSimulation,
  resetRoomBall,
  stepRoomFrame,
  triggerSquadSkill,
} from '../engine/tableSimulation';

const IDLE = { leftPressed: false, rightPressed: false, plungerHeld: false };

describe('TableSimulation: Tables 2-3 mechanics, Echo Bumper, Spinner, Overdrive, Cross-Shot, and anti-loop', () => {
  it('triggers Table 2 Prism Reflector refraction bolt damage and respects 10s crystal guard post duration', () => {
    const sim = createTableSimulation(640, 8201, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    expect(sim.prismReflectors.length).toBe(2);
    expect(sim.guardPost?.getDefaultDuration()).toBe(10);

    const upperEnemy = sim.enemies.find((e) => e.deck === 'upper')!;
    const hpBefore = upperEnemy.hp;
    const leftPrism = sim.prismReflectors[0]!.getVisualState();

    // Shoot ball directly into left prism reflector apex at (28, 316)
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = leftPrism.points![1]!.x + 12;
    ball.y = leftPrism.points![1]!.y;
    ball.vx = -450;
    ball.vy = 0;

    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(upperEnemy.hp).toBeLessThan(hpBefore);
    expect(sim.arcProjectiles.length).toBeGreaterThan(0);

    // Clearing right target bank raises the Table 2 guard post for its configured 10s
    const rightTargets = sim.dropTargets.filter((t) => t.bank === 'right');
    for (const t of rightTargets) {
      const vis = t.getVisualState();
      ball.x = vis.x - 10;
      ball.y = vis.y;
      ball.vx = 360;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(sim.guardPost?.isActive()).toBe(true);
    expect(sim.guardPost?.getRemainingSeconds()).toBeGreaterThan(9.5);
  });

  it('runs Table 3 Rotating Star-Wheel deflection, Dual Rune Gate resonance, and 2-charge Starlight Warp Vortex teleport', () => {
    const sim = createTableSimulation(640, 8202, {
      mode: 'dungeon',
      tableNumber: 3,
      stage: 2,
      squadIds: ['ember_fox'],
    });
    expect(sim.starWheel).not.toBeNull();
    expect(sim.runeGates.length).toBe(2);
    expect(sim.myceliumRing?.warpToUpper).toBe(true);
    expect(sim.myceliumRing?.requiredCharges).toBe(2);

    // 1. Star-Wheel rotates over time and deflects impacting balls tangentially
    const wheel = sim.starWheel!;
    const initialAngle = wheel.getVisualState().angle ?? 0;
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = wheel.getVisualState().x;
    ball.y = wheel.getVisualState().y + wheel.getVisualState().radius + 10;
    ball.vx = 0;
    ball.vy = -500;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(wheel.getVisualState().angle).not.toBe(initialAngle);
    expect(Math.abs(ball.vx)).toBeGreaterThan(50);

    // 2. Dual Rune Gates: lighting left then right triggers Twin Rune Resonance damage & resets gates
    const upperTarget = sim.enemies.find((e) => e.deck === 'upper')!;
    const hpBeforeRune = upperTarget.hp;
    for (const gate of sim.runeGates) {
      const gVis = gate.getVisualState();
      ball.x = gVis.x;
      ball.y = gVis.y;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(upperTarget.hp).toBeLessThan(hpBeforeRune);
    expect(sim.runeGates.every((g) => !g.isLit())).toBe(true);

    // 3. Starlight Warp Vortex: 2 passes fire cosmic beam and warp ball straight into upper deck (y < 640)
    const ringVis = sim.myceliumRing!.getVisualState();
    for (let pass = 0; pass < 2; pass += 1) {
      ball.x = ringVis.x;
      ball.y = ringVis.y;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
      if (pass === 0) {
        for (let f = 0; f < 40; f += 1) {
          ball.x = 166;
          ball.y = 1040;
          ball.vx = 0;
          ball.vy = 0;
          stepRoomFrame(sim, 1 / 60, IDLE);
        }
      }
    }
    expect(ball.y).toBeLessThan(640);
    expect(sim.myceliumRing!.getCharges()).toBe(0);
    const warpedTrail = sim.ballTrails.get(ball.id) ?? [];
    expect(warpedTrail.every((pt) => pt.y < 640)).toBe(true);
  });

  it('rotates top rollover skillShotLaneIndex in one-hand mode when both flippers press together', () => {
    const sim = createTableSimulation(640, 8301, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
      controlMode: 'one-hand',
    });
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = 166;
    ball.y = 820;

    const beforeIdx = sim.skillShotLaneIndex;
    stepRoomFrame(sim, 1 / 60, { leftPressed: true, rightPressed: true, plungerHeld: false });
    expect(sim.skillShotLaneIndex).toBe((beforeIdx + 1) % sim.rollovers.length);

    // Holding does not rotate again until release + next press
    stepRoomFrame(sim, 1 / 60, { leftPressed: true, rightPressed: true, plungerHeld: false });
    expect(sim.skillShotLaneIndex).toBe((beforeIdx + 1) % sim.rollovers.length);
  });

  it('normalizes Table 2 and Table 3 boss summon attack damage to 5 HP (0.5❤)', () => {
    for (const tableNumber of [2, 3] as const) {
      const sim = createTableSimulation(640, 8400 + tableNumber, {
        mode: 'dungeon',
        tableNumber,
        stage: 3,
        squadIds: ['ember_fox'],
      });
      const ball = sim.world.ball;
      ball.inLaunchLane = false;
      ball.atPlungerRest = false;
      ball.x = 166;
      ball.y = 350;

      const boss = sim.enemies.find((e) => e.isBoss)!;
      boss.chargeProgress = 0.995;
      const initialCount = sim.enemies.length;

      for (let i = 0; i < 10 && sim.enemies.length === initialCount; i += 1) {
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
      }

      const summon = sim.enemies.find((e) => !e.isBoss && e.alive);
      expect(summon).toBeDefined();
      expect(summon?.attackDamage).toBe(5);
    }
  });

  it('clears ballTrail and ballTrails when resetRoomBall is called', () => {
    const sim = createTableSimulation(640, 8501, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = 166;
    ball.y = 780;
    ball.vx = 180;
    ball.vy = -220;

    for (let i = 0; i < 6; i += 1) {
      stepRoomFrame(sim, 1 / 60, IDLE);
    }
    expect(sim.ballTrail.length).toBeGreaterThan(0);
    expect(sim.ballTrails.size).toBeGreaterThan(0);

    resetRoomBall(sim);
    expect(sim.ballTrail.length).toBe(0);
    expect(sim.ballTrails.size).toBe(0);
  });

  it('spawns Echo Bumper + 2 Pickup Motes on monster defeat, bursts on 3rd hit with splash damage, and clears on reset/stage clear', () => {
    const sim = createTableSimulation(640, 8601, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
      unlockedCreatureIds: [
        'ember_fox',
        'slime_drop',
        'shroom_calf',
        'coal_dragon',
        'leaf_hedgehog',
      ],
    });
    const victim = sim.enemies[0]!;
    const survivor = sim.enemies[1]!;
    victim.hp = 1;
    survivor.chargeProgress = 0.5;
    const survivorHpBefore = survivor.hp;

    // Kill the first enemy via direct ball collision
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = victim.x;
    ball.y = victim.y + victim.radius + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -520;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(victim.alive).toBe(false);
    expect(sim.echoBumpers.length).toBe(1);
    expect(sim.echoBumpers[0]!.x).toBe(victim.x);
    expect(sim.echoBumpers[0]!.y).toBe(victim.y);
    expect(sim.pickupMotes.length).toBe(2);

    // Collect 1 Pickup Mote -> +1 combo, +3 energy, +1 coin
    const mote = sim.pickupMotes[0]!;
    const coinsBefore = sim.chestBonusCoins;
    const comboBeforeMote = sim.combo;
    ball.x = mote.x;
    ball.y = mote.y;
    ball.vx = 40;
    ball.vy = 0;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(sim.pickupMotes.length).toBe(1);
    expect(sim.chestBonusCoins).toBe(coinsBefore + 1);
    expect(sim.combo).toBeGreaterThanOrEqual(comboBeforeMote + 1);

    // Hit Echo Bumper 3 times (spacing > 0.12s cooldown) -> bursts & splashes survivor
    const echo = sim.echoBumpers[0]!;
    const burstEvents: string[] = [];
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'echo-bumper-burst') burstEvents.push(ev.targetId);
    });

    for (let hit = 0; hit < 3; hit += 1) {
      ball.x = echo.x;
      ball.y = echo.y + echo.radius + ball.radius - 1;
      ball.vx = 0;
      ball.vy = -480;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
      // Move ball clear and advance past 0.12s hitCooldown
      ball.x = 166;
      ball.y = 740;
      ball.vx = 0;
      ball.vy = 0;
      for (let f = 0; f < 10; f += 1) {
        stepRoomFrame(sim, 1 / 60, IDLE);
        sim.eventBus.flush();
      }
    }

    expect(sim.echoBumpers.length).toBe(0);
    expect(burstEvents.length).toBe(1);
    expect(survivor.hp).toBeLessThan(survivorHpBefore);

    // Spawn another Echo Bumper then verify resetRoomBall clears Echo Bumpers & Pickup Motes
    survivor.hp = 1;
    ball.x = survivor.x;
    ball.y = survivor.y + survivor.radius + ball.radius - 2;
    ball.vx = 0;
    ball.vy = -500;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();
    expect(sim.echoBumpers.length).toBe(1);
    expect(sim.pickupMotes.length).toBeGreaterThanOrEqual(2);

    resetRoomBall(sim);
    expect(sim.echoBumpers.length).toBe(0);
    expect(sim.pickupMotes.length).toBe(0);

    // Boss HP milestones (crossing 66% and 33% HP) each spawn 1 Echo Bumper + 2 Pickup Motes
    const bossSim = createTableSimulation(640, 8605, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 3,
      squadIds: ['ember_fox'],
    });
    const boss = bossSim.enemies.find((e) => e.isBoss)!;
    expect(bossSim.echoBumpers.length).toBe(0);
    boss.hp = Math.round(boss.maxHp * 0.67);
    bossSim.camera.activeDeck = boss.deck;
    bossSim.squad[0]!.energy = bossSim.squad[0]!.maxEnergy;
    triggerSquadSkill(bossSim, 0);
    expect(bossSim.echoBumpers.length).toBe(1);
    expect(bossSim.pickupMotes.length).toBe(2);
  });

  it('settles velocity-scaled multi-tick Spinner rewards without 480Hz substep spam while dwelling inside', () => {
    const sim = createTableSimulation(640, 8602, {
      mode: 'dungeon',
      tableNumber: 2,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const leftSpinner = sim.spinners.find((s) => s.side === 'left')!;
    expect(leftSpinner).toBeDefined();
    const spVis = leftSpinner.getVisualState();

    const tickEvents: number[] = [];
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'spinner-tick') tickEvents.push(ev.value);
    });

    // High-speed pass (~780u/s -> floor(780/130) = 6 ticks) entering from slightly below sensor
    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.x = spVis.x;
    ball.y = spVis.y + 8;
    ball.vx = 0;
    ball.vy = -780;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    const queuedAfterEnter = leftSpinner.pendingTicks + tickEvents.length;
    expect(queuedAfterEnter).toBeGreaterThanOrEqual(5);
    expect(queuedAfterEnter).toBeLessThanOrEqual(9);

    // Park/dwell the ball directly inside the spinner sensor for 0.4s (~192 substeps past 0.25s cooldown):
    // enter-edge gating must prevent any additional re-triggering while stationary inside!
    const totalExpected = queuedAfterEnter;
    for (let f = 0; f < 24; f += 1) {
      ball.x = spVis.x;
      ball.y = spVis.y;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(leftSpinner.pendingTicks + tickEvents.length).toBe(totalExpected);

    // Move ball away into open air (preventing drain reset) and let remaining damped ticks finish within ~1.4s
    for (let f = 0; f < 90 && leftSpinner.pendingTicks > 0; f += 1) {
      ball.x = 166;
      ball.y = 480;
      ball.vx = 0;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }
    expect(leftSpinner.pendingTicks).toBe(0);
    expect(tickEvents.length).toBe(totalExpected);
    expect(sim.combo).toBeGreaterThanOrEqual(totalExpected);
    expect(sim.maxCombo).toBeGreaterThanOrEqual(totalExpected);
  });

  it('activates 8s Overdrive when all 4 upper side standup targets are lit, making center pad advance 2 charges per pass', () => {
    const sim = createTableSimulation(640, 8603, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const upperTargets = sim.dropTargets.filter(
      (t) => t.bank === 'upper-left' || t.bank === 'upper-right',
    );
    expect(upperTargets.length).toBe(4);

    let overdriveStarted = false;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'overdrive-start') overdriveStarted = true;
    });

    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    for (const target of upperTargets) {
      const vis = target.getVisualState();
      const fromRight = target.bank === 'upper-left';
      ball.x = vis.x + (fromRight ? ball.radius - 1 : -(ball.radius - 1));
      ball.y = vis.y;
      ball.vx = fromRight ? -420 : 420;
      ball.vy = 0;
      stepRoomFrame(sim, 1 / 60, IDLE);
      sim.eventBus.flush();
    }

    expect(overdriveStarted).toBe(true);
    expect(sim.overdriveTimer).toBeGreaterThan(7.5);
    expect(upperTargets.every((t) => !t.isLit())).toBe(true);

    // Single pass through lower center pad (requiredCharges = 3) must advance 2 charges directly!
    const ring = sim.myceliumRing!;
    const ringVis = ring.getVisualState();
    expect(ring.getCharges()).toBe(0);

    ball.x = ringVis.x;
    ball.y = ringVis.y;
    ball.vx = 0;
    ball.vy = -260;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(ring.getCharges()).toBe(2);
  });

  it('lights right-orbit Cross-Shot chevron on left spinner pass and fires homing bolt damage on right spinner pass within 5s', () => {
    const sim = createTableSimulation(640, 8604, {
      mode: 'dungeon',
      tableNumber: 3,
      stage: 1,
      squadIds: ['ember_fox'],
    });
    const leftSpinner = sim.spinners.find((s) => s.side === 'left')!;
    const rightSpinner = sim.spinners.find((s) => s.side === 'right')!;
    const lVis = leftSpinner.getVisualState();
    const rVis = rightSpinner.getVisualState();

    const totalEnemyHpBefore = sim.enemies.reduce((sum, e) => sum + e.hp, 0);
    let crossShotEvents = 0;
    sim.eventBus.subscribe((ev) => {
      if (ev.kind === 'cross-shot') crossShotEvents += 1;
    });

    const ball = sim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    // 1. Pass through left spinner -> lights right-orbit for 5s
    ball.x = lVis.x;
    ball.y = lVis.y;
    ball.vx = 0;
    ball.vy = -650;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    expect(sim.comboShotTarget.target).toBe('right-orbit');
    expect(sim.comboShotTarget.timer).toBeGreaterThan(4.5);

    // 2. Pass through right spinner within 5s -> triggers Cross-Shot homing damage & chains to center-pad
    ball.x = rVis.x;
    ball.y = rVis.y;
    ball.vx = 0;
    ball.vy = -650;
    stepRoomFrame(sim, 1 / 60, IDLE);
    sim.eventBus.flush();

    const totalEnemyHpAfter = sim.enemies.reduce((sum, e) => sum + e.hp, 0);
    expect(crossShotEvents).toBe(1);
    expect(sim.comboShotTarget.chainCount).toBe(1);
    expect(sim.comboShotTarget.target).toBe('center-pad');
    expect(totalEnemyHpAfter).toBeLessThan(totalEnemyHpBefore);
  });

  it('deducts 10 HP (1❤) on bottom drain and enforces 5-HP multiples on all creature heals and Table 1-3 enemy attacks', () => {
    expect(DRAIN_DAMAGE_HP).toBe(10);

    // 1. Bottom drain deducts exactly 10 HP (1❤) and pushes ball-drained with value 10
    const drainSim = createTableSimulation(640, 9101, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
      hp: 80,
      maxHp: 100,
    });
    const drainEventValues: number[] = [];
    drainSim.eventBus.subscribe((ev) => {
      if (ev.kind === 'ball-drained') drainEventValues.push(ev.value);
    });
    const ball = drainSim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;
    ball.bubbleShieldTimer = 0;
    ball.x = 166;
    ball.y = drainSim.layout.height + 24;
    ball.vx = 0;
    ball.vy = 200;
    stepRoomFrame(drainSim, 1 / 60, IDLE);
    drainSim.eventBus.flush();

    expect(drainSim.hp).toBe(70);
    expect(drainEventValues).toEqual([10]);

    // 2. Every creature in catalog has healAmount as a multiple of 5, and scaled Lv.1-4 heals stay multiples of 5
    for (const creature of Object.values(CREATURES)) {
      expect(creature.skill.healAmount % HP_PER_HALF_HEART).toBe(0);
      if (creature.skill.healAmount > 0) {
        for (const skillLevel of [1, 2, 3, 4]) {
          const healSim = createTableSimulation(640, 9200 + skillLevel, {
            mode: 'dungeon',
            tableNumber: 1,
            stage: 1,
            hp: 40,
            maxHp: 100,
            squadIds: [creature.id],
            skillLevels: { [creature.id]: skillLevel },
          });
          healSim.squad[0]!.energy = healSim.squad[0]!.maxEnergy;
          expect(triggerSquadSkill(healSim, 0)).toBe(true);
          const healed = healSim.hp - 40;
          expect(healed).toBeGreaterThan(0);
          expect(healed % HP_PER_HALF_HEART).toBe(0);
        }
      }
    }

    // 3. Every Table 1-3 x Stage 1-3 x variant enemy attackDamage is a strict multiple of 5
    for (const tableNumber of [1, 2, 3] as const) {
      for (const stage of [1, 2, 3] as const) {
        for (const variant of [0, 1, 2]) {
          const spawns = buildTableStageEncounter(tableNumber, stage, variant);
          for (const spawn of spawns) {
            expect(spawn.attackDamage).toBeGreaterThanOrEqual(HP_PER_HALF_HEART);
            expect(spawn.attackDamage % HP_PER_HALF_HEART).toBe(0);
          }
        }
      }
    }
  });

  it('does not falsely trigger anti-loop escape during rapid lower 3-mushroom bumper chains, while still rescuing true dead-end loops', () => {
    // 1. High-frequency lower 3-bumper chain (12 hits in ~2.4s) must NOT trigger forced loop escape
    const bumperSim = createTableSimulation(640, 9301, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });
    bumperSim.enemies.length = 0;
    const lowerBumpers = bumperSim.layout.bumpers.filter((b) => b.id.startsWith('bumper-lower-'));
    expect(lowerBumpers).toHaveLength(3);

    let bumperHitCount = 0;
    bumperSim.eventBus.subscribe((ev) => {
      if (ev.kind === 'bumper-hit') bumperHitCount += 1;
    });

    const ball = bumperSim.world.ball;
    ball.inLaunchLane = false;
    ball.atPlungerRest = false;

    for (let hitIdx = 0; hitIdx < 12; hitIdx += 1) {
      const target = lowerBumpers[hitIdx % lowerBumpers.length]!;
      // Place ball approaching the bumper edge and step 12 frames (0.2s) -> 12 hits across 2.4s
      ball.x = target.x;
      ball.y = target.y + target.radius + ball.radius + 3;
      ball.vx = 0;
      ball.vy = -420;
      for (let f = 0; f < 12; f += 1) {
        stepRoomFrame(bumperSim, 1 / 60, IDLE);
        bumperSim.eventBus.flush();
      }
    }

    expect(bumperHitCount).toBeGreaterThanOrEqual(10);
    expect(bumperSim.world.loopBreakCount).toBe(0);
    expect(bumperSim.world.breezeCount).toBe(0);

    // 2. Genuine static-kicker dead-end loop (facing non-bumper kickers) MUST still be rescued
    const trapSim = createTableSimulation(640, 9302, {
      mode: 'dungeon',
      tableNumber: 1,
      stage: 1,
    });
    trapSim.enemies.length = 0;
    trapSim.world.dynamicColliders.push(
      {
        kind: 'segment',
        id: 'deadend-wall-left',
        tag: 'slingshot',
        ax: 136,
        ay: 840,
        bx: 136,
        by: 930,
        restitution: 1,
        kickSpeed: 300,
        active: true,
      },
      {
        kind: 'segment',
        id: 'deadend-wall-right',
        tag: 'slingshot',
        ax: 196,
        ay: 840,
        bx: 196,
        by: 930,
        restitution: 1,
        kickSpeed: 300,
        active: true,
      },
      {
        kind: 'segment',
        id: 'deadend-floor',
        tag: 'target',
        ax: 136,
        ay: 930,
        bx: 196,
        by: 930,
        restitution: 1,
        kickSpeed: 280,
        active: true,
      },
    );

    const trapBall = trapSim.world.ball;
    trapBall.inLaunchLane = false;
    trapBall.atPlungerRest = false;
    trapBall.x = 166;
    trapBall.y = 885;
    trapBall.vx = 290;
    trapBall.vy = 0;

    for (let f = 0; f < 240; f += 1) {
      stepRoomFrame(trapSim, 1 / 60, IDLE);
      trapSim.eventBus.flush();
      if (trapSim.world.loopBreakCount > 0) break;
    }

    expect(trapSim.world.loopBreakCount).toBeGreaterThanOrEqual(1);
    expect(trapSim.world.breezeCount).toBeGreaterThanOrEqual(1);
  });
});
