import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { FeedCard } from '../lib/api.ts';
import { placeholderColor, placeholderInk } from '../theme/tokens.ts';
import { clampLegibleSize } from '../theme/typography-spec.ts';

export function FeedImage({ feed, size }: { feed: Pick<FeedCard, 'title' | 'image_url'>; size: number }) {
  const box = { width: size, height: size, borderRadius: size * 0.5 };
  const [failed, setFailed] = useState<string | null>(null);
  if (feed.image_url && failed !== feed.image_url) {
    return (
      <Image
        accessibilityIgnoresInvertColors
        source={{ uri: feed.image_url }}
        style={box}
        onError={() => setFailed(feed.image_url)}
      />
    );
  }
  const fontSize = clampLegibleSize(size * 0.42);
  return (
    <View style={[styles.center, box, { backgroundColor: placeholderColor(feed.title) }]}>
      <Text allowFontScaling={false} style={[styles.letter, { fontSize, lineHeight: Math.round(fontSize * 1.15) }]}>
        {feed.title.slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  letter: { fontWeight: '600', color: placeholderInk },
});
