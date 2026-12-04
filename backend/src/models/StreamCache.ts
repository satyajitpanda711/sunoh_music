import mongoose from "mongoose";

export interface IStreamCache {
  videoId: string;
  streamUrl: string;
  expiresAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const streamCacheSchema = new mongoose.Schema<IStreamCache>(
  {
    videoId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    streamUrl: {
      type: String,
      required: true,
      trim: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: { versionKey: false },
  }
);

// Automatically remove expired temporary stream URLs in MongoDB
streamCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const StreamCache =
  (mongoose.models.StreamCache as mongoose.Model<IStreamCache> | undefined) ??
  mongoose.model<IStreamCache>("StreamCache", streamCacheSchema);
