import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from "@react-navigation/native";
import type { StackNavigationProp } from "@react-navigation/stack";
import {
  Check,
  ChevronLeft,
  Download,
  ListPlus,
  Music,
  Pause,
  Pin,
  Play,
  Shuffle,
  User,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react-native";
import { GradientHeading } from "../components/GradientHeading";
import {
  getArtistDetails,
  recordPlayStart,
  updatePreferences,
  type ArtistDetailsResponse,
  type FeedTrack,
} from "../util/services/music-api";
import { playQueueSong } from "../util/play-track";
import { usePlayerStore } from "../store/player-store";
import { useAuthStore } from "../store/auth-store";
import { useDownloadStore } from "../store/download-store";
import {
  getHomePrefs,
  togglePinSongPref,
} from "../util/services/local-library-db";
import type { RootStackParamList } from "../navigation/navigation-ref";

type ArtistRouteProp = RouteProp<RootStackParamList, "Artist">;
type NavProp = StackNavigationProp<RootStackParamList>;

function formatDuration(seconds?: number): string {
  if (!seconds || isNaN(seconds)) return "";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

export default function ArtistScreen() {
  const navigation = useNavigation<NavProp>();
  const route = useRoute<ArtistRouteProp>();
  const { artistId, name: initialName, thumbnail: initialThumb } = route.params;

  const [artist, setArtist] = useState<ArtistDetailsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [followBusy, setFollowBusy] = useState(false);
  const [actionSong, setActionSong] = useState<FeedTrack | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(
    () => new Set(getHomePrefs().pinnedSongs.map((p) => p.id))
  );

  const authUser = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const currentSong = usePlayerStore((s) => s.currentSong);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const shuffleEnabled = usePlayerStore((s) => s.shuffleEnabled);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const setPlaylistQueue = usePlayerStore((s) => s.setPlaylistQueue);
  const enqueueNext = usePlayerStore((s) => s.enqueueNext);
  const enqueueLast = usePlayerStore((s) => s.enqueueLast);

  const downloadItems = useDownloadStore((s) => s.items);
  const downloadSongByVideoId = useDownloadStore((s) => s.downloadSongByVideoId);

  const downloadedIds = useMemo(() => {
    const set = new Set<string>();
    for (const d of downloadItems) {
      if (d.status === "completed") set.add(d.videoId || d.id);
    }
    return set;
  }, [downloadItems]);

  const downloadingIds = useMemo(() => {
    const set = new Set<string>();
    for (const d of downloadItems) {
      if (d.status === "downloading" || d.status === "queued") {
        set.add(d.videoId || d.id);
      }
    }
    return set;
  }, [downloadItems]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 1800);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    getArtistDetails({ artistId, name: initialName })
      .then((res) => {
        if (!active) return;
        if (!res) {
          setError("Could not load artist profile.");
        } else {
          setArtist(res);
        }
      })
      .catch(() => {
        if (active) setError("Could not load artist profile.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [artistId, initialName]);

  const displayName = artist?.name || initialName || "Artist";
  const displayThumb = artist?.thumbnail || initialThumb || "";

  const isFollowing = useMemo(() => {
    const list = authUser?.preferredArtists || [];
    const target = displayName.trim().toLowerCase();
    return list.some((a) => a.trim().toLowerCase() === target);
  }, [authUser?.preferredArtists, displayName]);

  const handleToggleFollow = useCallback(async () => {
    if (followBusy || !displayName) return;
    setFollowBusy(true);
    try {
      const current = authUser?.preferredArtists || [];
      const targetLower = displayName.trim().toLowerCase();
      const next = isFollowing
        ? current.filter((a) => a.trim().toLowerCase() !== targetLower)
        : [...current, displayName];
      const res = await updatePreferences(undefined, next);
      if (res?.user) {
        await updateUser(res.user);
      }
      showToast(isFollowing ? `Unfollowed ${displayName}` : `Following ${displayName}`);
    } catch {
      showToast("Could not update follow status");
    } finally {
      setFollowBusy(false);
    }
  }, [followBusy, displayName, authUser?.preferredArtists, isFollowing, updateUser, showToast]);

  const playFromIndex = useCallback(
    async (index: number, shouldShuffle = false) => {
      const songs = artist?.topSongs || [];
      if (songs.length === 0) return;

      const queueSongs = songs.map((s) => ({
        id: s.id,
        title: s.title,
        artist: s.artist || displayName,
        coverUrl: s.thumbnail,
        audioUrl: "",
        duration: s.duration,
      }));

      if (shouldShuffle && !shuffleEnabled) {
        toggleShuffle();
      }
      const startIdx = shouldShuffle
        ? Math.floor(Math.random() * queueSongs.length)
        : index;
      const chosen = queueSongs[startIdx];
      if (!chosen) return;

      setPlaylistQueue(queueSongs, startIdx, {
        id: artist?.id || displayName,
        title: displayName,
      });
      await playQueueSong(chosen, "playlist");
      void recordPlayStart({
        source: "streaming",
        videoId: chosen.id,
        title: chosen.title,
        artist: chosen.artist,
        artworkUrl: chosen.coverUrl,
        duration: chosen.duration,
        playbackContext: "playlist",
      });
    },
    [artist, displayName, shuffleEnabled, toggleShuffle, setPlaylistQueue]
  );

  return (
    <View className="flex-1 bg-[#0c0c0e]">
      <LinearGradient
        colors={["#27272a", "#141417", "#0c0c0e"]}
        locations={[0, 0.45, 1]}
        className="absolute inset-0"
      />

      <SafeAreaView className="flex-1" edges={["top", "left", "right"]}>
        {/* Top Bar */}
        <View className="flex-row items-center justify-between px-5 pt-2 pb-3">
          <Pressable
            onPress={() => navigation.goBack()}
            hitSlop={10}
            className="w-10 h-10 rounded-full bg-white/10 border border-white/15 items-center justify-center active:opacity-80"
            accessibilityLabel="Back"
          >
            <ChevronLeft size={20} color="#ffffff" />
          </Pressable>

          <Pressable
            onPress={() => void handleToggleFollow()}
            disabled={followBusy}
            className={`h-9 px-4 rounded-full border flex-row items-center gap-1.5 ${
              isFollowing
                ? "bg-white border-white"
                : "bg-white/10 border-white/20"
            }`}
          >
            {isFollowing ? (
              <UserCheck size={14} color="#111111" />
            ) : (
              <UserPlus size={14} color="#ffffff" />
            )}
            <Text
              className={`font-inter-semibold text-xs ${
                isFollowing ? "text-[#111111]" : "text-white"
              }`}
            >
              {isFollowing ? "Following" : "Follow"}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 150 }}
        >
          {/* Artist Hero */}
          <View className="px-5 pt-2 pb-4 items-center">
            <View className="w-36 h-36 rounded-full overflow-hidden bg-white/10 border border-white/15 mb-4">
              {displayThumb ? (
                <Image
                  source={{ uri: displayThumb }}
                  className="w-full h-full"
                  resizeMode="cover"
                />
              ) : (
                <View className="flex-1 items-center justify-center">
                  <User size={44} color="rgba(255,255,255,0.4)" />
                </View>
              )}
            </View>

            <GradientHeading
              fontSize={28}
              lineHeight={34}
              fontFamily="InterBold"
              letterSpacing={-0.6}
            >
              {displayName}
            </GradientHeading>

            {!!artist?.subscribers && (
              <Text className="font-inter text-white/60 text-xs mt-1">
                {artist.subscribers}
              </Text>
            )}

            {/* Play & Shuffle Row */}
            {artist && artist.topSongs.length > 0 && (
              <View className="flex-row items-center gap-3 mt-5">
                <Pressable
                  onPress={() => void playFromIndex(0, false)}
                  className="h-11 px-6 rounded-full bg-white flex-row items-center gap-2 active:opacity-85"
                >
                  <Play size={15} color="#111111" fill="#111111" />
                  <Text className="font-inter-bold text-[#111111] text-sm">
                    Play
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => void playFromIndex(0, true)}
                  className="h-11 px-5 rounded-full bg-white/10 border border-white/15 flex-row items-center gap-2 active:opacity-85"
                >
                  <Shuffle size={15} color="#ffffff" />
                  <Text className="font-inter-semibold text-white text-sm">
                    Shuffle
                  </Text>
                </Pressable>
              </View>
            )}
          </View>

          {loading ? (
            <View className="py-16 items-center">
              <ActivityIndicator size="large" color="#ffffff" />
              <Text className="font-inter text-white/55 text-xs mt-3">
                Loading artist catalog...
              </Text>
            </View>
          ) : error ? (
            <View className="mx-5 mt-4 p-4 rounded-2xl bg-white/5 border border-white/10 items-center">
              <Text className="font-inter text-white/75 text-sm text-center">
                {error}
              </Text>
            </View>
          ) : (
            <>
              {/* Popular Songs */}
              {artist && artist.topSongs.length > 0 && (
                <View className="mt-4 px-5">
                  <Text className="font-inter-bold text-white text-lg mb-3">
                    Popular
                  </Text>
                  {artist.topSongs.map((song, idx) => {
                    const active = currentSong?.id === song.id;
                    const isOffline = downloadedIds.has(song.id);
                    const isDownloading = downloadingIds.has(song.id);
                    return (
                      <Pressable
                        key={`${song.id}-${idx}`}
                        onPress={() => void playFromIndex(idx, false)}
                        onLongPress={() => setActionSong(song)}
                        className={`flex-row items-center p-2.5 mb-2 rounded-2xl border ${
                          active
                            ? "bg-white/15 border-white/25"
                            : "bg-white/5 border-white/5"
                        } active:opacity-80`}
                      >
                        <Text className="font-inter-bold text-white/45 text-xs w-6 text-center mr-2">
                          {idx + 1}
                        </Text>

                        <View className="w-11 h-11 rounded-xl overflow-hidden bg-white/10 mr-3">
                          {song.thumbnail ? (
                            <Image
                              source={{ uri: song.thumbnail }}
                              className="w-full h-full"
                              resizeMode="cover"
                            />
                          ) : (
                            <View className="flex-1 items-center justify-center">
                              <Music size={16} color="rgba(255,255,255,0.4)" />
                            </View>
                          )}
                        </View>

                        <View className="flex-1 pr-2">
                          <Text
                            className="font-inter-semibold text-white text-sm"
                            numberOfLines={1}
                          >
                            {song.title}
                          </Text>
                          <Text
                            className="font-inter text-white/55 text-xs mt-0.5"
                            numberOfLines={1}
                          >
                            {song.album || song.artist || displayName}
                            {song.duration ? ` • ${formatDuration(song.duration)}` : ""}
                          </Text>
                        </View>

                        {isOffline ? (
                          <View className="w-7 h-7 rounded-full bg-emerald-500/20 items-center justify-center mr-1">
                            <Check size={13} color="#4ade80" strokeWidth={2.5} />
                          </View>
                        ) : isDownloading ? (
                          <View className="w-7 h-7 items-center justify-center mr-1">
                            <ActivityIndicator size="small" color="#ffffff" />
                          </View>
                        ) : (
                          <Pressable
                            onPress={() => {
                              void downloadSongByVideoId({
                                videoId: song.id,
                                title: song.title,
                                artist: song.artist || displayName,
                                artworkUrl: song.thumbnail,
                                duration: song.duration,
                              });
                              showToast(`Downloading ${song.title}`);
                            }}
                            hitSlop={8}
                            className="w-8 h-8 rounded-full bg-white/5 items-center justify-center mr-1"
                          >
                            <Download size={14} color="rgba(255,255,255,0.7)" />
                          </Pressable>
                        )}

                        {active && (
                          <View className="w-7 h-7 rounded-full bg-white items-center justify-center">
                            {isPlaying ? (
                              <Pause size={12} color="#111111" fill="#111111" />
                            ) : (
                              <Play size={12} color="#111111" fill="#111111" />
                            )}
                          </View>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              )}

              {/* Albums */}
              {artist && artist.albums.length > 0 && (
                <View className="mt-7">
                  <Text className="font-inter-bold text-white text-lg px-5 mb-3">
                    Albums
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
                  >
                    {artist.albums.map((alb) => (
                      <Pressable
                        key={alb.id}
                        onPress={() =>
                          navigation.navigate("Playlist", {
                            playlistId: alb.id,
                            title: alb.title,
                            subtitle: alb.subtitle || displayName,
                            thumbnail: alb.thumbnail,
                          })
                        }
                        className="w-32 active:opacity-80"
                      >
                        <View className="w-32 h-32 rounded-2xl overflow-hidden bg-white/10 border border-white/10">
                          {alb.thumbnail ? (
                            <Image
                              source={{ uri: alb.thumbnail }}
                              className="w-full h-full"
                              resizeMode="cover"
                            />
                          ) : null}
                        </View>
                        <Text
                          className="font-inter-semibold text-white text-xs mt-2"
                          numberOfLines={1}
                        >
                          {alb.title}
                        </Text>
                        <Text
                          className="font-inter text-white/55 text-[11px] mt-0.5"
                          numberOfLines={1}
                        >
                          {alb.year || alb.subtitle || "Album"}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              )}

              {/* Singles & EPs */}
              {artist && artist.singles.length > 0 && (
                <View className="mt-7">
                  <Text className="font-inter-bold text-white text-lg px-5 mb-3">
                    Singles & EPs
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
                  >
                    {artist.singles.map((s) => (
                      <Pressable
                        key={s.id}
                        onPress={() =>
                          navigation.navigate("Playlist", {
                            playlistId: s.id,
                            title: s.title,
                            subtitle: s.subtitle || displayName,
                            thumbnail: s.thumbnail,
                          })
                        }
                        className="w-32 active:opacity-80"
                      >
                        <View className="w-32 h-32 rounded-2xl overflow-hidden bg-white/10 border border-white/10">
                          {s.thumbnail ? (
                            <Image
                              source={{ uri: s.thumbnail }}
                              className="w-full h-full"
                              resizeMode="cover"
                            />
                          ) : null}
                        </View>
                        <Text
                          className="font-inter-semibold text-white text-xs mt-2"
                          numberOfLines={1}
                        >
                          {s.title}
                        </Text>
                        <Text
                          className="font-inter text-white/55 text-[11px] mt-0.5"
                          numberOfLines={1}
                        >
                          {s.year || s.subtitle || "Single"}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              )}

              {/* Similar Artists */}
              {artist && artist.similarArtists.length > 0 && (
                <View className="mt-7">
                  <Text className="font-inter-bold text-white text-lg px-5 mb-3">
                    Fans Also Like
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ paddingHorizontal: 20, gap: 16 }}
                  >
                    {artist.similarArtists.map((sim) => (
                      <Pressable
                        key={sim.id}
                        onPress={() =>
                          navigation.push("Artist", {
                            artistId: sim.id,
                            name: sim.name,
                            thumbnail: sim.thumbnail,
                          })
                        }
                        className="w-24 items-center active:opacity-80"
                      >
                        <View className="w-24 h-24 rounded-full overflow-hidden bg-white/10 border border-white/15">
                          {sim.thumbnail ? (
                            <Image
                              source={{ uri: sim.thumbnail }}
                              className="w-full h-full"
                              resizeMode="cover"
                            />
                          ) : (
                            <View className="flex-1 items-center justify-center">
                              <User size={24} color="rgba(255,255,255,0.4)" />
                            </View>
                          )}
                        </View>
                        <Text
                          className="font-inter-semibold text-white text-xs mt-2 text-center"
                          numberOfLines={1}
                        >
                          {sim.name}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              )}

              {/* About */}
              {!!artist?.description && (
                <View className="mx-5 mt-7 p-4 rounded-2xl bg-white/5 border border-white/10">
                  <Text className="font-inter-bold text-white/90 text-sm mb-1.5">
                    About {displayName}
                  </Text>
                  <Text className="font-inter text-white/70 text-xs leading-5">
                    {artist.description}
                  </Text>
                </View>
              )}
            </>
          )}
        </ScrollView>
      </SafeAreaView>

      {toast && (
        <View className="absolute bottom-28 self-center px-4 py-2 rounded-full bg-white shadow-lg">
          <Text className="font-inter-semibold text-[#111111] text-xs">
            {toast}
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
                    <Text
                      className="font-inter-bold text-white text-sm"
                      numberOfLines={1}
                    >
                      {actionSong.title}
                    </Text>
                    <Text
                      className="font-inter text-white/60 text-xs mt-0.5"
                      numberOfLines={1}
                    >
                      {actionSong.artist || displayName}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => setActionSong(null)}
                    className="p-1.5 rounded-full bg-white/10"
                  >
                    <X size={16} color="#fff" />
                  </Pressable>
                </View>

                <Pressable
                  onPress={() => {
                    enqueueNext({
                      id: actionSong.id,
                      title: actionSong.title,
                      artist: actionSong.artist || displayName,
                      coverUrl: actionSong.thumbnail,
                      audioUrl: "",
                      duration: actionSong.duration,
                    });
                    setActionSong(null);
                    showToast(`Playing next: ${actionSong.title}`);
                  }}
                  className="flex-row items-center py-3 px-2 rounded-xl active:bg-white/10"
                >
                  <Play size={18} color="#fff" />
                  <Text className="font-inter-medium text-white text-sm ml-3.5">
                    Play Next
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    enqueueLast({
                      id: actionSong.id,
                      title: actionSong.title,
                      artist: actionSong.artist || displayName,
                      coverUrl: actionSong.thumbnail,
                      audioUrl: "",
                      duration: actionSong.duration,
                    });
                    setActionSong(null);
                    showToast(`Added to queue: ${actionSong.title}`);
                  }}
                  className="flex-row items-center py-3 px-2 rounded-xl active:bg-white/10"
                >
                  <ListPlus size={18} color="#fff" />
                  <Text className="font-inter-medium text-white text-sm ml-3.5">
                    Add to Queue
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    const nextPrefs = togglePinSongPref({
                      id: actionSong.id,
                      title: actionSong.title,
                      artist: actionSong.artist || displayName,
                      thumbnail: actionSong.thumbnail,
                      duration: actionSong.duration,
                    });
                    setPinnedIds(new Set(nextPrefs.pinnedSongs.map((p) => p.id)));
                    setActionSong(null);
                    showToast(
                      nextPrefs.pinnedSongs.some((p) => p.id === actionSong.id)
                        ? "Pinned on Home"
                        : "Unpinned from Home"
                    );
                  }}
                  className="flex-row items-center py-3 px-2 rounded-xl active:bg-white/10"
                >
                  <Pin size={18} color="#fff" />
                  <Text className="font-inter-medium text-white text-sm ml-3.5">
                    {pinnedIds.has(actionSong.id)
                      ? "Unpin from Home"
                      : "Pin on Home"}
                  </Text>
                </Pressable>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
