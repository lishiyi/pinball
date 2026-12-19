import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
  if (existsSync(assetRoot)) {
    const baseForRel = publicAssetsDir ? dirname(assetRoot) : distDir;
    const files = collectFilesRecursive(assetRoot).sort();
    for (const file of files) {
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
  const { outputPath, manifest } = writeVersionManifest({
    distDir,
    publicAssetsDir,
    cwd: rootDir,
  });
  console.log(
    `[generate-version] wrote ${outputPath} (buildId=${manifest.buildId}, chunks=${manifest.chunks.length}, assets=${Object.keys(manifest.assetHashes).length})`,
  );
}
