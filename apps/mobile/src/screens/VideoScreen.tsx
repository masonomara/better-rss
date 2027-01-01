import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { AppText } from '../components/AppText.tsx';
import { CardControls } from '../components/CardControls.tsx';
import { Icon } from '../components/Icon.tsx';
import { MetaLine } from '../components/MetaLine.tsx';
import { useItemCard } from '../data/saved-card.ts';
import { track } from '../lib/analytics.ts';
import { pauseAudio } from '../lib/player.ts';
import { openInApp } from '../lib/safari.ts';
import { EMBED_ORIGIN, PLAYER_ERRORS, parseVideoMessage, videoHtml, youtubeVideoId } from '../lib/youtube.ts';
import type { RootStackParams } from '../navigation.tsx';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

const PAUSE = 'window.pauseVideo && window.pauseVideo(); true;';
const EMBED_PAGES = 'https://www.youtube.com/embed/';

// Foreground only (YouTube's terms): it pauses whenever the screen loses focus or the app leaves the foreground,
// and never offers picture-in-picture.
export function VideoScreen({ route, navigation }: NativeStackScreenProps<RootStackParams, 'Video'>) {
  const { itemId } = route.params;
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const query = useItemCard(itemId);
  const card = query.data;
  const url = card?.url ?? null;
  const videoId = youtubeVideoId(url);
  // WebView's class type defaults P to undefined, which makes its props `never` once a ref is passed.
  const web = useRef<WebView<object>>(null);
  const played = useRef(false);
  const focused = useIsFocused();
  const visible = useRef(focused);
  visible.current = focused;
  const [failed, setFailed] = useState(false);

  const source = useMemo(() => (videoId ? { html: videoHtml(videoId), baseUrl: EMBED_ORIGIN } : null), [videoId]);
  const pause = useCallback(() => web.current?.injectJavaScript(PAUSE), []);
  // The in-app browser covers the screen without blurring it, so pause first.
  const leave = useCallback(
    (target: string) => {
      pause();
      openInApp(target);
    },
    [pause],
  );
  const fail = useCallback((code: number | null) => {
    track('video_error', { code });
    setFailed(true);
  }, []);

  // Blur: a sheet over the screen (Save To), or going back.
  useFocusEffect(useCallback(() => pause, [pause]));

  // Home, lock, app switcher, Control Center, calls. UIBackgroundModes=audio would otherwise let it play on.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') pause();
    });
    return () => sub.remove();
  }, [pause]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Share"
          hitSlop={8}
          disabled={!url}
          onPress={() => {
            if (!url) return;
            track('share', {});
            Share.share({ url });
          }}
          style={styles.headerButton}
        >
          <Icon name="share" filled={false} color={url ? theme.textHigh : theme.textLow} />
        </Pressable>
      ),
    });
  }, [navigation, theme, url]);

  if (query.isPending) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator />
      </View>
    );
  }

  const height = Math.max((width * 9) / 16, 200);

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.content}>
      {source && !failed ? (
        <View style={[styles.player, { height }]}>
          <WebView<object>
            ref={web}
            source={source}
            originWhitelist={['https://*']}
            javaScriptEnabled
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            allowsFullscreenVideo
            allowsPictureInPictureMediaPlayback={false}
            setSupportMultipleWindows={false}
            allowsLinkPreview={false}
            dataDetectorTypes="none"
            scrollEnabled={false}
            style={styles.web}
            onShouldStartLoadWithRequest={(request) => {
              if (!request.isTopFrame || request.url.startsWith(EMBED_ORIGIN) || request.url.startsWith(EMBED_PAGES))
                return true;
              leave(request.url);
              return false;
            }}
            // Links that open a new window, like the YouTube logo (setSupportMultipleWindows only covers Android).
            onOpenWindow={(event) => leave(event.nativeEvent.targetUrl)}
            onMessage={(event) => {
              const message = parseVideoMessage(event.nativeEvent.data);
              if (message?.type === 'playing') {
                // A lock-screen or Control Center play reaches WebKit directly; stop it unless the screen is in view.
                if (AppState.currentState !== 'active' || !visible.current) {
                  pause();
                  return;
                }
                pauseAudio();
                if (!played.current) {
                  played.current = true;
                  track('video_play', {});
                }
              } else if (message?.type === 'error' && PLAYER_ERRORS.includes(message.code)) fail(message.code);
              else if (message?.type === 'unavailable') fail(null);
            }}
            onError={() => fail(null)}
          />
        </View>
      ) : (
        <View style={[styles.player, styles.fallback, { height, backgroundColor: theme.surfaceOne }]}>
          <AppText role="headline" tone="medium">
            This video can't play here.
          </AppText>
          {url ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => openInApp(url)}
              style={({ pressed }) => [styles.openButton, pressed ? { opacity: pressedOpacity } : null]}
            >
              <AppText role="subheadline" emphasized tone="accent">
                Open in YouTube
              </AppText>
            </Pressable>
          ) : null}
        </View>
      )}
      {card ? (
        <View style={styles.details}>
          <MetaLine card={card} />
          {card.title ? (
            <AppText role="title3" tone="high">
              {card.title}
            </AppText>
          ) : null}
          <CardControls card={card} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingBottom: space.xxl },
  player: { width: '100%', backgroundColor: '#000' },
  web: { flex: 1, backgroundColor: '#000' },
  fallback: { alignItems: 'center', justifyContent: 'center', gap: space.s, padding: space.l },
  openButton: { minHeight: tapTarget, justifyContent: 'center', paddingHorizontal: space.m },
  details: { paddingHorizontal: space.l, paddingTop: space.l, gap: space.m },
  headerButton: {
    width: tapTarget,
    height: tapTarget,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -space.s,
  },
});
