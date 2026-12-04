import mongoose, { type Types } from "mongoose";

export interface IArtistExternalIds {
  itunesId?: string;
  musicBrainzId?: string;
  youtubeChannelId?: string;
}

export interface IArtist {
  name: string;
  normalizedName: string;
  bio?: string;
  imageUrl?: string;
  genres: string[];
  externalIds: IArtistExternalIds;
  monthlyListeners: number;
  isVerified: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export type ArtistDocument = mongoose.HydratedDocument<IArtist>;

const artistSchema = new mongoose.Schema<IArtist>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    normalizedName: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    bio: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
    imageUrl: {
      type: String,
      trim: true,
    },
    genres: {
      type: [String],
      default: [],
    },
    externalIds: {
      itunesId: { type: String, trim: true, sparse: true },
      musicBrainzId: { type: String, trim: true, sparse: true },
      youtubeChannelId: { type: String, trim: true, sparse: true },
    },
    monthlyListeners: {
      type: Number,
      default: 0,
      min: 0,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
    },
  }
);

artistSchema.index({ name: "text" });
artistSchema.index({ "externalIds.youtubeChannelId": 1 }, { sparse: true });

artistSchema.pre("validate", function () {
  if (this.name && !this.normalizedName) {
    this.normalizedName = this.name.trim().toLowerCase();
  }
});

export const Artist =
  (mongoose.models.Artist as mongoose.Model<IArtist> | undefined) ??
  mongoose.model<IArtist>("Artist", artistSchema);

export type ArtistId = Types.ObjectId;
