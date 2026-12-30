import { describe, expect, it } from 'vitest';
import { ALL_RELICS } from '../data/relics';
import {
  computeBallVelocityStretch,
  computeBumperJellyScale,
  computeJellyScale,
} from '../engine/renderer/jellyMotion';
import { type OffscreenCanvasLike, OffscreenGlowCache } from '../engine/renderer/offscreenCache';
import {
  createInitialSaveWithStarter,
  startNewRun,
  upgradeCampFacility,
} from '../game/progression';
import { computeCrc32, decodeSaveCode, encodeSaveCode, SAVE_CODE_PREFIX } from '../game/saveCodec';
import {
  SAVE_CORRUPT_BACKUP_KEY,
  SAVE_CORRUPT_BACKUP_META_KEY,
  SAVE_STORAGE_KEY,
  SaveManager,
} from '../game/saveManager';
import { migrateSave } from '../game/saveMigrations';
import type { StorageAdapter } from '../game/storageAdapter';
import { AudioEngine, getBgmThemeForTable } from '../platform/audio';
import { DUNGEON_BGM_TRACKS, getBgmTrackSpec } from '../platform/bgmTracks';

function createMockCanvasFactory() {
  let created = 0;
  const factory = (width: number, height: number): OffscreenCanvasLike => {
    created += 1;
    const noop = () => {};
    const mockGrad = { addColorStop: noop };
    const mockCtx = {
      createRadialGradient: () => mockGrad,
      beginPath: noop,
      arc: noop,
      fill: noop,
      stroke: noop,
      moveTo: noop,
      lineTo: noop,
      closePath: noop,
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'round',
      globalAlpha: 1,
    };
    return {
      width,
      height,
      getContext: () => mockCtx as unknown as CanvasRenderingContext2D,
    };
  };
  return { factory, getCreated: () => created };
}

describe('M4 PKP1. save code codec (deflate-raw + CRC32 + base64url)', () => {
  it('matches standard IEEE 802.3 CRC32 test vector', () => {
    const bytes = new TextEncoder().encode('123456789');
    expect(computeCrc32(bytes)).toBe(0xcbf43926);
  });

  it('round-trips a full v2 save with camp upgrades and active run losslessly', async () => {
    const base = createInitialSaveWithStarter('ember_fox');
    const upgraded = upgradeCampFacility(
      {
        ...base,
        meta: {
          ...base.meta,
          starCoins: 1000,
          unlockedCreatures: ['ember_fox', 'bubble_otter', 'slime_drop', 'shroom_baby'],
          candies: { ember_fox: 7, slime_drop: 3 },
          creatureStars: { shroom_baby: 3 },
          firstClearFloors: [1, 2],
          bestFloor: 2,
          tutorialSeen: true,
        },
      },
      'tent',
    );
    const withRun = startNewRun(upgraded, 424242);

    const code = await encodeSaveCode(withRun);
    expect(code.startsWith(SAVE_CODE_PREFIX)).toBe(true);
    expect(code).toMatch(/^PKP1\.[A-Za-z0-9_-]+$/);

    // Tolerate multi-line whitespace formatting (e.g. copied from iOS Notes / WeChat)
    const wrapped = `  ${code.slice(0, 24)}\n  ${code.slice(24, 60)}\t${code.slice(60)}  `;
    const decoded = await decodeSaveCode(wrapped);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    expect(decoded.save.saveVersion).toBe(withRun.saveVersion);
    expect(decoded.save.meta).toEqual(withRun.meta);
    expect(decoded.save.activeRun).toEqual({
      ...withRun.activeRun,
      carryMultiball: false,
    });
  });

  it('rejects tampered codes with checksum-mismatch before decompression', async () => {
    const save = createInitialSaveWithStarter('leaf_hedgehog');
    const code = await encodeSaveCode(save);
    const lastChar = code.slice(-1);
    const flipped = lastChar === 'A' ? 'B' : 'A';
    const tampered = `${code.slice(0, -1)}${flipped}`;

    const result = await decodeSaveCode(tampered);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('checksum-mismatch');
    }
  });

  it('rejects empty, wrong-prefix, invalid-encoding, and oversized codes cleanly', async () => {
    const emptyRes = await decodeSaveCode('   \n ');
    expect(emptyRes.ok).toBe(false);
    if (!emptyRes.ok) expect(emptyRes.error).toBe('empty');

    const badPrefix = await decodeSaveCode('PKP0.abcdef123456');
    expect(badPrefix.ok).toBe(false);
    if (!badPrefix.ok) expect(badPrefix.error).toBe('invalid-prefix');

    const badChars = await decodeSaveCode('PKP1.hello+world/==');
    expect(badChars.ok).toBe(false);
    if (!badChars.ok) expect(badChars.error).toBe('invalid-encoding');

    const tooLarge = await decodeSaveCode(`PKP1.${'A'.repeat(40_000)}`);
    expect(tooLarge.ok).toBe(false);
    if (!tooLarge.ok) expect(tooLarge.error).toBe('too-large');
  });

  it('strips unknown creature/relic IDs, non-collectible boss IDs, and duplicates during save migration', async () => {
    const validRelicId = ALL_RELICS[0]!.id;
    const base = createInitialSaveWithStarter('ember_fox');
    const withRun = startNewRun(base, 77777);
    const polluted = {
      ...withRun,
      meta: {
        ...withRun.meta,
        unlockedCreatures: [
          'ember_fox',
          'unknown_mon',
          'boss_mushroom_king',
          'ember_fox',
          'bubble_otter',
        ],
        squad: ['unknown_mon', 'ember_fox', 'ember_fox', 'bubble_otter'],
        candies: { ember_fox: 4, fake_pet: 99, boss_mushroom_king: 10 },
        creatureStars: { ember_fox: 2, fake_pet: 5 },
      },
      activeRun: {
        ...withRun.activeRun!,
        squad: ['fake_pet', 'ember_fox', 'ember_fox', 'bubble_otter'],
        skillLevels: { ember_fox: 3, fake_pet: 4 },
        relicIds: ['bad_relic', validRelicId, validRelicId],
        capturedInRun: ['slime_drop', 'fake_pet', 'slime_drop'],
        bossBabiesUnlockedInRun: ['shroom_baby', 'boss_mushroom_king'],
        pendingStageRest: {
          tableNumber: 1 as const,
          clearedStage: 1 as const,
          coinsEarned: 20,
          chestBonusCoins: 0,
          hpHealed: 10,
          capturedIds: ['slime_drop', 'fake_pet'],
          newUnlocks: ['slime_drop', 'unknown_mon'],
          candiesEarned: { slime_drop: 3, fake_pet: 9 },
          relicChoices: [validRelicId, 'ghost_relic', validRelicId],
          bossFirstClearBabyId: 'unknown_boss_baby',
          bossRepeatCandyId: 'shroom_baby',
          isTableBoss: false,
        },
      },
    };

    const code = await encodeSaveCode(polluted);
    const decoded = await decodeSaveCode(code);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    expect(decoded.save.meta.unlockedCreatures).toEqual(['ember_fox', 'bubble_otter']);
    expect(decoded.save.meta.squad).toEqual(['ember_fox', 'bubble_otter']);
    expect(decoded.save.meta.candies).toEqual({ ember_fox: 4 });
    expect(decoded.save.meta.creatureStars).toEqual({ ember_fox: 2 });
    expect(decoded.save.activeRun?.squad).toEqual(['ember_fox', 'bubble_otter']);
    expect(decoded.save.activeRun?.skillLevels).toEqual({ ember_fox: 3, bubble_otter: 1 });
    expect(decoded.save.activeRun?.relicIds).toEqual([validRelicId]);
    expect(decoded.save.activeRun?.capturedInRun).toEqual(['slime_drop']);
    expect(decoded.save.activeRun?.bossBabiesUnlockedInRun).toEqual(['shroom_baby']);
    expect(decoded.save.activeRun?.pendingStageRest?.capturedIds).toEqual(['slime_drop']);
    expect(decoded.save.activeRun?.pendingStageRest?.newUnlocks).toEqual(['slime_drop']);
    expect(decoded.save.activeRun?.pendingStageRest?.candiesEarned).toEqual({ slime_drop: 3 });
    expect(decoded.save.activeRun?.pendingStageRest?.relicChoices).toEqual([validRelicId]);
    expect(decoded.save.activeRun?.pendingStageRest?.bossFirstClearBabyId).toBeNull();
    expect(decoded.save.activeRun?.pendingStageRest?.bossRepeatCandyId).toBe('shroom_baby');
  });
});

describe('M4 offscreen glow cache, jelly motion, and 3 dungeon BGM tracks', () => {
  it('quantizes and bounds offscreen glow/ring/sparkle caches with zero duplicate churn', () => {
    const { factory, getCreated } = createMockCanvasFactory();
    const cache = new OffscreenGlowCache(factory);

    const g1 = cache.getGlowSprite('#ffbe55', 24.2, 0.8);
    const g2 = cache.getGlowSprite('#ffbe55', 24.8, 0.8);
    expect(g1).toBe(g2);
    expect(getCreated()).toBe(1);

    const r1 = cache.getRingSprite('#5bd1a4', 32, 2.5);
    const s1 = cache.getSparkleSprite('#cfa3ff', 8);
    expect(r1).not.toBeNull();
    expect(s1).not.toBeNull();
    expect(cache.getEntryCount()).toBe(3);

    // Bounded capacity prevents unbounded canvas memory on long sessions
    for (let i = 0; i < 140; i += 1) {
      cache.getGlowSprite(`#${i.toString(16).padStart(6, '0')}`, 20, 0.7);
    }
    expect(cache.getEntryCount()).toBeLessThanOrEqual(96);
  });

  it('produces finite, volume-preserving jelly squash-stretch and velocity stretch', () => {
    for (const impact of [0, 0.25, 0.5, 0.85, 1]) {
      const jelly = computeJellyScale(impact, 1.25, 0.5);
      expect(Number.isFinite(jelly.sx)).toBe(true);
      expect(Number.isFinite(jelly.sy)).toBe(true);
      expect(jelly.sx * jelly.sy).toBeCloseTo(1, 3);
    }

    const bumpIdle = computeBumperJellyScale(0);
    expect(bumpIdle).toEqual({ sx: 1, sy: 1 });
    const bumpHit = computeBumperJellyScale(0.9);
    expect(bumpHit.sx).toBeGreaterThan(1);

    const slowBall = computeBallVelocityStretch(120, 200);
    expect(slowBall).toEqual({ angle: 0, sx: 1, sy: 1 });
    const fastBall = computeBallVelocityStretch(900, -600);
    expect(fastBall.sx).toBeGreaterThan(1.05);
    expect(fastBall.sy).toBeLessThan(1);
  });

  it('defines 5 distinct procedural dungeon BGM tracks for Tables 1-5', () => {
    expect(DUNGEON_BGM_TRACKS).toHaveLength(5);
    expect(getBgmThemeForTable(1)).toBe('table1');
    expect(getBgmThemeForTable(2)).toBe('table2');
    expect(getBgmThemeForTable(3)).toBe('table3');
    expect(getBgmThemeForTable(4)).toBe('table4');
    expect(getBgmThemeForTable(5)).toBe('table5');

    const ids = new Set(DUNGEON_BGM_TRACKS.map((t) => t.id));
    expect(ids.size).toBe(5);
    for (const track of DUNGEON_BGM_TRACKS) {
      expect(track.leadNotes.length).toBeGreaterThanOrEqual(16);
      expect(track.bassNotes.length).toBeGreaterThanOrEqual(16);
      expect(track.stepMs).toBeGreaterThan(150);
      expect(getBgmTrackSpec(track.id).name).toBe(track.name);
    }
  });

  it('migrates legacy v2 saves without Table 5 fields cleanly and preserves secretBossCleared / trueClearCount', () => {
    const legacy = migrateSave({
      saveVersion: 2,
      updatedAt: 1700000000000,
      meta: {
        starterPicked: true,
        starCoins: 240,
        unlockedCreatures: ['ember_fox'],
        candies: {},
        squad: ['ember_fox'],
        firstClearFloors: [1, 2, 3, 4],
        bestFloor: 4,
        totalRuns: 3,
        tutorialSeen: true,
        campLevels: { tent: 1, wax: 1, cookie: 0, pocket: 0, nest: 0 },
        creatureStars: {},
        settings: { controlMode: 'dual' },
      },
      activeRun: null,
    });
    expect(legacy).not.toBeNull();
    expect(legacy!.meta.secretBossCleared).toBeUndefined();
    expect(legacy!.meta.trueClearCount).toBeUndefined();

    const withTrueClear = migrateSave({
      ...legacy!,
      meta: {
        ...legacy!.meta,
        secretBossCleared: true,
        trueClearCount: 2,
      },
    });
    expect(withTrueClear?.meta.secretBossCleared).toBe(true);
    expect(withTrueClear?.meta.trueClearCount).toBe(2);
    expect(withTrueClear?.meta.firstClearFloors).toEqual([1, 2, 3, 4]);
  });

  it('stops BGM and clears bgmPlaying when AudioEngine is muted', () => {
    const engine = new AudioEngine();
    // Simulate an active playing BGM state before muting
    const internal = engine as unknown as {
      status: { bgmPlaying: boolean; muted: boolean };
      battleBgmWanted: boolean;
      manualPreviewActive: boolean;
    };
    internal.battleBgmWanted = true;
    internal.manualPreviewActive = true;
    internal.status = { ...engine.getStatus(), bgmPlaying: true, muted: false };

    engine.setMuted(true);
    expect(engine.getStatus().muted).toBe(true);
    expect(engine.getStatus().bgmPlaying).toBe(false);

    // stopPreviewBgm only clears preview state when manualPreviewActive is true
    internal.manualPreviewActive = true;
    internal.status = { ...engine.getStatus(), bgmPlaying: true, muted: false };
    engine.stopPreviewBgm();
    expect(engine.getStatus().bgmPlaying).toBe(false);
  });

  it('auto-backups corrupt JSON and unsupported higher-version saves without silent overwrite', async () => {
    const store = new Map<string, string>();
    const memoryStorage: StorageAdapter = {
      async getItem(key) {
        return store.get(key) ?? null;
      },
      async setItem(key, value) {
        store.set(key, value);
        return true;
      },
      async removeItem(key) {
        store.delete(key);
        return true;
      },
      async keys() {
        return [...store.keys()];
      },
    };

    const manager = new SaveManager(memoryStorage);

    // 1. Corrupt JSON string is preserved verbatim in backup key & surfaced as corrupt_json
    const brokenRaw = '{"saveVersion":2,"meta":{corrupt_json';
    await memoryStorage.setItem(SAVE_STORAGE_KEY, brokenRaw);
    const corruptLoaded = await manager.load();
    expect(corruptLoaded).toBeNull();
    expect(manager.getLastLoadIssue()?.kind).toBe('corrupt_json');
    expect(store.get(SAVE_CORRUPT_BACKUP_KEY)).toBe(brokenRaw);
    const meta1 = JSON.parse(store.get(SAVE_CORRUPT_BACKUP_META_KEY) ?? '{}') as {
      reason?: string;
    };
    expect(meta1.reason).toBe('corrupt_json');

    // 2. Empty primary key later must NOT overwrite or clear existing abnormal backup
    await memoryStorage.removeItem(SAVE_STORAGE_KEY);
    const emptyRes = await manager.loadWithStatus();
    expect(emptyRes.save).toBeNull();
    expect(emptyRes.issue).toBeNull();
    expect(store.get(SAVE_CORRUPT_BACKUP_KEY)).toBe(brokenRaw);

    // 3. Unknown higher saveVersion is backed up & reported as unsupported_version
    const futureRaw = JSON.stringify({
      saveVersion: 99,
      updatedAt: Date.now(),
      meta: { starterPicked: true },
      activeRun: null,
    });
    await memoryStorage.setItem(SAVE_STORAGE_KEY, futureRaw);
    const futureRes = await manager.loadWithStatus();
    expect(futureRes.save).toBeNull();
    expect(futureRes.issue?.kind).toBe('unsupported_version');
    expect(futureRes.issue?.detectedVersion).toBe(99);
    expect(store.get(SAVE_CORRUPT_BACKUP_KEY)).toBe(futureRaw);
    const backup = await manager.getCorruptBackup();
    expect(backup?.raw).toBe(futureRaw);
    expect(backup?.meta?.reason).toBe('unsupported_version');
    expect(backup?.meta?.detectedVersion).toBe(99);

    // 4. Invalid schema (valid JSON, valid version, missing meta) is backed up as invalid_schema
    //    AND all 3 distinct corrupt payloads are retained in multi-slot history!
    const badSchemaRaw = JSON.stringify({ saveVersion: 2, meta: null });
    await memoryStorage.setItem(SAVE_STORAGE_KEY, badSchemaRaw);
    const badSchemaRes = await manager.loadWithStatus();
    expect(badSchemaRes.save).toBeNull();
    expect(badSchemaRes.issue?.kind).toBe('invalid_schema');
    expect(store.get(SAVE_CORRUPT_BACKUP_KEY)).toBe(badSchemaRaw);
    const slots = await manager.listCorruptBackups();
    expect(slots.map((s) => s.raw)).toEqual([brokenRaw, futureRaw, badSchemaRaw]);
  });
});
