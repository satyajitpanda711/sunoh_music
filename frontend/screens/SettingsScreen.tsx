import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import {
  ChevronLeft,
  LogOut,
  Minus,
  Plus,
  RefreshCw,
  Sliders,
  Sparkles,
  User as UserIcon,
} from "lucide-react-native";
import { DynamicBackground } from "../components/DynamicBackground";
import { GradientHeading } from "../components/GradientHeading";
import { useAuthStore } from "../store/auth-store";
import { usePlayerStore } from "../store/player-store";
import {
  getForYouFeed,
  updatePreferences,
} from "../util/services/music-api";
import { COUNTRY_OPTIONS } from "../data/taste-options";

const QUALITY_OPTIONS: Array<{
  value: "low" | "medium" | "high";
  label: string;
  hint: string;
}> = [
  { value: "low", label: "Data Saver", hint: "96 kbps" },
  { value: "medium", label: "Balanced", hint: "160 kbps" },
  { value: "high", label: "High", hint: "256+ kbps" },
];

export default function SettingsScreen() {
  const navigation = useNavigation<any>();
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const logout = useAuthStore((s) => s.logout);
  const currentSong = usePlayerStore((s) => s.currentSong);
  const accentColor = usePlayerStore((s) => s.accentColor);

  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [country, setCountry] = useState<string>(user?.country ?? "IN");
  const [audioQuality, setAudioQuality] = useState<"low" | "medium" | "high">(
    user?.preferences?.audioQuality ?? "high"
  );
  const [crossfadeSeconds, setCrossfadeSeconds] = useState<number>(
    user?.preferences?.crossfadeSeconds ?? 0
  );
  const [explicitContent, setExplicitContent] = useState<boolean>(
    user?.preferences?.explicitContent ?? true
  );

  const [saving, setSaving] = useState(false);
  const [rebuildingFeed, setRebuildingFeed] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 2600);
  };

  const persistSettings = async (next?: {
    displayName?: string;
    country?: string;
    audioQuality?: "low" | "medium" | "high";
    crossfadeSeconds?: number;
    explicitContent?: boolean;
  }) => {
    setSaving(true);
    try {
      const nextName = (next?.displayName ?? displayName).trim();
      const res = await updatePreferences(undefined, undefined, undefined, {
        ...(nextName ? { displayName: nextName } : {}),
        country: next?.country ?? country,
        preferences: {
          audioQuality: next?.audioQuality ?? audioQuality,
          crossfadeSeconds: next?.crossfadeSeconds ?? crossfadeSeconds,
          explicitContent: next?.explicitContent ?? explicitContent,
        },
      });
      await updateUser(res.user);
      showToast("Settings saved");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  const handleRebuildRecommendations = async () => {
    setRebuildingFeed(true);
    try {
      await getForYouFeed(currentSong?.id, true);
      showToast("Home recommendations refreshed");
    } catch {
      showToast("Could not refresh recommendations");
    } finally {
      setRebuildingFeed(false);
    }
  };

  return (
    <DynamicBackground>
      <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
        {/* Header */}
        <View className="px-5 pt-3 pb-3 flex-row items-center justify-between">
          <View className="flex-row items-center">
            <Pressable
              onPress={() => navigation.goBack()}
              hitSlop={10}
              className="w-10 h-10 rounded-full bg-white/10 border border-white/15 items-center justify-center mr-3 active:opacity-80"
            >
              <ChevronLeft size={20} color="#ffffff" />
            </Pressable>
            <GradientHeading fontSize={28} lineHeight={34} letterSpacing={-0.7}>
              Settings
            </GradientHeading>
          </View>

          {saving && <ActivityIndicator size="small" color="#ffffff" />}
        </View>

        {statusMessage && (
          <View className="mx-5 mb-3 px-4 py-2.5 rounded-2xl bg-white/10 border border-white/15">
            <Text className="font-inter-medium text-white text-xs text-center">
              {statusMessage}
            </Text>
          </View>
        )}

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 6,
            paddingBottom: 60,
          }}
        >
          {/* Account Section */}
          <View className="p-5 rounded-3xl bg-white/5 border border-white/10 mb-5">
            <View className="flex-row items-center mb-4">
              <UserIcon size={16} color="rgba(255,255,255,0.7)" />
              <Text className="font-inter-bold text-white text-sm ml-2">
                Account
              </Text>
            </View>

            <Text className="font-inter-semibold text-white/55 text-[11px] uppercase tracking-wider mb-1.5">
              Display Name
            </Text>
            <View className="flex-row items-center mb-4" style={{ gap: 8 }}>
              <View className="flex-1 h-11 rounded-2xl bg-white/10 border border-white/15 px-3.5 justify-center">
                <TextInput
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="Your display name"
                  placeholderTextColor="rgba(255,255,255,0.45)"
                  className="text-white text-sm font-inter"
                />
              </View>
              <Pressable
                onPress={() => void persistSettings({ displayName })}
                disabled={saving}
                className="h-11 px-4 rounded-2xl bg-white items-center justify-center active:opacity-85"
              >
                <Text className="font-inter-bold text-[#0a1633] text-xs">
                  Save
                </Text>
              </Pressable>
            </View>

            <View className="flex-row items-center justify-between pt-3 border-t border-white/10">
              <Text className="font-inter text-white/60 text-xs">Username</Text>
              <Text className="font-inter-medium text-white text-xs">
                @{user?.username || "guest"}
              </Text>
            </View>
            <View className="flex-row items-center justify-between mt-2.5 pb-4">
              <Text className="font-inter text-white/60 text-xs">Email</Text>
              <Text className="font-inter-medium text-white text-xs">
                {user?.email || "—"}
              </Text>
            </View>

            <View className="pt-3 border-t border-white/10">
              <Text className="font-inter-semibold text-white/55 text-[11px] uppercase tracking-wider mb-2">
                Charts Country / Region
              </Text>
              <View className="flex-row flex-wrap" style={{ gap: 7 }}>
                {COUNTRY_OPTIONS.map((c) => {
                  const active = country === c.code;
                  return (
                    <Pressable
                      key={c.code}
                      onPress={() => {
                        setCountry(c.code);
                        void persistSettings({ country: c.code });
                      }}
                      className={`px-3 py-1.5 rounded-full border ${
                        active
                          ? "bg-white border-white"
                          : "bg-white/10 border-white/15"
                      }`}
                    >
                      <Text
                        className={`font-inter-medium text-xs ${
                          active ? "text-[#0a1633]" : "text-white/85"
                        }`}
                      >
                        {c.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          {/* Playback Preferences */}
          <View className="p-5 rounded-3xl bg-white/5 border border-white/10 mb-5">
            <View className="flex-row items-center mb-4">
              <Sliders size={16} color="rgba(255,255,255,0.7)" />
              <Text className="font-inter-bold text-white text-sm ml-2">
                Playback & Audio
              </Text>
            </View>

            <Text className="font-inter-semibold text-white/55 text-[11px] uppercase tracking-wider mb-2.5">
              Streaming Quality
            </Text>
            <View className="flex-row mb-5" style={{ gap: 8 }}>
              {QUALITY_OPTIONS.map((opt) => {
                const active = audioQuality === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => {
                      setAudioQuality(opt.value);
                      void persistSettings({ audioQuality: opt.value });
                    }}
                    className={`flex-1 py-2.5 px-2 rounded-2xl border items-center ${
                      active
                        ? "bg-white border-white"
                        : "bg-white/10 border-white/15"
                    }`}
                  >
                    <Text
                      className={`font-inter-semibold text-xs ${
                        active ? "text-[#0a1633]" : "text-white"
                      }`}
                    >
                      {opt.label}
                    </Text>
                    <Text
                      className={`font-inter text-[10px] mt-0.5 ${
                        active ? "text-[#0a1633]/70" : "text-white/55"
                      }`}
                    >
                      {opt.hint}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Crossfade Stepper */}
            <View className="flex-row items-center justify-between py-3 border-t border-white/10">
              <View>
                <Text className="font-inter-semibold text-white text-sm">
                  Crossfade
                </Text>
                <Text className="font-inter text-white/55 text-xs mt-0.5">
                  Smoothly blend between songs
                </Text>
              </View>
              <View className="flex-row items-center" style={{ gap: 10 }}>
                <Pressable
                  onPress={() => {
                    const next = Math.max(0, crossfadeSeconds - 1);
                    setCrossfadeSeconds(next);
                    void persistSettings({ crossfadeSeconds: next });
                  }}
                  className="w-8 h-8 rounded-full bg-white/10 border border-white/15 items-center justify-center active:opacity-75"
                >
                  <Minus size={14} color="#ffffff" />
                </Pressable>
                <Text className="font-inter-bold text-white text-sm w-8 text-center">
                  {crossfadeSeconds}s
                </Text>
                <Pressable
                  onPress={() => {
                    const next = Math.min(12, crossfadeSeconds + 1);
                    setCrossfadeSeconds(next);
                    void persistSettings({ crossfadeSeconds: next });
                  }}
                  className="w-8 h-8 rounded-full bg-white/10 border border-white/15 items-center justify-center active:opacity-75"
                >
                  <Plus size={14} color="#ffffff" />
                </Pressable>
              </View>
            </View>

            {/* Explicit Content */}
            <View className="flex-row items-center justify-between pt-3 border-t border-white/10">
              <View className="flex-1 pr-3">
                <Text className="font-inter-semibold text-white text-sm">
                  Allow Explicit Content
                </Text>
                <Text className="font-inter text-white/55 text-xs mt-0.5">
                  Play tracks marked as explicit
                </Text>
              </View>
              <Switch
                value={explicitContent}
                onValueChange={(val) => {
                  setExplicitContent(val);
                  void persistSettings({ explicitContent: val });
                }}
                trackColor={{
                  false: "rgba(255,255,255,0.2)",
                  true: currentSong ? accentColor : "#ffffff",
                }}
                thumbColor="#ffffff"
              />
            </View>
          </View>

          {/* Discovery & Cache */}
          <View className="p-5 rounded-3xl bg-white/5 border border-white/10 mb-6">
            <View className="flex-row items-center mb-3">
              <Sparkles size={16} color="rgba(255,255,255,0.7)" />
              <Text className="font-inter-bold text-white text-sm ml-2">
                Recommendations & Cache
              </Text>
            </View>

            <Pressable
              onPress={() => void handleRebuildRecommendations()}
              disabled={rebuildingFeed}
              className="h-11 rounded-2xl bg-white/10 border border-white/15 flex-row items-center justify-center active:opacity-80"
            >
              {rebuildingFeed ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <>
                  <RefreshCw size={15} color="#ffffff" />
                  <Text className="font-inter-semibold text-white text-xs ml-2">
                    Refresh Home Recommendations
                  </Text>
                </>
              )}
            </Pressable>
          </View>

          {/* Sign Out */}
          <Pressable
            onPress={() => void logout()}
            className="h-12 rounded-2xl bg-red-500/15 border border-red-400/30 flex-row items-center justify-center active:opacity-80"
          >
            <LogOut size={17} color="#f87171" />
            <Text className="font-inter-semibold text-red-300 text-sm ml-2">
              Sign Out
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </DynamicBackground>
  );
}
