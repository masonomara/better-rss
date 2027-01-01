import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppText } from '../components/AppText.tsx';
import { Artwork } from '../components/Artwork.tsx';
import { Icon } from '../components/Icon.tsx';
import { Scrubber } from '../components/Scrubber.tsx';
import { SkipButton } from '../components/SkipButton.tsx';
import { usePlayback } from '../data/playback.ts';
import { track } from '../lib/analytics.ts';
import { cycleRate, seekBy, seekTo, toggle, usePlayer } from '../lib/player.ts';
import type { RootStackParams } from '../navigation.tsx';
import { accent, onAccent, pressedOpacity, radii, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

const PLAY_SIZE = 72;
const MAX_ARTWORK = 320;

export function PlayerScreen({ navigation }: NativeStackScreenProps<RootStackParams, 'Player'>) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { card, status, rate, loaded } = usePlayer();
  const saved = usePlayback().data?.[card?.id ?? -1]?.position_s;

  useEffect(() => track('player_open', {}), []);

  if (!card) return <View style={[styles.screen, { backgroundColor: theme.background }]} />;

  const duration = status.duration > 0 ? status.duration : (card.duration_s ?? 0);
  const playing = loaded && status.playing;
  const artwork = Math.min(MAX_ARTWORK, width - space.xxl * 2);
  const openFeed = () => {
    navigation.goBack();
    navigation.navigate('FeedPage', { feedId: card.feed_id });
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={styles.artwork}>
        <Artwork card={card} size={artwork} radius={radii.card} />
      </View>
      <AppText role="title3" emphasized numberOfLines={3} style={styles.center}>
        {card.title}
      </AppText>
      <Pressable
        accessibilityRole="link"
        onPress={openFeed}
        style={({ pressed }) => [styles.feed, pressed ? { opacity: pressedOpacity } : null]}
      >
        <AppText role="subheadline" tone="accent" numberOfLines={1} style={styles.center}>
          {card.feed_title}
        </AppText>
      </Pressable>
      <Scrubber position={status.position} duration={duration} onSeek={seekTo} />
      <View style={styles.controls}>
        <SkipButton seconds={-15} size={32} onPress={() => seekBy(-15)} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause' : 'Play'}
          onPress={() => {
            const resumed = toggle(saved);
            if (resumed !== null) track('episode_play', { source: 'player', resumed });
          }}
          style={({ pressed }) => [styles.play, pressed ? { opacity: pressedOpacity } : null]}
        >
          <Icon name={playing ? 'pause' : 'play'} filled color={onAccent} size={30} />
        </Pressable>
        <SkipButton seconds={30} size={32} onPress={() => seekBy(30)} />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Playback speed"
        accessibilityValue={{ text: `${rate}×` }}
        onPress={cycleRate}
        style={({ pressed }) => [
          styles.speed,
          { borderColor: theme.border },
          pressed ? { opacity: pressedOpacity } : null,
        ]}
      >
        <AppText role="subheadline" emphasized tabular>
          {`${rate}×`}
        </AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: space.xxl, paddingTop: space.xxl, gap: space.m },
  artwork: { alignItems: 'center', marginBottom: space.m },
  center: { textAlign: 'center' },
  feed: { minHeight: tapTarget, justifyContent: 'center', marginTop: -space.s },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xl },
  play: {
    width: PLAY_SIZE,
    height: PLAY_SIZE,
    borderRadius: PLAY_SIZE / 2,
    backgroundColor: accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speed: {
    alignSelf: 'center',
    minWidth: tapTarget + space.l,
    minHeight: tapTarget,
    paddingHorizontal: space.m,
    borderRadius: tapTarget / 2,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
