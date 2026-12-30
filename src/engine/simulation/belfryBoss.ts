import {
  TABLE5_P1_ANCHOR_HP,
  TABLE5_P2_DOLL_HP,
  TABLE5_P2_GUARD_HP,
  TABLE5_P3_SHARD_HP,
} from '../../data/encounters';
import { BELFRY_CROSS_DECK_RAMP_ID } from '../elevatedRamp';
import type { CircleCollider } from '../mechanics/types';
import { type BallState, boardBallOntoElevatedRamp, MAX_BALL_SPEED } from '../physics';
import { MAX_TABLE_BOND_STACKS } from '../rankSystem';
import { applyEnemyDamage } from './combatSkills';
import { addTableRankEnergy, recomputeSquadStats, spawnResonanceWave } from './coreHelpers';
import { buildEnemyFromStageSpawn } from './createRoomSimulation';
import { clearCurseTiles, removeDynamicCollider } from './dungeonObjects';
import type { BelfryBossState, RoomSimulation, SimEnemy } from './types';
import { pushBallsOutOfSpawnedEnemies } from './waveLifecycle';

export const BELFRY_P2_HP_RATIO = 0.66;
export const BELFRY_P3_HP_RATIO = 0.33;
export const BELFRY_PHASE_INVULN_SECONDS = 1.2;

export const BELFRY_P1_TWO_ANCHOR_DR = 0.35;
export const BELFRY_P1_ONE_ANCHOR_DR = 0.15;
export const BELFRY_P1_RESONANCE_SECONDS = 12.0;
export const BELFRY_P1_RESONANCE_DIRECT_BONUS = 0.2;

export const BELFRY_P2_CHARGE_SECONDS = 9.0;
export const BELFRY_P2_INTERFERENCE_INTERVAL = 18.0;
export const BELFRY_P2_GUARD_POST_SHAVE_SECONDS = 3.0;
export const BELFRY_P2_DOLL_REFILL_SECONDS = 14.0;
export const BELFRY_P2_CURSE_DISPEL_STAGGER = 0.22;

export const BELFRY_P3_CHARGE_SECONDS = 8.2;
export const BELFRY_P3_ATTACK_DAMAGE = 15;
export const BELFRY_P3_WEAKPOINT_SECONDS = 5.0;
export const BELFRY_P3_WEAKPOINT_CRIT_MULT = 3.2;
export const BELFRY_P3_SHARD_REFILL_SECONDS = 12.0;

export const BELFRY_CHRONO_STASIS_CHARGE_MULT = 0.65;
export const BELFRY_CHRONO_STASIS_DIRECT_BONUS = 0.2;
export const BELFRY_CHRONO_STASIS_WAVE_HITS = 3;
export const BELFRY_CHRONO_STASIS_WAVE_RADIUS = 100;
export const BELFRY_CHRONO_STASIS_WAVE_ATK_MULT = 0.5;

export const BELFRY_WEAKPOINT_POS = { x: 166, y: 104 } as const;
export const BELFRY_WEAKPOINT_RADIUS = 18;
export const BELFRY_WEAKPOINT_COLLIDER_ID = 'belfry-weakpoint-sensor';

export function createInitialBelfryBossState(): BelfryBossState {
  return {
    phase: 1,
    phaseInvulnTimer: 0,
    armorBreakResonanceTimer: 0,
    interferenceTimer: BELFRY_P2_INTERFERENCE_INTERVAL,
    lowerRefillTimer: 0,
    weakpointTimer: 0,
    weakpointMaxDuration: BELFRY_P3_WEAKPOINT_SECONDS,
    weakpointPos: BELFRY_WEAKPOINT_POS,
    weakpointRadius: BELFRY_WEAKPOINT_RADIUS,
    weakpointCollider: null,
    pendulumPhase: 0,
    pendulumDeflectActive: false,
    chronoStasisHitCount: 0,
    spawnCounter: 0,
  };
}

export function findBelfryBoss(sim: RoomSimulation): SimEnemy | null {
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const e = sim.enemies[i]!;
    if (e.isBoss && e.alive) return e;
  }
  return null;
}

export function countAliveBelfryAnchors(sim: RoomSimulation): number {
  let count = 0;
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const e = sim.enemies[i]!;
    if (e.alive && e.creatureId === 'summon_belfry_anchor') {
      count += 1;
    }
  }
  return count;
}

/**
 * Returns damage multiplier applied to Table 5 True Boss hits:
 * - 0 during 1.2s phase-transition invulnerability
 * - P1: 0.65 (2 anchors alive, 35% DR), 0.85 (1 anchor alive, 15% DR), 1.0 (0 anchors / resonance)
 * - P2 / P3: 1.0 (armor stripped)
 */
export function getBelfryBossDamageMultiplier(sim: RoomSimulation, enemy: SimEnemy): number {
  const state = sim.belfryBoss;
  if (!state || !enemy.isBoss) return 1;
  if (state.phaseInvulnTimer > 0) return 0;
  if (state.phase === 1) {
    if (state.armorBreakResonanceTimer > 0) return 1;
    const anchors = countAliveBelfryAnchors(sim);
    if (anchors >= 2) return 1 - BELFRY_P1_TWO_ANCHOR_DR;
    if (anchors === 1) return 1 - BELFRY_P1_ONE_ANCHOR_DR;
  }
  return 1;
}

function spawnBelfryAdd(
  sim: RoomSimulation,
  spawn: {
    readonly creatureId: string;
    readonly x: number;
    readonly y: number;
    readonly radius: number;
    readonly maxHp: number;
    readonly attackDamage: number;
    readonly chargeDuration: number;
    readonly customName: string;
  },
): SimEnemy {
  const state = sim.belfryBoss!;
  state.spawnCounter += 1;
  const idx = 200 + state.spawnCounter;
  const enemy = buildEnemyFromStageSpawn(
    {
      creatureId: spawn.creatureId,
      x: spawn.x,
      y: spawn.y,
      deck: 'lower',
      radius: spawn.radius,
      maxHp: spawn.maxHp,
      attackDamage: spawn.attackDamage,
      chargeDuration: spawn.chargeDuration,
      capturable: false,
      customName: spawn.customName,
    },
    idx,
  );
  sim.enemies.push(enemy);
  sim.enemyById.set(enemy.id, enemy);
  sim.world.dynamicColliders.push(enemy.collider);
  return enemy;
}

function clearLowerEnemiesByPredicate(
  sim: RoomSimulation,
  predicate: (enemy: SimEnemy) => boolean,
): void {
  for (let i = sim.enemies.length - 1; i >= 0; i -= 1) {
    const e = sim.enemies[i]!;
    if (!e.alive || !predicate(e)) continue;
    e.alive = false;
    e.hp = 0;
    e.collider.active = false;
    removeDynamicCollider(sim, e.collider.id);
  }
}

export function closeBelfryWeakpoint(sim: RoomSimulation): void {
  const state = sim.belfryBoss;
  if (!state) return;
  state.weakpointTimer = 0;
  if (state.weakpointCollider) {
    state.weakpointCollider.active = false;
    removeDynamicCollider(sim, state.weakpointCollider.id);
    state.weakpointCollider = null;
  }
}

/**
 * Enforces seamless P1 -> P2 (66% HP) and P2 -> P3 (33% HP) phase HP-locks,
 * 1.2s transition invulnerability, concentric bell shockwaves, and phase add spawns.
 */
export function applyBelfryBossPhaseTransitions(sim: RoomSimulation, boss: SimEnemy): void {
  const state = sim.belfryBoss;
  if (!state || !boss.isBoss || !boss.alive || boss.maxHp <= 0) return;

  const p2FloorHp = Math.max(1, Math.round(boss.maxHp * BELFRY_P2_HP_RATIO));
  const p3FloorHp = Math.max(1, Math.round(boss.maxHp * BELFRY_P3_HP_RATIO));

  if (state.phase === 1 && boss.hp <= p2FloorHp) {
    boss.hp = p2FloorHp;
    state.phase = 2;
    state.phaseInvulnTimer = BELFRY_PHASE_INVULN_SECONDS;
    state.armorBreakResonanceTimer = 0;
    state.interferenceTimer = BELFRY_P2_INTERFERENCE_INTERVAL;
    state.lowerRefillTimer = 0;

    boss.chargeDuration = BELFRY_P2_CHARGE_SECONDS;
    boss.attackDamage = 10;
    boss.chargeProgress = 0;
    boss.broken = false;
    boss.breakTimer = 0;

    clearCurseTiles(sim);
    clearLowerEnemiesByPredicate(sim, (e) => e.creatureId === 'summon_belfry_anchor');

    if (sim.tableBondStacks < MAX_TABLE_BOND_STACKS) {
      sim.tableBondStacks += 1;
      recomputeSquadStats(sim);
    }
    addTableRankEnergy(sim, 35);

    const spawned: SimEnemy[] = [
      spawnBelfryAdd(sim, {
        creatureId: 'summon_belfry_guard',
        x: 92,
        y: 910,
        radius: 19,
        maxHp: TABLE5_P2_GUARD_HP,
        attackDamage: 10,
        chargeDuration: 10.5,
        customName: '钟楼暗影卫',
      }),
      spawnBelfryAdd(sim, {
        creatureId: 'summon_clockwork_doll',
        x: 212,
        y: 902,
        radius: 17,
        maxHp: TABLE5_P2_DOLL_HP,
        attackDamage: 5,
        chargeDuration: 11.2,
        customName: '发条铁偶',
      }),
    ];
    pushBallsOutOfSpawnedEnemies(sim, spawned);

    spawnResonanceWave(sim, boss.x, boss.y, 130, '#a879e6', '#d6b26e', 0.55);
    sim.eventBus.push('belfry-phase-change', boss.x, boss.y, 2, p2FloorHp, boss.id);
    return;
  }

  if (state.phase === 2 && boss.hp <= p3FloorHp) {
    boss.hp = p3FloorHp;
    state.phase = 3;
    state.phaseInvulnTimer = BELFRY_PHASE_INVULN_SECONDS;
    state.lowerRefillTimer = 5.0;

    boss.chargeDuration = BELFRY_P3_CHARGE_SECONDS;
    boss.attackDamage = BELFRY_P3_ATTACK_DAMAGE;
    boss.chargeProgress = 0;
    boss.broken = false;
    boss.breakTimer = 0;

    clearCurseTiles(sim);
    if (sim.tableBondStacks < MAX_TABLE_BOND_STACKS) {
      sim.tableBondStacks += 1;
      recomputeSquadStats(sim);
    }
    addTableRankEnergy(sim, 40);

    spawnResonanceWave(sim, boss.x, boss.y, 145, '#d6b26e', '#ff4d63', 0.6);
    sim.eventBus.push('belfry-phase-change', boss.x, boss.y, 3, p3FloorHp, boss.id);
  }
}

/**
 * Called when a non-boss enemy dies on Table 5.
 * In P1, shattering the 2nd lower Clock Anchor Crystal triggers 12s Armor-Break Resonance.
 */
export function handleBelfryEnemyDefeated(sim: RoomSimulation, defeated: SimEnemy): void {
  const state = sim.belfryBoss;
  if (!state || defeated.isBoss) return;

  if (state.phase === 1 && defeated.creatureId === 'summon_belfry_anchor') {
    const remaining = countAliveBelfryAnchors(sim);
    if (remaining === 0) {
      state.armorBreakResonanceTimer = BELFRY_P1_RESONANCE_SECONDS;
      if (sim.tableBondStacks === 0) {
        sim.tableBondStacks = 1;
        recomputeSquadStats(sim);
      }
      addTableRankEnergy(sim, 25);
      const boss = findBelfryBoss(sim);
      if (boss) {
        spawnResonanceWave(sim, boss.x, boss.y, 115, '#d6b26e', '#a879e6', 0.45);
      }
      sim.eventBus.push(
        'belfry-armor-break',
        defeated.x,
        defeated.y,
        BELFRY_P1_RESONANCE_SECONDS,
        0,
        defeated.id,
      );
    }
  }
}

/**
 * Called when Table 5 Boss charge bar is interrupted / broken in Phase 3:
 * stuns Boss for 5.0s and opens the 5.0s rear Weakpoint Breach sensor.
 */
export function openBelfryP3WeakpointIfEligible(sim: RoomSimulation, boss: SimEnemy): boolean {
  const state = sim.belfryBoss;
  if (!state || !boss.isBoss || !boss.alive || state.phase !== 3) return false;

  boss.broken = true;
  boss.breakTimer = Math.max(boss.breakTimer, BELFRY_P3_WEAKPOINT_SECONDS);
  boss.chargeProgress = 0;

  if (state.weakpointTimer > 0 && state.weakpointCollider?.active) {
    state.weakpointTimer = BELFRY_P3_WEAKPOINT_SECONDS;
    return true;
  }

  closeBelfryWeakpoint(sim);
  state.weakpointTimer = BELFRY_P3_WEAKPOINT_SECONDS;
  const collider: CircleCollider = {
    kind: 'circle',
    id: BELFRY_WEAKPOINT_COLLIDER_ID,
    tag: 'belfry-weakpoint',
    x: state.weakpointPos.x,
    y: state.weakpointPos.y,
    radius: state.weakpointRadius,
    restitution: 0,
    isSensor: true,
    active: true,
  };
  state.weakpointCollider = collider;
  sim.world.dynamicColliders.push(collider);
  spawnResonanceWave(
    sim,
    state.weakpointPos.x,
    state.weakpointPos.y,
    68,
    '#d6b26e',
    '#a879e6',
    0.42,
  );
  sim.eventBus.push(
    'belfry-breach-open',
    state.weakpointPos.x,
    state.weakpointPos.y,
    BELFRY_P3_WEAKPOINT_SECONDS,
    0,
    boss.id,
  );
  return true;
}

/**
 * Handles a ball entering the active Phase 3 Weakpoint Breach sensor behind Boss.
 * - Strictly ignores ghost balls (`ball.isGhost`) and elevated balls.
 * - Deals high piercing crit damage (`Math.round(sim.baseAtk * 3.2)`) strictly attributed to `ballDirect`.
 * - Closes the current breach opening and feeds the ball onto the Cross-Deck Belfry Wireform.
 */
export function handleBelfryWeakpointSensorHit(sim: RoomSimulation, ball: BallState): boolean {
  const state = sim.belfryBoss;
  if (!state || state.weakpointTimer <= 0 || sim.status !== 'playing') return false;
  if (ball.isGhost || ball.inLaunchLane || ball.elevation !== 'playfield') return false;

  const boss = findBelfryBoss(sim);
  if (!boss) {
    closeBelfryWeakpoint(sim);
    return false;
  }

  closeBelfryWeakpoint(sim);
  const breachDmg = Math.max(1, Math.round(sim.baseAtk * BELFRY_P3_WEAKPOINT_CRIT_MULT));
  applyEnemyDamage(sim, boss, breachDmg, true, 'ballDirect', {
    hitDirX: boss.x - ball.x,
    hitDirY: boss.y - ball.y,
  });
  spawnResonanceWave(sim, boss.x, boss.y, 120, '#ffd87a', '#a879e6', 0.45);
  sim.eventBus.push(
    'belfry-breach-hit',
    state.weakpointPos.x,
    state.weakpointPos.y,
    breachDmg,
    1,
    boss.id,
  );

  // Board the ball cleanly onto the Cross-Deck Belfry Wireform to glide smoothly down to lower right inlane
  boardBallOntoElevatedRamp(sim.world, ball, BELFRY_CROSS_DECK_RAMP_ID, 600);
  return true;
}

function respawnP1Anchors(sim: RoomSimulation): void {
  const spawned: SimEnemy[] = [
    spawnBelfryAdd(sim, {
      creatureId: 'summon_belfry_anchor',
      x: 92,
      y: 910,
      radius: 18,
      maxHp: TABLE5_P1_ANCHOR_HP,
      attackDamage: 5,
      chargeDuration: 11.5,
      customName: '钟锚晶柱·左',
    }),
    spawnBelfryAdd(sim, {
      creatureId: 'summon_belfry_anchor',
      x: 212,
      y: 902,
      radius: 18,
      maxHp: TABLE5_P1_ANCHOR_HP,
      attackDamage: 5,
      chargeDuration: 11.5,
      customName: '钟锚晶柱·右',
    }),
  ];
  pushBallsOutOfSpawnedEnemies(sim, spawned);
}

/**
 * Advances Table 5 Shadow Belfry per-frame timers, Phantom Pendulum pure force field,
 * P1 anchor respawns, P2 Shadow Interference & doll refills, and P3 weakpoint/shard timers.
 */
export function stepBelfryBossFrame(sim: RoomSimulation, dt: number): void {
  const state = sim.belfryBoss;
  if (!state || sim.status !== 'playing') return;

  if (state.phaseInvulnTimer > 0) {
    state.phaseInvulnTimer = Math.max(0, state.phaseInvulnTimer - dt);
  }

  // Smooth pendulum swing oscillation
  state.pendulumPhase += dt * 2.15;
  const boss = findBelfryBoss(sim);
  state.pendulumDeflectActive = Boolean(
    boss && state.phase >= 2 && !boss.broken && boss.chargeProgress >= 0.5,
  );

  // Pure regional Phantom Pendulum force field (zero hard colliders, 0 Fuzz risk)
  const pendulum = sim.layout.phantomPendulum;
  if (pendulum) {
    const rSq = pendulum.radius * pendulum.radius;
    const swingTangentX = Math.cos(state.pendulumPhase);
    const swingTangentY = -0.22 * Math.sin(state.pendulumPhase);
    const dampPerStep = pendulum.dampFactor ** (dt * 6);

    for (let i = 0; i < sim.world.balls.length; i += 1) {
      const b = sim.world.balls[i]!;
      if (
        b.respawnTimer > 0 ||
        b.inLaunchLane ||
        b.elevation !== 'playfield' ||
        b.ballistaCaptured ||
        b.saucerCaptured ||
        b.vaultCaptured
      ) {
        continue;
      }
      const dx = b.x - pendulum.x;
      const dy = b.y - pendulum.y;
      const distSq = dx * dx + dy * dy;
      if (distSq >= rSq) continue;

      if (state.phase === 1) {
        // P1: gentle stabilizing damping (~0.94 rate) on descending/rebound balls so upward shots toward Boss stay crisp
        const speed = Math.hypot(b.vx, b.vy);
        if ((b.vy > 0 && speed > 280) || speed > 760) {
          const targetSpeed = Math.max(260, speed * dampPerStep);
          const scale = targetSpeed / speed;
          b.vx *= scale;
          b.vy *= scale;
        }
      } else if (state.pendulumDeflectActive) {
        // P2/P3 when Boss charge >= 50%: controlled tangential deflection thrust
        const falloff = 1 - Math.sqrt(distSq) / pendulum.radius;
        const accel = pendulum.deflectAccel * (0.45 + 0.55 * falloff);
        b.vx += swingTangentX * accel * dt;
        b.vy += swingTangentY * accel * dt;
        const speed = Math.hypot(b.vx, b.vy);
        if (speed > MAX_BALL_SPEED) {
          const s = MAX_BALL_SPEED / speed;
          b.vx *= s;
          b.vy *= s;
        }
      }
    }
  }

  // Phase 1: Armor-Break Resonance countdown -> respawn dual anchors if still in P1
  // Tick gently (0.35x) while no real ball has climbed up to the upper deck yet so players get full burst time
  if (state.phase === 1 && state.armorBreakResonanceTimer > 0) {
    let hasUpperBall = false;
    for (let i = 0; i < sim.world.balls.length; i += 1) {
      const b = sim.world.balls[i]!;
      if (b.respawnTimer <= 0 && !b.inLaunchLane && !b.isGhost && b.y < 640) {
        hasUpperBall = true;
        break;
      }
    }
    const tickRate = hasUpperBall ? 1 : 0.35;
    state.armorBreakResonanceTimer = Math.max(0, state.armorBreakResonanceTimer - dt * tickRate);
    if (state.armorBreakResonanceTimer === 0 && countAliveBelfryAnchors(sim) === 0) {
      respawnP1Anchors(sim);
    }
  }

  // Phase 2: 18s Shadow Interference + 14s lower Clockwork Doll refill when lower deck is empty
  if (state.phase === 2) {
    state.interferenceTimer = Math.max(0, state.interferenceTimer - dt);
    if (state.interferenceTimer === 0) {
      state.interferenceTimer = BELFRY_P2_INTERFERENCE_INTERVAL;
      const litBraziers = sim.braziers.filter((b) => b.isLit());
      if (litBraziers.length > 0) {
        const pick = litBraziers[sim.combatRng.int(0, litBraziers.length - 1)]!;
        const vis = pick.getVisualState();
        pick.extinguish();
        sim.eventBus.push('belfry-interference', vis.x, vis.y, 1, 0, pick.id);
      } else if (sim.guardPost?.isActive()) {
        sim.guardPost.reduceTimer(BELFRY_P2_GUARD_POST_SHAVE_SECONDS);
        sim.eventBus.push(
          'belfry-interference',
          sim.layout.playfieldCenterX,
          1220,
          2,
          BELFRY_P2_GUARD_POST_SHAVE_SECONDS,
          sim.guardPost.id,
        );
      }
    }

    const hasLowerAlive = sim.enemies.some((e) => e.alive && e.deck === 'lower');
    if (!hasLowerAlive) {
      state.lowerRefillTimer += dt;
      if (state.lowerRefillTimer >= BELFRY_P2_DOLL_REFILL_SECONDS) {
        state.lowerRefillTimer = 0;
        const slot = state.spawnCounter % 2 === 0 ? { x: 212, y: 902 } : { x: 92, y: 910 };
        const doll = spawnBelfryAdd(sim, {
          creatureId: 'summon_clockwork_doll',
          x: slot.x,
          y: slot.y,
          radius: 17,
          maxHp: TABLE5_P2_DOLL_HP,
          attackDamage: 5,
          chargeDuration: 11.2,
          customName: '发条铁偶',
        });
        pushBallsOutOfSpawnedEnemies(sim, [doll]);
      }
    } else {
      state.lowerRefillTimer = 0;
    }
  }

  // Phase 3: Weakpoint Breach countdown + periodic single Shadow Shard on lower deck
  if (state.phase === 3) {
    if (state.weakpointTimer > 0) {
      state.weakpointTimer = Math.max(0, state.weakpointTimer - dt);
      if (state.weakpointTimer === 0) {
        closeBelfryWeakpoint(sim);
      }
    }

    const hasLowerAlive = sim.enemies.some((e) => e.alive && e.deck === 'lower');
    if (!hasLowerAlive) {
      state.lowerRefillTimer += dt;
      if (state.lowerRefillTimer >= BELFRY_P3_SHARD_REFILL_SECONDS) {
        state.lowerRefillTimer = 0;
        const slot = state.spawnCounter % 2 === 0 ? { x: 92, y: 910 } : { x: 212, y: 902 };
        const shard = spawnBelfryAdd(sim, {
          creatureId: 'summon_shadow_shard',
          x: slot.x,
          y: slot.y,
          radius: 16,
          maxHp: TABLE5_P3_SHARD_HP,
          attackDamage: 5,
          chargeDuration: 11.0,
          customName: '暗影残片',
        });
        pushBallsOutOfSpawnedEnemies(sim, [shard]);
      }
    } else {
      state.lowerRefillTimer = 0;
    }
  }
}

/**
 * Debug-only helper that jumps Table 5 Belfry Boss directly to Phase 1 (>66% HP),
 * Phase 2 (66% HP), or Phase 3 (33% HP) while running genuine phase transition logic.
 */
export function setBelfryBossPhaseForDebug(sim: RoomSimulation, targetPhase: 1 | 2 | 3): boolean {
  const state = sim.belfryBoss;
  if (sim.tableNumber !== 5 || !state || sim.status !== 'playing') return false;
  const boss = findBelfryBoss(sim);
  if (!boss || boss.maxHp <= 0) return false;

  const p2FloorHp = Math.max(1, Math.round(boss.maxHp * BELFRY_P2_HP_RATIO));
  const p3FloorHp = Math.max(1, Math.round(boss.maxHp * BELFRY_P3_HP_RATIO));

  closeBelfryWeakpoint(sim);
  clearCurseTiles(sim);

  if (targetPhase === 1) {
    clearLowerEnemiesByPredicate(sim, (e) => !e.isBoss);
    state.phase = 1;
    state.phaseInvulnTimer = 0;
    state.armorBreakResonanceTimer = 0;
    state.interferenceTimer = BELFRY_P2_INTERFERENCE_INTERVAL;
    state.lowerRefillTimer = 0;
    state.chronoStasisHitCount = 0;

    boss.hp = boss.maxHp;
    boss.attackDamage = 10;
    boss.chargeDuration = 10.0;
    boss.chargeProgress = 0;
    boss.broken = false;
    boss.breakTimer = 0;

    respawnP1Anchors(sim);
    spawnResonanceWave(sim, boss.x, boss.y, 110, '#a879e6', '#d6b26e', 0.45);
    return true;
  }

  if (targetPhase === 2) {
    if (state.phase !== 1) {
      clearLowerEnemiesByPredicate(sim, (e) => !e.isBoss);
      state.phase = 1;
    }
    state.phaseInvulnTimer = 0;
    boss.hp = p2FloorHp;
    applyBelfryBossPhaseTransitions(sim, boss);
    return true;
  }

  // targetPhase === 3
  if (state.phase === 1) {
    state.phaseInvulnTimer = 0;
    boss.hp = p2FloorHp;
    applyBelfryBossPhaseTransitions(sim, boss);
  }
  if (state.phase === 2) {
    state.phaseInvulnTimer = 0;
    boss.hp = p3FloorHp;
    applyBelfryBossPhaseTransitions(sim, boss);
    return true;
  }

  // Already in Phase 3: refresh HP threshold cleanly without duplicating adds
  state.phaseInvulnTimer = 0;
  state.lowerRefillTimer = 5.0;
  boss.hp = p3FloorHp;
  boss.chargeDuration = BELFRY_P3_CHARGE_SECONDS;
  boss.attackDamage = BELFRY_P3_ATTACK_DAMAGE;
  boss.chargeProgress = 0;
  boss.broken = false;
  boss.breakTimer = 0;
  spawnResonanceWave(sim, boss.x, boss.y, 130, '#d6b26e', '#ff4d63', 0.5);
  return true;
}

/**
 * Debug-only helper for Table 5 Boss mechanics:
 * - In Phase 1: shatters remaining Clock Anchors to immediately trigger 12s Armor-Break Resonance.
 * - In Phase 2/3: ensures Phase 3 and immediately opens the 5s rear Weakpoint Breach sensor.
 */
export function triggerBelfryBreakOrWeakpointForDebug(sim: RoomSimulation): boolean {
  const state = sim.belfryBoss;
  if (sim.tableNumber !== 5 || !state || sim.status !== 'playing') return false;
  const boss = findBelfryBoss(sim);
  if (!boss) return false;

  if (state.phase === 1) {
    const anchors = sim.enemies.filter((e) => e.alive && e.creatureId === 'summon_belfry_anchor');
    if (anchors.length > 0) {
      for (let i = 0; i < anchors.length; i += 1) {
        const anchor = anchors[i]!;
        anchor.alive = false;
        anchor.hp = 0;
        anchor.collider.active = false;
        removeDynamicCollider(sim, anchor.collider.id);
        handleBelfryEnemyDefeated(sim, anchor);
      }
      return true;
    }
    state.armorBreakResonanceTimer = BELFRY_P1_RESONANCE_SECONDS;
    spawnResonanceWave(sim, boss.x, boss.y, 115, '#d6b26e', '#a879e6', 0.45);
    return true;
  }

  if (state.phase !== 3) {
    setBelfryBossPhaseForDebug(sim, 3);
  }
  state.phaseInvulnTimer = 0;
  return openBelfryP3WeakpointIfEligible(sim, boss);
}
