import { Directory, File, Paths } from "expo-file-system";

export type DownloadStatus =
  | "queued"
  | "downloading"
  | "paused"
  | "completed"
  | "failed";

export type LocalSourceType = "downloaded" | "imported";

export interface DownloadRecord {
  id: string;
  videoId: string | null;
  title: string;
  artist: string;
  album: string;
  artwork: string;
  localUri: string;
  duration: number;
  fileSize: number;
  sourceType: LocalSourceType;
  sourceUrl: string | null;
  status: DownloadStatus;
  progress: number;
  errorMessage: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface LocalPlaylistRecord {
  id: string;
  name: string;
  createdAt: number;
}

interface LibraryStoreData {
  downloads: DownloadRecord[];
  localPlaylists: LocalPlaylistRecord[];
  playbackHistory: Record<string, { position: number; playedAt: number }>;
}

const EMPTY_DATA: LibraryStoreData = {
  downloads: [],
  localPlaylists: [],
  playbackHistory: {},
};

let cachedData: LibraryStoreData | null = null;

function getIndexFile(): File {
  const rootDir = new Directory(Paths.document, "Sunoh");
  if (!rootDir.exists) {
    rootDir.create({ intermediates: true, idempotent: true });
  }
  return new File(rootDir, "library.json");
}

function readStore(): LibraryStoreData {
  if (cachedData) return cachedData;
  try {
    const file = getIndexFile();
    if (!file.exists) {
      cachedData = {
        downloads: [],
        localPlaylists: [],
        playbackHistory: {},
      };
      return cachedData;
    }
    const raw = file.textSync();
    const parsed = JSON.parse(raw) as Partial<LibraryStoreData>;
    cachedData = {
      downloads: Array.isArray(parsed.downloads) ? parsed.downloads : [],
      localPlaylists: Array.isArray(parsed.localPlaylists)
        ? parsed.localPlaylists
        : [],
      playbackHistory:
        parsed.playbackHistory && typeof parsed.playbackHistory === "object"
          ? parsed.playbackHistory
          : {},
    };
    return cachedData;
  } catch {
    cachedData = {
      downloads: [],
      localPlaylists: [],
      playbackHistory: {},
    };
    return cachedData;
  }
}

let writePending = false;
let writeScheduled = false;

function writeStore(data: LibraryStoreData): void {
  cachedData = data;
  if (writePending) {
    writeScheduled = true;
    return;
  }
  writePending = true;
  void (async () => {
    try {
      const file = getIndexFile();
      if (!file.exists) {
        file.create({ intermediates: true, overwrite: true });
      }
      await file.write(JSON.stringify(cachedData));
    } catch (err) {
      console.warn("[LocalLibrary] Failed to persist library.json:", err);
    } finally {
      writePending = false;
      if (writeScheduled && cachedData) {
        writeScheduled = false;
        writeStore(cachedData);
      }
    }
  })();
}

export function upsertDownloadRecord(record: DownloadRecord): void {
  const store = readStore();
  const idx = store.downloads.findIndex((d) => d.id === record.id);
  const next = [...store.downloads];
  if (idx >= 0) {
    next[idx] = { ...next[idx], ...record };
  } else {
    next.unshift(record);
  }
  writeStore({ ...store, downloads: next });
}

export function updateDownloadState(
  id: string,
  patch: Partial<
    Pick<
      DownloadRecord,
      "status" | "progress" | "fileSize" | "localUri" | "artwork" | "errorMessage"
    >
  >
): void {
  const store = readStore();
  const idx = store.downloads.findIndex((d) => d.id === id);
  if (idx < 0) return;

  const existing = store.downloads[idx]!;
  const updated: DownloadRecord = {
    ...existing,
    ...patch,
    updatedAt: Date.now(),
  };
  const next = [...store.downloads];
  next[idx] = updated;
  writeStore({ ...store, downloads: next });
}

export function getAllDownloads(): DownloadRecord[] {
  const store = readStore();
  return [...store.downloads].sort((a, b) => b.createdAt - a.createdAt);
}

export function getCompletedDownloadByVideoId(
  videoId: string
): DownloadRecord | null {
  const cleanId = videoId.trim();
  if (!cleanId) return null;
  const store = readStore();
  return (
    store.downloads.find(
      (d) => (d.videoId === cleanId || d.id === cleanId) && d.status === "completed"
    ) ?? null
  );
}

export function deleteDownloadRecord(id: string): void {
  const store = readStore();
  const nextHistory = { ...store.playbackHistory };
  delete nextHistory[id];
  writeStore({
    ...store,
    downloads: store.downloads.filter((d) => d.id !== id),
    playbackHistory: nextHistory,
  });
}

export function clearAllDownloadRecords(): void {
  writeStore({ ...EMPTY_DATA, downloads: [], localPlaylists: [], playbackHistory: {} });
}

export function recordLocalPlayback(trackId: string, position: number): void {
  const store = readStore();
  writeStore({
    ...store,
    playbackHistory: {
      ...store.playbackHistory,
      [trackId]: { position, playedAt: Date.now() },
    },
  });
}

export function getLocalPlaylists(): LocalPlaylistRecord[] {
  return [...readStore().localPlaylists].sort((a, b) => b.createdAt - a.createdAt);
}

export function createLocalPlaylist(id: string, name: string): void {
  const store = readStore();
  writeStore({
    ...store,
    localPlaylists: [
      { id, name: name.trim(), createdAt: Date.now() },
      ...store.localPlaylists,
    ],
  });
}
