import { relativeAge } from '@better-rss/core/relative-age.ts';
import type { ItemCard } from '@better-rss/core/api.ts';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { openTarget, useOpenItem } from '../data/open-item.ts';
import { fonts, radii, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Icon } from './Icon.tsx';
import { SaveButtons } from './SaveButtons.tsx';

const hints = { reader: 'Opens in reader', browser: 'Opens in browser' } as const;

export function ItemRow({ card }: { card: ItemCard }) {
  const open = useOpenItem();
  const theme = useTheme();
  const age = card.published_at ? relativeAge(new Date(card.published_at), new Date()) : null;
  const target = openTarget(card);

  return (
    <Pressable
      onPress={() => open(card)}
      accessibilityHint={target ? hints[target] : undefined}
      style={({ pressed }) => [styles.row, { borderColor: theme.border }, pressed ? { backgroundColor: theme.surfaceOne } : null]}
    >
      <View style={styles.metaRow}>
        <Text style={[styles.meta, { color: theme.textMedium }]} numberOfLines={1}>
          {age ? `${card.feed_title} · ${age}` : card.feed_title}
        </Text>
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
      <SaveButtons card={card} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: space.l, paddingTop: space.l, borderBottomWidth: StyleSheet.hairlineWidth },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  meta: { flex: 1, fontSize: 13 },
  title: { fontFamily: fonts.title, fontSize: 20, fontWeight: '600', letterSpacing: -0.2, marginTop: space.xs },
  summary: { fontSize: 15, lineHeight: 21, marginTop: space.s },
  image: { height: 180, borderRadius: radii.card, marginTop: space.m },
});
