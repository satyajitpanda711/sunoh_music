import { create } from "zustand";
import type { AudioPlayer } from "expo-audio";
import type { Song } from "../util/services/type";
import {
  buildPlaybackQueue,
  setQueueCircular,
  type QueueNode,
} from "../util/playlist-queue";

export interface QueueSourceInfo {
  id: string;
  title: string;
  thumbnail?: string;
}

type PlayerStore = {
  currentSong: Song | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  accentColor: string;
  player: AudioPlayer | null;
  currentRoute: string;
  likedVideoIds: string[];

  queue: Song[];
  queueHead: QueueNode | null;
  queueTail: QueueNode | null;
  currentNode: QueueNode | null;
  queueSource: QueueSourceInfo | null;
  shuffleEnabled: boolean;
  repeatMode: "off" | "all";

  setSong: (song: Song) => void;
  setIsPlaying: (isPlaying: boolean) => void;
  setCurrentTime: (time: number) => void;
  setDuration: (duration: number) => void;
  setAccentColor: (color: string) => void;
  setPlayer: (player: AudioPlayer | null) => void;
  setCurrentRoute: (route: string) => void;
  setLikedVideoIds: (ids: string[]) => void;

  setPlaylistQueue: (
    songs: Song[],
    startIndex: number,
    source?: QueueSourceInfo | null
  ) => void;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
  stepNext: () => Song | null;
  stepPrev: () => Song | null;
};

export const usePlayerStore = create<PlayerStore>((set, get) => ({
  currentSong: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  accentColor: "#1DB954",
  player: null,
  currentRoute: "Home",
  likedVideoIds: [],

  queue: [],
  queueHead: null,
  queueTail: null,
  currentNode: null,
  queueSource: null,
  shuffleEnabled: false,
  repeatMode: "off",

  setSong: (song) => set({ currentSong: song }),

  setIsPlaying: (isPlaying) => set({ isPlaying }),

  setCurrentTime: (currentTime) => set({ currentTime }),

  setDuration: (duration) => set({ duration }),

  setAccentColor: (accentColor) => set({ accentColor }),

  setPlayer: (player) => set({ player }),

  setCurrentRoute: (currentRoute) => set({ currentRoute }),

  setLikedVideoIds: (likedVideoIds) => set({ likedVideoIds }),

  setPlaylistQueue: (songs, startIndex, source = null) => {
    const { shuffleEnabled, repeatMode } = get();
    const built = buildPlaybackQueue(songs, startIndex, {
      shuffle: shuffleEnabled,
      repeat: repeatMode === "all",
    });
    set({
      queue: songs,
      queueHead: built.head,
      queueTail: built.tail,
      currentNode: built.current,
      queueSource: source,
    });
  },

  toggleShuffle: () => {
    const { shuffleEnabled, repeatMode, queue, currentSong } = get();
    const nextShuffle = !shuffleEnabled;
    if (queue.length === 0) {
      set({ shuffleEnabled: nextShuffle });
      return;
    }
    const currentIdx = currentSong
      ? Math.max(
          0,
          queue.findIndex((s) => s.id === currentSong.id)
        )
      : 0;
    const built = buildPlaybackQueue(queue, currentIdx, {
      shuffle: nextShuffle,
      repeat: repeatMode === "all",
    });
    set({
      shuffleEnabled: nextShuffle,
      queueHead: built.head,
      queueTail: built.tail,
      currentNode: built.current,
    });
  },

  toggleRepeat: () => {
    const { repeatMode, queueHead, queueTail } = get();
    const nextMode = repeatMode === "off" ? "all" : "off";
    setQueueCircular(queueHead, queueTail, nextMode === "all");
    set({ repeatMode: nextMode });
  },

  stepNext: () => {
    const { currentNode } = get();
    if (!currentNode?.next) return null;
    const nextNode = currentNode.next;
    set({ currentNode: nextNode });
    return nextNode.song;
  },

  stepPrev: () => {
    const { currentNode } = get();
    if (!currentNode?.prev) return null;
    const prevNode = currentNode.prev;
    set({ currentNode: prevNode });
    return prevNode.song;
  },
}));
