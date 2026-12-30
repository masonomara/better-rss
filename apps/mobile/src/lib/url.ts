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

const CREDENTIAL_PARAM =
  /^(token|key|auth|secret|sig|signature|password|passwd|pwd|apikey|api_key|access_token|private_token|auth_token|feed_token|jwt)$/i;

export function isPrivateFeedUrl(input: string): boolean {
  const trimmed = input
    .trim()
    .replace(/^feeds?:(?=[a-z][a-z0-9+.-]*:\/\/)/i, '')
    .replace(/^feeds?:(\/\/)?/i, 'https://');
  if (!trimmed) return false;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return false;
  }
  if (url.username || url.password) return true;

  const host = url.hostname.toLowerCase();
  const path = url.pathname.toLowerCase();

  if (host.endsWith('.substack.com') && path.includes('/feed/private/')) return true;
  if ((host === 'patreon.com' || host.endsWith('.patreon.com')) && path.startsWith('/rss/')) return true;
  if (host.endsWith('.memberfulcontent.com') || host.endsWith('.supportingcast.fm')) return true;
  if ((host === 'feeds.supercast.com' || host.endsWith('.supercast.com')) && path.startsWith('/feeds/')) return true;
  if (host === 'feeds.glow.fm' || (host === 'access.acast.com' && path.startsWith('/rss/'))) return true;
  if (/\/private(\/|$)/.test(path)) return true;

  for (const [key, value] of url.searchParams) {
    if (CREDENTIAL_PARAM.test(key) && value.trim().length > 0) return true;
  }
  return false;
}
