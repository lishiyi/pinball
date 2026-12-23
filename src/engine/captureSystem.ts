import { clamp } from './vector';

export const CAPTURE_HP_THRESHOLD = 0.35;
export const CAPTURE_MIN_RATE = 0.25;
export const CAPTURE_MAX_RATE = 0.95;
export const CAPTURE_NEWBIE_FLOOR_RATE = 0.85;
export const CAPTURE_RING_BASE_COOLDOWN = 1.2;
export const CAPTURE_SHAKE_DURATION = 0.8;
export const CAPTURE_FAIL_COOLDOWN = 4.0;
export const MERCY_BREAK_DURATION = 4.8;
export const MERCY_INVULN_DURATION = 0.8;

export interface CapturableEnemyLike {
  readonly id: string;
  readonly creatureId: string;
  readonly x: number;
  readonly y: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly alive: boolean;
  readonly capturable: boolean;
  readonly baseCaptureRate: number;
  readonly broken: boolean;
  readonly mercyBreakTriggered: boolean;
  readonly captured: boolean;
  readonly captureCooldown: number;
  readonly captureShakeTimer: number;
}

export interface MercyBreakResult {
  readonly finalDamage: number;
  readonly triggeredMercy: boolean;
}

/**
 * Mercy Break (未解锁防误杀保护):
 * When a wild capturable enemy NOT yet unlocked in Pokedex receives lethal damage for the first time,
 * clamp its HP to 1 and force it into Break stunned state so the player can capture it via the Capture Ring.
 */
export function evaluateMercyBreak(
  enemy: CapturableEnemyLike,
  incomingDamage: number,
  unlockedCreatureIds: ReadonlySet<string>,
): MercyBreakResult {
  if (
    !enemy.capturable ||
    enemy.mercyBreakTriggered ||
    unlockedCreatureIds.has(enemy.creatureId) ||
    enemy.hp <= 1 ||
    enemy.hp - incomingDamage > 0
  ) {
    return { finalDamage: incomingDamage, triggeredMercy: false };
  }

  return {
    finalDamage: Math.max(0, enemy.hp - 1),
    triggeredMercy: true,
  };
}

/**
 * Checks whether an enemy is currently eligible to be targeted by the Capture Ring.
 */
export function isEnemyCaptureEligible(enemy: CapturableEnemyLike): boolean {
  if (!enemy.alive || !enemy.capturable || enemy.captured) return false;
  if (enemy.captureCooldown > 0 || enemy.captureShakeTimer > 0) return false;
  const hpRatio = enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 1;
  return hpRatio <= CAPTURE_HP_THRESHOLD || enemy.broken;
}

/**
 * Multi-target lock priority:
 * 1. Not yet unlocked in Pokedex
 * 2. Lowest HP ratio
 * 3. Closest to Capture Ring
 */
export function selectCaptureTarget<T extends CapturableEnemyLike>(
  enemies: readonly T[],
  ringX: number,
  ringY: number,
  unlockedCreatureIds: ReadonlySet<string>,
): T | null {
  let best: T | null = null;
  let bestUnlocked = true;
  let bestHpRatio = Infinity;
  let bestDistSq = Infinity;

  for (let i = 0; i < enemies.length; i += 1) {
    const enemy = enemies[i]!;
    if (!isEnemyCaptureEligible(enemy)) continue;

    const unlocked = unlockedCreatureIds.has(enemy.creatureId);
    const hpRatio = enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 1;
    const dx = enemy.x - ringX;
    const dy = enemy.y - ringY;
    const distSq = dx * dx + dy * dy;

    if (!best) {
      best = enemy;
      bestUnlocked = unlocked;
      bestHpRatio = hpRatio;
      bestDistSq = distSq;
      continue;
    }

    // Priority 1: Unlocked === false beats Unlocked === true
    if (unlocked !== bestUnlocked) {
      if (!unlocked) {
        best = enemy;
        bestUnlocked = unlocked;
        bestHpRatio = hpRatio;
        bestDistSq = distSq;
      }
      continue;
    }

    // Priority 2: Lower HP ratio
    if (Math.abs(hpRatio - bestHpRatio) > 0.001) {
      if (hpRatio < bestHpRatio) {
        best = enemy;
        bestHpRatio = hpRatio;
        bestDistSq = distSq;
      }
      continue;
    }

    // Priority 3: Closer to Capture Ring
    if (distSq < bestDistSq) {
      best = enemy;
      bestDistSq = distSq;
    }
  }

  return best;
}

export interface CaptureRateOptions {
  readonly relicBonus?: number;
  readonly campBonus?: number;
  readonly tableNumber?: number;
  readonly stage?: number;
  readonly floor?: number;
  readonly roomsClearedThisRun?: number;
  readonly squadSize?: number;
}

/**
 * Computes capture probability per M2.5-spec §3.4:
 * clamp(BaseRate + (1 - hpRatio) * 0.35 + (isBroken ? 0.20 : 0) + RelicBonus + CampBonus, 0.25, 0.95)
 * Newbie guarantee: when tableNumber === 1 && stage <= 2 && squadSize < 3, clamp floor to 0.85.
 */
export function computeCaptureRate(
  enemy: CapturableEnemyLike,
  options: CaptureRateOptions = {},
): number {
  const hpRatio = clamp(enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 1, 0, 1);
  const raw =
    enemy.baseCaptureRate +
    (1 - hpRatio) * 0.35 +
    (enemy.broken ? 0.2 : 0) +
    (options.relicBonus ?? 0) +
    (options.campBonus ?? 0);

  let rate = clamp(raw, CAPTURE_MIN_RATE, CAPTURE_MAX_RATE);

  const tableNum = options.tableNumber ?? options.floor ?? 1;
  const stageNum =
    options.stage ??
    (options.roomsClearedThisRun !== undefined ? options.roomsClearedThisRun + 1 : 1);

  const isNewbieGuarantee = tableNum === 1 && stageNum <= 2 && (options.squadSize ?? 1) < 3;

  if (isNewbieGuarantee) {
    rate = Math.max(rate, CAPTURE_NEWBIE_FLOOR_RATE);
  }

  return clamp(rate, CAPTURE_MIN_RATE, CAPTURE_MAX_RATE);
}
