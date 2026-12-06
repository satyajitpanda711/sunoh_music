import type { Request, Response } from "express";
import https from "https";
import http from "http";
import mongoose from "mongoose";
import { isValidVideoId, searchSongs } from "../services/yt-dlp.js";
import { getOrCreateSongColor } from "../services/color-extractor.js";
import { resolveSongArtwork } from "../services/artwork-resolver.js";
import { Song } from "../models/Song.js";
import { User } from "../models/User.js";
import {
  PLAYBACK_CONTEXTS,
  PlayHistory,
  type PlaybackContext,
} from "../models/PlayHistory.js";
import {
  recordPlaybackEvent,
  resolveStreamWithCache,
  updatePlaybackProgress,
} from "../services/stream-cache.js";
import { refreshSongMetadataIfStale } from "../services/metadata-freshness.js";
import { checkDependencyUpdates } from "../services/maintenance.js";
import {
  generatePersonalizedHomeFeed,
  invalidateRecommendationCache,
} from "../services/recommendation-engine.js";
import {
  getCountryTopCharts,
  getYtmArtistDetails,
  getYtmPlaylist,
  getYtmSuggestions,
  searchYtm,
  testYtmAudioStream,
  type YtmArtistDetails,
  type YtmSearchType,
  type YtmSongResult,
  type YtmStreamTestClient,
} from "../services/ytmusic.js";
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js";

const countryChartsCache = new Map<
  string,
  {
    country: string;
    countryName: string;
    results: YtmSongResult[];
    expiresAt: number;
  }
>();

const STRIP_PROXY_HEADERS = new Set([
  "transfer-encoding",
  "connection",
  "keep-alive",
  "content-encoding",
]);

function clampByteRange(range: string, audioUrl: string): string {
  if (/^bytes=\d+-\d+$/.test(range)) return range;

  const match = range.match(/^bytes=(\d+)-$/);
  if (match?.[1]) {
    const start = parseInt(match[1], 10);
    try {
      const clen = parseInt(
        new URL(audioUrl).searchParams.get("clen") ?? "",
        10
      );
      if (!isNaN(clen)) return `bytes=${start}-${clen - 1}`;
    } catch {
      // Fall through to 4 MB window
    }
    return `bytes=${start}-${start + 4 * 1024 * 1024}`;
  }

  return range;
}

export async function searchMusic(req: Request, res: Response) {
  try {
    const query = req.query.q;

    if (typeof query !== "string" || !query.trim()) {
      return res.status(400).json({ error: "Search query is required" });
    }

    const results = await searchSongs(query);
    return res.json({ results });
  } catch (error) {
    console.error("Search error:", error);
    return res.status(500).json({ error: "Failed to search" });
  }
}

export async function streamMusic(req: Request, res: Response) {
  const videoId = req.params.videoId;
  let trackLabel = String(videoId ?? "");

  try {
    if (!isValidVideoId(videoId)) {
      return res.status(400).json({ error: "Valid YouTube video ID is required" });
    }

    if (mongoose.connection.readyState === 1) {
      const songDoc = await Song.findOne({ videoId })
        .select("title artistName")
        .lean();
      if (songDoc?.title) {
        trackLabel = `${songDoc.title}${
          songDoc.artistName ? ` — ${songDoc.artistName}` : ""
        } (${videoId})`;
      }
    }

    console.log(`[STREAM] Resolving ${trackLabel}`);
    const result = await resolveStreamWithCache(videoId);
    if (!result.audioUrl) {
      console.error(`[STREAM ERROR] Empty audioUrl for ${trackLabel}`);
      return res.status(502).json({ error: "Failed to get song URL" });
    }

    console.log(`[STREAM] Ready ${trackLabel}`);
    return res.json({ ...result });
  } catch (error) {
    console.error(`[STREAM ERROR] ${trackLabel}:`, error);
    return res.status(502).json({ error: "Failed to stream" });
  }
}

const ytmTestStreamCache = new Map<
  string,
  { audioUrl: string; contentLength: number | null; mimeType: string; expiresAt: number }
>();

export async function testYtmStream(req: Request, res: Response) {
  const videoId = String(req.params.videoId ?? "").trim();
  if (!isValidVideoId(videoId)) {
    return res.status(400).json({ error: "Valid YouTube video ID is required" });
  }

  const rawClient =
    typeof req.query.client === "string"
      ? req.query.client.trim().toUpperCase()
      : "";
  const allowedClients: YtmStreamTestClient[] = [
    "VISIONOS",
    "ANDROID_VR",
    "IOS",
    "ANDROID",
    "WEB",
  ];
  const preferredClient = allowedClients.includes(
    rawClient as YtmStreamTestClient
  )
    ? (rawClient as YtmStreamTestClient)
    : undefined;

  try {
    const result = await testYtmAudioStream(videoId, preferredClient);
    if (result.audioUrl) {
      ytmTestStreamCache.set(videoId, {
        audioUrl: result.audioUrl,
        contentLength: result.contentLength,
        mimeType: result.mimeType?.split(";")[0]?.trim() || "audio/mp4",
        expiresAt: Date.now() + 15 * 60 * 1000,
      });
    }
    return res.status(result.audioUrl ? 200 : 502).json(result);
  } catch (error) {
    console.error(`[YTM STREAM TEST ERROR] ${videoId}:`, error);
    return res.status(500).json({
      error:
        error instanceof Error ? error.message : "Failed to test YTM stream",
    });
  }
}

/**
 * True progressive streaming proxy using pure youtubei.js / InnerTube (no yt-dlp).
 * Caps upstream Range requests to 512 KB so IOS URLs return 206 instead of 403,
 * and serves 206 Partial Content to browser <audio> / expo-audio immediately.
 */
export async function playYtmStreamTest(req: Request, res: Response) {
  const videoId = String(req.params.videoId ?? "").trim();
  if (!isValidVideoId(videoId)) {
    return res.status(400).json({ error: "Valid YouTube video ID is required" });
  }

  try {
    let cached = ytmTestStreamCache.get(videoId);
    if (!cached || cached.expiresAt <= Date.now()) {
      const resolved = await testYtmAudioStream(videoId);
      if (!resolved.audioUrl) {
        return res.status(502).json({ error: "No YTM stream available" });
      }
      cached = {
        audioUrl: resolved.audioUrl,
        contentLength: resolved.contentLength,
        mimeType: resolved.mimeType?.split(";")[0]?.trim() || "audio/mp4",
        expiresAt: Date.now() + 15 * 60 * 1000,
      };
      ytmTestStreamCache.set(videoId, cached);
    }

    const CHUNK_SIZE = 512 * 1024;
    const rangeHeader = typeof req.headers.range === "string" ? req.headers.range : "";
    const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
    const start = match ? Number(match[1]) : 0;
    const requestedEnd = match && match[2] ? Number(match[2]) : start + CHUNK_SIZE - 1;
    const clampedEnd = Math.min(requestedEnd, start + CHUNK_SIZE - 1);
    const maxEnd =
      cached.contentLength && cached.contentLength > 0
        ? Math.min(clampedEnd, cached.contentLength - 1)
        : clampedEnd;

    const upstream = await fetch(cached.audioUrl, {
      headers: { Range: `bytes=${start}-${maxEnd}` },
    });

    if (upstream.status !== 206 && upstream.status !== 200) {
      ytmTestStreamCache.delete(videoId);
      return res.status(502).json({ error: `Upstream HTTP ${upstream.status}` });
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    const contentRange = upstream.headers.get("content-range");
    const totalFromHeader = contentRange ? Number(contentRange.split("/")[1]) : null;
    const totalBytes = totalFromHeader || cached.contentLength || start + buf.length;
    const actualEnd = start + buf.length - 1;

    res.status(206);
    res.setHeader("Content-Type", cached.mimeType);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Content-Length", String(buf.length));
    res.setHeader("Content-Range", `bytes ${start}-${actualEnd}/${totalBytes}`);
    return res.send(buf);
  } catch (error) {
    console.error(`[YTM PLAY TEST ERROR] ${videoId}:`, error);
    return res.status(500).json({ error: "Failed to stream YTM test audio" });
  }
}

/**
 * Proxy audio stream from YouTube through the backend with Range seeking
 * and automatic 403 signed-URL refresh.
 */
export async function playMusicProxy(req: Request, res: Response) {
  const videoId = req.params.videoId;
  if (!isValidVideoId(videoId)) {
    return res.status(400).json({ error: "Valid YouTube video ID is required" });
  }

  let result: { audioUrl: string; headers?: Record<string, string> };
  try {
    result = await resolveStreamWithCache(videoId);
  } catch (err) {
    console.error(`[PROXY ERROR] Failed to resolve stream for ${videoId}:`, err);
    return res.status(502).send("Failed to resolve stream URL");
  }

  if (!result.audioUrl) {
    console.error(`[PROXY ERROR] Stream not found for ${videoId}`);
    return res.status(404).send("Stream not found");
  }

  const upstreamHeaders: Record<string, string> = {
    Connection: "keep-alive",
  };
  const rawRange = req.headers["range"] as string | undefined;
  upstreamHeaders["Range"] = rawRange
    ? clampByteRange(rawRange, result.audioUrl)
    : "bytes=0-65535";

  const proxyRequest = (
    targetUrl: string,
    redirectCount = 0,
    retried = false
  ): void => {
    if (redirectCount > 5) {
      if (!res.headersSent) res.status(502).send("Too many redirects");
      return;
    }

    const parsedUrl = new URL(targetUrl);
    const lib = parsedUrl.protocol === "https:" ? https : http;

    const upstreamReq = lib.request(
      {
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || (parsedUrl.protocol === "https:" ? 443 : 80),
        path: parsedUrl.pathname + parsedUrl.search,
        method: "GET",
        headers: upstreamHeaders,
      },
      (upstreamRes) => {
        if (
          upstreamRes.statusCode &&
          [301, 302, 307, 308].includes(upstreamRes.statusCode) &&
          upstreamRes.headers.location
        ) {
          upstreamRes.resume();
          return proxyRequest(
            upstreamRes.headers.location,
            redirectCount + 1,
            retried
          );
        }

        if (upstreamRes.statusCode === 403 && !retried) {
          upstreamRes.resume();
          console.log("PROXY: 403 received, refreshing URL for", videoId);
          resolveStreamWithCache(videoId, true)
            .then((fresh) => {
              if (fresh.audioUrl) {
                if (rawRange) {
                  upstreamHeaders["Range"] = clampByteRange(
                    rawRange,
                    fresh.audioUrl
                  );
                }
                proxyRequest(fresh.audioUrl, 0, true);
              } else if (!res.headersSent) {
                res.status(502).send("Could not refresh stream URL");
              }
            })
            .catch((err) => {
              console.error("PROXY: URL refresh failed:", err);
              if (!res.headersSent) res.status(502).send("Stream URL refresh failed");
            });
          return;
        }

        res.status(upstreamRes.statusCode ?? 200);
        for (const [key, value] of Object.entries(upstreamRes.headers)) {
          if (!STRIP_PROXY_HEADERS.has(key.toLowerCase()) && value !== undefined) {
            res.setHeader(key, value as string | string[]);
          }
        }
        res.setHeader("Accept-Ranges", "bytes");

        upstreamRes.pipe(res);
        req.on("close", () => upstreamRes.destroy());
      }
    );

    upstreamReq.on("error", (err) => {
      console.error("PROXY upstream error:", err);
      if (!res.headersSent) res.status(502).send("Upstream error");
      else res.destroy();
    });

    upstreamReq.end();
  };

  proxyRequest(result.audioUrl);
}

export async function getMusicColor(req: Request, res: Response) {
  try {
    const videoId = req.params.videoId;
    const thumbnailUrl =
      typeof req.query.url === "string" ? req.query.url : undefined;

    if (typeof videoId !== "string" || !videoId.trim()) {
      return res.status(400).json({ error: "Video ID is required" });
    }

    const color = await getOrCreateSongColor(videoId, thumbnailUrl);
    return res.json({ videoId, color });
  } catch (error) {
    console.error("Color extraction error:", error);
    return res.status(500).json({ error: "Failed to extract thumbnail color" });
  }
}

export async function getMusicArtwork(req: Request, res: Response) {
  try {
    const videoId = req.params.videoId;
    if (typeof videoId !== "string" || !videoId.trim()) {
      return res.status(400).json({ error: "Video ID is required" });
    }

    const title = typeof req.query.title === "string" ? req.query.title : "";
    const artist = typeof req.query.artist === "string" ? req.query.artist : "";
    const fallback =
      typeof req.query.fallback === "string" ? req.query.fallback : "";

    const artwork = await resolveSongArtwork(videoId, title, artist, fallback);
    return res.json({ videoId, ...artwork });
  } catch (error) {
    console.error("Artwork resolution error:", error);
    return res.status(500).json({ error: "Failed to resolve album artwork" });
  }
}

export async function getRecentMusic(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.json({ results: [] });
    }

    const rawLimit =
      typeof req.query.limit === "string" ? parseInt(req.query.limit, 10) : 10;
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 50)
      : 10;

    if (req.userId && mongoose.isValidObjectId(req.userId)) {
      const historyRows = await PlayHistory.find({
        userId: new mongoose.Types.ObjectId(req.userId),
        source: "streaming",
        songId: { $exists: true },
      })
        .sort({ playedAt: -1 })
        .limit(limit * 4)
        .populate(
          "songId",
          "videoId title artistName albumName artworkUrl thumbnailUrl duration dominantColor playCount lastFetchedAt"
        )
        .lean();

      const seenIds = new Set<string>();
      const results = [];

      for (const row of historyRows) {
        const s = row.songId as unknown as {
          _id?: mongoose.Types.ObjectId;
          videoId?: string;
          title?: string;
          artistName?: string;
          albumName?: string;
          artworkUrl?: string;
          thumbnailUrl?: string;
          duration?: number;
          dominantColor?: string;
          playCount?: number;
          lastFetchedAt?: Date;
        } | null;

        if (!s?._id || !s.videoId) continue;
        const idStr = s._id.toString();
        if (seenIds.has(idStr)) continue;
        seenIds.add(idStr);

        refreshSongMetadataIfStale(
          s.videoId,
          s.title || "Unknown Title",
          s.artistName || "Unknown Artist",
          s.lastFetchedAt
        );

        results.push({
          id: s.videoId,
          songId: idStr,
          title: s.title || "Unknown Title",
          artist: s.artistName || "Unknown Artist",
          album: s.albumName || "",
          thumbnail: s.artworkUrl || s.thumbnailUrl || "",
          duration: s.duration || 0,
          color: s.dominantColor || "#5A6B2C",
          playCount: s.playCount || 0,
          lastPlayedAt: row.playedAt,
          webpageUrl: `https://www.youtube.com/watch?v=${s.videoId}`,
        });

        if (results.length >= limit) break;
      }

      const userDoc = await User.findById(req.userId)
        .select("recentPlaylists")
        .lean();

      return res.json({
        results,
        playlists: userDoc?.recentPlaylists ?? [],
      });
    }

    const songs = await Song.find({ lastPlayedAt: { $exists: true } })
      .sort({ lastPlayedAt: -1 })
      .limit(limit)
      .select(
        "videoId title artistName albumName artworkUrl thumbnailUrl duration dominantColor playCount lastPlayedAt lastFetchedAt"
      )
      .lean();

    const results = songs.map((s) => {
      if (s.videoId) {
        refreshSongMetadataIfStale(
          s.videoId,
          s.title,
          s.artistName,
          s.lastFetchedAt
        );
      }
      return {
        id: s.videoId ?? s._id.toString(),
        songId: s._id.toString(),
        title: s.title,
        artist: s.artistName,
        album: s.albumName || "",
        thumbnail: s.artworkUrl || s.thumbnailUrl || "",
        duration: s.duration || 0,
        color: s.dominantColor || "#5A6B2C",
        playCount: s.playCount || 0,
        lastPlayedAt: s.lastPlayedAt,
        webpageUrl: s.videoId
          ? `https://www.youtube.com/watch?v=${s.videoId}`
          : "",
      };
    });

    return res.json({ results });
  } catch (error) {
    console.error("Recent songs error:", error);
    return res
      .status(500)
      .json({ error: "Failed to fetch recently played songs" });
  }
}

export async function getPlayHistory(req: AuthenticatedRequest, res: Response) {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.json({ results: [] });
    }

    const rawLimit =
      typeof req.query.limit === "string" ? parseInt(req.query.limit, 10) : 30;
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 100)
      : 30;

    const filter =
      req.userId && mongoose.isValidObjectId(req.userId)
        ? { userId: new mongoose.Types.ObjectId(req.userId) }
        : {};

    const events = await PlayHistory.find(filter)
      .sort({ playedAt: -1 })
      .limit(limit)
      .populate(
        "songId",
        "videoId title artistName albumName artworkUrl thumbnailUrl duration dominantColor"
      )
      .lean();

    return res.json({ results: events });
  } catch (error) {
    console.error("PlayHistory fetch error:", error);
    return res.status(500).json({ error: "Failed to fetch play history" });
  }
}

export async function recordPlayHistoryEvent(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    const rawSource = req.body?.source ?? "streaming";
    if (rawSource !== "streaming" && rawSource !== "local") {
      return res
        .status(400)
        .json({ error: "source must be 'streaming' or 'local'" });
    }

    const rawContext = req.body?.playbackContext;
    if (
      rawContext !== undefined &&
      (typeof rawContext !== "string" ||
        !PLAYBACK_CONTEXTS.includes(rawContext as PlaybackContext))
    ) {
      return res.status(400).json({
        error: `playbackContext must be one of: ${PLAYBACK_CONTEXTS.join(", ")}`,
      });
    }

    const playbackDuration = req.body?.playbackDuration;
    if (
      playbackDuration !== undefined &&
      (typeof playbackDuration !== "number" ||
        !Number.isFinite(playbackDuration) ||
        playbackDuration < 0)
    ) {
      return res
        .status(400)
        .json({ error: "playbackDuration must be a non-negative number" });
    }

    const completedPercentage = req.body?.completedPercentage;
    if (
      completedPercentage !== undefined &&
      (typeof completedPercentage !== "number" ||
        !Number.isFinite(completedPercentage) ||
        completedPercentage < 0 ||
        completedPercentage > 100)
    ) {
      return res
        .status(400)
        .json({ error: "completedPercentage must be between 0 and 100" });
    }

    const videoId =
      typeof req.body?.videoId === "string" ? req.body.videoId.trim() : "";

    if (rawSource === "streaming" && !isValidVideoId(videoId)) {
      return res
        .status(400)
        .json({ error: "Valid YouTube videoId is required for streaming" });
    }

    const localTitle =
      typeof req.body?.localTitle === "string"
        ? req.body.localTitle.trim()
        : typeof req.body?.title === "string"
          ? req.body.title.trim()
          : "";

    if (rawSource === "local" && !localTitle) {
      return res
        .status(400)
        .json({ error: "localTitle is required for local playback history" });
    }

    const localArtist =
      typeof req.body?.localArtist === "string"
        ? req.body.localArtist.trim()
        : typeof req.body?.artist === "string"
          ? req.body.artist.trim()
          : undefined;

    const outcome = await recordPlaybackEvent({
      source: rawSource,
      ...(videoId ? { videoId } : {}),
      ...(localTitle ? { localTitle } : {}),
      ...(localArtist ? { localArtist } : {}),
      ...(typeof req.body?.title === "string" && req.body.title.trim()
        ? { title: req.body.title.trim() }
        : {}),
      ...(typeof req.body?.artist === "string" && req.body.artist.trim()
        ? { artist: req.body.artist.trim() }
        : {}),
      ...(typeof req.body?.album === "string" && req.body.album.trim()
        ? { album: req.body.album.trim() }
        : {}),
      ...(typeof req.body?.artworkUrl === "string" && req.body.artworkUrl.trim()
        ? { artworkUrl: req.body.artworkUrl.trim() }
        : {}),
      ...(typeof req.body?.duration === "number" && req.body.duration > 0
        ? { duration: req.body.duration }
        : {}),
      ...(typeof playbackDuration === "number" ? { playbackDuration } : {}),
      ...(typeof completedPercentage === "number"
        ? { completedPercentage }
        : {}),
      ...(rawContext
        ? { playbackContext: rawContext as PlaybackContext }
        : {}),
      ...(req.userId ? { userId: req.userId } : {}),
    });

    const playingTitle =
      (typeof req.body?.title === "string" && req.body.title.trim()) ||
      localTitle ||
      videoId ||
      "Unknown Track";
    const playingArtist =
      (typeof req.body?.artist === "string" && req.body.artist.trim()) ||
      localArtist ||
      "Unknown Artist";

    console.log(
      `[NOW PLAYING] "${playingTitle}" — ${playingArtist} | source=${rawSource} context=${rawContext || "unknown"} user=${req.userId || "guest"}`
    );

    invalidateRecommendationCache(req.userId);
    return res.status(202).json({ accepted: true, ...outcome });
  } catch (error) {
    console.error("[NOW PLAYING ERROR] recordPlayHistoryEvent:", error);
    return res.status(500).json({ error: "Failed to record play event" });
  }
}

export async function updatePlayHistoryProgress(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    const historyId = req.params.id;
    if (typeof historyId !== "string" || !mongoose.isValidObjectId(historyId)) {
      return res.status(400).json({ error: "Valid history ID is required" });
    }

    const playbackDuration = req.body?.playbackDuration;
    const completedPercentage = req.body?.completedPercentage;

    if (
      typeof playbackDuration !== "number" ||
      !Number.isFinite(playbackDuration) ||
      playbackDuration < 0
    ) {
      return res
        .status(400)
        .json({ error: "playbackDuration must be a non-negative number" });
    }

    if (
      typeof completedPercentage !== "number" ||
      !Number.isFinite(completedPercentage) ||
      completedPercentage < 0 ||
      completedPercentage > 100
    ) {
      return res
        .status(400)
        .json({ error: "completedPercentage must be between 0 and 100" });
    }

    const updated = await updatePlaybackProgress(
      historyId,
      playbackDuration,
      completedPercentage
    );
    if (!updated) {
      return res.status(404).json({ error: "Play history entry not found" });
    }

    invalidateRecommendationCache(req.userId);
    return res.json({ updated: true });
  } catch (error) {
    console.error("updatePlayHistoryProgress error:", error);
    return res.status(500).json({ error: "Failed to update play progress" });
  }
}

export async function getIndiaTop10(req: AuthenticatedRequest, res: Response) {
  try {
    let country =
      typeof req.query.country === "string" &&
      /^[a-zA-Z]{2}$/.test(req.query.country.trim())
        ? req.query.country.trim().toUpperCase()
        : "";

    if (!country && req.userId && mongoose.connection.readyState === 1) {
      const user = await User.findById(req.userId).select("country").lean();
      if (user?.country) country = user.country.toUpperCase();
    }
    if (!country) country = "IN";

    const cached = countryChartsCache.get(country);
    if (cached && cached.expiresAt > Date.now()) {
      return res.json({
        results: cached.results,
        country: cached.country,
        countryName: cached.countryName,
      });
    }

    const chart = await getCountryTopCharts(country);
    if (chart.results.length > 0) {
      countryChartsCache.set(country, {
        ...chart,
        expiresAt: Date.now() + 30 * 60 * 1000,
      });
    }

    return res.json(chart);
  } catch (error) {
    console.error("getIndiaTop10 error:", error);
    return res.status(500).json({ error: "Failed to fetch regional charts" });
  }
}

const artistDetailsCache = new Map<
  string,
  { data: YtmArtistDetails; expiresAt: number }
>();

export async function getArtistDetails(req: Request, res: Response) {
  try {
    const artistId =
      typeof req.query.artistId === "string" ? req.query.artistId.trim() : "";
    const name =
      typeof req.query.name === "string" ? req.query.name.trim() : "";

    if (!artistId && !name) {
      return res
        .status(400)
        .json({ error: "artistId or name query param is required" });
    }

    const cacheKey = artistId
      ? `id:${artistId}`
      : `name:${name.toLowerCase()}`;
    const cached = artistDetailsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return res.json(cached.data);
    }

    const details = await getYtmArtistDetails({ artistId, name });
    const entry = {
      data: details,
      expiresAt: Date.now() + 15 * 60 * 1000,
    };
    artistDetailsCache.set(`id:${details.id}`, entry);
    if (details.name) {
      artistDetailsCache.set(`name:${details.name.toLowerCase()}`, entry);
    }
    return res.json(details);
  } catch (error) {
    console.error("getArtistDetails error:", error);
    return res.status(500).json({ error: "Failed to load artist details" });
  }
}

export async function getPlaylistDetails(req: Request, res: Response) {
  try {
    const playlistId =
      typeof req.params.id === "string" ? req.params.id.trim() : "";
    if (!playlistId) {
      return res.status(400).json({ error: "Playlist ID is required" });
    }
    const playlist = await getYtmPlaylist(playlistId);
    return res.json(playlist);
  } catch (error) {
    console.error("getPlaylistDetails error:", error);
    return res.status(500).json({ error: "Failed to load playlist" });
  }
}

export async function recordRecentPlaylist(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    if (!req.userId || mongoose.connection.readyState !== 1) {
      return res.status(401).json({ error: "Authentication required" });
    }
    const playlistId =
      typeof req.body?.playlistId === "string"
        ? req.body.playlistId.trim()
        : "";
    const title =
      typeof req.body?.title === "string" ? req.body.title.trim() : "";
    if (!playlistId || !title) {
      return res
        .status(400)
        .json({ error: "playlistId and title are required" });
    }

    const subtitle =
      typeof req.body?.subtitle === "string" ? req.body.subtitle.trim() : "";
    const thumbnail =
      typeof req.body?.thumbnail === "string"
        ? req.body.thumbnail.trim()
        : "";

    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const filtered = (user.recentPlaylists ?? []).filter(
      (p) => p.playlistId !== playlistId
    );
    user.recentPlaylists = [
      {
        playlistId,
        title,
        ...(subtitle ? { subtitle } : {}),
        ...(thumbnail ? { thumbnail } : {}),
        playedAt: new Date(),
      },
      ...filtered,
    ].slice(0, 10);

    await user.save();
    return res.json({ playlists: user.recentPlaylists });
  } catch (error) {
    console.error("recordRecentPlaylist error:", error);
    return res.status(500).json({ error: "Failed to save recent playlist" });
  }
}

export async function getDependencyStatus(_req: Request, res: Response) {
  try {
    const dependencies = await checkDependencyUpdates();
    return res.json({ dependencies });
  } catch (error) {
    console.error("Dependency check error:", error);
    return res.status(500).json({ error: "Failed to check dependencies" });
  }
}

export async function getLikedSongs(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.userId || mongoose.connection.readyState !== 1) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const user = await User.findById(req.userId)
      .populate(
        "likedSongs",
        "videoId title artistName albumName artworkUrl thumbnailUrl duration dominantColor"
      )
      .lean();

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const rawSongs = Array.isArray(user.likedSongs) ? user.likedSongs : [];
    const results = rawSongs
      .filter((s: any) => Boolean(s?.videoId))
      .reverse()
      .map((s: any) => ({
        id: s.videoId,
        title: s.title || "Unknown Title",
        artist: s.artistName || "Unknown Artist",
        album: s.albumName || "",
        thumbnail: s.artworkUrl || s.thumbnailUrl || "",
        duration: s.duration || 0,
        color: s.dominantColor || "#5A6B2C",
      }));

    return res.json({
      results,
      likedVideoIds: user.likedVideoIds ?? [],
    });
  } catch (error) {
    console.error("getLikedSongs error:", error);
    return res.status(500).json({ error: "Failed to fetch liked songs" });
  }
}

export async function toggleLikedSong(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    if (!req.userId || mongoose.connection.readyState !== 1) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const videoId =
      typeof req.body?.videoId === "string" ? req.body.videoId.trim() : "";
    if (!isValidVideoId(videoId)) {
      return res.status(400).json({ error: "Valid YouTube videoId is required" });
    }

    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const rawTitle =
      typeof req.body?.title === "string" ? req.body.title.trim() : "";
    const rawArtist =
      typeof req.body?.artist === "string" ? req.body.artist.trim() : "";
    const rawAlbum =
      typeof req.body?.album === "string" ? req.body.album.trim() : "";
    const rawArtwork =
      typeof req.body?.artworkUrl === "string"
        ? req.body.artworkUrl.trim()
        : "";
    const rawColor =
      typeof req.body?.color === "string" &&
      /^#[0-9a-fA-F]{6}$/.test(req.body.color)
        ? req.body.color
        : "";
    const rawDuration =
      typeof req.body?.duration === "number" && req.body.duration > 0
        ? req.body.duration
        : 0;

    const setFields: Record<string, unknown> = {};
    if (rawTitle) setFields.title = rawTitle;
    if (rawArtist) {
      setFields.artistName = rawArtist;
      setFields.artists = [rawArtist];
    }
    if (rawAlbum) setFields.albumName = rawAlbum;
    if (rawArtwork) setFields.artworkUrl = rawArtwork;
    if (rawColor) setFields.dominantColor = rawColor;
    if (rawDuration > 0) setFields.duration = rawDuration;

    const setOnInsertFields: Record<string, unknown> = {
      videoId,
      artworkSource: "youtube",
      metadataSource: "youtube",
    };
    if (!rawTitle) setOnInsertFields.title = "Unknown Title";
    if (!rawArtist) setOnInsertFields.artistName = "Unknown Artist";
    if (!rawColor) setOnInsertFields.dominantColor = "#5A6B2C";
    if (rawDuration <= 0) setOnInsertFields.duration = 0;

    const updateDoc: Record<string, unknown> = {
      $setOnInsert: setOnInsertFields,
    };
    if (Object.keys(setFields).length > 0) {
      updateDoc.$set = setFields;
    }

    const song = await Song.findOneAndUpdate({ videoId }, updateDoc, {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    });

    const songObjId = song._id.toString();
    const alreadyLiked =
      user.likedVideoIds.includes(videoId) ||
      user.likedSongs.some((id) => id.toString() === songObjId);

    if (alreadyLiked) {
      user.likedVideoIds = user.likedVideoIds.filter((id) => id !== videoId);
      user.likedSongs = user.likedSongs.filter(
        (id) => id.toString() !== songObjId
      );
    } else {
      user.likedVideoIds.push(videoId);
      user.likedSongs.push(song._id);
    }

    await user.save();
    invalidateRecommendationCache(req.userId);

    return res.json({
      liked: !alreadyLiked,
      likedVideoIds: user.likedVideoIds,
    });
  } catch (error) {
    console.error("toggleLikedSong error:", error);
    return res.status(500).json({ error: "Failed to toggle liked song" });
  }
}

export async function getYtmSearchSuggestions(req: Request, res: Response) {
  try {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    if (!q.trim()) return res.json({ suggestions: [] });

    const suggestions = await getYtmSuggestions(q);
    return res.json({ suggestions });
  } catch (error) {
    console.error("YTM suggestions error:", error);
    return res.status(500).json({ error: "Failed to fetch suggestions" });
  }
}

export async function searchYtmMusic(req: Request, res: Response) {
  try {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    if (!q.trim()) {
      return res.status(400).json({ error: "Search query is required" });
    }

    const rawType = typeof req.query.type === "string" ? req.query.type : "all";
    const allowed: YtmSearchType[] = [
      "songs",
      "artists",
      "albums",
      "playlists",
      "all",
    ];
    const type: YtmSearchType = allowed.includes(rawType as YtmSearchType)
      ? (rawType as YtmSearchType)
      : "all";

    const data = await searchYtm(q, type);
    return res.json(data);
  } catch (error) {
    console.error("YTM search error:", error);
    return res.status(500).json({ error: "Failed to search YouTube Music" });
  }
}

export async function getForYouFeed(req: AuthenticatedRequest, res: Response) {
  try {
    const excludeVideoId =
      typeof req.query.excludeVideoId === "string" &&
      req.query.excludeVideoId.trim()
        ? req.query.excludeVideoId.trim()
        : undefined;
    const forceRefresh =
      req.query.refresh === "true" || req.query.refresh === "1";

    const feed = await generatePersonalizedHomeFeed({
      userId: req.userId,
      excludeVideoId,
      forceRefresh,
    });

    return res.json(feed);
  } catch (error) {
    console.error("getForYouFeed error:", error);
    return res.status(500).json({ error: "Failed to load personalized feed" });
  }
}
