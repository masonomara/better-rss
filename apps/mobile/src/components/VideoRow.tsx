import type { ItemCard } from '@better-rss/core/api.ts';
import { formatDuration, spokenDuration } from '@better-rss/core/duration.ts';
import { sizeDelta } from '@better-rss/core/prefs.ts';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useOpenItem } from '../data/open-item.ts';
import { usePrefs } from '../lib/prefs.ts';
import { badgeBackground, fonts, onAccent, radii, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { CardControls } from './CardControls.tsx';
import { CardMenu } from './CardMenu.tsx';
import { MetaLine } from './MetaLine.tsx';

export function VideoRow({ card, onFeedPage }: { card: ItemCard; onFeedPage?: boolean }) {
  const open = useOpenItem();
  const theme = useTheme();
  const delta = sizeDelta(usePrefs());
  const duration = card.duration_s && card.duration_s > 0 ? card.duration_s : null;
  const label = `Video${duration ? `, ${spokenDuration(duration)}` : ''}, ${card.title}`;

  return (
    <CardMenu card={card} onPress={() => open(card)} hint="Opens in browser" label={label} style={[styles.row, { borderColor: theme.border }]}>
      <MetaLine card={card} onFeedPage={onFeedPage} />
      <View style={[styles.frame, { backgroundColor: theme.surfaceOne }]}>
        {card.image_url ? <Image source={{ uri: card.image_url }} style={styles.thumb} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
        {duration ? (
          <View style={styles.badge}>
            <Text style={styles.badgeLabel}>{formatDuration(duration)}</Text>
          </View>
        ) : null}
      </View>
      {card.title ? (
        <Text style={[styles.title, { color: theme.textHigh, fontSize: 14 + delta, lineHeight: 18 + delta * 1.25 }]} numberOfLines={2}>
          {card.title}
        </Text>
      ) : null}
      <CardControls card={card} />
    </CardMenu>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: space.l, paddingTop: space.l, borderBottomWidth: StyleSheet.hairlineWidth },
  frame: { width: '100%', aspectRatio: 16 / 9, borderRadius: radii.card, overflow: 'hidden', marginTop: space.m },
  thumb: { width: '100%', height: '100%' },
  badge: { position: 'absolute', right: space.s, bottom: space.s, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: badgeBackground },
  badgeLabel: { color: onAccent, fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  title: { fontFamily: fonts.title, fontWeight: '600', marginTop: 12, marginBottom: 6 },
});
