import type { FeedCard } from '@better-rss/core/api.ts';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { fonts, placeholderColor, placeholderInk } from '../theme/tokens.ts';

export function FeedImage({ feed, size }: { feed: Pick<FeedCard, 'title' | 'image_url'>; size: number }) {
  const box = { width: size, height: size, borderRadius: size * 0.5 };
  const [failed, setFailed] = useState<string | null>(null);
  if (feed.image_url && failed !== feed.image_url) {
    return <Image accessibilityIgnoresInvertColors source={{ uri: feed.image_url }} style={box} onError={() => setFailed(feed.image_url)} />;
  }
  return (
    <View style={[styles.center, box, { backgroundColor: placeholderColor(feed.title) }]}>
      <Text style={[styles.letter, { fontSize: size * 0.42 }]}>{feed.title.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  letter: { fontFamily: fonts.title, fontWeight: '600', color: placeholderInk },
});
