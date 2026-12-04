import mongoose from "mongoose";
import { Song } from "../models/Song.js";
import { StreamCache } from "../models/StreamCache.js";
import {
  PlayHistory,
  type PlaybackContext,
  type PlaybackSource,
} from "../models/PlayHistory.js";
import { runOrQueueMongoWrite } from "./mongo-queue.js";
import { getSongUrl } from "./yt-dlp.js";

export interface CachedStream {
  audioUrl: string;
  headers?: Record<string, string>;
}

const PLAY_DEDUP_WINDOW_MS = 15_000;
const memoryStreamCache = new Map<string, CachedStream>();
const inFlightStreams = new Map<string, Promise<CachedStream>>();
const inFlightForced = new Map<string, Promise<CachedStream>>();
const recentPlayDedup = new Map<string, { ts: number; historyId?: string }>();

export function parseStreamExpiry(url: string): Date {
  try {
    const expire = new URL(url).searchParams.get("expire");
    if (expire) {
      const epochSec = parseInt(expire, 10);
      if (Number.isFinite(epochSec)) return new Date(epochSec * 1000);
    }
  } catch {
    // Fallback below
  }
  return new Date(Date.now() + 5 * 60 * 60 * 1000);
}

export function isStreamExpired(url: string, bufferSeconds = 60): boolean {
  try {
    const expire = new URL(url).searchParams.get("expire");
    if (!expire) return true;
    const now = Math.floor(Date.now() / 1000);
    return now + bufferSeconds >= parseInt(expire, 10);
  } catch {
    return true;
  }
}

export function invalidateStreamCache(videoId: string): void {
  memoryStreamCache.delete(videoId);
  inFlightStreams.delete(videoId);
  if (mongoose.connection.readyState === 1) {
    void StreamCache.deleteOne({ videoId }).catch(() => {});
  }
}

export function getStreamCacheStats() {
  return {
    memoryEntries: memoryStreamCache.size,
    inFlightRequests: inFlightStreams.size,
    inFlightForcedRequests: inFlightForced.size,
    recentPlayDedupEntries: recentPlayDedup.size,
  };
}

export type StreamResolverFn = (videoId: string) => Promise<{
  audioUrl: string;
  headers?: Record<string, string>;
}>;

async function fetchAndCacheStream(
  videoId: string,
  forceRefresh: boolean,
  resolver: StreamResolverFn
): Promise<CachedStream> {
  if (forceRefresh && mongoose.connection.readyState === 1) {
    await StreamCache.deleteOne({ videoId }).catch(() => {});
  }

  if (!forceRefresh && mongoose.connection.readyState === 1) {
    const dbEntry = await StreamCache.findOne({ videoId })
      .select("streamUrl expiresAt")
      .lean();
    if (
      dbEntry?.streamUrl &&
      !isStreamExpired(dbEntry.streamUrl) &&
      dbEntry.expiresAt.getTime() > Date.now() + 60_000
    ) {
      const restored: CachedStream = { audioUrl: dbEntry.streamUrl };
      memoryStreamCache.set(videoId, restored);
      return restored;
    }
  }

  const fresh = await resolver(videoId);
  if (!fresh.audioUrl) {
    return { audioUrl: "" };
  }

  const entry: CachedStream = {
    audioUrl: fresh.audioUrl,
    ...(fresh.headers ? { headers: fresh.headers } : {}),
  };
  memoryStreamCache.set(videoId, entry);

  const expiresAt = parseStreamExpiry(fresh.audioUrl);
  runOrQueueMongoWrite(() =>
    StreamCache.updateOne(
      { videoId },
      { $set: { videoId, streamUrl: fresh.audioUrl, expiresAt } },
      { upsert: true }
    )
  );

  return entry;
}

/**
 * Resolves a playable audio stream URL using:
 *   1. In-memory cache (skipped when forceRefresh = true)
 *   2. Single-flight deduplication (forced refreshes never reuse an older non-forced flight)
 *   3. MongoDB StreamCache (TTL-backed)
 *   4. yt-dlp extraction
 */
export async function resolveStreamWithCache(
  videoId: string,
  forceRefresh = false,
  resolver: StreamResolverFn = getSongUrl
): Promise<CachedStream> {
  if (forceRefresh) {
    memoryStreamCache.delete(videoId);
    inFlightStreams.delete(videoId);

    const existingForced = inFlightForced.get(videoId);
    if (existingForced) {
      return existingForced;
    }

    const forcedFlight = fetchAndCacheStream(videoId, true, resolver).finally(
      () => {
        inFlightForced.delete(videoId);
        if (inFlightStreams.get(videoId) === forcedFlight) {
          inFlightStreams.delete(videoId);
        }
      }
    );
    inFlightForced.set(videoId, forcedFlight);
    inFlightStreams.set(videoId, forcedFlight);
    return forcedFlight;
  }

  const memCached = memoryStreamCache.get(videoId);
  if (memCached?.audioUrl && !isStreamExpired(memCached.audioUrl)) {
    return memCached;
  }

  const existingForced = inFlightForced.get(videoId);
  if (existingForced) {
    return existingForced;
  }

  const existingFlight = inFlightStreams.get(videoId);
  if (existingFlight) {
    return existingFlight;
  }

  const flight = fetchAndCacheStream(videoId, false, resolver).finally(() => {
    if (inFlightStreams.get(videoId) === flight) {
      inFlightStreams.delete(videoId);
    }
  });
  inFlightStreams.set(videoId, flight);

  return flight;
}

function checkPlayDedup(dedupKey: string): {
  isDuplicate: boolean;
  existingHistoryId?: string;
} {
  const now = Date.now();
  const last = recentPlayDedup.get(dedupKey);
  if (last !== undefined && now - last.ts < PLAY_DEDUP_WINDOW_MS) {
    return {
      isDuplicate: true,
      ...(last.historyId ? { existingHistoryId: last.historyId } : {}),
    };
  }

  recentPlayDedup.set(dedupKey, { ts: now });

  if (recentPlayDedup.size > 500) {
    for (const [k, entry] of recentPlayDedup) {
      if (now - entry.ts >= PLAY_DEDUP_WINDOW_MS) recentPlayDedup.delete(k);
    }
  }
  return { isDuplicate: false };
}

export interface RecordPlaybackInput {
  source: PlaybackSource;
  videoId?: string;
  localTitle?: string;
  localArtist?: string;
  title?: string;
  artist?: string;
  album?: string;
  artworkUrl?: string;
  duration?: number;
  playbackDuration?: number;
  completedPercentage?: number;
  playbackContext?: PlaybackContext;
  userId?: string;
}

/**
 * Records a genuine playback start event in PlayHistory (and updates Song for YouTube tracks).
 * Local playback writes ONLY to PlayHistory using localTitle/localArtist — never creates a Song doc.
 */
export async function recordPlaybackEvent(input: RecordPlaybackInput): Promise<{
  deduplicated: boolean;
  queued: boolean;
  historyId?: string;
}> {
  const keyIdentity =
    input.source === "local"
      ? `${input.localTitle ?? ""}:${input.localArtist ?? ""}`
      : input.videoId ?? "";
  const dedupKey = `${input.userId ?? "anon"}:${input.source}:${keyIdentity}`;

  const dedup = checkPlayDedup(dedupKey);
  if (dedup.isDuplicate) {
    return {
      deduplicated: true,
      queued: false,
      ...(dedup.existingHistoryId ? { historyId: dedup.existingHistoryId } : {}),
    };
  }

  const now = new Date();
  const playbackDuration = Math.max(0, input.playbackDuration ?? 0);
  const completedPercentage = Math.min(
    100,
    Math.max(0, input.completedPercentage ?? 0)
  );
  const userObjId =
    input.userId && mongoose.isValidObjectId(input.userId)
      ? new mongoose.Types.ObjectId(input.userId)
      : undefined;

  const persist = async (): Promise<string | undefined> => {
    if (input.source === "local") {
      const created = await PlayHistory.create({
        ...(userObjId ? { userId: userObjId } : {}),
        playedAt: now,
        playbackDuration,
        completedPercentage,
        source: "local",
        localTitle: input.localTitle ?? input.title ?? "Local Track",
        localArtist: input.localArtist ?? input.artist ?? "Local Audio",
        playbackContext: input.playbackContext ?? "library",
      });
      return created._id.toString();
    }

    if (!input.videoId) return undefined;

    const setFields: Record<string, unknown> = {
      lastPlayedAt: now,
      lastVerifiedAt: now,
    };
    if (input.title) setFields.title = input.title;
    if (input.artist) {
      setFields.artistName = input.artist;
      setFields.artists = [input.artist];
    }
    if (input.album) setFields.albumName = input.album;
    if (input.artworkUrl) setFields.artworkUrl = input.artworkUrl;
    if (input.duration && input.duration > 0) setFields.duration = input.duration;

    const song = await Song.findOneAndUpdate(
      { videoId: input.videoId },
      {
        $inc: { playCount: 1 },
        $set: setFields,
        $setOnInsert: {
          videoId: input.videoId,
          ...(input.title ? {} : { title: "Unknown Title" }),
          ...(input.artist ? {} : { artistName: "Unknown Artist" }),
          ...(input.duration && input.duration > 0 ? {} : { duration: 0 }),
          artworkSource: "youtube",
          dominantColor: "#5A6B2C",
          metadataSource: "youtube",
          lastFetchedAt: now,
        },
      },
      { upsert: true, new: true }
    );

    if (!song?._id) return undefined;

    const created = await PlayHistory.create({
      ...(userObjId ? { userId: userObjId } : {}),
      songId: song._id,
      videoId: input.videoId,
      playedAt: now,
      playbackDuration,
      completedPercentage,
      source: "streaming",
      playbackContext: input.playbackContext ?? "unknown",
    });
    return created._id.toString();
  };

  if (mongoose.connection.readyState === 1) {
    try {
      const historyId = await persist();
      if (historyId) {
        recentPlayDedup.set(dedupKey, { ts: now.getTime(), historyId });
      }
      return {
        deduplicated: false,
        queued: false,
        ...(historyId ? { historyId } : {}),
      };
    } catch (err) {
      if (mongoose.connection.readyState !== 1) {
        runOrQueueMongoWrite(persist);
        return { deduplicated: false, queued: true };
      }
      throw err;
    }
  }

  runOrQueueMongoWrite(persist);
  return { deduplicated: false, queued: true };
}

/**
 * Updates playbackDuration and completedPercentage on an existing PlayHistory event.
 */
export async function updatePlaybackProgress(
  historyId: string,
  playbackDuration: number,
  completedPercentage: number
): Promise<boolean> {
  if (!mongoose.isValidObjectId(historyId)) return false;
  if (mongoose.connection.readyState !== 1) return false;

  const res = await PlayHistory.updateOne(
    { _id: historyId },
    {
      $set: {
        playbackDuration: Math.max(0, playbackDuration),
        completedPercentage: Math.min(100, Math.max(0, completedPercentage)),
      },
    }
  );
  return res.matchedCount > 0;
}
