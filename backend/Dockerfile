ARG NODE_VERSION=22.15.1
FROM node:${NODE_VERSION}-bookworm-slim

ARG YTDLP_VERSION=2026.08.19

# Install Python 3, pip, Git, FFmpeg, and HTTP utilities required at runtime
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    git \
    ffmpeg \
    curl \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Install exact pinned yt-dlp release binary (independently upgradeable via --build-arg YTDLP_VERSION=...)
RUN curl -fsSL "https://github.com/yt-dlp/yt-dlp/releases/download/${YTDLP_VERSION}/yt-dlp" -o /usr/local/bin/yt-dlp \
  && chmod a+rx /usr/local/bin/yt-dlp

# Install bgutil-ytdlp-pot-provider plugin + Node HTTP PO Token server
RUN pip3 install --no-cache-dir --break-system-packages bgutil-ytdlp-pot-provider \
  && git clone --depth 1 https://github.com/Brainicism/bgutil-ytdlp-pot-provider.git /opt/bgutil-pot \
  && cd /opt/bgutil-pot/server \
  && npm ci \
  && npx tsc

# Build-time runtime toolchain verification
RUN node -v && npm -v && yt-dlp --version && ffmpeg -version | head -n 1

WORKDIR /app

# Install Node dependencies strictly from package-lock.json
COPY package*.json ./
RUN npm ci

# Copy backend source
COPY tsconfig.json ./
COPY src ./src

ENV NODE_ENV=production
EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS "http://localhost:${PORT:-5000}/health" || exit 1

CMD ["sh", "-c", "node /opt/bgutil-pot/server/build/main.js --port 4416 --host 127.0.0.1 & exec npm start"]
