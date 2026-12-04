import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Asset } from "expo-asset";
import { useFocusEffect } from "@react-navigation/native";
import {
  FolderPlus,
  HardDrive,
  Heart,
  Music,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
} from "lucide-react-native";
import { DynamicBackground } from "../components/DynamicBackground";
import { GradientHeading } from "../components/GradientHeading";
import { TrackListSkeleton } from "../components/Skeleton";
import { usePlayerStore } from "../store/player-store";
import {
  getLikedSongs,
  getSongArtwork,
  getSongUrl,
  recordPlayStart,
  toggleLikeSong,
} from "../util/services/music-api";
import {
  configureBackgroundAudio,
  formatDuration,
  pickLocalAudioFiles,
  scanDeviceAudioFiles,
  syncLockScreenControls,
  type LocalTrack,
} from "../util/services/local-audio";

type LibraryTab = "liked" | "local";

type LikedTrack = {
  id: string;
  title: string;
  artist: string;
  album: string;
  thumbnail: string;
  duration: number;
  color: string;
};

const BUNDLED_TEST_TRACK: LocalTrack = {
  id: "bundled-bts-dna",
  title: "DNA (Offline Test)",
  artist: "BTS",
  uri: "",
  duration: 224,
  filename: "test-bts-dna.m4a",
  source: "picked",
};

export default function DownloadsScreen() {
  const [activeTab, setActiveTab] = useState<LibraryTab>("liked");
  const [likedTracks, setLikedTracks] = useState<LikedTrack[]>([]);
  const [isLoadingLikes, setIsLoadingLikes] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [tracks, setTracks] = useState<LocalTrack[]>([BUNDLED_TEST_TRACK]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [canAskAgain, setCanAskAgain] = useState(true);

  const player = usePlayerStore((s) => s.player);
  const currentSong = usePlayerStore((s) => s.currentSong);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const accentColor = usePlayerStore((s) => s.accentColor);
  const setSong = usePlayerStore((s) => s.setSong);
  const setIsPlaying = usePlayerStore((s) => s.setIsPlaying);
  const setAccentColor = usePlayerStore((s) => s.setAccentColor);
  const setLikedVideoIds = usePlayerStore((s) => s.setLikedVideoIds);

  const loadLikedPlaylist = useCallback(async () => {
    setIsLoadingLikes(true);
    try {
      const data = await getLikedSongs();
      setLikedTracks(data.results);
      setLikedVideoIds(data.likedVideoIds);
    } finally {
      setIsLoadingLikes(false);
    }
  }, [setLikedVideoIds]);

  const loadDeviceAudio = useCallback(async () => {
    setIsScanning(true);
    try {
      const res = await scanDeviceAudioFiles();
      if (!res.granted) {
        setPermissionDenied(!res.requiresDevBuild);
        setCanAskAgain(res.canAskAgain);
        return;
      }

      setPermissionDenied(false);
      setTracks((prev) => {
        const picked = prev.filter((t) => t.source === "picked");
        const seenUris = new Set(picked.map((t) => t.uri));
        const deviceOnly = res.tracks.filter((t) => !seenUris.has(t.uri));
        return [...picked, ...deviceOnly];
      });
    } catch (err) {
      console.warn("Failed to scan device audio:", err);
    } finally {
      setIsScanning(false);
    }
  }, []);

  useEffect(() => {
    configureBackgroundAudio();
    void loadDeviceAudio();
  }, [loadDeviceAudio]);

  useFocusEffect(
    useCallback(() => {
      void loadLikedPlaylist();
    }, [loadLikedPlaylist])
  );

  const handlePickFiles = async () => {
    try {
      const picked = await pickLocalAudioFiles();
      if (picked.length === 0) return;

      setTracks((prev) => {
        const existingUris = new Set(prev.map((t) => t.uri));
        const fresh = picked.filter((t) => !existingUris.has(t.uri));
        return [...fresh, ...prev];
      });
    } catch (err) {
      console.warn("Document picker error:", err);
    }
  };

  const handlePlayLiked = async (track: LikedTrack) => {
    if (!player) return;

    try {
      if (currentSong?.id === track.id) {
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

      const [{ audioUrl, headers }, artwork] = await Promise.all([
        getSongUrl(track.id),
        getSongArtwork(track.id, track.title, track.artist, track.thumbnail),
      ]);

      player.replace({ uri: audioUrl, headers });
      player.play();

      const cleanTitle = artwork?.cleanTitle || track.title;
      const cleanArtist = artwork?.cleanArtist || track.artist;
      const coverUrl = artwork?.artworkUrl || track.thumbnail;
      const resolvedColor = artwork?.color || track.color;

      setSong({
        id: track.id,
        title: cleanTitle,
        artist: cleanArtist,
        album: artwork?.album || track.album || "Liked Songs",
        coverUrl,
        audioUrl,
        duration: track.duration,
      });

      if (resolvedColor) setAccentColor(resolvedColor);
      setIsPlaying(true);

      syncLockScreenControls(player, {
        title: cleanTitle,
        artist: cleanArtist,
        album: artwork?.album || track.album || "Liked Songs",
        ...(coverUrl ? { artworkUrl: coverUrl } : {}),
      });

      void recordPlayStart({
        source: "streaming",
        videoId: track.id,
        title: cleanTitle,
        artist: cleanArtist,
        album: artwork?.album || track.album,
        ...(coverUrl ? { artworkUrl: coverUrl } : {}),
        ...(track.duration ? { duration: track.duration } : {}),
        playbackContext: "playlist",
      });
    } catch (err) {
      console.error("Liked playback error:", err);
    }
  };

  const handleUnlike = async (track: LikedTrack) => {
    setLikedTracks((prev) => prev.filter((t) => t.id !== track.id));
    const res = await toggleLikeSong({ videoId: track.id });
    if (res?.likedVideoIds) {
      setLikedVideoIds(res.likedVideoIds);
    }
  };

  const handlePlayLocal = async (track: LocalTrack) => {
    if (!player) return;

    try {
      if (currentSong?.id === track.id) {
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

      let playbackUri = track.uri;
      if (track.id === BUNDLED_TEST_TRACK.id) {
        const asset = Asset.fromModule(require("../assets/test-bts-dna.m4a"));
        await asset.downloadAsync();
        playbackUri = asset.localUri || asset.uri;
      }

      if (!playbackUri) return;

      player.replace({ uri: playbackUri });
      player.play();

      const localAccent =
        track.id === BUNDLED_TEST_TRACK.id ? "#d5b6d6" : "#4a7c59";

      setSong({
        id: track.id,
        title: track.title,
        artist: track.artist,
        album: "Local Storage",
        coverUrl: "",
        audioUrl: playbackUri,
        duration: track.duration,
      });
      setAccentColor(localAccent);
      setIsPlaying(true);

      syncLockScreenControls(player, {
        title: track.title,
        artist: track.artist,
        album: "Offline Library",
      });

      void recordPlayStart({
        source: "local",
        localTitle: track.title,
        localArtist: track.artist,
        playbackContext: "library",
      });
    } catch (err) {
      console.error("Local playback error:", err);
    }
  };

  const filteredLiked = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return likedTracks;
    return likedTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q)
    );
  }, [likedTracks, searchQuery]);

  const filteredLocal = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.filename.toLowerCase().includes(q)
    );
  }, [tracks, searchQuery]);

  return (
    <DynamicBackground>
      <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
        {/* Header */}
        <View className="px-5 pt-3 pb-3">
          <View className="flex-row items-center justify-between mb-3">
            <View>
              <GradientHeading fontSize={32} lineHeight={38} letterSpacing={-0.8}>
                Library
              </GradientHeading>
              <Text className="font-inter text-white/60 text-xs mt-0.5">
                {activeTab === "liked"
                  ? `${likedTracks.length} liked ${likedTracks.length === 1 ? "song" : "songs"}`
                  : `${tracks.length} offline ${tracks.length === 1 ? "track" : "tracks"}`}
              </Text>
            </View>

            {activeTab === "local" && (
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Pressable
                  onPress={loadDeviceAudio}
                  disabled={isScanning}
                  className="h-9 px-3 rounded-full bg-white/10 border border-white/15 flex-row items-center gap-1.5"
                >
                  {isScanning ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <RefreshCw size={14} color="#fff" />
                  )}
                  <Text className="font-inter-medium text-white text-xs">
                    Scan
                  </Text>
                </Pressable>

                <Pressable
                  onPress={handlePickFiles}
                  className="h-9 px-3 rounded-full bg-white/15 border border-white/20 flex-row items-center gap-1.5"
                >
                  <FolderPlus size={14} color="#fff" />
                  <Text className="font-inter-semibold text-white text-xs">
                    Add File
                  </Text>
                </Pressable>
              </View>
            )}
          </View>

          {/* Liked Songs / Local Files Switcher */}
          <View className="flex-row gap-2 mb-3">
            <Pressable
              onPress={() => setActiveTab("liked")}
              className={`px-4 py-2 rounded-full border ${
                activeTab === "liked"
                  ? "bg-white border-white"
                  : "bg-white/5 border-white/15"
              }`}
            >
              <Text
                className={`font-inter-semibold text-xs ${
                  activeTab === "liked" ? "text-[#111]" : "text-white/85"
                }`}
              >
                Liked Songs
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setActiveTab("local")}
              className={`px-4 py-2 rounded-full border ${
                activeTab === "local"
                  ? "bg-white border-white"
                  : "bg-white/5 border-white/15"
              }`}
            >
              <Text
                className={`font-inter-semibold text-xs ${
                  activeTab === "local" ? "text-[#111]" : "text-white/85"
                }`}
              >
                Local Files
              </Text>
            </Pressable>
          </View>

          {/* Search Filter */}
          <View className="h-11 rounded-full bg-white/10 border border-white/15 flex-row items-center px-3.5">
            <Search size={16} color="rgba(255,255,255,0.6)" />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={
                activeTab === "liked"
                  ? "Filter liked songs..."
                  : "Filter local songs..."
              }
              placeholderTextColor="rgba(255,255,255,0.45)"
              className="flex-1 ml-2.5 text-white text-sm font-inter"
            />
            {searchQuery.length > 0 && (
              <Pressable onPress={() => setSearchQuery("")} hitSlop={8}>
                <X size={15} color="rgba(255,255,255,0.65)" />
              </Pressable>
            )}
          </View>

          {activeTab === "local" && permissionDenied && (
            <View className="mt-3 p-3.5 rounded-2xl bg-amber-400/10 border border-amber-400/25 flex-row items-center gap-3">
              <ShieldAlert size={20} color="#fbbf24" />
              <View className="flex-1">
                <Text className="font-inter-semibold text-white text-xs">
                  Audio permission needed to scan storage
                </Text>
                <Text className="font-inter text-white/65 text-[11px] mt-0.5">
                  Use "Add File" or grant storage access.
                </Text>
              </View>
              <Pressable
                onPress={
                  canAskAgain ? loadDeviceAudio : () => Linking.openSettings()
                }
                className="px-2.5 py-1.5 rounded-xl bg-white/15"
              >
                <Text className="font-inter-semibold text-white text-[11px]">
                  {canAskAgain ? "Allow" : "Settings"}
                </Text>
              </Pressable>
            </View>
          )}
        </View>

        {activeTab === "liked" ? (
          <FlatList
            data={filteredLiked}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingBottom: 195,
            }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  void loadLikedPlaylist().finally(() => setRefreshing(false));
                }}
                tintColor="#ffffff"
                colors={["#ffffff"]}
                progressBackgroundColor="#18181b"
              />
            }
            ListHeaderComponent={
              <LinearGradient
                colors={[accentColor, "rgba(255,255,255,0.08)"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{
                  borderRadius: 20,
                  padding: 16,
                  marginBottom: 14,
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.14)",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <View className="flex-row items-center flex-1 pr-3">
                  <View className="w-12 h-12 rounded-2xl bg-black/30 items-center justify-center mr-3.5">
                    <Heart size={22} color="#ffffff" fill="#ffffff" />
                  </View>
                  <View className="flex-1">
                    <GradientHeading fontSize={19} lineHeight={24} fontFamily="OutfitBold" letterSpacing={-0.4}>
                      Liked Songs Playlist
                    </GradientHeading>
                    <Text className="font-inter text-white/75 text-xs mt-0.5">
                      {likedTracks.length}{" "}
                      {likedTracks.length === 1 ? "track" : "tracks"} saved
                    </Text>
                  </View>
                </View>

                {likedTracks[0] && (
                  <Pressable
                    onPress={() => void handlePlayLiked(likedTracks[0]!)}
                    className="w-10 h-10 rounded-full bg-white items-center justify-center"
                  >
                    <Play
                      size={16}
                      color="#111"
                      fill="#111"
                      style={{ marginLeft: 1.5 }}
                    />
                  </Pressable>
                )}
              </LinearGradient>
            }
            ListEmptyComponent={
              isLoadingLikes ? (
                <TrackListSkeleton count={5} />
              ) : (
                <View className="items-center justify-center py-12">
                  <Heart size={34} color="rgba(255,255,255,0.3)" />
                  <Text className="font-inter-semibold text-white/80 text-base mt-3">
                    No liked songs yet
                  </Text>
                  <Text className="font-inter text-white/50 text-xs text-center mt-1 px-8">
                    Tap the heart on the Player screen to save songs here.
                  </Text>
                </View>
              )
            }
            renderItem={({ item }) => {
              const isActive = currentSong?.id === item.id;
              const isTrackPlaying = isActive && isPlaying;

              return (
                <Pressable
                  onPress={() => void handlePlayLiked(item)}
                  className={`flex-row items-center p-2.5 mb-2 rounded-2xl border ${
                    isActive
                      ? "bg-white/15 border-white/25"
                      : "bg-white/5 border-white/5"
                  }`}
                >
                  <Image
                    source={{ uri: item.thumbnail }}
                    className="w-12 h-12 rounded-xl bg-white/10 mr-3"
                    resizeMode="cover"
                  />

                  <View className="flex-1 min-w-0 pr-2">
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
                      {item.duration > 0
                        ? ` • ${formatDuration(item.duration)}`
                        : ""}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => void handleUnlike(item)}
                    hitSlop={8}
                    className="mr-2.5"
                  >
                    <Heart size={16} color="#ffffff" fill="#ffffff" />
                  </Pressable>

                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 17,
                      backgroundColor: isActive
                        ? accentColor
                        : "rgba(255,255,255,0.12)",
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
        ) : (
          <FlatList
            data={filteredLocal}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingBottom: 195,
            }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  void loadDeviceAudio().finally(() => setRefreshing(false));
                }}
                tintColor="#ffffff"
                colors={["#ffffff"]}
                progressBackgroundColor="#18181b"
              />
            }
            ListEmptyComponent={
              isScanning ? (
                <TrackListSkeleton count={5} />
              ) : (
                <View className="items-center justify-center py-16">
                  <HardDrive size={36} color="rgba(255,255,255,0.3)" />
                  <Text className="font-inter-semibold text-white/80 text-base mt-3">
                    No local audio found
                  </Text>
                  <Text className="font-inter text-white/50 text-xs text-center mt-1 px-8">
                    Tap "Scan" to find MP3/M4A files on your phone or "Add File"
                    to pick one manually.
                  </Text>
                </View>
              )
            }
            renderItem={({ item }) => {
              const isActive = currentSong?.id === item.id;
              const isTrackPlaying = isActive && isPlaying;

              return (
                <Pressable
                  onPress={() => void handlePlayLocal(item)}
                  className={`flex-row items-center p-2.5 mb-2 rounded-2xl border ${
                    isActive
                      ? "bg-white/15 border-white/25"
                      : "bg-white/5 border-white/5"
                  }`}
                >
                  <View
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: 12,
                      backgroundColor: isActive
                        ? accentColor
                        : "rgba(255,255,255,0.08)",
                      alignItems: "center",
                      justifyContent: "center",
                      marginRight: 12,
                    }}
                  >
                    <Music
                      size={20}
                      color={isActive ? "#111" : "rgba(255,255,255,0.7)"}
                    />
                  </View>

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
                      {item.duration > 0
                        ? ` • ${formatDuration(item.duration)}`
                        : ""}
                    </Text>
                  </View>

                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 17,
                      backgroundColor: isActive
                        ? "#ffffff"
                        : "rgba(255,255,255,0.12)",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {isTrackPlaying ? (
                      <Pause
                        size={14}
                        color={isActive ? "#111" : "#fff"}
                        fill={isActive ? "#111" : "#fff"}
                      />
                    ) : (
                      <Play
                        size={14}
                        color={isActive ? "#111" : "#fff"}
                        fill={isActive ? "#111" : "#fff"}
                        style={{ marginLeft: 1.5 }}
                      />
                    )}
                  </View>
                </Pressable>
              );
            }}
          />
        )}
      </SafeAreaView>
    </DynamicBackground>
  );
}
