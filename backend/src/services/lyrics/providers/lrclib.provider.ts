import type { LyricLine, LyricsLookupQuery, LyricsResult } from "../types.js";

const LRC_LINE_RE = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

export function parseLrc(lrcText: string, trackDuration?: number): LyricLine[] {
  const rawLines = lrcText.split(/\r?\n/);
  const parsed: LyricLine[] = [];

  for (const raw of rawLines) {
    const matches = Array.from(raw.matchAll(LRC_LINE_RE));
    if (matches.length === 0) continue;

    const text = raw.replace(LRC_LINE_RE, "").trim();
    if (!text) continue;

    for (const m of matches) {
      const mins = parseInt(m[1] ?? "0", 10);
      const secs = parseInt(m[2] ?? "0", 10);
      const fracRaw = m[3] ?? "0";
      const frac =
        fracRaw.length === 3
          ? parseInt(fracRaw, 10) / 1000
          : parseInt(fracRaw, 10) / 100;
      const startTime = Number((mins * 60 + secs + frac).toFixed(3));
      parsed.push({ startTime, text });
    }
  }

  parsed.sort((a, b) => a.startTime - b.startTime);

  for (let i = 0; i < parsed.length; i++) {
    const current = parsed[i]!;
    const next = parsed[i + 1];
    if (next) {
      current.endTime = next.startTime;
    } else if (trackDuration && trackDuration > current.startTime) {
      current.endTime = trackDuration;
    }
  }

  return parsed;
}

interface LrcLibRecord {
  id?: number;
  trackName?: string;
  artistName?: string;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
  instrumental?: boolean;
}

async function fetchJsonWithTimeout<T>(url: string): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "SunohMusicApp/1.0 (https://github.com/sunoh-app)",
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function recordToResult(
  rec: LrcLibRecord,
  duration?: number
): LyricsResult | null {
  const syncedText =
    typeof rec.syncedLyrics === "string" ? rec.syncedLyrics.trim() : "";
  const plainText =
    typeof rec.plainLyrics === "string" ? rec.plainLyrics.trim() : "";

  if (!syncedText && !plainText) return null;

  const lines = syncedText ? parseLrc(syncedText, duration) : [];
  if (lines.length > 0) {
    return {
      synced: true,
      lines,
      plainLyrics: plainText || lines.map((l) => l.text).join("\n"),
      provider: "lrclib",
      attribution: "Lyrics provided by LRCLIB",
    };
  }

  return {
    synced: false,
    lines: plainText
      .split(/\r?\n/)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((text, idx) => ({ startTime: idx, text })),
    plainLyrics: plainText,
    provider: "lrclib",
    attribution: "Lyrics provided by LRCLIB",
  };
}

export async function fetchFromLrcLib(
  query: LyricsLookupQuery
): Promise<LyricsResult | null> {
  const title = query.title.trim();
  const artist = query.artist.trim();
  if (!title) return null;

  // 1. Exact match endpoint
  const getParams = new URLSearchParams({
    track_name: title,
    artist_name: artist || title,
  });
  if (query.album?.trim()) {
    getParams.set("album_name", query.album.trim());
  }
  if (query.duration && query.duration > 0) {
    getParams.set("duration", String(Math.round(query.duration)));
  }

  const exact = await fetchJsonWithTimeout<LrcLibRecord>(
    `https://lrclib.net/api/get?${getParams.toString()}`
  );
  if (exact) {
    const mapped = recordToResult(exact, query.duration);
    if (mapped) return mapped;
  }

  // 2. Fallback search endpoint
  const searchParams = new URLSearchParams({
    track_name: title,
  });
  if (artist && artist.toLowerCase() !== "unknown artist") {
    searchParams.set("artist_name", artist);
  }

  const candidates = await fetchJsonWithTimeout<LrcLibRecord[]>(
    `https://lrclib.net/api/search?${searchParams.toString()}`
  );
  if (Array.isArray(candidates) && candidates.length > 0) {
    const withSynced = candidates.find((c) => Boolean(c.syncedLyrics?.trim()));
    const best = withSynced ?? candidates[0];
    if (best) {
      const mapped = recordToResult(best, query.duration);
      if (mapped) return mapped;
    }
  }

  return null;
}
