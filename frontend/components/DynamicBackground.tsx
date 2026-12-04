import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { usePlayerStore } from "../store/player-store";

type GradientTriplet = [string, string, string];

const DEFAULT_IDLE: GradientTriplet = ["#262629", "#171719", "#0c0c0e"];

/**
 * Builds a rich, dark 3-stop gradient from the playing song's dominant/accent color,
 * or falls back to idleColors when no song is playing.
 */
export function buildDynamicGradient(
  hex: string | undefined,
  hasSong: boolean,
  idleColors: GradientTriplet = DEFAULT_IDLE
): GradientTriplet {
  if (!hasSong || !hex) return idleColors;

  const clean = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return idleColors;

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

/**
 * Universal animated gradient backdrop driven by the currently playing song's
 * dominant/accent color across all Sunoh screens.
 */
export function DynamicBackground({
  children,
  idleColors = DEFAULT_IDLE,
}: {
  children: ReactNode;
  idleColors?: GradientTriplet;
}) {
  const currentSong = usePlayerStore((s) => s.currentSong);
  const accentColor = usePlayerStore((s) => s.accentColor);

  const targetGradient = useMemo(
    () => buildDynamicGradient(accentColor, Boolean(currentSong), idleColors),
    [accentColor, currentSong, idleColors]
  );

  const [prevGradient, setPrevGradient] =
    useState<GradientTriplet>(targetGradient);
  const [activeGradient, setActiveGradient] =
    useState<GradientTriplet>(targetGradient);
  const activeRef = useRef<GradientTriplet>(targetGradient);
  const opacity = useSharedValue(1);

  useEffect(() => {
    const prev = activeRef.current;
    if (
      prev[0] === targetGradient[0] &&
      prev[1] === targetGradient[1] &&
      prev[2] === targetGradient[2]
    ) {
      return;
    }

    setPrevGradient(prev);
    setActiveGradient(targetGradient);
    activeRef.current = targetGradient;
    opacity.value = 0;
    opacity.value = withTiming(1, { duration: 750 });
  }, [targetGradient, opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <View style={{ flex: 1, backgroundColor: "#0c0c0e" }}>
      <LinearGradient
        colors={prevGradient}
        locations={[0, 0.48, 1]}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Animated.View style={[StyleSheet.absoluteFill, animatedStyle]}>
        <LinearGradient
          colors={activeGradient}
          locations={[0, 0.48, 1]}
          start={{ x: 0.15, y: 0 }}
          end={{ x: 0.85, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      {children}
    </View>
  );
}
