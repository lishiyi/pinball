import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BASE_MAX_HP,
  BONFIRE_DUPLICATE_EGG_CANDIES,
  CHEST_BONUS_COINS,
  DUPLICATE_CAPTURE_CANDIES,
  EXPEDITION_TABLES,
  getExpeditionTable,
  HP_PER_HALF_HEART,
  STAGE_REST_HEAL_PERCENT,
  STARTER_BONUS_COINS,
} from '../data/biomes';
import { CAMP_UPGRADES, getCampUpgradeCost } from '../data/campUpgrades';
import {
  ALL_SPRITE_CREATURE_IDS,
  COLLECTIBLE_CREATURE_IDS,
  EGG_COMMON_POOL,
  EGG_RARE_POOL,
  evaluateSquadSynergy,
  FLOOR1_EGG_POOL,
  FULL_SQUAD_CAPTURE_FALLBACK_COINS,
  getCreature,
  MAX_CREATURE_STARS,
  MAX_SKILL_LEVEL,
  SAME_ELEMENT_SYNERGY_BALL_BONUS,
  STARTER_IDS,
  TRI_ELEMENT_SYNERGY_CHARGE_BONUS,
  TRI_ELEMENT_SYNERGY_COIN_BONUS,
} from '../data/creatures';
import { buildTableStageEncounter } from '../data/encounters';
import { ALL_RELICS } from '../data/relics';
import { buildExpeditionItinerary, deriveStageSeed } from '../game/expeditionPlan';
import {
  completeStageRestAndAdvance,
  createInitialSaveWithStarter,
  evolveCreature,
  finishRunAsDefeatOrAbandon,
  flushUnbankedTableCoins,
  markHintSeen,
  markTutorialSeen,
  promoteSquadLeader,
  recordMidBattleCapture,
  recordMidBattleHpSync,
  recordWaveCheckpoint,
  rerollStageRelics,
  resolveStageCleared,
  startNewRun,
  starUpCreature,
  swapRunSquadLeader,
  swapSquadLeader,
  toggleSquadMember,
  upgradeCampFacility,
} from '../game/progression';
import { SaveManager } from '../game/saveManager';
import { CURRENT_SAVE_VERSION, migrateSave, ZERO_CAMP_LEVELS } from '../game/saveMigrations';
import type { StorageAdapter } from '../game/storageAdapter';

class MemoryStorageAdapter implements StorageAdapter {
  private readonly store = new Map<string, string>();
  async getItem(key: string): Promise<string | null> {
    return this.store.get(key) ?? null;
  }
  async setItem(key: string, value: string): Promise<boolean> {
    this.store.set(key, value);
    return true;
  }
  async removeItem(key: string): Promise<boolean> {
    this.store.delete(key);
    return true;
  }
  async keys(): Promise<string[]> {
    return Array.from(this.store.keys());
  }
}

describe('M2.5b v2 saves, 3-table expedition, unified stage rest, and checkpoints', () => {
  it('migrates v1 saves cleanly to v2 by preserving 100% of meta, dropping old activeRun, and initializing v2 fields', () => {
    const legacyV1 = {
      saveVersion: 1,
      updatedAt: 1700000000000,
      meta: {
        starterPicked: true,
        starCoins: 245,
        unlockedCreatures: ['ember_fox', 'slime_drop', 'shroom_baby'],
        candies: { slime_drop: 6 },
        squad: ['ember_fox', 'slime_drop'],
        firstClearFloors: [1],
        bestFloor: 1,
        totalRuns: 4,
        settings: { controlMode: 'one-hand', autoSkill: true },
      },
      activeRun: {
        runSeed: 999,
        floor: 1,
        map: { steps: [] },
        hp: 80,
        maxHp: 100,
        squad: ['ember_fox'],
      },
    };

    const migrated = migrateSave(legacyV1);
    expect(migrated).not.toBeNull();
    expect(migrated?.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(migrated?.activeRun).toBeNull(); // Legacy room-map activeRun discarded
    expect(migrated?.meta.starCoins).toBe(245);
    expect(migrated?.meta.unlockedCreatures).toEqual(['ember_fox', 'slime_drop', 'shroom_baby']);
    expect(migrated?.meta.candies).toEqual({ slime_drop: 6 });
    expect(migrated?.meta.squad).toEqual(['ember_fox', 'slime_drop']);
    expect(migrated?.meta.firstClearFloors).toEqual([1]);
    expect(migrated?.meta.tutorialSeen).toBe(false);
    expect(migrated?.meta.campLevels).toEqual(ZERO_CAMP_LEVELS);
    expect(migrated?.meta.creatureStars).toEqual({});
    expect(migrated?.meta.settings).toEqual({ controlMode: 'one-hand' });
  });

  it('runs Table 1 Stage 1 -> Rest -> Stage 2 (with chest) -> Rest -> Stage 3 Boss with first-clear baby & repeat candy', () => {
    let save = createInitialSaveWithStarter('ember_fox');
    expect(save.saveVersion).toBe(2);
    expect(save.meta.starCoins).toBe(STARTER_BONUS_COINS);
    expect(save.meta.tutorialSeen).toBe(false);

    save = markTutorialSeen(save);
    expect(save.meta.tutorialSeen).toBe(true);

    save = startNewRun(save, 2026);
    expect(save.activeRun?.tableNumber).toBe(1);
    expect(save.activeRun?.stage).toBe(1);
    expect(save.activeRun?.hp).toBe(BASE_MAX_HP);
    expect(save.activeRun?.rankLevel).toBe(1);
    expect(save.activeRun?.rankEnergy).toBe(0);
    expect(save.activeRun?.tableBondStacks).toBe(0);

    // Stage 1 cleared: capture 1 new + 1 duplicate
    save = resolveStageCleared(save, {
      endingHp: 74,
      capturedIds: ['slime_drop', 'slime_drop'],
    });
    expect(save.meta.unlockedCreatures).toContain('slime_drop');
    expect(save.activeRun!.squad).toEqual(['ember_fox', 'slime_drop']);
    expect(save.meta.candies.slime_drop).toBe(DUPLICATE_CAPTURE_CANDIES);
    expect(save.activeRun!.hp).toBeGreaterThan(74); // +10 stage base heal
    expect(save.activeRun!.pendingStageRest!.relicChoices.length).toBeGreaterThan(0);

    // Unified Stage 1 Rest: choose first relic + skill upgrade
    const chosenRelic = save.activeRun!.pendingStageRest!.relicChoices[0]!;
    const afterStage1 = completeStageRestAndAdvance(save, {
      chosenRelicId: chosenRelic,
      campAction: { kind: 'upgrade_skill', creatureId: 'ember_fox' },
    });
    expect(afterStage1.runCompleted).toBe(false);
    save = afterStage1.save;
    expect(save.activeRun!.stage).toBe(2);
    expect(save.activeRun!.relicIds).toContain(chosenRelic);
    expect(save.activeRun!.skillLevels.ember_fox).toBe(2);

    // Stage 2 cleared with Chest Bonus Coins (+15)
    const table1 = getExpeditionTable(1);
    save = resolveStageCleared(save, {
      endingHp: 50,
      capturedIds: ['clover_cat'],
      chestBonusCoins: CHEST_BONUS_COINS,
    });
    expect(save.activeRun!.squad).toEqual(['ember_fox', 'slime_drop', 'clover_cat']);
    expect(save.activeRun!.pendingStageRest!.coinsEarned).toBe(
      Math.round((table1.stageCoins[2] + CHEST_BONUS_COINS) * (1 + TRI_ELEMENT_SYNERGY_COIN_BONUS)),
    );

    // Unified Stage 2 Rest: heal +35%
    const hpBeforeRest = save.activeRun!.hp;
    const afterStage2 = completeStageRestAndAdvance(save, {
      chosenRelicId: null,
      campAction: { kind: 'heal' },
    });
    save = afterStage2.save;
    expect(save.activeRun!.stage).toBe(3);
    expect(save.activeRun!.hp).toBe(
      Math.min(BASE_MAX_HP, hpBeforeRest + Math.round(BASE_MAX_HP * STAGE_REST_HEAL_PERCENT)),
    );

    // Stage 3 Boss first clear -> unlocks Boss baby 小菇宝 and advances to Table 2 (+40% cross-table heal)
    save = resolveStageCleared(save, {
      endingHp: 50,
      capturedIds: [],
      rankLevel: 4,
      rankEnergy: 380,
    });
    expect(save.activeRun!.pendingStageRest!.isTableBoss).toBe(true);
    expect(save.activeRun!.pendingStageRest!.bossFirstClearBabyId).toBe(table1.bossBabyId);
    expect(save.meta.unlockedCreatures).toContain(table1.bossBabyId);
    expect(save.meta.firstClearFloors).toContain(1);

    const advancedToTable2 = completeStageRestAndAdvance(save, {
      chosenRelicId: null,
      campAction: null,
    });
    expect(advancedToTable2.runCompleted).toBe(false);
    expect(advancedToTable2.save.activeRun!.tableNumber).toBe(2);
    expect(advancedToTable2.save.activeRun!.stage).toBe(1);
    expect(advancedToTable2.save.activeRun!.rankLevel).toBe(1);
    expect(advancedToTable2.save.activeRun!.tableBondStacks).toBe(0);
    expect(advancedToTable2.save.activeRun!.hp).toBe(BASE_MAX_HP);

    // Table 2 Boss -> unlocks 晶晶龟 and advances to Table 3
    const table2 = getExpeditionTable(2);
    save = {
      ...advancedToTable2.save,
      activeRun: { ...advancedToTable2.save.activeRun!, stage: 3 },
    };
    save = resolveStageCleared(save, { endingHp: 60, capturedIds: [] });
    expect(save.activeRun!.pendingStageRest!.bossFirstClearBabyId).toBe(table2.bossBabyId);
    expect(save.meta.unlockedCreatures).toContain(table2.bossBabyId);
    const advancedToTable3 = completeStageRestAndAdvance(save, {
      chosenRelicId: null,
      campAction: null,
    });
    expect(advancedToTable3.runCompleted).toBe(false);
    expect(advancedToTable3.save.activeRun!.tableNumber).toBe(3);

    // Table 3 Boss -> unlocks 眠眠龙 and advances to Table 4 cross-table rest
    const table3 = getExpeditionTable(3);
    save = {
      ...advancedToTable3.save,
      activeRun: { ...advancedToTable3.save.activeRun!, stage: 3 },
    };
    save = resolveStageCleared(save, { endingHp: 70, capturedIds: [] });
    expect(save.activeRun!.pendingStageRest!.bossFirstClearBabyId).toBe(table3.bossBabyId);
    expect(save.meta.unlockedCreatures).toContain(table3.bossBabyId);
    expect(save.activeRun!.pendingStageRest!.relicChoices.length).toBeGreaterThan(0);
    const advancedToTable4 = completeStageRestAndAdvance(save, {
      chosenRelicId: null,
      campAction: null,
    });
    expect(advancedToTable4.runCompleted).toBe(false);
    expect(advancedToTable4.save.activeRun!.tableNumber).toBe(4);

    // Table 4 Boss -> unlocks 熔岩糯米龙 and completes the full 4-table run
    const table4 = getExpeditionTable(4);
    save = {
      ...advancedToTable4.save,
      activeRun: { ...advancedToTable4.save.activeRun!, stage: 3 },
    };
    save = resolveStageCleared(save, { endingHp: 75, capturedIds: [] });
    expect(save.activeRun!.pendingStageRest!.bossFirstClearBabyId).toBe(table4.bossBabyId);
    expect(save.meta.unlockedCreatures).toContain(table4.bossBabyId);
    expect(save.activeRun!.pendingStageRest!.relicChoices).toEqual([]);
    const runFinished = completeStageRestAndAdvance(save, {
      chosenRelicId: null,
      campAction: null,
    });
    expect(runFinished.runCompleted).toBe(true);
    expect(runFinished.save.activeRun).toBeNull();
    expect(runFinished.save.meta.firstClearFloors).toEqual([1, 2, 3, 4]);

    // Repeat Table 1 Boss clear -> +3 boss baby candies
    let repeat = startNewRun(runFinished.save, 3030);
    repeat = { ...repeat, activeRun: { ...repeat.activeRun!, stage: 3 } };
    repeat = resolveStageCleared(repeat, { endingHp: 75, capturedIds: [] });
    expect(repeat.activeRun!.pendingStageRest!.bossFirstClearBabyId).toBeNull();
    expect(repeat.activeRun!.pendingStageRest!.bossRepeatCandyId).toBe(table1.bossBabyId);
    expect(repeat.meta.candies[table1.bossBabyId]).toBe(DUPLICATE_CAPTURE_CANDIES);
  });

  it('caps skill upgrades at MAX_SKILL_LEVEL and awards +4 candies on duplicate rest egg', () => {
    let save = startNewRun(createInitialSaveWithStarter('bubble_otter'), 7777);

    // Level up skill repeatedly beyond cap
    for (let i = 0; i < 6; i += 1) {
      save = resolveStageCleared(
        { ...save, activeRun: { ...save.activeRun!, stage: 1 } },
        { endingHp: 90, capturedIds: [] },
      );
      save = completeStageRestAndAdvance(save, {
        chosenRelicId: null,
        campAction: { kind: 'upgrade_skill', creatureId: 'bubble_otter' },
      }).save;
    }
    expect(save.activeRun!.skillLevels.bubble_otter).toBe(MAX_SKILL_LEVEL);

    // Duplicate egg hatch when all egg pool creatures are unlocked -> +4 candies
    save = {
      ...save,
      meta: {
        ...save.meta,
        unlockedCreatures: ['bubble_otter', ...FLOOR1_EGG_POOL],
      },
      activeRun: { ...save.activeRun!, stage: 1 },
    };
    save = resolveStageCleared(save, { endingHp: 85, capturedIds: [] });
    const eggRes = completeStageRestAndAdvance(save, {
      chosenRelicId: null,
      campAction: { kind: 'egg' },
    });
    const totalCandies = Object.values(eggRes.save.meta.candies).reduce((a, b) => a + b, 0);
    expect(totalCandies).toBe(BONFIRE_DUPLICATE_EGG_CANDIES);
  });

  it('builds 4-table expedition itinerary and persists v2 checkpoints', async () => {
    const itinerary = buildExpeditionItinerary(1, 2, []);
    expect(itinerary).toHaveLength(4);
    expect(itinerary[0]!.state).toBe('active');
    expect(itinerary[0]!.currentStage).toBe(2);
    expect(itinerary[1]!.state).toBe('locked');
    expect(itinerary[2]!.state).toBe('locked');
    expect(itinerary[3]!.state).toBe('locked');

    expect(deriveStageSeed(1234, 1, 1, 'combat')).not.toBe(deriveStageSeed(1234, 1, 2, 'combat'));

    const adapter = new MemoryStorageAdapter();
    const mgr = new SaveManager(adapter);
    let save = startNewRun(createInitialSaveWithStarter('leaf_hedgehog'), 12345);
    save = resolveStageCleared(save, { endingHp: 80, capturedIds: ['slime_drop'] });
    await mgr.save(save);

    const loaded = await mgr.load();
    expect(loaded).not.toBeNull();
    expect(loaded?.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(loaded?.activeRun?.runSeed).toBe(12345);
    expect(loaded?.activeRun?.pendingStageRest?.clearedStage).toBe(1);
    expect(migrateSave(null)).toBeNull();
    expect(migrateSave({ saveVersion: 999, meta: {} })).toBeNull();
  });

  it('resolves M2.5c orthogonal Pokedex unlocks, in-table bond stacks (cap 3), Rank coin bonus (+5%/Rank), and Multiball carryover', () => {
    let save = createInitialSaveWithStarter('ember_fox');
    save = {
      ...save,
      meta: {
        ...save.meta,
        unlockedCreatures: ['ember_fox', 'bubble_otter', 'leaf_hedgehog'],
        squad: ['ember_fox', 'bubble_otter', 'leaf_hedgehog'],
      },
    };
    save = startNewRun(save, 9090);
    expect(save.activeRun!.squad).toHaveLength(3);

    // Capture a NEW unowned creature (clover_cat) while squad is ALREADY full (3) + duplicate ember_fox
    // With Rank Lv.5 (+20% coins) and 2 active balls (Multiball carryover)
    const table1 = getExpeditionTable(1);
    save = resolveStageCleared(save, {
      endingHp: 82,
      capturedIds: ['clover_cat', 'ember_fox', 'ember_fox', 'ember_fox'],
      chestBonusCoins: CHEST_BONUS_COINS,
      rankLevel: 5,
      rankEnergy: 600,
      activeBallCount: 2,
    });

    // 1. Out-of-run Pokedex STILL unlocks clover_cat even though squad was full!
    expect(save.meta.unlockedCreatures).toContain('clover_cat');
    expect(save.activeRun!.pendingStageRest!.newUnlocks).toContain('clover_cat');
    // Duplicate ember_fox captures award +3 candies each
    expect(save.meta.candies.ember_fox).toBe(DUPLICATE_CAPTURE_CANDIES * 3);

    // 2. In-run squad remains 3 unique pets, and bond stacks cap strictly at 3 (+24%)
    expect(save.activeRun!.squad).toEqual(['ember_fox', 'bubble_otter', 'leaf_hedgehog']);
    expect(save.activeRun!.tableBondStacks).toBe(3);

    // 3. Rank Lv.5 grants +20% coin bonus & tri-element synergy grants +15% coin bonus
    const expectedCoins = Math.round(
      Math.round((table1.stageCoins[1] + CHEST_BONUS_COINS) * 1.2) *
        (1 + TRI_ELEMENT_SYNERGY_COIN_BONUS),
    );
    expect(save.activeRun!.pendingStageRest!.coinsEarned).toBe(expectedCoins);
    expect(save.activeRun!.rankLevel).toBe(5);
    expect(save.activeRun!.rankEnergy).toBe(600);
    expect(save.activeRun!.carryMultiball).toBe(true);
  });

  it('supports 23 collectible creatures, 18 relics, evolution (5 candies), 1-5 star upgrades, 5 camp upgrades, and 34 unique WebP sprite budget', () => {
    expect(COLLECTIBLE_CREATURE_IDS).toHaveLength(23);
    const uniqueSpritePaths = new Set(
      ALL_SPRITE_CREATURE_IDS.map((id) => getCreature(id).spritePath),
    );
    expect(uniqueSpritePaths.size).toBe(34);
    expect(ALL_RELICS).toHaveLength(18);
    expect(CAMP_UPGRADES).toHaveLength(5);

    // Verify all 34 unique WebP sprites exist on disk and stay strictly < 480 KB combined
    let totalBytes = 0;
    for (const relPath of uniqueSpritePaths) {
      const spritePath = join(process.cwd(), 'public', relPath);
      expect(existsSync(spritePath), `Missing WebP sprite ${spritePath}`).toBe(true);
      totalBytes += statSync(spritePath).size;
    }
    expect(totalBytes).toBeLessThan(480 * 1024);

    // Evolution (5 candies) + 1★->5★ star-up (5+8+12+16 = 41 candies) using shared line candies
    let save = createInitialSaveWithStarter('ember_fox');
    save = {
      ...save,
      meta: {
        ...save.meta,
        starCoins: 5000,
        candies: { ember_fox: 46 },
      },
    };
    save = evolveCreature(save, 'ember_fox');
    expect(save.meta.unlockedCreatures).toContain('flame_tail_fox');
    expect(save.meta.squad).toEqual(['flame_tail_fox']);
    expect(save.meta.candies.ember_fox).toBe(41);

    for (let targetStar = 2; targetStar <= MAX_CREATURE_STARS; targetStar += 1) {
      save = starUpCreature(save, 'flame_tail_fox');
      expect(save.meta.creatureStars.flame_tail_fox).toBe(targetStar);
    }
    expect(save.meta.candies.ember_fox).toBe(0);

    // 5 camp upgrades (tent Lv.1, pocket Lv.2 -> +10 HP, 1 starting common relic, 1 relic reroll)
    save = upgradeCampFacility(save, 'tent');
    save = upgradeCampFacility(save, 'pocket');
    save = upgradeCampFacility(save, 'pocket');
    expect(save.meta.campLevels.tent).toBe(1);
    expect(save.meta.campLevels.pocket).toBe(2);

    save = startNewRun(save, 5555);
    expect(save.activeRun!.maxHp).toBe(BASE_MAX_HP + 10);
    expect(save.activeRun!.relicIds).toHaveLength(1);
    expect(save.activeRun!.relicRerollsLeft).toBe(1);

    // Verify relic reroll consumes 1 reroll token and produces 3 valid choices
    save = resolveStageCleared(save, { endingHp: 90, capturedIds: [] });
    const beforeChoices = [...save.activeRun!.pendingStageRest!.relicChoices];
    save = rerollStageRelics(save);
    expect(save.activeRun!.relicRerollsLeft).toBe(0);
    expect(save.activeRun!.pendingStageRest!.relicChoices).toHaveLength(3);
    expect(save.activeRun!.pendingStageRest!.relicChoices).not.toEqual(beforeChoices);
  });

  it('guarantees every one of the 23 collectible creatures and every candy line is reachable from any chosen starter', () => {
    const eggSet = new Set<string>([...EGG_COMMON_POOL, ...EGG_RARE_POOL]);
    const bossBabySet = new Set<string>(EXPEDITION_TABLES.map((t) => t.bossBabyId));

    // Collect every creature that actually spawns as capturable on Tables 1-4 across all variants
    const wildCapturableSet = new Set<string>();
    for (const tableNumber of [1, 2, 3, 4] as const) {
      for (const stage of [1, 2, 3] as const) {
        for (let v = 0; v < 6; v += 1) {
          for (const spawn of buildTableStageEncounter(tableNumber, stage, v)) {
            if (spawn.capturable && getCreature(spawn.creatureId).capturable) {
              wildCapturableSet.add(spawn.creatureId);
            }
          }
        }
      }
    }

    // Repeatable candy sources: wild capture (with capturable: true), egg hatch, or repeat Boss clear
    const hasRepeatableCandySource = (id: string): boolean => {
      const c = getCreature(id);
      if (wildCapturableSet.has(id) || eggSet.has(id) || bossBabySet.has(id)) return true;
      if (c.evolvedFrom) return hasRepeatableCandySource(c.evolvedFrom);
      return false;
    };

    for (const chosenStarter of STARTER_IDS) {
      const reachable = new Set<string>([
        chosenStarter,
        ...eggSet,
        ...wildCapturableSet,
        ...bossBabySet,
      ]);
      // Expand evolutions only when pre-form is reachable AND has a repeatable candy source
      for (const id of COLLECTIBLE_CREATURE_IDS) {
        const c = getCreature(id);
        if (
          c.evolvedFrom &&
          reachable.has(c.evolvedFrom) &&
          hasRepeatableCandySource(c.evolvedFrom)
        ) {
          reachable.add(id);
        }
      }

      for (const id of COLLECTIBLE_CREATURE_IDS) {
        expect(
          reachable.has(id),
          `Creature "${id}" is unreachable starting from "${chosenStarter}"`,
        ).toBe(true);
        expect(
          hasRepeatableCandySource(id),
          `Creature "${id}" lacks any repeatable candy source for evolution/star-up`,
        ).toBe(true);
      }
    }
  });

  it('guards resolveStageCleared against duplicate re-entry, tracks bossBabiesUnlockedInRun, snapshots run meta, and handles squad helpers', () => {
    let save = createInitialSaveWithStarter('ember_fox');
    save = {
      ...save,
      meta: {
        ...save.meta,
        starCoins: 2000,
        unlockedCreatures: ['ember_fox', 'bubble_otter', 'leaf_hedgehog', 'slime_drop'],
        squad: ['ember_fox'],
      },
    };
    save = upgradeCampFacility(save, 'wax');
    save = upgradeCampFacility(save, 'cookie');
    save = startNewRun(save, 4242);

    // Run snapshots wax/cookie at start
    expect(save.activeRun!.waxMultiplier).toBeCloseTo(1.05, 5);
    expect(save.activeRun!.campCaptureBonus).toBeCloseTo(0.04, 5);

    // Re-entry guard: calling resolveStageCleared twice while pendingStageRest is set must be a no-op
    const once = resolveStageCleared(save, { endingHp: 85, capturedIds: ['ember_fox'] });
    const twice = resolveStageCleared(once, { endingHp: 85, capturedIds: ['ember_fox'] });
    expect(twice).toBe(once);
    expect(twice.meta.starCoins).toBe(once.meta.starCoins);
    expect(twice.meta.candies.ember_fox).toBe(DUPLICATE_CAPTURE_CANDIES);

    // Boss clear records unlocked Boss baby on activeRun.bossBabiesUnlockedInRun for defeat/victory summary
    let bossSave = startNewRun(createInitialSaveWithStarter('leaf_hedgehog'), 5151);
    bossSave = {
      ...bossSave,
      activeRun: { ...bossSave.activeRun!, stage: 3 },
    };
    bossSave = resolveStageCleared(bossSave, { endingHp: 75, capturedIds: [] });
    expect(bossSave.activeRun!.bossBabiesUnlockedInRun).toEqual(['shroom_baby']);

    // Shared squad helpers
    expect(toggleSquadMember(['ember_fox'], 'ember_fox')).toEqual(['ember_fox']);
    expect(toggleSquadMember(['ember_fox'], 'bubble_otter')).toEqual(['ember_fox', 'bubble_otter']);
    expect(toggleSquadMember(['ember_fox', 'bubble_otter', 'leaf_hedgehog'], 'slime_drop')).toEqual(
      ['ember_fox', 'bubble_otter', 'slime_drop'],
    );
    expect(
      promoteSquadLeader(['ember_fox', 'bubble_otter', 'leaf_hedgehog'], 'leaf_hedgehog'),
    ).toEqual(['leaf_hedgehog', 'ember_fox', 'bubble_otter']);
  });

  it('attributes lucky_coin bonus to relicBonusCoins separately from rankBonusCoins at Rank Lv.1', () => {
    let save = startNewRun(createInitialSaveWithStarter('ember_fox'), 7777);
    save = {
      ...save,
      activeRun: {
        ...save.activeRun!,
        relicIds: ['lucky_coin'],
        rankLevel: 1,
        rankEnergy: 0,
      },
    };
    const table1 = getExpeditionTable(1);
    const baseCoins = table1.stageCoins[1];
    save = resolveStageCleared(save, {
      endingHp: 85,
      capturedIds: [],
      rankLevel: 1,
      rankEnergy: 0,
    });

    const pending = save.activeRun!.pendingStageRest!;
    expect(pending.rankBonusCoins).toBe(0);
    expect(pending.coinsEarned).toBe(Math.round(baseCoins * 1.2));
    expect(pending.relicBonusCoins).toBe(pending.coinsEarned - baseCoins);
  });

  it('keeps rest/cross-table/relic heals in 5-HP half-heart multiples and normalizes legacy save HP on migration', () => {
    // 1. Legacy v2 save with non-5-multiple HP (e.g. 74) and non-10-multiple maxHp (e.g. 104)
    const legacy = startNewRun(createInitialSaveWithStarter('ember_fox'), 9090);
    const rawCorrupt = {
      ...legacy,
      activeRun: {
        ...legacy.activeRun!,
        hp: 74,
        maxHp: 104,
      },
    };
    const migrated = migrateSave(rawCorrupt);
    expect(migrated?.activeRun?.maxHp).toBe(100);
    expect(migrated?.activeRun?.hp).toBe(75);
    expect((migrated?.activeRun?.hp ?? 0) % 5).toBe(0);

    // 2. Relic heals (star_clover +5, moss_cushion +10), rest heal (+35% -> 5-HP multiple), cross-table heal (+40%)
    let save = startNewRun(createInitialSaveWithStarter('ember_fox'), 9091);
    save = {
      ...save,
      activeRun: {
        ...save.activeRun!,
        maxHp: 110, // 11 hearts (Tent Lv.1); 35% of 110 = 38.5 -> rounds to 40 (4❤)
        hp: 30,
        relicIds: ['star_clover', 'moss_cushion'],
      },
    };
    save = resolveStageCleared(save, { endingHp: 30, capturedIds: [] });
    // Base stage heal 10 + star_clover 5 + moss_cushion 10 = 25 (2.5❤)
    expect(save.activeRun!.pendingStageRest!.hpHealed).toBe(25);
    expect(save.activeRun!.hp).toBe(55);
    expect(save.activeRun!.hp % 5).toBe(0);

    const restRes = completeStageRestAndAdvance(save, {
      chosenRelicId: null,
      campAction: { kind: 'heal' },
    });
    expect(restRes.save.activeRun!.hp).toBe(95); // 55 + 40 = 95
    expect(restRes.save.activeRun!.hp % 5).toBe(0);
    expect(restRes.campSummary).toContain('4❤');

    // Cross-table heal from Table 1 Boss -> Table 2
    const bossSave = resolveStageCleared(
      {
        ...restRes.save,
        activeRun: { ...restRes.save.activeRun!, stage: 3, hp: 30 },
      },
      { endingHp: 30, capturedIds: [] },
    );
    const crossRes = completeStageRestAndAdvance(bossSave, {
      chosenRelicId: null,
      campAction: null,
    });
    expect(bossSave.activeRun!.hp % 5).toBe(0);
    expect(crossRes.save.activeRun!.hp % 5).toBe(0);
    expect(crossRes.campSummary).toContain('❤');
  });

  it('swaps support directly with leader via swapSquadLeader and preserves relic coin bonuses plus legacy save migration', () => {
    expect(
      swapSquadLeader(['ember_fox', 'bubble_otter', 'leaf_hedgehog'], 'leaf_hedgehog'),
    ).toEqual(['leaf_hedgehog', 'bubble_otter', 'ember_fox']);
    expect(swapSquadLeader(['ember_fox', 'bubble_otter'], 'ember_fox')).toEqual([
      'ember_fox',
      'bubble_otter',
    ]);

    const baseSave = startNewRun(createInitialSaveWithStarter('ember_fox'), 9192);
    const relicSave: typeof baseSave = {
      ...baseSave,
      activeRun: {
        ...baseSave.activeRun!,
        squad: ['ember_fox', 'clover_cat'],
        skillLevels: { ember_fox: 1, clover_cat: 1 },
        relicIds: ['lucky_coin'],
        rankLevel: 1,
        rankEnergy: 0,
      },
    };
    const baseRes = resolveStageCleared(baseSave, {
      endingHp: 90,
      capturedIds: [],
      rankLevel: 1,
      rankEnergy: 0,
    });
    const relicRes = resolveStageCleared(relicSave, {
      endingHp: 90,
      capturedIds: [],
      rankLevel: 1,
      rankEnergy: 0,
    });

    const relicPending = relicRes.activeRun!.pendingStageRest!;
    const table1Base = getExpeditionTable(1).stageCoins[1];
    expect(relicPending.coinsEarned).toBeGreaterThan(
      baseRes.activeRun!.pendingStageRest!.coinsEarned,
    );
    expect(relicPending.relicBonusCoins).toBeGreaterThan(0);
    expect(relicPending.supportBonusCoins).toBe(0);
    expect(
      table1Base +
        (relicPending.rankBonusCoins ?? 0) +
        (relicPending.relicBonusCoins ?? 0) +
        (relicPending.supportBonusCoins ?? 0),
    ).toBe(relicPending.coinsEarned);

    // Legacy saves carrying supportBonusCoins remain cleanly migratable
    const legacySave = {
      ...relicRes,
      activeRun: {
        ...relicRes.activeRun!,
        pendingStageRest: {
          ...relicPending,
          supportBonusCoins: 7,
        },
      },
    };
    const migrated = migrateSave(legacySave);
    expect(migrated?.activeRun?.pendingStageRest?.supportBonusCoins).toBe(7);
  });

  it('persists captures and wave checkpoints immediately without losing rewards on defeat or double-counting on clear', () => {
    const table1 = getExpeditionTable(1);
    const wave1Coins = table1.stageCoins[1];
    const wave2Coins = table1.stageCoins[2];
    const wave3Coins = table1.stageCoins[3];

    let save = startNewRun(createInitialSaveWithStarter('ember_fox'), 202604);
    const startCoins = save.meta.starCoins;

    // 1. Mid-battle capture immediately unlocks Pokedex & joins squad before wave clear
    save = recordMidBattleCapture(save, 'slime_drop');
    expect(save.meta.unlockedCreatures).toContain('slime_drop');
    expect(save.activeRun!.squad).toContain('slime_drop');
    expect(save.activeRun!.capturedInRun).toEqual(['slime_drop']);

    // Duplicate capture awards candies immediately and increments tableBondStacks
    save = recordMidBattleCapture(save, 'slime_drop');
    expect(save.meta.candies.slime_drop).toBe(DUPLICATE_CAPTURE_CANDIES);
    expect(save.activeRun!.tableBondStacks).toBe(1);

    // 2. Taking damage mid-wave persists lowered HP so force-quit cannot restore full HP
    save = recordMidBattleHpSync(save, 65, 8);
    expect(save.activeRun!.hp).toBe(65);
    expect(save.meta.starCoins).toBe(startCoins + 8);
    const migratedMidWave = migrateSave(save);
    expect(migratedMidWave?.activeRun?.hp).toBe(65);
    expect(migratedMidWave?.meta.unlockedCreatures).toContain('slime_drop');

    // 3. Clearing Wave 1 advances stage checkpoint to 2 and banks Wave 1 coins
    save = recordWaveCheckpoint(save, {
      nextStage: 2,
      hp: 75,
      rankLevel: 2,
      rankEnergy: 120,
      tableBondStacks: 1,
      waveCoinsEarned: wave1Coins,
      chestBonusCoins: 8,
      wavesCleared: 1,
      activeBallCount: 1,
    });
    expect(save.activeRun!.stage).toBe(2);
    expect(save.activeRun!.hp).toBe(75);
    expect(save.activeRun!.rankLevel).toBe(2);
    expect(save.activeRun!.stagesCleared).toBe(1);
    expect(save.meta.starCoins).toBe(startCoins + wave1Coins + 8);

    // Round-trip save migration preserves checkpoint state and seenHints
    save = markHintSeen(save, 'curse-tile');
    const migratedCheckpoint = migrateSave(save);
    expect(migratedCheckpoint?.activeRun?.stage).toBe(2);
    expect(migratedCheckpoint?.activeRun?.tableWaveCoins).toBe(wave1Coins);
    expect(migratedCheckpoint?.activeRun?.tableChestCoins).toBe(8);
    expect(migratedCheckpoint?.activeRun?.tableCapturedIds).toEqual(['slime_drop', 'slime_drop']);
    expect(migratedCheckpoint?.meta.seenHints).toEqual(['curse-tile']);

    // 4. Branch A: Defeat after Wave 1 keeps caught creature, candies, and banked coins
    const flushedDefeat = flushUnbankedTableCoins(save, wave1Coins, 12);
    expect(flushedDefeat.meta.starCoins).toBe(startCoins + wave1Coins + 12);
    const afterDefeat = finishRunAsDefeatOrAbandon(flushedDefeat);
    expect(afterDefeat.activeRun).toBeNull();
    expect(afterDefeat.meta.unlockedCreatures).toContain('slime_drop');
    expect(afterDefeat.meta.candies.slime_drop).toBe(DUPLICATE_CAPTURE_CANDIES);
    expect(afterDefeat.meta.starCoins).toBe(startCoins + wave1Coins + 12);

    // 5. Branch B: Continuing through Wave 2 & Boss clear produces exact total with ZERO double-counting
    save = recordWaveCheckpoint(save, {
      nextStage: 3,
      hp: 85,
      rankLevel: 3,
      rankEnergy: 260,
      tableBondStacks: 1,
      waveCoinsEarned: wave1Coins + wave2Coins,
      chestBonusCoins: 8,
      wavesCleared: 2,
      activeBallCount: 2,
    });
    expect(save.activeRun!.stage).toBe(3);
    expect(save.activeRun!.carryMultiball).toBe(true);

    const cleared = resolveStageCleared(save, {
      endingHp: 80,
      capturedIds: ['slime_drop', 'slime_drop'],
      waveCoinsEarned: wave1Coins + wave2Coins,
      chestBonusCoins: 8,
      clearedStage: 3,
      wavesCleared: 3,
      rankLevel: 3,
      rankEnergy: 260,
    });

    // Compare against a clean single-shot clear with identical inputs -> meta coins, candies, waves must match exactly
    const baselineStart = startNewRun(createInitialSaveWithStarter('ember_fox'), 202604);
    const baseline = resolveStageCleared(baselineStart, {
      endingHp: 80,
      capturedIds: ['slime_drop', 'slime_drop'],
      waveCoinsEarned: wave1Coins + wave2Coins,
      chestBonusCoins: 8,
      clearedStage: 3,
      wavesCleared: 3,
      rankLevel: 3,
      rankEnergy: 260,
    });

    expect(cleared.meta.starCoins).toBe(baseline.meta.starCoins);
    expect(cleared.meta.candies.slime_drop).toBe(baseline.meta.candies.slime_drop);
    expect(cleared.activeRun!.coinsEarned).toBe(baseline.activeRun!.coinsEarned);
    expect(cleared.activeRun!.stagesCleared).toBe(3);
    expect(cleared.activeRun!.capturedInRun).toEqual(['slime_drop', 'slime_drop']);
    expect(cleared.activeRun!.pendingStageRest!.coinsEarned).toBe(
      baseline.activeRun!.pendingStageRest!.coinsEarned,
    );
    expect(cleared.activeRun!.pendingStageRest!.newUnlocks).toContain('slime_drop');
    expect(cleared.activeRun!.pendingStageRest!.coinsEarned).toBeGreaterThanOrEqual(
      wave1Coins + wave2Coins + wave3Coins + 8,
    );

    // Advancing to Table 2 resets per-table checkpoint accumulators cleanly
    const advanced = completeStageRestAndAdvance(cleared, {
      chosenRelicId: cleared.activeRun!.pendingStageRest!.relicChoices[0] ?? null,
      campAction: { kind: 'heal' },
    });
    expect(advanced.save.activeRun?.tableNumber).toBe(2);
    expect(advanced.save.activeRun?.stage).toBe(1);
    expect(advanced.save.activeRun?.tableBankedCoins).toBeUndefined();
    expect(advanced.save.activeRun?.tableCapturedIds).toBeUndefined();
  });

  it('swapRunSquadLeader swaps slot 0 with support slot while preserving skillLevels per creatureId', () => {
    let save = createInitialSaveWithStarter('ember_fox');
    save = startNewRun(save, 202605);
    const run = {
      ...save.activeRun!,
      squad: ['ember_fox', 'bubble_otter', 'leaf_hedgehog'],
      skillLevels: { ember_fox: 3, bubble_otter: 2, leaf_hedgehog: 4 },
    };

    const swapped = swapRunSquadLeader(run, 2);
    expect(swapped.squad).toEqual(['leaf_hedgehog', 'bubble_otter', 'ember_fox']);
    expect(swapped.skillLevels).toEqual({ ember_fox: 3, bubble_otter: 2, leaf_hedgehog: 4 });

    // Invalid slot indices are no-ops
    expect(swapRunSquadLeader(run, 0)).toBe(run);
    expect(swapRunSquadLeader(run, 3)).toBe(run);
  });

  it('evaluateSquadSynergy returns null for single/2-distinct, +8% ballDirect for same-element, and +15% coins/+10% charge for 3-distinct', () => {
    expect(evaluateSquadSynergy(['ember_fox'])).toBeNull();
    expect(evaluateSquadSynergy(['ember_fox', 'bubble_otter'])).toBeNull();

    // Two fire creatures -> same-element resonance
    const sameElem = evaluateSquadSynergy(['ember_fox', 'flame_cub', 'bubble_otter']);
    expect(sameElem?.kind).toBe('same_element');
    expect(sameElem?.element).toBe('fire');
    expect(sameElem?.ballDirectBonus).toBe(SAME_ELEMENT_SYNERGY_BALL_BONUS);
    expect(sameElem?.coinBonusMult).toBe(0);
    expect(sameElem?.ultChargeBonus).toBe(0);

    // Three distinct elements -> tri-element resonance
    const triElem = evaluateSquadSynergy(['ember_fox', 'bubble_otter', 'leaf_hedgehog']);
    expect(triElem?.kind).toBe('tri_element');
    expect(triElem?.ballDirectBonus).toBe(0);
    expect(triElem?.coinBonusMult).toBe(TRI_ELEMENT_SYNERGY_COIN_BONUS);
    expect(triElem?.ultChargeBonus).toBe(TRI_ELEMENT_SYNERGY_CHARGE_BONUS);
  });

  it('recordMidBattleCapture grants +1 skill level to lowest non-maxed teammate or +8 coins when all maxed on full squad', () => {
    let save = createInitialSaveWithStarter('ember_fox');
    save = startNewRun(save, 202606);
    save = {
      ...save,
      activeRun: {
        ...save.activeRun!,
        squad: ['ember_fox', 'bubble_otter', 'leaf_hedgehog'],
        skillLevels: { ember_fox: 2, bubble_otter: 1, leaf_hedgehog: 2 },
      },
    };

    const afterCap1 = recordMidBattleCapture(save, 'slime_drop');
    expect(afterCap1.activeRun!.skillLevels.bubble_otter).toBe(2);
    expect(afterCap1.activeRun!.tableChestCoins ?? 0).toBe(0);

    // When all 3 teammates are maxed, capture awards +8 coins
    const maxedSave = {
      ...afterCap1,
      activeRun: {
        ...afterCap1.activeRun!,
        skillLevels: {
          ember_fox: MAX_SKILL_LEVEL,
          bubble_otter: MAX_SKILL_LEVEL,
          leaf_hedgehog: MAX_SKILL_LEVEL,
        },
      },
    };
    const afterCapMax = recordMidBattleCapture(maxedSave, 'slime_drop');
    expect(afterCapMax.activeRun!.tableChestCoins).toBe(FULL_SQUAD_CAPTURE_FALLBACK_COINS);
  });

  it('keeps camp upgrade costs strictly monotonic with steeper late tiers and preserves legacy save balances/levels', () => {
    for (const cfg of CAMP_UPGRADES) {
      expect(cfg.costs).toHaveLength(cfg.maxLevel);
      for (let i = 1; i < cfg.costs.length; i += 1) {
        expect(cfg.costs[i]!).toBeGreaterThan(cfg.costs[i - 1]!);
        if (i >= 2) {
          const prevStep = cfg.costs[i - 1]! - cfg.costs[i - 2]!;
          const currStep = cfg.costs[i]! - cfg.costs[i - 1]!;
          expect(currStep).toBeGreaterThanOrEqual(prevStep);
        }
      }
      expect(getCampUpgradeCost(cfg.id, cfg.maxLevel)).toBeNull();
    }

    // Legacy v2 save with existing starCoins and already-purchased campLevels loads untouched
    const legacyRaw = {
      saveVersion: 2,
      updatedAt: 1700000000000,
      meta: {
        starCoins: 245,
        campLevels: { tent: 3, wax: 2, cookie: 1, pocket: 4, nest: 5 },
        unlockedCreatures: ['ember_fox'],
        squad: ['ember_fox'],
        candies: {},
        creatureStars: {},
        firstClearFloors: [1, 2],
        bestFloor: 2,
        tutorialSeen: true,
        seenHints: [],
      },
      activeRun: null,
    };
    const migrated = migrateSave(legacyRaw);
    expect(migrated).not.toBeNull();
    expect(migrated!.meta.starCoins).toBe(245);
    expect(migrated!.meta.campLevels).toEqual({ tent: 3, wax: 2, cookie: 1, pocket: 4, nest: 5 });
  });

  it('maintains strictly ascending T1 -> T4 HP gradients for mobs, guards, chests, summons and 5-HP atomic attacks', () => {
    const tables = [1, 2, 3, 4] as const;
    const w1Upper = tables.map(
      (t) => buildTableStageEncounter(t, 1, 0).find((e) => e.deck === 'upper')!.maxHp,
    );
    const w1Lower = tables.map(
      (t) => buildTableStageEncounter(t, 1, 0).find((e) => e.deck === 'lower')!.maxHp,
    );
    const w2Guard = tables.map(
      (t) => buildTableStageEncounter(t, 2, 0).find((e) => !e.isElite && !e.isChest)!.maxHp,
    );
    const w2Chest = tables.map(
      (t) => buildTableStageEncounter(t, 2, 0).find((e) => e.isChest)!.maxHp,
    );
    const w3Summon = tables.map((t) => getExpeditionTable(t).summonHp);

    for (const series of [w1Upper, w1Lower, w2Guard, w2Chest, w3Summon]) {
      for (let i = 1; i < series.length; i += 1) {
        expect(series[i]!).toBeGreaterThan(series[i - 1]!);
      }
    }

    for (const t of tables) {
      for (const stage of [1, 2, 3] as const) {
        for (const spawn of buildTableStageEncounter(t, stage, 0)) {
          expect(spawn.attackDamage % HP_PER_HALF_HEART).toBe(0);
        }
      }
    }
  });
});
