import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { User } from "../models/User.js";
import {
  signAuthToken,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.js";
import { invalidateRecommendationCache } from "../services/recommendation-engine.js";

function normalizeTagList(input: unknown, maxItems = 25): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of input) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed.slice(0, 50));
    if (result.length >= maxItems) break;
  }
  return result;
}

function sanitizeUser(user: {
  _id: unknown;
  username: string;
  email: string;
  displayName: string;
  avatarUrl?: string | undefined;
  country?: string | undefined;
  preferredGenres?: string[] | undefined;
  preferredArtists?: string[] | undefined;
  preferredVibes?: string[] | undefined;
  likedVideoIds?: string[] | undefined;
  preferences?:
    | {
        audioQuality?: "low" | "medium" | "high" | undefined;
        crossfadeSeconds?: number | undefined;
        explicitContent?: boolean | undefined;
      }
    | undefined;
}) {
  return {
    id: String(user._id),
    username: user.username,
    email: user.email,
    displayName: user.displayName,
    ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
    country: (user.country ?? "IN").toUpperCase(),
    preferredGenres: user.preferredGenres ?? [],
    preferredArtists: user.preferredArtists ?? [],
    preferredVibes: user.preferredVibes ?? [],
    likedCount: user.likedVideoIds?.length ?? 0,
    preferences: {
      audioQuality: user.preferences?.audioQuality ?? "high",
      crossfadeSeconds: user.preferences?.crossfadeSeconds ?? 0,
      explicitContent: user.preferences?.explicitContent ?? true,
    },
  };
}

export async function registerUser(req: Request, res: Response) {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ error: "Database not connected" });
    }

    const username =
      typeof req.body?.username === "string"
        ? req.body.username.trim().toLowerCase()
        : "";
    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";
    const password =
      typeof req.body?.password === "string" ? req.body.password : "";
    const displayName =
      typeof req.body?.displayName === "string" && req.body.displayName.trim()
        ? req.body.displayName.trim()
        : username;

    if (!username || username.length < 3) {
      return res
        .status(400)
        .json({ error: "Username must be at least 3 characters" });
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Valid email is required" });
    }
    if (!password || password.length < 6) {
      return res
        .status(400)
        .json({ error: "Password must be at least 6 characters" });
    }

    const existing = await User.findOne({
      $or: [{ email }, { username }],
    }).lean();
    if (existing) {
      return res
        .status(409)
        .json({ error: "Email or username already registered" });
    }

    const preferredGenres = normalizeTagList(req.body?.preferredGenres);
    const preferredArtists = normalizeTagList(req.body?.preferredArtists);
    const preferredVibes = normalizeTagList(req.body?.preferredVibes);
    const country =
      typeof req.body?.country === "string" &&
      /^[a-zA-Z]{2}$/.test(req.body.country.trim())
        ? req.body.country.trim().toUpperCase()
        : "IN";

    const passwordHash = await bcrypt.hash(password, 10);
    const created = await User.create({
      username,
      email,
      passwordHash,
      displayName,
      country,
      preferredGenres,
      preferredArtists,
      preferredVibes,
      lastLoginAt: new Date(),
    });

    const token = signAuthToken(created._id.toString());
    return res.status(201).json({
      token,
      user: sanitizeUser(created),
    });
  } catch (error) {
    console.error("registerUser error:", error);
    return res.status(500).json({ error: "Failed to register user" });
  }
}

export async function loginUser(req: Request, res: Response) {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ error: "Database not connected" });
    }

    const identifier =
      typeof req.body?.identifier === "string"
        ? req.body.identifier.trim().toLowerCase()
        : typeof req.body?.email === "string"
          ? req.body.email.trim().toLowerCase()
          : "";
    const password =
      typeof req.body?.password === "string" ? req.body.password : "";

    if (!identifier || !password) {
      return res
        .status(400)
        .json({ error: "Email/username and password are required" });
    }

    const user = await User.findOne({
      $or: [{ email: identifier }, { username: identifier }],
    }).select("+passwordHash");

    if (!user || !user.passwordHash) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = signAuthToken(user._id.toString());
    return res.json({
      token,
      user: sanitizeUser(user),
    });
  } catch (error) {
    console.error("loginUser error:", error);
    return res.status(500).json({ error: "Failed to login" });
  }
}

export async function getCurrentUser(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    if (!req.userId) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const user = await User.findById(req.userId).lean();
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    return res.json({ user: sanitizeUser(user) });
  } catch (error) {
    console.error("getCurrentUser error:", error);
    return res.status(500).json({ error: "Failed to fetch user" });
  }
}

export async function updateUserPreferences(
  req: AuthenticatedRequest,
  res: Response
) {
  try {
    if (!req.userId || mongoose.connection.readyState !== 1) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const updateFields: Record<string, unknown> = {};
    if (Array.isArray(req.body?.preferredGenres)) {
      updateFields.preferredGenres = normalizeTagList(req.body.preferredGenres);
    }
    if (Array.isArray(req.body?.preferredArtists)) {
      updateFields.preferredArtists = normalizeTagList(req.body.preferredArtists);
    }
    if (Array.isArray(req.body?.preferredVibes)) {
      updateFields.preferredVibes = normalizeTagList(req.body.preferredVibes);
    }
    if (
      typeof req.body?.displayName === "string" &&
      req.body.displayName.trim()
    ) {
      updateFields.displayName = req.body.displayName.trim().slice(0, 60);
    }
    if (
      typeof req.body?.country === "string" &&
      /^[a-zA-Z]{2}$/.test(req.body.country.trim())
    ) {
      updateFields.country = req.body.country.trim().toUpperCase();
    }
    if (req.body?.preferences && typeof req.body.preferences === "object") {
      const prefs = req.body.preferences as Record<string, unknown>;
      if (
        prefs.audioQuality === "low" ||
        prefs.audioQuality === "medium" ||
        prefs.audioQuality === "high"
      ) {
        updateFields["preferences.audioQuality"] = prefs.audioQuality;
      }
      if (
        typeof prefs.crossfadeSeconds === "number" &&
        Number.isFinite(prefs.crossfadeSeconds) &&
        prefs.crossfadeSeconds >= 0 &&
        prefs.crossfadeSeconds <= 12
      ) {
        updateFields["preferences.crossfadeSeconds"] = Math.round(
          prefs.crossfadeSeconds
        );
      }
      if (typeof prefs.explicitContent === "boolean") {
        updateFields["preferences.explicitContent"] = prefs.explicitContent;
      }
    }

    const updated = await User.findByIdAndUpdate(
      req.userId,
      { $set: updateFields },
      { new: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({ error: "User not found" });
    }

    invalidateRecommendationCache(req.userId);
    return res.json({ user: sanitizeUser(updated) });
  } catch (error) {
    console.error("updateUserPreferences error:", error);
    return res.status(500).json({ error: "Failed to update preferences" });
  }
}
