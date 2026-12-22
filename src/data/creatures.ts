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
  readonly spritePath: string;
  readonly tagline: string;
  readonly evolvesTo?: string;
  readonly evolvedFrom?: string;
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
    maxEnergy: 115,
    capturable: true,
    baseCaptureRate: 0.45,
    color: '#ff7b6b',
    accentColor: '#ffbe55',
    shape: 'fox',
    spritePath: 'assets/creatures/ember_fox.webp',
    evolvesTo: 'flame_tail_fox',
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
  flame_tail_fox: {
    id: 'flame_tail_fox',
    name: '焰尾狐',
    element: 'fire',
    rarity: 'starter',
    baseAtk: 20,
    maxEnergy: 110,
    capturable: false,
    baseCaptureRate: 0,
    color: '#ff644e',
    accentColor: '#ffd460',
    shape: 'fox',
    spritePath: 'assets/creatures/flame_tail_fox.webp',
    evolvedFrom: 'ember_fox',
    tagline: '小火狐进化终阶，双尾烈焰席卷全场',
    skill: {
      id: 'twin_flame_rush',
      name: '双尾烈焰冲',
      description: '强力全体烈焰冲击、大幅击退蓄力并助推弹珠冲顶',
      kind: 'aoe_scorch',
      damageMult: 2.15,
      healAmount: 0,
      shieldDuration: 0,
      staggerFraction: 0.45,
      forceBreak: false,
      bonusCombo: 3,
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
    spritePath: 'assets/creatures/coal_dragon.webp',
    evolvesTo: 'lava_mochi_dragon',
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
  lava_mochi_dragon: {
    id: 'lava_mochi_dragon',
    name: '熔岩糯米龙',
    element: 'fire',
    rarity: 'common',
    baseAtk: 20,
    maxEnergy: 115,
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
      description: '全体熔岩轰炸并强力震退敌方蓄力',
      kind: 'aoe_scorch',
      damageMult: 2.05,
      healAmount: 0,
      shieldDuration: 0,
      staggerFraction: 0.35,
      forceBreak: false,
      bonusCombo: 3,
    },
  },
  lantern_wisp: {
    id: 'lantern_wisp',
    name: '灯笼火灵',
    element: 'fire',
    rarity: 'rare',
    baseAtk: 19,
    maxEnergy: 105,
    capturable: true,
    baseCaptureRate: 0.32,
    color: '#ff964f',
    accentColor: '#fff1a8',
    shape: 'lantern',
    spritePath: 'assets/creatures/lantern_wisp.webp',
    tagline: '稀有单形态暖光灯灵，照亮全场同时回血爆发',
    skill: {
      id: 'lantern_flare',
      name: '暖灯辉光爆',
      description: '全体火光冲击，恢复 0.5❤ 并击退蓄力',
      kind: 'aoe_scorch',
      damageMult: 1.85,
      healAmount: 5,
      shieldDuration: 0,
      staggerFraction: 0.38,
      forceBreak: false,
      bonusCombo: 3,
    },
  },

  // ================= WATER (6 collectible) =================
  bubble_otter: {
    id: 'bubble_otter',
    name: '泡泡獭',
    element: 'water',
    rarity: 'starter',
    baseAtk: 15,
    maxEnergy: 110,
    capturable: true,
    baseCaptureRate: 0.45,
    color: '#6ec8ff',
    accentColor: '#dff7ff',
    shape: 'otter',
    spritePath: 'assets/creatures/bubble_otter.webp',
    evolvesTo: 'wave_otter',
    tagline: '稳健续航队长，展开泡泡护盾兼回复生命',
    skill: {
      id: 'bubble_shield',
      name: '泡泡护盾',
      description: '溅射泡泡伤害、恢复 0.5❤ 并展开 5 秒底部防掉球护盾',
      kind: 'bubble_heal',
      damageMult: 1.15,
      healAmount: 5,
      shieldDuration: 5,
      staggerFraction: 0.18,
      forceBreak: false,
      bonusCombo: 1,
    },
  },
  wave_otter: {
    id: 'wave_otter',
    name: '浪花獭',
    element: 'water',
    rarity: 'starter',
    baseAtk: 19,
    maxEnergy: 105,
    capturable: false,
    baseCaptureRate: 0,
    color: '#4ab6ff',
    accentColor: '#e8fbff',
    shape: 'otter',
    spritePath: 'assets/creatures/wave_otter.webp',
    evolvedFrom: 'bubble_otter',
    tagline: '泡泡獭进化终阶，卷起治愈浪花护佑全队',
    skill: {
      id: 'tidal_bubble_wall',
      name: '浪花守护幕',
      description: '全体水浪冲击、恢复 1❤ 并展开 6.5 秒底部护盾',
      kind: 'bubble_heal',
      damageMult: 1.5,
      healAmount: 10,
      shieldDuration: 6.5,
      staggerFraction: 0.25,
      forceBreak: false,
      bonusCombo: 2,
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
    spritePath: 'assets/creatures/slime_drop.webp',
    evolvesTo: 'pearl_spirit',
    tagline: '圆滚滚的清凉水珠，轻盈弹跳不减速',
    skill: {
      id: 'dew_splash',
      name: '水珠飞溅',
      description: '全体水系溅射、恢复 0.5❤ 并展开 2.5 秒护盾',
      kind: 'splash_wave',
      damageMult: 1.1,
      healAmount: 5,
      shieldDuration: 2.5,
      staggerFraction: 0.15,
      forceBreak: false,
      bonusCombo: 1,
    },
  },
  pearl_spirit: {
    id: 'pearl_spirit',
    name: '珍珠海灵',
    element: 'water',
    rarity: 'common',
    baseAtk: 18,
    maxEnergy: 105,
    capturable: false,
    baseCaptureRate: 0,
    color: '#6ce2f0',
    accentColor: '#fff5fb',
    shape: 'slime',
    spritePath: 'assets/creatures/pearl_spirit.webp',
    evolvedFrom: 'slime_drop',
    tagline: '水滴史莱姆进化终阶，珍珠清辉治愈全队',
    skill: {
      id: 'pearl_tide',
      name: '珍珠潮汐歌',
      description: '全体净水冲击、恢复 1❤ 并展开 4.5 秒底部护盾',
      kind: 'splash_wave',
      damageMult: 1.48,
      healAmount: 10,
      shieldDuration: 4.5,
      staggerFraction: 0.24,
      forceBreak: false,
      bonusCombo: 2,
    },
  },
  snowball_penguin: {
    id: 'snowball_penguin',
    name: '雪团企鹅',
    element: 'water',
    rarity: 'rare',
    baseAtk: 18,
    maxEnergy: 105,
    capturable: true,
    baseCaptureRate: 0.32,
    color: '#84d0ff',
    accentColor: '#ffffff',
    shape: 'penguin',
    spritePath: 'assets/creatures/snowball_penguin.webp',
    tagline: '稀有单形态冰滑企鹅，冻结蓄力并展开冰盾',
    skill: {
      id: 'frost_slide',
      name: '雪团滑行冲',
      description: '全体冰浪冲击、恢复 0.5❤、强行破防蓄力目标并展开 4 秒护盾',
      kind: 'bubble_heal',
      damageMult: 1.5,
      healAmount: 5,
      shieldDuration: 4,
      staggerFraction: 0.42,
      forceBreak: true,
      bonusCombo: 2,
    },
  },
  gem_turtle_baby: {
    id: 'gem_turtle_baby',
    name: '晶晶龟',
    element: 'water',
    rarity: 'boss_baby',
    baseAtk: 20,
    maxEnergy: 92,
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
      description: '全体棱镜折射爆发，恢复 1❤ 并展开 6.5 秒防掉球护盾',
      kind: 'bubble_heal',
      damageMult: 2.1,
      healAmount: 10,
      shieldDuration: 6.5,
      staggerFraction: 0.4,
      forceBreak: false,
      bonusCombo: 3,
    },
  },

  // ================= LEAF (6 collectible) =================
  leaf_hedgehog: {
    id: 'leaf_hedgehog',
    name: '嫩叶刺猬',
    element: 'leaf',
    rarity: 'starter',
    baseAtk: 15,
    maxEnergy: 110,
    capturable: true,
    baseCaptureRate: 0.45,
    color: '#5bd1a4',
    accentColor: '#e5ffcf',
    shape: 'hedgehog',
    spritePath: 'assets/creatures/leaf_hedgehog.webp',
    evolvesTo: 'crown_hedgehog',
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
  crown_hedgehog: {
    id: 'crown_hedgehog',
    name: '花冠刺猬',
    element: 'leaf',
    rarity: 'starter',
    baseAtk: 19,
    maxEnergy: 105,
    capturable: false,
    baseCaptureRate: 0,
    color: '#4ec992',
    accentColor: '#ffcfdf',
    shape: 'hedgehog',
    spritePath: 'assets/creatures/crown_hedgehog.webp',
    evolvedFrom: 'leaf_hedgehog',
    tagline: '嫩叶刺猬进化终阶，花瓣荆棘精准眩晕破防',
    skill: {
      id: 'blossom_quill_storm',
      name: '花冠飞针雨',
      description: '强力花刺齐射，强制破防、叠加 4 连击并恢复 0.5❤',
      kind: 'thorn_break',
      damageMult: 1.75,
      healAmount: 5,
      shieldDuration: 0,
      staggerFraction: 0.55,
      forceBreak: true,
      bonusCombo: 4,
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
    spritePath: 'assets/creatures/shroom_calf.webp',
    evolvesTo: 'umbrella_elephant',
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
  umbrella_elephant: {
    id: 'umbrella_elephant',
    name: '菌伞大象',
    element: 'leaf',
    rarity: 'common',
    baseAtk: 19,
    maxEnergy: 110,
    capturable: false,
    baseCaptureRate: 0,
    color: '#5ec189',
    accentColor: '#ff8273',
    shape: 'shroom',
    spritePath: 'assets/creatures/umbrella_elephant.webp',
    evolvedFrom: 'shroom_calf',
    tagline: '蘑菇小象进化终阶，巨型菌伞震裂全场防线',
    skill: {
      id: 'canopy_quake',
      name: '巨伞大震击',
      description: '重磅孢子震波，强制破防蓄力怪并恢复 0.5❤',
      kind: 'thorn_break',
      damageMult: 1.72,
      healAmount: 5,
      shieldDuration: 0,
      staggerFraction: 0.5,
      forceBreak: true,
      bonusCombo: 3,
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
    spritePath: 'assets/creatures/clover_cat.webp',
    tagline: '稀有单形态幸运猫，擅长高连击破防',
    skill: {
      id: 'lucky_claw',
      name: '幸运草连爪',
      description: '高速连击并强制破防蓄力怪，恢复 0.5❤',
      kind: 'thorn_break',
      damageMult: 1.55,
      healAmount: 5,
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
    spritePath: 'assets/creatures/shroom_baby.webp',
    tagline: '第 1 台首通赠礼，软糯的大菇王幼体',
    skill: {
      id: 'royal_spore',
      name: '菇王孢子雨',
      description: '大范围孢子冲击并破防敌怪，恢复 1❤',
      kind: 'thorn_break',
      damageMult: 2.25,
      healAmount: 10,
      shieldDuration: 0,
      staggerFraction: 0.5,
      forceBreak: true,
      bonusCombo: 3,
    },
  },

  // ================= STAR (4 collectible) =================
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
    spritePath: 'assets/creatures/stardust_hamster.webp',
    evolvesTo: 'galaxy_hamster',
    tagline: '星光系小太阳，入队令全队充能 +20%',
    skill: {
      id: 'star_cheer',
      name: '星尘应援',
      description: '星光扫射全场，额外提升连击并恢复 0.5❤',
      kind: 'star_burst',
      damageMult: 1.35,
      healAmount: 5,
      shieldDuration: 0,
      staggerFraction: 0.2,
      forceBreak: false,
      bonusCombo: 4,
    },
  },
  galaxy_hamster: {
    id: 'galaxy_hamster',
    name: '银河仓鼠',
    element: 'star',
    rarity: 'common',
    baseAtk: 18,
    maxEnergy: 95,
    capturable: false,
    baseCaptureRate: 0,
    color: '#cfa3ff',
    accentColor: '#ffdf78',
    shape: 'hamster',
    spritePath: 'assets/creatures/galaxy_hamster.webp',
    evolvedFrom: 'stardust_hamster',
    tagline: '星尘仓鼠进化终阶，披着星海披风的连击大师',
    skill: {
      id: 'galaxy_encore',
      name: '银河星轨舞',
      description: '星芒风暴扫射全场，叠加 6 连击并恢复 0.5❤',
      kind: 'star_burst',
      damageMult: 1.75,
      healAmount: 5,
      shieldDuration: 0,
      staggerFraction: 0.3,
      forceBreak: false,
      bonusCombo: 6,
    },
  },
  cotton_sheep: {
    id: 'cotton_sheep',
    name: '棉花云羊',
    element: 'star',
    rarity: 'rare',
    baseAtk: 18,
    maxEnergy: 98,
    capturable: true,
    baseCaptureRate: 0.32,
    color: '#e5d4ff',
    accentColor: '#ffe799',
    shape: 'sheep',
    spritePath: 'assets/creatures/cotton_sheep.webp',
    tagline: '稀有单形态星云小羊，柔云护体兼全队充能 +20%',
    skill: {
      id: 'cloud_lullaby',
      name: '软云摇篮曲',
      description: '星光波纹冲击全场、恢复 1❤ 并展开 4.5 秒护盾',
      kind: 'star_burst',
      damageMult: 1.55,
      healAmount: 10,
      shieldDuration: 4.5,
      staggerFraction: 0.35,
      forceBreak: false,
      bonusCombo: 4,
    },
  },
  sleepy_dragon_baby: {
    id: 'sleepy_dragon_baby',
    name: '眠眠龙',
    element: 'star',
    rarity: 'boss_baby',
    baseAtk: 21,
    maxEnergy: 88,
    capturable: false,
    baseCaptureRate: 0,
    color: '#9f95ff',
    accentColor: '#ffdf78',
    shape: 'dragon',
    spritePath: 'assets/creatures/sleepy_dragon_baby.webp',
    tagline: '第 3 台首通赠礼，爱打盹的星月幼龙，全队充能 +20%',
    skill: {
      id: 'starlight_meteor_nap',
      name: '星月流星梦',
      description: '呼唤星月流星雨爆发全场、恢复 0.5❤、破防蓄力并叠加 5 连击',
      kind: 'star_burst',
      damageMult: 2.35,
      healAmount: 5,
      shieldDuration: 4,
      staggerFraction: 0.5,
      forceBreak: true,
      bonusCombo: 5,
    },
  },

  // ================= 3 FLOOR BOSSES (non-collectible) =================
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
    spritePath: 'assets/creatures/boss_shroom_king.webp',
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
  boss_gem_tortoise: {
    id: 'boss_gem_tortoise',
    name: '宝石甲壳龟',
    element: 'water',
    rarity: 'boss',
    baseAtk: 24,
    maxEnergy: 100,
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
      description: 'Boss 专属行为',
      kind: 'bubble_heal',
      damageMult: 1,
      healAmount: 0,
      shieldDuration: 0,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
  },
  boss_star_dragon: {
    id: 'boss_star_dragon',
    name: '瞌睡星月龙',
    element: 'star',
    rarity: 'boss',
    baseAtk: 28,
    maxEnergy: 100,
    capturable: false,
    baseCaptureRate: 0,
    color: '#9c8bff',
    accentColor: '#ffdf75',
    shape: 'boss_dragon',
    spritePath: 'assets/creatures/boss_star_dragon.webp',
    tagline: '星光古堡遗迹的终局领主，会召唤星尘小精灵',
    skill: {
      id: 'boss_star_noop',
      name: '星尘召唤',
      description: 'Boss 专属行为',
      kind: 'star_burst',
      damageMult: 1,
      healAmount: 0,
      shieldDuration: 0,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
  },

  // ================= 3 BOSS SUMMONS (non-collectible) =================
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
    spritePath: 'assets/creatures/summon_sporeling.webp',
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
  summon_crystal_mite: {
    id: 'summon_crystal_mite',
    name: '水晶小甲虫',
    element: 'water',
    rarity: 'summon',
    baseAtk: 12,
    maxEnergy: 100,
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
      description: '召唤怪行为',
      kind: 'bubble_heal',
      damageMult: 1,
      healAmount: 0,
      shieldDuration: 0,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
  },
  summon_star_wisp: {
    id: 'summon_star_wisp',
    name: '星尘小精灵',
    element: 'star',
    rarity: 'summon',
    baseAtk: 14,
    maxEnergy: 100,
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
      description: '召唤怪行为',
      kind: 'star_burst',
      damageMult: 1,
      healAmount: 0,
      shieldDuration: 0,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
  },

  // ================= 3 STAGE-2 CHEST MIMICS (non-collectible) =================
  chest_stardust: {
    id: 'chest_stardust',
    name: '星尘宝箱怪',
    element: 'star',
    rarity: 'chest',
    baseAtk: 10,
    maxEnergy: 100,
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
      description: '宝箱怪专属行为',
      kind: 'star_burst',
      damageMult: 1,
      healAmount: 0,
      shieldDuration: 0,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
  },
  chest_crystal: {
    id: 'chest_crystal',
    name: '水晶宝箱怪',
    element: 'star',
    rarity: 'chest',
    baseAtk: 12,
    maxEnergy: 100,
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
      description: '宝箱怪专属行为',
      kind: 'star_burst',
      damageMult: 1,
      healAmount: 0,
      shieldDuration: 0,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
  },
  chest_starlight: {
    id: 'chest_starlight',
    name: '星辉宝箱怪',
    element: 'star',
    rarity: 'chest',
    baseAtk: 14,
    maxEnergy: 100,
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
      description: '宝箱怪专属行为',
      kind: 'star_burst',
      damageMult: 1,
      healAmount: 0,
      shieldDuration: 0,
      staggerFraction: 0,
      forceBreak: false,
      bonusCombo: 0,
    },
  },
};

/** Ordered 21 collectible Pokedex IDs grouped by element (Fire 5, Water 6, Leaf 6, Star 4). */
export const COLLECTIBLE_CREATURE_IDS: readonly string[] = [
  'ember_fox',
  'flame_tail_fox',
  'coal_dragon',
  'lava_mochi_dragon',
  'lantern_wisp',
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
 * Returns true if any squad member has the Star element (+20% team energy charge).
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
    40,
    Math.round(baseMaxEnergy * (1 - (clamped - 1) * SKILL_COST_REDUCTION_PER_LEVEL)),
  );
}
