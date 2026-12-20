import { describe, expect, it } from 'vitest';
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
  AudioEngine,
  DUNGEON_BGM_TRACKS,
  getBgmThemeForTable,
  getBgmTrackSpec,
} from '../platform/audio';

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
          starCoins: 260,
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

  it('defines 3 distinct procedural dungeon BGM tracks for Tables 1-3', () => {
    expect(DUNGEON_BGM_TRACKS).toHaveLength(3);
    expect(getBgmThemeForTable(1)).toBe('table1');
    expect(getBgmThemeForTable(2)).toBe('table2');
    expect(getBgmThemeForTable(3)).toBe('table3');

    const ids = new Set(DUNGEON_BGM_TRACKS.map((t) => t.id));
    expect(ids.size).toBe(3);
    for (const track of DUNGEON_BGM_TRACKS) {
      expect(track.leadNotes.length).toBeGreaterThanOrEqual(16);
      expect(track.bassNotes.length).toBeGreaterThanOrEqual(16);
      expect(track.stepMs).toBeGreaterThan(150);
      expect(getBgmTrackSpec(track.id).name).toBe(track.name);
    }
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
});
