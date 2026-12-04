import { getThumbnailColor } from "./music-api";

export const getSongColor = async (
  imageUrl: string,
  videoId = "default"
): Promise<string> => {
  const color = await getThumbnailColor(videoId, imageUrl);
  return color ?? "#1DB954";
};