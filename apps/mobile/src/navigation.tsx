import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { createNavigationContainerRef, type NavigatorScreenParams } from '@react-navigation/native';
import { TabBar } from './components/TabBar.tsx';
import { ExploreScreen } from './screens/ExploreScreen.tsx';
import { FeedScreen } from './screens/FeedScreen.tsx';
import { LibraryScreen } from './screens/LibraryScreen.tsx';
import { ReaderScreen } from './screens/ReaderScreen.tsx';

export type TabParams = { Feed: undefined; Explore: { url?: string } | undefined; Library: undefined };
export type RootStackParams = { Tabs: NavigatorScreenParams<TabParams> | undefined; Reader: { itemId: number } };

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParams {}
  }
}

export const navigationRef = createNavigationContainerRef<RootStackParams>();

const Tabs = createBottomTabNavigator<TabParams>();
const Stack = createNativeStackNavigator<RootStackParams>();

const renderTabBar = (props: BottomTabBarProps) => <TabBar {...props} />;

function TabsScreen() {
  return (
    <Tabs.Navigator tabBar={renderTabBar} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="Feed" component={FeedScreen} />
      <Tabs.Screen name="Explore" component={ExploreScreen} />
      <Tabs.Screen name="Library" component={LibraryScreen} />
    </Tabs.Navigator>
  );
}

export function RootNavigator() {
  return (
    <Stack.Navigator>
      <Stack.Screen name="Tabs" component={TabsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Reader" component={ReaderScreen} options={{ title: '', headerBackButtonDisplayMode: 'minimal' }} />
    </Stack.Navigator>
  );
}
