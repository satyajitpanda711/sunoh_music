import mongoose, { type Types } from "mongoose";

export type AudioQuality = "low" | "medium" | "high";

export interface IRecentPlay {
  song?: Types.ObjectId;
  videoId: string;
  playedAt: Date;
}

export interface IUserPreferences {
  audioQuality: AudioQuality;
  crossfadeSeconds: number;
  explicitContent: boolean;
}

export interface IDiscoveryProfile {
  suggestedArtists: string[];
  suggestedGenres: string[];
  lastUpdatedAt?: Date;
}

export interface IRecentPlaylist {
  playlistId: string;
  title: string;
  subtitle?: string | undefined;
  thumbnail?: string | undefined;
  playedAt: Date;
}

export interface IUser {
  username: string;
  email: string;
  passwordHash: string;
  displayName: string;
  avatarUrl?: string;
  country: string;
  likedSongs: Types.ObjectId[];
  likedVideoIds: string[];
  playlists: Types.ObjectId[];
  followedArtists: Types.ObjectId[];
  preferredGenres: string[];
  preferredArtists: string[];
  preferredVibes: string[];
  discoveryProfile?: IDiscoveryProfile;
  recentlyPlayed: IRecentPlay[];
  recentPlaylists: IRecentPlaylist[];
  preferences: IUserPreferences;
  lastLoginAt?: Date;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export type UserDocument = mongoose.HydratedDocument<IUser>;

const USERNAME_RE = /^[a-z0-9._-]+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const recentPlaySchema = new mongoose.Schema<IRecentPlay>(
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
    playedAt: {
      type: Date,
      default: () => new Date(),
    },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema<IUser>(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      minlength: 3,
      maxlength: 30,
      match: USERNAME_RE,
      index: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: EMAIL_RE,
      index: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    avatarUrl: {
      type: String,
      trim: true,
    },
    country: {
      type: String,
      default: "IN",
      uppercase: true,
      trim: true,
      maxlength: 4,
    },
    likedSongs: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Song" }],
      default: [],
    },
    likedVideoIds: {
      type: [String],
      default: [],
    },
    playlists: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Playlist" }],
      default: [],
    },
    followedArtists: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Artist" }],
      default: [],
    },
    preferredGenres: {
      type: [String],
      default: [],
    },
    preferredArtists: {
      type: [String],
      default: [],
    },
    preferredVibes: {
      type: [String],
      default: [],
    },
    discoveryProfile: {
      suggestedArtists: { type: [String], default: [] },
      suggestedGenres: { type: [String], default: [] },
      lastUpdatedAt: { type: Date },
    },
    recentlyPlayed: {
      type: [recentPlaySchema],
      default: [],
    },
    recentPlaylists: {
      type: [
        {
          playlistId: { type: String, required: true, trim: true },
          title: { type: String, required: true, trim: true },
          subtitle: { type: String, trim: true },
          thumbnail: { type: String, trim: true },
          playedAt: { type: Date, default: () => new Date() },
        },
      ],
      default: [],
    },
    preferences: {
      audioQuality: {
        type: String,
        enum: ["low", "medium", "high"],
        default: "high",
      },
      crossfadeSeconds: {
        type: Number,
        default: 0,
        min: 0,
        max: 12,
      },
      explicitContent: {
        type: Boolean,
        default: true,
      },
    },
    lastLoginAt: {
      type: Date,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.passwordHash;
        return ret;
      },
    },
  }
);

export const User =
  (mongoose.models.User as mongoose.Model<IUser> | undefined) ??
  mongoose.model<IUser>("User", userSchema);
