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

export interface LyricsLookupQuery {
  videoId?: string | undefined;
  title: string;
  artist: string;
  album?: string | undefined;
  duration?: number | undefined;
}

export interface LyricsResult {
  synced: boolean;
  lines: LyricLine[];
  plainLyrics: string;
  provider: string;
  attribution: string;
}
