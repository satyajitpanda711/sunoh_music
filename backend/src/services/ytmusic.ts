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
