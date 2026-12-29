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

  const params = new URLSearchParams(url.search);
  let removed = false;
  for (const key of [...params.keys()]) {
    if (TRACKING.test(key)) {
      params.delete(key);
      removed = true;
    }
  }
  const search = [...params.keys()].length === 0 ? '' : removed ? `?${params.toString()}` : url.search;
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  return `${url.protocol}//${url.host}${path}${search}`;
}

export function looksLikeUrl(input: string): boolean {
  const text = input.trim();
  if (!text || /\s/.test(text) || /^(mailto|tel|sms|javascript|data|file|ftp):/i.test(text)) return false;
  const url = normalizeUrl(text);
  if (!url) return false;
  return /^[a-z][a-z0-9+.-]*:/i.test(text) || /\.[a-z]{2,}$/i.test(new URL(url).hostname);
}
