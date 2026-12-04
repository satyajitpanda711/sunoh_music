import { Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function DiscoverScreen() {
  return (
    <SafeAreaView className="flex-1 bg-[#111111] items-center justify-center">
      <Text className="text-3xl font-inter-bold text-white">Discover</Text>
    </SafeAreaView>
  );
}
