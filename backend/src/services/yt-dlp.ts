import { execFile } from "child_process";
import { promisify } from "util";
import mongoose from "mongoose";
import { cleanTrackMetadata } from "./track-cleaner.js";
import { Song } from "../models/Song.js";

const execFileAsync = promisify(execFile);

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;

export function isValidVideoId(videoId: unknown): videoId is string {
  return typeof videoId === "string" && YOUTUBE_ID_RE.test(videoId.trim());
}

export interface SongMetadata {
  id: string;
  title: string;
  artist: string;
  thumbnail: string;
  duration: number;
  webpageUrl: string;
}

export interface SongUrl {
  audioUrl: string;
  title?: string;
  artist?: string;
  duration?: string;
  thumbnail?: string;
  headers?: Record<string, string>;
}

/**
 * Search YouTube for songs and return basic metadata.
 * Uses yt-dlp's flat playlist mode to avoid downloading any media.
 */
export async function searchSongs(query: string): Promise<SongMetadata[]> {
  let stdout: string;

  try {
    ({ stdout } = await execFileAsync("yt-dlp", [
      `ytsearch20:${query} official audio`,
      "--flat-playlist",
      "--dump-single-json",
      "--no-warnings",
      "--force-ipv4",
      "--no-check-certificates",
    ]));
  } catch (err: any) {
    throw new Error(`yt-dlp search failed: ${err.stderr ?? err.message}`);
  }

  let data: any;
  try {
    data = JSON.parse(stdout);
  } catch {
    throw new Error("yt-dlp returned invalid JSON during search");
  }

  if (!Array.isArray(data.entries)) {
    throw new Error("Unexpected yt-dlp response: missing entries array");
  }

  const prepared = data.entries
    .filter((video: any) => typeof video?.id === "string" && video.id.length > 0)
    .map((video: any) => {
      const rawTitle = String(video.title ?? "Unknown Title");
      const rawChannel = String(
        video.uploader ?? video.channel ?? video.artist ?? "Unknown Artist"
      );
      const cleaned = cleanTrackMetadata(rawTitle, rawChannel);
      const artist = cleaned.featuredArtist
        ? `${cleaned.artist} ft. ${cleaned.featuredArtist}`
        : cleaned.artist;
      const thumbnail = String(
        video.thumbnail ?? video.thumbnails?.[0]?.url ?? ""
      );
      const duration = typeof video.duration === "number" ? video.duration : 0;

      return {
        rawTitle,
        featuredArtists: cleaned.featuredArtist ? [cleaned.featuredArtist] : [],
        meta: {
          id: String(video.id),
          title: cleaned.title,
          artist,
          thumbnail,
          duration,
          webpageUrl:
            video.webpage_url ?? `https://www.youtube.com/watch?v=${video.id}`,
        } satisfies SongMetadata,
      };
    });

  if (mongoose.connection.readyState === 1 && prepared.length > 0) {
    try {
      const videoIds = prepared.map((p: { meta: SongMetadata }) => p.meta.id);
      const cachedDocs = await Song.find({ videoId: { $in: videoIds } }).lean();
      const cachedMap = new Map(
        cachedDocs
          .filter((doc): doc is typeof doc & { videoId: string } =>
            typeof doc.videoId === "string"
          )
          .map((doc) => [doc.videoId, doc])
      );

      for (const item of prepared) {
        const cached = cachedMap.get(item.meta.id);
        if (cached && cached.artworkUrl && cached.artworkSource !== "youtube") {
          item.meta.thumbnail = cached.artworkUrl;
          if (cached.title) item.meta.title = cached.title;
          if (cached.artistName) item.meta.artist = cached.artistName;
        }
      }
    } catch (err) {
      console.warn("Song search cache lookup failed:", err);
    }
  }

  return prepared.map((p: { meta: SongMetadata }) => p.meta);
}

const extractUrl = (stdout: string): string => {
  const lines = stdout
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  return lines.find((l) => l.startsWith("http")) || "";
};

export const getAudioUrl = async (videoId: string): Promise<SongUrl> => {
  const cleanId = videoId.trim();
  if (!isValidVideoId(cleanId)) {
    throw new Error(`Invalid YouTube videoId: ${videoId}`);
  }

  const url = `https://www.youtube.com/watch?v=${cleanId}`;

  // Shared flags: force IPv4, skip TLS issues, no playlist expansion
  const sharedFlags = [
    "--force-ipv4",
    "--no-check-certificates",
    "--no-warnings",
    "--no-playlist",
  ];

  // Priority order:
  //   1. 140 — M4A/AAC (most compatible with mobile players, no crackling)
  //   2. 139 — M4A/AAC low-bitrate fallback
  //   3. bestaudio[ext=m4a] — best AAC available
  //   4. bestaudio — any format as last resort
  const formats = ["140", "139", "bestaudio[ext=m4a]", "bestaudio"];

  let lastError: Error | null = null;

  for (const format of formats) {
    try {
      const args = ["-f", format, "-g", ...sharedFlags, url];
      console.log("TRY: yt-dlp", args.join(" "));

      const { stdout } = await execFileAsync("yt-dlp", args, {
        maxBuffer: 1024 * 1024 * 10,
      });
      const audioUrl = extractUrl(stdout);

      if (audioUrl) {
        console.log("SUCCESS");
        return {
          audioUrl,
          title: "",
          artist: "",
          duration: "",
          thumbnail: "",
        };
      }
    } catch (err: unknown) {
      lastError = err instanceof Error ? err : new Error(String(err));
      console.log("FAILED:", lastError.message.slice(0, 100));
    }
  }

  throw new Error(
    "All yt-dlp attempts failed: " +
      (lastError?.message || "unknown")
  );
};

export const getSongUrl = getAudioUrl;