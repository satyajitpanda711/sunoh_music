import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import {
  Check,
  ChevronRight,
  Disc3,
  Edit3,
  HardDrive,
  Heart,
  Plus,
  Settings,
  X,
} from "lucide-react-native";
import { DynamicBackground } from "../components/DynamicBackground";
import { GradientHeading } from "../components/GradientHeading";
import { ProfileSkeleton } from "../components/Skeleton";
import { useAuthStore } from "../store/auth-store";
import { usePlayerStore } from "../store/player-store";
import {
  fetchCurrentUser,
  getLikedSongs,
  getRecentSongs,
  updatePreferences,
} from "../util/services/music-api";
import {
  ARTIST_OPTIONS,
  GENRE_OPTIONS,
  VIBE_OPTIONS,
} from "../data/taste-options";

function SunohBarsMark() {
  const heights = [10, 18, 13, 21, 12];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
      {heights.map((h, i) => (
        <View
          key={i}
          style={{
            width: 3,
            height: h,
            borderRadius: 2,
            backgroundColor: "#ffffff",
          }}
        />
      ))}
    </View>
  );
}

export default function ProfileScreen() {
  const navigation = useNavigation<any>();
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const accentColor = usePlayerStore((s) => s.accentColor);
  const currentSong = usePlayerStore((s) => s.currentSong);
  const likedVideoIds = usePlayerStore((s) => s.likedVideoIds);
  const setLikedVideoIds = usePlayerStore((s) => s.setLikedVideoIds);

  const [isEditing, setIsEditing] = useState(false);
  const [genres, setGenres] = useState<string[]>(user?.preferredGenres ?? []);
  const [vibes, setVibes] = useState<string[]>(user?.preferredVibes ?? []);
  const [artists, setArtists] = useState<string[]>(user?.preferredArtists ?? []);
  const [customArtist, setCustomArtist] = useState("");
  const [recentCount, setRecentCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [initialSyncing, setInitialSyncing] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const syncProfile = useCallback(async () => {
    try {
      const [fresh, recent, likes] = await Promise.all([
        fetchCurrentUser(),
        getRecentSongs(30),
        getLikedSongs(),
      ]);
      if (fresh) {
        await updateUser(fresh);
      }
      setRecentCount(recent.length);
      if (likes.likedVideoIds.length > 0 || likedVideoIds.length === 0) {
        setLikedVideoIds(likes.likedVideoIds);
      }
    } finally {
      setInitialSyncing(false);
    }
  }, [updateUser, setLikedVideoIds, likedVideoIds.length]);

  useFocusEffect(
    useCallback(() => {
      void syncProfile();
    }, [syncProfile])
  );

  useEffect(() => {
    if (!isEditing) {
      setGenres(user?.preferredGenres ?? []);
      setVibes(user?.preferredVibes ?? []);
      setArtists(user?.preferredArtists ?? []);
    }
  }, [user, isEditing]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await syncProfile();
    } finally {
      setRefreshing(false);
    }
  }, [syncProfile]);

  const toggleTag = (
    list: string[],
    setList: (next: string[]) => void,
    item: string
  ) => {
    if (list.includes(item)) {
      setList(list.filter((v) => v !== item));
    } else {
      setList([...list, item]);
    }
  };

  const handleAddArtist = () => {
    const trimmed = customArtist.trim();
    if (!trimmed) return;
    if (!artists.some((a) => a.toLowerCase() === trimmed.toLowerCase())) {
      setArtists([...artists, trimmed]);
    }
    setCustomArtist("");
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await updatePreferences(genres, artists, vibes);
      await updateUser(res.user);
      setIsEditing(false);
      setFeedback("Taste profile updated");
      setTimeout(() => setFeedback(null), 2500);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Failed to save preferences"
      );
    } finally {
      setSaving(false);
    }
  };

  const allGenres = Array.from(new Set([...GENRE_OPTIONS, ...genres]));
  const allVibes = Array.from(new Set([...VIBE_OPTIONS, ...vibes]));
  const allArtists = Array.from(new Set([...ARTIST_OPTIONS, ...artists]));

  const likedCount = likedVideoIds.length || user?.likedCount || 0;
  const followingCount = user?.preferredArtists?.length ?? 0;
  const avatarInitial = (user?.displayName || user?.username || "S")
    .trim()
    .charAt(0)
    .toUpperCase();

  return (
    <DynamicBackground>
      <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 12,
            paddingBottom: 175,
          }}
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
          {/* Top Bar */}
          <View className="flex-row items-center justify-between mb-6">
            <View className="flex-row items-center">
              <SunohBarsMark />
              <GradientHeading
                fontSize={30}
                lineHeight={36}
                letterSpacing={-0.8}
                style={{ marginLeft: 10 }}
              >
                Profile
              </GradientHeading>
            </View>

            <Pressable
              onPress={() => navigation.navigate("Settings")}
              hitSlop={10}
              className="w-10 h-10 rounded-full bg-white/10 border border-white/15 items-center justify-center active:opacity-75"
              accessibilityLabel="Settings"
            >
              <Settings size={19} color="#ffffff" />
            </Pressable>
          </View>

          {initialSyncing && !user ? (
            <ProfileSkeleton />
          ) : (
            <>
              {/* Identity Hero + Real Stats Card */}
              <View className="p-5 rounded-3xl bg-white/5 border border-white/10 mb-5">
                <View className="flex-row items-center mb-5">
                  <View
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: 32,
                      backgroundColor: "rgba(255,255,255,0.12)",
                      borderWidth: 2,
                      borderColor: currentSong
                        ? accentColor
                        : "rgba(255,255,255,0.3)",
                      alignItems: "center",
                      justifyContent: "center",
                      marginRight: 16,
                    }}
                  >
                    <Text className="font-outfit-bold text-white text-2xl">
                      {avatarInitial}
                    </Text>
                  </View>

                  <View className="flex-1 min-w-0">
                    <Text
                      className="font-outfit-bold text-white text-xl"
                      numberOfLines={1}
                    >
                      {user?.displayName || "Sunoh Listener"}
                    </Text>
                    <Text
                      className="font-inter text-white/60 text-xs mt-0.5"
                      numberOfLines={1}
                    >
                      @{user?.username || "guest"}
                    </Text>
                    <Text
                      className="font-inter text-white/40 text-[11px] mt-0.5"
                      numberOfLines={1}
                    >
                      {user?.email || ""}
                    </Text>
                  </View>
                </View>

                {/* 3-Column Stats Strip */}
                <View className="flex-row pt-4 border-t border-white/10">
                  <View className="flex-1 items-center">
                    <Text className="font-outfit-bold text-white text-lg">
                      {recentCount}
                    </Text>
                    <Text className="font-inter text-white/55 text-[11px]">
                      Recent Plays
                    </Text>
                  </View>
                  <View className="w-[1px] bg-white/10" />
                  <View className="flex-1 items-center">
                    <Text className="font-outfit-bold text-white text-lg">
                      {likedCount}
                    </Text>
                    <Text className="font-inter text-white/55 text-[11px]">
                      Liked
                    </Text>
                  </View>
                  <View className="w-[1px] bg-white/10" />
                  <View className="flex-1 items-center">
                    <Text className="font-outfit-bold text-white text-lg">
                      {followingCount}
                    </Text>
                    <Text className="font-inter text-white/55 text-[11px]">
                      Following
                    </Text>
                  </View>
                </View>
              </View>

              {/* Taste Profile Card */}
              <View className="p-5 rounded-3xl bg-white/5 border border-white/10 mb-5">
                <View className="flex-row items-center justify-between mb-4">
                  <View>
                    <GradientHeading
                      fontSize={20}
                      lineHeight={26}
                      fontFamily="OutfitBold"
                      letterSpacing={-0.4}
                    >
                      Your Taste
                    </GradientHeading>
                    <Text className="font-inter text-white/55 text-xs mt-0.5">
                      Shapes your Home discovery & picks
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => setIsEditing((prev) => !prev)}
                    className="px-3 py-1.5 rounded-full bg-white/10 border border-white/15 flex-row items-center active:opacity-80"
                  >
                    {isEditing ? (
                      <>
                        <X size={13} color="#ffffff" />
                        <Text className="font-inter-medium text-white text-xs ml-1">
                          Cancel
                        </Text>
                      </>
                    ) : (
                      <>
                        <Edit3 size={13} color="#ffffff" />
                        <Text className="font-inter-medium text-white text-xs ml-1.5">
                          Edit
                        </Text>
                      </>
                    )}
                  </Pressable>
                </View>

                {feedback && (
                  <Text className="font-inter-medium text-emerald-300 text-xs mb-3">
                    {feedback}
                  </Text>
                )}

                {isEditing ? (
                  <View>
                    <Text className="font-inter-semibold text-white/60 text-[11px] uppercase tracking-wider mb-2">
                      Preferred Genres
                    </Text>
                    <View className="flex-row flex-wrap mb-4" style={{ gap: 7 }}>
                      {allGenres.map((genre) => {
                        const active = genres.includes(genre);
                        return (
                          <Pressable
                            key={genre}
                            onPress={() => toggleTag(genres, setGenres, genre)}
                            className={`px-3 py-1.5 rounded-full border flex-row items-center ${
                              active
                                ? "bg-white border-white"
                                : "bg-white/10 border-white/15"
                            }`}
                          >
                            {active && (
                              <Check
                                size={12}
                                color="#0a1633"
                                strokeWidth={2.5}
                              />
                            )}
                            <Text
                              className={`font-inter-medium text-xs ${
                                active ? "text-[#0a1633] ml-1" : "text-white/85"
                              }`}
                            >
                              {genre}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>

                    <Text className="font-inter-semibold text-white/60 text-[11px] uppercase tracking-wider mb-2">
                      Favourite Listening Vibes
                    </Text>
                    <View className="flex-row flex-wrap mb-4" style={{ gap: 7 }}>
                      {allVibes.map((vibe) => {
                        const active = vibes.includes(vibe);
                        return (
                          <Pressable
                            key={vibe}
                            onPress={() => toggleTag(vibes, setVibes, vibe)}
                            className={`px-3 py-1.5 rounded-full border flex-row items-center ${
                              active
                                ? "bg-white border-white"
                                : "bg-white/10 border-white/15"
                            }`}
                          >
                            {active && (
                              <Check
                                size={12}
                                color="#0a1633"
                                strokeWidth={2.5}
                              />
                            )}
                            <Text
                              className={`font-inter-medium text-xs ${
                                active ? "text-[#0a1633] ml-1" : "text-white/85"
                              }`}
                            >
                              {vibe}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>

                    <Text className="font-inter-semibold text-white/60 text-[11px] uppercase tracking-wider mb-2">
                      Followed Artists
                    </Text>
                    <View className="flex-row flex-wrap mb-3" style={{ gap: 7 }}>
                      {allArtists.map((artist) => {
                        const active = artists.includes(artist);
                        return (
                          <Pressable
                            key={artist}
                            onPress={() => toggleTag(artists, setArtists, artist)}
                            className={`px-3 py-1.5 rounded-full border flex-row items-center ${
                              active
                                ? "bg-white border-white"
                                : "bg-white/10 border-white/15"
                            }`}
                          >
                            {active && (
                              <Check
                                size={12}
                                color="#0a1633"
                                strokeWidth={2.5}
                              />
                            )}
                            <Text
                              className={`font-inter-medium text-xs ${
                                active ? "text-[#0a1633] ml-1" : "text-white/85"
                              }`}
                            >
                              {artist}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>

                    <View
                      className="flex-row items-center mb-4"
                      style={{ gap: 8 }}
                    >
                      <View className="flex-1 h-10 rounded-xl bg-white/10 border border-white/15 px-3 justify-center">
                        <TextInput
                          value={customArtist}
                          onChangeText={setCustomArtist}
                          placeholder="Add artist..."
                          placeholderTextColor="rgba(255,255,255,0.45)"
                          onSubmitEditing={handleAddArtist}
                          className="text-white text-xs font-inter"
                        />
                      </View>
                      <Pressable
                        onPress={handleAddArtist}
                        className="h-10 px-3.5 rounded-xl bg-white/15 border border-white/20 items-center justify-center"
                      >
                        <Plus size={15} color="#ffffff" />
                      </Pressable>
                    </View>

                    <Pressable
                      onPress={() => void handleSave()}
                      disabled={saving}
                      className="h-11 rounded-2xl bg-white items-center justify-center active:opacity-85"
                    >
                      {saving ? (
                        <ActivityIndicator color="#0a1633" />
                      ) : (
                        <Text className="font-inter-bold text-[#0a1633] text-sm">
                          Save Taste Profile
                        </Text>
                      )}
                    </Pressable>
                  </View>
                ) : (
                  <View>
                    <View className="mb-4">
                      <Text className="font-inter-semibold text-white/60 text-[11px] uppercase tracking-wider mb-2">
                        Preferred Genres
                      </Text>
                      {genres.length > 0 ? (
                        <View className="flex-row flex-wrap" style={{ gap: 6 }}>
                          {genres.map((genre) => (
                            <View
                              key={genre}
                              className="px-3 py-1.5 rounded-full bg-white/10 border border-white/15 flex-row items-center"
                            >
                              <Disc3 size={11} color="rgba(255,255,255,0.7)" />
                              <Text className="font-inter-medium text-white text-xs ml-1.5">
                                {genre}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : (
                        <Text className="font-inter text-white/45 text-xs">
                          No genres selected yet. Tap Edit to customize.
                        </Text>
                      )}
                    </View>

                    <View className="mb-4">
                      <Text className="font-inter-semibold text-white/60 text-[11px] uppercase tracking-wider mb-2">
                        Favourite Vibes
                      </Text>
                      {vibes.length > 0 ? (
                        <View className="flex-row flex-wrap" style={{ gap: 6 }}>
                          {vibes.map((vibe) => (
                            <View
                              key={vibe}
                              className="px-3 py-1.5 rounded-full bg-white/10 border border-white/15"
                            >
                              <Text className="font-inter-medium text-white text-xs">
                                {vibe}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : (
                        <Text className="font-inter text-white/45 text-xs">
                          No vibes selected yet. Tap Edit to pick your mood.
                        </Text>
                      )}
                    </View>

                    <View>
                      <Text className="font-inter-semibold text-white/60 text-[11px] uppercase tracking-wider mb-2">
                        Followed Artists
                      </Text>
                      {artists.length > 0 ? (
                        <View className="flex-row flex-wrap" style={{ gap: 6 }}>
                          {artists.map((artist) => (
                            <View
                              key={artist}
                              className="px-3 py-1.5 rounded-full bg-white/10 border border-white/15"
                            >
                              <Text className="font-inter-medium text-white text-xs">
                                {artist}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : (
                        <Text className="font-inter text-white/45 text-xs">
                          No followed artists yet. Tap Edit to follow artists.
                        </Text>
                      )}
                    </View>
                  </View>
                )}
              </View>

              {/* Quick Library & Settings Navigation */}
              <View style={{ gap: 10 }}>
                <Pressable
                  onPress={() => navigation.navigate("Downloads")}
                  className="px-4 py-3.5 rounded-2xl bg-white/5 border border-white/10 flex-row items-center justify-between active:opacity-80"
                >
                  <View className="flex-row items-center">
                    <Heart size={18} color="#ffffff" />
                    <Text className="font-inter-semibold text-white text-sm ml-3">
                      Liked Songs
                    </Text>
                  </View>
                  <View className="flex-row items-center">
                    <Text className="font-inter text-white/55 text-xs mr-1.5">
                      {likedCount} {likedCount === 1 ? "song" : "songs"}
                    </Text>
                    <ChevronRight size={16} color="rgba(255,255,255,0.45)" />
                  </View>
                </Pressable>

                <Pressable
                  onPress={() => navigation.navigate("Downloads")}
                  className="px-4 py-3.5 rounded-2xl bg-white/5 border border-white/10 flex-row items-center justify-between active:opacity-80"
                >
                  <View className="flex-row items-center">
                    <HardDrive size={18} color="#ffffff" />
                    <Text className="font-inter-semibold text-white text-sm ml-3">
                      Offline Library
                    </Text>
                  </View>
                  <View className="flex-row items-center">
                    <Text className="font-inter text-white/55 text-xs mr-1.5">
                      Local audio
                    </Text>
                    <ChevronRight size={16} color="rgba(255,255,255,0.45)" />
                  </View>
                </Pressable>

                <Pressable
                  onPress={() => navigation.navigate("Settings")}
                  className="px-4 py-3.5 rounded-2xl bg-white/5 border border-white/10 flex-row items-center justify-between active:opacity-80"
                >
                  <View className="flex-row items-center">
                    <Settings size={18} color="#ffffff" />
                    <Text className="font-inter-semibold text-white text-sm ml-3">
                      Settings & Playback
                    </Text>
                  </View>
                  <View className="flex-row items-center">
                    <Text className="font-inter text-white/55 text-xs mr-1.5">
                      {user?.preferences?.audioQuality === "low"
                        ? "Data Saver"
                        : user?.preferences?.audioQuality === "medium"
                          ? "Balanced"
                          : "High"}
                    </Text>
                    <ChevronRight size={16} color="rgba(255,255,255,0.45)" />
                  </View>
                </Pressable>
              </View>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </DynamicBackground>
  );
}
