import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

// The edge functions run server/src under Deno, which takes npm versions from deno.json (and a @ts-types comment),
// while Node and the tests take them from package.json. This fails when the two pins drift apart.

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

// Used only by the edge functions, so package.json has nothing to match.
const DENO_ONLY = new Set(['jose']);

function denoPins(): Map<string, string> {
  const pins = new Map<string, string>();
  const { imports } = JSON.parse(read('../../supabase/functions/deno.json')) as { imports: Record<string, string> };
  for (const specifier of Object.values(imports)) {
    if (!specifier.startsWith('npm:')) continue;
    const [, name, version] = specifier.match(/^npm:\/?(@?[^@]+)@([^/]+)\/?$/) ?? [];
    assert.ok(name && version, `can't read a version from ${specifier}`);
    pins.set(name, version);
  }
  for (const [, name, version] of read('../src/sanitize.ts').matchAll(/@ts-types="npm:(@?[^@"]+)@([^"]+)"/g)) {
    if (name && version) pins.set(name, version);
  }
  return pins;
}

function packagePins(): Map<string, string> {
  const pins = new Map<string, string>();
  for (const path of ['../../package.json', '../package.json']) {
    const pkg = JSON.parse(read(path)) as Record<string, Record<string, string> | undefined>;
    for (const [name, version] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
      const seen = pins.get(name);
      assert.ok(!seen || seen === version, `${name} is ${seen} in one package.json and ${version} in ${path}`);
      pins.set(name, version);
    }
  }
  return pins;
}

describe('deno.json npm versions', () => {
  it('match the versions package.json pins', () => {
    const deno = denoPins();
    const node = packagePins();
    assert.ok(deno.size > 0, 'found no npm: specifiers; has deno.json moved?');
    for (const [name, version] of deno) {
      if (DENO_ONLY.has(name)) continue;
      assert.strictEqual(node.get(name), version, `${name}: deno pins ${version}, package.json pins ${node.get(name)}`);
    }
  });
});
