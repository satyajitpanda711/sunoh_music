import type { LyricsResult } from "./types.js";

const POSITIVE_TTL_MS = 6 * 60 * 60 * 1000;
const NEGATIVE_TTL_MS = 15 * 60 * 1000;

interface CacheEntry {
  value: LyricsResult | null;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();

export function buildLyricsCacheKey(title: string, artist: string): string {
  return `${title.trim().toLowerCase()}::${artist.trim().toLowerCase()}`;
}

export function getCachedLyrics(
  key: string
): { hit: true; value: LyricsResult | null } | { hit: false } {
  const entry = cache.get(key);
  if (!entry) return { hit: false };
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return { hit: false };
  }
  return { hit: true, value: entry.value };
}

export function setCachedLyrics(
  key: string,
  value: LyricsResult | null
): void {
  cache.set(key, {
    value,
    expiresAt: Date.now() + (value ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS),
  });
}
