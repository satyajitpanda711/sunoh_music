import { Router, type Request, type Response } from "express";
import mongoose from "mongoose";
import {
  requireAuth,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.js";
import { SavedLyrics } from "../models/SavedLyrics.js";
import { getLyricsForTrack } from "../services/lyrics/lyrics.service.js";
import { isValidVideoId } from "../services/yt-dlp.js";

const router = Router();

router.get("/track", async (req: Request, res: Response) => {
  try {
    const title =
      typeof req.query.title === "string" ? req.query.title.trim() : "";
    const artist =
      typeof req.query.artist === "string" ? req.query.artist.trim() : "";
    const album =
      typeof req.query.album === "string" ? req.query.album.trim() : undefined;
    const videoId =
      typeof req.query.videoId === "string"
        ? req.query.videoId.trim()
        : undefined;
    const duration =
      typeof req.query.duration === "string"
        ? Number(req.query.duration)
        : undefined;

    if (!title) {
      return res.status(400).json({ error: "Track title is required" });
    }

    const result = await getLyricsForTrack({
      title,
      artist,
      album,
      videoId,
      duration: Number.isFinite(duration) ? duration : undefined,
    });

    if (!result) {
      return res.json({
        available: false,
        synced: false,
        lines: [],
        plainLyrics: "",
        provider: "none",
        attribution: "",
      });
    }

    return res.json({ available: true, ...result });
  } catch (error) {
    console.error("GET /lyrics/track error:", error);
    return res.status(500).json({ error: "Failed to fetch lyrics" });
  }
});

router.get("/saved", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.userId || mongoose.connection.readyState !== 1) {
      return res.status(401).json({ error: "Authentication required" });
    }
    const items = await SavedLyrics.find({ userId: req.userId })
      .sort({ updatedAt: -1 })
      .limit(50)
      .lean();
    return res.json({ results: items });
  } catch (error) {
    console.error("GET /lyrics/saved error:", error);
    return res.status(500).json({ error: "Failed to fetch saved lyrics" });
  }
});

router.post("/saved", requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.userId || mongoose.connection.readyState !== 1) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const videoId =
      typeof req.body?.videoId === "string" ? req.body.videoId.trim() : "";
    const title =
      typeof req.body?.title === "string" ? req.body.title.trim() : "";
    const artist =
      typeof req.body?.artist === "string" ? req.body.artist.trim() : "";
    const plainLyrics =
      typeof req.body?.plainLyrics === "string"
        ? req.body.plainLyrics.trim()
        : "";

    if (!isValidVideoId(videoId) || !title || !artist || !plainLyrics) {
      return res
        .status(400)
        .json({ error: "videoId, title, artist, and plainLyrics are required" });
    }

    const firstNonEmptyLine =
      plainLyrics
        .split(/\r?\n/)
        .map((l: string) => l.trim())
        .find(Boolean) ?? title;

    const snippet =
      typeof req.body?.snippet === "string" && req.body.snippet.trim()
        ? req.body.snippet.trim().slice(0, 180)
        : firstNonEmptyLine.slice(0, 180);

    const saved = await SavedLyrics.findOneAndUpdate(
      { userId: req.userId, videoId },
      {
        $set: {
          title,
          artist,
          ...(typeof req.body?.album === "string" && req.body.album.trim()
            ? { album: req.body.album.trim() }
            : {}),
          ...(typeof req.body?.thumbnail === "string" && req.body.thumbnail.trim()
            ? { thumbnail: req.body.thumbnail.trim() }
            : {}),
          ...(typeof req.body?.color === "string" &&
          /^#[0-9a-fA-F]{6}$/.test(req.body.color)
            ? { color: req.body.color }
            : {}),
          snippet,
          plainLyrics,
          attribution:
            typeof req.body?.attribution === "string" && req.body.attribution.trim()
              ? req.body.attribution.trim()
              : "Lyrics provided by LRCLIB",
        },
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    ).lean();

    return res.status(201).json({ saved });
  } catch (error) {
    console.error("POST /lyrics/saved error:", error);
    return res.status(500).json({ error: "Failed to save lyrics" });
  }
});

router.delete(
  "/saved/:videoId",
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.userId || mongoose.connection.readyState !== 1) {
        return res.status(401).json({ error: "Authentication required" });
      }
      const videoId =
        typeof req.params.videoId === "string"
          ? req.params.videoId.trim()
          : "";
      await SavedLyrics.deleteOne({ userId: req.userId, videoId });
      return res.json({ removed: true });
    } catch (error) {
      console.error("DELETE /lyrics/saved error:", error);
      return res.status(500).json({ error: "Failed to remove saved lyrics" });
    }
  }
);

export default router;
