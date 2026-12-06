import { Text } from "react-native";
import { useFonts } from "expo-font";
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from "@expo-google-fonts/inter";

export function useAppFonts() {
  return useFonts({
    Inter: Inter_400Regular,
    InterMedium: Inter_500Medium,
    InterSemiBold: Inter_600SemiBold,
    InterBold: Inter_700Bold,
  });
}

export const loadFonts = useAppFonts;

// Set Inter as the default font family for all Text components app-wide
if ((Text as any).defaultProps) {
  (Text as any).defaultProps.style = [{ fontFamily: "Inter" }, (Text as any).defaultProps.style];
} else {
  (Text as any).defaultProps = { style: { fontFamily: "Inter" } };
}