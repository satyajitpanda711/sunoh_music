import mongoose from "mongoose";
import { Song } from "../models/Song.js";
import { resolveSongArtwork } from "./artwork-resolver.js";
import { runOrQueueMongoWrite } from "./mongo-queue.js";

const DEFAULT_MAX_AGE_DAYS = 14;
const refreshingIds = new Set<string>();

/**
 * Returns true if metadata has never been fetched or is older than maxAgeDays.
 */
export function isMetadataStale(
  lastFetchedAt?: Date | string | null,
  maxAgeDays = DEFAULT_MAX_AGE_DAYS
): boolean {
  if (!lastFetchedAt) return true;
  const ts =
    lastFetchedAt instanceof Date
      ? lastFetchedAt.getTime()
      : new Date(lastFetchedAt).getTime();
  if (!Number.isFinite(ts)) return true;
  return Date.now() - ts > maxAgeDays * 24 * 60 * 60 * 1000;
}

/**
 * Non-blocking background refresh for stale song metadata/artwork.
 * Deduplicates concurrent refreshes for the same videoId.
 */
export function refreshSongMetadataIfStale(
  videoId: string,
  title: string,
  artist: string,
  lastFetchedAt?: Date | null
): void {
  if (!videoId || !isMetadataStale(lastFetchedAt)) return;
  if (refreshingIds.has(videoId)) return;
  if (mongoose.connection.readyState !== 1) return;

  refreshingIds.add(videoId);
  void resolveSongArtwork(videoId, title, artist)
    .then((resolved) => {
      const now = new Date();
      runOrQueueMongoWrite(() =>
        Song.updateOne(
          { videoId },
          {
            $set: {
              lastFetchedAt: now,
              lastVerifiedAt: now,
              metadataSource:
                resolved.source === "itunes" ? "itunes" : "youtube",
            },
          }
        )
      );
    })
    .catch((err) =>
      console.warn(`Background metadata refresh failed for ${videoId}:`, err)
    )
    .finally(() => {
      refreshingIds.delete(videoId);
    });
}
