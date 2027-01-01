import { HP_PER_HALF_HEART, roundToHalfHeart } from './biomes';

export type ElementType = 'fire' | 'water' | 'leaf' | 'star';

export type CreatureRarity =
  'starter' | 'common' | 'rare' | 'boss_baby' | 'boss' | 'summon' | 'chest';

export type CreatureVectorShape =
  | 'fox'
  | 'otter'
  | 'hedgehog'
  | 'slime'
  | 'shroom'
  | 'dragon'
  | 'hamster'
  | 'cat'
  | 'penguin'
  | 'turtle'
  | 'sheep'
  | 'lantern'
  | 'boss_shroom'
  | 'boss_turtle'
  | 'boss_dragon'
  | 'sporeling'
  | 'mite'
  | 'wisp'
  | 'chest';

export type CreatureSkillKind = 'single_snipe' | 'deck_aoe' | 'freeze_control';

/** Charge freeze durations (seconds) for freeze_control ultimates across Lv.1 -> Lv.4. */
export const FREEZE_CONTROL_DURATIONS = [2.0, 2.3, 2.6, 3.0] as const;

export interface CreatureSkillConfig {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly kind: CreatureSkillKind;
  /** Base damage multiplier applied to squad baseAtk at Lv.1. */
  readonly damageMult: number;
  /** Charge stagger fraction subtracted from active enemies [0..1]. */
  readonly staggerFraction: number;
  /** If true, forces Break stun on the primary non-Boss target. */
  readonly forceBreak: boolean;
  /** Bonus combo added on cast. */
  readonly bonusCombo: number;
}

export type CreaturePassiveKind =
  'combo_bolt' | 'ult_charge_boost' | 'break_power' | 'heart_sustain';

export const PASSIVE_SHORT_LABELS: Readonly<Record<CreaturePassiveKind, string>> = {
  break_power: '重击',
  ult_charge_boost: '充能',
  combo_bolt: '追击',
  heart_sustain: '回心',
};

export interface CreaturePassive {
  readonly id: string;
  readonly name: string;
  /** Fixed 2-character Chinese badge for compact battle HUD & squad cards. */
  readonly shortLabel: string;
  readonly description: string;
  readonly kind: CreaturePassiveKind;
  /**
   * Lv.1 base value:
   * - break_power: direct ball hit damage bonus (+0.20 / +0.25 / +0.30 / +0.35)
   * - ult_charge_boost: leader ult charge efficiency bonus (+0.15 / +0.20 / +0.25 / +0.30)
   * - combo_bolt: homing bolt damage multiplier on squad baseAtk (0.48..0.65)
   * - heart_sustain: full-table-clear heal HP (5 / 10 / 15 / 20 HP, strictly multiple of 5)
   */
  readonly baseValue: number;
  /** Growth per skill level (Lv.1 -> Lv.4). */
  readonly perLevelValue: number;
  /** For combo_bolt: combo hits required per bolt at Lv.1 (12 -> 11 -> 10 -> 9). */
  readonly triggerEvery?: number;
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
  readonly spritePath: string;
  readonly tagline: string;
  readonly evolvesTo?: string;
  readonly evolvedFrom?: string;
  readonly skill: CreatureSkillConfig;
  readonly passive: CreaturePassive;
}

export const ELEMENT_META: Record<
  ElementType,
  { readonly icon: string; readonly label: string; readonly color: string; readonly bg: string }
> = {
  fire: { icon: 'fire', label: '火苗', color: '#ff7b6b', bg: 'rgba(255, 123, 107, 0.22)' },
  water: { icon: 'water', label: '泡泡', color: '#6ec8ff', bg: 'rgba(110, 200, 255, 0.22)' },
  leaf: { icon: 'leaf', label: '嫩叶', color: '#5bd1a4', bg: 'rgba(91, 209, 164, 0.22)' },
  star: { icon: 'star', label: '星光', color: '#ffbe55', bg: 'rgba(255, 190, 85, 0.22)' },
};

export const ELEMENT_ADVANTAGE_MULT = 1.35;
export const ELEMENT_DISADVANTAGE_MULT = 0.85;
export const STAR_ELEMENT_ENERGY_BONUS = 1.2;

export const MAX_SKILL_LEVEL = 4;
export const SKILL_POWER_PER_LEVEL = 0.2;
export const SKILL_COST_REDUCTION_PER_LEVEL = 0;

/** PLAN.md §3.3 Evolution & 1★→5★ star-up constants. */
export const EVOLVE_CANDY_COST = 5;
export const MAX_CREATURE_STARS = 5;
export const STAR_UP_CANDY_COSTS = [5, 8, 12, 16] as const;
export const STAR_ATK_BONUS_PER_STAR = 0.08;
export const STAR_SKILL_BONUS_PER_STAR = 0.06;

export const STARTER_IDS = ['ember_fox', 'bubble_otter', 'leaf_hedgehog'] as const;
export type StarterId = (typeof STARTER_IDS)[number];

export const CREATURES: Record<string, CreatureConfig> = {
  // ================= FIRE (5 collectible) =================
  ember_fox: {
    id: 'ember_fox',
    name: '小火狐',
    element: 'fire',
    rarity: 'starter',
    baseAtk: 16,
    maxEnergy: 188,
    capturable: true,
    baseCaptureRate: 0.45,
    color: '#ff7b6b',
    accentColor: '#ffbe55',
    shape: 'fox',
    spritePath: 'assets/creatures/ember_fox.webp',
    evolvesTo: 'flame_tail_fox',
    tagline: '高爆发火苗队长，炽焰扑击清场破招',
    skill: {
      id: 'flame_pounce',
      name: '炽焰扑击',
      description: '冲击同层全体敌人',
      kind: 'deck_aoe',
      damageMult: 2.28,
      staggerFraction: 0.63,
      forceBreak: false,
      bonusCombo: 3,
    },
    passive: {
      id: 'ember_combo_bolt',
      name: '炽焰追弹',
      shortLabel: '追击',
      description: '每12连击射1枚追踪弹',
      kind: 'combo_bolt',
      baseValue: 0.48,
      perLevelValue: 0.04,
      triggerEvery: 12,
    },
  },
  flame_tail_fox: {
    id: 'flame_tail_fox',
    name: '焰尾狐',
    element: 'fire',
    rarity: 'starter',
    baseAtk: 20,
    maxEnergy: 186,
    capturable: false,
    baseCaptureRate: 0,
    color: '#ff644e',
    accentColor: '#ffd460',
    shape: 'fox',
    spritePath: 'assets/creatures/flame_tail_fox.webp',
    evolvedFrom: 'ember_fox',
    tagline: '小火狐进化终阶，双尾烈焰席卷同层',
    skill: {
      id: 'twin_flame_rush',
      name: '双尾烈焰冲',
      description: '冲击同层全体敌人',
      kind: 'deck_aoe',
      damageMult: 2.8,
      staggerFraction: 0.73,
      forceBreak: false,
      bonusCombo: 4,
    },
    passive: {
      id: 'twin_flame_combo_bolt',
      name: '双尾追弹',
      shortLabel: '追击',
      description: '每12连击射1枚追踪弹',
      kind: 'combo_bolt',
      baseValue: 0.52,
      perLevelValue: 0.04,
      triggerEvery: 12,
    },
  },
  coal_dragon: {
    id: 'coal_dragon',
    name: '炭团龙',
    element: 'fire',
    rarity: 'common',
    baseAtk: 16,
    maxEnergy: 196,
    capturable: true,
    baseCaptureRate: 0.45,
    color: '#ff8a5b',
    accentColor: '#ffe082',
    shape: 'dragon',
    spritePath: 'assets/creatures/coal_dragon.webp',
    evolvesTo: 'lava_mochi_dragon',
    tagline: '爱打喷嚏的小火龙，喷吐炽热火花',
    skill: {
      id: 'ember_sneeze',
      name: '火花喷嚏',
      description: '冲击同层全体敌人',
      kind: 'deck_aoe',
      damageMult: 2.15,
      staggerFraction: 0.45,
      forceBreak: false,
      bonusCombo: 3,
    },
    passive: {
      id: 'coal_combo_bolt',
      name: '余烬追弹',
      shortLabel: '追击',
      description: '每12连击射1枚追踪弹',
      kind: 'combo_bolt',
      baseValue: 0.49,
      perLevelValue: 0.04,
      triggerEvery: 12,
    },
  },
  lava_mochi_dragon: {
    id: 'lava_mochi_dragon',
    name: '熔岩糯米龙',
    element: 'fire',
    rarity: 'common',
    baseAtk: 20,
    maxEnergy: 202,
    capturable: false,
    baseCaptureRate: 0,
    color: '#e86843',
    accentColor: '#ffcb57',
    shape: 'dragon',
    spritePath: 'assets/creatures/lava_mochi_dragon.webp',
    evolvedFrom: 'coal_dragon',
    tagline: '炭团龙进化终阶，软糯外表下藏着熔岩爆发',
    skill: {
      id: 'magma_mochi_burst',
      name: '熔岩糯米爆',
      description: '冲击同层全体敌人',
      kind: 'deck_aoe',
      damageMult: 2.66,
      staggerFraction: 0.59,
      forceBreak: false,
      bonusCombo: 4,
    },
    passive: {
      id: 'magma_combo_bolt',
      name: '熔岩追弹',
      shortLabel: '追击',
      description: '每12连击射1枚追踪弹',
      kind: 'combo_bolt',
      baseValue: 0.53,
      perLevelValue: 0.04,
      triggerEvery: 12,
    },
  },
  lantern_wisp: {
    id: 'lantern_wisp',
    name: '灯笼火灵',
    element: 'fire',
    rarity: 'rare',
    baseAtk: 19,
    maxEnergy: 188,
    capturable: true,
    baseCaptureRate: 0.32,
    color: '#ff964f',
    accentColor: '#fff1a8',
    shape: 'lantern',
    spritePath: 'assets/creatures/lantern_wisp.webp',
    tagline: '稀有单形态暖光灯灵，炽光横扫同层敌怪',
    skill: {
      id: 'lantern_flare',
      name: '暖灯辉光爆',
      description: '冲击同层全体敌人',
      kind: 'deck_aoe',
      damageMult: 2.45,
      staggerFraction: 0.63,
      forceBreak: false,
      bonusCombo: 3,
    },
    passive: {
      id: 'lantern_combo_bolt',
      name: '幽火追弹',
      shortLabel: '追击',
      description: '每12连击射1枚追踪弹',
      kind: 'combo_bolt',
      baseValue: 0.51,
      perLevelValue: 0.04,
      triggerEvery: 12,
    },
  },
  cinder_ferret: {
    id: 'cinder_ferret',
    name: '炭火铁鼬',
    element: 'fire',
    rarity: 'rare',
    baseAtk: 19,
    maxEnergy: 190,
    capturable: true,
    baseCaptureRate: 0.36,
    color: '#ff8c2e',
    accentColor: '#ffd166',
    shape: 'fox',
    spritePath: 'assets/creatures/cinder_ferret.webp',
    tagline: '佩戴古铜护目镜的锻炉小鼬，疾刺狙杀兼连击追弹',
    skill: {
      id: 'cinder_pierce',
      name: '炽铁突刺',
      description: '狙击同层单个强敌',
      kind: 'single_snipe',
      damageMult: 2.75,
      staggerFraction: 0.85,
      forceBreak: true,
      bonusCombo: 4,
    },
    passive: {
      id: 'cinder_combo_bolt',
      name: '余火追弹',
      shortLabel: '追击',
      description: '每12连击射1枚追踪弹',
      kind: 'combo_bolt',
      baseValue: 0.51,
      perLevelValue: 0.04,
      triggerEvery: 12,
    },
  },
  magma_beetle: {
    id: 'magma_beetle',
    name: '熔岩甲虫',
    element: 'fire',
    rarity: 'rare',
    baseAtk: 18,
    maxEnergy: 192,
    capturable: true,
    baseCaptureRate: 0.36,
    color: '#d97736',
    accentColor: '#ffd166',
    shape: 'turtle',
    spritePath: 'assets/creatures/magma_beetle.webp',
    tagline: '背负熔金锻甲的独角甲虫，震滞控场兼弹珠重击',
    skill: {
      id: 'magma_tremor',
      name: '熔铁震滞',
      description: '冲击同层，冻结蓄力2秒',
      kind: 'freeze_control',
      damageMult: 2.1,
      staggerFraction: 0.65,
      forceBreak: true,
      bonusCombo: 3,
    },
    passive: {
      id: 'magma_break_power',
      name: '熔甲重击',
      shortLabel: '重击',
      description: '弹珠直撞伤害+20%',
      kind: 'break_power',
      baseValue: 0.2,
      perLevelValue: 0.05,
    },
  },

  // ================= WATER (6 collectible) =================
  bubble_otter: {
    id: 'bubble_otter',
    name: '泡泡獭',
    element: 'water',
    rarity: 'starter',
    baseAtk: 15,
    maxEnergy: 186,
    capturable: true,
    baseCaptureRate: 0.45,
    color: '#6ec8ff',
    accentColor: '#dff7ff',
    shape: 'otter',
    spritePath: 'assets/creatures/bubble_otter.webp',
    evolvesTo: 'wave_otter',
    tagline: '稳健控场队长，寒泡冻结敌方蓄力',
    skill: {
      id: 'bubble_freeze',
      name: '寒泡冰封',
      description: '冲击同层，冻结蓄力2秒',
      kind: 'freeze_control',
      damageMult: 1.75,
      staggerFraction: 0.45,
      forceBreak: false,
      bonusCombo: 2,
    },
    passive: {
      id: 'bubble_heart_sustain',
      name: '暖心泡泡',
      shortLabel: '回心',
      description: '每过一台回复+0.5心',
      kind: 'heart_sustain',
      baseValue: 5,
      perLevelValue: 5,
    },
  },
  wave_otter: {
    id: 'wave_otter',
    name: '浪花獭',
    element: 'water',
    rarity: 'starter',
    baseAtk: 19,
    maxEnergy: 188,
    capturable: false,
    baseCaptureRate: 0,
    color: '#4ab6ff',
    accentColor: '#e8fbff',
    shape: 'otter',
    spritePath: 'assets/creatures/wave_otter.webp',
    evolvedFrom: 'bubble_otter',
    tagline: '泡泡獭进化终阶，卷起寒潮封锁敌方攻势',
    skill: {
      id: 'tidal_freeze_wave',
      name: '浪花冰潮',
      description: '冲击同层，冻结蓄力2秒',
      kind: 'freeze_control',
      damageMult: 2.15,
      staggerFraction: 0.55,
      forceBreak: false,
      bonusCombo: 3,
    },
    passive: {
      id: 'wave_heart_sustain',
      name: '潮汐回心',
      shortLabel: '回心',
      description: '每过一台回复+0.5心',
      kind: 'heart_sustain',
      baseValue: 5,
      perLevelValue: 5,
    },
  },
  slime_drop: {
    id: 'slime_drop',
    name: '水滴史莱姆',
    element: 'water',
    rarity: 'common',
    baseAtk: 14,
    maxEnergy: 202,
    capturable: true,
    baseCaptureRate: 0.45,
    color: '#5eb8ff',
    accentColor: '#e0f7ff',
    shape: 'slime',
    spritePath: 'assets/creatures/slime_drop.webp',
    evolvesTo: 'pearl_spirit',
    tagline: '圆滚滚的清凉水珠，轻盈控场稳步前行',
    skill: {
      id: 'dew_splash',
      name: '水珠飞溅',
      description: '冲击同层，冻结蓄力2秒',
      kind: 'freeze_control',
      damageMult: 1.65,
      staggerFraction: 0.4,
      forceBreak: false,
      bonusCombo: 2,
    },
    passive: {
      id: 'dew_heart_sustain',
      name: '清露回心',
      shortLabel: '回心',
      description: '每过一台回复+0.5心',
      kind: 'heart_sustain',
      baseValue: 5,
      perLevelValue: 5,
    },
  },
  pearl_spirit: {
    id: 'pearl_spirit',
    name: '珍珠海灵',
    element: 'water',
    rarity: 'common',
    baseAtk: 18,
    maxEnergy: 188,
    capturable: false,
    baseCaptureRate: 0,
    color: '#6ce2f0',
    accentColor: '#fff5fb',
    shape: 'slime',
    spritePath: 'assets/creatures/pearl_spirit.webp',
    evolvedFrom: 'slime_drop',
    tagline: '水滴史莱姆进化终阶，冰潮清辉稳控同层',
    skill: {
      id: 'pearl_tide',
      name: '珍珠潮汐歌',
      description: '冲击同层，冻结蓄力2秒',
      kind: 'freeze_control',
      damageMult: 2.08,
      staggerFraction: 0.5,
      forceBreak: false,
      bonusCombo: 3,
    },
    passive: {
      id: 'pearl_heart_sustain',
      name: '珍珠回心',
      shortLabel: '回心',
      description: '每过一台回复+0.5心',
      kind: 'heart_sustain',
      baseValue: 5,
      perLevelValue: 5,
    },
  },
  snowball_penguin: {
    id: 'snowball_penguin',
    name: '雪团企鹅',
    element: 'water',
    rarity: 'rare',
    baseAtk: 18,
    maxEnergy: 188,
    capturable: true,
    baseCaptureRate: 0.32,
    color: '#84d0ff',
    accentColor: '#ffffff',
    shape: 'penguin',
    spritePath: 'assets/creatures/snowball_penguin.webp',
    tagline: '稀有单形态冰滑企鹅，冻结蓄力兼强力直撞',
    skill: {
      id: 'frost_slide',
      name: '雪团滑行冲',
      description: '冲击同层，冻结蓄力2秒',
      kind: 'freeze_control',
      damageMult: 2.05,
      staggerFraction: 0.65,
      forceBreak: true,
      bonusCombo: 3,
    },
    passive: {
      id: 'frost_break_power',
      name: '寒冰重击',
      shortLabel: '重击',
      description: '弹珠直撞伤害+20%',
      kind: 'break_power',
      baseValue: 0.2,
      perLevelValue: 0.05,
    },
  },
  gem_turtle_baby: {
    id: 'gem_turtle_baby',
    name: '晶晶龟',
    element: 'water',
    rarity: 'boss_baby',
    baseAtk: 20,
    maxEnergy: 182,
    capturable: false,
    baseCaptureRate: 0,
    color: '#5ecbff',
    accentColor: '#ffbae6',
    shape: 'turtle',
    spritePath: 'assets/creatures/gem_turtle_baby.webp',
    tagline: '第 2 台首通赠礼，背着糖果水晶的萌龟幼体',
    skill: {
      id: 'crystal_aegis',
      name: '晶壳折射波',
      description: '冲击同层，冻结蓄力2秒',
      kind: 'freeze_control',
      damageMult: 2.45,
      staggerFraction: 0.65,
      forceBreak: false,
      bonusCombo: 3,
    },
    passive: {
      id: 'crystal_break_power',
      name: '晶壳重击',
      shortLabel: '重击',
      description: '弹珠直撞伤害+20%',
      kind: 'break_power',
      baseValue: 0.2,
      perLevelValue: 0.05,
    },
  },

  // ================= LEAF (6 collectible) =================
  leaf_hedgehog: {
    id: 'leaf_hedgehog',
    name: '嫩叶刺猬',
    element: 'leaf',
    rarity: 'starter',
    baseAtk: 15,
    maxEnergy: 186,
    capturable: true,
    baseCaptureRate: 0.45,
    color: '#5bd1a4',
    accentColor: '#e5ffcf',
    shape: 'hedgehog',
    spritePath: 'assets/creatures/leaf_hedgehog.webp',
    evolvesTo: 'crown_hedgehog',
    tagline: '精准狙击专家，荆棘连弹直接击晕强敌',
    skill: {
      id: 'thorn_volley',
      name: '荆棘连弹',
      description: '狙击同层单个强敌',
      kind: 'single_snipe',
      damageMult: 2.65,
      staggerFraction: 0.85,
      forceBreak: true,
      bonusCombo: 4,
    },
    passive: {
      id: 'leaf_break_power',
      name: '锐刺重击',
      shortLabel: '重击',
      description: '弹珠直撞伤害+20%',
      kind: 'break_power',
      baseValue: 0.2,
      perLevelValue: 0.05,
    },
  },
  crown_hedgehog: {
    id: 'crown_hedgehog',
    name: '花冠刺猬',
    element: 'leaf',
    rarity: 'starter',
    baseAtk: 19,
    maxEnergy: 188,
    capturable: false,
    baseCaptureRate: 0,
    color: '#4ec992',
    accentColor: '#ffcfdf',
    shape: 'hedgehog',
    spritePath: 'assets/creatures/crown_hedgehog.webp',
    evolvedFrom: 'leaf_hedgehog',
    tagline: '嫩叶刺猬进化终阶，花瓣荆棘精准狙击强敌',
    skill: {
      id: 'blossom_quill_storm',
      name: '花冠飞针雨',
      description: '狙击同层单个强敌',
      kind: 'single_snipe',
      damageMult: 3.15,
      staggerFraction: 0.9,
      forceBreak: true,
      bonusCombo: 5,
    },
    passive: {
      id: 'crown_break_power',
      name: '花冠重击',
      shortLabel: '重击',
      description: '弹珠直撞伤害+20%',
      kind: 'break_power',
      baseValue: 0.2,
      perLevelValue: 0.05,
    },
  },
  shroom_calf: {
    id: 'shroom_calf',
    name: '蘑菇小象',
    element: 'leaf',
    rarity: 'common',
    baseAtk: 15,
    maxEnergy: 208,
    capturable: true,
    baseCaptureRate: 0.45,
    color: '#73d49b',
    accentColor: '#ff968a',
    shape: 'shroom',
    spritePath: 'assets/creatures/shroom_calf.webp',
    evolvesTo: 'umbrella_elephant',
    tagline: '头顶圆伞的小象，重踏狙击兼连击追弹',
    skill: {
      id: 'spore_stomp',
      name: '菌伞震地',
      description: '狙击同层单个强敌',
      kind: 'single_snipe',
      damageMult: 2.55,
      staggerFraction: 0.8,
      forceBreak: true,
      bonusCombo: 3,
    },
    passive: {
      id: 'shroom_combo_bolt',
      name: '菌伞追弹',
      shortLabel: '追击',
      description: '每12连击射1枚追踪弹',
      kind: 'combo_bolt',
      baseValue: 0.49,
      perLevelValue: 0.04,
      triggerEvery: 12,
    },
  },
  umbrella_elephant: {
    id: 'umbrella_elephant',
    name: '菌伞大象',
    element: 'leaf',
    rarity: 'common',
    baseAtk: 19,
    maxEnergy: 196,
    capturable: false,
    baseCaptureRate: 0,
    color: '#5ec189',
    accentColor: '#ff8273',
    shape: 'shroom',
    spritePath: 'assets/creatures/umbrella_elephant.webp',
    evolvedFrom: 'shroom_calf',
    tagline: '蘑菇小象进化终阶，巨型菌伞重踏破阵',
    skill: {
      id: 'canopy_quake',
      name: '巨伞大震击',
      description: '狙击同层单个强敌',
      kind: 'single_snipe',
      damageMult: 3.05,
      staggerFraction: 0.85,
      forceBreak: true,
      bonusCombo: 4,
    },
    passive: {
      id: 'umbrella_combo_bolt',
      name: '巨伞追弹',
      shortLabel: '追击',
      description: '每12连击射1枚追踪弹',
      kind: 'combo_bolt',
      baseValue: 0.53,
      perLevelValue: 0.04,
      triggerEvery: 12,
    },
  },
  clover_cat: {
    id: 'clover_cat',
    name: '三叶草猫',
    element: 'leaf',
    rarity: 'rare',
    baseAtk: 18,
    maxEnergy: 196,
    capturable: true,
    baseCaptureRate: 0.32,
    color: '#46c792',
    accentColor: '#fff5b8',
    shape: 'cat',
    spritePath: 'assets/creatures/clover_cat.webp',
    tagline: '稀有单形态幸运猫，疾爪狙击兼加速充能',
    skill: {
      id: 'lucky_claw',
      name: '幸运草连爪',
      description: '狙击同层单个强敌',
      kind: 'single_snipe',
      damageMult: 2.85,
      staggerFraction: 0.85,
      forceBreak: true,
      bonusCombo: 5,
    },
    passive: {
      id: 'clover_ult_charge',
      name: '四叶充能',
      shortLabel: '充能',
      description: '必杀充能效率+15%',
      kind: 'ult_charge_boost',
      baseValue: 0.15,
      perLevelValue: 0.05,
    },
  },
  shroom_baby: {
    id: 'shroom_baby',
    name: '小菇宝',
    element: 'leaf',
    rarity: 'boss_baby',
    baseAtk: 19,
    maxEnergy: 180,
    capturable: false,
    baseCaptureRate: 0,
    color: '#5bd1a4',
    accentColor: '#ffbe55',
    shape: 'shroom',
    spritePath: 'assets/creatures/shroom_baby.webp',
    tagline: '第 1 台首通赠礼，软糯的大菇王幼体',
    skill: {
      id: 'royal_spore',
      name: '菇王孢子雨',
      description: '冲击同层，冻结蓄力2秒',
      kind: 'freeze_control',
      damageMult: 2.4,
      staggerFraction: 0.65,
      forceBreak: false,
      bonusCombo: 4,
    },
    passive: {
      id: 'shroom_baby_break_power',
      name: '孢子重击',
      shortLabel: '重击',
      description: '弹珠直撞伤害+20%',
      kind: 'break_power',
      baseValue: 0.2,
      perLevelValue: 0.05,
    },
  },

  // ================= STAR (4 collectible) =================
  stardust_hamster: {
    id: 'stardust_hamster',
    name: '星尘仓鼠',
    element: 'star',
    rarity: 'common',
    baseAtk: 14,
    maxEnergy: 185,
    capturable: true,
    baseCaptureRate: 0.45,
    color: '#ffbe55',
    accentColor: '#fff4c7',
    shape: 'hamster',
    spritePath: 'assets/creatures/stardust_hamster.webp',
    evolvesTo: 'galaxy_hamster',
    tagline: '星光系小太阳，入队令队长充能更快',
    skill: {
      id: 'star_cheer',
      name: '星尘应援',
      description: '冲击同层全体敌人',
      kind: 'deck_aoe',
      damageMult: 1.95,
      staggerFraction: 0.5,
      forceBreak: false,
      bonusCombo: 4,
    },
    passive: {
      id: 'stardust_ult_charge',
      name: '星尘充能',
      shortLabel: '充能',
      description: '必杀充能效率+15%',
      kind: 'ult_charge_boost',
      baseValue: 0.15,
      perLevelValue: 0.05,
    },
  },
  galaxy_hamster: {
    id: 'galaxy_hamster',
    name: '银河仓鼠',
    element: 'star',
    rarity: 'common',
    baseAtk: 18,
    maxEnergy: 180,
    capturable: false,
    baseCaptureRate: 0,
    color: '#cfa3ff',
    accentColor: '#ffdf78',
    shape: 'hamster',
    spritePath: 'assets/creatures/galaxy_hamster.webp',
    evolvedFrom: 'stardust_hamster',
    tagline: '星尘仓鼠进化终阶，披着星海披风的充能大师',
    skill: {
      id: 'galaxy_encore',
      name: '银河星轨舞',
      description: '冲击同层全体敌人',
      kind: 'deck_aoe',
      damageMult: 2.45,
      staggerFraction: 0.6,
      forceBreak: false,
      bonusCombo: 5,
    },
    passive: {
      id: 'galaxy_ult_charge',
      name: '星海充能',
      shortLabel: '充能',
      description: '必杀充能效率+15%',
      kind: 'ult_charge_boost',
      baseValue: 0.15,
      perLevelValue: 0.05,
    },
  },
  cotton_sheep: {
    id: 'cotton_sheep',
    name: '棉花云羊',
    element: 'star',
    rarity: 'rare',
    baseAtk: 18,
    maxEnergy: 185,
    capturable: true,
    baseCaptureRate: 0.32,
    color: '#e5d4ff',
    accentColor: '#ffe799',
    shape: 'sheep',
    spritePath: 'assets/creatures/cotton_sheep.webp',
    tagline: '稀有单形态星云小羊，催眠冻场兼过台回心',
    skill: {
      id: 'cloud_lullaby',
      name: '软云摇篮曲',
      description: '冲击同层，冻结蓄力2秒',
      kind: 'freeze_control',
      damageMult: 2.0,
      staggerFraction: 0.5,
      forceBreak: false,
      bonusCombo: 3,
    },
    passive: {
      id: 'cotton_heart_sustain',
      name: '柔云回心',
      shortLabel: '回心',
      description: '每过一台回复+0.5心',
      kind: 'heart_sustain',
      baseValue: 5,
      perLevelValue: 5,
    },
  },
  sleepy_dragon_baby: {
    id: 'sleepy_dragon_baby',
    name: '眠眠龙',
    element: 'star',
    rarity: 'boss_baby',
    baseAtk: 21,
    maxEnergy: 180,
    capturable: false,
    baseCaptureRate: 0,
    color: '#9f95ff',
    accentColor: '#ffdf78',
    shape: 'dragon',
    spritePath: 'assets/creatures/sleepy_dragon_baby.webp',
    tagline: '第 3 台首通赠礼，爱打盹的星月幼龙',
    skill: {
      id: 'starlight_meteor_nap',
      name: '星月流星梦',
      description: '狙击同层单个强敌',
      kind: 'single_snipe',
      damageMult: 3.3,
      staggerFraction: 0.9,
      forceBreak: true,
      bonusCombo: 4,
    },
    passive: {
      id: 'sleepy_ult_charge',
      name: '星月充能',
      shortLabel: '充能',
      description: '必杀充能效率+15%',
      kind: 'ult_charge_boost',
      baseValue: 0.15,
      perLevelValue: 0.05,
    },
  },

  // ================= 4 FLOOR BOSSES (non-collectible) =================
  boss_shroom_king: {
    id: 'boss_shroom_king',
    name: '呆萌大菇王',
    element: 'leaf',
    rarity: 'boss',
    baseAtk: 20,
    maxEnergy: 190,
    capturable: false,
    baseCaptureRate: 0,
    color: '#49b884',
    accentColor: '#ff7b6b',
    shape: 'boss_shroom',
    spritePath: 'assets/creatures/boss_shroom_king.webp',
    tagline: '荧光蘑菇林窟的守护领主，会召唤小孢子怪',
    skill: {
      id: 'boss_noop',
      name: '孢子召唤',
      description: '狙击同层单个强敌',
      kind: 'single_snipe',
      damageMult: 1,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
    passive: {
      id: 'boss_shroom_passive',
      name: '领主追弹',
      shortLabel: '追击',
      description: '每12连击射1枚追踪弹',
      kind: 'combo_bolt',
      baseValue: 0.51,
      perLevelValue: 0.04,
      triggerEvery: 12,
    },
  },
  boss_gem_tortoise: {
    id: 'boss_gem_tortoise',
    name: '宝石甲壳龟',
    element: 'water',
    rarity: 'boss',
    baseAtk: 24,
    maxEnergy: 190,
    capturable: false,
    baseCaptureRate: 0,
    color: '#5ec8f2',
    accentColor: '#ffb7e4',
    shape: 'boss_turtle',
    spritePath: 'assets/creatures/boss_gem_tortoise.webp',
    tagline: '糖果水晶矿洞的晶甲领主，会召唤水晶小甲虫',
    skill: {
      id: 'boss_gem_noop',
      name: '晶壳召唤',
      description: '冲击同层，冻结蓄力2秒',
      kind: 'freeze_control',
      damageMult: 1,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
    passive: {
      id: 'boss_gem_passive',
      name: '领主重击',
      shortLabel: '重击',
      description: '弹珠直撞伤害+20%',
      kind: 'break_power',
      baseValue: 0.2,
      perLevelValue: 0.05,
    },
  },
  boss_star_dragon: {
    id: 'boss_star_dragon',
    name: '瞌睡星月龙',
    element: 'star',
    rarity: 'boss',
    baseAtk: 28,
    maxEnergy: 190,
    capturable: false,
    baseCaptureRate: 0,
    color: '#9c8bff',
    accentColor: '#ffdf75',
    shape: 'boss_dragon',
    spritePath: 'assets/creatures/boss_star_dragon.webp',
    tagline: '星光古堡遗迹的星月领主，会召唤星尘小精灵',
    skill: {
      id: 'boss_star_noop',
      name: '星尘召唤',
      description: '冲击同层全体敌人',
      kind: 'deck_aoe',
      damageMult: 1,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
    passive: {
      id: 'boss_star_passive',
      name: '领主充能',
      shortLabel: '充能',
      description: '必杀充能效率+15%',
      kind: 'ult_charge_boost',
      baseValue: 0.15,
      perLevelValue: 0.05,
    },
  },
  boss_magma_smith: {
    id: 'boss_magma_smith',
    name: '熔核铁匠王',
    element: 'fire',
    rarity: 'boss',
    baseAtk: 32,
    maxEnergy: 190,
    capturable: false,
    baseCaptureRate: 0,
    color: '#ff6b35',
    accentColor: '#ffd166',
    shape: 'boss_dragon',
    spritePath: 'assets/creatures/boss_magma_smith.webp',
    tagline: '熔岩锻炉的终局铁匠领主，会召唤火星铁偶',
    skill: {
      id: 'boss_magma_noop',
      name: '锻炉召唤',
      description: '冲击同层全体敌人',
      kind: 'deck_aoe',
      damageMult: 1,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
    passive: {
      id: 'boss_magma_passive',
      name: '熔核重击',
      shortLabel: '重击',
      description: '弹珠直撞伤害+20%',
      kind: 'break_power',
      baseValue: 0.2,
      perLevelValue: 0.05,
    },
  },

  // ================= BOSS SUMMONS (non-collectible) =================
  summon_sporeling: {
    id: 'summon_sporeling',
    name: '小孢子怪',
    element: 'leaf',
    rarity: 'summon',
    baseAtk: 10,
    maxEnergy: 190,
    capturable: false,
    baseCaptureRate: 0,
    color: '#8ee09c',
    accentColor: '#fff8ec',
    shape: 'sporeling',
    spritePath: 'assets/creatures/summon_sporeling.webp',
    tagline: '大菇王召唤的调皮小孢子（不可捕获）',
    skill: {
      id: 'summon_noop',
      name: '孢子撞击',
      description: '狙击同层单个强敌',
      kind: 'single_snipe',
      damageMult: 1,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
    passive: {
      id: 'summon_sporeling_passive',
      name: '微光重击',
      shortLabel: '重击',
      description: '弹珠直撞伤害+20%',
      kind: 'break_power',
      baseValue: 0.2,
      perLevelValue: 0.05,
    },
  },
  summon_crystal_mite: {
    id: 'summon_crystal_mite',
    name: '水晶小甲虫',
    element: 'water',
    rarity: 'summon',
    baseAtk: 12,
    maxEnergy: 190,
    capturable: false,
    baseCaptureRate: 0,
    color: '#73d9f5',
    accentColor: '#e8fbff',
    shape: 'mite',
    spritePath: 'assets/creatures/summon_crystal_mite.webp',
    tagline: '宝石甲壳龟召唤的晶石甲虫（不可捕获）',
    skill: {
      id: 'summon_mite_noop',
      name: '晶壳突刺',
      description: '冲击同层，冻结蓄力2秒',
      kind: 'freeze_control',
      damageMult: 1,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
    passive: {
      id: 'summon_mite_passive',
      name: '晶壳回心',
      shortLabel: '回心',
      description: '每过一台回复+0.5心',
      kind: 'heart_sustain',
      baseValue: 5,
      perLevelValue: 5,
    },
  },
  summon_star_wisp: {
    id: 'summon_star_wisp',
    name: '星尘小精灵',
    element: 'star',
    rarity: 'summon',
    baseAtk: 14,
    maxEnergy: 190,
    capturable: false,
    baseCaptureRate: 0,
    color: '#c9b3ff',
    accentColor: '#fff4c7',
    shape: 'wisp',
    spritePath: 'assets/creatures/summon_star_wisp.webp',
    tagline: '瞌睡星月龙召唤的调皮星光灵（不可捕获）',
    skill: {
      id: 'summon_wisp_noop',
      name: '星芒闪烁',
      description: '冲击同层全体敌人',
      kind: 'deck_aoe',
      damageMult: 1,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
    passive: {
      id: 'summon_wisp_passive',
      name: '星屑充能',
      shortLabel: '充能',
      description: '必杀充能效率+15%',
      kind: 'ult_charge_boost',
      baseValue: 0.15,
      perLevelValue: 0.05,
    },
  },
  summon_ember_golem: {
    id: 'summon_ember_golem',
    name: '火星铁偶',
    element: 'fire',
    rarity: 'summon',
    baseAtk: 15,
    maxEnergy: 190,
    capturable: false,
    baseCaptureRate: 0,
    color: '#ff8c2e',
    accentColor: '#ffd166',
    shape: 'dragon',
    spritePath: 'assets/creatures/summon_ember_golem.webp',
    tagline: '熔核铁匠王锻造的炙热火星铁偶（不可捕获）',
    skill: {
      id: 'summon_ember_golem_noop',
      name: '火星冲撞',
      description: '冲击同层全体敌人',
      kind: 'deck_aoe',
      damageMult: 1,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
    passive: {
      id: 'summon_ember_golem_passive',
      name: '余烬追弹',
      shortLabel: '追击',
      description: '每12连击射1枚追踪弹',
      kind: 'combo_bolt',
      baseValue: 0.48,
      perLevelValue: 0.04,
      triggerEvery: 12,
    },
  },

  // ================= TABLE 5 SECRET FINAL BOSS & SUMMONS (non-collectible) =================
  boss_clockwork_lord: {
    id: 'boss_clockwork_lord',
    name: '时骸钟楼领主',
    element: 'star',
    rarity: 'boss',
    baseAtk: 36,
    maxEnergy: 200,
    capturable: false,
    baseCaptureRate: 0,
    color: '#a879e6',
    accentColor: '#d6b26e',
    shape: 'boss_dragon',
    spritePath: 'assets/creatures/boss_clockwork_lord.webp',
    tagline: '幽影钟楼的三阶段隐藏真首领，掌控铜钟封印与午夜破晓',
    skill: {
      id: 'boss_clockwork_noop',
      name: '午夜钟鸣',
      description: '冲击同层全体敌人',
      kind: 'deck_aoe',
      damageMult: 1,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
    passive: {
      id: 'boss_clockwork_passive',
      name: '时骸重击',
      shortLabel: '重击',
      description: '弹珠直撞伤害+20%',
      kind: 'break_power',
      baseValue: 0.2,
      perLevelValue: 0.05,
    },
  },
  summon_belfry_anchor: {
    id: 'summon_belfry_anchor',
    name: '钟锚晶柱',
    element: 'star',
    rarity: 'summon',
    baseAtk: 14,
    maxEnergy: 190,
    capturable: false,
    baseCaptureRate: 0,
    color: '#8c96b2',
    accentColor: '#d6b26e',
    shape: 'mite',
    spritePath: 'assets/creatures/summon_belfry_anchor.webp',
    tagline: '维系一阶段铜钟减伤护甲的下层晶柱（不可捕获）',
    skill: {
      id: 'summon_belfry_anchor_noop',
      name: '钟锚震荡',
      description: '狙击同层单个强敌',
      kind: 'single_snipe',
      damageMult: 1,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
    passive: {
      id: 'summon_belfry_anchor_passive',
      name: '锚定重击',
      shortLabel: '重击',
      description: '弹珠直撞伤害+20%',
      kind: 'break_power',
      baseValue: 0.2,
      perLevelValue: 0.05,
    },
  },
  summon_belfry_guard: {
    id: 'summon_belfry_guard',
    name: '钟楼暗影卫',
    element: 'star',
    rarity: 'summon',
    baseAtk: 16,
    maxEnergy: 190,
    capturable: false,
    baseCaptureRate: 0,
    color: '#6b5b95',
    accentColor: '#d6b26e',
    shape: 'dragon',
    spritePath: 'assets/creatures/summon_belfry_guard.webp',
    tagline: '二阶段下层护卫，守护钟楼底层防线（不可捕获）',
    skill: {
      id: 'summon_belfry_guard_noop',
      name: '暗影斩击',
      description: '冲击同层全体敌人',
      kind: 'deck_aoe',
      damageMult: 1,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
    passive: {
      id: 'summon_belfry_guard_passive',
      name: '暗影充能',
      shortLabel: '充能',
      description: '必杀充能效率+15%',
      kind: 'ult_charge_boost',
      baseValue: 0.15,
      perLevelValue: 0.05,
    },
  },
  summon_clockwork_doll: {
    id: 'summon_clockwork_doll',
    name: '发条铁偶',
    element: 'star',
    rarity: 'summon',
    baseAtk: 14,
    maxEnergy: 190,
    capturable: false,
    baseCaptureRate: 0,
    color: '#8c96b2',
    accentColor: '#a879e6',
    shape: 'dragon',
    spritePath: 'assets/creatures/summon_clockwork_doll.webp',
    tagline: '二阶段周期补刷的发条齿轮偶（不可捕获）',
    skill: {
      id: 'summon_clockwork_doll_noop',
      name: '发条冲锋',
      description: '狙击同层单个强敌',
      kind: 'single_snipe',
      damageMult: 1,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
    passive: {
      id: 'summon_clockwork_doll_passive',
      name: '齿轮追弹',
      shortLabel: '追击',
      description: '每12连击射1枚追踪弹',
      kind: 'combo_bolt',
      baseValue: 0.48,
      perLevelValue: 0.04,
      triggerEvery: 12,
    },
  },
  summon_shadow_shard: {
    id: 'summon_shadow_shard',
    name: '暗影残片',
    element: 'star',
    rarity: 'summon',
    baseAtk: 12,
    maxEnergy: 190,
    capturable: false,
    baseCaptureRate: 0,
    color: '#9b72cf',
    accentColor: '#e0d2ff',
    shape: 'wisp',
    spritePath: 'assets/creatures/summon_shadow_shard.webp',
    tagline: '三阶段周期游荡在下层的低血幽影残片（不可捕获）',
    skill: {
      id: 'summon_shadow_shard_noop',
      name: '幽影闪击',
      description: '狙击同层单个强敌',
      kind: 'single_snipe',
      damageMult: 1,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
    passive: {
      id: 'summon_shadow_shard_passive',
      name: '残片充能',
      shortLabel: '充能',
      description: '必杀充能效率+15%',
      kind: 'ult_charge_boost',
      baseValue: 0.15,
      perLevelValue: 0.05,
    },
  },

  // ================= 3 STAGE-2 CHEST MIMICS (non-collectible) =================
  chest_stardust: {
    id: 'chest_stardust',
    name: '星尘宝箱怪',
    element: 'star',
    rarity: 'chest',
    baseAtk: 10,
    maxEnergy: 190,
    capturable: false,
    baseCaptureRate: 0,
    color: '#ffbe55',
    accentColor: '#fff8ec',
    shape: 'chest',
    spritePath: 'assets/creatures/chest_stardust.webp',
    tagline: '荧光蘑菇林窟的调皮宝箱怪，击破可获得星币并触发双球连发',
    skill: {
      id: 'chest_stardust_noop',
      name: '星尘金币雨',
      description: '冲击同层全体敌人',
      kind: 'deck_aoe',
      damageMult: 1,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
    passive: {
      id: 'chest_stardust_passive',
      name: '宝箱充能',
      shortLabel: '充能',
      description: '必杀充能效率+15%',
      kind: 'ult_charge_boost',
      baseValue: 0.15,
      perLevelValue: 0.05,
    },
  },
  chest_crystal: {
    id: 'chest_crystal',
    name: '水晶宝箱怪',
    element: 'star',
    rarity: 'chest',
    baseAtk: 12,
    maxEnergy: 190,
    capturable: false,
    baseCaptureRate: 0,
    color: '#6ec8ff',
    accentColor: '#fff8ec',
    shape: 'chest',
    spritePath: 'assets/creatures/chest_crystal.webp',
    tagline: '糖果水晶矿洞的晶石宝箱怪，击破可获得星币并触发双球连发',
    skill: {
      id: 'chest_crystal_noop',
      name: '晶糖宝藏爆',
      description: '冲击同层全体敌人',
      kind: 'deck_aoe',
      damageMult: 1,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
    passive: {
      id: 'chest_crystal_passive',
      name: '晶石回心',
      shortLabel: '回心',
      description: '每过一台回复+0.5心',
      kind: 'heart_sustain',
      baseValue: 5,
      perLevelValue: 5,
    },
  },
  chest_starlight: {
    id: 'chest_starlight',
    name: '星辉宝箱怪',
    element: 'star',
    rarity: 'chest',
    baseAtk: 14,
    maxEnergy: 190,
    capturable: false,
    baseCaptureRate: 0,
    color: '#b58cff',
    accentColor: '#fff4c7',
    shape: 'chest',
    spritePath: 'assets/creatures/chest_starlight.webp',
    tagline: '星光古堡遗迹的星月宝箱怪，击破可获得星币并触发双球连发',
    skill: {
      id: 'chest_starlight_noop',
      name: '星辉宝库启',
      description: '冲击同层全体敌人',
      kind: 'deck_aoe',
      damageMult: 1,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
    passive: {
      id: 'chest_starlight_passive',
      name: '星辉充能',
      shortLabel: '充能',
      description: '必杀充能效率+15%',
      kind: 'ult_charge_boost',
      baseValue: 0.15,
      perLevelValue: 0.05,
    },
  },
};

/** Ordered 23 collectible Pokedex IDs grouped by element (Fire 7, Water 6, Leaf 6, Star 4). */
export const COLLECTIBLE_CREATURE_IDS: readonly string[] = [
  'ember_fox',
  'flame_tail_fox',
  'coal_dragon',
  'lava_mochi_dragon',
  'lantern_wisp',
  'cinder_ferret',
  'magma_beetle',
  'bubble_otter',
  'wave_otter',
  'slime_drop',
  'pearl_spirit',
  'snowball_penguin',
  'gem_turtle_baby',
  'leaf_hedgehog',
  'crown_hedgehog',
  'shroom_calf',
  'umbrella_elephant',
  'clover_cat',
  'shroom_baby',
  'stardust_hamster',
  'galaxy_hamster',
  'cotton_sheep',
  'sleepy_dragon_baby',
];

export const ALL_SPRITE_CREATURE_IDS: readonly string[] = Object.keys(CREATURES);

export const EGG_COMMON_POOL = [
  'ember_fox',
  'bubble_otter',
  'leaf_hedgehog',
  'slime_drop',
  'shroom_calf',
  'coal_dragon',
  'stardust_hamster',
] as const;

export const EGG_RARE_POOL = [
  'clover_cat',
  'lantern_wisp',
  'snowball_penguin',
  'cotton_sheep',
  'cinder_ferret',
  'magma_beetle',
] as const;

export const FLOOR1_EGG_POOL = [...EGG_COMMON_POOL, ...EGG_RARE_POOL] as const;

export function getCreature(id: string): CreatureConfig {
  return CREATURES[id] ?? CREATURES.ember_fox!;
}

export function isFinalFormCreature(id: string): boolean {
  const c = getCreature(id);
  return c.rarity !== 'boss' && c.rarity !== 'summon' && c.rarity !== 'chest' && !c.evolvesTo;
}

export function getCreatureStarLevel(
  creatureStars: Readonly<Record<string, number>> | undefined,
  creatureId: string,
): number {
  const raw = creatureStars?.[creatureId] ?? 1;
  return Math.max(1, Math.min(MAX_CREATURE_STARS, Math.floor(raw)));
}

export function getStarAtkMultiplier(stars: number): number {
  const clamped = Math.max(1, Math.min(MAX_CREATURE_STARS, Math.floor(stars)));
  return 1 + (clamped - 1) * STAR_ATK_BONUS_PER_STAR;
}

export function getStarSkillMultiplier(stars: number): number {
  const clamped = Math.max(1, Math.min(MAX_CREATURE_STARS, Math.floor(stars)));
  return 1 + (clamped - 1) * STAR_SKILL_BONUS_PER_STAR;
}

export function getStarUpCandyCost(currentStars: number): number | null {
  if (currentStars < 1 || currentStars >= MAX_CREATURE_STARS) return null;
  return STAR_UP_CANDY_COSTS[currentStars - 1] ?? null;
}

/**
 * Total candies usable for evolving or starring up a creature (combines pre-evolved & evolved line candies).
 */
export function getLineCandyCount(
  candies: Readonly<Record<string, number>>,
  creatureId: string,
): number {
  const c = getCreature(creatureId);
  let total = candies[creatureId] ?? 0;
  if (c.evolvedFrom) {
    total += candies[c.evolvedFrom] ?? 0;
  }
  return total;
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
 * Computes weighted squad base attack including creature star bonuses and camp wax multiplier:
 * 1 pet = 100%, 2 pets = 65% / 35%, 3 pets = 50% / 25% / 25%.
 */
export function computeSquadWeightedAtk(
  squadIds: readonly string[],
  waxMultiplier = 1,
  creatureStars?: Readonly<Record<string, number>>,
): number {
  const valid = squadIds.slice(0, 3).map((id) => {
    const c = getCreature(id);
    const starMult = getStarAtkMultiplier(getCreatureStarLevel(creatureStars, id));
    return c.baseAtk * starMult;
  });
  if (valid.length === 0) return Math.round(15 * waxMultiplier);
  if (valid.length === 1) return valid[0]! * waxMultiplier;
  if (valid.length === 2) {
    return (valid[0]! * 0.65 + valid[1]! * 0.35) * waxMultiplier;
  }
  return (valid[0]! * 0.5 + valid[1]! * 0.25 + valid[2]! * 0.25) * waxMultiplier;
}

/**
 * Returns true if any squad member has the Star element (+20% leader energy charge).
 */
export function hasStarElementBonus(squadIds: readonly string[]): boolean {
  return squadIds.some((id) => getCreature(id).element === 'star');
}

export function getScaledSkillPowerMult(baseMult: number, skillLevel: number, stars = 1): number {
  const clamped = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(skillLevel)));
  return baseMult * (1 + (clamped - 1) * SKILL_POWER_PER_LEVEL) * getStarSkillMultiplier(stars);
}

export function getScaledSkillEnergyCost(baseMaxEnergy: number, skillLevel: number): number {
  const clamped = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(skillLevel)));
  return Math.max(
    170,
    Math.round(baseMaxEnergy * (1 - (clamped - 1) * SKILL_COST_REDUCTION_PER_LEVEL)),
  );
}

/**
 * Returns freeze duration (seconds) for `freeze_control` ultimates across Lv.1..4 (2.0 / 2.3 / 2.6 / 3.0s).
 */
export function getScaledSkillFreezeDuration(
  skill: Pick<CreatureSkillConfig, 'kind'>,
  skillLevel: number,
): number {
  if (skill.kind !== 'freeze_control') return 0;
  const clamped = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(skillLevel)));
  return FREEZE_CONTROL_DURATIONS[clamped - 1] ?? FREEZE_CONTROL_DURATIONS[0];
}

/**
 * Evaluates a support passive's scaled numeric value for Lv.1..4.
 * For `heart_sustain`, always quantizes strictly to 5-HP (0.5❤) increments capped at 20 HP (2❤).
 */
export function getPassiveEffectiveValue(passive: CreaturePassive, skillLevel: number): number {
  const clamped = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(skillLevel)));
  const raw = passive.baseValue + (clamped - 1) * passive.perLevelValue;
  if (passive.kind === 'heart_sustain') {
    return roundToHalfHeart(Math.min(20, raw), HP_PER_HALF_HEART);
  }
  return Number(raw.toFixed(3));
}

export const COMBO_BOLT_MIN_MULT = 0.48;
export const COMBO_BOLT_MAX_MULT = 0.65;
export const COMBO_BOLT_THRESHOLD_OFFSETS = [0, 1, 2, 3] as const;

/**
 * Combo threshold for `combo_bolt` support passives (Lv.1->4: 12 / 11 / 10 / 9, min 9).
 */
export function getPassiveTriggerEvery(passive: CreaturePassive, skillLevel: number): number {
  const clamped = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(skillLevel)));
  const base = passive.triggerEvery ?? 12;
  const offset = COMBO_BOLT_THRESHOLD_OFFSETS[clamped - 1] ?? 3;
  return Math.max(9, base - offset);
}

/**
 * Formats a concise single-sentence leader ultimate description (<= 14 chars) for the given skill level.
 */
export function formatSkillDescription(
  skill: Pick<CreatureSkillConfig, 'kind'>,
  skillLevel = 1,
): string {
  if (skill.kind === 'single_snipe') return '狙击同层单个强敌';
  if (skill.kind === 'freeze_control') {
    const sec = getScaledSkillFreezeDuration(skill, skillLevel);
    const secText = Number.isInteger(sec) ? String(sec) : sec.toFixed(1);
    return `冲击同层，冻结蓄力${secText}秒`;
  }
  return '冲击同层全体敌人';
}

/**
 * Formats a concise single-sentence support passive description (<= 12 chars) for the given skill level.
 */
export function formatPassiveDescription(passive: CreaturePassive, skillLevel = 1): string {
  const val = getPassiveEffectiveValue(passive, skillLevel);
  if (passive.kind === 'break_power') {
    return `弹珠直撞伤害+${Math.round(val * 100)}%`;
  }
  if (passive.kind === 'ult_charge_boost') {
    return `必杀充能效率+${Math.round(val * 100)}%`;
  }
  if (passive.kind === 'combo_bolt') {
    const hits = getPassiveTriggerEvery(passive, skillLevel);
    return `每${hits}连击射1枚追踪弹`;
  }
  const heartsText = val % 10 === 0 ? `${val / 10}心` : `${(val / 10).toFixed(1)}心`;
  return `每过一台回复+${heartsText}`;
}

export type SquadSynergyKind = 'same_element' | 'tri_element';

export interface SquadSynergyResult {
  readonly kind: SquadSynergyKind;
  readonly element?: ElementType;
  readonly icon: string;
  readonly label: string;
  readonly shortEffect: string;
  readonly ballDirectBonus: number;
  readonly coinBonusMult: number;
  readonly ultChargeBonus: number;
}

export const SAME_ELEMENT_SYNERGY_BALL_BONUS = 0.08;
export const TRI_ELEMENT_SYNERGY_COIN_BONUS = 0.15;
export const TRI_ELEMENT_SYNERGY_CHARGE_BONUS = 0.1;
export const HEART_SUSTAIN_OVERFLOW_COINS_PER_HALF_HEART = 2;
export const FULL_SQUAD_CAPTURE_FALLBACK_COINS = 4;

/**
 * Evaluates at most one lightweight squad synergy from the active lineup's elements.
 * Priority:
 * 1. Same-element resonance (>= 2 creatures share an element): +8% ballDirect damage.
 * 2. Tri-element resonance (3 creatures with 3 distinct elements): +15% star coins & +10% ult charge.
 */
export function evaluateSquadSynergy(squad: readonly string[]): SquadSynergyResult | null {
  if (squad.length < 2) return null;
  const counts = new Map<ElementType, number>();
  for (let i = 0; i < squad.length; i += 1) {
    const id = squad[i];
    if (!id) continue;
    const elem = getCreature(id).element;
    counts.set(elem, (counts.get(elem) ?? 0) + 1);
  }
  for (const [elem, count] of counts) {
    if (count >= 2) {
      const meta = ELEMENT_META[elem];
      return {
        kind: 'same_element',
        element: elem,
        icon: meta.icon,
        label: '同系共鸣',
        shortEffect: '直撞+8%',
        ballDirectBonus: SAME_ELEMENT_SYNERGY_BALL_BONUS,
        coinBonusMult: 0,
        ultChargeBonus: 0,
      };
    }
  }
  if (squad.length === 3 && counts.size === 3) {
    return {
      kind: 'tri_element',
      icon: 'prismTri',
      label: '三系齐鸣',
      shortEffect: '星币+15% 充能+10%',
      ballDirectBonus: 0,
      coinBonusMult: TRI_ELEMENT_SYNERGY_COIN_BONUS,
      ultChargeBonus: TRI_ELEMENT_SYNERGY_CHARGE_BONUS,
    };
  }
  return null;
}

/**
 * Deterministically picks the best non-maxed teammate to receive +1 skill level on a full-squad capture.
 * Prefers the lowest skill level, breaking ties by slot order (Leader slot 0 first).
 */
export function pickFullSquadCaptureUpgradeTarget(
  squad: readonly string[],
  skillLevels: Readonly<Record<string, number>>,
): string | null {
  let chosenId: string | null = null;
  let lowestLevel = MAX_SKILL_LEVEL;
  for (let i = 0; i < squad.length; i += 1) {
    const id = squad[i];
    if (!id) continue;
    const lv = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(skillLevels[id] ?? 1)));
    if (lv < lowestLevel) {
      lowestLevel = lv;
      chosenId = id;
    }
  }
  return chosenId;
}
