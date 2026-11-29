import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { createNavigationContainerRef, type NavigatorScreenParams } from '@react-navigation/native';
import { useEffect } from 'react';
import { TabBar } from './components/TabBar.tsx';
import { useProfile } from './data/profile.ts';
import { useUser } from './lib/session.ts';
import { ExploreScreen } from './screens/ExploreScreen.tsx';
import { CheckEmailScreen } from './screens/CheckEmailScreen.tsx';
import { FeedScreen } from './screens/FeedScreen.tsx';
import { ForgotPasswordScreen } from './screens/ForgotPasswordScreen.tsx';
import { FeedListScreen } from './screens/FeedListScreen.tsx';
import { FeedPageScreen } from './screens/FeedPageScreen.tsx';
import { AppearanceScreen } from './screens/AppearanceScreen.tsx';
import { FeedTagsScreen } from './screens/FeedTagsScreen.tsx';
import { FollowsScreen } from './screens/FollowsScreen.tsx';
import { LibraryScreen } from './screens/LibraryScreen.tsx';
import { LogInScreen } from './screens/LogInScreen.tsx';
import { ProfileScreen } from './screens/ProfileScreen.tsx';
import { ReaderScreen } from './screens/ReaderScreen.tsx';
import { SaveToScreen } from './screens/SaveToScreen.tsx';
import { SavedScreen } from './screens/SavedScreen.tsx';
import { SetProfileScreen } from './screens/SetProfileScreen.tsx';
import { SignUpScreen } from './screens/SignUpScreen.tsx';
import { TopicScreen } from './screens/TopicScreen.tsx';
import { TopicsScreen } from './screens/TopicsScreen.tsx';

export type TabParams = { Feed: undefined; Explore: { url?: string } | undefined; Library: undefined };

export type AuthParams = {
  SignUp: undefined;
  LogIn: undefined;
  ForgotPassword: undefined;
  CheckEmail: { email: string; purpose: 'signup' | 'reset' };
  SetProfile: undefined;
};

export type SavedPlace = { kind: 'liked' } | { kind: 'bookmarks' } | { kind: 'collection'; id: string };

export type RootStackParams = {
  Tabs: NavigatorScreenParams<TabParams> | undefined;
  Reader: { itemId: number };
  FeedPage: { feedId: string };
  Topic: { topicId: string };
  Topics: undefined;
  FeedList: { list: 'popular' | 'random' };
  Saved: { place: SavedPlace };
  SaveTo: { itemId: number };
  FeedTags: { feedId: string };
  Appearance: undefined;
  Profile: undefined;
  Follows: undefined;
  Auth: NavigatorScreenParams<AuthParams>;
};

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParams {}
  }
}

export const navigationRef = createNavigationContainerRef<RootStackParams>();

const Tabs = createBottomTabNavigator<TabParams>();
const Stack = createNativeStackNavigator<RootStackParams>();
const AuthStack = createNativeStackNavigator<AuthParams>();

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

function AuthScreens() {
  return (
    <AuthStack.Navigator screenOptions={{ title: '', headerBackButtonDisplayMode: 'minimal' }}>
      <AuthStack.Screen name="SignUp" component={SignUpScreen} />
      <AuthStack.Screen name="LogIn" component={LogInScreen} />
      <AuthStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      <AuthStack.Screen name="CheckEmail" component={CheckEmailScreen} />
      <AuthStack.Screen name="SetProfile" component={SetProfileScreen} options={{ gestureEnabled: false, headerShown: false }} />
    </AuthStack.Navigator>
  );
}

const sheet = {
  presentation: 'formSheet',
  sheetAllowedDetents: 'fitToContents',
  sheetGrabberVisible: true,
  headerShown: false,
} as const;

function useUsernameGate(): void {
  const user = useUser();
  const profile = useProfile();
  const account = user !== null && user.is_anonymous !== true;
  useEffect(() => {
    if (account && profile.isSuccess && profile.data === null && navigationRef.isReady()) {
      navigationRef.navigate('Auth', { screen: 'SetProfile' });
    }
  }, [account, profile.isSuccess, profile.data]);
}

export function RootNavigator() {
  useUsernameGate();
  return (
    <Stack.Navigator screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Screen name="Tabs" component={TabsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Reader" component={ReaderScreen} options={{ title: '', fullScreenGestureEnabled: true }} />
      <Stack.Screen name="FeedPage" component={FeedPageScreen} options={{ title: '', fullScreenGestureEnabled: true }} />
      <Stack.Screen name="Topic" component={TopicScreen} options={{ title: '' }} />
      <Stack.Screen name="Topics" component={TopicsScreen} options={{ title: 'Categories' }} />
      <Stack.Screen name="FeedList" component={FeedListScreen} options={{ title: '' }} />
      <Stack.Screen name="Saved" component={SavedScreen} options={{ title: '' }} />
      <Stack.Screen name="SaveTo" component={SaveToScreen} options={sheet} />
      <Stack.Screen name="FeedTags" component={FeedTagsScreen} options={sheet} />
      <Stack.Screen name="Appearance" component={AppearanceScreen} options={{ ...sheet, sheetAllowedDetents: [0.7, 1] }} />
      <Stack.Screen name="Profile" component={ProfileScreen} options={{ title: 'Profile' }} />
      <Stack.Screen name="Follows" component={FollowsScreen} options={{ title: 'Feeds' }} />
      <Stack.Screen name="Auth" component={AuthScreens} options={{ presentation: 'modal', headerShown: false }} />
    </Stack.Navigator>
  );
}
