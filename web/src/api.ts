import type {
  AppVersionInfo,
  Channel,
  ImportDestination,
  JobInfo,
  MediaAsset,
  MediaKind,
  StylePreset,
  SystemStatus,
  Track,
  VideoCard,
  YoutubeImportStatus,
  YoutubeProbeInfo,
} from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Erro HTTP ${res.status}`);
  }
  return data as T;
}

export const api = {
  getAuthMe: () => request<{ authRequired: boolean; authenticated: boolean; version?: AppVersionInfo }>('/api/auth/me'),
  login: (password: string) =>
    request<{ ok: boolean }>('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  getPresets: () => request<{ presets: StylePreset[] }>('/api/presets'),
  getChannels: () => request<{ channels: Channel[] }>('/api/channels'),
  createChannel: (payload: Partial<Channel> & { name: string }) =>
    request<{ channel: Channel }>('/api/channels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  updateChannel: (id: string, payload: Partial<Channel>) =>
    request<{ channel: Channel }>(`/api/channels/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  deleteChannel: (id: string) => request<{ ok: boolean }>(`/api/channels/${id}`, { method: 'DELETE' }),

  getTracks: (channelId?: string) =>
    request<{ tracks: Track[] }>(channelId ? `/api/tracks?channelId=${encodeURIComponent(channelId)}` : '/api/tracks'),
  uploadTracks: (channelId: string, files: FileList | File[], tags = '') => {
    const fd = new FormData();
    fd.append('channelId', channelId);
    fd.append('tags', tags);
    for (const f of Array.from(files)) fd.append('files', f);
    return request<{ tracks: Track[] }>('/api/tracks/upload', { method: 'POST', body: fd });
  },
  slicePack: (params: {
    channelId: string;
    file: File;
    mode: 'hybrid' | 'silence' | 'fixed';
    noiseDb: number;
    minSilenceSec: number;
    minTrackSec: number;
    maxTrackSec: number;
    namePrefix: string;
    tags: string;
  }) => {
    const fd = new FormData();
    fd.append('channelId', params.channelId);
    fd.append('file', params.file);
    fd.append('mode', params.mode);
    fd.append('noiseDb', String(params.noiseDb));
    fd.append('minSilenceSec', String(params.minSilenceSec));
    fd.append('minTrackSec', String(params.minTrackSec));
    fd.append('maxTrackSec', String(params.maxTrackSec));
    fd.append('namePrefix', params.namePrefix);
    fd.append('tags', params.tags);
    return request<{ job: JobInfo }>('/api/tracks/slice', { method: 'POST', body: fd });
  },
  updateTrack: (id: string, payload: Partial<Track>) =>
    request<{ track: Track }>(`/api/tracks/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  deleteTrack: (id: string) => request<{ ok: boolean }>(`/api/tracks/${id}`, { method: 'DELETE' }),

  getMedia: (channelId?: string, kind?: MediaKind) => {
    const params = new URLSearchParams();
    if (channelId) params.set('channelId', channelId);
    if (kind) params.set('kind', kind);
    const qs = params.toString();
    return request<{ media: MediaAsset[] }>(qs ? `/api/media?${qs}` : '/api/media');
  },
  uploadMedia: (channelId: string, kind: MediaKind, files: FileList | File[]) => {
    const fd = new FormData();
    fd.append('channelId', channelId);
    fd.append('kind', kind);
    for (const f of Array.from(files)) fd.append('files', f);
    return request<{ media: MediaAsset[] }>('/api/media/upload', { method: 'POST', body: fd });
  },
  deleteMedia: (id: string) => request<{ ok: boolean }>(`/api/media/${id}`, { method: 'DELETE' }),

  getVideos: (channelId?: string) =>
    request<{ videos: VideoCard[] }>(channelId ? `/api/videos?channelId=${encodeURIComponent(channelId)}` : '/api/videos'),
  createVideo: (payload: Record<string, unknown>) =>
    request<{ video: VideoCard }>('/api/videos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  updateVideo: (id: string, payload: Record<string, unknown>) =>
    request<{ video: VideoCard; freedBytes: number }>(`/api/videos/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  reorderVideos: (items: Array<{ id: string; position: number; status?: string }>) =>
    request<{ ok: boolean }>('/api/videos/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    }),
  autoMixVideo: (id: string) => request<{ video: VideoCard }>(`/api/videos/${id}/auto-mix`, { method: 'POST' }),
  generateSeo: (id: string) => request<{ video: VideoCard }>(`/api/videos/${id}/generate-seo`, { method: 'POST' }),
  renderVideo: (id: string) => request<{ video: VideoCard; job: JobInfo }>(`/api/videos/${id}/render`, { method: 'POST' }),
  cleanMp4: (id: string) =>
    request<{ video: VideoCard; freedBytes: number }>(`/api/videos/${id}/clean-mp4`, { method: 'POST' }),
  deleteVideo: (id: string) => request<{ ok: boolean }>(`/api/videos/${id}`, { method: 'DELETE' }),

  getSystemStatus: () => request<SystemStatus>('/api/system/status'),
  cleanupPublished: () =>
    request<{ cleanedCount: number; freedBytes: number }>('/api/system/cleanup-published', { method: 'POST' }),

  getYoutubeImportStatus: () => request<YoutubeImportStatus>('/api/import/youtube/status'),
  probeYoutube: (url: string) =>
    request<{ info: YoutubeProbeInfo }>('/api/import/youtube/probe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    }),
  importYoutube: (payload: {
    url: string;
    channelId: string;
    destination: ImportDestination;
    customName?: string;
    tags?: string;
    trimStart?: string;
    trimEnd?: string;
    sliceOptions?: {
      mode?: 'hybrid' | 'silence' | 'fixed';
      noiseDb?: number;
      minSilenceSec?: number;
      minTrackSec?: number;
      maxTrackSec?: number;
    };
  }) =>
    request<{ job: JobInfo }>('/api/import/youtube', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  importYoutubeBatch: (payload: {
    urlsText: string;
    channelId: string;
    destination: ImportDestination;
    customName?: string;
    tags?: string;
    trimStart?: string;
    trimEnd?: string;
    delaySec?: number;
    sliceOptions?: {
      mode?: 'hybrid' | 'silence' | 'fixed';
      noiseDb?: number;
      minSilenceSec?: number;
      minTrackSec?: number;
      maxTrackSec?: number;
    };
  }) =>
    request<{
      jobs: JobInfo[];
      acceptedCount: number;
      skippedDuplicates: number;
      invalidUrls: Array<{ url: string; error: string }>;
    }>('/api/import/youtube/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  saveYoutubeCookies: (content: string) =>
    request<{ ok: boolean; hasCookies: boolean }>('/api/import/youtube/cookies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content }),
    }),
  getImportJobs: () => request<{ jobs: JobInfo[] }>('/api/import/jobs'),
};
