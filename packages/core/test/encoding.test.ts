import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeBody } from '@better-rss/core/encoding.ts';

const bytes = (...values: number[]) => new Uint8Array(values);
const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));

describe('decodeBody', () => {
  it('honors the Content-Type charset', () => {
    assert.strictEqual(decodeBody(bytes(0xe9), 'text/xml; charset=ISO-8859-1'), 'é');
  });
  it('honors the XML declaration', () => {
    const body = bytes(...ascii('<?xml version="1.0" encoding="ISO-8859-1"?><t>'), 0xe9, ...ascii('</t>'));
    assert.ok(decodeBody(body, null).includes('<t>é</t>'));
  });
  it('honors a meta charset', () => {
    const body = bytes(...ascii('<html><meta charset="windows-1252"><p>'), 0x93, ...ascii('</p>'));
    assert.ok(decodeBody(body, 'text/html').includes('“'));
  });
  it('defaults to UTF-8 and keeps multibyte characters', () => {
    assert.strictEqual(decodeBody(new TextEncoder().encode('é—'), null), 'é—');
  });
  it('falls back to UTF-8 for an unknown label', () => {
    assert.strictEqual(decodeBody(new TextEncoder().encode('abc'), 'text/xml; charset=nonsense-9'), 'abc');
  });
});
