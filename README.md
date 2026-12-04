# Sunoh

A full-stack mobile music streaming and offline audio player built with **React Native (Expo)**, **Node.js / Express / TypeScript**, and **MongoDB**.

---

## Features

- **Music Discovery & Regional Charts**
  - Searches songs, artists, albums, and playlists via `youtubei.js`.
  - Country-based Top 10 charts (`/music/charts`, configurable per user account).
  - Dedicated **Playlist** view with cover art, tracklist, Play All, Shuffle, and Recently Played playlist covers.
- **Audio Streaming & Caching**
  - Resolves audio streams via `yt-dlp` (`execFile` with strict video ID validation).
  - Single-flight request deduplication and MongoDB TTL `StreamCache` to avoid redundant extraction and handle expired stream refreshes.
  - Artwork resolution and dominant cover-color extraction powering dynamic app-wide gradient backgrounds and gradient display headings.
- **Personalized Taste Profile & Recommendations**
  - Onboarding taste picker (region, genres, listening vibes, followed artists) and inline Profile editor.
  - Weighted content-based recommendation engine combining explicit preferences with implicit listening signals (likes, completion rate, replays, early skips, recency decay), related-track seeding (`getUpNext`), artist diversity caps, and separate discovery shelves (*A Little Beyond Your Taste*).
- **Synced Lyrics & Saved Lyrics**
  - Vertically connected **Now Playing + Synced Lyrics** player screen backed by **LRCLIB** with plain-lyrics fallback.
  - Real-time active line highlighting, auto-scroll (pausing on manual scroll), tap-to-seek, multi-line selection, copy, share, and user-scoped **Saved Lyrics** in MongoDB.
- **Queue & Offline Playback**
  - Doubly Linked List (DLL) playback queue that switches to a Circular Linked List (CLL) when Repeat is enabled, with Shuffle support.
  - Independent local device audio scanning and file picking via `expo-media-library` and `expo-document-picker`.
- **Authentication & Settings**
  - JWT authentication (`register`, `login`, `/auth/me`) with `bcryptjs` password hashing.
  - Persisted account and playback settings (`displayName`, `country`, `audioQuality`, `crossfadeSeconds`, `explicitContent`).

---

## Project Structure

```text
sunoh-app/
├── backend/
│   ├── src/
│   │   ├── controllers/      # Auth & music route handlers
│   │   ├── middleware/       # JWT auth middleware (requireAuth, optionalAuth)
│   │   ├── models/           # User, Song, StreamCache, PlayHistory, SavedLyrics
│   │   ├── routes/           # /auth, /music, /lyrics, /data
│   │   ├── services/         # ytmusic, yt-dlp, stream-cache, recommendation-engine, lyrics
│   │   └── server.ts         # Express app & MongoDB startup
│   ├── tests/                # Node test runner suite
│   ├── Dockerfile
│   └── docker-compose.yml
└── frontend/
    ├── components/           # DynamicBackground, GradientHeading, MiniPlayer, PlayerLyricsSection, Skeleton
    ├── data/                 # Taste options & saved lyrics defaults
    ├── navigation/           # Root stack & tab navigation config
    ├── screens/              # Home, Search, Downloads (Library), Playlist, Player, Profile, Settings, Login
    ├── store/                # Zustand stores (auth-store, player-store)
    └── util/                 # Playlist DLL/CLL queue, lyrics sync, API & local-audio services
```

---

## Tech Stack

- **Frontend**: Expo (`~58.1.0`), React Native (`0.88.1`), TypeScript, NativeWind / Tailwind CSS, Zustand, React Navigation, `expo-audio`, `react-native-reanimated`, `react-native-svg`
- **Backend**: Node.js (`22.15.1`), Express (`5.x`), TypeScript, Mongoose (`9.x`), `youtubei.js`, `yt-dlp` (`2026.08.19`), `sharp`, `bcryptjs`, `jsonwebtoken`
- **Database**: MongoDB (local or MongoDB Atlas)

---

## Prerequisites

- **Node.js** `22.x`
- **MongoDB** (local instance or MongoDB Atlas URI)
- **yt-dlp** (`2026.08.19` or compatible) & **Python 3** + **FFmpeg** on `PATH` (for backend audio resolution)

---

## Local Development

### 1. Backend

```powershell
cd backend
npm install
```

Create `backend/.env`:

```env
PORT=5000
MONGO_URI=mongodb://localhost:27017/sunoh_db
JWT_SECRET=replace-with-a-long-random-secret
```

Start the backend & run checks:

```powershell
npm start          # Starts server on http://0.0.0.0:5000
npx tsc --noEmit   # TypeScript check
npm test           # Run backend unit tests
```

### 2. Frontend (Expo)

Update `API_URL` in `frontend/util/services/music-api.ts` to point to your backend URL (e.g. your LAN IP for physical devices or your deployed HTTPS URL).

```powershell
cd frontend
npm install
npx expo start
```

---

## Docker Deployment (Backend)

The `backend/Dockerfile` pins Node.js `22.15.1` and `yt-dlp` `2026.08.19` (configurable via `NODE_VERSION` and `YTDLP_VERSION` build args) and includes Python 3 and FFmpeg.

### Local Docker Compose (API + MongoDB)

```powershell
cd backend
$env:JWT_SECRET="replace-with-a-long-random-secret"
docker compose up --build -d
```

Check health:

```powershell
curl http://localhost:5000/health
```

### Cloud Container Deployment (e.g. Render / Koyeb)

1. Provision a **MongoDB Atlas** cluster.
2. Deploy `backend/` using its **Dockerfile**.
3. Configure environment variables:
   - `MONGO_URI`
   - `JWT_SECRET`
4. Set the health check path to `/health`.

---

## Core API Endpoints

- `GET /health` — Server, MongoDB, and cache status
- `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `PUT /auth/preferences` — Auth, taste profile, region, and playback settings
- `GET /music/ytm/search`, `GET /music/ytm/suggestions` — YouTube Music search & autocomplete
- `GET /music/charts`, `GET /music/top-india` — Regional Top 10 charts
- `GET /music/playlist/:id`, `POST /music/playlists/recent` — Playlist tracks & recent playlist tracking
- `GET /music/for-you` — Personalized Home discovery sections
- `GET /music/stream/:videoId`, `GET /music/artwork/:videoId`, `GET /music/color/:videoId` — Audio resolution, artwork, and color extraction
- `GET /music/likes`, `POST /music/likes` — User liked songs
- `GET /music/recent`, `GET /music/history`, `POST /music/history`, `PATCH /music/history/:id` — Listening history & progress
- `GET /lyrics/track`, `GET /lyrics/saved`, `POST /lyrics/saved`, `DELETE /lyrics/saved/:videoId` — Synced lyrics & saved lyrics
