import { describe, expect, it } from 'vitest';
import {
  BASE_MAX_HP,
  BONFIRE_DUPLICATE_EGG_CANDIES,
  DUPLICATE_CAPTURE_CANDIES,
  FLOOR1_BIOME,
  STARTER_BONUS_COINS,
} from '../data/biomes';
import { MAX_SKILL_LEVEL } from '../data/creatures';
import {
  applyBonfireAction,
  claimRewardAndAdvance,
  createInitialSaveWithStarter,
  resolveBattleVictory,
  selectMapNode,
  startNewRun,
} from '../game/progression';
import { SaveManager } from '../game/saveManager';
import { CURRENT_SAVE_VERSION, migrateSave } from '../game/saveMigrations';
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

describe('M2 progression, bonfire, Boss first-clear, and async save persistence', () => {
  it('adopts starter with +50 coins, auto-joins new captures up to 3, and converts duplicates to +3 candies', () => {
    let save = createInitialSaveWithStarter('ember_fox');
    expect(save.meta.starCoins).toBe(STARTER_BONUS_COINS);
    expect(save.meta.squad).toEqual(['ember_fox']);

    save = startNewRun(save, 2026);
    expect(save.activeRun?.hp).toBe(BASE_MAX_HP);

    const step1Node = save.activeRun!.map.steps[0]![0]!;
    save = selectMapNode(save, step1Node.id);

    // Capture 1 new wild creature (slime_drop) + 1 duplicate (slime_drop again)
    save = resolveBattleVictory(save, step1Node, 82, ['slime_drop', 'slime_drop']);
    expect(save.meta.unlockedCreatures).toContain('slime_drop');
    expect(save.activeRun!.squad).toEqual(['ember_fox', 'slime_drop']);
    expect(save.meta.candies.slime_drop).toBe(DUPLICATE_CAPTURE_CANDIES);
    expect(save.activeRun!.hp).toBeGreaterThan(82); // Post-battle heal applied
    expect(save.activeRun!.pendingReward!.relicChoices.length).toBeGreaterThan(0);

    // Claim first relic choice
    const chosenRelic = save.activeRun!.pendingReward!.relicChoices[0]!;
    const claimed = claimRewardAndAdvance(save, chosenRelic);
    expect(claimed.runCompleted).toBe(false);
    expect(claimed.save.activeRun!.relicIds).toContain(chosenRelic);
  });

  it('handles bonfire heal (+40%), egg hatch, and skill upgrade capped at Lv.4', () => {
    let save = createInitialSaveWithStarter('bubble_otter');
    save = startNewRun(save, 9988);
    const bonfireNode = save.activeRun!.map.steps[3]!.find((n) => n.type === 'bonfire')!;

    // Test heal +40%
    const damagedSave = {
      ...save,
      activeRun: { ...save.activeRun!, hp: 40, pendingBonfireNodeId: bonfireNode.id },
    };
    const healed = applyBonfireAction(damagedSave, { kind: 'heal' });
    expect(healed.save.activeRun!.hp).toBe(80);

    // Test skill upgrade up to MAX_SKILL_LEVEL
    let leveled: typeof save = {
      ...save,
      activeRun: { ...save.activeRun!, pendingBonfireNodeId: bonfireNode.id },
    };
    for (let i = 0; i < 6; i += 1) {
      leveled = applyBonfireAction(
        {
          ...leveled,
          activeRun: { ...leveled.activeRun!, pendingBonfireNodeId: bonfireNode.id },
        },
        { kind: 'upgrade_skill', creatureId: 'bubble_otter' },
      ).save;
    }
    expect(leveled.activeRun!.skillLevels.bubble_otter).toBe(MAX_SKILL_LEVEL);

    // Test duplicate egg -> +4 candies
    const allUnlocked = {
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
      activeRun: { ...save.activeRun!, pendingBonfireNodeId: bonfireNode.id },
    };
    const hatched = applyBonfireAction(allUnlocked, { kind: 'egg' });
    const totalCandies = Object.values(hatched.save.meta.candies).reduce((a, b) => a + b, 0);
    expect(totalCandies).toBe(BONFIRE_DUPLICATE_EGG_CANDIES);
  });

  it('awards Boss baby on first Floor 1 clear and +3 candies on repeat clear', () => {
    let save = createInitialSaveWithStarter('leaf_hedgehog');
    save = startNewRun(save, 555);
    const bossNode = save.activeRun!.map.steps[4]![0]!;

    // First clear
    save = resolveBattleVictory(save, bossNode, 70, []);
    expect(save.activeRun!.pendingReward!.bossFirstClearBabyId).toBe(FLOOR1_BIOME.bossBabyId);
    expect(save.meta.unlockedCreatures).toContain(FLOOR1_BIOME.bossBabyId);
    expect(save.meta.firstClearFloors).toContain(1);
    const firstFinish = claimRewardAndAdvance(save, null);
    expect(firstFinish.runCompleted).toBe(true);
    expect(firstFinish.save.activeRun).toBeNull();

    // Repeat clear -> +3 boss baby candies
    let repeatSave = startNewRun(firstFinish.save, 556);
    const repeatBoss = repeatSave.activeRun!.map.steps[4]![0]!;
    repeatSave = resolveBattleVictory(repeatSave, repeatBoss, 75, []);
    expect(repeatSave.activeRun!.pendingReward!.bossFirstClearBabyId).toBeNull();
    expect(repeatSave.activeRun!.pendingReward!.bossRepeatCandyId).toBe(FLOOR1_BIOME.bossBabyId);
    expect(repeatSave.meta.candies[FLOOR1_BIOME.bossBabyId]).toBe(DUPLICATE_CAPTURE_CANDIES);
  });

  it('persists and restores checkpointed runs via async SaveManager and rejects malformed saves', async () => {
    const adapter = new MemoryStorageAdapter();
    const mgr = new SaveManager(adapter);

    const save = startNewRun(createInitialSaveWithStarter('ember_fox'), 12345);
    await mgr.save(save);

    const loaded = await mgr.load();
    expect(loaded).not.toBeNull();
    expect(loaded?.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(loaded?.activeRun?.runSeed).toBe(12345);
    expect(loaded?.meta.starCoins).toBe(STARTER_BONUS_COINS);

    expect(migrateSave(null)).toBeNull();
    expect(migrateSave({ saveVersion: 999, meta: {} })).toBeNull();
  });
});
