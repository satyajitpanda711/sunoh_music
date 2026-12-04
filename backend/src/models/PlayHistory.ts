import mongoose, { type Types } from "mongoose";

export type PlaybackSource = "streaming" | "local";
export const PLAYBACK_CONTEXTS = [
  "search",
  "home",
  "playlist",
  "radio",
  "library",
  "unknown",
] as const;
export type PlaybackContext = (typeof PLAYBACK_CONTEXTS)[number];

export interface IPlayHistory {
  userId?: Types.ObjectId;
  songId?: Types.ObjectId;
  videoId?: string;
  localTitle?: string;
  localArtist?: string;
  playedAt: Date;
  playbackDuration: number;
  completedPercentage: number;
  source: PlaybackSource;
  playbackContext: PlaybackContext;
  createdAt?: Date;
  updatedAt?: Date;
}

export type PlayHistoryDocument = mongoose.HydratedDocument<IPlayHistory>;

const playHistorySchema = new mongoose.Schema<IPlayHistory>(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },
    songId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Song",
      index: true,
      required: function (this: IPlayHistory) {
        return this.source === "streaming";
      },
    },
    videoId: {
      type: String,
      trim: true,
      index: true,
    },
    localTitle: {
      type: String,
      trim: true,
      maxlength: 250,
    },
    localArtist: {
      type: String,
      trim: true,
      maxlength: 160,
    },
    playedAt: {
      type: Date,
      required: true,
      default: () => new Date(),
      index: true,
    },
    playbackDuration: {
      type: Number,
      default: 0,
      min: 0,
    },
    completedPercentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    source: {
      type: String,
      enum: ["streaming", "local"],
      default: "streaming",
    },
    playbackContext: {
      type: String,
      enum: PLAYBACK_CONTEXTS,
      default: "unknown",
    },
  },
  {
    timestamps: true,
    toJSON: { versionKey: false },
  }
);

// Compound indexes for timeline queries, per-song analytics, and per-user history
// (Intentionally NO TTL index — listening history is permanent)
playHistorySchema.index({ songId: 1, playedAt: -1 });
playHistorySchema.index({ userId: 1, playedAt: -1 });
playHistorySchema.index({ playedAt: -1 });

export const PlayHistory =
  (mongoose.models.PlayHistory as mongoose.Model<IPlayHistory> | undefined) ??
  mongoose.model<IPlayHistory>("PlayHistory", playHistorySchema);
