import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { AppText } from '../components/AppText.tsx';
import { HeaderButton, ShareButton } from '../components/HeaderButton.tsx';
import { useArticle } from '../data/article.ts';
import { useReader } from '../data/reader.ts';
import { track } from '../lib/analytics.ts';
import { usePrefs } from '../lib/prefs.ts';
import { readingStyle } from '../lib/prefs-model.ts';
import { type ReaderStyle, readerDate, readerHtml } from '../lib/reader-html.ts';
import { readerBody } from '../lib/reader-source.ts';
import { openInApp } from '../lib/safari.ts';
import type { RootStackParams } from '../navigation.tsx';
import { accent, dimWhenPressed, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

export function ReaderScreen({ route, navigation }: NativeStackScreenProps<RootStackParams, 'Reader'>) {
  const { itemId } = route.params;
  const theme = useTheme();
  const prefs = usePrefs();
  const reader = useReader(itemId);
  const article = useArticle(itemId);
  const item = reader.data;
  const tracked = useRef(false);
  const handedOff = useRef(false);

  const result = article.data;
  const body = readerBody(result, article.isError, item?.content_html);
  const bodyHtml = typeof body === 'object' ? body.html : null;
  const offlineImage = result?.offline ? result.image : null;
  const reading = useMemo(() => readingStyle(prefs), [prefs]);

  const document = useMemo(() => {
    if (!item || bodyHtml === null) return null;
    const style: ReaderStyle = {
      background: theme.background,
      text: theme.textHigh,
      secondary: theme.textMedium,
      link: accent,
      titleFont: reading.font.css,
      bodyFont: reading.font.css,
      size: reading.size,
      lineHeight: reading.lineHeight,
      letterSpacingEm: reading.letterSpacingEm,
      wordSpacingEm: reading.wordSpacingEm,
      marginPx: reading.marginPx,
      bold: reading.bold,
      justify: reading.justify,
    };
    return readerHtml(
      {
        title: item.title,
        publication: item.feed_title,
        author: item.author,
        date: readerDate(item.published_at ? new Date(item.published_at) : null, new Date(item.first_seen_at), (date) =>
          date.toLocaleDateString(),
        ),
        url: item.url,
        html: bodyHtml,
        image: offlineImage,
      },
      style,
    );
  }, [item, bodyHtml, offlineImage, theme.background, theme.textHigh, theme.textMedium, reading]);

  const webViewSource = useMemo(
    () => (document !== null ? { html: document, baseUrl: 'about:blank' } : null),
    [document],
  );

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View style={styles.actions}>
          <HeaderButton icon="aa" label="Text appearance" onPress={() => navigation.navigate('Appearance')} />
          <ShareButton url={item?.url} />
        </View>
      ),
    });
  }, [navigation, item?.url]);

  useEffect(() => {
    if (!result || !item || tracked.current) return;
    tracked.current = true;
    if (result.source === 'browser') {
      track('article_open', { mode: 'browser', source: 'browser', extract_score: null });
      return;
    }
    const source = result.offline ? 'offline' : result.source;
    track('article_open', { mode: 'reader', source, extract_score: result.score });
    if (result.offline) track('offline_open', {});
  }, [result, item]);

  useEffect(() => {
    if (body !== 'browser' || !item?.url || handedOff.current) return;
    handedOff.current = true;
    const url = item.url;
    navigation.goBack();
    openInApp(url);
  }, [body, item?.url, navigation]);

  if (reader.isError || (reader.isSuccess && !item) || (reader.isSuccess && body === 'browser' && !item?.url)) {
    return (
      <View style={[styles.center, styles.fallback, { backgroundColor: theme.background }]}>
        <AppText role="headline" tone="medium">
          Couldn't load article
        </AppText>
        {item?.url ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => openInApp(item.url!)}
            style={dimWhenPressed(styles.openButton)}
          >
            <AppText role="subheadline" emphasized tone="accent">
              Open in browser
            </AppText>
          </Pressable>
        ) : null}
      </View>
    );
  }

  if (!item || !webViewSource) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <WebView
      source={webViewSource}
      originWhitelist={['*']}
      javaScriptEnabled={false}
      allowFileAccess={false}
      allowsLinkPreview={false}
      dataDetectorTypes="none"
      style={{ backgroundColor: theme.background }}
      onShouldStartLoadWithRequest={(request) => {
        if (request.url === 'about:blank') return true;
        if (!request.isTopFrame) return false;
        if (request.url === item.url) track('reader_to_browser', {});
        openInApp(request.url);
        return false;
      }}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  fallback: { gap: space.m, padding: space.l },
  openButton: { minHeight: tapTarget, justifyContent: 'center', paddingHorizontal: space.m },
  actions: { flexDirection: 'row' },
});
