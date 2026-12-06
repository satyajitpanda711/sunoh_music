import { useEffect } from "react";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { usePlayerStore } from "../store/player-store";
import { configureBackgroundAudio } from "../util/services/local-audio";
import { playQueueSong } from "../util/play-track";

/**
 * Isolated audio-status bridge so high-frequency `status.currentTime` updates
 * never trigger re-renders of HomeScreen or other heavy scroll views.
 */
export function PlayerStatusSync() {
  const player = useAudioPlayer();
  const status = useAudioPlayerStatus(player);

  const setPlayer = usePlayerStore((s) => s.setPlayer);
  const setCurrentTime = usePlayerStore((s) => s.setCurrentTime);
  const setDuration = usePlayerStore((s) => s.setDuration);
  const setIsPlaying = usePlayerStore((s) => s.setIsPlaying);
  const stepNext = usePlayerStore((s) => s.stepNext);
  const sleepTimerMode = usePlayerStore((s) => s.sleepTimerMode);
  const sleepTimerEndsAt = usePlayerStore((s) => s.sleepTimerEndsAt);
  const setSleepTimer = usePlayerStore((s) => s.setSleepTimer);

  useEffect(() => {
    setPlayer(player);
    configureBackgroundAudio();
    return () => setPlayer(null);
  }, [player, setPlayer]);

  useEffect(() => {
    setCurrentTime(status.currentTime);
    setDuration(status.duration);
    setIsPlaying(status.playing);
  }, [
    status.currentTime,
    status.duration,
    status.playing,
    setCurrentTime,
    setDuration,
    setIsPlaying,
  ]);

  useEffect(() => {
    console.log(
      `[AudioStatus] loaded=${status.isLoaded} playing=${status.playing} state=${status.playbackState} dur=${status.duration} wait=${status.reasonForWaitingToPlay}`
    );
  }, [
    status.isLoaded,
    status.playing,
    status.playbackState,
    status.duration,
    status.reasonForWaitingToPlay,
  ]);

  useEffect(() => {
    if (
      (sleepTimerMode === "15m" || sleepTimerMode === "30m") &&
      sleepTimerEndsAt &&
      Date.now() >= sleepTimerEndsAt
    ) {
      player.pause();
      setIsPlaying(false);
      setSleepTimer("off");
    }
  }, [status.currentTime, sleepTimerMode, sleepTimerEndsAt, player, setIsPlaying, setSleepTimer]);

  useEffect(() => {
    if (status.didJustFinish) {
      if (sleepTimerMode === "end") {
        player.pause();
        setIsPlaying(false);
        setSleepTimer("off");
        return;
      }
      const next = stepNext();
      if (next) {
        void playQueueSong(next, "playlist");
      }
    }
  }, [status.didJustFinish, stepNext, sleepTimerMode, player, setIsPlaying, setSleepTimer]);

  return null;
}
