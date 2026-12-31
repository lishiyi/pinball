import { getCreature } from '../data/creatures';
import { updateManager } from '../game/updateManager';

interface CachedSpriteEntry {
  url: string;
  image: HTMLImageElement;
  loaded: boolean;
  failed: boolean;
}

const spriteEntries = new Map<string, CachedSpriteEntry>();

const EXTRA_SPRITE_PATHS: Readonly<Record<string, string>> = {
  sealed_chest_t1: 'assets/props/sealed_chest_t1.webp',
  sealed_chest_t2: 'assets/props/sealed_chest_t2.webp',
  sealed_chest_t3: 'assets/props/sealed_chest_t3.webp',
  sealed_chest_t4: 'assets/props/sealed_chest_t4.webp',
  sealed_chest_t5: 'assets/props/sealed_chest_t5.webp',
  boss_clockwork_lord_p2: 'assets/creatures/boss_clockwork_lord_p2.webp',
  boss_clockwork_lord_p3: 'assets/creatures/boss_clockwork_lord_p3.webp',
};

/**
 * Resolves a creature, Boss phase form, or dungeon prop's versioned WebP URL (?v=<8-char-hash>) via updateManager.
 */
export function resolveCreatureSpriteUrl(spriteId: string): string {
  const extraPath = EXTRA_SPRITE_PATHS[spriteId];
  if (extraPath) {
    return updateManager.resolveMediaUrl(extraPath);
  }
  const cfg = getCreature(spriteId);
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
