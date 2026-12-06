import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  View,
  Text,
  Image,
  Pressable,
  GestureResponderEvent,
} from "react-native";
import { Play, Pause, Music } from "lucide-react-native";
import { usePlayerStore } from "../store/player-store";
import { Song } from "../util/services/type";
import {
  HIDDEN_MINIPLAYER_ROUTES,
  navigateTo,
} from "../navigation/navigation-ref";

const BAR_COUNT = 20;

const IDLE_SONG: Song = {
  id: "idle",
  title: "Nothing Playing",
  artist: "Tap a song to start listening",
  coverUrl: "",
  duration: 0,
  audioUrl: "",
};

/**
 * Generates a deterministic pseudo-random waveform (values 1..5) from a song ID
 * so each track has a stable, unique silhouette without re-randomizing on render.
 */
function buildWaveform(seedId: string, count = BAR_COUNT): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedId.length; i++) {
    hash ^= seedId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    const normalized = ((hash >>> 0) % 5) + 1;
    bars.push(normalized);
  }
  return bars;
}

export function MiniPlayer() {
  const currentSong = usePlayerStore((s) => s.currentSong);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isLoading = usePlayerStore((s) => s.isLoading);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const accentColor = usePlayerStore((s) => s.accentColor);
  const setIsPlaying = usePlayerStore((s) => s.setIsPlaying);
  const player = usePlayerStore((s) => s.player);
  const currentRoute = usePlayerStore((s) => s.currentRoute);

  const [imageError, setImageError] = useState(false);

  const song = currentSong ?? IDLE_SONG;
  const isActive = Boolean(currentSong);

  // Reset image error state whenever the track or its cover URL changes
  useEffect(() => {
    setImageError(false);
  }, [song.id, song.coverUrl]);

  const waveform = useMemo(() => buildWaveform(song.id, BAR_COUNT), [song.id]);

  if (HIDDEN_MINIPLAYER_ROUTES.has(currentRoute)) {
    return null;
  }

  const rawProgress =
    duration > 0 && Number.isFinite(currentTime) && Number.isFinite(duration)
      ? currentTime / duration
      : 0;
  const progress = Math.min(1, Math.max(0, rawProgress));

  const togglePlay = (e: GestureResponderEvent) => {
    e.stopPropagation();
    if (!currentSong || !player) return;

    try {
      if (isPlaying) {
        player.pause();
        setIsPlaying(false);
      } else {
        player.play();
        setIsPlaying(true);
      }
    } catch (err) {
      console.warn("MiniPlayer togglePlay failed:", err);
    }
  };

  const handleOpenPlayer = () => {
    if (!currentSong) return;
    navigateTo("Player");
  };

  const showArtwork = Boolean(song.coverUrl) && !imageError;

  return (
    <View
      style={{
        width: "100%",
        borderRadius: 20,
        overflow: "hidden",
        backgroundColor: "#1e1e1e",
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.12)",
      }}
    >
      <Pressable
        onPress={handleOpenPlayer}
        disabled={!isActive}
        accessibilityRole="button"
        accessibilityLabel={
          isActive
            ? `Open player for ${song.title} by ${song.artist}`
            : "Mini player, nothing playing"
        }
        style={({ pressed }) => ({
          width: "100%",
          opacity: pressed && isActive ? 0.92 : 1,
        })}
      >
      {/* Subtle accent tint */}
      {isActive && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: accentColor,
            opacity: 0.08,
          }}
        />
      )}

      {/* Player content */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: 14,
          paddingVertical: 11,
        }}
      >
        {/* Album Art / Placeholder */}
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            backgroundColor: "#2a2a2a",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
            flexShrink: 0,
          }}
        >
          {showArtwork ? (
            <Image
              source={{ uri: song.coverUrl }}
              onError={() => setImageError(true)}
              style={{ width: 44, height: 44 }}
              resizeMode="cover"
            />
          ) : (
            <Music size={18} color="rgba(255,255,255,0.45)" />
          )}
        </View>

        {/* Song Info */}
        <View
          style={{
            flex: 1,
            minWidth: 0,
            marginLeft: 12,
            marginRight: 10,
          }}
        >
          <Text
            className="font-inter-semibold text-white text-sm"
            numberOfLines={1}
          >
            {song.title}
          </Text>

          <Text
            className="font-inter text-[#aaa] text-xs mt-0.5"
            numberOfLines={1}
          >
            {song.artist}
          </Text>
        </View>

        {/* Waveform */}
        <View
          pointerEvents="none"
          style={{
            width: 84,
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            marginRight: 12,
            height: 32,
            opacity: isActive ? 0.85 : 0.35,
            overflow: "hidden",
          }}
        >
          {waveform.map((h, i) => {
            const barProgress = (i + 1) / waveform.length;
            const played = isActive && barProgress <= progress;

            return (
              <View
                key={i}
                style={{
                  width: 2.5,
                  height: h * 4 + 4,
                  marginHorizontal: 0.75,
                  backgroundColor: played
                    ? accentColor
                    : "rgba(255,255,255,0.28)",
                  borderRadius: 999,
                }}
              />
            );
          })}
        </View>

        {/* Play / Pause */}
        <Pressable
          onPress={togglePlay}
          disabled={!isActive || !player}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? "Pause" : "Play"}
          accessibilityState={{ disabled: !isActive || !player }}
          style={({ pressed }) => ({
            flexShrink: 0,
            opacity: !isActive || !player ? 0.5 : pressed ? 0.8 : 1,
          })}
        >
          <View
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: "rgba(255,255,255,0.94)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {isLoading ? (
              <ActivityIndicator size="small" color="#111111" />
            ) : isPlaying ? (
              <Pause size={16} color="#111" fill="#111" />
            ) : (
              <Play
                size={16}
                color="#111"
                fill="#111"
                style={{ marginLeft: 1.5 }}
              />
            )}
          </View>
        </Pressable>
      </View>
      </Pressable>
    </View>
  );
}
