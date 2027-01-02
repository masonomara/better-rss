import { StyleSheet } from 'react-native';
import { space } from '../theme/tokens.ts';
import { AppText } from './AppText.tsx';

/** The centred line a list shows when it has nothing in it. */
export function EmptyState({ text }: { text: string }) {
  return (
    <AppText role="subheadline" tone="medium" style={styles.empty}>
      {text}
    </AppText>
  );
}

const styles = StyleSheet.create({
  empty: { padding: space.xl, textAlign: 'center' },
});
