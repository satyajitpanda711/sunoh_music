import { memo, useId, useMemo, useState } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  Stop,
  Text as SvgText,
} from "react-native-svg";
import { usePlayerStore } from "../store/player-store";

function mixHex(hexA: string, hexB: string, ratio: number): string {
  const cleanA = hexA.replace("#", "");
  const cleanB = hexB.replace("#", "");
  if (cleanA.length !== 6 || cleanB.length !== 6) return hexA;
  const rA = parseInt(cleanA.slice(0, 2), 16);
  const gA = parseInt(cleanA.slice(2, 4), 16);
  const bA = parseInt(cleanA.slice(4, 6), 16);
  const rB = parseInt(cleanB.slice(0, 2), 16);
  const gB = parseInt(cleanB.slice(2, 4), 16);
  const bB = parseInt(cleanB.slice(4, 6), 16);
  const r = Math.round(rA + (rB - rA) * ratio);
  const g = Math.round(gA + (gB - gA) * ratio);
  const b = Math.round(bA + (bB - bA) * ratio);
  return `#${r.toString(16).padStart(2, "0")}${g
    .toString(16)
    .padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

/**
 * Ensures the dominant color end of the gradient stays bright and legible
 * on dark backgrounds by lifting very dark cover colors toward white.
 */
function buildHeadingStops(accentColor: string, hasSong: boolean) {
  const base =
    hasSong && /^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : "#9ca3af";
  const midStop = mixHex("#ffffff", base, 0.35);
  const endStop = mixHex(base, "#ffffff", 0.28);
  return {
    start: "#ffffff",
    mid: midStop,
    end: endStop,
  };
}

export interface GradientHeadingProps {
  children: string;
  fontSize?: number;
  lineHeight?: number;
  letterSpacing?: number;
  fontFamily?: "OutfitExtraBold" | "OutfitBold" | "OutfitSemiBold" | "Anton";
  uppercase?: boolean;
  accentColor?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Renders a display heading with a smooth white-to-dominant-color linear gradient
 * using react-native-svg, sized automatically from the underlying text layout.
 */
export const GradientHeading = memo(function GradientHeading({
  children,
  fontSize = 30,
  lineHeight,
  letterSpacing = -0.7,
  fontFamily = "OutfitExtraBold",
  uppercase = false,
  accentColor: overrideAccent,
  style,
}: GradientHeadingProps) {
  const storeAccent = usePlayerStore((s) => s.accentColor);
  const hasSong = usePlayerStore((s) => Boolean(s.currentSong));
  const rawId = useId();
  const gradId = useMemo(() => `gh_${rawId.replace(/[^a-zA-Z0-9]/g, "")}`, [rawId]);
  const [boxWidth, setBoxWidth] = useState(0);

  const effectiveLineHeight = lineHeight ?? Math.round(fontSize * 1.25);
  const svgHeight = Math.ceil(fontSize * 1.55);
  const vPad = Math.round((svgHeight - effectiveLineHeight) / 2);
  const displayText = uppercase ? children.toUpperCase() : children;
  const stops = useMemo(
    () => buildHeadingStops(overrideAccent ?? storeAccent, overrideAccent ? true : hasSong),
    [overrideAccent, storeAccent, hasSong]
  );

  const baselineY = vPad + Math.round(effectiveLineHeight * 0.78);

  return (
    <View
      style={[{ alignSelf: "flex-start", position: "relative", overflow: "visible" }, style]}
      onLayout={(e) => {
        const w = Math.ceil(e.nativeEvent.layout.width);
        if (w > 0 && w !== boxWidth) setBoxWidth(w);
      }}
    >
      <Text
        numberOfLines={1}
        style={{
          opacity: 0,
          fontFamily,
          fontSize,
          lineHeight: effectiveLineHeight,
          letterSpacing,
          paddingRight: 16,
        }}
      >
        {displayText}
      </Text>

      {boxWidth > 0 && (
        <Svg
          width={boxWidth + 24}
          height={svgHeight}
          style={{ position: "absolute", left: 0, top: -vPad }}
        >
          <Defs>
            <SvgLinearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0%" stopColor={stops.start} stopOpacity="0.7" />
              <Stop offset="45%" stopColor={stops.mid} stopOpacity="0.8" />
              {/* <Stop offset="100%" stopColor={stops.end} stopOpacity="1" /> */}
            </SvgLinearGradient>
          </Defs>
          <SvgText
            x={0}
            y={baselineY}
            fill={`url(#${gradId})`}
            fontFamily={fontFamily}
            fontSize={fontSize}
            letterSpacing={letterSpacing}
          >
            {displayText}
          </SvgText>
        </Svg>
      )}
    </View>
  );
});
