/**
 * Pure M2.5c table Rank Lv.1 -> Lv.5 progression, Multiball constants, and
 * full-squad / duplicate-ID in-table bond helpers.
 *
 * Design invariants (docs/M2.5-spec.md §3.2 & §3.4):
 * - Rank persists across drains & stages within a table and resets to Lv.1 on the next table.
 * - Rank Lv.1-4 keep RankDmgMult = 1.00x (focusing on visible table mechanic evolution);
 *   only Rank Lv.5 MAX grants RankDmgMult = 1.15x + 1x Starlight Multiball.
 * - Star coin bonus scales +5% per Rank above Lv.1 (up to +20% at Lv.5).
 * - In-table bond stacks (+8%/stack, max 3 stacks = +24%) reset on the next table.
 */

export const MAX_RANK_LEVEL = 5;
export const RANK_THRESHOLDS = [0, 80, 200, 360, 560] as const;

export const RANK_CHARGE_BONUS_LEVEL = 2;
export const RANK_CHARGE_MULT = 1.1;

export const RANK_GOLDEN_BUMPER_LEVEL = 3;
export const RANK_GOLDEN_BUMPER_KICK_MULT = 1.12;
export const UPPER_BUMPER_BASE_ENERGY = 6;
export const UPPER_BUMPER_GOLDEN_ENERGY = 10;
export const LOWER_BUMPER_BASE_ENERGY = 4;

export const RANK_KICKBACK_ARC_LEVEL = 4;
export const RANK_RAIL_ARC_DAMAGE_MULT = 2;

export const RANK_MAX_DMG_LEVEL = 5;
export const RANK_MAX_DMG_MULT = 1.15;

export const RANK_COIN_BONUS_PER_LEVEL = 0.05;

export const MAX_ACTIVE_BALLS = 2;
export const MULTIBALL_SHIELD_SECONDS = 8;
export const MULTIBALL_OVERFLOW_ENERGY = 25;

export const BOND_STACK_ATK_BONUS = 0.08;
export const MAX_TABLE_BOND_STACKS = 3;

export const RANK_ENERGY_REWARDS = {
  bumper: 3,
  rolloverLit: 8,
  rolloverRepeat: 2,
  rolloverAllLit: 40,
  railArc: 25,
  targetBankLeft: 35,
  targetBankRight: 25,
  myceliumBurst: 20,
  normalEnemy: 25,
  eliteOrChest: 50,
  bossSummon: 10,
} as const;

export function computeRankLevelFromEnergy(rankEnergy: number): number {
  const safe = Number.isFinite(rankEnergy) ? Math.max(0, rankEnergy) : 0;
  let level = 1;
  for (let i = 1; i < RANK_THRESHOLDS.length; i += 1) {
    if (safe >= RANK_THRESHOLDS[i]!) {
      level = i + 1;
    }
  }
  return Math.min(MAX_RANK_LEVEL, level);
}

export function getNextRankThreshold(rankLevel: number): number | null {
  if (rankLevel >= MAX_RANK_LEVEL) return null;
  const idx = Math.max(1, Math.min(MAX_RANK_LEVEL - 1, Math.floor(rankLevel)));
  return RANK_THRESHOLDS[idx] ?? null;
}

export function getRankProgressFraction(rankLevel: number, rankEnergy: number): number {
  const clampedLv = Math.max(1, Math.min(MAX_RANK_LEVEL, Math.floor(rankLevel)));
  if (clampedLv >= MAX_RANK_LEVEL) return 1;
  const floorVal = RANK_THRESHOLDS[clampedLv - 1] ?? 0;
  const ceilVal = RANK_THRESHOLDS[clampedLv] ?? floorVal + 1;
  const span = Math.max(1, ceilVal - floorVal);
  return Math.max(0, Math.min(1, (rankEnergy - floorVal) / span));
}

export function getRankChargeMultiplier(rankLevel: number): number {
  return rankLevel >= RANK_CHARGE_BONUS_LEVEL ? RANK_CHARGE_MULT : 1;
}

export function getRankDmgMultiplier(rankLevel: number): number {
  return rankLevel >= RANK_MAX_DMG_LEVEL ? RANK_MAX_DMG_MULT : 1;
}

export function getRankCoinMultiplier(rankLevel: number): number {
  const clamped = Math.max(1, Math.min(MAX_RANK_LEVEL, Math.floor(rankLevel)));
  return 1 + (clamped - 1) * RANK_COIN_BONUS_PER_LEVEL;
}

export function getTableBondMultiplier(tableBondStacks: number): number {
  const clamped = Math.max(0, Math.min(MAX_TABLE_BOND_STACKS, Math.floor(tableBondStacks)));
  return 1 + clamped * BOND_STACK_ATK_BONUS;
}

export function getRankUnlockLabel(rankLevel: number): string {
  switch (rankLevel) {
    case 2:
      return '尾迹升阶 · 充能+10%';
    case 3:
      return '黄金超级菇 · 弹力+12%';
    case 4:
      return '双救球柱 · 电弧×2';
    case 5:
      return '星辉满阶 · 攻+15%+双球!';
    default:
      return '';
  }
}
