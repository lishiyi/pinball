/**
 * Lightweight BGM track metadata, shared types, and musical scale utilities.
 * Kept tiny (<1 KB gzip) so the main entry bundle never eagerly loads full
 * 16-bar procedural scores or the Web Audio synthesizer graph before unlock.
 */

import type { TableNumber } from '../data/biomes';

export type BgmTheme = 'table1' | 'table2' | 'table3' | 'table4' | 'table5' | 'camp';

export type BgmIntensity = 'normal' | 'boss' | 'multiball' | 'boss_multiball';

export type BgmPercHit = 'kick' | 'hat' | 'rim' | 'kick+hat' | 'snare' | 'openhat' | null;

export type BgmSourceMode = 'procedural' | 'external';

export type BgmScaleMode = 'major' | 'dorian' | 'minor' | 'phrygian' | 'harmonic_minor';

export type BgmStingerType = 'boss_intro' | 'victory' | 'defeat';

export interface BgmTrackMeta {
  readonly id: BgmTheme;
  readonly tableNumber: TableNumber | 0;
  readonly name: string;
  readonly shortLabel: string;
  readonly mood: string;
  readonly scaleRootMidi: number;
  readonly scaleMode: BgmScaleMode;
}

export const DUNGEON_BGM_META: readonly BgmTrackMeta[] = [
  {
    id: 'table1',
    tableNumber: 1,
    name: '荧光蘑菇林窟',
    shortLabel: '台1 菌菇',
    mood: '118 BPM · 明亮木琴 · 16小节',
    scaleRootMidi: 60, // C4
    scaleMode: 'major',
  },
  {
    id: 'table2',
    tableNumber: 2,
    name: '糖果水晶矿洞',
    shortLabel: '台2 晶洞',
    mood: '124 BPM · 多利亚钟琴 · 16小节',
    scaleRootMidi: 62, // D4
    scaleMode: 'dorian',
  },
  {
    id: 'table3',
    tableNumber: 3,
    name: '星光古堡遗迹',
    shortLabel: '台3 星殿',
    mood: '130 BPM · 星际小调 · 16小节',
    scaleRootMidi: 67, // G4
    scaleMode: 'minor',
  },
  {
    id: 'table4',
    tableNumber: 4,
    name: '熔岩锻炉',
    shortLabel: '台4 锻炉',
    mood: '134 BPM · E弗里吉亚锻铁 · A/B段',
    scaleRootMidi: 64, // E4
    scaleMode: 'phrygian',
  },
  {
    id: 'table5',
    tableNumber: 5,
    name: '幽影钟楼',
    shortLabel: '台5 钟楼',
    mood: '142 BPM · D和声小调 · 钟楼管风琴',
    scaleRootMidi: 62, // D4
    scaleMode: 'harmonic_minor',
  },
];

export const CAMP_BGM_META: BgmTrackMeta = {
  id: 'camp',
  tableNumber: 0,
  name: '星光暖火营地',
  shortLabel: '营地氛围',
  mood: '92 BPM · 暖木竖琴 · 休整氛围',
  scaleRootMidi: 65, // F4
  scaleMode: 'major',
};

export const ALL_BGM_META: readonly BgmTrackMeta[] = [...DUNGEON_BGM_META, CAMP_BGM_META];

const SCALE_INTERVALS: Readonly<Record<BgmScaleMode, readonly number[]>> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  harmonic_minor: [0, 2, 3, 5, 7, 8, 11],
};

export function midiToFreq(midi: number): number {
  return Number((440 * 2 ** ((midi - 69) / 12)).toFixed(2));
}

/**
 * Resolves a musical scale degree (0-based, supports negative and >6 values) into Hz
 * for the given track's key and mode.
 */
export function getScaleDegreeFreq(
  meta: Pick<BgmTrackMeta, 'scaleRootMidi' | 'scaleMode'>,
  degree: number,
  octaveShift = 0,
): number {
  const intervals = SCALE_INTERVALS[meta.scaleMode];
  const len = intervals.length;
  const wrappedIdx = ((degree % len) + len) % len;
  const octaveOffset = Math.floor(degree / len) + octaveShift;
  const midi = meta.scaleRootMidi + octaveOffset * 12 + intervals[wrappedIdx]!;
  return midiToFreq(midi);
}

export function getBgmThemeForTable(tableNumber: TableNumber): BgmTheme {
  if (tableNumber === 2) return 'table2';
  if (tableNumber === 3) return 'table3';
  if (tableNumber === 4) return 'table4';
  if (tableNumber === 5) return 'table5';
  return 'table1';
}

export function getBgmTrackMeta(theme: BgmTheme): BgmTrackMeta {
  return ALL_BGM_META.find((t) => t.id === theme) ?? DUNGEON_BGM_META[0]!;
}
