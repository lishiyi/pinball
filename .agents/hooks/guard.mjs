import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '../..');
const LARGE_FILE_BYTES = 30 * 1024;

const SKIP_PREFIXES = ['dist/', 'coverage/', 'node_modules/', 'public/assets/'];
const SKIP_BASENAMES = new Set(['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock']);

function respond(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

function toRepoRel(targetPath) {
  if (!targetPath || typeof targetPath !== 'string') return null;
  const resolved = path.resolve(targetPath);
  const rel = path.relative(REPO_ROOT, resolved).split(path.sep).join('/');
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return { resolved, rel };
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

function handlePreViewFile(args) {
  const info = toRepoRel(args?.AbsolutePath);
  if (!info) return respond({ decision: 'allow' });

  const base = path.basename(info.rel);
  if (SKIP_BASENAMES.has(base) || SKIP_PREFIXES.some((prefix) => info.rel.startsWith(prefix))) {
    return respond({
      decision: 'deny',
      reason: `Blocked by AGENTS.md skip-path guardrail: "${info.rel}". Avoid reading lockfiles, build outputs, or raw sprite assets directly.`,
    });
  }

  const hasRange =
    args?.StartLine !== undefined ||
    args?.EndLine !== undefined ||
    args?.ContentOffset !== undefined;
  if (!hasRange && fs.existsSync(info.resolved)) {
    const stat = fs.statSync(info.resolved);
    if (stat.isFile() && stat.size > LARGE_FILE_BYTES) {
      const kb = Math.round(stat.size / 1024);
      return respond({
        decision: 'deny',
        reason: `Blocked whole-file read of large file "${info.rel}" (${kb} KB > 30 KB). Locate symbols with rg/grep or agy-fast outline first, then read targeted StartLine..EndLine ranges.`,
      });
    }
  }

  return respond({ decision: 'allow' });
}

function handlePreRunCommand(args) {
  const cmd = typeof args?.CommandLine === 'string' ? args.CommandLine : '';
  if (!/\bgit\s+(commit|push)\b/.test(cmd)) {
    return respond({ decision: 'allow' });
  }

  try {
    const status = execFileSync('git', ['status', '--porcelain'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const dirtyArtifacts = status
      .split('\n')
      .map((line) => line.slice(3).trim())
      .filter(
        (file) =>
          file &&
          (file.startsWith('test-results/') ||
            file.startsWith('playwright-report/') ||
            /^[^/]+\.(png|jpg|jpeg|webp)$/i.test(file)),
      );
    if (dirtyArtifacts.length > 0) {
      return respond({
        decision: 'deny',
        reason: `Blocked git commit/push: clean temporary QA artifacts first (${dirtyArtifacts.slice(0, 5).join(', ')}).`,
      });
    }
  } catch {
    // Fail open if git status cannot run
  }

  return respond({ decision: 'allow' });
}

function handlePostEdit(args) {
  const info = toRepoRel(args?.TargetFile);
  if (!info || !fs.existsSync(info.resolved)) return respond({});
  if (!info.rel.endsWith('.ts') && !info.rel.endsWith('.tsx')) return respond({});

  const cleaned = stripComments(fs.readFileSync(info.resolved, 'utf8'));
  const lines = cleaned.split('\n');
  const violations = [];

  if (info.rel.startsWith('src/engine/')) {
    const engineRe = /\b(?:window|localStorage|sessionStorage|document)\b|Math\.random\s*\(/;
    for (let i = 0; i < lines.length; i += 1) {
      const match = lines[i].match(engineRe);
      if (match) {
        violations.push(`${info.rel}:${i + 1} uses forbidden "${match[0]}" in pure src/engine/`);
      }
    }
  }

  if (info.rel.startsWith('src/engine/renderer/')) {
    const rendererRe = /\.shadowBlur\b|\.filter\s*=|\.setLineDash\s*\(/;
    for (let i = 0; i < lines.length; i += 1) {
      const match = lines[i].match(rendererRe);
      if (match) {
        violations.push(
          `${info.rel}:${i + 1} uses forbidden "${match[0]}" in 60fps renderer (use offscreen glow cache)`,
        );
      }
    }
  }

  if (violations.length > 0) {
    return respond({
      overwriteResult: `Edit applied to ${info.rel}, BUT pinball-guardrails detected invariant violation(s) that must be fixed immediately:\n- ${violations.join('\n- ')}`,
    });
  }

  return respond({});
}

let raw = '';
try {
  raw = fs.readFileSync(0, 'utf8');
} catch {
  // empty stdin
}

if (!raw.trim()) {
  respond({});
  process.exit(0);
}

try {
  const payload = JSON.parse(raw);
  const event = payload.hookEventName;
  const toolName = payload.toolCall?.name;
  const args = payload.toolCall?.args ?? {};

  if (event === 'PreToolUse') {
    if (toolName === 'view_file') {
      handlePreViewFile(args);
    } else if (toolName === 'run_command') {
      handlePreRunCommand(args);
    } else {
      respond({ decision: 'allow' });
    }
  } else if (event === 'PostToolUse') {
    if (toolName === 'replace_file_content' || toolName === 'write_to_file') {
      handlePostEdit(args);
    } else {
      respond({});
    }
  } else {
    respond({});
  }
} catch {
  respond({});
}
