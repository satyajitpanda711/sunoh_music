import { Router } from "express";
import {
  getArtistDetails,
  getDependencyStatus,
  getForYouFeed,
  getIndiaTop10,
  getLikedSongs,
  getMusicArtwork,
  getMusicColor,
  getPlayHistory,
  getPlaylistDetails,
  getRecentMusic,
  getYtmSearchSuggestions,
  playMusicProxy,
  playYtmStreamTest,
  recordPlayHistoryEvent,
  recordRecentPlaylist,
  searchMusic,
  searchYtmMusic,
  streamMusic,
  testYtmStream,
  toggleLikedSong,
  updatePlayHistoryProgress,
} from "../controllers/music.controller.js";
import { optionalAuth, requireAuth } from "../middleware/auth.middleware.js";

const router = Router();

router.get("/search", searchMusic);
router.get("/ytm/suggestions", getYtmSearchSuggestions);
router.get("/ytm/search", searchYtmMusic);
router.get("/stream/:videoId", streamMusic);
router.get("/ytm/stream-test/:videoId", testYtmStream);
router.get("/ytm/play-test/:videoId", playYtmStreamTest);
router.get("/play/:videoId", playMusicProxy);
router.get("/color/:videoId", getMusicColor);
router.get("/artwork/:videoId", getMusicArtwork);
router.get("/top-india", optionalAuth, getIndiaTop10);
router.get("/charts", optionalAuth, getIndiaTop10);
router.get("/artist", getArtistDetails);
router.get("/playlist/:id", getPlaylistDetails);
router.post("/playlists/recent", requireAuth, recordRecentPlaylist);
router.get("/for-you", optionalAuth, getForYouFeed);
router.get("/likes", requireAuth, getLikedSongs);
router.post("/likes", requireAuth, toggleLikedSong);
router.get("/recent", optionalAuth, getRecentMusic);
router.get("/history", optionalAuth, getPlayHistory);
router.post("/history", optionalAuth, recordPlayHistoryEvent);
router.patch("/history/:id", optionalAuth, updatePlayHistoryProgress);
router.get("/maintenance/deps", getDependencyStatus);

export default router;
