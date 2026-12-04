/** @type {import('tailwindcss').Config} */
module.exports = {
  // NativeWind uses this to generate styles
  content: [
    "./App.{js,jsx,ts,tsx}",
    "./app/**/*.{js,jsx,ts,tsx}",
    "./components/**/*.{js,jsx,ts,tsx}",
    "./screens/**/*.{js,jsx,ts,tsx}",
  ],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      fontFamily: {
        outfit: ["Outfit"],
        "outfit-semibold": ["OutfitSemiBold"],
        "outfit-bold": ["OutfitBold"],
        "outfit-extrabold": ["OutfitExtraBold"],
        inter: ["Inter"],
        "inter-medium": ["InterMedium"],
        "inter-semibold": ["InterSemiBold"],
        "inter-bold": ["InterBold"],
      },
    },
  },
  plugins: [],
};
