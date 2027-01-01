import { Image, StyleSheet, Text, View } from 'react-native';
import { openTarget, useOpenItem } from '../data/open-item.ts';
import type { ItemCard } from '../lib/api.ts';
import { usePrefs } from '../lib/prefs.ts';
import { cardSummaryStyle, cardTitleStyle } from '../lib/prefs-model.ts';
import { space } from '../theme/tokens.ts';
import { dynamicTypeRamp } from '../theme/typography.ts';
import { useTheme } from '../theme/useTheme.ts';
import { CardControls } from './CardControls.tsx';
import { CardMenu } from './CardMenu.tsx';
import { Icon } from './Icon.tsx';
import { MetaLine } from './MetaLine.tsx';

const hints = { reader: 'Opens in reader', video: 'Plays video', browser: 'Opens in browser' } as const;

export function ItemRow({ card, onFeedPage }: { card: ItemCard; onFeedPage?: boolean }) {
  const open = useOpenItem();
  const theme = useTheme();
  const prefs = usePrefs();
  const titleStyle = cardTitleStyle(prefs);
  const summaryStyle = cardSummaryStyle(prefs);
  const target = openTarget(card);

  return (
    <CardMenu
      card={card}
      onPress={() => open(card)}
      hint={target ? hints[target] : undefined}
      style={[styles.row, { borderColor: theme.border }]}
    >
      <View style={styles.metaRow}>
        <MetaLine card={card} onFeedPage={onFeedPage} />
        <View style={styles.grow} />
        {target ? (
          <Icon name={target === 'reader' ? 'reader' : 'external'} filled={false} color={theme.textLow} size={14} />
        ) : null}
      </View>
      {card.title ? (
        <Text
          dynamicTypeRamp={dynamicTypeRamp('headline')}
          style={[styles.title, titleStyle, { color: theme.textHigh }]}
          numberOfLines={3}
        >
          {card.title}
        </Text>
      ) : null}
      {card.summary ? (
        <Text
          dynamicTypeRamp={dynamicTypeRamp('subheadline')}
          style={[styles.summary, summaryStyle, { color: theme.textMedium }]}
          numberOfLines={2}
        >
          {card.summary}
        </Text>
      ) : null}
      {card.image_url ? (
        <Image source={{ uri: card.image_url }} style={[styles.image, { backgroundColor: theme.surfaceOne }]} />
      ) : null}
      <CardControls card={card} />
    </CardMenu>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: space.l, paddingTop: space.l, borderBottomWidth: StyleSheet.hairlineWidth },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  grow: { flex: 1 },
  title: { marginTop: 12 },
  summary: { marginTop: 6, marginBottom: 12 },
  image: { aspectRatio: 2 / 1, borderRadius: 10 },
});
