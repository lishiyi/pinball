export type ElementType = 'fire' | 'water' | 'leaf' | 'star';

export type CreatureRarity = 'starter' | 'common' | 'rare' | 'boss_baby' | 'boss' | 'summon';

export type CreatureVectorShape =
  | 'fox'
  | 'otter'
  | 'hedgehog'
  | 'slime'
  | 'shroom'
  | 'dragon'
  | 'hamster'
  | 'cat'
  | 'boss_shroom'
  | 'sporeling'
  | 'chest';

export interface CreatureSkillConfig {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly kind: 'aoe_scorch' | 'bubble_heal' | 'thorn_break' | 'star_burst' | 'splash_wave';
  /** Base damage multiplier applied to squad baseAtk at Lv.1. */
  readonly damageMult: number;
  /** Optional team HP heal at Lv.1. */
  readonly healAmount: number;
  /** Optional bottom bubble shield duration in seconds at Lv.1. */
  readonly shieldDuration: number;
  /** Charge stagger fraction subtracted from active enemies [0..1]. */
  readonly staggerFraction: number;
  /** If true, forces Break stun on the highest-priority target. */
  readonly forceBreak: boolean;
  /** Bonus combo added on cast. */
  readonly bonusCombo: number;
}

export interface CreatureConfig {
  readonly id: string;
  readonly name: string;
  readonly element: ElementType;
  readonly rarity: CreatureRarity;
  readonly baseAtk: number;
  readonly maxEnergy: number;
  readonly capturable: boolean;
  readonly baseCaptureRate: number;
  readonly color: string;
  readonly accentColor: string;
  readonly shape: CreatureVectorShape;
  readonly tagline: string;
  readonly skill: CreatureSkillConfig;
}

export const ELEMENT_META: Record<
  ElementType,
  { readonly icon: string; readonly label: string; readonly color: string; readonly bg: string }
> = {
  fire: { icon: '🔥', label: '火苗', color: '#ff7b6b', bg: 'rgba(255, 123, 107, 0.22)' },
  water: { icon: '💧', label: '泡泡', color: '#6ec8ff', bg: 'rgba(110, 200, 255, 0.22)' },
  leaf: { icon: '🌿', label: '嫩叶', color: '#5bd1a4', bg: 'rgba(91, 209, 164, 0.22)' },
  star: { icon: '✨', label: '星光', color: '#ffbe55', bg: 'rgba(255, 190, 85, 0.22)' },
};

export const ELEMENT_ADVANTAGE_MULT = 1.35;
export const ELEMENT_DISADVANTAGE_MULT = 0.85;
export const STAR_ELEMENT_ENERGY_BONUS = 1.2;

export const MAX_SKILL_LEVEL = 4;
export const SKILL_POWER_PER_LEVEL = 0.2;
export const SKILL_COST_REDUCTION_PER_LEVEL = 0.08;

export const STARTER_IDS = ['ember_fox', 'bubble_otter', 'leaf_hedgehog'] as const;
export type StarterId = (typeof STARTER_IDS)[number];

export const CREATURES: Record<string, CreatureConfig> = {
  ember_fox: {
    id: 'ember_fox',
    name: '小火狐',
    element: 'fire',
    rarity: 'starter',
    baseAtk: 16,
    maxEnergy: 115,
    capturable: false,
    baseCaptureRate: 0.45,
    color: '#ff7b6b',
    accentColor: '#ffbe55',
    shape: 'fox',
    tagline: '高爆发火苗队长，炽焰扑击打断蓄力',
    skill: {
      id: 'flame_pounce',
      name: '炽焰扑击',
      description: '全体火苗冲击并击退蓄力条，同时助推弹珠上冲',
      kind: 'aoe_scorch',
      damageMult: 1.75,
      healAmount: 0,
      shieldDuration: 0,
      staggerFraction: 0.35,
      forceBreak: false,
      bonusCombo: 2,
    },
  },
  bubble_otter: {
    id: 'bubble_otter',
    name: '泡泡獭',
    element: 'water',
    rarity: 'starter',
    baseAtk: 15,
    maxEnergy: 110,
    capturable: false,
    baseCaptureRate: 0.45,
    color: '#6ec8ff',
    accentColor: '#dff7ff',
    shape: 'otter',
    tagline: '稳健续航队长，展开泡泡护盾兼回复 HP',
    skill: {
      id: 'bubble_shield',
      name: '泡泡护盾',
      description: '溅射泡泡伤害、恢复小队 HP 并展开 5 秒底部防掉球护盾',
      kind: 'bubble_heal',
      damageMult: 1.15,
      healAmount: 4,
      shieldDuration: 5,
      staggerFraction: 0.18,
      forceBreak: false,
      bonusCombo: 1,
    },
  },
  leaf_hedgehog: {
    id: 'leaf_hedgehog',
    name: '嫩叶刺猬',
    element: 'leaf',
    rarity: 'starter',
    baseAtk: 15,
    maxEnergy: 110,
    capturable: false,
    baseCaptureRate: 0.45,
    color: '#5bd1a4',
    accentColor: '#e5ffcf',
    shape: 'hedgehog',
    tagline: '破防捕获专家，荆棘连弹直接眩晕敌人',
    skill: {
      id: 'thorn_volley',
      name: '荆棘连弹',
      description: '发射嫩叶飞刺，强行破防蓄力中的敌人并叠加 3 连击',
      kind: 'thorn_break',
      damageMult: 1.35,
      healAmount: 0,
      shieldDuration: 0,
      staggerFraction: 0.45,
      forceBreak: true,
      bonusCombo: 3,
    },
  },
  slime_drop: {
    id: 'slime_drop',
    name: '水滴史莱姆',
    element: 'water',
    rarity: 'common',
    baseAtk: 14,
    maxEnergy: 110,
    capturable: true,
    baseCaptureRate: 0.45,
    color: '#5eb8ff',
    accentColor: '#e0f7ff',
    shape: 'slime',
    tagline: '圆滚滚的清凉水珠，轻盈弹跳不减速',
    skill: {
      id: 'dew_splash',
      name: '水珠飞溅',
      description: '全体水系溅射并恢复少量 HP',
      kind: 'splash_wave',
      damageMult: 1.1,
      healAmount: 3,
      shieldDuration: 2.5,
      staggerFraction: 0.15,
      forceBreak: false,
      bonusCombo: 1,
    },
  },
  shroom_calf: {
    id: 'shroom_calf',
    name: '蘑菇小象',
    element: 'leaf',
    rarity: 'common',
    baseAtk: 15,
    maxEnergy: 115,
    capturable: true,
    baseCaptureRate: 0.45,
    color: '#73d49b',
    accentColor: '#ff968a',
    shape: 'shroom',
    tagline: '头顶圆伞的小象，撞击可震晕敌怪',
    skill: {
      id: 'spore_stomp',
      name: '菌伞震地',
      description: '震击全场敌人并令蓄力目标破防',
      kind: 'thorn_break',
      damageMult: 1.3,
      healAmount: 0,
      shieldDuration: 0,
      staggerFraction: 0.35,
      forceBreak: true,
      bonusCombo: 2,
    },
  },
  coal_dragon: {
    id: 'coal_dragon',
    name: '炭团龙',
    element: 'fire',
    rarity: 'common',
    baseAtk: 16,
    maxEnergy: 120,
    capturable: true,
    baseCaptureRate: 0.45,
    color: '#ff8a5b',
    accentColor: '#ffe082',
    shape: 'dragon',
    tagline: '爱打喷嚏的小火龙，喷吐炽热火花',
    skill: {
      id: 'ember_sneeze',
      name: '火花喷嚏',
      description: '强力火系爆裂并提升弹珠速度',
      kind: 'aoe_scorch',
      damageMult: 1.65,
      healAmount: 0,
      shieldDuration: 0,
      staggerFraction: 0.25,
      forceBreak: false,
      bonusCombo: 2,
    },
  },
  stardust_hamster: {
    id: 'stardust_hamster',
    name: '星尘仓鼠',
    element: 'star',
    rarity: 'common',
    baseAtk: 14,
    maxEnergy: 100,
    capturable: true,
    baseCaptureRate: 0.45,
    color: '#ffbe55',
    accentColor: '#fff4c7',
    shape: 'hamster',
    tagline: '星光系小太阳，入队令全队充能 +20%',
    skill: {
      id: 'star_cheer',
      name: '星尘应援',
      description: '星光扫射全场，额外提升连击并小幅回血',
      kind: 'star_burst',
      damageMult: 1.35,
      healAmount: 3,
      shieldDuration: 0,
      staggerFraction: 0.2,
      forceBreak: false,
      bonusCombo: 4,
    },
  },
  clover_cat: {
    id: 'clover_cat',
    name: '三叶草猫',
    element: 'leaf',
    rarity: 'rare',
    baseAtk: 18,
    maxEnergy: 110,
    capturable: true,
    baseCaptureRate: 0.32,
    color: '#46c792',
    accentColor: '#fff5b8',
    shape: 'cat',
    tagline: '稀有单形态幸运猫，擅长高连击破防',
    skill: {
      id: 'lucky_claw',
      name: '幸运草连爪',
      description: '高速连击并强制破防蓄力怪，回复少量 HP',
      kind: 'thorn_break',
      damageMult: 1.55,
      healAmount: 3,
      shieldDuration: 0,
      staggerFraction: 0.4,
      forceBreak: true,
      bonusCombo: 4,
    },
  },
  shroom_baby: {
    id: 'shroom_baby',
    name: '小菇宝',
    element: 'leaf',
    rarity: 'boss_baby',
    baseAtk: 19,
    maxEnergy: 90,
    capturable: false,
    baseCaptureRate: 0,
    color: '#5bd1a4',
    accentColor: '#ffbe55',
    shape: 'shroom',
    tagline: '第 1 层首通赠礼，软糯的大菇王幼体',
    skill: {
      id: 'royal_spore',
      name: '菇王孢子雨',
      description: '大范围孢子冲击并破防敌怪，回复小队 HP',
      kind: 'thorn_break',
      damageMult: 2.25,
      healAmount: 6,
      shieldDuration: 0,
      staggerFraction: 0.5,
      forceBreak: true,
      bonusCombo: 3,
    },
  },
  boss_shroom_king: {
    id: 'boss_shroom_king',
    name: '呆萌大菇王',
    element: 'leaf',
    rarity: 'boss',
    baseAtk: 20,
    maxEnergy: 100,
    capturable: false,
    baseCaptureRate: 0,
    color: '#49b884',
    accentColor: '#ff7b6b',
    shape: 'boss_shroom',
    tagline: '荧光蘑菇林窟的守护领主，会召唤小孢子怪',
    skill: {
      id: 'boss_noop',
      name: '孢子召唤',
      description: 'Boss 专属行为',
      kind: 'thorn_break',
      damageMult: 1,
      healAmount: 0,
      shieldDuration: 0,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
  },
  summon_sporeling: {
    id: 'summon_sporeling',
    name: '小孢子怪',
    element: 'leaf',
    rarity: 'summon',
    baseAtk: 10,
    maxEnergy: 100,
    capturable: false,
    baseCaptureRate: 0,
    color: '#8ee09c',
    accentColor: '#fff8ec',
    shape: 'sporeling',
    tagline: '大菇王召唤的调皮小孢子（不可捕获）',
    skill: {
      id: 'summon_noop',
      name: '孢子撞击',
      description: '召唤怪行为',
      kind: 'thorn_break',
      damageMult: 1,
      healAmount: 0,
      shieldDuration: 0,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
  },
};

export const FLOOR1_EGG_POOL = [
  'slime_drop',
  'shroom_calf',
  'coal_dragon',
  'stardust_hamster',
  'clover_cat',
] as const;

export function getCreature(id: string): CreatureConfig {
  return CREATURES[id] ?? CREATURES.ember_fox!;
}

export function getElementMultiplier(attacker: ElementType, defender: ElementType): number {
  if (attacker === 'star' || defender === 'star') return 1;
  if (
    (attacker === 'fire' && defender === 'leaf') ||
    (attacker === 'leaf' && defender === 'water') ||
    (attacker === 'water' && defender === 'fire')
  ) {
    return ELEMENT_ADVANTAGE_MULT;
  }
  if (
    (defender === 'fire' && attacker === 'leaf') ||
    (defender === 'leaf' && attacker === 'water') ||
    (defender === 'water' && attacker === 'fire')
  ) {
    return ELEMENT_DISADVANTAGE_MULT;
  }
  return 1;
}

/**
 * Computes weighted squad base attack:
 * 1 pet = 100%, 2 pets = 65% / 35%, 3 pets = 50% / 25% / 25%.
 */
export function computeSquadWeightedAtk(squadIds: readonly string[], waxMultiplier = 1): number {
  const valid = squadIds.slice(0, 3).map((id) => getCreature(id));
  if (valid.length === 0) return Math.round(15 * waxMultiplier);
  if (valid.length === 1) return valid[0]!.baseAtk * waxMultiplier;
  if (valid.length === 2) {
    return (valid[0]!.baseAtk * 0.65 + valid[1]!.baseAtk * 0.35) * waxMultiplier;
  }
  return (
    (valid[0]!.baseAtk * 0.5 + valid[1]!.baseAtk * 0.25 + valid[2]!.baseAtk * 0.25) * waxMultiplier
  );
}

/**
 * Returns true if any squad member has the Star element (+20% team energy charge).
 */
export function hasStarElementBonus(squadIds: readonly string[]): boolean {
  return squadIds.some((id) => getCreature(id).element === 'star');
}

export function getScaledSkillPowerMult(baseMult: number, skillLevel: number): number {
  const clamped = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(skillLevel)));
  return baseMult * (1 + (clamped - 1) * SKILL_POWER_PER_LEVEL);
}

export function getScaledSkillEnergyCost(baseMaxEnergy: number, skillLevel: number): number {
  const clamped = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(skillLevel)));
  return Math.max(
    40,
    Math.round(baseMaxEnergy * (1 - (clamped - 1) * SKILL_COST_REDUCTION_PER_LEVEL)),
  );
}
