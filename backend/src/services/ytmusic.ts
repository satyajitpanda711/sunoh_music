import { Innertube } from "youtubei.js";

export interface YtmSongResult {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  durationText: string;
  thumbnail: string;
  webpageUrl: string;
}

export interface YtmArtistResult {
  id: string;
  name: string;
  subtitle: string;
  thumbnail: string;
}

export interface YtmCollectionResult {
  id: string;
  kind: "album" | "playlist";
  title: string;
  subtitle: string;
  year?: string;
  thumbnail: string;
}

export type YtmSearchType = "songs" | "artists" | "albums" | "playlists" | "all";

export const COUNTRY_NAMES: Record<string, string> = {
  IN: "India",
  US: "United States",
  KR: "South Korea",
  GB: "United Kingdom",
  JP: "Japan",
  CA: "Canada",
  AU: "Australia",
  PK: "Pakistan",
};

let clientPromise: Promise<Innertube> | null = null;
const regionClientPromises = new Map<string, Promise<Innertube>>();

function getClient(): Promise<Innertube> {
  if (!clientPromise) {
    clientPromise = Innertube.create({ retrieve_player: false }).catch(
      (err) => {
        clientPromise = null;
        throw err;
      }
    );
  }
  return clientPromise;
}

function getRegionClient(countryCode = "IN"): Promise<Innertube> {
  const code = (countryCode || "IN").toUpperCase();
  let p = regionClientPromises.get(code);
  if (!p) {
    p = Innertube.create({ retrieve_player: false, location: code }).catch(
      (err) => {
        regionClientPromises.delete(code);
        throw err;
      }
    );
    regionClientPromises.set(code, p);
  }
  return p;
}

function upscaleThumbnail(rawUrl?: string): string {
  if (!rawUrl) return "";
  return rawUrl.replace(/=w\d+-h\d+/, "=w544-h544");
}

function pickThumbnail(item: any): string {
  const contents = item?.thumbnail?.contents;
  if (!Array.isArray(contents) || contents.length === 0) return "";
  return upscaleThumbnail(contents[0]?.url);
}

/**
 * Fetch live YouTube Music autocomplete suggestions for a partial query.
 */
export async function getYtmSuggestions(query: string): Promise<string[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const yt = await getClient();
  const sections = await yt.music.getSearchSuggestions(trimmed);
  const suggestions: string[] = [];
  const seen = new Set<string>();

  for (const section of sections ?? []) {
    const items = (section as any)?.contents;
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      const text = item?.suggestion?.text;
      if (typeof text === "string" && text.trim() && !seen.has(text)) {
        seen.add(text);
        suggestions.push(text.trim());
      }
    }
  }

  return suggestions.slice(0, 8);
}

function extractArtistFromRuns(runs: any): string {
  if (!Array.isArray(runs)) return "";
  const candidates: string[] = [];
  for (const run of runs) {
    const text = typeof run?.text === "string" ? run.text.trim() : "";
    if (!text) continue;
    if (
      text === "•" ||
      text === "·" ||
      text === "," ||
      text === "&" ||
      /^(song|video|single|album|ep)$/i.test(text) ||
      /^\d{1,2}:\d{2}(:\d{2})?$/.test(text) ||
      /^\d+(\.\d+)?[KMB]?\s*(views?|plays?|subscribers?)$/i.test(text)
    ) {
      continue;
    }
    if (run?.endpoint?.payload?.browseId || run?.navigationEndpoint || candidates.length === 0) {
      candidates.push(text);
    }
  }
  return candidates.join(", ");
}

function mapSong(item: any): YtmSongResult | null {
  if (!item?.id) return null;
  const artistsArr = Array.isArray(item.artists)
    ? item.artists.map((a: any) => a?.name).filter(Boolean)
    : [];
  const authorsArr = Array.isArray(item.authors)
    ? item.authors.map((a: any) => a?.name).filter(Boolean)
    : [];

  let artist =
    artistsArr.join(", ") ||
    authorsArr.join(", ") ||
    (typeof item?.author?.name === "string" ? item.author.name.trim() : "") ||
    (typeof item?.author === "string" ? item.author.trim() : "") ||
    extractArtistFromRuns(item?.flex_columns?.[1]?.title?.runs) ||
    extractArtistFromRuns(item?.subtitle?.runs) ||
    "";

  const rawTitle = String(item.title ?? "Unknown Title").trim();
  if (!artist && rawTitle.includes(" - ")) {
    const [left] = rawTitle.split(" - ");
    if (left && left.trim().length > 1 && left.trim().length < 50) {
      artist = left.trim();
    }
  }
  if (!artist) {
    artist = "Unknown Artist";
  }

  return {
    id: String(item.id),
    title: rawTitle,
    artist,
    album: String(item.album?.name ?? ""),
    duration: Number(item.duration?.seconds ?? 0),
    durationText: String(item.duration?.text ?? ""),
    thumbnail: pickThumbnail(item),
    webpageUrl: `https://music.youtube.com/watch?v=${item.id}`,
  };
}

function mapArtist(item: any): YtmArtistResult | null {
  if (!item?.id) return null;
  return {
    id: String(item.id),
    name: String(item.name ?? item.title ?? "Unknown Artist"),
    subtitle: String(item.subscribers ?? item.subtitle?.text ?? "Artist"),
    thumbnail: pickThumbnail(item),
  };
}

function mapCollection(
  item: any,
  kind: "album" | "playlist"
): YtmCollectionResult | null {
  if (!item?.id) return null;
  const authorName =
    item?.author?.name ||
    (Array.isArray(item?.authors)
      ? item.authors.map((a: any) => a?.name).filter(Boolean).join(", ")
      : "");

  const result: YtmCollectionResult = {
    id: String(item.id),
    kind,
    title: String(item.title ?? "Untitled"),
    subtitle: authorName || String(item.subtitle?.text ?? ""),
    thumbnail: pickThumbnail(item),
  };
  if (item?.year) result.year = String(item.year);
  return result;
}

/**
 * Search YouTube Music for songs, artists, albums, or playlists.
 */
export async function searchYtm(
  query: string,
  type: YtmSearchType = "all"
): Promise<{
  songs: YtmSongResult[];
  artists: YtmArtistResult[];
  collections: YtmCollectionResult[];
}> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { songs: [], artists: [], collections: [] };
  }

  const yt = await getClient();

  if (type === "songs") {
    const res = await yt.music.search(trimmed, { type: "song" });
    const songs = (res.songs?.contents ?? [])
      .map(mapSong)
      .filter((x): x is YtmSongResult => x !== null);
    return { songs, artists: [], collections: [] };
  }

  if (type === "artists") {
    const res = await yt.music.search(trimmed, { type: "artist" });
    const artists = (res.artists?.contents ?? [])
      .map(mapArtist)
      .filter((x): x is YtmArtistResult => x !== null);
    return { songs: [], artists, collections: [] };
  }

  if (type === "albums") {
    const res = await yt.music.search(trimmed, { type: "album" });
    const collections = (res.albums?.contents ?? [])
      .map((item) => mapCollection(item, "album"))
      .filter((x): x is YtmCollectionResult => x !== null);
    return { songs: [], artists: [], collections };
  }

  if (type === "playlists") {
    const res = await yt.music.search(trimmed, { type: "playlist" });
    const collections = (res.playlists?.contents ?? [])
      .map((item) => mapCollection(item, "playlist"))
      .filter((x): x is YtmCollectionResult => x !== null);
    return { songs: [], artists: [], collections };
  }

  // "all" — fetch songs, artists, albums, playlists in parallel
  const [songRes, artistRes, albumRes, playlistRes] = await Promise.all([
    yt.music.search(trimmed, { type: "song" }),
    yt.music.search(trimmed, { type: "artist" }),
    yt.music.search(trimmed, { type: "album" }),
    yt.music.search(trimmed, { type: "playlist" }),
  ]);

  const songs = (songRes.songs?.contents ?? [])
    .map(mapSong)
    .filter((x): x is YtmSongResult => x !== null);
  const artists = (artistRes.artists?.contents ?? [])
    .map(mapArtist)
    .filter((x): x is YtmArtistResult => x !== null);
  const albums = (albumRes.albums?.contents ?? [])
    .map((item) => mapCollection(item, "album"))
    .filter((x): x is YtmCollectionResult => x !== null);
  const playlists = (playlistRes.playlists?.contents ?? [])
    .map((item) => mapCollection(item, "playlist"))
    .filter((x): x is YtmCollectionResult => x !== null);

  return {
    songs,
    artists,
    collections: [...albums, ...playlists],
  };
}

export interface YtmPlaylistDetails {
  id: string;
  title: string;
  subtitle: string;
  thumbnail: string;
  trackCount: number;
  tracks: YtmSongResult[];
}

export async function getYtmPlaylist(
  playlistId: string
): Promise<YtmPlaylistDetails> {
  const yt = await getClient();
  const cleanId = playlistId.trim();
  const pl = await yt.music.getPlaylist(cleanId);
  const header: any = pl.header ?? {};

  const title = String(
    header?.title?.text ?? header?.title ?? "Playlist"
  ).trim();
  const subtitle = String(
    header?.subtitle?.text ??
      header?.strapline_text_one?.text ??
      header?.second_subtitle?.text ??
      ""
  ).trim();
  const thumbnail = pickThumbnail(header);

  const rawItems: any[] = Array.isArray((pl as any).items)
    ? (pl as any).items
    : Array.isArray((pl as any).contents)
      ? (pl as any).contents
      : [];

  const tracks = rawItems
    .map(mapSong)
    .filter((x): x is YtmSongResult => x !== null);

  return {
    id: cleanId,
    title,
    subtitle,
    thumbnail: thumbnail || tracks[0]?.thumbnail || "",
    trackCount: tracks.length,
    tracks,
  };
}

export interface YtmArtistDetails {
  id: string;
  name: string;
  thumbnail: string;
  subscribers: string;
  description: string;
  topSongs: YtmSongResult[];
  albums: YtmCollectionResult[];
  singles: YtmCollectionResult[];
  similarArtists: YtmArtistResult[];
}

export async function getYtmArtistDetails(params: {
  artistId?: string;
  name?: string;
}): Promise<YtmArtistDetails> {
  const yt = await getClient();
  let targetId = (params.artistId || "").trim();
  const fallbackName = (params.name || "").trim();

  if (!targetId && fallbackName) {
    // Take first artist if comma-separated collaborations exist
    const primaryName = fallbackName.split(/,|&|feat\.|ft\./i)[0]?.trim() || fallbackName;
    const searchRes = await searchYtm(primaryName, "artists");
    targetId = searchRes.artists[0]?.id || "";
  }

  if (!targetId) {
    throw new Error("Artist not found");
  }

  const artistPage: any = await yt.music.getArtist(targetId);
  const header: any = artistPage?.header ?? {};

  const name = String(
    header?.title?.text ?? header?.title ?? fallbackName ?? "Unknown Artist"
  ).trim();
  const thumbnail = pickThumbnail(header);
  const subscribers = String(
    header?.subscription_button?.subscriber_count_text?.text ??
      header?.subscribers?.text ??
      header?.subtitle?.text ??
      ""
  ).trim();
  const description = String(
    header?.description?.text ?? artistPage?.description ?? ""
  ).trim();

  const sections: any[] = Array.isArray(artistPage?.sections)
    ? artistPage.sections
    : [];

  let topSongs: YtmSongResult[] = [];
  let albums: YtmCollectionResult[] = [];
  let singles: YtmCollectionResult[] = [];
  let similarArtists: YtmArtistResult[] = [];

  for (const sec of sections) {
    const secTitle = String(
      sec?.header?.title?.text ?? sec?.title?.text ?? sec?.title ?? ""
    ).toLowerCase();
    const contents: any[] = Array.isArray(sec?.contents) ? sec.contents : [];
    if (contents.length === 0) continue;

    if (secTitle.includes("song") || secTitle.includes("top")) {
      const mapped = contents
        .map(mapSong)
        .filter((x): x is YtmSongResult => x !== null)
        .map((s) => ({
          ...s,
          artist: s.artist && s.artist !== "Unknown Artist" ? s.artist : name,
        }));
      if (mapped.length > 0 && topSongs.length === 0) {
        topSongs = mapped.slice(0, 15);
      }
    } else if (secTitle.includes("album")) {
      const mapped = contents
        .map((item) => mapCollection(item, "album"))
        .filter((x): x is YtmCollectionResult => x !== null);
      if (mapped.length > 0) albums = mapped.slice(0, 12);
    } else if (secTitle.includes("single") || secTitle.includes("ep")) {
      const mapped = contents
        .map((item) => mapCollection(item, "album"))
        .filter((x): x is YtmCollectionResult => x !== null);
      if (mapped.length > 0) singles = mapped.slice(0, 12);
    } else if (secTitle.includes("fan") || secTitle.includes("similar")) {
      const mapped = contents
        .map(mapArtist)
        .filter((x): x is YtmArtistResult => x !== null);
      if (mapped.length > 0) similarArtists = mapped.slice(0, 12);
    }
  }

  // Fallback if YouTube Music didn't expose a Songs shelf
  if (topSongs.length === 0 && name) {
    const songSearch = await searchYtm(name, "songs");
    topSongs = songSearch.songs.slice(0, 12);
  }

  return {
    id: targetId,
    name,
    thumbnail: thumbnail || topSongs[0]?.thumbnail || "",
    subscribers,
    description,
    topSongs,
    albums,
    singles,
    similarArtists,
  };
}

export async function getCountryTopCharts(countryCode = "IN"): Promise<{
  country: string;
  countryName: string;
  results: YtmSongResult[];
}> {
  const code = (countryCode || "IN").toUpperCase();
  const countryName = COUNTRY_NAMES[code] ?? code;
  const yt = await getRegionClient(code);

  // 1. Prefer the official Top 100 Songs playlist for the user's country
  try {
    const plSearch = await yt.music.search(`Top 100 Songs ${countryName}`, {
      type: "playlist",
    });
    const firstChartPl = (plSearch.playlists?.contents ?? []).find(
      (p: any) => p?.id
    );
    if (firstChartPl?.id) {
      const pl = await getYtmPlaylist(String(firstChartPl.id));
      if (pl.tracks.length >= 5) {
        return { country: code, countryName, results: pl.tracks.slice(0, 10) };
      }
    }
  } catch (err) {
    console.warn(`Playlist chart lookup fallback for ${code}:`, err);
  }

  // 2. Fallback to YouTube Music Explore Trending/Charts shelf
  try {
    const explore = await yt.music.getExplore();
    for (const section of explore.sections ?? []) {
      const heading = String((section as any)?.header?.title?.text ?? "");
      if (!/trending|top\s*songs|charts/i.test(heading)) continue;
      const items: any[] = (section as any)?.contents ?? [];
      const mapped = items
        .map(mapSong)
        .filter((x): x is YtmSongResult => x !== null);
      if (mapped.length >= 5) {
        return { country: code, countryName, results: mapped.slice(0, 10) };
      }
    }
  } catch (err) {
    console.warn(`Explore chart lookup fallback for ${code}:`, err);
  }

  const songSearch = await yt.music.search(`Top 10 ${countryName} Songs`, {
    type: "song",
  });
  const songs = (songSearch.songs?.contents ?? [])
    .map(mapSong)
    .filter((x): x is YtmSongResult => x !== null)
    .slice(0, 10);

  return { country: code, countryName, results: songs };
}

/**
 * Fetches related / up-next tracks for a seed videoId using YouTube Music's
 * own song-similarity graph (`getUpNext`).
 */
export async function getRelatedTracks(
  videoId: string,
  limit = 10
): Promise<YtmSongResult[]> {
  const cleanId = videoId.trim();
  if (!cleanId) return [];

  const yt = await getClient();
  const panel = await yt.music.getUpNext(cleanId, true);
  const rawContents: any[] = Array.isArray(panel?.contents)
    ? panel.contents
    : [];

  const results: YtmSongResult[] = [];
  const seen = new Set<string>([cleanId]);

  for (const entry of rawContents) {
    const node = entry?.video_id ? entry : entry?.counterpart?.[0] ?? entry;
    const vid = typeof node?.video_id === "string" ? node.video_id.trim() : "";
    if (!vid || seen.has(vid)) continue;
    seen.add(vid);

    const artistsArr = Array.isArray(node?.artists)
      ? node.artists.map((a: any) => a?.name).filter(Boolean)
      : [];
    const artist =
      artistsArr.join(", ") ||
      (typeof node?.author === "string" && node.author.trim()) ||
      "Unknown Artist";

    const title = String(
      node?.title?.text ?? node?.title ?? "Unknown Title"
    ).trim();

    results.push({
      id: vid,
      title,
      artist,
      album: String(node?.album?.name ?? ""),
      duration: Number(node?.duration?.seconds ?? 0),
      durationText: String(node?.duration?.text ?? ""),
      thumbnail: pickThumbnail(node),
      webpageUrl: `https://music.youtube.com/watch?v=${vid}`,
    });

    if (results.length >= limit) break;
  }

  return results;
}

let playerClientPromise: Promise<Innertube> | null = null;

function getPlayerClient(): Promise<Innertube> {
  if (!playerClientPromise) {
    playerClientPromise = Innertube.create({ retrieve_player: true }).catch(
      (err) => {
        playerClientPromise = null;
        throw err;
      }
    );
  }
  return playerClientPromise;
}

/**
 * Fallback audio stream resolver using youtubei.js (ANDROID / IOS / WEB clients)
 * when yt-dlp fails.
 */
export async function getYtmAudioStream(videoId: string): Promise<string> {
  const cleanId = videoId.trim();
  if (!cleanId) return "";

  const yt = await getPlayerClient();
  const clients: Array<"ANDROID" | "IOS" | "WEB"> = ["ANDROID", "IOS", "WEB"];

  for (const client of clients) {
    try {
      const info = await yt.getBasicInfo(cleanId, { client });
      const format = info.chooseFormat({
        type: "audio",
        quality: "best",
      });
      const url = format?.url
        ? format.url
        : format
          ? await format.decipher(yt.session.player)
          : "";
      if (url && url.startsWith("http")) {
        console.log(`[youtubei.js] Resolved stream via ${client} for ${cleanId}`);
        return url;
      }
    } catch (err) {
      console.warn(
        `[youtubei.js] ${client} stream fallback failed for ${cleanId}:`,
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  return "";
}

export type YtmStreamTestClient = "VISIONOS" | "ANDROID_VR" | "IOS" | "ANDROID" | "WEB";

export interface YtmStreamAttempt {
  client: YtmStreamTestClient;
  ok: boolean;
  itag?: number;
  mimeType?: string;
  bitrate?: number;
  contentLength?: number;
  audioUrl?: string;
  urlClientParam?: string | null;
  httpProbe?: {
    openGetStatus: number | null;
    range0Status: number | null;
    chunkStatus: number | null;
  };
  error?: string;
  elapsedMs: number;
}

export interface YtmStreamTestResult {
  videoId: string;
  resolvedClient: YtmStreamTestClient | null;
  audioUrl: string | null;
  mimeType: string | null;
  itag: number | null;
  bitrate: number | null;
  contentLength: number | null;
  httpProbe: {
    openGetStatus: number | null;
    range0Status: number | null;
    chunkStatus: number | null;
  } | null;
  elapsedMs: number;
  attempts: YtmStreamAttempt[];
}

const DIRECT_CLIENTS: Record<
  "VISIONOS" | "ANDROID_VR",
  { clientName: string; clientVersion: string; userAgent: string; osName: string; osVersion: string }
> = {
  VISIONOS: {
    clientName: "VISIONOS",
    clientVersion: "0.1",
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
    osName: "visionOS",
    osVersion: "1.0",
  },
  ANDROID_VR: {
    clientName: "ANDROID_VR",
    clientVersion: "1.60.19",
    userAgent: "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
    osName: "Android",
    osVersion: "12L",
  },
};

async function tryDirectInnerTube(
  videoId: string,
  client: "VISIONOS" | "ANDROID_VR"
): Promise<YtmStreamAttempt> {
  const t0 = Date.now();
  const cfg = DIRECT_CLIENTS[client];
  try {
    const res = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": cfg.userAgent,
      },
      body: JSON.stringify({
        videoId,
        context: {
          client: {
            clientName: cfg.clientName,
            clientVersion: cfg.clientVersion,
            osName: cfg.osName,
            osVersion: cfg.osVersion,
            hl: "en",
            gl: "US",
          },
        },
        contentCheckOk: true,
        racyCheckOk: true,
      }),
    });
    const data = (await res.json()) as {
      playabilityStatus?: { status?: string; reason?: string };
      streamingData?: {
        adaptiveFormats?: Array<{
          itag?: number;
          url?: string;
          mimeType?: string;
          bitrate?: number;
          contentLength?: string;
        }>;
      };
    };
    const formats = (data.streamingData?.adaptiveFormats ?? []).filter(
      (f) => f.url && f.mimeType?.startsWith("audio/")
    );
    formats.sort((a, b) => {
      if (a.itag === 140) return -1;
      if (b.itag === 140) return 1;
      return (b.bitrate ?? 0) - (a.bitrate ?? 0);
    });
    const best = formats[0];
    if (!best?.url) {
      return {
        client,
        ok: false,
        error: data.playabilityStatus?.reason || data.playabilityStatus?.status || "No audio format URL returned",
        elapsedMs: Date.now() - t0,
      };
    }
    const urlClientParam = (() => {
      try { return new URL(best.url).searchParams.get("c"); } catch { return null; }
    })();
    const clen = best.contentLength ? Number(best.contentLength) : undefined;
    const httpProbe = await probeStreamUrl(best.url);
    return {
      client,
      ok: true,
      ...(best.itag !== undefined ? { itag: best.itag } : {}),
      ...(best.mimeType ? { mimeType: best.mimeType } : {}),
      ...(best.bitrate !== undefined ? { bitrate: best.bitrate } : {}),
      ...(clen && Number.isFinite(clen) ? { contentLength: clen } : {}),
      audioUrl: best.url,
      urlClientParam,
      httpProbe,
      elapsedMs: Date.now() - t0,
    };
  } catch (err) {
    return {
      client,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      elapsedMs: Date.now() - t0,
    };
  }
}

async function probeStreamUrl(url: string): Promise<{
  openGetStatus: number | null;
  range0Status: number | null;
  chunkStatus: number | null;
}> {
  const probeOne = async (headers?: Record<string, string>) => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(url, {
        ...(headers ? { headers } : {}),
        signal: controller.signal,
      });
      clearTimeout(timer);
      void res.body?.cancel();
      return res.status;
    } catch {
      return null;
    }
  };

  const [openGetStatus, range0Status, chunkStatus] = await Promise.all([
    probeOne(),
    probeOne({ Range: "bytes=0-" }),
    probeOne({ Range: "bytes=0-65535" }),
  ]);

  return { openGetStatus, range0Status, chunkStatus };
}

/**
 * Diagnostic stream resolver using youtubei.js / InnerTube without yt-dlp.
 * Tests VISIONOS / ANDROID_VR / IOS / ANDROID / WEB clients and probes for 200/206/403.
 */
export async function testYtmAudioStream(
  videoId: string,
  preferredClient?: YtmStreamTestClient
): Promise<YtmStreamTestResult> {
  const cleanId = videoId.trim();
  const startedAt = Date.now();
  const yt = await getPlayerClient();
  const clients: YtmStreamTestClient[] = preferredClient
    ? [preferredClient]
    : ["VISIONOS", "ANDROID_VR", "IOS", "ANDROID", "WEB"];

  const attempts: YtmStreamAttempt[] = [];
  let winner: YtmStreamAttempt | null = null;

  for (const client of clients) {
    if (client === "VISIONOS" || client === "ANDROID_VR") {
      const attempt = await tryDirectInnerTube(cleanId, client);
      attempts.push(attempt);
      if (attempt.ok && !winner) {
        winner = attempt;
      }
      continue;
    }

    const t0 = Date.now();
    try {
      const info = await yt.getBasicInfo(cleanId, { client });
      const format = info.chooseFormat({
        type: "audio",
        quality: "best",
      });
      const url = format?.url
        ? format.url
        : format
          ? await format.decipher(yt.session.player)
          : "";

      if (url && url.startsWith("http")) {
        let urlClientParam: string | null = null;
        let clen: number | undefined = format?.content_length
          ? Number(format.content_length)
          : undefined;
        try {
          const parsed = new URL(url);
          urlClientParam = parsed.searchParams.get("c");
          if (!clen) {
            const clenParam = parsed.searchParams.get("clen");
            if (clenParam) clen = Number(clenParam);
          }
        } catch {
          // ignore invalid URL parse
        }
        const httpProbe = await probeStreamUrl(url);
        const attempt: YtmStreamAttempt = {
          client,
          ok: true,
          itag: format?.itag,
          mimeType: format?.mime_type,
          bitrate: format?.bitrate,
          ...(clen && Number.isFinite(clen) ? { contentLength: clen } : {}),
          audioUrl: url,
          urlClientParam,
          httpProbe,
          elapsedMs: Date.now() - t0,
        };
        attempts.push(attempt);
        if (!winner) {
          winner = attempt;
        }
      } else {
        attempts.push({
          client,
          ok: false,
          error: "No audio format URL returned",
          elapsedMs: Date.now() - t0,
        });
      }
    } catch (err) {
      attempts.push({
        client,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        elapsedMs: Date.now() - t0,
      });
    }
  }

  return {
    videoId: cleanId,
    resolvedClient: winner?.client ?? null,
    audioUrl: winner?.audioUrl ?? null,
    mimeType: winner?.mimeType ?? null,
    itag: winner?.itag ?? null,
    bitrate: winner?.bitrate ?? null,
    contentLength: winner?.contentLength ?? null,
    httpProbe: winner?.httpProbe ?? null,
    elapsedMs: Date.now() - startedAt,
    attempts,
  };
}
