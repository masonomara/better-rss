import { Image, StyleSheet, Text, View } from 'react-native';
import { openTarget, useOpenItem } from '../data/open-item.ts';
import type { ItemCard } from '../lib/api.ts';
import { formatDuration, spokenDuration } from '../lib/duration.ts';
import { usePrefs } from '../lib/prefs.ts';
import { cardTitleStyle } from '../lib/prefs-model.ts';
import { badgeBackground, radii, space } from '../theme/tokens.ts';
import { dynamicTypeRamp } from '../theme/typography.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';
import { CardControls } from './CardControls.tsx';
import { CardMenu } from './CardMenu.tsx';
import { MetaLine } from './MetaLine.tsx';

export function VideoRow({ card, onFeedPage }: { card: ItemCard; onFeedPage?: boolean }) {
  const open = useOpenItem();
  const theme = useTheme();
  const titleStyle = cardTitleStyle(usePrefs());
  const duration = card.duration_s && card.duration_s > 0 ? card.duration_s : null;
  const label = `Video${duration ? `, ${spokenDuration(duration)}` : ''}, ${card.title}`;

  return (
    <CardMenu
      card={card}
      onPress={() => open(card)}
      hint={openTarget(card) === 'video' ? 'Plays video' : 'Opens in browser'}
      label={label}
      style={[styles.row, { borderColor: theme.border }]}
    >
      <MetaLine card={card} onFeedPage={onFeedPage} />
      <View style={[styles.frame, { backgroundColor: theme.surfaceOne }]}>
        {card.image_url ? (
          <Image
            source={{ uri: card.image_url }}
            style={styles.thumb}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
          />
        ) : null}
        {duration ? (
          <View style={styles.badge}>
            <AppText role="caption1" emphasized tabular chrome tone="onAccent">
              {formatDuration(duration)}
            </AppText>
          </View>
        ) : null}
      </View>
      {card.title ? (
        <Text
          dynamicTypeRamp={dynamicTypeRamp('headline')}
          style={[styles.title, titleStyle, { color: theme.textHigh }]}
          numberOfLines={2}
        >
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
  badge: {
    position: 'absolute',
    right: space.s,
    bottom: space.s,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: badgeBackground,
  },
  title: { marginTop: 12, marginBottom: 6 },
});
