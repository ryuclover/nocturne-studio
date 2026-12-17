import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db.js';
import { DIRS, safeResolveDataPath } from '../paths.js';
import { getPresetById } from '../presets.js';
import { renderMusicVideo } from '../services/ffmpeg.js';
import { jobQueue } from '../services/jobs.js';
import { buildChaptersText, selectTracksForMix } from '../services/mixer.js';
import { generateSeoPackage } from '../services/seo.js';
import type {
  AudioSettingsConfig,
  ChannelRow,
  MediaAssetRow,
  TrackRow,
  VideoRow,
  VideoStatus,
  VisualEffectsConfig,
} from '../types.js';

export const videosRouter = Router();

function getVideoTracks(videoId: string) {
  const db = getDb();
  return db
    .prepare(`
      SELECT vt.id, vt.video_id as videoId, vt.track_id as trackId, vt.position,
             vt.start_sec as startSec, vt.duration_sec as durationSec,
             t.title, t.file_path as filePath, t.usage_count as usageCount
      FROM video_tracks vt
      JOIN tracks t ON t.id = vt.track_id
      WHERE vt.video_id = ?
      ORDER BY vt.position ASC
    `)
    .all(videoId);
}

function toDto(row: VideoRow) {
  const db = getDb();
  const mediaAsset = row.media_asset_id
    ? (db.prepare('SELECT id, kind, name, file_path as filePath, width, height FROM media_assets WHERE id = ?').get(row.media_asset_id) ?? null)
    : null;
  const tracks = getVideoTracks(row.id);

  return {
    id: row.id,
    channelId: row.channel_id,
    status: row.status,
    position: row.position,
    scheduledFor: row.scheduled_for,
    title: row.title,
    description: row.description,
    tags: row.tags,
    chaptersText: row.chapters_text,
    aiDisclosed: Boolean(row.ai_disclosed),
    targetDurationSec: row.target_duration_sec,
    actualDurationSec: row.actual_duration_sec,
    mediaAssetId: row.media_asset_id,
    overlayAssetId: row.overlay_asset_id,
    ambientAssetId: row.ambient_asset_id,
    mediaAsset,
    effects: JSON.parse(row.effects_json) as VisualEffectsConfig,
    audioSettings: JSON.parse(row.audio_settings_json) as AudioSettingsConfig,
    outputVideoPath: row.output_video_path,
    thumbnailPath: row.thumbnail_path,
    outputSizeBytes: row.output_size_bytes,
    mp4Cleaned: Boolean(row.mp4_cleaned),
    youtubeUrl: row.youtube_url,
    errorMessage: row.error_message,
    renderProgress: row.render_progress,
    tracks,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function cleanVideoMp4File(videoId: string): { freedBytes: number } {
  const db = getDb();
  const video = db.prepare('SELECT * FROM videos WHERE id = ?').get(videoId) as unknown as VideoRow | undefined;
  if (!video || !video.output_video_path) {
    return { freedBytes: 0 };
  }
  let freedBytes = 0;
  try {
    const abs = safeResolveDataPath(video.output_video_path);
    if (fs.existsSync(abs)) {
      freedBytes = fs.statSync(abs).size;
      fs.rmSync(abs, { force: true });
    }
  } catch {
    // ignore missing file
  }

  db.prepare(`UPDATE videos SET output_video_path = NULL, output_size_bytes = 0, mp4_cleaned = 1, updated_at = ? WHERE id = ?`).run(
    new Date().toISOString(),
    videoId
  );
  return { freedBytes };
}

function replaceVideoTracks(
  videoId: string,
  items: Array<{ trackId: string; startSec: number; durationSec: number }>
): void {
  const db = getDb();
  db.prepare('DELETE FROM video_tracks WHERE video_id = ?').run(videoId);
  const insert = db.prepare(`
    INSERT INTO video_tracks (id, video_id, track_id, position, start_sec, duration_sec)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (let i = 0; i < items.length; i++) {
    insert.run(uuidv4(), videoId, items[i].trackId, i + 1, items[i].startSec, items[i].durationSec);
  }
}

videosRouter.get('/videos', (req, res) => {
  const db = getDb();
  const channelId = typeof req.query.channelId === 'string' ? req.query.channelId : '';
  const rows = channelId
    ? (db.prepare('SELECT * FROM videos WHERE channel_id = ? ORDER BY position ASC, created_at ASC').all(channelId) as unknown as VideoRow[])
    : (db.prepare('SELECT * FROM videos ORDER BY channel_id ASC, position ASC, created_at ASC').all() as unknown as VideoRow[]);

  res.json({ videos: rows.map(toDto) });
});

videosRouter.post('/videos', async (req, res) => {
  const db = getDb();
  const body = req.body ?? {};
  const channelId = typeof body.channelId === 'string' ? body.channelId : '';
  if (!channelId) {
    res.status(400).json({ error: 'channelId é obrigatório.' });
    return;
  }

  const channel = db.prepare('SELECT * FROM channels WHERE id = ?').get(channelId) as unknown as ChannelRow | undefined;
  if (!channel) {
    res.status(404).json({ error: 'Canal não encontrado.' });
    return;
  }

  const preset = getPresetById(channel.preset_id);
  const targetDurationSec =
    Number(body.targetDurationSec) > 0 ? Number(body.targetDurationSec) : channel.target_duration_min * 60;
  const audioSettings: AudioSettingsConfig = body.audioSettings
    ? { ...preset.audioSettings, ...body.audioSettings }
    : preset.audioSettings;
  const effects: VisualEffectsConfig = body.effects
    ? { ...JSON.parse(channel.default_effects_json), ...body.effects }
    : JSON.parse(channel.default_effects_json);

  // Pick default visual media from channel if not passed
  let mediaAssetId: string | null = typeof body.mediaAssetId === 'string' && body.mediaAssetId ? body.mediaAssetId : null;
  if (!mediaAssetId) {
    const firstMedia = db
      .prepare(`SELECT id FROM media_assets WHERE channel_id = ? AND kind IN ('video_loop', 'image') ORDER BY created_at DESC LIMIT 1`)
      .get(channelId) as { id: string } | undefined;
    mediaAssetId = firstMedia?.id ?? null;
  }

  const maxPosRow = db
    .prepare('SELECT COALESCE(MAX(position), 0) as maxPos FROM videos WHERE channel_id = ?')
    .get(channelId) as { maxPos: number };
  const nextPosition = (maxPosRow?.maxPos ?? 0) + 1;

  // Determine track list
  let planItems: Array<{ trackId: string; title: string; startSec: number; durationSec: number }> = [];
  let actualDurationSec = 0;

  if (Array.isArray(body.trackIds) && body.trackIds.length > 0) {
    let cursor = 0;
    for (const tid of body.trackIds as string[]) {
      const tr = db.prepare('SELECT * FROM tracks WHERE id = ?').get(tid) as unknown as TrackRow | undefined;
      if (!tr) continue;
      const fade = planItems.length > 0 ? Math.min(audioSettings.crossfadeSec, tr.duration_sec / 3) : 0;
      const startSec = Math.max(0, cursor - fade);
      planItems.push({ trackId: tr.id, title: tr.title, startSec, durationSec: tr.duration_sec });
      cursor = startSec + tr.duration_sec;
    }
    actualDurationSec = cursor;
  } else if (body.autoPickTracks !== false) {
    const picked = selectTracksForMix(db, channelId, targetDurationSec, audioSettings.crossfadeSec);
    planItems = picked.items.map((p) => ({
      trackId: p.track.id,
      title: p.track.title,
      startSec: p.startSec,
      durationSec: p.durationSec,
    }));
    actualDurationSec = picked.actualDurationSec;
  }

  let title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : `${channel.name} Mix #${nextPosition}`;
  let description = typeof body.description === 'string' ? body.description : '';
  let tags = typeof body.tags === 'string' ? body.tags : preset.seoTemplate.defaultTags.join(', ');
  let chaptersText = buildChaptersText(planItems.map((p) => ({ title: p.title, startSec: p.startSec })));

  if (body.autoGenerateSeo !== false) {
    const seo = await generateSeoPackage(
      channel,
      planItems.map((p) => ({ title: p.title, startSec: p.startSec })),
      actualDurationSec || targetDurationSec
    );
    if (!body.title) title = seo.title;
    if (!body.description) description = seo.description;
    if (!body.tags) tags = seo.tags;
    chaptersText = seo.chaptersText;
  }

  const id = uuidv4();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO videos (
      id, channel_id, status, position, scheduled_for, title, description, tags, chapters_text,
      ai_disclosed, target_duration_sec, actual_duration_sec, media_asset_id, overlay_asset_id,
      ambient_asset_id, effects_json, audio_settings_json, created_at, updated_at
    ) VALUES (?, ?, 'queue', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    channelId,
    nextPosition,
    typeof body.scheduledFor === 'string' ? body.scheduledFor : null,
    title,
    description,
    tags,
    chaptersText,
    body.aiDisclosed === false ? 0 : 1,
    targetDurationSec,
    actualDurationSec,
    mediaAssetId,
    typeof body.overlayAssetId === 'string' && body.overlayAssetId ? body.overlayAssetId : null,
    typeof body.ambientAssetId === 'string' && body.ambientAssetId ? body.ambientAssetId : null,
    JSON.stringify(effects),
    JSON.stringify(audioSettings),
    now,
    now
  );

  if (planItems.length > 0) {
    replaceVideoTracks(id, planItems);
  }

  const created = db.prepare('SELECT * FROM videos WHERE id = ?').get(id) as unknown as VideoRow;
  res.status(201).json({ video: toDto(created) });
});

videosRouter.patch('/videos/:id', (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM videos WHERE id = ?').get(req.params.id) as unknown as VideoRow | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Vídeo não encontrado.' });
    return;
  }

  const body = req.body ?? {};
  const nextStatus: VideoStatus =
    body.status === 'queue' ||
    body.status === 'rendering' ||
    body.status === 'review' ||
    body.status === 'ready' ||
    body.status === 'published'
      ? body.status
      : existing.status;

  const audioSettings: AudioSettingsConfig = body.audioSettings
    ? body.audioSettings
    : JSON.parse(existing.audio_settings_json);

  // Optional trackIds update (e.g. reordered or removed in Review modal)
  let actualDurationSec = existing.actual_duration_sec;
  let chaptersText = typeof body.chaptersText === 'string' ? body.chaptersText : existing.chapters_text;

  if (Array.isArray(body.trackIds)) {
    const planItems: Array<{ trackId: string; title: string; startSec: number; durationSec: number }> = [];
    let cursor = 0;
    for (const tid of body.trackIds as string[]) {
      const tr = db.prepare('SELECT * FROM tracks WHERE id = ?').get(tid) as unknown as TrackRow | undefined;
      if (!tr) continue;
      const fade = planItems.length > 0 ? Math.min(audioSettings.crossfadeSec, tr.duration_sec / 3) : 0;
      const startSec = Math.max(0, cursor - fade);
      planItems.push({ trackId: tr.id, title: tr.title, startSec, durationSec: tr.duration_sec });
      cursor = startSec + tr.duration_sec;
    }
    replaceVideoTracks(existing.id, planItems);
    actualDurationSec = cursor;
    if (body.chaptersText === undefined) {
      chaptersText = buildChaptersText(planItems.map((p) => ({ title: p.title, startSec: p.startSec })));
    }
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE videos
    SET status = ?, position = ?, scheduled_for = ?, title = ?, description = ?, tags = ?,
        chapters_text = ?, ai_disclosed = ?, target_duration_sec = ?, actual_duration_sec = ?,
        media_asset_id = ?, overlay_asset_id = ?, ambient_asset_id = ?,
        effects_json = ?, audio_settings_json = ?, youtube_url = ?, updated_at = ?
    WHERE id = ?
  `).run(
    nextStatus,
    typeof body.position === 'number' ? body.position : existing.position,
    body.scheduledFor !== undefined ? body.scheduledFor : existing.scheduled_for,
    typeof body.title === 'string' ? body.title : existing.title,
    typeof body.description === 'string' ? body.description : existing.description,
    typeof body.tags === 'string' ? body.tags : existing.tags,
    chaptersText,
    typeof body.aiDisclosed === 'boolean' ? (body.aiDisclosed ? 1 : 0) : existing.ai_disclosed,
    Number(body.targetDurationSec) > 0 ? Number(body.targetDurationSec) : existing.target_duration_sec,
    actualDurationSec,
    body.mediaAssetId !== undefined ? body.mediaAssetId || null : existing.media_asset_id,
    body.overlayAssetId !== undefined ? body.overlayAssetId || null : existing.overlay_asset_id,
    body.ambientAssetId !== undefined ? body.ambientAssetId || null : existing.ambient_asset_id,
    body.effects ? JSON.stringify(body.effects) : existing.effects_json,
    JSON.stringify(audioSettings),
    body.youtubeUrl !== undefined ? body.youtubeUrl || null : existing.youtube_url,
    now,
    existing.id
  );

  // Auto-clean heavy MP4 when marked published
  let freedBytes = 0;
  if (nextStatus === 'published') {
    const channel = db.prepare('SELECT auto_clean_on_publish FROM channels WHERE id = ?').get(existing.channel_id) as
      | { auto_clean_on_publish: number }
      | undefined;
    const shouldClean = body.cleanMp4 === true || (body.cleanMp4 !== false && Boolean(channel?.auto_clean_on_publish));
    if (shouldClean) {
      freedBytes = cleanVideoMp4File(existing.id).freedBytes;
    }
  }

  const updated = db.prepare('SELECT * FROM videos WHERE id = ?').get(existing.id) as unknown as VideoRow;
  res.json({ video: toDto(updated), freedBytes });
});

videosRouter.post('/videos/reorder', (req, res) => {
  const db = getDb();
  const items = req.body?.items;
  if (!Array.isArray(items)) {
    res.status(400).json({ error: 'items deve ser um array.' });
    return;
  }

  const stmt = db.prepare('UPDATE videos SET position = ?, status = COALESCE(?, status), updated_at = ? WHERE id = ?');
  const now = new Date().toISOString();
  for (const item of items as Array<{ id: string; position: number; status?: VideoStatus }>) {
    if (!item.id || typeof item.position !== 'number') continue;
    stmt.run(item.position, item.status ?? null, now, item.id);
  }
  res.json({ ok: true });
});

videosRouter.post('/videos/:id/auto-mix', (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM videos WHERE id = ?').get(req.params.id) as unknown as VideoRow | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Vídeo não encontrado.' });
    return;
  }

  const audioSettings = JSON.parse(existing.audio_settings_json) as AudioSettingsConfig;
  const picked = selectTracksForMix(db, existing.channel_id, existing.target_duration_sec, audioSettings.crossfadeSec);
  if (picked.items.length === 0) {
    res.status(400).json({ error: 'Este canal ainda não possui faixas no banco de músicas.' });
    return;
  }

  replaceVideoTracks(
    existing.id,
    picked.items.map((p) => ({ trackId: p.track.id, startSec: p.startSec, durationSec: p.durationSec }))
  );

  const chaptersText = buildChaptersText(picked.items.map((p) => ({ title: p.track.title, startSec: p.startSec })));
  db.prepare('UPDATE videos SET actual_duration_sec = ?, chapters_text = ?, updated_at = ? WHERE id = ?').run(
    picked.actualDurationSec,
    chaptersText,
    new Date().toISOString(),
    existing.id
  );

  const updated = db.prepare('SELECT * FROM videos WHERE id = ?').get(existing.id) as unknown as VideoRow;
  res.json({ video: toDto(updated) });
});

videosRouter.post('/videos/:id/generate-seo', async (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM videos WHERE id = ?').get(req.params.id) as unknown as VideoRow | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Vídeo não encontrado.' });
    return;
  }
  const channel = db.prepare('SELECT * FROM channels WHERE id = ?').get(existing.channel_id) as unknown as ChannelRow;
  const tracks = getVideoTracks(existing.id) as Array<{ title: string; startSec: number }>;

  const seo = await generateSeoPackage(channel, tracks, existing.actual_duration_sec || existing.target_duration_sec);
  db.prepare('UPDATE videos SET title = ?, description = ?, tags = ?, chapters_text = ?, updated_at = ? WHERE id = ?').run(
    seo.title,
    seo.description,
    seo.tags,
    seo.chaptersText,
    new Date().toISOString(),
    existing.id
  );

  const updated = db.prepare('SELECT * FROM videos WHERE id = ?').get(existing.id) as unknown as VideoRow;
  res.json({ video: toDto(updated) });
});

videosRouter.post('/videos/:id/render', (req, res) => {
  const db = getDb();
  const video = db.prepare('SELECT * FROM videos WHERE id = ?').get(req.params.id) as unknown as VideoRow | undefined;
  if (!video) {
    res.status(404).json({ error: 'Vídeo não encontrado.' });
    return;
  }
  if (!video.media_asset_id) {
    res.status(400).json({ error: 'Selecione uma imagem ou loop de vídeo antes de renderizar.' });
    return;
  }

  const mediaAsset = db.prepare('SELECT * FROM media_assets WHERE id = ?').get(video.media_asset_id) as unknown as
    | MediaAssetRow
    | undefined;
  if (!mediaAsset) {
    res.status(400).json({ error: 'Mídia visual selecionada não existe mais.' });
    return;
  }

  const trackRows = db
    .prepare(`
      SELECT t.* FROM video_tracks vt
      JOIN tracks t ON t.id = vt.track_id
      WHERE vt.video_id = ?
      ORDER BY vt.position ASC
    `)
    .all(video.id) as unknown as TrackRow[];

  if (trackRows.length === 0) {
    res.status(400).json({ error: 'Adicione ao menos 1 música ao card antes de renderizar.' });
    return;
  }

  const overlayAsset = video.overlay_asset_id
    ? ((db.prepare('SELECT * FROM media_assets WHERE id = ?').get(video.overlay_asset_id) as unknown as MediaAssetRow | undefined) ?? null)
    : null;
  const ambientAsset = video.ambient_asset_id
    ? ((db.prepare('SELECT * FROM media_assets WHERE id = ?').get(video.ambient_asset_id) as unknown as MediaAssetRow | undefined) ?? null)
    : null;

  db.prepare(`UPDATE videos SET status = 'rendering', render_progress = 1, error_message = NULL, updated_at = ? WHERE id = ?`).run(
    new Date().toISOString(),
    video.id
  );

  const job = jobQueue.enqueue('render', video.id, `Renderizando "${video.title}"...`, async (updateProgress) => {
    try {
      const freshVideo = db.prepare('SELECT * FROM videos WHERE id = ?').get(video.id) as unknown as VideoRow;
      const effects = JSON.parse(freshVideo.effects_json) as VisualEffectsConfig;
      const audioSettings = JSON.parse(freshVideo.audio_settings_json) as AudioSettingsConfig;

      const result = await renderMusicVideo(
        freshVideo,
        trackRows,
        mediaAsset,
        overlayAsset,
        ambientAsset,
        effects,
        audioSettings,
        (pct, msg) => {
          db.prepare('UPDATE videos SET render_progress = ?, updated_at = ? WHERE id = ?').run(
            pct,
            new Date().toISOString(),
            video.id
          );
          updateProgress(pct, msg);
        }
      );

      const now = new Date().toISOString();
      db.prepare(`
        UPDATE videos
        SET status = 'review', output_video_path = ?, thumbnail_path = ?, output_size_bytes = ?,
            actual_duration_sec = ?, chapters_text = ?, mp4_cleaned = 0, render_progress = 100,
            error_message = NULL, updated_at = ?
        WHERE id = ?
      `).run(
        result.outputVideoPath,
        result.thumbnailPath,
        result.outputSizeBytes,
        result.actualDurationSec,
        result.chaptersText,
        now,
        video.id
      );

      // Update exact chapter start timestamps on video_tracks and increment track usage_count
      const vtRows = db
        .prepare('SELECT id FROM video_tracks WHERE video_id = ? ORDER BY position ASC')
        .all(video.id) as Array<{ id: string }>;
      const updVt = db.prepare('UPDATE video_tracks SET start_sec = ?, duration_sec = ? WHERE id = ?');
      const updTrack = db.prepare('UPDATE tracks SET usage_count = usage_count + 1, last_used_at = ? WHERE id = ?');
      const seenTracks = new Set<string>();

      for (let i = 0; i < result.chapterEntries.length; i++) {
        const entry = result.chapterEntries[i];
        if (vtRows[i]) {
          updVt.run(entry.startSec, entry.durationSec, vtRows[i].id);
        }
        if (!seenTracks.has(entry.trackId)) {
          seenTracks.add(entry.trackId);
          updTrack.run(now, entry.trackId);
        }
      }

      return { videoId: video.id, outputSizeBytes: result.outputSizeBytes, durationSec: result.actualDurationSec };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      db.prepare(`UPDATE videos SET status = 'queue', error_message = ?, render_progress = 0, updated_at = ? WHERE id = ?`).run(
        msg,
        new Date().toISOString(),
        video.id
      );
      throw err;
    }
  });

  const updated = db.prepare('SELECT * FROM videos WHERE id = ?').get(video.id) as unknown as VideoRow;
  res.status(202).json({ video: toDto(updated), job });
});

videosRouter.post('/videos/:id/clean-mp4', (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM videos WHERE id = ?').get(req.params.id) as unknown as VideoRow | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Vídeo não encontrado.' });
    return;
  }
  const { freedBytes } = cleanVideoMp4File(existing.id);
  const updated = db.prepare('SELECT * FROM videos WHERE id = ?').get(existing.id) as unknown as VideoRow;
  res.json({ video: toDto(updated), freedBytes });
});

videosRouter.delete('/videos/:id', (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM videos WHERE id = ?').get(req.params.id) as unknown as VideoRow | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Vídeo não encontrado.' });
    return;
  }

  db.prepare('DELETE FROM videos WHERE id = ?').run(existing.id);
  fs.rmSync(path.join(DIRS.renders, existing.id), { recursive: true, force: true });
  fs.rmSync(path.join(DIRS.tmp, existing.id), { recursive: true, force: true });
  res.json({ ok: true });
});
