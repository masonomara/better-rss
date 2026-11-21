import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = 'packages/core/src';
const FORBIDDEN: [RegExp, string][] = [
  [/\bfetch\(/, 'fetch('],
  [/Date\.now\(/, 'Date.now('],
  [/new Date\(\s*\)/, 'new Date()'],
  [/from\s+['"]node:/, 'node: import'],
  [/\bprocess\./, 'process.'],
];

const violations: string[] = [];
for (const file of readdirSync(root).filter((name) => name.endsWith('.ts') && name !== 'database.types.ts')) {
  const lines = readFileSync(join(root, file), 'utf8').split('\n');
  lines.forEach((line, index) => {
    for (const [pattern, label] of FORBIDDEN) {
      if (pattern.test(line)) violations.push(`${root}/${file}:${index + 1}: ${label}`);
    }
  });
}

if (violations.length > 0) {
  console.error(`packages/core must stay pure:\n${violations.join('\n')}`);
  process.exit(1);
}
