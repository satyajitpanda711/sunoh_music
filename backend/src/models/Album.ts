import mongoose, { type Types } from "mongoose";

export type AlbumType = "album" | "single" | "ep" | "compilation";

export interface IAlbumExternalIds {
  itunesCollectionId?: string;
  musicBrainzReleaseId?: string;
}

export interface IAlbum {
  title: string;
  normalizedTitle: string;
  artist?: Types.ObjectId;
  artistName: string;
  coverUrl?: string;
  dominantColor: string;
  releaseDate?: Date;
  releaseYear?: number;
  albumType: AlbumType;
  genres: string[];
  totalTracks: number;
  externalIds: IAlbumExternalIds;
  createdAt?: Date;
  updatedAt?: Date;
}

export type AlbumDocument = mongoose.HydratedDocument<IAlbum>;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const albumSchema = new mongoose.Schema<IAlbum>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    normalizedTitle: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    artist: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Artist",
      index: true,
    },
    artistName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    coverUrl: {
      type: String,
      trim: true,
    },
    dominantColor: {
      type: String,
      default: "#5A6B2C",
      validate: {
        validator: (v: string) => HEX_COLOR_RE.test(v),
        message: "dominantColor must be a 6-digit hex color (e.g. #5A6B2C)",
      },
    },
    releaseDate: {
      type: Date,
    },
    releaseYear: {
      type: Number,
      min: 1900,
      max: 2100,
    },
    albumType: {
      type: String,
      enum: ["album", "single", "ep", "compilation"],
      default: "album",
    },
    genres: {
      type: [String],
      default: [],
    },
    totalTracks: {
      type: Number,
      default: 0,
      min: 0,
    },
    externalIds: {
      itunesCollectionId: { type: String, trim: true, sparse: true },
      musicBrainzReleaseId: { type: String, trim: true, sparse: true },
    },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
    },
  }
);

albumSchema.index({ normalizedTitle: 1, artistName: 1 });
albumSchema.index({ title: "text", artistName: "text" });

albumSchema.pre("validate", function () {
  if (this.title && !this.normalizedTitle) {
    this.normalizedTitle = this.title.trim().toLowerCase();
  }
  if (this.releaseDate && !this.releaseYear) {
    this.releaseYear = this.releaseDate.getUTCFullYear();
  }
});

export const Album =
  (mongoose.models.Album as mongoose.Model<IAlbum> | undefined) ??
  mongoose.model<IAlbum>("Album", albumSchema);
