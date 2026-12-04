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
  Pressable,
  Share,
  Text,
  View,
  type ScrollView,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import {
  Bookmark,
  Check,
  Copy,
  Quote,
  Share2,
} from "lucide-react-native";
import { usePlayerStore } from "../store/player-store";
import { findActiveLyricIndex } from "../util/lyrics-sync";
import {
  deleteSavedLyrics,
  getSavedLyricsList,
  getTrackLyrics,
  saveTrackLyrics,
  type TrackLyricsResponse,
} from "../util/services/music-api";

export function PlayerLyricsSection({
  scrollViewRef,
  sectionTopY,
  isUserScrolling,
  isInLyricsView,
}: {
  scrollViewRef: RefObject<ComponentRef<typeof ScrollView> | null>;
  sectionTopY: number;
  isUserScrolling: boolean;
  isInLyricsView: boolean;
}) {
  const currentSong = usePlayerStore((s) => s.currentSong);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const player = usePlayerStore((s) => s.player);
  const accentColor = usePlayerStore((s) => s.accentColor);

  const [lyrics, setLyrics] = useState<TrackLyricsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [selectMode, setSelectMode] = useState(false);

  const lineOffsetsRef = useRef<Record<number, number>>({});
  const lastAutoScrolledIdxRef = useRef<number>(-1);

  useEffect(() => {
    setSelectedIndices([]);
    setSelectMode(false);
    lineOffsetsRef.current = {};
    lastAutoScrolledIdxRef.current = -1;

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
    if (!lyrics?.synced || lyrics.lines.length === 0) return -1;
    return findActiveLyricIndex(lyrics.lines, currentTime);
  }, [lyrics, currentTime]);

  // Auto-scroll to active lyric line only while user is viewing the lyrics section
  useEffect(() => {
    if (
      !isInLyricsView ||
      !lyrics?.synced ||
      activeIndex < 0 ||
      isUserScrolling ||
      selectMode ||
      sectionTopY <= 0
    ) {
      return;
    }
    if (lastAutoScrolledIdxRef.current === activeIndex) return;
    const lineY = lineOffsetsRef.current[activeIndex];
    if (typeof lineY !== "number") return;

    lastAutoScrolledIdxRef.current = activeIndex;
    scrollViewRef.current?.scrollTo({
      y: Math.max(0, sectionTopY + lineY - 120),
      animated: true,
    });
  }, [
    isInLyricsView,
    activeIndex,
    lyrics?.synced,
    isUserScrolling,
    selectMode,
    sectionTopY,
    scrollViewRef,
  ]);

  const getSelectedText = () => {
    if (!lyrics) return "";
    if (selectedIndices.length > 0) {
      return [...selectedIndices]
        .sort((a, b) => a - b)
        .map((idx) => lyrics.lines[idx]?.text)
        .filter(Boolean)
        .join("\n");
    }
    return lyrics.plainLyrics || lyrics.lines.map((l) => l.text).join("\n");
  };

  const handleCopy = async () => {
    if (!currentSong || !lyrics?.available) return;
    const body = getSelectedText();
    if (!body) return;
    const formatted = `${currentSong.title} — ${currentSong.artist}\n\n${body}${
      lyrics.attribution ? `\n\n(${lyrics.attribution})` : ""
    }`;
    await Clipboard.setStringAsync(formatted);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    if (!currentSong || !lyrics?.available) return;
    const body = getSelectedText();
    if (!body) return;
    await Share.share({
      message: `"${body}"\n\n— ${currentSong.title} by ${currentSong.artist}`,
    });
  };

  const handleToggleSave = async () => {
    if (!currentSong || !lyrics?.available || saving) return;
    setSaving(true);
    try {
      if (isSaved) {
        const ok = await deleteSavedLyrics(currentSong.id);
        if (ok) setIsSaved(false);
      } else {
        const snippet =
          selectedIndices.length > 0
            ? getSelectedText()
            : lyrics.lines
                .slice(0, 2)
                .map((l) => l.text)
                .join(" / ");
        const saved = await saveTrackLyrics({
          videoId: currentSong.id,
          title: currentSong.title,
          artist: currentSong.artist,
          ...(currentSong.album ? { album: currentSong.album } : {}),
          ...(currentSong.coverUrl ? { thumbnail: currentSong.coverUrl } : {}),
          color: accentColor,
          snippet,
          plainLyrics: lyrics.plainLyrics,
          attribution: lyrics.attribution,
        });
        if (saved) setIsSaved(true);
      }
    } finally {
      setSaving(false);
    }
  };

  const toggleLineSelect = (idx: number) => {
    setSelectMode(true);
    setSelectedIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  return (
    <View
      style={{
        marginTop: 18,
        marginHorizontal: 18,
        padding: 20,
        borderRadius: 28,
        backgroundColor: "rgba(0,0,0,0.28)",
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.12)",
      }}
    >
      {/* Header + Action Buttons */}
      <View className="flex-row items-center justify-between mb-4">
        <View>
          <Text className="font-outfit-bold text-white text-xl">Lyrics</Text>
          <Text className="font-inter text-white/55 text-[11px] mt-0.5">
            {lyrics?.synced
              ? "Synced · Tap a line to seek · Hold to select"
              : lyrics?.available
                ? "Hold any line to select & copy"
                : "Real-time song lyrics"}
          </Text>
        </View>

        {lyrics?.available && (
          <View className="flex-row items-center" style={{ gap: 8 }}>
            <Pressable
              onPress={() => void handleToggleSave()}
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
              onPress={() => void handleCopy()}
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
              onPress={() => void handleShare()}
              className="w-9 h-9 rounded-full bg-white/10 border border-white/15 items-center justify-center"
              accessibilityLabel="Share lyrics"
            >
              <Share2 size={15} color="#ffffff" />
            </Pressable>
          </View>
        )}
      </View>

      {selectMode && (
        <View className="flex-row items-center justify-between px-3 py-2 rounded-2xl bg-white/10 mb-3">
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
            <Text className="font-inter-semibold text-white/80 text-xs">
              Done
            </Text>
          </Pressable>
        </View>
      )}

      {loading ? (
        <View className="py-14 items-center">
          <ActivityIndicator color="#ffffff" />
          <Text className="font-inter text-white/55 text-xs mt-2.5">
            Finding synced lyrics...
          </Text>
        </View>
      ) : !lyrics?.available || lyrics.lines.length === 0 ? (
        <View className="py-12 items-center">
          <Quote size={26} color="rgba(255,255,255,0.35)" />
          <Text className="font-inter-semibold text-white/80 text-sm mt-3">
            Lyrics unavailable for this track
          </Text>
          <Text className="font-inter text-white/50 text-xs text-center mt-1 px-4">
            We couldn&apos;t find matching lyrics for this version yet.
          </Text>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          {lyrics.lines.map((line, idx) => {
            const isActive = lyrics.synced && idx === activeIndex;
            const isPast = lyrics.synced && activeIndex >= 0 && idx < activeIndex;
            const isSelected = selectedIndices.includes(idx);

            return (
              <Pressable
                key={`${idx}-${line.startTime}`}
                onLayout={(e) => {
                  lineOffsetsRef.current[idx] = e.nativeEvent.layout.y;
                }}
                onPress={() => {
                  if (selectMode) {
                    toggleLineSelect(idx);
                    return;
                  }
                  if (lyrics.synced && player) {
                    player.seekTo(line.startTime);
                  }
                }}
                onLongPress={() => toggleLineSelect(idx)}
                style={{
                  paddingVertical: 6,
                  paddingHorizontal: 10,
                  borderRadius: 12,
                  backgroundColor: isSelected
                    ? "rgba(255,255,255,0.18)"
                    : isActive
                      ? "rgba(255,255,255,0.08)"
                      : "transparent",
                }}
              >
                <Text
                  style={{
                    fontFamily: isActive ? "OutfitBold" : "OutfitSemiBold",
                    fontSize: isActive ? 22 : 19,
                    lineHeight: isActive ? 30 : 27,
                    color: isActive
                      ? "#ffffff"
                      : isPast
                        ? "rgba(255,255,255,0.38)"
                        : "rgba(255,255,255,0.7)",
                  }}
                >
                  {line.text}
                </Text>
              </Pressable>
            );
          })}

          {lyrics.attribution ? (
            <Text className="font-inter text-white/40 text-[11px] pt-3">
              {lyrics.attribution}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
}
