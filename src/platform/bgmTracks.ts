/**
 * Procedural 4-voice dungeon & camp BGM track library for Poko Pinball Dungeon.
 *
 * Pure music-theory & arrangement data (no Web Audio / DOM dependencies):
 * - Table 1 (`table1`): Mushroom Mycelium — 118 BPM bright C-major bouncy marimba groove (16 bars)
 * - Table 2 (`table2`): Crystal Prism — 124 BPM sparkling D-Dorian celesta & flowing arps (16 bars)
 * - Table 3 (`table3`): Starlight Runes — 130 BPM heroic G-minor filtered sawtooth & driving bass (16 bars)
 * - Camp (`camp`): Starlight Camp — 92 BPM cozy F-major harp & warm bell ambience (8 bars)
 *
 * Notation supports:
 * - Pitch tokens: e.g. `C5`, `Bb4`, `F#3`
 * - Rest tokens: `-` or `R`
 * - Sustain/tie tokens: `~` (extends the previous note's hold duration without re-attacking)
 */

import type { TableNumber } from '../data/biomes';
import {
  type BgmIntensity,
  type BgmPercHit,
  type BgmScaleMode,
  type BgmSourceMode,
  type BgmStingerType,
  type BgmTheme,
  getBgmThemeForTable,
  getScaleDegreeFreq,
  midiToFreq,
} from './bgmMeta';

export {
  type BgmIntensity,
  type BgmPercHit,
  type BgmScaleMode,
  type BgmSourceMode,
  type BgmStingerType,
  type BgmTheme,
  getBgmThemeForTable,
  getScaleDegreeFreq,
  midiToFreq,
};

export interface BgmVoiceTimbre {
  readonly wave: OscillatorType;
  readonly filterCutoffHz: number;
  readonly filterQ?: number;
  /** Peak filter cutoff reached during note attack before decaying to filterCutoffHz. */
  readonly filterEnvHz?: number;
  readonly filterEnvDecaySec?: number;
  readonly attackSec: number;
  /** Decay time from peak gain to sustainLevel (ADSR). */
  readonly decaySec?: number;
  /** Sustain ratio relative to peak gain (0..1). */
  readonly sustainLevel?: number;
  readonly releaseSec: number;
  readonly gain: number;
  readonly overtoneRatio?: number;
  readonly overtoneGain?: number;
  readonly detuneCents?: number;
  /** Optional subtle percussive mallet/pluck click transient level (0..1). */
  readonly pluckClick?: number;
  /** Delay send ratio for spatial depth (0..1). */
  readonly delaySend?: number;
}

export interface BgmStingerNote {
  readonly offsetSec: number;
  readonly durationSec: number;
  /** Scale degree offset relative to the active theme scale (e.g. 0 = root, 2 = 3rd, 4 = 5th, 7 = octave). */
  readonly degree: number;
  readonly octaveShift?: number;
  readonly gain: number;
  readonly wave: OscillatorType;
  /** Optional semitone override for chromatic tension (used in boss intro). */
  readonly semitoneOverride?: number;
}

export interface BgmTrackSpec {
  readonly id: BgmTheme;
  readonly tableNumber: TableNumber | 0;
  readonly name: string;
  readonly shortLabel: string;
  readonly mood: string;
  readonly bpm: number;
  readonly stepsPerBeat: number;
  readonly stepMs: number;
  readonly sectionLength: number;
  readonly busFilterHz: number;
  readonly bossBpmMultiplier: number;
  /** Relative overall bus gain multiplier (allows softer camp ambience). */
  readonly gainScale: number;
  /** Delay feedback amount (0..0.45) for tempo-synced spatial echo. */
  readonly delayFeedback: number;
  /** Delay wet level (0..0.3) mixed into the BGM bus. */
  readonly delayWet: number;
  /** Delay time measured in eighth-note steps (e.g. 1.5 = dotted eighth). */
  readonly delayStepRatio: number;
  /** Musical key metadata used for scale-adaptive SFX and stingers. */
  readonly scaleRootMidi: number;
  readonly scaleMode: BgmScaleMode;
  readonly leadTimbre: BgmVoiceTimbre;
  readonly arpTimbre: BgmVoiceTimbre;
  readonly bassTimbre: BgmVoiceTimbre;
  readonly percGain: number;
  /** Primary melody voice frequencies (`null` on rests and `~` sustain continuations). */
  readonly leadNotes: readonly (number | null)[];
  /** Note hold length in steps for each lead note onset (`0` on rests/ties). */
  readonly leadHolds: readonly number[];
  /** Chord arpeggio / harmonic bed voice. */
  readonly arpNotes: readonly (number | null)[];
  readonly arpHolds: readonly number[];
  /** Bassline foundation voice. */
  readonly bassNotes: readonly (number | null)[];
  readonly bassHolds: readonly number[];
  /** Percussion pattern. */
  readonly percSteps: readonly BgmPercHit[];
  /** Legacy compatibility fields derived from voice timbres. */
  readonly leadWave: OscillatorType;
  readonly bassWave: OscillatorType;
  readonly shimmerRatio: number;
}

const SEMITONE_OFFSETS: Readonly<Record<string, number>> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
};

const PERC_TOKEN_MAP: Readonly<Record<string, BgmPercHit>> = {
  '-': null,
  K: 'kick',
  H: 'hat',
  O: 'openhat',
  R: 'rim',
  S: 'snare',
  X: 'kick+hat',
};

/**
 * Converts a scientific pitch name (e.g. "C5", "Bb4", "F#3") into Hz.
 * Returns null for rest/tie markers (`null`, `"-"`, `"R"`, `"~"`).
 */
export function noteToFreq(note: string | null): number | null {
  if (!note || note === '-' || note === 'R' || note === '~') return null;
  const match = /^([A-G][#b]?)(-?\d)$/.exec(note.trim());
  if (!match) {
    throw new Error(`Invalid BGM note symbol: ${note}`);
  }
  const [, pitchClass, octaveRaw] = match;
  const semitone = SEMITONE_OFFSETS[pitchClass!];
  const octave = Number(octaveRaw);
  const midi = (octave + 1) * 12 + semitone!;
  return midiToFreq(midi);
}

interface ParsedMelodicTrack {
  readonly notes: readonly (number | null)[];
  readonly holds: readonly number[];
}

function parseMelodicBars(bars: readonly string[]): ParsedMelodicTrack {
  const tokens: string[] = [];
  for (const bar of bars) {
    for (const token of bar.trim().split(/\s+/)) {
      if (token.length > 0) tokens.push(token);
    }
  }

  const notes: (number | null)[] = new Array(tokens.length).fill(null);
  const holds: number[] = new Array(tokens.length).fill(0);
  let lastOnsetIndex = -1;

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]!;
    if (token === '~') {
      notes[i] = null;
      holds[i] = 0;
      if (lastOnsetIndex >= 0) {
        holds[lastOnsetIndex] = (holds[lastOnsetIndex] ?? 1) + 1;
      }
      continue;
    }
    const freq = noteToFreq(token);
    notes[i] = freq;
    if (freq !== null) {
      holds[i] = 1;
      lastOnsetIndex = i;
    } else {
      holds[i] = 0;
      lastOnsetIndex = -1;
    }
  }

  return { notes, holds };
}

function parsePercBars(bars: readonly string[]): readonly BgmPercHit[] {
  const result: BgmPercHit[] = [];
  for (const bar of bars) {
    for (const token of bar.trim().split(/\s+/)) {
      if (!(token in PERC_TOKEN_MAP)) {
        throw new Error(`Invalid BGM percussion symbol: ${token}`);
      }
      result.push(PERC_TOKEN_MAP[token]!);
    }
  }
  return result;
}

function stepMsFromBpm(bpm: number, stepsPerBeat: number): number {
  return Math.round(60_000 / (bpm * stepsPerBeat));
}

export function isBossIntensity(intensity: BgmIntensity): boolean {
  return intensity === 'boss' || intensity === 'boss_multiball';
}

export function isMultiballIntensity(intensity: BgmIntensity): boolean {
  return intensity === 'multiball' || intensity === 'boss_multiball';
}

/** Computes effective step duration in seconds for the lookahead scheduler. */
export function getEffectiveStepDurationSec(track: BgmTrackSpec, intensity: BgmIntensity): number {
  const tempoMultiplier =
    intensity === 'boss_multiball'
      ? track.bossBpmMultiplier * 1.02
      : intensity === 'boss'
        ? track.bossBpmMultiplier
        : intensity === 'multiball'
          ? 1.04
          : 1.0;
  return 60 / (track.bpm * tempoMultiplier * track.stepsPerBeat);
}

/**
 * Computes the melodic BGM bus lowpass cutoff frequency for a given track and combat intensity.
 * Percussion rides on its own unmuffled bus so hi-hats stay crisp even at normal intensity.
 */
export function getBusFilterCutoffHz(track: BgmTrackSpec, intensity: BgmIntensity): number {
  if (intensity === 'boss_multiball') return Math.min(7800, Math.round(track.busFilterHz * 1.68));
  if (intensity === 'multiball') return Math.min(7200, Math.round(track.busFilterHz * 1.55));
  if (intensity === 'boss') return Math.min(5600, Math.round(track.busFilterHz * 1.24));
  return track.busFilterHz;
}

// ============================================================================
// Table 1: Mushroom Mycelium — 118 BPM, C Major bright bouncy marimba groove
// 16 bars (128 eighth-note steps): A -> A' -> B -> C (Bridge + turnaround)
// ============================================================================
const TABLE1_LEAD = parseMelodicBars([
  // Section A (bars 1-4): C -> G -> Am -> F/G
  'C5 ~  E5 G5 A5 G5 E5 - ',
  'D5 G5 B5 ~  A5 G5 D5 - ',
  'E5 ~  C5 A4 C5 E5 G5 E5',
  'F5 A5 G5 ~  E5 D5 E5 - ',
  // Section A' (bars 5-8): playful lift & response
  'C5 E5 G5 A5 C6 ~  A5 G5',
  'B5 ~  G5 D5 G5 A5 B5 - ',
  'A5 G5 E5 C5 D5 E5 G5 A5',
  'G5 ~  F5 E5 D5 ~  -  - ',
  // Section B (bars 9-12): F -> G -> Em/Am -> Dm7/G7
  'A5 ~  C6 A5 G5 F5 E5 F5',
  'G5 B5 D6 ~  B5 A5 G5 - ',
  'G5 E5 B5 A5 E5 ~  C5 E5',
  'F5 A5 G5 F5 E5 D5 B4 D5',
  // Section C (bars 13-16): breezy bridge + dominant turnaround
  'E5 ~  G5 C6 B5 A5 G5 ~ ',
  'F5 ~  A5 G5 F5 E5 D5 - ',
  'E5 G5 A5 C6 B5 ~  G5 E5',
  'D5 E5 F5 A5 G5 ~  D5 - ',
]);

const TABLE1_ARP = parseMelodicBars([
  // Section A
  'C4 E4 G4 C5 G4 E4 G4 E4',
  'B3 D4 G4 B4 G4 D4 G4 D4',
  'C4 E4 A4 C5 A4 E4 A4 E4',
  'C4 F4 A4 F4 B3 D4 G4 D4',
  // Section A'
  'C4 E4 G4 C5 E5 C5 G4 E4',
  'B3 D4 G4 B4 D5 B4 G4 D4',
  'C4 E4 A4 C5 E5 C5 A4 E4',
  'C4 F4 A4 C5 B3 D4 G4 B4',
  // Section B
  'C4 F4 A4 C5 A4 F4 A4 F4',
  'D4 G4 B4 D5 B4 G4 B4 G4',
  'B3 E4 G4 B4 C4 E4 A4 C5',
  'D4 F4 A4 C5 D4 G4 B4 G4',
  // Section C
  'C4 E4 G4 B4 G4 E4 G4 E4',
  'D4 F4 A4 C5 A4 F4 A4 F4',
  'C4 E4 A4 C5 B3 D4 G4 B4',
  'D4 F4 A4 F4 D4 G4 B4 G4',
]);

const TABLE1_BASS = parseMelodicBars([
  // Section A
  'C3 ~  -  G2 C3 ~  G2 - ',
  'G2 ~  -  D3 G2 ~  D3 - ',
  'A2 ~  -  E3 A2 ~  E3 - ',
  'F2 ~  C3 -  G2 ~  B2 - ',
  // Section A'
  'C3 ~  G2 C3 E3 ~  C3 G2',
  'G2 ~  D3 G2 B2 ~  D3 G2',
  'A2 ~  E3 A2 C3 ~  A2 E2',
  'F2 ~  C3 F2 G2 ~  B2 G2',
  // Section B
  'F2 ~  C3 -  F2 ~  A2 - ',
  'G2 ~  D3 -  G2 ~  B2 - ',
  'E2 ~  B2 -  A2 ~  E3 - ',
  'D3 ~  A2 -  G2 ~  B2 G2',
  // Section C
  'C3 ~  G2 -  E2 ~  B2 - ',
  'D3 ~  A2 -  F2 ~  C3 - ',
  'A2 ~  E3 -  G2 ~  D3 - ',
  'F2 ~  C3 -  G2 ~  D3 G2',
]);

const TABLE1_PERC = parsePercBars([
  // Section A: light wooden bounce
  'K - R H K - R H',
  'K - R H K H R H',
  'K - R H K - R H',
  'K - R H X - R O',
  // Section A'
  'X - R H K H R H',
  'K - R H K H R O',
  'X - R H K - R H',
  'K H R H X R S O',
  // Section B: livelier groove
  'X - S H K H S H',
  'X - S H K H S O',
  'X - S H K - S H',
  'X H S H K S X O',
  // Section C: airy bridge -> turnaround fill
  'K - R H K - R H',
  'K - R H K H R O',
  'X - S H K H S H',
  'X H S H K R S O',
]);

// ============================================================================
// Table 2: Crystal Prism — 124 BPM, D Dorian celesta shimmer & flowing arps
// 16 bars (128 eighth-note steps): A -> A' -> B -> C (Crystalline bridge)
// ============================================================================
const TABLE2_LEAD = parseMelodicBars([
  // Section A (bars 1-4): Dm7 -> G9 -> Fmaj7 -> C/Am7
  'D5 ~  A5 F5 E5 D5 A4 - ',
  'B5 ~  A5 G5 D5 E5 G5 - ',
  'A5 C6 A5 ~  G5 F5 E5 D5',
  'G5 ~  E5 C5 E5 G5 A5 - ',
  // Section A' (bars 5-8): prismatic upper shimmer
  'F5 A5 D6 ~  C6 A5 F5 D5',
  'G5 B5 D6 ~  B5 A5 G5 E5',
  'A5 ~  C6 D6 C6 A5 G5 F5',
  'E5 G5 A5 ~  G5 E5 D5 - ',
  // Section B (bars 9-12): G -> Am7 -> Dm7/G -> C/A7sus4
  'B5 D6 B5 A5 G5 ~  D5 G5',
  'C6 ~  A5 G5 E5 G5 A5 - ',
  'D6 C6 A5 F5 B5 A5 G5 D5',
  'G5 A5 E5 ~  G5 F5 E5 C5',
  // Section C (bars 13-16): shimmering Dorian ascent + gentle return
  'F5 ~  A5 C6 B5 ~  G5 D5',
  'A5 ~  C6 E6 D6 C6 A5 - ',
  'B5 D6 C6 A5 G5 F5 E5 D5',
  'E5 ~  G5 A5 C6 ~  A5 - ',
]);

const TABLE2_ARP = parseMelodicBars([
  // Section A
  'D4 F4 A4 C5 A4 F4 A4 C5',
  'D4 G4 B4 D5 B4 G4 B4 D5',
  'C4 F4 A4 C5 A4 F4 A4 F4',
  'C4 E4 G4 C5 C4 E4 A4 E4',
  // Section A'
  'D4 F4 A4 D5 C5 A4 F4 A4',
  'D4 G4 B4 D5 E5 B4 G4 B4',
  'C4 F4 A4 C5 E5 C5 A4 F4',
  'C4 E4 G4 B4 C4 E4 A4 E4',
  // Section B
  'D4 G4 B4 D5 B4 G4 D5 B4',
  'E4 A4 C5 E5 C5 A4 E5 C5',
  'D4 F4 A4 D5 D4 G4 B4 D5',
  'E4 G4 C5 G4 E4 A4 D5 A4',
  // Section C
  'C4 F4 A4 C5 D4 G4 B4 D5',
  'E4 A4 C5 E5 D4 F4 A4 D5',
  'D4 G4 B4 D5 C4 F4 A4 C5',
  'C4 E4 G4 C5 E4 A4 C5 E5',
]);

const TABLE2_BASS = parseMelodicBars([
  // Section A
  'D3 ~  A2 -  D3 ~  C3 - ',
  'G2 ~  D3 -  G2 ~  B2 - ',
  'F2 ~  C3 -  F2 ~  A2 - ',
  'C3 ~  G2 -  A2 ~  E2 - ',
  // Section A'
  'D3 ~  A2 D3 F2 ~  C3 A2',
  'G2 ~  D3 G2 B2 ~  D3 G2',
  'F2 ~  C3 F2 A2 ~  C3 F2',
  'C3 ~  G2 C3 A2 ~  E2 A2',
  // Section B
  'G2 ~  D3 -  B2 ~  G2 - ',
  'A2 ~  E3 -  C3 ~  A2 - ',
  'D3 ~  A2 -  G2 ~  B2 - ',
  'C3 ~  G2 -  A2 ~  E3 A2',
  // Section C
  'F2 ~  C3 -  G2 ~  D3 - ',
  'A2 ~  E3 -  D3 ~  A2 - ',
  'G2 ~  D3 -  F2 ~  C3 - ',
  'C3 ~  G2 -  A2 ~  E3 A2',
]);

const TABLE2_PERC = parsePercBars([
  // Section A: crisp crystalline pulse
  'K H R H K H R H',
  'K H R H K - R O',
  'K H R H K H R H',
  'K H R H X H R O',
  // Section A'
  'X H R H K H R H',
  'X H R H K H R O',
  'X H R H K H R H',
  'X H R R K H S O',
  // Section B: sparkling syncopation
  'X H S H K H S H',
  'X H S H K H S O',
  'X H S H X H S H',
  'X H S R K H S O',
  // Section C: crystal shimmer -> cadence
  'K H R H K H R H',
  'X H R H K H R O',
  'X H S H K H S H',
  'X H S R K R S O',
]);

// ============================================================================
// Table 3: Starlight Runes — 130 BPM, G Minor heroic cosmic adventure
// 16 bars (128 eighth-note steps): A -> A' -> B -> C (Rune bridge + D7)
// ============================================================================
const TABLE3_LEAD = parseMelodicBars([
  // Section A (bars 1-4): Gm -> Eb -> Bb -> F/D7
  'G5 ~  D5 G5 Bb5 A5 G5 F5',
  'G5 ~  Eb5 G5 Bb5 C6 Bb5 - ',
  'D6 ~  Bb5 F5 Bb5 C6 D6 C6',
  'A5 F5 A5 ~  F#5 A5 D5 - ',
  // Section A' (bars 5-8): heroic octave push
  'G5 Bb5 D6 ~  C6 Bb5 A5 G5',
  'Eb6 ~  Bb5 G5 Bb5 C6 D6 - ',
  'F6 Eb6 D6 C6 Bb5 ~  A5 G5',
  'A5 ~  D6 ~  F#5 A5 D6 - ',
  // Section B (bars 9-12): Cm7 -> Gm -> Eb/F -> D7
  'C6 ~  Eb6 D6 C6 Bb5 G5 - ',
  'D6 ~  Bb5 G5 A5 Bb5 D6 - ',
  'Eb6 D6 C6 Bb5 A5 C6 F5 A5',
  'D6 ~  A5 F#5 A5 C6 Bb5 A5',
  // Section C (bars 13-16): cosmic rune ascent + tense dominant cadence
  'Eb6 ~  Bb5 G5 F6 ~  C6 A5',
  'D6 ~  Bb5 G5 C6 Bb5 A5 G5',
  'C6 ~  Eb6 G6 F6 Eb6 D6 C6',
  'D6 ~  ~  C6 Bb5 A5 F#5 A5',
]);

const TABLE3_ARP = parseMelodicBars([
  // Section A
  'G4 Bb4 D5 G5 D5 Bb4 D5 Bb4',
  'G4 Bb4 Eb5 G5 Eb5 Bb4 Eb5 Bb4',
  'F4 Bb4 D5 F5 D5 Bb4 D5 Bb4',
  'F4 A4 C5 F5 F#4 A4 D5 A4',
  // Section A'
  'G4 Bb4 D5 G5 Bb5 G5 D5 Bb4',
  'G4 Bb4 Eb5 G5 Bb5 G5 Eb5 Bb4',
  'F4 Bb4 D5 F5 Bb5 F5 D5 Bb4',
  'F#4 A4 D5 F#5 D5 A4 F#4 A4',
  // Section B
  'G4 C5 Eb5 G5 Eb5 C5 Eb5 C5',
  'G4 Bb4 D5 G5 D5 Bb4 G5 D5',
  'G4 Bb4 Eb5 Bb4 F4 A4 C5 F5',
  'F#4 A4 D5 F#5 D5 A4 C5 A4',
  // Section C
  'G4 Bb4 Eb5 G5 F4 A4 C5 F5',
  'G4 Bb4 D5 G5 D5 Bb4 G4 Bb4',
  'G4 C5 Eb5 G5 F4 A4 C5 F5',
  'F#4 A4 D5 F#5 A5 F#5 D5 A4',
]);

const TABLE3_BASS = parseMelodicBars([
  // Section A
  'G2  ~  G2  D3  G2  ~  F2  - ',
  'Eb2 ~  Eb2 Bb2 Eb2 ~  D2  - ',
  'Bb2 ~  Bb2 F3  Bb2 ~  A2  - ',
  'F2  ~  C3  -   D2  ~  F#2 A2',
  // Section A'
  'G2  ~  D3  G2  Bb2 ~  A2  G2',
  'Eb2 ~  Bb2 Eb2 G2  ~  F2  Eb2',
  'Bb2 ~  F3  Bb2 D3  ~  C3  Bb2',
  'D2  ~  A2  D3  F#2 ~  A2  D3',
  // Section B
  'C3  ~  C3  G2  C3  ~  Bb2 - ',
  'G2  ~  G2  D3  G2  ~  F2  - ',
  'Eb2 ~  Bb2 -   F2  ~  C3  - ',
  'D2  ~  A2  D3  D2  F#2 A2 D3',
  // Section C
  'Eb2 ~  Bb2 Eb2 F2  ~  C3  F2',
  'G2  ~  D3  G2  F2  ~  D3  G2',
  'C3  ~  G2  C3  F2  ~  C3  F2',
  'D2  ~  A2  D3  D2  F#2 A2 D3',
]);

const TABLE3_PERC = parsePercBars([
  // Section A: driving adventurous pulse
  'X H S H K H S H',
  'X H S H K K S O',
  'X H S H K H S H',
  'X H S H K R X O',
  // Section A'
  'X H S H K K S H',
  'X H S H K H S O',
  'X H S H X K S H',
  'X H S K X S S O',
  // Section B: full epic propulsion
  'X H S H X H S H',
  'X H S H K K S O',
  'X H S H X H S H',
  'X H S K X R S O',
  // Section C: cosmic build -> dramatic fill
  'X H S H K H S H',
  'X H S H K K S O',
  'X H S H X H S H',
  'X H S K X S S O',
]);

// ============================================================================
// Table 4: Magma Forge — 134 BPM, E Phrygian heavy anvil metal & driving bass
// 8 bars (64 eighth-note steps): A (1-2) -> A' (3-4) -> B (5-6) -> C (7-8)
// ============================================================================
const TABLE4_LEAD = parseMelodicBars([
  // Section A (bars 1-2): Em -> F (Phrygian b2 tension)
  'E5 ~  F5 E5 G5 F5 E5 B4',
  'F5 ~  A5 G5 F5 E5 D5 - ',
  // Section A' (bars 3-4): forged anvil octave climb
  'E5 G5 B5 ~  C6 B5 A5 G5',
  'F5 ~  E5 D5 E5 G5 F5 E5',
  // Section B (bars 5-6): Am -> G -> F heavy furnace riff
  'A5 ~  C6 B5 A5 G5 F5 E5',
  'G5 ~  B5 A5 G5 F5 E5 D5',
  // Section C (bars 7-8): molten hammer cadence -> E Phrygian resolve
  'F5 A5 C6 ~  B5 A5 G5 F5',
  'E5 ~  F5 ~  G5 F5 E5 - ',
]);

const TABLE4_ARP = parseMelodicBars([
  // Section A
  'E4 G4 B4 E5 B4 G4 B4 G4',
  'F4 A4 C5 F5 C5 A4 C5 A4',
  // Section A'
  'E4 G4 B4 E5 G5 E5 B4 G4',
  'D4 F4 A4 D5 F4 A4 B4 F4',
  // Section B
  'A4 C5 E5 A5 E5 C5 E5 C5',
  'G4 B4 D5 G5 D5 B4 D5 B4',
  // Section C
  'F4 A4 C5 F5 C5 A4 F4 A4',
  'E4 F4 B4 E5 B4 G4 F4 E4',
]);

const TABLE4_BASS = parseMelodicBars([
  // Section A: heavy driving E2 -> F2 Phrygian pedal
  'E2 ~  E2 B2 E2 ~  F2 - ',
  'F2 ~  F2 C3 F2 ~  D2 - ',
  // Section A'
  'E2 ~  B2 E2 G2 ~  F2 E2',
  'D2 ~  A2 D2 F2 ~  E2 B1',
  // Section B: Am -> G heavy pulse
  'A2 ~  E2 A2 A2 ~  G2 - ',
  'G2 ~  D2 G2 G2 ~  F2 - ',
  // Section C: molten descent back to E2
  'F2 ~  C3 F2 G2 ~  F2 D2',
  'E2 ~  F2 E2 B2 ~  E2 - ',
]);

const TABLE4_PERC = parsePercBars([
  // Section A: heavy metallic hammer groove (rim = anvil clank)
  'X R S H K R S H',
  'X R S H K K S O',
  // Section A'
  'X R S R K H S H',
  'X R S K X R S O',
  // Section B: full furnace double-kick propulsion
  'X H S R X K S H',
  'X H S R K K S O',
  // Section C: climactic anvil fill
  'X R S R K R S H',
  'X R S K X R S O',
]);

// ============================================================================
// Table 5: Shadow Belfry (幽影钟楼) — 142 BPM, D Harmonic Minor (D E F G A Bb C#)
// 8 bars (64 eighth-note steps): Gothic cathedral organ + bell percussion + driving bass
// ============================================================================
const TABLE5_LEAD = parseMelodicBars([
  // Section A (bars 1-2): Dm -> A7 (harmonic minor C# leading tone)
  'D5 ~  F5 E5 D5 A5 ~  G5',
  'F5 E5 D5 C#5 E5 A5 ~  - ',
  // Section A' (bars 3-4): Bb -> Gm -> A7 organ spire ascent
  'Bb5 ~ A5 G5 F5 G5 A5 F5',
  'E5 ~  C#5 E5 A5 G5 F5 E5',
  // Section B (bars 5-6): midnight belfry counter-theme
  'D6 ~  C#6 A5 Bb5 A5 G5 F5',
  'G5 ~  Bb5 A5 G5 F5 E5 C#5',
  // Section C (bars 7-8): dramatic D harmonic minor cadence
  'F5 A5 D6 ~  C#6 Bb5 A5 G5',
  'F5 E5 C#5 E5 D5 ~  D5 - ',
]);

const TABLE5_ARP = parseMelodicBars([
  'D4 F4 A4 D5 A4 F4 A4 F4',
  'A3 C#4 E4 A4 E4 C#4 E4 C#4',
  'Bb3 D4 F4 Bb4 F4 D4 F4 D4',
  'G3 Bb3 D4 G4 A3 C#4 E4 A4',
  'D4 F4 A4 D5 F5 D5 A4 F4',
  'G3 Bb3 D4 G4 E4 C#4 A3 E4',
  'Bb3 D4 F4 Bb4 G3 Bb3 D4 G4',
  'A3 C#4 E4 A4 D4 F4 A4 D5',
]);

const TABLE5_BASS = parseMelodicBars([
  'D2 ~  D2 A2 D2 ~  F2 E2',
  'A2 ~  E2 A2 C#2 ~ E2 A2',
  'Bb1 ~ F2 Bb2 Bb1 ~ A1 - ',
  'G2 ~  D2 G2 A2 ~  E2 A1',
  'D2 ~  A2 D2 F2 ~  D2 C#2',
  'G2 ~  D2 G2 A2 ~  C#2 A1',
  'Bb1 ~ F2 Bb2 G2 ~  D2 G2',
  'A2 ~  C#2 E2 D2 ~  D2 - ',
]);

const TABLE5_PERC = parsePercBars([
  // Bell rim strikes on beat 1/3 + rapid double-kick organ drive
  'X R S H K R S H',
  'X H S R K K S O',
  'X R S H X K S H',
  'X R S K X R S O',
  'X H S R K R S H',
  'X R S H K K S O',
  'X R S R K R S H',
  'X R S K X R S O',
]);

// ============================================================================
// Camp / Expedition Map: Starlight Camp — 92 BPM, F Major cozy hearth ambience
// 8 bars (64 eighth-note steps): gentle harp & warm celesta lullaby
// ============================================================================
const CAMP_LEAD = parseMelodicBars([
  // Section A (bars 1-4): Fmaj7 -> Dm7 -> Bbmaj7 -> C9sus4
  'A4 ~  C5 ~  F5 ~  E5 D5',
  'C5 ~  ~  -  A4 ~  G4 F4',
  'G4 ~  A4 ~  D5 ~  C5 A4',
  'G4 ~  ~  -  -  -  C5 - ',
  // Section B (bars 5-8): warm lift & cozy resolution
  'F5 ~  E5 D5 C5 ~  A4 C5',
  'D5 ~  C5 A4 G4 ~  -  - ',
  'Bb4 ~ C5 D5 E5 ~  G5 E5',
  'F5 ~  C5 ~  A4 ~  -  - ',
]);

const CAMP_ARP = parseMelodicBars([
  // Section A
  'F3 A3 C4 E4 C4 A3 C4 A3',
  'D3 F3 A3 C4 A3 F3 A3 F3',
  'Bb3 D4 F4 A4 F4 D4 F4 D4',
  'C4 E4 G4 Bb4 G4 E4 G4 E4',
  // Section B
  'F3 A3 C4 F4 C4 A3 C4 A3',
  'D3 F3 A3 D4 A3 F3 A3 F3',
  'G3 Bb3 D4 F4 C4 E4 G4 C5',
  'F3 A3 C4 F4 A4 F4 C4 A3',
]);

const CAMP_BASS = parseMelodicBars([
  // Section A
  'F2 ~  ~  ~  C3 ~  -  - ',
  'D2 ~  ~  ~  A2 ~  -  - ',
  'Bb2 ~ ~  ~  F2 ~  -  - ',
  'C2 ~  ~  ~  G2 ~  C3 - ',
  // Section B
  'F2 ~  ~  ~  C3 ~  -  - ',
  'D2 ~  ~  ~  A2 ~  -  - ',
  'G2 ~  ~  -  C2 ~  G2 - ',
  'F2 ~  ~  ~  F2 ~  -  - ',
]);

const CAMP_PERC = parsePercBars([
  // Ultra-soft campfire rim/shaker whisper
  '- - - - R - - -',
  '- - - H - - - -',
  '- - - - R - - -',
  '- - - H - - R -',
  '- - - - R - - -',
  '- - - H - - - -',
  '- - - - R - - H',
  '- - - - - - - -',
]);

export const DUNGEON_BGM_TRACKS: readonly BgmTrackSpec[] = [
  {
    id: 'table1',
    tableNumber: 1,
    name: '荧光蘑菇林窟',
    shortLabel: '台1 菌菇',
    mood: '118 BPM · 明亮木琴 · 16小节',
    bpm: 118,
    stepsPerBeat: 2,
    stepMs: stepMsFromBpm(118, 2),
    sectionLength: 32,
    busFilterHz: 2800,
    bossBpmMultiplier: 1.05,
    gainScale: 1.0,
    delayFeedback: 0.24,
    delayWet: 0.14,
    delayStepRatio: 1.5,
    scaleRootMidi: 60, // C4
    scaleMode: 'major',
    leadTimbre: {
      wave: 'triangle',
      filterCutoffHz: 2500,
      filterEnvHz: 4600,
      filterEnvDecaySec: 0.085,
      attackSec: 0.006,
      decaySec: 0.11,
      sustainLevel: 0.52,
      releaseSec: 0.18,
      gain: 0.135,
      overtoneRatio: 2.0,
      overtoneGain: 0.22,
      pluckClick: 0.18,
      delaySend: 0.45,
    },
    arpTimbre: {
      wave: 'sine',
      filterCutoffHz: 2100,
      filterEnvHz: 3200,
      filterEnvDecaySec: 0.07,
      attackSec: 0.01,
      decaySec: 0.09,
      sustainLevel: 0.42,
      releaseSec: 0.16,
      gain: 0.068,
      delaySend: 0.55,
    },
    bassTimbre: {
      wave: 'triangle',
      filterCutoffHz: 480,
      filterEnvHz: 920,
      filterEnvDecaySec: 0.09,
      attackSec: 0.008,
      decaySec: 0.12,
      sustainLevel: 0.65,
      releaseSec: 0.2,
      gain: 0.15,
    },
    percGain: 0.095,
    leadNotes: TABLE1_LEAD.notes,
    leadHolds: TABLE1_LEAD.holds,
    arpNotes: TABLE1_ARP.notes,
    arpHolds: TABLE1_ARP.holds,
    bassNotes: TABLE1_BASS.notes,
    bassHolds: TABLE1_BASS.holds,
    percSteps: TABLE1_PERC,
    leadWave: 'triangle',
    bassWave: 'triangle',
    shimmerRatio: 2.0,
  },
  {
    id: 'table2',
    tableNumber: 2,
    name: '糖果水晶矿洞',
    shortLabel: '台2 晶洞',
    mood: '124 BPM · 多利亚钟琴 · 16小节',
    bpm: 124,
    stepsPerBeat: 2,
    stepMs: stepMsFromBpm(124, 2),
    sectionLength: 32,
    busFilterHz: 3400,
    bossBpmMultiplier: 1.05,
    gainScale: 1.0,
    delayFeedback: 0.3,
    delayWet: 0.17,
    delayStepRatio: 1.5,
    scaleRootMidi: 62, // D4
    scaleMode: 'dorian',
    leadTimbre: {
      wave: 'sine',
      filterCutoffHz: 3800,
      filterEnvHz: 5600,
      filterEnvDecaySec: 0.07,
      attackSec: 0.004,
      decaySec: 0.14,
      sustainLevel: 0.46,
      releaseSec: 0.25,
      gain: 0.125,
      overtoneRatio: 3.0,
      overtoneGain: 0.19,
      pluckClick: 0.14,
      delaySend: 0.6,
    },
    arpTimbre: {
      wave: 'triangle',
      filterCutoffHz: 2700,
      filterEnvHz: 4100,
      filterEnvDecaySec: 0.06,
      attackSec: 0.007,
      decaySec: 0.08,
      sustainLevel: 0.45,
      releaseSec: 0.17,
      gain: 0.07,
      delaySend: 0.62,
    },
    bassTimbre: {
      wave: 'triangle',
      filterCutoffHz: 520,
      filterEnvHz: 980,
      filterEnvDecaySec: 0.09,
      attackSec: 0.009,
      decaySec: 0.12,
      sustainLevel: 0.62,
      releaseSec: 0.21,
      gain: 0.14,
    },
    percGain: 0.09,
    leadNotes: TABLE2_LEAD.notes,
    leadHolds: TABLE2_LEAD.holds,
    arpNotes: TABLE2_ARP.notes,
    arpHolds: TABLE2_ARP.holds,
    bassNotes: TABLE2_BASS.notes,
    bassHolds: TABLE2_BASS.holds,
    percSteps: TABLE2_PERC,
    leadWave: 'sine',
    bassWave: 'triangle',
    shimmerRatio: 3.0,
  },
  {
    id: 'table3',
    tableNumber: 3,
    name: '星光古堡遗迹',
    shortLabel: '台3 星殿',
    mood: '130 BPM · 星际小调 · 16小节',
    bpm: 130,
    stepsPerBeat: 2,
    stepMs: stepMsFromBpm(130, 2),
    sectionLength: 32,
    busFilterHz: 2550,
    bossBpmMultiplier: 1.055,
    gainScale: 1.0,
    delayFeedback: 0.27,
    delayWet: 0.15,
    delayStepRatio: 1.5,
    scaleRootMidi: 67, // G4
    scaleMode: 'minor',
    leadTimbre: {
      wave: 'sawtooth',
      filterCutoffHz: 1450,
      filterQ: 1.4,
      filterEnvHz: 3600,
      filterEnvDecaySec: 0.11,
      attackSec: 0.012,
      decaySec: 0.13,
      sustainLevel: 0.62,
      releaseSec: 0.2,
      gain: 0.095,
      overtoneRatio: 0.5,
      overtoneGain: 0.24,
      detuneCents: 5,
      delaySend: 0.52,
    },
    arpTimbre: {
      wave: 'triangle',
      filterCutoffHz: 2300,
      filterEnvHz: 3500,
      filterEnvDecaySec: 0.07,
      attackSec: 0.008,
      decaySec: 0.09,
      sustainLevel: 0.45,
      releaseSec: 0.15,
      gain: 0.068,
      delaySend: 0.55,
    },
    bassTimbre: {
      wave: 'sawtooth',
      filterCutoffHz: 360,
      filterQ: 1.25,
      filterEnvHz: 1100,
      filterEnvDecaySec: 0.095,
      attackSec: 0.007,
      decaySec: 0.11,
      sustainLevel: 0.66,
      releaseSec: 0.18,
      gain: 0.14,
    },
    percGain: 0.105,
    leadNotes: TABLE3_LEAD.notes,
    leadHolds: TABLE3_LEAD.holds,
    arpNotes: TABLE3_ARP.notes,
    arpHolds: TABLE3_ARP.holds,
    bassNotes: TABLE3_BASS.notes,
    bassHolds: TABLE3_BASS.holds,
    percSteps: TABLE3_PERC,
    leadWave: 'sawtooth',
    bassWave: 'sawtooth',
    shimmerRatio: 0.5,
  },
  {
    id: 'table4',
    tableNumber: 4,
    name: '熔岩锻炉',
    shortLabel: '台4 锻炉',
    mood: '134 BPM · E弗里吉亚锻铁 · A/B段',
    bpm: 134,
    stepsPerBeat: 2,
    stepMs: stepMsFromBpm(134, 2),
    sectionLength: 16,
    busFilterHz: 2650,
    bossBpmMultiplier: 1.052,
    gainScale: 1.0,
    delayFeedback: 0.24,
    delayWet: 0.14,
    delayStepRatio: 1.5,
    scaleRootMidi: 64, // E4
    scaleMode: 'phrygian',
    leadTimbre: {
      wave: 'sawtooth',
      filterCutoffHz: 1550,
      filterQ: 1.6,
      filterEnvHz: 3900,
      filterEnvDecaySec: 0.1,
      attackSec: 0.009,
      decaySec: 0.12,
      sustainLevel: 0.6,
      releaseSec: 0.18,
      gain: 0.095,
      overtoneRatio: 1.5,
      overtoneGain: 0.22,
      detuneCents: 6,
      pluckClick: 0.28,
      delaySend: 0.45,
    },
    arpTimbre: {
      wave: 'square',
      filterCutoffHz: 2050,
      filterEnvHz: 3300,
      filterEnvDecaySec: 0.065,
      attackSec: 0.006,
      decaySec: 0.085,
      sustainLevel: 0.42,
      releaseSec: 0.14,
      gain: 0.062,
      delaySend: 0.48,
    },
    bassTimbre: {
      wave: 'sawtooth',
      filterCutoffHz: 320,
      filterQ: 1.4,
      filterEnvHz: 980,
      filterEnvDecaySec: 0.09,
      attackSec: 0.006,
      decaySec: 0.11,
      sustainLevel: 0.68,
      releaseSec: 0.17,
      gain: 0.145,
    },
    percGain: 0.115,
    leadNotes: TABLE4_LEAD.notes,
    leadHolds: TABLE4_LEAD.holds,
    arpNotes: TABLE4_ARP.notes,
    arpHolds: TABLE4_ARP.holds,
    bassNotes: TABLE4_BASS.notes,
    bassHolds: TABLE4_BASS.holds,
    percSteps: TABLE4_PERC,
    leadWave: 'sawtooth',
    bassWave: 'sawtooth',
    shimmerRatio: 1.5,
  },
  {
    id: 'table5',
    tableNumber: 5,
    name: '幽影钟楼',
    shortLabel: '台5 钟楼',
    mood: '142 BPM · D和声小调 · 钟楼管风琴',
    bpm: 142,
    stepsPerBeat: 2,
    stepMs: stepMsFromBpm(142, 2),
    sectionLength: 16,
    busFilterHz: 2850,
    bossBpmMultiplier: 1.045,
    gainScale: 1.0,
    delayFeedback: 0.28,
    delayWet: 0.16,
    delayStepRatio: 1.5,
    scaleRootMidi: 62, // D4
    scaleMode: 'harmonic_minor',
    leadTimbre: {
      wave: 'sawtooth',
      filterCutoffHz: 1850,
      filterQ: 1.8,
      filterEnvHz: 4200,
      filterEnvDecaySec: 0.11,
      attackSec: 0.01,
      decaySec: 0.14,
      sustainLevel: 0.68,
      releaseSec: 0.22,
      gain: 0.092,
      overtoneRatio: 2.0,
      overtoneGain: 0.26,
      detuneCents: 7,
      pluckClick: 0.22,
      delaySend: 0.52,
    },
    arpTimbre: {
      wave: 'triangle',
      filterCutoffHz: 2300,
      filterEnvHz: 3600,
      filterEnvDecaySec: 0.08,
      attackSec: 0.008,
      decaySec: 0.1,
      sustainLevel: 0.45,
      releaseSec: 0.18,
      gain: 0.068,
      overtoneRatio: 2.0,
      overtoneGain: 0.18,
      delaySend: 0.55,
    },
    bassTimbre: {
      wave: 'sawtooth',
      filterCutoffHz: 340,
      filterQ: 1.5,
      filterEnvHz: 1050,
      filterEnvDecaySec: 0.085,
      attackSec: 0.005,
      decaySec: 0.1,
      sustainLevel: 0.7,
      releaseSec: 0.16,
      gain: 0.14,
    },
    percGain: 0.12,
    leadNotes: TABLE5_LEAD.notes,
    leadHolds: TABLE5_LEAD.holds,
    arpNotes: TABLE5_ARP.notes,
    arpHolds: TABLE5_ARP.holds,
    bassNotes: TABLE5_BASS.notes,
    bassHolds: TABLE5_BASS.holds,
    percSteps: TABLE5_PERC,
    leadWave: 'sawtooth',
    bassWave: 'sawtooth',
    shimmerRatio: 2.0,
  },
];

export const CAMP_BGM_TRACK: BgmTrackSpec = {
  id: 'camp',
  tableNumber: 0,
  name: '星光暖火营地',
  shortLabel: '营地氛围',
  mood: '92 BPM · 暖木竖琴 · 休整氛围',
  bpm: 92,
  stepsPerBeat: 2,
  stepMs: stepMsFromBpm(92, 2),
  sectionLength: 32,
  busFilterHz: 2200,
  bossBpmMultiplier: 1.0,
  gainScale: 0.66,
  delayFeedback: 0.32,
  delayWet: 0.2,
  delayStepRatio: 2.0,
  scaleRootMidi: 65, // F4
  scaleMode: 'major',
  leadTimbre: {
    wave: 'sine',
    filterCutoffHz: 2400,
    filterEnvHz: 3400,
    filterEnvDecaySec: 0.12,
    attackSec: 0.018,
    decaySec: 0.22,
    sustainLevel: 0.48,
    releaseSec: 0.36,
    gain: 0.115,
    overtoneRatio: 2.0,
    overtoneGain: 0.14,
    delaySend: 0.65,
  },
  arpTimbre: {
    wave: 'triangle',
    filterCutoffHz: 1750,
    filterEnvHz: 2500,
    filterEnvDecaySec: 0.1,
    attackSec: 0.014,
    decaySec: 0.16,
    sustainLevel: 0.38,
    releaseSec: 0.28,
    gain: 0.062,
    delaySend: 0.55,
  },
  bassTimbre: {
    wave: 'sine',
    filterCutoffHz: 360,
    attackSec: 0.025,
    decaySec: 0.2,
    sustainLevel: 0.68,
    releaseSec: 0.34,
    gain: 0.12,
  },
  percGain: 0.045,
  leadNotes: CAMP_LEAD.notes,
  leadHolds: CAMP_LEAD.holds,
  arpNotes: CAMP_ARP.notes,
  arpHolds: CAMP_ARP.holds,
  bassNotes: CAMP_BASS.notes,
  bassHolds: CAMP_BASS.holds,
  percSteps: CAMP_PERC,
  leadWave: 'sine',
  bassWave: 'sine',
  shimmerRatio: 2.0,
};

export const ALL_BGM_TRACKS: readonly BgmTrackSpec[] = [...DUNGEON_BGM_TRACKS, CAMP_BGM_TRACK];

/**
 * Musical stingers (short emotional jingles) parameterized by scale degrees
 * so they harmonize naturally with whichever table's key is currently active.
 */
export const BGM_STINGERS: Readonly<Record<BgmStingerType, readonly BgmStingerNote[]>> = {
  boss_intro: [
    // Low tense brass-like descent followed by dramatic octave rise
    {
      offsetSec: 0.0,
      durationSec: 0.28,
      degree: 0,
      octaveShift: -1,
      gain: 0.24,
      wave: 'sawtooth',
    },
    {
      offsetSec: 0.2,
      durationSec: 0.26,
      degree: 0,
      octaveShift: -1,
      gain: 0.22,
      wave: 'sawtooth',
      semitoneOverride: -1,
    },
    {
      offsetSec: 0.4,
      durationSec: 0.28,
      degree: 4,
      octaveShift: -1,
      gain: 0.24,
      wave: 'sawtooth',
    },
    {
      offsetSec: 0.64,
      durationSec: 0.68,
      degree: 0,
      octaveShift: 0,
      gain: 0.26,
      wave: 'sawtooth',
    },
    {
      offsetSec: 0.64,
      durationSec: 0.68,
      degree: 4,
      octaveShift: 0,
      gain: 0.19,
      wave: 'triangle',
    },
  ],
  victory: [
    // Bright triumphant rising fanfare resolving on tonic major/modal chord
    { offsetSec: 0.0, durationSec: 0.16, degree: 0, octaveShift: 0, gain: 0.18, wave: 'triangle' },
    { offsetSec: 0.12, durationSec: 0.16, degree: 2, octaveShift: 0, gain: 0.19, wave: 'triangle' },
    { offsetSec: 0.24, durationSec: 0.18, degree: 4, octaveShift: 0, gain: 0.21, wave: 'triangle' },
    { offsetSec: 0.38, durationSec: 0.2, degree: 5, octaveShift: 0, gain: 0.19, wave: 'triangle' },
    { offsetSec: 0.54, durationSec: 0.72, degree: 7, octaveShift: 0, gain: 0.24, wave: 'triangle' },
    { offsetSec: 0.54, durationSec: 0.72, degree: 4, octaveShift: 0, gain: 0.15, wave: 'sine' },
    { offsetSec: 0.54, durationSec: 0.72, degree: 0, octaveShift: 0, gain: 0.14, wave: 'sine' },
  ],
  defeat: [
    // Gentle descending sigh without harsh dissonance
    { offsetSec: 0.0, durationSec: 0.28, degree: 4, octaveShift: 0, gain: 0.18, wave: 'triangle' },
    { offsetSec: 0.24, durationSec: 0.28, degree: 2, octaveShift: 0, gain: 0.17, wave: 'triangle' },
    { offsetSec: 0.48, durationSec: 0.32, degree: 1, octaveShift: 0, gain: 0.16, wave: 'triangle' },
    { offsetSec: 0.76, durationSec: 0.85, degree: 0, octaveShift: 0, gain: 0.2, wave: 'sine' },
    { offsetSec: 0.76, durationSec: 0.85, degree: 0, octaveShift: -1, gain: 0.15, wave: 'sine' },
  ],
};

export function getBgmTrackSpec(theme: BgmTheme): BgmTrackSpec {
  return ALL_BGM_TRACKS.find((t) => t.id === theme) ?? DUNGEON_BGM_TRACKS[0]!;
}
