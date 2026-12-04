import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { cleanTrackMetadata } from "../src/services/track-cleaner.js";
import {
  invalidateStreamCache,
  isStreamExpired,
  parseStreamExpiry,
  resolveStreamWithCache,
} from "../src/services/stream-cache.js";
import { isMetadataStale } from "../src/services/metadata-freshness.js";
import { isValidVideoId } from "../src/services/yt-dlp.js";
import { Song } from "../src/models/Song.js";
import { PlayHistory } from "../src/models/PlayHistory.js";
import { StreamCache } from "../src/models/StreamCache.js";

test("track-cleaner cleans BANGTANTV channel and quoted fan titles", () => {
  const dna = cleanTrackMetadata("DNA", "BANGTANTV");
  assert.equal(dna.title, "DNA");
  assert.equal(dna.artist, "BTS");

  const fanUpload = cleanTrackMetadata(
    "BTS 방탄소년단 '2.0' Official Audio",
    "JXS_BP"
  );
  assert.equal(fanUpload.title, "2.0");
  assert.equal(fanUpload.artist, "BTS");
});

test("isValidVideoId validates YouTube IDs and rejects unsafe strings", () => {
  assert.equal(isValidVideoId("SxAvr92fRg4"), true);
  assert.equal(isValidVideoId("dNUnnb8F-Cw"), true);
  assert.equal(isValidVideoId("bad id; rm -rf"), false);
  assert.equal(isValidVideoId(""), false);
  assert.equal(isValidVideoId("abc"), false);
});

test("stream-cache expiry checks respect 60s safety buffer", () => {
  const futureEpoch = Math.floor(Date.now() / 1000) + 3600;
  const freshUrl = `https://example.com/audio.m4a?expire=${futureEpoch}`;
  assert.equal(isStreamExpired(freshUrl), false);
  assert.equal(parseStreamExpiry(freshUrl).getTime(), futureEpoch * 1000);

  const nearExpiryEpoch = Math.floor(Date.now() / 1000) + 30;
  const expiringSoonUrl = `https://example.com/audio.m4a?expire=${nearExpiryEpoch}`;
  assert.equal(isStreamExpired(expiringSoonUrl), true);
  assert.equal(isStreamExpired("not-a-valid-url"), true);
});

test("resolveStreamWithCache deduplicates concurrent calls and isolates forceRefresh", async () => {
  const id = "concurrentTest1";
  const futureEpoch = Math.floor(Date.now() / 1000) + 3600;
  let calls = 0;

  // Concurrent non-forced requests share one resolver call
  const slowResolver = async () => {
    calls++;
    await new Promise((r) => setTimeout(r, 40));
    return { audioUrl: `https://example.com/old.m4a?expire=${futureEpoch}` };
  };

  const [a, b, c] = await Promise.all([
    resolveStreamWithCache(id, false, slowResolver),
    resolveStreamWithCache(id, false, slowResolver),
    resolveStreamWithCache(id, false, slowResolver),
  ]);
  assert.equal(calls, 1);
  assert.equal(a.audioUrl, b.audioUrl);
  assert.equal(b.audioUrl, c.audioUrl);

  // Forced refresh bypasses an in-flight non-forced request
  invalidateStreamCache(id);
  let forcedCalls = 0;
  const nonForcedPromise = resolveStreamWithCache(id, false, async () => {
    await new Promise((r) => setTimeout(r, 60));
    return { audioUrl: `https://example.com/stale.m4a?expire=${futureEpoch}` };
  });
  const forcedPromise = resolveStreamWithCache(id, true, async () => {
    forcedCalls++;
    return { audioUrl: `https://example.com/fresh.m4a?expire=${futureEpoch}` };
  });

  const [, forcedResult] = await Promise.all([nonForcedPromise, forcedPromise]);
  assert.equal(forcedCalls, 1);
  assert.ok(forcedResult.audioUrl.includes("fresh.m4a"));
  invalidateStreamCache(id);
});

test("metadata-freshness flags missing or old timestamps", () => {
  assert.equal(isMetadataStale(undefined), true);
  assert.equal(isMetadataStale(null), true);
  assert.equal(isMetadataStale(new Date()), false);

  const twentyDaysAgo = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000);
  assert.equal(isMetadataStale(twentyDaysAgo, 14), true);
});

test("Song model requires videoId and populates youtube source", async () => {
  const ytSong = new Song({
    videoId: "SxAvr92fRg4",
    title: "DNA",
    artistName: "BTS",
    duration: 224,
  });
  await ytSong.validate();
  assert.equal(ytSong.sources.length, 1);
  assert.equal(ytSong.sources[0]?.provider, "youtube");
  assert.equal(ytSong.sources[0]?.externalId, "SxAvr92fRg4");
  assert.deepEqual(ytSong.artists, ["BTS"]);

  const missingId = new Song({ title: "No ID", artistName: "BTS", duration: 100 });
  await assert.rejects(() => missingId.validate());
});

test("PlayHistory validates streaming + local events and rejects invalid context", async () => {
  const songId = new mongoose.Types.ObjectId();
  const streamingEvent = new PlayHistory({
    songId,
    videoId: "SxAvr92fRg4",
    playbackDuration: 180,
    completedPercentage: 80,
    source: "streaming",
    playbackContext: "search",
  });
  await streamingEvent.validate();

  // Local event does NOT require songId
  const localEvent = new PlayHistory({
    localTitle: "DNA (Offline)",
    localArtist: "BTS",
    playbackDuration: 120,
    completedPercentage: 50,
    source: "local",
    playbackContext: "library",
  });
  await localEvent.validate();

  const invalidContext = new PlayHistory({
    localTitle: "Bad",
    source: "local",
    playbackContext: "invalid_ctx" as any,
  });
  await assert.rejects(() => invalidContext.validate());

  const indexes = PlayHistory.schema.indexes();
  const hasTtl = indexes.some(
    ([, opts]) =>
      typeof (opts as { expireAfterSeconds?: number })?.expireAfterSeconds ===
      "number"
  );
  assert.equal(hasTtl, false);
});

test("StreamCache schema defines TTL index on expiresAt", () => {
  const indexes = StreamCache.schema.indexes();
  const ttlIndex = indexes.find(
    ([fields, opts]) =>
      "expiresAt" in fields &&
      (opts as { expireAfterSeconds?: number })?.expireAfterSeconds === 0
  );
  assert.ok(ttlIndex);
});
