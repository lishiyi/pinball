/**
 * Procedural 4-voice dungeon BGM track library for Poko Pinball Dungeon.
 *
 * Pure music-theory & arrangement data (no Web Audio / DOM dependencies):
 * - Table 1 (`table1`): Mushroom Mycelium — 118 BPM bright C-major bouncy marimba groove
 * - Table 2 (`table2`): Crystal Prism — 124 BPM sparkling D-Dorian celesta & flowing arpeggios
 * - Table 3 (`table3`): Starlight Runes — 130 BPM heroic G-minor filtered sawtooth & driving bass
 *
 * Each track spans 64 eighth-note steps (8 bars of 4/4):
 * - Steps 0..31: Section A (main motif)
 * - Steps 32..63: Section B (contrasting harmonic lift + turnaround back to A)
 */

export type BgmTheme = 'table1' | 'table2' | 'table3';

export type BgmIntensity = 'normal' | 'boss' | 'multiball';

export type BgmPercHit = 'kick' | 'hat' | 'rim' | 'kick+hat' | null;

export type BgmSourceMode = 'procedural' | 'external';

export interface BgmVoiceTimbre {
  readonly wave: OscillatorType;
  readonly filterCutoffHz: number;
  readonly filterQ?: number;
  readonly attackSec: number;
  readonly releaseSec: number;
  readonly gain: number;
  readonly overtoneRatio?: number;
  readonly overtoneGain?: number;
  readonly detuneCents?: number;
}

export interface BgmTrackSpec {
  readonly id: BgmTheme;
  readonly tableNumber: 1 | 2 | 3;
  readonly name: string;
  readonly shortLabel: string;
  readonly mood: string;
  readonly bpm: number;
  readonly stepsPerBeat: number;
  readonly stepMs: number;
  readonly sectionLength: number;
  readonly busFilterHz: number;
  readonly bossBpmMultiplier: number;
  readonly leadTimbre: BgmVoiceTimbre;
  readonly arpTimbre: BgmVoiceTimbre;
  readonly bassTimbre: BgmVoiceTimbre;
  readonly percGain: number;
  /** Primary melody voice (64 steps: 32-step A + 32-step B). */
  readonly leadNotes: readonly (number | null)[];
  /** Chord arpeggio / harmonic bed voice (64 steps). */
  readonly arpNotes: readonly (number | null)[];
  /** Bassline foundation voice (64 steps). */
  readonly bassNotes: readonly (number | null)[];
  /** Light percussion pattern (64 steps). */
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
  R: 'rim',
  X: 'kick+hat',
};

/**
 * Converts a scientific pitch name (e.g. "C5", "Bb4", "F#3") into Hz.
 * Returns null for rest markers (`null`, `"-"`, `"R"`).
 */
export function noteToFreq(note: string | null): number | null {
  if (!note || note === '-' || note === 'R') return null;
  const match = /^([A-G][#b]?)(-?\d)$/.exec(note.trim());
  if (!match) {
    throw new Error(`Invalid BGM note symbol: ${note}`);
  }
  const [, pitchClass, octaveRaw] = match;
  const semitone = SEMITONE_OFFSETS[pitchClass!];
  const octave = Number(octaveRaw);
  const midi = (octave + 1) * 12 + semitone!;
  return Number((440 * 2 ** ((midi - 69) / 12)).toFixed(2));
}

function parseNoteBars(bars: readonly string[]): readonly (number | null)[] {
  const result: (number | null)[] = [];
  for (const bar of bars) {
    for (const token of bar.trim().split(/\s+/)) {
      result.push(noteToFreq(token));
    }
  }
  return result;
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

/** Computes effective step duration in seconds for the lookahead scheduler. */
export function getEffectiveStepDurationSec(track: BgmTrackSpec, intensity: BgmIntensity): number {
  const tempoMultiplier =
    intensity === 'boss' ? track.bossBpmMultiplier : intensity === 'multiball' ? 1.04 : 1.0;
  return 60 / (track.bpm * tempoMultiplier * track.stepsPerBeat);
}

/**
 * Computes the BGM bus lowpass cutoff frequency for a given track and combat intensity.
 * Higher intensity opens the filter slightly for brighter, more urgent energy.
 */
export function getBusFilterCutoffHz(track: BgmTrackSpec, intensity: BgmIntensity): number {
  if (intensity === 'multiball') return Math.min(7200, Math.round(track.busFilterHz * 1.55));
  if (intensity === 'boss') return Math.min(5600, Math.round(track.busFilterHz * 1.24));
  return track.busFilterHz;
}

// ============================================================================
// Table 1: Mushroom Mycelium — 118 BPM, C Major bright bouncy marimba groove
// Structure: A (C -> G -> Am -> F/G), B (F -> G -> Em/Am -> Dm7/G7)
// ============================================================================
const TABLE1_LEAD = parseNoteBars([
  // Section A (bars 1-4)
  'C5 -  E5 G5 A5 G5 E5 - ',
  'D5 G5 B5 -  A5 G5 D5 - ',
  'E5 -  C5 A4 C5 E5 G5 E5',
  'F5 A5 G5 -  E5 D5 E5 - ',
  // Section B (bars 5-8)
  'A5 -  C6 A5 G5 F5 E5 F5',
  'G5 B5 D6 -  B5 A5 G5 - ',
  'G5 E5 B5 A5 E5 -  C5 E5',
  'F5 A5 G5 F5 E5 D5 B4 D5',
]);

const TABLE1_ARP = parseNoteBars([
  // Section A
  'C4 E4 G4 C5 G4 E4 G4 E4',
  'B3 D4 G4 B4 G4 D4 G4 D4',
  'C4 E4 A4 C5 A4 E4 A4 E4',
  'C4 F4 A4 F4 B3 D4 G4 D4',
  // Section B
  'C4 F4 A4 C5 A4 F4 A4 F4',
  'D4 G4 B4 D5 B4 G4 B4 G4',
  'B3 E4 G4 B4 C4 E4 A4 C5',
  'D4 F4 A4 C5 D4 G4 B4 G4',
]);

const TABLE1_BASS = parseNoteBars([
  // Section A
  'C3 -  -  G2 C3 -  G2 - ',
  'G2 -  -  D3 G2 -  D3 - ',
  'A2 -  -  E3 A2 -  E3 - ',
  'F2 -  C3 -  G2 -  B2 - ',
  // Section B
  'F2 -  C3 -  F2 -  A2 - ',
  'G2 -  D3 -  G2 -  B2 - ',
  'E2 -  B2 -  A2 -  E3 - ',
  'D3 -  A2 -  G2 -  B2 G2',
]);

const TABLE1_PERC = parsePercBars([
  // Section A: light wooden bounce
  'K - R H K - R H',
  'K - R H K H R H',
  'K - R H K - R H',
  'K - R H X - R H',
  // Section B: livelier groove
  'X - R H K H R H',
  'X - R H K H R H',
  'X - R H K - R H',
  'X H R H K R X R',
]);

// ============================================================================
// Table 2: Crystal Prism — 124 BPM, D Dorian celesta shimmer & flowing arps
// Structure: A (Dm7 -> G9 -> Fmaj7 -> C/Am7), B (G -> Am7 -> Dm7/G -> C/A7sus4)
// ============================================================================
const TABLE2_LEAD = parseNoteBars([
  // Section A (bars 1-4)
  'D5 -  A5 F5 E5 D5 A4 - ',
  'B5 -  A5 G5 D5 E5 G5 - ',
  'A5 C6 A5 -  G5 F5 E5 D5',
  'G5 -  E5 C5 E5 G5 A5 - ',
  // Section B (bars 5-8)
  'B5 D6 B5 A5 G5 -  D5 G5',
  'C6 -  A5 G5 E5 G5 A5 - ',
  'D6 C6 A5 F5 B5 A5 G5 D5',
  'G5 A5 E5 -  G5 F5 E5 C5',
]);

const TABLE2_ARP = parseNoteBars([
  // Section A
  'D4 F4 A4 C5 A4 F4 A4 C5',
  'D4 G4 B4 D5 B4 G4 B4 D5',
  'C4 F4 A4 C5 A4 F4 A4 F4',
  'C4 E4 G4 C5 C4 E4 A4 E4',
  // Section B
  'D4 G4 B4 D5 B4 G4 D5 B4',
  'E4 A4 C5 E5 C5 A4 E5 C5',
  'D4 F4 A4 D5 D4 G4 B4 D5',
  'E4 G4 C5 G4 E4 A4 D5 A4',
]);

const TABLE2_BASS = parseNoteBars([
  // Section A
  'D3 -  A2 -  D3 -  C3 - ',
  'G2 -  D3 -  G2 -  B2 - ',
  'F2 -  C3 -  F2 -  A2 - ',
  'C3 -  G2 -  A2 -  E2 - ',
  // Section B
  'G2 -  D3 -  B2 -  G2 - ',
  'A2 -  E3 -  C3 -  A2 - ',
  'D3 -  A2 -  G2 -  B2 - ',
  'C3 -  G2 -  A2 -  E3 A2',
]);

const TABLE2_PERC = parsePercBars([
  // Section A: crisp crystalline pulse
  'K H R H K H R H',
  'K H R H K - R H',
  'K H R H K H R H',
  'K H R H X H R H',
  // Section B: sparkling syncopation
  'X H R H K H R H',
  'X H R H K H R H',
  'X H R H X H R H',
  'X H R R K H R H',
]);

// ============================================================================
// Table 3: Starlight Runes — 130 BPM, G Minor heroic cosmic adventure
// Structure: A (Gm -> Eb -> Bb -> F/D7), B (Cm7 -> Gm -> Eb/F -> D7)
// ============================================================================
const TABLE3_LEAD = parseNoteBars([
  // Section A (bars 1-4)
  'G5 -  D5 G5 Bb5 A5 G5 F5',
  'G5 -  Eb5 G5 Bb5 C6 Bb5 - ',
  'D6 -  Bb5 F5 Bb5 C6 D6 C6',
  'A5 F5 A5 -  F#5 A5 D5 - ',
  // Section B (bars 5-8)
  'C6 -  Eb6 D6 C6 Bb5 G5 - ',
  'D6 -  Bb5 G5 A5 Bb5 D6 - ',
  'Eb6 D6 C6 Bb5 A5 C6 F5 A5',
  'D6 -  A5 F#5 A5 C6 Bb5 A5',
]);

const TABLE3_ARP = parseNoteBars([
  // Section A
  'G4 Bb4 D5 G5 D5 Bb4 D5 Bb4',
  'G4 Bb4 Eb5 G5 Eb5 Bb4 Eb5 Bb4',
  'F4 Bb4 D5 F5 D5 Bb4 D5 Bb4',
  'F4 A4 C5 F5 F#4 A4 D5 A4',
  // Section B
  'G4 C5 Eb5 G5 Eb5 C5 Eb5 C5',
  'G4 Bb4 D5 G5 D5 Bb4 G5 D5',
  'G4 Bb4 Eb5 Bb4 F4 A4 C5 F5',
  'F#4 A4 D5 F#5 D5 A4 C5 A4',
]);

const TABLE3_BASS = parseNoteBars([
  // Section A: steady driving cosmic bassline
  'G2  -  G2  D3  G2  -  F2  - ',
  'Eb2 -  Eb2 Bb2 Eb2 -  D2  - ',
  'Bb2 -  Bb2 F3  Bb2 -  A2  - ',
  'F2  -  C3  -   D2  -  F#2 A2',
  // Section B
  'C3  -  C3  G2  C3  -  Bb2 - ',
  'G2  -  G2  D3  G2  -  F2  - ',
  'Eb2 -  Bb2 -   F2  -  C3  - ',
  'D2  -  A2  D3  D2  F#2 A2 D3',
]);

const TABLE3_PERC = parsePercBars([
  // Section A: driving adventurous pulse
  'X H R H K H R H',
  'X H R H K K R H',
  'X H R H K H R H',
  'X H R H K R X H',
  // Section B: full epic propulsion
  'X H R H X H R H',
  'X H R H K K R H',
  'X H R H X H R H',
  'X H R K X R R H',
]);

export const DUNGEON_BGM_TRACKS: readonly BgmTrackSpec[] = [
  {
    id: 'table1',
    tableNumber: 1,
    name: '荧光蘑菇林窟',
    shortLabel: '台1 菌菇',
    mood: '118 BPM · 明亮木琴 · 四声部',
    bpm: 118,
    stepsPerBeat: 2,
    stepMs: stepMsFromBpm(118, 2),
    sectionLength: 32,
    busFilterHz: 2700,
    bossBpmMultiplier: 1.05,
    leadTimbre: {
      wave: 'triangle',
      filterCutoffHz: 2600,
      attackSec: 0.008,
      releaseSec: 0.19,
      gain: 0.135,
      overtoneRatio: 2.0,
      overtoneGain: 0.22,
    },
    arpTimbre: {
      wave: 'sine',
      filterCutoffHz: 1900,
      attackSec: 0.012,
      releaseSec: 0.16,
      gain: 0.065,
    },
    bassTimbre: {
      wave: 'triangle',
      filterCutoffHz: 460,
      attackSec: 0.01,
      releaseSec: 0.23,
      gain: 0.145,
    },
    percGain: 0.085,
    leadNotes: TABLE1_LEAD,
    arpNotes: TABLE1_ARP,
    bassNotes: TABLE1_BASS,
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
    mood: '124 BPM · 多利亚钟琴 · 四声部',
    bpm: 124,
    stepsPerBeat: 2,
    stepMs: stepMsFromBpm(124, 2),
    sectionLength: 32,
    busFilterHz: 3300,
    bossBpmMultiplier: 1.05,
    leadTimbre: {
      wave: 'sine',
      filterCutoffHz: 3800,
      attackSec: 0.005,
      releaseSec: 0.26,
      gain: 0.125,
      overtoneRatio: 3.0,
      overtoneGain: 0.18,
    },
    arpTimbre: {
      wave: 'triangle',
      filterCutoffHz: 2600,
      attackSec: 0.008,
      releaseSec: 0.17,
      gain: 0.068,
    },
    bassTimbre: {
      wave: 'triangle',
      filterCutoffHz: 520,
      attackSec: 0.01,
      releaseSec: 0.22,
      gain: 0.135,
    },
    percGain: 0.08,
    leadNotes: TABLE2_LEAD,
    arpNotes: TABLE2_ARP,
    bassNotes: TABLE2_BASS,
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
    mood: '130 BPM · 星际小调 · 四声部',
    bpm: 130,
    stepsPerBeat: 2,
    stepMs: stepMsFromBpm(130, 2),
    sectionLength: 32,
    busFilterHz: 2450,
    bossBpmMultiplier: 1.055,
    leadTimbre: {
      wave: 'sawtooth',
      filterCutoffHz: 1550,
      filterQ: 1.3,
      attackSec: 0.014,
      releaseSec: 0.21,
      gain: 0.095,
      overtoneRatio: 0.5,
      overtoneGain: 0.22,
      detuneCents: 4,
    },
    arpTimbre: {
      wave: 'triangle',
      filterCutoffHz: 2200,
      attackSec: 0.008,
      releaseSec: 0.15,
      gain: 0.065,
    },
    bassTimbre: {
      wave: 'sawtooth',
      filterCutoffHz: 380,
      filterQ: 1.1,
      attackSec: 0.008,
      releaseSec: 0.18,
      gain: 0.135,
    },
    percGain: 0.095,
    leadNotes: TABLE3_LEAD,
    arpNotes: TABLE3_ARP,
    bassNotes: TABLE3_BASS,
    percSteps: TABLE3_PERC,
    leadWave: 'sawtooth',
    bassWave: 'sawtooth',
    shimmerRatio: 0.5,
  },
];

export function getBgmThemeForTable(tableNumber: 1 | 2 | 3): BgmTheme {
  return tableNumber === 2 ? 'table2' : tableNumber === 3 ? 'table3' : 'table1';
}

export function getBgmTrackSpec(theme: BgmTheme): BgmTrackSpec {
  return DUNGEON_BGM_TRACKS.find((t) => t.id === theme) ?? DUNGEON_BGM_TRACKS[0]!;
}
