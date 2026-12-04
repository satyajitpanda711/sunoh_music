import mongoose from "mongoose";

export interface ISongColor {
  videoId: string;
  thumbnailUrl?: string;
  artworkUrl?: string;
  album?: string;
  artworkSource?: string;
  dominantColor: string;
}

const songColorSchema = new mongoose.Schema<ISongColor>(
  {
    videoId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    thumbnailUrl: {
      type: String,
    },
    artworkUrl: {
      type: String,
    },
    album: {
      type: String,
    },
    artworkSource: {
      type: String,
    },
    dominantColor: {
      type: String,
      required: true,
    },
  },
  { timestamps: true }
);

export const SongColor =
  (mongoose.models.SongColor as mongoose.Model<ISongColor> | undefined) ??
  mongoose.model<ISongColor>("SongColor", songColorSchema);
