import mongoose, { type Types } from "mongoose";

export interface ISavedLyrics {
  userId: Types.ObjectId;
  videoId: string;
  title: string;
  artist: string;
  album?: string;
  thumbnail?: string;
  color: string;
  snippet: string;
  plainLyrics: string;
  attribution: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const savedLyricsSchema = new mongoose.Schema<ISavedLyrics>(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    videoId: {
      type: String,
      required: true,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    artist: {
      type: String,
      required: true,
      trim: true,
    },
    album: {
      type: String,
      trim: true,
    },
    thumbnail: {
      type: String,
      trim: true,
    },
    color: {
      type: String,
      default: "#3a4f7a",
    },
    snippet: {
      type: String,
      required: true,
      trim: true,
    },
    plainLyrics: {
      type: String,
      required: true,
    },
    attribution: {
      type: String,
      default: "Lyrics provided by LRCLIB",
    },
  },
  {
    timestamps: true,
    toJSON: { versionKey: false },
  }
);

savedLyricsSchema.index({ userId: 1, videoId: 1 }, { unique: true });

export const SavedLyrics =
  (mongoose.models.SavedLyrics as mongoose.Model<ISavedLyrics> | undefined) ??
  mongoose.model<ISavedLyrics>("SavedLyrics", savedLyricsSchema);
