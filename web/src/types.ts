export type VideoStatus = 'queue' | 'rendering' | 'review' | 'ready' | 'published';
export type ColorGrade =
  | 'none'
  | 'noir_90s'
  | 'blue_hour'
  | 'ps2_midnight'
  | 'dark_fantasy_ps2'
  | 'vintage_50s';
export type ProceduralAmbient = 'none' | 'rain_soft' | 'vinyl_warm' | 'night_wind';
export type AudioFxPreset = 'none' | 'lofi_warm' | 'slowed_reverb' | 'vintage_50s';
export type MediaKind = 'image' | 'video_loop' | 'overlay' | 'ambient';

export interface VisualEffectsConfig {
  colorGrade: ColorGrade;
  slowZoom: boolean;
  vhsCrt: boolean;
  ps1Retro: boolean;
  filmGrain: boolean;
  vignette: boolean;
  overlayOpacity: number;
  loopDurationSec: number;
}

export interface AudioSettingsConfig {
  crossfadeSec: number;
  proceduralAmbient: ProceduralAmbient;
  ambientVolume: number;
  audioFx: AudioFxPreset;
  normalizeLoudness: boolean;
}

export interface StylePreset {
  id: string;
  name: string;
  subtitle: string;
  aesthetic: string;
  musicStyle: string;
  potentialScore: string;
  badgeColor: string;
  defaultDurationMin: number;
  language: 'en' | 'pt';
  effects: VisualEffectsConfig;
  audioSettings: AudioSettingsConfig;
}

export interface Channel {
  id: string;
  name: string;
  handle: string;
  presetId: string;
  color: string;
  language: 'en' | 'pt';
  targetDurationMin: number;
  defaultEffects: VisualEffectsConfig;
  autoCleanOnPublish: boolean;
  createdAt: string;
}

export interface Track {
  id: string;
  channelId: string;
  title: string;
  filePath: string;
  durationSec: number;
  sourcePackName: string | null;
  tags: string;
  energy: string;
  usageCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface MediaAsset {
  id: string;
  channelId: string;
  kind: MediaKind;
  name: string;
  filePath: string;
  durationSec: number;
  width: number;
  height: number;
  createdAt: string;
}

export interface VideoTrackItem {
  id: string;
  videoId: string;
  trackId: string;
  position: number;
  startSec: number;
  durationSec: number;
  title: string;
  filePath: string;
  usageCount: number;
}

export interface VideoCard {
  id: string;
  channelId: string;
  status: VideoStatus;
  position: number;
  scheduledFor: string | null;
  title: string;
  description: string;
  tags: string;
  chaptersText: string;
  aiDisclosed: boolean;
  targetDurationSec: number;
  actualDurationSec: number;
  mediaAssetId: string | null;
  overlayAssetId: string | null;
  ambientAssetId: string | null;
  mediaAsset: { id: string; kind: MediaKind; name: string; filePath: string; width: number; height: number } | null;
  effects: VisualEffectsConfig;
  audioSettings: AudioSettingsConfig;
  outputVideoPath: string | null;
  thumbnailPath: string | null;
  outputSizeBytes: number;
  mp4Cleaned: boolean;
  youtubeUrl: string | null;
  errorMessage: string | null;
  renderProgress: number;
  tracks: VideoTrackItem[];
  createdAt: string;
  updatedAt: string;
}

export interface JobInfo {
  id: string;
  type: 'slice' | 'render' | 'import';
  target_id: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  progress: number;
  message: string;
  result_json: string | null;
  error: string | null;
  created_at?: string;
}

export type ImportDestination = 'track' | 'track_slice' | 'video_loop' | 'overlay' | 'ambient' | 'image';

export interface YoutubeProbeInfo {
  title: string;
  uploader: string;
  durationSec: number;
  thumbnailUrl: string;
  webpageUrl: string;
  license: string;
}

export interface YoutubeImportStatus {
  available: boolean;
  version: string;
  hasCookies: boolean;
}

export interface AppVersionInfo {
  commit: string;
  commitCount: number;
  builtAt: string;
}

export interface SystemStatus {
  ok: boolean;
  version?: AppVersionInfo;
  ffmpeg: {
    ffmpegVersion: string;
    ffprobeAvailable: boolean;
    encoders: string[];
  };
  counts: {
    channels: number;
    tracks: number;
    media: number;
    videos: number;
    uncleanedPublished: number;
  };
  storage: {
    dataDir: string;
    packsBytes: number;
    tracksBytes: number;
    mediaBytes: number;
    rendersBytes: number;
    tmpBytes: number;
  };
}

export function fileUrl(relPath: string | null | undefined, download = false): string {
  if (!relPath) return '';
  const clean = relPath.replace(/^\/+/, '');
  return `/api/files/${clean}${download ? '?download=1' : ''}`;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) return `${hrs}h ${pad(mins)}m`;
  return `${mins}:${pad(secs)}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx >= 2 ? 1 : 0)} ${units[idx]}`;
}
