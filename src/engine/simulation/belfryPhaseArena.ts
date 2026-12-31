import { MushroomBumperMechanic } from '../mechanics/builtInMechanics';
import type { CircleCollider } from '../mechanics/types';
import { type BallState, MAX_BALL_SPEED } from '../physics';
import { clamp } from '../vector';
import { addCombo, spawnResonanceWave } from './coreHelpers';
import { removeDynamicCollider, spawnCurseTileForCaster } from './dungeonObjects';
import type { BelfryDestroyedFixture, BelfryPhaseFixture, RoomSimulation, SimEnemy } from './types';

export const BELFRY_P2_SAWTOOTH_POSITIONS = [
  { id: 'belfry-sawtooth-left', x: 70, y: 968 },
  { id: 'belfry-sawtooth-right', x: 262, y: 968 },
] as const;
export const BELFRY_P2_SAWTOOTH_RADIUS = 12;
export const BELFRY_P2_SAWTOOTH_BASE_KICK = 520;
export const BELFRY_P2_SAWTOOTH_OVERCHARGE_KICK = 590;
export const BELFRY_P2_SAWTOOTH_CYCLE_SECONDS = 6.5;
export const BELFRY_P2_SAWTOOTH_WARNING_SECONDS = 2.5;
export const BELFRY_P2_SAWTOOTH_INTERRUPT_STAGGER = 0.04;
export const BELFRY_P2_OVERCHARGE_BOSS_BOOST = 0.12;
export const BELFRY_P2_GEAR_OVERLOAD_CHARGE_THRESHOLD = 0.65;
export const BELFRY_P2_GEAR_OVERLOAD_ACCEL_MULT = 1.45;
export const BELFRY_P2_BUMPER_KICK = 540;

export const BELFRY_P3_OBELISK_POSITIONS = [
  { id: 'belfry-obelisk-left', x: 78, y: 868 },
  { id: 'belfry-obelisk-right', x: 254, y: 868 },
] as const;
export const BELFRY_P3_OBELISK_RADIUS = 11;
export const BELFRY_P3_OBELISK_KICK = 560;
export const BELFRY_P3_BUMPER_KICK = 560;
export const BELFRY_P3_SAUCER_HOLD_SECONDS = 0.22;
/** Down-left angles targeting midfield bumpers/flank, strictly away from rear weakpoint (166, 748). */
export const BELFRY_P3_SAUCER_EJECT_ANGLES: readonly [number, number] = [1.98, 2.38];
export const BELFRY_P3_PENDULUM_ACTIVE_THRESHOLD = 0.4;
export const BELFRY_P3_PENDULUM_DEFLECT_ACCEL = 520;
export const BELFRY_P3_ECLIPSE_CHARGE_THRESHOLD = 0.6;
export const BELFRY_P3_ECLIPSE_MAX_Y = 970;
export const BELFRY_P3_ECLIPSE_SWIRL_ACCEL = 300;
export const BELFRY_P3_ECLIPSE_OUTER_RADIUS = 148;

const BELFRY_CENTER_BUMPER_ID = 'bumper-belfry-center';
const BELFRY_SIDE_BUMPER_IDS = new Set(['bumper-belfry-left', 'bumper-belfry-right']);
const FIXTURE_HIT_COOLDOWN = 0.06;

function pushBallsOutOfCircle(sim: RoomSimulation, cx: number, cy: number, radius: number): void {
  const minLeft = sim.layout.bounds.left + 14;
  const maxRight = sim.layout.launchLane.dividerX - 14;
  const minTop = sim.layout.bounds.top + 14;
  const maxBottom = sim.layout.worldHeight - 40;
  for (let i = 0; i < sim.world.balls.length; i += 1) {
    const ball = sim.world.balls[i]!;
    if (ball.respawnTimer > 0 || ball.inLaunchLane || ball.elevation !== 'playfield') continue;
    const dx = ball.x - cx;
    const dy = ball.y - cy;
    const minDist = radius + ball.radius + 3;
    const dist = Math.hypot(dx, dy);
    if (dist >= minDist) continue;
    const nx = dist > 0.001 ? dx / dist : cx < sim.layout.playfieldCenterX ? 1 : -1;
    const ny = dist > 0.001 ? dy / dist : 0;
    ball.x = clamp(cx + nx * minDist, minLeft, maxRight);
    ball.y = clamp(cy + ny * minDist, minTop, maxBottom);
  }
}

function buildPhaseFixture(
  id: string,
  kind: BelfryPhaseFixture['kind'],
  x: number,
  y: number,
  radius: number,
  kickSpeed: number,
  startEmerged: boolean,
): BelfryPhaseFixture {
  const collider: CircleCollider = {
    kind: 'circle',
    id,
    tag: 'belfry-fixture',
    x,
    y,
    radius,
    restitution: 1.04,
    kickSpeed,
    active: true,
  };
  return {
    id,
    kind,
    x,
    y,
    radius,
    baseKickSpeed: kickSpeed,
    collider,
    emergeProgress: startEmerged ? 1 : 0,
    pulse: startEmerged ? 0 : 0.9,
    hitCooldown: 0,
    overchargeActive: false,
    overchargeTimer: 0,
  };
}

/**
 * Idempotently synchronizes all Table 5 phase-specific arena hardware & dynamic fixtures
 * for targetPhase (1, 2, or 3). Works identically for forward bar-breaks and debug jumps
 * back to Phase 1 (restoring destroyed bumpers, top dividers, post caps, and saucer defaults).
 */
export function syncBelfryPhaseArena(
  sim: RoomSimulation,
  targetPhase: 1 | 2 | 3,
  emitEvents = false,
): void {
  const state = sim.belfryBoss;
  if (!state || sim.tableNumber !== 5) return;

  // 1. Remove all previous phase dynamic fixtures safely through deferred dynamic removal
  for (let i = 0; i < state.phaseFixtures.length; i += 1) {
    const f = state.phaseFixtures[i]!;
    f.collider.active = false;
    removeDynamicCollider(sim, f.collider.id);
    if (emitEvents) {
      sim.eventBus.push('belfry-fixture-shatter', f.x, f.y, targetPhase, 0, f.id);
    }
  }
  state.phaseFixtures = [];
  state.destroyedFixtures = [];

  // 2. Sync static midfield clockwork bumpers: center bumper destroyed in P2/P3, side bumpers supercharged
  let centerBumperPos: { x: number; y: number; r: number } = {
    x: sim.layout.playfieldCenterX,
    y: 986,
    r: 13,
  };
  for (let i = 0; i < sim.mechanics.length; i += 1) {
    const mech = sim.mechanics[i]!;
    if (!(mech instanceof MushroomBumperMechanic)) continue;
    if (mech.id === BELFRY_CENTER_BUMPER_ID) {
      const vis = mech.getVisualState();
      centerBumperPos = { x: vis.x, y: vis.y, r: vis.radius };
      const wasActive = mech.isActive();
      const shouldBeActive = targetPhase === 1;
      mech.setActive(shouldBeActive);
      if (emitEvents && wasActive && !shouldBeActive) {
        sim.eventBus.push(
          'belfry-fixture-shatter',
          vis.x,
          vis.y,
          targetPhase,
          1,
          BELFRY_CENTER_BUMPER_ID,
        );
      }
    } else if (BELFRY_SIDE_BUMPER_IDS.has(mech.id)) {
      mech.setKickSpeedOverride(
        targetPhase === 1
          ? null
          : targetPhase === 2
            ? BELFRY_P2_BUMPER_KICK
            : BELFRY_P3_BUMPER_KICK,
      );
    }
  }

  // 3. Sync top rollover lane dividers & endpoint post caps: destroyed in P3 to widen back-arch weakpoint lane
  const dividersActive = targetPhase !== 3;
  const dividerCraters: BelfryDestroyedFixture[] = [];
  for (let i = 0; i < sim.layout.walls.length; i += 1) {
    const wall = sim.layout.walls[i]!;
    if (!wall.id.startsWith('top-lane-divider-')) continue;
    const wasActive = wall.active !== false;
    wall.active = dividersActive;
    if (!dividersActive) {
      const mx = (wall.ax + wall.bx) * 0.5;
      const my = (wall.ay + wall.by) * 0.5;
      dividerCraters.push({
        id: wall.id,
        kind: 'divider',
        x: mx,
        y: my,
        radius: 9,
        destroyedInPhase: 3,
        shatterAge: emitEvents ? 0 : 2,
      });
      if (emitEvents && wasActive) {
        sim.eventBus.push('belfry-fixture-shatter', mx, my, 3, 2, wall.id);
      }
    }
  }
  for (let i = 0; i < sim.layout.postCaps.length; i += 1) {
    const cap = sim.layout.postCaps[i]!;
    if (!cap.id.startsWith('top-lane-cap-')) continue;
    cap.active = dividersActive;
  }

  // 4. Sync right Clockwork Saucer -> P3 overcharged Crimson Altar (0.22s hold, down-left midfield eject, never aiming weakpoint)
  state.p3AltarOvercharged = targetPhase === 3;
  if (sim.upperSaucer) {
    if (targetPhase === 3) {
      sim.upperSaucer.holdSecondsOverride = BELFRY_P3_SAUCER_HOLD_SECONDS;
      sim.upperSaucer.ejectAnglesOverride = BELFRY_P3_SAUCER_EJECT_ANGLES;
    } else {
      sim.upperSaucer.holdSecondsOverride = null;
      sim.upperSaucer.ejectAnglesOverride = null;
    }
  }

  // 5. Reset phase pressure timers
  state.p2SawtoothCycleTimer = BELFRY_P2_SAWTOOTH_CYCLE_SECONDS;
  state.p2SawtoothSideToggle = 0;
  state.p3EclipseSqueezeIntensity = 0;

  if (targetPhase === 1) {
    return;
  }

  // Phase 2 & Phase 3 both carry the shattered center bumper crater
  state.destroyedFixtures.push({
    id: BELFRY_CENTER_BUMPER_ID,
    kind: 'bumper',
    x: centerBumperPos.x,
    y: centerBumperPos.y,
    radius: centerBumperPos.r,
    destroyedInPhase: 2,
    shatterAge: targetPhase === 2 && emitEvents ? 0 : 2,
  });

  if (targetPhase === 2) {
    for (let i = 0; i < BELFRY_P2_SAWTOOTH_POSITIONS.length; i += 1) {
      const def = BELFRY_P2_SAWTOOTH_POSITIONS[i]!;
      const fixture = buildPhaseFixture(
        def.id,
        'sawtooth_post',
        def.x,
        def.y,
        BELFRY_P2_SAWTOOTH_RADIUS,
        BELFRY_P2_SAWTOOTH_BASE_KICK,
        !emitEvents,
      );
      state.phaseFixtures.push(fixture);
      sim.world.dynamicColliders.push(fixture.collider);
      pushBallsOutOfCircle(sim, fixture.x, fixture.y, fixture.radius);
      if (emitEvents) {
        sim.eventBus.push('belfry-fixture-rise', fixture.x, fixture.y, 2, 0, fixture.id);
      }
    }
    return;
  }

  // Phase 3: record destroyed dividers, P2 sawtooth ruins, and cracked saucer shell, then raise Astral Obelisks
  for (let i = 0; i < dividerCraters.length; i += 1) {
    state.destroyedFixtures.push(dividerCraters[i]!);
  }
  for (let i = 0; i < BELFRY_P2_SAWTOOTH_POSITIONS.length; i += 1) {
    const def = BELFRY_P2_SAWTOOTH_POSITIONS[i]!;
    state.destroyedFixtures.push({
      id: def.id,
      kind: 'sawtooth_post',
      x: def.x,
      y: def.y,
      radius: BELFRY_P2_SAWTOOTH_RADIUS,
      destroyedInPhase: 3,
      shatterAge: emitEvents ? 0 : 2,
    });
  }
  if (sim.layout.upperSaucer) {
    state.destroyedFixtures.push({
      id: 'belfry-saucer-shell',
      kind: 'saucer_shell',
      x: sim.layout.upperSaucer.pos.x,
      y: sim.layout.upperSaucer.pos.y,
      radius: sim.layout.upperSaucer.outerRadius,
      destroyedInPhase: 3,
      shatterAge: emitEvents ? 0 : 2,
    });
  }

  for (let i = 0; i < BELFRY_P3_OBELISK_POSITIONS.length; i += 1) {
    const def = BELFRY_P3_OBELISK_POSITIONS[i]!;
    const fixture = buildPhaseFixture(
      def.id,
      'astral_obelisk',
      def.x,
      def.y,
      BELFRY_P3_OBELISK_RADIUS,
      BELFRY_P3_OBELISK_KICK,
      !emitEvents,
    );
    state.phaseFixtures.push(fixture);
    sim.world.dynamicColliders.push(fixture.collider);
    pushBallsOutOfCircle(sim, fixture.x, fixture.y, fixture.radius);
    if (emitEvents) {
      sim.eventBus.push('belfry-fixture-rise', fixture.x, fixture.y, 3, 1, fixture.id);
    }
  }
}

/**
 * Handles ball impact against dynamic Table 5 phase fixtures:
 * - P2 Sawtooth Crush Posts: oppressive bumper obstacle; posts alternate lighting one side at a time
 *   for a 2.5s overcharge warning, and hitting the lit post interrupts the upcoming curse/charge pulse
 *   (-4% Boss stagger, zero free direct damage).
 * - P3 Astral Obelisks: high-kick blood-moon ricochet pylons feeding the 4-hit bumper resonance
 *   counter (zero extra free direct damage).
 */
export function handleBelfryPhaseFixtureHit(
  sim: RoomSimulation,
  colliderId: string,
  _ball: BallState,
): boolean {
  const state = sim.belfryBoss;
  if (!state || sim.status !== 'playing') return false;

  let fixture: BelfryPhaseFixture | undefined;
  for (let i = 0; i < state.phaseFixtures.length; i += 1) {
    if (state.phaseFixtures[i]!.id === colliderId) {
      fixture = state.phaseFixtures[i]!;
      break;
    }
  }
  if (!fixture || fixture.hitCooldown > 0) return false;

  fixture.hitCooldown = FIXTURE_HIT_COOLDOWN;
  fixture.pulse = 1;
  addCombo(sim, 1, { deck: 'lower' });
  sim.totalHits += 1;

  if (fixture.kind === 'sawtooth_post') {
    if (fixture.overchargeActive) {
      // Interrupt overcharge warning on both sawtooth posts to prevent curse & Boss charge boost
      for (let i = 0; i < state.phaseFixtures.length; i += 1) {
        const f = state.phaseFixtures[i]!;
        if (f.kind !== 'sawtooth_post') continue;
        f.overchargeActive = false;
        f.overchargeTimer = 0;
        f.collider.kickSpeed = f.baseKickSpeed;
      }
      state.p2SawtoothCycleTimer = BELFRY_P2_SAWTOOTH_CYCLE_SECONDS;
      state.p2SawtoothInterruptCount += 1;
      const boss = sim.enemies.find((e) => e.isBoss && e.alive);
      if (boss && !boss.broken) {
        boss.chargeProgress = Math.max(
          0,
          boss.chargeProgress - BELFRY_P2_SAWTOOTH_INTERRUPT_STAGGER,
        );
      }
      spawnResonanceWave(sim, fixture.x, fixture.y, 54, '#d6b26e', '#a879e6', 0.28);
      sim.eventBus.push('belfry-sawtooth-clash', fixture.x, fixture.y, 1, 1, fixture.id);
    } else {
      sim.eventBus.push('belfry-sawtooth-clash', fixture.x, fixture.y, 0, 0, fixture.id);
    }
    return true;
  }

  // P3 Astral Obelisk: crisp high-kick crimson deflection without free damage or bumper-resonance stunlock
  spawnResonanceWave(sim, fixture.x, fixture.y, 44, '#ff4d63', '#ffd87a', 0.24);
  sim.eventBus.push('belfry-sawtooth-clash', fixture.x, fixture.y, 2, 0, fixture.id);
  return true;
}

/**
 * Advances Table 5 phase fixture animations, P2 sawtooth overcharge cycles,
 * P2 overloaded dual-gear vortex fields, and P3 upper-midfield eclipse tangential pressure.
 */
export function stepBelfryPhaseArenaFrame(
  sim: RoomSimulation,
  boss: SimEnemy | null,
  dt: number,
): void {
  const state = sim.belfryBoss;
  if (!state || sim.status !== 'playing') return;

  for (let i = 0; i < state.phaseFixtures.length; i += 1) {
    const f = state.phaseFixtures[i]!;
    if (f.emergeProgress < 1) {
      f.emergeProgress = Math.min(1, f.emergeProgress + dt / 0.45);
    }
    if (f.pulse > 0) {
      f.pulse = Math.max(0, f.pulse - dt * 4.5);
    }
    if (f.hitCooldown > 0) {
      f.hitCooldown = Math.max(0, f.hitCooldown - dt);
    }
  }

  for (let i = 0; i < state.destroyedFixtures.length; i += 1) {
    state.destroyedFixtures[i]!.shatterAge += dt;
  }

  // Phase 2: Sawtooth Crush Post overcharge cycle & overloaded Dual Shadow Gears
  if (state.phase === 2) {
    const gearsOverloaded = Boolean(
      boss && !boss.broken && boss.chargeProgress >= BELFRY_P2_GEAR_OVERLOAD_CHARGE_THRESHOLD,
    );
    const gearMult = gearsOverloaded ? BELFRY_P2_GEAR_OVERLOAD_ACCEL_MULT : 1;
    state.gearAngle += dt * 1.45 * gearMult;

    const gears = sim.layout.belfryGears;
    if (gears && gears.length > 0) {
      for (let i = 0; i < sim.world.balls.length; i += 1) {
        const b = sim.world.balls[i]!;
        if (
          b.respawnTimer > 0 ||
          b.inLaunchLane ||
          b.elevation !== 'playfield' ||
          b.ballistaCaptured ||
          b.saucerCaptured
        ) {
          continue;
        }
        for (let g = 0; g < gears.length; g += 1) {
          const gear = gears[g]!;
          const dx = b.x - gear.x;
          const dy = b.y - gear.y;
          const distSq = dx * dx + dy * dy;
          const rSq = gear.radius * gear.radius;
          if (distSq >= rSq || distSq < 4) continue;
          const dist = Math.sqrt(distSq);
          const falloff = 1 - dist / gear.radius;
          const tx = (-dy / dist) * gear.dir;
          const ty = (dx / dist) * gear.dir;
          const impulse = gear.accel * gearMult * (0.4 + 0.6 * falloff) * dt;
          b.vx += tx * impulse;
          b.vy += ty * impulse;
          const speed = Math.hypot(b.vx, b.vy);
          if (speed > MAX_BALL_SPEED) {
            const s = MAX_BALL_SPEED / speed;
            b.vx *= s;
            b.vy *= s;
          }
        }
      }
    }

    // Sawtooth Crush Post overcharge telegraph -> curse tile & Boss charge surge if uninterrupted
    if (
      sim.mode === 'dungeon' &&
      boss?.alive &&
      !boss.broken &&
      state.phaseInvulnTimer <= 0 &&
      state.phaseFixtures.length > 0
    ) {
      const anyOvercharging = state.phaseFixtures.some(
        (f) => f.kind === 'sawtooth_post' && f.overchargeActive,
      );
      if (anyOvercharging) {
        let pulseExpired = false;
        for (let i = 0; i < state.phaseFixtures.length; i += 1) {
          const f = state.phaseFixtures[i]!;
          if (f.kind !== 'sawtooth_post' || !f.overchargeActive) continue;
          f.overchargeTimer = Math.max(0, f.overchargeTimer - dt);
          if (f.overchargeTimer === 0) {
            f.overchargeActive = false;
            f.collider.kickSpeed = f.baseKickSpeed;
            pulseExpired = true;
          }
        }
        if (pulseExpired) {
          state.p2SawtoothCycleTimer = BELFRY_P2_SAWTOOTH_CYCLE_SECONDS;
          state.p2SawtoothOverchargeCount += 1;
          spawnCurseTileForCaster(sim, boss);
          boss.chargeProgress = Math.min(
            0.95,
            boss.chargeProgress + BELFRY_P2_OVERCHARGE_BOSS_BOOST,
          );
          spawnResonanceWave(sim, boss.x, boss.y, 108, '#a879e6', '#d6b26e', 0.42);
          sim.eventBus.push('belfry-interference', boss.x, boss.y, 3, 0, 'sawtooth-overcharge');
        }
      } else {
        state.p2SawtoothCycleTimer = Math.max(0, state.p2SawtoothCycleTimer - dt);
        if (state.p2SawtoothCycleTimer === 0) {
          const targetId = BELFRY_P2_SAWTOOTH_POSITIONS[state.p2SawtoothSideToggle]?.id;
          let activated = false;
          for (let i = 0; i < state.phaseFixtures.length; i += 1) {
            const f = state.phaseFixtures[i]!;
            if (f.kind !== 'sawtooth_post') continue;
            if (f.id === targetId) {
              f.overchargeActive = true;
              f.overchargeTimer = BELFRY_P2_SAWTOOTH_WARNING_SECONDS;
              f.collider.kickSpeed = BELFRY_P2_SAWTOOTH_OVERCHARGE_KICK;
              activated = true;
            } else {
              f.overchargeActive = false;
              f.overchargeTimer = 0;
              f.collider.kickSpeed = f.baseKickSpeed;
            }
          }
          if (activated) {
            state.p2SawtoothSideToggle = state.p2SawtoothSideToggle === 0 ? 1 : 0;
          }
        }
      }
    }
    return;
  }

  // Phase 3: Earlier/stronger Midnight Scythe Pendulum & upper-midfield Eclipse swirl (zero downward drain pull)
  if (state.phase === 3) {
    state.pendulumDeflectActive = Boolean(
      boss && !boss.broken && boss.chargeProgress >= BELFRY_P3_PENDULUM_ACTIVE_THRESHOLD,
    );

    const eclipseActive = Boolean(
      boss && !boss.broken && boss.chargeProgress >= BELFRY_P3_ECLIPSE_CHARGE_THRESHOLD,
    );
    const targetIntensity = eclipseActive ? 1 : 0;
    const rate = eclipseActive ? 2.4 : 3.6;
    if (state.p3EclipseSqueezeIntensity < targetIntensity) {
      state.p3EclipseSqueezeIntensity = Math.min(1, state.p3EclipseSqueezeIntensity + dt * rate);
    } else if (state.p3EclipseSqueezeIntensity > targetIntensity) {
      state.p3EclipseSqueezeIntensity = Math.max(0, state.p3EclipseSqueezeIntensity - dt * rate);
    }

    if (state.pendulumDeflectActive) {
      const pendulum = sim.layout.phantomPendulum;
      if (pendulum) {
        const rSq = pendulum.radius * pendulum.radius;
        const swingTangentX = Math.cos(state.pendulumPhase);
        const swingTangentY = -0.22 * Math.sin(state.pendulumPhase);
        for (let i = 0; i < sim.world.balls.length; i += 1) {
          const b = sim.world.balls[i]!;
          if (
            b.respawnTimer > 0 ||
            b.inLaunchLane ||
            b.elevation !== 'playfield' ||
            b.ballistaCaptured ||
            b.saucerCaptured
          ) {
            continue;
          }
          const dx = b.x - pendulum.x;
          const dy = b.y - pendulum.y;
          const distSq = dx * dx + dy * dy;
          if (distSq >= rSq) continue;
          const falloff = 1 - Math.sqrt(distSq) / pendulum.radius;
          const accel = BELFRY_P3_PENDULUM_DEFLECT_ACCEL * (0.45 + 0.55 * falloff);
          b.vx += swingTangentX * accel * dt;
          b.vy += Math.min(0, swingTangentY * accel * dt);
          const speed = Math.hypot(b.vx, b.vy);
          if (speed > MAX_BALL_SPEED) {
            const s = MAX_BALL_SPEED / speed;
            b.vx *= s;
            b.vy *= s;
          }
        }
      }
    }

    // Eclipse tangential pressure strictly in upper-midfield (y < 970) with clamped fy <= 0 (zero drain feed)
    if (boss && state.p3EclipseSqueezeIntensity > 0.05) {
      const dir = Math.sin(state.pendulumPhase * 0.55) >= 0 ? 1 : -1;
      const outerSq = BELFRY_P3_ECLIPSE_OUTER_RADIUS * BELFRY_P3_ECLIPSE_OUTER_RADIUS;
      for (let i = 0; i < sim.world.balls.length; i += 1) {
        const b = sim.world.balls[i]!;
        if (
          b.respawnTimer > 0 ||
          b.inLaunchLane ||
          b.elevation !== 'playfield' ||
          b.ballistaCaptured ||
          b.saucerCaptured ||
          b.y >= BELFRY_P3_ECLIPSE_MAX_Y
        ) {
          continue;
        }
        const dx = b.x - boss.x;
        const dy = b.y - boss.y;
        const distSq = dx * dx + dy * dy;
        if (distSq >= outerSq || distSq < 16) continue;
        const dist = Math.sqrt(distSq);
        const falloff = 1 - dist / BELFRY_P3_ECLIPSE_OUTER_RADIUS;
        const tx = (-dy / dist) * dir;
        const ty = (dx / dist) * dir;
        const strength =
          BELFRY_P3_ECLIPSE_SWIRL_ACCEL *
          state.p3EclipseSqueezeIntensity *
          (0.35 + 0.65 * falloff) *
          dt;
        b.vx += tx * strength;
        // Strictly never push downward toward the bottom flipper center seam
        b.vy += Math.min(0, ty * strength);
        const speed = Math.hypot(b.vx, b.vy);
        if (speed > MAX_BALL_SPEED) {
          const s = MAX_BALL_SPEED / speed;
          b.vx *= s;
          b.vy *= s;
        }
      }
    }
  } else {
    state.p3EclipseSqueezeIntensity = 0;
  }
}
