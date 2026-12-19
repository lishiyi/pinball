import { expect, test } from '@playwright/test';

const REQUIRED_ICONS = [
  'assets/icons/apple-touch-icon-180.png',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/icon-192-maskable.png',
  'assets/icons/icon-512-maskable.png',
] as const;

test.describe('Incremental 3-Tier PWA Manifest & Service Worker Contract', () => {
  test('serves valid version.json, isolated manifest.webmanifest, and 3-tier delta sw.js', async ({
    page,
  }) => {
    const versionRes = await page.request.get('./version.json');
    expect(versionRes.ok()).toBe(true);
    const versionManifest = (await versionRes.json()) as {
      buildId?: string;
      builtAt?: string;
      entry?: { html?: string; js?: string[]; css?: string[] };
      chunks?: string[];
      assetHashes?: Record<string, string>;
    };

    expect(typeof versionManifest.buildId).toBe('string');
    expect(versionManifest.buildId?.length ?? 0).toBeGreaterThan(7);
    expect(versionManifest.entry?.html).toBe('index.html');
    expect((versionManifest.entry?.js?.length ?? 0) > 0).toBe(true);
    expect((versionManifest.chunks?.length ?? 0) > 0).toBe(true);

    for (const relPath of REQUIRED_ICONS) {
      expect(versionManifest.assetHashes?.[relPath], `Missing hash for ${relPath}`).toMatch(
        /^[0-9a-f]{8}$/,
      );
      const iconRes = await page.request.get(
        `./${relPath}?v=${versionManifest.assetHashes?.[relPath]}`,
      );
      expect(iconRes.ok(), `Icon failed to load: ${relPath}`).toBe(true);
    }

    const webManifestRes = await page.request.get('./manifest.webmanifest');
    expect(webManifestRes.ok()).toBe(true);
    const webManifest = (await webManifestRes.json()) as {
      start_url?: string;
      scope?: string;
      display?: string;
      icons?: Array<{ src: string; sizes: string; purpose?: string }>;
    };
    expect(webManifest.start_url).toBe('/pinball/');
    expect(webManifest.scope).toBe('/pinball/');
    expect(webManifest.display).toBe('standalone');
    expect(webManifest.icons?.some((icon) => icon.purpose === 'any')).toBe(true);
    expect(webManifest.icons?.some((icon) => icon.purpose === 'maskable')).toBe(true);
    expect(webManifest.icons?.every((icon) => icon.purpose !== 'any maskable')).toBe(true);

    const swRes = await page.request.get('./sw.js');
    expect(swRes.ok()).toBe(true);
    const swSource = await swRes.text();
    expect(swSource).toContain('pokopinball-shell-v1');
    expect(swSource).toContain('pokopinball-chunks-v1');
    expect(swSource).toContain('pokopinball-media-v1');
    expect(swSource).toContain('SYNC_DELTA');
    expect(swSource).toContain('PRUNE_CACHE');
    expect(swSource).toContain('self.registration.scope');
  });
});
