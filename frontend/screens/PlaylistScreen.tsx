import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from "@react-navigation/native";
import {
  ChevronLeft,
  Disc,
  Pause,
  Play,
  Shuffle,
} from "lucide-react-native";
import { DynamicBackground } from "../components/DynamicBackground";
import { GradientHeading } from "../components/GradientHeading";
import { TrackListSkeleton } from "../components/Skeleton";
import type { RootStackParamList } from "../navigation/navigation-ref";
import { usePlayerStore } from "../store/player-store";
import {
  getPlaylistDetails,
  recordRecentPlaylist,
  type FeedTrack,
} from "../util/services/music-api";
import { playQueueSong } from "../util/play-track";
import type { Song } from "../util/services/type";

function toQueueSong(track: FeedTrack): Song {
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    album: track.album,
    coverUrl: track.thumbnail,
    audioUrl: "",
    duration: track.duration,
  };
}

export default function PlaylistScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, "Playlist">>();
  const { playlistId, title: initialTitle, subtitle: initialSubtitle, thumbnail: initialThumb } =
    route.params;

  const [title, setTitle] = useState(initialTitle || "Playlist");
  const [subtitle, setSubtitle] = useState(initialSubtitle || "");
  const [thumbnail, setThumbnail] = useState(initialThumb || "");
  const [tracks, setTracks] = useState<FeedTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const player = usePlayerStore((s) => s.player);
  const currentSong = usePlayerStore((s) => s.currentSong);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const shuffleEnabled = usePlayerStore((s) => s.shuffleEnabled);
  const setIsPlaying = usePlayerStore((s) => s.setIsPlaying);
  const setPlaylistQueue = usePlayerStore((s) => s.setPlaylistQueue);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);

  const loadPlaylist = useCallback(async () => {
    const data = await getPlaylistDetails(playlistId);
    if (data) {
      if (data.title) setTitle(data.title);
      if (data.subtitle) setSubtitle(data.subtitle);
      if (data.thumbnail) setThumbnail(data.thumbnail);
      setTracks(data.tracks);
    }
  }, [playlistId]);

  useEffect(() => {
    setLoading(true);
    void loadPlaylist().finally(() => setLoading(false));
  }, [loadPlaylist]);

  const handlePlayAt = async (index: number, forceShuffle = false) => {
    const target = tracks[index];
    if (!target || !player) return;

    if (currentSong?.id === target.id && !forceShuffle) {
      if (isPlaying) {
        player.pause();
        setIsPlaying(false);
      } else {
        player.play();
        setIsPlaying(true);
      }
      return;
    }

    try {
      setLoadingId(target.id);
      if (forceShuffle && !shuffleEnabled) {
        toggleShuffle();
      }
      const queueSongs = tracks.map(toQueueSong);
      setPlaylistQueue(queueSongs, index, {
        id: playlistId,
        title,
        thumbnail,
      });

      void recordRecentPlaylist({
        playlistId,
        title,
        ...(subtitle ? { subtitle } : {}),
        ...(thumbnail ? { thumbnail } : {}),
      });

      await playQueueSong(queueSongs[index]!, "playlist");
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <DynamicBackground>
      <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
        {/* Top Bar */}
        <View className="px-5 pt-3 pb-2 flex-row items-center">
          <Pressable
            onPress={() => navigation.goBack()}
            hitSlop={10}
            className="w-10 h-10 rounded-full bg-white/10 border border-white/15 items-center justify-center mr-3 active:opacity-80"
          >
            <ChevronLeft size={20} color="#ffffff" />
          </Pressable>
          <Text
            className="font-inter-semibold text-white/80 text-sm flex-1"
            numberOfLines={1}
          >
            Playlist
          </Text>
        </View>

        <FlatList
          data={tracks}
          keyExtractor={(item, idx) => `${item.id}-${idx}`}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingBottom: 185,
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadPlaylist().finally(() => setRefreshing(false));
              }}
              tintColor="#ffffff"
              colors={["#ffffff"]}
              progressBackgroundColor="#18181b"
            />
          }
          ListHeaderComponent={
            <View className="items-center pt-2 pb-5">
              {thumbnail ? (
                <Image
                  source={{ uri: thumbnail }}
                  className="w-48 h-48 rounded-3xl bg-white/10 mb-5"
                  resizeMode="cover"
                />
              ) : (
                <View className="w-48 h-48 rounded-3xl bg-white/10 items-center justify-center mb-5">
                  <Disc size={44} color="rgba(255,255,255,0.45)" />
                </View>
              )}

              <View className="w-full items-center mb-1.5">
                <GradientHeading
                  fontSize={26}
                  lineHeight={32}
                  letterSpacing={-0.6}
                >
                  {title}
                </GradientHeading>
              </View>

              {subtitle ? (
                <Text
                  className="font-inter text-white/60 text-xs text-center mb-1"
                  numberOfLines={2}
                >
                  {subtitle}
                </Text>
              ) : null}

              <Text className="font-inter-medium text-white/45 text-[11px] mb-5">
                {tracks.length} {tracks.length === 1 ? "track" : "tracks"}
              </Text>

              {tracks.length > 0 && (
                <View className="flex-row items-center w-full" style={{ gap: 10 }}>
                  <Pressable
                    onPress={() => void handlePlayAt(0, false)}
                    className="flex-1 h-11 rounded-full bg-white flex-row items-center justify-center active:opacity-85"
                  >
                    <Play size={16} color="#0a1633" fill="#0a1633" />
                    <Text className="font-inter-bold text-[#0a1633] text-sm ml-2">
                      Play All
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      void handlePlayAt(
                        Math.floor(Math.random() * tracks.length),
                        true
                      )
                    }
                    className="flex-1 h-11 rounded-full bg-white/10 border border-white/15 flex-row items-center justify-center active:opacity-85"
                  >
                    <Shuffle size={16} color="#ffffff" />
                    <Text className="font-inter-semibold text-white text-sm ml-2">
                      Shuffle
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>
          }
          ListEmptyComponent={
            loading ? (
              <TrackListSkeleton count={6} />
            ) : (
              <View className="items-center py-12">
                <Text className="font-inter text-white/55 text-sm">
                  No tracks found in this playlist.
                </Text>
              </View>
            )
          }
          renderItem={({ item, index }) => {
            const isActive = currentSong?.id === item.id;
            const isTrackPlaying = isActive && isPlaying;
            return (
              <Pressable
                onPress={() => void handlePlayAt(index, false)}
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
                    {item.artist}
                  </Text>
                </View>
                <View className="w-9 h-9 rounded-full bg-white/10 items-center justify-center ml-2">
                  {loadingId === item.id ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : isTrackPlaying ? (
                    <Pause size={15} color="#ffffff" fill="#ffffff" />
                  ) : (
                    <Play size={15} color="#ffffff" fill="#ffffff" />
                  )}
                </View>
              </Pressable>
            );
          }}
        />
      </SafeAreaView>
    </DynamicBackground>
  );
}
