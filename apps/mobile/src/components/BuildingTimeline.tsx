import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useReduceMotion } from '../lib/motion.ts';
import { radii, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';

function SkeletonCard({ opacity }: { opacity: Animated.Value }) {
  const theme = useTheme();
  const bar = { backgroundColor: theme.surfaceOne };
  return (
    <Animated.View style={[styles.card, { opacity }]}>
      <View style={[styles.line, styles.meta, bar]} />
      <View style={[styles.line, styles.title, bar]} />
      <View style={[styles.line, styles.title, styles.short, bar]} />
      <View style={[styles.line, styles.summary, bar]} />
      <View style={[styles.image, bar]} />
    </Animated.View>
  );
}

export function BuildingTimeline() {
  const theme = useTheme();
  const reduce = useReduceMotion();
  const opacity = useRef(new Animated.Value(reduce ? 1 : 0.5)).current;

  useEffect(() => {
    if (reduce) {
      opacity.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, opacity]);

  return (
    <View
      accessible
      accessibilityLabel="Building your feed"
      style={[styles.screen, { backgroundColor: theme.background }]}
    >
      <SkeletonCard opacity={opacity} />
      <SkeletonCard opacity={opacity} />
      <AppText role="subheadline" tone="medium" style={styles.label}>
        Building your feed
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  card: { padding: space.l, gap: space.s },
  line: { borderRadius: 6 },
  meta: { height: 12, width: '35%' },
  title: { height: 20, width: '92%' },
  short: { width: '60%' },
  summary: { height: 14, width: '80%' },
  image: { height: 140, borderRadius: radii.card, marginTop: space.s },
  label: { textAlign: 'center', marginTop: space.l },
});
