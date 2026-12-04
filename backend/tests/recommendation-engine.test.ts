import test from "node:test";
import assert from "node:assert/strict";
import {
  buildImplicitTasteProfile,
  computeRecencyDecay,
  scoreAndRankCandidates,
  type RecommendationCandidate,
} from "../src/services/recommendation-engine.js";

test("computeRecencyDecay halves weight after halfLifeDays", () => {
  const now = new Date("2026-12-02T12:00:00Z");
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
  const decay = computeRecencyDecay(fourteenDaysAgo, now);
  assert.ok(Math.abs(decay - 0.5) < 0.001);
});

test("buildImplicitTasteProfile weights likes, completions, replays, early skips, and deduplicates 60s bursts", () => {
  const now = new Date("2026-12-02T12:00:00Z");
  const profile = buildImplicitTasteProfile(
    [{ videoId: "likedVid1", artist: "Anuv Jain", genres: ["Hindi Indie"] }],
    [
      // Duplicate rapid callback within 10s -> only counted once
      {
        videoId: "vidA",
        artist: "Prateek Kuhad",
        genres: ["Hindi Indie"],
        playedAt: new Date(now.getTime() - 10_000),
        playbackDuration: 180,
        completedPercentage: 90,
      },
      {
        videoId: "vidA",
        artist: "Prateek Kuhad",
        genres: ["Hindi Indie"],
        playedAt: new Date(now.getTime() - 20_000),
        playbackDuration: 180,
        completedPercentage: 90,
      },
      // Distinct replay 2 hours later
      {
        videoId: "vidA",
        artist: "Prateek Kuhad",
        genres: ["Hindi Indie"],
        playedAt: new Date(now.getTime() - 2 * 3600_000),
        playbackDuration: 180,
        completedPercentage: 85,
      },
      // Early skip
      {
        videoId: "skipVid",
        artist: "Skip Artist",
        playedAt: new Date(now.getTime() - 60_000),
        playbackDuration: 8,
        completedPercentage: 5,
      },
    ],
    now
  );

  assert.ok((profile.artistScores["anuv jain"] ?? 0) >= 5);
  assert.ok((profile.artistScores["prateek kuhad"] ?? 0) >= 9.5);
  assert.ok((profile.artistScores["skip artist"] ?? 0) < 0);
  assert.ok(profile.earlySkippedVideoIds.has("skipVid"));
});

test("scoreAndRankCandidates enforces diversity, excludes current song, and separates discovery artists", () => {
  const now = new Date("2026-12-02T12:00:00Z");
  const implicit = buildImplicitTasteProfile(
    [{ videoId: "v1", artist: "Anuv Jain" }],
    [],
    now
  );

  const candidates: RecommendationCandidate[] = [
    {
      id: "playingNow",
      title: "Alag Aasmaan",
      artist: "Anuv Jain",
      album: "",
      duration: 210,
      durationText: "3:30",
      thumbnail: "",
      webpageUrl: "",
    },
    {
      id: "anuv1",
      title: "Husn",
      artist: "Anuv Jain",
      album: "",
      duration: 215,
      durationText: "3:35",
      thumbnail: "",
      webpageUrl: "",
    },
    {
      id: "anuv2",
      title: "Jo Tum Mere Ho",
      artist: "Anuv Jain",
      album: "",
      duration: 250,
      durationText: "4:10",
      thumbnail: "",
      webpageUrl: "",
    },
    {
      id: "anuv3",
      title: "Baarishein",
      artist: "Anuv Jain",
      album: "",
      duration: 200,
      durationText: "3:20",
      thumbnail: "",
      webpageUrl: "",
    },
    {
      id: "fresh1",
      title: "Qaafirana",
      artist: "Fresh Indie Artist",
      album: "",
      duration: 240,
      durationText: "4:00",
      thumbnail: "",
      webpageUrl: "",
      queryHint: "Hindi Indie",
    },
  ];

  const picked = scoreAndRankCandidates(
    candidates,
    { genres: ["Hindi Indie"], artists: ["Anuv Jain"], vibes: [] },
    implicit,
    {
      mode: "picked",
      limit: 5,
      maxPerArtist: 2,
      excludeVideoId: "playingNow",
    }
  );

  assert.ok(!picked.some((s) => s.id === "playingNow"));
  assert.equal(picked.filter((s) => s.artist === "Anuv Jain").length, 2);

  const discovery = scoreAndRankCandidates(
    candidates,
    { genres: ["Hindi Indie"], artists: ["Anuv Jain"], vibes: [] },
    implicit,
    {
      mode: "discovery",
      limit: 5,
      maxPerArtist: 1,
      excludeVideoId: "playingNow",
    }
  );

  assert.ok(!discovery.some((s) => s.artist === "Anuv Jain"));
  assert.equal(discovery[0]?.id, "fresh1");
});

test("buildImplicitTasteProfile extracts topSeedVideoIds and scoreAndRankCandidates deduplicates title variants & reserves exploration", () => {
  const now = new Date("2026-12-02T12:00:00Z");
  const implicit = buildImplicitTasteProfile(
    [{ videoId: "seed1", artist: "Anuv Jain" }],
    [
      {
        videoId: "seed2",
        artist: "Prateek Kuhad",
        playedAt: now,
        playbackDuration: 200,
        completedPercentage: 95,
      },
      {
        videoId: "seed2",
        artist: "Prateek Kuhad",
        playedAt: new Date(now.getTime() - 120_000),
        playbackDuration: 200,
        completedPercentage: 90,
      },
    ],
    now
  );

  assert.ok(implicit.topSeedVideoIds.includes("seed1"));
  assert.ok(implicit.topSeedVideoIds.includes("seed2"));

  const candidates: RecommendationCandidate[] = [
    {
      id: "t1",
      title: "Alag Aasmaan",
      artist: "Anuv Jain",
      album: "",
      duration: 210,
      durationText: "3:30",
      thumbnail: "",
      webpageUrl: "",
    },
    {
      id: "t2",
      title: "Alag Aasmaan (Acoustic)",
      artist: "Anuv Jain",
      album: "",
      duration: 210,
      durationText: "3:30",
      thumbnail: "",
      webpageUrl: "",
    },
    {
      id: "rel1",
      title: "New Discovery Track",
      artist: "Unfollowed Artist",
      album: "",
      duration: 215,
      durationText: "3:35",
      thumbnail: "",
      webpageUrl: "",
      relatedSeedScore: 4.0,
    },
  ];

  const ranked = scoreAndRankCandidates(
    candidates,
    { genres: ["Hindi Indie"], artists: ["Anuv Jain"], vibes: [] },
    implicit,
    {
      mode: "picked",
      limit: 3,
      maxPerArtist: 2,
      recentImpressionIds: new Set(["t1"]),
    }
  );

  // Title variant deduplicated, exploration slot included
  assert.equal(
    ranked.filter((s) => s.title.startsWith("Alag Aasmaan")).length,
    1
  );
  assert.ok(ranked.some((s) => s.id === "rel1"));
});
