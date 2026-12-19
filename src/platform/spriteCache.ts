import { getCreature } from '../data/creatures';
import { updateManager } from '../game/updateManager';

interface CachedSpriteEntry {
  url: string;
  image: HTMLImageElement;
  loaded: boolean;
  failed: boolean;
}

const spriteEntries = new Map<string, CachedSpriteEntry>();

/**
 * Resolves a creature's versioned WebP URL (?v=<8-char-hash>) via updateManager.
 */
export function resolveCreatureSpriteUrl(creatureId: string): string {
  const cfg = getCreature(creatureId);
  return updateManager.resolveMediaUrl(cfg.spritePath);
}

/**
 * Loads and caches HTMLImageElement sprites lazily in the browser.
 * Returns the decoded image once ready, or null while loading / in headless Node tests.
 */
export function getCreatureSpriteImage(creatureId: string): CanvasImageSource | null {
  if (typeof Image === 'undefined') return null;

  const url = resolveCreatureSpriteUrl(creatureId);
  const existing = spriteEntries.get(creatureId);
  if (existing && existing.url === url) {
    if (existing.loaded && !existing.failed && existing.image.naturalWidth > 0) {
      return existing.image;
    }
    return null;
  }

  const image = new Image();
  image.decoding = 'async';
  const entry: CachedSpriteEntry = {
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
  spriteEntries.set(creatureId, entry);

  return image.complete && image.naturalWidth > 0 ? image : null;
}

/**
 * Triggers non-blocking browser preload for a set of creature IDs.
 */
export function preloadCreatureSprites(creatureIds: readonly string[]): void {
  for (let i = 0; i < creatureIds.length; i += 1) {
    getCreatureSpriteImage(creatureIds[i]!);
  }
}
