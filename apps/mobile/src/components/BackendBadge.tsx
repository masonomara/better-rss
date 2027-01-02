import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { backend } from '../lib/backend.ts';
import { AppText } from './AppText.tsx';

/** Debug builds only: which Supabase this app is talking to. Red means production. */
export function BackendBadge() {
  const { top } = useSafeAreaInsets();
  // Tall status bars (notch, Dynamic Island) have an empty strip under their icons. Short ones don't, so there the
  // badge sits just below, centred above the screen title. Either way it stays clear of the header's buttons.
  const place = top > TALL_STATUS_BAR ? { top: top - 14, right: 8 } : { top, alignSelf: 'center' as const };
  return (
    <View style={[styles.badge, place, backend === 'production' && styles.production]}>
      <AppText role="caption2" emphasized style={styles.text}>
        {backend === 'local' ? 'LOCAL' : 'PROD'}
      </AppText>
    </View>
  );
}

const TALL_STATUS_BAR = 30;

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    paddingHorizontal: 6,
    borderRadius: 4,
    backgroundColor: '#636366',
    pointerEvents: 'none',
  },
  production: { backgroundColor: '#d70015' },
  text: { color: '#fff' },
});
