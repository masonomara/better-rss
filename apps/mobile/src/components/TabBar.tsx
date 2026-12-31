import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useContext } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pressedOpacity, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { AppText } from './AppText.tsx';
import { BarHostContext, PlayerBar } from './PlayerBar.tsx';

export function TabBar({ state, navigation }: BottomTabBarProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // Hidden while a pushed screen hosts the bar, so a push animation never shows two.
  const host = useContext(BarHostContext);

  return (
    <View>
      {host === 'Tabs' ? <PlayerBar /> : null}
      <View style={[styles.bar, { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: insets.bottom }]}>
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              onPress={() => {
                const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
              }}
              style={({ pressed }) => [styles.tab, pressed ? { opacity: pressedOpacity } : null]}
            >
              <AppText role="subheadline" emphasized chrome numberOfLines={1} tone={focused ? 'high' : 'low'}>
                {route.name}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: tapTarget, alignItems: 'center', justifyContent: 'center' },
});
