import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  allowKnownDrift,
  changedFunctions,
  KNOWN_DRIFT,
  linesOnlyIn,
  nextSteps,
  rpcNames,
  splitMigrations,
} from '../scripts/ship-plan.ts';
import { migrations } from './migrate.ts';

describe('splitMigrations', () => {
  const local = [{ name: '1_a.sql' }, { name: '2_b.sql' }, { name: '3_c.sql' }];

  it('splits shipped from pending', () => {
    assert.deepStrictEqual(splitMigrations(['1', '2'], local), {
      unknown: [],
      shipped: [{ name: '1_a.sql' }, { name: '2_b.sql' }],
      pending: [{ name: '3_c.sql' }],
    });
  });

  it('reports versions only production has', () => {
    assert.deepStrictEqual(splitMigrations(['1', '9'], local).unknown, ['9']);
  });
});

describe('allowKnownDrift', () => {
  const drift = { why: 'x', production: ['p1;'], migrations: ['m1;', 'm2;'] };

  it('swaps a present drift for what the migrations give', () => {
    assert.deepStrictEqual(allowKnownDrift('a\np1;\nb', [drift]), { schema: 'a\nm1;\nm2;\nb', present: [true] });
  });

  it('reports a drift that has gone', () => {
    assert.deepStrictEqual(allowKnownDrift('a\nb', [drift]), { schema: 'a\nb', present: [false] });
  });

  it('turns production’s known form of schema.sql back into schema.sql', () => {
    const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
    let production = schema;
    for (const known of KNOWN_DRIFT) {
      assert.ok(
        schema.includes(known.migrations.join('\n')),
        `KNOWN_DRIFT is stale: schema.sql no longer has what "${known.why}" expects from the migrations`,
      );
      production = production.replace(known.migrations.join('\n'), known.production.join('\n'));
    }
    assert.deepStrictEqual(allowKnownDrift(production, KNOWN_DRIFT), {
      schema,
      present: KNOWN_DRIFT.map(() => true),
    });
  });
});

describe('linesOnlyIn', () => {
  it('counts repeated lines and skips blank ones', () => {
    assert.deepStrictEqual(linesOnlyIn('end;\nend;\n\nx', 'end;\ny'), ['end;', 'x']);
  });
});

describe('rpcNames', () => {
  it('finds rpc calls however they are written', () => {
    const source = `rpc('a', {}); await admin.rpc('b'); rpc(\n  'c'); myrpc('d'); rpc(name)`;
    assert.deepStrictEqual(rpcNames(source), ['a', 'b', 'c']);
  });
});

describe('nextSteps', () => {
  const base = {
    deploy: 'deploy',
    push: 'push',
    serverCalls: new Set(['ingest_feed']),
    appCalls: new Set(['get_timeline']),
  };

  it('deploys functions first when the server calls nothing that changes', () => {
    const plan = nextSteps({ ...base, changed: ['get_timeline'] });
    assert.deepStrictEqual(plan.steps, ['deploy', 'push']);
    assert.match(plan.reason, /^Functions first/);
    assert.deepStrictEqual(plan.app, ['get_timeline']);
  });

  it('pushes first when the server calls a changed function', () => {
    const plan = nextSteps({ ...base, changed: ['ingest_feed'] });
    assert.deepStrictEqual(plan.steps, ['push', 'deploy']);
    assert.strictEqual(plan.reason, 'Push first: the migrations change ingest_feed, which the new server code calls.');
    assert.deepStrictEqual(plan.app, []);
  });
});

describe('changedFunctions', () => {
  it('names functions whose arguments a new migration changes, and nothing when none do', async () => {
    const shipped = migrations();
    const probe = {
      sql: `create or replace function public.note_requested_domain(p_domain text, p_extra int default 0)
              returns void language sql as $$ select $$;
            alter table public.tags add column probe text;`,
    };
    assert.deepStrictEqual(await changedFunctions(shipped, [...shipped, probe]), ['note_requested_domain']);
    assert.deepStrictEqual(await changedFunctions(shipped, shipped), []);
  });
});
