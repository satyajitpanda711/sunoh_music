import { usePlayerStore } from "../store/player-store";
import { getCompletedDownloadByVideoId } from "./services/local-library-db";
import { verifyLocalAudioFile } from "./services/local-storage";
import {
  getSongArtwork,
  getSongUrl,
  recordPlayStart,
} from "./services/music-api";
import { resolveAudioViaNativeExtractor } from "./services/native-extractor";
import {
  configureBackgroundAudio,
  syncLockScreenControls,
} from "./services/local-audio";
import type { Song } from "./services/type";

/**
 * Unified playback source resolver:
 * 1. Checks local SQLite library & verifies file exists on disk (offline-first).
 * 2. Falls back to the online stream resolver if not downloaded locally.
 */
export async function resolvePlayableAudioSource(
  videoId: string,
  forceRefresh = false
): Promise<{
  audioUrl: string;
  headers: Record<string, string>;
  isOffline: boolean;
  localArtwork?: string;
}> {
  if (!forceRefresh) {
    const localRecord = getCompletedDownloadByVideoId(videoId);
    if (localRecord) {
      const check = verifyLocalAudioFile(localRecord.localUri);
      if (check.exists) {
        return {
          audioUrl: localRecord.localUri,
          headers: {},
          isOffline: true,
          ...(localRecord.artwork ? { localArtwork: localRecord.artwork } : {}),
        };
      }
    }
  }

  const nativeResolved = await resolveAudioViaNativeExtractor(videoId, forceRefresh);
  if (nativeResolved?.audioUrl) {
    return {
      audioUrl: nativeResolved.audioUrl,
      headers: {},
      isOffline: false,
    };
  }

  const online = await getSongUrl(videoId, forceRefresh);
  return {
    audioUrl: online.audioUrl,
    headers: online.headers,
    isOffline: false,
  };
}

export async function playQueueSong(
  song: Song,
  playbackContext: "home" | "search" | "playlist" | "library" = "playlist"
) {
  const { player, setSong, setIsPlaying, setIsLoading } = usePlayerStore.getState();
  if (!player) return;

  setSong(song);
  setIsLoading(true);
  try {
    await configureBackgroundAudio();

    const resolved = await resolvePlayableAudioSource(song.id);
    const artwork = resolved.isOffline
      ? null
      : await getSongArtwork(song.id, song.title, song.artist).catch(() => null);

    player.replace({ uri: resolved.audioUrl, headers: resolved.headers });
    player.play();

    const cleanTitle = artwork?.cleanTitle || song.title;
    const cleanArtist = artwork?.cleanArtist || song.artist;
    const bestArtwork =
      resolved.localArtwork || song.coverUrl || artwork?.artworkUrl || "";

    setSong({
      id: song.id,
      title: cleanTitle,
      artist: cleanArtist,
      album: artwork?.album || song.album || "",
      coverUrl: bestArtwork,
      audioUrl: resolved.audioUrl,
      duration: song.duration || 0,
    });
    setIsPlaying(true);

    void syncLockScreenControls(player, {
      title: cleanTitle,
      artist: cleanArtist,
      album: artwork?.album || song.album || "Dhun",
      ...(bestArtwork ? { artworkUrl: bestArtwork } : {}),
    });

    if (!resolved.isOffline) {
      void recordPlayStart({
        source: "streaming",
        videoId: song.id,
        title: cleanTitle,
        artist: cleanArtist,
        ...(artwork?.album || song.album
          ? { album: artwork?.album || song.album }
          : {}),
        ...(bestArtwork ? { artworkUrl: bestArtwork } : {}),
        ...(song.duration ? { duration: song.duration } : {}),
        playbackContext,
      });
    }
  } finally {
    setIsLoading(false);
  }
}
