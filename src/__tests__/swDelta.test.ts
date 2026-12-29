import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildVersionedMediaPath,
  computeStaleChunks,
  computeStaleMedia,
  diffAssetHashes,
} from '../game/swDelta';
import { PRELOAD_RELOAD_COOLDOWN_MS, tryConsumePreloadReloadGuard } from '../game/updateManager';

const ROOT_DIR = resolve(process.cwd());

describe('swDelta utilities', () => {
  it('diffs added, changed, removed, and unchanged asset hashes accurately', () => {
    const prev = {
      'assets/icons/icon-192.png': 'aaaa1111',
      'assets/creatures/fox.webp': 'bbbb2222',
      'assets/creatures/old.webp': 'cccc3333',
    };
    const next = {
      'assets/icons/icon-192.png': 'aaaa1111',
      'assets/creatures/fox.webp': 'dddd4444',
      'assets/creatures/otter.webp': 'eeee5555',
    };

    const diff = diffAssetHashes(prev, next);
    expect(diff).toEqual({
      added: ['assets/creatures/otter.webp'],
      changed: ['assets/creatures/fox.webp'],
      removed: ['assets/creatures/old.webp'],
      unchanged: ['assets/icons/icon-192.png'],
    });
  });

  it('builds versioned media paths with normalized relative segments', () => {
    expect(buildVersionedMediaPath('./assets/icons/icon-192.png', 'a1b2c3d4')).toBe(
      'assets/icons/icon-192.png?v=a1b2c3d4',
    );
    expect(buildVersionedMediaPath('/assets/creatures/fox.webp', '12345678')).toBe(
      'assets/creatures/fox.webp?v=12345678',
    );
    expect(buildVersionedMediaPath('assets/icons/icon-192.png')).toBe('assets/icons/icon-192.png');
  });

  it('computes stale chunks strictly within the /pinball/ scope whitelist', () => {
    const scope = 'https://lishiyi.github.io/pinball/';
    const cached = [
      'https://lishiyi.github.io/pinball/assets/vendor-react-v1.js',
      'https://lishiyi.github.io/pinball/assets/index-old.js',
      'https://lishiyi.github.io/pinball/assets/index-new.js',
      'https://lishiyi.github.io/pinball/assets/index-new.css',
    ];
    const active = ['assets/vendor-react-v1.js', 'assets/index-new.js', 'assets/index-new.css'];

    expect(computeStaleChunks(cached, active, scope)).toEqual([
      'https://lishiyi.github.io/pinball/assets/index-old.js',
    ]);
  });

  it('computes stale versioned media while preserving active ?v= hashes and bare icons', () => {
    const scope = 'https://lishiyi.github.io/pinball/';
    const cached = [
      'https://lishiyi.github.io/pinball/assets/icons/icon-192.png',
      'https://lishiyi.github.io/pinball/assets/icons/icon-192.png?v=1111aaaa',
      'https://lishiyi.github.io/pinball/assets/creatures/fox.webp?v=old00000',
      'https://lishiyi.github.io/pinball/assets/creatures/fox.webp?v=new99999',
      'https://lishiyi.github.io/pinball/assets/creatures/deleted.webp?v=deadbeef',
    ];
    const activeHashes = {
      'assets/icons/icon-192.png': '1111aaaa',
      'assets/creatures/fox.webp': 'new99999',
    };

    expect(computeStaleMedia(cached, activeHashes, scope)).toEqual([
      'https://lishiyi.github.io/pinball/assets/creatures/fox.webp?v=old00000',
      'https://lishiyi.github.io/pinball/assets/creatures/deleted.webp?v=deadbeef',
    ]);
  });
});

describe('generate-version.mjs manifest builder', () => {
  it('emits valid version.json structure with deterministic 8-char SHA-256 assetHashes', async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'pokopinball-ver-'));
    try {
      const distDir = join(tempRoot, 'dist');
      const viteMetaDir = join(distDir, '.vite');
      const publicAssetsDir = join(tempRoot, 'public', 'assets');
      const iconsDir = join(publicAssetsDir, 'icons');

      mkdirSync(viteMetaDir, { recursive: true });
      mkdirSync(iconsDir, { recursive: true });

      writeFileSync(join(distDir, 'index.html'), '<!doctype html><title>test</title>');
      writeFileSync(join(iconsDir, 'icon-192.png'), Buffer.from('fake-png-bytes-v1'));
      writeFileSync(
        join(viteMetaDir, 'manifest.json'),
        JSON.stringify({
          'index.html': {
            file: 'assets/index-abc123.js',
            css: ['assets/index-def456.css'],
            isEntry: true,
          },
          _vendor: {
            file: 'assets/vendor-react-999999.js',
          },
        }),
      );

      // @ts-expect-error ESM script without .d.ts declaration
      const mod = await import('../../scripts/generate-version.mjs');
      const { outputPath, manifest } = mod.writeVersionManifest({
        distDir,
        publicAssetsDir,
        builtAt: '2026-12-19T00:00:00.000Z',
        cwd: tempRoot,
      });

      const parsed = JSON.parse(readFileSync(outputPath, 'utf8'));
      expect(parsed).toEqual(manifest);
      expect(parsed.buildId).toMatch(/^[a-z0-9]+-[a-f0-9]{8}$/);
      expect(parsed.builtAt).toBe('2026-12-19T00:00:00.000Z');
      expect(parsed.entry).toEqual({
        html: 'index.html',
        js: ['assets/index-abc123.js'],
        css: ['assets/index-def456.css'],
      });
      expect(parsed.chunks).toEqual([
        'assets/index-abc123.js',
        'assets/index-def456.css',
        'assets/vendor-react-999999.js',
      ]);
      expect(parsed.assetHashes['assets/icons/icon-192.png']).toMatch(/^[a-f0-9]{8}$/);

      // Mutating a media file changes both its assetHash and buildId.
      writeFileSync(join(iconsDir, 'icon-192.png'), Buffer.from('fake-png-bytes-v2'));
      const second = mod.buildVersionManifest({
        distDir,
        publicAssetsDir,
        builtAt: '2026-12-19T00:01:00.000Z',
        cwd: tempRoot,
      });
      expect(second.assetHashes['assets/icons/icon-192.png']).not.toBe(
        parsed.assetHashes['assets/icons/icon-192.png'],
      );
      expect(second.buildId).not.toBe(parsed.buildId);
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});

describe('public/sw.js isolation invariants', () => {
  it('uses pokopinball-* cache prefixes, scope resolution, and never caches version.json', () => {
    const swSource = readFileSync(join(ROOT_DIR, 'public', 'sw.js'), 'utf8');
    expect(swSource).toContain("const CACHE_PREFIX = 'pokopinball-';");
    expect(swSource).toContain("const SHELL_CACHE = 'pokopinball-shell-v1';");
    expect(swSource).toContain("const CHUNKS_CACHE = 'pokopinball-chunks-v1';");
    expect(swSource).toContain("const MEDIA_CACHE = 'pokopinball-media-v1';");
    expect(swSource).toContain("const META_CACHE = 'pokopinball-meta-v1';");
    expect(swSource).toContain('self.registration.scope');
    expect(swSource).toContain("cache: 'no-store'");
    expect(swSource).toContain("data.type === 'SYNC_DELTA'");
    expect(swSource).toContain("data.type === 'SKIP_WAITING'");
    expect(swSource).toContain("data.type === 'PRUNE_CACHE'");
  });

  it('routes webmanifest via Tier-1 timeout shell cache, pre-warms chunks on install, and has no redundant delta check', () => {
    const swSource = readFileSync(join(ROOT_DIR, 'public', 'sw.js'), 'utf8');
    expect(swSource).not.toMatch(/function isMediaAsset\(url\)\s*\{[^}]*webmanifest/);
    expect(swSource).toContain('SHELL_NETWORK_TIMEOUT_MS');
    expect(swSource).toContain('AbortController');
    expect(swSource).toContain('prewarmMissingChunks');
    expect(swSource).not.toContain('unchanged && existing');
  });

  it('supports offline version.json META_CACHE fallback, ignoreSearch media fallback, unversioned icon refresh, and safe multi-client PRUNE', () => {
    const swSource = readFileSync(join(ROOT_DIR, 'public', 'sw.js'), 'utf8');
    expect(swSource).toContain('async function readStoredMeta()');
    expect(swSource).toContain('X-Poko-Version-Fallback');
    expect(swSource).toContain('ignoreSearch: true');
    expect(swSource).toContain("if (clean.startsWith('assets/icons/'))");
    expect(swSource).toContain('await mediaCache.put(resolveScoped(clean), res.clone())');
    expect(swSource).toContain('hasOlderOrUnknownOtherClient');
  });

  it('keeps public/tables/*.webp out of SW install precache and SYNC_DELTA eager pre-warm (runtime lazy Cache-First)', () => {
    const swSource = readFileSync(join(ROOT_DIR, 'public', 'sw.js'), 'utf8');
    expect(swSource).not.toMatch(/SHELL_BOOTSTRAP_PATHS\s*=\s*\[[^\]]*tables\//);
    expect(swSource).toContain("if (clean.startsWith('tables/'))");
    expect(swSource).toMatch(/function isMediaAsset\(url\)\s*\{[^}]*webp/);
  });
});

describe('updateManager preload reload guard', () => {
  it('allows one reload per cooldown window and blocks rapid reload loops', () => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };

    expect(tryConsumePreloadReloadGuard(mockStorage, 10_000)).toBe(true);
    expect(tryConsumePreloadReloadGuard(mockStorage, 15_000)).toBe(false);
    expect(tryConsumePreloadReloadGuard(mockStorage, 10_000 + PRELOAD_RELOAD_COOLDOWN_MS + 1)).toBe(
      true,
    );
    expect(tryConsumePreloadReloadGuard(null, 50_000)).toBe(false);
  });
});

describe('generate-version.mjs bundle budget gate', () => {
  it('enforces static entry gzip budget including non-vendor static imports', async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'pokopinball-budget-'));
    try {
      const distDir = join(tempRoot, 'dist');
      const viteMetaDir = join(distDir, '.vite');
      const assetsDir = join(distDir, 'assets');
      mkdirSync(viteMetaDir, { recursive: true });
      mkdirSync(assetsDir, { recursive: true });

      writeFileSync(join(assetsDir, 'index-abc.js'), 'console.log("small entry");');
      writeFileSync(join(assetsDir, 'vendor-react-123.js'), 'x'.repeat(200_000));
      writeFileSync(
        join(assetsDir, 'heavy-static.js'),
        Array.from(
          { length: 4000 },
          (_, i) => `export const v${i} = "${i.toString(36)}_${(i * 2654435761) >>> 0}";`,
        ).join('\n'),
      );
      writeFileSync(
        join(viteMetaDir, 'manifest.json'),
        JSON.stringify({
          'index.html': {
            file: 'assets/index-abc.js',
            isEntry: true,
            imports: ['_vendor-react-123.js'],
          },
          '_vendor-react-123.js': {
            file: 'assets/vendor-react-123.js',
          },
        }),
      );

      // @ts-expect-error ESM script without .d.ts declaration
      const mod = await import('../../scripts/generate-version.mjs');
      expect(mod.DEFAULT_MAX_ENTRY_GZIP_BYTES).toBe(50 * 1024);
      const ok = mod.assertBundleBudget({ distDir, maxEntryGzipBytes: 50 * 1024 });
      expect(ok.staticEntryFiles).toEqual(['assets/index-abc.js']);
      expect(ok.entryGzipBytes).toBeLessThanOrEqual(50 * 1024);

      // Adding a large non-vendor static import must fail the budget gate
      writeFileSync(
        join(viteMetaDir, 'manifest.json'),
        JSON.stringify({
          'index.html': {
            file: 'assets/index-abc.js',
            isEntry: true,
            imports: ['_vendor-react-123.js', '_heavy-static.js'],
          },
          '_vendor-react-123.js': {
            file: 'assets/vendor-react-123.js',
          },
          '_heavy-static.js': {
            file: 'assets/heavy-static.js',
          },
        }),
      );

      expect(() => mod.assertBundleBudget({ distDir, maxEntryGzipBytes: 10 * 1024 })).toThrow(
        /Entry static JS gzip budget exceeded/,
      );
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});
