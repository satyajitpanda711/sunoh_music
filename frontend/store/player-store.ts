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
  isLoading: boolean;
  currentTime: number;
  duration: number;
  accentColor: string;
  player: AudioPlayer | null;
  currentRoute: string;
  likedVideoIds: string[];

  queue: Song[];
  orderedQueue: Song[];
  queueHead: QueueNode | null;
  queueTail: QueueNode | null;
  currentNode: QueueNode | null;
  queueSource: QueueSourceInfo | null;
  shuffleEnabled: boolean;
  repeatMode: "off" | "all";
  sleepTimerMode: "off" | "15m" | "30m" | "end";
  sleepTimerEndsAt: number | null;

  setSong: (song: Song) => void;
  setIsPlaying: (isPlaying: boolean) => void;
  setIsLoading: (isLoading: boolean) => void;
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
  jumpToQueueIndex: (index: number) => Song | null;
  removeFromQueue: (songId: string) => void;
  enqueueNext: (song: Song) => void;
  enqueueLast: (song: Song) => void;
  setSleepTimer: (mode: "off" | "15m" | "30m" | "end") => void;
};

export const usePlayerStore = create<PlayerStore>((set, get) => ({
  currentSong: null,
  isPlaying: false,
  isLoading: false,
  currentTime: 0,
  duration: 0,
  accentColor: "#1DB954",
  player: null,
  currentRoute: "Home",
  likedVideoIds: [],

  queue: [],
  orderedQueue: [],
  queueHead: null,
  queueTail: null,
  currentNode: null,
  queueSource: null,
  shuffleEnabled: false,
  repeatMode: "off",
  sleepTimerMode: "off",
  sleepTimerEndsAt: null,

  setSong: (song) => set({ currentSong: song }),

  setIsPlaying: (isPlaying) => set({ isPlaying }),

  setIsLoading: (isLoading) => set({ isLoading }),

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
      orderedQueue: built.ordered,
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
      orderedQueue: built.ordered,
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

  jumpToQueueIndex: (index) => {
    const { queueHead, orderedQueue } = get();
    if (index < 0 || index >= orderedQueue.length) return null;
    let node = queueHead;
    for (let i = 0; i < index && node; i++) {
      node = node.next;
    }
    if (!node) return null;
    set({ currentNode: node });
    return node.song;
  },

  removeFromQueue: (songId) => {
    const { queue, orderedQueue, currentSong, repeatMode } = get();
    const nextQueue = queue.filter((s) => s.id !== songId);
    const nextOrdered = orderedQueue.filter((s) => s.id !== songId);
    if (nextOrdered.length === 0) {
      set({
        queue: [],
        orderedQueue: [],
        queueHead: null,
        queueTail: null,
        currentNode: null,
      });
      return;
    }
    const currentIdx = currentSong
      ? Math.max(
          0,
          nextOrdered.findIndex((s) => s.id === currentSong.id)
        )
      : 0;
    const built = buildPlaybackQueue(nextOrdered, currentIdx, {
      shuffle: false,
      repeat: repeatMode === "all",
    });
    set({
      queue: nextQueue,
      orderedQueue: built.ordered,
      queueHead: built.head,
      queueTail: built.tail,
      currentNode: built.current,
    });
  },

  enqueueNext: (song) => {
    const { queue, orderedQueue, currentSong, repeatMode } = get();
    const filteredOrdered = orderedQueue.filter((s) => s.id !== song.id);
    const currentIdx = currentSong
      ? filteredOrdered.findIndex((s) => s.id === currentSong.id)
      : -1;
    const insertAt = currentIdx >= 0 ? currentIdx + 1 : 0;
    const nextOrdered = [
      ...filteredOrdered.slice(0, insertAt),
      song,
      ...filteredOrdered.slice(insertAt),
    ];
    const nextQueue = queue.some((s) => s.id === song.id) ? queue : [...queue, song];
    const built = buildPlaybackQueue(nextOrdered, Math.max(0, currentIdx), {
      shuffle: false,
      repeat: repeatMode === "all",
    });
    set({
      queue: nextQueue,
      orderedQueue: built.ordered,
      queueHead: built.head,
      queueTail: built.tail,
      currentNode: built.current,
    });
  },

  enqueueLast: (song) => {
    const { queue, orderedQueue, currentSong, repeatMode } = get();
    const filteredOrdered = orderedQueue.filter((s) => s.id !== song.id);
    const nextOrdered = [...filteredOrdered, song];
    const currentIdx = currentSong
      ? Math.max(0, nextOrdered.findIndex((s) => s.id === currentSong.id))
      : 0;
    const nextQueue = queue.some((s) => s.id === song.id) ? queue : [...queue, song];
    const built = buildPlaybackQueue(nextOrdered, currentIdx, {
      shuffle: false,
      repeat: repeatMode === "all",
    });
    set({
      queue: nextQueue,
      orderedQueue: built.ordered,
      queueHead: built.head,
      queueTail: built.tail,
      currentNode: built.current,
    });
  },

  setSleepTimer: (mode) => {
    const endsAt =
      mode === "15m"
        ? Date.now() + 15 * 60 * 1000
        : mode === "30m"
          ? Date.now() + 30 * 60 * 1000
          : null;
    set({ sleepTimerMode: mode, sleepTimerEndsAt: endsAt });
  },
}));
