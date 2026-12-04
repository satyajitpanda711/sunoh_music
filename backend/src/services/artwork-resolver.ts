import mongoose from "mongoose";
import { Song } from "../models/Song.js";
import { SongColor } from "../models/SongColor.js";
import { extractDominantColor } from "./color-extractor.js";

export interface ResolvedArtwork {
  artworkUrl: string;
  album: string;
  source: "itunes" | "deezer" | "musicbrainz" | "youtube";
  color: string;
  /** Layer-2 clean title from iTunes (only set when source === "itunes") */
  cleanTitle?: string;
  /** Layer-2 clean artist from iTunes (only set when source === "itunes") */
  cleanArtist?: string;
}

const artworkCache = new Map<string, ResolvedArtwork>();

export function getArtworkCacheStats() {
  return { memoryEntries: artworkCache.size };
}

/**
 * Strip noisy YouTube suffixes like "(Official Video)", "[Lyrics]", etc.
 * so music catalog searches match the actual track.
 */
function cleanQueryPart(text: string): string {
  return text
    .replace(/\([^)]*(official|video|audio|lyrics|lyric|hd|4k|visualizer|mv|remastered|soundtrack|ost|from\s+[^)]*|feat\.?[^)]*)[^)]*\)/gi, "")
    .replace(/\[[^\]]*(official|video|audio|lyrics|lyric|hd|4k|visualizer|mv|soundtrack|ost)[^\]]*\]/gi, "")
    .replace(/\s*\|\s*.*$/g, "")
    .replace(/\s*-\s*Topic$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchWithTimeout(
  url: string,
  headers?: Record<string, string>,
  timeoutMs = 4000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      ...(headers ? { headers } : {}),
    });
  } finally {
    clearTimeout(timer);
  }
}

function normalizeMatch(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\uac00-\ud7af\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function artistMatches(candidate: string | undefined, expected: string): boolean {
  if (!expected.trim()) return true;
  if (!candidate?.trim()) return false;
  const a = normalizeMatch(candidate);
  const b = normalizeMatch(expected);
  if (!a || !b) return false;
  if (a.includes(b) || b.includes(a)) return true;
  const aTokens = a.split(" ").filter((t) => t.length >= 2);
  const bTokens = b.split(" ").filter((t) => t.length >= 2);
  return aTokens.some((t) => bTokens.includes(t));
}

async function fromItunes(
  query: string,
  expectedTitle = "",
  expectedArtist = "",
  requireArtistMatch = false
): Promise<{
  artworkUrl: string;
  album: string;
  trackName?: string;
  artistName?: string;
  artistMatched: boolean;
} | null> {
  try {
    const res = await fetchWithTimeout(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=5`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      results?: Array<{
        artworkUrl100?: string;
        collectionName?: string;
        trackName?: string;
        artistName?: string;
      }>;
    };
    const items = (data.results ?? []).filter((r) => Boolean(r.artworkUrl100));
    if (items.length === 0) return null;

    const normTitle = normalizeMatch(expectedTitle);
    const scored = items
      .map((item) => {
        const matchedArtist = artistMatches(item.artistName, expectedArtist);
        const itemTitle = normalizeMatch(item.trackName ?? "");
        const matchedTitle =
          Boolean(normTitle) &&
          (itemTitle === normTitle ||
            itemTitle.includes(normTitle) ||
            normTitle.includes(itemTitle));
        const isCoverOrKaraoke = /\b(karaoke|tribute|cover|made famous|instrumental)\b/i.test(
          `${item.trackName ?? ""} ${item.collectionName ?? ""} ${item.artistName ?? ""}`
        );

        let score = 0;
        if (matchedArtist) score += 10;
        if (matchedTitle) score += 5;
        if (itemTitle === normTitle && normTitle) score += 3;
        if (isCoverOrKaraoke) score -= 8;

        return { item, score, matchedArtist };
      })
      .sort((a, b) => b.score - a.score);

    const best = scored[0];
    if (!best?.item.artworkUrl100) return null;
    if (requireArtistMatch && expectedArtist.trim() && !best.matchedArtist) {
      return null;
    }

    const result: {
      artworkUrl: string;
      album: string;
      trackName?: string;
      artistName?: string;
      artistMatched: boolean;
    } = {
      artworkUrl: best.item.artworkUrl100.replace(/100x100bb/, "600x600bb"),
      album: best.item.collectionName || "",
      artistMatched: best.matchedArtist,
    };
    if (best.item.trackName !== undefined) result.trackName = best.item.trackName;
    if (best.item.artistName !== undefined) result.artistName = best.item.artistName;
    return result;
  } catch {
    return null;
  }
}

async function fromDeezer(
  query: string
): Promise<{ artworkUrl: string; album: string } | null> {
  try {
    const res = await fetchWithTimeout(
      `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=1`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      data?: Array<{
        album?: {
          title?: string;
          cover_xl?: string;
          cover_big?: string;
          cover_medium?: string;
        };
      }>;
    };
    const album = data.data?.[0]?.album;
    const artworkUrl = album?.cover_xl || album?.cover_big || album?.cover_medium;
    if (!artworkUrl) return null;
    return {
      artworkUrl,
      album: album?.title || "",
    };
  } catch {
    return null;
  }
}

async function fromMusicBrainz(
  title: string,
  artist: string
): Promise<{ artworkUrl: string; album: string } | null> {
  try {
    const q = artist ? `recording:"${title}" AND artist:"${artist}"` : `recording:"${title}"`;
    const res = await fetchWithTimeout(
      `https://musicbrainz.org/ws/2/recording?query=${encodeURIComponent(q)}&fmt=json&limit=1`,
      { "User-Agent": "SunohApp/1.0 (contact@sunoh.local)" }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      recordings?: Array<{
        releases?: Array<{ id?: string; title?: string }>;
      }>;
    };
    const release = data.recordings?.[0]?.releases?.[0];
    if (!release?.id) return null;

    const caaUrl = `https://coverartarchive.org/release/${release.id}/front-500`;
    const head = await fetchWithTimeout(caaUrl, undefined, 3500);
    if (!head.ok) return null;

    return {
      artworkUrl: head.url || caaUrl,
      album: release.title || "",
    };
  } catch {
    return null;
  }
}

/**
 * Resolve square album art from 3 music metadata sources (iTunes -> Deezer -> MusicBrainz)
 * with YouTube thumbnail fallback, extract its dominant color, and retain in MongoDB.
 */
export async function resolveSongArtwork(
  videoId: string,
  title = "",
  artist = "",
  fallbackThumbnail = ""
): Promise<ResolvedArtwork> {
  const cached = artworkCache.get(videoId);
  if (cached) return cached;

  const isMongoConnected = mongoose.connection.readyState === 1;
  if (isMongoConnected) {
    const songDoc = await Song.findOne({ videoId }).lean();
    if (
      songDoc?.artworkUrl &&
      songDoc?.dominantColor &&
      songDoc?.artworkSource &&
      songDoc.artworkSource !== "youtube"
    ) {
      const result: ResolvedArtwork = {
        artworkUrl: songDoc.artworkUrl,
        album: songDoc.albumName || "",
        source: songDoc.artworkSource,
        color: songDoc.dominantColor,
        ...(songDoc.title ? { cleanTitle: songDoc.title } : {}),
        ...(songDoc.artistName ? { cleanArtist: songDoc.artistName } : {}),
      };
      artworkCache.set(videoId, result);
      return result;
    }

    const doc = await SongColor.findOne({ videoId }).lean();
    if (
      doc?.artworkUrl &&
      doc?.dominantColor &&
      doc?.artworkSource &&
      doc.artworkSource !== "youtube"
    ) {
      const result: ResolvedArtwork = {
        artworkUrl: doc.artworkUrl,
        album: doc.album || "",
        source: (doc.artworkSource as ResolvedArtwork["source"]) || "youtube",
        color: doc.dominantColor,
      };
      artworkCache.set(videoId, result);
      return result;
    }
  }

  const cleanTitle = cleanQueryPart(title);
  const cleanArtist = cleanQueryPart(artist);
  const fullQuery = [cleanTitle, cleanArtist].filter(Boolean).join(" ").trim();
  const titleParts = cleanTitle.split(/\s+-\s+|\s*\|\s*/).map((s) => s.trim()).filter(Boolean);
  const shortTitle =
    titleParts.length > 1
      ? titleParts.reduce((a, b) => (b.length > a.length ? b : a), "")
      : cleanTitle;

  const queries = Array.from(
    new Set([fullQuery, cleanTitle, shortTitle].filter(Boolean))
  );

  let artworkUrl = "";
  let album = "";
  let source: ResolvedArtwork["source"] = "youtube";
  let itunesCleanTitle: string | undefined;
  let itunesCleanArtist: string | undefined;

  const isLabelChannel = /\b(t-series|sony music|zee music|saregama|tips|yrf|musiic|music|records|vevo)\b/i.test(
    cleanArtist
  );
  const requireArtistMatch = Boolean(cleanArtist) && !isLabelChannel;

  for (const q of queries) {
    const itunes = await fromItunes(
      q,
      shortTitle || cleanTitle,
      cleanArtist,
      requireArtistMatch
    );
    if (itunes) {
      artworkUrl = itunes.artworkUrl;
      album = itunes.album;
      source = "itunes";
      if (itunes.artistMatched || !cleanArtist) {
        itunesCleanTitle = itunes.trackName;
        itunesCleanArtist = itunes.artistName;
      }
      break;
    }
    const deezer = await fromDeezer(q);
    if (deezer) {
      artworkUrl = deezer.artworkUrl;
      album = deezer.album;
      source = "deezer";
      break;
    }
  }

  if (!artworkUrl && shortTitle) {
    const mb = await fromMusicBrainz(shortTitle, cleanArtist);
    if (mb) {
      artworkUrl = mb.artworkUrl;
      album = mb.album;
      source = "musicbrainz";
    }
  }

  if (!artworkUrl) {
    artworkUrl =
      fallbackThumbnail.trim() || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    source = "youtube";
  }

  let color = "#5A6B2C";
  try {
    color = await extractDominantColor(artworkUrl);
  } catch {
    // Keep default color if image fetch fails
  }

  const resolved: ResolvedArtwork = {
    artworkUrl,
    album,
    source,
    color,
    ...(itunesCleanTitle ? { cleanTitle: itunesCleanTitle } : {}),
    ...(itunesCleanArtist ? { cleanArtist: itunesCleanArtist } : {}),
  };

  // Only cache verified album artwork in memory so transient rate-limits
  // don't lock a track onto a YouTube fallback thumbnail.
  if (source !== "youtube") {
    artworkCache.set(videoId, resolved);
  }

  if (isMongoConnected) {
    await Promise.all([
      SongColor.findOneAndUpdate(
        { videoId },
        {
          videoId,
          thumbnailUrl: fallbackThumbnail || artworkUrl,
          artworkUrl,
          album,
          artworkSource: source,
          dominantColor: color,
        },
        { upsert: true, new: true }
      ),
      Song.findOneAndUpdate(
        { videoId },
        {
          $set: {
            ...(itunesCleanTitle
              ? { title: itunesCleanTitle }
              : cleanTitle
                ? { title: cleanTitle }
                : {}),
            ...(itunesCleanArtist
              ? { artistName: itunesCleanArtist, artists: [itunesCleanArtist] }
              : cleanArtist
                ? { artistName: cleanArtist, artists: [cleanArtist] }
                : {}),
            ...(album ? { albumName: album } : {}),
            ...(fallbackThumbnail ? { thumbnailUrl: fallbackThumbnail } : {}),
            artworkUrl,
            artworkSource: source,
            dominantColor: color,
            metadataSource: source === "itunes" ? "itunes" : "youtube",
            lastFetchedAt: new Date(),
            lastVerifiedAt: new Date(),
          },
          $setOnInsert: {
            videoId,
            duration: 0,
            playCount: 0,
          },
        },
        { upsert: true }
      ),
    ]);
  }

  return resolved;
}
