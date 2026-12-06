import { NativeModules, Platform } from "react-native";

type NativeNewPipeResult = {
  audioUrl?: string;
  mimeType?: string;
  bitrate?: number;
};

type NewPipeNativeModule = {
  resolveAudioUrl: (videoId: string) => Promise<NativeNewPipeResult>;
};

const CACHE_TTL_MS = 30 * 60 * 1000;
const urlCache = new Map<string, { audioUrl: string; expiresAt: number }>();

/**
 * Resolves a direct YouTube audio stream URL locally on Android using
 * NewPipeExtractor (from the user's own IP, bypassing cloud datacenter blocks).
 * Returns null safely if the native module isn't compiled in (e.g. Expo Go)
 * or if extraction fails, allowing seamless fallback to the backend.
 */
export async function resolveAudioViaNativeExtractor(
  videoId: string,
  forceRefresh = false
): Promise<{ audioUrl: string } | null> {
  if (Platform.OS !== "android") return null;

  const mod = NativeModules.NewPipeModule as NewPipeNativeModule | undefined;
  if (!mod || typeof mod.resolveAudioUrl !== "function") {
    console.log("[NewPipe] Native module not available, using backend");
    return null;
  }

  const cleanId = videoId.trim();
  if (!cleanId) return null;

  if (!forceRefresh) {
    const cached = urlCache.get(cleanId);
    if (cached && cached.expiresAt > Date.now()) {
      console.log(`[NewPipe] Cache hit for ${cleanId}`);
      return { audioUrl: cached.audioUrl };
    }
  }

  const startedAt = Date.now();
  try {
    const res = await mod.resolveAudioUrl(cleanId);
    if (res?.audioUrl && res.audioUrl.startsWith("http")) {
      urlCache.set(cleanId, {
        audioUrl: res.audioUrl,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
      console.log(
        `[NewPipe] Resolved audio on-device for ${cleanId} (${res.mimeType || "audio"}, ${res.bitrate ?? 0}bps in ${Date.now() - startedAt}ms)`
      );
      return { audioUrl: res.audioUrl };
    }
  } catch (err) {
    console.warn("[NewPipe] On-device extraction failed, falling back to backend:", err);
  }

  return null;
}
