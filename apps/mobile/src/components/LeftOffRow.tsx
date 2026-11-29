import { relativeAge } from '@better-rss/core/relative-age.ts';
import { StyleSheet, Text, View } from 'react-native';
import { accent, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Icon } from './Icon.tsx';

export function LeftOffRow({ readAt }: { readAt: string | null }) {
  const theme = useTheme();
  const age = readAt ? relativeAge(new Date(readAt), new Date()) : null;
  const label = age ? `You left off here, ${age}` : 'You left off here';
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={label} style={[styles.row, { backgroundColor: theme.surfaceOne }]}>
      <Icon name="bookmark" filled color={accent} size={16} />
      <Text style={[styles.label, { color: theme.textHigh }]}>You left off here</Text>
      {age ? <Text style={[styles.age, { color: theme.textMedium }]}>{age}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: tapTarget, paddingHorizontal: space.l },
  label: { flex: 1, fontSize: 15, fontWeight: '600' },
  age: { fontSize: 13 },
});
