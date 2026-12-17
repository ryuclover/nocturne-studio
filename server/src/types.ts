import type { AudioSettingsConfig, SeoTemplateConfig, VisualEffectsConfig } from './presets.js';

export type VideoStatus = 'queue' | 'rendering' | 'review' | 'ready' | 'published';

export interface ChannelRow {
  id: string;
  name: string;
  handle: string;
  preset_id: string;
  color: string;
  language: 'en' | 'pt';
  target_duration_min: number;
  default_effects_json: string;
  seo_template_json: string;
  auto_clean_on_publish: number;
  created_at: string;
}

export interface ChannelDto {
  id: string;
  name: string;
  handle: string;
  presetId: string;
  color: string;
  language: 'en' | 'pt';
  targetDurationMin: number;
  defaultEffects: VisualEffectsConfig;
  seoTemplate: SeoTemplateConfig;
  autoCleanOnPublish: boolean;
  createdAt: string;
}

export interface TrackRow {
  id: string;
  channel_id: string;
  title: string;
  file_path: string;
  duration_sec: number;
  source_pack_name: string | null;
  tags: string;
  energy: string;
  usage_count: number;
  last_used_at: string | null;
  created_at: string;
}

export type MediaKind = 'image' | 'video_loop' | 'overlay' | 'ambient';

export interface MediaAssetRow {
  id: string;
  channel_id: string;
  kind: MediaKind;
  name: string;
  file_path: string;
  duration_sec: number;
  width: number;
  height: number;
  created_at: string;
}

export interface VideoRow {
  id: string;
  channel_id: string;
  status: VideoStatus;
  position: number;
  scheduled_for: string | null;
  title: string;
  description: string;
  tags: string;
  chapters_text: string;
  ai_disclosed: number;
  target_duration_sec: number;
  actual_duration_sec: number;
  media_asset_id: string | null;
  overlay_asset_id: string | null;
  ambient_asset_id: string | null;
  effects_json: string;
  audio_settings_json: string;
  output_video_path: string | null;
  thumbnail_path: string | null;
  output_size_bytes: number;
  mp4_cleaned: number;
  youtube_url: string | null;
  error_message: string | null;
  render_progress: number;
  created_at: string;
  updated_at: string;
}

export interface VideoTrackJoined {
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

export interface JobRow {
  id: string;
  type: 'slice' | 'render' | 'import';
  target_id: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  progress: number;
  message: string;
  result_json: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

export type { VisualEffectsConfig, AudioSettingsConfig, SeoTemplateConfig };
