import { describe, expect, it } from 'vitest';
import {
  BASE_MAX_HP,
  BONFIRE_DUPLICATE_EGG_CANDIES,
  CHEST_BONUS_COINS,
  DUPLICATE_CAPTURE_CANDIES,
  getExpeditionTable,
  STAGE_REST_HEAL_PERCENT,
  STARTER_BONUS_COINS,
} from '../data/biomes';
import { MAX_SKILL_LEVEL } from '../data/creatures';
import { buildExpeditionItinerary, deriveStageSeed } from '../game/expeditionPlan';
import {
  completeStageRestAndAdvance,
  createInitialSaveWithStarter,
  markTutorialSeen,
  resolveStageCleared,
  startNewRun,
} from '../game/progression';
import { SaveManager } from '../game/saveManager';
import { CURRENT_SAVE_VERSION, migrateSave, ZERO_CAMP_LEVELS } from '../game/saveMigrations';
import type { StorageAdapter } from '../game/storageAdapter';

class MemoryStorageAdapter implements StorageAdapter {
  private readonly store = new Map<string, string>();
  async getItem(key: string): Promise<string | null> {
    return this.store.get(key) ?? null;
  }
  async setItem(key: string, value: string): Promise<void> {
    this.store.set(key, value);
  }
  async removeItem(key: string): Promise<void> {
    this.store.delete(key);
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
    expect(migrated?.meta.settings).toEqual({ controlMode: 'one-hand', autoSkill: true });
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
    expect(save.activeRun!.pendingStageRest!.coinsEarned).toBe(
      table1.stageCoins[2] + CHEST_BONUS_COINS,
    );
    expect(save.activeRun!.squad).toEqual(['ember_fox', 'slime_drop', 'clover_cat']);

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

    // Stage 3 Boss first clear -> unlocks Boss baby 小菇宝 and completes run (Tables 2 & 3 locked in M2.5b)
    save = resolveStageCleared(save, { endingHp: 68, capturedIds: [] });
    expect(save.activeRun!.pendingStageRest!.isTableBoss).toBe(true);
    expect(save.activeRun!.pendingStageRest!.bossFirstClearBabyId).toBe(table1.bossBabyId);
    expect(save.meta.unlockedCreatures).toContain(table1.bossBabyId);
    expect(save.meta.firstClearFloors).toContain(1);

    const bossFinished = completeStageRestAndAdvance(save, {
      chosenRelicId: null,
      campAction: null,
    });
    expect(bossFinished.runCompleted).toBe(true);
    expect(bossFinished.save.activeRun).toBeNull();

    // Repeat Table 1 Boss clear -> +3 boss baby candies
    let repeat = startNewRun(bossFinished.save, 3030);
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

    // Duplicate egg hatch when all Floor 1 egg pool creatures are unlocked -> +4 candies
    save = {
      ...save,
      meta: {
        ...save.meta,
        unlockedCreatures: [
          'bubble_otter',
          'slime_drop',
          'shroom_calf',
          'coal_dragon',
          'stardust_hamster',
          'clover_cat',
        ],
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

  it('builds 3-table expedition itinerary (Table 1 active, Tables 2 & 3 locked for M3) and persists v2 checkpoints', async () => {
    const itinerary = buildExpeditionItinerary(1, 2, []);
    expect(itinerary).toHaveLength(3);
    expect(itinerary[0]!.state).toBe('active');
    expect(itinerary[0]!.currentStage).toBe(2);
    expect(itinerary[1]!.state).toBe('locked');
    expect(itinerary[2]!.state).toBe('locked');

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

    // 3. Rank Lv.5 grants +20% coin bonus & persists Rank + carryMultiball into next stage
    const expectedCoins = Math.round((table1.stageCoins[1] + CHEST_BONUS_COINS) * 1.2);
    expect(save.activeRun!.pendingStageRest!.coinsEarned).toBe(expectedCoins);
    expect(save.activeRun!.rankLevel).toBe(5);
    expect(save.activeRun!.rankEnergy).toBe(600);
    expect(save.activeRun!.carryMultiball).toBe(true);
  });
});
