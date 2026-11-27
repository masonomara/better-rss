import { relativeAge } from '@better-rss/core/relative-age.ts';
import type { ItemCard } from '@better-rss/core/api.ts';
import { useNavigation } from '@react-navigation/native';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { openTarget, useOpenItem } from '../data/open-item.ts';
import { fonts, pressedOpacity, radii, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { showCardActions } from './card-actions.ts';
import { CardControls } from './CardControls.tsx';
import { Icon } from './Icon.tsx';

const hints = { reader: 'Opens in reader', browser: 'Opens in browser' } as const;

export function ItemRow({ card, onFeedPage }: { card: ItemCard; onFeedPage?: boolean }) {
  const open = useOpenItem();
  const theme = useTheme();
  const navigation = useNavigation();
  const age = card.published_at ? relativeAge(new Date(card.published_at), new Date()) : null;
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
            {age ?? ''}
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
              <Text style={[styles.meta, { color: theme.textMedium }]} numberOfLines={1}>
                {card.feed_title} ›
              </Text>
            </Pressable>
            <Text style={[styles.age, styles.grow, { color: theme.textLow }]}>{age ? `· ${age}` : ''}</Text>
          </>
        )}
        {target ? <Icon name={target === 'reader' ? 'reader' : 'external'} filled={false} color={theme.textLow} size={14} /> : null}
      </View>
      {card.title ? (
        <Text style={[styles.title, { color: theme.textHigh }]} numberOfLines={3}>
          {card.title}
        </Text>
      ) : null}
      {card.summary ? (
        <Text style={[styles.summary, { color: theme.textMedium }]} numberOfLines={2}>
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
  publication: { flexShrink: 1 },
  meta: { fontSize: 13 },
  age: { fontSize: 13 },
  title: { fontFamily: fonts.title, fontSize: 20, fontWeight: '600', letterSpacing: -0.2, marginTop: space.xs },
  summary: { fontSize: 15, lineHeight: 21, marginTop: space.s },
  image: { height: 180, borderRadius: radii.card, marginTop: space.m },
});
