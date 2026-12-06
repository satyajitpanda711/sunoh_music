import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";
import mongoose from "mongoose";
import { cleanTrackMetadata } from "./track-cleaner.js";
import { Song } from "../models/Song.js";
import { getYtmAudioStream } from "./ytmusic.js";

const execFileAsync = promisify(execFile);

let cachedCookiesPath: string | null | undefined;

function getCookiesArgs(): string[] {
  if (cachedCookiesPath === null) return [];
  if (cachedCookiesPath) return ["--cookies", cachedCookiesPath];

  const explicitPath = process.env.YTDLP_COOKIES_PATH?.trim();
  if (explicitPath && fs.existsSync(explicitPath)) {
    try {
      // Copy to /tmp because Render Secret Files (/etc/secrets/...) are read-only
      // and yt-dlp attempts to write updated cookies back to the file on exit.
      const writablePath = path.join(os.tmpdir(), "sunoh-ytdlp-cookies.txt");
      fs.copyFileSync(explicitPath, writablePath);
      cachedCookiesPath = writablePath;
      console.log(`[yt-dlp] Copied cookies from YTDLP_COOKIES_PATH to writable tmp`);
      return ["--cookies", writablePath];
    } catch {
      cachedCookiesPath = explicitPath;
      console.log(`[yt-dlp] Using cookies file from YTDLP_COOKIES_PATH`);
      return ["--cookies", explicitPath];
    }
  }

  const b64 = process.env.YTDLP_COOKIES_B64?.trim();
  if (b64) {
    try {
      const content =
        b64.includes("# Netscape") || b64.includes(".youtube.com\t")
          ? b64
          : Buffer.from(b64, "base64").toString("utf8");

      if (!content.includes("youtube.com") && !content.includes("# Netscape")) {
        console.error("[yt-dlp] YTDLP_COOKIES_B64 does not look like Netscape cookies");
        cachedCookiesPath = null;
        return [];
      }

      const targetPath = path.join(os.tmpdir(), "sunoh-ytdlp-cookies.txt");
      fs.writeFileSync(targetPath, content, { mode: 0o600 });
      cachedCookiesPath = targetPath;
      console.log(`[yt-dlp] Wrote cookies file from YTDLP_COOKIES_B64`);
      return ["--cookies", targetPath];
    } catch (err) {
      console.error("[yt-dlp] Failed to decode YTDLP_COOKIES_B64:", err);
    }
  }

  cachedCookiesPath = null;
  return [];
}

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
      "--js-runtimes",
      "node",
      ...getCookiesArgs(),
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

  // Shared flags: force IPv4, skip TLS issues, enable Node JS runtime for YouTube EJS, no playlist expansion
  const sharedFlags = [
    "--force-ipv4",
    "--no-check-certificates",
    "--no-warnings",
    "--no-playlist",
    "--js-runtimes",
    "node",
    ...getCookiesArgs(),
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
    } catch (err: any) {
      lastError = err instanceof Error ? err : new Error(String(err));
      const stderr = typeof err?.stderr === "string" ? err.stderr.trim() : "";
      console.log("FAILED:", (stderr || lastError.message).slice(0, 400));
    }
  }

  // Fallback without cookies using mweb + bgutil POT server (avoids flagged cookie sessions)
  try {
    const potArgs = [
      "-f",
      "bestaudio[ext=m4a]/bestaudio",
      "-g",
      "--force-ipv4",
      "--no-check-certificates",
      "--no-warnings",
      "--no-playlist",
      "--js-runtimes",
      "node",
      "--extractor-args",
      "youtube:player_client=mweb",
      url,
    ];
    console.log("TRY (mweb+POT, no cookies): yt-dlp", potArgs.join(" "));
    const { stdout } = await execFileAsync("yt-dlp", potArgs, {
      maxBuffer: 1024 * 1024 * 10,
    });
    const audioUrl = extractUrl(stdout);
    if (audioUrl) {
      console.log("SUCCESS (mweb+POT)");
      return {
        audioUrl,
        title: "",
        artist: "",
        duration: "",
        thumbnail: "",
      };
    }
  } catch (err: any) {
    const stderr = typeof err?.stderr === "string" ? err.stderr.trim() : "";
    console.log("FAILED (mweb+POT):", (stderr || err?.message || "").slice(0, 400));
  }

  // Fallback to youtubei.js (IOS / ANDROID / WEB) if yt-dlp fails
  try {
    const fallbackUrl = await getYtmAudioStream(cleanId);
    if (fallbackUrl) {
      return {
        audioUrl: fallbackUrl,
        title: "",
        artist: "",
        duration: "",
        thumbnail: "",
      };
    }
  } catch (fallbackErr) {
    console.warn("youtubei.js stream fallback error:", fallbackErr);
  }

  throw new Error(
    "All yt-dlp attempts failed: " +
      (lastError?.message || "unknown")
  );
};

export const getSongUrl = getAudioUrl;