const CHANNEL_ID = /^UC[\w-]{22}$/;

export const youtubeChannelFeed = (channelId: string) =>
  `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;

export function directFeedUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|old)\./, '');
  const path = url.pathname;

  if (host === 'youtube.com') {
    const channel = path.match(/^\/channel\/(UC[\w-]{22})/)?.[1];
    if (channel) return youtubeChannelFeed(channel);
    const list = url.searchParams.get('list');
    if (path === '/playlist' && list) return `https://www.youtube.com/feeds/videos.xml?playlist_id=${list}`;
  }
  if (host === 'reddit.com') {
    const listing = path.match(/^\/(r|u|user)\/[\w-]+/)?.[0];
    if (listing && !path.endsWith('.rss')) return `https://www.reddit.com${listing}/.rss`;
  }
  if (host.endsWith('.substack.com')) return `${url.origin}/feed`;
  if (host === 'substack.com') {
    const handle = path.match(/^\/@([\w-]+)/)?.[1];
    if (handle) return `https://${handle}.substack.com/feed`;
  }
  return null;
}

export function pageFeedCandidates(pageUrl: string, html: string): string[] {
  const host = new URL(pageUrl).hostname.replace(/^(www|m)\./, '');
  if (host !== 'youtube.com') return [];
  const id =
    html.match(/"externalId":"(UC[\w-]{22})"/)?.[1] ??
    html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/)?.[1];
  return id && CHANNEL_ID.test(id) ? [youtubeChannelFeed(id)] : [];
}
