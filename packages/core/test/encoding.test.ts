import { describe, expect, it } from 'vitest';
import { decodeBody } from '@better-rss/core/encoding.ts';

const bytes = (...values: number[]) => new Uint8Array(values);
const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));

describe('decodeBody', () => {
  it('honors the Content-Type charset', () => {
    expect(decodeBody(bytes(0xe9), 'text/xml; charset=ISO-8859-1')).toBe('é');
  });
  it('honors the XML declaration', () => {
    const body = bytes(...ascii('<?xml version="1.0" encoding="ISO-8859-1"?><t>'), 0xe9, ...ascii('</t>'));
    expect(decodeBody(body, null)).toContain('<t>é</t>');
  });
  it('honors a meta charset', () => {
    const body = bytes(...ascii('<html><meta charset="windows-1252"><p>'), 0x93, ...ascii('</p>'));
    expect(decodeBody(body, 'text/html')).toContain('“');
  });
  it('defaults to UTF-8 and keeps multibyte characters', () => {
    expect(decodeBody(new TextEncoder().encode('é—'), null)).toBe('é—');
  });
  it('falls back to UTF-8 for an unknown label', () => {
    expect(decodeBody(new TextEncoder().encode('abc'), 'text/xml; charset=nonsense-9')).toBe('abc');
  });
});
