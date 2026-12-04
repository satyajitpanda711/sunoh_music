/**
 * track-cleaner.ts
 *
 * Layer 1 — Pure local heuristic cleaner. Zero network calls, 0 ms overhead.
 * Strips YouTube channel/title noise and extracts a clean title + artist pair.
 *
 * Layer 2 — iTunes polish. Applied when `resolveSongArtwork` already hit iTunes
 * and returned `cleanTitle`/`cleanArtist` on the artwork response.
 */

// ---------------------------------------------------------------------------
// Noise patterns
// ---------------------------------------------------------------------------

/** Segments we always drop from title/artist, case-insensitive substring match */
const NOISE_SEGMENTS = [
  "official music video",
  "official video",
  "official audio",
  "official lyric video",
  "official visualizer",
  "lyric video",
  "lyrics video",
  "lyrics",
  "lyrical",
  "audio",
  "full song",
  "full video",
  "music video",
  "visualizer",
  "hindi song",
  "bengali song",
  "rabindra sangeet",
  "coke studio",
  "records",
  "oriyon music",
  "orion music",
  "t-series",
  "t series",
  "sony music",
  "zee music",
  "saregama",
  "tips official",
  "tips music",
  "audio jukebox",
  "jukebox",
];

/** Regex for year patterns like 2024, 2025 at the end of a segment */
const YEAR_RE = /\b(19|20)\d{2}\b/g;

/** Parenthetical/bracket noise patterns */
const PARENS_NOISE_RE =
  /\s*[\[(](?:[^\])]*(official|video|audio|lyric|hd|4k|visualizer|mv|remastered|feat\.?[^\])]*))[^\])]*[\])]/gi;

/** Hashtag / @mention patterns */
const HASHTAG_AT_RE = /\s*[#@]\S+/g;

/** "From "Movie/Show" or (From Movie)" */
const FROM_MOVIE_RE = /\s*[\[(]?[Ff]rom\s+["']?[^"')\]]+["']?[\])]?/g;

/** Trailing/leading punctuation clean-up */
const JUNK_PUNCTUATION_RE = /^[\s|•·\-–—]+|[\s|•·\-–—]+$/g;

/** "By ArtistName" at end of title */
const BY_ARTIST_SUFFIX_RE = /\s+[Bb]y\s+([A-Z][^|]+?)(?:\s*[\|(]|$)/;

/** "feat." / "ft." — capture featured artist */
const FEAT_RE = /\s*[\[(]?(?:feat\.|ft\.)\s*([^\])|]+)[\])]?/i;

/** Channel "and X Music by Y" noise, e.g. "Arijit Singh and Oriyon Music by Arijit Singh" */
const CHANNEL_NOISE_RE =
  /\s+(?:and\s+\w+\s+Music\s+by\s+\w[\w\s]+|Music\s+by\s+\w[\w\s]+)$/i;

/** Channel suffixes like "- Topic", " Music", " Official" at end */
const CHANNEL_SUFFIX_RE = /\s*[-–]?\s*(?:Topic|Official|Vevo|Music|Records)$/i;

/** Official artist YouTube channel handles that differ from their streaming artist name */
const CHANNEL_ARTIST_ALIASES: Record<string, string> = {
  bangtantv: "BTS",
};

/** Bare trailing release tags (when not wrapped in parens/brackets) */
const BARE_TRAILING_NOISE_RE =
  /\s+(?:official\s+(?:music\s+video|lyric\s+video|video|audio|mv|visualizer)|lyric\s+video|lyrics\s+video|full\s+song)\s*$/i;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normalizeSpaces(s: string): string {
  return s.replace(/\s{2,}/g, " ").trim();
}

/** Title-case a string without lowercasing abbreviations (e.g. "BTS", "DJ") */
function toTitleCase(s: string): string {
  return s
    .split(" ")
    .map((w) =>
      // Keep all-caps words ≤ 4 chars (abbreviations) as-is
      w.length <= 4 && w === w.toUpperCase() && /[A-Z]/.test(w)
        ? w
        : w.charAt(0).toUpperCase() + w.slice(1)
    )
    .join(" ");
}

function containsNoise(segment: string): boolean {
  const lower = segment.toLowerCase();
  return NOISE_SEGMENTS.some((n) => lower.includes(n));
}

/** Score how likely a segment is an artist name (higher = more likely) */
function artistScore(segment: string, channel: string): number {
  const lowerSeg = segment.toLowerCase();
  const lowerChan = channel.toLowerCase();

  let score = 0;

  // Direct match with cleaned channel name
  if (lowerChan.includes(lowerSeg) || lowerSeg.includes(lowerChan)) score += 10;

  // Known artist-name patterns: "DJ X", "MC X"
  if (/^(dj|mc|sir|dr\.?)\s/i.test(segment)) score += 3;

  // All-caps short name (like "BTS", "NF") — often artist
  if (/^[A-Z]{2,5}$/.test(segment)) score += 2;

  // Contains "ft." / "feat." — probably a combined artist
  if (/feat\.|ft\./i.test(segment)) score += 1;

  // Noise segments → definitely not an artist label to keep
  if (containsNoise(segment)) score -= 20;

  return score;
}

/** Clean a raw channel/uploader string */
function cleanChannel(raw: string): string {
  const cleaned = (
    raw
      .replace(CHANNEL_NOISE_RE, "")
      .replace(CHANNEL_SUFFIX_RE, "")
      .replace(HASHTAG_AT_RE, "")
      .replace(JUNK_PUNCTUATION_RE, "")
      .split(/\s+and\s+/i)[0] // "X and Y Music" → keep "X"
      ?? raw
  ).trim();

  return CHANNEL_ARTIST_ALIASES[cleaned.toLowerCase()] ?? cleaned;
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------

export interface CleanedTrack {
  title: string;
  artist: string;
  featuredArtist?: string;
}

/**
 * Layer 1 — local heuristic cleaner.
 *
 * @param rawTitle   The raw `title` field from yt-dlp
 * @param rawChannel The raw `uploader` or `channel` field from yt-dlp
 */
export function cleanTrackMetadata(
  rawTitle: string,
  rawChannel: string
): CleanedTrack {
  // 1. Clean the channel name first
  const channel = normalizeSpaces(cleanChannel(rawChannel));

  // 2. Strip global noise from raw title
  let workingTitle = rawTitle
    .replace(PARENS_NOISE_RE, "")
    .replace(HASHTAG_AT_RE, "")
    .replace(FROM_MOVIE_RE, "")
    .replace(YEAR_RE, "")
    .replace(BARE_TRAILING_NOISE_RE, "")
    .replace(JUNK_PUNCTUATION_RE, "");

  // 3. Extract featured artist before splitting
  let featuredArtist: string | undefined;
  const featMatch = FEAT_RE.exec(workingTitle);
  if (featMatch?.[1]) {
    featuredArtist = normalizeSpaces(featMatch[1]);
    workingTitle = workingTitle.replace(FEAT_RE, "");
  }

  // 4. Check for "By ArtistName" suffix in title  → strong artist signal
  let byArtist: string | undefined;
  const byMatch = BY_ARTIST_SUFFIX_RE.exec(workingTitle);
  if (byMatch?.[1]) {
    byArtist = normalizeSpaces(byMatch[1]);
    workingTitle = workingTitle.replace(BY_ARTIST_SUFFIX_RE, "");
  }

  // 5. Split on " | " and " - " keeping them as segments
  //    Priority: pipe ( | ) separator, then dash ( - )
  const pipeParts = workingTitle.split(/\s*\|\s*/).map((s) =>
    normalizeSpaces(s)
  );
  const hasPipes = pipeParts.length > 1;

  let segments: string[];
  if (hasPipes) {
    segments = pipeParts;
  } else {
    // Split on " - " only if the dash is flanked by spaces (not "Sukoon-2.0")
    segments = workingTitle.split(/\s+-\s+/).map((s) => normalizeSpaces(s));
  }

  // 6. Filter out noise segments
  const cleanSegments = segments.filter((s) => s && !containsNoise(s));

  if (cleanSegments.length === 0) {
    // Everything was noise; fall back to raw
    const r: CleanedTrack = {
      title: normalizeSpaces(rawTitle),
      artist: channel,
    };
    if (featuredArtist !== undefined) r.featuredArtist = featuredArtist;
    return r;
  }

  // 7. Determine which segment is the artist
  //    - If exactly 2 segments: heuristically first = title, second may be artist
  //      UNLESS channel matches the first segment strongly → artist=first, title=second
  let title: string;
  let artist: string;

  const channelLower = channel.toLowerCase();

  if (cleanSegments.length === 1) {
    const single = cleanSegments[0]!;
    // Handle `Artist 'Song Title'` or `Artist "Song Title"` (common on fan/lyric uploads like `BTS 방탄소년단 '2.0'`)
    const quotedMatch = /^(.+?)\s+['"‘“]([^'"’”]+)['"’”]\s*$/.exec(single);
    if (quotedMatch?.[1] && quotedMatch?.[2]) {
      const candidateArtist = normalizeSpaces(
        quotedMatch[1].replace(/방탄소년단/g, "").trim() || "BTS"
      );
      title = quotedMatch[2];
      artist = byArtist ?? candidateArtist;
    } else {
      title = single;
      artist = byArtist ?? channel;
    }
  } else if (cleanSegments.length === 2) {
    const [seg0, seg1] = cleanSegments as [string, string];
    const score0 = artistScore(seg0, channel);
    const score1 = artistScore(seg1, channel);

    if (score0 >= score1) {
      // seg0 is more likely the artist
      artist = seg0;
      title = seg1;
    } else {
      // seg0 is title
      title = seg0;
      artist = seg1;
    }

    // Override if "By ArtistName" was found explicitly
    if (byArtist) artist = byArtist;
  } else {
    // 3+ segments — find the one most matching channel; rest contribute to title
    let bestIdx = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < cleanSegments.length; i++) {
      const s = artistScore(cleanSegments[i]!, channel);
      if (s > bestScore) {
        bestScore = s;
        bestIdx = i;
      }
    }

    if (bestScore > 0) {
      artist = cleanSegments[bestIdx]!;
      title = cleanSegments
        .filter((_, i) => i !== bestIdx)
        .join(" - ");
    } else {
      // No strong artist signal; first segment = title, channel = artist
      title = cleanSegments[0]!;
      artist = channel;
    }

    if (byArtist) artist = byArtist;
  }

  // 8. Final cleanup on both
  title = normalizeSpaces(
    title.replace(JUNK_PUNCTUATION_RE, "")
  );
  artist = normalizeSpaces(
    artist.replace(JUNK_PUNCTUATION_RE, "")
  );

  // 9. Title-case
  title = toTitleCase(title);
  artist = toTitleCase(artist);
  if (featuredArtist) featuredArtist = toTitleCase(featuredArtist);

  const result: CleanedTrack = { title, artist };
  if (featuredArtist !== undefined) result.featuredArtist = featuredArtist;
  return result;
}
