import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Keyboard,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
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
  Download,
  Heart,
  Link2,
  ListMusic,
  ListPlus,
  Music,
  Pause,
  Pin,
  Play,
  Radio,
  Search,
  User,
  X,
} from "lucide-react-native";
import type { MainTabParamList } from "../navigation/navigation-ref";
import {
  getRegionalCharts,
  getSavedLyricsList,
  getSongArtwork,
  getThumbnailColor,
  getYtmSuggestions,
  recordPlayStart,
  searchYtm,
  toggleLikeSong,
  type SavedLyricRecord,
} from "../util/services/music-api";
import { usePlayerStore } from "../store/player-store";
import { useDownloadStore } from "../store/download-store";
import { playQueueSong, resolvePlayableAudioSource } from "../util/play-track";
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
  removeRecentSearch,
  togglePinSongPref,
} from "../util/services/local-library-db";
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
  webpageUrl?: string;
  isOfflineMatch?: boolean;
  lyricSnippet?: string;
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

const FILTER_TABS: ReadonlyArray<{ id: FilterTab; label: string }> = [
  { id: "songs", label: "Songs" },
  { id: "artists", label: "Artists" },
  { id: "collections", label: "Albums & Playlists" },
];

const QUICK_VIBE_CHIPS = [
  "Arijit Singh",
  "Indie India",
  "Lo-Fi Chill",
  "K-Pop",
  "Workout",
  "90s Bollywood",
] as const;

const VERSION_MODIFIERS = [
  { id: "original", label: "Original", suffix: "" },
  { id: "acoustic", label: "Acoustic", suffix: "acoustic" },
  { id: "slowed", label: "Slowed + Reverb", suffix: "slowed reverb" },
  { id: "live", label: "Live", suffix: "live" },
  { id: "instrumental", label: "Instrumental", suffix: "instrumental" },
] as const;

type VersionModifierId = (typeof VERSION_MODIFIERS)[number]["id"];

function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  const match = trimmed.match(
    /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|music\.youtube\.com\/watch\?v=)([a-zA-Z0-9_-]{11})/
  );
  return match?.[1] ?? null;
}

export default function SearchScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<MainTabParamList, "Discover">>();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [query, setQuery] = useState("");
  const [baseQuery, setBaseQuery] = useState("");
  const [activeModifier, setActiveModifier] =
    useState<VersionModifierId>("original");
  const [queueMode, setQueueMode] = useState(false);
  const [activeTab, setActiveTab] = useState<FilterTab>("songs");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    getRecentSearches()
  );
  const [trendingTracks, setTrendingTracks] = useState<YtmSong[]>([]);
  const [savedLyricsCache, setSavedLyricsCache] = useState<SavedLyricRecord[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const [songs, setSongs] = useState<YtmSong[]>([]);
  const [artists, setArtists] = useState<YtmArtist[]>([]);
  const [collections, setCollections] = useState<YtmCollection[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [actionSong, setActionSong] = useState<YtmSong | null>(null);

  const player = usePlayerStore((s) => s.player);
  const currentSong = usePlayerStore((s) => s.currentSong);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const accentColor = usePlayerStore((s) => s.accentColor);
  const likedVideoIds = usePlayerStore((s) => s.likedVideoIds);
  const setSong = usePlayerStore((s) => s.setSong);
  const setIsPlaying = usePlayerStore((s) => s.setIsPlaying);
  const setAccentColor = usePlayerStore((s) => s.setAccentColor);
  const setPlaylistQueue = usePlayerStore((s) => s.setPlaylistQueue);
  const enqueueNext = usePlayerStore((s) => s.enqueueNext);
  const enqueueLast = usePlayerStore((s) => s.enqueueLast);
  const setLikedVideoIds = usePlayerStore((s) => s.setLikedVideoIds);

  const downloadItems = useDownloadStore((s) => s.items);
  const downloadSongByVideoId = useDownloadStore((s) => s.downloadSongByVideoId);

  const downloadedIds = useMemo(() => {
    const set = new Set<string>();
    for (const d of downloadItems) {
      if (d.status === "completed") {
        set.add(d.videoId || d.id);
      }
    }
    return set;
  }, [downloadItems]);

  const pastedVideoId = useMemo(() => extractYouTubeVideoId(query), [query]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 1800);
  }, []);

  const loadLandingData = useCallback(async () => {
    const [charts, lyricsList] = await Promise.all([
      getRegionalCharts().catch(() => ({ results: [] })),
      getSavedLyricsList().catch(() => []),
    ]);
    setTrendingTracks(
      (charts.results || []).slice(0, 10).map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        album: t.album || "",
        duration: t.duration || 0,
        durationText: t.duration ? formatDuration(t.duration) : "",
        thumbnail: t.thumbnail || "",
      }))
    );
    setSavedLyricsCache(lyricsList);
  }, []);

  useEffect(() => {
    void loadLandingData();
  }, [loadLandingData]);

  const runSearch = useCallback(
    async (
      rawQuery: string,
      preferredTab?: FilterTab,
      modifierId?: VersionModifierId
    ) => {
      const trimmed = rawQuery.trim();
      if (!trimmed) return;

      Keyboard.dismiss();
      setShowSuggestions(false);
      setHasSearched(true);
      setIsLoading(true);
      setSearchError(null);
      if (preferredTab) setActiveTab(preferredTab);

      const modId = modifierId ?? "original";
      if (modifierId === undefined) {
        setBaseQuery(trimmed);
        setActiveModifier("original");
      }

      const mod = VERSION_MODIFIERS.find((m) => m.id === modId);
      const effectiveQuery =
        mod && mod.suffix ? `${trimmed} ${mod.suffix}` : trimmed;

      setRecentSearches(addRecentSearch(trimmed));

      try {
        const data = await searchYtm(effectiveQuery, "all");
        setSongs(data.songs || []);
        setArtists(data.artists || []);
        setCollections(data.collections || []);
      } catch (err) {
        console.warn("YTM search failed:", err);
        setSearchError("Online search unavailable — showing matches on your phone.");
        setSongs([]);
        setArtists([]);
        setCollections([]);
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  // Instant hybrid matches from Offline Library + Saved Lyrics
  const localMatches = useMemo<YtmSong[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q || !hasSearched) return [];

    const seen = new Set<string>();
    const results: YtmSong[] = [];

    for (const d of downloadItems) {
      if (d.status !== "completed") continue;
      const hay = `${d.title} ${d.artist} ${d.album}`.toLowerCase();
      if (hay.includes(q)) {
        const id = d.videoId || d.id;
        seen.add(id);
        results.push({
          id,
          title: d.title,
          artist: d.artist,
          album: d.album || "Offline Library",
          duration: d.duration,
          durationText: d.duration ? formatDuration(d.duration) : "",
          thumbnail: d.artwork || "",
          isOfflineMatch: true,
        });
      }
    }

    for (const lyr of savedLyricsCache) {
      if (seen.has(lyr.videoId)) continue;
      const hay = `${lyr.title} ${lyr.artist} ${lyr.plainLyrics}`.toLowerCase();
      if (hay.includes(q)) {
        const line =
          lyr.plainLyrics
            .split("\n")
            .find((ln) => ln.toLowerCase().includes(q))
            ?.trim() || "Matched in saved lyrics";
        seen.add(lyr.videoId);
        results.push({
          id: lyr.videoId,
          title: lyr.title,
          artist: lyr.artist,
          album: lyr.album || "",
          duration: 0,
          durationText: "",
          thumbnail: lyr.thumbnail || "",
          lyricSnippet: line,
        });
      }
    }

    return results.slice(0, 6);
  }, [query, hasSearched, downloadItems, savedLyricsCache]);

  const combinedSongs = useMemo(() => {
    if (localMatches.length === 0) return songs;
    const localIds = new Set(localMatches.map((m) => m.id));
    return [...localMatches, ...songs.filter((s) => !localIds.has(s.id))];
  }, [localMatches, songs]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed || hasSearched || pastedVideoId) {
      setSuggestions([]);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      const list = await getYtmSuggestions(trimmed);
      if (!cancelled) {
        setSuggestions(list);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, hasSearched, pastedVideoId]);

  useFocusEffect(
    useCallback(() => {
      setRecentSearches(getRecentSearches());
      const initialQuery = route.params?.initialQuery;
      const autoFocus = route.params?.autoFocus;

      if (initialQuery) {
        setQuery(initialQuery);
        void runSearch(initialQuery, "songs");
        navigation.setParams({ initialQuery: undefined });
      } else if (autoFocus) {
        const timer = setTimeout(() => {
          inputRef.current?.focus();
        }, 120);
        navigation.setParams({ autoFocus: undefined });
        return () => clearTimeout(timer);
      }
    }, [route.params?.initialQuery, route.params?.autoFocus, navigation, runSearch])
  );

  const handleClear = () => {
    setQuery("");
    setBaseQuery("");
    setActiveModifier("original");
    setSuggestions([]);
    setShowSuggestions(false);
    setHasSearched(false);
    setSearchError(null);
    setSongs([]);
    setArtists([]);
    setCollections([]);
  };

  const handlePlaySong = async (song: YtmSong) => {
    if (queueMode) {
      enqueueLast({
        id: song.id,
        title: song.title,
        artist: song.artist,
        coverUrl: song.thumbnail,
        audioUrl: "",
        duration: song.duration,
      });
      showToast(`Added "${song.title}" to queue`);
      return;
    }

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

      const searchQueue = combinedSongs.map((s) => ({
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
      console.error("Search play error:", err);
      showToast("Playback failed");
    }
  };

  const handlePlayPastedLink = async (videoId: string) => {
    if (!player) return;
    try {
      const art = await getSongArtwork(videoId, "YouTube Track", "").catch(() => null);
      const track: YtmSong = {
        id: videoId,
        title: art?.cleanTitle || `YouTube (${videoId})`,
        artist: art?.cleanArtist || "Direct Link",
        album: art?.album || "",
        duration: 0,
        durationText: "",
        thumbnail: art?.artworkUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      };
      await playQueueSong(
        {
          id: track.id,
          title: track.title,
          artist: track.artist,
          coverUrl: track.thumbnail,
          audioUrl: "",
          duration: 0,
        },
        "search"
      );
    } catch {
      showToast("Could not load pasted link");
    }
  };

  const showDiscoveryLanding =
    !hasSearched && !showSuggestions && query.trim().length === 0;

  return (
    <DynamicBackground>
      <SafeAreaView className="flex-1" edges={["top", "left", "right"]}>
        {/* Header + Search Input */}
        <View className="px-5 pt-3 pb-2">
          <View className="flex-row items-center justify-between mb-3">
            <GradientHeading fontSize={32} lineHeight={38} letterSpacing={-0.8}>
              Search
            </GradientHeading>

            <Pressable
              onPress={() => {
                setQueueMode((prev) => {
                  const next = !prev;
                  showToast(next ? "Queue Mode ON: tap songs to queue" : "Queue Mode OFF");
                  return next;
                });
              }}
              className={`px-3 py-1.5 rounded-full border flex-row items-center gap-1.5 ${
                queueMode
                  ? "bg-white border-white"
                  : "bg-white/10 border-white/15"
              }`}
            >
              <ListPlus size={14} color={queueMode ? "#111111" : "#ffffff"} />
              <Text
                className={`font-inter-semibold text-xs ${
                  queueMode ? "text-[#111111]" : "text-white/85"
                }`}
              >
                {queueMode ? "Queueing" : "Queue Mode"}
              </Text>
            </Pressable>
          </View>

          <View className="h-12 rounded-full bg-white/10 border border-white/15 flex-row items-center px-4">
            <Search size={18} color="rgba(255,255,255,0.65)" />
            <TextInput
              ref={inputRef}
              value={query}
              onChangeText={(text) => {
                setQuery(text);
                setHasSearched(false);
                setShowSuggestions(text.trim().length > 0 && !extractYouTubeVideoId(text));
                if (!text.trim()) {
                  handleClear();
                }
              }}
              onFocus={() => {
                if (query.trim().length > 0 && !hasSearched && !pastedVideoId) {
                  setShowSuggestions(true);
                }
              }}
              onSubmitEditing={() => {
                if (pastedVideoId) {
                  void handlePlayPastedLink(pastedVideoId);
                } else {
                  void runSearch(query);
                }
              }}
              placeholder="Songs, artists, lyrics, or paste YouTube link"
              placeholderTextColor="rgba(255,255,255,0.45)"
              returnKeyType="search"
              autoCorrect={false}
              className="flex-1 ml-3 text-white text-sm font-inter"
            />
            {query.length > 0 && (
              <Pressable onPress={handleClear} hitSlop={8}>
                <X size={16} color="rgba(255,255,255,0.65)" />
              </Pressable>
            )}
          </View>

          {/* Pasted YouTube Link Quick Action */}
          {pastedVideoId && (
            <View className="mt-3 p-3.5 rounded-2xl bg-white/10 border border-white/20 flex-row items-center justify-between">
              <View className="flex-row items-center flex-1 pr-3">
                <View className="w-10 h-10 rounded-xl bg-white/15 items-center justify-center mr-3">
                  <Link2 size={18} color="#ffffff" />
                </View>
                <View className="flex-1">
                  <Text className="font-inter-semibold text-white text-sm" numberOfLines={1}>
                    YouTube Link Detected
                  </Text>
                  <Text className="font-inter text-white/60 text-xs" numberOfLines={1}>
                    Video ID: {pastedVideoId}
                  </Text>
                </View>
              </View>
              <View className="flex-row items-center gap-2">
                <Pressable
                  onPress={() =>
                    void downloadSongByVideoId({
                      videoId: pastedVideoId,
                      title: `YouTube (${pastedVideoId})`,
                      artist: "Direct Link",
                      artworkUrl: `https://i.ytimg.com/vi/${pastedVideoId}/hqdefault.jpg`,
                    })
                  }
                  className="w-9 h-9 rounded-full bg-white/15 items-center justify-center"
                >
                  <Download size={15} color="#ffffff" />
                </Pressable>
                <Pressable
                  onPress={() => void handlePlayPastedLink(pastedVideoId)}
                  className="px-3.5 py-2 rounded-full bg-white"
                >
                  <Text className="font-inter-semibold text-[#111111] text-xs">
                    Play
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Filter Tabs */}
          {hasSearched && (
            <View className="flex-row gap-2 mt-3">
              {FILTER_TABS.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <Pressable
                    key={tab.id}
                    onPress={() => setActiveTab(tab.id)}
                    className={`px-3.5 py-1.5 rounded-full border ${
                      selected
                        ? "bg-white border-white"
                        : "bg-white/5 border-white/15"
                    }`}
                  >
                    <Text
                      className={`font-inter-semibold text-xs ${
                        selected ? "text-[#111]" : "text-white/80"
                      }`}
                    >
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          {/* 1-Tap Version Modifier Pills */}
          {hasSearched && activeTab === "songs" && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              className="-mx-5 mt-2.5"
              contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
            >
              {VERSION_MODIFIERS.map((mod) => {
                const active = activeModifier === mod.id;
                return (
                  <Pressable
                    key={mod.id}
                    onPress={() => {
                      setActiveModifier(mod.id);
                      void runSearch(baseQuery || query, "songs", mod.id);
                    }}
                    className={`px-3 py-1 rounded-full border ${
                      active
                        ? "bg-violet-500/30 border-violet-400/60"
                        : "bg-white/5 border-white/10"
                    }`}
                  >
                    <Text
                      className={`font-inter-medium text-[11.5px] ${
                        active ? "text-violet-100" : "text-white/70"
                      }`}
                    >
                      {mod.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>

        {/* Suggestions Dropdown */}
        {showSuggestions && suggestions.length > 0 ? (
          <FlatList
            data={suggestions}
            keyExtractor={(item, idx) => `${item}-${idx}`}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 190 }}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  setQuery(item);
                  void runSearch(item);
                }}
                className="flex-row items-center py-3.5 border-b border-white/5 active:opacity-70"
              >
                <Search size={16} color="rgba(255,255,255,0.5)" />
                <Text
                  className="flex-1 ml-3.5 text-white text-sm font-inter"
                  numberOfLines={1}
                >
                  {item}
                </Text>
                <ArrowUpLeft size={16} color="rgba(255,255,255,0.4)" />
              </Pressable>
            )}
          />
        ) : showDiscoveryLanding ? (
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 185 }}
          >
            <View className="px-5">
              {/* Persistent Recent Searches */}
              {recentSearches.length > 0 && (
                <View className="mt-4">
                  <View className="flex-row items-center justify-between mb-2.5">
                    <Text className="font-inter-bold text-white text-base">
                      Recent Searches
                    </Text>
                    <Pressable
                      onPress={() => setRecentSearches(clearRecentSearches())}
                      className="active:opacity-70"
                    >
                      <Text className="font-inter-medium text-white/55 text-xs">
                        Clear all
                      </Text>
                    </Pressable>
                  </View>

                  <View className="flex-row flex-wrap gap-2">
                    {recentSearches.map((term) => (
                      <View
                        key={term}
                        className="flex-row items-center rounded-full bg-white/10 border border-white/15 pl-3.5 pr-2 py-1.5"
                      >
                        <Pressable
                          onPress={() => {
                            setQuery(term);
                            void runSearch(term, "songs");
                          }}
                        >
                          <Text className="font-inter-medium text-white/90 text-xs mr-1.5">
                            {term}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() =>
                            setRecentSearches(removeRecentSearch(term))
                          }
                          hitSlop={6}
                        >
                          <X size={12} color="rgba(255,255,255,0.6)" />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* Quick Vibe Chips */}
              <View className="mt-6">
                <Text className="font-inter-bold text-white text-base mb-2.5">
                  Explore Vibes
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {QUICK_VIBE_CHIPS.map((term) => (
                    <Pressable
                      key={term}
                      onPress={() => {
                        setQuery(term);
                        void runSearch(term, "songs");
                      }}
                      className="px-3.5 py-2 rounded-full bg-white/5 border border-white/10 active:bg-white/15"
                    >
                      <Text className="font-inter-medium text-white/85 text-xs">
                        {term}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>

            {/* Real Charts (replaces hardcoded gradient boxes) */}
            {trendingTracks.length > 0 && (
              <View className="mt-6">
                <View className="px-5 mb-3">
                  <Text className="font-inter-bold text-white text-base">
                    Trending Charts
                  </Text>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
                >
                  {trendingTracks.map((track) => (
                    <Pressable
                      key={`trend-${track.id}`}
                      onPress={() => void handlePlaySong(track)}
                      onLongPress={() => setActionSong(track)}
                      className="w-[122px] active:opacity-80"
                    >
                      <View className="w-[122px] h-[122px] rounded-xl overflow-hidden bg-white/10">
                        {track.thumbnail ? (
                          <Image
                            source={{ uri: track.thumbnail }}
                            className="w-full h-full"
                            resizeMode="cover"
                          />
                        ) : (
                          <View className="flex-1 items-center justify-center">
                            <Music size={24} color="rgba(255,255,255,0.4)" />
                          </View>
                        )}
                      </View>
                      <Text
                        className="font-inter-semibold text-white text-[13px] mt-2"
                        numberOfLines={1}
                      >
                        {track.title}
                      </Text>
                      <Text
                        className="font-inter text-white/55 text-[11.5px] mt-0.5"
                        numberOfLines={1}
                      >
                        {track.artist}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}
          </ScrollView>
        ) : isLoading ? (
          <View className="pt-3">
            <TrackListSkeleton count={7} />
          </View>
        ) : activeTab === "songs" ? (
          <FlatList
            data={combinedSongs}
            keyExtractor={(item, idx) => `${item.id}-${idx}`}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingTop: 8,
              paddingBottom: 195,
            }}
            ListHeaderComponent={
              searchError ? (
                <View className="mb-3 p-3 rounded-2xl bg-amber-500/15 border border-amber-400/30">
                  <Text className="font-inter text-amber-200 text-xs">
                    {searchError}
                  </Text>
                </View>
              ) : undefined
            }
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  void runSearch(baseQuery || query, activeTab, activeModifier).finally(
                    () => setRefreshing(false)
                  );
                }}
                tintColor="#ffffff"
                colors={["#ffffff"]}
                progressBackgroundColor="#18181b"
              />
            }
            ListEmptyComponent={
              hasSearched ? (
                <View className="items-center justify-center py-16">
                  <Music size={34} color="rgba(255,255,255,0.3)" />
                  <Text className="text-white/70 font-inter-medium text-sm mt-3">
                    No matching songs found
                  </Text>
                </View>
              ) : undefined
            }
            renderItem={({ item }) => {
              const isActive = currentSong?.id === item.id;
              const isTrackPlaying = isActive && isPlaying;
              const isOffline = downloadedIds.has(item.id) || Boolean(item.isOfflineMatch);
              const dl = downloadItems.find(
                (d) => d.videoId === item.id || d.id === `yt_${item.id}`
              );

              return (
                <Pressable
                  onPress={() => void handlePlaySong(item)}
                  onLongPress={() => setActionSong(item)}
                  className={`flex-row items-center p-2.5 mb-2 rounded-2xl border ${
                    isActive
                      ? "bg-white/10 border-white/20"
                      : "bg-white/5 border-white/5"
                  }`}
                >
                  {item.thumbnail ? (
                    <Image
                      source={{ uri: item.thumbnail }}
                      className="w-12 h-12 rounded-xl mr-3 bg-white/10"
                    />
                  ) : (
                    <View className="w-12 h-12 rounded-xl mr-3 bg-white/10 items-center justify-center">
                      <Music size={18} color="#fff" />
                    </View>
                  )}

                  <View className="flex-1 pr-2">
                    <View className="flex-row items-center gap-1.5">
                      {isOffline && (
                        <View className="w-3.5 h-3.5 rounded-full bg-green-600 items-center justify-center">
                          <Check size={9} color="#ffffff" strokeWidth={3} />
                        </View>
                      )}
                      <Text
                        className="font-inter-semibold text-white text-sm flex-1"
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>
                    </View>
                    <Text
                      className="font-inter text-white/60 text-xs mt-0.5"
                      numberOfLines={1}
                    >
                      {item.lyricSnippet
                        ? `Lyrics: "${item.lyricSnippet}"`
                        : `${item.artist}${item.album ? ` • ${item.album}` : ""}${
                            item.duration > 0
                              ? ` • ${item.durationText || formatDuration(item.duration)}`
                              : ""
                          }`}
                    </Text>
                  </View>

                  <View className="flex-row items-center gap-2">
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
                      className={`w-[34px] h-[34px] rounded-full items-center justify-center ${
                        dl?.status === "completed"
                          ? "bg-green-500/20"
                          : "bg-white/10"
                      }`}
                    >
                      {dl?.status === "downloading" ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : dl?.status === "completed" ? (
                        <Check size={14} color="#86efac" />
                      ) : (
                        <Download size={14} color="#fff" />
                      )}
                    </Pressable>

                    <View
                      className="w-[34px] h-[34px] rounded-full items-center justify-center"
                      style={{
                        backgroundColor: isActive
                          ? accentColor
                          : "rgba(255,255,255,0.1)",
                      }}
                    >
                      {queueMode ? (
                        <ListPlus size={14} color="#fff" />
                      ) : isTrackPlaying ? (
                        <Pause size={14} color="#fff" fill="#fff" />
                      ) : (
                        <Play size={14} color="#fff" fill="#fff" />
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
            keyExtractor={(item, idx) => `${item.id}-${idx}`}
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
                  setRefreshing(true);
                  void runSearch(baseQuery || query, activeTab, activeModifier).finally(
                    () => setRefreshing(false)
                  );
                }}
                tintColor="#ffffff"
                colors={["#ffffff"]}
                progressBackgroundColor="#18181b"
              />
            }
            ListEmptyComponent={
              hasSearched ? (
                <View className="items-center justify-center py-16">
                  <User size={34} color="rgba(255,255,255,0.3)" />
                  <Text className="text-white/70 font-inter-medium text-sm mt-3">
                    No artists found
                  </Text>
                </View>
              ) : undefined
            }
            renderItem={({ item }) => (
              <Pressable
                onPress={() =>
                  navigation.navigate("Artist", {
                    artistId: item.id,
                    name: item.name,
                    thumbnail: item.thumbnail,
                  })
                }
                className="flex-row items-center p-2.5 mb-2 rounded-2xl bg-white/5 border border-white/5 active:opacity-80"
              >
                {item.thumbnail ? (
                  <Image
                    source={{ uri: item.thumbnail }}
                    className="w-12 h-12 rounded-full mr-3 bg-white/10"
                  />
                ) : (
                  <View className="w-12 h-12 rounded-full mr-3 bg-white/10 items-center justify-center">
                    <User size={18} color="#fff" />
                  </View>
                )}
                <View className="flex-1">
                  <Text
                    className="font-inter-semibold text-white text-sm"
                    numberOfLines={1}
                  >
                    {item.name}
                  </Text>
                  <Text
                    className="font-inter text-white/55 text-xs mt-0.5"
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
            keyExtractor={(item, idx) => `${item.id}-${idx}`}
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
                  setRefreshing(true);
                  void runSearch(baseQuery || query, activeTab, activeModifier).finally(
                    () => setRefreshing(false)
                  );
                }}
                tintColor="#ffffff"
                colors={["#ffffff"]}
                progressBackgroundColor="#18181b"
              />
            }
            ListEmptyComponent={
              hasSearched ? (
                <View className="items-center justify-center py-16">
                  <ListMusic size={34} color="rgba(255,255,255,0.3)" />
                  <Text className="text-white/70 font-inter-medium text-sm mt-3">
                    No albums or playlists found
                  </Text>
                </View>
              ) : undefined
            }
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  navigation.navigate("Playlist", {
                    playlistId: item.id,
                    title: item.title,
                    subtitle: item.subtitle,
                    thumbnail: item.thumbnail,
                  });
                }}
                className="flex-row items-center p-2.5 mb-2 rounded-2xl bg-white/5 border border-white/5 active:opacity-80"
              >
                {item.thumbnail ? (
                  <Image
                    source={{ uri: item.thumbnail }}
                    className="w-12 h-12 rounded-xl mr-3 bg-white/10"
                  />
                ) : (
                  <View className="w-12 h-12 rounded-xl mr-3 bg-white/10 items-center justify-center">
                    <ListMusic size={18} color="#fff" />
                  </View>
                )}
                <View className="flex-1">
                  <Text
                    className="font-inter-semibold text-white text-sm"
                    numberOfLines={1}
                  >
                    {item.title}
                  </Text>
                  <Text
                    className="font-inter text-white/55 text-xs mt-0.5"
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

      {toastMsg && (
        <View className="absolute bottom-28 self-center px-4 py-2 rounded-full bg-white shadow-lg">
          <Text className="font-inter-semibold text-[#111111] text-xs">
            {toastMsg}
          </Text>
        </View>
      )}

      {/* Long-Press Song Action Sheet */}
      <Modal
        visible={Boolean(actionSong)}
        transparent
        animationType="fade"
        onRequestClose={() => setActionSong(null)}
      >
        <Pressable
          onPress={() => setActionSong(null)}
          className="flex-1 bg-black/70 justify-end"
        >
          <Pressable
            onPress={() => {}}
            className="bg-[#161821] border-t border-white/15 rounded-t-3xl px-5 pt-4 pb-8"
          >
            {actionSong && (
              <>
                <View className="flex-row items-center pb-4 mb-3 border-b border-white/10">
                  {actionSong.thumbnail ? (
                    <Image
                      source={{ uri: actionSong.thumbnail }}
                      className="w-12 h-12 rounded-xl mr-3 bg-white/10"
                    />
                  ) : (
                    <View className="w-12 h-12 rounded-xl mr-3 bg-white/10 items-center justify-center">
                      <Music size={18} color="#fff" />
                    </View>
                  )}
                  <View className="flex-1 pr-2">
                    <Text className="font-inter-bold text-white text-sm" numberOfLines={1}>
                      {actionSong.title}
                    </Text>
                    <Text className="font-inter text-white/60 text-xs mt-0.5" numberOfLines={1}>
                      {actionSong.artist}
                    </Text>
                  </View>
                  <Pressable onPress={() => setActionSong(null)} hitSlop={8}>
                    <X size={18} color="rgba(255,255,255,0.65)" />
                  </Pressable>
                </View>

                <Pressable
                  onPress={() => {
                    enqueueNext({
                      id: actionSong.id,
                      title: actionSong.title,
                      artist: actionSong.artist,
                      coverUrl: actionSong.thumbnail,
                      audioUrl: "",
                      duration: actionSong.duration,
                    });
                    setActionSong(null);
                    showToast("Playing next");
                  }}
                  className="flex-row items-center py-3.5"
                >
                  <Play size={18} color="#ffffff" />
                  <Text className="font-inter-semibold text-white text-sm ml-3.5">
                    Play Next
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    enqueueLast({
                      id: actionSong.id,
                      title: actionSong.title,
                      artist: actionSong.artist,
                      coverUrl: actionSong.thumbnail,
                      audioUrl: "",
                      duration: actionSong.duration,
                    });
                    setActionSong(null);
                    showToast("Added to queue");
                  }}
                  className="flex-row items-center py-3.5"
                >
                  <ListPlus size={18} color="#ffffff" />
                  <Text className="font-inter-semibold text-white text-sm ml-3.5">
                    Add to Queue
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    void downloadSongByVideoId({
                      videoId: actionSong.id,
                      title: actionSong.title,
                      artist: actionSong.artist,
                      ...(actionSong.album ? { album: actionSong.album } : {}),
                      ...(actionSong.thumbnail ? { artworkUrl: actionSong.thumbnail } : {}),
                      ...(actionSong.duration ? { duration: actionSong.duration } : {}),
                    });
                    setActionSong(null);
                  }}
                  className="flex-row items-center py-3.5"
                >
                  <Download
                    size={18}
                    color={downloadedIds.has(actionSong.id) ? "#86efac" : "#ffffff"}
                  />
                  <Text className="font-inter-semibold text-white text-sm ml-3.5">
                    {downloadedIds.has(actionSong.id)
                      ? "Saved Offline"
                      : "Download for Offline"}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    togglePinSongPref({
                      id: actionSong.id,
                      title: actionSong.title,
                      artist: actionSong.artist,
                      thumbnail: actionSong.thumbnail,
                      ...(actionSong.duration ? { duration: actionSong.duration } : {}),
                    });
                    setActionSong(null);
                    showToast("Updated Home pin");
                  }}
                  className="flex-row items-center py-3.5"
                >
                  <Pin size={18} color="#ffffff" />
                  <Text className="font-inter-semibold text-white text-sm ml-3.5">
                    Pin / Unpin on Home
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    const target = actionSong;
                    setActionSong(null);
                    void toggleLikeSong({
                      videoId: target.id,
                      title: target.title,
                      artist: target.artist,
                      ...(target.thumbnail ? { artworkUrl: target.thumbnail } : {}),
                    }).then((res) => {
                      if (res?.likedVideoIds) setLikedVideoIds(res.likedVideoIds);
                    });
                  }}
                  className="flex-row items-center py-3.5"
                >
                  <Heart
                    size={18}
                    color="#ffffff"
                    fill={likedVideoIds.includes(actionSong.id) ? "#ffffff" : "transparent"}
                  />
                  <Text className="font-inter-semibold text-white text-sm ml-3.5">
                    {likedVideoIds.includes(actionSong.id)
                      ? "Remove from Liked"
                      : "Save to Liked Songs"}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    const q = `${actionSong.title} ${actionSong.artist}`;
                    setActionSong(null);
                    setQuery(q);
                    void runSearch(q, "songs");
                  }}
                  className="flex-row items-center py-3.5"
                >
                  <Radio size={18} color="#ffffff" />
                  <Text className="font-inter-semibold text-white text-sm ml-3.5">
                    Find Similar / Radio
                  </Text>
                </Pressable>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </DynamicBackground>
  );
}
