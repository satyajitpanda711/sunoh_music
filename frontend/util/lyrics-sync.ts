export interface LyricWord {
  text: string;
  startTime: number;
  endTime: number;
}

export interface LyricLine {
  startTime: number;
  endTime?: number;
  text: string;
  words?: LyricWord[];
}

/**
 * Binary-searches sorted synced LyricLine[] for the active line at `currentTimeSec`.
 * Returns -1 before the first line starts.
 */
export function findActiveLyricIndex(
  lines: LyricLine[],
  currentTimeSec: number
): number {
  if (lines.length === 0) return -1;
  if (currentTimeSec < lines[0]!.startTime) return -1;

  let lo = 0;
  let hi = lines.length - 1;
  let result = 0;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid]!.startTime <= currentTimeSec + 0.15) {
      result = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  return result;
}
