import mongoose, { type Types } from "mongoose";

export interface IPlaylistTrack {
  song?: Types.ObjectId;
  videoId: string;
  addedBy?: Types.ObjectId;
  addedAt: Date;
  position: number;
}

export interface IPlaylist {
  name: string;
  description?: string;
  owner: Types.ObjectId;
  coverUrl?: string;
  dominantColor: string;
  tracks: IPlaylistTrack[];
  isPublic: boolean;
  isCollaborative: boolean;
  isSystem: boolean;
  tags: string[];
  totalDuration: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export type PlaylistDocument = mongoose.HydratedDocument<IPlaylist>;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const playlistTrackSchema = new mongoose.Schema<IPlaylistTrack>(
  {
    song: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Song",
    },
    videoId: {
      type: String,
      required: true,
      trim: true,
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    addedAt: {
      type: Date,
      default: () => new Date(),
    },
    position: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
  },
  { _id: false }
);

const playlistSchema = new mongoose.Schema<IPlaylist>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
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
    tracks: {
      type: [playlistTrackSchema],
      default: [],
    },
    isPublic: {
      type: Boolean,
      default: false,
    },
    isCollaborative: {
      type: Boolean,
      default: false,
    },
    isSystem: {
      type: Boolean,
      default: false,
    },
    tags: {
      type: [String],
      default: [],
    },
    totalDuration: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      versionKey: false,
    },
  }
);

playlistSchema.virtual("trackCount").get(function () {
  return this.tracks.length;
});

playlistSchema.index({ owner: 1, updatedAt: -1 });
playlistSchema.index({ isPublic: 1, updatedAt: -1 });
playlistSchema.index({ name: "text", description: "text" });

export const Playlist =
  (mongoose.models.Playlist as mongoose.Model<IPlaylist> | undefined) ??
  mongoose.model<IPlaylist>("Playlist", playlistSchema);
