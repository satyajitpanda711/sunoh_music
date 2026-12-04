import { Router } from "express";
import {
  getArtistAlbums,
  getArtistById,
  getArtistsPaginated,
} from "../controllers/data.controller.js";

const router = Router();

// Find artist by ID
router.get("/artist/:id", getArtistById);

// Find artist's released albums (paginated)
router.get("/artist/:id/albums", getArtistAlbums);

// Find artists (paginated)
router.get("/artists", getArtistsPaginated);

export default router;
