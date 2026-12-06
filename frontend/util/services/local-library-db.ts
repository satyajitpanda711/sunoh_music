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

export interface PinnedSongRecord {
  id: string;
  title: string;
  artist: string;
  thumbnail: string;
  duration?: number;
}

export interface HomePrefsData {
  pinnedSongs: PinnedSongRecord[];
  hiddenVideoIds: string[];
  hiddenSections: string[];
  offlineMode: boolean;
}

interface LibraryStoreData {
  downloads: DownloadRecord[];
  localPlaylists: LocalPlaylistRecord[];
  playbackHistory: Record<string, { position: number; playedAt: number }>;
  homePrefs?: HomePrefsData;
  recentSearches?: string[];
}

const DEFAULT_HOME_PREFS: HomePrefsData = {
  pinnedSongs: [],
  hiddenVideoIds: [],
  hiddenSections: [],
  offlineMode: false,
};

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
      homePrefs: {
        pinnedSongs: Array.isArray(parsed.homePrefs?.pinnedSongs)
          ? parsed.homePrefs.pinnedSongs
          : [],
        hiddenVideoIds: Array.isArray(parsed.homePrefs?.hiddenVideoIds)
          ? parsed.homePrefs.hiddenVideoIds
          : [],
        hiddenSections: Array.isArray(parsed.homePrefs?.hiddenSections)
          ? parsed.homePrefs.hiddenSections
          : [],
        offlineMode: Boolean(parsed.homePrefs?.offlineMode),
      },
      recentSearches: Array.isArray(parsed.recentSearches)
        ? parsed.recentSearches.filter((q): q is string => typeof q === "string")
        : [],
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

export function getHomePrefs(): HomePrefsData {
  const prefs = readStore().homePrefs;
  return prefs ? { ...DEFAULT_HOME_PREFS, ...prefs } : { ...DEFAULT_HOME_PREFS };
}

export function togglePinSongPref(song: PinnedSongRecord): HomePrefsData {
  const store = readStore();
  const current = store.homePrefs ?? { ...DEFAULT_HOME_PREFS };
  const exists = current.pinnedSongs.some((p) => p.id === song.id);
  const pinnedSongs = exists
    ? current.pinnedSongs.filter((p) => p.id !== song.id)
    : [song, ...current.pinnedSongs].slice(0, 12);
  const nextPrefs: HomePrefsData = { ...current, pinnedSongs };
  writeStore({ ...store, homePrefs: nextPrefs });
  return nextPrefs;
}

export function hideSongFromHomePref(videoId: string): HomePrefsData {
  const store = readStore();
  const current = store.homePrefs ?? { ...DEFAULT_HOME_PREFS };
  const hiddenVideoIds = current.hiddenVideoIds.includes(videoId)
    ? current.hiddenVideoIds
    : [...current.hiddenVideoIds, videoId];
  const pinnedSongs = current.pinnedSongs.filter((p) => p.id !== videoId);
  const nextPrefs: HomePrefsData = { ...current, hiddenVideoIds, pinnedSongs };
  writeStore({ ...store, homePrefs: nextPrefs });
  return nextPrefs;
}

export function toggleHomeSectionPref(sectionId: string): HomePrefsData {
  const store = readStore();
  const current = store.homePrefs ?? { ...DEFAULT_HOME_PREFS };
  const exists = current.hiddenSections.includes(sectionId);
  const hiddenSections = exists
    ? current.hiddenSections.filter((id) => id !== sectionId)
    : [...current.hiddenSections, sectionId];
  const nextPrefs: HomePrefsData = { ...current, hiddenSections };
  writeStore({ ...store, homePrefs: nextPrefs });
  return nextPrefs;
}

export function setOfflineModePref(offlineMode: boolean): HomePrefsData {
  const store = readStore();
  const current = store.homePrefs ?? { ...DEFAULT_HOME_PREFS };
  const nextPrefs: HomePrefsData = { ...current, offlineMode };
  writeStore({ ...store, homePrefs: nextPrefs });
  return nextPrefs;
}

export function getRecentSearches(): string[] {
  return [...(readStore().recentSearches ?? [])];
}

export function addRecentSearch(query: string): string[] {
  const clean = query.trim();
  if (!clean) return getRecentSearches();
  const store = readStore();
  const next = [
    clean,
    ...(store.recentSearches ?? []).filter(
      (q) => q.toLowerCase() !== clean.toLowerCase()
    ),
  ].slice(0, 12);
  writeStore({ ...store, recentSearches: next });
  return next;
}

export function removeRecentSearch(query: string): string[] {
  const store = readStore();
  const next = (store.recentSearches ?? []).filter((q) => q !== query);
  writeStore({ ...store, recentSearches: next });
  return next;
}

export function clearRecentSearches(): string[] {
  const store = readStore();
  writeStore({ ...store, recentSearches: [] });
  return [];
}
