import type { Request, Response } from "express";
import mongoose from "mongoose";
import { Artist } from "../models/Artist.js";
import { Album } from "../models/Album.js";

function parsePagination(req: Request, maxLimit = 50) {
  const rawPage =
    typeof req.query.page === "string" ? parseInt(req.query.page, 10) : 1;
  const rawLimit =
    typeof req.query.limit === "string" ? parseInt(req.query.limit, 10) : 20;

  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(rawLimit, maxLimit)
      : 20;

  return { page, limit, skip: (page - 1) * limit };
}

/**
 * GET /data/artist/:id
 * Finds a single artist by MongoDB ObjectId.
 */
export async function getArtistById(req: Request, res: Response) {
  try {
    const id = req.params.id;
    if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: "Valid artist ID is required" });
    }

    const artist = await Artist.findById(id).lean();
    if (!artist) {
      return res.status(404).json({ error: "Artist not found" });
    }

    return res.json({ artist });
  } catch (error) {
    console.error("getArtistById error:", error);
    return res.status(500).json({ error: "Failed to fetch artist" });
  }
}

/**
 * GET /data/artist/:id/albums
 * Returns paginated albums released by the specified artist.
 */
export async function getArtistAlbums(req: Request, res: Response) {
  try {
    const id = req.params.id;
    if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: "Valid artist ID is required" });
    }

    const exists = await Artist.exists({ _id: id });
    if (!exists) {
      return res.status(404).json({ error: "Artist not found" });
    }

    const { page, limit, skip } = parsePagination(req);
    const filter = { artist: id };

    const [albums, total] = await Promise.all([
      Album.find(filter)
        .sort({ releaseYear: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Album.countDocuments(filter),
    ]);

    return res.json({
      results: albums,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error("getArtistAlbums error:", error);
    return res.status(500).json({ error: "Failed to fetch artist albums" });
  }
}

/**
 * GET /data/artists
 * Returns a paginated list of artists with optional ?q= name search.
 */
export async function getArtistsPaginated(req: Request, res: Response) {
  try {
    const { page, limit, skip } = parsePagination(req);
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";

    // a filter for searching artists by name
    const filter = q
      ? {
          name: {
            $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
            $options: "i",
          },
        }
      : {};

    const [artists, total] = await Promise.all([
      Artist.find(filter)
        .sort({ monthlyListeners: -1, name: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Artist.countDocuments(filter),
    ]);

    return res.json({
      results: artists,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error("getArtistsPaginated error:", error);
    return res.status(500).json({ error: "Failed to fetch artists" });
  }
}
