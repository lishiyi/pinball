import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

function sha256Short(buffer) {
  return createHash('sha256').update(buffer).digest('hex').slice(0, 8);
}

function toPosixPath(filePath) {
  return filePath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

function collectFilesRecursive(dir) {
  if (!existsSync(dir)) return [];
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...collectFilesRecursive(full));
    } else if (stat.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function getGitShortSha(cwd) {
  try {
    return execSync('git rev-parse --short=7 HEAD', {
      cwd,
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf8',
    }).trim();
  } catch {
    return 'local';
  }
}

/**
 * Generates a deterministic version manifest from Vite's build manifest and static assets.
 */
export function buildVersionManifest({
  distDir,
  publicAssetsDir,
  buildId,
  builtAt = new Date().toISOString(),
  cwd = process.cwd(),
}) {
  const manifestPath = join(distDir, '.vite', 'manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error(
      `Vite manifest not found at ${manifestPath}. Run vite build with build.manifest = true.`,
    );
  }

  const viteManifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const chunkSet = new Set();
  const entryJs = new Set();
  const entryCss = new Set();

  for (const item of Object.values(viteManifest)) {
    if (item && typeof item.file === 'string') {
      const normalized = toPosixPath(item.file);
      chunkSet.add(normalized);
      if (item.isEntry) {
        entryJs.add(normalized);
      }
    }
    if (Array.isArray(item?.css)) {
      for (const cssFile of item.css) {
        const normalized = toPosixPath(cssFile);
        chunkSet.add(normalized);
        if (item.isEntry) {
          entryCss.add(normalized);
        }
      }
    }
  }

  const chunks = Array.from(chunkSet).sort();

  const assetHashes = {};
  const assetRoot = publicAssetsDir ? resolve(publicAssetsDir) : join(distDir, 'assets');
  const baseForRel = publicAssetsDir ? dirname(assetRoot) : distDir;
  if (existsSync(assetRoot)) {
    const files = collectFilesRecursive(assetRoot).sort();
    for (const file of files) {
      const rel = toPosixPath(relative(baseForRel, file));
      assetHashes[rel] = sha256Short(readFileSync(file));
    }
  }
  const tablesRoot = join(baseForRel, 'tables');
  if (existsSync(tablesRoot)) {
    const tableFiles = collectFilesRecursive(tablesRoot)
      .filter((file) => /\.(webp|png|jpe?g|avif)$/i.test(file))
      .sort();
    for (const file of tableFiles) {
      const rel = toPosixPath(relative(baseForRel, file));
      assetHashes[rel] = sha256Short(readFileSync(file));
    }
  }

  const indexHtmlPath = join(distDir, 'index.html');
  const indexHash = existsSync(indexHtmlPath)
    ? sha256Short(readFileSync(indexHtmlPath))
    : 'nohtml00';

  const fingerprint = sha256Short(
    Buffer.from(
      JSON.stringify({
        indexHash,
        chunks,
        assetHashes,
      }),
    ),
  );

  const resolvedBuildId =
    buildId || process.env.BUILD_ID || `${getGitShortSha(cwd)}-${fingerprint}`;

  return {
    buildId: resolvedBuildId,
    builtAt,
    entry: {
      html: 'index.html',
      js: Array.from(entryJs).sort(),
      css: Array.from(entryCss).sort(),
    },
    chunks,
    assetHashes,
  };
}

export const DEFAULT_MAX_ENTRY_GZIP_BYTES = 50 * 1024;
export const DEFAULT_MAX_LAZY_MODAL_GZIP_BYTES = 15 * 1024;

/**
 * Enforces first-paint entry JS gzip budget (including all static non-vendor imports)
 * and per-modal lazy chunk gzip budget from Vite's manifest.
 */
export function assertBundleBudget({
  distDir,
  maxEntryGzipBytes = DEFAULT_MAX_ENTRY_GZIP_BYTES,
  maxLazyModalGzipBytes = DEFAULT_MAX_LAZY_MODAL_GZIP_BYTES,
}) {
  const manifestPath = join(distDir, '.vite', 'manifest.json');
  const viteManifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

  const visited = new Set();
  const staticEntryFiles = new Set();

  function collectStaticImports(key) {
    if (visited.has(key)) return;
    visited.add(key);
    const entry = viteManifest[key];
    if (!entry || typeof entry.file !== 'string') return;
    const normalized = toPosixPath(entry.file);
    if (!normalized.includes('vendor-react')) {
      staticEntryFiles.add(normalized);
    }
    if (Array.isArray(entry.imports)) {
      for (const imp of entry.imports) {
        collectStaticImports(imp);
      }
    }
  }

  for (const [key, item] of Object.entries(viteManifest)) {
    if (item?.isEntry) {
      collectStaticImports(key);
    }
  }

  let entryGzipBytes = 0;
  for (const relFile of staticEntryFiles) {
    const fullPath = join(distDir, relFile);
    if (existsSync(fullPath)) {
      entryGzipBytes += gzipSync(readFileSync(fullPath)).length;
    }
  }

  if (entryGzipBytes > maxEntryGzipBytes) {
    throw new Error(
      `Entry static JS gzip budget exceeded: ${(entryGzipBytes / 1024).toFixed(2)} KB > ${(maxEntryGzipBytes / 1024).toFixed(2)} KB (files: ${Array.from(staticEntryFiles).join(', ')})`,
    );
  }

  for (const [key, item] of Object.entries(viteManifest)) {
    if (!key.includes('src/components/lazy/') || !item?.file) continue;
    const fullPath = join(distDir, toPosixPath(item.file));
    if (!existsSync(fullPath)) continue;
    const modalGzip = gzipSync(readFileSync(fullPath)).length;
    if (modalGzip > maxLazyModalGzipBytes) {
      throw new Error(
        `Lazy modal gzip budget exceeded for ${key}: ${(modalGzip / 1024).toFixed(2)} KB > ${(maxLazyModalGzipBytes / 1024).toFixed(2)} KB`,
      );
    }
  }

  return {
    entryGzipBytes,
    staticEntryFiles: Array.from(staticEntryFiles).sort(),
  };
}

export function writeVersionManifest(options) {
  const manifest = buildVersionManifest(options);
  mkdirSync(options.distDir, { recursive: true });
  const outputPath = join(options.distDir, 'version.json');
  writeFileSync(outputPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return { outputPath, manifest };
}

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectExecution) {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const distDir = join(rootDir, 'dist');
  const publicAssetsDir = join(rootDir, 'public', 'assets');
  const budget = assertBundleBudget({ distDir });
  const { outputPath, manifest } = writeVersionManifest({
    distDir,
    publicAssetsDir,
    cwd: rootDir,
  });
  console.log(
    `[generate-version] wrote ${outputPath} (buildId=${manifest.buildId}, chunks=${manifest.chunks.length}, assets=${Object.keys(manifest.assetHashes).length}, entryGzip=${(budget.entryGzipBytes / 1024).toFixed(2)}KB/${(DEFAULT_MAX_ENTRY_GZIP_BYTES / 1024).toFixed(0)}KB)`,
  );
}
