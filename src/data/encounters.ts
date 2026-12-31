import type { MapNodeType, StageEnemySpawn, TableNumber, TableStageNumber } from './biomes';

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
        maxHp: 400,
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
        maxHp: 400,
        attackDamage: 5,
        chargeDuration: 13.8,
        capturable: true,
      },
      {
        creatureId: lLeft,
        x: 92,
        y: 910,
        deck: 'lower',
        radius: 18,
        maxHp: 330,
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
        maxHp: 330,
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
        maxHp: 380,
        attackDamage: 5,
        chargeDuration: 13.2,
        capturable: true,
      },
      {
        creatureId: guardRight,
        x: 92,
        y: 910,
        deck: 'lower',
        radius: 18,
        maxHp: 380,
        attackDamage: 5,
        chargeDuration: 13.8,
        capturable: false,
      },
      {
        creatureId: 'chest_stardust',
        x: 166,
        y: 856,
        deck: 'lower',
        radius: 20,
        maxHp: 420,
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
      maxHp: 240,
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
        maxHp: 720,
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
        maxHp: 720,
        attackDamage: 5,
        chargeDuration: 13.2,
        capturable: true,
      },
      {
        creatureId: lLeft,
        x: 92,
        y: 910,
        deck: 'lower',
        radius: 18,
        maxHp: 600,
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
        maxHp: 600,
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
        maxHp: 740,
        attackDamage: 5,
        chargeDuration: 12.6,
        capturable: true,
      },
      {
        creatureId: guardRight,
        x: 92,
        y: 910,
        deck: 'lower',
        radius: 18,
        maxHp: 740,
        attackDamage: 5,
        chargeDuration: 13.2,
        capturable: false,
      },
      {
        creatureId: 'chest_crystal',
        x: 166,
        y: 856,
        deck: 'lower',
        radius: 20,
        maxHp: 780,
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
      maxHp: 2160,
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
      maxHp: 390,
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
        maxHp: 1000,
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
        maxHp: 1000,
        attackDamage: 5,
        chargeDuration: 12.4,
        capturable: true,
      },
      {
        creatureId: lLeft,
        x: 92,
        y: 910,
        deck: 'lower',
        radius: 18,
        maxHp: 820,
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
        maxHp: 820,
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
        maxHp: 1000,
        attackDamage: 5,
        chargeDuration: 11.8,
        capturable: true,
      },
      {
        creatureId: guardRight,
        x: 92,
        y: 910,
        deck: 'lower',
        radius: 18,
        maxHp: 1000,
        attackDamage: 5,
        chargeDuration: 12.4,
        capturable: false,
      },
      {
        creatureId: 'chest_starlight',
        x: 166,
        y: 856,
        deck: 'lower',
        radius: 20,
        maxHp: 1020,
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
      maxHp: 520,
      attackDamage: 5,
      chargeDuration: 12.0,
      capturable: false,
    },
  ];
}

/**
 * Deterministic Table 4 (熔岩锻炉) 3-stage twin-deck encounter presets.
 * Core 3-wave HP = 13,200 (W1: 1200x2 + 980x2 = 4,360; W2: 1580 + 1150x2 + 1160 = 5,040; W3 Boss: 3,800).
 * Reuses collectible fire/forge-themed wild creatures covering combo_bolt, break_power, and ult_charge_boost.
 */
export function buildTable4StageEncounter(
  stage: TableStageNumber,
  variantIndex: number,
): StageEnemySpawn[] {
  const v = Math.abs(variantIndex);
  if (stage === 1) {
    const upperPairs: readonly [string, string][] = [
      ['cinder_ferret', 'magma_beetle'],
      ['magma_beetle', 'coal_dragon'],
      ['cinder_ferret', 'lantern_wisp'],
    ];
    const lowerPairs: readonly [string, string][] = [
      ['magma_beetle', 'coal_dragon'],
      ['cinder_ferret', 'magma_beetle'],
      ['coal_dragon', 'cinder_ferret'],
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
        maxHp: 1200,
        attackDamage: 5,
        chargeDuration: 11.2,
        capturable: true,
        customName: '煤渣小恶魔',
      },
      {
        creatureId: uRight,
        x: 250,
        y: 404,
        deck: 'upper',
        radius: 19,
        maxHp: 1200,
        attackDamage: 5,
        chargeDuration: 12.0,
        capturable: true,
        customName: '煤渣小恶魔',
      },
      {
        creatureId: lLeft,
        x: 92,
        y: 910,
        deck: 'lower',
        radius: 19,
        maxHp: 980,
        attackDamage: 5,
        chargeDuration: 11.4,
        capturable: false,
        customName: '铁壳熔岩蟹',
      },
      {
        creatureId: lRight,
        x: 212,
        y: 902,
        deck: 'lower',
        radius: 19,
        maxHp: 980,
        attackDamage: 5,
        chargeDuration: 12.0,
        capturable: false,
        customName: '铁壳熔岩蟹',
      },
    ];
  }

  if (stage === 2) {
    const elitePool = ['cinder_ferret', 'magma_beetle', 'lantern_wisp'] as const;
    const guardPairs: readonly [string, string][] = [
      ['magma_beetle', 'coal_dragon'],
      ['cinder_ferret', 'magma_beetle'],
      ['lantern_wisp', 'cinder_ferret'],
    ];
    const eliteId = elitePool[v % elitePool.length]!;
    const [guardLeft, guardRight] = guardPairs[v % guardPairs.length]!;

    return [
      {
        creatureId: eliteId,
        x: 166,
        y: 146,
        deck: 'upper',
        radius: 23,
        maxHp: 1580,
        attackDamage: 10,
        chargeDuration: 10.2,
        capturable: true,
        isElite: true,
        customName: '熔炉重锤魔像',
      },
      {
        creatureId: guardLeft,
        x: 82,
        y: 404,
        deck: 'upper',
        radius: 19,
        maxHp: 1150,
        attackDamage: 5,
        chargeDuration: 11.2,
        capturable: true,
        customName: '炽铜火卫',
      },
      {
        creatureId: guardRight,
        x: 92,
        y: 910,
        deck: 'lower',
        radius: 19,
        maxHp: 1150,
        attackDamage: 5,
        chargeDuration: 11.2,
        capturable: false,
        customName: '炽铜火卫',
      },
      {
        creatureId: 'chest_stardust',
        x: 166,
        y: 896,
        deck: 'lower',
        radius: 20,
        maxHp: 1160,
        attackDamage: 10,
        chargeDuration: 10.8,
        capturable: false,
        isChest: true,
        customName: '秘银铸币箱怪',
      },
    ];
  }

  return [
    {
      creatureId: 'boss_magma_smith',
      x: 166,
      y: 144,
      deck: 'upper',
      radius: 26,
      maxHp: 3800,
      attackDamage: 15,
      chargeDuration: 11.0,
      capturable: false,
      isBoss: true,
    },
    {
      creatureId: 'summon_ember_golem',
      x: 82,
      y: 404,
      deck: 'upper',
      radius: 17,
      maxHp: 600,
      attackDamage: 5,
      chargeDuration: 11.4,
      capturable: false,
    },
  ];
}

export const TABLE5_PHASE_MAX_HP: readonly [number, number, number] = [2700, 2900, 2700];
export const TABLE5_BOSS_MAX_HP =
  TABLE5_PHASE_MAX_HP[0] + TABLE5_PHASE_MAX_HP[1] + TABLE5_PHASE_MAX_HP[2];
export const TABLE5_BOSS_POS = { x: 166, y: 796 } as const;
export const TABLE5_BOSS_RADIUS = 28;
export const TABLE5_P1_ANCHOR_HP = 550;
export const TABLE5_P1_ANCHOR_RADIUS = 17;
export const TABLE5_P1_ANCHOR_LEFT_POS = { x: 94, y: 852 } as const;
export const TABLE5_P1_ANCHOR_RIGHT_POS = { x: 238, y: 852 } as const;
export const TABLE5_P2_GUARD_HP = 480;
export const TABLE5_P2_GUARD_RADIUS = 16;
export const TABLE5_P2_DOLL_HP = 520;
export const TABLE5_P3_SHARD_HP = 420;

/**
 * Deterministic Table 5 (幽影钟楼 / Shadow Belfry) single-screen 3-bar secret true boss encounter.
 * Starts directly in Phase I (铜钟封印) with giant Boss 「时骸钟楼领主」 (r=28 at 166, 796)
 * flanked by two solid Clock Anchor Shield Towers at (94, 852) and (238, 852) (r=17).
 */
export function buildTable5StageEncounter(): StageEnemySpawn[] {
  return [
    {
      creatureId: 'boss_clockwork_lord',
      x: TABLE5_BOSS_POS.x,
      y: TABLE5_BOSS_POS.y,
      deck: 'lower',
      radius: TABLE5_BOSS_RADIUS,
      maxHp: TABLE5_PHASE_MAX_HP[0],
      attackDamage: 10,
      chargeDuration: 10.5,
      capturable: false,
      isBoss: true,
    },
    {
      creatureId: 'summon_belfry_anchor',
      x: TABLE5_P1_ANCHOR_LEFT_POS.x,
      y: TABLE5_P1_ANCHOR_LEFT_POS.y,
      deck: 'lower',
      radius: TABLE5_P1_ANCHOR_RADIUS,
      maxHp: TABLE5_P1_ANCHOR_HP,
      attackDamage: 5,
      chargeDuration: 11.5,
      capturable: false,
      customName: '钟锚盾塔·左',
    },
    {
      creatureId: 'summon_belfry_anchor',
      x: TABLE5_P1_ANCHOR_RIGHT_POS.x,
      y: TABLE5_P1_ANCHOR_RIGHT_POS.y,
      deck: 'lower',
      radius: TABLE5_P1_ANCHOR_RADIUS,
      maxHp: TABLE5_P1_ANCHOR_HP,
      attackDamage: 5,
      chargeDuration: 11.5,
      capturable: false,
      customName: '钟锚盾塔·右',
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
  if (tableNumber === 4) return buildTable4StageEncounter(stage, variantIndex);
  if (tableNumber === 5) return buildTable5StageEncounter();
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
