import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStackNavigator, TransitionPresets } from '@react-navigation/stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { View, ActivityIndicator } from 'react-native';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import "./global.css";

import HomeScreen from './screens/HomeScreen';
import SearchScreen from './screens/SearchScreen';
import DownloadsScreen from './screens/DownloadsScreen';
import ProfileScreen from './screens/ProfileScreen';
import PlayerScreen from './screens/PlayerScreen';
import QueueScreen from './screens/QueueScreen';
import SavedLyricsScreen from './screens/SavedLyricsScreen';
import SettingsScreen from './screens/SettingsScreen';
import PlaylistScreen from './screens/PlaylistScreen';
import ArtistScreen from './screens/ArtistScreen';
import LoginScreen from './screens/LoginScreen';
import { CustomTabBar } from './components/CustomTabBar';
import { PlayerStatusSync } from './components/PlayerStatusSync';
import { useAppFonts } from './util/services/font-services';
import {
  MainTabParamList,
  RootStackParamList,
  navigationRef,
} from './navigation/navigation-ref';


import { usePlayerStore } from './store/player-store';
import { useAuthStore } from './store/auth-store';
import { useDownloadStore } from './store/download-store';

const Tab = createBottomTabNavigator<MainTabParamList>();
const Stack = createStackNavigator<RootStackParamList>();

const AppTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: '#111111',
    card: '#111111',
  },
};

function MainTabs() {
  return (
    <View style={{ flex: 1, backgroundColor: '#111111' }}>
      <Tab.Navigator
        tabBar={props => <CustomTabBar {...props} />}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: '#111111' },
        }}
      >
        <Tab.Screen name="Home" component={HomeScreen} />
        <Tab.Screen name="Discover" component={SearchScreen} />
        <Tab.Screen name="Downloads" component={DownloadsScreen} />
        <Tab.Screen name="Profile" component={ProfileScreen} />
      </Tab.Navigator>
    </View>
  );
}

export default function App() {
  const [fontsLoaded] = useAppFonts();
  const setCurrentRoute = usePlayerStore((state) => state.setCurrentRoute);
  const token = useAuthStore((state) => state.token);
  const isHydrated = useAuthStore((state) => state.isHydrated);
  const hydrateAuth = useAuthStore((state) => state.hydrateAuth);
  const hydrateLibrary = useDownloadStore((state) => state.hydrateLibrary);

  useEffect(() => {
    void hydrateAuth();
    hydrateLibrary();
  }, [hydrateAuth, hydrateLibrary]);

  const syncCurrentRoute = () => {
    const routeName = navigationRef.getCurrentRoute()?.name;
    if (routeName) {
      setCurrentRoute(routeName);
    }
  };

  if (!fontsLoaded || !isHydrated) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#111111' }}>
        <ActivityIndicator size="large" color="#ffffff" />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#111111' }}>
      <SafeAreaProvider style={{ flex: 1, backgroundColor: '#111111' }}>
      <StatusBar style="light" />
      {!token ? (
        <LoginScreen />
      ) : (
      <>
      <PlayerStatusSync />
      <NavigationContainer
        ref={navigationRef}
        theme={AppTheme}
        onReady={syncCurrentRoute}
        onStateChange={syncCurrentRoute}
      >
        <Stack.Navigator
          screenOptions={{
            headerShown: false,
            cardStyle: { backgroundColor: '#111111' },
          }}
        >
          <Stack.Screen name="MainTabs" component={MainTabs} />
          <Stack.Screen
            name="Player"
            component={PlayerScreen}
            options={{
              ...TransitionPresets.ModalSlideFromBottomIOS,
              gestureEnabled: true,
              gestureDirection: 'vertical',
            }}
          />
          <Stack.Screen
            name="SavedLyrics"
            component={SavedLyricsScreen}
            options={{
              ...TransitionPresets.SlideFromRightIOS,
            }}
          />
          <Stack.Screen
            name="Settings"
            component={SettingsScreen}
            options={{
              ...TransitionPresets.SlideFromRightIOS,
            }}
          />
          <Stack.Screen
            name="Playlist"
            component={PlaylistScreen}
            options={{
              ...TransitionPresets.SlideFromRightIOS,
            }}
          />
          <Stack.Screen
            name="Artist"
            component={ArtistScreen}
            options={{
              ...TransitionPresets.SlideFromRightIOS,
            }}
          />
          <Stack.Screen
            name="Queue"
            component={QueueScreen}
            options={{
              ...TransitionPresets.SlideFromRightIOS,
            }}
          />
        </Stack.Navigator>
      </NavigationContainer>
      </>
      )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
