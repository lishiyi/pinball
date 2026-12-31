import type { CampLevels } from '../game/saveMigrations';

export type CampUpgradeId = keyof CampLevels;

export interface CampUpgradeConfig {
  readonly id: CampUpgradeId;
  readonly name: string;
  readonly icon: string;
  readonly maxLevel: number;
  readonly costs: readonly [number, number, number, number, number];
  readonly summary: string;
  readonly describeLevel: (level: number) => string;
}

export const CAMP_UPGRADES: readonly CampUpgradeConfig[] = [
  {
    id: 'tent',
    name: '暖心帐篷',
    icon: 'tent',
    maxLevel: 5,
    costs: [360, 720, 1300, 2100, 3100],
    summary: '每级提升开局最大生命 +1心（+10 HP）',
    describeLevel: (lv) =>
      lv === 0 ? '未升级（+0心）' : `初始最大生命 +${lv}心（+${lv * 10} HP）`,
  },
  {
    id: 'wax',
    name: '弹珠打蜡',
    icon: 'wax',
    maxLevel: 5,
    costs: [450, 900, 1600, 2550, 3750],
    summary: '每级提升全队基础撞击攻击 +5%',
    describeLevel: (lv) => (lv === 0 ? '未升级（+0%）' : `全队基础攻击 +${lv * 5}%`),
  },
  {
    id: 'cookie',
    name: '爱心饼干',
    icon: 'cookie',
    maxLevel: 5,
    costs: [400, 800, 1450, 2300, 3400],
    summary: '每级提升基础捕获率 +4%',
    describeLevel: (lv) => (lv === 0 ? '未升级（+0%）' : `基础捕获率 +${lv * 4}%`),
  },
  {
    id: 'pocket',
    name: '星尘口袋',
    icon: 'pocket',
    maxLevel: 5,
    costs: [560, 1120, 1950, 3050, 4400],
    summary: '1 级开局带 1 件普通遗物；2–5 级提升稀有率与休整刷新次数',
    describeLevel: (lv) => {
      if (lv === 0) return '未升级（无开局遗物）';
      if (lv === 1) return '开局自带 1 件普通遗物';
      if (lv < 5) {
        return `开局带 1 件普通遗物 · 休整刷新 ${lv - 1} 次 · 稀有权重 +${(lv - 1) * 15}%`;
      }
      return '开局带 1 件稀有/全池遗物 · 休整刷新 4 次 · 稀有权重 +60%';
    },
  },
  {
    id: 'nest',
    name: '幸运孵蛋窝',
    icon: 'nest',
    maxLevel: 5,
    costs: [500, 1000, 1750, 2750, 4000],
    summary: '每级提升孵蛋出现稀有萌宠概率 +6%',
    describeLevel: (lv) => (lv === 0 ? '未升级（+0%）' : `孵蛋稀有概率 +${lv * 6}%`),
  },
];

export const CAMP_UPGRADES_BY_ID: Record<CampUpgradeId, CampUpgradeConfig> = Object.fromEntries(
  CAMP_UPGRADES.map((u) => [u.id, u]),
) as Record<CampUpgradeId, CampUpgradeConfig>;

export function getCampUpgradeCost(id: CampUpgradeId, currentLevel: number): number | null {
  const cfg = CAMP_UPGRADES_BY_ID[id];
  if (!cfg || currentLevel < 0 || currentLevel >= cfg.maxLevel) return null;
  return cfg.costs[currentLevel] ?? null;
}

export function getCampMaxHpBonus(levels: CampLevels): number {
  return Math.max(0, Math.min(5, levels.tent)) * 10;
}

export function getCampWaxMultiplier(levels: CampLevels): number {
  return 1 + Math.max(0, Math.min(5, levels.wax)) * 0.05;
}

export function getCampCaptureBonus(levels: CampLevels): number {
  return Math.max(0, Math.min(5, levels.cookie)) * 0.04;
}

export function getCampStartingRelicMode(levels: CampLevels): 'none' | 'common' | 'any' {
  if (levels.pocket <= 0) return 'none';
  return levels.pocket >= 5 ? 'any' : 'common';
}

export function getCampRelicRerolls(levels: CampLevels): number {
  return Math.max(0, Math.min(4, levels.pocket - 1));
}

export function getCampRelicRareWeightBonus(levels: CampLevels): number {
  return Math.max(0, Math.min(4, levels.pocket - 1)) * 0.15;
}

export function getCampEggRareBonus(levels: CampLevels): number {
  return Math.max(0, Math.min(5, levels.nest)) * 0.06;
}
