import { DECK_SPLIT_Y, UPPER_BALLISTA_POST_FIRE_HOLD } from '../cameraController';
import { type BallState, MAX_BALL_SPEED } from '../physics';
import type { UpperBallistaDef } from '../upperBallista';
import {
  SAUCER_ARC_COUNT,
  SAUCER_ARC_DAMAGE_MULT,
  SAUCER_CHARGE_BUFF_SECONDS,
  SAUCER_ENEMY_STAGGER,
  type UpperSaucerDef,
} from '../upperSaucer';
import { applyEnemyDamage, interruptOrStaggerEnemy } from './combatSkills';
import {
  addCombo,
  addSimCoins,
  addSquadEnergy,
  getDefaultArcStyle,
  getTableThemeRippleColors,
  spawnArcProjectile,
  spawnResonanceWave,
} from './coreHelpers';
import { BALL_ENCHANT_DURATION, getTableEnchantKind, spawnTreasureMotes } from './dungeonObjects';
import { markMasterBadge, recordMasterCounterStep } from './masterMatrix';
import { DMG_TABLE, type RoomSimulation, type SimEnemy } from './types';
import { clearSingleBallTrail, pushSingleBallOutOfAliveEnemies } from './waveLifecycle';

function findSaucerPriorityTarget(
  sim: RoomSimulation,
  ox: number,
  oy: number,
  targetDeck: 'upper' | 'lower',
): SimEnemy | null {
  let best: SimEnemy | null = null;
  let bestCharge = -1;
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const e = sim.enemies[i]!;
    if (!e.alive || e.deck !== targetDeck) continue;
    const dx = e.x - ox;
    const dy = e.y - oy;
    const dSq = dx * dx + dy * dy;
    if (
      best === null ||
      e.chargeProgress > bestCharge + 0.02 ||
      (Math.abs(e.chargeProgress - bestCharge) <= 0.02 && dSq < bestDistSq)
    ) {
      best = e;
      bestCharge = e.chargeProgress;
      bestDistSq = dSq;
    }
  }
  return best;
}

/**
 * Lights 1 unlit brazier (if any) and runs the exact same 3-brazier Ball Enchant +
 * Master Matrix `enchant` badge settlement as a direct brazier pass.
 */
function lightOneUnlitBrazier(sim: RoomSimulation): boolean {
  const unlit = sim.braziers.find((b) => !b.isLit());
  if (!unlit?.forceLight()) return false;

  const vis = unlit.getVisualState();
  let litCount = 0;
  for (let i = 0; i < sim.braziers.length; i += 1) {
    if (sim.braziers[i]!.isLit()) litCount += 1;
  }
  sim.eventBus.push('brazier-lit', vis.x, vis.y, litCount, sim.braziers.length, unlit.id);
  if (sim.braziers.length > 0 && litCount === sim.braziers.length) {
    for (const b of sim.braziers) b.extinguish();
    const enchantKind = getTableEnchantKind(sim.tableNumber);
    sim.ballEnchantTimer = BALL_ENCHANT_DURATION;
    sim.ballEnchantMaxDuration = BALL_ENCHANT_DURATION;
    sim.ballEnchantKind = enchantKind;
    sim.moltenHammerHitCount = 0;
    sim.eventBus.push(
      'ball-enchant-start',
      vis.x,
      vis.y,
      BALL_ENCHANT_DURATION,
      sim.tableNumber,
      enchantKind,
    );
    markMasterBadge(sim, 'enchant', vis.x, vis.y);
  }
  return true;
}

/**
 * Returns true when either the Upper Ballista or Upper Saucer is actively holding a ball
 * AND there is no other free non-ghost ball currently on the upper deck.
 * Used to apply the 0.25x fairness slowdown to upper-deck enemy charging.
 */
export function hasUpperCaptureSlowdown(sim: RoomSimulation): boolean {
  const holding =
    sim.upperBallista?.capturedBallId !== null && sim.upperBallista !== null
      ? true
      : sim.upperSaucer?.capturedBallId !== null && sim.upperSaucer !== null;
  if (!holding) return false;
  for (let i = 0; i < sim.world.balls.length; i += 1) {
    const b = sim.world.balls[i]!;
    if (
      b.respawnTimer <= 0 &&
      !b.inLaunchLane &&
      !b.isGhost &&
      !b.ballistaCaptured &&
      !b.saucerCaptured &&
      (sim.singleScreen ? b.y >= DECK_SPLIT_Y : b.y < DECK_SPLIT_Y)
    ) {
      return false;
    }
  }
  return true;
}

export function handleUpperBallistaCapture(
  sim: RoomSimulation,
  _ball: BallState,
  def: UpperBallistaDef,
): void {
  if (sim.status !== 'playing') return;
  sim.eventBus.push('ballista-load', def.pos.x, def.pos.y, 1, 0, def.id);
}

export function handleUpperBallistaFire(
  sim: RoomSimulation,
  ball: BallState,
  def: UpperBallistaDef,
  angle: number,
  autoTimeout: boolean,
): void {
  if (sim.status !== 'playing') return;
  sim.upperBallistaPostFireTimer = UPPER_BALLISTA_POST_FIRE_HOLD;
  if (sim.cameraManualOverrideDeck === 'upper') {
    const hasUpperRealBall = sim.world.balls.some(
      (b) => b.respawnTimer <= 0 && !b.isGhost && b.y < DECK_SPLIT_Y,
    );
    if (!hasUpperRealBall) {
      sim.cameraManualOverrideDeck = null;
      sim.cameraManualOverrideTimer = 0;
    }
  }
  addCombo(sim, 2, { deck: sim.singleScreen ? 'lower' : 'upper' });
  sim.totalHits += 1;
  addSquadEnergy(sim, 3);
  pushSingleBallOutOfAliveEnemies(sim, ball);
  clearSingleBallTrail(sim, ball);
  sim.eventBus.push(
    'ballista-fire',
    def.pos.x,
    def.pos.y,
    Math.round(angle * 1000),
    autoTimeout ? 1 : 0,
    def.id,
  );
  if (!sim.singleScreen) {
    recordMasterCounterStep(sim, def.pos.x, def.pos.y);
  }
}

export function handleUpperSaucerCapture(
  sim: RoomSimulation,
  _ball: BallState,
  def: UpperSaucerDef,
): void {
  if (sim.status !== 'playing') return;
  sim.eventBus.push('saucer-capture', def.pos.x, def.pos.y, 1, 0, def.id);
}

/**
 * Pure Kickout Saucer settlement on eject (upper deck on T1-T4; single-screen arena on T5):
 * - Common rewards: +2 combo, +2 coins, +4 leader energy, 2 PickupMotes,
 *   and (T1-T4) lights 1 unlit brazier if available.
 * - Strict same-deck combat: fires 2 themed arcProjectiles (each 0.55x baseAtk, tableMechanic)
 *   and shaves 0.18 off the priority target's charge bar.
 * - Empty target deck: grants +1 bonus coin and 3.0s Saucer Charge (+15% next ballDirect hit).
 * - Safe anti-overlap angle nudge if a newly spawned enemy lies right in front of the eject ray.
 */
export function handleUpperSaucerEject(
  sim: RoomSimulation,
  ball: BallState,
  def: UpperSaucerDef,
  ejectAngle: number,
): void {
  if (sim.status !== 'playing') return;

  const saucerDeck: 'upper' | 'lower' = sim.singleScreen ? 'lower' : 'upper';
  addCombo(sim, 2, { deck: saucerDeck });
  sim.totalHits += 1;
  addSimCoins(sim, 2, 'mechanic');
  addSquadEnergy(sim, 4);
  spawnTreasureMotes(sim, def.pos.x, def.pos.y, 2, 26);
  if (!sim.singleScreen) {
    lightOneUnlitBrazier(sim);
  }

  const waveColors = getTableThemeRippleColors(sim.tableNumber);
  spawnResonanceWave(sim, def.pos.x, def.pos.y, 68, waveColors.color, waveColors.accent, 0.28);

  const target = findSaucerPriorityTarget(sim, def.pos.x, def.pos.y, saucerDeck);
  let finalAngle = ejectAngle;

  // Anti-overlap check: if an alive enemy sits directly in front of the eject ray, nudge safely
  const cosE = Math.cos(finalAngle);
  const sinE = Math.sin(finalAngle);
  for (let i = 0; i < sim.enemies.length; i += 1) {
    const e = sim.enemies[i]!;
    if (!e.alive || e.deck !== saucerDeck) continue;
    const rx = e.x - def.pos.x;
    const ry = e.y - def.pos.y;
    const proj = rx * cosE + ry * sinE;
    if (proj > 0 && proj < 44) {
      const perp = rx * -sinE + ry * cosE;
      if (Math.abs(perp) < e.radius + ball.radius + 10) {
        finalAngle += perp >= 0 ? -0.2 : 0.2;
        const spd = Math.min(MAX_BALL_SPEED, def.ejectSpeed);
        ball.vx = Math.cos(finalAngle) * spd;
        ball.vy = Math.sin(finalAngle) * spd;
        if (sim.upperSaucer) {
          sim.upperSaucer.lastEjectAngle = finalAngle;
        }
        break;
      }
    }
  }
  pushSingleBallOutOfAliveEnemies(sim, ball);
  clearSingleBallTrail(sim, ball);

  if (target) {
    const isP3Altar = Boolean(sim.belfryBoss?.p3AltarOvercharged);
    const arcCount = isP3Altar ? 1 : SAUCER_ARC_COUNT;
    const staggerAmt = isP3Altar ? 0.06 : SAUCER_ENEMY_STAGGER;
    const perShotDmg = Math.max(1, Math.round(sim.baseAtk * SAUCER_ARC_DAMAGE_MULT));
    const arcStyle = getDefaultArcStyle(sim.tableNumber);
    interruptOrStaggerEnemy(sim, target, staggerAmt, !(target.isBoss && sim.belfryBoss), false);
    for (let s = 0; s < arcCount; s += 1) {
      if (!target.alive) break;
      spawnArcProjectile(sim, def.pos.x, def.pos.y, target.x, target.y, arcStyle, 0.22 + s * 0.05);
      applyEnemyDamage(sim, target, perShotDmg, false, DMG_TABLE);
    }
    sim.eventBus.push('saucer-eject', def.pos.x, def.pos.y, perShotDmg * arcCount, 1, target.id);
  } else {
    // Strictly forbidden to attack other deck: grant +1 extra coin & 3.0s Saucer Charge (+15% ballDirect)
    addSimCoins(sim, 1, 'mechanic');
    ball.saucerChargeTimer = SAUCER_CHARGE_BUFF_SECONDS;
    sim.eventBus.push('saucer-eject', def.pos.x, def.pos.y, 15, 0, def.id);
  }

  if (!sim.singleScreen) {
    recordMasterCounterStep(sim, def.pos.x, def.pos.y);
  }
}
