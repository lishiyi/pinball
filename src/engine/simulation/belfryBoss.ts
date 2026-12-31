import { HP_PER_HALF_HEART, roundToHalfHeart } from '../../data/biomes';
import {
  TABLE5_P1_ANCHOR_HP,
  TABLE5_P1_ANCHOR_LEFT_POS,
  TABLE5_P1_ANCHOR_RIGHT_POS,
  TABLE5_PHASE_MAX_HP,
} from '../../data/encounters';
import type { CircleCollider } from '../mechanics/types';
import { type BallState, grantBottomShield, MAX_BALL_SPEED, spawnExtraBall } from '../physics';
import { MAX_TABLE_BOND_STACKS } from '../rankSystem';
import { applyEnemyDamage } from './combatSkills';
import {
  addSimCoins,
  addTableRankEnergy,
  recomputeSquadStats,
  spawnResonanceWave,
} from './coreHelpers';
import { buildEnemyFromStageSpawn } from './createRoomSimulation';
import { clearCurseTiles, removeDynamicCollider } from './dungeonObjects';
import type { BelfryBossState, RoomSimulation, SimEnemy } from './types';
import { pushBallsOutOfSpawnedEnemies } from './waveLifecycle';

export const BELFRY_PHASE_MAX_HP: readonly [number, number, number] = TABLE5_PHASE_MAX_HP;
export const BELFRY_PHASE_INVULN_SECONDS = 1.2;
export const BELFRY_GHOST_HP_CATCHUP_SECONDS = 0.35;

export const BELFRY_P1_CHARGE_SECONDS = 9.8;
export const BELFRY_P1_TWO_ANCHOR_DR = 0.4;
export const BELFRY_P1_ONE_ANCHOR_DR = 0.2;
export const BELFRY_P1_RESONANCE_SECONDS = 10.0;
export const BELFRY_P1_RESONANCE_DIRECT_BONUS = 0.25;

export const BELFRY_P2_CHARGE_SECONDS = 8.8;
export const BELFRY_P2_CURSE_DISPEL_STAGGER = 0.25;

export const BELFRY_P3_CHARGE_SECONDS = 8.0;
export const BELFRY_P3_ATTACK_DAMAGE = 15;
export const BELFRY_P3_WEAKPOINT_SECONDS = 5.0;
export const BELFRY_P3_WEAKPOINT_CRIT_MULT = 3.2;
export const BELFRY_P3_RED_MOON_BUFF_SECONDS = 3.5;
export const BELFRY_P3_RED_MOON_DIRECT_BONUS = 0.25;
export const BELFRY_P3_RED_MOON_COINS = 6;

export const BELFRY_CHRONO_STASIS_DURATION = 8.0;
export const BELFRY_CHRONO_STASIS_CHARGE_MULT = 0.6;
export const BELFRY_CHRONO_STASIS_DIRECT_BONUS = 0.25;
export const BELFRY_CHRONO_STASIS_WAVE_HITS = 3;
export const BELFRY_CHRONO_STASIS_WAVE_RADIUS = 115;
export const BELFRY_CHRONO_STASIS_WAVE_ATK_MULT = 1.4;

export const BELFRY_WEAKPOINT_POS = { x: 166, y: 722 } as const;
export const BELFRY_WEAKPOINT_RADIUS = 20;
export const BELFRY_WEAKPOINT_COLLIDER_ID = 'belfry-weakpoint-sensor';

export function getBelfryPhaseMaxHp(phase: 1 | 2 | 3): number {
  return BELFRY_PHASE_MAX_HP[phase - 1]!;
}

export function createInitialBelfryBossState(): BelfryBossState {
  const p1Max = getBelfryPhaseMaxHp(1);
  return {
    phase: 1,
    phaseHp: p1Max,
    phaseMaxHp: p1Max,
    phaseGhostHp: p1Max,
    phaseGhostDelayTimer: 0,
    phaseRefillProgress: 1,
    phaseBreakFlashTimer: 0,
    phaseInvulnTimer: 0,
    armorBreakResonanceTimer: 0,
    weakpointTimer: 0,
    weakpointMaxDuration: BELFRY_P3_WEAKPOINT_SECONDS,
    weakpointPos: BELFRY_WEAKPOINT_POS,
    weakpointRadius: BELFRY_WEAKPOINT_RADIUS,
    weakpointCollider: null,
    gearAngle: 0,
    pendulumPhase: 0,
    pendulumDeflectActive: false,
    chronoStasisHitCount: 0,
    p3DualBallTriggered: false,
    p3DualBallTriggerCount: 0,
    p3RedMoonBuffTimer: 0,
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

export function countRealPrimaryBalls(sim: RoomSimulation): number {
  let count = 0;
  for (let i = 0; i < sim.world.balls.length; i += 1) {
    const b = sim.world.balls[i]!;
    if (!b.isGhost && !b.isWizardBall && b.respawnTimer <= 0) {
      count += 1;
    }
  }
  return count;
}

/**
 * Returns damage multiplier applied to Table 5 True Boss hits:
 * - 0 during 1.2s phase-transition invulnerability
 * - P1: 0.60 (2 shield towers alive, 40% DR), 0.80 (1 tower alive, 20% DR), 1.0 (0 towers / resonance)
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

function clearBelfryEnemiesByPredicate(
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

function setExecutionBallistaAwake(sim: RoomSimulation, awake: boolean): void {
  if (!sim.upperBallista) return;
  sim.upperBallista.sleeping = !awake;
  if (awake) {
    sim.upperBallista.globalCooldown = 0;
  }
}

/**
 * Enforces Table 5's 3 independent full-width Boss HP bars (2,200 / 2,200 / 2,000):
 * - Single-hit overflow damage NEVER penetrates into the next phase bar.
 * - When phase < 3 and current phaseHp reaches 0, runs the 1.2s bar-shatter + refill ritual,
 *   shockwave-clears previous phase entities/curses, morphs the single-screen arena, and advances phase.
 * - When phase === 3 and phaseHp reaches 0, leaves boss.hp at 0 so the Boss dies & triggers True Clear.
 */
export function applyBelfryBossPhaseTransitions(sim: RoomSimulation, boss: SimEnemy): void {
  const state = sim.belfryBoss;
  if (!state || !boss.isBoss || !boss.alive || state.phaseMaxHp <= 0) return;

  const nextHp = Math.max(0, boss.hp);
  const lostHp = Math.max(0, state.phaseHp - nextHp);
  state.phaseHp = nextHp;
  if (lostHp > 0) {
    state.phaseGhostDelayTimer = 0.08;
  }

  if (state.phaseHp > 0) return;

  // Phase 1 -> Phase 2 or Phase 2 -> Phase 3 bar-shatter & refill ritual
  if (state.phase < 3) {
    const nextPhase = (state.phase + 1) as 2 | 3;
    const nextMaxHp = getBelfryPhaseMaxHp(nextPhase);

    state.phase = nextPhase;
    state.phaseMaxHp = nextMaxHp;
    state.phaseHp = nextMaxHp;
    state.phaseGhostHp = nextMaxHp;
    state.phaseGhostDelayTimer = 0;
    state.phaseRefillProgress = 0;
    state.phaseBreakFlashTimer = 0.45;
    state.phaseInvulnTimer = BELFRY_PHASE_INVULN_SECONDS;
    state.armorBreakResonanceTimer = 0;

    boss.maxHp = nextMaxHp;
    boss.hp = nextMaxHp;
    boss.chargeProgress = 0;
    boss.broken = false;
    boss.breakTimer = 0;

    clearCurseTiles(sim);
    closeBelfryWeakpoint(sim);
    clearBelfryEnemiesByPredicate(sim, (e) => !e.isBoss);

    if (sim.tableBondStacks < MAX_TABLE_BOND_STACKS) {
      sim.tableBondStacks += 1;
      recomputeSquadStats(sim);
    }

    // Bar-break safety ceremony: 1❤ (+10 HP, 5-HP atomic, matching T1-T4 wave-clear sustain),
    // raise Guard Post, relight spent Kickbacks, and grant 6.5s transition ball-saver
    const barBreakHeal = roundToHalfHeart(10, 0);
    if (barBreakHeal > 0 && sim.hp < sim.maxHp) {
      sim.hp = Math.min(sim.maxHp, roundToHalfHeart(sim.hp + barBreakHeal, HP_PER_HALF_HEART));
    }
    if (sim.guardPost) {
      const gpDur = sim.guardPost.getDefaultDuration();
      sim.guardPost.activate(gpDur);
      const gpVis = sim.guardPost.getVisualState();
      sim.eventBus.push('guard-post-up', gpVis.x, gpVis.y, gpDur, 0, sim.guardPost.id);
    }
    for (const kb of sim.kickbacks) {
      if (!kb.state.armed && kb.arm(true)) {
        sim.eventBus.push('kickback-armed', kb.x, kb.y, 1, kb.side === 'left' ? 0 : 1, kb.id);
      }
    }
    grantBottomShield(sim.world, 6.5);

    if (nextPhase === 2) {
      boss.chargeDuration = BELFRY_P2_CHARGE_SECONDS;
      boss.attackDamage = 10;
      setExecutionBallistaAwake(sim, true);
      addTableRankEnergy(sim, 35);
      spawnResonanceWave(sim, boss.x, boss.y, 138, '#a879e6', '#d6b26e', 0.58);
      sim.eventBus.push('belfry-phase-change', boss.x, boss.y, 2, nextMaxHp, boss.id);
    } else {
      boss.chargeDuration = BELFRY_P3_CHARGE_SECONDS;
      boss.attackDamage = BELFRY_P3_ATTACK_DAMAGE;
      setExecutionBallistaAwake(sim, true);
      addTableRankEnergy(sim, 40);
      spawnResonanceWave(sim, boss.x, boss.y, 152, '#ff4d63', '#ffd87a', 0.62);
      sim.eventBus.push('belfry-phase-change', boss.x, boss.y, 3, nextMaxHp, boss.id);
    }
    return;
  }

  // Phase 3 final bar shattered -> allow normal Boss defeat & True Ending victory
  state.phaseBreakFlashTimer = 0.45;
  closeBelfryWeakpoint(sim);
  clearCurseTiles(sim);
}

/**
 * Called when a non-boss enemy dies on Table 5.
 * In P1, shattering each Clock Anchor Shield Tower sends chain backlash into the Boss,
 * and shattering the 2nd triggers 10.0s Armor-Break Resonance (+25% ballDirect) + major seal shock.
 */
export function handleBelfryEnemyDefeated(sim: RoomSimulation, defeated: SimEnemy): void {
  const state = sim.belfryBoss;
  if (!state || defeated.isBoss) return;

  if (state.phase === 1 && defeated.creatureId === 'summon_belfry_anchor') {
    const remaining = countAliveBelfryAnchors(sim);
    const boss = findBelfryBoss(sim);
    if (remaining > 0) {
      if (boss?.alive) {
        boss.chargeProgress = Math.max(0, boss.chargeProgress - 0.25);
        const chainDmg = Math.max(1, Math.round(sim.baseAtk * 10));
        applyEnemyDamage(sim, boss, chainDmg, true, 'tableMechanic');
        spawnResonanceWave(sim, boss.x, boss.y, 92, '#7cc7ff', '#d6b26e', 0.36);
      }
      return;
    }

    state.armorBreakResonanceTimer = BELFRY_P1_RESONANCE_SECONDS;
    if (sim.tableBondStacks === 0) {
      sim.tableBondStacks = 1;
      recomputeSquadStats(sim);
    }
    addTableRankEnergy(sim, 25);
    if (sim.guardPost) {
      const gpDur = sim.guardPost.getDefaultDuration();
      sim.guardPost.activate(gpDur);
      const gpVis = sim.guardPost.getVisualState();
      sim.eventBus.push('guard-post-up', gpVis.x, gpVis.y, gpDur, 0, sim.guardPost.id);
    }
    grantBottomShield(sim.world, 3.0);
    if (boss?.alive) {
      boss.chargeProgress = Math.max(0, boss.chargeProgress - 0.5);
      const backlashDmg = Math.max(1, Math.round(sim.baseAtk * 18));
      applyEnemyDamage(sim, boss, backlashDmg, true, 'tableMechanic');
      spawnResonanceWave(sim, boss.x, boss.y, 120, '#d6b26e', '#7cc7ff', 0.46);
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

/**
 * Phase 3 Climax: Permanent Coexisting Real Dual-Ball rule.
 * - If real primary balls < 2: spawns 1 permanent real ball (`isGhost: false`, no timer, coexists until drained)
 *   from the safer top-arch flank, keeping total balls <= 2.
 * - If already at 2 real balls: grants 3.5s Red Moon Direct Buff (+25% ballDirect) + 6 Star Coins.
 */
export function tryTriggerBelfryP3DualBall(
  sim: RoomSimulation,
  _reason: 'interrupt' | 'breach',
): boolean {
  const state = sim.belfryBoss;
  if (state?.phase !== 3 || sim.status !== 'playing') return false;

  const realCount = countRealPrimaryBalls(sim);
  if (realCount < 2) {
    // Keep single-screen arena crisp (<= 2 total balls): replace any temporary ghost ball first
    if (sim.world.balls.length >= 2) {
      const ghostIdx = sim.world.balls.findIndex((b) => b.isGhost || b.isWizardBall);
      if (ghostIdx >= 0) {
        sim.world.balls.splice(ghostIdx, 1);
        if (sim.world.balls.length > 0) {
          sim.world.ball = sim.world.balls[0]!;
        }
      }
    }

    const leftSpot = { x: 104, y: 718, vx: -185, vy: 95 };
    const rightSpot = { x: 228, y: 718, vx: 185, vy: 95 };
    const primary =
      sim.world.balls.find((b) => !b.isGhost && b.respawnTimer <= 0) ?? sim.world.ball;
    const distLeftSq = (primary.x - leftSpot.x) ** 2 + (primary.y - leftSpot.y) ** 2;
    const distRightSq = (primary.x - rightSpot.x) ** 2 + (primary.y - rightSpot.y) ** 2;
    const spot = distLeftSq >= distRightSq ? leftSpot : rightSpot;

    const spawned = spawnExtraBall(sim.world, spot.x, spot.y, spot.vx, spot.vy, 0, {
      isGhost: false,
      isWizardBall: false,
      maxBalls: 2,
    });
    if (spawned) {
      state.p3DualBallTriggered = true;
      state.p3DualBallTriggerCount += 1;
      spawnResonanceWave(sim, spot.x, spot.y, 76, '#ff4d63', '#ffd87a', 0.42);
      sim.eventBus.push('belfry-dual-ball', spot.x, spot.y, 1, 0, 'belfry-dual-ball');
      return true;
    }
    return false;
  }

  // Already at 2 coexisting real balls: activate 3.5s Red Moon +25% direct buff & award +6 coins
  state.p3RedMoonBuffTimer = BELFRY_P3_RED_MOON_BUFF_SECONDS;
  addSimCoins(sim, BELFRY_P3_RED_MOON_COINS, 'mechanic');
  const boss = findBelfryBoss(sim);
  const fxX = boss ? boss.x : sim.layout.playfieldCenterX;
  const fxY = boss ? boss.y : 804;
  spawnResonanceWave(sim, fxX, fxY, 96, '#ff4d63', '#ffd87a', 0.36);
  sim.eventBus.push('belfry-dual-ball', fxX, fxY, 2, BELFRY_P3_RED_MOON_COINS, 'belfry-red-moon');
  return true;
}

/**
 * Called when Table 5 Boss charge bar is interrupted / broken in Phase 3:
 * stuns Boss for 5.0s, opens the 5.0s rear Weakpoint Breach sensor at (166, 722),
 * and triggers the P3 permanent real dual-ball (or Red Moon buff if already at 2 real balls).
 */
export function openBelfryP3WeakpointIfEligible(sim: RoomSimulation, boss: SimEnemy): boolean {
  const state = sim.belfryBoss;
  if (!state || !boss.isBoss || !boss.alive || state.phase !== 3) return false;

  boss.broken = true;
  boss.breakTimer = Math.max(boss.breakTimer, BELFRY_P3_WEAKPOINT_SECONDS);
  boss.chargeProgress = 0;

  if (state.weakpointTimer > 0 && state.weakpointCollider?.active) {
    state.weakpointTimer = BELFRY_P3_WEAKPOINT_SECONDS;
    tryTriggerBelfryP3DualBall(sim, 'interrupt');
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
    72,
    '#ffd87a',
    '#ff4d63',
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
  tryTriggerBelfryP3DualBall(sim, 'interrupt');
  return true;
}

/**
 * Handles a ball entering the active Phase 3 Weakpoint Breach sensor behind Boss (166, 722).
 * - Strictly ignores ghost balls (`ball.isGhost`).
 * - Deals piercing crit (`Math.round(sim.baseAtk * 3.2)`) strictly attributed to `ballDirect`.
 * - Launches ball smoothly out along the top midnight arch & triggers P3 permanent dual-ball (or buff).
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
  spawnResonanceWave(sim, boss.x, boss.y, 126, '#ffd87a', '#ff4d63', 0.45);
  sim.eventBus.push(
    'belfry-breach-hit',
    state.weakpointPos.x,
    state.weakpointPos.y,
    breachDmg,
    1,
    boss.id,
  );

  // Sweep the ball smoothly around the top arch without stalling behind Boss
  const exitDir = ball.vx >= 0 ? 1 : -1;
  ball.vx = exitDir * Math.max(460, Math.min(680, Math.abs(ball.vx) * 1.15));
  ball.vy = Math.max(-140, Math.min(80, ball.vy));

  if (boss.alive && sim.status === 'playing') {
    tryTriggerBelfryP3DualBall(sim, 'breach');
  }
  return true;
}

function respawnP1Anchors(sim: RoomSimulation): void {
  const spawned: SimEnemy[] = [
    spawnBelfryAdd(sim, {
      creatureId: 'summon_belfry_anchor',
      x: TABLE5_P1_ANCHOR_LEFT_POS.x,
      y: TABLE5_P1_ANCHOR_LEFT_POS.y,
      radius: 18,
      maxHp: TABLE5_P1_ANCHOR_HP,
      attackDamage: 5,
      chargeDuration: 11.5,
      customName: '钟锚盾塔·左',
    }),
    spawnBelfryAdd(sim, {
      creatureId: 'summon_belfry_anchor',
      x: TABLE5_P1_ANCHOR_RIGHT_POS.x,
      y: TABLE5_P1_ANCHOR_RIGHT_POS.y,
      radius: 18,
      maxHp: TABLE5_P1_ANCHOR_HP,
      attackDamage: 5,
      chargeDuration: 11.5,
      customName: '钟锚盾塔·右',
    }),
  ];
  pushBallsOutOfSpawnedEnemies(sim, spawned);
}

/**
 * Advances Table 5 Shadow Belfry per-frame timers, 3-bar ghost HP / refill animations,
 * P1 anchor respawns, P2 Dual Shadow Gear tangential vortices, and P3 Phantom Pendulum deflection.
 */
export function stepBelfryBossFrame(sim: RoomSimulation, dt: number): void {
  const state = sim.belfryBoss;
  if (!state || sim.status !== 'playing') return;

  if (state.phaseBreakFlashTimer > 0) {
    state.phaseBreakFlashTimer = Math.max(0, state.phaseBreakFlashTimer - dt);
  }
  if (state.p3RedMoonBuffTimer > 0) {
    state.p3RedMoonBuffTimer = Math.max(0, state.p3RedMoonBuffTimer - dt);
  }

  if (state.phaseInvulnTimer > 0) {
    state.phaseInvulnTimer = Math.max(0, state.phaseInvulnTimer - dt);
    const elapsed = BELFRY_PHASE_INVULN_SECONDS - state.phaseInvulnTimer;
    // Brief 0.25s shatter beat, then smooth 0 -> 1 left-to-right refill of next bar
    state.phaseRefillProgress = Math.max(0, Math.min(1, (elapsed - 0.25) / 0.78));
  } else {
    state.phaseRefillProgress = 1;
  }

  // Smooth ghost HP bar catch-up (~0.35s after damage)
  if (state.phaseGhostHp > state.phaseHp) {
    if (state.phaseGhostDelayTimer > 0) {
      state.phaseGhostDelayTimer = Math.max(0, state.phaseGhostDelayTimer - dt);
    } else {
      const catchupRate = state.phaseMaxHp / BELFRY_GHOST_HP_CATCHUP_SECONDS;
      state.phaseGhostHp = Math.max(state.phaseHp, state.phaseGhostHp - catchupRate * dt);
    }
  } else {
    state.phaseGhostHp = state.phaseHp;
  }

  const boss = findBelfryBoss(sim);

  // Advance dynamic visual/field phases
  if (state.phase === 2) {
    state.gearAngle += dt * 1.45;
  }
  state.pendulumPhase += dt * 2.15;
  state.pendulumDeflectActive = Boolean(
    boss && state.phase === 3 && !boss.broken && boss.chargeProgress >= 0.5,
  );

  // Phase-specific pure midfield force fields (zero hard colliders -> 0 Fuzz risk)
  if (state.phase === 1) {
    // P1: subtle stabilizing damping across the central clock dial so upward shots stay crisp
    const pendulum = sim.layout.phantomPendulum;
    if (pendulum) {
      const rSq = pendulum.radius * pendulum.radius;
      const dampPerStep = pendulum.dampFactor ** (dt * 5);
      for (let i = 0; i < sim.world.balls.length; i += 1) {
        const b = sim.world.balls[i]!;
        if (
          b.respawnTimer > 0 ||
          b.inLaunchLane ||
          b.elevation !== 'playfield' ||
          b.ballistaCaptured
        ) {
          continue;
        }
        const dx = b.x - pendulum.x;
        const dy = b.y - pendulum.y;
        if (dx * dx + dy * dy >= rSq) continue;
        const speed = Math.hypot(b.vx, b.vy);
        if ((b.vy > 0 && speed > 300) || speed > 800) {
          const targetSpeed = Math.max(280, speed * dampPerStep);
          const scale = targetSpeed / speed;
          b.vx *= scale;
          b.vy *= scale;
        }
      }
    }
  } else if (state.phase === 2) {
    // P2: Dual Interlocked Shadow Gears pure tangential vortex fields
    const gears = sim.layout.belfryGears;
    if (gears && gears.length > 0) {
      for (let i = 0; i < sim.world.balls.length; i += 1) {
        const b = sim.world.balls[i]!;
        if (
          b.respawnTimer > 0 ||
          b.inLaunchLane ||
          b.elevation !== 'playfield' ||
          b.ballistaCaptured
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
          const impulse = gear.accel * (0.4 + 0.6 * falloff) * dt;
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
  } else if (state.phase === 3 && state.pendulumDeflectActive) {
    // P3: Red-Moon Phantom Pendulum lateral deflection thrust while Boss charge >= 50%
    const pendulum = sim.layout.phantomPendulum;
    if (pendulum) {
      const rSq = pendulum.radius * pendulum.radius;
      const swingTangentX = Math.cos(state.pendulumPhase);
      const swingTangentY = -0.2 * Math.sin(state.pendulumPhase);
      for (let i = 0; i < sim.world.balls.length; i += 1) {
        const b = sim.world.balls[i]!;
        if (
          b.respawnTimer > 0 ||
          b.inLaunchLane ||
          b.elevation !== 'playfield' ||
          b.ballistaCaptured
        ) {
          continue;
        }
        const dx = b.x - pendulum.x;
        const dy = b.y - pendulum.y;
        const distSq = dx * dx + dy * dy;
        if (distSq >= rSq) continue;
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

  // Phase 1: 10.0s Armor-Break Resonance countdown -> respawn dual shield towers if still in P1
  if (state.phase === 1 && state.armorBreakResonanceTimer > 0) {
    state.armorBreakResonanceTimer = Math.max(0, state.armorBreakResonanceTimer - dt);
    if (state.armorBreakResonanceTimer === 0 && countAliveBelfryAnchors(sim) === 0) {
      respawnP1Anchors(sim);
    }
  }

  // Phase 3: Weakpoint Breach countdown
  if (state.phase === 3 && state.weakpointTimer > 0) {
    state.weakpointTimer = Math.max(0, state.weakpointTimer - dt);
    if (state.weakpointTimer === 0) {
      closeBelfryWeakpoint(sim);
    }
  }
}

/**
 * Debug-only helper that jumps Table 5 Belfry Boss directly to Phase 1, 2, or 3
 * using genuine 3-bar phase transition logic.
 */
export function setBelfryBossPhaseForDebug(sim: RoomSimulation, targetPhase: 1 | 2 | 3): boolean {
  const state = sim.belfryBoss;
  if (sim.tableNumber !== 5 || !state || sim.status !== 'playing') return false;
  const boss = findBelfryBoss(sim);
  if (!boss) return false;

  closeBelfryWeakpoint(sim);
  clearCurseTiles(sim);

  if (targetPhase === 1) {
    clearBelfryEnemiesByPredicate(sim, (e) => !e.isBoss);
    const p1Max = getBelfryPhaseMaxHp(1);
    state.phase = 1;
    state.phaseMaxHp = p1Max;
    state.phaseHp = p1Max;
    state.phaseGhostHp = p1Max;
    state.phaseGhostDelayTimer = 0;
    state.phaseRefillProgress = 1;
    state.phaseBreakFlashTimer = 0;
    state.phaseInvulnTimer = 0;
    state.armorBreakResonanceTimer = 0;
    state.chronoStasisHitCount = 0;
    state.p3RedMoonBuffTimer = 0;

    boss.maxHp = p1Max;
    boss.hp = p1Max;
    boss.attackDamage = 10;
    boss.chargeDuration = BELFRY_P1_CHARGE_SECONDS;
    boss.chargeProgress = 0;
    boss.broken = false;
    boss.breakTimer = 0;

    setExecutionBallistaAwake(sim, false);
    respawnP1Anchors(sim);
    spawnResonanceWave(sim, boss.x, boss.y, 115, '#7cc7ff', '#d6b26e', 0.45);
    return true;
  }

  if (targetPhase === 2) {
    if (state.phase !== 1) {
      setBelfryBossPhaseForDebug(sim, 1);
    }
    state.phaseInvulnTimer = 0;
    boss.hp = 0;
    applyBelfryBossPhaseTransitions(sim, boss);
    return true;
  }

  // targetPhase === 3
  if (state.phase === 1) {
    state.phaseInvulnTimer = 0;
    boss.hp = 0;
    applyBelfryBossPhaseTransitions(sim, boss);
  }
  if (state.phase === 2) {
    state.phaseInvulnTimer = 0;
    boss.hp = 0;
    applyBelfryBossPhaseTransitions(sim, boss);
    return true;
  }

  // Already in Phase 3: refresh bar cleanly
  const p3Max = getBelfryPhaseMaxHp(3);
  state.phaseInvulnTimer = 0;
  state.phaseMaxHp = p3Max;
  state.phaseHp = p3Max;
  state.phaseGhostHp = p3Max;
  state.phaseRefillProgress = 1;
  boss.maxHp = p3Max;
  boss.hp = p3Max;
  boss.chargeDuration = BELFRY_P3_CHARGE_SECONDS;
  boss.attackDamage = BELFRY_P3_ATTACK_DAMAGE;
  boss.chargeProgress = 0;
  boss.broken = false;
  boss.breakTimer = 0;
  setExecutionBallistaAwake(sim, true);
  spawnResonanceWave(sim, boss.x, boss.y, 130, '#ff4d63', '#ffd87a', 0.5);
  return true;
}

/**
 * Debug-only helper for Table 5 Boss mechanics:
 * - In Phase 1: shatters remaining Clock Anchor Shield Towers -> triggers 10s Armor-Break Resonance.
 * - In Phase 2/3: ensures Phase 3 and opens the 5s rear Weakpoint Breach + triggers P3 dual-ball.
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
    spawnResonanceWave(sim, boss.x, boss.y, 115, '#d6b26e', '#7cc7ff', 0.45);
    return true;
  }

  if (state.phase !== 3) {
    setBelfryBossPhaseForDebug(sim, 3);
  }
  state.phaseInvulnTimer = 0;
  return openBelfryP3WeakpointIfEligible(sim, boss);
}
