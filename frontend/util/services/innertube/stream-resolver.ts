import { File, Paths } from "expo-file-system";
import { fetchInnerTubePlayer } from "./client";
import { extractAudioStreamFromPlayer } from "./player";
import type { InnerTubeClientKind, ResolvedAudioStream } from "./types";

const EXPIRY_BUFFER_MS = 60 * 1000;
const CHUNK_SIZE = 512 * 1024;
const MAX_CONCURRENT_CHUNKS = 3;
const MIN_VALID_AUDIO_BYTES = 10_000;

const streamCache = new Map<string, ResolvedAudioStream>();
const inFlight = new Map<string, Promise<ResolvedAudioStream>>();

const CLIENT_ORDER: InnerTubeClientKind[] = ["IOS", "ANDROID_VR", "ANDROID"];

function getCachedAudioFile(videoId: string, ext: "m4a" | "webm"): File {
  return new File(Paths.cache, `sunoh_${videoId}.${ext}`);
}

function getExistingCachedUri(videoId: string): string | null {
  for (const ext of ["m4a", "webm"] as const) {
    const file = getCachedAudioFile(videoId, ext);
    if (file.exists) {
      const info = file.info();
      if (typeof info.size === "number" && info.size > MIN_VALID_AUDIO_BYTES) {
        return file.uri;
      }
      try {
        file.delete();
      } catch {
        // Ignore cleanup failures
      }
    }
  }
  return null;
}

function parseTotalBytes(contentRange: string | null): number | null {
  if (!contentRange) return null;
  const match = contentRange.match(/bytes\s+\d+-\d+\/(\d+)/i);
  if (!match) return null;
  const total = Number(match[1]);
  return Number.isFinite(total) && total > 0 ? total : null;
}

async function fetchRangeChunk(
  url: string,
  start: number,
  end: number,
  headers: Record<string, string>
): Promise<{ bytes: Uint8Array; contentRange: string | null }> {
  const res = await fetch(url, {
    headers: {
      ...headers,
      Range: `bytes=${start}-${end}`,
    },
  });

  if (res.status !== 206 && res.status !== 200) {
    throw new Error(`Chunk ${start}-${end} failed with HTTP ${res.status}`);
  }

  const buffer = await res.arrayBuffer();
  return {
    bytes: new Uint8Array(buffer),
    contentRange: res.headers.get("content-range"),
  };
}

async function downloadAudioToCache(
  videoId: string,
  resolved: ResolvedAudioStream
): Promise<string> {
  const ext: "m4a" | "webm" = resolved.mimeType.includes("webm")
    ? "webm"
    : "m4a";
  const targetFile = getCachedAudioFile(videoId, ext);

  const first = await fetchRangeChunk(
    resolved.audioUrl,
    0,
    CHUNK_SIZE - 1,
    resolved.headers
  );

  const totalBytes = parseTotalBytes(first.contentRange);
  let audioBytes: Uint8Array;

  if (!totalBytes || first.bytes.byteLength >= totalBytes) {
    audioBytes = first.bytes;
  } else {
    const combined = new Uint8Array(totalBytes);
    combined.set(first.bytes, 0);

    const ranges: Array<{ start: number; end: number }> = [];
    for (
      let start = first.bytes.byteLength;
      start < totalBytes;
      start += CHUNK_SIZE
    ) {
      ranges.push({
        start,
        end: Math.min(start + CHUNK_SIZE - 1, totalBytes - 1),
      });
    }

    for (let i = 0; i < ranges.length; i += MAX_CONCURRENT_CHUNKS) {
      const batch = ranges.slice(i, i + MAX_CONCURRENT_CHUNKS);
      const results = await Promise.all(
        batch.map(async ({ start, end }) => {
          const chunk = await fetchRangeChunk(
            resolved.audioUrl,
            start,
            end,
            resolved.headers
          );
          return { start, bytes: chunk.bytes };
        })
      );

      for (const { start, bytes } of results) {
        combined.set(bytes, start);
      }
    }

    audioBytes = combined;
  }

  targetFile.create({ overwrite: true });
  await targetFile.write(audioBytes);

  console.log(
    `[InnerTube] Cached ${videoId}.${ext} (${audioBytes.byteLength} bytes)`
  );
  return targetFile.uri;
}

async function resolveFromPhone(videoId: string): Promise<ResolvedAudioStream> {
  let lastError: Error | null = null;

  for (const clientKind of CLIENT_ORDER) {
    try {
      const { data, userAgent } = await fetchInnerTubePlayer(
        videoId,
        clientKind
      );
      const resolved = extractAudioStreamFromPlayer(
        data,
        clientKind,
        userAgent
      );
      console.log(`[InnerTube] Resolved ${videoId} via ${clientKind}`);
      const localUri = await downloadAudioToCache(videoId, resolved);
      return {
        ...resolved,
        audioUrl: localUri,
        headers: {},
      };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      console.warn(
        `[InnerTube] ${clientKind} failed for ${videoId}:`,
        lastError.message
      );
    }
  }

  throw new Error(
    lastError?.message || `Failed to resolve audio stream for ${videoId}`
  );
}

/**
 * Resolves a temporary YouTube audio stream directly from the phone's IP
 * using InnerTube, downloads it in bounded Range chunks into local cache
 * (to avoid googlevideo 403 on open GETs), and returns a local file URI.
 * Does not fall back to cloud extraction.
 */
export async function resolvePhoneAudioStream(
  videoId: string,
  forceRefresh = false
): Promise<{ audioUrl: string; headers: Record<string, string> }> {
  const cleanId = videoId.trim();
  if (!cleanId) {
    throw new Error("Invalid video ID");
  }

  if (!forceRefresh) {
    const cached = streamCache.get(cleanId);
    if (cached && cached.expiresAt - EXPIRY_BUFFER_MS > Date.now()) {
      return { audioUrl: cached.audioUrl, headers: cached.headers };
    }

    const diskUri = getExistingCachedUri(cleanId);
    if (diskUri) {
      console.log(`[InnerTube] Disk cache hit for ${cleanId}`);
      return { audioUrl: diskUri, headers: {} };
    }
  } else {
    streamCache.delete(cleanId);
    for (const ext of ["m4a", "webm"] as const) {
      const file = getCachedAudioFile(cleanId, ext);
      if (file.exists) {
        try {
          file.delete();
        } catch {
          // Ignore cleanup failures
        }
      }
    }
  }

  const existing = inFlight.get(cleanId);
  if (existing) {
    const resolved = await existing;
    return { audioUrl: resolved.audioUrl, headers: resolved.headers };
  }

  const promise = resolveFromPhone(cleanId)
    .then((resolved) => {
      streamCache.set(cleanId, resolved);
      return resolved;
    })
    .finally(() => {
      inFlight.delete(cleanId);
    });

  inFlight.set(cleanId, promise);
  const resolved = await promise;
  return { audioUrl: resolved.audioUrl, headers: resolved.headers };
}
