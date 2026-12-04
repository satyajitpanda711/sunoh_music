import { cleanTrackMetadata } from "../track-cleaner.js";
import {
  buildLyricsCacheKey,
  getCachedLyrics,
  setCachedLyrics,
} from "./lyrics-cache.js";
import { fetchFromLrcLib } from "./providers/lrclib.provider.js";
import type { LyricsLookupQuery, LyricsResult } from "./types.js";

export async function getLyricsForTrack(
  query: LyricsLookupQuery
): Promise<LyricsResult | null> {
  const cleaned = cleanTrackMetadata(query.title, query.artist);
  const title = cleaned.title || query.title;
  const artist = cleaned.artist || query.artist;

  const cacheKey = buildLyricsCacheKey(title, artist);
  const cached = getCachedLyrics(cacheKey);
  if (cached.hit) {
    return cached.value;
  }

  const result = await fetchFromLrcLib({
    ...query,
    title,
    artist,
  });

  setCachedLyrics(cacheKey, result);
  return result;
}
