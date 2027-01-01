import { StyleSheet, View } from 'react-native';
import { relativeAge } from '../lib/relative-age.ts';
import { accent, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';
import { Icon } from './Icon.tsx';

export function LeftOffRow({ readAt }: { readAt: string | null }) {
  const theme = useTheme();
  const age = readAt ? relativeAge(new Date(readAt), new Date()) : null;
  const label = age ? `You left off here, ${age}` : 'You left off here';
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={label}
      style={[styles.row, { backgroundColor: theme.surfaceOne }]}
    >
      <Icon name="bookmark" filled color={accent} size={16} />
      <AppText role="subheadline" emphasized tone="high" style={styles.label}>
        You left off here
      </AppText>
      {age ? (
        <AppText role="footnote" tabular tone="medium">
          {age}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: tapTarget, paddingHorizontal: space.l },
  label: { flex: 1 },
});
