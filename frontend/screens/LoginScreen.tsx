import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import {
  ArrowLeft,
  Check,
  Lock,
  Mail,
  Plus,
  Sparkles,
  User as UserIcon,
} from "lucide-react-native";
import { loginUser, registerUser } from "../util/services/music-api";
import { useAuthStore } from "../store/auth-store";
import {
  ARTIST_OPTIONS,
  COUNTRY_OPTIONS,
  GENRE_OPTIONS,
  VIBE_OPTIONS,
} from "../data/taste-options";

function SunohLogo() {
  const bars = [12, 24, 18, 28, 14];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      {bars.map((height, idx) => (
        <View
          key={idx}
          style={{
            width: 4,
            height,
            borderRadius: 3,
            backgroundColor: "#ffffff",
          }}
        />
      ))}
    </View>
  );
}

export default function LoginScreen() {
  const setAuth = useAuthStore((s) => s.setAuth);

  const [mode, setMode] = useState<"login" | "register">("login");
  const [signupStep, setSignupStep] = useState<1 | 2>(1);
  const [identifier, setIdentifier] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [country, setCountry] = useState("IN");
  const [selectedGenres, setSelectedGenres] = useState<string[]>([
    "Hindi Indie",
    "Romantic",
  ]);
  const [selectedVibes, setSelectedVibes] = useState<string[]>([
    "Late Night",
    "Acoustic & Mellow",
  ]);
  const [selectedArtists, setSelectedArtists] = useState<string[]>([
    "Anuv Jain",
    "Arijit Singh",
  ]);
  const [customArtist, setCustomArtist] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const toggleItem = (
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

  const handleAddCustomArtist = () => {
    const trimmed = customArtist.trim();
    if (!trimmed) return;
    if (!selectedArtists.some((a) => a.toLowerCase() === trimmed.toLowerCase())) {
      setSelectedArtists([...selectedArtists, trimmed]);
    }
    setCustomArtist("");
  };

  const handleContinueToTaste = () => {
    setErrorMsg(null);
    if (!username.trim() || username.trim().length < 3) {
      setErrorMsg("Username must be at least 3 characters");
      return;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg("Please enter a valid email address");
      return;
    }
    if (!password || password.length < 6) {
      setErrorMsg("Password must be at least 6 characters");
      return;
    }
    setSignupStep(2);
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      if (mode === "login") {
        const res = await loginUser(identifier.trim(), password);
        await setAuth(res.token, res.user);
      } else {
        const res = await registerUser(
          username.trim(),
          email.trim(),
          password,
          displayName.trim() || username.trim(),
          selectedGenres,
          selectedArtists,
          selectedVibes,
          country
        );
        await setAuth(res.token, res.user);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Authentication failed"
      );
    } finally {
      setLoading(false);
    }
  };

  const allArtists = Array.from(new Set([...ARTIST_OPTIONS, ...selectedArtists]));

  return (
    <LinearGradient
      colors={["#102652", "#0b1630", "#080b14", "#05070e"]}
      locations={[0, 0.3, 0.65, 1]}
      style={{ flex: 1 }}
    >
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1 }}
        >
          <ScrollView
            contentContainerStyle={{
              flexGrow: 1,
              justifyContent: "center",
              paddingHorizontal: 24,
              paddingVertical: 32,
            }}
            keyboardShouldPersistTaps="handled"
          >
            {/* Brand Header */}
            <View className="items-center mb-7">
              <View className="w-16 h-16 rounded-2xl bg-white/10 border border-white/15 items-center justify-center mb-4">
                <SunohLogo />
              </View>
              <Text className="font-inter-bold text-white text-3xl tracking-tight">
                Sunoh
              </Text>
              <Text className="font-inter text-white/60 text-sm mt-1 text-center">
                {mode === "login"
                  ? "Welcome back to your music"
                  : signupStep === 1
                    ? "Create your personal Sunoh account"
                    : "Pick vibes & artists you love to tune your Home feed"}
              </Text>
            </View>

            {/* Mode Switcher */}
            {!(mode === "register" && signupStep === 2) && (
              <View className="flex-row bg-white/5 border border-white/10 rounded-full p-1 mb-6">
                <Pressable
                  onPress={() => {
                    setMode("login");
                    setSignupStep(1);
                    setErrorMsg(null);
                  }}
                  className={`flex-1 py-2.5 rounded-full items-center ${
                    mode === "login" ? "bg-white" : ""
                  }`}
                >
                  <Text
                    className={`font-inter-semibold text-sm ${
                      mode === "login" ? "text-[#0a1633]" : "text-white/75"
                    }`}
                  >
                    Sign In
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setMode("register");
                    setSignupStep(1);
                    setErrorMsg(null);
                  }}
                  className={`flex-1 py-2.5 rounded-full items-center ${
                    mode === "register" ? "bg-white" : ""
                  }`}
                >
                  <Text
                    className={`font-inter-semibold text-sm ${
                      mode === "register" ? "text-[#0a1633]" : "text-white/75"
                    }`}
                  >
                    Sign Up
                  </Text>
                </Pressable>
              </View>
            )}

            {/* Step 1: Login or Register Account Details */}
            {mode === "login" ? (
              <>
                <View className="mb-4">
                  <View className="h-12 rounded-2xl bg-white/10 border border-white/15 flex-row items-center px-4">
                    <Mail size={17} color="rgba(255,255,255,0.65)" />
                    <TextInput
                      value={identifier}
                      onChangeText={setIdentifier}
                      placeholder="Email or username"
                      placeholderTextColor="rgba(255,255,255,0.45)"
                      autoCapitalize="none"
                      autoCorrect={false}
                      className="flex-1 ml-3 text-white text-sm font-inter"
                    />
                  </View>
                </View>

                <View className="mb-5">
                  <View className="h-12 rounded-2xl bg-white/10 border border-white/15 flex-row items-center px-4">
                    <Lock size={17} color="rgba(255,255,255,0.65)" />
                    <TextInput
                      value={password}
                      onChangeText={setPassword}
                      placeholder="Password (min 6 chars)"
                      placeholderTextColor="rgba(255,255,255,0.45)"
                      secureTextEntry
                      onSubmitEditing={handleSubmit}
                      className="flex-1 ml-3 text-white text-sm font-inter"
                    />
                  </View>
                </View>

                {errorMsg && (
                  <Text className="font-inter text-red-400 text-xs text-center mb-4">
                    {errorMsg}
                  </Text>
                )}

                <Pressable
                  onPress={handleSubmit}
                  disabled={loading}
                  className="h-12 rounded-2xl bg-white items-center justify-center active:opacity-85"
                >
                  {loading ? (
                    <ActivityIndicator color="#0a1633" />
                  ) : (
                    <Text className="font-inter-bold text-[#0a1633] text-base">
                      Sign In
                    </Text>
                  )}
                </Pressable>
              </>
            ) : signupStep === 1 ? (
              <>
                <View className="mb-3.5">
                  <View className="h-12 rounded-2xl bg-white/10 border border-white/15 flex-row items-center px-4">
                    <UserIcon size={17} color="rgba(255,255,255,0.65)" />
                    <TextInput
                      value={displayName}
                      onChangeText={setDisplayName}
                      placeholder="Your name (e.g. Satyajit)"
                      placeholderTextColor="rgba(255,255,255,0.45)"
                      className="flex-1 ml-3 text-white text-sm font-inter"
                    />
                  </View>
                </View>
                <View className="mb-3.5">
                  <View className="h-12 rounded-2xl bg-white/10 border border-white/15 flex-row items-center px-4">
                    <UserIcon size={17} color="rgba(255,255,255,0.65)" />
                    <TextInput
                      value={username}
                      onChangeText={setUsername}
                      placeholder="Username"
                      placeholderTextColor="rgba(255,255,255,0.45)"
                      autoCapitalize="none"
                      autoCorrect={false}
                      className="flex-1 ml-3 text-white text-sm font-inter"
                    />
                  </View>
                </View>
                <View className="mb-3.5">
                  <View className="h-12 rounded-2xl bg-white/10 border border-white/15 flex-row items-center px-4">
                    <Mail size={17} color="rgba(255,255,255,0.65)" />
                    <TextInput
                      value={email}
                      onChangeText={setEmail}
                      placeholder="Email"
                      placeholderTextColor="rgba(255,255,255,0.45)"
                      autoCapitalize="none"
                      keyboardType="email-address"
                      autoCorrect={false}
                      className="flex-1 ml-3 text-white text-sm font-inter"
                    />
                  </View>
                </View>
                <View className="mb-5">
                  <View className="h-12 rounded-2xl bg-white/10 border border-white/15 flex-row items-center px-4">
                    <Lock size={17} color="rgba(255,255,255,0.65)" />
                    <TextInput
                      value={password}
                      onChangeText={setPassword}
                      placeholder="Password (min 6 chars)"
                      placeholderTextColor="rgba(255,255,255,0.45)"
                      secureTextEntry
                      onSubmitEditing={handleContinueToTaste}
                      className="flex-1 ml-3 text-white text-sm font-inter"
                    />
                  </View>
                </View>

                {errorMsg && (
                  <Text className="font-inter text-red-400 text-xs text-center mb-4">
                    {errorMsg}
                  </Text>
                )}

                <Pressable
                  onPress={handleContinueToTaste}
                  className="h-12 rounded-2xl bg-white flex-row items-center justify-center active:opacity-85"
                >
                  <Sparkles size={16} color="#0a1633" />
                  <Text className="font-inter-bold text-[#0a1633] text-base ml-2">
                    Next: Pick Your Vibe
                  </Text>
                </Pressable>
              </>
            ) : (
              /* Step 2: Preferred Music & Artists */
              <View>
                <Pressable
                  onPress={() => setSignupStep(1)}
                  className="flex-row items-center self-start mb-4 px-2 py-1 active:opacity-75"
                >
                  <ArrowLeft size={16} color="#ffffff" />
                  <Text className="font-inter-medium text-white/80 text-xs ml-1.5">
                    Back to account details
                  </Text>
                </Pressable>

                <Text className="font-inter-bold text-white text-sm mb-2.5">
                  Your Region (For Top Charts)
                </Text>
                <View className="flex-row flex-wrap mb-5" style={{ gap: 8 }}>
                  {COUNTRY_OPTIONS.map((c) => {
                    const active = country === c.code;
                    return (
                      <Pressable
                        key={c.code}
                        onPress={() => setCountry(c.code)}
                        className={`px-3.5 py-2 rounded-full border flex-row items-center ${
                          active
                            ? "bg-white border-white"
                            : "bg-white/10 border-white/15"
                        }`}
                      >
                        {active && (
                          <Check size={13} color="#0a1633" strokeWidth={2.5} />
                        )}
                        <Text
                          className={`font-inter-semibold text-xs ${
                            active ? "text-[#0a1633] ml-1.5" : "text-white/85"
                          }`}
                        >
                          {c.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text className="font-inter-bold text-white text-sm mb-2.5">
                  Preferred Music & Vibes
                </Text>
                <View className="flex-row flex-wrap mb-5" style={{ gap: 8 }}>
                  {GENRE_OPTIONS.map((genre) => {
                    const active = selectedGenres.includes(genre);
                    return (
                      <Pressable
                        key={genre}
                        onPress={() =>
                          toggleItem(selectedGenres, setSelectedGenres, genre)
                        }
                        className={`px-3.5 py-2 rounded-full border flex-row items-center ${
                          active
                            ? "bg-white border-white"
                            : "bg-white/10 border-white/15"
                        }`}
                      >
                        {active && (
                          <Check size={13} color="#0a1633" strokeWidth={2.5} />
                        )}
                        <Text
                          className={`font-inter-semibold text-xs ${
                            active ? "text-[#0a1633] ml-1.5" : "text-white/85"
                          }`}
                        >
                          {genre}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text className="font-inter-bold text-white text-sm mb-2.5">
                  Favourite Listening Vibes
                </Text>
                <View className="flex-row flex-wrap mb-5" style={{ gap: 8 }}>
                  {VIBE_OPTIONS.map((vibe) => {
                    const active = selectedVibes.includes(vibe);
                    return (
                      <Pressable
                        key={vibe}
                        onPress={() =>
                          toggleItem(selectedVibes, setSelectedVibes, vibe)
                        }
                        className={`px-3.5 py-2 rounded-full border flex-row items-center ${
                          active
                            ? "bg-white border-white"
                            : "bg-white/10 border-white/15"
                        }`}
                      >
                        {active && (
                          <Check size={13} color="#0a1633" strokeWidth={2.5} />
                        )}
                        <Text
                          className={`font-inter-semibold text-xs ${
                            active ? "text-[#0a1633] ml-1.5" : "text-white/85"
                          }`}
                        >
                          {vibe}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text className="font-inter-bold text-white text-sm mb-2.5">
                  Artists You Follow
                </Text>
                <View className="flex-row flex-wrap mb-3.5" style={{ gap: 8 }}>
                  {allArtists.map((artist) => {
                    const active = selectedArtists.includes(artist);
                    return (
                      <Pressable
                        key={artist}
                        onPress={() =>
                          toggleItem(selectedArtists, setSelectedArtists, artist)
                        }
                        className={`px-3.5 py-2 rounded-full border flex-row items-center ${
                          active
                            ? "bg-white border-white"
                            : "bg-white/10 border-white/15"
                        }`}
                      >
                        {active && (
                          <Check size={13} color="#0a1633" strokeWidth={2.5} />
                        )}
                        <Text
                          className={`font-inter-semibold text-xs ${
                            active ? "text-[#0a1633] ml-1.5" : "text-white/85"
                          }`}
                        >
                          {artist}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {/* Add custom artist */}
                <View className="flex-row items-center mb-5" style={{ gap: 8 }}>
                  <View className="flex-1 h-11 rounded-2xl bg-white/10 border border-white/15 flex-row items-center px-3.5">
                    <TextInput
                      value={customArtist}
                      onChangeText={setCustomArtist}
                      placeholder="Add another artist..."
                      placeholderTextColor="rgba(255,255,255,0.45)"
                      onSubmitEditing={handleAddCustomArtist}
                      className="flex-1 text-white text-xs font-inter"
                    />
                  </View>
                  <Pressable
                    onPress={handleAddCustomArtist}
                    className="h-11 px-4 rounded-2xl bg-white/15 border border-white/20 items-center justify-center active:opacity-80"
                  >
                    <Plus size={16} color="#ffffff" />
                  </Pressable>
                </View>

                {errorMsg && (
                  <Text className="font-inter text-red-400 text-xs text-center mb-4">
                    {errorMsg}
                  </Text>
                )}

                <Pressable
                  onPress={handleSubmit}
                  disabled={loading}
                  className="h-12 rounded-2xl bg-white items-center justify-center active:opacity-85"
                >
                  {loading ? (
                    <ActivityIndicator color="#0a1633" />
                  ) : (
                    <Text className="font-inter-bold text-[#0a1633] text-base">
                      Create Account & Start Listening
                    </Text>
                  )}
                </Pressable>
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}
