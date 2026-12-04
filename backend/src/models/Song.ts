import mongoose, { type Types } from "mongoose";

export type ArtworkSource = "itunes" | "deezer" | "musicbrainz" | "youtube";
export type SongProvider = "youtube" | "ytmusic";
export type MetadataSource =
  | "ytmusic"
  | "youtube"
  | "itunes"
  | "musicbrainz"
  | "manual";

export interface ISongSource {
  provider: SongProvider;
  externalId: string;
  addedAt: Date;
}

export interface ISong {
  videoId: string;
  sources: ISongSource[];
  title: string;
  rawTitle?: string;
  artistName: string;
  artists: string[];
  featuredArtists: string[];
  artist?: Types.ObjectId;
  album?: Types.ObjectId;
  albumName?: string;
  duration: number;
  thumbnailUrl?: string;
  artworkUrl?: string;
  artworkSource: ArtworkSource;
  dominantColor: string;
  genres: string[];
  playCount: number;
  isExplicit: boolean;
  lastPlayedAt?: Date;
  metadataSource: MetadataSource;
  lastFetchedAt?: Date;
  lastVerifiedAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

export type SongDocument = mongoose.HydratedDocument<ISong>;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const songSourceSchema = new mongoose.Schema<ISongSource>(
  {
    provider: {
      type: String,
      enum: ["youtube", "ytmusic"],
      required: true,
    },
    externalId: {
      type: String,
      required: true,
      trim: true,
    },
    addedAt: {
      type: Date,
      default: () => new Date(),
    },
  },
  { _id: false }
);

const songSchema = new mongoose.Schema<ISong>(
  {
    videoId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    sources: {
      type: [songSourceSchema],
      default: [],
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 250,
    },
    rawTitle: {
      type: String,
      trim: true,
      maxlength: 400,
    },
    artistName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    artists: {
      type: [String],
      default: [],
    },
    featuredArtists: {
      type: [String],
      default: [],
    },
    artist: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Artist",
      index: true,
    },
    album: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Album",
      index: true,
    },
    albumName: {
      type: String,
      trim: true,
      maxlength: 200,
    },
    duration: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    thumbnailUrl: {
      type: String,
      trim: true,
    },
    artworkUrl: {
      type: String,
      trim: true,
    },
    artworkSource: {
      type: String,
      enum: ["itunes", "deezer", "musicbrainz", "youtube"],
      default: "youtube",
    },
    dominantColor: {
      type: String,
      default: "#5A6B2C",
      validate: {
        validator: (v: string) => HEX_COLOR_RE.test(v),
        message: "dominantColor must be a 6-digit hex color (e.g. #5A6B2C)",
      },
    },
    genres: {
      type: [String],
      default: [],
    },
    playCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isExplicit: {
      type: Boolean,
      default: false,
    },
    lastPlayedAt: {
      type: Date,
    },
    metadataSource: {
      type: String,
      enum: ["ytmusic", "youtube", "itunes", "musicbrainz", "manual"],
      default: "youtube",
    },
    lastFetchedAt: {
      type: Date,
    },
    lastVerifiedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
    },
  }
);

songSchema.index({ "sources.provider": 1, "sources.externalId": 1 }, { sparse: true });
songSchema.index({ artistName: 1, title: 1 });
songSchema.index({ playCount: -1 });
songSchema.index({ lastPlayedAt: -1 });
songSchema.index({ lastVerifiedAt: 1 });
songSchema.index({ title: "text", artistName: "text", albumName: "text" });

// Keep sources[] and artists[] synced on validation
songSchema.pre("validate", function () {
  if (this.videoId) {
    const hasYt = this.sources.some(
      (s) =>
        (s.provider === "youtube" || s.provider === "ytmusic") &&
        s.externalId === this.videoId
    );
    if (!hasYt) {
      this.sources.push({
        provider: "youtube",
        externalId: this.videoId,
        addedAt: new Date(),
      });
    }
  }
  if (this.artistName && this.artists.length === 0) {
    this.artists = [this.artistName];
  }
});

export const Song =
  (mongoose.models.Song as mongoose.Model<ISong> | undefined) ??
  mongoose.model<ISong>("Song", songSchema);
