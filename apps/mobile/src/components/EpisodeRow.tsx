import { useNavigation } from '@react-navigation/native';
import { Pressable, StyleSheet, View } from 'react-native';
import { usePlayback } from '../data/podcast-position.ts';
import { track } from '../lib/analytics.ts';
import type { ItemCard } from '../lib/api.ts';
import { lengthOf, playEpisode, toggle, usePlayerSelect } from '../lib/player.ts';
import { episodeLabel, isPlayed } from '../lib/podcast-rules.ts';
import { accent, dimWhenPressed, onAccent, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';
import { CardControls } from './CardControls.tsx';
import { CardMenu } from './CardMenu.tsx';
import { CardTitle } from './CardTitle.tsx';
import { Icon } from './Icon.tsx';
import { MetaLine } from './MetaLine.tsx';

export function EpisodeRow({ card, onFeedPage }: { card: ItemCard; onFeedPage?: boolean }) {
  const navigation = useNavigation();
  const theme = useTheme();
  const saved = usePlayback().data?.[card.id]?.position_s;
  // Only the loaded episode's row sees live status; every other row gets null and skips the ticks.
  const live = usePlayerSelect((player) => (player.loaded && player.card?.id === card.id ? player.status : null));
  const current = usePlayerSelect((player) => player.card?.id === card.id);

  const position = live?.position ?? saved ?? 0;
  const known = usePlayerSelect((player) => lengthOf(card, player.durations));
  const duration = live && live.duration > 0 ? live.duration : known;
  const label = live?.error ? "Can't play" : episodeLabel(position, duration);
  const spokenLabel = live?.error ? label : episodeLabel(position, duration, true);
  const progress = duration && position > 0 && !isPlayed(position, duration) ? Math.min(1, position / duration) : 0;
  const playing = live?.playing ?? false;

  const play = () => {
    const resumed = playEpisode(card, saved);
    track('episode_play', { source: 'row', resumed });
  };
  const onButton = () => (live && !live.error ? toggle() : play());
  const onRow = () => (current ? navigation.navigate('Player') : play());

  return (
    <CardMenu
      card={card}
      onPress={onRow}
      label={['Episode', spokenLabel, card.title].filter(Boolean).join(', ')}
      extraActions={[{ name: 'play', label: playing ? 'Pause' : 'Play', run: onButton }]}
    >
      <MetaLine card={card} onFeedPage={onFeedPage} />
      <CardTitle title={card.title} lines={2} />
      <View style={styles.controls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause' : 'Play'}
          accessibilityValue={spokenLabel ? { text: spokenLabel } : undefined}
          onPress={onButton}
          style={dimWhenPressed(styles.play)}
        >
          <Icon name={playing ? 'pause' : 'play'} filled color={onAccent} size={18} />
        </Pressable>
        <AppText
          role="footnote"
          emphasized
          tabular
          tone="medium"
          numberOfLines={1}
          style={styles.label}
          importantForAccessibility="no"
          accessibilityElementsHidden
        >
          {label}
        </AppText>
        <CardControls card={card} />
      </View>
      <View style={[styles.track, { backgroundColor: progress > 0 ? theme.border : 'transparent' }]}>
        <View style={[styles.fill, { width: `${progress * 100}%` }]} />
      </View>
    </CardMenu>
  );
}

const styles = StyleSheet.create({
  controls: { flexDirection: 'row', alignItems: 'center', gap: space.m, marginTop: space.s },
  play: {
    width: tapTarget,
    height: tapTarget,
    borderRadius: tapTarget / 2,
    backgroundColor: accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { flex: 1 },
  track: { height: 2, borderRadius: 1, marginBottom: space.s, overflow: 'hidden' },
  fill: { height: 2, backgroundColor: accent },
});
