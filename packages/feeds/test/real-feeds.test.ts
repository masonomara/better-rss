import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { normalizeSaved, readManifest, snapshotPath } from './real-feeds.ts';

// Add a feed with `pnpm feed <url> --save`. After an intended change, accept the new output with
// `pnpm test packages/feeds/test/real-feeds.test.ts --test-update-snapshots` and review the diff.
describe('real feeds', () => {
  for (const [name, entry] of Object.entries(readManifest())) {
    it(name, async (t) => {
      t.assert.fileSnapshot(await normalizeSaved(entry), fileURLToPath(snapshotPath(name)));
    });
  }
});
