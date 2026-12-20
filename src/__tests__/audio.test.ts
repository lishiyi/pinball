import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../platform/audio';
import {
  type BgmIntensity,
  DUNGEON_BGM_TRACKS,
  getBgmThemeForTable,
  getBgmTrackSpec,
  getBusFilterCutoffHz,
  getEffectiveStepDurationSec,
  noteToFreq,
} from '../platform/bgmTracks';

describe('procedural 4-voice BGM track library (bgmTracks.ts)', () => {
  it('defines 3 table tracks with equal 64-step 4-voice arrangements and A/B variation', () => {
    expect(DUNGEON_BGM_TRACKS).toHaveLength(3);
    expect(getBgmThemeForTable(1)).toBe('table1');
    expect(getBgmThemeForTable(2)).toBe('table2');
    expect(getBgmThemeForTable(3)).toBe('table3');

    const expectedLen = DUNGEON_BGM_TRACKS[0]!.leadNotes.length;
    expect(expectedLen).toBeGreaterThanOrEqual(32);

    const bpms = new Set<number>();
    for (const track of DUNGEON_BGM_TRACKS) {
      bpms.add(track.bpm);
      expect(getBgmTrackSpec(track.id)).toBe(track);

      // Equal step counts across all 4 voices and all 3 tables
      expect(track.leadNotes).toHaveLength(expectedLen);
      expect(track.arpNotes).toHaveLength(expectedLen);
      expect(track.bassNotes).toHaveLength(expectedLen);
      expect(track.percSteps).toHaveLength(expectedLen);

      // Verify A-section and B-section differ (non-trivial A/B musical progression)
      const split = track.sectionLength;
      expect(split).toBeGreaterThanOrEqual(16);
      expect(expectedLen).toBeGreaterThanOrEqual(split * 2);
      const sectionA = track.leadNotes.slice(0, split);
      const sectionB = track.leadNotes.slice(split, split * 2);
      expect(sectionA).not.toEqual(sectionB);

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

      // Every track has non-empty percussion steps
      const percHits = track.percSteps.filter((hit) => hit !== null);
      expect(percHits.length).toBeGreaterThan(0);

      // Timbre & envelope parameters are valid and click-safe
      for (const timbre of [track.leadTimbre, track.arpTimbre, track.bassTimbre]) {
        expect(timbre.attackSec).toBeGreaterThan(0);
        expect(timbre.releaseSec).toBeGreaterThan(timbre.attackSec);
        expect(timbre.filterCutoffHz).toBeGreaterThan(100);
        expect(timbre.gain).toBeGreaterThan(0);
        expect(timbre.gain).toBeLessThan(0.5);
      }
    }

    // Distinct tempo identity per table
    expect(bpms.size).toBe(3);
  });

  it('scales tempo and bus filter brightness cleanly across combat intensities', () => {
    for (const track of DUNGEON_BGM_TRACKS) {
      const normalDur = getEffectiveStepDurationSec(track, 'normal');
      const bossDur = getEffectiveStepDurationSec(track, 'boss');
      const multiballDur = getEffectiveStepDurationSec(track, 'multiball');

      expect(bossDur).toBeLessThan(normalDur);
      expect(multiballDur).toBeLessThan(normalDur);
      // Boss tempo boost stays around +5%
      const bossRatio = normalDur / bossDur;
      expect(bossRatio).toBeGreaterThanOrEqual(1.04);
      expect(bossRatio).toBeLessThanOrEqual(1.07);

      const normalCutoff = getBusFilterCutoffHz(track, 'normal');
      const bossCutoff = getBusFilterCutoffHz(track, 'boss');
      const multiballCutoff = getBusFilterCutoffHz(track, 'multiball');
      expect(bossCutoff).toBeGreaterThan(normalCutoff);
      expect(multiballCutoff).toBeGreaterThan(bossCutoff);
    }
  });

  it('parses scientific pitch names and rejects malformed tokens', () => {
    expect(noteToFreq('A4')).toBeCloseTo(440, 2);
    expect(noteToFreq('C5')).toBeCloseTo(523.25, 2);
    expect(noteToFreq('Bb4')).toBeCloseTo(466.16, 2);
    expect(noteToFreq('F#4')).toBeCloseTo(369.99, 2);
    expect(noteToFreq(null)).toBeNull();
    expect(noteToFreq('-')).toBeNull();
    expect(() => noteToFreq('H9')).toThrow();
  });
});

describe('AudioEngine adaptive BGM context and lifecycle safety', () => {
  it('switches across tables 1/2/3 and intensities without throwing or resetting step mid-bar', () => {
    const engine = new AudioEngine();
    const internal = engine as unknown as {
      status: ReturnType<AudioEngine['getStatus']>;
      bgmStep: number;
    };

    const tables: readonly (1 | 2 | 3)[] = [1, 2, 3];
    const intensities: readonly BgmIntensity[] = ['normal', 'boss', 'multiball'];

    for (const tableNumber of tables) {
      for (const intensity of intensities) {
        expect(() => engine.setBgmContext({ tableNumber, intensity })).not.toThrow();
        const status = engine.getStatus();
        expect(status.bgmTheme).toBe(getBgmThemeForTable(tableNumber));
        expect(status.bgmIntensity).toBe(intensity);
      }
    }

    // Changing intensity on the same table preserves current step position for seamless transition
    engine.setBgmContext({ tableNumber: 2, intensity: 'normal' });
    internal.status = { ...engine.getStatus(), bgmPlaying: true };
    internal.bgmStep = 19;
    engine.setBgmContext({ tableNumber: 2, intensity: 'boss' });
    expect(engine.getStatus().bgmTheme).toBe('table2');
    expect(engine.getStatus().bgmIntensity).toBe('boss');
    expect(internal.bgmStep).toBe(19);

    // Optional external source mode extension point updates status cleanly
    expect(engine.getStatus().bgmSourceMode).toBe('procedural');
    engine.setBgmSourceMode('external');
    expect(engine.getStatus().bgmSourceMode).toBe('external');
    engine.setBgmSourceMode('procedural');
    expect(engine.getStatus().bgmSourceMode).toBe('procedural');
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
});
