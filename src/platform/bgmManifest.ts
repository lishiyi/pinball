import type { BgmTheme } from './bgmMeta';

export interface BgmManifestEntry {
  readonly theme: BgmTheme;
  readonly assetPath: string;
  readonly fallback: 'procedural';
  readonly loop: boolean;
}

/**
 * External MP3 BGM manifest with automatic procedural Web Audio synthesizer fallback.
 * When an optional external MP3 file is absent or fails to decode, AudioEngine seamlessly
 * runs the built-in 4-voice procedural track for the same theme.
 */
export const BGM_ASSET_MANIFEST: Readonly<Record<BgmTheme, BgmManifestEntry>> = {
  table1: {
    theme: 'table1',
    assetPath: 'audio/table1.mp3',
    fallback: 'procedural',
    loop: true,
  },
  table2: {
    theme: 'table2',
    assetPath: 'audio/table2.mp3',
    fallback: 'procedural',
    loop: true,
  },
  table3: {
    theme: 'table3',
    assetPath: 'audio/table3.mp3',
    fallback: 'procedural',
    loop: true,
  },
  table4: {
    theme: 'table4',
    assetPath: 'audio/table4.mp3',
    fallback: 'procedural',
    loop: true,
  },
  camp: {
    theme: 'camp',
    assetPath: 'audio/camp.mp3',
    fallback: 'procedural',
    loop: true,
  },
};

export function getBgmManifestEntry(theme: BgmTheme): BgmManifestEntry {
  return BGM_ASSET_MANIFEST[theme];
}
