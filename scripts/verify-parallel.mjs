import { spawn } from 'node:child_process';

const fastOnly = process.argv.includes('--fast');

function runTask(name, cmd, args) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(cmd, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });
    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.on('close', (code) => {
      resolve({
        name,
        code: code ?? 1,
        ms: Date.now() - started,
        output: output.trim(),
      });
    });
  });
}

function summarizePass(result) {
  const sec = (result.ms / 1000).toFixed(2);
  const lastLine = result.output
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .at(-1);
  const detail =
    result.name === 'vitest' || result.name === 'invariants' || result.name === 'version'
      ? lastLine
        ? ` — ${lastLine}`
        : ''
      : '';
  console.log(`[verify] PASS ${result.name} (${sec}s)${detail}`);
}

const totalStart = Date.now();

// Phase 1: Run independent quality checks concurrently
const phase1 = await Promise.all([
  runTask('typecheck', 'npx', ['tsc', '--noEmit']),
  runTask('lint', 'npx', ['biome', 'check', 'src', 'scripts', 'e2e', 'playwright.config.ts']),
  runTask('invariants', 'node', ['scripts/check-invariants.mjs']),
  runTask('vitest', 'npx', ['vitest', 'run', '--reporter=dot']),
]);

let failed = false;
for (const res of phase1) {
  if (res.code === 0) {
    summarizePass(res);
  } else {
    failed = true;
    console.error(`\n[verify] FAIL ${res.name} (exit ${res.code}):\n${res.output}`);
  }
}

if (failed) {
  process.exit(1);
}

if (fastOnly) {
  console.log(
    `[verify] ALL FAST CHECKS PASSED in ${((Date.now() - totalStart) / 1000).toFixed(2)}s`,
  );
  process.exit(0);
}

// Phase 2: Sequential production build + delta version manifest & bundle budget gate
const buildRes = await runTask('build', 'npx', ['vite', 'build', '--logLevel', 'warn']);
if (buildRes.code !== 0) {
  console.error(`\n[verify] FAIL build (exit ${buildRes.code}):\n${buildRes.output}`);
  process.exit(1);
}
summarizePass(buildRes);

const versionRes = await runTask('version', 'node', ['scripts/generate-version.mjs']);
if (versionRes.code !== 0) {
  console.error(`\n[verify] FAIL version (exit ${versionRes.code}):\n${versionRes.output}`);
  process.exit(1);
}
summarizePass(versionRes);

console.log(`[verify] ALL PASSED in ${((Date.now() - totalStart) / 1000).toFixed(2)}s`);
