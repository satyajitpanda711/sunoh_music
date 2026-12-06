import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import cors from "cors";
import mongoose from "mongoose";
import musicRouter from "./routes/music.routes.js";
import dataRouter from "./routes/data.routes.js";
import authRouter from "./routes/auth.routes.js";
import lyricsRouter from "./routes/lyrics.routes.js";
import { getSystemHealth } from "./services/maintenance.js";

const app = express();

app.use(cors());
app.use(express.json());

app.use((req, res, next) => {
  const startedAt = Date.now();
  console.log(`[ROUTE HIT ->] ${req.method} ${req.originalUrl}`);
  res.on("finish", () => {
    const ms = Date.now() - startedAt;
    console.log(
      `[ROUTE HIT <-] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${ms}ms)`
    );
  });
  next();
});


// Versioned API v1 routes (recommended for production APKs)
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/music", musicRouter);
app.use("/api/v1/data", dataRouter);
app.use("/api/v1/lyrics", lyricsRouter);

// Legacy unversioned aliases for backwards compatibility
app.use("/auth", authRouter);
app.use("/music", musicRouter);
app.use("/data", dataRouter);
app.use("/lyrics", lyricsRouter);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.get("/", (_req, res) => {
  res.json({
    message: "Sunoh API is running 🎵",
    docs: "/docs",
    v1: "/api/v1",
  });
});

app.get("/docs", (_req, res) => {
  res.sendFile(path.resolve(__dirname, "../api-docs.html"));
});

app.get("/health", async (_req, res) => {
  try {
    const health = await getSystemHealth();
    res.json(health);
  } catch (err) {
    res.status(500).json({ status: "error", error: String(err) });
  }
});

const PORT = Number(process.env.PORT) || 5000;
const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/sunoh_db";

async function startServer() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log("Connected to MongoDB");

    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Sunoh server running on http://0.0.0.0:${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start Sunoh server:", error);
    process.exit(1);
  }
}

startServer();