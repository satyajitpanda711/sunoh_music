import mongoose from "mongoose";
import sharp from "sharp";
import { SongColor } from "../models/SongColor.js";

const colorCache = new Map<string, string>();
const DEFAULT_COLOR = "#5A6B2C";

export function getColorCacheStats() {
  return { memoryEntries: colorCache.size };
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
      .join("")
  );
}

/**
 * Extract a vibrant, readable dominant color from an image URL using sharp.
 * Filters out very dark/white pixels (common in YouTube 16:9 letterboxing).
 */
export async function extractDominantColor(imageUrl: string): Promise<string> {
  const response = await fetch(imageUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch thumbnail: ${response.status}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const { data } = await sharp(buffer)
    .resize(24, 24, { fit: "cover" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let weightSum = 0;

  for (let i = 0; i < data.length; i += 3) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const saturation = max === 0 ? 0 : (max - min) / max;
    const brightness = max / 255;

    // Skip near-black letterboxing and blown-out white pixels
    if (brightness < 0.12 || brightness > 0.96) continue;

    // Favor colorful pixels so the background reflects the album art mood
    const weight = 0.2 + saturation * 2.5;
    rSum += r * weight;
    gSum += g * weight;
    bSum += b * weight;
    weightSum += weight;
  }

  if (weightSum === 0) {
    return DEFAULT_COLOR;
  }

  return rgbToHex(rSum / weightSum, gSum / weightSum, bSum / weightSum);
}

/**
 * Retrieve the retained thumbnail color from memory/MongoDB,
 * or extract it once and persist it for future requests.
 */
export async function getOrCreateSongColor(
  videoId: string,
  thumbnailUrl?: string
): Promise<string> {
  const cached = colorCache.get(videoId);
  if (cached) return cached;

  const isMongoConnected = mongoose.connection.readyState === 1;
  if (isMongoConnected) {
    const doc = await SongColor.findOne({ videoId }).lean();
    if (doc?.dominantColor) {
      colorCache.set(videoId, doc.dominantColor);
      return doc.dominantColor;
    }
  }

  const targetUrl =
    thumbnailUrl?.trim() || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  const dominantColor = await extractDominantColor(targetUrl);
  colorCache.set(videoId, dominantColor);

  if (isMongoConnected) {
    await SongColor.findOneAndUpdate(
      { videoId },
      { videoId, thumbnailUrl: targetUrl, dominantColor },
      { upsert: true, new: true }
    );
  }

  return dominantColor;
}
