import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { backend } from '../lib/backend.ts';
import { AppText } from './AppText.tsx';

/** Debug builds only: which Supabase this app is talking to. Red means production. */
export function BackendBadge() {
  const { top } = useSafeAreaInsets();
  return (
    <View style={[styles.badge, { top }, backend === 'production' && styles.production]}>
      <AppText role="caption2" emphasized style={styles.text}>
        {backend === 'local' ? 'LOCAL' : 'PROD'}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    right: 8,
    paddingHorizontal: 6,
    borderRadius: 4,
    backgroundColor: '#636366',
    pointerEvents: 'none',
  },
  production: { backgroundColor: '#d70015' },
  text: { color: '#fff' },
});
