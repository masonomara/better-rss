import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  createNavigationContainerRef,
  NavigationContainer,
  type NavigatorScreenParams,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { type ReactNode, useEffect, useRef } from 'react';
import { Linking, StatusBar, StyleSheet, View } from 'react-native';
import { PlayerBar } from './components/PlayerBar.tsx';
import { TabBar } from './components/TabBar.tsx';
import { useSaved } from './data/library.ts';
import { syncOffline } from './data/offline.ts';
import { usePlaybackSync } from './data/playback.ts';
import { listenForFeedLinks, openFeedLink } from './lib/feed-links.ts';
import { type EmailStart, useUser } from './lib/session.ts';
import { AppearanceScreen } from './screens/AppearanceScreen.tsx';
import { AuthScreen } from './screens/AuthScreen.tsx';
import { CodeScreen } from './screens/CodeScreen.tsx';
import { CollectionEditScreen } from './screens/CollectionEditScreen.tsx';
import { ExploreScreen } from './screens/ExploreScreen.tsx';
import { FeedListScreen } from './screens/FeedListScreen.tsx';
import { FeedPageScreen } from './screens/FeedPageScreen.tsx';
import { FeedScreen } from './screens/FeedScreen.tsx';
import { FeedTagsScreen } from './screens/FeedTagsScreen.tsx';
import { FollowsScreen } from './screens/FollowsScreen.tsx';
import { LibraryScreen } from './screens/LibraryScreen.tsx';
import { PlayerScreen } from './screens/PlayerScreen.tsx';
import { ProfileScreen } from './screens/ProfileScreen.tsx';
import { ProfileSettingsScreen } from './screens/ProfileSettingsScreen.tsx';
import { ReaderScreen } from './screens/ReaderScreen.tsx';
import { SavedScreen } from './screens/SavedScreen.tsx';
import { SaveToScreen } from './screens/SaveToScreen.tsx';
import { TopicScreen } from './screens/TopicScreen.tsx';
import { TopicsScreen } from './screens/TopicsScreen.tsx';
import { VideoScreen } from './screens/VideoScreen.tsx';
import { useNavigationTheme } from './theme/useTheme.ts';

export type TabParams = { Feed: undefined; Explore: { url?: string } | undefined; Library: undefined };

export type AuthParams = {
  Continue: undefined;
  Code: EmailStart;
};

type SavedPlace = { kind: 'liked' } | { kind: 'bookmarks' } | { kind: 'collection'; id: string };

export type RootStackParams = {
  Tabs: NavigatorScreenParams<TabParams> | undefined;
  Reader: { itemId: number };
  Video: { itemId: number };
  FeedPage: { feedId: string };
  Topic: { topicId: string };
  Topics: undefined;
  FeedList: { list: 'popular' | 'random' };
  Saved: { place: SavedPlace };
  SaveTo: { itemId: number };
  FeedTags: { feedId: string };
  Appearance: undefined;
  CollectionEdit: { id: string };
  Profile: undefined;
  ProfileSettings: undefined;
  Follows: undefined;
  Auth: NavigatorScreenParams<AuthParams>;
  Player: undefined;
};

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParams {}
  }
}

const navigationRef = createNavigationContainerRef<RootStackParams>();

const OVERLAY_ROUTES = new Set<keyof RootStackParams>([
  'SaveTo',
  'FeedTags',
  'CollectionEdit',
  'Appearance',
  'Auth',
  'Player',
]);

/**
 * Pushed screens carry their own mini player, so it slides in and out with the screen like a toolbar.
 * Tabs get theirs from TabBar; sheets and modals show none and leave the one underneath in place.
 * Video shows none, so nobody can start a podcast from under a playing video.
 */
function withPlayerBar({ route, children }: { route: { name: string }; children: ReactNode }) {
  if (route.name === 'Tabs' || route.name === 'Video' || OVERLAY_ROUTES.has(route.name as keyof RootStackParams))
    return <>{children}</>;
  return (
    <View style={styles.column}>
      {children}
      <PlayerBar bottomInset />
    </View>
  );
}

function openExploreFeed(url: string): void {
  if (navigationRef.isReady()) navigationRef.navigate('Tabs', { screen: 'Explore', params: { url } });
}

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
      <AuthStack.Screen name="Continue" component={AuthScreen} />
      <AuthStack.Screen name="Code" component={CodeScreen} />
    </AuthStack.Navigator>
  );
}

const sheet = {
  presentation: 'formSheet',
  sheetAllowedDetents: 'fitToContents',
  sheetGrabberVisible: true,
  headerShown: false,
} as const;

function useOfflineSync(): void {
  const userId = useUser()?.id ?? null;
  const bookmarks = useSaved('bookmarks');
  const syncedUser = useRef<string | null>(null);
  useEffect(() => {
    if (!userId) {
      syncedUser.current = null;
      return;
    }
    if (syncedUser.current === userId || !bookmarks.isSuccess || bookmarks.isFetching) return;
    syncedUser.current = userId;
    syncOffline(bookmarks.data);
  }, [userId, bookmarks.isSuccess, bookmarks.isFetching, bookmarks.data]);
}

export function RootNavigator() {
  const navigationTheme = useNavigationTheme();
  useEffect(() => listenForFeedLinks(openExploreFeed), []);
  useOfflineSync();
  usePlaybackSync();
  return (
    <>
      <StatusBar barStyle={navigationTheme.dark ? 'light-content' : 'dark-content'} />
      <NavigationContainer
        ref={navigationRef}
        theme={navigationTheme}
        onReady={() => {
          Linking.getInitialURL().then((url) => openFeedLink(url, openExploreFeed));
        }}
      >
        <Stack.Navigator screenOptions={{ headerBackButtonDisplayMode: 'minimal' }} screenLayout={withPlayerBar}>
          <Stack.Screen name="Tabs" component={TabsScreen} options={{ headerShown: false }} />
          <Stack.Screen
            name="Reader"
            component={ReaderScreen}
            options={{ title: '', fullScreenGestureEnabled: true }}
          />
          <Stack.Screen name="Video" component={VideoScreen} options={{ title: '', fullScreenGestureEnabled: true }} />
          <Stack.Screen
            name="FeedPage"
            component={FeedPageScreen}
            options={{ title: '', fullScreenGestureEnabled: true }}
          />
          <Stack.Screen name="Topic" component={TopicScreen} options={{ title: '' }} />
          <Stack.Screen name="Topics" component={TopicsScreen} options={{ title: 'Categories' }} />
          <Stack.Screen name="FeedList" component={FeedListScreen} options={{ title: '' }} />
          <Stack.Screen name="Saved" component={SavedScreen} options={{ title: '' }} />
          <Stack.Screen name="SaveTo" component={SaveToScreen} options={sheet} />
          <Stack.Screen name="FeedTags" component={FeedTagsScreen} options={sheet} />
          <Stack.Screen
            name="CollectionEdit"
            component={CollectionEditScreen}
            options={{ ...sheet, headerShown: true, title: 'Edit collection', sheetAllowedDetents: [0.75] }}
          />
          <Stack.Screen
            name="Appearance"
            component={AppearanceScreen}
            options={{ ...sheet, sheetAllowedDetents: [0.7, 1] }}
          />
          <Stack.Screen name="Profile" component={ProfileScreen} options={{ title: 'Profile' }} />
          <Stack.Screen name="ProfileSettings" component={ProfileSettingsScreen} options={{ title: 'Edit profile' }} />
          <Stack.Screen name="Follows" component={FollowsScreen} options={{ title: 'Feeds' }} />
          <Stack.Screen name="Auth" component={AuthScreens} options={{ presentation: 'modal', headerShown: false }} />
          <Stack.Screen name="Player" component={PlayerScreen} options={{ ...sheet, sheetAllowedDetents: [1] }} />
        </Stack.Navigator>
      </NavigationContainer>
    </>
  );
}

const styles = StyleSheet.create({ column: { flex: 1 } });
