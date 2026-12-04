import type { InnerTubeClientKind, InnerTubePlayerResponse } from "./types";

const PLAYER_ENDPOINT =
  "https://www.youtube.com/youtubei/v1/player?prettyPrint=false&key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8";

interface ClientConfig {
  clientNameHeader: string;
  userAgent: string;
  contextClient: Record<string, unknown>;
}

const CLIENT_CONFIGS: Record<InnerTubeClientKind, ClientConfig> = {
  IOS: {
    clientNameHeader: "5",
    userAgent:
      "com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)",
    contextClient: {
      clientName: "IOS",
      clientVersion: "20.11.6",
      deviceMake: "Apple",
      deviceModel: "iPhone10,4",
      osName: "iOS",
      osVersion: "16.7.7.20H330",
      hl: "en",
      gl: "US",
    },
  },
  ANDROID_VR: {
    clientNameHeader: "28",
    userAgent:
      "com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
    contextClient: {
      clientName: "ANDROID_VR",
      clientVersion: "1.65.10",
      androidSdkVersion: 32,
      deviceMake: "Oculus",
      deviceModel: "Quest 3",
      osName: "Android",
      osVersion: "12L",
      hl: "en",
      gl: "US",
    },
  },
  ANDROID: {
    clientNameHeader: "3",
    userAgent:
      "com.google.android.youtube/21.03.36(Linux; U; Android 16; en_US; SM-S908E Build/TP1A.220624.014) gzip",
    contextClient: {
      clientName: "ANDROID",
      clientVersion: "21.03.36",
      androidSdkVersion: 36,
      osName: "Android",
      osVersion: "16",
      hl: "en",
      gl: "US",
    },
  },
};

export async function fetchInnerTubePlayer(
  videoId: string,
  clientKind: InnerTubeClientKind
): Promise<{ data: InnerTubePlayerResponse; userAgent: string }> {
  const cfg = CLIENT_CONFIGS[clientKind];

  const response = await fetch(PLAYER_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": cfg.userAgent,
      "X-YouTube-Client-Name": cfg.clientNameHeader,
      "X-YouTube-Client-Version": String(cfg.contextClient.clientVersion),
    },
    body: JSON.stringify({
      videoId,
      context: {
        client: cfg.contextClient,
      },
      contentCheckOk: true,
      racyCheckOk: true,
    }),
  });

  if (!response.ok) {
    throw new Error(`InnerTube ${clientKind} HTTP ${response.status}`);
  }

  const data = (await response.json()) as InnerTubePlayerResponse;
  return { data, userAgent: cfg.userAgent };
}
