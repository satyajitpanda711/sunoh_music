import {
  Modal,
  Text,
  View,
  ScrollView,
  Image,
  Pressable,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { GradientHeading } from "../components/GradientHeading";
import { HomeFeedSkeleton } from "../components/Skeleton";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import {
  Check,
  EyeOff,
  Search,
  Heart,
  ListMusic,
  Download,
  ListPlus,
  Moon,
  Music,
  Pin,
  Quote,
  Radio,
  Play,
  Pause,
  Shuffle,
  WifiOff,
  X,
} from "lucide-react-native";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import {
  getSongArtwork,
  getRecentFeed,
  getRegionalCharts,
  getForYouFeed,
  recordPlayStart,
  searchYtm,
  toggleLikeSong,
  type DynamicHomeSection,
  type RecentPlaylistItem,
} from "../util/services/music-api";
import { playQueueSong, resolvePlayableAudioSource } from "../util/play-track";
import {
  getHomePrefs,
  hideSongFromHomePref,
  setOfflineModePref,
  toggleHomeSectionPref,
  togglePinSongPref,
  type HomePrefsData,
} from "../util/services/local-library-db";
import { usePlayerStore } from "../store/player-store";
import { useAuthStore } from "../store/auth-store";
import { useDownloadStore } from "../store/download-store";
import { syncLockScreenControls } from "../util/services/local-audio";

type Song = {
  id: string;
  title: string;
  artist: string;
  thumbnail: string;
  duration?: number;
  webpageUrl?: string;
};

type GradientTriplet = [string, string, string];

const IDLE_GRADIENT: GradientTriplet = ["#262629", "#171719", "#0c0c0e"];

const QUICK_ACTIONS = [
  { id: "liked", label: "Liked", Icon: Heart },
  { id: "playlists", label: "Playlists", Icon: ListMusic },
  { id: "downloads", label: "Downloads", Icon: Download },
  { id: "radio", label: "Radio", Icon: Radio },
] as const;

/**
 * Builds a dark, moody 3-stop gradient from the active song's accent color,
 * or returns a neutral gray-to-black gradient when no song is playing.
 */
function buildSongGradient(
  hex: string | undefined,
  hasSong: boolean
): GradientTriplet {
  if (!hasSong || !hex) return IDLE_GRADIENT;

  const clean = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return IDLE_GRADIENT;

  let r = parseInt(clean.slice(0, 2), 16);
  let g = parseInt(clean.slice(2, 4), 16);
  let b = parseInt(clean.slice(4, 6), 16);

  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (luminance > 0.48) {
    const factor = 0.48 / luminance;
    r = Math.round(r * factor);
    g = Math.round(g * factor);
    b = Math.round(b * factor);
  } else if (luminance < 0.18 && luminance > 0) {
    const factor = Math.min(2.2, 0.18 / luminance);
    r = Math.min(255, Math.round(r * factor));
    g = Math.min(255, Math.round(g * factor));
    b = Math.min(255, Math.round(b * factor));
  }

  const toHex = (vr: number, vg: number, vb: number) =>
    "#" +
    [vr, vg, vb]
      .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0"))
      .join("");

  const top = toHex(r, g, b);
  const mid = toHex(
    Math.round(r * 0.58),
    Math.round(g * 0.58),
    Math.round(b * 0.58)
  );
  return [top, mid, "#0c0c0e"];
}

function SunohBrandLogo() {
  const bars = [8, 15, 11, 17, 9];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 2.5 }}>
      {bars.map((height, idx) => (
        <View
          key={idx}
          style={{
            width: 2.5,
            height,
            borderRadius: 2,
            backgroundColor: "rgba(255,255,255,0.92)",
            opacity:0.5,
          }}
        />
      ))}
    </View>
  );
}

const MOOD_CHIPS = [
  "All",
  "Chill",
  "Workout",
  "Focus",
  "Late Night",
  "Romantic",
] as const;

type MoodChip = (typeof MOOD_CHIPS)[number];

const HorizontalSongCard = memo(function HorizontalSongCard({
  song,
  isCurrent,
  isPlaying,
  isOffline,
  onPlay,
  onLongPress,
}: {
  song: Song;
  isCurrent: boolean;
  isPlaying: boolean;
  isOffline?: boolean;
  onPlay: (song: Song) => void;
  onLongPress?: (song: Song) => void;
}) {
  return (
    <Pressable
      onPress={() => onPlay(song)}
      onLongPress={() => onLongPress?.(song)}
      style={({ pressed }) => ({
        width: 126,
        opacity: pressed ? 0.82 : 1,
      })}
    >
      <View
        style={{
          width: 126,
          height: 126,
          borderRadius: 14,
          overflow: "hidden",
          backgroundColor: "rgba(255,255,255,0.06)",
        }}
      >
        {song.thumbnail ? (
          <Image
            source={{ uri: song.thumbnail }}
            style={{ width: "100%", height: "100%" }}
            resizeMode="cover"
          />
        ) : (
          <View className="flex-1 items-center justify-center">
            <Music size={26} color="rgba(255,255,255,0.35)" />
          </View>
        )}

        {isOffline && (
          <View
            style={{
              position: "absolute",
              top: 8,
              left: 8,
              width: 20,
              height: 20,
              borderRadius: 10,
              backgroundColor: "rgba(22, 163, 74, 0.9)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Check size={11} color="#ffffff" strokeWidth={2.8} />
          </View>
        )}

        {isCurrent && (
          <View
            style={{
              position: "absolute",
              bottom: 8,
              right: 8,
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: "rgba(0,0,0,0.62)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {isPlaying ? (
              <Pause size={12} color="#ffffff" fill="#ffffff" />
            ) : (
              <Play
                size={12}
                color="#ffffff"
                fill="#ffffff"
                style={{ marginLeft: 1.5 }}
              />
            )}
          </View>
        )}
      </View>

      <Text
        className="font-inter-semibold text-white text-[13px] mt-2 w-[120px]"
        numberOfLines={1}
      >
        {song.title}
      </Text>

      <Text
        className="font-inter text-white/60 text-[11.5px] mt-0.5 w-[120px]"
        numberOfLines={1}
      >
        {song.artist}
      </Text>
    </Pressable>
  );
});

const NetflixRankedCard = memo(function NetflixRankedCard({
  song,
  rank,
  isCurrent,
  isPlaying,
  isOffline,
  onPlay,
  onLongPress,
}: {
  song: Song;
  rank: number;
  isCurrent: boolean;
  isPlaying: boolean;
  isOffline?: boolean;
  onPlay: (song: Song) => void;
  onLongPress?: (song: Song) => void;
}) {
  return (
    <Pressable
      onPress={() => onPlay(song)}
      onLongPress={() => onLongPress?.(song)}
      style={({ pressed }) => ({
        width: 148,
        paddingLeft: 22,
        opacity: pressed ? 0.82 : 1,
      })}
    >
      {/* Oversized Netflix-style Rank Number */}
      <Text
        style={{
          position: "absolute",
          left: 0,
          bottom: 34,
          fontSize: 64,
          lineHeight: 68,
          fontFamily: "Inter_700Bold",
          color: "rgba(255,255,255,0.22)",
          zIndex: 0,
        }}
      >
        {rank}
      </Text>

      <View
        style={{
          width: 124,
          height: 124,
          borderRadius: 14,
          overflow: "hidden",
          backgroundColor: "rgba(255,255,255,0.06)",
          zIndex: 2,
        }}
      >
        {song.thumbnail ? (
          <Image
            source={{ uri: song.thumbnail }}
            style={{ width: "100%", height: "100%" }}
            resizeMode="cover"
          />
        ) : null}

        {isCurrent && (
          <View
            style={{
              position: "absolute",
              bottom: 8,
              right: 8,
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: "rgba(0,0,0,0.62)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {isPlaying ? (
              <Pause size={12} color="#ffffff" fill="#ffffff" />
            ) : (
              <Play
                size={12}
                color="#ffffff"
                fill="#ffffff"
                style={{ marginLeft: 1.5 }}
              />
            )}
          </View>
        )}
      </View>

      <Text
        className="font-inter-semibold text-white text-[13px] mt-2 w-[120px]"
        numberOfLines={1}
      >
        {song.title}
      </Text>

      <Text
        className="font-inter text-white/60 text-[11.5px] mt-0.5 w-[120px]"
        numberOfLines={1}
      >
        {song.artist}
      </Text>
    </Pressable>
  );
});

const SpeedDialRow = memo(function SpeedDialRow({
  song,
  isCurrent,
  isPlaying,
  isOffline,
  onPlay,
  onLongPress,
}: {
  song: Song;
  isCurrent: boolean;
  isPlaying: boolean;
  isOffline?: boolean;
  onPlay: (song: Song) => void;
  onLongPress?: (song: Song) => void;
}) {
  return (
    <Pressable
      onPress={() => onPlay(song)}
      onLongPress={() => onLongPress?.(song)}
      className="flex flex-row items-center pr-4 py-2"
      style={({ pressed }) => ({
        paddingVertical: 7,
        paddingHorizontal: 10,
        borderRadius: 14,
        backgroundColor: isCurrent
          ? "rgba(255,255,255,0.12)"
          : pressed
            ? "rgba(255,255,255,0.08)"
            : "rgba(255,255,255,0.04)",
        borderWidth: 1,
        borderColor: isCurrent ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.07)",
      })}
    >
      <View
        style={{
          width: 48,
          height: 48,
          overflow: "hidden",
          marginRight: 11,
        }}
      >
        {song.thumbnail ? (
          <Image
            className="border border-white/10 rounded-xl"
            source={{ uri: song.thumbnail }}
            style={{ width: "100%", height: "100%" }}
            resizeMode="cover"
          />
        ) : (
          <View className="flex-1 items-center justify-center rounded-xl bg-white/5 border border-white/10">
            <Music size={18} color="rgba(255,255,255,0.4)" />
          </View>
        )}
      </View>

      <View className="flex-1 pr-2">
        <Text className="font-inter-semibold text-white text-[13.5px]" numberOfLines={1}>
          {song.title}
        </Text>
        <View className="flex-row items-center mt-0.5" style={{ gap: 5 }}>
          {isOffline && (
            <View className="w-3.5 h-3.5 rounded-full bg-green-600 items-center justify-center">
              <Check size={9} color="#ffffff" strokeWidth={3} />
            </View>
          )}
          <Text className="font-inter text-white/60 text-[11.5px] flex-1" numberOfLines={1}>
            {song.artist}
          </Text>
        </View>
      </View>

      <View
        style={{
          width: 30,
          height: 30,
          borderRadius: 15,
          backgroundColor: isCurrent ? "#ffffff" : "rgba(255,255,255,0.1)",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {isCurrent && isPlaying ? (
          <Pause size={12} color="#111111" fill="#111111" />
        ) : (
          <Play
            size={12}
            color={isCurrent ? "#111111" : "#ffffff"}
            fill={isCurrent ? "#111111" : "#ffffff"}
            style={{ marginLeft: 1.5 }}
          />
        )}
      </View>
    </Pressable>
  );
});

export default function HomeScreen() {
  const navigation = useNavigation<any>();
  const [recentSongs, setRecentSongs] = useState<Song[]>([]);
  const [recentPlaylists, setRecentPlaylists] = useState<RecentPlaylistItem[]>([]);
  const [indiaTop10, setIndiaTop10] = useState<Song[]>([]);
  const [chartCountryName, setChartCountryName] = useState("India");
  const [forYouSongs, setForYouSongs] = useState<Song[]>([]);
  const [dynamicSections, setDynamicSections] = useState<DynamicHomeSection[]>([]);
  const [beyondSongs, setBeyondSongs] = useState<Song[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedMood, setSelectedMood] = useState<MoodChip>("All");
  const [moodSongs, setMoodSongs] = useState<Song[]>([]);
  const [moodLoading, setMoodLoading] = useState(false);
  const [actionSong, setActionSong] = useState<Song | null>(null);
  const [homePrefs, setHomePrefs] = useState<HomePrefsData>(() => getHomePrefs());
  const [queueToast, setQueueToast] = useState<string | null>(null);
  const user = useAuthStore((s) => s.user);

  const player = usePlayerStore((s) => s.player);
  const currentSong = usePlayerStore((s) => s.currentSong);
  const storeIsPlaying = usePlayerStore((s) => s.isPlaying);
  const accentColor = usePlayerStore((s) => s.accentColor);
  const likedVideoIds = usePlayerStore((s) => s.likedVideoIds);
  const orderedQueue = usePlayerStore((s) => s.orderedQueue);
  const shuffleEnabled = usePlayerStore((s) => s.shuffleEnabled);
  const sleepTimerMode = usePlayerStore((s) => s.sleepTimerMode);
  const setSleepTimer = usePlayerStore((s) => s.setSleepTimer);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const setLikedVideoIds = usePlayerStore((s) => s.setLikedVideoIds);
  const setStoreSong = usePlayerStore((s) => s.setSong);
  const setIsPlaying = usePlayerStore((s) => s.setIsPlaying);
  const setAccentColor = usePlayerStore((s) => s.setAccentColor);
  const setPlaylistQueue = usePlayerStore((s) => s.setPlaylistQueue);
  const enqueueNext = usePlayerStore((s) => s.enqueueNext);
  const enqueueLast = usePlayerStore((s) => s.enqueueLast);
  const downloadItems = useDownloadStore((s) => s.items);
  const downloadSongByVideoId = useDownloadStore((s) => s.downloadSongByVideoId);
  const authUser = useAuthStore((s) => s.user);

  const downloadedIds = useMemo(() => {
    const set = new Set<string>();
    for (const d of downloadItems) {
      if (d.status === "completed") {
        set.add(d.videoId || d.id);
      }
    }
    return set;
  }, [downloadItems]);

  const offlineSongs = useMemo<Song[]>(
    () =>
      downloadItems
        .filter((d) => d.status === "completed" && d.localUri)
        .slice(0, 12)
        .map((d) => ({
          id: d.videoId || d.id,
          title: d.title,
          artist: d.artist,
          thumbnail: d.artwork || "",
          duration: d.duration,
        })),
    [downloadItems]
  );

  const targetGradient = useMemo(
    () => buildSongGradient(accentColor, Boolean(currentSong)),
    [accentColor, currentSong]
  );

  // Smooth crossfade between previous and current song gradients
  const [prevGradient, setPrevGradient] =
    useState<GradientTriplet>(targetGradient);
  const [activeGradient, setActiveGradient] =
    useState<GradientTriplet>(targetGradient);
  const activeGradientRef = useRef<GradientTriplet>(targetGradient);
  const bgOpacity = useSharedValue(1);

  useEffect(() => {
    const prev = activeGradientRef.current;
    if (
      prev[0] === targetGradient[0] &&
      prev[1] === targetGradient[1] &&
      prev[2] === targetGradient[2]
    ) {
      return;
    }

    setPrevGradient(prev);
    setActiveGradient(targetGradient);
    activeGradientRef.current = targetGradient;
    bgOpacity.value = 0;
    bgOpacity.value = withTiming(1, { duration: 750 });
  }, [targetGradient, bgOpacity]);

  const animatedBgStyle = useAnimatedStyle(() => ({
    opacity: bgOpacity.value,
  }));

  const loadRecent = useCallback(async () => {
    const { songs, playlists } = await getRecentFeed(10);
    setRecentSongs(songs.slice(0, 10));
    setRecentPlaylists(playlists.slice(0, 6));
  }, []);

  const tasteKey = useMemo(
    () =>
      JSON.stringify({
        id: user?.id,
        c: user?.country,
        g: user?.preferredGenres,
        a: user?.preferredArtists,
        v: user?.preferredVibes,
      }),
    [
      user?.id,
      user?.country,
      user?.preferredGenres,
      user?.preferredArtists,
      user?.preferredVibes,
    ]
  );

  const loadHomeFeed = useCallback(
    async (forceRefresh = false) => {
      if (!forceRefresh) setFeedLoading(true);
      setFeedError(false);
      try {
        const [charts, forYou] = await Promise.all([
          getRegionalCharts(user?.country),
          getForYouFeed(currentSong?.id, forceRefresh),
        ]);
        setIndiaTop10(charts.results.slice(0, 10));
        setChartCountryName(charts.countryName || "India");
        setForYouSongs(forYou.pickedForYou);
        setDynamicSections(forYou.dynamicSections);
        setBeyondSongs(forYou.beyondYourTaste);
        if (forYou.error && forYou.pickedForYou.length === 0) {
          setFeedError(true);
        }
      } catch {
        setFeedError(true);
      } finally {
        setFeedLoading(false);
      }
    },
    [currentSong?.id, user?.country]
  );

  useEffect(() => {
    void loadHomeFeed(false);
  }, [tasteKey]);

  useFocusEffect(
    useCallback(() => {
      void loadRecent();
    }, [loadRecent])
  );

  const handlePlay = async (song: Song) => {
    if (!player) return;
    try {
      if (currentSong?.id === song.id) {
        if (storeIsPlaying) {
          player.pause();
          setIsPlaying(false);
        } else {
          player.play();
          setIsPlaying(true);
        }
        return;
      }

      console.log("[HomePlay] Resolving stream for", song.id, song.title);
      const artworkPromise = Promise.race([
        getSongArtwork(song.id, song.title, song.artist, song.thumbnail),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
      ]);
      const [{ audioUrl, headers }, artwork] = await Promise.all([
        resolvePlayableAudioSource(song.id),
        artworkPromise,
      ]);

      console.log("[HomePlay] Playing URI:", audioUrl.slice(0, 70));
      player.replace({
        uri: audioUrl,
        headers,
      });
      player.play();

      const cleanTitle = artwork?.cleanTitle || song.title;
      const cleanArtist = artwork?.cleanArtist || song.artist;
      const coverUrl = artwork?.artworkUrl || song.thumbnail;

      void recordPlayStart({
        source: "streaming",
        videoId: song.id,
        title: cleanTitle,
        artist: cleanArtist,
        ...(artwork?.album ? { album: artwork.album } : {}),
        ...(coverUrl ? { artworkUrl: coverUrl } : {}),
        ...(song.duration ? { duration: song.duration } : {}),
        playbackContext: "home",
      }).then(() => loadRecent());

      setStoreSong({
        id: song.id,
        title: cleanTitle,
        artist: cleanArtist,
        album: artwork?.album || undefined,
        coverUrl,
        audioUrl,
        duration: song.duration,
      });

      const homePool = [
        ...recentSongs,
        ...forYouSongs,
        ...dynamicSections.flatMap((sec) => sec.tracks),
        ...indiaTop10,
        ...beyondSongs,
      ];
      const seenIds = new Set<string>();
      const uniqueQueue = homePool
        .filter((s) => {
          if (seenIds.has(s.id)) return false;
          seenIds.add(s.id);
          return true;
        })
        .map((s) => ({
          id: s.id,
          title: s.id === song.id ? cleanTitle : s.title,
          artist: s.id === song.id ? cleanArtist : s.artist,
          coverUrl: s.id === song.id ? coverUrl : s.thumbnail,
          audioUrl: s.id === song.id ? audioUrl : "",
          duration: s.duration,
        }));
      const startIdx = Math.max(
        0,
        uniqueQueue.findIndex((s) => s.id === song.id)
      );
      if (uniqueQueue.length > 0) {
        setPlaylistQueue(uniqueQueue, startIdx, {
          id: "home",
          title: "Home Mix",
        });
      }

      syncLockScreenControls(player, {
        title: cleanTitle,
        artist: cleanArtist,
        ...(artwork?.album ? { album: artwork.album } : {}),
        ...(coverUrl ? { artworkUrl: coverUrl } : {}),
      });

      if (artwork?.color) {
        setAccentColor(artwork.color);
      }
      setIsPlaying(true);
    } catch (error) {
      console.error("PLAY ERROR:", error);
    }
  };

  const handleQuickAction = (id: string) => {
    if (id === "downloads" || id === "liked") {
      navigation.navigate("Downloads");
    } else if (id === "radio") {
      navigation.navigate("Discover", { initialQuery: "Arijit Singh hits" });
    } else if (id === "playlists") {
      navigation.navigate("Discover");
    }
  };

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([loadRecent(), loadHomeFeed(true)]);
    } finally {
      setRefreshing(false);
    }
  }, [loadRecent, loadHomeFeed]);

  const handleSelectMood = useCallback(async (mood: MoodChip) => {
    setSelectedMood(mood);
    if (mood === "All") {
      setMoodSongs([]);
      return;
    }
    setMoodLoading(true);
    try {
      const res = await searchYtm(`${mood} music mix`, "songs");
      const mapped: Song[] = (res.songs || []).slice(0, 12).map((s) => ({
        id: s.id,
        title: s.title,
        artist: s.artist,
        thumbnail: s.thumbnail,
        duration: s.duration,
      }));
      setMoodSongs(mapped);
    } catch {
      setMoodSongs([]);
    } finally {
      setMoodLoading(false);
    }
  }, []);

  const heroSong: Song | null = useMemo(() => {
    if (currentSong) {
      return {
        id: currentSong.id,
        title: currentSong.title,
        artist: currentSong.artist,
        thumbnail: currentSong.coverUrl || "",
        duration: currentSong.duration,
      };
    }
    return recentSongs[0] ?? null;
  }, [currentSong, recentSongs]);

  const heroLabel = currentSong
    ? storeIsPlaying
      ? "Now Playing"
      : "Paused"
    : "Jump Back In";

  const showQueueToast = useCallback((msg: string) => {
    setQueueToast(msg);
    setTimeout(() => {
      setQueueToast((prev) => (prev === msg ? null : prev));
    }, 1800);
  }, []);

  const cycleSleepTimer = useCallback(() => {
    const order: Array<"off" | "15m" | "30m" | "end"> = ["off", "15m", "30m", "end"];
    const next = order[(order.indexOf(sleepTimerMode) + 1) % order.length] ?? "off";
    setSleepTimer(next);
    showQueueToast(
      next === "off"
        ? "Sleep timer off"
        : next === "end"
          ? "Sleep at end of track"
          : `Sleep timer: ${next}`
    );
  }, [sleepTimerMode, setSleepTimer, showQueueToast]);

  const handleShufflePlayOffline = useCallback(async () => {
    if (offlineSongs.length === 0) {
      navigation.navigate("Downloads");
      return;
    }
    const queueSongs = offlineSongs.map((s) => ({
      id: s.id,
      title: s.title,
      artist: s.artist,
      coverUrl: s.thumbnail,
      audioUrl: "",
      duration: s.duration,
    }));
    const randIdx = Math.floor(Math.random() * queueSongs.length);
    if (!shuffleEnabled) toggleShuffle();
    setPlaylistQueue(queueSongs, randIdx, { id: "offline", title: "Offline Library" });
    const first = queueSongs[randIdx];
    if (first) {
      await playQueueSong(first, "library");
    }
  }, [offlineSongs, shuffleEnabled, toggleShuffle, setPlaylistQueue, navigation]);

  const hiddenIdSet = useMemo(
    () => new Set(homePrefs.hiddenVideoIds),
    [homePrefs.hiddenVideoIds]
  );

  const recentlyPlayed = useMemo(
    () => recentSongs.filter((s) => !hiddenIdSet.has(s.id)).slice(0, 10),
    [recentSongs, hiddenIdSet]
  );
  const madeForYouSongs = useMemo(
    () => indiaTop10.filter((s) => !hiddenIdSet.has(s.id)).slice(0, 10),
    [indiaTop10, hiddenIdSet]
  );
  const filteredForYou = useMemo(
    () => forYouSongs.filter((s) => !hiddenIdSet.has(s.id)),
    [forYouSongs, hiddenIdSet]
  );
  const filteredBeyond = useMemo(
    () => beyondSongs.filter((s) => !hiddenIdSet.has(s.id)),
    [beyondSongs, hiddenIdSet]
  );
  const speedDialColumns = useMemo(() => {
    const cols: Song[][] = [];
    for (let i = 0; i < filteredForYou.length; i += 3) {
      cols.push(filteredForYou.slice(i, i + 3));
    }
    return cols;
  }, [filteredForYou]);

  return (
    <View style={{ flex: 1, backgroundColor: "#0c0c0e" }}>
      {/* Base previous gradient */}
      <LinearGradient
        colors={prevGradient}
        locations={[0, 0.48, 1]}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Smoothly fading active gradient */}
      <Animated.View style={[StyleSheet.absoluteFill, animatedBgStyle]}>
        <LinearGradient
          colors={activeGradient}
          locations={[0, 0.48, 1]}
          start={{ x: 0.15, y: 0 }}
          end={{ x: 0.85, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          removeClippedSubviews
          contentContainerStyle={{ paddingBottom: 185 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void handleRefresh()}
              tintColor="#ffffff"
              colors={["#ffffff"]}
              progressBackgroundColor="#18181b"
            />
          }
        >
          {/* Header */}
          <View className="px-5 pt-2 pb-3">
            <View className="flex-row items-center justify-between mb-3">
              <View className="flex-row items-center">
                <SunohBrandLogo />
                <Text className="font-inter-semibold text-white/50 text-[18px] ml-2.5 tracking-tight">
                  Dhun
                </Text>
              </View>

              <View className="flex-row items-center">
                <Pressable
                  onPress={() => navigation.navigate("Profile")}
                  className="active:opacity-80"
                  accessibilityLabel="Profile"
                >
                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 17,
                      backgroundColor: "rgba(255,255,255,0.14)",
                      borderWidth: 1,
                      borderColor: "rgba(255,255,255,0.25)",
                      alignItems: "center",
                      justifyContent: "center",
                      overflow: "hidden",
                    }}
                  >
                    {authUser?.avatarUrl ? (
                      <Image
                        source={{ uri: authUser.avatarUrl }}
                        style={{ width: 34, height: 34 }}
                        resizeMode="cover"
                      />
                    ) : (
                      <Text className="font-inter-semibold text-white text-xs">
                        {(authUser?.displayName?.[0] || "S").toUpperCase()}
                      </Text>
                    )}
                  </View>
                </Pressable>
              </View>
            </View>

            {/* Editorial Headline (replaces greeting) */}
            <View className="mb-4">
              <GradientHeading
                fontSize={30}
                lineHeight={36}
                fontFamily="OutfitBold"
                letterSpacing={-0.7}
              >
                {currentSong ? "In your rotation" : "Curated for you"}
              </GradientHeading>
              <Text className="font-inter text-white/55 text-[13px] mt-0.5" numberOfLines={1}>
                {currentSong
                  ? `Playing ${currentSong.title} · ${currentSong.artist}`
                  : "Fresh picks, charts & your offline library"}
              </Text>
            </View>

            {/* Search Bar */}
            <Pressable
              onPress={() => navigation.navigate("Discover", { autoFocus: true })}
              accessibilityRole="search"
              accessibilityLabel="Search songs, artists, albums"
              className="h-[50px] rounded-full bg-white/10 border border-white/15 flex-row items-center pl-2 pr-4 active:bg-white/15"
            >
              <View className="w-9 h-9 rounded-full bg-white/10 items-center justify-center">
                <Search size={17} color="#ffffff" strokeWidth={2} />
              </View>
              <Text
                className="font-inter-medium text-[14px] text-white/60 ml-3 flex-1"
                numberOfLines={1}
              >
                Search songs, artists, albums...
              </Text>
            </Pressable>

            {/* Quick-Action + Offline Mode Chips */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              className="-mx-5 mt-3.5"
              contentContainerStyle={{ paddingHorizontal: 20, gap: 9 }}
            >
              <Pressable
                onPress={() =>
                  setHomePrefs(setOfflineModePref(!homePrefs.offlineMode))
                }
                className={`h-10 px-3.5 rounded-full border flex-row items-center gap-1.5 ${
                  homePrefs.offlineMode
                    ? "bg-emerald-500/25 border-emerald-400/50"
                    : "bg-white/10 border-white/15"
                }`}
              >
                <WifiOff
                  size={14}
                  color={homePrefs.offlineMode ? "#86efac" : "#ffffff"}
                  strokeWidth={2}
                />
                <Text
                  className={`font-inter-semibold text-xs ${
                    homePrefs.offlineMode ? "text-emerald-200" : "text-white/90"
                  }`}
                >
                  {homePrefs.offlineMode ? "Offline On" : "Offline Mode"}
                </Text>
              </Pressable>

              {QUICK_ACTIONS.map(({ id, label, Icon }) => {
                const displayLabel = id === "downloads" ? "Library" : label;
                return (
                  <Pressable
                    key={id}
                    onPress={() => handleQuickAction(id)}
                    className="h-10 px-3.5 rounded-full bg-white/10 border border-white/15 flex-row items-center gap-1.5 active:bg-white/15"
                  >
                    <Icon size={15} color="#ffffff" strokeWidth={1.9} />
                    <Text className="font-inter-semibold text-white/90 text-xs">
                      {displayLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Mood / Vibe Filter Chips */}
            {!homePrefs.offlineMode && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                className="-mx-5 mt-2.5"
                contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
              >
                {MOOD_CHIPS.map((mood) => {
                  const active = selectedMood === mood;
                  return (
                    <Pressable
                      key={mood}
                      onPress={() => void handleSelectMood(mood)}
                      className={`px-3.5 py-1.5 rounded-full border ${
                        active
                          ? "bg-white border-white"
                          : "bg-white/5 border-white/10"
                      }`}
                    >
                      <Text
                        className={`font-inter-semibold text-xs ${
                          active ? "text-[#111111]" : "text-white/75"
                        }`}
                      >
                        {mood}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>

          {/* Jump Back In / Resume Hero Card */}
          {heroSong && (
            <Pressable
              onPress={() => void handlePlay(heroSong)}
              onLongPress={() => setActionSong(heroSong)}
              className="mx-5 mt-2 p-3 rounded-2xl bg-white/10 border border-white/15 flex-row items-center active:opacity-85"
            >
              <View className="w-14 h-14 rounded-xl overflow-hidden bg-white/10 mr-3">
                {heroSong.thumbnail ? (
                  <Image
                    source={{ uri: heroSong.thumbnail }}
                    className="w-full h-full"
                    resizeMode="cover"
                  />
                ) : (
                  <View className="flex-1 items-center justify-center">
                    <Music size={20} color="rgba(255,255,255,0.4)" />
                  </View>
                )}
              </View>

              <View className="flex-1 pr-2">
                <Text className="font-inter-semibold text-white/60 text-[10.5px] uppercase tracking-wider">
                  {heroLabel}
                </Text>
                <Text className="font-inter-bold text-white text-sm mt-0.5" numberOfLines={1}>
                  {heroSong.title}
                </Text>
                <Text className="font-inter text-white/65 text-xs" numberOfLines={1}>
                  {heroSong.artist}
                </Text>
              </View>

              <View className="flex-row items-center gap-2">
                <Pressable
                  onPress={cycleSleepTimer}
                  hitSlop={6}
                  className={`h-9 px-2.5 rounded-full border flex-row items-center gap-1 ${
                    sleepTimerMode !== "off"
                      ? "bg-violet-500/25 border-violet-400/50"
                      : "bg-white/10 border-white/10"
                  }`}
                  accessibilityLabel="Sleep Timer"
                >
                  <Moon
                    size={13}
                    color={sleepTimerMode !== "off" ? "#ddd6fe" : "#ffffff"}
                  />
                  {sleepTimerMode !== "off" && (
                    <Text className="font-inter-semibold text-violet-200 text-[10.5px]">
                      {sleepTimerMode}
                    </Text>
                  )}
                </Pressable>

                <Pressable
                  onPress={() => navigation.navigate("Player")}
                  hitSlop={6}
                  className="w-9 h-9 rounded-full bg-white/10 items-center justify-center"
                  accessibilityLabel="Lyrics & Player"
                >
                  <Quote size={14} color="#ffffff" />
                </Pressable>

                <Pressable
                  onPress={() => navigation.navigate("Queue")}
                  hitSlop={6}
                  className="w-9 h-9 rounded-full bg-white/10 items-center justify-center relative"
                  accessibilityLabel="Open Queue"
                >
                  <ListMusic size={15} color="#ffffff" />
                  {orderedQueue.length > 0 && (
                    <View className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-white items-center justify-center">
                      <Text className="font-inter-bold text-[#111] text-[9px]">
                        {orderedQueue.length > 99 ? "99+" : orderedQueue.length}
                      </Text>
                    </View>
                  )}
                </Pressable>

                <View className="w-10 h-10 rounded-full bg-white items-center justify-center">
                  {currentSong?.id === heroSong.id && storeIsPlaying ? (
                    <Pause size={15} color="#111111" fill="#111111" />
                  ) : (
                    <Play
                      size={15}
                      color="#111111"
                      fill="#111111"
                      style={{ marginLeft: 1.5 }}
                    />
                  )}
                </View>
              </View>
            </Pressable>
          )}

          {/* Mood Filtered Results (when a mood chip is selected) */}
          {selectedMood !== "All" && (
            <View className="mt-6">
              <View className="flex-row items-center justify-between px-5 mb-3">
                <GradientHeading fontSize={22} lineHeight={28} fontFamily="OutfitBold">
                  {`${selectedMood} Picks`}
                </GradientHeading>
                <Pressable onPress={() => void handleSelectMood("All")}>
                  <Text className="font-inter-medium text-white/60 text-xs">
                    Clear
                  </Text>
                </Pressable>
              </View>
              {moodLoading ? (
                <View className="py-6 items-center">
                  <ActivityIndicator color="#ffffff" />
                </View>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
                >
                  {moodSongs.map((song) => (
                    <HorizontalSongCard
                      key={`mood-${song.id}`}
                      song={song}
                      isCurrent={currentSong?.id === song.id}
                      isPlaying={currentSong?.id === song.id && storeIsPlaying}
                      isOffline={downloadedIds.has(song.id)}
                      onPlay={handlePlay}
                      onLongPress={setActionSong}
                    />
                  ))}
                </ScrollView>
              )}
            </View>
          )}

          {/* Recently Played */}
          {(recentlyPlayed.length > 0 || recentPlaylists.length > 0) && (
            <View className="mt-5">
              <View className="flex-row items-center justify-between px-5 mb-3.5">
                <GradientHeading children="Recently Played" />

              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
              >
                {recentPlaylists.map((pl) => (
                  <Pressable
                    key={`pl-${pl.playlistId}`}
                    onPress={() =>
                      navigation.navigate("Playlist", {
                        playlistId: pl.playlistId,
                        title: pl.title,
                        subtitle: pl.subtitle,
                        thumbnail: pl.thumbnail,
                      })
                    }
                    className="active:opacity-80"
                  >
                    <View className="w-[120px] h-[120px] rounded-xl overflow-hidden bg-white/10 border border-white/15">
                      {pl.thumbnail ? (
                        <Image
                          source={{ uri: pl.thumbnail }}
                          className="w-full h-full"
                          resizeMode="cover"
                        />
                      ) : null}
                      <View
                        style={{
                          position: "absolute",
                          top: 6,
                          left: 6,
                          paddingHorizontal: 7,
                          paddingVertical: 2,
                          borderRadius: 999,
                          backgroundColor: "rgba(0,0,0,0.65)",
                        }}
                      >
                        <Text className="font-inter-semibold text-white text-[9px] uppercase">
                          Playlist
                        </Text>
                      </View>
                    </View>
                    <Text
                      className="font-inter-semibold text-white text-[13px] mt-2 w-[120px]"
                      numberOfLines={1}
                    >
                      {pl.title}
                    </Text>
                    <Text
                      className="font-inter text-white/60 text-[11.5px] mt-0.5 w-[120px]"
                      numberOfLines={1}
                    >
                      {pl.subtitle || "Playlist"}
                    </Text>
                  </Pressable>
                ))}
                {recentlyPlayed.map((song) => (
                  <HorizontalSongCard
                    key={song.id}
                    song={song}
                    isCurrent={currentSong?.id === song.id}
                    isPlaying={currentSong?.id === song.id && storeIsPlaying}
                    isOffline={downloadedIds.has(song.id)}
                    onPlay={handlePlay}
                    onLongPress={setActionSong}
                  />
                ))}
              </ScrollView>
            </View>
          )}

          {/* Pinned Rotation (User-Controlled) */}
          {homePrefs.pinnedSongs.length > 0 && (
            <View className="mt-6">
              <View className="flex-row items-center justify-between px-5 mb-3">
                <GradientHeading fontSize={20} lineHeight={26} fontFamily="OutfitBold">
                  Pinned Rotation
                </GradientHeading>
                <Text className="font-inter text-white/50 text-xs">
                  Hold to unpin
                </Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
              >
                {homePrefs.pinnedSongs.map((song) => (
                  <HorizontalSongCard
                    key={`pin-${song.id}`}
                    song={song}
                    isCurrent={currentSong?.id === song.id}
                    isPlaying={currentSong?.id === song.id && storeIsPlaying}
                    isOffline={downloadedIds.has(song.id)}
                    onPlay={handlePlay}
                    onLongPress={setActionSong}
                  />
                ))}
              </ScrollView>
            </View>
          )}

          {/* Ready Offline Rail (Always shown in Offline Mode or when tracks exist) */}
          {(offlineSongs.length > 0 || homePrefs.offlineMode) && (
            <View className="mt-6">
              <View className="flex-row items-center justify-between px-5 mb-3.5">
                <GradientHeading fontSize={21} lineHeight={27} fontFamily="OutfitBold" letterSpacing={-0.4}>
                  Ready Offline
                </GradientHeading>
                <View className="flex-row items-center gap-2">
                  {offlineSongs.length > 0 && (
                    <Pressable
                      onPress={() => void handleShufflePlayOffline()}
                      className="px-3 py-1.5 rounded-full bg-white flex-row items-center gap-1"
                    >
                      <Shuffle size={12} color="#111111" />
                      <Text className="font-inter-semibold text-[#111111] text-[11px]">
                        Shuffle All
                      </Text>
                    </Pressable>
                  )}
                  <Pressable onPress={() => navigation.navigate("Downloads")}>
                    <Text className="font-inter-medium text-white/60 text-xs">
                      Manage
                    </Text>
                  </Pressable>
                </View>
              </View>
              {offlineSongs.length === 0 ? (
                <Pressable
                  onPress={() => navigation.navigate("Downloads")}
                  className="mx-5 p-4 rounded-2xl bg-white/5 border border-white/10"
                >
                  <Text className="font-inter-semibold text-white text-sm">
                    No offline tracks saved yet
                  </Text>
                  <Text className="font-inter text-white/55 text-xs mt-1">
                    Tap here to import audio files or download tracks for offline playback.
                  </Text>
                </Pressable>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
                >
                  {offlineSongs.map((song) => (
                    <HorizontalSongCard
                      key={`off-${song.id}`}
                      song={song}
                      isCurrent={currentSong?.id === song.id}
                      isPlaying={currentSong?.id === song.id && storeIsPlaying}
                      isOffline
                      onPlay={handlePlay}
                      onLongPress={setActionSong}
                    />
                  ))}
                </ScrollView>
              )}
            </View>
          )}

          {/* Loading / Error State for Personalized Discovery */}
          {!homePrefs.offlineMode && feedLoading && forYouSongs.length === 0 && <HomeFeedSkeleton />}

          {!homePrefs.offlineMode && !feedLoading && feedError && forYouSongs.length === 0 && (
            <View className="mx-5 mt-6 p-4 rounded-2xl bg-white/5 border border-white/10 flex-row items-center justify-between">
              <Text className="font-inter text-white/70 text-xs flex-1 mr-3">
                Could not load personalized picks right now.
              </Text>
              <Pressable
                onPress={() => void loadHomeFeed()}
                className="px-3.5 py-1.5 rounded-full bg-white/15 active:opacity-80"
              >
                <Text className="font-inter-semibold text-white text-xs">
                  Retry
                </Text>
              </Pressable>
            </View>
          )}

          {/* The Trending Ten */}
          {!homePrefs.offlineMode &&
            !homePrefs.hiddenSections.includes("trending") &&
            madeForYouSongs.length > 0 && (
            <View className="mt-7">
              <View className="flex-row items-center justify-between px-5 mb-3.5">
                <GradientHeading fontSize={32} lineHeight={38} fontFamily="Anton" letterSpacing={0.6} uppercase>
                  THE TRENDING TEN
                </GradientHeading>
                <View className="flex-row items-center gap-2">
                  <Text className="font-inter-medium text-white/60 text-[12px]">
                    {chartCountryName}&apos;s Top TEN
                  </Text>
                  <Pressable
                    onPress={() => setHomePrefs(toggleHomeSectionPref("trending"))}
                    className="p-1.5 rounded-full bg-white/5"
                  >
                    <EyeOff size={13} color="rgba(255,255,255,0.5)" />
                  </Pressable>
                </View>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 20, gap: 10 }}
              >
                {madeForYouSongs.map((song, idx) => (
                  <NetflixRankedCard
                    key={song.id}
                    song={song}
                    rank={idx + 1}
                    isCurrent={currentSong?.id === song.id}
                    isPlaying={currentSong?.id === song.id && storeIsPlaying}
                    isOffline={downloadedIds.has(song.id)}
                    onPlay={handlePlay}
                    onLongPress={setActionSong}
                  />
                ))}
              </ScrollView>
            </View>
          )}

          {/* Picked For You — 3-Row Speed Dial Columns */}
          {!homePrefs.offlineMode &&
            !homePrefs.hiddenSections.includes("picked") &&
            speedDialColumns.length > 0 && (
            <View className="mt-7">
              <View className="flex-row items-center justify-between px-5 mb-3.5">
                <View className="flex-1 pr-2">
                  <GradientHeading fontSize={24} lineHeight={30} fontFamily="OutfitBold" letterSpacing={-0.6}>
                    Picked For You
                  </GradientHeading>
                  <Text className="font-inter text-white/60 text-xs mt-0.5">
                    Quick picks made around the music you love.
                  </Text>
                </View>
                <Pressable
                  onPress={() => setHomePrefs(toggleHomeSectionPref("picked"))}
                  className="p-1.5 rounded-full bg-white/5"
                >
                  <EyeOff size={13} color="rgba(255,255,255,0.5)" />
                </Pressable>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                snapToInterval={292}
                decelerationRate="fast"
                contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
              >
                {speedDialColumns.map((col, colIdx) => (
                  <View key={`sd-${colIdx}`} className="w-[280px] gap-2">
                    {col.map((song) => (
                      <SpeedDialRow
                        key={`foryou-${song.id}`}
                        song={song}
                        isCurrent={currentSong?.id === song.id}
                        isPlaying={currentSong?.id === song.id && storeIsPlaying}
                        isOffline={downloadedIds.has(song.id)}
                        onPlay={handlePlay}
                        onLongPress={setActionSong}
                      />
                    ))}
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Dynamic Taste-Matched Sections */}
          {!homePrefs.offlineMode &&
            dynamicSections.map((section) =>
            section.tracks.length > 0 ? (
              <View key={section.id} className="mt-7">
                <View className="px-5 mb-3.5">
                  <GradientHeading fontSize={22} lineHeight={28} fontFamily="OutfitBold" letterSpacing={-0.5}>
                    {section.title}
                  </GradientHeading>
                  <Text className="font-inter text-white/55 text-xs mt-0.5">
                    {section.subtitle}
                  </Text>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
                >
                  {section.tracks.map((song) => (
                    <HorizontalSongCard
                      key={`${section.id}-${song.id}`}
                      song={song}
                      isCurrent={currentSong?.id === song.id}
                      isPlaying={currentSong?.id === song.id && storeIsPlaying}
                      isOffline={downloadedIds.has(song.id)}
                      onPlay={handlePlay}
                      onLongPress={setActionSong}
                    />
                  ))}
                </ScrollView>
              </View>
            ) : null
          )}

          {/* A Little Beyond Your Taste */}
          {!homePrefs.offlineMode &&
            !homePrefs.hiddenSections.includes("beyond") &&
            filteredBeyond.length > 0 && (
            <View className="mt-7">
              <View className="flex-row items-center justify-between px-5 mb-3.5">
                <View className="flex-1 pr-2">
                  <GradientHeading fontSize={22} lineHeight={28} fontFamily="OutfitBold" letterSpacing={-0.5}>
                    A Little Beyond Your Taste
                  </GradientHeading>
                  <Text className="font-inter text-white/55 text-xs mt-0.5">
                    Fresh voices & adjacent sounds to explore
                  </Text>
                </View>
                <Pressable
                  onPress={() => setHomePrefs(toggleHomeSectionPref("beyond"))}
                  className="p-1.5 rounded-full bg-white/5"
                >
                  <EyeOff size={13} color="rgba(255,255,255,0.5)" />
                </Pressable>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
              >
                {filteredBeyond.map((song) => (
                  <HorizontalSongCard
                    key={`beyond-${song.id}`}
                    song={song}
                    isCurrent={currentSong?.id === song.id}
                    isPlaying={currentSong?.id === song.id && storeIsPlaying}
                    isOffline={downloadedIds.has(song.id)}
                    onPlay={handlePlay}
                    onLongPress={setActionSong}
                  />
                ))}
              </ScrollView>
            </View>
          )}

          {homePrefs.hiddenSections.length > 0 && !homePrefs.offlineMode && (
            <View className="px-5 mt-8 items-center">
              <Pressable
                onPress={() => {
                  let next = homePrefs;
                  for (const id of homePrefs.hiddenSections) {
                    next = toggleHomeSectionPref(id);
                  }
                  setHomePrefs(next);
                }}
                className="px-4 py-2 rounded-full bg-white/10 border border-white/15"
              >
                <Text className="font-inter-medium text-white/75 text-xs">
                  Show {homePrefs.hiddenSections.length} hidden section
                  {homePrefs.hiddenSections.length === 1 ? "" : "s"}
                </Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>

      {queueToast && (
        <View className="absolute bottom-28 self-center px-4 py-2 rounded-full bg-white shadow-lg">
          <Text className="font-inter-semibold text-[#111111] text-xs">
            {queueToast}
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
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.68)",
            justifyContent: "flex-end",
          }}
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
                    <Text className="font-inter-bold text-white text-sm" numberOfLines={1}>
                      {actionSong.title}
                    </Text>
                    <Text className="font-inter text-white/60 text-xs mt-0.5" numberOfLines={1}>
                      {actionSong.artist}
                    </Text>
                  </View>
                  <Pressable onPress={() => setActionSong(null)} hitSlop={8}>
                    <X size={18} color="rgba(255,255,255,0.65)" />
                  </Pressable>
                </View>

                <Pressable
                  onPress={() => {
                    enqueueNext({
                      id: actionSong.id,
                      title: actionSong.title,
                      artist: actionSong.artist,
                      coverUrl: actionSong.thumbnail,
                      audioUrl: "",
                      duration: actionSong.duration,
                    });
                    setActionSong(null);
                    showQueueToast("Playing next");
                  }}
                  className="flex-row items-center py-3.5"
                >
                  <Play size={18} color="#ffffff" />
                  <Text className="font-inter-semibold text-white text-sm ml-3.5">
                    Play Next
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    enqueueLast({
                      id: actionSong.id,
                      title: actionSong.title,
                      artist: actionSong.artist,
                      coverUrl: actionSong.thumbnail,
                      audioUrl: "",
                      duration: actionSong.duration,
                    });
                    setActionSong(null);
                    showQueueToast("Added to queue");
                  }}
                  className="flex-row items-center py-3.5"
                >
                  <ListPlus size={18} color="#ffffff" />
                  <Text className="font-inter-semibold text-white text-sm ml-3.5">
                    Add to Queue
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    setHomePrefs(
                      togglePinSongPref({
                        id: actionSong.id,
                        title: actionSong.title,
                        artist: actionSong.artist,
                        thumbnail: actionSong.thumbnail,
                        ...(actionSong.duration ? { duration: actionSong.duration } : {}),
                      })
                    );
                    setActionSong(null);
                  }}
                  className="flex-row items-center py-3.5"
                >
                  <Pin size={18} color="#ffffff" />
                  <Text className="font-inter-semibold text-white text-sm ml-3.5">
                    {homePrefs.pinnedSongs.some((p) => p.id === actionSong.id)
                      ? "Unpin from Home"
                      : "Pin to Home"}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    setHomePrefs(hideSongFromHomePref(actionSong.id));
                    setActionSong(null);
                    showQueueToast("Hidden from Home");
                  }}
                  className="flex-row items-center py-3.5"
                >
                  <EyeOff size={18} color="#fca5a5" />
                  <Text className="font-inter-semibold text-red-200 text-sm ml-3.5">
                    Not Interested (Hide)
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    void downloadSongByVideoId({
                      videoId: actionSong.id,
                      title: actionSong.title,
                      artist: actionSong.artist,
                      ...(actionSong.thumbnail ? { artworkUrl: actionSong.thumbnail } : {}),
                      ...(actionSong.duration ? { duration: actionSong.duration } : {}),
                    });
                    setActionSong(null);
                  }}
                  className="flex-row items-center py-3.5"
                >
                  <Download
                    size={18}
                    color={downloadedIds.has(actionSong.id) ? "#86efac" : "#ffffff"}
                  />
                  <Text className="font-inter-semibold text-white text-sm ml-3.5">
                    {downloadedIds.has(actionSong.id)
                      ? "Saved Offline"
                      : "Download for Offline"}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    const target = actionSong;
                    setActionSong(null);
                    void toggleLikeSong({
                      videoId: target.id,
                      title: target.title,
                      artist: target.artist,
                      ...(target.thumbnail ? { artworkUrl: target.thumbnail } : {}),
                    }).then((res) => {
                      if (res?.likedVideoIds) setLikedVideoIds(res.likedVideoIds);
                    });
                  }}
                  className="flex-row items-center py-3.5"
                >
                  <Heart
                    size={18}
                    color="#ffffff"
                    fill={likedVideoIds.includes(actionSong.id) ? "#ffffff" : "transparent"}
                  />
                  <Text className="font-inter-semibold text-white text-sm ml-3.5">
                    {likedVideoIds.includes(actionSong.id)
                      ? "Remove from Liked"
                      : "Save to Liked Songs"}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    const q = `${actionSong.title} ${actionSong.artist}`;
                    setActionSong(null);
                    navigation.navigate("Discover", { initialQuery: q });
                  }}
                  className="flex-row items-center py-3.5"
                >
                  <Radio size={18} color="#ffffff" />
                  <Text className="font-inter-semibold text-white text-sm ml-3.5">
                    Go to Song Radio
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
