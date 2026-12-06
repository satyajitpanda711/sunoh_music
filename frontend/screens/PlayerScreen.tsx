import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import {
  ActivityIndicator,
  View,
  Text,
  Image,
  Pressable,
  ScrollView,
  Dimensions,
  LayoutChangeEvent,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import {
  Check,
  ChevronLeft,
  Download,
  ListMusic,
  MoreHorizontal,
  Heart,
  Shuffle,
  SkipBack,
  Play,
  Pause,
  SkipForward,
  Repeat,
  User,
} from "lucide-react-native";
import { useNavigation } from "@react-navigation/native";
import type { StackNavigationProp } from "@react-navigation/stack";
import { usePlayerStore } from "../store/player-store";
import { useDownloadStore } from "../store/download-store";
import {
  getArtistDetails,
  getThumbnailColor,
  toggleLikeSong,
  type ArtistDetailsResponse,
  type TrackLyricsResponse,
} from "../util/services/music-api";
import { playQueueSong } from "../util/play-track";
import {
  ExpandedLyricsOverlay,
  PlayerLyricsSection,
  type CardRect,
} from "../components/PlayerLyricsSection";
import type { RootStackParamList } from "../navigation/navigation-ref";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

const FALLBACK_COVER =
  "https://upload.wikimedia.org/wikipedia/en/2/2b/BTS_-_Arirang_%28cover%29.png";
const DEFAULT_BG = "#5A6B2C";

function darkenHexColor(hex: string, factor = 0.55): string {
  const clean = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return "#1a1a1f";
  const r = Math.max(12, Math.round(parseInt(clean.slice(0, 2), 16) * factor));
  const g = Math.max(12, Math.round(parseInt(clean.slice(2, 4), 16) * factor));
  const b = Math.max(14, Math.round(parseInt(clean.slice(4, 6), 16) * factor));
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function formatTime(seconds: number): string {
  if (!seconds || isNaN(seconds)) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

/**
 * Ensures extracted background color has enough contrast for white text/icons.
 */
function ensureReadableBg(hex: string): string {
  const clean = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return DEFAULT_BG;

  let r = parseInt(clean.slice(0, 2), 16);
  let g = parseInt(clean.slice(2, 4), 16);
  let b = parseInt(clean.slice(4, 6), 16);

  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (luminance > 0.6) {
    const factor = 0.58 / luminance;
    r = Math.round(r * factor);
    g = Math.round(g * factor);
    b = Math.round(b * factor);
  } else if (luminance < 0.1) {
    r = Math.min(255, r + 24);
    g = Math.min(255, g + 24);
    b = Math.min(255, b + 24);
  }

  return (
    "#" +
    [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")
  );
}

async function extractCoverColor(uri: string, key: string): Promise<string> {
  const backendColor = await getThumbnailColor(key, uri);
  return backendColor ?? DEFAULT_BG;
}

function PillSeekBar() {
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const isLoading = usePlayerStore((s) => s.isLoading);
  const player = usePlayerStore((s) => s.player);
  const setCurrentTime = usePlayerStore((s) => s.setCurrentTime);

  const barWidthSV = useSharedValue(0);
  const progressSV = useSharedValue(0);
  const isScrubbingSV = useSharedValue(false);
  const pulseSV = useSharedValue(0);
  const [scrubTime, setScrubTime] = useState<number | null>(null);

  const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  useEffect(() => {
    if (isLoading) {
      pulseSV.value = 0;
      pulseSV.value = withRepeat(
        withTiming(1, { duration: 1050, easing: Easing.inOut(Easing.ease) }),
        -1,
        false
      );
    } else {
      pulseSV.value = 0;
    }
  }, [isLoading, pulseSV]);

  useEffect(() => {
    if (!isScrubbingSV.value) {
      progressSV.value = withTiming(progress, {
        duration: 220,
        easing: Easing.linear,
      });
    }
  }, [progress, isScrubbingSV, progressSV]);

  const onLayout = (e: LayoutChangeEvent) => {
    barWidthSV.value = e.nativeEvent.layout.width;
  };

  const updateScrubPreview = useCallback(
    (ratio: number) => {
      if (!duration) return;
      setScrubTime(ratio * duration);
    },
    [duration]
  );

  const commitSeek = useCallback(
    (ratio: number) => {
      setScrubTime(null);
      if (!duration || !player) return;
      const target = ratio * duration;
      player.seekTo(target);
      setCurrentTime(target);
    },
    [duration, player, setCurrentTime]
  );

  const pan = Gesture.Pan()
    .activeOffsetX([-4, 4])
    .onBegin((e) => {
      isScrubbingSV.value = true;
      if (barWidthSV.value > 0) {
        const ratio = Math.min(1, Math.max(0, e.x / barWidthSV.value));
        progressSV.value = ratio;
        runOnJS(updateScrubPreview)(ratio);
      }
    })
    .onUpdate((e) => {
      if (barWidthSV.value > 0) {
        const ratio = Math.min(1, Math.max(0, e.x / barWidthSV.value));
        progressSV.value = ratio;
        runOnJS(updateScrubPreview)(ratio);
      }
    })
    .onFinalize(() => {
      isScrubbingSV.value = false;
      runOnJS(commitSeek)(progressSV.value);
    });

  const tap = Gesture.Tap().onEnd((e) => {
    if (barWidthSV.value > 0) {
      const ratio = Math.min(1, Math.max(0, e.x / barWidthSV.value));
      progressSV.value = withTiming(ratio, { duration: 120 });
      runOnJS(commitSeek)(ratio);
    }
  });

  const gesture = Gesture.Race(pan, tap);

  const fillStyle = useAnimatedStyle(() => {
    const minPillWidth = 68;
    const widthPx =
      barWidthSV.value > 0
        ? Math.max(minPillWidth, barWidthSV.value * progressSV.value)
        : minPillWidth;
    return {
      width: widthPx,
    };
  });

  const pulseWaveStyle = useAnimatedStyle(() => {
    const w = barWidthSV.value > 0 ? barWidthSV.value : 300;
    const waveWidth = 110;
    const tx = -waveWidth + (w + waveWidth) * pulseSV.value;
    const opacity = isLoading ? 0.35 + 0.35 * Math.sin(pulseSV.value * Math.PI) : 0;
    return {
      transform: [{ translateX: tx }],
      opacity,
    };
  });

  const displayedTime = scrubTime !== null ? scrubTime : currentTime;

  return (
    <GestureDetector gesture={gesture}>
      <View
        onLayout={onLayout}
        style={{
          height: 50,
          borderRadius: 25,
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.42)",
          backgroundColor: "rgba(255,255,255,0.08)",
          justifyContent: "center",
          overflow: "hidden",
          marginTop: 20,
        }}
      >
        {/* Background dots */}
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            flexDirection: "row",
            justifyContent: "space-evenly",
            alignItems: "center",
            paddingHorizontal: 76,
          }}
        >
          {Array.from({ length: 7 }).map((_, idx) => (
            <View
              key={idx}
              style={{
                width: 3,
                height: 3,
                borderRadius: 1.5,
                backgroundColor: "rgba(255,255,255,0.45)",
              }}
            />
          ))}
        </View>

        {/* Pulse wave loader while resolving/buffering */}
        {isLoading && (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                top: 0,
                bottom: 0,
                left: 0,
                width: 110,
                borderRadius: 25,
                backgroundColor: "rgba(255,255,255,0.28)",
              },
              pulseWaveStyle,
            ]}
          />
        )}

        {/* Filled progress capsule */}
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              borderRadius: 25,
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.55)",
              backgroundColor: "rgba(255,255,255,0.14)",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "flex-end",
              paddingHorizontal: 14,
            },
            fillStyle,
          ]}
        >
          <Text className="font-inter-semibold text-white text-xs">
            {formatTime(displayedTime)}
          </Text>
        </Animated.View>

        {/* Total duration on the right */}
        <Text
          pointerEvents="none"
          style={{ position: "absolute", right: 16 }}
          className="font-inter-medium text-white/90 text-xs"
        >
          {formatTime(duration)}
        </Text>
      </View>
    </GestureDetector>
  );
}

export default function PlayerScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();

  const currentSong = usePlayerStore((s) => s.currentSong);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isLoading = usePlayerStore((s) => s.isLoading);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const player = usePlayerStore((s) => s.player);
  const accentColor = usePlayerStore((s) => s.accentColor);
  const likedVideoIds = usePlayerStore((s) => s.likedVideoIds);
  const shuffleEnabled = usePlayerStore((s) => s.shuffleEnabled);
  const repeatMode = usePlayerStore((s) => s.repeatMode);
  const setIsPlaying = usePlayerStore((s) => s.setIsPlaying);
  const setAccentColor = usePlayerStore((s) => s.setAccentColor);
  const setLikedVideoIds = usePlayerStore((s) => s.setLikedVideoIds);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const toggleRepeat = usePlayerStore((s) => s.toggleRepeat);
  const stepNext = usePlayerStore((s) => s.stepNext);
  const stepPrev = usePlayerStore((s) => s.stepPrev);

  const [bgColor, setBgColor] = useState(() =>
    currentSong ? ensureReadableBg(accentColor) : DEFAULT_BG
  );
  const scrollViewRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const scrollPauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lyricsSectionY, setLyricsSectionY] = useState(0);
  const [expandedOriginRect, setExpandedOriginRect] = useState<CardRect | null>(null);
  const [liveLyricsState, setLiveLyricsState] = useState<{
    lyrics: TrackLyricsResponse | null;
    currentLineIndex: number;
    isSaved: boolean;
    copied: boolean;
    onToggleSave: () => void;
    onCopy: (selectedText?: string) => void;
    onShare: (selectedText?: string) => void;
    onSeek: (seconds: number) => void;
  } | null>(null);
  const [isUserScrolling, setIsUserScrolling] = useState(false);
  const [isInLyricsView, setIsInLyricsView] = useState(false);
  const [artistInfo, setArtistInfo] = useState<ArtistDetailsResponse | null>(null);

  useEffect(() => {
    const rawArtist = currentSong?.artist?.trim();
    if (
      !rawArtist ||
      rawArtist === "-" ||
      rawArtist === "Unknown Artist" ||
      rawArtist === "Direct Link"
    ) {
      setArtistInfo(null);
      return;
    }
    let active = true;
    getArtistDetails({ name: rawArtist })
      .then((res) => {
        if (active) setArtistInfo(res);
      })
      .catch(() => {
        if (active) setArtistInfo(null);
      });
    return () => {
      active = false;
    };
  }, [currentSong?.artist]);

  const liked = Boolean(currentSong?.id && likedVideoIds.includes(currentSong.id));
  const downloadItems = useDownloadStore((s) => s.items);
  const downloadSongByVideoId = useDownloadStore((s) => s.downloadSongByVideoId);
  const downloadRecord = currentSong?.id
    ? downloadItems.find(
        (d) => d.videoId === currentSong.id || d.id === `yt_${currentSong.id}`
      )
    : undefined;

  const handleDownloadCurrent = async () => {
    if (!currentSong?.id) return;
    await downloadSongByVideoId({
      videoId: currentSong.id,
      title: currentSong.title,
      artist: currentSong.artist,
      ...(currentSong.album ? { album: currentSong.album } : {}),
      ...(currentSong.coverUrl ? { artworkUrl: currentSong.coverUrl } : {}),
      ...(currentSong.duration ? { duration: currentSong.duration } : {}),
    });
  };

  const handleToggleLike = async () => {
    if (!currentSong?.id) return;
    // Optimistic update
    const nextIds = liked
      ? likedVideoIds.filter((id) => id !== currentSong.id)
      : [...likedVideoIds, currentSong.id];
    setLikedVideoIds(nextIds);

    const res = await toggleLikeSong({
      videoId: currentSong.id,
      title: currentSong.title,
      artist: currentSong.artist,
      ...(currentSong.album ? { album: currentSong.album } : {}),
      ...(currentSong.coverUrl ? { artworkUrl: currentSong.coverUrl } : {}),
      color: accentColor,
      ...(currentSong.duration ? { duration: currentSong.duration } : {}),
    });
    if (res?.likedVideoIds) {
      setLikedVideoIds(res.likedVideoIds);
    }
  };

  const coverUri = currentSong?.coverUrl || FALLBACK_COVER;

  useEffect(() => {
    if (currentSong && accentColor) {
      setBgColor(ensureReadableBg(accentColor));
    }
  }, [currentSong, accentColor]);

  useEffect(() => {
    if (!currentSong) {
      setBgColor(DEFAULT_BG);
      return;
    }
    let active = true;
    extractCoverColor(coverUri, currentSong.id).then((extracted) => {
      if (!active || !extracted) return;
      const safeColor = ensureReadableBg(extracted);
      setBgColor(safeColor);
      setAccentColor(safeColor);
    });
    return () => {
      active = false;
    };
  }, [coverUri, currentSong?.id, setAccentColor]);

  const togglePlay = () => {
    if (!currentSong || !player) return;
    if (isPlaying) {
      player.pause();
      setIsPlaying(false);
    } else {
      player.play();
      setIsPlaying(true);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: bgColor }}>
      <ScrollView
        ref={scrollViewRef}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={100}
        onScroll={(e) => {
          const y = e.nativeEvent.contentOffset.y;
          const inLyrics = lyricsSectionY > 0 && y >= lyricsSectionY - 220;
          if (inLyrics !== isInLyricsView) {
            setIsInLyricsView(inLyrics);
          }
        }}
        onScrollBeginDrag={() => {
          if (scrollPauseTimerRef.current) {
            clearTimeout(scrollPauseTimerRef.current);
          }
          setIsUserScrolling(true);
        }}
        onScrollEndDrag={() => {
          if (scrollPauseTimerRef.current) {
            clearTimeout(scrollPauseTimerRef.current);
          }
          scrollPauseTimerRef.current = setTimeout(() => {
            setIsUserScrolling(false);
          }, 3500);
        }}
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, 24) + 28,
        }}
      >
        <View style={{ minHeight: SCREEN_HEIGHT - 16 }}>
          {/* Top full-bleed artwork */}
          <View style={{ height: SCREEN_HEIGHT * 0.62, width: "100%" }}>
        <Image
          source={{ uri: coverUri }}
          style={{ width: "100%", height: "100%" }}
          resizeMode="cover"
        />

        {/* Smooth gradient fade into extracted album art color */}
        <LinearGradient
          colors={["transparent", `${bgColor}B8`, bgColor]}
          locations={[0, 0.58, 1]}
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: "52%",
          }}
        />

        {/* Top floating header buttons */}
        <View
          style={{
            position: "absolute",
            top: insets.top + 10,
            left: 20,
            right: 20,
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Pressable
            onPress={() => navigation.goBack()}
            accessibilityLabel="Back"
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.45)",
              backgroundColor: "rgba(255,255,255,0.14)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ChevronLeft size={22} color="#ffffff" />
          </Pressable>

          <Pressable
            accessibilityLabel="More options"
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.45)",
              backgroundColor: "rgba(255,255,255,0.14)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <MoreHorizontal size={22} color="#ffffff" />
          </Pressable>
        </View>
      </View>

      {/* Bottom player info & controls overlapping the gradient */}
      <View
        style={{
          flex: 1,
          marginTop: -96,
          paddingHorizontal: 22,
          paddingBottom: Math.max(insets.bottom, 20) + 12,
          justifyContent: "flex-end",
        }}
      >
        {/* Small thumbnail + Heart row */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            justifyContent: "space-between",
          }}
        >
          <Image
            source={{ uri: coverUri }}
            style={{
              width: 68,
              height: 68,
              borderRadius: 14,
              borderWidth: 1.5,
              borderColor: "rgba(255,255,255,0.5)",
            }}
          />

          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Pressable
              onPress={() => navigation.navigate("Queue" as never)}
              accessibilityLabel="Open Queue"
              style={{
                width: 42,
                height: 42,
                borderRadius: 21,
                borderWidth: 1,
                borderColor: "rgba(255,255,255,0.45)",
                backgroundColor: "rgba(255,255,255,0.08)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ListMusic size={18} color="#ffffff" />
            </Pressable>

            <Pressable
              onPress={() => void handleDownloadCurrent()}
              accessibilityLabel="Download"
              style={{
                width: 42,
                height: 42,
                borderRadius: 21,
                borderWidth: 1,
                borderColor: "rgba(255,255,255,0.45)",
                backgroundColor:
                  downloadRecord?.status === "completed"
                    ? "rgba(34,197,94,0.24)"
                    : "rgba(255,255,255,0.08)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {downloadRecord?.status === "downloading" ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : downloadRecord?.status === "completed" ? (
                <Check size={18} color="#86efac" />
              ) : (
                <Download size={18} color="#ffffff" />
              )}
            </Pressable>

            <Pressable
              onPress={() => void handleToggleLike()}
              accessibilityLabel="Favorite"
              style={{
                width: 42,
                height: 42,
                borderRadius: 21,
                borderWidth: 1,
                borderColor: "rgba(255,255,255,0.45)",
                backgroundColor: liked
                  ? "rgba(255,255,255,0.22)"
                  : "rgba(255,255,255,0.08)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Heart
                size={19}
                color="#ffffff"
                fill={liked ? "#ffffff" : "transparent"}
              />
            </Pressable>
          </View>
        </View>

        {/* Title & Artist */}
        <Text
          className="font-inter-bold text-white"
          style={{ fontSize: 28, marginTop: 14, letterSpacing: -0.4 }}
          numberOfLines={1}
        >
          {currentSong?.title || "Song Not Playing"}
        </Text>
        <Pressable
          disabled={!currentSong?.artist || currentSong.artist === "-"}
          onPress={() => {
            if (!currentSong?.artist) return;
            (navigation as StackNavigationProp<RootStackParamList>).navigate(
              "Artist",
              {
                artistId: artistInfo?.id,
                name: currentSong.artist,
                thumbnail: artistInfo?.thumbnail,
              }
            );
          }}
          className="active:opacity-75"
        >
          <Text
            className="font-inter text-white/85"
            style={{ fontSize: 15, marginTop: 4 }}
            numberOfLines={1}
          >
            {currentSong?.artist || "-"}
          </Text>
        </Pressable>

        {/* Interactive Pill Seek Bar */}
        <PillSeekBar />

        {/* Transport Controls */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: 22,
          }}
        >
          <Pressable
            onPress={toggleShuffle}
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.4)",
              backgroundColor: shuffleEnabled
                ? "rgba(255,255,255,0.25)"
                : "rgba(255,255,255,0.06)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Shuffle size={19} color="#ffffff" />
          </Pressable>

          <Pressable
            onPress={() => {
              if (currentTime > 3 && player) {
                player.seekTo(0);
                return;
              }
              const prevSong = stepPrev();
              if (prevSong) {
                void playQueueSong(prevSong, "playlist");
              } else if (player) {
                player.seekTo(0);
              }
            }}
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.4)",
              backgroundColor: "rgba(255,255,255,0.06)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SkipBack size={20} color="#ffffff" fill="#ffffff" />
          </Pressable>

          <Pressable
            onPress={togglePlay}
            disabled={isLoading}
            style={{
              width: 64,
              height: 64,
              borderRadius: 32,
              backgroundColor: "#ffffff",
              alignItems: "center",
              justifyContent: "center",
              opacity: currentSong ? 1 : 0.6,
            }}
          >
            {isLoading ? (
              <ActivityIndicator size="small" color="#111111" />
            ) : isPlaying ? (
              <Pause size={24} color="#111111" fill="#111111" />
            ) : (
              <Play size={24} color="#111111" fill="#111111" />
            )}
          </Pressable>

          <Pressable
            onPress={() => {
              const nextSong = stepNext();
              if (nextSong) {
                void playQueueSong(nextSong, "playlist");
              }
            }}
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.4)",
              backgroundColor: "rgba(255,255,255,0.06)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SkipForward size={20} color="#ffffff" fill="#ffffff" />
          </Pressable>

          <Pressable
            onPress={toggleRepeat}
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.4)",
              backgroundColor:
                repeatMode === "all"
                  ? "rgba(255,255,255,0.25)"
                  : "rgba(255,255,255,0.06)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Repeat size={19} color="#ffffff" />
          </Pressable>
        </View>

          <Pressable
            onPress={() => {
              if (lyricsSectionY > 0) {
                scrollViewRef.current?.scrollTo({
                  y: lyricsSectionY - 24,
                  animated: true,
                });
              }
            }}
            style={{
              alignSelf: "center",
              marginTop: 18,
              paddingHorizontal: 14,
              paddingVertical: 6,
              borderRadius: 999,
              backgroundColor: "rgba(255,255,255,0.1)",
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.16)",
            }}
          >
            <Text className="font-inter-medium text-white/80 text-xs">
              Scroll for Lyrics ↓
            </Text>
          </Pressable>
      </View>
        </View>

        {/* Vertically Connected Synced Lyrics Section */}
        <View
          onLayout={(e) => setLyricsSectionY(e.nativeEvent.layout.y)}
        >
          <PlayerLyricsSection
            scrollViewRef={scrollViewRef}
            sectionTopY={lyricsSectionY}
            isUserScrolling={isUserScrolling}
            isInLyricsView={isInLyricsView}
            onExpand={({ originRect }) => setExpandedOriginRect(originRect)}
            onSyncUpdate={setLiveLyricsState}
          />
        </View>

        {/* About the Artist Card (darker album-art color) */}
        {currentSong?.artist &&
          currentSong.artist !== "-" &&
          currentSong.artist !== "Unknown Artist" && (
            <Pressable
              onPress={() =>
                (navigation as StackNavigationProp<RootStackParamList>).navigate(
                  "Artist",
                  {
                    artistId: artistInfo?.id,
                    name: artistInfo?.name || currentSong.artist,
                    thumbnail: artistInfo?.thumbnail,
                  }
                )
              }
              style={{
                backgroundColor: darkenHexColor(bgColor, 0.52),
                borderColor: "rgba(255,255,255,0.12)",
              }}
              className="mx-5 mt-5 mb-10 p-5 rounded-3xl border active:opacity-90"
            >
              <Text className="font-inter-bold text-white/90 text-sm mb-3">
                About the artist
              </Text>

              <View className="flex-row items-center">
                <View className="w-14 h-14 rounded-full overflow-hidden bg-white/10 mr-3.5">
                  {artistInfo?.thumbnail ? (
                    <Image
                      source={{ uri: artistInfo.thumbnail }}
                      className="w-full h-full"
                      resizeMode="cover"
                    />
                  ) : (
                    <View className="flex-1 items-center justify-center">
                      <User size={22} color="rgba(255,255,255,0.65)" />
                    </View>
                  )}
                </View>

                <View className="flex-1 pr-2">
                  <Text
                    className="font-inter-bold text-white/90 text-base"
                    numberOfLines={1}
                  >
                    {artistInfo?.name || currentSong.artist}
                  </Text>
                  {!!artistInfo?.subscribers && (
                    <Text
                      className="font-inter text-white/70 text-xs mt-0.5"
                      numberOfLines={1}
                    >
                      {artistInfo.subscribers}
                    </Text>
                  )}
                </View>

                <View className="px-3.5 py-1.5 rounded-full bg-white/15 border border-white/15">
                  <Text className="font-inter-semibold text-white/90 text-xs">
                    Explore
                  </Text>
                </View>
              </View>

              <Text
                className="font-inter text-white/70 text-xs leading-5 mt-3.5"
                numberOfLines={4}
              >
                {artistInfo?.description ||
                  `Tap to explore ${artistInfo?.name || currentSong.artist}'s top tracks, albums, and similar artists.`}
              </Text>
            </Pressable>
          )}
      </ScrollView>

      {expandedOriginRect && liveLyricsState?.lyrics ? (
        <ExpandedLyricsOverlay
          originRect={expandedOriginRect}
          lyrics={liveLyricsState.lyrics}
          currentLineIndex={liveLyricsState.currentLineIndex}
          isSaved={liveLyricsState.isSaved}
          copied={liveLyricsState.copied}
          onToggleSave={liveLyricsState.onToggleSave}
          onCopy={liveLyricsState.onCopy}
          onShare={liveLyricsState.onShare}
          onSeek={liveLyricsState.onSeek}
          onCloseComplete={() => setExpandedOriginRect(null)}
        />
      ) : null}
    </View>
  );
}
