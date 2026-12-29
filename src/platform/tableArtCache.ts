import type { TableNumber } from '../data/biomes';
import { getTableArtConfig } from '../engine/renderer/tableArtManifest';
import { updateManager } from '../game/updateManager';

interface CachedTableArtEntry {
  url: string;
  image: HTMLImageElement;
  loaded: boolean;
  failed: boolean;
}

const tableArtEntries = new Map<TableNumber, CachedTableArtEntry>();

/**
 * Resolves a table's versioned under-art WebP URL (?v=<8-char-hash>) via updateManager.
 */
export function resolveTableBackdropArtUrl(tableNumber: TableNumber): string {
  const cfg = getTableArtConfig(tableNumber);
  return updateManager.resolveMediaUrl(cfg.artPath);
}

/**
 * Lazily loads and caches a table's Route B playfield under-art WebP in the browser.
 * Returns the decoded image once ready, or null while loading / on error / in headless Node tests.
 */
export function getTableBackdropArtImage(tableNumber: TableNumber): CanvasImageSource | null {
  if (typeof Image === 'undefined') return null;

  const url = resolveTableBackdropArtUrl(tableNumber);
  const existing = tableArtEntries.get(tableNumber);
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
  tableArtEntries.set(tableNumber, entry);

  return image.complete && image.naturalWidth > 0 ? image : null;
}

/**
 * Triggers non-blocking runtime lazy preload for the active table's backdrop art.
 */
export function preloadTableBackdropArt(tableNumber: TableNumber): void {
  getTableBackdropArtImage(tableNumber);
}
