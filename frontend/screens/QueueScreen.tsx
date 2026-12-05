import {
  FlatList,
  Image,
  Pressable,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import {
  ChevronLeft,
  ListMusic,
  Music,
  Pause,
  Play,
  Repeat,
  Shuffle,
  X,
} from "lucide-react-native";
import { DynamicBackground } from "../components/DynamicBackground";
import { GradientHeading } from "../components/GradientHeading";
import { usePlayerStore } from "../store/player-store";
import { playQueueSong } from "../util/play-track";

export default function QueueScreen() {
  const navigation = useNavigation<any>();
  const currentSong = usePlayerStore((s) => s.currentSong);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const player = usePlayerStore((s) => s.player);
  const setIsPlaying = usePlayerStore((s) => s.setIsPlaying);
  const orderedQueue = usePlayerStore((s) => s.orderedQueue);
  const queueSource = usePlayerStore((s) => s.queueSource);
  const shuffleEnabled = usePlayerStore((s) => s.shuffleEnabled);
  const repeatMode = usePlayerStore((s) => s.repeatMode);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const toggleRepeat = usePlayerStore((s) => s.toggleRepeat);
  const jumpToQueueIndex = usePlayerStore((s) => s.jumpToQueueIndex);
  const removeFromQueue = usePlayerStore((s) => s.removeFromQueue);

  const currentIdx = currentSong
    ? orderedQueue.findIndex((s) => s.id === currentSong.id)
    : -1;

  const upcomingItems = orderedQueue
    .map((song, idx) => ({ song, idx }))
    .filter(({ idx }) => (currentIdx >= 0 ? idx > currentIdx : true));

  const handleTogglePlayCurrent = () => {
    if (!player) return;
    if (isPlaying) {
      player.pause();
      setIsPlaying(false);
    } else {
      player.play();
      setIsPlaying(true);
    }
  };

  const handleJumpAndPlay = async (idx: number) => {
    const target = jumpToQueueIndex(idx);
    if (!target) return;
    await playQueueSong(target, "playlist");
  };

  return (
    <DynamicBackground>
      <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
        {/* Header with Back Button + Shuffle/Repeat */}
        <View className="px-5 pt-2 pb-3 flex-row items-center justify-between">
          <View className="flex-row items-center flex-1 pr-3">
            <Pressable
              onPress={() => navigation.goBack()}
              hitSlop={10}
              accessibilityLabel="Back"
              className="w-10 h-10 rounded-full bg-white/10 border border-white/15 items-center justify-center mr-3 active:opacity-80"
            >
              <ChevronLeft size={20} color="#ffffff" />
            </Pressable>
            <View className="flex-1">
              <GradientHeading fontSize={24} lineHeight={29} fontFamily="OutfitBold">
                Queue
              </GradientHeading>
              <Text className="font-inter text-white/60 text-xs" numberOfLines={1}>
                {queueSource?.title
                  ? `Playing from ${queueSource.title}`
                  : `${orderedQueue.length} tracks`}
              </Text>
            </View>
          </View>

          <View className="flex-row items-center" style={{ gap: 8 }}>
            <Pressable
              onPress={toggleShuffle}
              accessibilityLabel="Toggle shuffle"
              className={`h-9 px-3 rounded-full border flex-row items-center gap-1.5 ${
                shuffleEnabled
                  ? "bg-white border-white"
                  : "bg-white/10 border-white/15"
              }`}
            >
              <Shuffle
                size={14}
                color={shuffleEnabled ? "#111111" : "#ffffff"}
              />
              <Text
                className={`font-inter-semibold text-xs ${
                  shuffleEnabled ? "text-[#111111]" : "text-white"
                }`}
              >
                Shuffle
              </Text>
            </Pressable>

            <Pressable
              onPress={toggleRepeat}
              accessibilityLabel="Toggle repeat"
              className={`w-9 h-9 rounded-full border items-center justify-center ${
                repeatMode === "all"
                  ? "bg-white border-white"
                  : "bg-white/10 border-white/15"
              }`}
            >
              <Repeat
                size={15}
                color={repeatMode === "all" ? "#111111" : "#ffffff"}
              />
            </Pressable>
          </View>
        </View>

        <FlatList
          data={upcomingItems}
          keyExtractor={({ song, idx }) => `${song.id}-${idx}`}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
          ListHeaderComponent={
            <>
              {currentSong && (
                <View className="mb-5">
                  <Text className="font-inter-semibold text-white/60 text-xs uppercase tracking-wider mb-2">
                    Now Playing
                  </Text>
                  <Pressable
                    onPress={handleTogglePlayCurrent}
                    className="flex-row items-center p-3 rounded-2xl bg-white/10 border border-white/20"
                  >
                    {currentSong.coverUrl ? (
                      <Image
                        source={{ uri: currentSong.coverUrl }}
                        className="w-12 h-12 rounded-xl mr-3 bg-white/10"
                      />
                    ) : (
                      <View className="w-12 h-12 rounded-xl mr-3 bg-white/10 items-center justify-center">
                        <Music size={20} color="#fff" />
                      </View>
                    )}
                    <View className="flex-1 pr-2">
                      <Text
                        className="font-inter-bold text-white text-sm"
                        numberOfLines={1}
                      >
                        {currentSong.title}
                      </Text>
                      <Text
                        className="font-inter text-white/65 text-xs mt-0.5"
                        numberOfLines={1}
                      >
                        {currentSong.artist}
                      </Text>
                    </View>
                    <View className="w-9 h-9 rounded-full bg-white items-center justify-center">
                      {isPlaying ? (
                        <Pause size={15} color="#111" fill="#111" />
                      ) : (
                        <Play
                          size={15}
                          color="#111"
                          fill="#111"
                          style={{ marginLeft: 1.5 }}
                        />
                      )}
                    </View>
                  </Pressable>
                </View>
              )}

              <Text className="font-inter-semibold text-white/60 text-xs uppercase tracking-wider mb-2">
                Up Next ({upcomingItems.length})
              </Text>
            </>
          }
          ListEmptyComponent={
            <View className="py-12 items-center">
              <ListMusic size={34} color="rgba(255,255,255,0.3)" />
              <Text className="font-inter-semibold text-white/80 text-base mt-3">
                Queue is empty
              </Text>
              <Text className="font-inter text-white/50 text-xs text-center mt-1 px-6">
                Play a song from a playlist, Liked Songs, Offline Library, or Search to build a queue.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => void handleJumpAndPlay(item.idx)}
              className="flex-row items-center p-2.5 mb-2 rounded-2xl bg-white/5 border border-white/10"
            >
              {item.song.coverUrl ? (
                <Image
                  source={{ uri: item.song.coverUrl }}
                  className="w-11 h-11 rounded-xl mr-3 bg-white/10"
                />
              ) : (
                <View className="w-11 h-11 rounded-xl mr-3 bg-white/10 items-center justify-center">
                  <Music size={18} color="#fff" />
                </View>
              )}
              <View className="flex-1 pr-2">
                <Text
                  className="font-inter-semibold text-white text-sm"
                  numberOfLines={1}
                >
                  {item.song.title}
                </Text>
                <Text
                  className="font-inter text-white/60 text-xs mt-0.5"
                  numberOfLines={1}
                >
                  {item.song.artist}
                </Text>
              </View>
              <Pressable
                onPress={() => removeFromQueue(item.song.id)}
                hitSlop={8}
                className="w-8 h-8 rounded-full bg-white/5 items-center justify-center"
              >
                <X size={14} color="rgba(255,255,255,0.65)" />
              </Pressable>
            </Pressable>
          )}
        />
      </SafeAreaView>
    </DynamicBackground>
  );
}
