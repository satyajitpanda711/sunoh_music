import { useEffect } from "react";
import { ActivityIndicator, Image, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

export default function SplashScreen() {
  const scale = useSharedValue(0.9);
  const opacity = useSharedValue(0);

  useEffect(() => {
    scale.value = withTiming(1, { duration: 550 });
    opacity.value = withTiming(1, { duration: 550 });
  }, [scale, opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <LinearGradient
      colors={["#1a1426", "#0e0d12", "#08080a"]}
      locations={[0, 0.55, 1]}
      style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
    >
      <Animated.View style={[{ alignItems: "center" }, animatedStyle]}>
        <View
          style={{
            width: 112,
            height: 112,
            borderRadius: 28,
            overflow: "hidden",
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.12)",
            backgroundColor: "#000000",
          }}
        >
          <Image
            source={require("../assets/icon.png")}
            style={{ width: "100%", height: "100%" }}
            resizeMode="cover"
          />
        </View>

        <Text className="font-inter-bold text-white text-3xl tracking-tight mt-5">
          Sunoh
        </Text>
        <Text className="font-inter text-white/55 text-xs tracking-widest uppercase mt-1.5">
          Pure Music
        </Text>
      </Animated.View>

      <View style={{ position: "absolute", bottom: 64 }}>
        <ActivityIndicator size="small" color="rgba(232,190,238,0.85)" />
      </View>
    </LinearGradient>
  );
}
