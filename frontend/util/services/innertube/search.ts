import type {
  DynamicHomeSection,
  FeedTrack,
  PersonalizedFeedResponse,
  PlaylistDetailsResponse,
} from "../music-api";

const YTM_SEARCH_URL =
  "https://music.youtube.com/youtubei/v1/search?prettyPrint=false";
const YTM_BROWSE_URL =
  "https://music.youtube.com/youtubei/v1/browse?prettyPrint=false";
const YTM_SUGGESTIONS_URL =
  "https://music.youtube.com/youtubei/v1/music/get_search_suggestions?prettyPrint=false";

const WEB_REMIX_CONTEXT = {
  client: {
    clientName: "WEB_REMIX",
    clientVersion: "1.20250219.01.00",
    hl: "en",
    gl: "IN",
  },
};

const WEB_REMIX_HEADERS = {
  "Content-Type": "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Origin: "https://music.youtube.com",
  Referer: "https://music.youtube.com/",
};

// YouTube Music search filter params (same protobuf params used by YTM web)
const SEARCH_PARAMS = {
  songs: "EgWKAQIIAWoKEAMQBBAJEAoQBQ%3D%3D",
  artists: "EgWKAQIgAWoKEAMQBBAJEAoQBQ%3D%3D",
  albums: "EgWKAQIYAWoKEAMQBBAJEAoQBQ%3D%3D",
  playlists: "EgWKAQIoAWoKEAMQBBAJEAoQBQ%3D%3D",
};

function runsToText(runs: any): string {
  if (!Array.isArray(runs)) return "";
  return runs.map((r: any) => r?.text ?? "").join("").trim();
}

function pickBestThumb(thumbnails: any): string {
  if (!Array.isArray(thumbnails) || thumbnails.length === 0) return "";
  const best = thumbnails[thumbnails.length - 1];
  return typeof best?.url === "string" ? best.url : "";
}

function parseDurationSeconds(text: string): number {
  const parts = text.split(":").map((p) => parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0]! * 60 + parts[1]!;
  if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  return 0;
}

function parseSongRenderer(item: any): FeedTrack | null {
  const r = item?.musicResponsiveListItemRenderer;
  if (!r) return null;

  const videoId =
    r?.playlistItemData?.videoId ||
    r?.overlay?.musicItemThumbnailOverlayRenderer?.content
      ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint
      ?.videoId;
  if (typeof videoId !== "string" || !videoId) return null;

  const flexCols = Array.isArray(r.flexColumns) ? r.flexColumns : [];
  const title =
    runsToText(
      flexCols[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs
    ) || "Unknown Title";

  const subRuns =
    flexCols[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? [];
  const cleanTokens: string[] = [];
  let durationText = "";
  for (const run of subRuns) {
    const t = typeof run?.text === "string" ? run.text.trim() : "";
    if (!t || t === "•" || t === "·" || t === "," || t === "&") continue;
    if (/^(song|video|single|album|ep)$/i.test(t)) continue;
    if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(t)) {
      durationText = t;
      continue;
    }
    if (/^\d+(\.\d+)?[KMB]?\s*(views?|plays?)$/i.test(t)) continue;
    cleanTokens.push(t);
  }

  const artist = cleanTokens[0] || "Unknown Artist";
  const album = cleanTokens[1] || "";
  const thumbnail = pickBestThumb(
    r?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails
  );

  return {
    id: videoId,
    title,
    artist,
    album,
    thumbnail,
    duration: durationText ? parseDurationSeconds(durationText) : 0,
  };
}

function collectShelfItems(json: any): any[] {
  const tabs =
    json?.contents?.tabbedSearchResultsRenderer?.tabs ??
    json?.contents?.singleColumnBrowseResultsRenderer?.tabs ??
    [];
  const sections =
    tabs[0]?.tabRenderer?.content?.sectionListRenderer?.contents ?? [];
  const items: any[] = [];
  for (const sec of sections) {
    const shelfContents =
      sec?.musicShelfRenderer?.contents ??
      sec?.musicPlaylistShelfRenderer?.contents ??
      [];
    if (Array.isArray(shelfContents)) {
      items.push(...shelfContents);
    }
  }
  return items;
}

export async function phoneSearchYtmSongs(
  query: string,
  limit = 20
): Promise<FeedTrack[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const res = await fetch(YTM_SEARCH_URL, {
    method: "POST",
    headers: WEB_REMIX_HEADERS,
    body: JSON.stringify({
      context: WEB_REMIX_CONTEXT,
      query: trimmed,
      params: decodeURIComponent(SEARCH_PARAMS.songs),
    }),
  });
  if (!res.ok) return [];
  const json = await res.json();
  const items = collectShelfItems(json);
  return items
    .map(parseSongRenderer)
    .filter((x): x is FeedTrack => x !== null)
    .slice(0, limit);
}

export async function phoneSearchYtmAll(
  query: string,
  type: "songs" | "artists" | "albums" | "playlists" | "all"
): Promise<{
  songs: Array<{
    id: string;
    title: string;
    artist: string;
    album: string;
    duration: number;
    durationText: string;
    thumbnail: string;
    webpageUrl: string;
  }>;
  artists: Array<{
    id: string;
    name: string;
    subtitle: string;
    thumbnail: string;
  }>;
  collections: Array<{
    id: string;
    kind: "album" | "playlist";
    title: string;
    subtitle: string;
    year?: string;
    thumbnail: string;
  }>;
}> {
  const songs =
    type === "songs" || type === "all"
      ? (await phoneSearchYtmSongs(query, 25)).map((s) => ({
          ...s,
          durationText: "",
          webpageUrl: `https://music.youtube.com/watch?v=${s.id}`,
        }))
      : [];

  const artists: Array<{
    id: string;
    name: string;
    subtitle: string;
    thumbnail: string;
  }> = [];
  const collections: Array<{
    id: string;
    kind: "album" | "playlist";
    title: string;
    subtitle: string;
    year?: string;
    thumbnail: string;
  }> = [];

  if (type === "artists" || type === "all") {
    const res = await fetch(YTM_SEARCH_URL, {
      method: "POST",
      headers: WEB_REMIX_HEADERS,
      body: JSON.stringify({
        context: WEB_REMIX_CONTEXT,
        query: query.trim(),
        params: decodeURIComponent(SEARCH_PARAMS.artists),
      }),
    });
    if (res.ok) {
      const json = await res.json();
      for (const item of collectShelfItems(json)) {
        const r = item?.musicResponsiveListItemRenderer;
        const browseId = r?.navigationEndpoint?.browseEndpoint?.browseId;
        if (!browseId) continue;
        const flexCols = r?.flexColumns ?? [];
        artists.push({
          id: String(browseId),
          name:
            runsToText(
              flexCols[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs
            ) || "Artist",
          subtitle:
            runsToText(
              flexCols[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs
            ) || "Artist",
          thumbnail: pickBestThumb(
            r?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails
          ),
        });
      }
    }
  }

  if (type === "playlists" || type === "albums" || type === "all") {
    const targetKind = type === "albums" ? "albums" : "playlists";
    const res = await fetch(YTM_SEARCH_URL, {
      method: "POST",
      headers: WEB_REMIX_HEADERS,
      body: JSON.stringify({
        context: WEB_REMIX_CONTEXT,
        query: query.trim(),
        params: decodeURIComponent(SEARCH_PARAMS[targetKind]),
      }),
    });
    if (res.ok) {
      const json = await res.json();
      for (const item of collectShelfItems(json)) {
        const r = item?.musicResponsiveListItemRenderer;
        const browseId = r?.navigationEndpoint?.browseEndpoint?.browseId;
        if (!browseId) continue;
        const flexCols = r?.flexColumns ?? [];
        collections.push({
          id: String(browseId),
          kind: targetKind === "albums" ? "album" : "playlist",
          title:
            runsToText(
              flexCols[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs
            ) || "Playlist",
          subtitle: runsToText(
            flexCols[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs
          ),
          thumbnail: pickBestThumb(
            r?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails
          ),
        });
      }
    }
  }

  return { songs, artists, collections };
}

export async function phoneGetYtmSuggestions(input: string): Promise<string[]> {
  const trimmed = input.trim();
  if (!trimmed) return [];
  const res = await fetch(YTM_SUGGESTIONS_URL, {
    method: "POST",
    headers: WEB_REMIX_HEADERS,
    body: JSON.stringify({
      context: WEB_REMIX_CONTEXT,
      input: trimmed,
    }),
  });
  if (!res.ok) return [];
  const json = await res.json();
  const contents =
    json?.contents?.[0]?.searchSuggestionsSectionRenderer?.contents ?? [];
  return contents
    .map((c: any) =>
      runsToText(c?.searchSuggestionRenderer?.suggestion?.runs)
    )
    .filter(Boolean);
}

export async function phoneGetPlaylistDetails(
  playlistId: string
): Promise<PlaylistDetailsResponse | null> {
  const cleanId = playlistId.trim();
  if (!cleanId) return null;
  const browseId = cleanId.startsWith("VL") ? cleanId : `VL${cleanId}`;
  const res = await fetch(YTM_BROWSE_URL, {
    method: "POST",
    headers: WEB_REMIX_HEADERS,
    body: JSON.stringify({
      context: WEB_REMIX_CONTEXT,
      browseId,
    }),
  });
  if (!res.ok) return null;
  const json = await res.json();
  const header =
    json?.header?.musicResponsiveHeaderRenderer ??
    json?.header?.musicDetailHeaderRenderer ??
    {};
  const title = runsToText(header?.title?.runs) || "Playlist";
  const subtitle = runsToText(header?.subtitle?.runs) || "";
  const thumbnail = pickBestThumb(
    header?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails
  );
  const tracks = collectShelfItems(json)
    .map(parseSongRenderer)
    .filter((x): x is FeedTrack => x !== null);

  return {
    id: cleanId,
    title,
    subtitle,
    thumbnail: thumbnail || tracks[0]?.thumbnail || "",
    trackCount: tracks.length,
    tracks,
  };
}

const COUNTRY_NAMES: Record<string, string> = {
  IN: "India",
  US: "United States",
  KR: "South Korea",
  GB: "United Kingdom",
  JP: "Japan",
  CA: "Canada",
  AU: "Australia",
  PK: "Pakistan",
};

export async function phoneGetRegionalCharts(country = "IN"): Promise<{
  country: string;
  countryName: string;
  results: FeedTrack[];
}> {
  const code = (country || "IN").toUpperCase();
  const countryName = COUNTRY_NAMES[code] ?? code;
  const tracks = await phoneSearchYtmSongs(`Top 10 ${countryName} songs`, 10);
  return { country: code, countryName, results: tracks };
}

export async function phoneBuildPersonalizedHomeFeed(params: {
  artists: string[];
  genres: string[];
  vibes: string[];
  excludeVideoId?: string;
}): Promise<PersonalizedFeedResponse> {
  const { artists, genres, vibes, excludeVideoId } = params;
  const pickedQueries = [
    ...artists.slice(0, 4).map((a) => `${a} songs`),
    ...genres.slice(0, 2).map((g) => `${g} songs`),
  ];
  if (pickedQueries.length === 0) {
    pickedQueries.push("Hindi Indie hits", "Acoustic Indie songs");
  }

  const pickedSettled = await Promise.allSettled(
    pickedQueries.map((q) => phoneSearchYtmSongs(q, 5))
  );
  const seen = new Set<string>(excludeVideoId ? [excludeVideoId] : []);
  const pickedForYou: FeedTrack[] = [];

  for (const outcome of pickedSettled) {
    if (outcome.status === "fulfilled") {
      for (const s of outcome.value) {
        if (seen.has(s.id)) continue;
        seen.add(s.id);
        pickedForYou.push(s);
        if (pickedForYou.length >= 14) break;
      }
    }
  }

  const dynamicBlueprints = genres.slice(0, 3).map((g, idx) => ({
    id: `phone-${idx}-${g.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    title: g,
    subtitle: `Curated from your ${g} taste`,
    query: `${g} hits`,
  }));

  const dynamicSettled = await Promise.allSettled(
    dynamicBlueprints.map(async (bp) => ({
      ...bp,
      tracks: (await phoneSearchYtmSongs(bp.query, 10)).filter((t) => {
        if (seen.has(t.id)) return false;
        seen.add(t.id);
        return true;
      }),
    }))
  );

  const dynamicSections: DynamicHomeSection[] = [];
  for (const outcome of dynamicSettled) {
    if (outcome.status === "fulfilled" && outcome.value.tracks.length > 0) {
      dynamicSections.push({
        id: outcome.value.id,
        title: outcome.value.title,
        subtitle: outcome.value.subtitle,
        tracks: outcome.value.tracks,
      });
    }
  }

  const discoveryTracks = await phoneSearchYtmSongs(
    `${vibes[0] || genres[0] || "indie"} acoustic discovery`,
    12
  );
  const beyondYourTaste = discoveryTracks.filter((t) => !seen.has(t.id));

  return {
    pickedForYou,
    dynamicSections,
    beyondYourTaste,
    basedOn: { genres, artists, vibes },
  };
}
