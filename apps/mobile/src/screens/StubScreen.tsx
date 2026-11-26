import { useRoute } from '@react-navigation/native';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/useTheme.ts';

export function StubScreen() {
  const theme = useTheme();
  const route = useRoute();
  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <Text style={{ color: theme.textMedium }}>{route.name}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
