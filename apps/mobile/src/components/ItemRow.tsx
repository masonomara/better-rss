import { relativeAge } from '@better-rss/core/relative-age.ts';
import type { ItemCard } from '@better-rss/core/api.ts';
import { useNavigation } from '@react-navigation/native';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { openTarget, useOpenItem } from '../data/open-item.ts';
import { sizeDelta } from '@better-rss/core/prefs.ts';
import { usePrefs } from '../lib/prefs.ts';
import { fonts, pressedOpacity, radii, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { showCardActions } from './card-actions.ts';
import { CardControls } from './CardControls.tsx';
import { FeedImage } from './FeedImage.tsx';
import { Icon } from './Icon.tsx';

const hints = { reader: 'Opens in reader', browser: 'Opens in browser' } as const;

export function ItemRow({ card, onFeedPage }: { card: ItemCard; onFeedPage?: boolean }) {
  const open = useOpenItem();
  const theme = useTheme();
  const delta = sizeDelta(usePrefs());
  const navigation = useNavigation();
  const age = relativeAge(new Date(card.sort_at), new Date());
  const target = openTarget(card);

  return (
    <Pressable
      onPress={() => open(card)}
      onLongPress={() => showCardActions(card, navigation)}
      accessibilityHint={target ? hints[target] : undefined}
      style={({ pressed }) => [styles.row, { borderColor: theme.border }, pressed ? { backgroundColor: theme.surfaceOne } : null]}
    >
      <View style={styles.metaRow}>
        {onFeedPage ? (
          <Text style={[styles.meta, styles.grow, { color: theme.textMedium }]} numberOfLines={1}>
            {age}
          </Text>
        ) : (
          <>
            <Pressable
              accessibilityRole="link"
              accessibilityHint="Opens the feed"
              hitSlop={{ top: 12, bottom: 12 }}
              onPress={() => navigation.navigate('FeedPage', { feedId: card.feed_id })}
              style={({ pressed }) => [styles.publication, pressed ? { opacity: pressedOpacity } : null]}
            >
                <FeedImage feed={{ title: card.feed_title, image_url: card.feed_image_url }} size={34} />
                <View style={styles.publicationInfo}>
              <Text style={[styles.meta, styles.publicationName, { color: theme.textMedium }]} numberOfLines={1}>
                {card.feed_title} ›
              </Text>
                  <Text style={[styles.age, styles.grow, { color: theme.textLow }]}>{`${age}`}</Text>
                </View>
            </Pressable>
          </>
        )}
        {target ? <Icon name={target === 'reader' ? 'reader' : 'external'} filled={false} color={theme.textLow} size={14} /> : null}
      </View>
      {card.title ? (
        <Text
          style={[styles.title, { color: theme.textHigh, fontSize: 20 + delta, lineHeight: 26 + delta * 1.2 }]}
          numberOfLines={3}
        >
          {card.title}
        </Text>
      ) : null}
      {card.summary ? (
        <Text
          style={[styles.summary, { color: theme.textMedium, fontSize: 15 + delta, lineHeight: 21 + delta * 1.3 }]}
          numberOfLines={2}
        >
          {card.summary}
        </Text>
      ) : null}
      {card.image_url ? <Image source={{ uri: card.image_url }} style={[styles.image, { backgroundColor: theme.surfaceOne }]} /> : null}
      <CardControls card={card} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: space.l, paddingTop: space.l, borderBottomWidth: StyleSheet.hairlineWidth },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  grow: { flex: 1 },
  publication: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: space.s },
  publicationName: { flexShrink: 1 },
  publicationInfo: {flexDirection: 'column', flexShrink: 1,},
  meta: { fontSize: 12, lineHeight: 15, flexShrink: 1, fontWeight: 600, },
  age: { fontSize: 12, lineHeight: 15, flexShrink: 1  },
  title: { fontFamily: fonts.title, fontSize: 14, lineHeight: 18, fontWeight: '600', marginTop: 12, },
  summary: { fontSize: 14, lineHeight: 18, marginTop: 6, marginBottom: 12},
  image: { aspectRatio: 2 / 1, borderRadius: 10 },
});
