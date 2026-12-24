import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../platform/audio';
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
  it('defines 3 dungeon 16-bar tracks with equal 4-voice arrangements, holds, and multi-section variation', () => {
    expect(DUNGEON_BGM_TRACKS).toHaveLength(3);
    expect(ALL_BGM_TRACKS).toHaveLength(4);
    expect(getBgmThemeForTable(1)).toBe('table1');
    expect(getBgmThemeForTable(2)).toBe('table2');
    expect(getBgmThemeForTable(3)).toBe('table3');
    expect(getBgmTrackSpec('camp')).toBe(CAMP_BGM_TRACK);

    const expectedLen = DUNGEON_BGM_TRACKS[0]!.leadNotes.length;
    expect(expectedLen).toBeGreaterThanOrEqual(128);

    const bpms = new Set<number>();
    for (const track of DUNGEON_BGM_TRACKS) {
      bpms.add(track.bpm);
      expect(getBgmTrackSpec(track.id)).toBe(track);

      // Equal step counts across all 4 voices, hold arrays, and all 3 tables
      expect(track.leadNotes).toHaveLength(expectedLen);
      expect(track.leadHolds).toHaveLength(expectedLen);
      expect(track.arpNotes).toHaveLength(expectedLen);
      expect(track.arpHolds).toHaveLength(expectedLen);
      expect(track.bassNotes).toHaveLength(expectedLen);
      expect(track.bassHolds).toHaveLength(expectedLen);
      expect(track.percSteps).toHaveLength(expectedLen);

      // Verify sustain (~) notation produced real multi-step held notes
      expect(track.leadHolds.some((h) => h >= 2)).toBe(true);
      expect(track.bassHolds.some((h) => h >= 2)).toBe(true);

      // Verify A, A', B, and C sections all differ (non-trivial 16-bar progression)
      const split = track.sectionLength;
      expect(split).toBe(32);
      expect(expectedLen).toBe(split * 4);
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

    // Distinct tempo identity per table
    expect(bpms.size).toBe(3);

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
  it('switches across tables 1/2/3 and intensities without throwing or resetting step mid-bar', () => {
    const engine = new AudioEngine();
    const internal = engine as unknown as {
      status: ReturnType<AudioEngine['getStatus']>;
      bgmStep: number;
    };

    const tables: readonly (1 | 2 | 3)[] = [1, 2, 3];
    const intensities: readonly BgmIntensity[] = ['normal', 'boss', 'multiball', 'boss_multiball'];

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
});
