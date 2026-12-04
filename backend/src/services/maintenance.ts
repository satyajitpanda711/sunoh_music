import { execFile } from "child_process";
import { promisify } from "util";
import { createRequire } from "module";
import mongoose from "mongoose";
import { Song } from "../models/Song.js";
import { StreamCache } from "../models/StreamCache.js";
import { PlayHistory } from "../models/PlayHistory.js";
import { getStreamCacheStats } from "./stream-cache.js";
import { getArtworkCacheStats } from "./artwork-resolver.js";
import { getColorCacheStats } from "./color-extractor.js";
import { getMongoQueueStats } from "./mongo-queue.js";

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);

export interface DependencyStatus {
  name: "yt-dlp" | "youtubei.js";
  installed: string;
  latest: string | null;
  updateAvailable: boolean;
  checkedAt: string;
  error?: string;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 4000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "SunohApp/1.0" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function checkDependencyUpdates(): Promise<DependencyStatus[]> {
  const checkedAt = new Date().toISOString();

  const ytDlpCheck = (async (): Promise<DependencyStatus> => {
    let installed = "unknown";
    try {
      const { stdout } = await execFileAsync("yt-dlp", ["--version"]);
      installed = stdout.trim();
    } catch (err) {
      return {
        name: "yt-dlp",
        installed,
        latest: null,
        updateAvailable: false,
        checkedAt,
        error: err instanceof Error ? err.message : "yt-dlp not found",
      };
    }

    try {
      const release = (await fetchJsonWithTimeout(
        "https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest"
      )) as { tag_name?: string };
      const latest = release.tag_name?.trim() ?? null;
      return {
        name: "yt-dlp",
        installed,
        latest,
        updateAvailable: Boolean(latest && latest !== installed),
        checkedAt,
      };
    } catch (err) {
      return {
        name: "yt-dlp",
        installed,
        latest: null,
        updateAvailable: false,
        checkedAt,
        error: err instanceof Error ? err.message : "Failed to check GitHub",
      };
    }
  })();

  const youtubeiCheck = (async (): Promise<DependencyStatus> => {
    let installed = "unknown";
    try {
      const pkg = require("youtubei.js/package.json") as { version?: string };
      installed = pkg.version ?? "unknown";
    } catch {
      installed = "unknown";
    }

    try {
      const npmMeta = (await fetchJsonWithTimeout(
        "https://registry.npmjs.org/youtubei.js/latest"
      )) as { version?: string };
      const latest = npmMeta.version ?? null;
      return {
        name: "youtubei.js",
        installed,
        latest,
        updateAvailable: Boolean(
          latest && installed !== "unknown" && latest !== installed
        ),
        checkedAt,
      };
    } catch (err) {
      return {
        name: "youtubei.js",
        installed,
        latest: null,
        updateAvailable: false,
        checkedAt,
        error: err instanceof Error ? err.message : "Failed to check npm",
      };
    }
  })();

  return Promise.all([ytDlpCheck, youtubeiCheck]);
}

export async function getSystemHealth() {
  const mongoConnected = mongoose.connection.readyState === 1;

  let storage: {
    songs: number;
    streamCache: number;
    playHistory: number;
  } | null = null;

  if (mongoConnected) {
    const [songs, streamCache, playHistory] = await Promise.all([
      Song.countDocuments(),
      StreamCache.countDocuments(),
      PlayHistory.countDocuments(),
    ]);
    storage = { songs, streamCache, playHistory };
  }

  return {
    status: "ok",
    uptimeSeconds: Math.round(process.uptime()),
    mongo: {
      connected: mongoConnected,
      readyState: mongoose.connection.readyState,
      queuedWrites: getMongoQueueStats(),
    },
    caches: {
      stream: getStreamCacheStats(),
      artwork: getArtworkCacheStats(),
      color: getColorCacheStats(),
    },
    storage,
    timestamp: new Date().toISOString(),
  };
}
