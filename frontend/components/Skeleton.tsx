import { useEffect } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

export function SkeletonBox({
  width,
  height,
  borderRadius = 12,
  style,
}: {
  width: number | `${number}%`;
  height: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useSharedValue(0.35);

  useEffect(() => {
    opacity.value = withRepeat(
      withSequence(
        withTiming(0.75, { duration: 750, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.35, { duration: 750, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
  }, [opacity]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: "rgba(255,255,255,0.12)",
        },
        animStyle,
        style,
      ]}
    />
  );
}

export function TrackListSkeleton({ count = 6 }: { count?: number }) {
  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 8, gap: 14 }}>
      {Array.from({ length: count }).map((_, idx) => (
        <View
          key={idx}
          style={{ flexDirection: "row", alignItems: "center" }}
        >
          <SkeletonBox width={52} height={52} borderRadius={10} />
          <View style={{ flex: 1, marginLeft: 12, gap: 7 }}>
            <SkeletonBox width="72%" height={14} borderRadius={7} />
            <SkeletonBox width="45%" height={11} borderRadius={6} />
          </View>
          <SkeletonBox width={28} height={28} borderRadius={14} />
        </View>
      ))}
    </View>
  );
}

function HorizontalShelfSkeleton() {
  return (
    <View style={{ marginTop: 26 }}>
      <View style={{ paddingHorizontal: 20, marginBottom: 14, gap: 6 }}>
        <SkeletonBox width={170} height={22} borderRadius={8} />
        <SkeletonBox width={220} height={11} borderRadius={6} />
      </View>
      <View
        style={{
          flexDirection: "row",
          paddingHorizontal: 20,
          gap: 14,
          overflow: "hidden",
        }}
      >
        {[0, 1, 2].map((idx) => (
          <View key={idx} style={{ width: 120, gap: 8 }}>
            <SkeletonBox width={120} height={120} borderRadius={14} />
            <SkeletonBox width={100} height={12} borderRadius={6} />
            <SkeletonBox width={74} height={10} borderRadius={5} />
          </View>
        ))}
      </View>
    </View>
  );
}

export function HomeFeedSkeleton() {
  return (
    <View>
      <HorizontalShelfSkeleton />
      <HorizontalShelfSkeleton />
      <HorizontalShelfSkeleton />
    </View>
  );
}

export function ProfileSkeleton() {
  return (
    <View style={{ gap: 16 }}>
      <View
        style={{
          padding: 20,
          borderRadius: 24,
          backgroundColor: "rgba(255,255,255,0.05)",
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.1)",
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        <SkeletonBox width={56} height={56} borderRadius={28} />
        <View style={{ flex: 1, marginLeft: 16, gap: 8 }}>
          <SkeletonBox width="60%" height={16} borderRadius={8} />
          <SkeletonBox width="80%" height={11} borderRadius={6} />
        </View>
      </View>

      <View
        style={{
          padding: 20,
          borderRadius: 24,
          backgroundColor: "rgba(255,255,255,0.05)",
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.1)",
          gap: 12,
        }}
      >
        <SkeletonBox width={150} height={16} borderRadius={8} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <SkeletonBox width={88} height={28} borderRadius={14} />
          <SkeletonBox width={104} height={28} borderRadius={14} />
          <SkeletonBox width={76} height={28} borderRadius={14} />
          <SkeletonBox width={116} height={28} borderRadius={14} />
        </View>
      </View>
    </View>
  );
}
