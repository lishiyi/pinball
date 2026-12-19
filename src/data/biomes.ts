export type MapNodeType = 'normal' | 'elite' | 'treasure' | 'bonfire' | 'boss';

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
  subtitle: '第 1 层 · 弹跳蘑菇与温暖孢子',
  bossId: 'boss_shroom_king',
  bossBabyId: 'shroom_baby',
  summonId: 'summon_sporeling',
  palette: {
    bgTop: '#3e294c',
    bgMid: '#332140',
    bgBottom: '#24162f',
    accent: '#5bd1a4',
  },
  enemyAttackByRoom: {
    normal: 5,
    elite: 8,
    boss: 10,
  },
  postBattleHeal: {
    normal: 8,
    elite: 10,
    treasure: 8,
    bossPercent: 0.25,
  },
  coinReward: {
    normal: 14,
    elite: 27,
    treasure: 20,
    boss: 40,
  },
};

export const DRAIN_DAMAGE_HP = 8;
export const BASE_MAX_HP = 100;
export const STARTER_BONUS_COINS = 50;
export const DUPLICATE_CAPTURE_CANDIES = 3;
export const BONFIRE_DUPLICATE_EGG_CANDIES = 4;
export const BONFIRE_HEAL_PERCENT = 0.4;

/**
 * Deterministic Floor 1 encounter presets for each room type and step.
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
        creatureId: 'stardust_hamster',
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
