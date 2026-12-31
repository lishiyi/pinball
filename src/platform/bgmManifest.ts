import type { BgmTheme } from './bgmMeta';

export interface BgmManifestEntry {
  readonly theme: BgmTheme;
  readonly assetPath: string;
  readonly url: string;
  readonly gain: number;
  readonly loopStart: number;
  readonly loopEnd: number;
  readonly fallback: 'procedural';
  readonly fallbackLabel: string;
  readonly loop: boolean;
}

const BASE_URL =
  typeof import.meta !== 'undefined' &&
  typeof import.meta.env === 'object' &&
  typeof import.meta.env.BASE_URL === 'string'
    ? import.meta.env.BASE_URL
    : '/pinball/';

/**
 * External MP3 BGM manifest covering all 5 dungeon tables (plus camp) with
 * calibrated gain, exact 32-bar loop boundaries, and automatic procedural fallback.
 */
export const BGM_TRACK_MANIFEST: Readonly<Record<BgmTheme, BgmManifestEntry>> = {
  table1: {
    theme: 'table1',
    assetPath: 'audio/table1.mp3',
    url: `${BASE_URL}audio/table1.mp3`,
    gain: 1.0,
    loopStart: 0.03,
    loopEnd: 65.0,
    fallback: 'procedural',
    fallbackLabel: '合成兜底 · 菌菇木琴',
    loop: true,
  },
  table2: {
    theme: 'table2',
    assetPath: 'audio/table2.mp3',
    url: `${BASE_URL}audio/table2.mp3`,
    gain: 0.98,
    loopStart: 0.03,
    loopEnd: 61.92,
    fallback: 'procedural',
    fallbackLabel: '合成兜底 · 晶洞钟琴',
    loop: true,
  },
  table3: {
    theme: 'table3',
    assetPath: 'audio/table3.mp3',
    url: `${BASE_URL}audio/table3.mp3`,
    gain: 0.96,
    loopStart: 0.03,
    loopEnd: 59.0,
    fallback: 'procedural',
    fallbackLabel: '合成兜底 · 星殿小调',
    loop: true,
  },
  table4: {
    theme: 'table4',
    assetPath: 'audio/table4.mp3',
    url: `${BASE_URL}audio/table4.mp3`,
    gain: 0.95,
    loopStart: 0.03,
    loopEnd: 57.27,
    fallback: 'procedural',
    fallbackLabel: '合成兜底 · 熔岩锻铁',
    loop: true,
  },
  table5: {
    theme: 'table5',
    assetPath: 'audio/table5.mp3',
    url: `${BASE_URL}audio/table5.mp3?v=2`,
    gain: 0.96,
    loopStart: 0.5,
    loopEnd: 96.5,
    fallback: 'procedural',
    fallbackLabel: '合成兜底 · 钟楼管风琴',
    loop: true,
  },
  camp: {
    theme: 'camp',
    assetPath: 'audio/camp.mp3',
    url: `${BASE_URL}audio/camp.mp3`,
    gain: 0.88,
    loopStart: 0.026,
    loopEnd: 41.74,
    fallback: 'procedural',
    fallbackLabel: '合成兜底 · 营地竖琴',
    loop: true,
  },
};

/** Backward-compatible alias for BGM_TRACK_MANIFEST. */
export const BGM_ASSET_MANIFEST = BGM_TRACK_MANIFEST;

export function getBgmManifestEntry(theme: BgmTheme): BgmManifestEntry {
  return BGM_TRACK_MANIFEST[theme];
}
