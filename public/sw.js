/* Poko Pinball Dungeon — 3-Tier Isolated Service Worker (scope: /pinball/)
 * Dual-path incremental update:
 *   Path A: version.json buildId change -> SYNC_DELTA -> SYNC_COMPLETE (no old chunk deletion)
 *   Path B: sw.js byte change -> waiting -> SKIP_WAITING -> controllerchange
 * Delayed cleanup:
 *   Booted new client posts PRUNE_CACHE -> SW removes stale chunks/media once no old client remains.
 */

const CACHE_PREFIX = 'pokopinball-';
const SHELL_CACHE = 'pokopinball-shell-v1';
const CHUNKS_CACHE = 'pokopinball-chunks-v1';
const MEDIA_CACHE = 'pokopinball-media-v1';
const META_CACHE = 'pokopinball-meta-v1';

const KNOWN_CACHES = new Set([SHELL_CACHE, CHUNKS_CACHE, MEDIA_CACHE, META_CACHE]);

const META_VERSION_KEY = '__pokopinball_meta_version__';
const SHELL_NETWORK_TIMEOUT_MS = 2500;
const SHELL_BOOTSTRAP_PATHS = ['', 'index.html', 'manifest.webmanifest'];

/** @type {Map<string, string>} */
const clientBuildIds = new Map();

function normalizeRel(relPath) {
  return String(relPath).replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

function resolveScoped(relPath) {
  return new URL(normalizeRel(relPath), self.registration.scope).href;
}

function isWithinScope(url) {
  return url.href.startsWith(self.registration.scope);
}

function isVersionJson(url) {
  return url.pathname.endsWith('/version.json');
}

function isHashedChunk(url) {
  if (!isWithinScope(url)) return false;
  return /\/assets\/[^/]+\.(js|css)$/.test(url.pathname);
}

function isMediaAsset(url) {
  if (!isWithinScope(url)) return false;
  return /\.(webp|png|jpg|jpeg|svg|avif|ogg|m4a|mp3|woff2)$/.test(url.pathname);
}

function isManifestRequest(url) {
  if (!isWithinScope(url)) return false;
  const scopePathname = new URL(self.registration.scope).pathname;
  return url.pathname === `${scopePathname}manifest.webmanifest`;
}

function isShellRequest(request, url) {
  if (request.mode === 'navigate') return true;
  if (!isWithinScope(url)) return false;
  const scopePathname = new URL(self.registration.scope).pathname;
  return (
    url.pathname === scopePathname ||
    url.pathname === `${scopePathname}index.html` ||
    url.pathname === `${scopePathname}manifest.webmanifest`
  );
}

async function fetchWithTimeout(request, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function matchShellFallback(cache, request, url) {
  if (isManifestRequest(url)) {
    return (
      (await cache.match(request)) || (await cache.match(resolveScoped('manifest.webmanifest')))
    );
  }
  return (
    (await cache.match(request)) ||
    (await cache.match(resolveScoped('index.html'))) ||
    (await cache.match(resolveScoped('')))
  );
}

async function writeStoredMeta(version) {
  const cache = await caches.open(META_CACHE);
  const res = new Response(JSON.stringify(version), {
    headers: { 'Content-Type': 'application/json' },
  });
  await cache.put(resolveScoped(META_VERSION_KEY), res);
}

async function readStoredMeta() {
  const cache = await caches.open(META_CACHE);
  return cache.match(resolveScoped(META_VERSION_KEY));
}

async function prewarmMissingChunks(chunksCache, chunks) {
  let downloadedChunks = 0;
  let skippedChunks = 0;
  await Promise.all(
    chunks.map(async (chunkPath) => {
      const url = resolveScoped(chunkPath);
      const existing = await chunksCache.match(url);
      if (existing) {
        skippedChunks += 1;
        return;
      }
      const res = await fetch(url, { cache: 'reload' });
      if (res.ok) {
        await chunksCache.put(url, res);
        downloadedChunks += 1;
      }
    }),
  );
  return { downloadedChunks, skippedChunks };
}

async function broadcastMessage(payload) {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) {
    client.postMessage(payload);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shellCache = await caches.open(SHELL_CACHE);
      await Promise.allSettled(
        SHELL_BOOTSTRAP_PATHS.map(async (rel) => {
          const url = resolveScoped(rel);
          const response = await fetch(url, { cache: 'reload' });
          if (response.ok) {
            await shellCache.put(url, response);
          }
        }),
      );

      // Pre-warm active chunks from version.json so immediate offline launch works after first install.
      try {
        const versionRes = await fetch(resolveScoped('version.json'), { cache: 'no-store' });
        if (versionRes.ok) {
          const version = await versionRes.json();
          if (version && Array.isArray(version.chunks)) {
            const chunksCache = await caches.open(CHUNKS_CACHE);
            await prewarmMissingChunks(chunksCache, version.chunks);
            await writeStoredMeta(version);
          }
        }
      } catch {
        // Ignore when version.json is unavailable (e.g. local dev server).
      }
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => name.startsWith(CACHE_PREFIX) && !KNOWN_CACHES.has(name))
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (!isWithinScope(url)) return;

  // Always fetch version.json fresh from network; fall back to META_CACHE only when offline.
  if (isVersionJson(url)) {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request, { cache: 'no-store' });
        } catch {
          const fallback = await readStoredMeta();
          if (fallback) {
            const headers = new Headers(fallback.headers);
            headers.set('X-Poko-Version-Fallback', 'meta-cache');
            return new Response(fallback.body, {
              status: 200,
              statusText: 'OK',
              headers,
            });
          }
          throw new Error('Offline and no cached version metadata available');
        }
      })(),
    );
    return;
  }

  // Tier 1: Shell & Manifest Cache — Network-First with timeout + cache fallback.
  if (isShellRequest(request, url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        const cached = await matchShellFallback(cache, request, url);
        try {
          const networkResponse = cached
            ? await fetchWithTimeout(request, SHELL_NETWORK_TIMEOUT_MS)
            : await fetch(request);
          if (networkResponse.ok) {
            await cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        } catch {
          if (cached) return cached;
          throw new Error('Offline and no cached shell available');
        }
      })(),
    );
    return;
  }

  // Tier 2: Immutable Chunks Cache — Cache-First forever.
  if (isHashedChunk(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CHUNKS_CACHE);
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) {
          await cache.put(request, response.clone());
        }
        return response;
      })(),
    );
    return;
  }

  // Tier 3: Persistent Media Cache — Cache-First forever across code-only deploys,
  // caching strictly complete HTTP 200 responses (skipping 206 Partial Content and 404).
  if (isMediaAsset(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(MEDIA_CACHE);
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const response = await fetch(request);
          if (response.status === 200) {
            await cache.put(request, response.clone());
          }
          return response;
        } catch {
          const fallback = await cache.match(request, { ignoreSearch: true });
          if (fallback) return fallback;
          throw new Error('Offline and no cached media available');
        }
      })(),
    );
  }
});

async function handleSyncDelta(version) {
  if (!version || typeof version.buildId !== 'string') return;

  const nextHashes = version.assetHashes || {};
  const chunks = Array.isArray(version.chunks) ? version.chunks : [];

  const shellCache = await caches.open(SHELL_CACHE);
  const chunksCache = await caches.open(CHUNKS_CACHE);
  const mediaCache = await caches.open(MEDIA_CACHE);

  // Refresh shell HTML and webmanifest without touching old chunks.
  await Promise.allSettled(
    SHELL_BOOTSTRAP_PATHS.map(async (rel) => {
      const url = resolveScoped(rel);
      const res = await fetch(url, { cache: 'reload' });
      if (res.ok) {
        await shellCache.put(url, res);
      }
    }),
  );

  // Pre-warm only missing chunks; never delete old chunks during SYNC_DELTA.
  const { downloadedChunks, skippedChunks } = await prewarmMissingChunks(chunksCache, chunks);

  // Pre-warm only missing ?v=<hash> core media; keep tables/*.webp strictly runtime lazy-cached.
  let downloadedMedia = 0;
  let skippedMedia = 0;
  await Promise.all(
    Object.entries(nextHashes).map(async ([relPath, hash]) => {
      const clean = normalizeRel(relPath);
      if (clean.startsWith('tables/')) {
        skippedMedia += 1;
        return;
      }
      const versionedUrl = resolveScoped(`${clean}?v=${encodeURIComponent(hash)}`);
      const existing = await mediaCache.match(versionedUrl);
      if (existing) {
        skippedMedia += 1;
        return;
      }
      const res = await fetch(versionedUrl, { cache: 'reload' });
      if (res.ok) {
        if (clean.startsWith('assets/icons/')) {
          await mediaCache.put(resolveScoped(clean), res.clone());
        }
        await mediaCache.put(versionedUrl, res);
        downloadedMedia += 1;
      }
    }),
  );

  await writeStoredMeta(version);

  await broadcastMessage({
    type: 'SYNC_COMPLETE',
    buildId: version.buildId,
    downloadedChunks,
    skippedChunks,
    downloadedMedia,
    skippedMedia,
  });
}

async function handlePruneCache(payload, sourceClientId) {
  if (!payload || typeof payload.buildId !== 'string') return;
  if (sourceClientId) {
    clientBuildIds.set(sourceClientId, payload.buildId);
  }

  const windowClients = await self.clients.matchAll({
    type: 'window',
    includeUncontrolled: false,
  });

  // Clean up disconnected client entries.
  const activeIds = new Set(windowClients.map((c) => c.id));
  for (const id of clientBuildIds.keys()) {
    if (!activeIds.has(id)) {
      clientBuildIds.delete(id);
    }
  }

  // Defer pruning if another open window is still running an older buildId,
  // or has an unknown buildId (e.g. after iOS recycled SW worker memory).
  const hasOlderOrUnknownOtherClient = windowClients.some((c) => {
    if (sourceClientId && c.id === sourceClientId) return false;
    const knownBuild = clientBuildIds.get(c.id);
    return !knownBuild || knownBuild !== payload.buildId;
  });
  if (hasOlderOrUnknownOtherClient) {
    return;
  }

  const activeChunks = new Set(
    (Array.isArray(payload.chunks) ? payload.chunks : []).map((c) => resolveScoped(c)),
  );
  const activeMedia = new Set();
  const assetHashes = payload.assetHashes || {};
  for (const [relPath, hash] of Object.entries(assetHashes)) {
    const clean = normalizeRel(relPath);
    activeMedia.add(resolveScoped(`${clean}?v=${encodeURIComponent(hash)}`));
    if (clean.startsWith('assets/icons/')) {
      activeMedia.add(resolveScoped(clean));
    }
  }

  const chunksCache = await caches.open(CHUNKS_CACHE);
  const chunkRequests = await chunksCache.keys();
  let prunedChunks = 0;
  for (const req of chunkRequests) {
    if (!activeChunks.has(req.url)) {
      await chunksCache.delete(req);
      prunedChunks += 1;
    }
  }

  const mediaCache = await caches.open(MEDIA_CACHE);
  const mediaRequests = await mediaCache.keys();
  let prunedMedia = 0;
  for (const req of mediaRequests) {
    const reqUrl = new URL(req.url);
    if (reqUrl.pathname.includes('/audio/') && reqUrl.pathname.endsWith('.mp3')) {
      if (!reqUrl.pathname.endsWith('/audio/table5.mp3') || reqUrl.searchParams.get('v') === '2') {
        continue;
      }
    }
    if (!activeMedia.has(req.url)) {
      await mediaCache.delete(req);
      prunedMedia += 1;
    }
  }

  if (sourceClientId) {
    const client = await self.clients.get(sourceClientId);
    if (client) {
      client.postMessage({
        type: 'PRUNE_COMPLETE',
        buildId: payload.buildId,
        prunedChunks,
        prunedMedia,
      });
    }
  }
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data.type !== 'string') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'REGISTER_CLIENT' && event.source && 'id' in event.source) {
    if (typeof data.buildId === 'string') {
      clientBuildIds.set(event.source.id, data.buildId);
    }
    return;
  }

  if (data.type === 'SYNC_DELTA') {
    event.waitUntil(handleSyncDelta(data.version));
    return;
  }

  if (data.type === 'PRUNE_CACHE') {
    const sourceId = event.source && 'id' in event.source ? event.source.id : null;
    event.waitUntil(handlePruneCache(data, sourceId));
  }
});
