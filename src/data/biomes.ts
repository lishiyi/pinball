export type MapNodeType = 'normal' | 'elite' | 'treasure' | 'bonfire' | 'boss';
export type TableNumber = 1 | 2 | 3 | 4 | 5;
export type TableStageNumber = 1 | 2 | 3;

export const STANDARD_TABLE_COUNT = 4;
export const TOTAL_TABLE_COUNT = 5;

export interface StageEnemySpawn {
  readonly creatureId: string;
  readonly x: number;
  readonly y: number;
  readonly deck: 'upper' | 'lower';
  readonly radius: number;
  readonly maxHp: number;
  readonly attackDamage: number;
  readonly chargeDuration: number;
  readonly capturable: boolean;
  readonly isElite?: boolean;
  readonly isBoss?: boolean;
  readonly isChest?: boolean;
  readonly customName?: string;
}

export interface TablePalette {
  readonly bgTop: string;
  readonly bgUpperMid: string;
  readonly bgLowerMid: string;
  readonly bgBottom: string;
  readonly railTint: string;
  readonly railChevron: string;
  readonly wallStroke: string;
  readonly accent: string;
  readonly metalLight: string;
  readonly metalDark: string;
  readonly metalHighlight: string;
  readonly woodAccent: string;
  readonly ambientRim: string;
}

export interface WildCapturePoolEntry {
  readonly creatureId: string;
  readonly weight: number;
}

export interface TableExpeditionConfig {
  readonly tableNumber: TableNumber;
  readonly id: string;
  readonly name: string;
  readonly subtitle: string;
  readonly icon: string;
  readonly isSecretFinal?: boolean;
  readonly lockLabel?: string;
  readonly upperSummary: string;
  readonly lowerSummary: string;
  readonly bossName: string;
  readonly bossId: string;
  readonly bossBabyId: string;
  readonly bossBabyName: string;
  readonly bossBabyIcon: string;
  readonly summonId: string;
  readonly summonHp: number;
  readonly wildCapturePool: readonly WildCapturePoolEntry[];
  readonly stageCoins: Readonly<Record<TableStageNumber, number>>;
  readonly accentColor: string;
  readonly palette: TablePalette;
}

export const EXPEDITION_TABLES: readonly TableExpeditionConfig[] = [
  {
    tableNumber: 1,
    id: 'mushroom_grotto',
    name: '荧光蘑菇林窟',
    subtitle: '第 1 台 · 3 波连续双层大台（6–8 分钟）',
    icon: 'mushroom',
    upperSummary: '顶部 3 星通道 · 蘑菇巢 · 唯一粉色捕获环 · 大菇王祭坛',
    lowerSummary: '左右藤蔓上行轨 · 3 联靶牌 · 暖心营地洞 · 外道救球柱',
    bossName: '呆萌大菇王',
    bossId: 'boss_shroom_king',
    bossBabyId: 'shroom_baby',
    bossBabyName: '小菇宝',
    bossBabyIcon: 'leaf',
    summonId: 'summon_sporeling',
    summonHp: 240,
    wildCapturePool: [
      { creatureId: 'shroom_calf', weight: 3 },
      { creatureId: 'clover_cat', weight: 2 },
      { creatureId: 'leaf_hedgehog', weight: 2 },
      { creatureId: 'ember_fox', weight: 1 },
      { creatureId: 'slime_drop', weight: 1 },
    ],
    stageCoins: { 1: 15, 2: 25, 3: 40 },
    accentColor: '#5bd1a4',
    palette: {
      bgTop: '#23342a',
      bgUpperMid: '#1d2b25',
      bgLowerMid: '#192420',
      bgBottom: '#121a19',
      railTint: 'rgba(91, 209, 164, 0.1)',
      railChevron: 'rgba(130, 235, 192, 0.58)',
      wallStroke: '#c79a5b',
      accent: '#5bd1a4',
      metalLight: '#c79a5b',
      metalDark: '#6f4e28',
      metalHighlight: '#f2dcb0',
      woodAccent: '#3a2b20',
      ambientRim: '#5bd1a4',
    },
  },
  {
    tableNumber: 2,
    id: 'candy_crystal_mine',
    name: '糖果水晶矿洞',
    subtitle: '第 2 台 · 晶石共振棱柱与单向加速矿道（6–8 分钟）',
    icon: 'crystal',
    upperSummary: '顶部 3 棱镜通道 · 晶石共振棱柱与弹板 · 唯一捕获环 · 晶龟祭坛',
    lowerSummary: '高速水晶加速上行道 · 护盾靶牌 · 营地洞 · 双落道',
    bossName: '宝石甲壳龟',
    bossId: 'boss_gem_tortoise',
    bossBabyId: 'gem_turtle_baby',
    bossBabyName: '晶晶龟',
    bossBabyIcon: 'water',
    summonId: 'summon_crystal_mite',
    summonHp: 390,
    wildCapturePool: [
      { creatureId: 'snowball_penguin', weight: 3 },
      { creatureId: 'slime_drop', weight: 2 },
      { creatureId: 'bubble_otter', weight: 2 },
      { creatureId: 'coal_dragon', weight: 1 },
      { creatureId: 'stardust_hamster', weight: 1 },
    ],
    stageCoins: { 1: 15, 2: 30, 3: 55 },
    accentColor: '#6ec8ff',
    palette: {
      bgTop: '#172947',
      bgUpperMid: '#152542',
      bgLowerMid: '#111e37',
      bgBottom: '#0b1427',
      railTint: 'rgba(110, 200, 255, 0.12)',
      railChevron: 'rgba(145, 224, 255, 0.62)',
      wallStroke: '#cfdceb',
      accent: '#6ec8ff',
      metalLight: '#cfdceb',
      metalDark: '#5a708a',
      metalHighlight: '#f2f8ff',
      woodAccent: '#1c3152',
      ambientRim: '#6ec8ff',
    },
  },
  {
    tableNumber: 3,
    id: 'starlight_ruins',
    name: '星光古堡遗迹',
    subtitle: '第 3 台 · 旋转星轮与星光传送涡流（6–8 分钟）',
    icon: 'starCastle',
    upperSummary: '顶部 3 符文通道 · 旋转星轮分流器 · 双符文门 · 星月龙祭坛',
    lowerSummary: '星光传送涡流 · 双侧星轨上行道 · 星徽靶牌 · 营地洞',
    bossName: '瞌睡星月龙',
    bossId: 'boss_star_dragon',
    bossBabyId: 'sleepy_dragon_baby',
    bossBabyName: '眠眠龙',
    bossBabyIcon: 'star',
    summonId: 'summon_star_wisp',
    summonHp: 520,
    wildCapturePool: [
      { creatureId: 'stardust_hamster', weight: 3 },
      { creatureId: 'cotton_sheep', weight: 3 },
      { creatureId: 'lantern_wisp', weight: 2 },
      { creatureId: 'snowball_penguin', weight: 1 },
      { creatureId: 'clover_cat', weight: 1 },
    ],
    stageCoins: { 1: 20, 2: 35, 3: 75 },
    accentColor: '#b58cff',
    palette: {
      bgTop: '#241848',
      bgUpperMid: '#1d143c',
      bgLowerMid: '#160f30',
      bgBottom: '#0f0a23',
      railTint: 'rgba(181, 140, 255, 0.12)',
      railChevron: 'rgba(235, 205, 128, 0.6)',
      wallStroke: '#e2c06b',
      accent: '#b58cff',
      metalLight: '#e2c06b',
      metalDark: '#7d5d22',
      metalHighlight: '#fff1c2',
      woodAccent: '#281d4a',
      ambientRim: '#d7b5ff',
    },
  },
  {
    tableNumber: 4,
    id: 'magma_forge',
    name: '熔岩锻炉',
    subtitle: '第 4 台 · 淬火铁砧与熔炉风箱终极锻造（7–9 分钟）',
    icon: 'forge',
    upperSummary: '顶部 3 焰纹通道 · 淬火铁砧余温锻打 · 唯一捕获环 · 熔核铁匠王祭坛',
    lowerSummary: '熔炉风箱中心阵 · 9s 反击炙铁护柱 · 锻铁撞柱阵 · 熔核重锤',
    bossName: '熔核铁匠王',
    bossId: 'boss_magma_smith',
    bossBabyId: 'lava_mochi_dragon',
    bossBabyName: '熔岩糯米龙',
    bossBabyIcon: 'fire',
    summonId: 'summon_ember_golem',
    summonHp: 600,
    wildCapturePool: [
      { creatureId: 'cinder_ferret', weight: 4 },
      { creatureId: 'magma_beetle', weight: 4 },
      { creatureId: 'coal_dragon', weight: 2 },
      { creatureId: 'lantern_wisp', weight: 2 },
      { creatureId: 'ember_fox', weight: 1 },
    ],
    stageCoins: { 1: 20, 2: 40, 3: 90 },
    accentColor: '#ff8c2e',
    palette: {
      bgTop: '#171315',
      bgUpperMid: '#1d1617',
      bgLowerMid: '#241b1c',
      bgBottom: '#141012',
      railTint: 'rgba(255, 140, 46, 0.12)',
      railChevron: 'rgba(255, 209, 102, 0.62)',
      wallStroke: '#d97736',
      accent: '#ff8c2e',
      metalLight: '#6b707c',
      metalDark: '#22252b',
      metalHighlight: '#ffd166',
      woodAccent: '#2c1e1c',
      ambientRim: '#ff8c2e',
    },
  },
  {
    tableNumber: 5,
    id: 'shadow_belfry',
    name: '幽影钟楼',
    subtitle: '隐藏终局 · 三阶段真首领战（高难）',
    icon: 'clocktower',
    isSecretFinal: true,
    upperSummary: '顶部 3 钟纹通道 · 幽影钟摆力场 · 弱点贯穿口 · 时骸钟楼领主',
    lowerSummary: '跨层回落长丝轨 · 对称钟表撞柱阵 · 双钟锚晶柱 · 刹那凝滞火盆',
    bossName: '时骸钟楼领主',
    bossId: 'boss_clockwork_lord',
    bossBabyId: 'sleepy_dragon_baby',
    bossBabyName: '眠眠龙',
    bossBabyIcon: 'clocktower',
    summonId: 'summon_clockwork_doll',
    summonHp: 520,
    wildCapturePool: [
      { creatureId: 'stardust_hamster', weight: 2 },
      { creatureId: 'lantern_wisp', weight: 2 },
      { creatureId: 'cinder_ferret', weight: 2 },
      { creatureId: 'magma_beetle', weight: 2 },
    ],
    stageCoins: { 1: 30, 2: 50, 3: 120 },
    accentColor: '#a879e6',
    palette: {
      bgTop: '#0f1018',
      bgUpperMid: '#131520',
      bgLowerMid: '#161824',
      bgBottom: '#191b28',
      railTint: 'rgba(168, 121, 230, 0.13)',
      railChevron: 'rgba(214, 178, 110, 0.65)',
      wallStroke: '#8c96b2',
      accent: '#a879e6',
      metalLight: '#8c96b2',
      metalDark: '#2f3445',
      metalHighlight: '#d6b26e',
      woodAccent: '#1c1d2b',
      ambientRim: '#a879e6',
    },
  },
];

export const STANDARD_EXPEDITION_TABLES: readonly TableExpeditionConfig[] =
  EXPEDITION_TABLES.filter((t) => !t.isSecretFinal);
export const TOTAL_TABLES = STANDARD_TABLE_COUNT;
export const WAVES_PER_TABLE = 3;
export const WAVE_TRANSITION_DURATION = 1.8;

export function isSecretFinalTable(tableNumber: TableNumber): boolean {
  return Boolean(getExpeditionTable(tableNumber).isSecretFinal);
}

export function getExpeditionTable(tableNumber: TableNumber): TableExpeditionConfig {
  return EXPEDITION_TABLES.find((t) => t.tableNumber === tableNumber) ?? EXPEDITION_TABLES[0]!;
}

/**
 * Deterministically picks a wild creature from the table's capture pool.
 * On Table 4, prioritizes unowned or non-squad signature pets (`cinder_ferret` / `magma_beetle`),
 * and across all tables prefers unowned/non-squad entries before falling back to the full weighted pool.
 */
export function pickTableWildCapture(
  tableNumber: TableNumber,
  randomUnit: () => number,
  unlockedIds: ReadonlySet<string>,
  squadIds: readonly string[],
): string {
  const pool = getExpeditionTable(tableNumber).wildCapturePool;
  const squadSet = new Set(squadIds);

  const pickWeighted = (entries: readonly WildCapturePoolEntry[]): string => {
    let total = 0;
    for (let i = 0; i < entries.length; i += 1) {
      total += Math.max(1, entries[i]!.weight);
    }
    let roll = Math.max(0, Math.min(0.999999, randomUnit())) * total;
    for (let i = 0; i < entries.length; i += 1) {
      roll -= Math.max(1, entries[i]!.weight);
      if (roll <= 0) return entries[i]!.creatureId;
    }
    return entries[entries.length - 1]!.creatureId;
  };

  if (tableNumber === 4) {
    const t4Signature = pool.filter(
      (e) =>
        (e.creatureId === 'cinder_ferret' || e.creatureId === 'magma_beetle') &&
        (!unlockedIds.has(e.creatureId) || !squadSet.has(e.creatureId)),
    );
    if (t4Signature.length > 0) return pickWeighted(t4Signature);
  }

  const unownedOrNewToSquad = pool.filter(
    (e) => !unlockedIds.has(e.creatureId) || !squadSet.has(e.creatureId),
  );
  if (unownedOrNewToSquad.length > 0) {
    return pickWeighted(unownedOrNewToSquad);
  }
  return pickWeighted(pool);
}

export const HP_PER_HEART = 10;
export const HP_PER_HALF_HEART = 5;

export function roundToHalfHeart(value: number, min = HP_PER_HALF_HEART): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.round(value / HP_PER_HALF_HEART) * HP_PER_HALF_HEART);
}

/**
 * Computes the half-HP floor guaranteed when entering hidden Table 5 (Shadow Belfry),
 * strictly quantized to 5-HP (0.5❤) atomic increments.
 */
export function getSecretBossHalfHpFloor(maxHp: number): number {
  return roundToHalfHeart(maxHp / 2, HP_PER_HALF_HEART);
}

export function formatHeartsValue(hp: number): string {
  const safeHp = Number.isFinite(hp) ? Math.max(0, hp) : 0;
  const halfUnits = Math.round(safeHp / HP_PER_HALF_HEART);
  const hearts = halfUnits / 2;
  return Number.isInteger(hearts) ? String(hearts) : hearts.toFixed(1);
}

export function formatHeartsText(hp: number): string {
  return `${formatHeartsValue(hp)}心`;
}

export const DRAIN_DAMAGE_HP = 10;
export const BASE_MAX_HP = 100;
export const STARTER_BONUS_COINS = 50;
export const DUPLICATE_CAPTURE_CANDIES = 3;
export const BONFIRE_DUPLICATE_EGG_CANDIES = 4;
export const WAVE_CLEAR_HEAL_HP = HP_PER_HEART;
export const STAGE_BASE_HEAL = 10;
export const STAGE_REST_HEAL_PERCENT = 0.35;
export const CROSS_TABLE_HEAL_PERCENT = 0.4;
export const CAMP_HOLE_HEAL_HP = 10;
export const CAMP_HOLE_FIRST_ENERGY = 20;
export const CAMP_HOLE_REPEAT_ENERGY = 5;
export const CHEST_BONUS_COINS = 10;
export const CHEST_BONUS_ENERGY = 30;
export const CHEST_SHIELD_SECONDS = 8;
