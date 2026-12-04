import * as MediaLibrary from "expo-media-library";
import * as DocumentPicker from "expo-document-picker";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { setAudioModeAsync, type AudioPlayer } from "expo-audio";

const isExpoGo =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
  Constants.appOwnership === "expo" ||
  Boolean((Constants as unknown as { expoGoConfig?: unknown }).expoGoConfig);

export interface LocalTrack {
  id: string;
  title: string;
  artist: string;
  uri: string;
  duration: number;
  filename: string;
  source: "device" | "picked";
}

const AUDIO_EXT_RE = /\.(mp3|m4a|wav|flac|aac|ogg|opus|wma)$/i;

/**
 * Extracts clean title & artist from a local audio filename
 * (e.g. "BTS - DNA.mp3" -> { artist: "BTS", title: "DNA" }).
 */
export function parseAudioFilename(filename: string): {
  title: string;
  artist: string;
} {
  const base = filename
    .replace(AUDIO_EXT_RE, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const parts = base.split(/\s+-\s+/);
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return {
      artist: parts[0].trim(),
      title: parts.slice(1).join(" - ").trim(),
    };
  }

  return {
    title: base || "Unknown Track",
    artist: "Local Audio",
  };
}

export function formatDuration(seconds: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

/**
 * Configures expo-audio for background playback and notification/lock-screen controls.
 */
export async function configureBackgroundAudio(): Promise<void> {
  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: !isExpoGo,
      interruptionMode: "doNotMix",
    });
  } catch (err) {
    console.warn("configureBackgroundAudio warning:", err);
  }
}

/**
 * Updates the OS notification bar / lock-screen media controls for the active track.
 * Skipped in Expo Go because Expo Go lacks the native AudioControlsService manifest entry.
 */
export function syncLockScreenControls(
  player: AudioPlayer | null,
  metadata: {
    title: string;
    artist: string;
    album?: string;
    artworkUrl?: string;
  }
): void {
  if (!player || isExpoGo) return;
  try {
    player.setActiveForLockScreen(
      true,
      {
        title: metadata.title,
        artist: metadata.artist,
        ...(metadata.album ? { albumTitle: metadata.album } : {}),
        ...(metadata.artworkUrl ? { artworkUrl: metadata.artworkUrl } : {}),
      },
      {
        showSeekBackward: true,
        showSeekForward: true,
      }
    );
  } catch (err) {
    console.warn("syncLockScreenControls warning:", err);
  }
}

/**
 * Scans the device's local audio library using expo-media-library.
 */
export async function scanDeviceAudioFiles(): Promise<{
  granted: boolean;
  canAskAgain: boolean;
  requiresDevBuild?: boolean;
  tracks: LocalTrack[];
}> {
  if (isExpoGo) {
    return {
      granted: false,
      canAskAgain: false,
      requiresDevBuild: true,
      tracks: [],
    };
  }

  let perm: MediaLibrary.PermissionResponse;
  try {
    perm = await MediaLibrary.getPermissionsAsync(false, ["audio"]);
    if (!perm.granted) {
      perm = await MediaLibrary.requestPermissionsAsync(false, ["audio"]);
    }
  } catch {
    return {
      granted: false,
      canAskAgain: false,
      requiresDevBuild: true,
      tracks: [],
    };
  }

  if (!perm.granted) {
    return {
      granted: false,
      canAskAgain: perm.canAskAgain,
      tracks: [],
    };
  }

  const tracks: LocalTrack[] = [];
  let after: string | undefined;
  let hasNextPage = true;

  while (hasNextPage && tracks.length < 500) {
    const page = await MediaLibrary.getAssetsAsync({
      mediaType: MediaLibrary.MediaType.AUDIO,
      first: 100,
      ...(after ? { after } : {}),
      sortBy: [["modificationTime", false]],
    });

    for (const asset of page.assets) {
      // Skip tiny notification/UI sound clips (< 5s)
      if (asset.duration > 0 && asset.duration < 5) continue;
      const parsed = parseAudioFilename(asset.filename);
      tracks.push({
        id: `local-${asset.id}`,
        title: parsed.title,
        artist: parsed.artist,
        uri: asset.uri,
        duration: asset.duration || 0,
        filename: asset.filename,
        source: "device",
      });
    }

    hasNextPage = page.hasNextPage;
    after = page.endCursor;
  }

  return {
    granted: true,
    canAskAgain: perm.canAskAgain,
    tracks,
  };
}

/**
 * Opens the system file picker so the user can import audio files manually.
 */
export async function pickLocalAudioFiles(): Promise<LocalTrack[]> {
  const result = await DocumentPicker.getDocumentAsync({
    type: "audio/*",
    multiple: true,
    copyToCacheDirectory: false,
  });

  if (result.canceled || !result.assets?.length) {
    return [];
  }

  return result.assets.map((asset, index) => {
    const parsed = parseAudioFilename(asset.name || `Track ${index + 1}`);
    return {
      id: `picked-${asset.uri}`,
      title: parsed.title,
      artist: parsed.artist,
      uri: asset.uri,
      duration: 0,
      filename: asset.name || "Audio file",
      source: "picked",
    };
  });
}
