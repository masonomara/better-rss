import { readerHtml } from '@better-rss/core/reader-html.ts';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ActivityIndicator, StyleSheet, useColorScheme, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useReader } from '../data/reader.ts';
import { track } from '../lib/analytics.ts';
import { openInApp } from '../lib/safari.ts';
import type { RootStackParams } from '../navigation.tsx';
import * as tokens from '../theme/tokens.ts';

export function ReaderScreen({ route }: NativeStackScreenProps<RootStackParams, 'Reader'>) {
  const reader = useReader(route.params.itemId);
  const theme = tokens.themeFor(useColorScheme() === 'dark');
  const item = reader.data;

  if (!item) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator />
      </View>
    );
  }

  const html = readerHtml(
    {
      title: item.title,
      publication: item.feed_title,
      author: item.author,
      date: item.published_at ? new Date(item.published_at).toLocaleDateString() : null,
      url: item.url,
      html: item.content_html ?? '',
      image: null,
    },
    {
      background: theme.background,
      text: theme.textHigh,
      secondary: theme.textMedium,
      link: tokens.accent,
      titleFont: 'Georgia, serif',
      bodyFont: '-apple-system, system-ui',
      size: tokens.type.baseSize,
      lineHeight: 1.55,
      letterSpacingEm: 0,
    },
  );

  return (
    <WebView
      source={{ html, baseUrl: 'about:blank' }}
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
});
