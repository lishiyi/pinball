import type { TableNumber } from '../data/biomes';
import { getTableArtConfig } from '../engine/renderer/tableArtManifest';
import { updateManager } from '../game/updateManager';

interface CachedTableArtEntry {
  url: string;
  image: HTMLImageElement;
  loaded: boolean;
  failed: boolean;
}

const tableArtEntries = new Map<string, CachedTableArtEntry>();

function buildArtCacheKey(tableNumber: TableNumber, belfryPhase?: 1 | 2 | 3): string {
  return tableNumber === 5 ? `5:${belfryPhase ?? 1}` : `${tableNumber}`;
}

/**
 * Resolves a table's versioned under-art WebP URL (?v=<8-char-hash>) via updateManager.
 */
export function resolveTableBackdropArtUrl(
  tableNumber: TableNumber,
  belfryPhase?: 1 | 2 | 3,
): string {
  const cfg = getTableArtConfig(tableNumber, belfryPhase);
  return updateManager.resolveMediaUrl(cfg.artPath);
}

/**
 * Lazily loads and caches a table's Route B playfield under-art WebP in the browser.
 * Returns the decoded image once ready, or null while loading / on error / in headless Node tests.
 */
export function getTableBackdropArtImage(
  tableNumber: TableNumber,
  belfryPhase?: 1 | 2 | 3,
): CanvasImageSource | null {
  if (typeof Image === 'undefined') return null;

  const cacheKey = buildArtCacheKey(tableNumber, belfryPhase);
  const url = resolveTableBackdropArtUrl(tableNumber, belfryPhase);
  const existing = tableArtEntries.get(cacheKey);
  if (existing && existing.url === url) {
    if (existing.loaded && !existing.failed && existing.image.naturalWidth > 0) {
      return existing.image;
    }
    return null;
  }

  const image = new Image();
  image.decoding = 'async';
  const entry: CachedTableArtEntry = {
    url,
    image,
    loaded: false,
    failed: false,
  };
  image.onload = () => {
    entry.loaded = true;
  };
  image.onerror = () => {
    entry.failed = true;
  };
  image.src = url;
  tableArtEntries.set(cacheKey, entry);

  return image.complete && image.naturalWidth > 0 ? image : null;
}

/**
 * Triggers non-blocking runtime lazy preload for the active table's backdrop art
 * (preloading all 3 Shadow Belfry phase boards when entering Table 5).
 */
export function preloadTableBackdropArt(tableNumber: TableNumber): void {
  if (tableNumber === 5) {
    getTableBackdropArtImage(5, 1);
    getTableBackdropArtImage(5, 2);
    getTableBackdropArtImage(5, 3);
    return;
  }
  getTableBackdropArtImage(tableNumber);
}
