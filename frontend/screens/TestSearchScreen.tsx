import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Keyboard,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import {
  ArrowUpLeft,
  Disc,
  Music,
  Pause,
  Play,
  Search,
  User,
  X,
} from "lucide-react-native";
import {
  getSongUrl,
  getThumbnailColor,
  getYtmSuggestions,
  recordPlayStart,
  searchYtm,
} from "../util/services/music-api";
import { usePlayerStore } from "../store/player-store";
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

const TABS: Array<{ id: FilterTab; label: string }> = [
  { id: "songs", label: "Songs" },
  { id: "artists", label: "Artists" },
  { id: "collections", label: "Albums/Playlists" },
];

export default function TestSearchScreen() {
  const searchTokenRef = useRef(0);
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<FilterTab>("songs");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [songs, setSongs] = useState<YtmSong[]>([]);
  const [artists, setArtists] = useState<YtmArtist[]>([]);
  const [collections, setCollections] = useState<YtmCollection[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const player = usePlayerStore((s) => s.player);
  const currentSong = usePlayerStore((s) => s.currentSong);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const accentColor = usePlayerStore((s) => s.accentColor);
  const setSong = usePlayerStore((s) => s.setSong);
  const setIsPlaying = usePlayerStore((s) => s.setIsPlaying);
  const setAccentColor = usePlayerStore((s) => s.setAccentColor);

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

  const runSearch = useCallback(async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;

    const token = ++searchTokenRef.current;
    setShowSuggestions(false);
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
      console.error("Test YTM search error:", err);
      setErrorMsg("Search failed. Ensure backend is running on port 5000.");
    } finally {
      if (searchTokenRef.current === token) {
        setIsLoading(false);
      }
    }
  }, []);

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
        getSongUrl(song.id),
        song.thumbnail ? getThumbnailColor(song.id, song.thumbnail) : null,
      ]);

      player.replace({ uri: audioUrl, headers });
      player.play();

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

      setSong({
        id: song.id,
        title: song.title,
        artist: song.artist,
        album: song.album || undefined,
        coverUrl: song.thumbnail,
        audioUrl,
        duration: song.duration,
      });

      if (color) setAccentColor(color);
      setIsPlaying(true);

      syncLockScreenControls(player, {
        title: song.title,
        artist: song.artist,
        ...(song.album ? { album: song.album } : {}),
        ...(song.thumbnail ? { artworkUrl: song.thumbnail } : {}),
      });
    } catch (err) {
      console.error("TestSearch play error:", err);
    }
  };

  return (
    <LinearGradient
      colors={["#0f234d", "#0a1633", "#070b17", "#05070e"]}
      locations={[0, 0.28, 0.62, 1]}
      style={{ flex: 1 }}
    >
      <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
        <View className="px-5 pt-4 pb-3">
          <View className="flex-row items-center justify-between mb-3">
            <Text className="font-inter-bold text-white text-[26px] tracking-tight">
              YT Music Test
            </Text>
            <View className="px-2.5 py-1 rounded-full bg-sky-500/20 border border-sky-400/30">
              <Text className="font-inter-semibold text-sky-300 text-[11px]">
                BETA
              </Text>
            </View>
          </View>

          {/* Search Bar */}
          <View className="h-12 rounded-full bg-white/10 border border-white/15 flex-row items-center px-4">
            <Search size={17} color="rgba(255,255,255,0.7)" />
            <TextInput
              value={query}
              onChangeText={(text) => {
                setQuery(text);
                setShowSuggestions(true);
              }}
              onFocus={() => setShowSuggestions(true)}
              onSubmitEditing={() => runSearch(query)}
              placeholder="Search YouTube Music..."
              placeholderTextColor="rgba(255,255,255,0.45)"
              returnKeyType="search"
              autoCorrect={false}
              className="flex-1 ml-2.5 text-white text-sm font-inter"
            />
            {isLoading ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : query.length > 0 ? (
              <Pressable
                onPress={() => {
                  setQuery("");
                  setSuggestions([]);
                  setSongs([]);
                  setArtists([]);
                  setCollections([]);
                  setShowSuggestions(false);
                }}
                hitSlop={8}
              >
                <X size={16} color="rgba(255,255,255,0.7)" />
              </Pressable>
            ) : null}
          </View>

          {/* 3 Filter Pills */}
          <View className="flex-row gap-2 mt-3.5">
            {TABS.map((tab) => {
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
        </View>

        {errorMsg ? (
          <View className="px-5 py-6">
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
                  runSearch(item);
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
        ) : activeTab === "songs" ? (
          <FlatList
            data={songs}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 195 }}
            ListEmptyComponent={
              !isLoading ? (
                <View className="items-center py-16">
                  <Music size={30} color="rgba(255,255,255,0.3)" />
                  <Text className="font-inter text-white/50 text-sm mt-3">
                    Search a song to test YouTube Music results
                  </Text>
                </View>
              ) : undefined
            }
            renderItem={({ item }) => {
              const isActive = currentSong?.id === item.id;
              const isTrackPlaying = isActive && isPlaying;
              return (
                <Pressable
                  onPress={() => handlePlaySong(item)}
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
                </Pressable>
              );
            }}
          />
        ) : activeTab === "artists" ? (
          <FlatList
            data={artists}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 195 }}
            ListEmptyComponent={
              !isLoading ? (
                <View className="items-center py-16">
                  <User size={30} color="rgba(255,255,255,0.3)" />
                  <Text className="font-inter text-white/50 text-sm mt-3">
                    No artists yet
                  </Text>
                </View>
              ) : undefined
            }
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  setQuery(item.name);
                  setActiveTab("songs");
                  runSearch(item.name);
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
            contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 195 }}
            ListEmptyComponent={
              !isLoading ? (
                <View className="items-center py-16">
                  <Disc size={30} color="rgba(255,255,255,0.3)" />
                  <Text className="font-inter text-white/50 text-sm mt-3">
                    No albums or playlists yet
                  </Text>
                </View>
              ) : undefined
            }
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  const q = `${item.title} ${item.subtitle}`.trim();
                  setQuery(q);
                  setActiveTab("songs");
                  runSearch(q);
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
    </LinearGradient>
  );
}
