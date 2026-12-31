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
  it('defines 5 dungeon tracks (T1-T5) with equal 4-voice arrangements, holds, and multi-section variation', () => {
    expect(DUNGEON_BGM_TRACKS).toHaveLength(5);
    expect(ALL_BGM_TRACKS).toHaveLength(6);
    expect(getBgmThemeForTable(1)).toBe('table1');
    expect(getBgmThemeForTable(2)).toBe('table2');
    expect(getBgmThemeForTable(3)).toBe('table3');
    expect(getBgmThemeForTable(4)).toBe('table4');
    expect(getBgmThemeForTable(5)).toBe('table5');
    expect(getBgmTrackSpec('camp')).toBe(CAMP_BGM_TRACK);

    // External MP3 manifest registers all 5 dungeon themes + camp with procedural fallback
    expect(getBgmManifestEntry('table4').assetPath).toBe('audio/table4.mp3');
    expect(BGM_ASSET_MANIFEST.table4.fallback).toBe('procedural');
    expect(getBgmManifestEntry('table5').assetPath).toBe('audio/table5.mp3');
    expect(BGM_ASSET_MANIFEST.table5.fallback).toBe('procedural');
    const t5 = getBgmTrackSpec('table5');
    expect(t5.bpm).toBe(142);
    expect(t5.scaleMode).toBe('harmonic_minor');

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
    expect(bpms.size).toBe(5);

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

  it('runs 4-stage elevated ramp SFX cleanly and leaves zero active roll nodes on repeat/mute/pause', () => {
    const engine = new AudioEngine();
    const createParam = (initial = 1) => ({
      value: initial,
      cancelScheduledValues() {},
      cancelAndHoldAtTime() {},
      setValueAtTime(v: number) {
        this.value = v;
      },
      linearRampToValueAtTime() {},
      exponentialRampToValueAtTime() {},
      setTargetAtTime() {},
    });

    const createdSources: Array<{
      loop: boolean;
      started: boolean;
      stopped: boolean;
      disconnected: boolean;
    }> = [];

    const mockCtx = {
      state: 'running' as AudioContextState,
      currentTime: 5,
      sampleRate: 44100,
      destination: {},
      createBuffer(_ch: number, len: number) {
        return {
          duration: len / 44100,
          getChannelData: () => new Float32Array(len),
        };
      },
      createGain() {
        return { gain: createParam(1), connect() {}, disconnect() {} };
      },
      createBiquadFilter() {
        return {
          type: 'bandpass',
          frequency: createParam(1500),
          Q: createParam(7),
          connect() {},
          disconnect() {},
        };
      },
      createOscillator() {
        return {
          type: 'triangle',
          frequency: createParam(440),
          connect() {},
          start() {},
          stop() {},
        };
      },
      createBufferSource() {
        const rec = { loop: false, started: false, stopped: false, disconnected: false };
        createdSources.push(rec);
        return {
          buffer: null,
          get loop() {
            return rec.loop;
          },
          set loop(v: boolean) {
            rec.loop = v;
          },
          connect() {},
          disconnect() {
            rec.disconnected = true;
          },
          start() {
            rec.started = true;
          },
          stop() {
            rec.stopped = true;
          },
        };
      },
    };

    const internal = engine as unknown as {
      ctx: unknown;
      sfxGain: unknown;
      rampRoll: unknown;
      status: ReturnType<AudioEngine['getStatus']>;
    };
    internal.ctx = mockCtx;
    internal.sfxGain = mockCtx.createGain();
    internal.status = {
      ...engine.getStatus(),
      unlocked: true,
      sfxEnabled: true,
      muted: false,
    };

    // Stage 1-4 full sequence
    expect(() => engine.playRampEnter(3, 2)).not.toThrow();
    engine.startRampRoll(2);
    expect(internal.rampRoll).not.toBeNull();
    const firstRollSource = createdSources[createdSources.length - 1]!;
    expect(firstRollSource.loop).toBe(true);
    expect(firstRollSource.started).toBe(true);

    expect(() => engine.updateRampRoll(1.1, 0.85)).not.toThrow();

    // Repeated startRampRoll must stop the previous roll node before creating a new one
    engine.startRampRoll(3);
    expect(firstRollSource.stopped).toBe(true);
    expect(internal.rampRoll).not.toBeNull();
    const secondRollSource = createdSources[createdSources.length - 1]!;
    expect(secondRollSource.stopped).toBe(false);

    // Normal stop clears handle and stops node
    engine.stopRampRoll();
    expect(internal.rampRoll).toBeNull();
    expect(secondRollSource.stopped).toBe(true);

    // Mute immediately stops any active ramp roll
    engine.startRampRoll(4);
    const thirdRollSource = createdSources[createdSources.length - 1]!;
    engine.setMuted(true);
    expect(internal.rampRoll).toBeNull();
    expect(thirdRollSource.stopped).toBe(true);

    // Unmute + overlay pause also stops any active ramp roll
    engine.setMuted(false);
    engine.startRampRoll(1);
    const fourthRollSource = createdSources[createdSources.length - 1]!;
    engine.pauseAllForOverlay();
    expect(internal.rampRoll).toBeNull();
    expect(fourthRollSource.stopped).toBe(true);

    expect(() => engine.playRampReject()).not.toThrow();
    expect(() => engine.playRampExit(3)).not.toThrow();
    expect(() => engine.playVaultTargetDrop(1)).not.toThrow();
    expect(() => engine.playVaultGateOpen()).not.toThrow();
    expect(() => engine.playVaultLock(2)).not.toThrow();
    expect(() => engine.playVaultMultiball()).not.toThrow();
    expect(() => engine.playVaultJackpot()).not.toThrow();
  });

  it('loads 5-table MP3 on HTTP 200 with loopStart/loopEnd, pitch-locked playbackRate=1, intensityGain lift, and negative-caches HTTP 404 fallback', async () => {
    const { BGM_TRACK_MANIFEST } = await import('../platform/bgmManifest');
    for (const key of ['table1', 'table2', 'table3', 'table4', 'table5'] as const) {
      expect(BGM_TRACK_MANIFEST[key].url).toContain(`audio/${key}.mp3`);
      expect(BGM_TRACK_MANIFEST[key].loopStart).toBeGreaterThan(0);
      expect(BGM_TRACK_MANIFEST[key].loopEnd).toBeGreaterThan(50);
      expect(BGM_TRACK_MANIFEST[key].fallbackLabel.length).toBeGreaterThan(0);
    }

    const engine = new AudioEngine();
    const createParam = (initial = 1) => ({
      value: initial,
      cancelScheduledValues() {},
      cancelAndHoldAtTime() {},
      setValueAtTime(v: number) {
        this.value = v;
      },
      linearRampToValueAtTime() {},
      setTargetAtTime(v: number) {
        this.value = v;
      },
    });

    const startedFileSources: Array<{
      loop: boolean;
      loopStart: number;
      loopEnd: number;
      playbackRate: ReturnType<typeof createParam>;
      started: boolean;
    }> = [];
    const createdGains: Array<{ gain: ReturnType<typeof createParam> }> = [];

    const mockCtx = {
      state: 'running' as AudioContextState,
      currentTime: 2,
      sampleRate: 44100,
      createGain() {
        const node = { gain: createParam(1), connect() {}, disconnect() {} };
        createdGains.push(node);
        return node;
      },
      createBufferSource() {
        const rec = {
          loop: false,
          loopStart: 0,
          loopEnd: 0,
          playbackRate: createParam(1),
          started: false,
        };
        startedFileSources.push(rec);
        return {
          buffer: null,
          playbackRate: rec.playbackRate,
          get loop() {
            return rec.loop;
          },
          set loop(v: boolean) {
            rec.loop = v;
          },
          get loopStart() {
            return rec.loopStart;
          },
          set loopStart(v: number) {
            rec.loopStart = v;
          },
          get loopEnd() {
            return rec.loopEnd;
          },
          set loopEnd(v: number) {
            rec.loopEnd = v;
          },
          connect() {},
          disconnect() {},
          start() {
            rec.started = true;
          },
          stop() {},
        };
      },
      async decodeAudioData() {
        return { duration: 100 } as AudioBuffer;
      },
    };

    const internal = engine as unknown as {
      ctx: unknown;
      bgmGain: unknown;
      bgmPulseDuckGain: unknown;
      activeFileTrack: {
        intensityGain: { gain: ReturnType<typeof createParam> };
      } | null;
      status: ReturnType<AudioEngine['getStatus']>;
      tryLoadAndSwitchToFileTrack: (
        theme: 'table1' | 'table2' | 'table3' | 'table4' | 'table5',
        isPreview: boolean,
        previewReqId: number,
      ) => Promise<boolean>;
    };
    internal.ctx = mockCtx;
    internal.bgmGain = mockCtx.createGain();
    internal.bgmPulseDuckGain = mockCtx.createGain();
    internal.status = {
      ...engine.getStatus(),
      unlocked: true,
      bgmEnabled: true,
      muted: false,
      bgmPlaying: true,
      bgmTheme: 'table5',
      activeBgmSource: 'procedural',
    };

    const origFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      fetchCalls += 1;
      const urlStr = String(input);
      if (urlStr.includes('table5.mp3')) {
        return {
          ok: true,
          status: 200,
          arrayBuffer: async () => new ArrayBuffer(16),
        } as Response;
      }
      return {
        ok: false,
        status: 404,
        arrayBuffer: async () => new ArrayBuffer(0),
      } as Response;
    }) as typeof fetch;

    try {
      // HTTP 200 decodes and switches activeBgmSource to 'file' with exact loop boundaries
      const loadedT5 = await internal.tryLoadAndSwitchToFileTrack('table5', false, 0);
      expect(loadedT5).toBe(true);
      expect(engine.getStatus().activeBgmSource).toBe('file');
      expect(startedFileSources).toHaveLength(1);
      expect(startedFileSources[0]!.loop).toBe(true);
      expect(startedFileSources[0]!.loopStart).toBe(BGM_TRACK_MANIFEST.table5.loopStart);
      expect(startedFileSources[0]!.loopEnd).toBe(BGM_TRACK_MANIFEST.table5.loopEnd);
      expect(startedFileSources[0]!.playbackRate.value).toBe(1);
      expect(internal.activeFileTrack?.intensityGain.gain.value).toBe(1);

      // Boss / multiball intensity must NEVER pitch-shift MP3 playbackRate; only intensityGain lifts
      engine.setBgmContext({ tableNumber: 5, intensity: 'boss' });
      expect(startedFileSources[0]!.playbackRate.value).toBe(1);
      expect(internal.activeFileTrack?.intensityGain.gain.value).toBeGreaterThan(1);

      engine.setBgmContext({ tableNumber: 5, intensity: 'multiball' });
      expect(startedFileSources[0]!.playbackRate.value).toBe(1);
      expect(internal.activeFileTrack?.intensityGain.gain.value).toBeGreaterThan(1.05);

      engine.setBgmContext({ tableNumber: 5, intensity: 'boss_multiball' });
      expect(startedFileSources[0]!.playbackRate.value).toBe(1);
      expect(internal.activeFileTrack?.intensityGain.gain.value).toBeGreaterThan(1.07);

      engine.setBgmContext({ tableNumber: 5, intensity: 'normal' });
      expect(startedFileSources[0]!.playbackRate.value).toBe(1);
      expect(internal.activeFileTrack?.intensityGain.gain.value).toBe(1);
      expect(createdGains.length).toBeGreaterThanOrEqual(4);

      // HTTP 404 falls back silently and negative-caches table2 for the session
      internal.status = {
        ...engine.getStatus(),
        bgmTheme: 'table2',
        activeBgmSource: 'procedural',
      };
      const callsBeforeT2 = fetchCalls;
      const loadedT2First = await internal.tryLoadAndSwitchToFileTrack('table2', false, 0);
      expect(loadedT2First).toBe(false);
      expect(engine.getStatus().activeBgmSource).toBe('procedural');
      expect(fetchCalls).toBe(callsBeforeT2 + 1);

      const loadedT2Second = await internal.tryLoadAndSwitchToFileTrack('table2', false, 0);
      expect(loadedT2Second).toBe(false);
      expect(fetchCalls).toBe(callsBeforeT2 + 1);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('keeps procedural BGM delayNode.delayTime fixed across combat intensity transitions to avoid Doppler pitch bends', async () => {
    const bgmSynth = await import('../platform/bgmSynth');
    const createParam = (initial = 0) => {
      const param = {
        value: initial,
        targetCalls: 0,
        setTargetAtTime(v: number) {
          param.targetCalls += 1;
          param.value = v;
        },
      };
      return param;
    };
    const delayParam = createParam(0.2);
    const mockCtx = {
      currentTime: 5,
      createGain: () => ({ gain: createParam(1), connect() {}, disconnect() {} }),
      createBiquadFilter: () => ({
        type: 'lowpass',
        frequency: createParam(1000),
        Q: createParam(1),
        connect() {},
        disconnect() {},
      }),
      createDelay: () => ({ delayTime: delayParam, connect() {}, disconnect() {} }),
      createStereoPanner: () => ({ pan: createParam(0), connect() {}, disconnect() {} }),
    } as unknown as AudioContext;

    for (const track of DUNGEON_BGM_TRACKS) {
      delayParam.targetCalls = 0;
      const bgmGain = mockCtx.createGain();
      const graph = bgmSynth.createBgmAudioGraph(mockCtx, bgmGain, track, 'normal');
      const initialDelay = graph.delayNode.delayTime.value;

      for (const intensity of ['boss', 'multiball', 'boss_multiball', 'normal'] as const) {
        bgmSynth.syncBgmGraphParams(mockCtx, graph, track, intensity);
        expect(graph.delayNode.delayTime.value).toBe(initialDelay);
      }
      expect(delayParam.targetCalls).toBe(0);
    }
  });

  it('aborts in-flight MP3 preview load when stopPreviewBgm is called before fetch resolves', async () => {
    const engine = new AudioEngine();
    let resolveFetch!: (res: Response) => void;
    let aborted = false;

    const mockCtx = {
      state: 'running' as AudioContextState,
      currentTime: 1,
      sampleRate: 44100,
      createGain() {
        return {
          gain: {
            value: 1,
            cancelScheduledValues() {},
            setValueAtTime() {},
            linearRampToValueAtTime() {},
            setTargetAtTime() {},
          },
          connect() {},
          disconnect() {},
        };
      },
      createBufferSource() {
        return {
          buffer: null,
          loop: false,
          loopStart: 0,
          loopEnd: 0,
          connect() {},
          disconnect() {},
          start() {},
          stop() {},
        };
      },
      async decodeAudioData() {
        return { duration: 60 } as AudioBuffer;
      },
    };

    const internal = engine as unknown as {
      ctx: unknown;
      bgmGain: unknown;
      manualPreviewActive: boolean;
      previewRequestId: number;
      status: ReturnType<AudioEngine['getStatus']>;
      tryLoadAndSwitchToFileTrack: (
        theme: 'table3',
        isPreview: boolean,
        previewReqId: number,
      ) => Promise<boolean>;
    };
    internal.ctx = mockCtx;
    internal.bgmGain = mockCtx.createGain();
    internal.manualPreviewActive = true;
    internal.previewRequestId = 7;
    internal.status = {
      ...engine.getStatus(),
      unlocked: true,
      bgmEnabled: true,
      muted: false,
      bgmPlaying: true,
      bgmTheme: 'table3',
      activeBgmSource: 'procedural',
    };

    const origFetch = globalThis.fetch;
    globalThis.fetch = ((_url: RequestInfo | URL, init?: RequestInit) => {
      init?.signal?.addEventListener('abort', () => {
        aborted = true;
      });
      return new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      });
    }) as typeof fetch;

    try {
      const pendingLoad = internal.tryLoadAndSwitchToFileTrack('table3', true, 7);
      // User closes SettingsModal while MP3 fetch is still in flight
      engine.stopPreviewBgm();
      expect(aborted).toBe(true);

      resolveFetch({
        ok: true,
        status: 200,
        arrayBuffer: async () => new ArrayBuffer(16),
      } as Response);
      const started = await pendingLoad;
      expect(started).toBe(false);
      expect(engine.getStatus().bgmPlaying).toBe(false);
      expect(engine.getStatus().activeBgmSource).toBe('none');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('keeps pulseBgmDuck and setBgmDucked orthogonal without throwing or overwriting each other', () => {
    const engine = new AudioEngine();
    const createParam = (initial = 1) => {
      const ops: string[] = [];
      return {
        value: initial,
        ops,
        cancelScheduledValues() {
          ops.push('cancel');
        },
        cancelAndHoldAtTime() {
          ops.push('hold');
        },
        setValueAtTime(v: number) {
          this.value = v;
          ops.push(`set:${v}`);
        },
        linearRampToValueAtTime(v: number) {
          ops.push(`ramp:${v}`);
        },
        setTargetAtTime(v: number) {
          ops.push(`target:${v}`);
        },
      };
    };

    const pulseGain = { gain: createParam(1) };
    const pauseGain = { gain: createParam(1) };
    const pauseFilter = { frequency: createParam(20000) };

    const internal = engine as unknown as {
      ctx: { currentTime: number };
      bgmPulseDuckGain: unknown;
      bgmPauseDuckGain: unknown;
      bgmPauseFilter: unknown;
      status: ReturnType<AudioEngine['getStatus']>;
    };
    internal.ctx = { currentTime: 4 };
    internal.bgmPulseDuckGain = pulseGain;
    internal.bgmPauseDuckGain = pauseGain;
    internal.bgmPauseFilter = pauseFilter;
    internal.status = { ...engine.getStatus(), bgmPlaying: true };

    expect(() => engine.setBgmDucked(true)).not.toThrow();
    expect(pauseGain.gain.ops.some((op) => op.startsWith('target:0.36'))).toBe(true);
    expect(pauseFilter.frequency.ops.some((op) => op.startsWith('target:920'))).toBe(true);
    expect(pulseGain.gain.ops).toHaveLength(0);

    expect(() => engine.pulseBgmDuck(0.55, 0.72)).not.toThrow();
    expect(pulseGain.gain.ops.some((op) => op === 'ramp:0.72')).toBe(true);
    expect(pulseGain.gain.ops.some((op) => op === 'ramp:1')).toBe(true);
    // Pause ducking stage was untouched by momentary pulseBgmDuck
    expect(pauseGain.gain.ops).toHaveLength(1);

    expect(() => engine.setBgmDucked(false)).not.toThrow();
    expect(pauseGain.gain.ops.some((op) => op.startsWith('target:1'))).toBe(true);
  });

  it('supports Table 5 Shadow Belfry BGM context and bell/breach SFX without throwing', () => {
    const engine = new AudioEngine();
    expect(() => engine.setBgmContext({ tableNumber: 5, intensity: 'boss' })).not.toThrow();
    expect(engine.getStatus().bgmTheme).toBe('table5');
    expect(() => engine.playBelfryBellToll(2)).not.toThrow();
    expect(() => engine.playBelfryBellToll(3)).not.toThrow();
    expect(() => engine.playBelfryFixtureClash(false)).not.toThrow();
    expect(() => engine.playBelfryFixtureClash(true)).not.toThrow();
    expect(() => engine.playWeakpointBreach()).not.toThrow();
  });
});
