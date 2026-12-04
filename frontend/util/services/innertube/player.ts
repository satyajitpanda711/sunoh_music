import type {
  InnerTubeAdaptiveFormat,
  InnerTubeClientKind,
  InnerTubePlayerResponse,
  ResolvedAudioStream,
} from "./types";

const SAFETY_DEFAULT_TTL_MS = 5 * 60 * 60 * 1000;

function extractExpiryMs(url: string, expiresInSeconds?: string): number {
  const match = /[?&]expire=(\d+)/.exec(url);
  if (match?.[1]) {
    const n = Number(match[1]);
    if (Number.isFinite(n) && n > 1_000_000_000) {
      return n * 1000;
    }
  }
  const fallbackSec = Number(expiresInSeconds);
  if (Number.isFinite(fallbackSec) && fallbackSec > 60) {
    return Date.now() + fallbackSec * 1000;
  }
  return Date.now() + SAFETY_DEFAULT_TTL_MS;
}

function pickBestAudioFormat(
  formats: InnerTubeAdaptiveFormat[]
): InnerTubeAdaptiveFormat | null {
  const withUrl = formats.filter(
    (f) => typeof f.url === "string" && f.url.startsWith("http")
  );
  if (withUrl.length === 0) return null;

  const audioOnly = withUrl.filter((f) =>
    (f.mimeType ?? "").toLowerCase().startsWith("audio/")
  );
  const pool = audioOnly.length > 0 ? audioOnly : withUrl;

  // Prefer M4A/AAC (itag 140 / 139) for best expo-audio Android/iOS compatibility
  const itag140 = pool.find((f) => f.itag === 140);
  if (itag140) return itag140;

  const mp4Audio = pool
    .filter((f) => (f.mimeType ?? "").toLowerCase().includes("audio/mp4"))
    .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
  if (mp4Audio[0]) return mp4Audio[0];

  const itag139 = pool.find((f) => f.itag === 139);
  if (itag139) return itag139;

  return (
    [...pool].sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0] ?? null
  );
}

export function extractAudioStreamFromPlayer(
  response: InnerTubePlayerResponse,
  clientName: InnerTubeClientKind,
  userAgent: string
): ResolvedAudioStream {
  const status = response.playabilityStatus?.status;
  if (status && status !== "OK") {
    const reason = response.playabilityStatus?.reason || status;
    throw new Error(`Track unplayable (${clientName}): ${reason}`);
  }

  const adaptive = response.streamingData?.adaptiveFormats ?? [];
  const chosen = pickBestAudioFormat(adaptive);
  if (!chosen?.url) {
    throw new Error(`No direct audio stream found (${clientName})`);
  }

  return {
    audioUrl: chosen.url,
    headers: {},
    mimeType: chosen.mimeType ?? "audio/mp4",
    expiresAt: extractExpiryMs(
      chosen.url,
      response.streamingData?.expiresInSeconds
    ),
    clientName,
  };
}
