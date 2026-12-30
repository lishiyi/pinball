import { autoPlungeBallFromLaunchLane, spawnExtraBall } from '../physics';
import { addCombo, addSimCoins, addSquadEnergy, deckFromY } from './coreHelpers';
import { getTableEnchantKind } from './dungeonObjects';
import {
  MASTER_BADGE_COIN_REWARD,
  MASTER_BADGE_COMBO_REWARD,
  MASTER_BADGE_ENERGY_REWARD,
  MASTER_BADGE_KEYS,
  MASTER_COUNTER_FALLBACK_STEPS,
  type MasterBadgeKey,
  type MasterMatrixState,
  type RoomSimulation,
  WIZARD_BALL_STAGGER_SECONDS,
  WIZARD_ENCHANT_MIN_SECONDS,
  WIZARD_FULL_BALL_COMPENSATION_COINS,
  WIZARD_MAX_BONUS_COINS,
  WIZARD_MAX_TOTAL_BALLS,
  WIZARD_MODE_DURATION_SECONDS,
  WIZARD_PRELUDE_SECONDS,
  WIZARD_SAVER_SECONDS,
} from './types';
import { clearSingleBallTrail, pushSingleBallOutOfAliveEnemies } from './waveLifecycle';

export function createMasterMatrixState(): MasterMatrixState {
  return {
    badges: {
      ramp: false,
      vault: false,
      enchant: false,
      chest: false,
      counter: false,
    },
    counterSteps: 0,
    wizardActive: false,
    wizardTimer: 0,
    wizardPreludeTimer: 0,
    wizardSaverTimer: 0,
    wizardPending: false,
    wizardBonusCoinsEarned: 0,
    wizardCompletions: 0,
    pendingWizardBalls: 0,
    wizardBallLaunchDelay: 0,
    lastLitBadge: null,
    badgeFlashTimers: [0, 0, 0, 0, 0],
  };
}

export function resetMasterMatrixState(state: MasterMatrixState): void {
  state.badges.ramp = false;
  state.badges.vault = false;
  state.badges.enchant = false;
  state.badges.chest = false;
  state.badges.counter = false;
  state.counterSteps = 0;
  state.wizardActive = false;
  state.wizardTimer = 0;
  state.wizardPreludeTimer = 0;
  state.wizardSaverTimer = 0;
  state.wizardPending = false;
  state.wizardBonusCoinsEarned = 0;
  state.pendingWizardBalls = 0;
  state.wizardBallLaunchDelay = 0;
  state.lastLitBadge = null;
  state.badgeFlashTimers[0] = 0;
  state.badgeFlashTimers[1] = 0;
  state.badgeFlashTimers[2] = 0;
  state.badgeFlashTimers[3] = 0;
  state.badgeFlashTimers[4] = 0;
}

export function countLitMasterBadges(state: MasterMatrixState): number {
  let count = 0;
  if (state.badges.ramp) count += 1;
  if (state.badges.vault) count += 1;
  if (state.badges.enchant) count += 1;
  if (state.badges.chest) count += 1;
  if (state.badges.counter) count += 1;
  return count;
}

export function areAllMasterBadgesLit(state: MasterMatrixState): boolean {
  return (
    state.badges.ramp &&
    state.badges.vault &&
    state.badges.enchant &&
    state.badges.chest &&
    state.badges.counter
  );
}

/**
 * Grants extra coins during Wizard Mode while strictly enforcing the single-Wizard-Mode
 * hard cap (`WIZARD_MAX_BONUS_COINS = 30`).
 */
export function grantWizardBonusCoins(sim: RoomSimulation, amount: number): number {
  const matrix = sim.masterMatrix;
  if (!matrix.wizardActive || amount <= 0) return 0;
  const remaining = Math.max(0, WIZARD_MAX_BONUS_COINS - matrix.wizardBonusCoinsEarned);
  const granted = Math.min(remaining, amount);
  if (granted > 0) {
    matrix.wizardBonusCoinsEarned += granted;
    addSimCoins(sim, granted, 'mechanic');
  }
  return granted;
}

export function canActivateWizardModeNow(sim: RoomSimulation): boolean {
  return (
    sim.status === 'playing' &&
    !sim.masterMatrix.wizardActive &&
    areAllMasterBadgesLit(sim.masterMatrix) &&
    sim.waveTransitionTimer <= 0 &&
    !sim.vaultState?.capturingBall
  );
}

/**
 * Spawns 1 temporary Wizard Mode spirit ball (`isWizardBall: true`), strictly obeying the
 * global `<= 3` active-ball cap and never activating `skillShot`.
 * Returns `'spawned'`, `'retry'` (launch lane momentarily occupied near plunger), or `'capped'`.
 */
function trySpawnOneWizardBall(sim: RoomSimulation): 'spawned' | 'retry' | 'capped' {
  if (sim.world.balls.length >= WIZARD_MAX_TOTAL_BALLS) {
    return 'capped';
  }

  const launchRestY = sim.layout.launchLane.restY;
  const laneOccupiedByMovingBall = sim.world.balls.some(
    (b) => b.inLaunchLane && !b.atPlungerRest && b.y > launchRestY - 220,
  );
  if (laneOccupiedByMovingBall) {
    return 'retry';
  }

  const anyInLaunchLane = sim.world.balls.some((b) => b.inLaunchLane);
  if (!anyInLaunchLane) {
    const launched = autoPlungeBallFromLaunchLane(sim.world, sim.eventBus, 0, {
      isWizardBall: true,
    });
    return launched ? 'spawned' : 'capped';
  }

  // Fallback when primary ball is resting at plunger: spawn safely in upper-mid open playfield
  const offset = sim.masterMatrix.pendingWizardBalls % 2 === 0 ? -24 : 24;
  const spawnX = sim.layout.playfieldCenterX + offset;
  const spawnY = 468;
  const vx = offset * 4.5 + sim.combatRng.range(-24, 24);
  const vy = -520 + sim.combatRng.range(-20, 20);
  const spawned = spawnExtraBall(sim.world, spawnX, spawnY, vx, vy, 0, {
    isWizardBall: true,
    maxBalls: WIZARD_MAX_TOTAL_BALLS,
  });
  if (!spawned) return 'capped';
  pushSingleBallOutOfAliveEnemies(sim, spawned);
  clearSingleBallTrail(sim, spawned);
  return 'spawned';
}

export function activateWizardMode(sim: RoomSimulation): boolean {
  if (!canActivateWizardModeNow(sim)) return false;

  const matrix = sim.masterMatrix;
  matrix.wizardActive = true;
  matrix.wizardPending = false;
  matrix.wizardTimer = WIZARD_MODE_DURATION_SECONDS;
  matrix.wizardPreludeTimer = WIZARD_PRELUDE_SECONDS;
  matrix.wizardSaverTimer = WIZARD_SAVER_SECONDS;
  matrix.wizardBonusCoinsEarned = 0;
  matrix.wizardCompletions += 1;

  // Automatically refresh table-themed Elemental Ball Enchant (>= 10s)
  const enchantKind = getTableEnchantKind(sim.tableNumber);
  sim.ballEnchantKind = enchantKind;
  sim.ballEnchantTimer = Math.max(sim.ballEnchantTimer, WIZARD_ENCHANT_MIN_SECONDS);
  sim.ballEnchantMaxDuration = Math.max(sim.ballEnchantMaxDuration, sim.ballEnchantTimer);

  // Compute needed Wizard Spirit Balls under the strict <= 3 total balls cap
  const needed = Math.max(0, Math.min(2, WIZARD_MAX_TOTAL_BALLS - sim.world.balls.length));
  let compensationCoins = 0;
  if (needed === 0) {
    compensationCoins = grantWizardBonusCoins(sim, WIZARD_FULL_BALL_COMPENSATION_COINS);
    matrix.pendingWizardBalls = 0;
    matrix.wizardBallLaunchDelay = 0;
  } else {
    matrix.pendingWizardBalls = needed;
    matrix.wizardBallLaunchDelay = 0;
    const firstResult = trySpawnOneWizardBall(sim);
    if (firstResult === 'spawned') {
      matrix.pendingWizardBalls = Math.max(0, matrix.pendingWizardBalls - 1);
      matrix.wizardBallLaunchDelay =
        matrix.pendingWizardBalls > 0 ? WIZARD_BALL_STAGGER_SECONDS : 0;
    } else if (firstResult === 'retry') {
      matrix.wizardBallLaunchDelay = 0.08;
    } else {
      matrix.pendingWizardBalls = 0;
      matrix.wizardBallLaunchDelay = 0;
    }
  }

  sim.eventBus.push(
    'wizard-mode-start',
    sim.layout.playfieldCenterX,
    945,
    WIZARD_MODE_DURATION_SECONDS,
    compensationCoins,
    'wizard-mode',
  );
  return true;
}

/**
 * Smoothly dissipates all active temporary Wizard Mode spirit balls without ever
 * triggering a drain HP penalty. Guarantees at least 1 primary ball remains alive.
 */
export function dissipateWizardBalls(sim: RoomSimulation, emitParticles: boolean): number {
  let removed = 0;
  for (let i = sim.world.balls.length - 1; i >= 0; i -= 1) {
    const ball = sim.world.balls[i]!;
    if (!ball.isWizardBall) continue;
    const bx = ball.x;
    const by = ball.y;
    // If a wizard ball happened to be in a capture animation, clear the capture cleanly
    if (sim.vaultState?.capturingBall?.ballId === ball.id) {
      sim.vaultState.capturingBall = null;
    }
    if (sim.upperBallista?.capturedBallId === ball.id) {
      sim.upperBallista.capturedBallId = null;
      sim.upperBallista.loadTimer = 0;
      sim.upperBallista.aimTimer = 0;
      sim.upperBallista.inputGraceTimer = 0;
    }
    if (sim.upperSaucer?.capturedBallId === ball.id) {
      sim.upperSaucer.capturedBallId = null;
      sim.upperSaucer.holdTimer = 0;
    }
    sim.world.balls.splice(i, 1);
    sim.ballTrails.delete(ball.id);
    removed += 1;
    if (emitParticles) {
      sim.eventBus.push('wizard-ball-dissipate', bx, by, 0, 0, 'wizard-ball');
    }
  }

  if (sim.world.balls.length === 0) {
    // Safety fallback if primary ball drained after the 6s saver while wizard balls were live
    autoPlungeBallFromLaunchLane(sim.world, sim.eventBus, 0);
  }
  if (sim.world.balls.length > 0) {
    sim.world.ball = sim.world.balls[0]!;
  }
  return removed;
}

/**
 * Lights one of the 5 Master Matrix slots when not already active/lit, grants lightweight
 * positive feedback (+2 combo, +3 coins, +3 leader energy via unified energy pipeline),
 * and immediately triggers or queues 18s Wizard Mode once all 5 slots are lit.
 */
export function markMasterBadge(
  sim: RoomSimulation,
  key: MasterBadgeKey,
  x: number,
  y: number,
): boolean {
  if (sim.status !== 'playing') return false;
  const matrix = sim.masterMatrix;
  if (matrix.wizardActive || matrix.badges[key]) return false;

  matrix.badges[key] = true;
  matrix.lastLitBadge = key;
  const idx = MASTER_BADGE_KEYS.indexOf(key);
  if (idx >= 0) {
    matrix.badgeFlashTimers[idx] = 0.65;
  }

  const litCount = countLitMasterBadges(matrix);
  addCombo(sim, MASTER_BADGE_COMBO_REWARD, { deck: deckFromY(y) });
  addSimCoins(sim, MASTER_BADGE_COIN_REWARD, 'mechanic');
  addSquadEnergy(sim, MASTER_BADGE_ENERGY_REWARD);

  sim.eventBus.push('master-badge-lit', x, y, litCount, Math.max(0, idx), key);

  if (litCount >= MASTER_BADGE_KEYS.length) {
    if (!activateWizardMode(sim)) {
      matrix.wizardPending = true;
    }
  }
  return true;
}

/**
 * Fallback progression for the 5th (`counter`) Master Matrix slot:
 * dispelling 1 Curse Tile lights `counter` immediately, OR triggering 2 pressure plates /
 * table-specific core gimmicks guarantees skilled players can never get locked out.
 */
export function recordMasterCounterStep(sim: RoomSimulation, x: number, y: number): boolean {
  if (sim.status !== 'playing') return false;
  const matrix = sim.masterMatrix;
  if (matrix.wizardActive || matrix.badges.counter) return false;

  matrix.counterSteps += 1;
  if (matrix.counterSteps >= MASTER_COUNTER_FALLBACK_STEPS) {
    return markMasterBadge(sim, 'counter', x, y);
  }
  return false;
}

export function stepMasterMatrixFrame(sim: RoomSimulation, simDt: number): void {
  const matrix = sim.masterMatrix;
  for (let i = 0; i < 5; i += 1) {
    if (matrix.badgeFlashTimers[i]! > 0) {
      matrix.badgeFlashTimers[i] = Math.max(0, matrix.badgeFlashTimers[i]! - simDt);
    }
  }
  if (matrix.wizardPreludeTimer > 0) {
    matrix.wizardPreludeTimer = Math.max(0, matrix.wizardPreludeTimer - simDt);
  }

  if (matrix.wizardPending && canActivateWizardModeNow(sim)) {
    activateWizardMode(sim);
  }

  if (!matrix.wizardActive) return;

  // Pause Wizard Mode countdown & saver decay during wave-clear transition banners
  if (sim.waveTransitionTimer > 0) return;

  if (matrix.wizardSaverTimer > 0) {
    matrix.wizardSaverTimer = Math.max(0, matrix.wizardSaverTimer - simDt);
  }

  if (matrix.pendingWizardBalls > 0) {
    matrix.wizardBallLaunchDelay = Math.max(0, matrix.wizardBallLaunchDelay - simDt);
    if (matrix.wizardBallLaunchDelay === 0) {
      const result = trySpawnOneWizardBall(sim);
      if (result === 'spawned') {
        matrix.pendingWizardBalls = Math.max(0, matrix.pendingWizardBalls - 1);
        matrix.wizardBallLaunchDelay =
          matrix.pendingWizardBalls > 0 ? WIZARD_BALL_STAGGER_SECONDS : 0;
      } else if (result === 'retry') {
        matrix.wizardBallLaunchDelay = 0.08;
      } else {
        matrix.pendingWizardBalls = 0;
        matrix.wizardBallLaunchDelay = 0;
      }
    }
  }

  matrix.wizardTimer = Math.max(0, matrix.wizardTimer - simDt);
  if (matrix.wizardTimer === 0) {
    matrix.wizardActive = false;
    matrix.wizardSaverTimer = 0;
    matrix.pendingWizardBalls = 0;
    matrix.wizardBallLaunchDelay = 0;
    dissipateWizardBalls(sim, true);
    matrix.badges.ramp = false;
    matrix.badges.vault = false;
    matrix.badges.enchant = false;
    matrix.badges.chest = false;
    matrix.badges.counter = false;
    matrix.counterSteps = 0;
    matrix.lastLitBadge = null;
    sim.eventBus.push(
      'wizard-mode-end',
      sim.layout.playfieldCenterX,
      945,
      matrix.wizardCompletions,
      matrix.wizardBonusCoinsEarned,
      'wizard-mode',
    );
  }
}
