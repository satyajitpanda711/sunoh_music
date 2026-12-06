import { create } from "zustand";
import { Asset } from "expo-asset";
import type { DownloadTask } from "expo-file-system";
import { pickLocalAudioFiles } from "../util/services/local-audio";
import { API_URL, getSongUrl } from "../util/services/music-api";
import { resolveAudioViaNativeExtractor } from "../util/services/native-extractor";
import {
  clearAllDownloadRecords,
  deleteDownloadRecord,
  getAllDownloads,
  updateDownloadState,
  upsertDownloadRecord,
  type DownloadRecord,
} from "../util/services/local-library-db";
import {
  clearAllSunohStorage,
  createAudioDownloadTask,
  deleteLocalFile,
  downloadArtworkToLocal,
  getExtensionFromNameOrMime,
  getStorageStats,
  importFileIntoSunohAudio,
  verifyLocalAudioFile,
} from "../util/services/local-storage";

export interface EnqueueDownloadInput {
  id?: string;
  videoId?: string | null;
  title: string;
  artist: string;
  album?: string;
  artworkUrl?: string;
  sourceUrl: string;
  duration?: number;
  ext?: string;
}

interface DownloadStoreState {
  items: DownloadRecord[];
  progressMap: Record<string, number>;
  storageUsedBytes: number;
  availableDiskBytes: number;
  isHydrated: boolean;
  isImporting: boolean;

  hydrateLibrary: () => void;
  refreshStats: () => void;
  verifyIntegrity: () => void;
  enqueueDownload: (input: EnqueueDownloadInput) => Promise<void>;
  downloadSongByVideoId: (input: {
    videoId: string;
    title: string;
    artist: string;
    album?: string;
    artworkUrl?: string;
    duration?: number;
  }) => Promise<void>;
  pauseDownload: (id: string) => Promise<void>;
  resumeDownload: (id: string) => Promise<void>;
  cancelDownload: (id: string) => void;
  retryDownload: (id: string) => Promise<void>;
  removeDownload: (id: string) => void;
  clearAll: () => void;
  importPickedFiles: () => Promise<number>;
  importBundledSample: () => Promise<void>;
}

const activeTasks = new Map<string, DownloadTask>();

function reloadFromDb() {
  const items = getAllDownloads();
  const stats = getStorageStats();
  return {
    items,
    storageUsedBytes: stats.usedBytes,
    availableDiskBytes: stats.availableBytes,
  };
}

function cleanTitleFromFilename(filename: string): string {
  return filename.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim() || "Unknown Track";
}

export const useDownloadStore = create<DownloadStoreState>((set, get) => ({
  items: [],
  progressMap: {},
  storageUsedBytes: 0,
  availableDiskBytes: 0,
  isHydrated: false,
  isImporting: false,

  hydrateLibrary: () => {
    try {
      const state = reloadFromDb();
      if (!get().isHydrated) {
        // Only on initial boot: mark stale in-flight items with no active task as paused
        for (const item of state.items) {
          if (
            (item.status === "downloading" || item.status === "queued") &&
            !activeTasks.has(item.id)
          ) {
            updateDownloadState(item.id, {
              status: "paused",
              errorMessage: "Interrupted when app closed",
            });
          }
        }
      }
      set({ ...reloadFromDb(), isHydrated: true });
    } catch (err) {
      console.warn("[DownloadStore] Hydrate failed:", err);
      set({ isHydrated: true });
    }
  },

  refreshStats: () => {
    set(reloadFromDb());
  },

  verifyIntegrity: () => {
    const items = getAllDownloads();
    for (const item of items) {
      if (item.status === "completed") {
        const check = verifyLocalAudioFile(item.localUri);
        if (!check.exists) {
          updateDownloadState(item.id, {
            status: "failed",
            errorMessage: "Audio file missing or corrupted on device",
          });
        }
      }
    }
    set(reloadFromDb());
  },

  enqueueDownload: async (input) => {
    const id =
      input.id ||
      (input.videoId ? `yt_${input.videoId}` : `dl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    const now = Date.now();
    const ext = input.ext || getExtensionFromNameOrMime(input.sourceUrl);

    const record: DownloadRecord = {
      id,
      videoId: input.videoId ?? null,
      title: input.title,
      artist: input.artist,
      album: input.album || "",
      artwork: input.artworkUrl || "",
      localUri: "",
      duration: input.duration || 0,
      fileSize: 0,
      sourceType: "downloaded",
      sourceUrl: input.sourceUrl,
      status: "downloading",
      progress: 0,
      errorMessage: null,
      createdAt: now,
      updatedAt: now,
    };

    upsertDownloadRecord(record);
    set(reloadFromDb());

    let lastUiUpdateAt = 0;
    const task = createAudioDownloadTask(id, input.sourceUrl, ext, ({ bytesWritten, totalBytes }) => {
      const progress =
        totalBytes > 0
          ? Math.min(1, bytesWritten / totalBytes)
          : 0;
      const tickNow = Date.now();

      if (tickNow - lastUiUpdateAt >= 500 || progress >= 1) {
        lastUiUpdateAt = tickNow;
        set((state) => ({
          progressMap: { ...state.progressMap, [id]: progress },
        }));
      }
    });

    activeTasks.set(id, task);

    try {
      const localArtPromise = downloadArtworkToLocal(id, input.artworkUrl);
      const downloadedFile = await task.downloadAsync();
      activeTasks.delete(id);

      if (!downloadedFile) {
        // Task was paused before completion
        set(reloadFromDb());
        return;
      }

      const info = downloadedFile.info();
      const fileSize = typeof info.size === "number" ? info.size : 0;
      const localArtwork = await localArtPromise;

      updateDownloadState(id, {
        status: "completed",
        progress: 1,
        localUri: downloadedFile.uri,
        fileSize,
        ...(localArtwork ? { artwork: localArtwork } : {}),
        errorMessage: null,
      });
      set((state) => {
        const nextMap = { ...state.progressMap };
        delete nextMap[id];
        return { ...reloadFromDb(), progressMap: nextMap };
      });
    } catch (err) {
      activeTasks.delete(id);
      const current = getAllDownloads().find((d) => d.id === id);
      if (current && current.status !== "paused") {
        updateDownloadState(id, {
          status: "failed",
          errorMessage: err instanceof Error ? err.message : "Download failed",
        });
        set(reloadFromDb());
      }
    }
  },

  downloadSongByVideoId: async (input) => {
    const cleanId = input.videoId.trim();
    if (!cleanId) return;

    const existing = getAllDownloads().find(
      (d) => d.videoId === cleanId || d.id === `yt_${cleanId}`
    );
    if (existing?.status === "completed" || existing?.status === "downloading") {
      return;
    }

    let sourceUrl = `${API_URL}/music/play/${encodeURIComponent(cleanId)}`;
    try {
      const nativeResolved = await resolveAudioViaNativeExtractor(cleanId);
      if (nativeResolved?.audioUrl) {
        sourceUrl = nativeResolved.audioUrl;
      } else {
        const resolved = await getSongUrl(cleanId);
        if (resolved.audioUrl?.startsWith("http")) {
          sourceUrl = resolved.audioUrl;
        }
      }
    } catch {
      // Fall back to /music/play proxy URL
    }

    await get().enqueueDownload({
      id: `yt_${cleanId}`,
      videoId: cleanId,
      title: input.title,
      artist: input.artist,
      ...(input.album ? { album: input.album } : {}),
      ...(input.artworkUrl ? { artworkUrl: input.artworkUrl } : {}),
      sourceUrl,
      ...(input.duration ? { duration: input.duration } : {}),
      ext: "m4a",
    });
  },

  pauseDownload: async (id) => {
    const task = activeTasks.get(id);
    if (task) {
      try {
        await task.pauseAsync();
      } catch {
        // Ignore pause errors
      }
    }
    updateDownloadState(id, { status: "paused", errorMessage: null });
    set(reloadFromDb());
  },

  resumeDownload: async (id) => {
    const task = activeTasks.get(id);
    if (!task) {
      await get().retryDownload(id);
      return;
    }
    updateDownloadState(id, { status: "downloading", errorMessage: null });
    set(reloadFromDb());

    try {
      const file = await task.resumeAsync();
      activeTasks.delete(id);
      if (!file) {
        set(reloadFromDb());
        return;
      }
      const info = file.info();
      updateDownloadState(id, {
        status: "completed",
        progress: 1,
        localUri: file.uri,
        fileSize: typeof info.size === "number" ? info.size : 0,
        errorMessage: null,
      });
      set(reloadFromDb());
    } catch (err) {
      activeTasks.delete(id);
      updateDownloadState(id, {
        status: "failed",
        errorMessage: err instanceof Error ? err.message : "Resume failed",
      });
      set(reloadFromDb());
    }
  },

  cancelDownload: (id) => {
    const task = activeTasks.get(id);
    if (task) {
      try {
        task.cancel();
      } catch {
        // Ignore cancel errors
      }
      activeTasks.delete(id);
    }
    const existing = getAllDownloads().find((d) => d.id === id);
    if (existing?.localUri) deleteLocalFile(existing.localUri);
    deleteDownloadRecord(id);
    set(reloadFromDb());
  },

  retryDownload: async (id) => {
    const existing = getAllDownloads().find((d) => d.id === id);
    if (!existing?.sourceUrl) return;
    await get().enqueueDownload({
      id: existing.id,
      videoId: existing.videoId,
      title: existing.title,
      artist: existing.artist,
      album: existing.album,
      artworkUrl: existing.artwork,
      sourceUrl: existing.sourceUrl,
      duration: existing.duration,
    });
  },

  removeDownload: (id) => {
    const task = activeTasks.get(id);
    if (task) {
      try {
        task.cancel();
      } catch {
        // Ignore
      }
      activeTasks.delete(id);
    }
    const existing = getAllDownloads().find((d) => d.id === id);
    if (existing?.localUri) deleteLocalFile(existing.localUri);
    if (existing?.artwork?.startsWith("file://")) deleteLocalFile(existing.artwork);
    deleteDownloadRecord(id);
    set(reloadFromDb());
  },

  clearAll: () => {
    for (const task of activeTasks.values()) {
      try {
        task.cancel();
      } catch {
        // Ignore
      }
    }
    activeTasks.clear();
    clearAllSunohStorage();
    clearAllDownloadRecords();
    set(reloadFromDb());
  },

  importPickedFiles: async () => {
    set({ isImporting: true });
    try {
      const picked = await pickLocalAudioFiles();
      if (picked.length === 0) return 0;

      let importedCount = 0;
      for (const track of picked) {
        const id = `imp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const { localUri, fileSize } = await importFileIntoSunohAudio(
          track.uri,
          id,
          track.filename
        );
        const now = Date.now();
        upsertDownloadRecord({
          id,
          videoId: null,
          title: track.title || cleanTitleFromFilename(track.filename),
          artist: track.artist || "Local Audio",
          album: "Imported",
          artwork: "",
          localUri,
          duration: track.duration || 0,
          fileSize,
          sourceType: "imported",
          sourceUrl: null,
          status: "completed",
          progress: 1,
          errorMessage: null,
          createdAt: now,
          updatedAt: now,
        });
        importedCount += 1;
      }
      set(reloadFromDb());
      return importedCount;
    } finally {
      set({ isImporting: false });
    }
  },

  importBundledSample: async () => {
    set({ isImporting: true });
    try {
      const asset = Asset.fromModule(require("../assets/test-bts-dna.m4a"));
      await asset.downloadAsync();
      const uri = asset.localUri || asset.uri;
      if (!uri) return;

      const id = "sample_bts_dna";
      const { localUri, fileSize } = await importFileIntoSunohAudio(
        uri,
        id,
        "test-bts-dna.m4a",
        "audio/mp4"
      );
      const now = Date.now();
      upsertDownloadRecord({
        id,
        videoId: "sample_bts_dna",
        title: "DNA (Offline Sample)",
        artist: "BTS",
        album: "Dhun Offline Library",
        artwork: "",
        localUri,
        duration: 224,
        fileSize,
        sourceType: "imported",
        sourceUrl: null,
        status: "completed",
        progress: 1,
        errorMessage: null,
        createdAt: now,
        updatedAt: now,
      });
      set(reloadFromDb());
    } finally {
      set({ isImporting: false });
    }
  },
}));
