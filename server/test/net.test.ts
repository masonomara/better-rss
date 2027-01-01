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

  for (const ip of [
    '93.184.216.34',
    '8.8.8.8',
    '172.32.0.1',
    '172.15.255.255',
    '2606:4700::1111',
    '2a00:1450:4001:81b::200e',
  ]) {
    it(`allows ${ip}`, () => {
      assert.strictEqual(isPublicAddress(ip), true);
    });
  }

  it('allows a mapped public IPv4 address', () => {
    assert.strictEqual(isPublicAddress('::ffff:8.8.8.8'), true);
  });
});

describe('isPublicAddress range edges', () => {
  // Last blocked address of a range, or the first one past it, so an off-by-one in a prefix length fails here.
  for (const ip of [
    '100.127.255.255',
    '127.255.255.255',
    '169.254.0.0',
    '192.0.0.1',
    '192.0.2.1',
    '198.18.0.0',
    '198.19.255.255',
    '198.51.100.1',
    '203.0.113.1',
    '239.255.255.255',
    '240.0.0.1',
  ]) {
    it(`blocks IPv4 edge ${ip}`, () => assert.strictEqual(isPublicAddress(ip), false));
  }

  for (const ip of [
    '100.63.255.255',
    '100.128.0.0',
    '169.253.255.255',
    '198.17.255.255',
    '198.20.0.0',
    '223.255.255.255',
  ]) {
    it(`allows IPv4 just outside a blocked range ${ip}`, () => assert.strictEqual(isPublicAddress(ip), true));
  }
});

describe('isPublicAddress IPv6 spellings', () => {
  for (const ip of [
    'fc00::1',
    'fdff:ffff::1',
    'febf::1',
    'FE80::1',
    'fe80::1%eth0',
    'ff00::',
    '0:0:0:0:0:0:0:1',
    '0000:0000:0000:0000:0000:ffff:7f00:0001',
    '::ffff:10.0.0.1',
    '::ffff:169.254.169.254',
    '::ffff:0:0',
    '64:ff9b::7f00:1',
    '64:ff9b::127.0.0.1',
    // Deprecated IPv4-compatible form, even when the embedded address would be public.
    '::7f00:1',
    '::127.0.0.1',
    '::808:808',
    // 6to4 wrapping a private, loopback or link-local IPv4 address.
    '2002:7f00:1::',
    '2002:a00:1::',
    '2002:a9fe:a9fe::',
    // Deprecated site-local range.
    'fec0::1',
    'feff::1',
  ]) {
    it(`blocks ${ip}`, () => assert.strictEqual(isPublicAddress(ip), false));
  }

  for (const ip of ['fbff::1', '64:ff9b::808:808', '2002:808:808::']) {
    it(`allows ${ip}`, () => assert.strictEqual(isPublicAddress(ip), true));
  }
});

describe('isPublicAddress malformed input fails closed', () => {
  for (const ip of [
    '1.2.3',
    '1.2.3.4.5',
    '12345::1',
    ':::',
    '::g',
    '1:2:3:4:5:6:7:8:9',
    '::ffff:999.1.1.1',
    '1::2::3',
    '1::2::',
    '::1::',
  ]) {
    it(`rejects ${ip}`, () => assert.strictEqual(isPublicAddress(ip), false));
  }
});
