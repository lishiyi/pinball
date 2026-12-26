import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../platform/audio';
import { BGM_ASSET_MANIFEST, getBgmManifestEntry } from '../platform/bgmManifest';
import {
  ALL_BGM_TRACKS,
  BGM_STINGERS,
  type BgmIntensity,
  CAMP_BGM_TRACK,
  DUNGEON_BGM_TRACKS,
  getBgmThemeForTable,
  getBgmTrackSpec,
  getBusFilterCutoffHz,
  getEffectiveStepDurationSec,
  getScaleDegreeFreq,
  noteToFreq,
} from '../platform/bgmTracks';

describe('procedural 4-voice BGM track library (bgmTracks.ts)', () => {
  it('defines 4 dungeon tracks (T1-T4) with equal 4-voice arrangements, holds, and multi-section variation', () => {
    expect(DUNGEON_BGM_TRACKS).toHaveLength(4);
    expect(ALL_BGM_TRACKS).toHaveLength(5);
    expect(getBgmThemeForTable(1)).toBe('table1');
    expect(getBgmThemeForTable(2)).toBe('table2');
    expect(getBgmThemeForTable(3)).toBe('table3');
    expect(getBgmThemeForTable(4)).toBe('table4');
    expect(getBgmTrackSpec('camp')).toBe(CAMP_BGM_TRACK);

    // External MP3 manifest registers all 4 dungeon themes + camp with procedural fallback
    expect(getBgmManifestEntry('table4').assetPath).toBe('audio/table4.mp3');
    expect(BGM_ASSET_MANIFEST.table4.fallback).toBe('procedural');

    const bpms = new Set<number>();
    for (const track of DUNGEON_BGM_TRACKS) {
      bpms.add(track.bpm);
      expect(getBgmTrackSpec(track.id)).toBe(track);

      const trackLen = track.leadNotes.length;
      expect(trackLen).toBeGreaterThanOrEqual(64);

      // Equal step counts across all 4 voices and hold arrays
      expect(track.leadNotes).toHaveLength(trackLen);
      expect(track.leadHolds).toHaveLength(trackLen);
      expect(track.arpNotes).toHaveLength(trackLen);
      expect(track.arpHolds).toHaveLength(trackLen);
      expect(track.bassNotes).toHaveLength(trackLen);
      expect(track.bassHolds).toHaveLength(trackLen);
      expect(track.percSteps).toHaveLength(trackLen);

      // Verify sustain (~) notation produced real multi-step held notes
      expect(track.leadHolds.some((h) => h >= 2)).toBe(true);
      expect(track.bassHolds.some((h) => h >= 2)).toBe(true);

      // Verify A, A', B, and C sections all differ
      const split = track.sectionLength;
      expect(split).toBeGreaterThanOrEqual(16);
      expect(trackLen).toBe(split * 4);
      const sectionA = track.leadNotes.slice(0, split);
      const sectionAPrime = track.leadNotes.slice(split, split * 2);
      const sectionB = track.leadNotes.slice(split * 2, split * 3);
      const sectionC = track.leadNotes.slice(split * 3, split * 4);
      expect(sectionA).not.toEqual(sectionAPrime);
      expect(sectionA).not.toEqual(sectionB);
      expect(sectionB).not.toEqual(sectionC);

      // Every non-null frequency must be finite and within sane audible bounds
      const melodicVoices = [track.leadNotes, track.arpNotes, track.bassNotes];
      for (const voice of melodicVoices) {
        let nonNullCount = 0;
        for (const freq of voice) {
          if (freq === null) continue;
          nonNullCount += 1;
          expect(Number.isFinite(freq)).toBe(true);
          expect(freq).toBeGreaterThanOrEqual(50);
          expect(freq).toBeLessThanOrEqual(4000);
        }
        expect(nonNullCount).toBeGreaterThan(0);
      }

      // Every track has non-empty percussion steps and valid spatial delay parameters
      const percHits = track.percSteps.filter((hit) => hit !== null);
      expect(percHits.length).toBeGreaterThan(0);
      expect(track.delayFeedback).toBeGreaterThan(0);
      expect(track.delayFeedback).toBeLessThan(0.5);
      expect(track.delayWet).toBeGreaterThan(0);
      expect(track.delayWet).toBeLessThan(0.35);

      // Timbre & envelope parameters are valid and click-safe
      for (const timbre of [track.leadTimbre, track.arpTimbre, track.bassTimbre]) {
        expect(timbre.attackSec).toBeGreaterThan(0);
        expect(timbre.releaseSec).toBeGreaterThan(timbre.attackSec);
        expect(timbre.filterCutoffHz).toBeGreaterThan(100);
        expect(timbre.gain).toBeGreaterThan(0);
        expect(timbre.gain).toBeLessThan(0.5);
      }
    }

    // Table 4 Magma Forge uses 134 BPM E Phrygian (degree 1 = F4 ~349.23Hz)
    const t4 = getBgmTrackSpec('table4');
    expect(t4.bpm).toBe(134);
    expect(t4.scaleMode).toBe('phrygian');
    expect(getScaleDegreeFreq(t4, 0)).toBeCloseTo(329.63, 1);
    expect(getScaleDegreeFreq(t4, 1)).toBeCloseTo(349.23, 1);

    // Distinct tempo identity per table
    expect(bpms.size).toBe(4);

    // Camp ambient track is softer, slower, and 64-step 4-voice aligned
    expect(CAMP_BGM_TRACK.bpm).toBeLessThan(DUNGEON_BGM_TRACKS[0]!.bpm);
    expect(CAMP_BGM_TRACK.gainScale).toBeLessThan(1);
    expect(CAMP_BGM_TRACK.leadNotes).toHaveLength(64);
    expect(CAMP_BGM_TRACK.arpNotes).toHaveLength(64);
    expect(CAMP_BGM_TRACK.bassNotes).toHaveLength(64);
    expect(CAMP_BGM_TRACK.percSteps).toHaveLength(64);
  });

  it('scales tempo and bus filter brightness cleanly across all 4 combat intensities', () => {
    for (const track of DUNGEON_BGM_TRACKS) {
      const normalDur = getEffectiveStepDurationSec(track, 'normal');
      const bossDur = getEffectiveStepDurationSec(track, 'boss');
      const multiballDur = getEffectiveStepDurationSec(track, 'multiball');
      const bossMultiballDur = getEffectiveStepDurationSec(track, 'boss_multiball');

      expect(bossDur).toBeLessThan(normalDur);
      expect(multiballDur).toBeLessThan(normalDur);
      expect(bossMultiballDur).toBeLessThan(bossDur);
      // Boss tempo boost stays around +5%
      const bossRatio = normalDur / bossDur;
      expect(bossRatio).toBeGreaterThanOrEqual(1.04);
      expect(bossRatio).toBeLessThanOrEqual(1.07);

      const normalCutoff = getBusFilterCutoffHz(track, 'normal');
      const bossCutoff = getBusFilterCutoffHz(track, 'boss');
      const multiballCutoff = getBusFilterCutoffHz(track, 'multiball');
      const bossMultiballCutoff = getBusFilterCutoffHz(track, 'boss_multiball');
      expect(bossCutoff).toBeGreaterThan(normalCutoff);
      expect(multiballCutoff).toBeGreaterThan(bossCutoff);
      expect(bossMultiballCutoff).toBeGreaterThanOrEqual(multiballCutoff);
    }
  });

  it('parses scientific pitch names, sustain ties, scale degrees, and stingers cleanly', () => {
    expect(noteToFreq('A4')).toBeCloseTo(440, 2);
    expect(noteToFreq('C5')).toBeCloseTo(523.25, 2);
    expect(noteToFreq('Bb4')).toBeCloseTo(466.16, 2);
    expect(noteToFreq('F#4')).toBeCloseTo(369.99, 2);
    expect(noteToFreq(null)).toBeNull();
    expect(noteToFreq('-')).toBeNull();
    expect(noteToFreq('~')).toBeNull();
    expect(() => noteToFreq('H9')).toThrow();

    // Table 1 (C major) degree 0 -> C4, degree 4 -> G4, degree 7 -> C5
    const t1 = getBgmTrackSpec('table1');
    expect(getScaleDegreeFreq(t1, 0)).toBeCloseTo(261.63, 1);
    expect(getScaleDegreeFreq(t1, 4)).toBeCloseTo(392.0, 1);
    expect(getScaleDegreeFreq(t1, 7)).toBeCloseTo(523.25, 1);

    // Table 3 (G minor) degree 2 is Bb4 (minor 3rd)
    const t3 = getBgmTrackSpec('table3');
    expect(getScaleDegreeFreq(t3, 2)).toBeCloseTo(466.16, 1);

    // All musical stingers have non-empty timed note sequences
    for (const key of ['boss_intro', 'victory', 'defeat'] as const) {
      expect(BGM_STINGERS[key].length).toBeGreaterThanOrEqual(4);
      for (const note of BGM_STINGERS[key]) {
        expect(note.durationSec).toBeGreaterThan(0);
        expect(note.gain).toBeGreaterThan(0);
      }
    }
  });
});

describe('AudioEngine adaptive BGM context and lifecycle safety', () => {
  it('switches across tables 1/2/3/4 and intensities without throwing or resetting step mid-bar', () => {
    const engine = new AudioEngine();
    const internal = engine as unknown as {
      status: ReturnType<AudioEngine['getStatus']>;
      bgmStep: number;
    };

    const tables: readonly (1 | 2 | 3 | 4)[] = [1, 2, 3, 4];
    const intensities: readonly BgmIntensity[] = ['normal', 'boss', 'multiball', 'boss_multiball'];

    for (const tableNumber of tables) {
      for (const intensity of intensities) {
        expect(() => engine.setBgmContext({ tableNumber, intensity })).not.toThrow();
        const status = engine.getStatus();
        expect(status.bgmTheme).toBe(getBgmThemeForTable(tableNumber));
        expect(status.bgmIntensity).toBe(intensity);
      }
    }
    expect(() => engine.playAnvilStrike(false)).not.toThrow();
    expect(() => engine.playAnvilStrike(true)).not.toThrow();

    // Changing intensity on the same table preserves current step position for seamless transition
    engine.setBgmContext({ tableNumber: 2, intensity: 'normal' });
    internal.status = { ...engine.getStatus(), bgmPlaying: true };
    internal.bgmStep = 19;
    engine.setBgmContext({ tableNumber: 2, intensity: 'boss_multiball' });
    expect(engine.getStatus().bgmTheme).toBe('table2');
    expect(engine.getStatus().bgmIntensity).toBe('boss_multiball');
    expect(internal.bgmStep).toBe(19);

    // Optional external source mode extension point updates status cleanly
    expect(engine.getStatus().bgmSourceMode).toBe('procedural');
    engine.setBgmSourceMode('external');
    expect(engine.getStatus().bgmSourceMode).toBe('external');
    engine.setBgmSourceMode('procedural');
    expect(engine.getStatus().bgmSourceMode).toBe('procedural');
  });

  it('yields camp ambient BGM cleanly to active battle BGM and manual previews', () => {
    const engine = new AudioEngine();
    const internal = engine as unknown as {
      status: ReturnType<AudioEngine['getStatus']>;
      manualPreviewActive: boolean;
    };

    // Entering camp/map sets theme to 'camp' when idle
    engine.setAmbientBgmActive(true);
    expect(engine.getStatus().bgmTheme).toBe('camp');
    expect(engine.getStatus().bgmIntensity).toBe('normal');

    // Battle BGM takes priority over camp ambient
    engine.setBattleBgmActive(true, 3, 'boss');
    expect(engine.getStatus().bgmTheme).toBe('table3');
    expect(engine.getStatus().bgmIntensity).toBe('boss');

    // Camp request while battle is active does not hijack theme
    engine.setAmbientBgmActive(true);
    expect(engine.getStatus().bgmTheme).toBe('table3');

    // Leaving battle and enabling manual preview also keeps camp from hijacking
    engine.setBattleBgmActive(false, 3, 'boss');
    internal.manualPreviewActive = true;
    internal.status = { ...engine.getStatus(), bgmTheme: 'table2', bgmPlaying: true };
    engine.setAmbientBgmActive(true);
    expect(engine.getStatus().bgmTheme).toBe('table2');
  });

  it('stops scheduler and clears bgmPlaying immediately on mute, and restores on unmute', () => {
    const engine = new AudioEngine();
    const internal = engine as unknown as {
      status: ReturnType<AudioEngine['getStatus']>;
      battleBgmWanted: boolean;
      manualPreviewActive: boolean;
      bgmSchedulerTimer: number | null;
    };

    internal.battleBgmWanted = true;
    internal.manualPreviewActive = true;
    internal.status = {
      ...engine.getStatus(),
      unlocked: true,
      bgmEnabled: true,
      bgmPlaying: true,
      muted: false,
    };

    engine.setMuted(true);
    expect(engine.getStatus().muted).toBe(true);
    expect(engine.getStatus().bgmPlaying).toBe(false);
    expect(internal.bgmSchedulerTimer).toBeNull();
    expect(internal.manualPreviewActive).toBe(false);

    // Unmuting while battle BGM is wanted automatically resumes playing state
    engine.setMuted(false);
    expect(engine.getStatus().muted).toBe(false);
    expect(engine.getStatus().bgmPlaying).toBe(true);
  });

  it('resets manual preview cleanly via stopPreviewBgm without affecting non-preview battle BGM', () => {
    const engine = new AudioEngine();
    const internal = engine as unknown as {
      status: ReturnType<AudioEngine['getStatus']>;
      manualPreviewActive: boolean;
    };

    // Non-preview battle playback should remain untouched by stopPreviewBgm()
    internal.manualPreviewActive = false;
    internal.status = { ...engine.getStatus(), bgmPlaying: true, muted: false };
    engine.stopPreviewBgm();
    expect(engine.getStatus().bgmPlaying).toBe(true);

    // Active preview stops cleanly on stopPreviewBgm()
    internal.manualPreviewActive = true;
    engine.stopPreviewBgm();
    expect(engine.getStatus().bgmPlaying).toBe(false);
    expect(internal.manualPreviewActive).toBe(false);
  });

  it('isolates retiring and incoming BGM graphs on consecutive track switches without hard-jumping gain', async () => {
    const { AudioEngine: EngineCtor } = await import('../platform/audio');
    const bgmSynth = await import('../platform/bgmSynth');
    const engine = new EngineCtor();

    const createMockParam = (initial = 1) => {
      const ops: Array<{ op: string; args: unknown[] }> = [];
      return {
        value: initial,
        ops,
        cancelScheduledValues(t: number) {
          ops.push({ op: 'cancel', args: [t] });
        },
        cancelAndHoldAtTime(t: number) {
          ops.push({ op: 'hold', args: [t] });
        },
        setValueAtTime(v: number, t: number) {
          this.value = v;
          ops.push({ op: 'set', args: [v, t] });
        },
        linearRampToValueAtTime(v: number, t: number) {
          ops.push({ op: 'ramp', args: [v, t] });
        },
        setTargetAtTime(v: number, t: number, tc: number) {
          ops.push({ op: 'target', args: [v, t, tc] });
        },
      };
    };

    const createdGains: Array<ReturnType<typeof createMockParam>> = [];
    const mockCtx = {
      state: 'running',
      currentTime: 10,
      sampleRate: 44100,
      destination: {},
      createGain() {
        const gain = createMockParam(1);
        createdGains.push(gain);
        return { gain, connect() {}, disconnect() {} };
      },
      createBiquadFilter() {
        return {
          type: 'lowpass',
          frequency: createMockParam(1000),
          Q: createMockParam(1),
          connect() {},
          disconnect() {},
        };
      },
      createDelay() {
        return { delayTime: createMockParam(0.2), connect() {}, disconnect() {} };
      },
      createStereoPanner() {
        return { pan: createMockParam(0), connect() {}, disconnect() {} };
      },
      createOscillator() {
        return {
          type: 'sine',
          frequency: createMockParam(440),
          detune: createMockParam(0),
          connect() {},
          start() {},
          stop() {},
        };
      },
      createBufferSource() {
        return { buffer: null, connect() {}, start() {}, stop() {} };
      },
    };

    const internal = engine as unknown as {
      ctx: unknown;
      bgmGain: unknown;
      bgmGraph: { bgmFade: { gain: ReturnType<typeof createMockParam> } } | null;
      bgmRuntime: typeof bgmSynth;
      status: ReturnType<AudioEngine['getStatus']>;
    };
    internal.ctx = mockCtx;
    internal.bgmGain = mockCtx.createGain();
    internal.bgmRuntime = bgmSynth;
    internal.status = {
      ...engine.getStatus(),
      unlocked: true,
      bgmEnabled: true,
      muted: false,
      bgmPlaying: true,
      bgmTheme: 'table1',
    };

    // Start first track graph and simulate steady-state playback gain
    engine.setBgmTheme('table2');
    const firstGraph = internal.bgmGraph;
    expect(firstGraph).not.toBeNull();
    if (!firstGraph) return;
    firstGraph.bgmFade.gain.value = 0.92;
    firstGraph.bgmFade.gain.ops.length = 0;

    // Immediately switch to table3 -> old graph must fade smoothly from actual gain (no hard 0.001 jump)
    // and new track must receive its own fresh isolated graph
    engine.setBgmTheme('table3');
    const secondGraph = internal.bgmGraph;
    expect(secondGraph).not.toBeNull();
    expect(secondGraph).not.toBe(firstGraph);

    // Old graph ramped smoothly down to 0.0001 without a hard reset to 0.001
    expect(
      firstGraph.bgmFade.gain.ops.some(
        (entry) => entry.op === 'set' && (entry.args[0] as number) === 0.001,
      ),
    ).toBe(false);
    expect(
      firstGraph.bgmFade.gain.ops.some(
        (entry) => entry.op === 'ramp' && (entry.args[0] as number) <= 0.0002,
      ),
    ).toBe(true);
  });

  it('aborts pending async previewBgm when stopPreviewBgm is called before unlock/load completes', async () => {
    const engine = new AudioEngine();
    let resolveUnlock!: (value: boolean) => void;
    const unlockPromise = new Promise<boolean>((resolve) => {
      resolveUnlock = resolve;
    });

    const internal = engine as unknown as {
      unlock: (reason?: string) => Promise<boolean>;
      ensureBgmRuntime: () => Promise<unknown>;
      manualPreviewActive: boolean;
    };
    internal.unlock = () => unlockPromise;
    internal.ensureBgmRuntime = () => Promise.resolve({});

    // Trigger preview in SettingsModal, then close modal immediately before async load resolves
    const pendingPreview = engine.previewBgm('table2');
    engine.stopPreviewBgm();

    resolveUnlock(true);
    await pendingPreview;

    expect(internal.manualPreviewActive).toBe(false);
    expect(engine.getStatus().bgmPlaying).toBe(false);
  });

  it('refuses to resume playback in resumeFromLifecycle if page turned hidden or muted while ctx.resume resolved', async () => {
    const engine = new AudioEngine();
    let resolveResume!: () => void;
    let suspendCalls = 0;

    const mockCtx = {
      state: 'suspended' as AudioContextState,
      currentTime: 1,
      resume() {
        return new Promise<void>((resolve) => {
          resolveResume = () => {
            mockCtx.state = 'running';
            resolve();
          };
        });
      },
      suspend() {
        suspendCalls += 1;
        mockCtx.state = 'suspended';
        return Promise.resolve();
      },
    };

    const internal = engine as unknown as {
      ctx: unknown;
      bgmPausedByVisibility: boolean;
      status: ReturnType<AudioEngine['getStatus']>;
      startBgmScheduler: (resetStep?: boolean) => void;
    };

    let schedulerStarts = 0;
    internal.ctx = mockCtx;
    internal.bgmPausedByVisibility = true;
    internal.status = {
      ...engine.getStatus(),
      unlocked: true,
      bgmEnabled: true,
      bgmPlaying: true,
      muted: false,
    };
    internal.startBgmScheduler = () => {
      schedulerStarts += 1;
    };

    const origDocument = globalThis.document;
    let visibilityState: DocumentVisibilityState = 'visible';
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        get visibilityState() {
          return visibilityState;
        },
      },
    });

    try {
      const pending = engine.resumeFromLifecycle('visibilitychange');
      // User backgrounds tab before ctx.resume() finishes resolving
      visibilityState = 'hidden';
      resolveResume();
      await pending;

      expect(schedulerStarts).toBe(0);
      expect(suspendCalls).toBe(1);
      expect(internal.bgmPausedByVisibility).toBe(true);

      // Also verify muted state never resumes scheduler even when visible
      visibilityState = 'visible';
      mockCtx.state = 'running';
      internal.status = { ...internal.status, muted: true };
      await engine.resumeFromLifecycle('visibilitychange');
      expect(schedulerStarts).toBe(0);
    } finally {
      Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: origDocument,
      });
    }
  });
});
