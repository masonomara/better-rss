import { useState } from 'react';
import { type GestureResponderEvent, StyleSheet, View } from 'react-native';
import { fractionToSeconds, remaining, stepTo } from '../lib/podcast-rules.ts';
import { formatDuration, spokenDuration } from '../lib/time-format.ts';
import { accent, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';

const STEP_S = 15;

/** A seek bar built on the responder system: drag shows a local position, release seeks. */
export function Scrubber({
  position,
  duration,
  onSeek,
}: {
  position: number;
  duration: number;
  onSeek: (seconds: number) => void;
}) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const shown = Math.min(drag ?? position, duration || Infinity);
  const fraction = duration > 0 ? shown / duration : 0;
  const at = (event: GestureResponderEvent) =>
    fractionToSeconds(width > 0 ? event.nativeEvent.locationX / width : 0, duration);
  const step = (delta: number) => onSeek(stepTo(position, delta, duration));

  return (
    <View>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Position"
        accessibilityValue={{ text: `${spokenDuration(Math.floor(shown))} of ${spokenDuration(Math.floor(duration))}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) => step(nativeEvent.actionName === 'increment' ? STEP_S : -STEP_S)}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => duration > 0}
        onMoveShouldSetResponder={() => duration > 0}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => setDrag(at(event))}
        onResponderMove={(event) => setDrag(at(event))}
        onResponderRelease={(event) => {
          setDrag(null);
          onSeek(at(event));
        }}
        onResponderTerminate={() => setDrag(null)}
        style={styles.hit}
      >
        <View pointerEvents="none" style={[styles.track, { backgroundColor: theme.border }]}>
          <View style={[styles.fill, { width: `${fraction * 100}%` }]} />
        </View>
        <View
          pointerEvents="none"
          style={[styles.thumb, { left: fraction * width - 6, transform: [{ scale: drag === null ? 1 : 1.5 }] }]}
        />
      </View>
      <View style={styles.labels} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <AppText role="caption1" tabular tone="low">
          {formatDuration(Math.floor(shown))}
        </AppText>
        <AppText role="caption1" tabular tone="low">
          -{formatDuration(Math.ceil(remaining(shown, duration)))}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hit: { height: tapTarget, justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: accent },
  thumb: { position: 'absolute', width: 12, height: 12, borderRadius: 6, backgroundColor: accent },
  labels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -space.xs },
});
