import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import * as Clipboard from "expo-clipboard";
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from "@react-navigation/native";
import { Check, ChevronLeft, Copy, Pause, Play } from "lucide-react-native";
import type { RootStackParamList } from "../navigation/navigation-ref";
import { DUMMY_SAVED_LYRICS } from "../data/saved-lyrics";
import {
  getSongArtwork,
  getSongUrl,
  recordPlayStart,
} from "../util/services/music-api";
import { usePlayerStore } from "../store/player-store";
import {
  configureBackgroundAudio,
  syncLockScreenControls,
} from "../util/services/local-audio";

export default function SavedLyricsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, "SavedLyrics">>();

  const [copied, setCopied] = useState(false);
  const [isLoadingSong, setIsLoadingSong] = useState(false);

  const player = usePlayerStore((s) => s.player);
  const currentSong = usePlayerStore((s) => s.currentSong);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const setSong = usePlayerStore((s) => s.setSong);
  const setIsPlaying = usePlayerStore((s) => s.setIsPlaying);
  const setAccentColor = usePlayerStore((s) => s.setAccentColor);

  const lyricItem = useMemo(
    () =>
      DUMMY_SAVED_LYRICS.find((item) => item.id === route.params?.lyricId) ??
      DUMMY_SAVED_LYRICS[0]!,
    [route.params?.lyricId]
  );

  const isCurrentTrack = currentSong?.id === lyricItem.videoId;
  const isTrackPlaying = isCurrentTrack && isPlaying;

  const handleCopyLyrics = async () => {
    await Clipboard.setStringAsync(
      `${lyricItem.title} — ${lyricItem.artist}\n\n${lyricItem.lyrics}`
    );
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePlaySong = async () => {
    if (!player) return;

    try {
      if (isCurrentTrack) {
        if (isPlaying) {
          player.pause();
          setIsPlaying(false);
        } else {
          player.play();
          setIsPlaying(true);
        }
        return;
      }

      setIsLoadingSong(true);
      await configureBackgroundAudio();

      const [{ audioUrl, headers }, artwork] = await Promise.all([
        getSongUrl(lyricItem.videoId),
        getSongArtwork(lyricItem.videoId, lyricItem.title, lyricItem.artist),
      ]);

      player.replace({ uri: audioUrl, headers });
      player.play();

      const cleanTitle = artwork?.cleanTitle || lyricItem.title;
      const cleanArtist = artwork?.cleanArtist || lyricItem.artist;
      const coverUrl = artwork?.artworkUrl || "";

      setSong({
        id: lyricItem.videoId,
        title: cleanTitle,
        artist: cleanArtist,
        album: artwork?.album || lyricItem.album,
        coverUrl,
        audioUrl,
        duration: 0,
      });

      setAccentColor(artwork?.color || lyricItem.color);
      setIsPlaying(true);

      syncLockScreenControls(player, {
        title: cleanTitle,
        artist: cleanArtist,
        album: artwork?.album || lyricItem.album,
        ...(coverUrl ? { artworkUrl: coverUrl } : {}),
      });

      void recordPlayStart({
        source: "streaming",
        videoId: lyricItem.videoId,
        title: cleanTitle,
        artist: cleanArtist,
        album: artwork?.album || lyricItem.album,
        ...(coverUrl ? { artworkUrl: coverUrl } : {}),
        playbackContext: "library",
      });
    } catch (err) {
      console.error("SavedLyrics play error:", err);
    } finally {
      setIsLoadingSong(false);
    }
  };

  return (
    <LinearGradient
      colors={[lyricItem.color, "#141418", "#0c0c0e"]}
      locations={[0, 0.42, 1]}
      style={{ flex: 1 }}
    >
      <SafeAreaView style={{ flex: 1 }}>
        {/* Top Bar */}
        <View className="flex-row items-center justify-between px-5 pt-2 pb-4">
          <Pressable
            onPress={() => navigation.goBack()}
            hitSlop={10}
            className="w-10 h-10 rounded-full bg-black/25 items-center justify-center active:opacity-75"
          >
            <ChevronLeft size={22} color="#ffffff" />
          </Pressable>

          <Text className="font-inter-semibold text-white/80 text-xs uppercase tracking-widest">
            Saved Lyrics
          </Text>

          <Pressable
            onPress={() => void handleCopyLyrics()}
            className="flex-row items-center px-3.5 py-2 rounded-full bg-white/15 border border-white/20 active:opacity-75"
          >
            {copied ? (
              <Check size={14} color="#86efac" />
            ) : (
              <Copy size={14} color="#ffffff" />
            )}
            <Text className="font-inter-semibold text-white text-xs ml-1.5">
              {copied ? "Copied!" : "Copy"}
            </Text>
          </Pressable>
        </View>

        {/* Song Title & Play Action */}
        <View className="px-6 pb-5 flex-row items-center justify-between">
          <View className="flex-1 pr-4">
            <Text
              className="font-inter-bold text-white text-2xl tracking-tight"
              numberOfLines={1}
            >
              {lyricItem.title}
            </Text>
            <Text
              className="font-inter text-white/75 text-sm mt-0.5"
              numberOfLines={1}
            >
              {lyricItem.artist} • {lyricItem.album}
            </Text>
          </View>

          <Pressable
            onPress={() => void handlePlaySong()}
            disabled={isLoadingSong}
            className="w-12 h-12 rounded-full bg-white items-center justify-center active:scale-95"
          >
            {isLoadingSong ? (
              <ActivityIndicator size="small" color="#111" />
            ) : isTrackPlaying ? (
              <Pause size={20} color="#111" fill="#111" />
            ) : (
              <Play
                size={20}
                color="#111"
                fill="#111"
                style={{ marginLeft: 2 }}
              />
            )}
          </Pressable>
        </View>

        {/* Lyrics Body */}
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 60 }}
        >
          <View className="p-5 rounded-3xl bg-black/25 border border-white/10">
            <Text className="font-inter-medium text-white/95 text-[18px] leading-[30px]">
              {lyricItem.lyrics}
            </Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  );
}
