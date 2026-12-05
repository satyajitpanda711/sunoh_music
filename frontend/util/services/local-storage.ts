import { Directory, File, Paths, type DownloadProgress } from "expo-file-system";

const SUNOH_ROOT_NAME = "Sunoh";

export function getSunohDirectories() {
  const rootDir = new Directory(Paths.document, SUNOH_ROOT_NAME);
  const audioDir = new Directory(rootDir, "audio");
  const artworkDir = new Directory(rootDir, "artwork");
  const cacheDir = new Directory(rootDir, "cache");
  return { rootDir, audioDir, artworkDir, cacheDir };
}

export function ensureSunohDirectories(): ReturnType<typeof getSunohDirectories> {
  const dirs = getSunohDirectories();
  for (const dir of [dirs.rootDir, dirs.audioDir, dirs.artworkDir, dirs.cacheDir]) {
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
  }
  return dirs;
}

function sanitizeFileSegment(input: string): string {
  return input
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 64);
}

export function getExtensionFromNameOrMime(name?: string, mimeType?: string): string {
  if (name) {
    const match = name.match(/\.([a-zA-Z0-9]{2,5})$/);
    if (match?.[1]) return match[1].toLowerCase();
  }
  if (mimeType) {
    if (mimeType.includes("mpeg") || mimeType.includes("mp3")) return "mp3";
    if (mimeType.includes("flac")) return "flac";
    if (mimeType.includes("aac")) return "aac";
    if (mimeType.includes("wav")) return "wav";
    if (mimeType.includes("ogg")) return "ogg";
    if (mimeType.includes("webm")) return "webm";
  }
  return "m4a";
}

export async function importFileIntoSunohAudio(
  sourceUri: string,
  trackId: string,
  originalFilename?: string,
  mimeType?: string
): Promise<{ localUri: string; fileSize: number }> {
  const { audioDir } = ensureSunohDirectories();
  const ext = getExtensionFromNameOrMime(originalFilename, mimeType);
  const safeName = `${sanitizeFileSegment(trackId)}.${ext}`;
  const destFile = new File(audioDir, safeName);
  const srcFile = new File(sourceUri);

  await srcFile.copy(destFile);
  const info = destFile.info();
  const fileSize = typeof info.size === "number" ? info.size : 0;

  return { localUri: destFile.uri, fileSize };
}

export async function downloadArtworkToLocal(
  trackId: string,
  artworkUrl?: string
): Promise<string> {
  if (!artworkUrl || !artworkUrl.startsWith("http")) return "";
  try {
    const { artworkDir } = ensureSunohDirectories();
    const destFile = new File(artworkDir, `${sanitizeFileSegment(trackId)}.jpg`);
    if (destFile.exists) {
      const info = destFile.info();
      if (typeof info.size === "number" && info.size > 500) {
        return destFile.uri;
      }
    }
    const downloaded = await File.downloadFileAsync(artworkUrl, destFile, {
      idempotent: true,
    });
    return downloaded.uri;
  } catch {
    return "";
  }
}

export function createAudioDownloadTask(
  trackId: string,
  url: string,
  ext = "m4a",
  onProgress?: (data: DownloadProgress) => void
) {
  const { audioDir } = ensureSunohDirectories();
  const destFile = new File(audioDir, `${sanitizeFileSegment(trackId)}.${ext}`);
  if (destFile.exists) {
    try {
      destFile.delete();
    } catch {
      // Ignore cleanup error
    }
  }
  return File.createDownloadTask(
    url,
    destFile,
    onProgress ? { onProgress } : undefined
  );
}

export function verifyLocalAudioFile(localUri?: string | null): {
  exists: boolean;
  fileSize: number;
} {
  if (!localUri) return { exists: false, fileSize: 0 };
  try {
    const file = new File(localUri);
    if (!file.exists) return { exists: false, fileSize: 0 };
    const info = file.info();
    const size = typeof info.size === "number" ? info.size : 0;
    return { exists: size > 0, fileSize: size };
  } catch {
    return { exists: false, fileSize: 0 };
  }
}

export function deleteLocalFile(uri?: string | null): void {
  if (!uri) return;
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore file cleanup errors
  }
}

export function clearAllSunohStorage(): void {
  const { audioDir, artworkDir, cacheDir } = ensureSunohDirectories();
  for (const dir of [audioDir, artworkDir, cacheDir]) {
    try {
      if (dir.exists) dir.delete();
      dir.create({ intermediates: true, idempotent: true });
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function getStorageStats(): {
  usedBytes: number;
  availableBytes: number;
  totalBytes: number;
} {
  const { audioDir, artworkDir } = ensureSunohDirectories();
  const audioSize = typeof audioDir.size === "number" ? audioDir.size : 0;
  const artSize = typeof artworkDir.size === "number" ? artworkDir.size : 0;
  return {
    usedBytes: audioSize + artSize,
    availableBytes: Paths.availableDiskSpace,
    totalBytes: Paths.totalDiskSpace,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(1)} GB`;
  }
  if (mb >= 1) {
    return `${mb.toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
