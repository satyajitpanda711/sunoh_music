import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type RefObject,
} from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Bookmark,
  Check,
  ChevronDown,
  Copy,
  Maximize2,
  Music,
  Pause,
  Play,
  Quote,
  Share2,
  SkipBack,
  SkipForward,
} from "lucide-react-native";
import { usePlayerStore } from "../store/player-store";
import { findActiveLyricIndex } from "../util/lyrics-sync";
import { playQueueSong } from "../util/play-track";
import {
  deleteSavedLyrics,
  getSavedLyricsList,
  getTrackLyrics,
  saveTrackLyrics,
  type TrackLyricsResponse,
} from "../util/services/music-api";

export interface CardRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function darkenHex(hex: string, factor: number): string {
  const clean = (hex || "").replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return "#1a2233";
  const r = Math.max(8, Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.max(8, Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.max(12, Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

const LyricLineRow = ({
  text,
  isActive,
  isPast,
  isSelected,
  fontSize,
  lineHeight,
  onPress,
  onLongPress,
  onLayout,
}: {
  text: string;
  isActive: boolean;
  isPast: boolean;
  isSelected: boolean;
  fontSize: number;
  lineHeight: number;
  onPress: () => void;
  onLongPress: () => void;
  onLayout: (y: number) => void;
}) => {
  const activeAnim = useSharedValue(isActive ? 1 : 0);

  useEffect(() => {
    activeAnim.value = withTiming(isActive ? 1 : 0, {
      duration: 240,
      easing: Easing.out(Easing.cubic),
    });
  }, [isActive, activeAnim]);

  const baseOpacity = isPast ? 0.28 : 0.42;

  const animStyle = useAnimatedStyle(() => ({
    opacity: interpolate(activeAnim.value, [0, 1], [baseOpacity, 1]),
    transform: [{ scale: interpolate(activeAnim.value, [0, 1], [1, 1.03]) }],
  }));

  return (
    <Pressable
      onLayout={(e) => onLayout(e.nativeEvent.layout.y)}
      onPress={onPress}
      onLongPress={onLongPress}
      style={{
        paddingVertical: 9,
        paddingHorizontal: 10,
        borderRadius: 14,
        backgroundColor: isSelected ? "rgba(255,255,255,0.16)" : "transparent",
      }}
    >
      <Animated.Text
        className={isActive ? "font-inter-bold" : "font-inter-semibold"}
        style={[
          {
            color: "#ffffff",
            fontSize,
            lineHeight,
            letterSpacing: -0.3,
          },
          animStyle,
        ]}
      >
        {text}
      </Animated.Text>
    </Pressable>
  );
};

export function LyricsPanel({
  lyrics,
  currentLineIndex,
  loading,
  onExpand,
}: {
  lyrics: TrackLyricsResponse | null;
  currentLineIndex: number;
  loading?: boolean;
  onExpand: (rect: CardRect) => void;
}) {
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const accentColor = usePlayerStore((s) => s.accentColor);
  const cardTint = useMemo(() => darkenHex(accentColor, 0.52), [accentColor]);

  const handlePressExpand = () => {
    if (!lyrics?.available || lyrics.lines.length === 0) return;
    cardRef.current?.measureInWindow((x, y, width, height) => {
      onExpand({ x, y, width, height });
    });
  };

  const previewStart =
    lyrics?.synced && currentLineIndex >= 0 ? currentLineIndex : 0;
  const activeLine = lyrics?.lines[previewStart]?.text ?? "";
  const nextLine = lyrics?.lines[previewStart + 1]?.text ?? "";

  return (
    <Pressable
      ref={cardRef}
      onPress={handlePressExpand}
      className="border p-6 m-6 rounded-2xl border-white/30"
      style={({ pressed }) => ({
        marginHorizontal: 20,
        marginTop: 22,
        marginBottom: 44,
        padding: 18,
        backgroundColor: pressed ? darkenHex(accentColor, 0.62) : cardTint,
      })}
    >
      <View className="flex-row items-center justify-between mb-3">
        <View>
          <Text className="font-inter-bold text-white/90 text-base">
            Lyrics
          </Text>
          <Text className="font-inter text-white/55 text-[11px] mt-0.5">
            {lyrics?.synced
              ? "Synced · Tap to expand"
              : lyrics?.available
                ? "Tap to expand"
                : "Real-time song lyrics"}
          </Text>
        </View>

        {lyrics?.available && lyrics.lines.length > 0 && (
          <View className="w-8 h-8 rounded-full bg-white/15 border border-white/20 items-center justify-center">
            <Maximize2 size={14} color="#ffffff" />
          </View>
        )}
      </View>

      {loading ? (
        <View className="py-5 items-center">
          <ActivityIndicator color="#ffffff" />
          <Text className="font-inter text-white/60 text-xs mt-2">
            Finding synced lyrics...
          </Text>
        </View>
      ) : !lyrics?.available || lyrics.lines.length === 0 ? (
        <View className="py-5 items-center">
          <Quote size={20} color="rgba(255,255,255,0.4)" />
          <Text className="font-inter-semibold text-white/75 text-sm mt-2">
            Lyrics unavailable for this track
          </Text>
        </View>
      ) : (
        <View style={{ gap: 6 }}>
          <Text
            className="font-inter-bold text-white/90 text-[19px] leading-[26px]"
            numberOfLines={2}
          >
            {activeLine}
          </Text>
          {nextLine ? (
            <Text
              className="font-inter-semibold text-white/50 text-[16px] leading-[22px]"
              numberOfLines={2}
            >
              {nextLine}
            </Text>
          ) : null}
        </View>
      )}
    </Pressable>
  );
}

export function ExpandedLyricsOverlay({
  lyrics,
  currentLineIndex,
  isSaved,
  copied,
  onToggleSave,
  onCopy,
  onShare,
  onSeek,
  onCloseComplete,
}: {
  originRect?: CardRect;
  lyrics: TrackLyricsResponse;
  currentLineIndex: number;
  isSaved: boolean;
  copied: boolean;
  onToggleSave: () => void;
  onCopy: (selectedText?: string) => void;
  onShare: (selectedText?: string) => void;
  onSeek: (seconds: number) => void;
  onCloseComplete: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  const currentSong = usePlayerStore((s) => s.currentSong);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const player = usePlayerStore((s) => s.player);
  const accentColor = usePlayerStore((s) => s.accentColor);
  const setIsPlaying = usePlayerStore((s) => s.setIsPlaying);
  const stepNext = usePlayerStore((s) => s.stepNext);
  const stepPrev = usePlayerStore((s) => s.stepPrev);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const lineOffsetsRef = useRef<Record<number, number>>({});
  const userScrollingRef = useRef(false);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [scrollHeight, setScrollHeight] = useState(height * 0.62);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [selectMode, setSelectMode] = useState(false);

  const progress = useSharedValue(0);

  const topColor = useMemo(() => darkenHex(accentColor, 0.72), [accentColor]);
  const midColor = useMemo(() => darkenHex(accentColor, 0.34), [accentColor]);
  const lineFontSize = width < 360 ? 20 : 23;
  const lineHeightPx = width < 360 ? 28 : 32;

  useEffect(() => {
    progress.value = withTiming(1, {
      duration: 280,
      easing: Easing.out(Easing.cubic),
    });
    return () => {
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    };
  }, [progress]);

  const handleClose = () => {
    progress.value = withTiming(
      0,
      { duration: 220, easing: Easing.inOut(Easing.cubic) },
      (finished) => {
        if (finished) {
          runOnJS(onCloseComplete)();
        }
      }
    );
  };

  useEffect(() => {
    if (!lyrics.synced || currentLineIndex < 0 || userScrollingRef.current) return;
    const lineY = lineOffsetsRef.current[currentLineIndex];
    if (typeof lineY !== "number") return;
    const targetY = Math.max(0, lineY - scrollHeight * 0.38);
    scrollRef.current?.scrollTo({ y: targetY, animated: true });
  }, [currentLineIndex, lyrics.synced, scrollHeight]);

  const sheetAnimStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      { translateY: interpolate(progress.value, [0, 1], [height * 0.14, 0]) },
    ],
  }));

  const toggleSelect = (idx: number) => {
    setSelectMode(true);
    setSelectedIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  const selectedText = useMemo(() => {
    if (selectedIndices.length === 0) return undefined;
    return [...selectedIndices]
      .sort((a, b) => a - b)
      .map((i) => lyrics.lines[i]?.text)
      .filter(Boolean)
      .join("\n");
  }, [lyrics.lines, selectedIndices]);

  const totalDuration = duration || currentSong?.duration || 0;
  const playProgress =
    totalDuration > 0 ? Math.min(1, Math.max(0, currentTime / totalDuration)) : 0;

  const handleTogglePlay = () => {
    if (!player) return;
    if (isPlaying) {
      player.pause();
      setIsPlaying(false);
    } else {
      player.play();
      setIsPlaying(true);
    }
  };

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        { zIndex: 100, elevation: 24, backgroundColor: "#090a0f" },
        sheetAnimStyle,
      ]}
    >
      <LinearGradient
        colors={[topColor, midColor, "#090a0f"]}
        locations={[0, 0.55, 1]}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <View
        style={{
          flex: 1,
          paddingTop: insets.top + 8,
          paddingBottom: Math.max(insets.bottom, 12),
        }}
      >
        {/* Top Header */}
        <View className="px-5 pb-3 flex-row items-center justify-between">
          <View className="flex-row items-center flex-1 pr-3">
            {currentSong?.coverUrl ? (
              <Image
                source={{ uri: currentSong.coverUrl }}
                className="w-10 h-10 rounded-xl mr-3 bg-white/10"
              />
            ) : (
              <View className="w-16 h-16 rounded-xl mr-3 bg-white/10 items-center justify-center">
                <Music size={20} color="#fff" />
              </View>
            )}
            <View className="flex-1">
              <Text
                className="font-inter-bold text-white/60 text-xl"
                numberOfLines={1}
              >
                {currentSong?.title || "Lyrics"}
              </Text>
              <Text
                className="font-inter text-white/30 text-sm"
                numberOfLines={1}
              >
                {currentSong?.artist || (lyrics.synced ? "Synced" : "Lyrics")}
              </Text>
            </View>
          </View>

          <View className="flex-row items-center" style={{ gap: 8 }}>
            <Pressable
              onPress={onToggleSave}
              className={`w-9 h-9 rounded-full items-center justify-center border ${
                isSaved
                  ? "bg-white border-white"
                  : "bg-white/10 border-white/15"
              }`}
              accessibilityLabel="Save lyrics"
            >
              <Bookmark
                size={15}
                color={isSaved ? "#0a1633" : "#ffffff"}
                fill={isSaved ? "#0a1633" : "transparent"}
              />
            </Pressable>

            <Pressable
              onPress={() => onCopy(selectedText)}
              className="w-9 h-9 rounded-full bg-white/10 border border-white/15 items-center justify-center"
              accessibilityLabel="Copy lyrics"
            >
              {copied ? (
                <Check size={15} color="#86efac" />
              ) : (
                <Copy size={15} color="#ffffff" />
              )}
            </Pressable>

            <Pressable
              onPress={() => onShare(selectedText)}
              className="w-9 h-9 rounded-full bg-white/10 border border-white/15 items-center justify-center"
              accessibilityLabel="Share lyrics"
            >
              <Share2 size={15} color="#ffffff" />
            </Pressable>

            <Pressable
              onPress={handleClose}
              className="w-9 h-9 rounded-full bg-white/15 border border-white/25 items-center justify-center"
              accessibilityLabel="Close lyrics"
            >
              <ChevronDown size={18} color="#ffffff" />
            </Pressable>
          </View>
        </View>

        {selectMode && (
          <View className="mx-5 mb-2 flex-row items-center justify-between px-3.5 py-2 rounded-2xl bg-white/15">
            <Text className="font-inter-medium text-white text-xs">
              {selectedIndices.length} line
              {selectedIndices.length === 1 ? "" : "s"} selected
            </Text>
            <Pressable
              onPress={() => {
                setSelectMode(false);
                setSelectedIndices([]);
              }}
            >
              <Text className="font-inter-semibold text-white text-xs">
                Done
              </Text>
            </Pressable>
          </View>
        )}

        {/* Scrollable Centered Lyrics */}
        <ScrollView
          className="mb-3"
          ref={scrollRef}
          style={{ flex: 1 }}
          showsVerticalScrollIndicator={false}
          onLayout={(e) => setScrollHeight(e.nativeEvent.layout.height)}
          onScrollBeginDrag={() => {
            userScrollingRef.current = true;
            if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
          }}
          onScrollEndDrag={() => {
            if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
            scrollTimerRef.current = setTimeout(() => {
              userScrollingRef.current = false;
            }, 3000);
          }}
          contentContainerStyle={{
            paddingHorizontal: 22,
            paddingTop: Math.max(24, scrollHeight * 0.25),
            paddingBottom: Math.max(48, scrollHeight * 0.4),
            gap: 4,
          }}
        >
          {lyrics.lines.map((line, idx) => {
            const isActive = lyrics.synced && idx === currentLineIndex;
            const isPast =
              lyrics.synced && currentLineIndex >= 0 && idx < currentLineIndex;
            const isSelected = selectedIndices.includes(idx);

            return (
              <LyricLineRow
                key={`${idx}-${line.startTime}`}
                text={line.text}
                isActive={isActive}
                isPast={isPast}
                isSelected={isSelected}
                fontSize={lineFontSize}
                lineHeight={lineHeightPx}
                onLayout={(y) => {
                  lineOffsetsRef.current[idx] = y;
                }}
                onPress={() => {
                  if (selectMode) {
                    toggleSelect(idx);
                    return;
                  }
                  if (lyrics.synced) {
                    onSeek(line.startTime);
                  }
                }}
                onLongPress={() => toggleSelect(idx)}
              />
            );
          })}
        </ScrollView>

        {/* Bottom Compact Playback Controls */}
        <View className="px-6 pt-3 pb-1 border-t border-white/10 mb-6">
          <View className="h-1 rounded-full bg-white/15 overflow-hidden mb-2">
            <View
              className="h-full bg-white rounded-full"
              style={{ width: `${playProgress * 100}%` }}
            />
          </View>
          <View className="flex-row items-center justify-between mb-2">
            <Text className="font-inter text-white/55 text-[11px]">
              {formatClock(currentTime)}
            </Text>
            <Text className="font-inter text-white/55 text-[11px]">
              {formatClock(totalDuration)}
            </Text>
          </View>

          <View className="flex-row items-center justify-center" style={{ gap: 28 }}>
            <Pressable
              onPress={() => {
                const prev = stepPrev();
                if (prev) void playQueueSong(prev, "playlist");
              }}
              hitSlop={10}
              className="p-2 active:opacity-75"
            >
              <SkipBack size={22} color="#ffffff" fill="#ffffff" />
            </Pressable>

            <Pressable
              onPress={handleTogglePlay}
              className="w-12 h-12 rounded-full bg-white items-center justify-center active:opacity-85"
            >
              {isPlaying ? (
                <Pause size={20} color="#111111" fill="#111111" />
              ) : (
                <Play
                  size={20}
                  color="#111111"
                  fill="#111111"
                  style={{ marginLeft: 2 }}
                />
              )}
            </Pressable>

            <Pressable
              onPress={() => {
                const next = stepNext();
                if (next) void playQueueSong(next, "playlist");
              }}
              hitSlop={10}
              className="p-2 active:opacity-75"
            >
              <SkipForward size={22} color="#ffffff" fill="#ffffff" />
            </Pressable>
          </View>
        </View>
      </View>
    </Animated.View>
  );
}

export interface ExpandedLyricsPayload {
  originRect: CardRect;
  lyrics: TrackLyricsResponse;
}

export function PlayerLyricsSection({
  onExpand,
  onSyncUpdate,
}: {
  scrollViewRef?: RefObject<ComponentRef<typeof ScrollView> | null>;
  sectionTopY?: number;
  isUserScrolling?: boolean;
  isInLyricsView?: boolean;
  onExpand?: (payload: ExpandedLyricsPayload) => void;
  onSyncUpdate?: (state: {
    lyrics: TrackLyricsResponse | null;
    currentLineIndex: number;
    isSaved: boolean;
    copied: boolean;
    onToggleSave: () => void;
    onCopy: (selectedText?: string) => void;
    onShare: (selectedText?: string) => void;
    onSeek: (seconds: number) => void;
  }) => void;
}) {
  const currentSong = usePlayerStore((s) => s.currentSong);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const player = usePlayerStore((s) => s.player);

  const [lyrics, setLyrics] = useState<TrackLyricsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!currentSong?.title) {
      setLyrics(null);
      return;
    }

    let active = true;
    setLoading(true);
    void Promise.all([
      getTrackLyrics({
        title: currentSong.title,
        artist: currentSong.artist,
        ...(currentSong.album ? { album: currentSong.album } : {}),
        videoId: currentSong.id,
        duration: duration || currentSong.duration,
      }),
      getSavedLyricsList(),
    ])
      .then(([res, savedList]) => {
        if (!active) return;
        setLyrics(res);
        setIsSaved(savedList.some((item) => item.videoId === currentSong.id));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [currentSong?.id, currentSong?.title, currentSong?.artist]);

  const activeIndex = useMemo(() => {
    if (!lyrics?.available || !lyrics.synced || lyrics.lines.length === 0) {
      return -1;
    }
    return findActiveLyricIndex(lyrics.lines, currentTime);
  }, [lyrics, currentTime]);

  const handleToggleSave = async () => {
    if (!currentSong?.id || !lyrics?.available || saving) return;
    setSaving(true);
    try {
      if (isSaved) {
        const ok = await deleteSavedLyrics(currentSong.id);
        if (ok) setIsSaved(false);
      } else {
        const ok = await saveTrackLyrics({
          videoId: currentSong.id,
          title: currentSong.title,
          artist: currentSong.artist,
          ...(currentSong.album ? { album: currentSong.album } : {}),
          ...(currentSong.coverUrl ? { thumbnail: currentSong.coverUrl } : {}),
          plainLyrics: lyrics.plainLyrics,
          attribution: lyrics.attribution,
        });
        if (ok) setIsSaved(true);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async (selectedText?: string) => {
    const text =
      selectedText ||
      lyrics?.plainLyrics ||
      lyrics?.lines.map((l) => l.text).join("\n") ||
      "";
    if (!text) return;
    await Clipboard.setStringAsync(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleShare = async (selectedText?: string) => {
    const text =
      selectedText ||
      lyrics?.plainLyrics ||
      lyrics?.lines.map((l) => l.text).join("\n") ||
      "";
    if (!text || !currentSong) return;
    await Share.share({
      message: `${currentSong.title} — ${currentSong.artist}\n\n${text}`,
    });
  };

  const handleSeek = (seconds: number) => {
    if (player) {
      player.seekTo(seconds);
    }
  };

  useEffect(() => {
    onSyncUpdate?.({
      lyrics,
      currentLineIndex: activeIndex,
      isSaved,
      copied,
      onToggleSave: () => void handleToggleSave(),
      onCopy: (txt) => void handleCopy(txt),
      onShare: (txt) => void handleShare(txt),
      onSeek: handleSeek,
    });
  }, [lyrics, activeIndex, isSaved, copied]);

  return (
    <LyricsPanel
      lyrics={lyrics}
      currentLineIndex={activeIndex}
      loading={loading}
      onExpand={(originRect) => {
        if (lyrics?.available && onExpand) {
          onExpand({ originRect, lyrics });
        }
      }}
    />
  );
}
