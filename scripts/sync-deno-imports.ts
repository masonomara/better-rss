import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type PackageJson = { dependencies?: Record<string, string> };
type ImportMap = Record<string, string>;

const check = process.argv.includes('--check');
const functionsDir = 'supabase/functions';

const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8'));

const dependencies: ImportMap = {};
for (const pkg of ['packages/core', 'packages/server']) {
  const json = readJson<PackageJson>(join(pkg, 'package.json'));
  for (const [name, version] of Object.entries(json.dependencies ?? {})) {
    if (!name.startsWith('@better-rss/')) dependencies[name] = version;
  }
}

const COMPILER_OPTIONS = { lib: ['dom', 'dom.iterable', 'dom.asynciterable', 'deno.ns'], strict: true };

const shared: ImportMap = {
  '@better-rss/core/': '../../../packages/core/src/',
  '@better-rss/server/': '../../../packages/server/src/',
};
for (const [name, version] of Object.entries(dependencies)) {
  shared[name] = `npm:${name}@${version}`;
  shared[`${name}/`] = `npm:/${name}@${version}/`;
}

let drift = false;
const functions: { entry: string; config: string }[] = [];
for (const name of readdirSync(functionsDir)) {
  const entry = join(functionsDir, name, 'index.ts');
  if (!existsSync(entry)) continue;
  const target = join(functionsDir, name, 'deno.json');
  const next = JSON.stringify({ compilerOptions: COMPILER_OPTIONS, imports: shared }, null, 2) + '\n';
  if (check) {
    if (!existsSync(target) || readFileSync(target, 'utf8') !== next) drift = true;
    functions.push({ entry, config: target });
  } else {
    writeFileSync(target, next);
  }
}

if (check) {
  if (drift) {
    console.error('supabase/functions/*/deno.json is out of date: run pnpm deno:sync');
    process.exit(1);
  }
  for (const { entry, config } of functions) {
    execFileSync('deno', ['check', '--config', config, entry], { stdio: 'inherit' });
  }
}
