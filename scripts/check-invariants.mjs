import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const LARGE_FILE_BYTES = 30 * 1024;
const MAX_AGENTS_LINES = 100;
const MAX_AGENTS_BYTES = 24_000;

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

function walkFiles(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, exts, out);
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function rel(filePath) {
  return path.relative(ROOT, filePath).split(path.sep).join('/');
}

const failures = [];

// 1. Pure deterministic engine invariant: no browser globals or unseeded Math.random() in src/engine/
const engineFiles = walkFiles(path.join(ROOT, 'src/engine'), ['.ts', '.tsx']);
const forbiddenEngineRe = /\b(?:window|localStorage|sessionStorage|document)\b|Math\.random\s*\(/;
for (const file of engineFiles) {
  const cleaned = stripComments(fs.readFileSync(file, 'utf8'));
  const lines = cleaned.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(forbiddenEngineRe);
    if (match) {
      failures.push(
        `[engine-purity] ${rel(file)}:${i + 1} uses forbidden "${match[0]}" (src/engine must stay pure & deterministic)`,
      );
    }
  }
}

// 2. 60fps iOS Canvas invariant: no shadowBlur, ctx.filter, or setLineDash in src/engine/renderer/
const rendererFiles = walkFiles(path.join(ROOT, 'src/engine/renderer'), ['.ts', '.tsx']);
const forbiddenRendererRe = /\.shadowBlur\b|\.filter\s*=|\.setLineDash\s*\(/;
for (const file of rendererFiles) {
  const cleaned = stripComments(fs.readFileSync(file, 'utf8'));
  const lines = cleaned.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(forbiddenRendererRe);
    if (match) {
      failures.push(
        `[canvas-perf] ${rel(file)}:${i + 1} uses forbidden "${match[0]}" (use offscreen glow cache instead)`,
      );
    }
  }
}

// 3. AGENTS.md line/byte budget and large-file (>30 KB) registry sync
const agentsPath = path.join(ROOT, 'AGENTS.md');
if (fs.existsSync(agentsPath)) {
  const agentsRaw = fs.readFileSync(agentsPath, 'utf8');
  const agentsLines = agentsRaw.split('\n').length - (agentsRaw.endsWith('\n') ? 1 : 0);
  const agentsBytes = Buffer.byteLength(agentsRaw, 'utf8');
  if (agentsLines > MAX_AGENTS_LINES) {
    failures.push(`[agents-md] AGENTS.md has ${agentsLines} lines (limit <= ${MAX_AGENTS_LINES})`);
  }
  if (agentsBytes > MAX_AGENTS_BYTES) {
    failures.push(`[agents-md] AGENTS.md is ${agentsBytes} bytes (limit <= ${MAX_AGENTS_BYTES})`);
  }

  const allSrcFiles = walkFiles(path.join(ROOT, 'src'), ['.ts', '.tsx']);
  const missingLargeFiles = [];
  for (const file of allSrcFiles) {
    const size = fs.statSync(file).size;
    if (size > LARGE_FILE_BYTES) {
      const relativePath = rel(file);
      if (!agentsRaw.includes(relativePath)) {
        missingLargeFiles.push(`${relativePath} (${Math.round(size / 1024)} KB)`);
      }
    }
  }
  if (missingLargeFiles.length > 0) {
    failures.push(
      `[agents-md] Large files (>30 KB) missing from AGENTS.md guardrail: ${missingLargeFiles.join(', ')}`,
    );
  }
}

if (failures.length > 0) {
  console.error(`[check-invariants] FAILED (${failures.length} violation(s)):`);
  for (const item of failures) {
    console.error(`  - ${item}`);
  }
  process.exit(1);
}

console.log(
  `[check-invariants] OK (${engineFiles.length} engine files, ${rendererFiles.length} renderer files, AGENTS.md synced)`,
);
