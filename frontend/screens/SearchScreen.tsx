import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Keyboard,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { DynamicBackground } from "../components/DynamicBackground";
import { GradientHeading } from "../components/GradientHeading";
import { TrackListSkeleton } from "../components/Skeleton";
import {
  useFocusEffect,
  useNavigation,
  useRoute,
  type RouteProp,
} from "@react-navigation/native";
import {
  ArrowUpLeft,
  Check,
  ChevronRight,
  Disc,
  Download,
  ListMusic,
  Music,
  Pause,
  Play,
  Search,
  User,
  X,
} from "lucide-react-native";
import type { MainTabParamList } from "../navigation/navigation-ref";
import {
  getThumbnailColor,
  getYtmSuggestions,
  recordPlayStart,
  searchYtm,
} from "../util/services/music-api";
import { resolvePlayableAudioSource } from "../util/play-track";
import { usePlayerStore } from "../store/player-store";
import { useDownloadStore } from "../store/download-store";
import {
  configureBackgroundAudio,
  formatDuration,
  syncLockScreenControls,
} from "../util/services/local-audio";

type FilterTab = "songs" | "artists" | "collections";

type YtmSong = {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  durationText: string;
  thumbnail: string;
  webpageUrl: string;
};

type YtmArtist = {
  id: string;
  name: string;
  subtitle: string;
  thumbnail: string;
};

type YtmCollection = {
  id: string;
  kind: "album" | "playlist";
  title: string;
  subtitle: string;
  year?: string;
  thumbnail: string;
};

const BROWSE_ITEMS: ReadonlyArray<{
  id: string;
  label: string;
  tab: FilterTab;
  Icon: typeof Music;
  iconColor: string;
  cardClass: string;
}> = [
  {
    id: "songs",
    label: "Songs",
    tab: "songs",
    Icon: Music,
    iconColor: "#c4b5fd",
    cardClass: "bg-violet-500/15 border-violet-400/25",
  },
  {
    id: "artists",
    label: "Artists",
    tab: "artists",
    Icon: User,
    iconColor: "#7dd3fc",
    cardClass: "bg-sky-500/15 border-sky-400/25",
  },
  {
    id: "albums",
    label: "Albums",
    tab: "collections",
    Icon: Disc,
    iconColor: "#5eead4",
    cardClass: "bg-teal-500/15 border-teal-400/25",
  },
  {
    id: "playlists",
    label: "Playlists",
    tab: "collections",
    Icon: ListMusic,
    iconColor: "#f9a8d4",
    cardClass: "bg-pink-500/15 border-pink-400/25",
  },
];

const POPULAR_SEARCHES = [
  "BTS",
  "Anuv Jain",
  "Lo-fi",
  "The Weeknd",
  "Arijit Singh",
] as const;

const TRENDING_CARDS: Array<{
  id: string;
  title: string;
  subtitle: string;
  colors: [string, string, string];
  badgeText?: string;
}> = [
  {
    id: "alag-aasmaan",
    title: "Alag Aasmaan",
    subtitle: "Anuv Jain",
    colors: ["#4a5e82", "#857188", "#b8867c"],
  },
  {
    id: "bts-this-is",
    title: "BTS",
    subtitle: "This Is BTS",
    colors: ["#262129", "#171419", "#110f13"],
    badgeText: "BTS",
  },
  {
    id: "chill-kpop",
    title: "Chill K-Pop",
    subtitle: "K-Pop Mix",
    colors: ["#14242f", "#246e60", "#172233"],
  },
  {
    id: "study-vibes",
    title: "Study Vibes",
    subtitle: "Lo-fi • Chill",
    colors: ["#637da3", "#a88392", "#655873"],
  },
];

const FILTER_TABS: Array<{ id: FilterTab; label: string }> = [
  { id: "songs", label: "Songs" },
  { id: "artists", label: "Artists" },
  { id: "collections", label: "Albums/Playlists" },
];

export default function SearchScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<MainTabParamList, "Discover">>();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const searchTokenRef = useRef(0);

  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<FilterTab>("songs");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const [songs, setSongs] = useState<YtmSong[]>([]);
  const [artists, setArtists] = useState<YtmArtist[]>([]);
  const [collections, setCollections] = useState<YtmCollection[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const player = usePlayerStore((s) => s.player);
  const downloadItems = useDownloadStore((s) => s.items);
  const downloadSongByVideoId = useDownloadStore((s) => s.downloadSongByVideoId);
  const currentSong = usePlayerStore((s) => s.currentSong);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const accentColor = usePlayerStore((s) => s.accentColor);
  const setSong = usePlayerStore((s) => s.setSong);
  const setIsPlaying = usePlayerStore((s) => s.setIsPlaying);
  const setAccentColor = usePlayerStore((s) => s.setAccentColor);
  const setPlaylistQueue = usePlayerStore((s) => s.setPlaylistQueue);

  const runSearch = useCallback(async (raw: string, preferredTab?: FilterTab) => {
    const trimmed = raw.trim();
    if (!trimmed) return;

    const token = ++searchTokenRef.current;
    if (preferredTab) setActiveTab(preferredTab);
    setShowSuggestions(false);
    setHasSearched(true);
    setIsLoading(true);
    setErrorMsg(null);
    Keyboard.dismiss();

    try {
      const data = await searchYtm(trimmed, "all");
      if (searchTokenRef.current !== token) return;
      setSongs(data.songs ?? []);
      setArtists(data.artists ?? []);
      setCollections(data.collections ?? []);
    } catch (err) {
      if (searchTokenRef.current !== token) return;
      console.error("SearchScreen YTM error:", err);
      setErrorMsg("Search failed. Check your backend connection.");
    } finally {
      if (searchTokenRef.current === token) {
        setIsLoading(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (route.params?.initialQuery) {
        setQuery(route.params.initialQuery);
        void runSearch(route.params.initialQuery);
      } else if (route.params?.autoFocus) {
        const timer = setTimeout(() => {
          inputRef.current?.focus();
        }, 120);
        return () => clearTimeout(timer);
      }
    }, [route.params?.initialQuery, route.params?.autoFocus, runSearch])
  );

  // Live autocomplete suggestions while typing
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed || !showSuggestions) {
      setSuggestions([]);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      const list = await getYtmSuggestions(trimmed);
      if (!cancelled) setSuggestions(list);
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, showSuggestions]);

  const handleClear = () => {
    searchTokenRef.current++;
    setQuery("");
    setSuggestions([]);
    setShowSuggestions(false);
    setHasSearched(false);
    setSongs([]);
    setArtists([]);
    setCollections([]);
    setErrorMsg(null);
    setIsLoading(false);
  };

  const handlePlaySong = async (song: YtmSong) => {
    if (!player) return;

    try {
      if (currentSong?.id === song.id) {
        if (isPlaying) {
          player.pause();
          setIsPlaying(false);
        } else {
          player.play();
          setIsPlaying(true);
        }
        return;
      }

      await configureBackgroundAudio();

      const [{ audioUrl, headers }, color] = await Promise.all([
        resolvePlayableAudioSource(song.id),
        song.thumbnail ? getThumbnailColor(song.id, song.thumbnail) : null,
      ]);

      player.replace({ uri: audioUrl, headers });
      player.play();

      setSong({
        id: song.id,
        title: song.title,
        artist: song.artist,
        album: song.album || undefined,
        coverUrl: song.thumbnail,
        audioUrl,
        duration: song.duration,
      });

      const searchQueue = songs.map((s) => ({
        id: s.id,
        title: s.title,
        artist: s.artist,
        album: s.album || undefined,
        coverUrl: s.thumbnail,
        audioUrl: s.id === song.id ? audioUrl : "",
        duration: s.duration,
      }));
      const startIdx = Math.max(0, searchQueue.findIndex((s) => s.id === song.id));
      setPlaylistQueue(searchQueue, startIdx, {
        id: "search",
        title: "Search Results",
      });

      if (color) setAccentColor(color);
      setIsPlaying(true);

      syncLockScreenControls(player, {
        title: song.title,
        artist: song.artist,
        ...(song.album ? { album: song.album } : {}),
        ...(song.thumbnail ? { artworkUrl: song.thumbnail } : {}),
      });

      void recordPlayStart({
        source: "streaming",
        videoId: song.id,
        title: song.title,
        artist: song.artist,
        ...(song.album ? { album: song.album } : {}),
        ...(song.thumbnail ? { artworkUrl: song.thumbnail } : {}),
        ...(song.duration ? { duration: song.duration } : {}),
        playbackContext: "search",
      });
    } catch (err) {
      console.error("SearchScreen play error:", err);
    }
  };

  const showDiscoveryLanding =
    !hasSearched && !(showSuggestions && suggestions.length > 0);

  return (
    <DynamicBackground idleColors={["#0f234d", "#08122b", "#05070e"]}>
      <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
        {/* Header + Search Input */}
        <View className="px-5 pt-4 pb-2">
          <GradientHeading fontSize={34} lineHeight={42} letterSpacing={-0.9}>
            Search
          </GradientHeading>

          <View
            style={{
              marginTop: 14,
              height: 46,
              borderRadius: 23,
              backgroundColor: "rgba(255,255,255,0.07)",
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.12)",
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: 15,
            }}
          >
            <Search size={17} color="rgba(255,255,255,0.65)" />
            <TextInput
              ref={inputRef}
              value={query}
              onChangeText={(text) => {
                setQuery(text);
                if (!text.trim()) {
                  handleClear();
                } else {
                  setShowSuggestions(true);
                }
              }}
              onFocus={() => {
                if (query.trim()) setShowSuggestions(true);
              }}
              onSubmitEditing={() => void runSearch(query)}
              placeholder="Songs, artists, albums..."
              placeholderTextColor="rgba(255,255,255,0.45)"
              returnKeyType="search"
              autoCorrect={false}
              style={{
                flex: 1,
                marginLeft: 10,
                color: "#ffffff",
                fontSize: 14,
                fontFamily: "Inter_400Regular",
              }}
            />
            {isLoading ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : query.length > 0 ? (
              <Pressable
                onPress={handleClear}
                hitSlop={8}
                accessibilityLabel="Clear search"
              >
                <X size={16} color="rgba(255,255,255,0.7)" />
              </Pressable>
            ) : null}
          </View>

          {/* 3 Filter Pills when showing results */}
          {hasSearched && !showSuggestions && (
            <View className="flex-row gap-2 mt-3.5">
              {FILTER_TABS.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <Pressable
                    key={tab.id}
                    onPress={() => setActiveTab(tab.id)}
                    className={`px-3.5 py-2 rounded-full border ${
                      selected
                        ? "bg-white border-white"
                        : "bg-white/5 border-white/15"
                    }`}
                  >
                    <Text
                      className={`font-inter-semibold text-xs ${
                        selected ? "text-[#0a1633]" : "text-white/85"
                      }`}
                    >
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        {errorMsg ? (
          <View className="px-5 py-8 items-center">
            <Text className="font-inter text-red-400 text-sm text-center">
              {errorMsg}
            </Text>
          </View>
        ) : showSuggestions && suggestions.length > 0 ? (
          <FlatList
            data={suggestions}
            keyExtractor={(item) => item}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 190 }}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  setQuery(item);
                  void runSearch(item);
                }}
                className="flex-row items-center py-3.5 border-b border-white/10 active:opacity-70"
              >
                <Search size={15} color="rgba(255,255,255,0.55)" />
                <Text
                  className="font-inter text-white text-sm ml-3 flex-1"
                  numberOfLines={1}
                >
                  {item}
                </Text>
                <ArrowUpLeft size={15} color="rgba(255,255,255,0.45)" />
              </Pressable>
            )}
          />
        ) : showDiscoveryLanding ? (
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 185 }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  setTimeout(() => setRefreshing(false), 500);
                }}
                tintColor="#ffffff"
                colors={["#ffffff"]}
                progressBackgroundColor="#18181b"
              />
            }
          >
            <View className="px-5">
              {/* Browse 2x2 Grid */}
              <View className="mt-5">
                <Text className="font-inter-bold text-white text-[18px] mb-3">
                  Browse
                </Text>

                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    rowGap: 10,
                  }}
                >
                  {BROWSE_ITEMS.map(({ id, label, tab, Icon, iconColor, cardClass }) => (
                    <Pressable
                      key={id}
                      onPress={() => {
                        const q = query.trim() || "Top Hits";
                        setQuery(q);
                        void runSearch(q, tab);
                      }}
                      className={`w-[48.5%] h-[52px] border rounded-2xl flex-row items-center px-3.5 active:opacity-75 ${cardClass}`}
                    >
                      <Icon size={18} color={iconColor} strokeWidth={1.8} />
                      <Text
                        className="font-inter-medium text-white text-[14px] ml-2.5 flex-1"
                        numberOfLines={1}
                      >
                        {label}
                      </Text>
                      <ChevronRight
                        size={15}
                        color="rgba(255,255,255,0.45)"
                        strokeWidth={1.8}
                      />
                    </Pressable>
                  ))}
                </View>
              </View>

              {/* Popular Searches */}
              <View className="mt-7">
                <Text className="font-inter-bold text-white text-[18px] mb-3">
                  Popular Searches
                </Text>

                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    gap: 8,
                  }}
                >
                  {POPULAR_SEARCHES.map((term) => (
                    <Pressable
                      key={term}
                      onPress={() => {
                        setQuery(term);
                        void runSearch(term, "songs");
                      }}
                      style={({ pressed }) => ({
                        paddingHorizontal: 14,
                        paddingVertical: 8,
                        borderRadius: 999,
                        backgroundColor: pressed
                          ? "rgba(255,255,255,0.14)"
                          : "rgba(255,255,255,0.06)",
                        borderWidth: 1,
                        borderColor: "rgba(255,255,255,0.1)",
                      })}
                    >
                      <Text className="font-inter-medium text-white/85 text-[12.5px]">
                        {term}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>

            {/* Trending Now */}
            <View className="mt-7">
              <View className="flex-row items-center justify-between px-5 mb-3.5">
                <Text className="font-inter-bold text-white text-[18px]">
                  Trending Now
                </Text>
                <Pressable
                  onPress={() => {
                    setQuery("Trending");
                    void runSearch("Trending", "songs");
                  }}
                  className="active:opacity-70"
                >
                  <Text className="font-inter-medium text-white/60 text-[12.5px]">
                    See All
                  </Text>
                </Pressable>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
              >
                {TRENDING_CARDS.map((card) => (
                  <Pressable
                    key={card.id}
                    onPress={() => {
                      setQuery(card.title);
                      void runSearch(card.title, "songs");
                    }}
                    style={({ pressed }) => ({
                      width: 122,
                      opacity: pressed ? 0.82 : 1,
                    })}
                  >
                    <LinearGradient
                      colors={card.colors}
                      start={{ x: 0.1, y: 0 }}
                      end={{ x: 0.9, y: 1 }}
                      style={{
                        width: 122,
                        height: 122,
                        borderRadius: 14,
                        overflow: "hidden",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {card.badgeText && (
                        <Text className="font-inter-bold text-[#e7c6e8] text-xl tracking-widest">
                          {card.badgeText}
                        </Text>
                      )}
                    </LinearGradient>

                    <Text
                      className="font-inter-semibold text-white text-[13px] mt-2"
                      numberOfLines={1}
                    >
                      {card.title}
                    </Text>
                    <Text
                      className="font-inter text-white/55 text-[11.5px] mt-0.5"
                      numberOfLines={1}
                    >
                      {card.subtitle}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          </ScrollView>
        ) : activeTab === "songs" ? (
          <FlatList
            data={songs}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingTop: 8,
              paddingBottom: 195,
            }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  if (!query.trim()) return;
                  setRefreshing(true);
                  void runSearch(query, "songs").finally(() =>
                    setRefreshing(false)
                  );
                }}
                tintColor="#ffffff"
                colors={["#ffffff"]}
                progressBackgroundColor="#18181b"
              />
            }
            ListEmptyComponent={
              isLoading ? (
                <TrackListSkeleton count={6} />
              ) : (
                <View className="items-center py-16">
                  <Music size={30} color="rgba(255,255,255,0.3)" />
                  <Text className="font-inter text-white/50 text-sm mt-3">
                    No songs found
                  </Text>
                </View>
              )
            }
            renderItem={({ item }) => {
              const isActive = currentSong?.id === item.id;
              const isTrackPlaying = isActive && isPlaying;
              return (
                <Pressable
                  onPress={() => void handlePlaySong(item)}
                  className={`flex-row items-center p-2.5 mb-2 rounded-2xl border ${
                    isActive
                      ? "bg-white/10 border-white/20"
                      : "bg-white/5 border-white/5"
                  }`}
                >
                  <Image
                    source={{ uri: item.thumbnail }}
                    className="w-12 h-12 rounded-xl bg-white/10 mr-3"
                    resizeMode="cover"
                  />
                  <View className="flex-1 min-w-0 pr-2.5">
                    <Text
                      className="font-inter-semibold text-white text-sm"
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text
                      className="font-inter text-white/60 text-xs mt-0.5"
                      numberOfLines={1}
                    >
                      {item.artist}
                      {item.album ? ` • ${item.album}` : ""}
                      {item.duration > 0
                        ? ` • ${item.durationText || formatDuration(item.duration)}`
                        : ""}
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    {(() => {
                      const dl = downloadItems.find(
                        (d) => d.videoId === item.id || d.id === `yt_${item.id}`
                      );
                      return (
                        <Pressable
                          onPress={() =>
                            void downloadSongByVideoId({
                              videoId: item.id,
                              title: item.title,
                              artist: item.artist,
                              ...(item.album ? { album: item.album } : {}),
                              ...(item.thumbnail ? { artworkUrl: item.thumbnail } : {}),
                              ...(item.duration ? { duration: item.duration } : {}),
                            })
                          }
                          hitSlop={6}
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 17,
                            backgroundColor:
                              dl?.status === "completed"
                                ? "rgba(34,197,94,0.2)"
                                : "rgba(255,255,255,0.08)",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          {dl?.status === "downloading" ? (
                            <ActivityIndicator size="small" color="#fff" />
                          ) : dl?.status === "completed" ? (
                            <Check size={14} color="#86efac" />
                          ) : (
                            <Download size={14} color="#fff" />
                          )}
                        </Pressable>
                      );
                    })()}
                    <View
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 17,
                        backgroundColor: isActive
                          ? accentColor
                          : "rgba(255,255,255,0.1)",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {isTrackPlaying ? (
                        <Pause size={14} color="#fff" fill="#fff" />
                      ) : (
                        <Play
                          size={14}
                          color="#fff"
                          fill="#fff"
                          style={{ marginLeft: 1.5 }}
                        />
                      )}
                    </View>
                  </View>
                </Pressable>
              );
            }}
          />
        ) : activeTab === "artists" ? (
          <FlatList
            data={artists}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingTop: 8,
              paddingBottom: 195,
            }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  if (!query.trim()) return;
                  setRefreshing(true);
                  void runSearch(query, "artists").finally(() =>
                    setRefreshing(false)
                  );
                }}
                tintColor="#ffffff"
                colors={["#ffffff"]}
                progressBackgroundColor="#18181b"
              />
            }
            ListEmptyComponent={
              isLoading ? (
                <TrackListSkeleton count={6} />
              ) : (
                <View className="items-center py-16">
                  <User size={30} color="rgba(255,255,255,0.3)" />
                  <Text className="font-inter text-white/50 text-sm mt-3">
                    No artists found
                  </Text>
                </View>
              )
            }
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  setQuery(item.name);
                  void runSearch(item.name, "songs");
                }}
                className="flex-row items-center p-2.5 mb-2 rounded-2xl bg-white/5 border border-white/5"
              >
                <Image
                  source={{ uri: item.thumbnail }}
                  className="w-12 h-12 rounded-full bg-white/10 mr-3"
                  resizeMode="cover"
                />
                <View className="flex-1 min-w-0">
                  <Text
                    className="font-inter-semibold text-white text-sm"
                    numberOfLines={1}
                  >
                    {item.name}
                  </Text>
                  <Text
                    className="font-inter text-white/60 text-xs mt-0.5"
                    numberOfLines={1}
                  >
                    {item.subtitle || "Artist"}
                  </Text>
                </View>
              </Pressable>
            )}
          />
        ) : (
          <FlatList
            data={collections}
            keyExtractor={(item) => `${item.kind}-${item.id}`}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingTop: 8,
              paddingBottom: 195,
            }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  if (!query.trim()) return;
                  setRefreshing(true);
                  void runSearch(query, activeTab).finally(() =>
                    setRefreshing(false)
                  );
                }}
                tintColor="#ffffff"
                colors={["#ffffff"]}
                progressBackgroundColor="#18181b"
              />
            }
            ListEmptyComponent={
              isLoading ? (
                <TrackListSkeleton count={6} />
              ) : (
                <View className="items-center py-16">
                  <Disc size={30} color="rgba(255,255,255,0.3)" />
                  <Text className="font-inter text-white/50 text-sm mt-3">
                    No albums or playlists found
                  </Text>
                </View>
              )
            }
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  if (item.kind === "playlist") {
                    navigation.navigate("Playlist", {
                      playlistId: item.id,
                      title: item.title,
                      subtitle: item.subtitle,
                      thumbnail: item.thumbnail,
                    });
                    return;
                  }
                  const q = `${item.title} ${item.subtitle}`.trim();
                  setQuery(q);
                  void runSearch(q, "songs");
                }}
                className="flex-row items-center p-2.5 mb-2 rounded-2xl bg-white/5 border border-white/5"
              >
                <Image
                  source={{ uri: item.thumbnail }}
                  className="w-12 h-12 rounded-xl bg-white/10 mr-3"
                  resizeMode="cover"
                />
                <View className="flex-1 min-w-0">
                  <Text
                    className="font-inter-semibold text-white text-sm"
                    numberOfLines={1}
                  >
                    {item.title}
                  </Text>
                  <Text
                    className="font-inter text-white/60 text-xs mt-0.5"
                    numberOfLines={1}
                  >
                    {item.kind === "album" ? "Album" : "Playlist"}
                    {item.subtitle ? ` • ${item.subtitle}` : ""}
                    {item.year ? ` • ${item.year}` : ""}
                  </Text>
                </View>
              </Pressable>
            )}
          />
        )}
      </SafeAreaView>
    </DynamicBackground>
  );
}
