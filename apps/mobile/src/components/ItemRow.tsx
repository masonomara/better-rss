import type { ItemCard } from '@better-rss/core/api.ts';
import { sizeDelta } from '@better-rss/core/prefs.ts';
import { Image, StyleSheet, Text, View } from 'react-native';
import { openTarget, useOpenItem } from '../data/open-item.ts';
import { usePrefs } from '../lib/prefs.ts';
import { fonts, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { CardControls } from './CardControls.tsx';
import { CardMenu } from './CardMenu.tsx';
import { Icon } from './Icon.tsx';
import { MetaLine } from './MetaLine.tsx';

const hints = { reader: 'Opens in reader', browser: 'Opens in browser' } as const;

export function ItemRow({ card, onFeedPage }: { card: ItemCard; onFeedPage?: boolean }) {
  const open = useOpenItem();
  const theme = useTheme();
  const delta = sizeDelta(usePrefs());
  const target = openTarget(card);

  return (
    <CardMenu card={card} onPress={() => open(card)} hint={target ? hints[target] : undefined} style={[styles.row, { borderColor: theme.border }]}>
      <View style={styles.metaRow}>
        <MetaLine card={card} onFeedPage={onFeedPage} />
        <View style={styles.grow} />
        {target ? <Icon name={target === 'reader' ? 'reader' : 'external'} filled={false} color={theme.textLow} size={14} /> : null}
      </View>
      {card.title ? (
        <Text style={[styles.title, { color: theme.textHigh, fontSize: 14 + delta, lineHeight: 18 + delta * 1.25 }]} numberOfLines={3}>
          {card.title}
        </Text>
      ) : null}
      {card.summary ? (
        <Text style={[styles.summary, { color: theme.textMedium, fontSize: 14 + delta, lineHeight: 18 + delta * 1.25 }]} numberOfLines={2}>
          {card.summary}
        </Text>
      ) : null}
      {card.image_url ? <Image source={{ uri: card.image_url }} style={[styles.image, { backgroundColor: theme.surfaceOne }]} /> : null}
      <CardControls card={card} />
    </CardMenu>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: space.l, paddingTop: space.l, borderBottomWidth: StyleSheet.hairlineWidth },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  grow: { flex: 1 },
  title: { fontFamily: fonts.title, fontWeight: '600', marginTop: 12 },
  summary: { marginTop: 6, marginBottom: 12 },
  image: { aspectRatio: 2 / 1, borderRadius: 10 },
});
