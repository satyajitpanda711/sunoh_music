import { usePlayerStore } from "../store/player-store";
import {
  getSongArtwork,
  getSongUrl,
  recordPlayStart,
} from "./services/music-api";
import {
  configureBackgroundAudio,
  syncLockScreenControls,
} from "./services/local-audio";
import type { Song } from "./services/type";

export async function playQueueSong(
  song: Song,
  playbackContext: "home" | "search" | "playlist" | "library" = "playlist"
) {
  const { player, setSong, setIsPlaying } = usePlayerStore.getState();
  if (!player) return;

  await configureBackgroundAudio();

  const [{ audioUrl, headers }, artwork] = await Promise.all([
    getSongUrl(song.id),
    getSongArtwork(song.id, song.title, song.artist),
  ]);

  player.replace({ uri: audioUrl, headers });
  player.play();

  const cleanTitle = artwork?.cleanTitle || song.title;
  const cleanArtist = artwork?.cleanArtist || song.artist;
  const bestArtwork = artwork?.artworkUrl || song.coverUrl || "";

  setSong({
    id: song.id,
    title: cleanTitle,
    artist: cleanArtist,
    album: artwork?.album || song.album || "",
    coverUrl: bestArtwork,
    audioUrl,
    duration: song.duration || 0,
  });
  setIsPlaying(true);

  void syncLockScreenControls(player, {
    title: cleanTitle,
    artist: cleanArtist,
    album: artwork?.album || song.album || "Sunoh",
    ...(bestArtwork ? { artworkUrl: bestArtwork } : {}),
  });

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
