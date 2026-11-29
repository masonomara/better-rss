import { readerDate, readerHtml, type ReaderStyle } from '@better-rss/core/reader-html.ts';
import { FONTS, LETTER_SPACING_EM, LINE_HEIGHT } from '@better-rss/core/prefs.ts';
import { READER_MIN_WORDS } from '@better-rss/core/reader-source.ts';
import { wordCount } from '@better-rss/core/text.ts';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { ActivityIndicator, Pressable, Share, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { Icon } from '../components/Icon.tsx';
import { useArticle } from '../data/article.ts';
import { useReader } from '../data/reader.ts';
import { track } from '../lib/analytics.ts';
import { usePrefs } from '../lib/prefs.ts';
import { openInApp } from '../lib/safari.ts';
import type { RootStackParams } from '../navigation.tsx';
import { accent, space, tapTarget } from '../theme/tokens.ts';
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

  const feedHtml = item?.content_html ?? '';
  const feedReady = item !== null && item !== undefined && wordCount(feedHtml) >= READER_MIN_WORDS;
  const result = article.data;

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Text appearance"
            hitSlop={8}
            onPress={() => navigation.navigate('Appearance')}
            style={styles.button}
          >
            <Icon name="aa" filled={false} color={theme.textHigh} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Share"
            hitSlop={8}
            disabled={!item?.url}
            onPress={() => {
              if (!item?.url) return;
              track('share', {});
              Share.share({ url: item.url });
            }}
            style={styles.button}
          >
            <Icon name="share" filled={false} color={item?.url ? theme.textHigh : theme.textLow} />
          </Pressable>
        </View>
      ),
    });
  }, [navigation, theme, item?.url]);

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
    if (!result || result.source !== 'browser' || !item?.url || handedOff.current) return;
    handedOff.current = true;
    const url = item.url;
    navigation.goBack();
    openInApp(url);
  }, [result, item?.url, navigation]);

  const html = result && result.source !== 'browser' ? result.html : feedReady ? feedHtml : null;

  if (!item || html === null) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator />
      </View>
    );
  }

  const font = FONTS[prefs.font];
  const style: ReaderStyle = {
    background: theme.background,
    text: theme.textHigh,
    secondary: theme.textMedium,
    link: accent,
    titleFont: font.css,
    bodyFont: font.css,
    size: prefs.text_size,
    lineHeight: LINE_HEIGHT[prefs.line_spacing],
    letterSpacingEm: LETTER_SPACING_EM[prefs.letter_spacing],
  };

  const document = readerHtml(
    {
      title: item.title,
      publication: item.feed_title,
      author: item.author,
      date: readerDate(
        item.published_at ? new Date(item.published_at) : null,
        new Date(item.first_seen_at),
        (date) => date.toLocaleDateString(),
      ),
      url: item.url,
      html,
      image: result?.offline ? result.image : null,
    },
    style,
  );

  return (
    <WebView
      source={{ html: document, baseUrl: 'about:blank' }}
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
  actions: { flexDirection: 'row' },
  button: { width: tapTarget, height: tapTarget, alignItems: 'center', justifyContent: 'center', marginRight: -space.s },
});
