import {
  Text,
  View,
  ScrollView,
  Image,
  Pressable,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { GradientHeading } from "../components/GradientHeading";
import { HomeFeedSkeleton } from "../components/Skeleton";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import {
  Bell,
  Search,
  Heart,
  ListMusic,
  Download,
  Radio,
  Play,
  Pause,
  X,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import {
  getSongUrl,
  getSongArtwork,
  getRecentFeed,
  getRegionalCharts,
  getForYouFeed,
  recordPlayStart,
  type DynamicHomeSection,
  type RecentPlaylistItem,
} from "../util/services/music-api";
import { usePlayerStore } from "../store/player-store";
import { useAuthStore } from "../store/auth-store";
import { syncLockScreenControls } from "../util/services/local-audio";

type Song = {
  id: string;
  title: string;
  artist: string;
  thumbnail: string;
  duration?: number;
  webpageUrl?: string;
};

type GradientTriplet = [string, string, string];

const IDLE_GRADIENT: GradientTriplet = ["#262629", "#171719", "#0c0c0e"];

const QUICK_ACTIONS = [
  { id: "liked", label: "Liked", Icon: Heart },
  { id: "playlists", label: "Playlists", Icon: ListMusic },
  { id: "downloads", label: "Downloads", Icon: Download },
  { id: "radio", label: "Radio", Icon: Radio },
] as const;

const YOUR_MIXES = [
  {
    id: "daily-mix-1",
    title: "Daily Mix 1",
    subtitle: "BTS, RM, Anuv Jain",
    query: "BTS Anuv Jain",
  },
  {
    id: "chill-mix",
    title: "Chill Mix",
    subtitle: "Indie, Lo-fi, K-Pop",
    query: "Anuv Jain Indie chill",
  },
] as const;

/**
 * Builds a dark, moody 3-stop gradient from the active song's accent color,
 * or returns a neutral gray-to-black gradient when no song is playing.
 */
function buildSongGradient(
  hex: string | undefined,
  hasSong: boolean
): GradientTriplet {
  if (!hasSong || !hex) return IDLE_GRADIENT;

  const clean = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return IDLE_GRADIENT;

  let r = parseInt(clean.slice(0, 2), 16);
  let g = parseInt(clean.slice(2, 4), 16);
  let b = parseInt(clean.slice(4, 6), 16);

  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (luminance > 0.48) {
    const factor = 0.48 / luminance;
    r = Math.round(r * factor);
    g = Math.round(g * factor);
    b = Math.round(b * factor);
  } else if (luminance < 0.18 && luminance > 0) {
    const factor = Math.min(2.2, 0.18 / luminance);
    r = Math.min(255, Math.round(r * factor));
    g = Math.min(255, Math.round(g * factor));
    b = Math.min(255, Math.round(b * factor));
  }

  const toHex = (vr: number, vg: number, vb: number) =>
    "#" +
    [vr, vg, vb]
      .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0"))
      .join("");

  const top = toHex(r, g, b);
  const mid = toHex(
    Math.round(r * 0.58),
    Math.round(g * 0.58),
    Math.round(b * 0.58)
  );
  return [top, mid, "#0c0c0e"];
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good Morning,";
  if (hour < 17) return "Good Afternoon,";
  return "Good Evening,";
}

function SunohBrandLogo() {
  const bars = [8, 15, 11, 17, 9];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 2.5 }}>
      {bars.map((height, idx) => (
        <View
          key={idx}
          style={{
            width: 2.5,
            height,
            borderRadius: 2,
            backgroundColor: "rgba(255,255,255,0.92)",
          }}
        />
      ))}
    </View>
  );
}

function HorizontalSongCard({
  song,
  isCurrent,
  isPlaying,
  onPlay,
}: {
  song: Song;
  isCurrent: boolean;
  isPlaying: boolean;
  onPlay: (song: Song) => void;
}) {
  return (
    <Pressable
      onPress={() => onPlay(song)}
      style={({ pressed }) => ({
        width: 126,
        opacity: pressed ? 0.82 : 1,
      })}
    >
      <View
        style={{
          width: 126,
          height: 126,
          borderRadius: 14,
          overflow: "hidden",
          backgroundColor: "rgba(255,255,255,0.06)",
        }}
      >
        <Image
          source={{ uri: song.thumbnail }}
          style={{ width: "100%", height: "100%" }}
          resizeMode="cover"
        />

        {isCurrent && (
          <View
            style={{
              position: "absolute",
              bottom: 8,
              right: 8,
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: "rgba(0,0,0,0.62)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {isPlaying ? (
              <Pause size={12} color="#ffffff" fill="#ffffff" />
            ) : (
              <Play
                size={12}
                color="#ffffff"
                fill="#ffffff"
                style={{ marginLeft: 1.5 }}
              />
            )}
          </View>
        )}
      </View>

      <Text
        className="font-inter-semibold text-white text-[13px] mt-2"
        numberOfLines={1}
      >
        {song.title}
      </Text>

      <Text
        className="font-inter text-white/60 text-[11.5px] mt-0.5"
        numberOfLines={1}
      >
        {song.artist}
      </Text>
    </Pressable>
  );
}

function NetflixRankedCard({
  song,
  rank,
  isCurrent,
  isPlaying,
  onPlay,
}: {
  song: Song;
  rank: number;
  isCurrent: boolean;
  isPlaying: boolean;
  onPlay: (song: Song) => void;
}) {
  return (
    <Pressable
      onPress={() => onPlay(song)}
      style={({ pressed }) => ({
        width: 148,
        paddingLeft: 22,
        opacity: pressed ? 0.82 : 1,
      })}
    >
      {/* Oversized Netflix-style Rank Number */}
      <Text
        style={{
          position: "absolute",
          left: 0,
          bottom: 34,
          fontSize: 64,
          lineHeight: 68,
          fontFamily: "Inter_700Bold",
          color: "rgba(255,255,255,0.22)",
          zIndex: 1,
        }}
      >
        {rank}
      </Text>

      <View
        style={{
          width: 124,
          height: 124,
          borderRadius: 14,
          overflow: "hidden",
          backgroundColor: "rgba(255,255,255,0.06)",
          zIndex: 2,
        }}
      >
        <Image
          source={{ uri: song.thumbnail }}
          style={{ width: "100%", height: "100%" }}
          resizeMode="cover"
        />

        {isCurrent && (
          <View
            style={{
              position: "absolute",
              bottom: 8,
              right: 8,
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: "rgba(0,0,0,0.62)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {isPlaying ? (
              <Pause size={12} color="#ffffff" fill="#ffffff" />
            ) : (
              <Play
                size={12}
                color="#ffffff"
                fill="#ffffff"
                style={{ marginLeft: 1.5 }}
              />
            )}
          </View>
        )}
      </View>

      <Text
        className="font-inter-semibold text-white text-[13px] mt-2"
        numberOfLines={1}
      >
        {song.title}
      </Text>

      <Text
        className="font-inter text-white/60 text-[11.5px] mt-0.5"
        numberOfLines={1}
      >
        {song.artist}
      </Text>
    </Pressable>
  );
}

export default function HomeScreen() {
  const navigation = useNavigation<any>();
  const [recentSongs, setRecentSongs] = useState<Song[]>([]);
  const [recentPlaylists, setRecentPlaylists] = useState<RecentPlaylistItem[]>([]);
  const [indiaTop10, setIndiaTop10] = useState<Song[]>([]);
  const [chartCountryName, setChartCountryName] = useState("India");
  const [forYouSongs, setForYouSongs] = useState<Song[]>([]);
  const [dynamicSections, setDynamicSections] = useState<DynamicHomeSection[]>([]);
  const [beyondSongs, setBeyondSongs] = useState<Song[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const user = useAuthStore((s) => s.user);

  const player = usePlayerStore((s) => s.player);
  const currentSong = usePlayerStore((s) => s.currentSong);
  const storeIsPlaying = usePlayerStore((s) => s.isPlaying);
  const accentColor = usePlayerStore((s) => s.accentColor);
  const setStoreSong = usePlayerStore((s) => s.setSong);
  const setIsPlaying = usePlayerStore((s) => s.setIsPlaying);
  const setAccentColor = usePlayerStore((s) => s.setAccentColor);
  const authUser = useAuthStore((s) => s.user);

  const greeting = useMemo(() => getTimeGreeting(), []);
  const targetGradient = useMemo(
    () => buildSongGradient(accentColor, Boolean(currentSong)),
    [accentColor, currentSong]
  );

  // Smooth crossfade between previous and current song gradients
  const [prevGradient, setPrevGradient] =
    useState<GradientTriplet>(targetGradient);
  const [activeGradient, setActiveGradient] =
    useState<GradientTriplet>(targetGradient);
  const activeGradientRef = useRef<GradientTriplet>(targetGradient);
  const bgOpacity = useSharedValue(1);

  useEffect(() => {
    const prev = activeGradientRef.current;
    if (
      prev[0] === targetGradient[0] &&
      prev[1] === targetGradient[1] &&
      prev[2] === targetGradient[2]
    ) {
      return;
    }

    setPrevGradient(prev);
    setActiveGradient(targetGradient);
    activeGradientRef.current = targetGradient;
    bgOpacity.value = 0;
    bgOpacity.value = withTiming(1, { duration: 750 });
  }, [targetGradient, bgOpacity]);

  const animatedBgStyle = useAnimatedStyle(() => ({
    opacity: bgOpacity.value,
  }));

  const loadRecent = useCallback(async () => {
    const { songs, playlists } = await getRecentFeed(10);
    setRecentSongs(songs.slice(0, 10));
    setRecentPlaylists(playlists.slice(0, 6));
  }, []);

  const tasteKey = useMemo(
    () =>
      JSON.stringify({
        id: user?.id,
        c: user?.country,
        g: user?.preferredGenres,
        a: user?.preferredArtists,
        v: user?.preferredVibes,
      }),
    [
      user?.id,
      user?.country,
      user?.preferredGenres,
      user?.preferredArtists,
      user?.preferredVibes,
    ]
  );

  const loadHomeFeed = useCallback(
    async (forceRefresh = false) => {
      if (!forceRefresh) setFeedLoading(true);
      setFeedError(false);
      try {
        const [charts, forYou] = await Promise.all([
          getRegionalCharts(user?.country),
          getForYouFeed(currentSong?.id, forceRefresh),
        ]);
        setIndiaTop10(charts.results.slice(0, 10));
        setChartCountryName(charts.countryName || "India");
        setForYouSongs(forYou.pickedForYou);
        setDynamicSections(forYou.dynamicSections);
        setBeyondSongs(forYou.beyondYourTaste);
        if (forYou.error && forYou.pickedForYou.length === 0) {
          setFeedError(true);
        }
      } catch {
        setFeedError(true);
      } finally {
        setFeedLoading(false);
      }
    },
    [currentSong?.id, user?.country]
  );

  useEffect(() => {
    void loadHomeFeed(false);
  }, [tasteKey]);

  useFocusEffect(
    useCallback(() => {
      void loadRecent();
    }, [loadRecent])
  );

  const handlePlay = async (song: Song) => {
    if (!player) return;
    try {
      if (currentSong?.id === song.id) {
        if (storeIsPlaying) {
          player.pause();
          setIsPlaying(false);
        } else {
          player.play();
          setIsPlaying(true);
        }
        return;
      }

      console.log("[HomePlay] Resolving stream for", song.id, song.title);
      const artworkPromise = Promise.race([
        getSongArtwork(song.id, song.title, song.artist, song.thumbnail),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
      ]);
      const [{ audioUrl, headers }, artwork] = await Promise.all([
        getSongUrl(song.id),
        artworkPromise,
      ]);

      console.log("[HomePlay] Playing URI:", audioUrl.slice(0, 70));
      player.replace({
        uri: audioUrl,
        headers,
      });
      player.play();

      const cleanTitle = artwork?.cleanTitle || song.title;
      const cleanArtist = artwork?.cleanArtist || song.artist;
      const coverUrl = artwork?.artworkUrl || song.thumbnail;

      void recordPlayStart({
        source: "streaming",
        videoId: song.id,
        title: cleanTitle,
        artist: cleanArtist,
        ...(artwork?.album ? { album: artwork.album } : {}),
        ...(coverUrl ? { artworkUrl: coverUrl } : {}),
        ...(song.duration ? { duration: song.duration } : {}),
        playbackContext: "home",
      }).then(() => loadRecent());

      setStoreSong({
        id: song.id,
        title: cleanTitle,
        artist: cleanArtist,
        album: artwork?.album || undefined,
        coverUrl,
        audioUrl,
        duration: song.duration,
      });

      syncLockScreenControls(player, {
        title: cleanTitle,
        artist: cleanArtist,
        ...(artwork?.album ? { album: artwork.album } : {}),
        ...(coverUrl ? { artworkUrl: coverUrl } : {}),
      });

      if (artwork?.color) {
        setAccentColor(artwork.color);
      }
      setIsPlaying(true);
    } catch (error) {
      console.error("PLAY ERROR:", error);
    }
  };

  const handleQuickAction = (id: string) => {
    if (id === "downloads" || id === "liked") {
      navigation.navigate("Downloads");
    } else if (id === "radio") {
      navigation.navigate("Discover", { initialQuery: "Arijit Singh hits" });
    } else if (id === "playlists") {
      navigation.navigate("Discover");
    }
  };

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([loadRecent(), loadHomeFeed(true)]);
    } finally {
      setRefreshing(false);
    }
  }, [loadRecent, loadHomeFeed]);

  const recentlyPlayed = recentSongs.slice(0, 10);
  const madeForYouSongs = indiaTop10.slice(0, 10);

  return (
    <View style={{ flex: 1, backgroundColor: "#0c0c0e" }}>
      {/* Base previous gradient */}
      <LinearGradient
        colors={prevGradient}
        locations={[0, 0.48, 1]}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Smoothly fading active gradient */}
      <Animated.View style={[StyleSheet.absoluteFill, animatedBgStyle]}>
        <LinearGradient
          colors={activeGradient}
          locations={[0, 0.48, 1]}
          start={{ x: 0.15, y: 0 }}
          end={{ x: 0.85, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 185 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void handleRefresh()}
              tintColor="#ffffff"
              colors={["#ffffff"]}
              progressBackgroundColor="#18181b"
            />
          }
        >
          {/* Header */}
          <View className="px-5 pt-2 pb-3">
            <View className="flex-row items-center justify-between mb-6">
              <View className="flex-row items-center">
                <SunohBrandLogo />
                <Text className="font-inter-semibold text-white/95 text-[18px] ml-2.5 tracking-tight">
                  Sunoh
                </Text>
              </View>

              <View className="flex-row items-center">
                <Pressable
                  hitSlop={10}
                  className="mr-3.5 active:opacity-70"
                  accessibilityLabel="Notifications"
                >
                  <Bell size={20} color="rgba(255,255,255,0.85)" strokeWidth={1.8} />
                </Pressable>

                <Pressable
                  onPress={() => navigation.navigate("Profile")}
                  className="active:opacity-80"
                  accessibilityLabel="Profile"
                >
                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 17,
                      backgroundColor: "rgba(255,255,255,0.14)",
                      borderWidth: 1,
                      borderColor: "rgba(255,255,255,0.25)",
                      alignItems: "center",
                      justifyContent: "center",
                      overflow: "hidden",
                    }}
                  >
                    {authUser?.avatarUrl ? (
                      <Image
                        source={{ uri: authUser.avatarUrl }}
                        style={{ width: 34, height: 34 }}
                        resizeMode="cover"
                      />
                    ) : (
                      <Text className="font-inter-semibold text-white text-xs">
                        {(authUser?.displayName?.[0] || "S").toUpperCase()}
                      </Text>
                    )}
                  </View>
                </Pressable>
              </View>
            </View>

            {/* Greeting */}
            <Text className="font-inter text-white/70 text-[18px] leading-[24px]">
              {greeting}
            </Text>
            <Text className="font-inter-bold text-white text-[34px] leading-[40px] tracking-tight">
              Satyajit
            </Text>

            {/* Search Bar — taps transfer to dedicated Search screen */}
            <Pressable
              onPress={() => navigation.navigate("Discover", { autoFocus: true })}
              accessibilityRole="search"
              accessibilityLabel="Search songs, artists, albums"
              style={({ pressed }) => ({
                marginTop: 18,
                height: 46,
                borderRadius: 23,
                backgroundColor: pressed
                  ? "rgba(255,255,255,0.14)"
                  : "rgba(255,255,255,0.09)",
                borderWidth: 1,
                borderColor: "rgba(255,255,255,0.14)",
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: 15,
              })}
            >
              <Search size={17} color="rgba(255,255,255,0.65)" />
              <Text
                className="font-inter text-[14px] ml-2.5"
                style={{ color: "rgba(255,255,255,0.52)" }}
                numberOfLines={1}
              >
                Search songs, artists, albums...
              </Text>
            </Pressable>

            {/* 4 Quick-Action Tiles */}
            <View
              style={{
                flexDirection: "row",
                gap: 10,
                marginTop: 14,
              }}
            >
              {QUICK_ACTIONS.map(({ id, label, Icon }) => (
                <Pressable
                  key={id}
                  onPress={() => handleQuickAction(id)}
                  style={({ pressed }) => ({
                    flex: 1,
                    height: 68,
                    borderRadius: 16,
                    backgroundColor: pressed
                      ? "rgba(255,255,255,0.14)"
                      : "rgba(255,255,255,0.07)",
                    borderWidth: 1,
                    borderColor: "rgba(255,255,255,0.1)",
                    alignItems: "center",
                    justifyContent: "center",
                  })}
                >
                  <Icon
                    size={19}
                    color="rgba(255,255,255,0.9)"
                    strokeWidth={1.8}
                  />
                  <Text
                    className="font-inter-medium text-white/80 text-[11.5px] mt-1.5 px-1"
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          {/* Recently Played */}
          {(recentlyPlayed.length > 0 || recentPlaylists.length > 0) && (
            <View className="mt-5">
              <View className="flex-row items-center justify-between px-5 mb-3.5">
                <Text className="font-inter-bold text-white text-[19px]">
                  Recently Played
                </Text>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
              >
                {recentPlaylists.map((pl) => (
                  <Pressable
                    key={`pl-${pl.playlistId}`}
                    onPress={() =>
                      navigation.navigate("Playlist", {
                        playlistId: pl.playlistId,
                        title: pl.title,
                        subtitle: pl.subtitle,
                        thumbnail: pl.thumbnail,
                      })
                    }
                    className="active:opacity-80"
                  >
                    <View className="w-[120px] h-[120px] rounded-xl overflow-hidden bg-white/10 border border-white/15">
                      {pl.thumbnail ? (
                        <Image
                          source={{ uri: pl.thumbnail }}
                          className="w-full h-full"
                          resizeMode="cover"
                        />
                      ) : null}
                      <View
                        style={{
                          position: "absolute",
                          top: 6,
                          left: 6,
                          paddingHorizontal: 7,
                          paddingVertical: 2,
                          borderRadius: 999,
                          backgroundColor: "rgba(0,0,0,0.65)",
                        }}
                      >
                        <Text className="font-inter-semibold text-white text-[9px] uppercase">
                          Playlist
                        </Text>
                      </View>
                    </View>
                    <Text
                      className="font-inter-semibold text-white text-[13px] mt-2 w-[120px]"
                      numberOfLines={1}
                    >
                      {pl.title}
                    </Text>
                    <Text
                      className="font-inter text-white/60 text-[11.5px] mt-0.5 w-[120px]"
                      numberOfLines={1}
                    >
                      {pl.subtitle || "Playlist"}
                    </Text>
                  </Pressable>
                ))}
                {recentlyPlayed.map((song) => (
                  <HorizontalSongCard
                    key={song.id}
                    song={song}
                    isCurrent={currentSong?.id === song.id}
                    isPlaying={currentSong?.id === song.id && storeIsPlaying}
                    onPlay={handlePlay}
                  />
                ))}
              </ScrollView>
            </View>
          )}

          {/* Your Mixes */}
          <View className="mt-7">
            <View className="px-5 mb-3.5">
              <Text className="font-inter-bold text-white text-[19px]">
                Your Mixes
              </Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
            >
              {YOUR_MIXES.map((mix) => (
                <Pressable
                  key={mix.id}
                  onPress={() =>
                    navigation.navigate("Discover", { initialQuery: mix.query })
                  }
                  style={({ pressed }) => ({
                    width: 210,
                    height: 76,
                    borderRadius: 16,
                    backgroundColor: pressed
                      ? "rgba(255,255,255,0.13)"
                      : "rgba(255,255,255,0.07)",
                    borderWidth: 1,
                    borderColor: "rgba(255,255,255,0.1)",
                    flexDirection: "row",
                    alignItems: "center",
                    paddingHorizontal: 14,
                  })}
                >
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text
                      className="font-inter-semibold text-white text-[15px]"
                      numberOfLines={1}
                    >
                      {mix.title}
                    </Text>
                    <Text
                      className="font-inter text-white/60 text-[12px] mt-0.5"
                      numberOfLines={1}
                    >
                      {mix.subtitle}
                    </Text>
                  </View>

                  <View
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 16,
                      backgroundColor: "rgba(255,255,255,0.14)",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Play
                      size={13}
                      color="#ffffff"
                      fill="#ffffff"
                      style={{ marginLeft: 1.5 }}
                    />
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </View>

          {/* Loading / Error State for Personalized Discovery */}
          {feedLoading && forYouSongs.length === 0 && <HomeFeedSkeleton />}

          {!feedLoading && feedError && forYouSongs.length === 0 && (
            <View className="mx-5 mt-6 p-4 rounded-2xl bg-white/5 border border-white/10 flex-row items-center justify-between">
              <Text className="font-inter text-white/70 text-xs flex-1 mr-3">
                Could not load personalized picks right now.
              </Text>
              <Pressable
                onPress={() => void loadHomeFeed()}
                className="px-3.5 py-1.5 rounded-full bg-white/15 active:opacity-80"
              >
                <Text className="font-inter-semibold text-white text-xs">
                  Retry
                </Text>
              </Pressable>
            </View>
          )}

          {/* Picked For You — Primary Personalized Section */}
          {forYouSongs.length > 0 && (
            <View className="mt-7">
              <View className="px-5 mb-3.5">
                <GradientHeading fontSize={24} lineHeight={30} fontFamily="OutfitBold" letterSpacing={-0.6}>
                  Picked For You
                </GradientHeading>
                <Text className="font-inter text-white/60 text-xs mt-0.5">
                  Made around the music you love.
                </Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
              >
                {forYouSongs.map((song) => (
                  <HorizontalSongCard
                    key={`foryou-${song.id}`}
                    song={song}
                    isCurrent={currentSong?.id === song.id}
                    isPlaying={currentSong?.id === song.id && storeIsPlaying}
                    onPlay={handlePlay}
                  />
                ))}
              </ScrollView>
            </View>
          )}

          {/* Dynamic Taste-Matched Sections */}
          {dynamicSections.map((section) =>
            section.tracks.length > 0 ? (
              <View key={section.id} className="mt-7">
                <View className="px-5 mb-3.5">
                  <GradientHeading fontSize={22} lineHeight={28} fontFamily="OutfitBold" letterSpacing={-0.5}>
                    {section.title}
                  </GradientHeading>
                  <Text className="font-inter text-white/55 text-xs mt-0.5">
                    {section.subtitle}
                  </Text>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
                >
                  {section.tracks.map((song) => (
                    <HorizontalSongCard
                      key={`${section.id}-${song.id}`}
                      song={song}
                      isCurrent={currentSong?.id === song.id}
                      isPlaying={currentSong?.id === song.id && storeIsPlaying}
                      onPlay={handlePlay}
                    />
                  ))}
                </ScrollView>
              </View>
            ) : null
          )}

          {/* The Trending Ten */}
          {madeForYouSongs.length > 0 && (
            <View className="mt-7">
              <View className="flex-row items-center justify-between px-5 mb-3.5">
                <GradientHeading fontSize={32} lineHeight={38} fontFamily="Anton" letterSpacing={0.6} uppercase>
                  THE TRENDING TEN
                </GradientHeading>
                <Text className="font-inter-medium text-white/60 text-[12px]">
                  {chartCountryName}&apos;s Top TEN
                </Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 20, gap: 10 }}
              >
                {madeForYouSongs.map((song, idx) => (
                  <NetflixRankedCard
                    key={song.id}
                    song={song}
                    rank={idx + 1}
                    isCurrent={currentSong?.id === song.id}
                    isPlaying={currentSong?.id === song.id && storeIsPlaying}
                    onPlay={handlePlay}
                  />
                ))}
              </ScrollView>
            </View>
          )}

          {/* A Little Beyond Your Taste */}
          {beyondSongs.length > 0 && (
            <View className="mt-7">
              <View className="px-5 mb-3.5">
                <GradientHeading fontSize={22} lineHeight={28} fontFamily="OutfitBold" letterSpacing={-0.5}>
                  A Little Beyond Your Taste
                </GradientHeading>
                <Text className="font-inter text-white/55 text-xs mt-0.5">
                  Fresh voices & adjacent sounds to explore
                </Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
              >
                {beyondSongs.map((song) => (
                  <HorizontalSongCard
                    key={`beyond-${song.id}`}
                    song={song}
                    isCurrent={currentSong?.id === song.id}
                    isPlaying={currentSong?.id === song.id && storeIsPlaying}
                    onPlay={handlePlay}
                  />
                ))}
              </ScrollView>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
