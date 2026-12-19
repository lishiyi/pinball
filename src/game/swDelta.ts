export interface VersionEntry {
  html: string;
  js: string[];
  css: string[];
}

export interface VersionManifest {
  buildId: string;
  builtAt: string;
  entry: VersionEntry;
  chunks: string[];
  assetHashes: Record<string, string>;
}

export interface AssetHashDiff {
  added: string[];
  changed: string[];
  removed: string[];
  unchanged: string[];
}

export function normalizeRelativeAssetPath(relPath: string): string {
  return relPath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

/**
 * Computes added, changed, removed, and unchanged media asset paths
 * between two deterministic SHA-256 hash maps.
 */
export function diffAssetHashes(
  prevHashes: Readonly<Record<string, string>>,
  nextHashes: Readonly<Record<string, string>>,
): AssetHashDiff {
  const added: string[] = [];
  const changed: string[] = [];
  const removed: string[] = [];
  const unchanged: string[] = [];

  for (const key of Object.keys(nextHashes).sort()) {
    const nextVal = nextHashes[key];
    if (!(key in prevHashes)) {
      added.push(key);
    } else if (prevHashes[key] !== nextVal) {
      changed.push(key);
    } else {
      unchanged.push(key);
    }
  }

  for (const key of Object.keys(prevHashes).sort()) {
    if (!(key in nextHashes)) {
      removed.push(key);
    }
  }

  return { added, changed, removed, unchanged };
}

/**
 * Formats a media asset path with its ?v=<8-char-hash> query parameter
 * to bypass GitHub Pages 10-minute CDN caching on content changes.
 */
export function buildVersionedMediaPath(
  relPath: string,
  hash?: string,
): string {
  const clean = normalizeRelativeAssetPath(relPath);
  if (!hash) return clean;
  return `${clean}?v=${encodeURIComponent(hash)}`;
}

function ensureTrailingSlash(scopeUrl: string): string {
  return scopeUrl.endsWith('/') ? scopeUrl : `${scopeUrl}/`;
}

/**
 * Returns cached chunk URLs that are no longer referenced by the active manifest.
 * Used during delayed PRUNE_CACHE after the new build boots cleanly.
 */
export function computeStaleChunks(
  cachedUrls: readonly string[],
  activeChunks: readonly string[],
  scopeUrl: string,
): string[] {
  const base = ensureTrailingSlash(scopeUrl);
  const activeSet = new Set(
    activeChunks.map((chunk) => new URL(normalizeRelativeAssetPath(chunk), base).href),
  );
  return cachedUrls.filter((url) => !activeSet.has(url));
}

/**
 * Returns cached media URLs that do not match the current active versioned media whitelist.
 * Allows bare icon URLs (requested by browser manifest/favicon) while their key still exists.
 */
export function computeStaleMedia(
  cachedUrls: readonly string[],
  activeAssetHashes: Readonly<Record<string, string>>,
  scopeUrl: string,
): string[] {
  const base = ensureTrailingSlash(scopeUrl);
  const activeSet = new Set<string>();

  for (const [relPath, hash] of Object.entries(activeAssetHashes)) {
    const clean = normalizeRelativeAssetPath(relPath);
    activeSet.add(new URL(buildVersionedMediaPath(clean, hash), base).href);
    if (clean.startsWith('assets/icons/')) {
      activeSet.add(new URL(clean, base).href);
    }
  }

  return cachedUrls.filter((url) => !activeSet.has(url));
}
