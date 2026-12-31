import type { TableNumber } from '../../data/biomes';

export type TableBackdropArtStatus = 'art' | 'procedural';

export type TableBackdropArtLookup = (
  tableNumber: TableNumber,
  belfryPhase?: 1 | 2 | 3,
) => CanvasImageSource | null;

export interface TableArtConfig {
  readonly tableNumber: TableNumber;
  readonly artPath: string;
  /** Exported pixel dimensions matching logical 360x1280 twin-deck aspect ratio (2x). */
  readonly naturalWidth: number;
  readonly naturalHeight: number;
  /** Alpha for compositing the hand-painted board art over the procedural baseplate. */
  readonly artOpacity: number;
  /** Subtle dark scrim overlay alpha protecting steel ball, creature sticker & red threat contrast. */
  readonly readabilityScrim: number;
  /** Additional lower-deck dark scrim alpha (baked offscreen) reducing busy floor art noise under steel ball & enemies. */
  readonly lowerDeckExtraScrim: number;
  /** Dark scrim hex tint harmonized with each table's palette. */
  readonly scrimColor: string;
}

export const TABLE_ART_MANIFEST: Readonly<Record<TableNumber, TableArtConfig>> = {
  1: {
    tableNumber: 1,
    artPath: 'tables/table1.webp',
    naturalWidth: 720,
    naturalHeight: 2560,
    artOpacity: 0.9,
    readabilityScrim: 0.24,
    lowerDeckExtraScrim: 0.24,
    scrimColor: '#09140f',
  },
  2: {
    tableNumber: 2,
    artPath: 'tables/table2.webp',
    naturalWidth: 720,
    naturalHeight: 2560,
    artOpacity: 0.9,
    readabilityScrim: 0.2,
    lowerDeckExtraScrim: 0.18,
    scrimColor: '#07101c',
  },
  3: {
    tableNumber: 3,
    artPath: 'tables/table3.webp',
    naturalWidth: 720,
    naturalHeight: 2560,
    artOpacity: 0.92,
    readabilityScrim: 0.16,
    lowerDeckExtraScrim: 0.16,
    scrimColor: '#0c0918',
  },
  4: {
    tableNumber: 4,
    artPath: 'tables/table4.webp',
    naturalWidth: 720,
    naturalHeight: 2560,
    artOpacity: 0.92,
    readabilityScrim: 0.24,
    lowerDeckExtraScrim: 0.18,
    scrimColor: '#0d090a',
  },
  5: {
    tableNumber: 5,
    artPath: 'tables/table5.webp',
    naturalWidth: 720,
    naturalHeight: 1280,
    artOpacity: 0.92,
    readabilityScrim: 0.16,
    lowerDeckExtraScrim: 0,
    scrimColor: '#0a0b12',
  },
};

export const TABLE5_PHASE_ART_MANIFEST: Readonly<Record<1 | 2 | 3, TableArtConfig>> = {
  1: TABLE_ART_MANIFEST[5],
  2: {
    tableNumber: 5,
    artPath: 'tables/table5_p2.webp',
    naturalWidth: 720,
    naturalHeight: 1280,
    artOpacity: 0.94,
    readabilityScrim: 0.16,
    lowerDeckExtraScrim: 0,
    scrimColor: '#0c0816',
  },
  3: {
    tableNumber: 5,
    artPath: 'tables/table5_p3.webp',
    naturalWidth: 720,
    naturalHeight: 1280,
    artOpacity: 0.94,
    readabilityScrim: 0.16,
    lowerDeckExtraScrim: 0,
    scrimColor: '#100710',
  },
};

export function getTableArtConfig(
  tableNumber: TableNumber,
  belfryPhase?: 1 | 2 | 3,
): TableArtConfig {
  if (tableNumber === 5 && belfryPhase && TABLE5_PHASE_ART_MANIFEST[belfryPhase]) {
    return TABLE5_PHASE_ART_MANIFEST[belfryPhase];
  }
  return TABLE_ART_MANIFEST[tableNumber] ?? TABLE_ART_MANIFEST[1];
}
