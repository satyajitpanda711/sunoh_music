import type { Song } from "./services/type";

export interface QueueNode {
  song: Song;
  prev: QueueNode | null;
  next: QueueNode | null;
}

export interface BuiltQueue {
  head: QueueNode | null;
  tail: QueueNode | null;
  current: QueueNode | null;
  ordered: Song[];
}

function shuffleOthers(songs: Song[], startIndex: number): Song[] {
  const current = songs[startIndex];
  if (!current) return [...songs];
  const rest = songs.filter((_, idx) => idx !== startIndex);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = rest[i]!;
    rest[i] = rest[j]!;
    rest[j] = tmp;
  }
  return [current, ...rest];
}

/**
 * Builds a Doubly Linked List (DLL) of tracks, and turns it into a
 * Circular Linked List (CLL) when `repeat` is true.
 */
export function buildPlaybackQueue(
  songs: Song[],
  startIndex: number,
  options: { shuffle: boolean; repeat: boolean }
): BuiltQueue {
  if (songs.length === 0) {
    return { head: null, tail: null, current: null, ordered: [] };
  }

  const safeStart = Math.max(0, Math.min(startIndex, songs.length - 1));
  const ordered = options.shuffle ? shuffleOthers(songs, safeStart) : [...songs];
  const targetStartIdx = options.shuffle ? 0 : safeStart;

  let head: QueueNode | null = null;
  let tail: QueueNode | null = null;
  let current: QueueNode | null = null;

  ordered.forEach((song, idx) => {
    const node: QueueNode = { song, prev: tail, next: null };
    if (!head) {
      head = node;
    }
    if (tail) {
      tail.next = node;
    }
    tail = node;
    if (idx === targetStartIdx) {
      current = node;
    }
  });

  if (options.repeat && head && tail) {
    (tail as QueueNode).next = head;
    (head as QueueNode).prev = tail;
  }

  return { head, tail, current, ordered };
}

/**
 * Toggles an existing queue between a standard DLL (linear) and CLL (circular).
 */
export function setQueueCircular(
  head: QueueNode | null,
  tail: QueueNode | null,
  circular: boolean
): void {
  if (!head || !tail) return;
  if (circular) {
    tail.next = head;
    head.prev = tail;
  } else {
    tail.next = null;
    head.prev = null;
  }
}
