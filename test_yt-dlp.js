import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

// export interface SongMetadata {
//   id: string;
//   title: string;
//   artist: string;
//   thumbnail: string;
//   duration: number;
//   webpageUrl: string;
// }

// export interface SongUrl {
//     data?:string
//   audioUrl: string;
// }

/**
 * Search YouTube for songs and return basic metadata.
 * Uses yt-dlp's flat playlist mode to avoid downloading any media.
 */
export async function searchSongs(query)  {
  let stdout;

  try {
    ({ stdout } = await execFileAsync("yt-dlp", [
      `ytsearch20:${query} official audio`,
      "--flat-playlist",
      "--dump-single-json",
      "--no-warnings",
      "--force-ipv4",
      "--no-check-certificates",
    ]));
  } catch (err) {
    throw new Error(`yt-dlp search failed: ${err}`);
  }

  let data;
  try {
    data = JSON.parse(stdout);
  } catch {
    throw new Error("yt-dlp returned invalid JSON during search");
  }

  if (!Array.isArray(data.entries)) {
    throw new Error("Unexpected yt-dlp response: missing entries array");
  }

  return data.entries.map((video) => ({
    id: video.id,
    title: video.title ?? "Unknown Title",
    artist: video.uploader ?? video.channel ?? video.artist ?? "Unknown Artist",
    thumbnail: video.thumbnail ?? video.thumbnails?.[0]?.url ?? "",
    duration: video.duration ?? 0,
    webpageUrl: video.webpage_url ?? `https://www.youtube.com/watch?v=${video.id}`,
  }));
}

// export interface SongUrl {
//   audioUrl: string;
//   headers?: Record<string, string>;
// }

/**
 * Extract the best available audio-only stream URL and its required headers for a YouTube video.
 * Does not download the media; only retrieves the temporary direct URL.
 */
export async function getSongUrl(videoId){
  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
  let stdout;

  try {
    ({ stdout } = await execFileAsync("yt-dlp", [
      videoUrl,
      "--format", "140/139/bestaudio[ext=mp3]/bestaudio/best",
      "--dump-json",
      "--no-warnings",
      "--no-playlist",
      "--no-check-certificates",
    ]));
  } catch (err) {
    throw new Error(`yt-dlp URL extraction failed: ${err.stderr ?? err.message}`);
  }

  let data;
  try {
    data = JSON.parse(stdout);
  } catch {
    throw new Error("yt-dlp returned invalid JSON during extraction");
  }

  const audioUrl = data.url;

  if (!audioUrl) {
    throw new Error(`No audio URL found for video ID: ${videoId}`);
  }

  return { 
    data,
    audioUrl, 
    headers: data.http_headers 
  };
}


const res = await getSongUrl('9VwuzdBlByU');
console.log(res.audioUrl)