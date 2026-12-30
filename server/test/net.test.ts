import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isPublicAddress } from '@better-rss/server/safe-fetch.ts';

describe('isPublicAddress', () => {
  for (const ip of [
    '127.0.0.1',
    '10.1.2.3',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '64:ff9b::a00:1',
    'fd00::1',
    'fe80::1',
    'ff02::1',
    '2001:db8::1',
    '999.1.1.1',
    'not-an-ip',
    '',
  ]) {
    it(`blocks ${ip}`, () => {
    assert.strictEqual(isPublicAddress(ip), false);
  });
  }

  for (const ip of ['93.184.216.34', '8.8.8.8', '172.32.0.1', '172.15.255.255', '2606:4700::1111', '2a00:1450:4001:81b::200e']) {
    it(`allows ${ip}`, () => {
      assert.strictEqual(isPublicAddress(ip), true);
    });
  }

  it('allows a mapped public IPv4 address', () => {
    assert.strictEqual(isPublicAddress('::ffff:8.8.8.8'), true);
  });
});
