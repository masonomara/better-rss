import { useNavigation } from '@react-navigation/native';
import { createContext } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePlayback } from '../data/playback.ts';
import { track } from '../lib/analytics.ts';
import { seekBy, toggle, usePlayerSelect } from '../lib/player.ts';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';
import { Artwork } from './Artwork.tsx';
import { Icon } from './Icon.tsx';
import { SkipButton } from './SkipButton.tsx';

/** The route that shows the mini player: 'Tabs' means TabBar shows it, anything else means the root column does. */
export const BarHostContext = createContext<string | undefined>('Tabs');

/** The mini player. Renders nothing until an episode has been played. */
export function PlayerBar({ bottomInset = false }: { bottomInset?: boolean }) {
  const navigation = useNavigation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const card = usePlayerSelect((player) => player.card);
  const playing = usePlayerSelect((player) => player.loaded && player.status.playing);
  const saved = usePlayback().data?.[card?.id ?? -1]?.position_s;
  if (!card) return null;

  return (
    <View style={[styles.bar, { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: bottomInset ? insets.bottom : 0 }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={card.title}
        onPress={() => navigation.navigate('Player')}
        style={({ pressed }) => [styles.open, pressed ? { opacity: pressedOpacity } : null]}
      >
        <Artwork card={card} size={36} radius={6} />
        <AppText role="subheadline" emphasized numberOfLines={1} style={styles.title}>
          {card.title}
        </AppText>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Pause' : 'Play'}
        onPress={() => {
          const resumed = toggle(saved);
          if (resumed !== null) track('episode_play', { source: 'bar', resumed });
        }}
        style={({ pressed }) => [styles.button, pressed ? { opacity: pressedOpacity } : null]}
      >
        <Icon name={playing ? 'pause' : 'play'} filled color={theme.textHigh} size={22} />
      </Pressable>
      <SkipButton seconds={30} size={24} onPress={() => seekBy(30)} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, paddingLeft: space.l, paddingRight: space.s },
  open: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: tapTarget + space.s },
  title: { flex: 1 },
  button: { width: tapTarget, height: tapTarget, alignItems: 'center', justifyContent: 'center' },
});
