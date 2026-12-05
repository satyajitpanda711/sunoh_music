import { View, Text, Pressable } from "react-native";
import { Home, Search, Library, Compass } from "lucide-react-native";
import { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MiniPlayer } from "./MiniPlayer";

export const TAB_BAR_HEIGHT = 68;

const TAB_CONFIG: Record<
  string,
  { label: string; Icon: typeof Home }
> = {
  Home: { label: "Home", Icon: Home },
  Discover: { label: "Search", Icon: Search },
  Downloads: { label: "Library", Icon: Library },
  Profile: { label: "Explore", Icon: Compass },
};

export function CustomTabBar({
  state,
  descriptors,
  navigation,
}: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const bottomOffset = Math.max(insets.bottom, 12);

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        bottom: bottomOffset,
        left: 16,
        right: 16,
        gap: 10,
        zIndex: 50,
      }}
    >
      <MiniPlayer />

      <View
        style={{
          height: TAB_BAR_HEIGHT,
          borderRadius: 20,
          overflow: "hidden",
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.18)",
          backgroundColor: "rgba(24, 24, 28, 0.88)",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-around",
          paddingHorizontal: 10,
          opacity:0.97
        }}
      >
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key] ?? {};
          const isFocused = state.index === index;

          const onPress = () => {
            const event = navigation.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };

          const onLongPress = () => {
            navigation.emit({ type: "tabLongPress", target: route.key });
          };

          const config = TAB_CONFIG[route.name] ?? {
            label: route.name,
            Icon: Home,
          };
          const { label, Icon } = config;
          const color = isFocused ? "#ffffff" : "rgba(255,255,255,0.65)";

          return (
            <Pressable
              key={route.name}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={options?.tabBarAccessibilityLabel ?? label}
              onPress={onPress}
              onLongPress={onLongPress}
              style={{
                flex: 1,
                height: "100%",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon
              opacity={isFocused?1:0.5}
                size={21}
                color={color}
                strokeWidth={isFocused ? 2.2 : 1.75}
                fill={
                  isFocused && route.name === "Home"
                    ? "#ffffff"
                    : "transparent"
                }
              />
              <Text
                numberOfLines={1}
                style={{
                  opacity:0.5,
                  marginTop: 4,
                  fontSize: 11,
                  fontFamily: isFocused
                    ? "Inter_600SemiBold"
                    : "Inter_400Regular",
                  color,
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
