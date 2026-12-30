import { StyleSheet, View } from 'react-native';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';

export function PrivateBadge() {
  const theme = useTheme();
  return (
    <View style={[styles.badge, { borderColor: theme.border }]}>
      <AppText role="caption1" emphasized tone="medium" chrome>
        Private
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: space.s, paddingVertical: 2 },
});
