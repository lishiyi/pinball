import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = resolve(process.cwd());
const ENGINE_DIR = join(ROOT_DIR, 'src', 'engine');

const FORBIDDEN_ENGINE_PATTERNS: readonly { name: string; regex: RegExp }[] = [
  { name: 'window', regex: /\bwindow\b/ },
  { name: 'document', regex: /\bdocument\b/ },
  { name: 'navigator', regex: /\bnavigator\b/ },
  { name: 'localStorage', regex: /\blocalStorage\b/ },
  { name: 'AudioContext', regex: /\b(?:webkit)?AudioContext\b/ },
  { name: 'Math.random', regex: /\bMath\.random\s*\(/ },
];

function collectTsFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      files.push(...collectTsFiles(full));
    } else if (stat.isFile() && /\.(ts|tsx)$/.test(entry)) {
      files.push(full);
    }
  }
  return files;
}

describe('architecture guardrails', () => {
  it('keeps src/engine/ free of browser globals and unseeded Math.random()', () => {
    const engineFiles = collectTsFiles(ENGINE_DIR);
    const violations: string[] = [];

    for (const file of engineFiles) {
      const source = readFileSync(file, 'utf8');
      for (const rule of FORBIDDEN_ENGINE_PATTERNS) {
        if (rule.regex.test(source)) {
          violations.push(`${file} uses forbidden ${rule.name}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('forbids per-frame shadowBlur and ctx.filter inside src/engine/renderer/', () => {
    const rendererFiles = collectTsFiles(join(ENGINE_DIR, 'renderer'));
    const violations: string[] = [];

    for (const file of rendererFiles) {
      const source = readFileSync(file, 'utf8');
      const codeOnly = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      if (/\bshadowBlur\b/.test(codeOnly)) {
        violations.push(`${file} uses forbidden shadowBlur`);
      }
      if (/\bctx\.filter\b/.test(codeOnly)) {
        violations.push(`${file} uses forbidden ctx.filter`);
      }
    }

    expect(violations).toEqual([]);
  });
});
