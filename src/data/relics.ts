export type RelicRarity = 'common' | 'rare';

export interface RelicConfig {
  readonly id: string;
  readonly name: string;
  readonly icon: string;
  readonly rarity: RelicRarity;
  readonly description: string;
  readonly priority: number;
  readonly effects: {
    readonly damageMult?: number;
    readonly skillDamageMult?: number;
    readonly bossDamageMult?: number;
    readonly highComboDamageMult?: number;
    readonly highComboThreshold?: number;
    readonly breakBonusMult?: number;
    readonly extraStaggerFraction?: number;
    readonly startShieldSeconds?: number;
    readonly freeDrainSavesPerStage?: number;
    readonly freeDrainSavesPerRoom?: number;
    readonly captureRateBonus?: number;
    readonly captureCooldownDelta?: number;
    readonly extraEnergyOnCombo?: number;
    readonly extraComboCap?: number;
    readonly extraPostBattleHeal?: number;
    readonly coinRewardMult?: number;
  };
}

export const ALL_RELICS: readonly RelicConfig[] = [
  // --- 6 Core M2 Relics (preserved IDs & behavior) ---
  {
    id: 'amber_wax',
    name: '琥珀弹珠蜡',
    icon: 'amber_wax',
    rarity: 'common',
    description: '所有弹珠撞击与技能伤害 +18%',
    priority: 10,
    effects: {
      damageMult: 1.18,
    },
  },
  {
    id: 'bubble_charm',
    name: '泡泡护符',
    icon: 'bubble_charm',
    rarity: 'common',
    description: '每阶段开场附带 4 秒泡泡护盾，并额外免疫 1 次掉球扣血',
    priority: 20,
    effects: {
      startShieldSeconds: 4,
      freeDrainSavesPerStage: 1,
      freeDrainSavesPerRoom: 1,
    },
  },
  {
    id: 'heart_ribbon',
    name: '爱心缎带',
    icon: 'heart_ribbon',
    rarity: 'common',
    description: '捕获率 +15%，粉色捕获环冷却缩短 0.3 秒',
    priority: 30,
    effects: {
      captureRateBonus: 0.15,
      captureCooldownDelta: -0.3,
    },
  },
  {
    id: 'combo_bell',
    name: '连击风铃',
    icon: 'combo_bell',
    rarity: 'rare',
    description: '每累计 10 连击额外 +6 能量，连击倍率上限提升 +10',
    priority: 40,
    effects: {
      extraEnergyOnCombo: 6,
      extraComboCap: 10,
    },
  },
  {
    id: 'break_hammer',
    name: '破防小木锤',
    icon: 'break_hammer',
    rarity: 'rare',
    description: '撞击额外击退 20% 蓄力，破防增伤由 1.3× 升至 1.55×',
    priority: 50,
    effects: {
      extraStaggerFraction: 0.2,
      breakBonusMult: 0.25,
    },
  },
  {
    id: 'star_clover',
    name: '星愿四叶草',
    icon: 'star_clover',
    rarity: 'rare',
    description: '每阶段完成额外回复 +0.5心；连击 ≥ 8 时伤害额外 +15%',
    priority: 60,
    effects: {
      extraPostBattleHeal: 5,
      highComboThreshold: 8,
      highComboDamageMult: 1.15,
    },
  },

  // --- 12 M3 Relics (6 common + 6 rare -> 18 total) ---
  {
    id: 'crystal_prism',
    name: '糖果棱镜',
    icon: 'crystal_prism',
    rarity: 'common',
    description: '全队主动技能伤害 +22%',
    priority: 15,
    effects: {
      skillDamageMult: 1.22,
    },
  },
  {
    id: 'moss_cushion',
    name: '绒毛苔藓垫',
    icon: 'moss_cushion',
    rarity: 'common',
    description: '每阶段完成额外回复 +1心',
    priority: 25,
    effects: {
      extraPostBattleHeal: 10,
    },
  },
  {
    id: 'spark_feather',
    name: '火星羽毛',
    icon: 'spark_feather',
    rarity: 'common',
    description: '基础伤害 +10%，每累计 10 连击额外 +4 能量',
    priority: 12,
    effects: {
      damageMult: 1.1,
      extraEnergyOnCombo: 4,
    },
  },
  {
    id: 'honey_jar',
    name: '暖心蜂蜜罐',
    icon: 'honey_jar',
    rarity: 'common',
    description: '捕获率 +10%，每阶段开场附带 3 秒泡泡护盾',
    priority: 28,
    effects: {
      captureRateBonus: 0.1,
      startShieldSeconds: 3,
    },
  },
  {
    id: 'rubber_ring',
    name: '弹性菇圈',
    icon: 'rubber_ring',
    rarity: 'common',
    description: '撞击额外击退 15% 蓄力，连击倍率上限提升 +5',
    priority: 35,
    effects: {
      extraStaggerFraction: 0.15,
      extraComboCap: 5,
    },
  },
  {
    id: 'lucky_coin',
    name: '幸运星币',
    icon: 'lucky_coin',
    rarity: 'common',
    description: '阶段通关与宝箱星币收益额外 +20%',
    priority: 38,
    effects: {
      coinRewardMult: 1.2,
    },
  },
  {
    id: 'ruby_fang',
    name: '红玉尖牙',
    icon: 'ruby_fang',
    rarity: 'rare',
    description: '对精英与层底 Boss 伤害额外 +25%',
    priority: 42,
    effects: {
      bossDamageMult: 1.25,
    },
  },
  {
    id: 'frost_mirror',
    name: '冰晶反射镜',
    icon: 'frost_mirror',
    rarity: 'rare',
    description: '每阶段开场附带 6 秒泡泡护盾，全队基础伤害 +12%',
    priority: 45,
    effects: {
      startShieldSeconds: 6,
      damageMult: 1.12,
    },
  },
  {
    id: 'nebula_crown',
    name: '星云冠冕',
    icon: 'nebula_crown',
    rarity: 'rare',
    description: '技能伤害 +30%，每累计 10 连击额外 +6 能量',
    priority: 48,
    effects: {
      skillDamageMult: 1.3,
      extraEnergyOnCombo: 6,
    },
  },
  {
    id: 'magnet_heart',
    name: '磁力爱心扣',
    icon: 'magnet_heart',
    rarity: 'rare',
    description: '捕获率 +20%，粉色捕获环冷却缩短 0.4 秒',
    priority: 52,
    effects: {
      captureRateBonus: 0.2,
      captureCooldownDelta: -0.4,
    },
  },
  {
    id: 'meteor_tail',
    name: '流星尾羽',
    icon: 'meteor_tail',
    rarity: 'rare',
    description: '连击 ≥ 12 时伤害 +25%，连击倍率上限提升 +12',
    priority: 56,
    effects: {
      highComboThreshold: 12,
      highComboDamageMult: 1.25,
      extraComboCap: 12,
    },
  },
  {
    id: 'sun_emblem',
    name: '辉光勋章',
    icon: 'sun_emblem',
    rarity: 'rare',
    description: '基础伤害 +14%，破防增伤 +0.3×，每阶段免疫 1 次掉球扣血',
    priority: 64,
    effects: {
      damageMult: 1.14,
      breakBonusMult: 0.3,
      freeDrainSavesPerStage: 1,
      freeDrainSavesPerRoom: 1,
    },
  },
];

export const RELICS_BY_ID: Record<string, RelicConfig> = Object.fromEntries(
  ALL_RELICS.map((r) => [r.id, r]),
);

export function getRelic(id: string): RelicConfig | undefined {
  return RELICS_BY_ID[id];
}

export interface RelicPostBattleBonuses {
  readonly extraPostBattleHeal: number;
  readonly coinRewardMult: number;
}

/**
 * Lightweight relic reward aggregator for progression logic without importing CombatPipeline.
 */
export function summarizeRelicPostBattleBonuses(
  relicIds: readonly string[],
): RelicPostBattleBonuses {
  let extraPostBattleHeal = 0;
  let coinRewardMult = 1;
  for (const id of relicIds) {
    const relic = RELICS_BY_ID[id];
    if (!relic) continue;
    extraPostBattleHeal += relic.effects.extraPostBattleHeal ?? 0;
    if (relic.effects.coinRewardMult !== undefined) {
      coinRewardMult *= relic.effects.coinRewardMult;
    }
  }
  return { extraPostBattleHeal, coinRewardMult };
}
