export type MapNodeType = 'normal' | 'elite' | 'treasure' | 'bonfire' | 'boss';
export type TableNumber = 1 | 2 | 3;
export type TableStageNumber = 1 | 2 | 3;

export interface RoomEnemySpawn {
  readonly creatureId: string;
  readonly x: number;
  readonly yRatio: number;
  readonly radius: number;
  readonly maxHp: number;
  readonly attackDamage: number;
  readonly chargeDuration: number;
  readonly isElite?: boolean;
  readonly isBoss?: boolean;
  readonly isChest?: boolean;
  readonly customName?: string;
}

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

export interface TableExpeditionConfig {
  readonly tableNumber: TableNumber;
  readonly id: string;
  readonly name: string;
  readonly subtitle: string;
  readonly icon: string;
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
  readonly stageCoins: Readonly<Record<TableStageNumber, number>>;
  readonly accentColor: string;
  readonly palette: TablePalette;
}

export interface BiomeConfig {
  readonly floor: number;
  readonly id: string;
  readonly name: string;
  readonly subtitle: string;
  readonly bossId: string;
  readonly bossBabyId: string;
  readonly summonId: string;
  readonly palette: {
    readonly bgTop: string;
    readonly bgMid: string;
    readonly bgBottom: string;
    readonly accent: string;
  };
  readonly enemyAttackByRoom: {
    readonly normal: number;
    readonly elite: number;
    readonly boss: number;
  };
  readonly postBattleHeal: {
    readonly normal: number;
    readonly elite: number;
    readonly treasure: number;
    readonly bossPercent: number;
  };
  readonly coinReward: {
    readonly normal: number;
    readonly elite: number;
    readonly treasure: number;
    readonly boss: number;
  };
}

export const FLOOR1_BIOME: BiomeConfig = {
  floor: 1,
  id: 'mushroom_grotto',
  name: '荧光蘑菇林窟',
  subtitle: '第 1 台 · 弹跳蘑菇与温暖孢子',
  bossId: 'boss_shroom_king',
  bossBabyId: 'shroom_baby',
  summonId: 'summon_sporeling',
  palette: {
    bgTop: '#243429',
    bgMid: '#1b2822',
    bgBottom: '#131c1a',
    accent: '#5bd1a4',
  },
  enemyAttackByRoom: {
    normal: 5,
    elite: 10,
    boss: 10,
  },
  postBattleHeal: {
    normal: 10,
    elite: 10,
    treasure: 10,
    bossPercent: 0.4,
  },
  coinReward: {
    normal: 20,
    elite: 35,
    treasure: 20,
    boss: 45,
  },
};

export const EXPEDITION_TABLES: readonly TableExpeditionConfig[] = [
  {
    tableNumber: 1,
    id: 'mushroom_grotto',
    name: '荧光蘑菇林窟',
    subtitle: '第 1 台 · 3 波连续双层大台（6–8 分钟）',
    icon: '🍄',
    upperSummary: '顶部 3 ★ 通道 · 蘑菇巢 · 唯一粉色捕获环 · 大菇王祭坛',
    lowerSummary: '左右藤蔓上行轨 · 3 联靶牌 · 🔥 暖心营地洞 · 外道救球柱',
    bossName: '呆萌大菇王',
    bossId: 'boss_shroom_king',
    bossBabyId: 'shroom_baby',
    bossBabyName: '小菇宝',
    bossBabyIcon: '🌿',
    summonId: 'summon_sporeling',
    summonHp: 180,
    stageCoins: { 1: 20, 2: 35, 3: 45 },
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
    icon: '💎',
    upperSummary: '顶部 3 棱镜通道 · 晶石共振棱柱与弹板 · 唯一捕获环 · 晶龟祭坛',
    lowerSummary: '高速水晶加速上行道 · 护盾靶牌 · 🔥 营地洞 · 双落道',
    bossName: '宝石甲壳龟',
    bossId: 'boss_gem_tortoise',
    bossBabyId: 'gem_turtle_baby',
    bossBabyName: '晶晶龟',
    bossBabyIcon: '💧',
    summonId: 'summon_crystal_mite',
    summonHp: 300,
    stageCoins: { 1: 20, 2: 40, 3: 65 },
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
    subtitle: '第 3 台 · 旋转星轮与传送涡流终局（6–8 分钟）',
    icon: '✨',
    upperSummary: '顶部 3 符文通道 · 旋转星轮分流器 · 双符文门 · 星月龙祭坛',
    lowerSummary: '星光传送涡流 · 双侧星轨上行道 · 星徽靶牌 · 🔥 营地洞',
    bossName: '瞌睡星月龙',
    bossId: 'boss_star_dragon',
    bossBabyId: 'sleepy_dragon_baby',
    bossBabyName: '眠眠龙',
    bossBabyIcon: '✨',
    summonId: 'summon_star_wisp',
    summonHp: 400,
    stageCoins: { 1: 20, 2: 45, 3: 95 },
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
];

export const TOTAL_TABLES = EXPEDITION_TABLES.length;
export const WAVES_PER_TABLE = 3;
export const WAVE_TRANSITION_DURATION = 1.8;

export function getExpeditionTable(tableNumber: TableNumber): TableExpeditionConfig {
  return EXPEDITION_TABLES.find((t) => t.tableNumber === tableNumber) ?? EXPEDITION_TABLES[0]!;
}

export const HP_PER_HEART = 10;
export const HP_PER_HALF_HEART = 5;

export function roundToHalfHeart(value: number, min = HP_PER_HALF_HEART): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.round(value / HP_PER_HALF_HEART) * HP_PER_HALF_HEART);
}

export function formatHeartsValue(hp: number): string {
  const safeHp = Number.isFinite(hp) ? Math.max(0, hp) : 0;
  const halfUnits = Math.round(safeHp / HP_PER_HALF_HEART);
  const hearts = halfUnits / 2;
  return Number.isInteger(hearts) ? String(hearts) : hearts.toFixed(1);
}

export function formatHeartsText(hp: number): string {
  return `${formatHeartsValue(hp)}❤`;
}

export const DRAIN_DAMAGE_HP = 10;
export const BASE_MAX_HP = 100;
export const STARTER_BONUS_COINS = 50;
export const DUPLICATE_CAPTURE_CANDIES = 3;
export const BONFIRE_DUPLICATE_EGG_CANDIES = 4;
export const BONFIRE_HEAL_PERCENT = 0.35;
export const WAVE_CLEAR_HEAL_HP = HP_PER_HEART;
export const STAGE_BASE_HEAL = 10;
export const STAGE_REST_HEAL_PERCENT = 0.35;
export const CROSS_TABLE_HEAL_PERCENT = 0.4;
export const CAMP_HOLE_HEAL_HP = 10;
export const CAMP_HOLE_FIRST_ENERGY = 20;
export const CAMP_HOLE_REPEAT_ENERGY = 5;
export const CHEST_BONUS_COINS = 15;
export const CHEST_BONUS_ENERGY = 30;
export const CHEST_SHIELD_SECONDS = 8;

/**
 * Deterministic Table 1 (荧光蘑菇林窟) 3-stage twin-deck encounter presets.
 * Coordinates strictly respect zero overlap with capture ring (166,210), bumpers, walls, and flippers.
 */
export function buildTable1StageEncounter(
  stage: TableStageNumber,
  variantIndex: number,
): StageEnemySpawn[] {
  const v = Math.abs(variantIndex);
  if (stage === 1) {
    const upperPairs: readonly [string, string][] = [
      ['slime_drop', 'shroom_calf'],
      ['coal_dragon', 'leaf_hedgehog'],
      ['shroom_calf', 'coal_dragon'],
    ];
    const lowerPairs: readonly [string, string][] = [
      ['shroom_calf', 'coal_dragon'],
      ['slime_drop', 'shroom_calf'],
      ['coal_dragon', 'slime_drop'],
    ];
    const [uLeft, uRight] = upperPairs[v % upperPairs.length]!;
    const [lLeft, lRight] = lowerPairs[v % lowerPairs.length]!;

    return [
      {
        creatureId: uLeft,
        x: 82,
        y: 404,
        deck: 'upper',
        radius: 19,
        maxHp: 260,
        attackDamage: 5,
        chargeDuration: 13.2,
        capturable: true,
      },
      {
        creatureId: uRight,
        x: 250,
        y: 404,
        deck: 'upper',
        radius: 19,
        maxHp: 260,
        attackDamage: 5,
        chargeDuration: 13.8,
        capturable: true,
      },
      {
        creatureId: lLeft,
        x: 106,
        y: 902,
        deck: 'lower',
        radius: 18,
        maxHp: 210,
        attackDamage: 5,
        chargeDuration: 13.4,
        capturable: false,
      },
      {
        creatureId: lRight,
        x: 212,
        y: 902,
        deck: 'lower',
        radius: 18,
        maxHp: 210,
        attackDamage: 5,
        chargeDuration: 14.0,
        capturable: false,
      },
    ];
  }

  if (stage === 2) {
    const eliteId = v % 2 === 0 ? 'clover_cat' : 'stardust_hamster';
    const guardLeft = v % 2 === 0 ? 'shroom_calf' : 'coal_dragon';
    const guardRight = v % 2 === 0 ? 'slime_drop' : 'shroom_calf';

    return [
      {
        creatureId: eliteId,
        x: 166,
        y: 146,
        deck: 'upper',
        radius: 22,
        maxHp: 510,
        attackDamage: 10,
        chargeDuration: 12.0,
        capturable: true,
        isElite: true,
      },
      {
        creatureId: guardLeft,
        x: 82,
        y: 404,
        deck: 'upper',
        radius: 18,
        maxHp: 270,
        attackDamage: 5,
        chargeDuration: 13.2,
        capturable: true,
      },
      {
        creatureId: guardRight,
        x: 250,
        y: 404,
        deck: 'upper',
        radius: 18,
        maxHp: 270,
        attackDamage: 5,
        chargeDuration: 13.8,
        capturable: true,
      },
      {
        creatureId: 'chest_stardust',
        x: 166,
        y: 856,
        deck: 'lower',
        radius: 20,
        maxHp: 330,
        attackDamage: 5,
        chargeDuration: 14.5,
        capturable: false,
        isChest: true,
        customName: '星尘宝箱怪',
      },
    ];
  }

  // Stage 3: Upper-deck Floor 1 Boss (defeating Boss immediately clears table & remaining summons)
  return [
    {
      creatureId: 'boss_shroom_king',
      x: 166,
      y: 144,
      deck: 'upper',
      radius: 26,
      maxHp: 1200,
      attackDamage: 10,
      chargeDuration: 13.5,
      capturable: false,
      isBoss: true,
    },
    {
      creatureId: 'summon_sporeling',
      x: 82,
      y: 404,
      deck: 'upper',
      radius: 17,
      maxHp: 180,
      attackDamage: 5,
      chargeDuration: 13.4,
      capturable: false,
    },
  ];
}

/**
 * Deterministic Table 2 (糖果水晶矿洞) 3-stage twin-deck encounter presets.
 */
export function buildTable2StageEncounter(
  stage: TableStageNumber,
  variantIndex: number,
): StageEnemySpawn[] {
  const v = Math.abs(variantIndex);
  if (stage === 1) {
    const upperPairs: readonly [string, string][] = [
      ['slime_drop', 'snowball_penguin'],
      ['bubble_otter', 'stardust_hamster'],
      ['snowball_penguin', 'shroom_calf'],
    ];
    const lowerPairs: readonly [string, string][] = [
      ['slime_drop', 'coal_dragon'],
      ['stardust_hamster', 'slime_drop'],
      ['shroom_calf', 'stardust_hamster'],
    ];
    const [uLeft, uRight] = upperPairs[v % upperPairs.length]!;
    const [lLeft, lRight] = lowerPairs[v % lowerPairs.length]!;

    return [
      {
        creatureId: uLeft,
        x: 82,
        y: 408,
        deck: 'upper',
        radius: 19,
        maxHp: 490,
        attackDamage: 5,
        chargeDuration: 12.6,
        capturable: true,
      },
      {
        creatureId: uRight,
        x: 250,
        y: 408,
        deck: 'upper',
        radius: 19,
        maxHp: 490,
        attackDamage: 5,
        chargeDuration: 13.2,
        capturable: true,
      },
      {
        creatureId: lLeft,
        x: 106,
        y: 902,
        deck: 'lower',
        radius: 18,
        maxHp: 400,
        attackDamage: 5,
        chargeDuration: 12.8,
        capturable: false,
      },
      {
        creatureId: lRight,
        x: 212,
        y: 902,
        deck: 'lower',
        radius: 18,
        maxHp: 400,
        attackDamage: 5,
        chargeDuration: 13.4,
        capturable: false,
      },
    ];
  }

  if (stage === 2) {
    const eliteId = v % 2 === 0 ? 'snowball_penguin' : 'lantern_wisp';
    const guardLeft = v % 2 === 0 ? 'slime_drop' : 'coal_dragon';
    const guardRight = v % 2 === 0 ? 'stardust_hamster' : 'bubble_otter';

    return [
      {
        creatureId: eliteId,
        x: 166,
        y: 146,
        deck: 'upper',
        radius: 22,
        maxHp: 1020,
        attackDamage: 10,
        chargeDuration: 11.5,
        capturable: true,
        isElite: true,
      },
      {
        creatureId: guardLeft,
        x: 82,
        y: 408,
        deck: 'upper',
        radius: 18,
        maxHp: 530,
        attackDamage: 5,
        chargeDuration: 12.6,
        capturable: true,
      },
      {
        creatureId: guardRight,
        x: 250,
        y: 408,
        deck: 'upper',
        radius: 18,
        maxHp: 530,
        attackDamage: 5,
        chargeDuration: 13.2,
        capturable: true,
      },
      {
        creatureId: 'chest_crystal',
        x: 166,
        y: 856,
        deck: 'lower',
        radius: 20,
        maxHp: 620,
        attackDamage: 5,
        chargeDuration: 14.0,
        capturable: false,
        isChest: true,
        customName: '水晶宝箱怪',
      },
    ];
  }

  return [
    {
      creatureId: 'boss_gem_tortoise',
      x: 166,
      y: 144,
      deck: 'upper',
      radius: 26,
      maxHp: 2400,
      attackDamage: 10,
      chargeDuration: 12.6,
      capturable: false,
      isBoss: true,
    },
    {
      creatureId: 'summon_crystal_mite',
      x: 250,
      y: 408,
      deck: 'upper',
      radius: 17,
      maxHp: 300,
      attackDamage: 5,
      chargeDuration: 12.6,
      capturable: false,
    },
  ];
}

/**
 * Deterministic Table 3 (星光古堡遗迹) 3-stage twin-deck encounter presets.
 */
export function buildTable3StageEncounter(
  stage: TableStageNumber,
  variantIndex: number,
): StageEnemySpawn[] {
  const v = Math.abs(variantIndex);
  if (stage === 1) {
    const upperPairs: readonly [string, string][] = [
      ['lantern_wisp', 'cotton_sheep'],
      ['ember_fox', 'lantern_wisp'],
      ['cotton_sheep', 'coal_dragon'],
    ];
    const lowerPairs: readonly [string, string][] = [
      ['stardust_hamster', 'coal_dragon'],
      ['slime_drop', 'shroom_calf'],
      ['coal_dragon', 'stardust_hamster'],
    ];
    const [uLeft, uRight] = upperPairs[v % upperPairs.length]!;
    const [lLeft, lRight] = lowerPairs[v % lowerPairs.length]!;

    return [
      {
        creatureId: uLeft,
        x: 82,
        y: 408,
        deck: 'upper',
        radius: 19,
        maxHp: 680,
        attackDamage: 5,
        chargeDuration: 11.8,
        capturable: true,
      },
      {
        creatureId: uRight,
        x: 250,
        y: 408,
        deck: 'upper',
        radius: 19,
        maxHp: 680,
        attackDamage: 5,
        chargeDuration: 12.4,
        capturable: true,
      },
      {
        creatureId: lLeft,
        x: 106,
        y: 902,
        deck: 'lower',
        radius: 18,
        maxHp: 550,
        attackDamage: 5,
        chargeDuration: 12.0,
        capturable: false,
      },
      {
        creatureId: lRight,
        x: 212,
        y: 902,
        deck: 'lower',
        radius: 18,
        maxHp: 550,
        attackDamage: 5,
        chargeDuration: 12.6,
        capturable: false,
      },
    ];
  }

  if (stage === 2) {
    const eliteId = v % 2 === 0 ? 'cotton_sheep' : 'lantern_wisp';
    const guardLeft = v % 2 === 0 ? 'clover_cat' : 'snowball_penguin';
    const guardRight = v % 2 === 0 ? 'stardust_hamster' : 'coal_dragon';

    return [
      {
        creatureId: eliteId,
        x: 166,
        y: 146,
        deck: 'upper',
        radius: 22,
        maxHp: 1380,
        attackDamage: 10,
        chargeDuration: 10.8,
        capturable: true,
        isElite: true,
      },
      {
        creatureId: guardLeft,
        x: 82,
        y: 408,
        deck: 'upper',
        radius: 18,
        maxHp: 720,
        attackDamage: 5,
        chargeDuration: 11.8,
        capturable: true,
      },
      {
        creatureId: guardRight,
        x: 250,
        y: 408,
        deck: 'upper',
        radius: 18,
        maxHp: 720,
        attackDamage: 5,
        chargeDuration: 12.4,
        capturable: true,
      },
      {
        creatureId: 'chest_starlight',
        x: 166,
        y: 856,
        deck: 'lower',
        radius: 20,
        maxHp: 820,
        attackDamage: 5,
        chargeDuration: 13.2,
        capturable: false,
        isChest: true,
        customName: '星辉宝箱怪',
      },
    ];
  }

  return [
    {
      creatureId: 'boss_star_dragon',
      x: 166,
      y: 144,
      deck: 'upper',
      radius: 26,
      maxHp: 3300,
      attackDamage: 15,
      chargeDuration: 11.6,
      capturable: false,
      isBoss: true,
    },
    {
      creatureId: 'summon_star_wisp',
      x: 82,
      y: 408,
      deck: 'upper',
      radius: 17,
      maxHp: 400,
      attackDamage: 5,
      chargeDuration: 12.0,
      capturable: false,
    },
  ];
}

export function buildTableStageEncounter(
  tableNumber: TableNumber,
  stage: TableStageNumber,
  variantIndex: number,
): StageEnemySpawn[] {
  if (tableNumber === 2) return buildTable2StageEncounter(stage, variantIndex);
  if (tableNumber === 3) return buildTable3StageEncounter(stage, variantIndex);
  return buildTable1StageEncounter(stage, variantIndex);
}

/**
 * Legacy M2 deterministic Floor 1 encounter presets (preserved for compatibility tests).
 */
export function buildFloor1Encounter(
  roomType: Exclude<MapNodeType, 'bonfire'>,
  step: number,
  variantIndex: number,
): RoomEnemySpawn[] {
  if (roomType === 'boss') {
    return [
      {
        creatureId: 'boss_shroom_king',
        x: 166,
        yRatio: 0.21,
        radius: 30,
        maxHp: 2800,
        attackDamage: FLOOR1_BIOME.enemyAttackByRoom.boss,
        chargeDuration: 9.8,
        isBoss: true,
      },
      {
        creatureId: 'summon_sporeling',
        x: 84,
        yRatio: 0.49,
        radius: 17,
        maxHp: 540,
        attackDamage: 5,
        chargeDuration: 9.0,
      },
    ];
  }

  if (roomType === 'elite') {
    const elitePrimary = variantIndex % 2 === 0 ? 'clover_cat' : 'stardust_hamster';
    const supportLeft = variantIndex % 2 === 0 ? 'shroom_calf' : 'coal_dragon';
    const supportRight = variantIndex % 2 === 0 ? 'slime_drop' : 'shroom_calf';
    return [
      {
        creatureId: elitePrimary,
        x: 166,
        yRatio: 0.21,
        radius: 23,
        maxHp: 1450,
        attackDamage: FLOOR1_BIOME.enemyAttackByRoom.elite,
        chargeDuration: 8.0,
        isElite: true,
      },
      {
        creatureId: supportLeft,
        x: 84,
        yRatio: 0.5,
        radius: 19,
        maxHp: 820,
        attackDamage: FLOOR1_BIOME.enemyAttackByRoom.normal,
        chargeDuration: 9.0,
      },
      {
        creatureId: supportRight,
        x: 248,
        yRatio: 0.5,
        radius: 19,
        maxHp: 820,
        attackDamage: FLOOR1_BIOME.enemyAttackByRoom.normal,
        chargeDuration: 9.4,
      },
    ];
  }

  if (roomType === 'treasure') {
    return [
      {
        creatureId: 'chest_stardust',
        x: 166,
        yRatio: 0.22,
        radius: 22,
        maxHp: 960,
        attackDamage: 5,
        chargeDuration: 10.0,
        isChest: true,
        customName: '星尘宝箱怪',
      },
      {
        creatureId: 'slime_drop',
        x: 92,
        yRatio: 0.5,
        radius: 18,
        maxHp: 640,
        attackDamage: FLOOR1_BIOME.enemyAttackByRoom.normal,
        chargeDuration: 9.4,
      },
      {
        creatureId: 'coal_dragon',
        x: 240,
        yRatio: 0.5,
        radius: 18,
        maxHp: 640,
        attackDamage: FLOOR1_BIOME.enemyAttackByRoom.normal,
        chargeDuration: 9.8,
      },
    ];
  }

  // Normal room: gently scales from step 1 -> step 3
  const hpScale = 1 + Math.max(0, step - 1) * 0.14;
  const presets: readonly [string, string, string][] = [
    ['slime_drop', 'shroom_calf', 'coal_dragon'],
    ['shroom_calf', 'stardust_hamster', 'slime_drop'],
    ['coal_dragon', 'slime_drop', 'shroom_calf'],
  ];
  const trio = presets[Math.abs(variantIndex) % presets.length]!;
  return [
    {
      creatureId: trio[0],
      x: 166,
      yRatio: 0.21,
      radius: 20,
      maxHp: Math.round(1080 * hpScale),
      attackDamage: FLOOR1_BIOME.enemyAttackByRoom.normal,
      chargeDuration: 9.0,
    },
    {
      creatureId: trio[1],
      x: 84,
      yRatio: 0.5,
      radius: 18,
      maxHp: Math.round(840 * hpScale),
      attackDamage: FLOOR1_BIOME.enemyAttackByRoom.normal,
      chargeDuration: 9.4,
    },
    {
      creatureId: trio[2],
      x: 248,
      yRatio: 0.5,
      radius: 18,
      maxHp: Math.round(840 * hpScale),
      attackDamage: FLOOR1_BIOME.enemyAttackByRoom.normal,
      chargeDuration: 9.8,
    },
  ];
}
