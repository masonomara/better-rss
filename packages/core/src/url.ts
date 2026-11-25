const TRACKING = /^(utm_|mc_|_hs|hsa_|pk_)|^(fbclid|gclid|dclid|msclkid|igshid|yclid|mkt_tok|ref_src)$/i;

export function normalizeUrl(input: string): string | null {
  let raw = input.trim();
  if (!raw) return null;
  raw = raw.replace(/^feeds?:(?=[a-z][a-z0-9+.-]*:\/\/)/i, '').replace(/^feeds?:(\/\/)?/i, 'https://');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw.replace(/^\/+/, '')}`;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!url.hostname.includes('.') && !url.hostname.startsWith('[') && url.hostname !== 'localhost') return null;

  url.hash = '';
  url.username = '';
  url.password = '';
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING.test(key)) url.searchParams.delete(key);
  }
  if (url.searchParams.size === 0) url.search = '';
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
  return url.toString();
}

const SECOND_LEVEL_LABELS = new Set(['co', 'com', 'org', 'net', 'gov', 'edu', 'ac']);

export function hostLabel(url: string): string {
  let hostname: string;
  try {
    hostname = new URL(url).hostname;
  } catch {
    return '';
  }
  const parts = hostname.replace(/^www\./, '').split('.');
  if (parts.length < 2) return parts[0] ?? '';
  const second = parts[parts.length - 2] ?? '';
  const third = parts[parts.length - 3];
  const country = (parts[parts.length - 1] ?? '').length === 2;
  return SECOND_LEVEL_LABELS.has(second) && country && third ? third : second;
}

export function absoluteUrl(href: string | undefined | null, base: string): string | null {
  if (!href) return null;
  try {
    const url = new URL(href.trim(), base);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}
