import mongoose from "mongoose";
import { User } from "../models/User.js";
import { Song } from "../models/Song.js";
import { PlayHistory } from "../models/PlayHistory.js";
import {
  getRelatedTracks,
  searchYtm,
  type YtmSongResult,
} from "./ytmusic.js";

export const TASTE_WEIGHTS = {
  like: 5,
  completedPlay: 3,
  replay: 3,
  normalPlay: 1,
  earlySkip: -2,
  halfLifeDays: 14,
} as const;

export interface ImplicitHistoryInput {
  videoId?: string | undefined;
  artist?: string | undefined;
  genres?: string[] | undefined;
  playedAt: Date;
  playbackDuration: number;
  completedPercentage: number;
}

export interface ImplicitSongInput {
  videoId: string;
  artist?: string | undefined;
  genres?: string[] | undefined;
}

export interface ImplicitTasteProfile {
  artistScores: Record<string, number>;
  genreScores: Record<string, number>;
  trackAffinity: Record<string, number>;
  likedVideoIds: Set<string>;
  earlySkippedVideoIds: Set<string>;
  recentVideoIds: string[];
  topImplicitArtists: string[];
  topImplicitGenres: string[];
  topSeedVideoIds: string[];
}

export interface RecommendationCandidate extends YtmSongResult {
  queryHint?: string;
  genres?: string[];
  relatedSeedScore?: number;
}

export interface RankedSectionOptions {
  mode: "picked" | "romance" | "korean" | "themed" | "discovery";
  limit: number;
  maxPerArtist: number;
  excludeVideoId?: string | undefined;
  usedVideoIds?: Set<string> | undefined;
  recentImpressionIds?: Set<string> | undefined;
  jitter?: boolean | undefined;
  boostTokens?: string[] | undefined;
}

export interface DynamicHomeSection {
  id: string;
  title: string;
  subtitle: string;
  tracks: YtmSongResult[];
}

export interface PersonalizedHomeFeed {
  pickedForYou: YtmSongResult[];
  dynamicSections: DynamicHomeSection[];
  beyondYourTaste: YtmSongResult[];
  basedOn: {
    genres: string[];
    artists: string[];
    vibes: string[];
  };
}

const FEED_CACHE_TTL_MS = 15 * 60 * 1000;
const feedCache = new Map<
  string,
  { signature: string; data: PersonalizedHomeFeed; expiresAt: number }
>();
const recentImpressionsCache = new Map<string, string[]>();

export function invalidateRecommendationCache(userId?: string): void {
  if (!userId) {
    feedCache.clear();
    return;
  }
  feedCache.delete(userId);
}

export function computeRecencyDecay(eventDate: Date, now = new Date()): number {
  const ageMs = Math.max(0, now.getTime() - eventDate.getTime());
  const ageDays = ageMs / (1000 * 60 * 60 * 24);
  return Math.pow(0.5, ageDays / TASTE_WEIGHTS.halfLifeDays);
}

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

function splitArtistNames(rawArtist?: string): string[] {
  if (!rawArtist) return [];
  return rawArtist
    .split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b/i)
    .map((part) => part.trim())
    .filter((part) => part.length > 1);
}

/**
 * Aggregates implicit listening signals (likes, completions, replays, normal plays,
 * early skips) with 60s duplicate-event suppression and exponential recency decay.
 */
export function buildImplicitTasteProfile(
  likedSongs: ImplicitSongInput[],
  historyEvents: ImplicitHistoryInput[],
  now = new Date()
): ImplicitTasteProfile {
  const artistScores: Record<string, number> = {};
  const genreScores: Record<string, number> = {};
  const trackAffinity: Record<string, number> = {};
  const likedVideoIds = new Set<string>();
  const earlySkippedVideoIds = new Set<string>();
  const recentVideoIds: string[] = [];

  // Deduplicate rapid repeated callbacks for the same videoId within 60 seconds
  const sortedHistory = [...historyEvents].sort(
    (a, b) => b.playedAt.getTime() - a.playedAt.getTime()
  );
  const lastSeenMsByVideo = new Map<string, number>();
  const deduplicatedHistory: ImplicitHistoryInput[] = [];

  for (const event of sortedHistory) {
    const vid = event.videoId?.trim();
    const ts = event.playedAt.getTime();
    if (vid) {
      const prevTs = lastSeenMsByVideo.get(vid);
      if (prevTs !== undefined && Math.abs(prevTs - ts) < 60_000) {
        continue;
      }
      lastSeenMsByVideo.set(vid, ts);
      if (!recentVideoIds.includes(vid)) {
        recentVideoIds.push(vid);
      }
    }
    deduplicatedHistory.push(event);
  }

  const playCounts = new Map<string, number>();
  const replayAwarded = new Set<string>();
  for (const event of deduplicatedHistory) {
    if (!event.videoId) continue;
    playCounts.set(event.videoId, (playCounts.get(event.videoId) ?? 0) + 1);
  }

  for (const event of deduplicatedHistory) {
    const decay = computeRecencyDecay(event.playedAt, now);
    const pct = event.completedPercentage;
    const isEarlySkip =
      (pct > 0 && pct < 20) ||
      (event.playbackDuration > 0 && event.playbackDuration < 25 && pct < 30);

    let baseWeight: number;
    if (isEarlySkip) {
      baseWeight = TASTE_WEIGHTS.earlySkip - 0.5;
    } else if (pct >= 85) {
      baseWeight = TASTE_WEIGHTS.completedPlay + 0.5;
    } else if (pct >= 50) {
      baseWeight = 2.0;
    } else if (pct >= 20) {
      baseWeight = 0.5;
    } else {
      baseWeight = TASTE_WEIGHTS.normalPlay;
    }

    if (!isEarlySkip && event.videoId && !replayAwarded.has(event.videoId)) {
      const count = playCounts.get(event.videoId) ?? 0;
      if (count >= 2) {
        replayAwarded.add(event.videoId);
        baseWeight += Math.min(count - 1, 3) * TASTE_WEIGHTS.replay;
      }
    }

    const weighted = baseWeight * decay;
    if (event.videoId) {
      trackAffinity[event.videoId] =
        (trackAffinity[event.videoId] ?? 0) + weighted;
    }

    for (const artist of splitArtistNames(event.artist)) {
      const key = normalizeKey(artist);
      artistScores[key] = (artistScores[key] ?? 0) + weighted;
    }

    for (const genre of event.genres ?? []) {
      const key = normalizeKey(genre);
      if (!key) continue;
      genreScores[key] = (genreScores[key] ?? 0) + weighted;
    }
  }

  for (const liked of likedSongs) {
    if (liked.videoId) {
      likedVideoIds.add(liked.videoId);
      trackAffinity[liked.videoId] =
        (trackAffinity[liked.videoId] ?? 0) + TASTE_WEIGHTS.like;
    }
    for (const artist of splitArtistNames(liked.artist)) {
      const key = normalizeKey(artist);
      artistScores[key] = (artistScores[key] ?? 0) + TASTE_WEIGHTS.like;
    }
    for (const genre of liked.genres ?? []) {
      const key = normalizeKey(genre);
      if (!key) continue;
      genreScores[key] = (genreScores[key] ?? 0) + TASTE_WEIGHTS.like;
    }
  }

  for (const [vid, score] of Object.entries(trackAffinity)) {
    if (score < 0 && !likedVideoIds.has(vid)) {
      earlySkippedVideoIds.add(vid);
    }
  }

  const topImplicitArtists = Object.entries(artistScores)
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([name]) => name);

  const topImplicitGenres = Object.entries(genreScores)
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name]) => name);

  const topSeedVideoIds = Object.entries(trackAffinity)
    .filter(([, score]) => score >= 3)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([vid]) => vid);

  return {
    artistScores,
    genreScores,
    trackAffinity,
    likedVideoIds,
    earlySkippedVideoIds,
    recentVideoIds,
    topImplicitArtists,
    topImplicitGenres,
    topSeedVideoIds,
  };
}

function normalizeTitleBase(title: string): string {
  return title
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, "")
    .replace(/\s*[-|].*$/, "")
    .replace(/[^a-z0-9\u0900-\u097F\uAC00-\uD7AF]+/g, " ")
    .trim();
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function matchesArtist(
  trackArtist: string,
  targetArtists: string[]
): boolean {
  const lower = normalizeKey(trackArtist);
  return targetArtists.some((a) => {
    const key = normalizeKey(a);
    return key.length > 1 && (lower.includes(key) || key.includes(lower));
  });
}

function countTokenOverlap(text: string, tokens: string[]): number {
  const lower = normalizeKey(text);
  let hits = 0;
  for (const token of tokens) {
    const key = normalizeKey(token);
    if (key.length > 2 && lower.includes(key)) {
      hits += 1;
    }
  }
  return hits;
}

export function scoreAndRankCandidates(
  candidates: RecommendationCandidate[],
  explicit: { genres: string[]; artists: string[]; vibes: string[] },
  implicit: ImplicitTasteProfile,
  options: RankedSectionOptions
): YtmSongResult[] {
  const {
    mode,
    limit,
    maxPerArtist,
    excludeVideoId,
    usedVideoIds = new Set<string>(),
  } = options;

  const seenIds = new Set<string>();
  const scored: Array<{ song: YtmSongResult; score: number }> = [];
  const familiarArtists = [
    ...explicit.artists,
    ...implicit.topImplicitArtists.slice(0, 6),
  ];

  for (const candidate of candidates) {
    if (!candidate.id || seenIds.has(candidate.id)) continue;
    if (excludeVideoId && candidate.id === excludeVideoId) continue;
    if (usedVideoIds.has(candidate.id)) continue;
    seenIds.add(candidate.id);

    const isFamiliarArtist = matchesArtist(candidate.artist, familiarArtists);
    if (mode === "discovery" && isFamiliarArtist) {
      continue;
    }

    let score = 0;

    // 1. Explicit artist match
    if (matchesArtist(candidate.artist, explicit.artists)) {
      score += mode === "discovery" ? -8 : 6.0;
    }

    // 2. Implicit artist affinity
    for (const part of splitArtistNames(candidate.artist)) {
      const impScore = implicit.artistScores[normalizeKey(part)] ?? 0;
      score += clamp(impScore * 0.65, -4, 6);
    }

    // 3. Genre & vibe similarity (only from real metadata & query context)
    const metaText = `${candidate.title} ${candidate.album} ${
      candidate.queryHint ?? ""
    } ${(candidate.genres ?? []).join(" ")}`;

    const explicitTokenHits = countTokenOverlap(metaText, [
      ...explicit.genres,
      ...explicit.vibes,
    ]);
    score += Math.min(explicitTokenHits * 2.5, 6);

    const implicitTokenHits = countTokenOverlap(
      metaText,
      implicit.topImplicitGenres
    );
    score += Math.min(implicitTokenHits * 1.5, 4);

    // 4. Track-level history feedback
    if (implicit.earlySkippedVideoIds.has(candidate.id)) {
      score -= 12;
    } else if (implicit.likedVideoIds.has(candidate.id)) {
      score += mode === "discovery" ? -5 : 2.0;
    }

    if (implicit.recentVideoIds.slice(0, 4).includes(candidate.id)) {
      score -= 2.5;
    }

    if (options.recentImpressionIds?.has(candidate.id)) {
      score -= 3.5;
    }

    if (candidate.relatedSeedScore) {
      score += candidate.relatedSeedScore;
    }

    // 5. Mode-specific weighting
    if (mode === "romance") {
      const romanceHits = countTokenOverlap(metaText, [
        "romantic",
        "love",
        "acoustic",
        "mellow",
        "unplugged",
        "heart",
        "ishq",
        "pyaar",
        "mohabbat",
      ]);
      score += Math.min(romanceHits * 2.0, 5);
    } else if (mode === "korean") {
      const koreanHits = countTokenOverlap(metaText, [
        "ost",
        "kdrama",
        "k-drama",
        "korean",
        "bts",
        "seoul",
      ]);
      score += Math.min(koreanHits * 2.5, 6);
    } else if (mode === "themed" && options.boostTokens?.length) {
      const themeHits = countTokenOverlap(metaText, options.boostTokens);
      score += Math.min(themeHits * 2.2, 6);
    } else if (mode === "discovery") {
      score += 4.5;
    }

    if (options.jitter) {
      score += (Math.random() - 0.5) * 2.0;
    }

    scored.push({
      song: {
        id: candidate.id,
        title: candidate.title,
        artist: candidate.artist,
        album: candidate.album,
        duration: candidate.duration,
        durationText: candidate.durationText,
        thumbnail: candidate.thumbnail,
        webpageUrl: candidate.webpageUrl,
      },
      score,
    });
  }

  scored.sort((a, b) => b.score - a.score);

  const selected: YtmSongResult[] = [];
  const artistCounts = new Map<string, number>();
  const seenTitleBases = new Set<string>();
  const deferredExploration: typeof scored = [];

  for (const item of scored) {
    const primaryArtist = normalizeKey(
      splitArtistNames(item.song.artist)[0] || item.song.artist
    );
    const titleBase = normalizeTitleBase(item.song.title);
    if (titleBase && seenTitleBases.has(titleBase)) continue;

    const count = artistCounts.get(primaryArtist) ?? 0;
    if (count >= maxPerArtist) continue;

    // Reserve up to 2 exploration slots in "picked" for unfamiliar artists
    if (
      mode === "picked" &&
      !matchesArtist(item.song.artist, familiarArtists) &&
      deferredExploration.length < 2
    ) {
      deferredExploration.push(item);
      continue;
    }

    const reserveForExploration =
      mode === "picked" ? Math.min(2, deferredExploration.length) : 0;
    if (selected.length >= limit - reserveForExploration) continue;

    artistCounts.set(primaryArtist, count + 1);
    if (titleBase) seenTitleBases.add(titleBase);
    selected.push(item.song);
    usedVideoIds.add(item.song.id);
    if (selected.length >= limit && reserveForExploration === 0) break;
  }

  for (const exp of deferredExploration) {
    if (selected.length >= limit) break;
    const titleBase = normalizeTitleBase(exp.song.title);
    if (titleBase && seenTitleBases.has(titleBase)) continue;
    if (titleBase) seenTitleBases.add(titleBase);
    selected.push(exp.song);
    usedVideoIds.add(exp.song.id);
  }

  return selected;
}

interface SectionBlueprint {
  id: string;
  title: string;
  subtitle: string;
  mode: "romance" | "korean" | "themed";
  queries: string[];
  boostTokens: string[];
}

function buildDynamicSectionBlueprints(
  explicit: { genres: string[]; artists: string[]; vibes: string[] },
  implicit: ImplicitTasteProfile
): SectionBlueprint[] {
  const blueprints: SectionBlueprint[] = [];
  const usedIds = new Set<string>();

  const combinedTags = [
    ...explicit.genres,
    ...explicit.vibes,
    ...implicit.topImplicitGenres,
  ];
  const hasTag = (re: RegExp) => combinedTags.some((t) => re.test(t));
  const hasArtist = (re: RegExp) =>
    [...explicit.artists, ...implicit.topImplicitArtists].some((a) =>
      re.test(a)
    );

  const addBlueprint = (bp: SectionBlueprint) => {
    if (usedIds.has(bp.id) || blueprints.length >= 4) return;
    usedIds.add(bp.id);
    blueprints.push(bp);
  };

  if (hasTag(/romantic|heartbreak|acoustic|mellow/i)) {
    addBlueprint({
      id: "romance",
      title: "Your Kind of Romance",
      subtitle: "Romantic indie, mellow acoustic & heartfelt melodies",
      mode: "romance",
      queries: [
        hasTag(/hindi|indian/i)
          ? "Hindi Indie romantic acoustic songs"
          : "romantic mellow acoustic indie songs",
        ...(explicit.artists[0]
          ? [`${explicit.artists[0]} romantic acoustic`]
          : []),
      ],
      boostTokens: ["romantic", "love", "acoustic", "mellow", "ishq", "pyaar"],
    });
  }

  if (hasTag(/kdrama|k-drama|korean|k-pop|kpop/i) || hasArtist(/bts|iu|taeyeon|crush|10cm|newjeans|blackpink/i)) {
    const kArtist = [...explicit.artists, ...implicit.topImplicitArtists].find(
      (a) => /bts|iu|taeyeon|crush|10cm|newjeans|blackpink/i.test(a)
    );
    addBlueprint({
      id: "korean",
      title: "Korean Soundtrack",
      subtitle: "K-Drama OSTs & Korean artists tuned to your taste",
      mode: "korean",
      queries: [
        hasTag(/kdrama|k-drama/i)
          ? "K-Drama OST romantic songs"
          : "Korean pop & indie hits",
        ...(kArtist ? [`${kArtist} soft songs`] : ["Korean indie ballad"]),
      ],
      boostTokens: ["ost", "kdrama", "korean", "bts", "seoul"],
    });
  }

  if (hasTag(/hindi indie|english indian indie|sufi|indian/i)) {
    addBlueprint({
      id: "indie-wavelength",
      title: "Indie Wavelength",
      subtitle: "Independent voices & soulful acoustic storytelling",
      mode: "themed",
      queries: [
        "Hindi indie soulful songs",
        "English Indian indie artists",
      ],
      boostTokens: ["indie", "acoustic", "unplugged", "sufi", "coke studio"],
    });
  }

  // Generate tailored shelves for any other genres/vibes the user chose
  const dynamicTagTemplates: Array<{
    test: RegExp;
    id: string;
    title: string;
    subtitle: string;
    queries: string[];
    tokens: string[];
  }> = [
    {
      test: /hip-?hop|rap/i,
      id: "hip-hop",
      title: "Hip-Hop & Bars",
      subtitle: "Sharp verses, beats & heavy rotation",
      queries: ["Hip Hop top tracks", "Desi hip hop hits"],
      tokens: ["hip", "hop", "rap", "freestyle"],
    },
    {
      test: /lo-?fi|chill|focus/i,
      id: "lofi-chill",
      title: "Lo-Fi & Chill Sessions",
      subtitle: "Laid-back beats for focus & late nights",
      queries: ["lofi chill beats songs", "chillhop acoustic"],
      tokens: ["lofi", "lo-fi", "chill", "beats"],
    },
    {
      test: /late night|dreamy/i,
      id: "late-night",
      title: "After Hours",
      subtitle: "Atmospheric tracks for quiet late nights",
      queries: ["late night moody indie R&B", "dreamy mellow songs"],
      tokens: ["night", "midnight", "dream", "ambient", "slowed"],
    },
    {
      test: /r&b|soul/i,
      id: "rnb-soul",
      title: "Velvet R&B & Soul",
      subtitle: "Smooth vocals & warm grooves",
      queries: ["modern R&B soul hits", "smooth R&B songs"],
      tokens: ["r&b", "soul", "groove", "velvet"],
    },
    {
      test: /bollywood/i,
      id: "bollywood",
      title: "Bollywood Essentials",
      subtitle: "Timeless melodies & modern cinema favorites",
      queries: ["Bollywood melodic hits", "Arijit Singh Bollywood romantic"],
      tokens: ["bollywood", "film", "soundtrack"],
    },
    {
      test: /\bpop\b|feel good|roadtrip/i,
      id: "pop-energy",
      title: "Feel-Good Pop & Drive",
      subtitle: "Upbeat hooks & windows-down energy",
      queries: ["feel good pop hits", "roadtrip indie pop"],
      tokens: ["pop", "drive", "feel good", "upbeat"],
    },
  ];

  for (const tpl of dynamicTagTemplates) {
    if (hasTag(tpl.test)) {
      addBlueprint({
        id: tpl.id,
        title: tpl.title,
        subtitle: tpl.subtitle,
        mode: "themed",
        queries: tpl.queries,
        boostTokens: tpl.tokens,
      });
    }
  }

  // Handle any custom user genres/vibes not covered above
  for (const tag of [...explicit.genres, ...explicit.vibes]) {
    if (blueprints.length >= 4) break;
    const slug = tag.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    if (usedIds.has(slug)) continue;
    // Skip if already represented by a broad blueprint
    if (/hindi indie|romantic|kdrama|k-drama|english indian indie|hip-?hop|lo-?fi|late night|r&b|bollywood|pop/i.test(tag)) {
      continue;
    }
    addBlueprint({
      id: `tag-${slug}`,
      title: `${tag} Mix`,
      subtitle: `Curated around your ${tag} taste`,
      mode: "themed",
      queries: [`${tag} best songs`],
      boostTokens: tag.toLowerCase().split(/\s+/),
    });
  }

  // Fallback if user has not selected any genres/vibes yet
  if (blueprints.length === 0) {
    addBlueprint({
      id: "acoustic-indie",
      title: "Acoustic & Indie Picks",
      subtitle: "Warm melodies & independent favorites",
      mode: "themed",
      queries: ["Indie acoustic hits", "Mellow chill songs"],
      boostTokens: ["indie", "acoustic", "chill"],
    });
  }

  return blueprints;
}

function buildDiscoveryQueries(
  explicit: { genres: string[]; artists: string[]; vibes: string[] },
  implicit: ImplicitTasteProfile
): string[] {
  const queries: string[] = [];
  const hasHindiIndie = explicit.genres.some((g) =>
    /hindi|indian|indie/i.test(g)
  );
  const hasKdrama = explicit.genres.some((g) => /kdrama|k-drama|korean/i.test(g));
  const hasRomantic = explicit.genres.some((g) => /romantic/i.test(g));

  if (hasHindiIndie) {
    queries.push("independent Indian acoustic artists");
    queries.push("emerging Hindi indie singers");
  }
  if (hasRomantic) {
    queries.push("mellow acoustic indie love songs");
  }
  if (hasKdrama) {
    queries.push("Korean indie R&B ballad");
  }
  for (const vibe of explicit.vibes.slice(0, 2)) {
    queries.push(`${vibe} indie music`);
  }
  for (const genre of implicit.topImplicitGenres.slice(0, 1)) {
    queries.push(`${genre} indie discovery`);
  }
  if (queries.length === 0) {
    queries.push("indie acoustic discovery", "mellow alternative pop");
  }

  return Array.from(new Set(queries)).slice(0, 4);
}

export async function generatePersonalizedHomeFeed(params: {
  userId?: string | undefined;
  excludeVideoId?: string | undefined;
  forceRefresh?: boolean | undefined;
}): Promise<PersonalizedHomeFeed> {
  const { userId, excludeVideoId, forceRefresh = false } = params;

  let preferredGenres: string[] = [];
  let preferredArtists: string[] = [];
  let preferredVibes: string[] = [];
  let likedSongIds: mongoose.Types.ObjectId[] = [];

  if (userId && mongoose.connection.readyState === 1) {
    const user = await User.findById(userId)
      .select(
        "preferredGenres preferredArtists preferredVibes likedSongs"
      )
      .lean();
    if (user) {
      preferredGenres = user.preferredGenres ?? [];
      preferredArtists = user.preferredArtists ?? [];
      preferredVibes = user.preferredVibes ?? [];
      likedSongIds = user.likedSongs ?? [];
    }
  }

  const [likedDocs, historyDocs] =
    userId && mongoose.connection.readyState === 1
      ? await Promise.all([
          likedSongIds.length > 0
            ? Song.find({ _id: { $in: likedSongIds } })
                .select("videoId artistName genres")
                .lean()
            : Promise.resolve([]),
          PlayHistory.find({ userId, source: "streaming" })
            .sort({ playedAt: -1 })
            .limit(80)
            .populate("songId", "videoId artistName genres")
            .lean(),
        ])
      : [[], []];

  const signature = JSON.stringify({
    g: preferredGenres,
    a: preferredArtists,
    v: preferredVibes,
    l: likedDocs.length,
    h: historyDocs.length,
    x: excludeVideoId ?? "",
  });

  const cacheKey = userId ?? "guest";
  const cached = feedCache.get(cacheKey);
  if (
    !forceRefresh &&
    cached &&
    cached.signature === signature &&
    cached.expiresAt > Date.now()
  ) {
    return cached.data;
  }

  const implicit = buildImplicitTasteProfile(
    likedDocs.map((s) => ({
      videoId: s.videoId,
      artist: s.artistName,
      genres: s.genres,
    })),
    historyDocs.map((h) => {
      const populated = h.songId as
        | { videoId?: string; artistName?: string; genres?: string[] }
        | undefined;
      return {
        videoId: h.videoId ?? populated?.videoId,
        artist: populated?.artistName,
        genres: populated?.genres,
        playedAt: h.playedAt,
        playbackDuration: h.playbackDuration,
        completedPercentage: h.completedPercentage,
      };
    })
  );

  // Include both early and newly added explicit artists/genres so additions always take effect
  const selectedArtists = Array.from(
    new Set([
      ...preferredArtists.slice(-5),
      ...preferredArtists.slice(0, 4),
      ...implicit.topImplicitArtists.slice(0, 2),
    ])
  ).slice(0, 8);

  const artistQueries = selectedArtists.map((a) => ({
    query: `${a} songs`,
    bucket: "picked" as const,
  }));

  const selectedGenres = Array.from(
    new Set([...preferredGenres.slice(-2), ...preferredGenres.slice(0, 2)])
  ).slice(0, 4);

  const genreQueries = selectedGenres.map((g) => ({
    query: `${g} music`,
    bucket: "picked" as const,
  }));

  const vibeQueries = preferredVibes.slice(-2).map((v) => ({
    query: `${v} songs`,
    bucket: "picked" as const,
  }));

  const fallbackPickedQueries =
    artistQueries.length === 0 && genreQueries.length === 0
      ? [
          { query: "Hindi Indie hits", bucket: "picked" as const },
          { query: "Top Indie Acoustic songs", bucket: "picked" as const },
        ]
      : [];

  const sectionBlueprints = buildDynamicSectionBlueprints(
    {
      genres: preferredGenres,
      artists: preferredArtists,
      vibes: preferredVibes,
    },
    implicit
  );

  const sectionQueries = sectionBlueprints.flatMap((bp) =>
    bp.queries.map((query) => ({ query, bucket: bp.id }))
  );

  const discoveryQueries = buildDiscoveryQueries(
    {
      genres: preferredGenres,
      artists: preferredArtists,
      vibes: preferredVibes,
    },
    implicit
  ).map((query) => ({ query, bucket: "discovery" as const }));

  const allQueries = [
    ...artistQueries,
    ...genreQueries,
    ...vibeQueries,
    ...fallbackPickedQueries,
    ...sectionQueries,
    ...discoveryQueries,
  ];

  const seedIds = implicit.topSeedVideoIds.slice(0, 2);

  const [settled, relatedSettled] = await Promise.all([
    Promise.allSettled(
      allQueries.map(async (entry) => ({
        bucket: entry.bucket,
        query: entry.query,
        songs: (await searchYtm(entry.query, "songs")).songs,
      }))
    ),
    Promise.allSettled(seedIds.map((vid) => getRelatedTracks(vid, 10))),
  ]);

  const buckets: Record<string, RecommendationCandidate[]> = {
    picked: [],
    discovery: [],
  };
  for (const bp of sectionBlueprints) {
    buckets[bp.id] = [];
  }

  for (const outcome of settled) {
    if (outcome.status === "fulfilled") {
      const { bucket, query, songs } = outcome.value;
      if (!buckets[bucket]) buckets[bucket] = [];
      for (const song of songs.slice(0, 8)) {
        buckets[bucket].push({ ...song, queryHint: query });
      }
    }
  }

  for (const outcome of relatedSettled) {
    if (outcome.status === "fulfilled") {
      for (const song of outcome.value) {
        buckets.picked!.push({ ...song, relatedSeedScore: 4.0 });
        buckets.discovery!.push({ ...song, relatedSeedScore: 3.5 });
      }
    }
  }

  const explicitProfile = {
    genres: preferredGenres,
    artists: preferredArtists,
    vibes: preferredVibes,
  };
  const usedVideoIds = new Set<string>();
  const recentImpressionIds = new Set<string>(
    recentImpressionsCache.get(cacheKey) ?? []
  );

  const pickedForYou = scoreAndRankCandidates(
    buckets.picked ?? [],
    explicitProfile,
    implicit,
    {
      mode: "picked",
      limit: 14,
      maxPerArtist: 2,
      excludeVideoId,
      usedVideoIds,
      recentImpressionIds,
      jitter: forceRefresh,
    }
  );

  const dynamicSections: DynamicHomeSection[] = [];
  for (const bp of sectionBlueprints) {
    const ranked = scoreAndRankCandidates(
      [...(buckets[bp.id] ?? []), ...(buckets.picked ?? [])],
      explicitProfile,
      implicit,
      {
        mode: bp.mode,
        limit: 12,
        maxPerArtist: 2,
        excludeVideoId,
        usedVideoIds,
        jitter: forceRefresh,
        boostTokens: bp.boostTokens,
      }
    );
    if (ranked.length > 0) {
      dynamicSections.push({
        id: bp.id,
        title: bp.title,
        subtitle: bp.subtitle,
        tracks: ranked,
      });
    }
  }

  const beyondYourTaste = scoreAndRankCandidates(
    buckets.discovery ?? [],
    explicitProfile,
    implicit,
    {
      mode: "discovery",
      limit: 12,
      maxPerArtist: 1,
      excludeVideoId,
      usedVideoIds,
      jitter: forceRefresh,
    }
  );

  // Persist discovered artists separately in discoveryProfile (never into preferredArtists)
  if (
    userId &&
    mongoose.connection.readyState === 1 &&
    beyondYourTaste.length > 0
  ) {
    const discoveredArtists = Array.from(
      new Set(
        beyondYourTaste
          .map((s) => splitArtistNames(s.artist)[0] || s.artist)
          .filter(Boolean)
      )
    ).slice(0, 8);

    void User.findByIdAndUpdate(userId, {
      $set: {
        "discoveryProfile.suggestedArtists": discoveredArtists,
        "discoveryProfile.lastUpdatedAt": new Date(),
      },
    }).catch((err) => {
      console.warn("discoveryProfile update warning:", err);
    });
  }

  const data: PersonalizedHomeFeed = {
    pickedForYou,
    dynamicSections,
    beyondYourTaste,
    basedOn: {
      genres: preferredGenres,
      artists: preferredArtists,
      vibes: preferredVibes,
    },
  };

  if (
    pickedForYou.length > 0 ||
    dynamicSections.length > 0 ||
    beyondYourTaste.length > 0
  ) {
    const servedIds = [
      ...pickedForYou.map((s) => s.id),
      ...beyondYourTaste.map((s) => s.id),
    ].slice(0, 30);
    recentImpressionsCache.set(cacheKey, servedIds);

    feedCache.set(cacheKey, {
      signature,
      data,
      expiresAt: Date.now() + FEED_CACHE_TTL_MS,
    });
  }

  return data;
}
