// Pure helpers for the in-app YouTube player. No react-native imports, so `node --test` can load this.

/** https:// plus the bundle ID, lowercased: the identity YouTube's Required Minimum Functionality asks embeds to send as Referer. */
export const EMBED_ORIGIN = 'https://com.masonomara.betterrss';

const EMBED_PAGES = 'https://www.youtube.com/embed/';

/** Whether the player WebView may load this request itself. Subframes are YouTube's business; the top frame may
 * only be our own page (same parsed origin, so look-alike hosts such as `…betterrss.example.com` don't pass) or an
 * embed page. Anything else goes to openInApp. */
export function allowedInPlayer(url: string, isTopFrame: boolean): boolean {
  if (!isTopFrame) return true;
  if (url.startsWith(EMBED_PAGES)) return true;
  try {
    return new URL(url).origin === EMBED_ORIGIN;
  } catch {
    return false;
  }
}

/** Player errors that mean this video won't play here: bad ID, HTML5 error, removed or private, embedding blocked, missing identity. */
export const PLAYER_ERRORS: readonly number[] = [2, 5, 100, 101, 150, 153];

const VIDEO_ID = /^[\w-]{11}$/;
const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com']);

/** The video's ID from a watch, Shorts, or youtu.be link. Same hosts as packages/feeds/src/durations.ts, plus an ID check,
 * so only a safe 11-character ID is ever placed in videoHtml. */
export function youtubeVideoId(url: string | null): string | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  let id: string | null = null;
  if (parsed.hostname === 'youtu.be') id = parsed.pathname.slice(1);
  else if (YOUTUBE_HOSTS.has(parsed.hostname)) {
    id = parsed.pathname.startsWith('/shorts/')
      ? (parsed.pathname.split('/')[2] ?? null)
      : parsed.searchParams.get('v');
  }
  return id && VIDEO_ID.test(id) ? id : null;
}

/** Our own page around the IFrame Player API. It reports ready, state changes, errors, and a player script that
 * failed to load, and exposes pauseVideo. */
export function videoHtml(videoId: string): string {
  if (!VIDEO_ID.test(videoId)) throw new Error('not a YouTube video ID');
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{margin:0;height:100%;background:#000}#player{position:fixed;inset:0;width:100%;height:100%}</style>
</head><body><div id="player"></div><script>
  var send = function (m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
  var player;
  function onYouTubeIframeAPIReady() {
    player = new YT.Player('player', {
      videoId: ${JSON.stringify(videoId)},
      playerVars: { autoplay: 1, playsinline: 1, origin: ${JSON.stringify(EMBED_ORIGIN)} },
      events: {
        onReady: function () { send({ type: 'ready' }); },
        onStateChange: function (e) { send({ type: 'state', state: e.data }); },
        onError: function (e) { send({ type: 'error', code: e.data }); }
      }
    });
  }
  window.pauseVideo = function () { if (player && player.pauseVideo) player.pauseVideo(); };
</script><script src="https://www.youtube.com/iframe_api" onerror="send({ type: 'unavailable' })"></script></body></html>`;
}

/** `unavailable`: the player script itself didn't load, e.g. offline. */
export type VideoEvent =
  { type: 'ready' | 'playing' | 'paused' | 'ended' | 'unavailable' } | { type: 'error'; code: number };

const STATES: Record<number, 'playing' | 'paused' | 'ended'> = { 1: 'playing', 2: 'paused', 0: 'ended' };

/** Turns a message from the player page into an event, or null for anything it doesn't recognise. */
export function parseVideoMessage(data: string): VideoEvent | null {
  let message: unknown;
  try {
    message = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof message !== 'object' || message === null) return null;
  const { type, state, code } = message as { type?: unknown; state?: unknown; code?: unknown };
  if (type === 'ready' || type === 'unavailable') return { type };
  if (type === 'state' && typeof state === 'number') {
    const name = STATES[state];
    return name ? { type: name } : null;
  }
  if (type === 'error' && typeof code === 'number' && Number.isFinite(code)) return { type: 'error', code };
  return null;
}
