import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));

const FETCH_ALLOWLIST = new Set([
  'packages/server/src/safe-fetch.ts',
  'packages/server/src/classify.ts',
  'supabase/functions/_shared/apple.ts',
]);

function walkTs(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkTs(full));
    else if (entry.name.endsWith('.ts')) files.push(full);
  }
  return files;
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

const DIRECT_FETCH = /(?:globalThis|window)\s*\.\s*fetch\s*\(|(?<![.\w$])(?<!async\s+)fetch\s*\(/;
const FUNCTION_AUTH = /\bhasSecret\s*\(|\.\s*auth\s*\.\s*(?:getClaims|getUser)\s*\(/;

describe('security invariants', () => {
  it('only calls outbound fetch() from safe-fetch or allowlisted fixed-service clients', () => {
    const dirs = ['packages/core/src', 'packages/server/src', 'supabase/functions'];
    const offenders: string[] = [];

    for (const dir of dirs) {
      for (const file of walkTs(join(ROOT, dir))) {
        const rel = relative(ROOT, file).replace(/\\/g, '/');
        if (FETCH_ALLOWLIST.has(rel)) continue;
        const code = stripComments(readFileSync(file, 'utf8'));
        if (DIRECT_FETCH.test(code)) offenders.push(rel);
      }
    }

    assert.deepStrictEqual(offenders, []);
  });

  it('authenticates every Edge Function because verify_jwt is disabled', () => {
    const functionsDir = join(ROOT, 'supabase/functions');
    const dirs = readdirSync(functionsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_') && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort();

    assert.ok(dirs.length > 0);

    const missing: string[] = [];
    for (const name of dirs) {
      const entry = join(functionsDir, name, 'index.ts');
      const code = stripComments(readFileSync(entry, 'utf8'));
      if (!FUNCTION_AUTH.test(code)) missing.push(name);
    }

    assert.deepStrictEqual(missing, []);
  });
});
