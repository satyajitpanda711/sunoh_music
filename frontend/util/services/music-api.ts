import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { useAuthStore, type AuthUser } from '../../store/auth-store';

const debuggerHost = Constants.expoConfig?.hostUri?.split(':')[0];
const envApiUrl = process.env.EXPO_PUBLIC_API_URL;
const fallbackHost = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';
const resolvedHost =
  !debuggerHost || debuggerHost === 'localhost' || debuggerHost === '127.0.0.1'
    ? fallbackHost
    : debuggerHost;
const API_ROOT = (envApiUrl || `http://${resolvedHost}:5000`).replace(/\/+$/, "");
export const API_URL = `${API_ROOT}/api/v1`;

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = useAuthStore.getState().token;
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

export async function loginUser(
  identifier: string,
  password: string
): Promise<{ token: string; user: AuthUser }> {
  const response = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  const data = await response.json();
  if (!response.ok || !data?.token) {
    throw new Error(data?.error || 'Login failed');
  }
  return data;
}

export async function registerUser(
  username: string,
  email: string,
  password: string,
  displayName?: string,
  preferredGenres?: string[],
  preferredArtists?: string[],
  preferredVibes?: string[],
  country = "IN"
): Promise<{ token: string; user: AuthUser }> {
  const response = await fetch(`${API_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username,
      email,
      password,
      displayName,
      country,
      preferredGenres: preferredGenres ?? [],
      preferredArtists: preferredArtists ?? [],
      preferredVibes: preferredVibes ?? [],
    }),
  });
  const data = await response.json();
  if (!response.ok || !data?.token) {
    throw new Error(data?.error || 'Registration failed');
  }
  return data;
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  try {
    const response = await fetch(`${API_URL}/auth/me`, {
      headers: { ...authHeaders() },
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data?.user ?? null;
  } catch {
    return null;
  }
}

export async function updatePreferences(
  preferredGenres?: string[],
  preferredArtists?: string[],
  preferredVibes?: string[],
  extra?: {
    displayName?: string;
    country?: string;
    preferences?: {
      audioQuality?: "low" | "medium" | "high";
      crossfadeSeconds?: number;
      explicitContent?: boolean;
    };
  }
): Promise<{ user: AuthUser }> {
  const body: Record<string, unknown> = {};
  if (preferredGenres !== undefined) body.preferredGenres = preferredGenres;
  if (preferredArtists !== undefined) body.preferredArtists = preferredArtists;
  if (preferredVibes !== undefined) body.preferredVibes = preferredVibes;
  if (extra?.displayName !== undefined) body.displayName = extra.displayName;
  if (extra?.country !== undefined) body.country = extra.country;
  if (extra?.preferences !== undefined) body.preferences = extra.preferences;

  const response = await fetch(`${API_URL}/auth/preferences`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok || !data?.user) {
    throw new Error(data?.error || 'Failed to update preferences');
  }
  return data;
}

export async function searchSongs(query: string) {
  const response = await fetch(
    `${API_URL}/music/search?q=${encodeURIComponent(query)}`
  );

  if (!response.ok) {
    throw new Error("Failed to search songs");
  }

  const data = await response.json();
  if (!data.results) {
    throw new Error("No results found for query: " + query);
  }

  return data.results;
}

export async function getSongUrl(
  videoId: string,
  forceRefresh = false
): Promise<{ audioUrl: string; headers: Record<string, string> }> {
  const cleanId = videoId.trim();
  const query = forceRefresh ? '?refresh=1' : '';
  const response = await fetch(
    `${API_URL}/music/stream/${encodeURIComponent(cleanId)}${query}`,
    { headers: authHeaders() }
  );

  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.audioUrl) {
    throw new Error(data?.error || 'Failed to load audio stream');
  }

  return {
    audioUrl: data.audioUrl,
    headers: data.headers ?? {},
  };
}

export async function recordPlayStart(payload: {
  source: 'streaming' | 'local';
  videoId?: string;
  localTitle?: string;
  localArtist?: string;
  title?: string;
  artist?: string;
  album?: string;
  artworkUrl?: string;
  duration?: number;
  playbackContext?: 'search' | 'home' | 'playlist' | 'radio' | 'library' | 'unknown';
}): Promise<string | null> {
  try {
    const response = await fetch(`${API_URL}/music/history`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    if (!response.ok) return null;
    const data = await response.json();
    return typeof data?.historyId === 'string' ? data.historyId : null;
  } catch {
    return null;
  }
}

export async function updatePlayProgress(
  historyId: string,
  playbackDuration: number,
  completedPercentage: number
): Promise<void> {
  try {
    await fetch(`${API_URL}/music/history/${encodeURIComponent(historyId)}`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ playbackDuration, completedPercentage }),
    });
  } catch {
    // Non-blocking telemetry
  }
}

export async function getRecentSongs(limit = 10) {
  try {
    const response = await fetch(`${API_URL}/music/recent?limit=${limit}`, {
      headers: authHeaders(),
    });
    if (!response.ok) return [];
    const data = await response.json();
    return Array.isArray(data?.results) ? data.results : [];
  } catch {
    return [];
  }
}

export interface RecentPlaylistItem {
  playlistId: string;
  title: string;
  subtitle?: string;
  thumbnail?: string;
  playedAt?: string;
}

export async function getRecentFeed(limit = 10): Promise<{
  songs: FeedTrack[];
  playlists: RecentPlaylistItem[];
}> {
  try {
    const response = await fetch(`${API_URL}/music/recent?limit=${limit}`, {
      headers: { ...authHeaders() },
    });
    if (!response.ok) return { songs: [], playlists: [] };
    const data = await response.json();
    return {
      songs: Array.isArray(data?.results) ? data.results : [],
      playlists: Array.isArray(data?.playlists) ? data.playlists : [],
    };
  } catch {
    return { songs: [], playlists: [] };
  }
}

export async function getIndiaTop10() {
  try {
    const response = await fetch(`${API_URL}/music/top-india`, {
      headers: { ...authHeaders() },
    });
    if (!response.ok) return [];
    const data = await response.json();
    return Array.isArray(data?.results) ? data.results : [];
  } catch {
    return [];
  }
}

export async function getRegionalCharts(country?: string): Promise<{
  country: string;
  countryName: string;
  results: FeedTrack[];
}> {
  const targetCountry = country || useAuthStore.getState().user?.country || "IN";
  try {
    const qs = country ? `?country=${encodeURIComponent(country)}` : "";
    const response = await fetch(`${API_URL}/music/charts${qs}`, {
      headers: { ...authHeaders() },
    });
    if (response.ok) {
      const data = await response.json();
      const results = Array.isArray(data?.results) ? data.results : [];
      if (results.length > 0) {
        return {
          country: data?.country ?? targetCountry,
          countryName: data?.countryName ?? "India",
          results,
        };
      }
    }
  } catch {
    // non-fatal
  }
  return {
    country: targetCountry,
    countryName: "India",
    results: [],
  };
}

export interface PlaylistDetailsResponse {
  id: string;
  title: string;
  subtitle: string;
  thumbnail: string;
  trackCount: number;
  tracks: FeedTrack[];
}

export interface ArtistDetailsResponse {
  id: string;
  name: string;
  thumbnail: string;
  subscribers: string;
  description: string;
  topSongs: FeedTrack[];
  albums: Array<{
    id: string;
    kind: "album" | "playlist";
    title: string;
    subtitle: string;
    year?: string;
    thumbnail: string;
  }>;
  singles: Array<{
    id: string;
    kind: "album" | "playlist";
    title: string;
    subtitle: string;
    year?: string;
    thumbnail: string;
  }>;
  similarArtists: Array<{
    id: string;
    name: string;
    subtitle: string;
    thumbnail: string;
  }>;
}

export async function getArtistDetails(params: {
  artistId?: string;
  name?: string;
}): Promise<ArtistDetailsResponse | null> {
  try {
    const qs = new URLSearchParams();
    if (params.artistId) qs.set("artistId", params.artistId);
    if (params.name) qs.set("name", params.name);
    if (!qs.toString()) return null;

    const response = await fetch(`${API_URL}/music/artist?${qs.toString()}`);
    if (response.ok) {
      return (await response.json()) as ArtistDetailsResponse;
    }
  } catch {
    // non-fatal
  }
  return null;
}

export async function getPlaylistDetails(
  playlistId: string
): Promise<PlaylistDetailsResponse | null> {
  try {
    const response = await fetch(
      `${API_URL}/music/playlist/${encodeURIComponent(playlistId)}`
    );
    if (response.ok) {
      const data = (await response.json()) as PlaylistDetailsResponse;
      if (Array.isArray(data?.tracks) && data.tracks.length > 0) {
        return data;
      }
    }
  } catch {
    // non-fatal
  }
  return null;
}

export async function recordRecentPlaylist(payload: {
  playlistId: string;
  title: string;
  subtitle?: string;
  thumbnail?: string;
}) {
  try {
    await fetch(`${API_URL}/music/playlists/recent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders(),
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // non-fatal
  }
}

export interface FeedTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  thumbnail: string;
  duration: number;
  color?: string;
}

export interface DynamicHomeSection {
  id: string;
  title: string;
  subtitle: string;
  tracks: FeedTrack[];
}

export interface PersonalizedFeedResponse {
  pickedForYou: FeedTrack[];
  dynamicSections: DynamicHomeSection[];
  beyondYourTaste: FeedTrack[];
  basedOn: { genres: string[]; artists: string[]; vibes: string[] };
  error?: boolean;
}

export async function getForYouFeed(
  excludeVideoId?: string,
  forceRefresh = false
): Promise<PersonalizedFeedResponse> {
  try {
    const params = new URLSearchParams();
    if (excludeVideoId) params.set("excludeVideoId", excludeVideoId);
    if (forceRefresh) params.set("refresh", "true");
    const qs = params.toString();
    const response = await fetch(`${API_URL}/music/for-you${qs ? `?${qs}` : ""}`, {
      headers: { ...authHeaders() },
    });
    if (response.ok) {
      const data = await response.json();
      const picked = Array.isArray(data?.pickedForYou) ? data.pickedForYou : [];
      const dynamic = Array.isArray(data?.dynamicSections)
        ? data.dynamicSections
        : [];
      const beyond = Array.isArray(data?.beyondYourTaste)
        ? data.beyondYourTaste
        : [];
      if (picked.length > 0 || dynamic.length > 0 || beyond.length > 0) {
        return {
          pickedForYou: picked,
          dynamicSections: dynamic,
          beyondYourTaste: beyond,
          basedOn: data?.basedOn ?? { genres: [], artists: [], vibes: [] },
        };
      }
      console.warn("[API] /music/for-you returned empty:", API_URL);
    } else {
      console.warn("[API] /music/for-you HTTP", response.status, API_URL);
    }
  } catch (err) {
    console.warn("[API] /music/for-you failed:", API_URL, err instanceof Error ? err.message : err);
  }
  return {
    pickedForYou: [],
    dynamicSections: [],
    beyondYourTaste: [],
    basedOn: { genres: [], artists: [], vibes: [] },
    error: true,
  };
}

export async function getLikedSongs(): Promise<{
  results: Array<{
    id: string;
    title: string;
    artist: string;
    album: string;
    thumbnail: string;
    duration: number;
    color: string;
  }>;
  likedVideoIds: string[];
}> {
  try {
    const response = await fetch(`${API_URL}/music/likes`, {
      headers: authHeaders(),
    });
    if (!response.ok) return { results: [], likedVideoIds: [] };
    const data = await response.json();
    return {
      results: Array.isArray(data?.results) ? data.results : [],
      likedVideoIds: Array.isArray(data?.likedVideoIds) ? data.likedVideoIds : [],
    };
  } catch {
    return { results: [], likedVideoIds: [] };
  }
}

export async function toggleLikeSong(payload: {
  videoId: string;
  title?: string;
  artist?: string;
  album?: string;
  artworkUrl?: string;
  color?: string;
  duration?: number;
}): Promise<{ liked: boolean; likedVideoIds: string[] } | null> {
  try {
    const response = await fetch(`${API_URL}/music/likes`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

export async function getYtmSuggestions(query: string): Promise<string[]> {
  try {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const response = await fetch(
      `${API_URL}/music/ytm/suggestions?q=${encodeURIComponent(trimmed)}`
    );
    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data?.suggestions) && data.suggestions.length > 0) {
        return data.suggestions;
      }
    }
  } catch {
    // non-fatal
  }
  return [];
}

export async function searchYtm(
  query: string,
  type: 'songs' | 'artists' | 'albums' | 'playlists' | 'all' = 'all'
) {
  try {
    const response = await fetch(
      `${API_URL}/music/ytm/search?q=${encodeURIComponent(query)}&type=${encodeURIComponent(type)}`
    );
    if (response.ok) {
      const data = await response.json();
      const hasResults =
        (data?.songs?.length ?? 0) > 0 ||
        (data?.artists?.length ?? 0) > 0 ||
        (data?.collections?.length ?? 0) > 0;
      if (hasResults) {
        return data as {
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
            kind: 'album' | 'playlist';
            title: string;
            subtitle: string;
            year?: string;
            thumbnail: string;
          }>;
        };
      }
    }
  } catch {
    // non-fatal
  }
  return { songs: [], artists: [], collections: [] };
}

export function getStreamUrl(videoId: string) {
  return `${API_URL}/music/play/${videoId}`;
}

export async function getThumbnailColor(
  videoId: string,
  thumbnailUrl?: string
): Promise<string | null> {
  try {
    const query = thumbnailUrl ? `?url=${encodeURIComponent(thumbnailUrl)}` : "";
    const response = await fetch(
      `${API_URL}/music/color/${encodeURIComponent(videoId)}${query}`
    );
    if (!response.ok) return null;
    const data = await response.json();
    return typeof data?.color === "string" ? data.color : null;
  } catch {
    return null;
  }
}

export async function getSongArtwork(
  videoId: string,
  title: string,
  artist: string,
  fallbackThumbnail?: string
): Promise<{
  artworkUrl: string;
  album: string;
  color: string;
  /** Layer-2 clean title from iTunes */
  cleanTitle?: string;
  /** Layer-2 clean artist from iTunes */
  cleanArtist?: string;
} | null> {
  try {
    const params = new URLSearchParams({
      title,
      artist,
      ...(fallbackThumbnail ? { fallback: fallbackThumbnail } : {}),
    });
    const response = await fetch(
      `${API_URL}/music/artwork/${encodeURIComponent(videoId)}?${params.toString()}`
    );
    if (!response.ok) return null;
    const data = await response.json();
    if (!data?.artworkUrl) return null;
    return {
      artworkUrl: data.artworkUrl,
      album: data.album || "",
      color: data.color || "",
      cleanTitle: typeof data.cleanTitle === "string" ? data.cleanTitle : undefined,
      cleanArtist: typeof data.cleanArtist === "string" ? data.cleanArtist : undefined,
    };
  } catch {
    return null;
  }
}

export interface TrackLyricsResponse {
  available: boolean;
  synced: boolean;
  lines: Array<{
    startTime: number;
    endTime?: number;
    text: string;
    words?: Array<{ text: string; startTime: number; endTime: number }>;
  }>;
  plainLyrics: string;
  provider: string;
  attribution: string;
}

export async function getTrackLyrics(params: {
  title: string;
  artist: string;
  album?: string;
  videoId?: string;
  duration?: number;
}): Promise<TrackLyricsResponse> {
  try {
    const qs = new URLSearchParams({
      title: params.title,
      artist: params.artist,
    });
    if (params.album) qs.set("album", params.album);
    if (params.videoId) qs.set("videoId", params.videoId);
    if (params.duration && params.duration > 0) {
      qs.set("duration", String(Math.round(params.duration)));
    }
    const response = await fetch(`${API_URL}/lyrics/track?${qs.toString()}`);
    if (!response.ok) {
      return {
        available: false,
        synced: false,
        lines: [],
        plainLyrics: "",
        provider: "none",
        attribution: "",
      };
    }
    return (await response.json()) as TrackLyricsResponse;
  } catch {
    return {
      available: false,
      synced: false,
      lines: [],
      plainLyrics: "",
      provider: "none",
      attribution: "",
    };
  }
}

export interface SavedLyricRecord {
  _id?: string;
  videoId: string;
  title: string;
  artist: string;
  album?: string;
  thumbnail?: string;
  color: string;
  snippet: string;
  plainLyrics: string;
  attribution: string;
}

export async function getSavedLyricsList(): Promise<SavedLyricRecord[]> {
  try {
    const response = await fetch(`${API_URL}/lyrics/saved`, {
      headers: authHeaders(),
    });
    if (!response.ok) return [];
    const data = await response.json();
    return Array.isArray(data?.results) ? data.results : [];
  } catch {
    return [];
  }
}

export async function saveTrackLyrics(payload: {
  videoId: string;
  title: string;
  artist: string;
  album?: string;
  thumbnail?: string;
  color?: string;
  snippet?: string;
  plainLyrics: string;
  attribution?: string;
}): Promise<SavedLyricRecord | null> {
  try {
    const response = await fetch(`${API_URL}/lyrics/saved`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(payload),
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data?.saved ?? null;
  } catch {
    return null;
  }
}

export async function deleteSavedLyrics(videoId: string): Promise<boolean> {
  try {
    const response = await fetch(
      `${API_URL}/lyrics/saved/${encodeURIComponent(videoId)}`,
      {
        method: "DELETE",
        headers: authHeaders(),
      }
    );
    return response.ok;
  } catch {
    return false;
  }
}