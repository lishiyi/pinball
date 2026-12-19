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
  };
}

export const M2_RELICS: readonly RelicConfig[] = [
  {
    id: 'amber_wax',
    name: '琥珀弹珠蜡',
    icon: '🕯️',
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
    icon: '🫧',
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
    icon: '🎀',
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
    icon: '🔔',
    rarity: 'rare',
    description: '每次连击额外 +2 能量，连击倍率上限提升 +10',
    priority: 40,
    effects: {
      extraEnergyOnCombo: 2,
      extraComboCap: 10,
    },
  },
  {
    id: 'break_hammer',
    name: '破防小木锤',
    icon: '🔨',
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
    icon: '🍀',
    rarity: 'rare',
    description: '每阶段完成额外回复 +5 HP；连击 ≥ 8 时伤害额外 +15%',
    priority: 60,
    effects: {
      extraPostBattleHeal: 5,
      highComboThreshold: 8,
      highComboDamageMult: 1.15,
    },
  },
];

export const RELICS_BY_ID: Record<string, RelicConfig> = Object.fromEntries(
  M2_RELICS.map((r) => [r.id, r]),
);

export function getRelic(id: string): RelicConfig | undefined {
  return RELICS_BY_ID[id];
}
