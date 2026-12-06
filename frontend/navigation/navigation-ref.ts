import {
  createNavigationContainerRef,
  NavigatorScreenParams,
} from "@react-navigation/native";

export type MainTabParamList = {
  Home: undefined;
  Discover: { initialQuery?: string; autoFocus?: boolean } | undefined;
  Downloads: undefined;
  Profile: undefined;
};

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  Player: undefined;
  Queue: undefined;
  SavedLyrics: { lyricId?: string } | undefined;
  Settings: undefined;
  Playlist: {
    playlistId: string;
    title?: string;
    subtitle?: string;
    thumbnail?: string;
  };
  Artist: {
    artistId?: string;
    name?: string;
    thumbnail?: string;
  };
};

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

export const TAB_ROUTES = new Set<string>([
  "Home",
  "Discover",
  "Downloads",
  "Profile",
]);

export const HIDDEN_MINIPLAYER_ROUTES = new Set<string>([
  "Player",
  "Queue",
  "SavedLyrics",
  "Settings",
]);

export function navigateTo<RouteName extends keyof RootStackParamList>(
  screen: RouteName,
  params?: RootStackParamList[RouteName]
) {
  if (!navigationRef.isReady()) return;
  if (params === undefined) {
    (navigationRef.navigate as (name: RouteName) => void)(screen);
  } else {
    (navigationRef.navigate as (name: RouteName, p: RootStackParamList[RouteName]) => void)(
      screen,
      params
    );
  }
}
