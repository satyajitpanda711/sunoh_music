export type InnerTubeClientKind = "IOS" | "ANDROID_VR" | "ANDROID";

export interface InnerTubeAdaptiveFormat {
  itag?: number;
  url?: string;
  mimeType?: string;
  bitrate?: number;
  audioQuality?: string;
  contentLength?: string;
}

export interface InnerTubePlayerResponse {
  playabilityStatus?: {
    status?: string;
    reason?: string;
  };
  streamingData?: {
    expiresInSeconds?: string;
    adaptiveFormats?: InnerTubeAdaptiveFormat[];
    formats?: InnerTubeAdaptiveFormat[];
  };
}

export interface ResolvedAudioStream {
  audioUrl: string;
  headers: Record<string, string>;
  mimeType: string;
  expiresAt: number;
  clientName: InnerTubeClientKind;
}
