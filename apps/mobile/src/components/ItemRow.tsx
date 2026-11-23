import { relativeAge } from '@better-rss/core/relative-age.ts';
import type { ItemCard } from '@better-rss/core/api.ts';
import { Image, Pressable, StyleSheet, Text } from 'react-native';
import { useOpenItem } from '../data/open-item.ts';
import { fonts, radii, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { SaveButtons } from './SaveButtons.tsx';

export function ItemRow({ card }: { card: ItemCard }) {
  const open = useOpenItem();
  const theme = useTheme();
  const age = relativeAge(new Date(card.sort_at), new Date());

  return (
    <Pressable onPress={() => open(card)} style={[styles.row, { borderColor: theme.border }]}>
      <Text style={[styles.meta, { color: theme.textMedium }]} numberOfLines={1}>
        {card.feed_title} · {age}
      </Text>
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
  meta: { fontSize: 13 },
  title: { fontFamily: fonts.title, fontSize: 20, fontWeight: '600', letterSpacing: -0.2, marginTop: space.xs },
  summary: { fontSize: 15, lineHeight: 21, marginTop: space.s },
  image: { height: 180, borderRadius: radii.card, marginTop: space.m },
});
